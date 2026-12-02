/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-account/__tests__/shop-account-session.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — session หน้าร้านบน Postgres จริง (VerificationService + AuditService ตัวจริง):
 * ยืนยันผ่าน = แถว ACTIVE + audit ในนามผู้ใช้ระบบ · remember 30 วัน / ไม่ remember 12 ชม. · token PENDING ใช้ซ้ำ/ใช้อ่านไม่ได้ ·
 * PENDING หมดอายุ = ยืนยันไม่ได้ · ออกจากระบบ / ทุกเครื่อง / พนักงานยกเลิก (+ audit จริง) · ขอรหัสใหม่ด้วย cookie ACTIVE = ยกเลิกแถวนั้น ·
 * แก้เบอร์ (ทุกทาง) = ยกเลิกถาวร PHONE_CHANGED (เปลี่ยนกลับไม่ฟื้น) แต่เปลี่ยนแค่รูปแบบเบอร์ไม่หลุด · ลูกค้าถูกลบ = ยกเลิกถาวร
 * CUSTOMER_DELETED (กู้จากถังขยะไม่ฟื้น) · หมดอายุ = หลุด · lastSeenAt เขียนไม่เกินทุก 5 นาที · cron ลบเฉพาะ PENDING ที่หมดอายุเกิน 1 วัน
 * เขียนแถวจริง (audit_logs ลบไม่ได้ — ผู้ใช้ระบบที่สร้างอยู่ต่อในฐานทดสอบ) — ฐานต้องชื่อ test_db หรือลงท้าย _test
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { VerificationService } from '../../chatbot-finance/services/verification.service';
import {
  SHOP_OTP_QUOTA_KEY_PREFIX,
  SHOP_OTP_SMS_BUDGET_KEY,
} from '../../chatbot-finance/services/shop-otp-policy';
import { ShopAccountSessionService } from '../shop-account-session.service';
import { hashSessionToken, revokeShopAccountSessions } from '../shop-account-session.util';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import { upsertSystemUser } from '../../../../prisma/seeds/collections-foundation.seed';

const prisma = new PrismaClient();
const tag = `shsess-${Date.now()}`;
const digits = () => String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8);
const META = { ipHash: null, userAgent: 'jest' };
const customerIds: string[] = [];
const sms = { sendSmsFromQueue: jest.fn().mockResolvedValue(undefined) };
let verification: VerificationService;
let sessions: ShopAccountSessionService;
let systemUserId = '';

const lastOtp = () => (sms.sendSmsFromQueue.mock.calls.at(-1)?.[1] as string).match(/(\d{6})/)![1];

async function customer(phone: string) {
  const c = await prisma.customer.create({
    data: { name: `ทดสอบ ${tag} ${customerIds.length}`, phone },
  });
  customerIds.push(c.id);
  return c;
}

/** ขอรหัส → ยืนยัน เหมือน controller (cookie = token ที่ได้) · ล้างโควตา 3 รหัส/วันของลูกค้าในสเปคก่อน (บางเทสยืนยันหลายเครื่อง) */
async function signIn(phone: string, remember = true) {
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      lineUserId: { startsWith: SHOP_OTP_QUOTA_KEY_PREFIX },
      customerId: { in: customerIds },
    },
  });
  const pending = await sessions.ensurePendingSession(null, META);
  await verification.requestShopOtp({ pendingSessionId: pending.id, phone });
  await verification._settleSmsDispatchesForTests();
  const verified = await sessions.verify(pending.token, lastOtp(), remember, META);
  return { pending, ...verified };
}

beforeAll(async () => {
  assertTestDatabase();
  process.env.PII_HASH_SALT ||= 'shop-account-session-db-spec-salt-32chars';
  // review m7 — ใช้ตัวสร้างผู้ใช้ระบบตัวเดียวของ repo (แถว system@bestchoice.internal · idempotent) ห้ามสร้างแถวระบบแถวที่สอง ·
  // ผู้ใช้ที่ audit ใช้ = แถวระบบเก่าสุด (กติกาเดียวกับ logCustomerAudit) — ฐานทดสอบที่มีแถวระบบเก่ากว่าอยู่แล้วก็ยังตรง
  await upsertSystemUser(prisma);
  systemUserId = (
    await prisma.user.findFirstOrThrow({
      where: { isSystemUser: true, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    })
  ).id;
  verification = new VerificationService(
    prisma as never,
    sms as never,
    { isEnabled: jest.fn().mockResolvedValue(false) } as never,
    { log: jest.fn() } as never,
  );
  verification._setResponseFloorForTests(0);
  sessions = new ShopAccountSessionService(
    prisma as never,
    verification,
    new AuditService(prisma as never),
  );
});

beforeEach(async () => {
  sms.sendSmsFromQueue.mockClear();
  await prisma.chatbotOtpRequest.deleteMany({ where: { lineUserId: SHOP_OTP_SMS_BUDGET_KEY } });
});

afterAll(async () => {
  await prisma.shopAccountSession.deleteMany({
    where: { OR: [{ customerId: { in: customerIds } }, { userAgent: 'jest' }] },
  });
  await prisma.chatbotOtpRequest.deleteMany({
    where: { OR: [{ customerId: { in: customerIds } }, { lineUserId: SHOP_OTP_SMS_BUDGET_KEY }] },
  });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

it('ยืนยันผ่าน: แถว ACTIVE ใหม่ · PENDING ถูกปิด · แถว OTP ถูกลบ · audit ในนามผู้ใช้ระบบ', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const t0 = Date.now();
  const { pending, token, principal } = await signIn(phone, true);

  expect(principal).toMatchObject({ customerId: c.id, remember: true });
  expect(principal.expiresAt.getTime() - t0).toBeGreaterThan(30 * 86_400_000 - 60_000);
  const active = await prisma.shopAccountSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
  });
  expect(active).toMatchObject({
    status: 'ACTIVE',
    customerId: c.id,
    remember: true,
    deletedAt: null,
  });
  expect(active!.phoneHash).toMatch(/^[0-9a-f]{64}$/);
  const pendingRow = await prisma.shopAccountSession.findUnique({ where: { id: pending.id } });
  expect(pendingRow!.deletedAt).not.toBeNull();
  expect(
    await prisma.chatbotOtpRequest.count({ where: { lineUserId: `shop:${pending.id}` } }),
  ).toBe(0);

  const audit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_VERIFIED', entityId: principal.sessionId },
  });
  expect(audit).toMatchObject({ userId: systemUserId, entity: 'shop_account_session' });
  expect(audit!.newValue).toMatchObject({ actor: 'CUSTOMER', customerId: c.id, remember: true });
  expect(JSON.stringify(audit!.newValue)).not.toContain(phone);

  expect(await sessions.resolveActive(token)).toMatchObject({ customerId: c.id });
});

it('ไม่ remember = 12 ชั่วโมง', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  const t0 = Date.now();
  const { principal } = await signIn(phone, false);
  const ms = principal.expiresAt.getTime() - t0;
  expect(ms).toBeGreaterThan(12 * 3_600_000 - 60_000);
  expect(ms).toBeLessThan(12 * 3_600_000 + 60_000);
});

it('token PENDING อ่านข้อมูลไม่ได้ และใช้ยืนยันซ้ำไม่ได้', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  const { pending } = await signIn(phone);
  expect(await sessions.resolveActive(pending.token)).toBeNull();
  await expect(sessions.verify(pending.token, '123456', true, META)).rejects.toThrow(
    new BadRequestException('กรุณาขอ OTP ใหม่'),
  );
  await expect(sessions.verify(null, '123456', true, META)).rejects.toThrow('กรุณาขอ OTP ใหม่');
});

it('ออกจากระบบ / ทุกเครื่อง / พนักงานยกเลิก', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const a = await signIn(phone);
  const b = await signIn(phone);

  await sessions.logout(a.principal);
  expect(await sessions.resolveActive(a.token)).toBeNull();
  expect(await sessions.resolveActive(b.token)).not.toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: a.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'LOGOUT', revokedById: null });
  // review m2a — audit จริงของออกจากระบบ (สเปกส่วนที่ 5) ในนามผู้ใช้ระบบ
  const logoutAudit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_LOGOUT', entityId: a.principal.sessionId },
  });
  expect(logoutAudit).toMatchObject({ userId: systemUserId, entity: 'shop_account_session' });
  expect(logoutAudit!.newValue).toMatchObject({ actor: 'CUSTOMER', customerId: c.id });

  const c2 = await signIn(phone);
  expect(await sessions.logoutAll(b.principal)).toBe(2);
  expect(await sessions.resolveActive(b.token)).toBeNull();
  expect(await sessions.resolveActive(c2.token)).toBeNull();
  const logoutAllAudit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_LOGOUT_ALL', entityId: c.id },
    orderBy: { createdAt: 'desc' },
  });
  expect(logoutAllAudit).toMatchObject({ userId: systemUserId, entity: 'customer' });
  expect(logoutAllAudit!.newValue).toMatchObject({
    actor: 'CUSTOMER',
    customerId: c.id,
    revokedCount: 2,
  });

  const d = await signIn(phone);
  expect(await revokeShopAccountSessions(prisma, { customerId: c.id }, 'STAFF', systemUserId)).toBe(
    1,
  );
  expect(await sessions.resolveActive(d.token)).toBeNull();
});

it('แก้เบอร์ = ยกเลิกถาวร (PHONE_CHANGED) · เปลี่ยนเบอร์กลับไม่ฟื้น · เปลี่ยนแค่รูปแบบเบอร์ไม่หลุด · ไม่มีเบอร์ = ยกเลิก (review m3)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const s = await signIn(phone);
  const dashed = `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}`;
  await prisma.customer.update({ where: { id: c.id }, data: { phone: dashed } });
  expect(await sessions.resolveActive(s.token)).not.toBeNull();

  await prisma.customer.update({ where: { id: c.id }, data: { phone: `08${digits()}` } });
  expect(await sessions.resolveActive(s.token)).toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: s.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'PHONE_CHANGED', revokedById: null });
  const revokedAudit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_SESSION_REVOKED', entityId: s.principal.sessionId },
  });
  expect(revokedAudit).toMatchObject({ userId: systemUserId, entity: 'shop_account_session' });
  expect(revokedAudit!.newValue).toMatchObject({
    actor: 'SYSTEM',
    customerId: c.id,
    reason: 'PHONE_CHANGED',
  });

  // เปลี่ยนเบอร์กลับ (เช่นพนักงานแก้ผิดแล้วคืนค่า) — session เดิมต้องไม่ฟื้น ลูกค้ายืนยันใหม่
  await prisma.customer.update({ where: { id: c.id }, data: { phone: dashed } });
  expect(await sessions.resolveActive(s.token)).toBeNull();

  const t = await signIn(phone);
  await prisma.customer.update({ where: { id: c.id }, data: { phone: null } });
  expect(await sessions.resolveActive(t.token)).toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: t.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'PHONE_CHANGED' });
});

it('ลูกค้าถูกลบ = ยกเลิกถาวร (CUSTOMER_DELETED) · กู้จากถังขยะไม่ฟื้น · หมดอายุ = หลุด (review m3)', async () => {
  const p1 = `09${digits()}`;
  const c1 = await customer(p1);
  const s1 = await signIn(p1);
  await prisma.customer.update({ where: { id: c1.id }, data: { deletedAt: new Date() } });
  expect(await sessions.resolveActive(s1.token)).toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: s1.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'CUSTOMER_DELETED' });
  // กู้จากถังขยะ = deletedAt: null (trash-registry) — session เดิมต้องไม่ฟื้น
  await prisma.customer.update({ where: { id: c1.id }, data: { deletedAt: null } });
  expect(await sessions.resolveActive(s1.token)).toBeNull();

  const p2 = `09${digits()}`;
  await customer(p2);
  const s2 = await signIn(p2);
  await prisma.shopAccountSession.update({
    where: { id: s2.principal.sessionId },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  expect(await sessions.resolveActive(s2.token)).toBeNull();
});

it('แถว PENDING หมดอายุ (เกิน 10 นาที) = ยืนยันไม่ได้แม้รหัสถูก (review m2f)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      lineUserId: { startsWith: SHOP_OTP_QUOTA_KEY_PREFIX },
      customerId: { in: customerIds },
    },
  });
  const pending = await sessions.ensurePendingSession(null, META);
  await verification.requestShopOtp({ pendingSessionId: pending.id, phone });
  await verification._settleSmsDispatchesForTests();
  await prisma.shopAccountSession.update({
    where: { id: pending.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await expect(sessions.verify(pending.token, lastOtp(), true, META)).rejects.toThrow(
    new BadRequestException('กรุณาขอ OTP ใหม่'),
  );
  expect(await prisma.shopAccountSession.count({ where: { customerId: c.id } })).toBe(0);
  expect(
    (await prisma.shopAccountSession.findUnique({ where: { id: pending.id } }))!.deletedAt,
  ).toBeNull();
});

it('ขอรหัสใหม่ขณะ cookie เป็น ACTIVE = ยกเลิกแถวนั้น (LOGOUT · via REVERIFY) · แถวของเครื่องอื่นไม่แตะ (review m4)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const a = await signIn(phone);
  const b = await signIn(phone);
  const pending = await sessions.ensurePendingSession(a.token, META);
  expect(pending.token).not.toBe(a.token);
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: a.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'LOGOUT', revokedById: null });
  expect(await sessions.resolveActive(a.token)).toBeNull();
  expect(await sessions.resolveActive(b.token)).not.toBeNull();
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_LOGOUT', entityId: a.principal.sessionId },
  });
  expect(audit).toMatchObject({ userId: systemUserId });
  expect(audit!.newValue).toMatchObject({ actor: 'CUSTOMER', customerId: c.id, via: 'REVERIFY' });
});

it('รหัสเดียวเปิดได้ session เดียว — verify พร้อมกันสองคำขอ: สำเร็จ 1 ล้ม 1 · ACTIVE 1 แถว · แถว OTP ถูกลบ', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      lineUserId: { startsWith: SHOP_OTP_QUOTA_KEY_PREFIX },
      customerId: { in: customerIds },
    },
  });
  const pending = await sessions.ensurePendingSession(null, META);
  await verification.requestShopOtp({ pendingSessionId: pending.id, phone });
  await verification._settleSmsDispatchesForTests();
  const code = lastOtp();

  const results = await Promise.allSettled([
    sessions.verify(pending.token, code, false, META),
    sessions.verify(pending.token, code, false, META),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
  expect(
    await prisma.shopAccountSession.count({ where: { customerId: c.id, status: 'ACTIVE' } }),
  ).toBe(1);
  expect(
    await prisma.chatbotOtpRequest.count({ where: { lineUserId: `shop:${pending.id}` } }),
  ).toBe(0);
});

it('compare-and-set ของ verify: สองคำขอผ่าน verifyShopOtp ทั้งคู่ก่อนเข้าทรานแซกชัน = ชนะ 1 แพ้ 1 (กลับมาขอ OTP ใหม่) · ACTIVE 1 แถว', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      lineUserId: { startsWith: SHOP_OTP_QUOTA_KEY_PREFIX },
      customerId: { in: customerIds },
    },
  });
  const pending = await sessions.ensurePendingSession(null, META);
  await verification.requestShopOtp({ pendingSessionId: pending.id, phone });
  await verification._settleSmsDispatchesForTests();
  const code = lastOtp();

  // บังคับให้ทั้งสองคำขอคืนจาก verifyShopOtp จริง (ได้ otpRowId ทั้งคู่) ก่อนที่ใครจะเข้าทรานแซกชัน
  const original = verification.verifyShopOtp.bind(verification);
  let returned = 0;
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => (release = resolve));
  const spy = jest.spyOn(verification, 'verifyShopOtp').mockImplementation(async (input) => {
    const out = await original(input);
    if (++returned === 2) release();
    await barrier;
    return out;
  });
  let results: PromiseSettledResult<unknown>[];
  try {
    results = await Promise.allSettled([
      sessions.verify(pending.token, code, false, META),
      sessions.verify(pending.token, code, false, META),
    ]);
  } finally {
    spy.mockRestore();
  }
  expect(returned).toBe(2);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
  expect(rejected).toHaveLength(1);
  expect(rejected[0].reason).toEqual(new BadRequestException('กรุณาขอ OTP ใหม่'));
  expect(
    await prisma.shopAccountSession.count({ where: { customerId: c.id, status: 'ACTIVE' } }),
  ).toBe(1);
  expect(
    await prisma.chatbotOtpRequest.count({ where: { lineUserId: `shop:${pending.id}` } }),
  ).toBe(0);
});

it('ensurePendingSession: cookie PENDING ที่ยังใช้ได้ = id/token เดิม + ต่ออายุเป็น now + 10 นาที', async () => {
  const first = await sessions.ensurePendingSession(null, META);
  const now = new Date(Date.now() + 3 * 60_000);
  const again = await sessions.ensurePendingSession(first.token, META, now);
  expect(again).toEqual({ id: first.id, token: first.token });
  const row = await prisma.shopAccountSession.findUnique({ where: { id: first.id } });
  expect(row!.expiresAt.getTime()).toBe(now.getTime() + 10 * 60_000);
});

it('ensurePendingSession: แถว PENDING ถูกกินระหว่าง find กับ update (race) = ไม่คืนแถวที่ใช้ไม่ได้ แต่สร้างใหม่ id/token ใหม่', async () => {
  const first = await sessions.ensurePendingSession(null, META);
  const spy = jest.spyOn(sessions, 'findPendingSession').mockResolvedValueOnce({ id: first.id });
  await prisma.shopAccountSession.update({
    where: { id: first.id },
    data: { deletedAt: new Date() },
  });
  const again = await sessions.ensurePendingSession(first.token, META);
  spy.mockRestore();
  expect(again.id).not.toBe(first.id);
  expect(again.token).not.toBe(first.token);
  const fresh = await prisma.shopAccountSession.findUnique({ where: { id: again.id } });
  expect(fresh).toMatchObject({ status: 'PENDING', deletedAt: null });
});

it('lastSeenAt เขียนไม่เกินทุก 5 นาที', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  const s = await signIn(phone);
  const oneMinAgo = new Date(Date.now() - 60_000);
  await prisma.shopAccountSession.update({
    where: { id: s.principal.sessionId },
    data: { lastSeenAt: oneMinAgo },
  });
  await sessions.resolveActive(s.token);
  expect(
    (await prisma.shopAccountSession.findUnique({ where: { id: s.principal.sessionId } }))!
      .lastSeenAt,
  ).toEqual(oneMinAgo);
  await prisma.shopAccountSession.update({
    where: { id: s.principal.sessionId },
    data: { lastSeenAt: new Date(Date.now() - 6 * 60_000) },
  });
  await sessions.resolveActive(s.token);
  const seen = (await prisma.shopAccountSession.findUnique({
    where: { id: s.principal.sessionId },
  }))!.lastSeenAt!;
  expect(Date.now() - seen.getTime()).toBeLessThan(10_000);
});

it('cron ลบเฉพาะแถว PENDING ที่หมดอายุเกิน 1 วัน · แถว ACTIVE ไม่ลบ', async () => {
  const old = new Date(Date.now() - 2 * 86_400_000);
  const stale = await prisma.shopAccountSession.create({
    data: { tokenHash: `${tag}-stale`, status: 'PENDING', expiresAt: old, userAgent: 'jest' },
  });
  const fresh = await prisma.shopAccountSession.create({
    data: {
      tokenHash: `${tag}-fresh`,
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 3_600_000),
      userAgent: 'jest',
    },
  });
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const activeOld = await prisma.shopAccountSession.create({
    data: {
      tokenHash: `${tag}-active-old`,
      status: 'ACTIVE',
      customerId: c.id,
      phoneHash: 'x',
      expiresAt: old,
      userAgent: 'jest',
    },
  });
  await sessions.cleanupExpiredPending();
  expect(await prisma.shopAccountSession.findUnique({ where: { id: stale.id } })).toBeNull();
  expect(await prisma.shopAccountSession.findUnique({ where: { id: fresh.id } })).not.toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: activeOld.id } }),
  ).not.toBeNull();
});
