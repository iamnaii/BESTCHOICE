import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerMoneyService } from './owner-money.service';
import { ContractActivation1ATemplate } from '../journal/cpa-templates/contract-activation-1a.template';
import { ShopInventoryTransferTemplate } from '../journal/cpa-templates/shop-inventory-transfer.template';
import { JournalAutoService } from '../journal/journal-auto.service';
import { CompanyResolverService } from '../journal/company-resolver.service';

if (!process.env.DATABASE_URL?.includes('/bc_vitest_test?host=/tmp/bc-vitest-db.'))
  throw new Error('Run with tools/test-db-vitest.sh on its isolated PostgreSQL database');
const prisma = new PrismaService();
const service = new OwnerMoneyService(prisma);
const dec = (n: number) => new Prisma.Decimal(n);
const at = (date: string) => new Date(date + '+07:00');
const start = at('2030-03-10T00:00:00');
const before = at('2030-03-10T23:59:59');
const after = at('2030-03-11T00:00:01');
const noon = at('2030-03-11T12:00:00');
const march = at('2030-03-31T23:59:59');
const april = at('2030-04-30T23:59:59');
const both = ['SHOP', 'FINANCE'];
let shop: string,
  finance: string,
  branch: string,
  user: string,
  contract: string,
  payment: string,
  sale: string;
let customer: string, product: string;

async function journal(
  companyId: string,
  entryDate: Date,
  metadata: Prisma.InputJsonObject,
  rows: [string, number, number][],
) {
  return prisma.journalEntry.create({
    data: {
      companyId,
      entryDate,
      postedAt: entryDate,
      status: 'POSTED',
      createdById: user,
      entryNumber: 'OWNER-' + randomUUID(),
      description: 'Owner report test',
      metadata,
      lines: {
        create: rows.map(([accountCode, debit, credit]) => ({ accountCode, debit, credit })),
      },
    },
  });
}
async function receipt(
  amount: number,
  paidDate: Date,
  receiptType: string,
  paymentMethod: string | null,
  sourceJournalEntryId?: string,
) {
  return prisma.receipt.create({
    data: {
      receiptNumber: 'OWNER-' + randomUUID(),
      contractId: contract,
      paymentId: payment,
      issuedById: user,
      payerName: 'Test',
      receiverName: 'Test',
      receiptType,
      amount,
      paymentMethod,
      paidDate,
      sourceJournalEntryId,
    },
  });
}

beforeAll(async () => {
  [shop, finance] = await Promise.all(
    both.map(
      async (code) =>
        (await prisma.companyInfo.findFirstOrThrow({ where: { companyCode: code } })).id,
    ),
  );
  branch = (await prisma.branch.create({ data: { name: 'Owner test branch', companyId: shop } }))
    .id;
  user = (
    await prisma.user.upsert({
      where: { email: 'admin@bestchoice.com' },
      update: {},
      create: {
        name: 'Test',
        email: 'admin@bestchoice.com',
        password: 'unused',
        role: 'OWNER',
      },
    })
  ).id;
  customer = (await prisma.customer.create({ data: { name: 'Owner test', phone: '0800000000' } }))
    .id;
  product = (
    await prisma.product.create({
      data: {
        name: 'Device',
        brand: 'Test',
        model: 'Test',
        category: 'PHONE_NEW',
        costPrice: 700,
        branchId: branch,
        ownedByCompanyId: finance,
      },
    })
  ).id;
  contract = (
    await prisma.contract.create({
      data: {
        contractNumber: 'OWNER-' + randomUUID(),
        productId: product,
        customerId: customer,
        branchId: branch,
        salespersonId: user,
        planType: 'STORE_WITH_INTEREST',
        sellingPrice: 1200,
        downPayment: 200,
        financedAmount: 1000,
        storeCommission: 100,
        totalMonths: 2,
        monthlyPayment: 1000,
        interestRate: 0,
        interestTotal: 0,
        vatAmount: 0,
        status: 'ACTIVE',
        createdAt: start,
      },
    })
  ).id;
  sale = (
    await prisma.sale.create({
      data: {
        saleNumber: 'OWNER-' + randomUUID(),
        saleType: 'INSTALLMENT',
        productId: product,
        contractId: contract,
        customerId: customer,
        branchId: branch,
        salespersonId: user,
        sellingPrice: 1200,
        netAmount: 1200,
      },
    })
  ).id;
  payment = (
    await prisma.payment.create({
      data: {
        contractId: contract,
        installmentNo: 1,
        dueDate: before,
        amountDue: 1000,
        amountPaid: 400,
        status: 'PARTIALLY_PAID',
        createdAt: start,
      },
    })
  ).id;
  await prisma.payment.create({
    data: {
      contractId: contract,
      installmentNo: 2,
      dueDate: noon,
      amountDue: 1200,
      createdAt: start,
    },
  });
});
afterAll(() => prisma.$disconnect());

describe.sequential('Owner financial sources in PostgreSQL', () => {
  it('counts partial and legacy cash by Thai paid day, separates overdue from scheduled, keeps only known receipt evidence', async () => {
    const meta = { tag: 'receipt', contractId: contract, paymentId: payment };
    const first = await journal(finance, before, meta, [
      ['11-1101', 400, 0],
      ['11-2103', 0, 400],
    ]);
    await receipt(400, before, 'INSTALLMENT', 'CASH', first.id);
    const second = await journal(finance, after, meta, [
      ['11-1101', 600, 0],
      ['11-2103', 0, 600],
    ]);
    const legacy = await receipt(600, after, 'PAYMENT', null);
    await receipt(150, after, 'INSTALLMENT', 'CREDIT_BALANCE');
    await receipt(800, after, 'DOWN_PAYMENT', 'CASH');
    await receipt(600, after, 'CREDIT_NOTE', 'CASH');
    const yesterday = await service.finance(before, branch);
    expect(yesterday.receipts.amount).toBe(400);
    expect(yesterday.portfolio?.overdue).toBe(0);
    const today = await service.finance(noon, branch);
    expect(today.receipts).toMatchObject({
      status: 'ready',
      amount: 600,
      rows: [{ id: legacy.id }],
    });
    expect(today.portfolio).toMatchObject({
      overdue: 600,
      dueToday: 1200,
      outstanding: 1800,
      branches: [{ branchId: branch, overdue: 600 }],
    });
    // The receipt keeps its original finance-book scope when the device moves out.
    await prisma.product.update({ where: { id: product }, data: { ownedByCompanyId: shop } });
    expect((await service.finance(noon, branch)).receipts).toMatchObject({
      status: 'ready',
      amount: 600,
    });
    await prisma.product.update({ where: { id: product }, data: { ownedByCompanyId: finance } });
    const absent = await journal(finance, noon, meta, [
      ['11-1101', 17, 0],
      ['11-2103', 0, 17],
    ]);
    expect((await service.finance(noon, branch)).receipts).toMatchObject({
      status: 'review',
      amount: null,
      rows: [{ amount: 600 }],
    });
    await prisma.journalEntry.update({
      where: { id: absent.id },
      data: { metadata: { ...meta, reversed: true } },
    });
    await prisma.journalEntry.update({
      where: { id: second.id },
      data: { metadata: { ...meta, reversed: true } },
    });
    await prisma.receipt.update({ where: { id: legacy.id }, data: { isVoided: true } });
    expect((await service.finance(noon, branch)).receipts).toEqual({
      status: 'ready',
      amount: 0,
      rows: [],
    });
    expect((await service.finance(noon, 'another-branch')).portfolio?.outstanding).toBe(0);
  });

  it('compares posted net income through the same Bangkok cutoff, across New Year and by authorized company', async () => {
    const income = (company: string, when: string, amount: number) =>
      journal(company, at(when), {}, [
        [company === shop ? 'S11-1101' : '11-1101', amount, 0],
        [company === shop ? 'S41-1101' : '41-1101', 0, amount],
      ]);
    await income(shop, '2027-12-10T12:00:00', 200);
    await income(shop, '2027-12-10T12:00:01', 300);
    await income(shop, '2028-01-09T23:59:59', 150);
    await income(shop, '2028-01-10T00:00:00', 350);
    await income(finance, '2028-01-10T12:00:00', 50);
    await journal(shop, at('2028-01-10T10:00:00'), {}, [
      ['S50-1101', 25, 0],
      ['S11-1101', 0, 25],
    ]);
    await income(shop, '2028-01-10T12:00:01', 1000);
    const cutoff = at('2028-01-10T12:00:00');
    const combined = await service.profit(cutoff, both, 1);
    expect(combined.comparison).toMatchObject({
      today: { status: 'ready', amount: 375 },
      monthToDate: { amount: 525 },
      previousMonth: { amount: 500 },
      previousToDate: { amount: 200, end: at('2027-12-10T12:00:00').toISOString() },
      changeAmount: 325,
      changePercent: 162.5,
    });
    const restricted = await service.profit(cutoff, ['FINANCE'], 1);
    expect(restricted.current.perCompany).toEqual({ FINANCE: 50 });
    expect(restricted.comparison).toMatchObject({
      today: { amount: 50 },
      previousMonth: { amount: 0 },
      changeAmount: 50,
      changePercent: null,
    });
    await journal(shop, at('2028-02-29T23:59:59'), {}, [
      ['S50-1101', 20, 0],
      ['S11-1101', 0, 20],
    ]);
    const shorter = await service.profit(at('2028-03-31T08:30:00'), ['SHOP'], 1);
    expect(shorter.comparison?.previousToDate).toEqual(shorter.comparison?.previousMonth);
    expect(shorter.comparison).toMatchObject({
      previousMonth: { amount: -20 },
      changeAmount: 20,
      changePercent: null,
    });
  });

  it('derives consolidated income from actual activation books and checks a separately posted settlement month', async () => {
    const idle = (await service.profit(march, both)).current;
    expect(idle.consolidated).toMatchObject({ status: 'ready', amount: 0, count: 0 });
    const gl = new JournalAutoService(prisma);
    for (const code of [
      '11-2101',
      '11-2105',
      '21-1101',
      '21-1102',
      '11-2106',
      '21-2102',
      'S50-1101',
      'S11-2001',
      'S11-3001',
      'S11-3002',
      'S21-2001',
      'S41-1101',
      'S41-1201',
    ]) {
      await prisma.chartOfAccount.upsert({
        where: { code },
        update: {},
        create: { code, name: code, type: 'test', normalBalance: 'Dr' },
      });
    }
    const doc = await prisma.interCompanyTransaction.create({
      data: {
        saleId: sale,
        contractId: contract,
        branchId: branch,
        type: 'FINANCE_PURCHASE',
        fromCompanyId: finance,
        toCompanyId: shop,
        fromEntity: 'FINANCE',
        toEntity: 'SHOP',
        principal: 1000,
        commission: 100,
        commissionPct: 0.1,
        vatAmount: 0,
        vatPct: 0,
        totalAmount: 1100,
        interestTotal: 0,
        costPrice: 700,
        downPayment: 200,
        sellingPrice: 1200,
        shopProfit: 600,
        financeProfit: 0,
        createdAt: start,
      },
    });
    await new ContractActivation1ATemplate(gl, prisma).execute(contract, undefined, start);
    const posted = await new ShopInventoryTransferTemplate(
      gl,
      prisma,
      new CompanyResolverService(prisma),
    ).execute({
      idempotencyKey: randomUUID(),
      contractId: contract,
      productId: product,
      postedAt: start,
      costPrice: dec(700),
      financedAmount: dec(1000),
      salePrice: dec(1200),
      downAmount: dec(200),
      commission: dec(100),
      cogsAccountCode: 'S50-1101',
      inventoryAccountCode: 'S11-2001',
      revenueAccountCode: 'S41-1101',
    });
    const lines = await prisma.journalLine.findMany({
      where: { journalEntryId: { in: [posted.revenueJournalEntryId, posted.cogsJournalEntryId] } },
    });
    const earned = lines
      .filter((l) => ['S41-1101', 'S41-1201', 'S50-1101'].includes(l.accountCode))
      .reduce((sum, l) => sum.plus(l.credit).minus(l.debit), dec(0))
      .toNumber();
    expect(earned).toBe(600);
    expect((await service.profit(march, both)).current.consolidated).toMatchObject({
      status: 'ready',
      amount: earned,
      eliminated: 1100,
      count: 1,
    });
    // March journals cannot substantiate the previous month's closing figure.
    await prisma.interCompanyTransaction.update({
      where: { id: doc.id },
      data: { createdAt: at('2030-02-28T12:00:00') },
    });
    const delayed = await service.profit(march, both, 1);
    expect(delayed.comparison).toMatchObject({
      previousMonth: { status: 'review', amount: null },
      changeAmount: null,
      changePercent: null,
    });
    await prisma.interCompanyTransaction.update({
      where: { id: doc.id },
      data: { createdAt: start },
    });
    await prisma.interCompanyTransaction.update({
      where: { id: doc.id },
      data: { deletedAt: noon },
    });
    expect((await service.profit(march, both)).current.consolidated).toMatchObject({
      status: 'review',
      amount: null,
    });
    await prisma.interCompanyTransaction.update({
      where: { id: doc.id },
      data: { deletedAt: null, commission: 99.99 },
    });
    expect((await service.profit(march, both)).current.consolidated).toMatchObject({
      status: 'review',
      amount: null,
    });
    // An unpaid March origin must still reconcile on the quiet April dashboard.
    expect((await service.profit(april, both, 1)).current.consolidated).toMatchObject({
      status: 'review',
      amount: null,
    });
    await prisma.interCompanyTransaction.update({
      where: { id: doc.id },
      data: { commission: 100 },
    });

    const batchId = randomUUID();
    const meta = { flow: 'interco-settlement-batch', settlementBatchId: batchId };
    const s = await journal(shop, april, meta, [
      ['S11-1201', 1100, 0],
      ['S11-3001', 0, 1000],
      ['S11-3002', 0, 100],
    ]);
    const f = await journal(finance, april, meta, [
      ['11-1201', 0, 1100],
      ['21-1101', 1000, 0],
      ['21-1102', 100, 0],
    ]);
    await prisma.interCoSettlementBatch.create({
      data: {
        id: batchId,
        batchNumber: 'OWNER-' + randomUUID(),
        status: 'POSTED',
        transferDate: april,
        postedAt: april,
        financeBankCode: '11-1201',
        shopBankCode: 'S11-1201',
        totalFinanced: 1000,
        totalCommission: 100,
        totalAmount: 1100,
        shopPostedAmount: 1100,
        makerId: user,
        shopJournalEntryId: s.id,
        financeJournalEntryId: f.id,
        items: {
          create: {
            contractId: contract,
            financedGl: 1000,
            commissionGl: 100,
            shopFinancedGl: 1000,
            shopCommissionGl: 100,
          },
        },
      },
    });
    const result = await service.profit(april, both);
    expect(result.current.consolidated).toMatchObject({
      status: 'ready',
      amount: 0,
      count: 1,
      eliminated: 1100,
    });
    expect(result.trend).toHaveLength(6);
    const singleMonth = await service.profit(april, both, 1);
    expect(singleMonth.trend).toEqual([result.current]);
    expect(singleMonth.current).toEqual(result.current);
    expect(result.trend[4]).toMatchObject({
      month: '2030-03',
      partial: false,
      consolidated: { amount: 600 },
    });
    expect((await service.profit(march, ['SHOP'])).current).toEqual({
      month: '2030-03',
      partial: true,
      perCompany: { SHOP: 600 },
      shopGross: 600,
    });

    const failure = vi
      .spyOn(prisma, '$transaction')
      .mockRejectedValueOnce(new Error('register unavailable'));
    try {
      expect((await service.profit(march, both)).current).toMatchObject({
        perCompany: { SHOP: 600, FINANCE: 0 },
        consolidated: { status: 'unavailable', amount: null },
      });
    } finally {
      failure.mockRestore();
    }
  });

  it('attributes shared bank codes by the journal company and requires relational proof for an ambiguous entry', async () => {
    const cutoff = at('2030-03-01T12:00:00');
    const deposit = (company: string, n: number, when = cutoff) =>
      journal(company, when, {}, [
        ['11-1202', n, 0],
        ['31-1101', 0, n],
      ]);
    await deposit(shop, 700);
    await deposit(finance, 300);
    await deposit(shop, 999, new Date(cutoff.getTime() + 1));
    await journal(shop, cutoff, {}, [
      ['11-1101', 5000, 0],
      ['31-1101', 0, 5000],
    ]);
    const unknown = await prisma.companyInfo.create({
      data: { nameTh: 'legacy', address: 'test', directorName: 'test', taxId: '00000000' },
    });
    const proven = await deposit(unknown.id, 50);
    await deposit(unknown.id, 900);
    await prisma.interCompanyTransaction.updateMany({
      where: { contractId: contract },
      data: { journalEntryId: proven.id },
    });
    const scope = await service.banks(cutoff, both);
    expect(scope.rows.map((r) => [r.company, r.balance])).toEqual([
      ['FINANCE', 300],
      ['SHOP', 700],
      ['UNATTRIBUTED', 50],
    ]);
    expect((await service.banks(cutoff, ['SHOP'])).rows.map((r) => [r.company, r.balance])).toEqual(
      [['SHOP', 700]],
    );
  });
});
