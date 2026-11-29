/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/services/customer-credit-stage.db.spec.ts --runInBand
 *
 * เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { CreditCheckStatus, CreditCheckType, PrismaClient } from '@prisma/client';
import { loadCreditStages } from './customer-credit-stage';

const prisma = new PrismaClient();
const tag = `cs-${Date.now()}`;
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

async function approval(
  customerId: string,
  creditCheckId: string,
  extra: { supersededAt?: Date; createdAt?: Date } = {},
) {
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

it('ขั้นเครดิตมาจากใบ FULL ใบล่าสุดของลูกค้าที่ติดตามได้', async () => {
  const reviewing = await customer('รอผู้จัดการตรวจ');
  const reviewCheck = await check(reviewing.id, CreditCheckStatus.MANUAL_REVIEW, CreditCheckType.FULL, daysAgo(4));

  const pending = await customer('รอผลวิเคราะห์');
  const pendingCheck = await check(pending.id, CreditCheckStatus.PENDING);

  const aiPassed = await customer('AI ผ่าน รอยืนยัน');
  const aiPassedCheck = await check(aiPassed.id, CreditCheckStatus.APPROVED);

  const approved = await customer('ยืนยันยอดผ่อนแล้ว');
  const approvedCheck = await check(approved.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(9));
  const approvedRow = await approval(approved.id, approvedCheck.id, { createdAt: daysAgo(5) });

  const superseded = await customer('ผลอนุมัติถูกแทน');
  const supersededCheck = await check(superseded.id, CreditCheckStatus.APPROVED);
  await approval(superseded.id, supersededCheck.id, { supersededAt: new Date() });

  // ใบเก่าผ่าน + อนุมัติ แต่ใบใหม่ไม่ผ่าน ⇒ ไม่มีขั้น
  const rejectedLater = await customer('ใบใหม่ไม่ผ่าน');
  const oldApproved = await check(rejectedLater.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(10));
  await approval(rejectedLater.id, oldApproved.id, { createdAt: daysAgo(9) });
  await check(rejectedLater.id, CreditCheckStatus.REJECTED, CreditCheckType.FULL, daysAgo(2));

  // ใบเก่ารอตรวจ ใบใหม่ผ่าน + อนุมัติ ⇒ เครดิตผ่าน
  const reChecked = await customer('ตรวจซ้ำแล้วผ่าน');
  await check(reChecked.id, CreditCheckStatus.MANUAL_REVIEW, CreditCheckType.FULL, daysAgo(8));
  const reCheckedNew = await check(reChecked.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(3));
  const reCheckedApproval = await approval(reChecked.id, reCheckedNew.id, { createdAt: daysAgo(2) });

  await check((await customer('มีแต่ใบเบื้องต้น')).id, CreditCheckStatus.APPROVED, CreditCheckType.PRE);

  const lost = await customer('ติดป้ายหลุด');
  await markLost(lost.id);
  const lostCheck = await check(lost.id, CreditCheckStatus.APPROVED);
  await approval(lost.id, lostCheck.id);

  await check((await customer('ถูกลบ', { deletedAt: new Date() })).id, CreditCheckStatus.PENDING);

  const stages = await loadCreditStages(prisma);
  const mine = new Map([...stages].filter(([id]) => customerIds.includes(id)));

  expect(mine).toEqual(
    new Map([
      [reviewing.id, { stage: 'CHECKING', since: reviewCheck.createdAt }],
      [pending.id, { stage: 'CHECKING', since: pendingCheck.createdAt }],
      [aiPassed.id, { stage: 'CHECKING', since: aiPassedCheck.createdAt }],
      [approved.id, { stage: 'APPROVED_WAITING', since: approvedRow.createdAt }],
      [superseded.id, { stage: 'CHECKING', since: supersededCheck.createdAt }],
      [reChecked.id, { stage: 'APPROVED_WAITING', since: reCheckedApproval.createdAt }],
    ]),
  );
});
