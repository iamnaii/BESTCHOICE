/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/services/customer-write.shop-account-revoke.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 — พนักงานยกเลิก session หน้าร้านทุกเครื่องของลูกค้า: แถว ACTIVE ที่ยังใช้ได้ → revokeReason STAFF + ผู้กด · แถว PENDING /
 * หมดอายุ / ของลูกค้าอื่นไม่แตะ · audit SHOP_ACCOUNT_SESSIONS_REVOKED ทุกครั้ง (รวม 0 เครื่อง) · ลูกค้าถูกลบ = 404
 * เขียนแถวจริง (audit_logs ลบไม่ได้) — ฐานต้องชื่อ test_db หรือลงท้าย _test
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { CustomerQueryService } from './customer-query.service';
import { CustomerWriteService } from './customer-write.service';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';

const prisma = new PrismaClient();
const tag = `t-shrv-${Date.now()}`;
const customerIds: string[] = [];
let service: CustomerWriteService;
let staffId = '';

async function customer(name: string) {
  const c = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}`, phone: null } });
  customerIds.push(c.id);
  return c;
}
async function session(customerId: string, extra: Record<string, unknown> = {}) {
  return prisma.shopAccountSession.create({
    data: {
      tokenHash: `${tag}-${Math.random()}`,
      status: 'ACTIVE',
      customerId,
      phoneHash: 'x',
      expiresAt: new Date(Date.now() + 3_600_000),
      ...extra,
    },
  });
}

beforeAll(async () => {
  assertTestDatabase();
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
  const query = new CustomerQueryService(prisma as never, {} as never, {} as never, {} as never);
  service = new CustomerWriteService(
    prisma as never,
    {} as never,
    query,
    undefined,
    new AuditService(prisma as never),
  );
});

afterAll(async () => {
  await prisma.shopAccountSession.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

it('ยกเลิกเฉพาะแถว ACTIVE ที่ยังใช้ได้ของลูกค้าคนนี้ + audit ชื่อผู้กด', async () => {
  const a = await customer('ก');
  const b = await customer('ข');
  const live1 = await session(a.id);
  const live2 = await session(a.id);
  const expired = await session(a.id, { expiresAt: new Date(Date.now() - 1000) });
  const pending = await session(a.id, { status: 'PENDING', customerId: null });
  const otherCustomer = await session(b.id);

  await expect(service.revokeShopAccountSessionsByStaff(a.id, { id: staffId })).resolves.toEqual({
    id: a.id,
    revokedCount: 2,
  });
  for (const s of [live1, live2]) {
    expect(await prisma.shopAccountSession.findUnique({ where: { id: s.id } })).toMatchObject({
      revokeReason: 'STAFF',
      revokedById: staffId,
    });
  }
  for (const s of [expired, pending, otherCustomer]) {
    expect(
      (await prisma.shopAccountSession.findUnique({ where: { id: s.id } }))!.revokedAt,
    ).toBeNull();
  }
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_SESSIONS_REVOKED', entityId: a.id },
  });
  expect(audit).toMatchObject({ userId: staffId, entity: 'customer' });
  expect(audit!.newValue).toMatchObject({ revokedCount: 2 });
  await prisma.shopAccountSession.delete({ where: { id: pending.id } });
});

it('ไม่มีเครื่องให้ยกเลิก = สำเร็จ revokedCount 0 + audit · ลูกค้าถูกลบ = 404', async () => {
  const c = await customer('ค');
  await expect(service.revokeShopAccountSessionsByStaff(c.id, { id: staffId })).resolves.toEqual({
    id: c.id,
    revokedCount: 0,
  });
  expect(
    await prisma.auditLog.count({
      where: { action: 'SHOP_ACCOUNT_SESSIONS_REVOKED', entityId: c.id },
    }),
  ).toBe(1);
  await prisma.customer.update({ where: { id: c.id }, data: { deletedAt: new Date() } });
  await expect(
    service.revokeShopAccountSessionsByStaff(c.id, { id: staffId }),
  ).rejects.toBeInstanceOf(NotFoundException);
});

it('ลบลูกค้า = ยกเลิก session หน้าร้านทุกเครื่อง (CUSTOMER_DELETED) · กู้จากถังขยะแล้วยังถูกยกเลิก (review m3)', async () => {
  const d = await customer('ง');
  const live = await session(d.id);
  const other = await session((await customer('จ')).id);
  await service.remove(d.id);
  expect(await prisma.shopAccountSession.findUnique({ where: { id: live.id } })).toMatchObject({
    revokeReason: 'CUSTOMER_DELETED',
    revokedById: null,
  });
  expect(
    (await prisma.shopAccountSession.findUnique({ where: { id: other.id } }))!.revokedAt,
  ).toBeNull();
  // กู้จากถังขยะ = deletedAt: null (trash-registry) — session เดิมยังถูกยกเลิก
  await prisma.customer.update({ where: { id: d.id }, data: { deletedAt: null } });
  expect(
    (await prisma.shopAccountSession.findUnique({ where: { id: live.id } }))!.revokedAt,
  ).not.toBeNull();
});
