import { CreditCheckType, PrismaClient } from '@prisma/client';

/**
 * ใบตรวจเครดิต FULL ใบล่าสุดของลูกค้าแต่ละคน — นิยามเดียวกับ `readContext` (ยืนยันยอดผ่อน)
 * และ `validateCurrentApproval` (สร้างสัญญา) ใน `credit-approval.ts`: ใบ FULL ทุกสถานะที่ไม่ถูกลบ
 * เรียง createdAt แล้ว id จากใหม่ไปเก่า ใบแรกของลูกค้าคือใบล่าสุด
 * ผลอนุมัติ/การยืนยันบนใบที่ไม่ใช่ใบล่าสุดใช้ไม่ได้ (409)
 *
 * แยกไฟล์ไม่ import อะไรของโมดูลอื่น — ใช้ร่วมกับคิวหน้า "ตรวจเครดิต" (`credit-queue.ts`)
 * และงานติดตามของหน้า "ลูกค้า" (`customers/crm-followup/crm-followup.loader.ts`) โดยไม่ import วนกัน
 */
export type LatestFullCheckDb = Pick<PrismaClient, 'creditCheck'>;

export async function loadLatestFullCheckIds(
  db: LatestFullCheckDb,
  customerIds: readonly string[],
): Promise<Set<string>> {
  if (!customerIds.length) return new Set();
  const latest = await db.creditCheck.findMany({
    where: {
      customerId: { in: [...new Set(customerIds)] },
      checkType: CreditCheckType.FULL,
      deletedAt: null,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    distinct: ['customerId'],
    select: { id: true },
  });
  return new Set(latest.map((row) => row.id));
}
