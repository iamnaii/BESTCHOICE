/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/services/customer-credit-funnel.db.spec.ts --runInBand
 *
 * เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 * ฐานอาจมีแถวของสเปคอื่น ⇒ ตรวจเฉพาะลูกค้าที่สเปคนี้สร้าง
 */
import { CreditCheckStatus, CreditCheckType, Prisma, PrismaClient } from '@prisma/client';
import { creditFunnelSince, loadCreditFunnelEntries } from './customer-credit-funnel';

const prisma = new PrismaClient();
const tag = `cf-${Date.now()}`;
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
const dec = (v: string) => new Prisma.Decimal(v);

const customerIds: string[] = [];
const checkIds: string[] = [];
const approvalIds: string[] = [];
const contractIds: string[] = [];
const productIds: string[] = [];
const roomIds: string[] = [];
let approverId = '';
let branchId = '';

async function customer(name: string, extra: { deletedAt?: Date } = {}) {
  const row = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}`, ...extra } });
  customerIds.push(row.id);
  return row;
}

async function check(
  customerId: string,
  status: CreditCheckStatus,
  checkType: CreditCheckType,
  createdAt: Date,
) {
  const row = await prisma.creditCheck.create({ data: { customerId, status, checkType, createdAt } });
  checkIds.push(row.id);
  return row;
}

async function approval(customerId: string, creditCheckId: string, extra: { createdAt: Date }) {
  const row = await prisma.creditApproval.create({
    data: {
      customerId,
      creditCheckId,
      approvedById: approverId,
      policyVersion: 'test',
      verifiedMonthlyIncome: 20000,
      livingExpenses: 8000,
      externalMonthlyDebt: 0,
      internalMonthlyDebt: 0,
      remainingIncome: 12000,
      maximumMonthlyPayment: 4000,
      approvedMonthlyPayment: 3000,
      salaryPayDay: 25,
      evidenceNotes: 'test',
      sourceFinancialHash: `src-${tag}-${approvalIds.length}`,
      customerFinancialHash: `cus-${tag}-${approvalIds.length}`,
      commitments: [],
      ...extra,
    },
  });
  approvalIds.push(row.id);
  return row;
}

async function contract(customerId: string, status: 'ACTIVE' | 'DRAFT', createdAt: Date) {
  const label = `${contractIds.length}`;
  const product = await prisma.product.create({
    data: {
      name: `spec ${tag} ${label}`,
      brand: 'Apple',
      model: 'iPhone 15',
      category: 'PHONE_NEW',
      costPrice: dec('20000.00'),
      branchId,
      imeiSerial: `${tag}-${label}`,
    },
    select: { id: true },
  });
  productIds.push(product.id);
  const row = await prisma.contract.create({
    data: {
      contractNumber: `${tag}-${label}`,
      customerId,
      productId: product.id,
      branchId,
      salespersonId: approverId,
      planType: 'STORE_WITH_INTEREST',
      sellingPrice: dec('30000.00'),
      downPayment: dec('5000.00'),
      interestRate: dec('0.0500'),
      totalMonths: 12,
      interestTotal: dec('15000.00'),
      financedAmount: dec('25000.00'),
      monthlyPayment: dec('3333.33'),
      status,
      createdAt,
    },
  });
  contractIds.push(row.id);
  return row;
}

async function room(customerId: string, channel: 'FACEBOOK' | 'LINE_SHOP', lastMessageAt: Date) {
  const row = await prisma.chatRoom.create({ data: { customerId, channel, lastMessageAt } });
  roomIds.push(row.id);
  return row;
}

beforeAll(async () => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
  const user = await prisma.user.create({
    data: { email: `${tag}@test.local`, password: 'x', name: `approver ${tag}`, role: 'OWNER' },
  });
  approverId = user.id;
  branchId = (await prisma.branch.create({ data: { name: `${tag} สาขา` } })).id;
});

afterAll(async () => {
  await prisma.chatRoom.deleteMany({ where: { id: { in: roomIds } } });
  await prisma.contract.deleteMany({ where: { id: { in: contractIds } } });
  await prisma.creditApproval.deleteMany({ where: { id: { in: approvalIds } } });
  await prisma.creditCheck.deleteMany({ where: { id: { in: checkIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.user.deleteMany({ where: { id: approverId } });
  await prisma.$disconnect();
});

it('กลุ่ม = ใบ FULL ใบแรกในช่วง · ช่วงต้องผ่านตามลำดับ · ที่มาจากห้องที่คุยล่าสุด', async () => {
  const since = creditFunnelSince('30d', NOW);

  // ผ่าน + ทำสัญญา (สัญญาเปิดใช้แล้ว)
  const done = await customer('ทำสัญญาแล้ว');
  const doneCheck = await check(done.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(10));
  await approval(done.id, doneCheck.id, { createdAt: daysAgo(9) });
  await contract(done.id, 'ACTIVE', daysAgo(7));
  await room(done.id, 'FACEBOOK', daysAgo(1));
  await room(done.id, 'LINE_SHOP', daysAgo(3));

  // ผ่าน แต่มีแค่ร่างสัญญา ⇒ ยังไม่นับว่าทำสัญญา
  const draft = await customer('มีแต่ร่าง');
  const draftCheck = await check(draft.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(5));
  await approval(draft.id, draftCheck.id, { createdAt: daysAgo(4) });
  await contract(draft.id, 'DRAFT', daysAgo(3));

  // ใบแรกเก่ากว่าช่วง แม้มีใบใหม่ในช่วง ⇒ ไม่อยู่ในกลุ่ม
  const old = await customer('เช็คครั้งแรกนานแล้ว');
  await check(old.id, CreditCheckStatus.REJECTED, CreditCheckType.FULL, daysAgo(60));
  await check(old.id, CreditCheckStatus.PENDING, CreditCheckType.FULL, daysAgo(2));

  // มีแต่ใบเบื้องต้น ⇒ ไม่อยู่ในกลุ่ม
  const pre = await customer('มีแต่ใบเบื้องต้น');
  await check(pre.id, CreditCheckStatus.APPROVED, CreditCheckType.PRE, daysAgo(2));

  // ผลอนุมัติเก่ากว่าใบแรก (ข้อมูลผิดลำดับ) ⇒ ไม่นับว่าผ่าน
  const early = await customer('อนุมัติก่อนเช็ค');
  const earlyCheck = await check(early.id, CreditCheckStatus.MANUAL_REVIEW, CreditCheckType.FULL, daysAgo(3));
  await approval(early.id, earlyCheck.id, { createdAt: daysAgo(4) });

  // ลูกค้าถูกลบ ⇒ ไม่อยู่ในกลุ่ม
  const gone = await customer('ถูกลบ', { deletedAt: daysAgo(1) });
  await check(gone.id, CreditCheckStatus.PENDING, CreditCheckType.FULL, daysAgo(2));

  const entries = await loadCreditFunnelEntries(prisma, since, NOW);
  const mine = new Map(
    entries.filter((e) => customerIds.includes(e.customerId)).map((e) => [e.customerId, e]),
  );

  expect([...mine.keys()].sort()).toEqual([done.id, draft.id, early.id].sort());
  expect(mine.get(done.id)).toMatchObject({ source: 'FACEBOOK' });
  expect(mine.get(done.id)!.approvedAt).not.toBeNull();
  expect(mine.get(done.id)!.contractedAt).not.toBeNull();
  expect(mine.get(draft.id)!.approvedAt).not.toBeNull();
  expect(mine.get(draft.id)!.contractedAt).toBeNull();
  expect(mine.get(early.id)!.approvedAt).toBeNull();
});
