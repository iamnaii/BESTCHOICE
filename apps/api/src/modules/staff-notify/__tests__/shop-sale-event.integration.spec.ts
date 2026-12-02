import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { PrismaService } from '../../../prisma/prisma.service';
import { SaleCompletedNotifier } from '../sale-completed-notifier.service';
import { recordShopSaleEvent } from '../shop-sale-event';
import { STAFF_NOTIFY_RULES_KEY } from '../staff-event-catalog';

if (!process.env.DATABASE_URL?.includes('/bc_vitest_test?host=/tmp/bc-vitest-db.')) {
  throw new Error('Run with tools/test-db-vitest.sh');
}
const db = new PrismaService();
afterAll(() => db.$disconnect());

it('uses the committed bill snapshot across rollback, restart, simultaneous workers and later void', async () => {
  const company = await db.companyInfo.upsert({ where: { companyCode: 'SHOP' }, create: {
    nameTh: 'Test', directorName: 'Test', address: 'Test', taxId: 'Test', companyCode: 'SHOP' }, update: {} });
  const branch = await db.branch.create({ data: { companyId: company.id, name: 'สาขาจำลอง' } });
  const customer = await db.customer.create({ data: { name: 'private fixture' } });
  const seller = await db.user.create({ data: { role: 'SALES', name: 'เอก', email: randomUUID() + '@test.invalid', password: 'x' } });
  const imei = '000002222333344';
  const phone = await db.product.create({ data: { category: 'PHONE_USED', name: 'เครื่องจำลอง', brand: 'Test',
    model: 'Original', imeiSerial: imei, branchId: branch.id, costPrice: 1 } });
  const row = { saleType: 'CASH' as const, saleNumber: randomUUID(), productId: phone.id,
    branchId: branch.id, customerId: customer.id, salespersonId: seller.id, sellingPrice: 100, netAmount: 100 };

  const enabled = JSON.stringify({ 'shop.sale': { enabled: true }, 'shop.sale_voided': { enabled: true } });
  const existing = await db.systemConfig.findUnique({ where: { key: STAFF_NOTIFY_RULES_KEY } });
  await db.systemConfig.upsert({ where: { key: STAFF_NOTIFY_RULES_KEY }, create: { key: STAFF_NOTIFY_RULES_KEY, value: enabled }, update: { value: enabled } });
  try {
    const when = new Date('2030-05-10T23:59:00+07:00');
    const id = randomUUID();
    const writeSale = () => db.$transaction(async tx => {
      await tx.sale.create({ data: { ...row, id } });
      await recordShopSaleEvent(tx, { id }, 'SALE', when);
      throw new Error('rollback fixture');
    });
    await expect(writeSale()).rejects.toThrow('rollback fixture');
    expect(await db.shopSaleEvent.count({ where: { saleId: id } })).toBe(0);

    await db.$transaction(async tx => {
      await tx.sale.create({ data: { ...row, id } });
      await recordShopSaleEvent(tx, { id }, 'SALE', when);
      await recordShopSaleEvent(tx, { id }, 'SALE', when);
    });
    await db.product.update({ where: { id: phone.id }, data: { imeiSerial: '999999999999999', model: 'Changed' } });
    const notify = vi.fn(async () => ({ recipients: 1, sent: 1, deduped: 0 }));
    const recover = () => new SaleCompletedNotifier(db, { notify } as never).processPending();
    await Promise.all([recover(), recover()]);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('shop.sale', expect.objectContaining({ lines: expect.arrayContaining(['IMEI ' + imei]) }));
    const dayAfter = new Date('2030-05-11T00:01:00+07:00');
    await db.$transaction(async tx => {
      await recordShopSaleEvent(tx, { id }, 'VOID', dayAfter, seller.id);
      await tx.sale.update({ where: { id }, data: { deletedAt: dayAfter, voidedById: seller.id } });
    });
    await recover();
    const events = await db.shopSaleEvent.findMany({ where: { saleId: id }, orderBy: { occurredAt: 'asc' } });
    expect(events.map(e => [e.kind, e.status, e.occurredAt])).toEqual([['SALE', 'DONE', when], ['VOID', 'DONE', dayAfter]]);
    expect(events[1].snapshot).toMatchObject({ devices: [{ model: 'Test Original', imei }], soldAt: when.toISOString(), actor: 'เอก' });
    expect(notify).toHaveBeenLastCalledWith('shop.sale_voided', expect.objectContaining({ dedupeKey: id }));
  } finally {
    if (existing) await db.systemConfig.update({ where: { key: STAFF_NOTIFY_RULES_KEY }, data: { value: existing.value } });
    else await db.systemConfig.delete({ where: { key: STAFF_NOTIFY_RULES_KEY } });
  }
});
