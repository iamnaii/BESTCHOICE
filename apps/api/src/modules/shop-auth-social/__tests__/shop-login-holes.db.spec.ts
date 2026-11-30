/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-auth-social/__tests__/shop-login-holes.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ก (สเปก 2026-11-30 ส่วนที่ 2 ข้อ 1–2) — ล็อกอิน LINE ของหน้าร้านออก token เฉพาะแถวผูก LINE การเงินที่ยังผูก ·
 * token ใช้ไม่ได้ทันทีเมื่อแถวผูกถูกยกเลิก/ลบ หรือลูกค้าถูกลบ · เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { LineChannelType, PrismaClient } from '@prisma/client';
import { JwtStrategy, type JwtPayload } from '../../auth/strategies/jwt.strategy';
import type { AccessSnapshotService } from '../../employee-access/access-snapshot.service';
import type { PrismaService } from '../../../prisma/prisma.service';
import { ShopAuthSocialService } from '../shop-auth-social.service';

const SECRET = 'shop-login-holes-secret';
const prisma = new PrismaClient();
const jwt = new JwtService({ secret: SECRET });
const service = new ShopAuthSocialService(prisma as unknown as PrismaService, jwt);
const strategy = new JwtStrategy(
  { get: () => SECRET } as unknown as ConfigService,
  prisma as unknown as PrismaService,
  {} as AccessSnapshotService,
);
const tag = `slh-${Date.now()}`;
const ids = { customers: [] as string[], links: [] as string[] };

async function customerWithLink(channel: LineChannelType = LineChannelType.FINANCE) {
  const n = ids.customers.length + 1;
  const customer = await prisma.customer.create({ data: { name: `ทดสอบ ${tag} ${n}` } });
  ids.customers.push(customer.id);
  const lineUserId = `U${tag}-${n}`;
  const link = await prisma.customerLineLink.create({
    data: { customerId: customer.id, lineUserId, channel },
  });
  ids.links.push(link.id);
  return { customerId: customer.id, lineUserId, linkId: link.id };
}

async function loginPayload(lineUserId: string): Promise<JwtPayload> {
  const res = await service.handleLineLogin({ lineUserId, displayName: 'ทดสอบ' });
  expect(res.token).not.toBeNull();
  return jwt.verifyAsync<JwtPayload>(res.token!, { audience: 'shop' });
}

beforeAll(() => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
});

afterAll(async () => {
  await prisma.customerLineLink.deleteMany({ where: { id: { in: ids.links } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
  await prisma.$disconnect();
});

it('แถวที่ยังผูก: token มี lnk = รหัสแถว และใช้ได้', async () => {
  const a = await customerWithLink();
  const payload = await loginPayload(a.lineUserId);

  const row = await prisma.customerLineLink.findUniqueOrThrow({ where: { id: a.linkId } });

  expect(payload).toMatchObject({
    sub: a.customerId,
    role: 'CUSTOMER',
    lnk: a.linkId,
    aud: 'shop',
  });
  expect(payload.lna).toBe(row.linkedAt.getTime());
  await expect(strategy.validate(payload)).resolves.toMatchObject({
    id: a.customerId,
    role: 'CUSTOMER',
    aud: 'shop',
  });
});

it('แถวที่ยกเลิกผูกแล้ว / ถูกลบ / ช่อง SHOP: ไม่ได้ token', async () => {
  const unlinked = await customerWithLink();
  await prisma.customerLineLink.update({
    where: { id: unlinked.linkId },
    data: { unlinkedAt: new Date() },
  });
  const deleted = await customerWithLink();
  await prisma.customerLineLink.update({
    where: { id: deleted.linkId },
    data: { deletedAt: new Date() },
  });
  const shopOnly = await customerWithLink(LineChannelType.SHOP);

  for (const c of [unlinked, deleted, shopOnly]) {
    const res = await service.handleLineLogin({ lineUserId: c.lineUserId, displayName: 'ทดสอบ' });
    expect(res).toEqual({ customer: null, token: null, requiresPhoneBinding: true });
  }
});

it('ยกเลิกผูกหลังออก token แล้ว: คำขอถัดไปถูกปฏิเสธทันที', async () => {
  const a = await customerWithLink();
  const payload = await loginPayload(a.lineUserId);
  await expect(strategy.validate(payload)).resolves.toBeDefined();

  await prisma.customerLineLink.update({
    where: { id: a.linkId },
    data: { unlinkedAt: new Date() },
  });

  await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
});

it('ลูกค้าถูกลบหลังออก token: ปฏิเสธ', async () => {
  const a = await customerWithLink();
  const payload = await loginPayload(a.lineUserId);

  await prisma.customer.update({ where: { id: a.customerId }, data: { deletedAt: new Date() } });

  await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
});

it('token ไม่มี lnk / lnk ของลูกค้าคนอื่น: ปฏิเสธ', async () => {
  const a = await customerWithLink();
  const b = await customerWithLink();

  await expect(
    strategy.validate({ sub: a.customerId, role: 'CUSTOMER', aud: 'shop' }),
  ).rejects.toThrow(UnauthorizedException);
  const bRow = await prisma.customerLineLink.findUniqueOrThrow({ where: { id: b.linkId } });
  await expect(
    strategy.validate({
      sub: a.customerId,
      role: 'CUSTOMER',
      aud: 'shop',
      lnk: b.linkId,
      lna: bRow.linkedAt.getTime(),
    }),
  ).rejects.toThrow(UnauthorizedException);
  // มี lnk แต่ไม่มี lna = ปฏิเสธ
  await expect(
    strategy.validate({ sub: a.customerId, role: 'CUSTOMER', aud: 'shop', lnk: a.linkId }),
  ).rejects.toThrow(UnauthorizedException);
});

it('เปลี่ยน LINE หลังยกเลิกผูก (แถวเดิมถูกชี้ไป LINE ใหม่): token ของ LINE เก่าถูกปฏิเสธ · LINE ใหม่ได้ token ใหม่ที่ใช้ได้', async () => {
  const a = await customerWithLink();
  const oldPayload = await loginPayload(a.lineUserId);
  await expect(strategy.validate(oldPayload)).resolves.toBeDefined();

  await prisma.customerLineLink.update({
    where: { id: a.linkId },
    data: { unlinkedAt: new Date() },
  });
  await expect(strategy.validate(oldPayload)).rejects.toThrow(UnauthorizedException);

  // เหมือน VerificationService.planLink `repoint-customer-row` / bindInTx: ใช้แถวเดิมซ้ำกับ LINE ใหม่ พร้อม linkedAt ใหม่
  const newLine = `U${tag}-new-${Date.now()}`;
  await prisma.customerLineLink.update({
    where: { id: a.linkId },
    data: {
      lineUserId: newLine,
      unlinkedAt: null,
      deletedAt: null,
      linkedAt: new Date(Date.now() + 5000),
    },
  });

  await expect(strategy.validate(oldPayload)).rejects.toThrow(UnauthorizedException);
  const fresh = await loginPayload(newLine);
  await expect(strategy.validate(fresh)).resolves.toMatchObject({ id: a.customerId });
});

it('LINE เดิมยืนยันซ้ำ (linkedAt ใหม่): token เก่าถูกปฏิเสธ', async () => {
  const a = await customerWithLink();
  const payload = await loginPayload(a.lineUserId);
  await expect(strategy.validate(payload)).resolves.toBeDefined();

  // เหมือน upsert-by-line ของ VerificationService: แถวเดิม linkedAt ใหม่
  await prisma.customerLineLink.update({
    where: { id: a.linkId },
    data: { unlinkedAt: null, deletedAt: null, linkedAt: new Date(Date.now() + 5000) },
  });

  await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
});
