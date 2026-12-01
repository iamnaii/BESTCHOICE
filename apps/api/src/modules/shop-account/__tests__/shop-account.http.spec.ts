jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { HttpException, INestApplication, NotFoundException } from '@nestjs/common';
import http from 'http';
import type { AddressInfo } from 'net';
import { Readable } from 'stream';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../../app.setup';
import { CsrfGuard } from '../../../guards/csrf.guard';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { VerificationService } from '../../chatbot-finance/services/verification.service';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE } from '../../chatbot-finance/services/shop-otp-policy';
import { ShopAccountSessionService } from '../shop-account-session.service';
import { CustomerPortalService } from '../../line-oa/services/customer-portal.service';
import { LiffWarrantyService } from '../../line-oa/liff-warranty.service';
import { LiffAfterSalesService } from '../../line-oa/liff-after-sales.service';
import { ContractPaymentService } from '../../contracts/contract-payment.service';
import { ShopAccountPaymentController } from '../shop-account-payment.controller';
import { ShopAccountPaymentService } from '../shop-account-payment.service';
import { DocumentsService } from '../../contracts/documents.service';
import { SaleReceiptPdfService } from '../../sales/services/sale-receipt-pdf.service';

/**
 * CRM ก้อน 3 — `/api/shop/account/*` ผ่าน HTTP จริง (`configureApp` ตัวเดียวกับ prod + `CsrfGuard` กลาง):
 * cookie `__session` ตามสเปก (HttpOnly · Secure · SameSite=Strict · Path · ไม่มี Domain · Max-Age ตามการจำเครื่อง) ·
 * POST ต้องมี X-Requested-With · ทุกคำตอบ `Cache-Control: no-store` · ไม่มี session = 401 "ยืนยันตัวตนอีกครั้ง"
 */
const PRINCIPAL = {
  sessionId: 's-1',
  customerId: 'c-1',
  customerName: 'นาย ก',
  expiresAt: new Date('2026-12-30T00:00:00.000Z'),
  remember: true,
};

describe('/api/shop/account (HTTP)', () => {
  let app: INestApplication;
  const sessions = {
    ensurePendingSession: jest.fn(),
    verify: jest.fn(),
    resolveActive: jest.fn(),
    logout: jest.fn(),
    logoutAll: jest.fn(),
  };
  const verification = { requestShopOtp: jest.fn() };
  const portal = {
    getContracts: jest.fn(),
    getPaymentHistory: jest.fn(),
    getProfile: jest.fn(),
    getReceipts: jest.fn(),
    findContractForCustomer: jest.fn(),
    resolveDownloadDocumentId: jest.fn(),
    assertOwnSaleReceipt: jest.fn(),
  };
  const documents = { getDocumentStream: jest.fn() };
  const saleReceipts = { generate: jest.fn() };
  const warranty = { getWarrantiesForCustomer: jest.fn() };
  const afterSales = { getCasesForCustomer: jest.fn() };
  const contractPayment = {
    assertNoPendingBankRefundForPayoff: jest.fn(),
    getEarlyPayoffQuote: jest.fn(),
  };
  const payments = { createPayment: jest.fn(), getPaymentStatus: jest.fn() };
  const xhr = { 'X-Requested-With': 'XMLHttpRequest' };
  const sessionCookie = (res: request.Response) =>
    ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith('__session='));

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [ShopAccountOtpController, ShopAccountController, ShopAccountPaymentController],
      providers: [
        { provide: ShopAccountSessionService, useValue: sessions },
        { provide: VerificationService, useValue: verification },
        { provide: CustomerPortalService, useValue: portal },
        { provide: LiffWarrantyService, useValue: warranty },
        { provide: LiffAfterSalesService, useValue: afterSales },
        { provide: ContractPaymentService, useValue: contractPayment },
        { provide: ShopAccountPaymentService, useValue: payments },
        { provide: DocumentsService, useValue: documents },
        { provide: SaleReceiptPdfService, useValue: saleReceipts },
        { provide: APP_GUARD, useClass: CsrfGuard },
      ],
    })
      .overrideGuard(ShopBotDefenseGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = mod.createNestApplication();
    configureApp(app, { swagger: false });
    await app.init();
  });
  afterAll(async () => app?.close());

  beforeEach(() => {
    jest.clearAllMocks();
    sessions.ensurePendingSession.mockResolvedValue({ id: 'p-1', token: 'pending-token' });
    sessions.verify.mockResolvedValue({ token: 'active-token', principal: PRINCIPAL });
    sessions.resolveActive.mockImplementation(async (t: string | null) =>
      t === 'active-token' ? PRINCIPAL : null,
    );
    sessions.logout.mockResolvedValue(undefined);
    sessions.logoutAll.mockResolvedValue(2);
    verification.requestShopOtp.mockResolvedValue({
      maskedPhone: '081-***-5678',
      expiresInSeconds: 300,
    });
  });

  it('POST otp/request ไม่มี X-Requested-With = 403 ไม่ถึง service', async () => {
    await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .send({ phone: '0812345678' })
      .expect(403);
    expect(verification.requestShopOtp).not.toHaveBeenCalled();
  });

  it('POST otp/request: cookie PENDING 10 นาที ตามสเปก · no-store · ส่งแถว PENDING ให้ VerificationService', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .set(xhr)
      .send({ phone: '0812345678' })
      .expect(201);
    expect(res.body.data).toEqual({ maskedPhone: '081-***-5678', expiresInSeconds: 300 });
    expect(res.headers['cache-control']).toContain('no-store');
    const cookie = sessionCookie(res)!;
    expect(cookie).toMatch(/^__session=pending-token;/);
    expect(cookie).toContain('Max-Age=600');
    expect(cookie).toContain('Path=/api/shop/account');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).not.toMatch(/Domain=/i);
    expect(sessions.ensurePendingSession.mock.calls[0][0]).toBeNull();
    expect(verification.requestShopOtp).toHaveBeenCalledWith({
      pendingSessionId: 'p-1',
      phone: '0812345678',
    });
  });

  it('POST otp/request ส่ง cookie เดิมให้ใช้แถว PENDING เดิม · ไม่มีเบอร์ = 400', async () => {
    await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .set(xhr)
      .set('Cookie', '__session=old-pending')
      .send({ phone: '0812345678' })
      .expect(201);
    expect(sessions.ensurePendingSession.mock.calls[0][0]).toBe('old-pending');
    await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .set(xhr)
      .send({})
      .expect(400);
    expect(verification.requestShopOtp).toHaveBeenCalledTimes(1);
  });

  it('POST otp/verify จำเครื่อง (ค่าเริ่มต้น) = Max-Age 30 วัน · ไม่จำ = cookie ของเบราว์เซอร์', async () => {
    const remembered = await request(app.getHttpServer())
      .post('/api/shop/account/otp/verify')
      .set(xhr)
      .set('Cookie', '__session=pending-token')
      .send({ otp: '123456' })
      .expect(201);
    expect(remembered.body.data).toEqual({
      verified: true,
      customerName: 'นาย ก',
      expiresAt: '2026-12-30T00:00:00.000Z',
      remember: true,
    });
    expect(sessionCookie(remembered)).toContain('Max-Age=2592000');
    expect(sessions.verify.mock.calls[0].slice(0, 3)).toEqual(['pending-token', '123456', true]);

    const session = await request(app.getHttpServer())
      .post('/api/shop/account/otp/verify')
      .set(xhr)
      .set('Cookie', '__session=pending-token')
      .send({ otp: '123456', remember: false })
      .expect(201);
    const cookie = sessionCookie(session)!;
    expect(cookie).toMatch(/^__session=active-token;/);
    expect(cookie).not.toContain('Max-Age');
    expect(cookie).not.toContain('Expires');
    expect(sessions.verify.mock.calls[1][2]).toBe(false);
  });

  it('remember เป็นสตริง "false" = 400 (ไม่แปลงเป็น true เงียบ ๆ)', async () => {
    await request(app.getHttpServer())
      .post('/api/shop/account/otp/verify')
      .set(xhr)
      .send({ otp: '123456', remember: 'false' })
      .expect(400);
    expect(sessions.verify).not.toHaveBeenCalled();
  });

  it('GET session ไม่มี session = 401 ยืนยันตัวตนอีกครั้ง + no-store · มี session = 200', async () => {
    const denied = await request(app.getHttpServer()).get('/api/shop/account/session').expect(401);
    expect(String(denied.body.message)).toContain('ยืนยันตัวตนอีกครั้ง');
    expect(denied.headers['cache-control']).toContain('no-store');
    await request(app.getHttpServer())
      .get('/api/shop/account/session')
      .set('Cookie', '__session=pending-token')
      .expect(401);

    const ok = await request(app.getHttpServer())
      .get('/api/shop/account/session')
      .set('Cookie', '__session=active-token')
      .expect(200);
    expect(ok.body.data).toEqual({
      verified: true,
      customerName: 'นาย ก',
      expiresAt: '2026-12-30T00:00:00.000Z',
      remember: true,
    });
    expect(ok.headers['cache-control']).toContain('no-store');
  });

  it('POST logout / logout-all ลบ cookie · ต้องมี X-Requested-With', async () => {
    await request(app.getHttpServer())
      .post('/api/shop/account/logout')
      .set('Cookie', '__session=active-token')
      .expect(403);
    const out = await request(app.getHttpServer())
      .post('/api/shop/account/logout')
      .set(xhr)
      .set('Cookie', '__session=active-token')
      .expect(201);
    expect(out.body.data).toEqual({ success: true });
    expect(sessionCookie(out)).toMatch(/^__session=;/);
    expect(sessionCookie(out)).toContain('Expires=Thu, 01 Jan 1970');
    expect(sessions.logout).toHaveBeenCalledWith(PRINCIPAL);

    const all = await request(app.getHttpServer())
      .post('/api/shop/account/logout-all')
      .set(xhr)
      .set('Cookie', '__session=active-token')
      .expect(201);
    expect(all.body.data).toEqual({ success: true, revokedCount: 2 });
    expect(sessionCookie(all)).toMatch(/^__session=;/);
    expect(sessionCookie(all)).toContain('Expires=Thu, 01 Jan 1970');
    expect(sessions.logoutAll).toHaveBeenCalledWith(PRINCIPAL);
  });

  it('POST otp/request งบ SMS หมด = 429 แต่ cookie PENDING ยังถูกตั้ง + no-store', async () => {
    verification.requestShopOtp.mockRejectedValue(
      new HttpException(
        { code: 'SHOP_OTP_BUDGET_EXHAUSTED', message: SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE },
        429,
      ),
    );
    const res = await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .set(xhr)
      .send({ phone: '0812345678' })
      .expect(429);
    expect(res.body.code).toBe('SHOP_OTP_BUDGET_EXHAUSTED');
    expect(String(res.body.message)).toContain(SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE);
    expect(sessionCookie(res)).toMatch(/^__session=pending-token;/);
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('GET อ่านทุกเส้นใช้รหัสลูกค้าจาก session · ไม่มี session = 401 ไม่ถึงแกน', async () => {
    portal.getContracts.mockResolvedValue({
      customer: { name: 'นาย ก' },
      contracts: [],
      purchases: [],
      warrantyTerms: [],
    });
    portal.getPaymentHistory.mockResolvedValue({ customer: { name: 'นาย ก' }, payments: [] });
    portal.getProfile.mockResolvedValue({
      name: 'นาย ก',
      phone: '0812345678',
      lineDisplayName: '-',
      contractCount: 0,
      totalPoints: 0,
    });
    portal.getReceipts.mockResolvedValue([]);
    warranty.getWarrantiesForCustomer.mockResolvedValue({
      linked: true,
      customerName: 'นาย ก',
      devices: [],
    });
    afterSales.getCasesForCustomer.mockResolvedValue({ linked: true, cases: [] });

    for (const path of [
      'contracts',
      'history',
      'profile',
      'receipts',
      'warranties',
      'after-sales-cases',
    ]) {
      await request(app.getHttpServer()).get(`/api/shop/account/${path}`).expect(401);
      const ok = await request(app.getHttpServer())
        .get(`/api/shop/account/${path}`)
        .set('Cookie', '__session=active-token')
        .expect(200);
      expect(ok.headers['cache-control']).toContain('no-store');
      if (path === 'profile') expect(ok.body.data.phone).toBe('081-XXX-5678');
    }
    expect(portal.getContracts).toHaveBeenCalledWith('c-1');
    expect(portal.getPaymentHistory).toHaveBeenCalledWith('c-1');
    expect(portal.getProfile).toHaveBeenCalledWith('c-1');
    expect(portal.getReceipts).toHaveBeenCalledWith('c-1');
    expect(warranty.getWarrantiesForCustomer).toHaveBeenCalledWith({ id: 'c-1', name: 'นาย ก' });
    expect(afterSales.getCasesForCustomer).toHaveBeenCalledWith('c-1');
  });

  it('POST pay: ต้องมี X-Requested-With · DTO ไม่รับประเภทอื่น/ยอดผิดรูป · ส่ง principal + dto ให้ service', async () => {
    payments.createPayment.mockResolvedValue({
      paymentUrl: 'https://gw.test/pay',
      trackingId: '11111111-1111-4111-8111-111111111111',
      amount: 1515.83,
    });
    const body = {
      contractId: '22222222-2222-4222-8222-222222222222',
      purpose: 'INSTALLMENT',
      expectedAmount: 1515.83,
    };
    const send = (b: Record<string, unknown>, withXhr = true) => {
      const r = request(app.getHttpServer())
        .post('/api/shop/account/pay')
        .set('Cookie', '__session=active-token');
      return (withXhr ? r.set(xhr) : r).send(b);
    };
    await send(body, false).expect(403);
    await send({ ...body, purpose: 'AMOUNT' }).expect(400);
    await send({ ...body, expectedAmount: 1.234 }).expect(400);
    await send({ ...body, contractId: 'not-a-uuid' }).expect(400);
    const ok = await send(body).expect(201);
    expect(ok.body.data.trackingId).toBe('11111111-1111-4111-8111-111111111111');
    expect(payments.createPayment).toHaveBeenCalledWith(PRINCIPAL, body);

    await request(app.getHttpServer())
      .get('/api/shop/account/pay/not-a-uuid/status')
      .set('Cookie', '__session=active-token')
      .expect(400);
  });

  it('GET early-payoff-quote: สัญญาของคนอื่น = 404 · ตรวจเจ้าของก่อน — ไม่เรียกตรวจคืนเงินค้างธนาคารและไม่คำนวณยอดปิด', async () => {
    portal.findContractForCustomer.mockResolvedValueOnce(null);
    const res = await request(app.getHttpServer())
      .get('/api/shop/account/early-payoff-quote?contractId=other-contract')
      .set('Cookie', '__session=active-token')
      .expect(404);
    expect(res.body.message).toBe('ไม่พบสัญญา');
    expect(portal.findContractForCustomer).toHaveBeenCalledWith('other-contract', 'c-1');
    expect(contractPayment.assertNoPendingBankRefundForPayoff).not.toHaveBeenCalled();
    expect(contractPayment.getEarlyPayoffQuote).not.toHaveBeenCalled();
  });

  it('ดาวน์โหลดด้วย cookie: ตรวจเจ้าของด้วยรหัสลูกค้าใน session · ไม่ใช่เจ้าของ = 404 · ไม่มี session = 401 · no-store', async () => {
    portal.resolveDownloadDocumentId.mockImplementation(
      async (customerId: string, _kind: string, id: string) => {
        if (id === 'other') throw new NotFoundException('ไม่พบสัญญา');
        return `doc-${customerId}`;
      },
    );
    documents.getDocumentStream.mockImplementation(async () => ({
      stream: Readable.from([Buffer.from('%PDF-1.4 test')]),
      filename: 'สัญญา.pdf',
      contentType: 'application/pdf',
    }));
    portal.assertOwnSaleReceipt.mockResolvedValue(undefined);
    saleReceipts.generate.mockResolvedValue({ pdf: Buffer.from('%PDF-sale'), saleNumber: 'S-1' });
    const get = (path: string, cookie = true) => {
      const r = request(app.getHttpServer()).get(`/api/shop/account/${path}`);
      return cookie ? r.set('Cookie', '__session=active-token') : r;
    };

    await get('contracts/con-1/document', false).expect(401);
    const doc = await get('contracts/con-1/document').expect(200);
    expect(doc.headers['content-type']).toContain('application/pdf');
    expect(doc.headers['cache-control']).toContain('no-store');
    expect(portal.resolveDownloadDocumentId).toHaveBeenCalledWith(
      'c-1',
      'contract-document',
      'con-1',
    );
    expect(documents.getDocumentStream).toHaveBeenCalledWith('doc-c-1');
    await get('contracts/other/document').expect(404);

    await get('receipts/r-1/download').expect(200);
    expect(portal.resolveDownloadDocumentId).toHaveBeenCalledWith('c-1', 'receipt', 'r-1');

    const sale = await get('sales/s-1/receipt').expect(200);
    expect(sale.headers['cache-control']).toContain('no-store');
    expect(portal.assertOwnSaleReceipt).toHaveBeenCalledWith('c-1', 's-1');
    expect(saleReceipts.generate).toHaveBeenCalledWith('s-1', null);
    await get('sales/s-1/receipt', false).expect(401);
  });

  describe('ดาวน์โหลด — สตรีมจาก storage (รีวิว Task 9)', () => {
    const get = (path: string) =>
      request(app.getHttpServer())
        .get(`/api/shop/account/${path}`)
        .set('Cookie', '__session=active-token');

    beforeEach(() => {
      portal.resolveDownloadDocumentId.mockResolvedValue('doc-1');
    });

    it('สตรีมพังก่อนส่งข้อมูล = 503 JSON ไม่ทำให้โปรเซสล้ม', async () => {
      documents.getDocumentStream.mockResolvedValueOnce({
        stream: new Readable({
          read() {
            this.destroy(new Error('storage down'));
          },
        }),
        filename: 'สัญญา.pdf',
        contentType: 'application/pdf',
      });
      const res = await get('contracts/con-1/document').expect(503);
      expect(String(res.body.message)).toContain('ดาวน์โหลดเอกสารไม่สำเร็จ');
      expect(res.headers['content-disposition']).toBeUndefined();
    });

    it('สตรีมพังหลังส่งข้อมูลแล้ว = ตัดการเชื่อมต่อ (ไม่ค้าง)', async () => {
      let sent = false;
      documents.getDocumentStream.mockResolvedValueOnce({
        stream: new Readable({
          read() {
            if (!sent) {
              sent = true;
              this.push(Buffer.alloc(1024, 1));
            } else {
              setTimeout(() => this.destroy(new Error('mid-transfer')), 20);
            }
          },
        }),
        filename: 'สัญญา.pdf',
        contentType: 'application/pdf',
      });
      await expect(get('contracts/con-1/document').buffer(true)).rejects.toBeDefined();
    });

    it('ลูกค้าตัดการเชื่อมต่อ = ทำลายสตรีมต้นทาง', async () => {
      const source = new Readable({ read() {} });
      source.push(Buffer.alloc(1024, 1));
      documents.getDocumentStream.mockResolvedValueOnce({
        stream: source,
        filename: 'สัญญา.pdf',
        contentType: 'application/pdf',
      });
      const server = app.getHttpServer();
      if (!server.listening) await new Promise<void>((r) => server.listen(0, r));
      const { port } = server.address() as AddressInfo;
      await new Promise<void>((resolve, reject) => {
        const req = http.get(
          {
            port,
            path: '/api/shop/account/contracts/con-1/document',
            headers: { Cookie: '__session=active-token' },
          },
          (res) => {
            res.once('data', () => {
              req.destroy();
              resolve();
            });
          },
        );
        req.on('error', () => undefined);
        setTimeout(() => reject(new Error('no data')), 3000);
      });
      await new Promise((r) => setTimeout(r, 150));
      expect(source.destroyed).toBe(true);
    });

    it('เอกสารที่ไม่ใช่ PDF (HTML เก่า) = attachment · PDF = inline', async () => {
      documents.getDocumentStream.mockImplementationOnce(async () => ({
        stream: Readable.from([Buffer.from('<script>1</script>')]),
        filename: 'สัญญา.html',
        contentType: 'text/html',
      }));
      const html = await get('contracts/con-1/document').expect(200);
      expect(html.headers['content-disposition']).toMatch(/^attachment;/);
      documents.getDocumentStream.mockImplementationOnce(async () => ({
        stream: Readable.from([Buffer.from('%PDF')]),
        filename: 'สัญญา.pdf',
        contentType: 'application/pdf',
      }));
      const pdf = await get('contracts/con-1/document').expect(200);
      expect(pdf.headers['content-disposition']).toMatch(/^inline;/);
    });

    it('ใบเสร็จขายสดที่ไม่ใช่ของเขา (assertOwnSaleReceipt ปฏิเสธ) = 404 ไม่สร้าง PDF', async () => {
      portal.assertOwnSaleReceipt.mockRejectedValueOnce(new NotFoundException('ไม่พบใบเสร็จ'));
      await get('sales/other/receipt').expect(404);
      expect(saleReceipts.generate).not.toHaveBeenCalled();
    });
  });
});
