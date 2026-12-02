import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../../prisma/prisma.service';
import { hashImportValue, receiptDigest } from '../../cli/tooltify-cutover/canonicalize';
import { saleIdentity } from '../../cli/tooltify-cutover/plan-targets';
import { TOOLTIFY_CUTOVER_AT } from '../imported-sales/tooltify-cutover';
import { StockIntakeAnalyticsService } from '../products/services/stock-intake-analytics.service';
import { StockSalesAnalyticsService } from '../products/services/stock-sales-analytics.service';
import { ownerPeriods, ownerProfitMonths } from './owner-device-periods';
import { OwnerIntakeService } from './owner-intake.service';
import { OwnerLegacyService } from './owner-legacy.service';

if (!process.env.DATABASE_URL?.includes('/bc_vitest_test?host=/tmp/bc-vitest-db.')) {
  throw new Error('Use tools/test-db-vitest.sh with its isolated PostgreSQL database');
}

// Fictional Tooltify history in 2019 (before the cutover; no other owner-home or stock spec uses
// these months) and native rows in 2036 for the after-cutover rules.
const db = new PrismaService();
const at = (iso: string) => new Date(iso + '+07:00');
const cutover = TOOLTIFY_CUTOVER_AT;
const now = at('2019-12-02T10:00:00');
const periods = ownerPeriods(now);
const later = at('2036-12-02T10:00:00');
let branchId: string;
const branchName = 'ร้านทดสอบ ' + randomUUID();

beforeAll(async () => {
  const company = await db.companyInfo.upsert({
    where: { companyCode: 'SHOP' },
    update: {},
    create: {
      companyCode: 'SHOP',
      nameTh: 'Fixture',
      taxId: '0000000000000',
      address: 'Fixture',
      directorName: 'Fixture',
    },
  });
  branchId = (await db.branch.create({ data: { name: branchName, companyId: company.id } })).id;
  const closed = await db.branch.create({
    data: { name: 'ร้านที่ปิดแล้ว ' + randomUUID(), companyId: company.id, isActive: false },
  });

  // Sold history: devices, accessories, a discount line, two salespeople, a row outside the
  // windows, a line without a verified cutover origin and a line whose origin branch is closed
  // (the stock graph counts neither as a sold device; their money still counts).
  const batchId = randomUUID();
  const fileSha256 = hashImportValue(batchId);
  const closedFile = hashImportValue([batchId, 'closed']);
  const sale = (
    soldAt: string,
    category: string,
    productName: string,
    salePrice: number,
    profit: number,
    salespersonName: string,
  ) => ({
    id: randomUUID(),
    source: 'TOOLTIFY',
    barcode: randomUUID(),
    orderNumber: 'OWNER-LEGACY-' + soldAt,
    productName,
    category,
    buyerLabel: 'ลูกค้าทดสอบ',
    paymentType: 'CASH',
    priceGroup: 'ราคาปลีก',
    saleChannel: 'CASH',
    salespersonName,
    soldAt: at(soldAt),
    sourceOccurrence: 1,
    salePrice,
    listPrice: salePrice,
    costTotal: salePrice - profit,
    profit,
    importBatch: batchId,
  });
  const attributed = [
    sale('2019-11-01T09:00:00', 'iPhone มือ 2', 'iPhone 13', 10000, 2000, ' สมชาย '),
    sale('2019-11-01T09:00:00', 'Accessories', 'เคส', 0, -50, 'สมชาย'),
    sale('2019-11-01T09:00:00', '-', 'ส่วนลดเงินดาวน์ 500', -500, -500, 'สมชาย'),
    sale('2019-11-20T12:00:00', 'iPhone มือ 1', 'iPhone 16', 30000, 5000, 'สมหญิง'),
    sale('2019-11-20T12:00:00', 'iPad มือ 1', 'iPad Air แถม', 0, -4000, 'สมหญิง'),
    sale('2019-10-31T23:59:59.999', 'iPhone มือ 2', 'iPhone 8', 7000, 700, 'สมหญิง'),
  ];
  const atClosedBranch = sale(
    '2019-11-26T12:00:00',
    'iPhone มือ 2',
    'iPhone XR',
    4000,
    400,
    'สมชาย',
  );
  const unattributed = sale('2019-11-25T12:00:00', 'iPhone มือ 2', 'iPhone 7', 5000, 500, 'สมชาย');
  const items = [...attributed, atClosedBranch].map((r, i) => ({
    batchId,
    sourceKey: hashImportValue([r.id]),
    disposition: 'CREATE' as const,
    targetType: 'IMPORTED_SALE' as const,
    targetId: r.id,
    identityHash: saleIdentity(r, r.sourceOccurrence),
    payloadHash: hashImportValue(r),
    afterFingerprint: hashImportValue(r),
    dependencyFingerprint: hashImportValue(null),
    sourceRefs: [
      {
        fileSha256: r === atClosedBranch ? closedFile : fileSha256,
        sheet: 'Fixture',
        row: i + 1,
        storeKey: 'fixture',
      },
    ],
  }));
  await db.tooltifyImportBatch.create({
    data: {
      id: batchId,
      canonicalSetId: randomUUID(),
      kind: 'SALES',
      manifestHash: fileSha256,
      planHash: hashImportValue(items),
      reconciliationSnapshot: {
        files: [
          { fileSha256, branchId },
          { fileSha256: closedFile, branchId: closed.id },
        ],
        expectedReceiptsHash: receiptDigest(items),
      },
      sourceCutoverAt: at('2019-11-30T23:00:00'),
      status: 'APPLIED',
      codeRevision: 'fixture',
    },
  });
  await db.importedSale.createMany({ data: [...attributed, atClosedBranch, unattributed] });
  await db.tooltifyImportItem.createMany({ data: items });

  // Receipt history: a DEVICE receipt linked to its opening-stock copy, a DEVICE receipt dated the
  // day after its linked copy, an unlinked DEVICE receipt, an ACCESSORY receipt, an unlinked
  // opening copy, an unlinked opening copy written off later, and a native receipt.
  const device = (
    name: string,
    stockInDate: Date,
    category: 'PHONE_USED' | 'PHONE_NEW',
    deletedAt?: Date,
  ) =>
    db.product.create({
      data: {
        name,
        brand: 'Apple',
        model: name,
        category,
        costPrice: 100,
        branchId,
        stockInDate,
        deletedAt,
      },
    });
  const linkedCopy = await device('iPhone 13 ยกมา', at('2019-11-10T10:00:00'), 'PHONE_USED');
  const lateCopy = await device('iPhone 14 ยกมา', at('2019-11-05T10:00:00'), 'PHONE_USED');
  await device('iPhone 12 ยกมา', at('2019-11-12T10:00:00'), 'PHONE_USED');
  await device(
    'iPhone XS ยกมา ตัดจำหน่ายแล้ว',
    at('2019-11-14T10:00:00'),
    'PHONE_USED',
    at('2019-12-01T09:00:00'),
  );
  await device('iPhone 17', at('2019-12-02T09:00:00'), 'PHONE_NEW');
  // After the cutover the native rule is unchanged: a written-off unit is not a receipt.
  await device('iPhone 18', at('2036-11-10T10:00:00'), 'PHONE_NEW');
  await device('iPhone 18 Pro', at('2036-11-11T10:00:00'), 'PHONE_NEW', at('2036-11-20T10:00:00'));
  const receiptBatch = await db.importedStockReceiptBatch.create({
    data: {
      manifestHash: randomUUID(),
      storeKey: 'TOOLTIFY_OWNER_FIXTURE',
      branchId,
      rangeFrom: at('2019-06-01T00:00:00'),
      rangeTo: at('2019-11-30T23:59:59'),
      cutoverAt: at('2019-11-30T23:59:59'),
      sourceFiles: [],
      proof: {},
    },
  });
  const receipt = (receivedAt: Date, kind: string, productName: string, barcode: string) =>
    db.importedStockReceipt.create({
      data: {
        eventKey: randomUUID(),
        batchId: receiptBatch.id,
        barcode,
        receivedAt,
        occurrence: 1,
        productName,
        rawCategory: kind === 'DEVICE' ? 'iPhone มือ 2' : 'Accessories',
        kind,
        cost: 9000,
        payloadHash: randomUUID(),
        sourceRefs: [],
      },
    });
  const link = (receiptId: string, product: { id: string; stockInDate: Date | null }) =>
    db.importedStockReceiptLink.create({
      data: {
        receiptId,
        productId: product.id,
        referenceStockInDate: product.stockInDate!,
        evidence: { reason: 'Fixture' },
      },
    });
  const linked = await receipt(linkedCopy.stockInDate!, 'DEVICE', 'iPhone 13', '350000000001234');
  await link(linked.id, linkedCopy);
  const late = await receipt(at('2019-11-06T10:00:00'), 'DEVICE', 'iPhone 14', '350000000004321');
  await link(late.id, lateCopy);
  await receipt(at('2019-11-15T10:00:00'), 'ACCESSORY', 'เคส', 'CASE-01');
  await receipt(at('2019-11-20T10:00:00'), 'DEVICE', 'iPhone 11', '350000000005678');
});
afterAll(async () => {
  // Receipt-history specs elsewhere assert global receipt counts; leave none of ours behind.
  const batches = await db.importedStockReceiptBatch.findMany({
    where: { storeKey: 'TOOLTIFY_OWNER_FIXTURE' },
    select: { id: true },
  });
  const batchId = { in: batches.map((b) => b.id) };
  await db.importedStockReceiptLink.deleteMany({ where: { receipt: { batchId } } });
  await db.importedStockReceipt.deleteMany({ where: { batchId } });
  await db.importedStockReceiptBatch.deleteMany({ where: { id: batchId } });
  await db.$disconnect();
});

describe('Tooltify sold history on the owner overview', () => {
  it('counts visible device lines and sums every line, attributed or not', async () => {
    const history = await new OwnerLegacyService(db).periods(periods, cutover);
    expect(history.previousMonth.units).toBe(3);
    expect(history.previousMonth.unattributedDevices).toBe(2);
    expect(history.previousMonth.sales.toString()).toBe('48500');
    expect(history.previousMonth.profit.toString()).toBe('3350');
    expect(history.previousMonth.employees).toEqual([
      { id: 'tooltify:สมหญิง', name: 'สมหญิง', amount: 30000, units: 2 },
      { id: 'tooltify:สมชาย', name: 'สมชาย', amount: 18500, units: 1 },
    ]);
    expect(history.previousToDate.units).toBe(1);
    expect(history.previousToDate.profit.toString()).toBe('1450');
    expect(history.monthToDate.units).toBe(0);
    expect(history.today.employees).toEqual([]);
  });

  it('gives the same November device count as the stock graph', async () => {
    const graph = await new StockSalesAnalyticsService(db).read(branchId, 'devices', now, {
      role: 'OWNER',
    });
    const history = await new OwnerLegacyService(db).periods(periods, cutover);
    expect(graph.monthly.find((row) => row.key === '2019-11')?.count).toBe(
      history.previousMonth.units,
    );
  });

  it('stops at the cutover', async () => {
    const history = await new OwnerLegacyService(db).periods(periods, at('2019-11-20T00:00:00'));
    expect(history.previousMonth.units).toBe(1);
    expect(history.previousMonth.profit.toString()).toBe('1450');
  });

  it('sums Tooltify profit per trend month', async () => {
    const service = new OwnerLegacyService(db);
    const monthly = await service.monthlyProfit(ownerProfitMonths(now, 6), cutover);
    expect(Object.fromEntries([...monthly].map(([k, v]) => [k, v.toString()]))).toEqual({
      '2019-10': '700',
      '2019-11': '3350',
    });
    expect(await service.monthlyProfit(ownerProfitMonths(later, 6), cutover)).toEqual(new Map());
  });
});

describe('Tooltify receipt history on the owner overview', () => {
  it('adds verified DEVICE receipts once, ignores accessories and keeps native receipts', async () => {
    const service = new OwnerIntakeService(db);
    expect(await service.receivedDevices(periods, cutover)).toEqual({
      today: 1,
      monthToDate: 1,
      previousToDate: 0,
      previousMonth: 5,
    });
    expect(await service.receivedDevices(periods)).toEqual({
      today: 1,
      monthToDate: 1,
      previousToDate: 0,
      previousMonth: 3,
    });
  });

  it('gives the same November device count as the stock graph', async () => {
    const graph = await new StockIntakeAnalyticsService(db).read(branchId, 'devices', now, {
      role: 'OWNER',
    });
    expect(graph.monthly.find((row) => row.key === '2019-11')?.count).toBe(5);
    expect(graph.monthly.find((row) => row.key === '2019-12')?.count).toBe(1);
  });

  it('keeps the native rule after the cutover (a written-off unit is not counted)', async () => {
    expect(await new OwnerIntakeService(db).receivedDevices(ownerPeriods(later), cutover)).toEqual({
      today: 0,
      monthToDate: 0,
      previousToDate: 0,
      previousMonth: 1,
    });
  });
});

describe('Tooltify receipt history in the owner intake list', () => {
  const service = new OwnerIntakeService(db);
  const day = (date: string, history: boolean, source?: string, asOf = now) =>
    service.read(
      asOf,
      { date, limit: 100, ...(source && { source }) },
      undefined,
      history ? cutover : undefined,
    );

  it('lists the receipt instead of its opening-stock copy, with the receipt fields', async () => {
    const list = await day('2019-11-10', true);
    expect(list.rows).toEqual([
      {
        id: expect.stringMatching(/^TOOLTIFY_HISTORY:/),
        productId: '',
        source: 'TOOLTIFY_HISTORY',
        receivedAt: at('2019-11-10T10:00:00').toISOString(),
        category: 'PHONE',
        brand: '',
        model: 'iPhone 13',
        storage: null,
        color: null,
        unitCost: 9000,
        supplierId: null,
        supplierName: null,
        identifierSuffix: '1234',
        branchId,
        branchName,
        documentNumber: '',
        href: '',
      },
    ]);
    expect(list.counts).toEqual({ total: 1, phones: 1, tablets: 0, unknown: 0 });
    expect(list.failedSources).toEqual([]);
    const native = await day('2019-11-10', false);
    expect(native.rows.map((row) => row.source)).toEqual(['DIRECT_STOCK']);
  });

  it('hides an opening copy whose receipt is dated a later day, and lists the receipt on its day', async () => {
    expect((await day('2019-11-05', true)).rows).toEqual([]);
    expect((await day('2019-11-06', true)).rows.map((row) => row.model)).toEqual(['iPhone 14']);
    expect((await day('2019-11-05', false)).rows.map((row) => row.source)).toEqual([
      'DIRECT_STOCK',
    ]);
  });

  it('keeps an opening copy written off after the cutover date in its pre-cutover day', async () => {
    expect((await day('2019-11-14', true)).rows.map((row) => row.model)).toEqual([
      'iPhone XS ยกมา ตัดจำหน่ายแล้ว',
    ]);
    expect((await day('2019-11-14', false)).rows).toEqual([]);
    expect((await day('2036-11-11', true, undefined, later)).rows).toEqual([]);
  });

  it('never lists accessory receipts and keeps unlinked opening copies', async () => {
    expect((await day('2019-11-15', true)).counts?.total).toBe(0);
    expect((await day('2019-11-12', true)).rows.map((row) => row.source)).toEqual(['DIRECT_STOCK']);
    expect((await day('2019-11-20', true, 'TOOLTIFY_HISTORY')).rows).toHaveLength(1);
    expect((await day('2019-11-20', true, 'SUPPLIER')).rows).toHaveLength(0);
  });

  it('counts each November day the way the comparison table counts the month', async () => {
    let total = 0;
    for (let d = 1; d <= 30; d++)
      total += (await day(`2019-11-${String(d).padStart(2, '0')}`, true)).counts!.total;
    expect(total).toBe((await service.receivedDevices(periods, cutover)).previousMonth);
    expect((await day('2019-12-02', true)).counts?.total).toBe(
      (await service.receivedDevices(periods, cutover)).today,
    );
  });
});
