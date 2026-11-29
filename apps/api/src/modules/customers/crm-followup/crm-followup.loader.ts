import { Prisma, PrismaClient } from '@prisma/client';
import { loadLatestFullCheckIds } from '../../credit-check/services/latest-full-check';
import type { ApprovedFollowUp, FollowUpWindow } from './crm-followup.rules';

/**
 * ตัวอ่านของงานติดตามลูกค้าที่เครดิตผ่านแล้วยังไม่ทำสัญญา — อ่านสดจากตารางต้นทางเสมอ
 * (แคชขั้น customer_journey_states คำนวณคืนละครั้ง ใช้ที่นี่แค่ธง "หลุด" ซึ่งถูกคำนวณทันทีตอนพนักงานกด)
 */
export type FollowUpDb = Pick<PrismaClient, 'creditApproval' | 'chatRoom' | 'creditCheck'>;

/**
 * ลูกค้าที่ยังไม่ถูกลบ และไม่ติดป้าย "หลุด"
 * ใช้ร่วมกับคิวหน้า "ตรวจเครดิต" (`credit-check/services/credit-queue.ts`) — ติดป้ายหลุดแล้วหายจากทั้งสองที่
 */
export const FOLLOWABLE_CUSTOMER: Prisma.CustomerWhereInput = {
  deletedAt: null,
  OR: [{ journeyState: { is: null } }, { journeyState: { is: { lostAt: null } } }],
};

/**
 * การอนุมัติยอดผ่อนที่ยังไม่ถูกใช้กับสัญญา อายุอยู่ในช่วง `window` เรียงเก่าก่อน
 * เฉพาะการอนุมัติบนใบ FULL ใบล่าสุดของลูกค้า — สร้างสัญญารับเฉพาะใบล่าสุด (`validateCurrentApproval`)
 * ลูกค้าที่มีใบใหม่กว่าหลังอนุมัติต้องให้ผู้จัดการยืนยันยอดผ่อนใหม่ (คิวหน้า "ตรวจเครดิต") ไม่ใช่นัดทำสัญญา
 */
export async function loadApprovedCreditFollowUps(
  db: FollowUpDb,
  window: FollowUpWindow,
): Promise<ApprovedFollowUp[]> {
  const rows = await db.creditApproval.findMany({
    where: {
      deletedAt: null,
      supersededAt: null,
      usedByContractId: null,
      createdAt: { gte: window.oldest, lte: window.cutoff },
      customer: FOLLOWABLE_CUSTOMER,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      customerId: true,
      creditCheckId: true,
      createdAt: true,
      customer: { select: { name: true } },
      approvedBy: { select: { id: true, isActive: true, deletedAt: true } },
    },
  });
  if (!rows.length) return [];
  const latestIds = await loadLatestFullCheckIds(
    db,
    rows.map((row) => row.customerId),
  );
  return rows.filter((row) => latestIds.has(row.creditCheckId)).map((row) => ({
    approvalId: row.id,
    customerId: row.customerId,
    customerName: row.customer.name,
    approvedAt: row.createdAt,
    approverId: row.approvedBy.isActive && !row.approvedBy.deletedAt ? row.approvedBy.id : null,
  }));
}

/** ผู้ดูแลของลูกค้า = ผู้ดูแลห้องแชทที่มีข้อความล่าสุด (ผู้ดูแลอยู่บนห้อง ไม่ได้อยู่บนตารางลูกค้า) */
export async function loadRoomAssignees(
  db: FollowUpDb,
  customerIds: string[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!customerIds.length) return result;
  const rooms = await db.chatRoom.findMany({
    where: {
      customerId: { in: customerIds },
      deletedAt: null,
      assignedTo: { isActive: true, deletedAt: null },
    },
    orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
    select: { customerId: true, assignedToId: true },
  });
  for (const room of rooms) {
    if (room.customerId && room.assignedToId && !result.has(room.customerId)) {
      result.set(room.customerId, room.assignedToId);
    }
  }
  return result;
}
