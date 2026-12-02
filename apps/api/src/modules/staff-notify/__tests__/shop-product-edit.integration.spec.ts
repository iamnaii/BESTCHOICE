import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PrismaService } from '../../../prisma/prisma.service';
import { ProductsService } from '../../products/products.service';
import { ProductsPricingService } from '../../products/products-pricing.service';
import { ProductsOnlineListingService } from '../../products/products-online-listing.service';
import { InspectionsService } from '../../quality-control/inspections.service';
import { PricingTemplatesService } from '../../pricing-templates/pricing-templates.service';
import { ProductPhotosService } from '../../quality-control/product-photos.service';
import { AuditService } from '../../audit/audit.service';
import { OwnerIntakeService } from '../../owner-home/owner-intake.service';
import { StaffNotifyRulesService } from '../staff-notify-rules.service';
import { StaffNotifyService } from '../staff-notify.service';
import { StaffLineConfigService } from '../staff-line-config.service';
import { ShopGroupReports } from '../shop-group-reports.service';
import { ProductEditTracker } from '../shop-product-edit-event';
import { assertShopTestDatabase } from './shop-test-database';

assertShopTestDatabase();
const db = new PrismaService();
const tracker = new ProductEditTracker();
const products = new ProductsService(db, tracker);
const rules = new StaffNotifyRulesService(db, new AuditService(db));
const event = 'shop.product_edited';
const group = 'C' + '8'.repeat(32);
const push = vi.fn(async (..._args: unknown[]) => undefined);
const staff = new StaffNotifyService(
  db,
  rules,
  new StaffLineConfigService({
    getValue: async (_key: string, field: string) =>
      field === 'channelToken' ? 'mock-token' : group,
  } as never),
  { transport: { sendLineFlexMessage: push } } as never,
  {} as never,
);
const reports = new ShopGroupReports(db, new OwnerIntakeService(db), staff, rules);
let actor: string, branch: string;
const jobs = (reference: string) =>
  db.shopReportJob.findMany({ where: { event, reference }, orderBy: { createdAt: 'asc' } });
const configKeys = ['staff_notify_rules', 'shop_product_edited_line_cursor_enabled_since'];
const readConfig = () => db.systemConfig.findMany({ where: { key: { in: configKeys } } });
let original: Awaited<ReturnType<typeof readConfig>>;
const device = (received: boolean) =>
  db.product.create({
    data: {
      branchId: branch,
      category: 'PHONE_NEW',
      name: 'iPhone 15',
      brand: 'Apple',
      model: 'iPhone 15',
      color: 'ดำ',
      storage: '128 GB',
      costPrice: 14500,
      shopWarrantyDays: 30,
      status: received ? 'IN_STOCK' : 'PHOTO_PENDING',
      stockInDate: received ? new Date('2020-01-01') : null,
    },
  });
async function toggle(enabled: boolean) {
  const config = StaffNotifyRulesService.defaults();
  config[event].enabled = enabled;
  await rules.saveRules(config, actor);
}
beforeAll(async () => {
  original = await readConfig();
  const shop = await db.companyInfo.upsert({
    where: { companyCode: 'SHOP' },
    create: {
      nameTh: 'Test',
      directorName: 'Test',
      address: 'Test',
      taxId: 'Test',
      companyCode: 'SHOP',
    },
    update: {},
  });
  branch = (await db.branch.create({ data: { companyId: shop.id, name: 'ลพบุรี' } })).id;
  actor = (
    await db.user.create({
      data: { email: randomUUID() + '@test.invalid', name: 'เมย์', password: 'x', role: 'OWNER' },
    })
  ).id;
  await toggle(true);
});
afterAll(async () => {
  await db.$transaction(async (tx) => {
    if (branch) {
      await tx.shopReportJob.deleteMany({ where: { branchId: branch, event } });
      await tx.notificationLog.deleteMany({
        where: { shopBranchId: branch, relatedId: { startsWith: 'staff:' + event + ':' } },
      });
    }
    await tx.systemConfig.deleteMany({ where: { key: { in: configKeys } } });
    if (original?.length) await tx.systemConfig.createMany({ data: original });
  });
  await db.$disconnect();
});

it('groups real changes, handles blank and IMEI, and sends to the configured group once across repeated ticks', async () => {
  const { id } = await device(true);
  const dto = { costPrice: 14200, shopWarrantyDays: 90 };
  await products.update(id, dto, actor);
  await products.update(id, dto, actor);
  const rows = await jobs(id);
  expect(rows).toHaveLength(1);
  for (const expected of ['฿14,500', '฿14,200', '30', '90', 'เมย์', 'ลพบุรี', '128 GB'])
    expect(JSON.stringify(rows[0].payload)).toContain(expected);
  await reports.tick();
  await reports.tick();
  expect(push).toHaveBeenCalledTimes(1);
  expect(push.mock.calls[0][0]).toBe(group);
  await products.update(id, { color: '', imeiSerial: '009876543210001' }, actor);
  await products.update(id, { imeiSerial: '009876543210002' }, actor);
  const updated = await jobs(id);
  expect(updated).toHaveLength(3);
  expect(JSON.stringify(updated[1].payload)).toContain('ยังไม่ระบุ');
  for (const s of ['009876543210001', '009876543210002'])
    expect(JSON.stringify(updated[2].payload)).toContain(s);
});

it('serializes concurrent edits and discards rolled-back and automatic changes', async () => {
  const { id } = await device(true);
  await Promise.all([
    products.update(id, { color: 'เงิน' }, actor),
    products.update(id, { color: 'ทอง' }, actor),
  ]);
  const rows = await jobs(id);
  expect(rows).toHaveLength(2);
  expect(rows.filter((row) => JSON.stringify(row.payload).includes('เดิม  ดำ'))).toHaveLength(1);
  await expect(
    db.$transaction(async (tx) => {
      await tracker.capture(tx, actor, [id], ['color'], (client) =>
        client.product.update({ where: { id }, data: { color: 'เขียว' } }),
      );
      throw new Error('rollback');
    }),
  ).rejects.toThrow('rollback');
  await db.product.update({ where: { id }, data: { status: 'SOLD_CASH' } });
  expect(await jobs(id)).toHaveLength(2);
});

it('tracks photo replacements, pricing and listing and does not replay disabled jobs', async () => {
  const { id } = await device(true);
  const photos = new ProductPhotosService(db, tracker);
  await photos.uploadPhoto(id, 'front', 'image-a', actor);
  await photos.uploadPhoto(id, 'front', 'image-b', actor);
  await photos.uploadPhoto(id, 'front', 'image-b', actor);
  const price = new ProductsPricingService(db, tracker);
  await db.productPrice.create({ data: { productId: id, label: 'ปกติ', amount: 16500 } });
  const row = await price.addPrice(id, { label: 'พิเศษ', amount: 16000 }, actor);
  await price.removePrice(id, row.id, actor);
  const listing = new ProductsOnlineListingService(db, {} as never, tracker);
  await listing.updateOnlineListing(id, { onlineDescription: 'พร้อมขาย' }, actor);
  const rows = await jobs(id);
  expect(rows).toHaveLength(5);
  const replaced = JSON.stringify(rows[1].payload);
  expect(replaced).toContain('เพิ่ม 1 รูป, ลบ 1 รูป');
  expect(replaced).not.toContain('image-');
  await toggle(false);
  await products.update(id, { color: 'แดง' }, actor);
  await toggle(true);
  await reports.tick();
  expect((await jobs(id)).every((job) => job.status === 'SKIPPED')).toBe(true);
  expect(await jobs(id)).toHaveLength(5);
});

it('skips first intake and includes legacy stock with a passed receiving item', async () => {
  const { id } = await device(false);
  await products.update(id, { costPrice: 12000 }, actor);
  await products.update(id, { status: 'IN_STOCK', cashPrice: 18000 }, actor);
  expect(await jobs(id)).toHaveLength(0);
  await products.update(id, { costPrice: 12100 }, actor);
  expect(await jobs(id)).toHaveLength(1);
  const legacy = await device(false);
  const supplier = await db.supplier.create({
    data: { name: 'ผู้จัดจำหน่าย', phone: '020000000' },
  });
  const po = await db.purchaseOrder.create({
    data: {
      poNumber: randomUUID(),
      supplierId: supplier.id,
      createdById: actor,
      orderDate: new Date(),
      totalAmount: 100,
      status: 'FULLY_RECEIVED',
      accessCompanyCode: 'SHOP',
      accessBranchId: branch,
    },
  });
  const line = await db.pOItem.create({
    data: { poId: po.id, quantity: 1, unitPrice: 100, category: 'PHONE_NEW' },
  });
  const receipt = await db.goodsReceiving.create({
    data: { poId: po.id, grNumber: randomUUID(), receivedById: actor, receivedBranchId: branch },
  });
  await db.goodsReceivingItem.create({
    data: {
      receivingId: receipt.id,
      poItemId: line.id,
      productId: legacy.id,
      journalEntryId: randomUUID(), // Previously booked historical receipt.
      status: 'PASS',
      receivedCost: 100,
    },
  });
  await products.update(legacy.id, { costPrice: 12200 }, actor);
  expect(await jobs(legacy.id)).toHaveLength(1);
  await products.update(legacy.id, { status: 'IN_STOCK', cashPrice: 18500, shopWarrantyDays: 90 }, actor);
  const saved = await jobs(legacy.id);
  expect(saved).toHaveLength(2);
  expect(JSON.stringify(saved[1].payload)).toContain('ประกันร้าน (วัน)');
});

it('keeps later pages waiting for a retried first page', async () => {
  await toggle(false);
  await toggle(true);
  const { id } = await device(true);
  const listing = new ProductsOnlineListingService(db, {} as never, tracker);
  await listing.updateOnlineListing(id, { onlineDescription: 'ก'.repeat(1200) }, actor);
  const pages = await jobs(id);
  expect(pages).toHaveLength(2);
  const first = pages.find((p) => p.eventKey.endsWith(':1'))!;
  push.mockRejectedValueOnce(new Error('retry'));
  await Promise.all([reports.tick(), reports.tick()]);
  const relatedId = 'staff:' + event + ':' + first.eventKey;
  const log = await db.notificationLog.findFirstOrThrow({ where: { relatedId } });
  expect(log.status).toBe('RETRY_PENDING');
  expect(
    await db.notificationLog.count({ where: { relatedId: relatedId.replace(/:1$/, ':2') } }),
  ).toBe(0);
  await db.notificationLog.update({ where: { id: log.id }, data: { nextRetryAt: new Date(0) } });
  await staff.processShopRetries();
  await reports.tick(new Date(Date.now() + 6 * 60_000));
  expect((await jobs(id)).map((row) => row.status)).toEqual(['DONE', 'DONE']);
  expect(
    await db.notificationLog.count({
      where: { relatedId: { startsWith: relatedId.slice(0, -1) }, status: 'SENT' },
    }),
  ).toBe(2);
});

it('captures staff price confirmations, manual inspection overrides, and owner-applied finance prices', async () => {
  const { id } = await device(true);
  await db.product.update({ where: { id }, data: { status: 'REFURBISHED' } });
  await products.returnToStock(id, actor, { cashPrice: 15900 });
  const template = await db.inspectionTemplate.create({
    data: { name: 'หน้าร้าน', deviceType: 'PHONE' },
  });
  const inspection = await db.inspection.create({
    data: {
      productId: id,
      templateId: template.id,
      inspectorId: actor,
      isCompleted: true,
      products: { connect: { id } },
    },
  });
  await new InspectionsService(db, tracker).overrideGrade(
    inspection.id,
    { grade: 'A', reason: 'ตรวจซ้ำ' },
    actor,
  );
  const model = randomUUID();
  await db.product.update({ where: { id }, data: { model, financePrice: null } });
  await db.pricingTemplate.create({
    data: {
      brand: 'Apple',
      model,
      storage: '128 GB',
      category: 'PHONE_NEW',
      cashPrice: 15900,
      installmentBestchoicePrice: 16900,
      installmentFinancePrice: 17900,
    },
  });
  const prices = new PricingTemplatesService(db, new AuditService(db), tracker);
  await prices.backfillFinancePrice({ dryRun: true, userId: actor });
  await prices.backfillFinancePrice({ dryRun: false, userId: actor });
  const rows = await jobs(id);
  expect(rows).toHaveLength(3);
  expect(JSON.stringify(rows[0].payload)).toContain('฿15,900');
  expect(JSON.stringify(rows[1].payload)).toContain('เกรดสภาพ');
  expect(JSON.stringify(rows[2].payload)).toContain('฿17,900');
  const bot = await db.user.create({
    data: {
      email: randomUUID() + '@test.invalid',
      name: 'ระบบ',
      role: 'OWNER',
      password: 'x',
      isSystemUser: true,
    },
  });
  await products.update(id, { color: 'แดง' }, bot.id);
  expect(await jobs(id)).toHaveLength(3);
});

it('stops continuation pages after terminal delivery failure', async () => {
  await toggle(false); await toggle(true);
  const {id} = await device(true);
  await new ProductsOnlineListingService(db,{} as never,tracker).updateOnlineListing(id,{onlineDescription:'ก'.repeat(1200)},actor);
  push.mockRejectedValueOnce(new Error('retry'));
  await reports.tick();
  const pages = await jobs(id);
  const first = pages.find(p => p.eventKey.endsWith(':1'))!;
  await db.notificationLog.updateMany({where:{relatedId:'staff:'+event+':'+first.eventKey},data:{status:'FAILED',nextRetryAt:null}});
  await reports.tick(new Date(Date.now()+6*60_000));
  const second = (await jobs(id)).find(p => p.eventKey.endsWith(':2'))!;
  expect(second.status).toBe('SKIPPED');
  expect(await db.notificationLog.count({where:{relatedId:'staff:'+event+':'+second.eventKey}})).toBe(0);
});

it('queues only actual saved fields when clearing a note and changing suppliers together', async () => {
  await toggle(true);
  const {id} = await device(true);
  const first = await db.supplier.create({data:{name:'ผู้จัดจำหน่ายเดิม',phone:'020000001'}});
  const second = await db.supplier.create({data:{name:'ผู้จัดจำหน่ายใหม่',phone:'020000002'}});
  await db.product.update({where:{id},data:{supplierId:first.id,cosmeticNotes:'รอยมุมซ้าย'}});
  const edits = {supplierId:second.id,cosmeticNotes:null,costPrice:14500};
  await products.update(id,edits,actor);
  await products.update(id,edits,actor);
  expect((await db.product.findUniqueOrThrow({where:{id}})).cosmeticNotes).toBeNull();
  const rows = await jobs(id);
  expect(rows).toHaveLength(1);
  const saved = JSON.stringify(rows[0].payload);
  for (const phrase of ['เปลี่ยน 2 รายการ','รอยมุมซ้าย','ยังไม่ระบุ','ผู้จัดจำหน่ายเดิม','ผู้จัดจำหน่ายใหม่']) expect(saved).toContain(phrase);
  expect(saved).not.toContain('ต้นทุน');
});
