/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-account/__tests__/shop-account-pay.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — `POST /shop/account/pay` บน Postgres จริง (PaySolutionsIntentService + ContractPaymentService ตัวจริง · gateway จำลอง):
 * ค่างวด = งวดค้างเลขน้อยสุด (fifoUnpaidPaymentsArgs) แล้ว intent ทางเลขงวด · 1 แถวต่อครั้ง ไม่มีลิงก์ทิ้ง (review M1) · return URL หน้าร้าน
 * `/contract?ref=<แถวติดตาม>` · ยอดบนจอไม่ตรง = 400 ไม่เขียนแถว · สัญญาคนอื่น = 404 · สถานะสัญญานอก ACTIVE/OVERDUE/DEFAULT = 400 ทั้งสองแบบ (review M2) ·
 * ปิดยอด = ยอดของ server · #24 = ข้อความหน้าร้าน · QR ปิดยอดใบเดียว · เพดานแถวใช้ร่วมกับ LINE (หน้าร้าน 5 ครั้ง · LINE 3 ครั้งเท่าเดิม) ·
 * สถานะเฉพาะแถวของตัวเอง
 * ฐานสร้างด้วย `prisma migrate deploy` — สเปคสร้างผังบัญชี บริษัท FINANCE และผู้ใช้ระบบเอง (แบบ paysolutions.gateway-payoff.db.spec.ts)
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ContractStatus, Prisma, PrismaClient } from '@prisma/client';
import { randomBytes } from 'crypto';
import { seedFinanceCoa } from '../../../../prisma/seed-coa-finance';
import { bangkokCalendarParts, bangkokMidnight } from '../../../utils/date.util';
import { JournalAutoService } from '../../journal/journal-auto.service';
import { ContractActivation1ATemplate } from '../../journal/cpa-templates/contract-activation-1a.template';
import { EarlyPayoffJP4Template } from '../../journal/cpa-templates/early-payoff-jp4.template';
import { Vat60dayReversalTemplate } from '../../journal/cpa-templates/vat-60day-reversal.template';
import { ShopCollectSettlementTemplate } from '../../journal/cpa-templates/shop-collect-settlement.template';
import { EclStageReverseTemplate } from '../../journal/cpa-templates/ecl-stage-reverse.template';
import { ProductsService } from '../../products/products.service';
import { ReceiptIssuanceService } from '../../receipts/services/receipt-issuance.service';
import { ReceiptNumberService } from '../../receipts/services/receipt-number.service';
import { JourneyEntryWriter } from '../../customer-journey/journey-entry-writer.service';
import { ContractPaymentService } from '../../contracts/contract-payment.service';
import { PaySolutionsIntentService } from '../../paysolutions/services/paysolutions-intent.service';
import { PaySolutionsConfirmationService } from '../../paysolutions/services/paysolutions-confirmation.service';
import { PaymentLinkService } from '../../line-oa/payment-links/payment-link.service';
import {
  CustomerPortalService,
  PAYMENT_LINK_DAILY_LIMIT_MESSAGE,
} from '../../line-oa/services/customer-portal.service';
import { PENDING_BANK_REFUND_SHOP_MESSAGE } from '../../refunds/pending-bank-refund';
import { PAYOFF_NOT_ELIGIBLE_MESSAGE } from '../../paysolutions/payoff-quote-snapshot';
import {
  SHOP_CONTRACT_NOT_PAYABLE_MESSAGE,
  ShopAccountPaymentService,
} from '../shop-account-payment.service';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import type { ShopAccountPrincipal } from '../shop-account-session.util';

const prisma = new PrismaClient();
const stamp = `shpay-${Date.now().toString(36)}`;
let seq = 0;
let branchId = '';
let ownerId = '';
/** intent ตัวจริง + PaymentLinkService ตัวจริง — ใช้จำลองทาง LINE ในเทสเพดาน (ลิงก์ + แถวติดตาม = 2 แถว/ครั้ง) */
let intent: PaySolutionsIntentService;
let paymentLinks: PaymentLinkService;
const linkRows = (contractId: string) => prisma.paymentLink.count({ where: { contractId } });
const createUiPayment = jest.fn(async (_payload: { amount: number; returnUrl: string }) => ({
  gatewayResponse: {},
  paymentUrl: 'https://gw.test/pay',
}));
const gateway = {
  getMerchantId: async () => 'M-TEST',
  getTerminalId: async () => 'T-TEST',
  createUiPayment,
};
let service: ShopAccountPaymentService;
let portal: CustomerPortalService;

const principalOf = (customerId: string): ShopAccountPrincipal => ({
  sessionId: 's',
  customerId,
  customerName: 'ลูกค้า',
  expiresAt: new Date(Date.now() + 3_600_000),
  remember: true,
});

function dueIn(months: number): Date {
  const { year, month, day } = bangkokCalendarParts(new Date());
  return bangkokMidnight(year, month + months, day);
}

/**
 * สัญญา 17,000/12 ยังไม่จ่าย + 1A (ตัวอย่างทองของ accounting.md — ยอดปิด 15,189.98 ที่ส่วนลด 50%) · ลูกค้าไม่ผูก LINE ·
 * `status` = เปลี่ยนสถานะหลัง 1A (เทสด่านสถานะ) · `CANCELED` ลบแถวงวดแบบเดียวกับการยกเลิกสัญญาจริง (accounting.md "ยกเลิกสัญญา")
 */
async function createContract(opts: { status?: ContractStatus } = {}) {
  const label = `${stamp}-${++seq}`;
  const customer = await prisma.customer.create({ data: { name: `ทดสอบระบบ ${label}` } });
  const product = await prisma.product.create({
    data: {
      name: `spec ${label}`,
      brand: 'Apple',
      model: 'iPhone 15',
      category: 'PHONE_NEW',
      costPrice: new Prisma.Decimal('8000.00'),
      branchId,
      imeiSerial: `IMEI-${label}`,
    },
  });
  const contract = await prisma.contract.create({
    data: {
      contractNumber: `CT-${label}`,
      customerId: customer.id,
      productId: product.id,
      branchId,
      salespersonId: ownerId,
      planType: 'STORE_WITH_INTEREST',
      sellingPrice: new Prisma.Decimal('12000.00'),
      downPayment: new Prisma.Decimal('2000.00'),
      financedAmount: new Prisma.Decimal('10000.00'),
      interestRate: new Prisma.Decimal('0.6000'),
      totalMonths: 12,
      interestTotal: new Prisma.Decimal('6000.00'),
      storeCommission: new Prisma.Decimal('1000.00'),
      vatAmount: new Prisma.Decimal('1190.00'),
      vatPct: new Prisma.Decimal('0.0700'),
      monthlyPayment: new Prisma.Decimal('1515.83'),
      status: 'ACTIVE',
    },
  });
  for (let installmentNo = 1; installmentNo <= 12; installmentNo++) {
    const dueDate = dueIn(installmentNo);
    await prisma.installmentSchedule.create({
      data: {
        contractId: contract.id,
        installmentNo,
        dueDate,
        principal: new Prisma.Decimal('833.33'),
        interest: new Prisma.Decimal('500.00'),
        amountDue: new Prisma.Decimal('1515.83'),
      },
    });
    await prisma.payment.create({
      data: {
        contractId: contract.id,
        installmentNo,
        dueDate,
        amountDue: new Prisma.Decimal('1515.83'),
        status: 'PENDING',
      },
    });
  }
  const journal = new JournalAutoService(prisma as never);
  await new ContractActivation1ATemplate(journal, prisma as never).execute(contract.id);
  if (opts.status) {
    await prisma.contract.update({ where: { id: contract.id }, data: { status: opts.status } });
    if (opts.status === 'CANCELED') {
      await prisma.payment.updateMany({
        where: { contractId: contract.id },
        data: { deletedAt: new Date() },
      });
    }
  }
  return {
    contractId: contract.id,
    contractNumber: contract.contractNumber,
    customerId: customer.id,
  };
}

beforeAll(async () => {
  assertTestDatabase();
  process.env.SHOP_BASE_URL = 'https://shop.test';
  await seedFinanceCoa(prisma);
  if (
    !(await prisma.companyInfo.findFirst({ where: { companyCode: 'FINANCE', deletedAt: null } }))
  ) {
    await prisma.companyInfo.create({
      data: {
        nameTh: 'BESTCHOICE FINANCE',
        taxId: '0000000000002',
        companyCode: 'FINANCE',
        address: '1 Finance Rd.',
        directorName: 'Test Director',
        vatRegistered: true,
        vatRate: new Prisma.Decimal('0.0700'),
      },
    });
  }
  if (!(await prisma.user.findFirst({ where: { email: 'admin@bestchoice.com' } }))) {
    await prisma.user.create({
      data: { email: 'admin@bestchoice.com', password: 'x', name: 'admin', role: 'OWNER' },
    });
  }
  ownerId = (
    await prisma.user.create({
      data: {
        email: `${stamp}-owner@bestchoice.test`,
        password: 'x',
        name: 'owner',
        role: 'OWNER',
      },
    })
  ).id;
  branchId = (await prisma.branch.create({ data: { name: `${stamp} สาขา` } })).id;

  const journal = new JournalAutoService(prisma as never);
  const vat60 = new Vat60dayReversalTemplate(journal, prisma as never);
  const contractPayment = new ContractPaymentService(
    prisma as never,
    new ProductsService(prisma as never),
    journal,
    new EarlyPayoffJP4Template(journal, prisma as never, vat60),
    new ShopCollectSettlementTemplate(journal, prisma as never),
    new ReceiptIssuanceService(
      prisma as never,
      undefined,
      new ReceiptNumberService(prisma as never),
    ) as never,
    new EclStageReverseTemplate(journal, prisma as never),
    new JourneyEntryWriter(prisma as never),
  );
  const config = { get: (_k: string, def?: string) => def ?? '' };
  intent = new PaySolutionsIntentService(
    gateway as never,
    prisma as never,
    {} as never,
    config as never,
    contractPayment,
  );
  const confirmation = new PaySolutionsConfirmationService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
  );
  portal = new CustomerPortalService(prisma as never);
  paymentLinks = new PaymentLinkService(
    config as never,
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
  );
  service = new ShopAccountPaymentService(prisma as never, portal, {
    createPaymentIntent: intent.createPaymentIntent.bind(intent),
    getPaymentStatus: confirmation.getPaymentStatus.bind(confirmation),
  } as never);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(() => {
  createUiPayment.mockClear();
});

it('ค่างวด: งวดค้างเลขน้อยสุด · intent ทางเลขงวด · 1 แถวต่อครั้ง (ไม่มีลิงก์ทิ้ง) · กลับหน้าร้าน /contract?ref=<แถวติดตาม>', async () => {
  const f = await createContract();
  const res = await service.createPayment(principalOf(f.customerId), {
    contractId: f.contractId,
    purpose: 'INSTALLMENT',
    expectedAmount: 1515.83,
  });
  expect(createUiPayment).toHaveBeenCalledTimes(1);
  const payload = createUiPayment.mock.calls[0][0];
  expect(payload.amount).toBe(1515.83);
  expect(payload.returnUrl).toBe(`https://shop.test/contract?ref=${res.trackingId}`);
  expect(res).toMatchObject({ paymentUrl: 'https://gw.test/pay', amount: 1515.83 });
  const tracking = await prisma.paymentLink.findUniqueOrThrow({
    where: { id: res.trackingId },
    include: { payment: true },
  });
  expect(tracking.purpose).toBe('INSTALLMENT');
  expect(tracking.payment?.installmentNo).toBe(1);
  // review M1: แถวเดียวของสัญญา = แถวติดตาม (ไม่มีลิงก์ /pay/:token ค้าง ACTIVE)
  expect(await linkRows(f.contractId)).toBe(1);
});

it('ค่างวด: งวด 1 ชำระแล้ว → เลือกงวด 2 (review m2e)', async () => {
  const f = await createContract();
  await prisma.payment.updateMany({
    where: { contractId: f.contractId, installmentNo: 1 },
    data: { status: 'PAID', amountPaid: new Prisma.Decimal('1515.83'), paidDate: new Date() },
  });
  const res = await service.createPayment(principalOf(f.customerId), {
    contractId: f.contractId,
    purpose: 'INSTALLMENT',
    expectedAmount: 1515.83,
  });
  const tracking = await prisma.paymentLink.findUniqueOrThrow({
    where: { id: res.trackingId },
    include: { payment: true },
  });
  expect(tracking.payment?.installmentNo).toBe(2);
});

it('ค่างวด: ยอดบนจอไม่ตรง = 400 ไม่ถึง gateway ไม่เขียนแถวใด · สัญญาคนอื่น = 404', async () => {
  const f = await createContract();
  const g = await createContract();
  await expect(
    service.createPayment(principalOf(f.customerId), {
      contractId: f.contractId,
      purpose: 'INSTALLMENT',
      expectedAmount: 1500,
    }),
  ).rejects.toThrow(/ยอดค่างวดเปลี่ยนแล้ว.*1,515\.83/);
  expect(await linkRows(f.contractId)).toBe(0);
  await expect(
    service.createPayment(principalOf(f.customerId), {
      contractId: g.contractId,
      purpose: 'INSTALLMENT',
      expectedAmount: 1515.83,
    }),
  ).rejects.toBeInstanceOf(NotFoundException);
  expect(await linkRows(g.contractId)).toBe(0);
  expect(createUiPayment).not.toHaveBeenCalled();
});

it('สถานะสัญญานอก ACTIVE/OVERDUE/DEFAULT = 400 ทั้งค่างวดและปิดยอด · ไม่เขียนแถว ไม่ถึง gateway (review M2)', async () => {
  for (const status of ['COMPLETED', 'CANCELED'] as const) {
    const f = await createContract({ status });
    const p = principalOf(f.customerId);
    await expect(
      service.createPayment(p, {
        contractId: f.contractId,
        purpose: 'INSTALLMENT',
        expectedAmount: 1515.83,
      }),
    ).rejects.toThrow(new BadRequestException(SHOP_CONTRACT_NOT_PAYABLE_MESSAGE));
    await expect(
      service.createPayment(p, {
        contractId: f.contractId,
        purpose: 'PAYOFF',
        expectedAmount: 15189.98,
      }),
    ).rejects.toThrow(new BadRequestException(PAYOFF_NOT_ELIGIBLE_MESSAGE));
    expect(await linkRows(f.contractId)).toBe(0);
  }
  expect(createUiPayment).not.toHaveBeenCalled();
});

it('ปิดยอด: ยอดของ server · ยอดบนจอเก่า = 400 ข้อความหน้าร้าน (ไม่อ้างหน้าจอ LINE) · QR ปิดยอดใบเดียว', async () => {
  const f = await createContract();
  const p = principalOf(f.customerId);
  const stale = service.createPayment(p, {
    contractId: f.contractId,
    purpose: 'PAYOFF',
    expectedAmount: 100,
  });
  await expect(stale).rejects.toThrow(/ยอดปิดสัญญาเปลี่ยนแล้ว.*15,189\.98/);
  await expect(
    service.createPayment(p, { contractId: f.contractId, purpose: 'PAYOFF', expectedAmount: 100 }),
  ).rejects.not.toThrow(/กลับไปดูสัญญา/);

  const res = await service.createPayment(p, {
    contractId: f.contractId,
    purpose: 'PAYOFF',
    expectedAmount: 15189.98,
  });
  expect(createUiPayment.mock.calls.at(-1)![0].amount).toBe(15189.98);
  const tracking = await prisma.paymentLink.findUniqueOrThrow({ where: { id: res.trackingId } });
  expect(tracking.purpose).toBe('PAYOFF');
  expect(tracking.payoffQuote).toMatchObject({ totalPayoff: '15189.98' });

  const second = await service
    .createPayment(p, { contractId: f.contractId, purpose: 'PAYOFF', expectedAmount: 15189.98 })
    .catch((e: unknown) => e);
  expect(second).toBeInstanceOf(BadRequestException);
  expect((second as Error).message).toContain('มี QR ปิดยอดของสัญญานี้ที่สร้างไว้แล้ว');
  expect((second as Error).message).not.toContain('กลับไปดูสัญญา');
});

it('ปิดยอด: คำขอคืนเงินรอธนาคาร (#24) = ข้อความหน้าร้าน ไม่ถึง gateway', async () => {
  const f = await createContract();
  const pay = await prisma.payment.findFirstOrThrow({
    where: { contractId: f.contractId, installmentNo: 1 },
  });
  await prisma.refund.create({
    data: {
      contractId: f.contractId,
      paymentId: pay.id,
      amount: new Prisma.Decimal('100.00'),
      reason: `spec ${stamp}`,
      status: 'APPROVED',
      requestedById: ownerId,
      approvedAt: new Date(),
    },
  });
  await expect(
    service.createPayment(principalOf(f.customerId), {
      contractId: f.contractId,
      purpose: 'PAYOFF',
      expectedAmount: 15189.98,
    }),
  ).rejects.toThrow(new BadRequestException(PENDING_BANK_REFUND_SHOP_MESSAGE));
  expect(createUiPayment).not.toHaveBeenCalled();
});

it('เพดานหน้าร้าน: ค่างวด 5 ครั้ง/24 ชม. (1 แถวต่อครั้ง) ครั้งที่ 6 = ข้อความเพดานเดิม · ด่านของ LINE เห็นแถวเดียวกัน', async () => {
  const f = await createContract();
  const p = principalOf(f.customerId);
  const body = {
    contractId: f.contractId,
    purpose: 'INSTALLMENT' as const,
    expectedAmount: 1515.83,
  };
  for (let i = 0; i < 5; i++) {
    await service.createPayment(p, body);
  }
  expect(await linkRows(f.contractId)).toBe(5);
  await expect(service.createPayment(p, body)).rejects.toThrow(PAYMENT_LINK_DAILY_LIMIT_MESSAGE);
  await expect(portal.assertPaymentLinkQuota(f.contractId)).rejects.toThrow(
    PAYMENT_LINK_DAILY_LIMIT_MESSAGE,
  );
  expect(createUiPayment).toHaveBeenCalledTimes(5);
});

it('เพดานของ LINE ไม่เปลี่ยน: ลิงก์ + แถวติดตาม = 2 แถว/ครั้ง ⇒ 3 ครั้ง/24 ชม.', async () => {
  const f = await createContract();
  const lineUserId = `U${randomBytes(16).toString('hex')}`;
  await prisma.customerLineLink.create({
    data: { customerId: f.customerId, lineUserId, channel: 'FINANCE' },
  });
  // ลำดับเดียวกับ LINE จริง: `liff/create-payment-link` (ตรวจเพดาน → createPaymentLink) แล้วหน้า /pay/:token ส่งเลขงวด + LINE
  for (let i = 0; i < 3; i++) {
    await portal.assertPaymentLinkQuota(f.contractId);
    const link = await paymentLinks.createPaymentLink(f.contractId);
    await intent.createPaymentIntent(f.contractId, link.amount, undefined, lineUserId, 1);
  }
  expect(await linkRows(f.contractId)).toBe(6);
  await expect(portal.assertPaymentLinkQuota(f.contractId)).rejects.toThrow(
    PAYMENT_LINK_DAILY_LIMIT_MESSAGE,
  );
});

it('สถานะ: เฉพาะแถวติดตามของลูกค้าใน session', async () => {
  const f = await createContract();
  const g = await createContract();
  const res = await service.createPayment(principalOf(f.customerId), {
    contractId: f.contractId,
    purpose: 'INSTALLMENT',
    expectedAmount: 1515.83,
  });
  // review m2b — allow-list: คำตอบ POST pay 3 คีย์ · สถานะ = PaymentStatusResult (`paysolutions-confirmation.service.ts:14-21`)
  expect(Object.keys(res).sort()).toEqual(['amount', 'paymentUrl', 'trackingId']);
  const status = await service.getPaymentStatus(principalOf(f.customerId), res.trackingId);
  expect(status).toMatchObject({ status: 'PENDING' });
  const STATUS_KEYS = ['paymentId', 'status', 'gatewayRef', 'gatewayStatus', 'amount', 'paidAt'];
  expect(Object.keys(status).filter((k) => !STATUS_KEYS.includes(k))).toEqual([]);
  await expect(service.getPaymentStatus(principalOf(g.customerId), res.trackingId)).rejects.toThrow(
    new NotFoundException('ไม่พบรายการชำระเงิน'),
  );
});
