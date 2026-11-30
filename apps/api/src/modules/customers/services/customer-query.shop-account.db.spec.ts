/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/services/customer-query.shop-account.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 (Revision 2 · review M3) — `GET /customers/:id` (+ `/:id/detail` ที่ต่อจาก findOne) → `shopAccount: { activeSessions, lastSeenAt }`
 * สำหรับแถว "เข้าระบบหน้าร้าน" ในฟอร์มแก้ไขลูกค้า (หน้าจอ PR ข-2) · นับเฉพาะ session ที่ guard ยังให้ผ่าน: ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ ·
 * ยังไม่หมดอายุ · phoneHash = เบอร์ปัจจุบัน · ไม่ส่ง relation ดิบ / hash ออกไป
 */
import { PrismaClient } from '@prisma/client';
import { CustomerQueryService } from './customer-query.service';
import { sessionPhoneHash } from '../../shop-account/shop-account-session.util';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';

const prisma = new PrismaClient();
const tag = `shst-${Date.now()}`;
const digits = () => String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8);
const customerIds: string[] = [];
let query: CustomerQueryService;

async function customer(phone: string | null) {
  const row = await prisma.customer.create({
    data: { name: `ทดสอบ ${tag} ${customerIds.length}`, phone },
  });
  customerIds.push(row.id);
  return row;
}

async function session(
  customerId: string,
  phone: string | null,
  extra: Record<string, unknown> = {},
) {
  return prisma.shopAccountSession.create({
    data: {
      tokenHash: `${tag}-${Math.random()}`,
      status: 'ACTIVE',
      customerId,
      phoneHash: sessionPhoneHash(phone),
      expiresAt: new Date(Date.now() + 3_600_000),
      verifiedAt: new Date('2026-11-30T00:00:00.000Z'),
      userAgent: 'jest',
      ...extra,
    },
  });
}

beforeAll(() => {
  assertTestDatabase();
  process.env.PII_HASH_SALT ||= 'customer-query-shop-account-db-spec-salt';
  query = new CustomerQueryService(prisma as never, {} as never, {} as never, {} as never);
});

afterAll(async () => {
  await prisma.shopAccountSession.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

describe('GET /customers/:id → shopAccount (CRM ก้อน 3)', () => {
  it('นับเฉพาะ session ที่ใช้อยู่ · lastSeenAt = ค่ามากสุด · ไม่ส่ง relation/hash', async () => {
    const phone = `09${digits()}`;
    const c = await customer(phone);
    const t1 = new Date('2026-11-30T03:00:00.000Z');
    const t2 = new Date('2026-11-30T05:00:00.000Z');
    await session(c.id, phone, { lastSeenAt: t1 });
    await session(c.id, phone, { lastSeenAt: t2 });
    await session(c.id, phone, { revokedAt: new Date(), revokeReason: 'LOGOUT' });
    await session(c.id, phone, { expiresAt: new Date(Date.now() - 1000) });
    await session(c.id, phone, { deletedAt: new Date() });
    await session(c.id, phone, { status: 'PENDING' });
    await session(c.id, `08${digits()}`, { lastSeenAt: new Date('2026-11-30T09:00:00.000Z') });

    const out = await query.findOne(c.id);

    expect(out.shopAccount).toEqual({ activeSessions: 2, lastSeenAt: t2.toISOString() });
    expect(out).not.toHaveProperty('shopAccountSessions');
    expect(JSON.stringify(out)).not.toContain(sessionPhoneHash(phone)!);
  });

  it('ไม่มี session = 0 เครื่อง · lastSeenAt null', async () => {
    const c = await customer(`09${digits()}`);
    expect((await query.findOne(c.id)).shopAccount).toEqual({
      activeSessions: 0,
      lastSeenAt: null,
    });
  });

  it('พนักงานเปลี่ยนเบอร์แล้ว: session ของเบอร์เก่าไม่นับ แม้ guard ยังไม่ได้ยกเลิก (ยังไม่มีคำขอ)', async () => {
    const phone = `09${digits()}`;
    const c = await customer(phone);
    await session(c.id, phone);
    expect((await query.findOne(c.id)).shopAccount.activeSessions).toBe(1);
    await prisma.customer.update({ where: { id: c.id }, data: { phone: `08${digits()}` } });
    expect((await query.findOne(c.id)).shopAccount).toEqual({
      activeSessions: 0,
      lastSeenAt: null,
    });
  });

  it('เปลี่ยนแค่รูปแบบเบอร์ (มีขีด) ยังนับ · lastSeenAt ว่าง = ใช้ verifiedAt', async () => {
    const phone = `09${digits()}`;
    const c = await customer(phone);
    await session(c.id, phone);
    const dashed = `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}`;
    await prisma.customer.update({ where: { id: c.id }, data: { phone: dashed } });
    expect((await query.findOne(c.id)).shopAccount).toEqual({
      activeSessions: 1,
      lastSeenAt: '2026-11-30T00:00:00.000Z',
    });
  });
});
