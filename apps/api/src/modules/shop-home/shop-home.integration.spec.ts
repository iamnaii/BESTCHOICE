import { randomUUID } from 'node:crypto';
import { PrismaClient, type User } from '@prisma/client';
import { afterAll, expect, it } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service';
import { previewShopHome } from '../../../e2e/support/preview-shop-home';

const url = process.env.DATABASE_URL ?? '';
if (!/^postgresql:\/\/vitest@localhost:\d+\/bc_vitest_test\?host=\/tmp\/bc-vitest-db\.[^/]+\/socket&schema=public$/.test(url)) {
  throw Error('Use tools/test-db-vitest.sh for the isolated shop-home database');
}
const db = new PrismaClient({ datasources: { db: { url } } });
afterAll(() => db.$disconnect());

it('two employees opening the same overview receive only their own branch sales, drawer and stock', async () => {
  const home = previewShopHome(db as PrismaService);
  const customer = await db.customer.create({ data: { name: 'Fixture' } });
  const roles = ['SALES', 'ACCOUNTANT'] as const;
  const staff: User[] = [];
  for (const [i, role] of roles.entries()) {
    const amount = (i + 1) * 100;
    const branch = await db.branch.create({ data: { name: role, shopCashFloat: amount } });
    const user = await db.user.create({ data: {
      name: role, role, branchId: branch.id, email: randomUUID() + '@test.invalid', password: 'unused',
    } });
    const product = await db.product.create({ data: {
      branchId: branch.id, name: role, brand: 'Fixture', model: role, category: 'PHONE_NEW', costPrice: amount / 2,
    } });
    await db.sale.create({ data: {
      branchId: branch.id, salespersonId: user.id, customerId: customer.id, productId: product.id,
      saleNumber: randomUUID(), saleType: 'CASH', sellingPrice: amount, netAmount: amount,
    } });
    staff.push(user);
  }
  for (const [i, user] of staff.entries()) {
    const result = await home.get(user);
    expect(result.branch).toEqual({ id: user.branchId, name: user.role });
    expect(result.today.sales).toMatchObject({ count: 1, netAmount: (i + 1) * 100 });
    expect(result.today.cashDrawer.balance).toBe((i + 1) * 100);
    expect(result.thisMonth).toMatchObject({ sales: (i + 1) * 100, cost: null, grossProfit: null });
    expect(result.topSellers30d.byModel).toEqual([{ name: 'Fixture ' + user.role, count: 1 }]);
    await expect(home.get(user, staff[1 - i].branchId!)).rejects.toMatchObject({ status: 403 });
  }
});
