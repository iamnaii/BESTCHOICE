import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { PrismaService } from '../../../prisma/prisma.service';
import { catalogItem, type StaffNotifyRule } from '../staff-event-catalog';
import { StaffNotifyService } from '../staff-notify.service';

if (!process.env.DATABASE_URL?.includes('/bc_vitest_test?host=/tmp/bc-vitest-db.')) throw new Error('Use tools/test-db-vitest.sh');
const db = new PrismaService();
afterAll(() => db.$disconnect());

function fixture() {
  const a = 'C' + 'a'.repeat(32), b = 'C' + 'b'.repeat(32), c = 'C' + 'c'.repeat(32);
  const config = { groups: [a, b], configured: true, cap: 100000, rule: { enabled: true, includeGroup: true, branchScoped: false, roles: [] } as StaffNotifyRule };
  const push = vi.fn(async (_recipient: string, _card: unknown, _channel: string, _key: string) => {});
  const staff = new StaffNotifyService(db, { getRule: async () => config.rule, getEffectiveRules: async () => ({ 'shop.intake': config.rule, 'shop.sale': config.rule, 'shop.sale_voided': config.rule }), getMonthlyCap: async () => config.cap } as never,
    { isConfigured: async () => config.configured, groupTargets: async () => config.groups } as never,
    { transport: { sendLineFlexMessage: push } } as never, {} as never);
  const dedupeKey = randomUUID();
  const send = (branchId?: string) => staff.notify('shop.intake', { ...catalogItem('shop.intake').sample, dedupeKey, branchId });
  const rows = () => db.notificationLog.findMany({ where: { relatedId: 'staff:shop.intake:' + dedupeKey } });
  const retry = async () => {
    await db.notificationLog.updateMany({ where: { relatedId: 'staff:shop.intake:' + dedupeKey }, data: { nextRetryAt: new Date(0) } });
    await staff.processShopRetries();
  };
  return { a, b, c, send, config, push, rows, retry, staff };
}

it('freezes destinations before push, retries only a missed group with its original key and never expands on replay', async () => {
  const f = fixture();
  const keys: string[] = [];
  f.push.mockImplementation(async (to, _card, _channel, key) => {
    if (to === f.b) {
      keys.push(key);
      if (keys.length === 1) throw new Error('timeout after LINE accepted');
    }
  });
  await Promise.all([f.send(), f.send()]);
  expect((await f.rows()).map(row => row.status).sort()).toEqual(['RETRY_PENDING', 'SENT']);
  f.config.groups.push(f.c);
  await f.retry();
  await f.send();
  expect(f.push.mock.calls.map(([to]) => to).sort()).toEqual([f.a, f.b, f.b]);
  expect(keys).toEqual([expect.any(String), keys[0]]);
});

it('cancels a revoked destination and does not transfer its historical card to a new group', async () => {
  const f = fixture();
  f.config.groups = [f.a];
  f.push.mockRejectedValueOnce(new Error('network unavailable'));
  expect(await f.send()).toMatchObject({ queued: 1 });
  f.config.groups = [f.c];
  await f.retry();
  await f.send();
  expect(f.push).toHaveBeenCalledTimes(1);
  expect(await f.rows()).toMatchObject([{ status: 'CANCELLED', blockReason: 'SHOP_RECIPIENT_REVOKED' }]);
});

it('honors a disabled rule and revoked branch role at replay time', async () => {
  const f = fixture();
  const company = await db.companyInfo.upsert({ where: { companyCode: 'SHOP' },
    create: { companyCode: 'SHOP', nameTh: 'จำลอง', address: 'จำลอง', directorName: 'จำลอง', taxId: randomUUID() }, update: {} });
  const branch = await db.branch.create({ data: { companyId: company.id, name: 'สาขาทดสอบ' } });
  const person = await db.user.create({ data: { role: 'SALES', name: 'พนักงานจำลอง', branchId: branch.id,
    email: randomUUID() + '@test.invalid', password: 'x', lineStaffUserId: 'U' + randomUUID().replaceAll('-', '') } });
  f.config.rule = { enabled: true, includeGroup: false, branchScoped: true, roles: ['SALES'] };
  f.push.mockRejectedValueOnce(new Error('timeout'));
  expect(await f.send(branch.id)).toMatchObject({ recipients: 1, queued: 1 });
  await db.user.update({ where: { id: person.id }, data: { branchId: null } });
  await f.retry();
  expect(f.push).toHaveBeenCalledTimes(1);
  expect(await f.rows()).toMatchObject([{ status: 'CANCELLED' }]);
  const other = fixture();
  other.push.mockRejectedValue(new Error('timeout'));
  await other.send();
  other.config.rule.enabled = false;
  await other.retry();
  expect(other.push).toHaveBeenCalledTimes(2);
  expect((await other.rows()).every(r => r.status === 'CANCELLED')).toBe(true);
});

it('recovers quota reservations and visibly expires attempts past the LINE retry window', async () => {
  const f = fixture();
  f.config.cap = 0;
  expect(await f.send()).toMatchObject({ queued: 2, sent: 0, quotaSkipped: 2 });
  expect(f.push).not.toHaveBeenCalled();
  f.config.groups = [f.a, f.b, f.c];
  f.config.cap = 100000;
  f.push.mockRejectedValueOnce(new Error('timeout'));
  await f.retry();
  const pending = (await f.rows()).find(r => r.status === 'RETRY_PENDING')!;
  await db.notificationLog.update({ where: { id: pending.id }, data: { shopFirstAttemptAt: new Date(Date.now() - 25 * 3600000) } });
  await f.retry();
  expect(f.push).toHaveBeenCalledTimes(2);
  expect(await db.notificationLog.findUnique({ where: { id: pending.id } })).toMatchObject({ status: 'FAILED', nextRetryAt: null });
});


it('keeps original destinations when the token is unavailable, even if groups change before recovery', async () => {
  const f = fixture();
  f.config.groups = [f.a];
  f.config.configured = false;
  expect(await f.send()).toMatchObject({ recipients: 1, queued: 1, sent: 0 });
  expect(await f.rows()).toMatchObject([{ recipient: f.a, status: 'DELAYED', blockReason: 'NOT_CONFIGURED', shopFirstAttemptAt: null }]);
  f.config.groups = [f.b];
  f.config.configured = true;
  await f.retry();
  await f.send();
  expect(f.push).not.toHaveBeenCalled();
  expect(await f.rows()).toMatchObject([{ recipient: f.a, status: 'CANCELLED' }]);
});

it('does not stage a stale report after disable and re-enable while its recipient lookup was in flight', async () => {
  const f = fixture();
  const branchId = randomUUID();
  const dedupeKey = randomUUID();
  const payload = { ...catalogItem('shop.intake').sample, branchId, dedupeKey };
  const source = await db.shopReportJob.create({ data: {
    event: 'shop.intake', eventKey: dedupeKey, reference: 'stale', branchId, payload: {},
  } });
  const resolve = f.staff.resolveRecipients.bind(f.staff);
  vi.spyOn(f.staff, 'resolveRecipients').mockImplementationOnce(async (...args) => {
    const stale = await resolve(...args);
    await db.shopReportJob.update({ where: { id: source.id }, data: { status: 'SKIPPED', detail: 'disabled' } });
    // Current effective rule has already been turned back on when the paused request resumes.
    return stale;
  });
  const result = await f.staff.notify('shop.intake', payload);
  expect(result.skipped).toBe('disabled');
  expect(await db.notificationLog.count({ where: { relatedId: 'staff:shop.intake:' + dedupeKey } })).toBe(0);
  expect(f.push).not.toHaveBeenCalled();
});

it('rejects sale and void events from a previous enable period both at staging and on retry', async () => {
  const f = fixture();
  f.config.groups = [f.a];
  const company = await db.companyInfo.upsert({ where: { companyCode: 'SHOP' },
    create: { companyCode: 'SHOP', nameTh: 'จำลอง', address: 'จำลอง', directorName: 'จำลอง', taxId: randomUUID() }, update: {} });
  const branch = await db.branch.create({ data: { companyId: company.id, name: 'ทดสอบช่วงเปิดแจ้งเตือน' } });
  const seller = await db.user.create({ data: { role: 'SALES', name: 'พนักงาน', email: randomUUID() + '@test.invalid', password: 'x' } });
  const customer = await db.customer.create({ data: { name: 'ทดสอบ' } });
  const phone = await db.product.create({ data: { category: 'PHONE_NEW', name: 'ทดสอบ', brand: 'ตัวอย่าง', model: 'A', branchId: branch.id, costPrice: 1 } });
  const sale = await db.sale.create({ data: { saleType: 'CASH', saleNumber: randomUUID(), productId: phone.id,
    branchId: branch.id, customerId: customer.id, salespersonId: seller.id, sellingPrice: 100, netAmount: 100 } });
  const occurredAt = new Date('2036-04-15T08:00:00+07:00');
  for (const [event, kind] of [['shop.sale', 'SALE'], ['shop.sale_voided', 'VOID']] as const) {
    const key = event.replace('.', '_') + '_line_cursor_enabled_since';
    const previous = await db.systemConfig.findUnique({ where: { key } });
    const setEnabledSince = (offset: number) => {
      const value = new Date(occurredAt.getTime() + offset).toISOString();
      return db.systemConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
    };
    try {
      await db.shopSaleEvent.create({ data: { saleId: sale.id, kind, branchId: branch.id, amount: 100, snapshot: {}, occurredAt } });
      const payload = { ...catalogItem(event).sample, dedupeKey: sale.id, branchId: branch.id };
      await setEnabledSince(60000);
      expect((await f.staff.notify(event, payload)).skipped).toBe('disabled');
      await setEnabledSince(-60000);
      f.push.mockRejectedValueOnce(new Error('network unavailable'));
      expect(await f.staff.notify(event, payload)).toMatchObject({ queued: 1 });
      await setEnabledSince(60000);
      const beforeRetry = f.push.mock.calls.length;
      const relatedId = `staff:${event}:${sale.id}`;
      await db.notificationLog.updateMany({ where: { relatedId }, data: { nextRetryAt: new Date(0) } });
      await f.staff.processShopRetries();
      expect(f.push).toHaveBeenCalledTimes(beforeRetry);
      expect(await db.notificationLog.findFirstOrThrow({ where: { relatedId } })).toMatchObject({ status: 'CANCELLED' });
    } finally {
      await db.shopSaleEvent.deleteMany({ where: { saleId: sale.id, kind } });
      if (previous) await db.systemConfig.update({ where: { key }, data: { value: previous.value } });
      else await db.systemConfig.deleteMany({ where: { key } });
    }
  }
});
