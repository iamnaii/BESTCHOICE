/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-account/__tests__/shop-account.e2e.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 (Revision 2 · review m2d) — HTTP จริง (`configureApp` + `CsrfGuard` กลาง) บน Postgres จริง · ไม่ mock session /
 * VerificationService / CustomerPortalService / guard (SMS จำลองอย่างเดียว): otp/request → otp/verify (รหัสจาก SMS) → GET contracts ด้วย cookie →
 * พนักงานยกเลิกทุกเครื่อง → 401 "ยืนยันตัวตนอีกครั้ง" · cookie PENDING อ่านข้อมูลไม่ได้
 * เขียนแถวจริง (audit_logs ลบไม่ได้) — ฐานต้องชื่อ test_db หรือลงท้าย _test
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { configureApp } from '../../../app.setup';
import { CsrfGuard } from '../../../guards/csrf.guard';
import { PrismaService } from '../../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { VerificationService } from '../../chatbot-finance/services/verification.service';
import {
  SHOP_OTP_QUOTA_KEY_PREFIX,
  SHOP_OTP_SMS_BUDGET_KEY,
} from '../../chatbot-finance/services/shop-otp-policy';
import { ContractPaymentService } from '../../contracts/contract-payment.service';
import { CustomerQueryService } from '../../customers/services/customer-query.service';
import { CustomerWriteService } from '../../customers/services/customer-write.service';
import { LiffAfterSalesService } from '../../line-oa/liff-after-sales.service';
import { LiffWarrantyService } from '../../line-oa/liff-warranty.service';
import { CustomerPortalService } from '../../line-oa/services/customer-portal.service';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { ShopAccountSessionService } from '../shop-account-session.service';
import { upsertSystemUser } from '../../../../prisma/seeds/collections-foundation.seed';

const prisma = new PrismaClient();
const tag = `shop-e2e-${Date.now()}`;
const xhr = { 'X-Requested-With': 'XMLHttpRequest' };
const sms = { sendSmsFromQueue: jest.fn().mockResolvedValue(undefined) };
const customerIds: string[] = [];
let app: INestApplication;
let verification: VerificationService;
let staffWrite: CustomerWriteService;
let staffId = '';

const lastOtp = () => (sms.sendSmsFromQueue.mock.calls.at(-1)?.[1] as string).match(/(\d{6})/)![1];
/** ค่า `__session` จาก Set-Cookie (cookie เป็น Secure — supertest ไม่เก็บให้เอง จึงส่งกลับด้วยมือ) */
const sessionCookieValue = (res: request.Response) => {
  const raw = ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => c.startsWith('__session='));
  return raw ? raw.split(';')[0].slice('__session='.length) : null;
};

beforeAll(async () => {
  assertTestDatabase();
  process.env.PII_HASH_SALT ||= 'shop-account-e2e-db-spec-salt-32chars';
  await upsertSystemUser(prisma);
  staffId = (
    await prisma.user.create({
      data: {
        email: `${tag}@test.local`,
        password: 'x',
        name: `พนักงาน ${tag}`,
        role: 'BRANCH_MANAGER',
      },
    })
  ).id;

  verification = new VerificationService(
    prisma as never,
    sms as never,
    { isEnabled: jest.fn().mockResolvedValue(false) } as never,
    { log: jest.fn() } as never,
  );
  verification._setResponseFloorForTests(0);
  const audit = new AuditService(prisma as never);
  const sessions = new ShopAccountSessionService(prisma as never, verification, audit);
  staffWrite = new CustomerWriteService(
    prisma as never,
    {} as never,
    new CustomerQueryService(prisma as never, {} as never, {} as never, {} as never),
    undefined,
    audit,
  );

  const mod = await Test.createTestingModule({
    controllers: [ShopAccountOtpController, ShopAccountController],
    providers: [
      { provide: PrismaService, useValue: prisma },
      { provide: ShopAccountSessionService, useValue: sessions },
      { provide: VerificationService, useValue: verification },
      { provide: CustomerPortalService, useValue: new CustomerPortalService(prisma as never) },
      { provide: LiffWarrantyService, useValue: {} },
      { provide: LiffAfterSalesService, useValue: {} },
      { provide: ContractPaymentService, useValue: {} },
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

beforeEach(async () => {
  sms.sendSmsFromQueue.mockClear();
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      OR: [
        { lineUserId: SHOP_OTP_SMS_BUDGET_KEY },
        { lineUserId: { startsWith: SHOP_OTP_QUOTA_KEY_PREFIX }, customerId: { in: customerIds } },
      ],
    },
  });
});

afterAll(async () => {
  await app?.close();
  await prisma.shopAccountSession.deleteMany({
    where: {
      OR: [{ customerId: { in: customerIds } }, { userAgent: { contains: 'node-superagent' } }],
    },
  });
  await prisma.chatbotOtpRequest.deleteMany({
    where: { OR: [{ customerId: { in: customerIds } }, { lineUserId: SHOP_OTP_SMS_BUDGET_KEY }] },
  });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

it('ยืนยันเบอร์ → ดูสัญญาด้วย cookie → พนักงานยกเลิกทุกเครื่อง → 401', async () => {
  const phone = `09${String(Date.now()).slice(-8)}`;
  const c = await prisma.customer.create({ data: { name: `ทดสอบ ${tag}`, phone } });
  customerIds.push(c.id);
  const server = app.getHttpServer();

  const requested = await request(server)
    .post('/api/shop/account/otp/request')
    .set(xhr)
    .send({ phone })
    .expect(201);
  const pendingToken = sessionCookieValue(requested);
  expect(pendingToken).toBeTruthy();
  await verification._settleSmsDispatchesForTests();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(1);

  // cookie PENDING อ่านข้อมูลไม่ได้
  await request(server)
    .get('/api/shop/account/contracts')
    .set('Cookie', `__session=${pendingToken}`)
    .expect(401);

  const verified = await request(server)
    .post('/api/shop/account/otp/verify')
    .set(xhr)
    .set('Cookie', `__session=${pendingToken}`)
    .send({ otp: lastOtp(), remember: true })
    .expect(201);
  const activeToken = sessionCookieValue(verified);
  expect(activeToken).toBeTruthy();
  expect(activeToken).not.toBe(pendingToken);

  const contracts = await request(server)
    .get('/api/shop/account/contracts')
    .set('Cookie', `__session=${activeToken}`)
    .expect(200);
  expect(contracts.body.data.customer.name).toBe(c.name);
  expect(contracts.headers['cache-control']).toContain('no-store');

  await expect(staffWrite.revokeShopAccountSessionsByStaff(c.id, { id: staffId })).resolves.toEqual(
    {
      id: c.id,
      revokedCount: 1,
    },
  );
  const denied = await request(server)
    .get('/api/shop/account/contracts')
    .set('Cookie', `__session=${activeToken}`)
    .expect(401);
  expect(String(denied.body.message)).toContain('ยืนยันตัวตนอีกครั้ง');
});
