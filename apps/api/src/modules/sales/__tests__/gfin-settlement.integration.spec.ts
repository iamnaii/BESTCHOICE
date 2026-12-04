import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, Prisma } from '@prisma/client';
import { seedShopCoa } from '../../../../prisma/seed-coa-shop';
import { JournalAutoService } from '../../journal/journal-auto.service';
import { CompanyResolverService } from '../../journal/company-resolver.service';
import { ShopAccountResolver } from '../../journal/shop-account-resolver.service';
import { ShopCashSaleTemplate } from '../../journal/cpa-templates/shop-cash-sale.template';
import { ShopExternalFinanceSaleTemplate } from '../../journal/cpa-templates/shop-external-finance-sale.template';
import { ShopExternalFinanceReceiptTemplate } from '../../journal/cpa-templates/shop-external-finance-receipt.template';
import { ExchangeCancelReversalTemplate } from '../../journal/cpa-templates/exchange-cancel-reversal.template';
import { FinanceReceivableService } from '../../finance-receivable/finance-receivable.service';
import { SalesQueryService } from '../services/sales-query.service';
import { SaleWriterService } from '../services/sale-writer.service';
import { SaleVoidService } from '../services/sale-void.service';
import { AccessSnapshotService } from '../../employee-access/access-snapshot.service';
import { AccessResourceService } from '../../employee-access/access-resource.service';
import { AccessSalesBoundaries } from '../../employee-access/access-sales-boundaries';
import { ACCESS_BOUNDARIES } from '../../employee-access/access-policy.registry';
import { currentDomainAccess } from '../../employee-access/access-execution-context';
import { previewGfinSale } from '../services/gfin-sale-quote';

// Only the disposable local harness or the workflow's disposable Postgres service.
const isLocalTestDb = process.env.DATABASE_URL?.includes('/bc_vitest_test?host=/tmp/bc-vitest-db.');
const isWorkflowTestDb = process.env.GITHUB_ACTIONS === 'true'
  && process.env.NODE_ENV === 'test'
  && process.env.DATABASE_URL === 'postgresql://test:test@localhost:5432/test_db?schema=public';
if (!isLocalTestDb && !isWorkflowTestDb) throw new Error('Use tools/test-db-vitest.sh or the isolated CI database');
const db = new PrismaClient();
const journal = new JournalAutoService(db as never);
const companies = new CompanyResolverService(db as never);
const writer = new SaleWriterService(db as never, new ShopCashSaleTemplate(journal, db as never, companies),
  new ShopAccountResolver(db as never), new ShopExternalFinanceSaleTemplate(journal, db as never, companies));
const receivables = new FinanceReceivableService(db as never, new ShopExternalFinanceReceiptTemplate(journal, db as never, companies));
const voids = new SaleVoidService(db as never, new ExchangeCancelReversalTemplate(journal, db as never));
let branchId: string, userId: string, customerId: string;
async function input(extra: Record<string, unknown> = {}) {
  const product = await db.product.create({ data: { name: 'TEST GFIN 15 Pro', brand: 'Apple', model: 'iPhone 15 Pro', storage: '256GB', category: 'PHONE_USED', deviceOrigin: 'THAI', costPrice: 15000, branchId, cashPrice: 24900, installmentPrice: 21200, financePrice: 19400 } });
  return { saleType: 'EXTERNAL_FINANCE', productId: product.id, branchId, customerId, sellingPrice: 19400, financeCompany: 'GFIN', downPayment: 0, paymentMethod: 'CASH', gfinDownPct: 25, gfinExpectedTransfer: 22239.00, ...extra };
}
async function balance(saleId: string) {
  const originals = await db.journalEntry.findMany({ where: { metadata: { path: ['saleId'], equals: saleId }, deletedAt: null }, include: { lines: true } });
  const reversals = await db.journalEntry.findMany({ where: { OR: originals.map(e => ({ metadata: { path: ['reversesEntryId'], equals: e.id } })), deletedAt: null }, include: { lines: true } });
  const entries = [...originals, ...reversals];
  expect(entries.length).toBeGreaterThan(0);
  for (const entry of entries) {
    expect(entry.lines.reduce((n, l) => n.plus(l.debit).minus(l.credit), new Prisma.Decimal(0)).toFixed(2)).toBe('0.00');
  }
  return entries.flatMap(e => e.lines).filter(l => l.accountCode === 'S11-3101').reduce((n, l) => n.plus(l.debit).minus(l.credit), new Prisma.Decimal(0)).toFixed(2);
}
describe('GFIN sale → receivable → ledger / reversal', () => {
  beforeAll(async () => {
    await seedShopCoa(db);
    const shop = await db.companyInfo.findFirstOrThrow({ where: { companyCode: 'SHOP', deletedAt: null } });
    userId = (await db.user.upsert({ where: { email: 'admin@bestchoice.com' }, update: {}, create: { email: 'admin@bestchoice.com', password: 'test-only', name: 'TEST', role: 'OWNER' } })).id;
    branchId = (await db.branch.create({ data: { name: 'TEST GFIN', companyId: shop.id, shopCashAccountCode: 'S11-1101' } })).id;
    customerId = (await db.customer.create({ data: { name: 'TEST GFIN', phone: '0800000001' } })).id;
    await db.gfinModelMapping.deleteMany();
    await db.gfinOverpriceRule.deleteMany();
    await db.gfinRateFactor.deleteMany();
    await db.gfinModelMapping.create({ data: { gfinSeries: 'iPhone 15 Pro', storage: '256GB', condition: 'HAND_2', maxPrice: 23900, modelMatchPattern: 'iPhone 15 Pro' } });
    await db.gfinOverpriceRule.create({ data: { label: '15 Pro', seriesPattern: 'iPhone 15 Pro', condition: 'HAND_2', allowance: 2000, maxMonths: 12, minDownPct: 25 } });
    await db.gfinRateFactor.create({ data: { months: 12, shopCommissionPct: 15, factor: '.17', feePerInstallment: 100 } });
  });
  afterAll(() => db.$disconnect());

  it('persists exact payout and fixed fee, partial/full receipts clear the same gross ledger', async () => {
    const gift = await db.product.create({ data: { name: 'เคสทดสอบ', category: 'ACCESSORY', brand: 'Apple',
      model: 'iPhone 15 Pro', branchId, costPrice: 120 } });
    const dto = await input({ bundleProductIds: [gift.id] });
    const sale = await writer.createExternalFinanceSale(dto, userId, 19400, 0, { role: 'OWNER' });
    expect(sale.netAmount.toFixed(2)).toBe('19400.00');
    expect(sale.financeAmount?.toFixed(2)).toBe('19400.00');
    expect(sale.gfinCalculation).toMatchObject({ financedAmount: '19425.00', netTransferToShop: '22239.00' });
    const record = await db.financeReceivable.findUniqueOrThrow({ where: { saleId: sale.id } });
    expect([record.expectedAmount.toFixed(2), record.commissionAmount?.toFixed(2), record.netExpectedAmount.toFixed(2)]).toEqual(['22339.00', '100.00', '22239.00']);
    const reports = new SalesQueryService(db as never);
    const actor = { id: userId, role: 'OWNER' };
    const report = await reports.findAll({ search: sale.saleNumber }, actor);
    expect(report.summary).toMatchObject({ totalAmount: 22239, financeAmount: 22239, totalProfit: 7119 });
    const detail = await reports.findOne(sale.id, actor);
    expect(JSON.parse(JSON.stringify(detail))).toMatchObject({ giftCostSnapshot: '120', earnedAmount: '22239', profit: '7119', pendingTransfer: '22239' });
    expect(await balance(sale.id)).toBe('22339.00');
    await expect(receivables.update(record.id, { commissionRate: .1 })).rejects.toThrow('คำนวณไว้ตอนขาย');
    await receivables.recordReceive(record.id, { receivedAmount: 10000, receivedDate: new Date().toISOString() }, userId);
    expect(await balance(sale.id)).toBe('12339.00');
    await receivables.recordReceive(record.id, { receivedAmount: 22239.00, receivedDate: new Date().toISOString() }, userId);
    const exported = await reports.exportRows({ search: sale.saleNumber }, actor);
    expect(JSON.parse(JSON.stringify(exported.data[0]))).toMatchObject({ profit: '7119', pendingTransfer: '0' });
    expect(await balance(sale.id)).toBe('0.00');
  });
  it('combines an imported bill and its gifts across pages and exports with owner access', async () => {
    const orderNumber = 'REPORT-TOOLTIFY-01';
    const imported = { source: 'TOOLTIFY', orderNumber, shopLabel: 'ร้านทดสอบ', buyerLabel: 'ผู้ซื้อ',
      salespersonName: 'พนักงาน', soldAt: new Date('2025-01-01T13:00:00Z'), importBatch: 'synthetic',
      priceGroup: 'ราคาปลีก', saleChannel: 'CASH', paymentType: 'CASH' };
    await db.importedSale.createMany({ data: [
      { ...imported, barcode: 'PHONE-01', productName: 'เครื่อง', category: 'iPhone มือ 2', salePrice: 10000, listPrice: 10000, costTotal: 8000, profit: 2000 },
      { ...imported, barcode: 'CASE-01', productName: 'เคส', category: 'Accessories', salePrice: 0, listPrice: 100, costTotal: 50, profit: -50 },
    ] });
    const reports = new SalesQueryService(db as never);
    const actor = { id: userId, role: 'OWNER' };
    const report = await reports.reportPage({ includeHistory: true, limit: 1, page: 2 }, actor);
    expect(report.total).toBe(2);
    expect(report.data[0]).toMatchObject({ reportSource: 'TOOLTIFY', saleNumber: orderNumber });
    expect(report.summary).toMatchObject({ totalAmount: 32239, totalProfit: 9069 });
    const file = await reports.exportRows({ includeHistory: true, search: orderNumber }, actor);
    expect(JSON.parse(JSON.stringify(file.data))).toMatchObject([{ earnedAmount: '10000', giftCostSnapshot: '50', costPriceSnapshot: '8000', profit: '1950' }]);
    const staff = await reports.reportPage({ includeHistory: true, search: orderNumber }, { ...actor, role: 'SALES', branchId });
    expect(staff.total).toBe(0);
  });
  it('void reverses the full GFIN adjustment and restores inventory', async () => {
    const dto = await input();
    const sale = await writer.createExternalFinanceSale(dto, userId, 19400, 0, { role: 'OWNER' });
    await voids.voidSale(sale.id, { id: userId, role: 'OWNER' }, 'ทดสอบยกเลิก GFIN');
    const events = await db.shopSaleEvent.findMany({ where: { saleId: sale.id }, orderBy: { kind: 'asc' } });
    expect(events.map(e => [e.kind, e.amount.toFixed(2)])).toEqual([['SALE', '22239.00'], ['VOID', '22239.00']]);
    expect(await balance(sale.id)).toBe('0.00');
    expect((await db.product.findUniqueOrThrow({ where: { id: dto.productId } })).status).toBe('IN_STOCK');
  });
  it('stale totals, missing preview, or wrong cash down fail before selling stock', async () => {
    for (const extra of [{ gfinExpectedTransfer: 22238.75 }, { gfinExpectedTransfer: 19400 }, { gfinExpectedTransfer: undefined }, { downPayment: 100 }]) {
      const dto = await input(extra);
      await expect(writer.createExternalFinanceSale(dto, userId, 19400, 0, { role: 'OWNER' })).rejects.toThrow('ยอด GFIN');
      expect(await db.sale.count({ where: { productId: dto.productId } })).toBe(0);
      expect((await db.product.findUniqueOrThrow({ where: { id: dto.productId } })).status).toBe('IN_STOCK');
    }
  });
  it('non-GFIN keeps the original split and no GFIN snapshot', async () => {
    const dto = await input({ financeCompany: 'OTHER FINANCE' });
    const sale = await writer.createExternalFinanceSale(dto, userId, 19400, 0, { role: 'OWNER' });
    expect(sale.gfinCalculation).toBeNull();
    expect((await db.financeReceivable.findUniqueOrThrow({ where: { saleId: sale.id } })).netExpectedAmount.toFixed(2)).toBe('19400.00');
    expect(await balance(sale.id)).toBe('19400.00');
  });
  it('nonzero customer down is recorded separately from the GFIN payout', async () => {
    const dto = await input({ gfinDownPct: 30, downPayment: 1300, gfinExpectedTransfer: 20750.00 });
    const sale = await writer.createExternalFinanceSale(dto, userId, 19400, 0, { role: 'OWNER' });
    expect(sale.financeAmount?.toFixed(2)).toBe('18100.00');
    expect(sale.downPaymentAmount?.toFixed(2)).toBe('1300.00');
    expect(await balance(sale.id)).toBe('20850.00');
    const record = await db.financeReceivable.findUniqueOrThrow({ where: { saleId: sale.id } });
    await receivables.recordReceive(record.id, { receivedAmount: 20750.00, receivedDate: new Date().toISOString() }, userId);
    expect(await balance(sale.id)).toBe('0.00');
  });
  it('ใส่เงินดาวน์เป็นบาท: preview และบันทึกขายคิดแบบเครื่องมือพนักงาน (คง 25% ลดราคาที่กรอก GFIN — แบบ ก 4/12/2569)', async () => {
    // 19,425 − 5,000 = 14,425 ÷ 75% → 19,500 · วางดาวน์ใน GFIN 4,875 · ยอดจัด 14,625 · คอม 2,193.75 · โอน 16,819 − 100
    const dto = await input({ gfinDownPct: undefined, gfinDownAmount: 5000, downPayment: 5000, gfinExpectedTransfer: 16719 });
    const quote = await previewGfinSale(db as never, { productId: dto.productId, branchId, netAmount: 19400, downAmount: 5000 }, { role: 'OWNER' });
    expect(quote).toMatchObject({
      downAmountRange: { min: 0, max: 14200 },
      calculation: {
        downPct: 25, gfinPriceIn: '19500.00', downAmountByFormula: '4875.00', downAmountActual: '5000.00',
        financedAmount: '14625.00', netTransferToShop: '16719.00',
      },
    });
    const sale = await writer.createExternalFinanceSale(dto, userId, 19400, 0, { role: 'OWNER' });
    expect(sale.downPaymentAmount?.toFixed(2)).toBe('5000.00');
    expect(sale.financeAmount?.toFixed(2)).toBe('14400.00');
    expect(sale.gfinCalculation).toMatchObject({ downPct: 25, gfinPriceIn: '19500.00', downAmountActual: '5000.00', netTransferToShop: '16719.00' });
    expect(await balance(sale.id)).toBe('16819.00');
  });
  it('เงินดาวน์เป็นบาทเกินช่วงที่ GFIN รับ → ไม่ขาย ไม่ตัดสต๊อก', async () => {
    const dto = await input({ gfinDownPct: undefined, gfinDownAmount: 14300, downPayment: 14300, gfinExpectedTransfer: 5794 });
    await expect(writer.createExternalFinanceSale(dto, userId, 19400, 0, { role: 'OWNER' }))
      .rejects.toThrow('เงินดาวน์ใส่ได้ 0 – 14,200 บาท');
    expect(await db.sale.count({ where: { productId: dto.productId } })).toBe(0);
    expect((await db.product.findUniqueOrThrow({ where: { id: dto.productId } })).status).toBe('IN_STOCK');
  });
  it('managed sales can quote within their branch without finance settings permission', async () => {
    const staff = await db.user.create({ data: { email: 'gfin-staff@test.invalid', password: 'unused', name: 'TEST GFIN STAFF', role: 'SALES', accessManaged: true, branchId } });
    const position = await db.accessPosition.create({ data: { code: 'GFIN-QUOTE-TEST', name: 'GFIN sales test', permissions: ['sales.create', 'products.read'] } });
    await db.employeeAccessAssignment.create({ data: { userId: staff.id, positionId: position.id, companyCode: 'SHOP', scope: 'BRANCHES', branches: { create: [{ branchId }] } } });
    const snapshots = new AccessSnapshotService(db as never);
    const resources = new AccessResourceService(db as never, snapshots);
    new AccessSalesBoundaries({} as never, resources, {} as never, { project: async (value: unknown) => value } as never).onModuleInit();
    const dto = await input();
    const body = { productId: dto.productId, branchId, netAmount: 19400 };
    const req = { body, query: { company: 'SHOP' }, user: { id: staff.id, role: 'SALES', branchId } };
    const boundary = ACCESS_BOUNDARIES.get('SalesController.gfinQuote')!;
    const proof = await boundary(req, await snapshots.forUser(staff.id), 'sales.create');
    if (proof.kind !== 'selection' || !proof.execute) throw new Error('Expected scoped selection');
    const quote = await proof.execute(() => previewGfinSale(currentDomainAccess()!.client, body, req.user));
    expect(quote).toMatchObject({ calculation: { netTransferToShop: '22239.00' } });
    const foreign = await db.branch.create({ data: { name: 'TEST FOREIGN GFIN', companyId: (await db.branch.findUniqueOrThrow({ where: { id: branchId } })).companyId } });
    req.body = { ...body, branchId: foreign.id };
    const denied = await boundary(req, await snapshots.forUser(staff.id), 'sales.create');
    if (denied.kind !== 'selection' || !denied.execute) throw new Error('Expected scoped selection');
    await expect(denied.execute(() => Promise.resolve({}))).rejects.toThrow();
  });
});
