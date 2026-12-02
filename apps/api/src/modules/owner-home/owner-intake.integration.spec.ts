import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ProductCategory } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ownerPeriods } from './owner-device-periods';
import { OwnerIntakeService } from './owner-intake.service';

if (!process.env.DATABASE_URL?.includes('/bc_vitest_test?host=/tmp/bc-vitest-db.')) {
  throw new Error('Use tools/test-db-vitest.sh with its isolated PostgreSQL database');
}

const db = new PrismaService();
const service = new OwnerIntakeService(db);
const asOf = new Date('2026-12-01T12:00:00+07:00');
const at = (time: string) => new Date(`2026-12-01T${time}+07:00`);
let origin: string, destination: string, financeBranch: string, user: string, supplier: string;
let transferred: string, receiptId: string, tradeId: string, transferId: string;

async function product(branchId: string, category: ProductCategory, poId?: string) {
  return db.product.create({
    data: {
      name: 'Fixture device',
      brand: 'Apple',
      model: category === 'TABLET' ? 'iPad' : 'iPhone 15',
      category,
      costPrice: 100,
      branchId,
      poId,
      status: 'PHOTO_PENDING',
    },
  });
}
async function purchase(branchId: string | null, when: Date, kinds: ProductCategory[]) {
  const po = await db.purchaseOrder.create({
    data: {
      poNumber: randomUUID(),
      supplierId: supplier,
      createdById: user,
      orderDate: when,
      totalAmount: 100,
      status: 'FULLY_RECEIVED',
      accessCompanyCode: 'SHOP',
      accessBranchId: origin,
    },
  });
  const receipt = await db.goodsReceiving.create({
    data: {
      grNumber: randomUUID(),
      receivedById: user,
      receivedBranchId: branchId,
      poId: po.id,
      createdAt: when,
    },
  });
  const products: string[] = [];
  for (const category of kinds) {
    const p = await product(branchId ?? origin, category, po.id);
    const item = await db.pOItem.create({
      data: { poId: po.id, quantity: 1, unitPrice: 100, category },
    });
    await db.goodsReceivingItem.create({
      data: {
        receivingId: receipt.id,
        poItemId: item.id,
        productId: p.id,
        status: 'PASS',
        imeiSerial: category === 'TABLET' ? null : '123456789012',
        serialNumber: category === 'TABLET' ? 'WIFI-1234' : null,
      },
    });
    products.push(p.id);
  }
  const rejected = await db.pOItem.create({
    data: { poId: po.id, quantity: 1, unitPrice: 100, category: 'PHONE_NEW' },
  });
  await db.goodsReceivingItem.create({
    data: { receivingId: receipt.id, poItemId: rejected.id, status: 'REJECT' },
  });
  return { id: receipt.id, products };
}

async function trade(
  when: Date,
  deviceModel: string,
  branchId = origin,
  acceptedCategory?: ProductCategory,
) {
  const bought = await product(branchId, 'PHONE_USED');
  return db.tradeIn.create({
    data: {
      branchId,
      productId: bought.id,
      status: 'COMPLETED',
      flow: 'BUYBACK',
      deviceBrand: 'Apple',
      deviceModel,
      idCardVerifiedAt: when,
      acceptedCategory,
      voucherNumber: randomUUID(),
    },
  });
}

beforeAll(async () => {
  async function createBranch(companyCode: string) {
    const company = await db.companyInfo.upsert({
      where: { companyCode },
      create: {
        companyCode,
        nameTh: 'Fixture',
        taxId: 'TEST',
        address: 'TEST',
        directorName: 'TEST',
      },
      update: {},
    });
    return (await db.branch.create({ data: { companyId: company.id, name: randomUUID() } })).id;
  }
  origin = await createBranch('SHOP');
  destination = await createBranch('SHOP');
  financeBranch = await createBranch('FINANCE');
  user = (
    await db.user.create({
      data: {
        name: 'Fixture',
        role: 'OWNER',
        email: `${randomUUID()}@test.invalid`,
        password: 'unused',
      },
    })
  ).id;
  supplier = (await db.supplier.create({ data: { name: 'Fixture', phone: '020000000' } })).id;
  const gr = await purchase(origin, at('08:00'), [
    'PHONE_NEW',
    'PHONE_USED',
    'TABLET',
    'ACCESSORY',
  ]);
  receiptId = gr.id;
  transferred = gr.products[0];
  const transfer = await db.stockTransfer.create({
    data: {
      productId: transferred,
      fromBranchId: origin,
      toBranchId: destination,
      transferredBy: user,
      batchNumber: 'TRF-FIXTURE',
      status: 'CONFIRMED',
      confirmedAt: at('10:00'),
    },
  });
  transferId = transfer.id;
  const outside = await product(financeBranch, 'PHONE_NEW');
  await db.stockTransfer.create({
    data: {
      productId: outside.id,
      fromBranchId: financeBranch,
      toBranchId: destination,
      transferredBy: user,
      status: 'CONFIRMED',
      confirmedAt: at('10:30'),
    },
  });
  await db.product.update({
    where: { id: transferred },
    data: { branchId: destination, status: 'SOLD_CASH' },
  });
  tradeId = (await trade(at('09:00'), 'iPhone 15')).id;
  await trade(at('13:00'), 'iPhone 15');
  await trade(at('07:00'), 'iPhone 15', financeBranch);
  await trade(new Date('2026-11-30T23:59:00+07:00'), 'iPad (10th gen)');
  await trade(new Date('2026-12-02T00:01:00+07:00'), 'unverified model');
});

afterAll(() => db.$disconnect());

describe('owner daily intake', () => {
  it('separates external purchases from transfers, photo, sale, QC rejection and accessories', async () => {
    const result = await service.read(asOf);
    expect(result.failedSources).toEqual([]);
    expect(result.counts).toEqual({ total: 4, phones: 3, tablets: 1, unknown: 0 });
    const counts = await service.receivedDevices(ownerPeriods(asOf));
    expect(counts).toEqual({ today: 4, monthToDate: 4, previousToDate: 0, previousMonth: 1 });
    expect(result.transfers).toBe(1);
    expect(result.rows).toHaveLength(4);
    expect(result.rows.some((row) => row.href.includes(`tradeInId=${tradeId}`))).toBe(true);
    expect(result.rows.find((row) => row.category === 'TABLET')).toMatchObject({
      identifierSuffix: '1234',
      branchId: origin,
    });
    expect(result.rows.find((row) => row.productId === transferred)).toMatchObject({
      branchId: origin,
      href: expect.stringContaining(receiptId),
    });
    expect(result.branches.map((b) => b.id)).not.toContain(financeBranch);
    const dest = await service.read(asOf, { branchId: destination });
    expect(dest.rows).toEqual([]);
    expect(dest.transfers).toBe(1);
    const moves = await service.read(asOf, { source: 'TRANSFER' }, [destination]);
    expect(moves.rows).toMatchObject([
      { branchId: destination, href: expect.stringContaining(transferId) },
    ]);
    expect((await service.read(asOf, { branchId: origin }, [destination])).totalRows).toBe(0);
  });
  it('uses the acceptance instant on each side of Bangkok midnight, including an unconfirmed type', async () => {
    const previous = await service.read(asOf, { date: '2026-11-30' });
    expect(previous.counts).toEqual({ total: 1, phones: 0, tablets: 1, unknown: 0 });
    const next = await service.read(new Date('2026-12-02T00:02:00+07:00'), { category: 'UNKNOWN' });
    expect(next.counts).toEqual({ total: 1, phones: 0, tablets: 0, unknown: 1 });
    expect(next.rows[0].category).toBe('UNKNOWN');
  });
  it('pins drilldowns to the snapshot and rejects impossible calendar dates', async () => {
    const frozen = await service.read(asOf, { asOf: at('08:30').toISOString() });
    expect(frozen.counts?.total).toBe(3);
    expect(frozen.transfers).toBe(0);
    const future = await service.read(asOf, { asOf: at('18:00').toISOString() });
    expect(future.asOf).toBe(asOf.toISOString());
    await expect(service.read(asOf, { date: '2026-02-30' })).rejects.toThrow();
    await expect(service.read(asOf, { asOf: '2026-02-30T02:30:00Z' })).rejects.toThrow();
  });
  it('sorts and paginates one row per unit while retaining the full filtered count', async () => {
    const first = await service.read(asOf, { source: 'SUPPLIER', limit: 2 });
    const second = await service.read(asOf, { source: 'SUPPLIER', limit: 2, page: 2 });
    expect(first.totalRows).toBe(3);
    expect(first.rows).toHaveLength(2);
    expect(second.rows).toHaveLength(1);
    expect(new Set([...first.rows, ...second.rows].map((row) => row.id)).size).toBe(3);
    const tablets = await service.read(asOf, { category: 'TABLET' });
    expect(tablets.rows).toHaveLength(1);
  });
  it('uses the exact Thai midnight and UTC instant for supplier receipt timestamps', async () => {
    await purchase(origin, new Date('2026-11-25T23:59:59+07:00'), ['TABLET']);
    await purchase(origin, new Date('2026-11-26T00:00:00+07:00'), ['PHONE_NEW']);
    await purchase(origin, new Date('2026-11-26T09:00:01+07:00'), ['TABLET']);
    const result = await service.read(asOf, { asOf: '2026-11-26T09:00:00+07:00' });
    expect(result.counts).toEqual({ total: 1, phones: 1, tablets: 0, unknown: 0 });
    expect(result.rows[0].receivedAt).toBe('2026-11-25T17:00:00.000Z');
  });
  it('returns five recent units by default on a busy day', async () => {
    const day = new Date('2026-11-27T09:00:00+07:00');
    await purchase(origin, day, Array<ProductCategory>(6).fill('PHONE_NEW'));
    const first = await service.read(asOf, { date: '2026-11-27' });
    const second = await service.read(asOf, { date: '2026-11-27', page: 2 });
    expect(first.rows).toHaveLength(5);
    expect(first.counts?.total).toBe(6);
    expect(second.rows).toHaveLength(1);
    expect(first.rows.map((row) => row.id)).not.toContain(second.rows[0].id);
  });
  it('keeps verified rows while a source fails', async () => {
    const failed = vi
      .spyOn(db.tradeIn, 'findMany')
      .mockRejectedValueOnce(new Error('fixture timeout'));
    try {
      const partial = await service.read(asOf);
      expect(partial.counts).toBeNull();
      expect(partial.failedSources).toEqual(['TRADE_IN']);
      expect(partial.rows).toHaveLength(3);
      expect(partial.transfers).toBe(1);
    } finally {
      failed.mockRestore();
    }
  });
  it('reconciles register-only units with the list and periods without counting documented units twice', async () => {
    const when = new Date('2026-11-24T08:00:00+07:00');
    const cutoff = new Date('2026-11-24T10:00:00+07:00');
    const direct = await product(destination, 'PHONE_USED');
    const tablet = await product(origin, 'TABLET');
    const accessory = await product(origin, 'ACCESSORY');
    const hidden = await product(financeBranch, 'PHONE_USED');
    const deleted = await product(origin, 'PHONE_USED');
    const later = await product(origin, 'TABLET');
    const receipt = await purchase(origin, when, ['PHONE_NEW']);
    const bought = await trade(when, 'iPhone 15');
    await db.product.updateMany({
      where: {
        id: {
          in: [
            direct.id,
            tablet.id,
            accessory.id,
            hidden.id,
            deleted.id,
            ...receipt.products,
            bought.productId!,
          ],
        },
      },
      data: { stockInDate: when },
    });
    await db.product.update({ where: { id: direct.id }, data: { status: 'SOLD_INSTALLMENT' } });
    await db.product.update({ where: { id: deleted.id }, data: { deletedAt: when } });
    await db.product.update({
      where: { id: later.id },
      data: { stockInDate: new Date(+cutoff + 1) },
    });
    await db.stockTransfer.create({
      data: {
        productId: direct.id,
        fromBranchId: origin,
        toBranchId: destination,
        transferredBy: user,
        status: 'CONFIRMED',
        confirmedAt: new Date(+cutoff + 60000),
      },
    });
    const result = await service.read(cutoff);
    expect(result.counts).toEqual({ total: 4, phones: 3, tablets: 1, unknown: 0 });
    expect(result.totalRows).toBe(4);
    expect((await service.receivedDevices(ownerPeriods(cutoff))).today).toBe(4);
    const details = await service.read(cutoff, { source: 'DIRECT_STOCK' }, [origin]);
    expect(details.totalRows).toBe(2);
    expect(details.rows.find((row) => row.productId === direct.id)).toMatchObject({
      source: 'DIRECT_STOCK',
      receivedAt: when.toISOString(),
      branchId: origin,
      href: `/products/${direct.id}?zone=shop`,
    });
    expect((await service.read(cutoff, { source: 'DIRECT_STOCK' }, [destination])).totalRows).toBe(
      0,
    );
  });
  it('sorts and totals variants and supplier costs across all pages', async () => {
    const when = new Date('2026-11-23T08:00:00+07:00');
    const received = await purchase(origin, when, ['PHONE_NEW']);
    await db.goodsReceivingItem.update({
      where: { productId: received.products[0] },
      data: { receivedCost: 90.05 },
    });
    const otherSupplier = await db.supplier.create({
      data: { name: 'Fixture', phone: '020000001' },
    });
    for (const [storage, color] of [
      ['1TB', 'Red'],
      ['128 GB', 'Blue'],
      ['128GB', 'Blue'],
      ['128GB', 'Red'],
    ]) {
      const row = await product(origin, 'PHONE_USED');
      await db.product.update({
        where: { id: row.id },
        data: {
          stockInDate: when,
          costPrice: 10.01,
          supplierId: storage === '1TB' ? null : color === 'Red' ? otherSupplier.id : supplier,
          storage,
          color,
        },
      });
    }
    const day = { date: '2026-11-23', limit: 1 };
    const first = await service.read(asOf, day);
    const last = await service.read(asOf, { ...day, page: 5 });
    expect(first.totalRows).toBe(5);
    expect(first.costSummary?.totalCost).toBe(130.09);
    expect(last.costSummary).toEqual(first.costSummary);
    expect(first.costSummary?.suppliers[0].totalCost).toBe(110.07);
    expect(first.costSummary?.suppliers).toHaveLength(3);
    expect(first.costSummary?.suppliers).toEqual(
      expect.arrayContaining([
        { key: `supplier:${supplier}`, name: 'Fixture', quantity: 3, totalCost: 110.07 },
        { key: `supplier:${otherSupplier.id}`, name: 'Fixture', quantity: 1, totalCost: 10.01 },
        { key: 'unknown', name: 'ไม่ระบุผู้จัดจำหน่าย', quantity: 1, totalCost: 10.01 },
      ]),
    );
    expect(
      first.costSummary?.variants.map((g) => [g.storage, g.color, g.quantity, g.totalCost]),
    ).toEqual([
      ['128GB', 'Blue', 2, 20.02],
      ['128GB', 'Red', 1, 10.01],
      ['1TB', 'Red', 1, 10.01],
      [null, null, 1, 90.05],
    ]);
    expect(first.rows[0]).toMatchObject({ supplierName: 'Fixture', unitCost: 10.01 });
    expect(last.rows[0]).toMatchObject({ supplierName: 'Fixture', unitCost: 90.05 });
  });
  it('withholds the total if a legacy GR has no remaining reliable branch evidence', async () => {
    const old = await purchase(null, new Date('2026-11-28T08:00:00+07:00'), ['PHONE_NEW']);
    await db.product.update({
      where: { id: old.products[0] },
      data: { branchId: destination, updatedAt: new Date('2025-04-01') },
    });
    const result = await service.read(asOf, { date: '2026-11-28' });
    const counts = await service.receivedDevices(ownerPeriods(asOf));
    expect(counts).toMatchObject({
      today: 4,
      monthToDate: 4,
      previousToDate: 0,
      previousMonth: null,
    });
    expect(result.failedSources).toEqual(['SUPPLIER']);
    expect(result.rows).toEqual([]);
    expect(result.counts).toBeNull();
  });
});
