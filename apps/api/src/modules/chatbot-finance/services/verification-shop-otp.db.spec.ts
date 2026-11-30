/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/chatbot-finance/services/verification-shop-otp.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — รหัส SMS ของหน้าร้านบน Postgres จริง (VerificationService ตัวเดียวกับ LINE · เจ้าของคำขอ `shop:<id แถว PENDING>`):
 *  1. คำตอบเหมือนกันทุกไบต์ เบอร์มี/ไม่มี + รอเวลาตอบขั้นต่ำ
 *  2. ผิด 3 ครั้ง = ล็อก รหัสถูกก็ใช้ไม่ได้
 *  3. 3 รหัส/ลูกค้า/วัน (แยกจาก LINE) — ครั้งที่ 4 ไม่ส่ง SMS · LINE ของลูกค้าคนเดียวกันยังได้ SMS
 *  4. งบหมด = 429 ข้อความเดียวทุกเบอร์ ไม่ส่ง SMS
 *  5. ถึง 80% แจ้งเจ้าของครั้งเดียว
 *  6. ส่ง SMS ไม่สำเร็จ = คืนงบเสมอ · คืนโควตาลูกค้าเฉพาะเมื่อรหัสยังไม่ถูกเดา
 *  7. เบอร์ซ้ำ = ลูกค้าที่สร้างก่อน ทั้งหน้าร้านและ LINE
 *  8. ยืนยันผ่านไม่ผูกอะไรกับ LINE และไม่ลบแถว OTP (ผู้เรียกลบใน tx ของ session)
 *  9. เบอร์ของลูกค้าเปลี่ยนระหว่างขอกับยืนยัน = ไม่ผ่าน
 * เขียน/ลบแถวจริง — ฐานต้องชื่อ test_db หรือลงท้าย _test · แถวงบ `otp-quota:shop-sms-budget` และค่าตั้ง `shop_otp_daily_sms_budget`
 * เป็นของทั้งฐาน — สเปคล้างก่อนทุกเทสและหลังจบ
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { VerificationService } from './verification.service';
import {
  SHOP_OTP_BUDGET_EXHAUSTED_CODE,
  SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE,
  SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY,
  SHOP_OTP_QUOTA_KEY_PREFIX,
  SHOP_OTP_SMS_BUDGET_KEY,
  shopOtpSubjectKey,
} from './shop-otp-policy';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';

const prisma = new PrismaClient();
const tag = `shotp-${Date.now()}`;
const digits = () => String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8);
const customerIds: string[] = [];
let seq = 0;
const pending = () => `${tag}-p${++seq}`;

const sms = { sendSmsFromQueue: jest.fn().mockResolvedValue(undefined) };
const staffNotify = { notify: jest.fn().mockResolvedValue({}) };
let verification: VerificationService;

const lastOtp = () => (sms.sendSmsFromQueue.mock.calls.at(-1)?.[1] as string).match(/(\d{6})/)![1];
const wrongOf = (otp: string) => String((Number(otp) + 1) % 1_000_000).padStart(6, '0');
const settle = () => verification._settleSmsDispatchesForTests();
const setBudget = (value: string) =>
  prisma.systemConfig.upsert({
    where: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY },
    create: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY, value },
    update: { value, deletedAt: null },
  });
const budgetUsed = async () =>
  (await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: SHOP_OTP_SMS_BUDGET_KEY } }))
    ?.attempts ?? 0;

async function customer(phone: string, createdAt?: Date, id?: string) {
  const c = await prisma.customer.create({
    data: {
      ...(id ? { id } : {}),
      name: `ทดสอบ ${tag} ${customerIds.length}`,
      phone,
      ...(createdAt ? { createdAt } : {}),
    },
  });
  customerIds.push(c.id);
  return c;
}

beforeAll(() => {
  assertTestDatabase();
  verification = new VerificationService(
    prisma as never,
    sms as never,
    { isEnabled: jest.fn().mockResolvedValue(false) } as never,
    { log: jest.fn().mockResolvedValue(undefined) } as never,
    undefined,
    undefined,
    undefined,
    staffNotify as never,
  );
  verification._setResponseFloorForTests(0);
});

beforeEach(async () => {
  sms.sendSmsFromQueue.mockReset().mockResolvedValue(undefined);
  staffNotify.notify.mockClear();
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      OR: [
        { lineUserId: { contains: tag } },
        { lineUserId: SHOP_OTP_SMS_BUDGET_KEY },
        { customerId: { in: customerIds } },
      ],
    },
  });
  await prisma.systemConfig.deleteMany({ where: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY } });
});

afterAll(async () => {
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      OR: [
        { lineUserId: { contains: tag } },
        { lineUserId: SHOP_OTP_SMS_BUDGET_KEY },
        { customerId: { in: customerIds } },
      ],
    },
  });
  await prisma.systemConfig.deleteMany({ where: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY } });
  await prisma.customerLineLink.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

it('1. เบอร์มี/ไม่มี ได้คำตอบเดียวกัน · รอเวลาตอบขั้นต่ำ 1 วินาที', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  verification._setResponseFloorForTests(1000);
  try {
    const t0 = Date.now();
    const known = await verification.requestShopOtp({ pendingSessionId: pending(), phone });
    const t1 = Date.now();
    const unknown = await verification.requestShopOtp({
      pendingSessionId: pending(),
      phone: `06${digits()}`,
    });
    const t2 = Date.now();
    expect(Object.keys(known)).toEqual(Object.keys(unknown));
    expect(known.expiresInSeconds).toBe(unknown.expiresInSeconds);
    expect(t1 - t0).toBeGreaterThanOrEqual(990);
    expect(t2 - t1).toBeGreaterThanOrEqual(990);
  } finally {
    verification._setResponseFloorForTests(0);
  }
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(1);
});

it('2. ผิด 3 ครั้ง = ล็อก รหัสถูกก็ใช้ไม่ได้', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const otp = lastOtp();
  for (let i = 0; i < 3; i++) {
    await expect(
      verification.verifyShopOtp({ pendingSessionId: p, otp: wrongOf(otp) }),
    ).rejects.toThrow();
  }
  await expect(verification.verifyShopOtp({ pendingSessionId: p, otp })).rejects.toThrow(
    /ใส่ OTP ผิดครบ 3 ครั้งแล้ว/,
  );
});

it('3. 3 รหัส/ลูกค้า/วัน — ครั้งที่ 4 ไม่ส่ง SMS · LINE ยังได้ SMS (คนละเพดาน)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  for (let i = 0; i < 4; i++) {
    await verification.requestShopOtp({ pendingSessionId: pending(), phone });
  }
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(3);
  const quota = await prisma.chatbotOtpRequest.findUnique({
    where: { lineUserId: `${SHOP_OTP_QUOTA_KEY_PREFIX}${c.id}` },
  });
  expect(quota?.attempts).toBe(3);

  await verification.requestOtp({ lineUserId: `U${tag}-line3`, phone });
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(4);
});

it('4. งบหมด = 429 ข้อความเดียวทุกเบอร์ ไม่ส่ง SMS', async () => {
  await setBudget('1');
  const phoneA = `09${digits()}`;
  const phoneB = `09${digits()}`;
  await customer(phoneA);
  await customer(phoneB);
  await verification.requestShopOtp({ pendingSessionId: pending(), phone: phoneA });
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(1);

  for (const phone of [phoneB, `06${digits()}`]) {
    const err = await verification
      .requestShopOtp({ pendingSessionId: pending(), phone })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(429);
    expect((err as HttpException).getResponse()).toEqual({
      code: SHOP_OTP_BUDGET_EXHAUSTED_CODE,
      message: SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE,
    });
  }
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(1);

  await setBudget('0');
  await expect(
    verification.requestShopOtp({ pendingSessionId: pending(), phone: phoneA }),
  ).rejects.toBeInstanceOf(HttpException);
});

it('5. ใช้งบถึง 80% แจ้งเจ้าของครั้งเดียว', async () => {
  await setBudget('5');
  const a = `09${digits()}`;
  const b = `09${digits()}`;
  await customer(a);
  await customer(b);
  for (const phone of [a, a, a, b, b]) {
    await verification.requestShopOtp({ pendingSessionId: pending(), phone });
  }
  await settle();
  expect(await budgetUsed()).toBe(5);
  expect(staffNotify.notify).toHaveBeenCalledTimes(1);
  expect(staffNotify.notify.mock.calls[0][0]).toBe('shop.otp_budget');
  expect(staffNotify.notify.mock.calls[0][1]).toMatchObject({
    title: 'งบรหัส SMS หน้าร้านใช้ไปแล้ว 80%',
  });
});

it('6. ส่ง SMS ไม่สำเร็จ = คืนงบเสมอ · คืนโควตาลูกค้าเฉพาะเมื่อรหัสยังไม่ถูกเดา', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const quotaKey = `${SHOP_OTP_QUOTA_KEY_PREFIX}${c.id}`;

  sms.sendSmsFromQueue.mockRejectedValueOnce(new Error('provider down'));
  await verification.requestShopOtp({ pendingSessionId: pending(), phone });
  await settle();
  expect(await budgetUsed()).toBe(0);
  expect(
    (await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: quotaKey } }))?.attempts,
  ).toBe(0);

  let fail!: (e: Error) => void;
  sms.sendSmsFromQueue.mockImplementationOnce(
    () => new Promise((_resolve, reject) => (fail = reject)),
  );
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await expect(
    verification.verifyShopOtp({ pendingSessionId: p, otp: '000000' }),
  ).rejects.toThrow();
  fail(new Error('provider down'));
  await settle();
  expect(await budgetUsed()).toBe(0);
  expect(
    (await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: quotaKey } }))?.attempts,
  ).toBe(1);
});

it('6ข. ยิงพร้อมกัน: งบ 3 = ส่ง SMS 3 ข้อความพอดี · ที่เหลือได้คำตอบปกติ (แถวหลอก) หรือ 429 งบหมด (review m2c)', async () => {
  await setBudget('3');
  const phones = Array.from({ length: 6 }, () => `09${digits()}`);
  for (const phone of phones) await customer(phone);
  // คนละแถว PENDING = คนละล็อก ⇒ ทำงานพร้อมกันจริง · ตัวกันคือ updateManyAndReturn `attempts < budget` ของแถวงบ
  const results = await Promise.allSettled(
    phones.map((phone) => verification.requestShopOtp({ pendingSessionId: pending(), phone })),
  );
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(3);
  expect(await budgetUsed()).toBe(3);
  for (const r of results) {
    if (r.status === 'rejected') {
      expect(r.reason).toBeInstanceOf(HttpException);
      expect((r.reason as HttpException).getStatus()).toBe(429);
    }
  }
});

it('6ค. ลูกค้าคนเดียว 5 คำขอพร้อมกัน = SMS ไม่เกิน 3 (เพดานต่อลูกค้า) · ทุกคำขอได้คำตอบเดียวกัน (review m2c)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      verification.requestShopOtp({ pendingSessionId: pending(), phone }),
    ),
  );
  await settle();
  expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(3);
  expect(
    (
      await prisma.chatbotOtpRequest.findUnique({
        where: { lineUserId: `${SHOP_OTP_QUOTA_KEY_PREFIX}${c.id}` },
      })
    )?.attempts,
  ).toBe(3);
});

it('7. เบอร์ซ้ำ = ลูกค้าที่สร้างก่อน ทั้งหน้าร้านและ LINE (แทรกคนใหม่ก่อน — ลำดับแทรกต้องไม่ใช่ตัวตัดสิน)', async () => {
  const phone = `09${digits()}`;
  // แทรกคนที่ใหม่กว่าก่อน — ถ้าไม่มี orderBy ฐานข้อมูลคืนตามลำดับแทรก = ได้คนใหม่ (ผิด)
  await customer(phone, new Date('2026-06-01T00:00:00.000Z'));
  const older = await customer(phone, new Date('2026-01-01T00:00:00.000Z'));
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const res = await verification.verifyShopOtp({ pendingSessionId: p, otp: lastOtp() });
  expect(res.customerId).toBe(older.id);

  const line = `U${tag}-dup`;
  await verification.requestOtp({ lineUserId: line, phone });
  const row = await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: line } });
  expect(row?.customerId).toBe(older.id);
});

it('7ข. เบอร์ซ้ำ createdAt เท่ากัน = id ที่น้อยกว่าชนะ (แทรก id ใหญ่ก่อน)', async () => {
  const phone = `09${digits()}`;
  const same = new Date('2026-03-01T00:00:00.000Z');
  const big = `ffffffff-${tag.slice(-4).padStart(4, '0')}-4000-8000-000000000002`;
  const small = `00000000-${tag.slice(-4).padStart(4, '0')}-4000-8000-000000000001`;
  await customer(phone, same, big);
  await customer(phone, same, small);
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const res = await verification.verifyShopOtp({ pendingSessionId: p, otp: lastOtp() });
  expect(res.customerId).toBe(small);

  const line = `U${tag}-dup2`;
  await verification.requestOtp({ lineUserId: line, phone });
  const row = await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: line } });
  expect(row?.customerId).toBe(small);
});

it('3ข. ตัวนับหน้าร้านกับ LINE แยกกัน — ขอช่องหนึ่งไม่แตะคีย์ของอีกช่อง', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const attemptsOf = async (key: string) =>
    (await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: key } }))?.attempts ?? null;
  const lineUser = `U${tag}-sep`;
  const lineKeys = [
    `otp-quota:customer:${c.id}`,
    `otp-quota:customer:${c.id}:line:${lineUser}`,
    `otp-quota:line:${lineUser}`,
  ];
  const shopKey = `${SHOP_OTP_QUOTA_KEY_PREFIX}${c.id}`;

  await verification.requestShopOtp({ pendingSessionId: pending(), phone });
  await settle();
  expect(await attemptsOf(shopKey)).toBe(1);
  for (const k of lineKeys) expect(await attemptsOf(k)).toBeNull();

  await verification.requestOtp({ lineUserId: lineUser, phone });
  await settle();
  expect(await attemptsOf(shopKey)).toBe(1); // ไม่ขยับ
  expect(await attemptsOf(lineKeys[0])).toBe(1);
  expect(await attemptsOf(lineKeys[1])).toBe(1);
});

it('8. ยืนยันผ่านไม่ผูก LINE และไม่ลบแถว OTP', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const res = await verification.verifyShopOtp({ pendingSessionId: p, otp: lastOtp() });
  expect(res).toMatchObject({ customerId: c.id, customerPhone: phone });
  expect(await prisma.customerLineLink.count({ where: { customerId: c.id } })).toBe(0);
  const row = await prisma.chatbotOtpRequest.findUnique({
    where: { lineUserId: shopOtpSubjectKey(p) },
  });
  expect(row?.id).toBe(res.otpRowId);
});

it('9. เบอร์ของลูกค้าเปลี่ยนระหว่างขอกับยืนยัน = ไม่ผ่าน และทิ้งรหัส', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const otp = lastOtp();
  await prisma.customer.update({ where: { id: c.id }, data: { phone: `08${digits()}` } });
  await expect(verification.verifyShopOtp({ pendingSessionId: p, otp })).rejects.toThrow(
    'ไม่พบข้อมูลลูกค้า',
  );
  expect(
    await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: shopOtpSubjectKey(p) } }),
  ).toBeNull();
});
