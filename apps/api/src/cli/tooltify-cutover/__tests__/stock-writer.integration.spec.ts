import { isAccessoryCompatible } from '@installment/shared';
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { afterAll, expect, it, vi } from 'vitest';
import { hasSellingPrice } from '../../../modules/products/product-enter-stock.util';
import * as priceSync from '../../../utils/product-price-sync.util';
import { reconcileBatch, verifyAppliedBatch } from '../reconcile';
import { applyBatch } from '../batch';
import { hashImportValue, hashSourceDecisions } from '../canonicalize';
import { buildImportPlan, stockTargetFingerprint } from '../plan';
import { writeStockItem } from '../stock-writer';
import type { PlannedItem, PlannedStockItem } from '../types';
import { productData, stockInput } from './preflight-fixtures';

const db = new PrismaClient();
afterAll(() => db.$disconnect());
type Input = Awaited<ReturnType<typeof stockInput>>;

function stock(item: PlannedItem): PlannedStockItem {
  if (item.kind !== 'STOCK') throw Error('expected stock');
  return item;
}
function write(tx: Prisma.TransactionClient, item: PlannedItem) {
  return writeStockItem(tx, stock(item));
}
function planFor(input: Input) {
  input.manifest.decisionsSha256 = hashSourceDecisions(input.decisions);
  return buildImportPlan(db, input);
}
function decision(input: Input) {
  return input.decisions.entries.find((entry) => entry.action === 'RESOLVE_STOCK')!;
}
function withVerifiedSource(input: Input) {
  const totals = { units: input.rows.length, cost: '100.00' };
  return {
    ...input,
    sourceSummary: {
      kind: 'STOCK' as const,
      reported: totals,
      detail: totals,
      delta: { units: 0, cost: '0.00' },
      groups: [
        { branchId: input.rows[0].branchId, kind: 'DEVICE' as const, skuHash: null, totals },
      ],
      evidenceFileSha256s: [input.rows[0].source.fileSha256],
    },
  };
}
function protectedCounts() {
  return Promise.all([
    db.importedSale.count(),
    db.sale.count(),
    db.contract.count(),
    db.payment.count(),
    db.salesCommission.count(),
    db.externalFinanceCommission.count(),
    db.journalEntry.count(),
    db.journalLine.count(),
    db.goodsReceivingItem.count(),
  ]);
}
function templateFor(row: Input['rows'][number]) {
  return db.pricingTemplate.create({
    data: {
      brand: row.brand,
      model: row.model,
      category: row.category,
      storage: '',
      cashPrice: '201.11',
      installmentBestchoicePrice: '212.22',
      installmentFinancePrice: '233.33',
    },
  });
}

it('creates one verified snapshot unit despite two historical sales of the same IMEI', async () => {
  const input = await stockInput(db);
  const row = input.rows[0];
  row.category = 'PHONE_USED';
  row.deviceOrigin = 'IMPORTED';
  row.model = input.manifest.canonicalSetId;
  row.storage = '128 GB';
  row.color = 'Black';
  decision(input).deviceOrigin = 'IMPORTED';
  decision(input).pricing = { mode: 'TEMPLATE' };
  const template = await templateFor(row);
  await db.importedSale.createMany({
    data: [1, 2].map((n) => ({
      source: 'TOOLTIFY',
      barcode: row.barcode,
      productName: row.name,
      category: 'synthetic',
      buyerLabel: 'fixture',
      orderNumber: 'fixture-' + n,
      paymentType: 'CASH',
      priceGroup: 'fixture',
      saleChannel: 'CASH',
      costTotal: '90',
      listPrice: '121',
      salePrice: '120',
      profit: '30',
      salespersonName: 'fixture',
      soldAt: new Date('2026-10-0' + n + 'T12:00:00+07:00'),
      importBatch: 'historical-fixture',
    })),
  });
  const before = await protectedCounts();
  const plan = await planFor(input);
  expect(plan.issues).toEqual([]);
  const receipt = await applyBatch(db, plan, write);
  expect(receipt.created).toBe(1);
  const [product] = await db.product.findMany({
    where: { imeiSerial: row.barcode },
    include: { prices: true },
  });
  expect(await db.product.count({ where: { imeiSerial: row.barcode } })).toBe(1);
  const shop = await db.companyInfo.findUniqueOrThrow({ where: { companyCode: 'SHOP' } });
  expect(product).toMatchObject({
    category: 'PHONE_USED',
    deviceOrigin: 'IMPORTED',
    name: row.name,
    model: row.model,
    brand: row.brand,
    color: row.color,
    storage: row.storage,
    branchId: row.branchId,
    ownedByCompanyId: shop.id,
    stockInDate: new Date(row.importedAt),
    // A used phone goes on sale only after its six photos (owner rule 2026-12-03): priced, queued.
    status: 'PHOTO_PENDING',
    legacyProductCode: 'TTFY-CUTOVER:' + receipt.batchId + ':' + row.sourceKey,
    priceAutofilledAt: expect.any(Date),
  });
  expect(product.costPrice.toFixed(2)).toBe(row.cost);
  const expected = [
    [priceSync.CASH_LABEL, product.cashPrice, '201.11', true],
    [priceSync.INSTALLMENT_LABEL, product.installmentPrice, '212.22', false],
    [priceSync.FINANCE_LABEL, product.financePrice, '233.33', false],
  ] as const;
  expect(product.prices).toHaveLength(3);
  for (const [label, column, value, isDefault] of expected) {
    expect(column?.toFixed(2)).toBe(value);
    const price = product.prices.find((p) => p.label === label);
    expect(price).toMatchObject({ isDefault, deletedAt: null });
    expect(price?.amount.toFixed(2)).toBe(value);
  }
  const item = await db.tooltifyImportItem.findFirstOrThrow({
    where: { batchId: receipt.batchId },
  });
  expect(item).toMatchObject({
    targetType: 'PRODUCT',
    targetId: product.id,
    disposition: 'CREATE',
    sourceRefs: [row.source],
    afterFingerprint: await stockTargetFingerprint(db, product.id),
    stockResolution: { templateId: template.id, companyId: shop.id },
  });
  expect(await protectedCounts()).toEqual(before);
});

it('keeps the evidenced installment as the default and explicit cash null even with a matching template', async () => {
  const input = await stockInput(db);
  decision(input).deviceOrigin = 'THAI';
  const row = input.rows[0];
  row.model = input.manifest.canonicalSetId;
  await templateFor(row);
  decision(input).pricing = {
    mode: 'EXPLICIT',
    cashPrice: null,
    installmentPrice: '175.99',
    financePrice: '200.06',
  };
  await applyBatch(db, await planFor(input), write);
  const p = await db.product.findFirstOrThrow({
    where: { imeiSerial: row.barcode },
    include: { prices: true },
  });
  expect(p.cashPrice).toBeNull();
  expect(p.priceAutofilledAt).toBeNull();
  expect(p.installmentPrice?.toFixed(2)).toBe('175.99');
  expect(p.financePrice?.toFixed(2)).toBe('200.06');
  expect(p.prices).toHaveLength(2);
  expect(p.prices.filter((r) => r.isDefault).map((r) => r.label)).toEqual([
    priceSync.INSTALLMENT_LABEL,
  ]);
});

it('does_not_publish_an_unpriced_device', async () => {
  const input = await stockInput(db);
  input.rows[0].model = input.manifest.canonicalSetId;
  decision(input).pricing = { mode: 'TEMPLATE' };
  const unpricedItem = stock((await planFor(input)).items[0]);
  expect(unpricedItem.resolution.templateId).toBeNull();
  await expect(db.$transaction((tx) => writeStockItem(tx, unpricedItem))).rejects.toThrow(
    'MISSING_SELLING_PRICE',
  );
  expect(await db.product.count({ where: { imeiSerial: unpricedItem.payload.barcode } })).toBe(0);
});

it('keeps a finance-only QC unit unsellable and refuses to publish the same prices', async () => {
  const input = await stockInput(db);
  decision(input).deviceOrigin = 'THAI';
  const d = decision(input);
  d.pricing = { mode: 'EXPLICIT', cashPrice: null, installmentPrice: null, financePrice: '150.50' };
  const blocked = await planFor(input);
  expect(stock(blocked.items[0]).reason).toBe('MISSING_SELLING_PRICE');
  await expect(applyBatch(db, blocked, write)).rejects.toThrow('IMPORT_PLAN_BLOCKED_OR_CHANGED');
  d.desiredStatus = 'QC_PENDING';
  await applyBatch(db, await planFor(input), write);
  const p = await db.product.findFirstOrThrow({
    where: { imeiSerial: input.rows[0].barcode },
    include: { prices: true },
  });
  // A held device lands in the photo queue (QC_PENDING is retired) and stays unsellable without cash.
  expect(p).toMatchObject({ status: 'PHOTO_PENDING', cashPrice: null, installmentPrice: null });
  expect(p.prices).toHaveLength(1);
  expect(p.prices[0]).toMatchObject({ label: priceSync.FINANCE_LABEL, isDefault: false });
  expect(hasSellingPrice(p)).toBe(false);
});

it('keeps installment empty when the selected template has zero cash and a positive installment', async () => {
  const input = await stockInput(db);
  decision(input).deviceOrigin = 'THAI';
  const row = input.rows[0];
  row.model = input.manifest.canonicalSetId;
  const template = await templateFor(row);
  await db.pricingTemplate.update({ where: { id: template.id }, data: { cashPrice: '0' } });
  const d = decision(input);
  d.pricing = { mode: 'TEMPLATE' };
  const blocked = await planFor(input);
  expect(stock(blocked.items[0])).toMatchObject({
    disposition: 'CONFLICT',
    reason: 'MISSING_SELLING_PRICE',
    resolution: {
      templateId: template.id,
      cashPrice: null,
      installmentPrice: null,
      financePrice: '233.33',
    },
  });
  await expect(applyBatch(db, blocked, write)).rejects.toThrow('IMPORT_PLAN_BLOCKED_OR_CHANGED');
  expect(await db.product.count({ where: { imeiSerial: row.barcode } })).toBe(0);

  d.desiredStatus = 'QC_PENDING';
  await applyBatch(db, await planFor(input), write);
  const product = await db.product.findFirstOrThrow({
    where: { imeiSerial: row.barcode },
    include: { prices: true },
  });
  expect(product).toMatchObject({
    status: 'PHOTO_PENDING',
    cashPrice: null,
    installmentPrice: null,
    priceAutofilledAt: null,
  });
  expect(product.financePrice?.toFixed(2)).toBe('233.33');
  expect(product.prices).toHaveLength(1);
  expect(product.prices[0]).toMatchObject({ label: priceSync.FINANCE_LABEL, isDefault: false });
  expect(product.prices[0].amount.toFixed(2)).toBe('233.33');
  expect(hasSellingPrice(product)).toBe(false);
});

it('creates one accessory per mapped physical unit and replays the same durable receipts', async () => {
  const input = await stockInput(db, 3);
  for (const row of input.rows) {
    row.category = 'ACCESSORY';
    row.kind = 'ACCESSORY';
    row.barcode = 'CASE';
    row.sourceKey = hashImportValue([
      input.manifest.canonicalSetId,
      row.source.fileSha256,
      row.source.sheet,
      row.source.row,
      1,
    ]);
  }
  input.decisions.entries.push({
    ...decision(input),
    action: 'MAP_ACCESSORY_UNITS',
    checkedQuantity: 3,
    sku: 'CASE',
    assignments: input.rows.map((r) => ({ row: r.source.row, targetId: null })),
  });
  const plan = await planFor(input);
  const receipt = await applyBatch(db, plan, write);
  const spy = vi.fn(write);
  expect(await applyBatch(db, plan, spy)).toEqual(receipt);
  expect(spy).not.toHaveBeenCalled();
  expect(receipt.created).toBe(3);
  const products = await db.product.findMany({ where: { branchId: input.rows[0].branchId } });
  expect(products).toHaveLength(3);
  expect(products.every((p) => p.category === 'ACCESSORY' && p.imeiSerial === null)).toBe(true);
  expect(products.map((p) => p.legacyProductCode).sort()).toEqual(
    input.rows.map((r) => 'TTFY-CUTOVER:' + receipt.batchId + ':' + r.sourceKey).sort(),
  );
});

it('MATCH preserves the complete existing Product and price rows', async () => {
  const input = await stockInput(db);
  const existing = await db.product.create({
    data: {
      ...productData(input.rows[0]),
      prices: { create: { label: priceSync.CASH_LABEL, amount: '200', isDefault: true } },
    },
    include: { prices: true },
  });
  const plan = await planFor(input);
  const spy = vi.fn(write);
  expect(await applyBatch(db, plan, spy)).toMatchObject({ created: 0, matched: 1 });
  expect(spy).not.toHaveBeenCalled();
  expect(
    await db.product.findUniqueOrThrow({ where: { id: existing.id }, include: { prices: true } }),
  ).toEqual(existing);
});

it.each([
  [
    'a used phone this importer queued for photos',
    'PHONE_USED',
    'IN_STOCK',
    'PHOTO_PENDING',
    false,
  ],
  [
    'a device an earlier importer left as QC_PENDING',
    'PHONE_NEW',
    'QC_PENDING',
    'QC_PENDING',
    true,
  ],
] as const)(
  'a later import MATCHes %s and both batches reconcile',
  async (_label, category, desiredStatus, status, legacy) => {
    const input = withVerifiedSource(await stockInput(db));
    input.rows[0].category = category;
    decision(input).desiredStatus = desiredStatus;
    if (legacy) {
      // Before 2026-12-03 the writer stored the decision status itself.
      await db.product.create({ data: { ...productData(input.rows[0]), status } });
    } else {
      const first = await planFor(input);
      expect(stock(first.items[0])).toMatchObject({ disposition: 'CREATE', targetStatus: status });
      const created = await applyBatch(db, first, write);
      expect((await verifyAppliedBatch(db, created.batchId, first.planHash)).issues).toEqual([]);
    }
    const target = () =>
      db.product.findFirstOrThrow({ where: { imeiSerial: input.rows[0].barcode } });
    const before = await target();
    expect(before.status).toBe(status);

    input.manifest.canonicalSetId = randomUUID();
    const again = await planFor(input);
    expect(stock(again.items[0])).toMatchObject({ disposition: 'MATCH', targetStatus: status });
    const matched = await applyBatch(db, again, write);
    expect((await verifyAppliedBatch(db, matched.batchId, again.planHash)).issues).toEqual([]);
    expect(await target()).toEqual(before);
  },
);

it.each(['deleted', 'sold', 'held'])('keeps a %s target intact', async (variant) => {
  const input = await stockInput(db);
  const p = await db.product.create({
    data: {
      ...productData(input.rows[0]),
      ...(variant === 'deleted' ? { deletedAt: new Date() } : {}),
      ...(variant === 'sold' ? { status: 'SOLD_CASH' as const } : {}),
    },
  });
  if (variant === 'held')
    await db.productReservation.create({
      data: {
        productId: p.id,
        sessionId: 'fixture',
        expiresAt: new Date(Date.now() + 3600000),
      },
    });
  const blocked = await planFor(input);
  expect(blocked.items[0].disposition).toBe('CONFLICT');
  await expect(applyBatch(db, blocked, write)).rejects.toThrow('IMPORT_PLAN_BLOCKED_OR_CHANGED');
  expect(await db.product.findMany({ where: { imeiSerial: input.rows[0].barcode } })).toEqual([p]);
});

it('requires a fresh plan when the selected template price changes', async () => {
  const input = await stockInput(db);
  decision(input).deviceOrigin = 'THAI';
  input.rows[0].model = input.manifest.canonicalSetId;
  decision(input).pricing = { mode: 'TEMPLATE' };
  const template = await templateFor(input.rows[0]);
  const plan = await planFor(input);
  await db.pricingTemplate.update({ where: { id: template.id }, data: { cashPrice: '499' } });
  await expect(applyBatch(db, plan, write)).rejects.toThrow('IMPORT_DEPENDENCY_CHANGED');
  expect(await db.product.count({ where: { imeiSerial: input.rows[0].barcode } })).toBe(0);
});

it.each(['failure', 'unpriced'])(
  'rolls back Product, Price and Item after pricing helper %s',
  async (variant) => {
    const input = await stockInput(db);
    const plan = await planFor(input);
    const before = await db.productPrice.count();
    const sync = priceSync.syncPriceRowsFromColumns;
    const spy = vi
      .spyOn(priceSync, 'syncPriceRowsFromColumns')
      .mockImplementationOnce(async (tx, id, columns) => {
        const rows = await sync(tx, id, columns);
        expect(rows.cashRowId).toBeTruthy();
        if (variant === 'failure') throw Error('injected pricing failure');
        // Simulate a helper losing the price after sync. The publishing gate must read persisted live rows.
        await tx.product.update({ where: { id }, data: { cashPrice: null } });
        await tx.productPrice.updateMany({
          where: { productId: id },
          data: { deletedAt: new Date() },
        });
        return rows;
      });
    try {
      await expect(applyBatch(db, plan, write)).rejects.toThrow(
        variant === 'failure' ? 'injected pricing failure' : 'MISSING_SELLING_PRICE',
      );
    } finally {
      spy.mockRestore();
    }
    expect(await db.product.count({ where: { imeiSerial: input.rows[0].barcode } })).toBe(0);
    expect(await db.productPrice.count()).toBe(before);
    expect(await db.tooltifyImportItem.count({ where: { batchId: plan.batchId } })).toBe(0);
  },
);

it('blocks an explicitly mapped accessory used only in a contract bundle', async () => {
  const input = await stockInput(db);
  const r = input.rows[0];
  r.kind = r.category = 'ACCESSORY';
  r.barcode = input.manifest.canonicalSetId;
  r.sourceKey = hashImportValue([
    input.manifest.canonicalSetId,
    r.source.fileSha256,
    r.source.sheet,
    r.source.row,
    1,
  ]);
  const target = await db.product.create({ data: { ...productData(r), imeiSerial: null } });
  input.decisions.entries.push({
    ...input.decisions.entries[0],
    action: 'MAP_ACCESSORY_UNITS',
    sku: r.barcode,
    checkedQuantity: 1,
    assignments: [{ row: r.source.row, targetId: target.id }],
  });
  const reviewed = await planFor(input);
  expect(reviewed.items[0].disposition).toBe('MATCH');
  const primary = await db.product.create({ data: { ...productData(r), imeiSerial: null } });
  const user = await db.user.create({
    data: { name: 'Fixture', email: r.barcode + '@example.invalid', password: 'fixture' },
  });
  const customer = await db.customer.create({
    data: { name: 'Fixture', phone: r.barcode, nationalId: r.barcode },
  });
  await db.contract.create({
    data: {
      contractNumber: r.barcode,
      planType: 'STORE_WITH_INTEREST',
      branchId: r.branchId,
      customerId: customer.id,
      salespersonId: user.id,
      productId: primary.id,
      bundleProductIds: [target.id],
      sellingPrice: 200,
      downPayment: 0,
      financedAmount: 200,
      interestRate: 0,
      totalMonths: 1,
      interestTotal: 0,
      monthlyPayment: 200,
    },
  });
  expect((await planFor(input)).items[0]).toMatchObject({
    disposition: 'CONFLICT',
    reason: 'REFERENCED_STOCK_TARGET',
  });
  await expect(applyBatch(db, reviewed, write)).rejects.toThrow('IMPORT_DEPENDENCY_CHANGED');
  expect(await db.tooltifyImportBatch.count({ where: { id: reviewed.batchId } })).toBe(0);
  expect(await db.product.findUnique({ where: { id: target.id } })).toEqual(target);
});

it.each([false, true])(
  'rechecks committed stock after a reservation, partial batch = %s',
  async (partial) => {
    const input = await stockInput(db, partial ? 2 : 1);
    const totals = { units: input.rows.length, cost: partial ? '200.00' : '100.00' };
    const canonical = {
      ...input,
      sourceSummary: {
        kind: 'STOCK' as const,
        reported: totals,
        detail: totals,
        delta: { units: 0, cost: '0.00' },
        groups: [
          { branchId: input.rows[0].branchId, kind: 'DEVICE' as const, skuHash: null, totals },
        ],
        evidenceFileSha256s: [input.rows[0].source.fileSha256],
      },
    };
    const plan = await buildImportPlan(db, canonical);
    if (partial) {
      await expect(
        applyBatch(db, plan, (tx, item) => {
          if (item.sourceKey === input.rows[1].sourceKey) throw Error('fixture interruption');
          return write(tx, item);
        }),
      ).rejects.toThrow('fixture interruption');
    } else {
      await applyBatch(db, plan, write);
      expect((await verifyAppliedBatch(db, plan.batchId, plan.planHash)).canOpen).toBe(true);
    }
    const receipts = () => db.tooltifyImportItem.findMany({ where: { batchId: plan.batchId } });
    const originals = await receipts();
    expect(originals).toHaveLength(1);
    const productId = originals[0].targetId!;
    const target = () =>
      db.product.findUniqueOrThrow({ where: { id: productId }, include: { prices: true } });
    const original = await target();
    await db.productReservation.create({
      data: { productId, sessionId: 'fixture', expiresAt: new Date(Date.now() + 60000) },
    });
    const report = await reconcileBatch(db, plan.batchId);
    expect(report.canOpen).toBe(false);
    expect(report.issues).toContain('HELD_STOCK_TARGET');
    expect(Object.values(report.sideEffects).every((n) => n === 0)).toBe(true);
    await expect(buildImportPlan(db, canonical)).rejects.toThrow('HELD_STOCK_TARGET');
    await expect(applyBatch(db, plan, write)).rejects.toThrow('HELD_STOCK_TARGET');
    expect(await target()).toEqual(original);
    expect(await receipts()).toEqual(originals);
    expect(
      await db.product.count({ where: { imeiSerial: { in: input.rows.map((r) => r.barcode) } } }),
    ).toBe(1);
  },
);

it('imports an explicitly reviewed zero-price gift with declared fit and preserves replay', async () => {
  const input = await stockInput(db);
  const row = input.rows[0];
  row.kind = row.category = 'ACCESSORY';
  row.barcode = input.manifest.canonicalSetId;
  row.name = 'Film iPhone 14 - iStar';
  row.brand = 'iStar';
  row.model = row.name;
  row.sourceKey = hashImportValue([
    input.manifest.canonicalSetId,
    row.source.fileSha256,
    row.source.sheet,
    row.source.row,
    1,
  ]);
  Object.assign(decision(input), {
    zeroPriceGift: true,
    accessoryCompatibility: { brand: 'Apple', model: 'iPhone 14' },
    pricing: {
      mode: 'EXPLICIT',
      cashPrice: '0.00',
      installmentPrice: '0.00',
      financePrice: '0.00',
    },
  });
  input.decisions.entries.push({
    ...input.decisions.entries[0],
    action: 'MAP_ACCESSORY_UNITS',
    sku: row.barcode,
    checkedQuantity: 1,
    assignments: [{ row: row.source.row, targetId: null }],
  });
  const before = await protectedCounts();
  const plan = await planFor(input);
  expect(plan.issues).toEqual([]);
  const receipt = await applyBatch(db, plan, write);
  expect(await applyBatch(db, plan, write)).toEqual(receipt);
  const p = await db.product.findFirstOrThrow({ where: { branchId: row.branchId } });
  expect(p).toMatchObject({
    name: row.name,
    brand: 'Apple',
    model: 'iPhone 14',
    status: 'IN_STOCK',
    imeiSerial: null,
  });
  expect([p.cashPrice, p.installmentPrice, p.financePrice].map((v) => v?.toFixed(2))).toEqual([
    '0.00',
    '0.00',
    '0.00',
  ]);
  expect(
    isAccessoryCompatible(p, { brand: 'Apple', model: 'iPhone 14', category: 'PHONE_USED' }),
  ).toBe(true);
  expect(
    isAccessoryCompatible(p, { brand: 'Apple', model: 'iPhone 15', category: 'PHONE_USED' }),
  ).toBe(false);
  expect(await protectedCounts()).toEqual(before);
});

it.each(['DEVICE', 'MISSING_APPROVAL', 'NONZERO', 'TEMPLATE', 'INVALID_FIT'])(
  'blocks invalid gift exception %s',
  async (variant) => {
    const input = await stockInput(db);
    const row = input.rows[0];
    if (variant !== 'DEVICE') {
      row.kind = row.category = 'ACCESSORY';
      row.barcode = input.manifest.canonicalSetId;
      row.sourceKey = hashImportValue([
        input.manifest.canonicalSetId,
        row.source.fileSha256,
        row.source.sheet,
        row.source.row,
        1,
      ]);
      input.decisions.entries.push({
        ...input.decisions.entries[0],
        action: 'MAP_ACCESSORY_UNITS',
        sku: row.barcode,
        checkedQuantity: 1,
        assignments: [{ row: row.source.row, targetId: null }],
      });
    }
    Object.assign(decision(input), {
      ...(variant !== 'MISSING_APPROVAL' ? { zeroPriceGift: true } : {}),
      ...(variant === 'INVALID_FIT'
        ? { accessoryCompatibility: { brand: '', model: 'iPhone 14' } }
        : {}),
      pricing:
        variant === 'TEMPLATE'
          ? { mode: 'TEMPLATE' }
          : {
              mode: 'EXPLICIT',
              cashPrice: variant === 'NONZERO' ? '1.00' : '0.00',
              installmentPrice: '0.00',
              financePrice: '0.00',
            },
    });
    const plan = await planFor(input);
    expect(plan.issues.length).toBeGreaterThan(0);
    expect(plan.items[0].disposition).toBe('CONFLICT');
  },
);

it('never projects unrecognized compatibility properties onto source business fields', async () => {
  const input = await stockInput(db);
  const row = input.rows[0];
  row.kind = row.category = 'ACCESSORY';
  row.barcode = input.manifest.canonicalSetId;
  row.sourceKey = hashImportValue([
    input.manifest.canonicalSetId,
    row.source.fileSha256,
    row.source.sheet,
    row.source.row,
    1,
  ]);
  input.decisions.entries.push({
    ...input.decisions.entries[0],
    action: 'MAP_ACCESSORY_UNITS',
    sku: row.barcode,
    checkedQuantity: 1,
    assignments: [{ row: row.source.row, targetId: null }],
  });
  Object.assign(decision(input), {
    accessoryCompatibility: {
      brand: 'Apple',
      model: 'iPhone 14',
      cost: '1.00',
      name: 'injected',
      category: 'PHONE_USED',
      branchId: 'injected',
      source: { row: 999 },
    },
  });
  const plan = await planFor(input);
  expect(stock(plan.items[0]).payload).toMatchObject({
    cost: row.cost,
    name: row.name,
    category: row.category,
    branchId: row.branchId,
    source: row.source,
  });
  expect(plan.issues.map((issue) => issue.code)).toContain('INVALID_ACCESSORY_COMPATIBILITY');
});
