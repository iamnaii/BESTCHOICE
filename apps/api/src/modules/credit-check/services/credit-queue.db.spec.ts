/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/credit-check/services/credit-queue.db.spec.ts --runInBand
 *
 * เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 * ตัวกรองความสัมพันธ์ `approvals: { none }` และ `distinct` ใบล่าสุด เทสด้วย mock ไม่ได้
 */
import { CreditCheckStatus, CreditCheckType, PrismaClient } from '@prisma/client';
import { loadAwaitingConfirmIds, needsDecisionWhere } from './credit-queue';

const prisma = new PrismaClient();
const tag = `cq-${Date.now()}`;
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

const customerIds: string[] = [];
const checkIds: string[] = [];
const approvalIds: string[] = [];
let approverId = '';

async function customer(name: string, extra: { deletedAt?: Date } = {}) {
  const row = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}`, ...extra } });
  customerIds.push(row.id);
  return row;
}

async function check(
  customerId: string,
  status: CreditCheckStatus,
  checkType: CreditCheckType = CreditCheckType.FULL,
  createdAt: Date = daysAgo(3),
) {
  const row = await prisma.creditCheck.create({ data: { customerId, status, checkType, createdAt } });
  checkIds.push(row.id);
  return row;
}

async function approval(customerId: string, creditCheckId: string, extra: { supersededAt?: Date } = {}) {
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
}

async function markLost(customerId: string) {
  await prisma.customerJourneyState.create({
    data: {
      customerId,
      stage: 'CREDIT',
      stageEnteredAt: daysAgo(5),
      path: 'UNKNOWN',
      contactedAt: daysAgo(6),
      firstChannel: 'UNKNOWN',
      firstSource: 'WALK_IN',
      computedAt: NOW,
      lostAt: daysAgo(1),
      lostReason: 'NOT_INTERESTED',
    },
  });
}

/** แถวที่สเปคนี้สร้างเท่านั้น — ฐานทดสอบอาจมีแถวของสเปคอื่น */
const mine = (ids: string[]) => ids.filter((id) => checkIds.includes(id)).sort();

beforeAll(async () => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
  const user = await prisma.user.create({
    data: { email: `${tag}@test.local`, password: 'x', name: `approver ${tag}`, role: 'OWNER' },
  });
  approverId = user.id;
});

afterAll(async () => {
  await prisma.creditApproval.deleteMany({ where: { id: { in: approvalIds } } });
  await prisma.creditCheck.deleteMany({ where: { id: { in: checkIds } } });
  await prisma.customerJourneyState.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.user.deleteMany({ where: { id: approverId } });
  await prisma.$disconnect();
});

it('กลุ่มรอยืนยัน = ใบ FULL ล่าสุดที่ผ่าน ไม่มีผลอนุมัติที่ใช้ได้ ของลูกค้าที่ติดตามได้ · คิวรวม MANUAL_REVIEW', async () => {
  const reviewCustomer = await customer('รอตรวจ');
  const review = await check(reviewCustomer.id, CreditCheckStatus.MANUAL_REVIEW);

  const aiPassed = await check((await customer('AI ผ่าน')).id, CreditCheckStatus.APPROVED);

  const supersededCustomer = await customer('ผลถูกแทน');
  const superseded = await check(supersededCustomer.id, CreditCheckStatus.APPROVED);
  await approval(supersededCustomer.id, superseded.id, { supersededAt: new Date() });

  const usableCustomer = await customer('อนุมัติแล้ว');
  const usable = await check(usableCustomer.id, CreditCheckStatus.APPROVED);
  await approval(usableCustomer.id, usable.id);

  await check((await customer('เบื้องต้นผ่าน')).id, CreditCheckStatus.APPROVED, CreditCheckType.PRE);
  await check((await customer('รอผลวิเคราะห์')).id, CreditCheckStatus.PENDING);
  await check((await customer('ไม่ผ่าน')).id, CreditCheckStatus.REJECTED);

  // ใบเก่าที่ AI ให้ผ่าน แต่ลูกค้ามีใบ FULL ใหม่กว่า (ไม่ผ่าน) — ยืนยันใบเก่าไม่ได้แล้ว
  const reCheckedCustomer = await customer('ตรวจซ้ำ');
  await check(reCheckedCustomer.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(10));
  await check(reCheckedCustomer.id, CreditCheckStatus.REJECTED, CreditCheckType.FULL, daysAgo(2));

  // ผ่านสองใบ — เหลือใบใหม่ใบเดียว
  const twiceCustomer = await customer('ผ่านสองรอบ');
  await check(twiceCustomer.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(9));
  const twiceNewer = await check(twiceCustomer.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(4));

  // ใบ PRE ที่ใหม่กว่าไม่ทำให้ใบ FULL หลุดจากการเป็นใบล่าสุด
  const preAfterCustomer = await customer('มีใบเบื้องต้นตามมา');
  const preAfterFull = await check(preAfterCustomer.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(6));
  await check(preAfterCustomer.id, CreditCheckStatus.APPROVED, CreditCheckType.PRE, daysAgo(1));

  const lostCustomer = await customer('ติดป้ายหลุด');
  await markLost(lostCustomer.id);
  await check(lostCustomer.id, CreditCheckStatus.APPROVED);

  await check((await customer('ถูกลบ', { deletedAt: new Date() })).id, CreditCheckStatus.APPROVED);

  const awaiting = await loadAwaitingConfirmIds(prisma);
  expect(mine(awaiting)).toEqual([aiPassed.id, superseded.id, twiceNewer.id, preAfterFull.id].sort());

  const queue = await prisma.creditCheck.findMany({
    where: { AND: [needsDecisionWhere(awaiting), { id: { in: checkIds } }] },
    select: { id: true },
  });
  expect(mine(queue.map((row) => row.id))).toEqual(
    [review.id, aiPassed.id, superseded.id, twiceNewer.id, preAfterFull.id].sort(),
  );
});
