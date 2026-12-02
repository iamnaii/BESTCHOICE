import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { PrismaService } from '../../prisma/prisma.service';
import { SalesQueryService } from '../sales/services/sales-query.service';
import { ownerPeriods } from './owner-device-periods';
import { OwnerShopService } from './owner-shop.service';

if (!process.env.DATABASE_URL?.includes('/bc_vitest_test?host=/tmp/bc-vitest-db.')) {
  throw new Error('Use tools/test-db-vitest.sh with isolated PostgreSQL');
}
const db = new PrismaService();
afterAll(() => db.$disconnect());

it('uses Bangkok cutoff, individual branch costs and the posted supplier balance', async () => {
  const asOf = new Date('2034-12-01T10:00:00+07:00');
  const company = async (companyCode: string) =>
    db.companyInfo.upsert({
      where: { companyCode },
      create: { companyCode, nameTh: 'Test', directorName: 'Test', address: 'Test', taxId: 'Test' },
      update: {},
    });
  const shop = await company('SHOP');
  const finance = await company('FINANCE');
  const createBranch = (companyId: string) =>
    db.branch.create({ data: { companyId, name: randomUUID() } });
  const first = await createBranch(shop.id),
    second = await createBranch(shop.id),
    excluded = await createBranch(finance.id);
  const customer = await db.customer.create({ data: { name: 'Test' } });
  const user = await db.user.create({
    data: { email: randomUUID() + '@test.invalid', password: 'test', name: 'Test', role: 'OWNER' },
  });
  const sell = async (branchId: string, amount: number, cost: number | null, createdAt = asOf) => {
    const product = await db.product.create({
      data: {
        name: 'Test',
        brand: 'Test',
        model: 'Test',
        costPrice: 100,
        branchId,
        category: 'PHONE_NEW',
      },
    });
    return db.sale.create({
      data: {
        saleNumber: randomUUID(),
        saleType: 'CASH',
        productId: product.id,
        branchId,
        salespersonId: user.id,
        customerId: customer.id,
        createdAt,
        sellingPrice: amount,
        netAmount: amount,
        ...(cost !== null && { costSnapshot: { create: { mainProductCost: cost } } }),
      },
    });
  };
  await sell(first.id, 10000, 7000);
  const coworker = await db.user.create({
    data: {
      email: randomUUID() + '@test.invalid',
      password: 'test',
      name: user.name,
      role: 'SALES',
    },
  });
  const coworkerSale = await sell(first.id, 5000, null);
  await db.sale.update({ where: { id: coworkerSale.id }, data: { salespersonId: coworker.id } });
  await sell(second.id, 2500, 1200);
  await sell(excluded.id, 80000, 30000);
  await sell(first.id, 2200, 1, new Date('2034-11-30T23:59:59+07:00'));
  await sell(first.id, 2200, 1, new Date(+asOf + 1000));

  const priorSale = await sell(first.id, 200, 10, new Date('2034-11-01T10:00:00+07:00'));
  const bundle = await Promise.all(
    (['TABLET', 'ACCESSORY'] as const).map((category) =>
      db.product.create({
        data: {
          branchId: first.id,
          category,
          brand: 'Test',
          model: 'Test',
          name: 'Test',
          costPrice: 1,
        },
      }),
    ),
  );
  await db.sale.update({
    where: { id: priorSale.id },
    data: { bundleProductIds: [priorSale.productId, ...bundle.map((p) => p.id)] },
  });
  const voided = await sell(first.id, 200, 10);
  await db.sale.update({ where: { id: voided.id }, data: { deletedAt: asOf } });
  const deviceCounts = await new OwnerShopService(db).soldDevices(ownerPeriods(asOf));
  expect(deviceCounts).toEqual({ today: 3, monthToDate: 3, previousToDate: 2, previousMonth: 3 });
  const later = await new OwnerShopService(db).soldDevices(
    ownerPeriods(new Date('2034-12-02T10:00:00+07:00')),
  );
  expect(later).toMatchObject({ today: 0, monthToDate: 4 });

  const supplier = await db.supplier.create({ data: { name: 'Test', phone: '000' } });
  const po = await db.purchaseOrder.create({
    data: {
      poNumber: randomUUID(),
      supplierId: supplier.id,
      createdById: user.id,
      orderDate: asOf,
      dueDate: asOf,
      totalAmount: 1300,
      netAmount: 1300,
      accessCompanyCode: 'SHOP',
      status: 'FULLY_RECEIVED',
    },
  });
  const entry = (
    companyId: string,
    flow: string,
    debit: number,
    credit: number,
    status: 'POSTED' | 'DRAFT',
  ) =>
    db.journalEntry.create({
      data: {
        entryNumber: randomUUID(),
        companyId,
        entryDate: asOf,
        createdById: user.id,
        description: 'Test',
        status,
        metadata: { flow, poId: po.id },
        lines: {
          create: [
            { accountCode: 'S21-1101', debit, credit },
            { accountCode: 'S11-1101', debit: credit, credit: debit },
          ],
        },
      },
    });
  await entry(shop.id, 'shop-goods-receiving', 0, 1300, 'POSTED');
  await entry(shop.id, 'shop-supplier-payment', 300, 0, 'POSTED');
  await entry(finance.id, 'shop-supplier-payment', 700, 0, 'POSTED');
  await entry(shop.id, 'shop-supplier-payment', 100, 0, 'DRAFT');

  const sales = new SalesQueryService(db);
  const filters = {
    ownerShopSales: true,
    startDate: '2034-12-01',
    endDate: '2034-12-01',
    asOf: asOf.toISOString(),
  };
  const actor = { id: user.id, role: 'OWNER', accessibleCompanies: ['SHOP'] };
  const list = await sales.findAll(filters, actor);
  expect(list.data.some((row) => row.branchId === excluded.id)).toBe(false);
  expect(list.data.filter((row) => row.branchId === first.id)).toHaveLength(2);
  const missing = await sales.findAll({ ...filters, missingCost: true, branchId: first.id }, actor);
  expect(missing.total).toBe(1);
  await expect(
    sales.findAll(filters, { ...actor, accessibleCompanies: ['FINANCE'] }),
  ).rejects.toThrow();
  const result = await new OwnerShopService(db).read(user.id, false, asOf);
  const todayEmployees = [
    { id: user.id, name: user.name, nickname: null, amount: 12500, units: 2 },
    { id: coworker.id, name: coworker.name, nickname: null, amount: 5000, units: 1 },
  ];
  expect(result.sales).toEqual({
    status: 'ready',
    data: {
      amount: 17500,
      units: 3,
      employees: todayEmployees,
      employeesByPeriod: {
        today: todayEmployees,
        monthToDate: todayEmployees,
        previousToDate: [{ id: user.id, name: user.name, nickname: null, amount: 200, units: 2 }],
        previousMonth: [{ id: user.id, name: user.name, nickname: null, amount: 2400, units: 3 }],
      },
    },
  });
  expect(result.branches.status).toBe('ready');
  if (result.branches.status !== 'ready') throw new Error('Branch read failed');
  expect(result.branches.data.find((row) => row.id === first.id)).toMatchObject({
    sales: 15000,
    units: 2,
    bills: 2,
    known: 1,
    profit: 3000,
  });
  expect(result.branches.data.find((row) => row.id === second.id)).toMatchObject({
    sales: 2500,
    units: 1,
    profit: 1300,
  });
  expect(result.branches.data.find((row) => row.id === excluded.id)).toBeUndefined();
  expect(result.payables).toMatchObject({
    status: 'ready',
    data: {
      rows: expect.arrayContaining([
        { id: po.id, number: po.poNumber, dueDate: asOf.toISOString(), amount: 1000 },
      ]),
    },
  });
});
