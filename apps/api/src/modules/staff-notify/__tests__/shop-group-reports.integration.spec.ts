import { assertShopTestDatabase } from './shop-test-database';
import { NotificationDispatchService } from '../../notifications/services/notification-dispatch.service';
import type { FlexMessagePayload } from '../../line-oa/flex-messages/base-template';
import { NotificationStatsService } from '../../notifications/services/notification-stats.service';
import { NotificationsController } from '../../notifications/notifications.controller';
import { catalogItem } from '../staff-event-catalog';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PrismaService } from '../../../prisma/prisma.service';
import { OwnerIntakeService } from '../../owner-home/owner-intake.service';
import { AuditService } from '../../audit/audit.service';
import { StaffNotifyService } from '../staff-notify.service';
import { StaffNotifyRulesService } from '../staff-notify-rules.service';
import { StaffLineConfigService } from '../staff-line-config.service';
import { ShopGroupReports } from '../shop-group-reports.service';
import { recordShopSaleEvent } from '../shop-sale-event';
import { SaleCompletedNotifier } from '../sale-completed-notifier.service';

assertShopTestDatabase();
const db = new PrismaService();
const configKeys = ['staff_notify_rules', 'shop_daily_line_cursor', 'shop_intake_line_cursor',
  ...['daily', 'intake', 'sale', 'sale_voided'].map(event => `shop_${event}_line_cursor_enabled_since`)];
const readConfig = () => db.systemConfig.findMany({ where: { key: { in: configKeys } } });
let originalConfig: Awaited<ReturnType<typeof readConfig>>;
beforeAll(async () => { originalConfig = await readConfig(); });
afterAll(async () => {
  await db.$transaction(async tx => {
    await tx.systemConfig.deleteMany({ where: { key: { in: configKeys } } });
    if (originalConfig.length) await tx.systemConfig.createMany({ data: originalConfig });
  });
  await db.$disconnect();
});

// Compact intake card (owner picked แบบ ข, 2026-12-04): each device block is the variant
// followed by one horizontal row holding the IMEI and that device's received cost.
type IntakeBlock = { contents?: { text?: string; layout?: string; contents?: { text?: string }[] }[] };
const intakeDeviceRows = (contents: unknown) =>
  ((contents as { body: { contents: IntakeBlock[] } }).body.contents).flatMap(block => {
    const [variant, line] = block.contents ?? [];
    return line?.layout === 'horizontal' && line.contents
      ? [[variant.text, ...line.contents.map(t => t.text)]] : [];
  });

it('delivers confirmed devices and completed sales to the group, with one Bangkok summary despite concurrent ticks', async () => {
  const group = 'C' + '1'.repeat(32);
  const config = new StaffLineConfigService({ getValue: async (_key: string, field: string) =>
    field === 'channelToken' ? 'mock-token' : group + ',U' + '2'.repeat(32) } as never);
  const rules = new StaffNotifyRulesService(db, new AuditService(db));
  const sendCard = vi.fn(async (_recipient: string, _flex: FlexMessagePayload, _channel: string) => undefined);
  const sendText = vi.fn();
  const dispatch = new NotificationDispatchService({ sendLineFlexMessage: sendCard, sendLine: sendText } as never,
    db, { canSend: async () => ({ allowed: true }) } as never, {} as never);
  const staff = new StaffNotifyService(db, rules, config, {
    send: dispatch.send.bind(dispatch), transport: { sendLineFlexMessage: sendCard },
  } as never, {} as never);
  const reports = new ShopGroupReports(db, new OwnerIntakeService(db), staff, rules);
  const company = await db.companyInfo.upsert({ where: { companyCode: 'SHOP' }, create: {
    nameTh: 'Test', directorName: 'Test', address: 'Test', taxId: 'Test', companyCode: 'SHOP' }, update: {} });
  const branch = await db.branch.create({ data: { companyId: company.id, name: 'สาขาจำลอง' } });
  const customer = await db.customer.create({ data: { name: 'ผู้ซื้อตัวอย่าง' } });
  const seller = await db.user.create({ data: { role: 'SALES', name: 'เอก', email: randomUUID() + '@test.invalid', password: 'x' } });
  const explicit = StaffNotifyRulesService.defaults();
  for (const event of ['shop.sale','shop.sale_voided','shop.intake','shop.daily'] as const) explicit[event].enabled = true;
  await rules.saveRules(explicit, seller.id);
  const when = new Date('2034-04-03T23:59:30+07:00');
  for (const [key, value] of [
    ['shop_intake_line_cursor', new Date(when.getTime() - 60_000).toISOString()],
    ['shop_daily_line_cursor', new Date('2034-04-02T00:00:00+07:00').toISOString()],
  ]) await db.systemConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
  const makeProduct = (model: string, category: 'PHONE_NEW' | 'TABLET' | 'ACCESSORY') =>
    db.product.create({ data: { category, name: model, brand: 'Apple', model, branchId: branch.id, costPrice: 1, stockInDate: when } });
  const phone = await makeProduct('iPhone', 'PHONE_NEW');
  await db.product.update({ where: { id: phone.id }, data: { imeiSerial: '001234567890123', costPrice: 14500.50 } });
  const tablet = await makeProduct('iPad', 'TABLET');
  await db.product.update({ where: { id: tablet.id }, data: { imeiSerial: '001234567890124', costPrice: 0 } });
  const gift = await makeProduct('สายชาร์จ', 'ACCESSORY');
  const sale = await db.sale.create({ data: { saleType: 'EXTERNAL_FINANCE', saleNumber: randomUUID(),
    productId: phone.id, bundleProductIds: [tablet.id, gift.id], branchId: branch.id, customerId: customer.id,
    salespersonId: seller.id, sellingPrice: 10500, discount: 500, netAmount: 10000, shopSaleAdjustment: -500, createdAt: when,
    downPaymentAmount: 2000, financeAmount: 8000, financeCompany: 'GFIN', financeRefNumber: 'DEMO-GF' } });
  await db.financeReceivable.create({data:{saleId:sale.id,branchId:branch.id,financeCompany:'GFIN',
    expectedAmount:8000,netExpectedAmount:7500,receivedAmount:500,expectedDate:when}});
  await db.shopTender.create({data:{saleId:sale.id,branchId:branch.id,actorId:seller.id,method:'BANK_TRANSFER',
    direction:'IN',kind:'EXTERNAL_FINANCE_DOWN',amount:2000,reference:'DEMO-TXN'}});
  const nextDay = new Date('2034-04-04T00:05:00+07:00');
  await db.$transaction(tx => recordShopSaleEvent(tx, { id: sale.id }, 'SALE', when));
  await new SaleCompletedNotifier(db, staff).notify(sale.id);
  const midnight = new Date('2034-04-04T00:00:00+07:00');
  await Promise.all([reports.tick(midnight), reports.tick(midnight)]);
  await Promise.all([reports.tick(nextDay), reports.tick(nextDay)]);
  await reports.tick(nextDay);
  expect(sendText).not.toHaveBeenCalled();
  expect(sendCard.mock.calls.every(([to, flex, channel]) => to === group && channel === 'line-staff' &&
    flex.type === 'flex' && flex.contents.type === 'bubble' && (flex.altText.startsWith('ขายสำเร็จ') || !JSON.stringify(flex).includes(customer.name)))).toBe(true);
  const contents = sendCard.mock.calls.map(([, flex]) => JSON.stringify(flex.contents));
  const intakeCards = sendCard.mock.calls.map(([, flex]) => flex).filter(flex => flex.altText.startsWith('รับเครื่องเข้า'));
  for (const [imei, cost] of [['001234567890123', '14,500.50'], ['001234567890124', '0.00']]) {
    expect(intakeCards.some(card => intakeDeviceRows(card.contents)
      .some(([, id, unitCost]) => id === 'IMEI ' + imei && unitCost === cost + ' บาท'))).toBe(true);
    expect(intakeCards.every(card => !card.altText.includes(imei))).toBe(true);
  }
  expect(contents.some(card => card.includes('9,500.00 บาท') && card.includes('พนักงานขาย') && card.includes('เอก'))).toBe(true);
  const soldCard = sendCard.mock.calls.find(([, flex]) => flex.altText.includes('ขายสำเร็จ'))![1];
  expect(soldCard.contents).toMatchObject({ header: { contents: expect.arrayContaining([
    expect.objectContaining({ text: expect.stringContaining('ไฟแนนซ์นอก · บิล ' + sale.saleNumber) })]) } });
  for (const value of [customer.name,'เงินดาวน์','2,000.00 บาท','รอไฟแนนซ์โอน','7,000.00 บาท',
    'DEMO-TXN','DEMO-GF','สายชาร์จ','ส่วนลด']) expect(JSON.stringify(soldCard.contents)).toContain(value);
  expect(soldCard.contents).toMatchObject({ body: { contents: expect.arrayContaining([
    expect.objectContaining({ contents: [expect.objectContaining({ text: 'Apple iPhone' }), expect.objectContaining({ text: 'IMEI 001234567890123' })] }),
    expect.objectContaining({ contents: [expect.objectContaining({ text: 'Apple iPad' }), expect.objectContaining({ text: 'IMEI 001234567890124' })] }),
  ]) } });
  expect(sendCard.mock.calls.filter(([, flex]) => flex.altText.startsWith('สรุปงานประจำวัน'))
    .every(([, flex]) => !JSON.stringify(flex).includes('IMEI'))).toBe(true);
  expect(contents.some(card => card.includes('ยอดขายรวม') && card.includes('ไฟแนนซ์นอก 1 บิล'))).toBe(true);
  const messages = await db.notificationLog.findMany({ where: { recipient: group, status: 'SENT' } });

  expect(messages.every(msg => msg.recipient === group && !msg.message.includes(customer.name))).toBe(true);
  expect(messages.filter(msg => msg.relatedId?.startsWith('staff:shop.intake:'))).toHaveLength(2);
  expect(messages.filter(msg => msg.relatedId?.startsWith('staff:shop.sale:'))).toHaveLength(1);
  expect(messages.find(msg => msg.relatedId?.startsWith('staff:shop.sale:'))?.message).toContain('9,500.00 บาท');
  const daily = messages.filter(msg => msg.relatedId === `staff:shop.daily:${branch.id}:2034-04-03`);
  expect(daily).toHaveLength(1);
  expect(daily[0].message).toContain('รับเข้า 2 เครื่อง · ขาย 2 เครื่อง');
  expect(daily[0].message).toContain('ไฟแนนซ์นอก 1 บิล · 9,500.00 บาท');
  expect(daily[0].message).toContain('ขายสด 0 บิล');
  const personal = 'U' + '3'.repeat(32);
  await db.user.update({ where: { id: seller.id }, data: { lineStaffUserId: personal } });
  for (const key of ['shop.sale', 'shop.sale_voided', 'shop.intake', 'shop.daily'] as const) {
    expect((await staff.sendSample(key, seller.id)).sent).toBe(1);
    expect(sendCard).toHaveBeenLastCalledWith(personal, catalogItem(key).sample.flex, 'line-staff');
  }

  // Fail after handing the durable recipient row to the real worker.
  sendCard.mockRejectedValueOnce(new Error('LINE unavailable'));
  const sample = catalogItem('shop.intake').sample;
  const failure = await staff.notify('shop.intake', { ...sample, dedupeKey: 'retry-fixture' });
  expect(failure).toMatchObject({ failed: 1, queued: 1 });
  const retry = await db.notificationLog.findFirstOrThrow({ where: { relatedId: 'staff:shop.intake:retry-fixture', status: 'RETRY_PENDING' } });
  expect(retry.retryFlexJson).toEqual(sample.flex);
  expect(sendCard).toHaveBeenLastCalledWith(group, sample.flex, 'line-staff', retry.id, expect.anything());
  await db.notificationLog.update({ where: { id: retry.id }, data: { nextRetryAt: new Date(0) } });
  await staff.processShopRetries();
  expect(await db.notificationLog.findUnique({ where: { id: retry.id } })).toMatchObject({ status: 'SENT' });
  expect(sendCard).toHaveBeenLastCalledWith(group, sample.flex, 'line-staff', retry.id, expect.anything());
  expect(sendText).not.toHaveBeenCalled();

  const laterSale = await db.sale.create({ data: {
    saleNumber: randomUUID(), saleType: 'CASH', productId: (await makeProduct('มือถือเครื่องสุดท้าย', 'PHONE_NEW')).id,
    branchId: branch.id, customerId: customer.id, salespersonId: seller.id, netAmount: 5000, sellingPrice: 5000,
  } });
  sendCard.mockRejectedValueOnce(new Error('network unavailable'));
  const pendingSale = await staff.notify('shop.sale', { ...catalogItem('shop.sale').sample, dedupeKey: laterSale.id, branchId: branch.id });
  expect(pendingSale).toMatchObject({ queued: 1, sent: 0 });
  const beforeVoid = sendCard.mock.calls.length;
  await db.sale.update({ where: { id: laterSale.id }, data: { deletedAt: new Date() } });
  await db.notificationLog.updateMany({ where: { relatedId: 'staff:shop.sale:' + laterSale.id }, data: { nextRetryAt: new Date(0) } });
  await staff.processShopRetries();
  expect(sendCard).toHaveBeenCalledTimes(beforeVoid);
  expect(await db.notificationLog.findFirstOrThrow({ where: { relatedId: 'staff:shop.sale:' + laterSale.id } }))
    .toMatchObject({ status: 'CANCELLED', blockReason: 'SHOP_SALE_VOIDED' });

});

it('keeps a daily report during a missing-group outage and delivers the original card after recovery', async () => {
  const when = new Date('2040-09-03T00:05:00+07:00');
  const company = await db.companyInfo.upsert({ where: { companyCode: 'SHOP' }, create: {
    nameTh: 'Test', directorName: 'Test', address: 'Test', taxId: 'Test', companyCode: 'SHOP' }, update: {} });
  const branch = await db.branch.create({ data: { name: 'สาขาคิวสรุป', companyId: company.id } });
  const rules = StaffNotifyRulesService.defaults();
  rules['shop.intake'].enabled = false;
  rules['shop.daily'].enabled = true;
  const notify = vi.fn().mockResolvedValue({ skipped: 'no_recipients', recipients: 0, sent: 0, deduped: 0, failed: 0, quotaSkipped: 0 });
  await db.systemConfig.deleteMany({ where: { key: { in: ['shop_daily_line_cursor','shop_daily_line_cursor_enabled_since'] } } });
  const reports = new ShopGroupReports(db, new OwnerIntakeService(db), { notify } as never,
    { getEffectiveRules: async () => rules } as never);
  await reports.tick(when);
  const reference = '2040-09-02';
  expect(await reports.deliveryIssues()).toContainEqual(expect.objectContaining({ reference, branchId: branch.id, reason: 'no_recipients' }));
  const original = notify.mock.calls.find(([, payload]) => payload.branchId === branch.id)?.[1];
  expect(original).toBeDefined();
  notify.mockClear().mockResolvedValue({ sent: 1, recipients: 1, deduped: 0, failed: 0, quotaSkipped: 0 });
  await reports.tick(new Date(when.getTime() + 6 * 60_000));
  expect(notify).toHaveBeenCalledWith('shop.daily', original);
  expect(await reports.deliveryIssues()).not.toContainEqual(expect.objectContaining({ reference, branchId: branch.id }));
});

it('counts an installment sale on activation day and the void on the following day, including when rebuilding a past day', async () => {
  const first = new Date('2041-07-01T23:59:00+07:00');
  const active = new Date('2041-07-02T00:01:00+07:00');
  const voided = new Date('2041-07-03T00:01:00+07:00');
  const company = await db.companyInfo.upsert({ where: { companyCode: 'SHOP' }, create: {
    nameTh: 'Test', directorName: 'Test', address: 'Test', taxId: 'Test', companyCode: 'SHOP' }, update: {} });
  const branch = await db.branch.create({ data: { name: 'สาขาบิลข้ามวัน', companyId: company.id } });
  const customer = await db.customer.create({ data: { name: 'ลูกค้าทดสอบ' } });
  const seller = await db.user.create({ data: { role: 'SALES', name: 'ผู้ขาย', email: randomUUID() + '@test.invalid', password: 'x' } });
  const draft = async () => {
    const product = await db.product.create({ data: { category: 'PHONE_NEW', name: 'Phone', brand: 'Test', model: 'Test', branchId: branch.id, costPrice: 1 } });
    const participants = { branchId: branch.id, productId: product.id, customerId: customer.id, salespersonId: seller.id };
    const contract = await db.contract.create({ data: {
      ...participants, contractNumber: randomUUID(), planType: 'STORE_WITH_INTEREST', sellingPrice: 1200, downPayment: 200, financedAmount: 1000,
      storeCommission: 100, totalMonths: 2, monthlyPayment: 500, interestRate: 0, interestTotal: 0, vatAmount: 0, status: 'ACTIVE', createdAt: first,
    } });
    return db.sale.create({ data: { ...participants, saleType: 'INSTALLMENT', saleNumber: randomUUID(),
      contractId: contract.id, sellingPrice: 1200, netAmount: 1200, createdAt: first } });
  };
  const sale = await draft();
  await db.$transaction(async tx => {
    await recordShopSaleEvent(tx, { id: sale.id }, 'SALE', active);
    await recordShopSaleEvent(tx, { id: sale.id }, 'VOID', voided, seller.id);
    await tx.sale.update({ where: { id: sale.id }, data: { deletedAt: voided } });
  });
  const legacy = await draft();
  await db.journalEntry.create({ data: { entryNumber: randomUUID(), companyId: company.id, entryDate: active, description: 'ทดสอบวันเปิดสัญญา',
    createdById: seller.id, status: 'POSTED', postedAt: active, metadata: { contractId: legacy.contractId, tag: '1A' } } });
  await draft(); // Historical contract without an activation timestamp.
  const rules = StaffNotifyRulesService.defaults();
  rules['shop.intake'].enabled = false;
  rules['shop.daily'].enabled = true;
  const notify = vi.fn().mockResolvedValue({ sent: 1, recipients: 1, deduped: 0, quotaSkipped: 0, failed: 0 });
  const reports = new ShopGroupReports(db, new OwnerIntakeService(db), { notify } as never, { getEffectiveRules: async () => rules } as never);
  await db.systemConfig.deleteMany({ where: { key: { in: ['shop_daily_line_cursor','shop_daily_line_cursor_enabled_since'] } } });
  for (const day of ['02', '03', '04']) await reports.tick(new Date('2041-07-' + day + 'T00:05:00+07:00'));
  const cards = notify.mock.calls.filter(([, p]) => p.branchId === branch.id).map(([, p]) => p);
  expect(cards).toHaveLength(3);
  expect(cards[0].lines.join(' ')).toContain('ผ่อนร้าน 0 บิล');
  expect(cards[0].lines.join(' ')).toContain('บิลผ่อนที่สร้างวันนี้ 1 บิลยังไม่รวมในยอดขาย');
  expect(cards[1].lines.join(' ')).toContain('ผ่อนร้าน 2 บิล · 2,600.00 บาท');
  expect(cards[2].lines.join(' ')).toContain('ผ่อนร้าน 0 บิล');
  expect(cards[2].lines.join(' ')).toMatch(/ยกเลิกวันนี้.*1 บิล.*1,300.00 บาท/);
});

it('cancels pending jobs on switch-off and does not backfill receipts from the disabled interval', async () => {
  const seller = await db.user.create({ data: { role: 'OWNER', name: 'เจ้าของ', email: randomUUID() + '@test.invalid', password: 'x' } });
  const rules = new StaffNotifyRulesService(db, new AuditService(db));
  const settings = StaffNotifyRulesService.defaults();
  settings['shop.intake'].enabled = true;
  await rules.saveRules(settings, seller.id);
  const key = randomUUID();
  const job = await db.shopReportJob.create({ data: { event: 'shop.intake', eventKey: key, reference: key, branchId: 'fixture', payload: {} } });
  settings['shop.intake'].enabled = false;
  await rules.saveRules(settings, seller.id);
  expect(await db.shopReportJob.findUniqueOrThrow({ where: { id: job.id } })).toMatchObject({ status: 'SKIPPED', detail: 'disabled' });
  const old = new Date(Date.now() - 2 * 86400_000).toISOString();
  await db.systemConfig.upsert({ where: { key: 'shop_intake_line_cursor' }, create: { key: 'shop_intake_line_cursor', value: old }, update: { value: old } });
  settings['shop.intake'].enabled = true;
  await rules.saveRules(settings, seller.id);
  const since = await db.systemConfig.findUniqueOrThrow({ where: { key: 'shop_intake_line_cursor_enabled_since' } });
  const source = { shopNotificationRows: vi.fn().mockResolvedValue({ rows: [] }) };
  const reports = new ShopGroupReports(db, source as never, { notify: vi.fn() } as never, rules);
  const now = new Date(Date.parse(since.value) + 60_000);
  await reports.tick(now);
  expect(source.shopNotificationRows).toHaveBeenCalledWith({ gte: new Date(since.value), lte: now }, expect.any(Array));
});

it('starts the very first scan at enablement after several days offline', async () => {
  const since = new Date('2045-03-04T10:30:00+07:00');
  const now = new Date('2045-03-07T10:30:00+07:00');
  const settings = StaffNotifyRulesService.defaults();
  settings['shop.intake'].enabled = settings['shop.daily'].enabled = true;
  for (const key of ['shop_intake_line_cursor', 'shop_daily_line_cursor']) {
    await db.systemConfig.deleteMany({ where: { key } });
    const marker = key + '_enabled_since';
    await db.systemConfig.upsert({ where: { key: marker }, create: { key: marker, value: since.toISOString() }, update: { value: since.toISOString() } });
  }
  const source = { shopNotificationRows: vi.fn().mockResolvedValue({ rows: [] }) };
  const reports = new ShopGroupReports(db, source as never, { notify: vi.fn().mockResolvedValue({ recipients: 1, sent: 1, deduped: 0 }) } as never,
    { getEffectiveRules: async () => settings } as never);
  await reports.tick(now);
  expect(source.shopNotificationRows).toHaveBeenCalledWith({ gte: since, lte: new Date(since.getTime() + 15 * 60_000) }, expect.any(Array));
  const daily = await db.systemConfig.findUniqueOrThrow({ where: { key: 'shop_daily_line_cursor' } });
  expect(daily.value).toBe(new Date('2045-03-04T00:00:00+07:00').toISOString());
});

it('restricts shop logs to owners and keeps queued Flex payloads out of the log API', async () => {
  const key = 'staff:shop.sale:' + randomUUID();
  await db.notificationLog.create({ data: { channel: 'LINE', channelKey: 'line-staff', recipient: 'private-group', status: 'SENT',
    message: 'IMEI 000000000000000', relatedId: key, retryFlexJson: { type: 'flex' } } });
  const stats = new NotificationStatsService(db, {} as never);
  const api = new NotificationsController(stats as never, {} as never);
  for (const id of ['manager-a', 'manager-b']) {
    expect(await api.findLogs({ user: { id, role: 'BRANCH_MANAGER' } }, undefined, undefined, key)).toEqual([]);
  }
  const owner = await api.findLogs({ user: { id: 'owner', role: 'OWNER' } }, undefined, undefined, key);
  expect(owner).toHaveLength(1);
  expect(owner[0]).not.toHaveProperty('retryFlexJson');
});

it('splits a supplier receipt into repeatable pages and keeps every receipt IMEI with its own received cost', async () => {
  const at = new Date('2048-04-10T13:00:00+07:00');
  const shop = await db.companyInfo.upsert({ where: { companyCode: 'SHOP' }, update: {},
    create: { companyCode: 'SHOP', nameTh: 'Test', directorName: 'Test', address: 'Test', taxId: 'Test' } });
  const branch = await db.branch.create({ data: { name: 'Test', companyId: shop.id } });
  const actor = await db.user.create({ data: { email: randomUUID() + '@test.invalid', name: 'Test', password: 'x', role: 'OWNER' } });
  const supplier = await db.supplier.create({ data: { name: 'Fixture', phone: '020000000' } });
  const po = await db.purchaseOrder.create({ data: { poNumber: randomUUID(), supplierId: supplier.id, createdById: actor.id,
    orderDate: at, totalAmount: 900, status: 'FULLY_RECEIVED', accessCompanyCode: 'SHOP', accessBranchId: branch.id } });
  const item = await db.pOItem.create({ data: { poId: po.id, quantity: 9, unitPrice: 100, category: 'PHONE_NEW' } });
  const gr = await db.goodsReceiving.create({ data: { poId: po.id, grNumber: randomUUID(), receivedById: actor.id, receivedBranchId: branch.id, createdAt: at } });
  for (let n = 1; n <= 9; n++) {
    const product = await db.product.create({ data: { category: 'PHONE_NEW', name: 'Fixture', brand: 'Apple', model: 'iPhone',
      color: n % 2 ? 'สีดำ' : null, storage: n % 3 ? '128 GB' : null,
      poId: po.id, branchId: branch.id, costPrice: 99 } });
    await db.goodsReceivingItem.create({ data: { receivingId: gr.id, poItemId: item.id, productId: product.id, status: 'PASS',
      imeiSerial: String(n).padStart(15, '0'), receivedCost: 100 + n } });
  }
  const since = new Date(at.getTime() - 60_000).toISOString();
  for (const key of ['shop_intake_line_cursor', 'shop_intake_line_cursor_enabled_since']) {
    await db.systemConfig.upsert({ where: { key }, create: { key, value: since }, update: { value: since } });
  }
  const settings = StaffNotifyRulesService.defaults();
  settings['shop.intake'].enabled = true;
  const reports = new ShopGroupReports(db, new OwnerIntakeService(db), { notify: async () => ({ recipients: 1, sent: 1, deduped: 0 }) } as never,
    { getEffectiveRules: async () => settings } as never);
  await reports.tick(at);
  await reports.tick(new Date(at.getTime() + 60_000));
  const jobs = await db.shopReportJob.findMany({ where: { event: 'shop.intake', reference: gr.grNumber } });
  expect(jobs).toHaveLength(2);
  const entries = jobs.flatMap(job => intakeDeviceRows((job.payload as unknown as { flex: { contents: unknown } }).flex.contents));
  for (let n = 1; n <= 9; n++) {
    const variant = `Apple iPhone · ${n % 2 ? 'สีดำ' : 'ไม่ระบุสี'} · ${n % 3 ? '128 GB' : 'ไม่ระบุความจุ'}`;
    expect(entries).toContainEqual([variant, 'IMEI ' + String(n).padStart(15, '0'), (100 + n) + '.00 บาท']);
  }
});
