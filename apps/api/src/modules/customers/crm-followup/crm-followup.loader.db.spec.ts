/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/crm-followup/crm-followup.loader.db.spec.ts --runInBand
 *
 * เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { CreditCheckStatus, CreditCheckType, PrismaClient } from '@prisma/client';
import { loadApprovedCreditFollowUps, loadRoomAssignees } from './crm-followup.loader';
import { followUpWindow } from './crm-followup.rules';

const prisma = new PrismaClient();
const tag = `crmfu-${Date.now()}`;
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
/** เกณฑ์ 3 วัน · เพดานอายุ 14 วัน */
const WINDOW = followUpWindow(NOW, 3, 14);

const customerIds: string[] = [];
const userIds: string[] = [];
const checkIds: string[] = [];
const approvalIds: string[] = [];
const roomIds: string[] = [];

async function customer(name: string, extra: { deletedAt?: Date } = {}) {
  const row = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}`, ...extra } });
  customerIds.push(row.id);
  return row;
}

async function check(
  customerId: string,
  status: CreditCheckStatus,
  createdAt: Date,
  checkType: CreditCheckType = CreditCheckType.FULL,
) {
  const row = await prisma.creditCheck.create({ data: { customerId, status, createdAt, checkType } });
  checkIds.push(row.id);
  return row;
}

async function approval(
  customerId: string,
  creditCheckId: string,
  approvedById: string,
  createdAt: Date,
  extra: { supersededAt?: Date; deletedAt?: Date } = {},
) {
  const row = await prisma.creditApproval.create({
    data: {
      customerId,
      creditCheckId,
      approvedById,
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
      createdAt,
      ...extra,
    },
  });
  approvalIds.push(row.id);
  return row;
}

async function user(name: string, isActive = true) {
  const row = await prisma.user.create({
    data: { email: `${tag}-${name}@test.local`, password: 'x', name: `${name} ${tag}`, role: 'SALES', isActive },
  });
  userIds.push(row.id);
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

beforeAll(() => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
});

afterAll(async () => {
  await prisma.chatRoom.deleteMany({ where: { id: { in: roomIds } } });
  await prisma.creditApproval.deleteMany({ where: { id: { in: approvalIds } } });
  await prisma.creditCheck.deleteMany({ where: { id: { in: checkIds } } });
  await prisma.customerJourneyState.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

const mine = <T extends { customerId: string }>(rows: T[]) =>
  rows.filter((row) => customerIds.includes(row.customerId));

describe('loadApprovedCreditFollowUps', () => {
  it('คืนเฉพาะการอนุมัติที่ยังไม่ถูกใช้ ไม่ถูกแทน ค้างเกินเกณฑ์ และไม่เก่าเกินเพดาน', async () => {
    const approver = await user('approver');
    const gone = await user('gone', false);

    const waiting = await customer('ผ่านแล้วรอทำสัญญา');
    const waitingCheck = await check(waiting.id, CreditCheckStatus.APPROVED, daysAgo(5));
    const waitingApproval = await approval(waiting.id, waitingCheck.id, approver.id, daysAgo(4));

    const byGone = await customer('ผู้อนุมัติปิดใช้งาน');
    const byGoneCheck = await check(byGone.id, CreditCheckStatus.APPROVED, daysAgo(6));
    const byGoneApproval = await approval(byGone.id, byGoneCheck.id, gone.id, daysAgo(5));

    const recent = await customer('เพิ่งผ่าน');
    const recentCheck = await check(recent.id, CreditCheckStatus.APPROVED, daysAgo(1));
    await approval(recent.id, recentCheck.id, approver.id, daysAgo(1));

    const ancient = await customer('ผ่านมานานเกินเพดาน');
    const ancientCheck = await check(ancient.id, CreditCheckStatus.APPROVED, daysAgo(21));
    await approval(ancient.id, ancientCheck.id, approver.id, daysAgo(20));

    const replaced = await customer('ผลถูกแทน');
    const replacedCheck = await check(replaced.id, CreditCheckStatus.REJECTED, daysAgo(5));
    await approval(replaced.id, replacedCheck.id, approver.id, daysAgo(4), { supersededAt: daysAgo(3) });

    const lost = await customer('ผ่านแล้วหลุด');
    const lostCheck = await check(lost.id, CreditCheckStatus.APPROVED, daysAgo(5));
    await approval(lost.id, lostCheck.id, approver.id, daysAgo(4));
    await markLost(lost.id);

    const removed = await customer('ลูกค้าถูกลบ', { deletedAt: NOW });
    const removedCheck = await check(removed.id, CreditCheckStatus.APPROVED, daysAgo(5));
    await approval(removed.id, removedCheck.id, approver.id, daysAgo(4));

    // ผลอนุมัติอยู่บนใบเก่า แต่มีใบ FULL ใหม่กว่าที่ AI ให้ผ่าน — สร้างสัญญาจะได้ 409 (validateCurrentApproval)
    // ใบใหม่ไปขึ้นคิวหน้า "ตรวจเครดิต" แทน
    const reChecked = await customer('ตรวจซ้ำหลังอนุมัติ');
    const reCheckedOld = await check(reChecked.id, CreditCheckStatus.APPROVED, daysAgo(7));
    await approval(reChecked.id, reCheckedOld.id, approver.id, daysAgo(6));
    await check(reChecked.id, CreditCheckStatus.APPROVED, daysAgo(2));

    // ใบเบื้องต้นที่มาทีหลังไม่ทำให้ใบ FULL หลุดจากการเป็นใบล่าสุด
    const preAfter = await customer('มีใบเบื้องต้นตามมา');
    const preAfterCheck = await check(preAfter.id, CreditCheckStatus.APPROVED, daysAgo(8));
    const preAfterApproval = await approval(preAfter.id, preAfterCheck.id, approver.id, daysAgo(7));
    await check(preAfter.id, CreditCheckStatus.APPROVED, daysAgo(1), CreditCheckType.PRE);

    const out = mine(await loadApprovedCreditFollowUps(prisma, WINDOW));

    // เรียงเก่าก่อน
    expect(out).toEqual([
      {
        approvalId: preAfterApproval.id,
        customerId: preAfter.id,
        customerName: preAfter.name,
        approvedAt: preAfterApproval.createdAt,
        approverId: approver.id,
      },
      {
        approvalId: byGoneApproval.id,
        customerId: byGone.id,
        customerName: byGone.name,
        approvedAt: byGoneApproval.createdAt,
        approverId: null,
      },
      {
        approvalId: waitingApproval.id,
        customerId: waiting.id,
        customerName: waiting.name,
        approvedAt: waitingApproval.createdAt,
        approverId: approver.id,
      },
    ]);
  });
});

describe('loadRoomAssignees', () => {
  it('เลือกผู้ดูแลจากห้องที่มีข้อความล่าสุด และข้ามผู้ดูแลที่ปิดใช้งาน', async () => {
    const active = await user('active');
    const older = await user('older');
    const disabled = await user('disabled', false);

    const twoRooms = await customer('สองห้อง');
    const onlyDisabled = await customer('ผู้ดูแลปิดใช้งาน');
    const noRoom = await customer('ไม่มีห้อง');

    const rooms = await Promise.all([
      prisma.chatRoom.create({
        data: { customerId: twoRooms.id, channel: 'FACEBOOK', assignedToId: older.id, lastMessageAt: daysAgo(5) },
      }),
      prisma.chatRoom.create({
        data: { customerId: twoRooms.id, channel: 'FACEBOOK', assignedToId: active.id, lastMessageAt: daysAgo(1) },
      }),
      prisma.chatRoom.create({
        data: { customerId: onlyDisabled.id, channel: 'FACEBOOK', assignedToId: disabled.id, lastMessageAt: daysAgo(1) },
      }),
    ]);
    roomIds.push(...rooms.map((room) => room.id));

    const out = await loadRoomAssignees(prisma, [twoRooms.id, onlyDisabled.id, noRoom.id]);

    expect(out.get(twoRooms.id)).toBe(active.id);
    expect(out.has(onlyDisabled.id)).toBe(false);
    expect(out.has(noRoom.id)).toBe(false);
  });

  it('รายการว่างไม่ยิงคำสั่งและคืนแผนที่ว่าง', async () => {
    expect((await loadRoomAssignees(prisma, [])).size).toBe(0);
  });
});
