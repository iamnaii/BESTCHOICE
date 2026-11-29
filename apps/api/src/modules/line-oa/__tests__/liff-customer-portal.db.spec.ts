/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts --runInBand
 *
 * CRM ก้อน 2 — ทุกแถวของตาราง "กรณีที่ต้องรองรับ" ในสเปก + ลูกค้า ก ไม่เห็นข้อมูลลูกค้า ข + ประกันของสัญญาที่ถูกยึดไม่แสดง
 * ทั้งการ์ดใหม่และหน้า "ประกันของฉัน" · เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { ContractStatus, LineChannelType, Prisma, PrismaClient, SaleType } from '@prisma/client';
import { LiffApiService } from '../liff-api.service';
import { LiffWarrantyService } from '../liff-warranty.service';
import type { PrismaService } from '../../../prisma/prisma.service';

const prisma = new PrismaClient();
const service = new LiffApiService(prisma as unknown as PrismaService);
const warranty = new LiffWarrantyService(prisma as unknown as PrismaService);
const tag = `lp-${Date.now()}`;
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
const dec = (v: string) => new Prisma.Decimal(v);

const ids = { customers: [] as string[], products: [] as string[], contracts: [] as string[], sales: [] as string[], checks: [] as string[], approvals: [] as string[], links: [] as string[] };
let userId = '';
let branchId = '';

async function customerWithLine(name: string) {
  const c = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}` } });
  ids.customers.push(c.id);
  const line = `U${tag}-${ids.customers.length}`;
  const link = await prisma.customerLineLink.create({
    data: { customerId: c.id, lineUserId: line, channel: LineChannelType.FINANCE },
  });
  ids.links.push(link.id);
  return { id: c.id, line };
}

async function product(category: 'PHONE_USED' | 'PHONE_NEW' | 'ACCESSORY') {
  const p = await prisma.product.create({
    data: {
      name: `spec ${tag} ${ids.products.length}`,
      brand: 'Apple',
      model: 'iPhone 13',
      storage: '128GB',
      category,
      costPrice: dec('10000.00'),
      branchId,
      imeiSerial: `${tag}-${ids.products.length}`,
    },
  });
  ids.products.push(p.id);
  return p.id;
}

async function contract(customerId: string, status: ContractStatus, extra: Partial<Prisma.ContractUncheckedCreateInput> = {}) {
  const productId = await product('PHONE_USED');
  const row = await prisma.contract.create({
    data: {
      contractNumber: `${tag}-${ids.contracts.length}`,
      customerId,
      productId,
      branchId,
      salespersonId: userId,
      planType: 'STORE_WITH_INTEREST',
      sellingPrice: dec('18000.00'),
      downPayment: dec('0.00'),
      interestRate: dec('0.0500'),
      totalMonths: 12,
      interestTotal: dec('6000.00'),
      financedAmount: dec('18000.00'),
      monthlyPayment: dec('1515.83'),
      status,
      deviceReceivedAt: daysAgo(2),
      shopWarrantyStartDate: daysAgo(2),
      shopWarrantyEndDate: new Date(daysAgo(2).getTime() + 60 * DAY),
      ...extra,
    },
  });
  ids.contracts.push(row.id);
  return row.id;
}

async function approvalFor(customerId: string, contractId: string) {
  const check = await prisma.creditCheck.create({
    data: { customerId, status: 'APPROVED', checkType: 'FULL', createdAt: daysAgo(4), contractId },
  });
  ids.checks.push(check.id);
  const a = await prisma.creditApproval.create({
    data: {
      creditCheckId: check.id,
      customerId,
      approvedById: userId,
      policyVersion: 'test',
      verifiedMonthlyIncome: 20000,
      livingExpenses: 8000,
      externalMonthlyDebt: 0,
      internalMonthlyDebt: 0,
      remainingIncome: 12000,
      maximumMonthlyPayment: 4000,
      approvedMonthlyPayment: 3000,
      salaryPayDay: 25,
      evidenceNotes: 'หมายเหตุลับของพนักงาน',
      sourceFinancialHash: `src-${tag}-${ids.approvals.length}`,
      customerFinancialHash: `cus-${tag}-${ids.approvals.length}`,
      commitments: [],
      usedByContractId: contractId,
      usedAt: daysAgo(3),
      createdAt: daysAgo(3),
    },
  });
  ids.approvals.push(a.id);
}

async function sale(
  customerId: string,
  saleType: SaleType,
  extra: Partial<Prisma.SaleUncheckedCreateInput> = {},
  category: 'PHONE_USED' | 'ACCESSORY' = 'PHONE_USED',
) {
  const productId = await product(category);
  const row = await prisma.sale.create({
    data: {
      saleNumber: `${tag}-S${ids.sales.length}`,
      saleType,
      customerId,
      productId,
      branchId,
      salespersonId: userId,
      sellingPrice: dec('9900.00'),
      netAmount: dec('9900.00'),
      shopWarrantyStartDate: daysAgo(14),
      shopWarrantyEndDate: new Date(daysAgo(14).getTime() + 60 * DAY),
      ...extra,
    },
  });
  ids.sales.push(row.id);
  return row.id;
}

/** ทุกคีย์ (ลึกทุกชั้น) ของคำตอบ — ต้องอยู่ในรายการที่อนุญาตเท่านั้น */
function keysOf(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}
const ALLOWED_KEYS = new Set([
  'customer', 'name', 'contracts', 'purchases', 'warrantyTerms',
  'id', 'contractNumber', 'status', 'dunningStage', 'daysOverdue', 'product', 'sellingPrice', 'downPayment',
  'monthlyPayment', 'totalMonths', 'paidInstallments', 'totalOutstanding', 'createdAt', 'payments',
  'installmentNo', 'dueDate', 'amountDue', 'amountPaid', 'lateFee', 'paidDate', 'paymentMethod',
  'journey', 'credit', 'checkedAt', 'approvedAt', 'startedAt', 'finishedAt', 'finishKind', 'remainingInstallments', 'scheduledEndDate',
  'warranty', 'device', 'saleId', 'saleType', 'purchasedAt',
  'title', 'imeiSerial', 'shopWarrantyStartDate', 'shopWarrantyEndDate', 'shopWarrantyDays', 'shopWarrantyDaysLeft',
  'manufacturerWarrantyEndDate', 'manufacturerWarrantyDaysLeft', 'exchangeUntil', 'exchangeDaysLeft',
]);

beforeAll(async () => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
  userId = (await prisma.user.create({ data: { email: `${tag}@test.local`, password: 'x', name: `staff ${tag}`, role: 'OWNER' } })).id;
  branchId = (await prisma.branch.create({ data: { name: `${tag} สาขา` } })).id;
});

afterAll(async () => {
  await prisma.creditApproval.deleteMany({ where: { id: { in: ids.approvals } } });
  await prisma.creditCheck.deleteMany({ where: { id: { in: ids.checks } } });
  await prisma.sale.deleteMany({ where: { id: { in: ids.sales } } });
  await prisma.contract.deleteMany({ where: { id: { in: ids.contracts } } });
  await prisma.product.deleteMany({ where: { id: { in: ids.products } } });
  await prisma.customerLineLink.deleteMany({ where: { id: { in: ids.links } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

it('ผ่อนอยู่ + ผ่อนหมด + ปิดก่อนกำหนด + สัญญาเก่า · ยึด/บอกเลิกไม่แสดงทั้งสองหน้า · ไม่มีคีย์นอกรายการ', async () => {
  const a = await customerWithLine('ก');
  const active = await contract(a.id, 'ACTIVE');
  await approvalFor(a.id, active);
  await contract(a.id, 'COMPLETED');
  await contract(a.id, 'EARLY_PAYOFF');
  const legacy = await contract(a.id, 'ACTIVE', { legacyContractCode: `${tag}-legacy` });
  const repossessed = await contract(a.id, 'CLOSED_BAD_DEBT');
  const terminated = await contract(a.id, 'TERMINATED');

  const res = await service.findCustomerContractsFull(a.line);
  expect(res).not.toBeNull();
  const byId = new Map(res!.contracts.map((c) => [c.id, c]));
  expect(byId.has(repossessed)).toBe(false);
  expect(byId.has(terminated)).toBe(false);
  expect(byId.get(active)!.journey.credit).not.toBeNull();
  expect(byId.get(active)!.warranty).toMatchObject({ shopWarrantyDays: 60, exchangeDaysLeft: 5 });
  expect(byId.get(legacy)!.journey.credit).toBeNull();
  expect(res!.contracts.map((c) => c.journey.finishKind).sort()).toEqual(
    ['COMPLETED', 'EARLY_PAYOFF', null, null].sort(),
  );

  const leaked = [...keysOf(res)].filter((k) => !ALLOWED_KEYS.has(k));
  expect(leaked).toEqual([]);
  expect(JSON.stringify(res)).not.toContain('หมายเหตุลับของพนักงาน');

  const shopPage = await warranty.getMyWarranties(a.line);
  expect(shopPage.devices).toHaveLength(4); // ACTIVE · COMPLETED · EARLY_PAYOFF · legacy — ไม่มีเครื่องที่ถูกยึด/บอกเลิก
});

it('ซื้อสด/ไฟแนนซ์นอก ไม่มีสัญญา ⇒ contracts ว่าง purchases 2 ใบ · ใบยกเลิกไม่แสดง', async () => {
  const b = await customerWithLine('ข');
  await sale(b.id, 'CASH');
  await sale(b.id, 'EXTERNAL_FINANCE');
  await sale(b.id, 'CASH', { deletedAt: NOW });
  await sale(b.id, 'CASH', {}, 'ACCESSORY'); // อุปกรณ์เสริม ไม่แสดง

  const res = await service.findCustomerContractsFull(b.line);
  expect(res!.contracts).toEqual([]);
  expect(res!.purchases.map((p) => p.saleType).sort()).toEqual(['CASH', 'EXTERNAL_FINANCE']);
  expect(res!.purchases[0].device.exchangeDaysLeft).toBeNull(); // ขายมา 14 วันแล้ว
  expect(res!.warrantyTerms.length).toBeGreaterThan(0);
});

it('ลูกค้า ก ไม่เห็นข้อมูลลูกค้า ข · LINE ที่ยังไม่ยืนยัน OTP ได้ null', async () => {
  const c = await customerWithLine('ค');
  const d = await customerWithLine('ง');
  await contract(d.id, 'ACTIVE');
  await sale(d.id, 'CASH');

  const res = await service.findCustomerContractsFull(c.line);
  expect(res!.contracts).toEqual([]);
  expect(res!.purchases).toEqual([]);
  await expect(service.findCustomerContractsFull(`U${tag}-unverified`)).resolves.toBeNull();
});
