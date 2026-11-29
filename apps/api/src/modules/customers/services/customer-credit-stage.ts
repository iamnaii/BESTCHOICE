import { CreditCheckStatus, CreditCheckType, Prisma, PrismaClient } from '@prisma/client';
import type { CustomerCreditStage } from '@installment/shared';
import type { PartyQueryPlan } from '../../employee-access/access-party-query-plan';
import { USABLE_APPROVAL } from '../../credit-check/services/credit-queue';
import { loadLatestFullCheckIds } from '../../credit-check/services/latest-full-check';
import { FOLLOWABLE_CUSTOMER } from '../crm-followup/crm-followup.loader';

/**
 * ขั้นเครดิตของหน้า "ลูกค้า" แท็บผู้สนใจ (สเปก 2026-11-28-customer-crm-design ก้อน 1B) — นิยามที่เดียว
 * ใช้ทั้งการ์ด ตัวกรอง `?credit=` ช่องในแถว และการเรียง (สี่ที่จึงนับตรงกันเสมอ)
 *
 * คำนวณจากใบ FULL **ใบล่าสุด**ของลูกค้า (ตัวหาเดียวกับยืนยันยอดผ่อน/สร้างสัญญา — ใบเก่ากว่ากดได้แค่ 409)
 * เฉพาะลูกค้าที่ติดตามได้ (ไม่ถูกลบ ไม่ติดป้ายหลุด) — ชุดเดียวกับงานติดตาม 1A และคิว 1C
 *
 * ไม่ใช้ `Customer.creditCheckStatus`: คอลัมน์นั้นถูกเขียนเฉพาะตอนผู้จัดการแก้ผลด้วยมือ
 * (`credit-check-override.service.ts`) ผลวิเคราะห์ของ AI ไม่เขียน ⇒ การ์ดเดิมนับขาด
 */
export type CreditStageDb = Pick<PrismaClient, 'creditCheck'>;

export interface CreditStageEntry {
  stage: CustomerCreditStage;
  /** CHECKING = วันที่ส่งใบตรวจ · APPROVED_WAITING = วันที่ผู้จัดการยืนยันยอดผ่อน */
  since: Date;
}

/** ใบ FULL ที่ยังไม่จบ — ผู้สมัครก่อนตัดใบที่ไม่ใช่ใบล่าสุดของลูกค้า */
const OPEN_FULL_CHECK: Prisma.CreditCheckWhereInput = {
  deletedAt: null,
  checkType: CreditCheckType.FULL,
  customer: FOLLOWABLE_CUSTOMER,
  OR: [
    { status: { in: [CreditCheckStatus.PENDING, CreditCheckStatus.MANUAL_REVIEW] } },
    { status: CreditCheckStatus.APPROVED, contractId: null },
  ],
};

/**
 * ผู้เรียกส่งเฉพาะใบที่ยังไม่จบ (`OPEN_FULL_CHECK`) ⇒ ทุกใบมีขั้นเสมอ
 * 🔴 "รอยืนยัน" ต้องเท่ากับ AWAITING_CONFIRM_CANDIDATE ของ credit-check/services/credit-queue.ts
 */
export function classifyCreditStage(
  check: { status: CreditCheckStatus; createdAt: Date },
  approvedAt: Date | null,
): CreditStageEntry {
  if (check.status === CreditCheckStatus.APPROVED && approvedAt) {
    return { stage: 'APPROVED_WAITING', since: approvedAt };
  }
  return { stage: 'CHECKING', since: check.createdAt };
}

/**
 * ขั้นเครดิต (ยังไม่กรองสิทธิ์) — key = customerId · ลูกค้าที่ไม่อยู่ในแผนที่ = ไม่มีขั้น
 * ผู้เรียกส่ง `customerWhere` = ตัวกรองของคำขอนั้นเอง เพื่ออ่านเฉพาะคนที่คำขอนี้แสดงได้ (ไม่อ่านทั้งระบบ)
 */
export async function loadCreditStages(
  db: CreditStageDb,
  customerWhere?: Prisma.CustomerWhereInput,
): Promise<Map<string, CreditStageEntry>> {
  const candidates = await db.creditCheck.findMany({
    where: customerWhere
      ? { ...OPEN_FULL_CHECK, customer: { AND: [FOLLOWABLE_CUSTOMER, customerWhere] } }
      : OPEN_FULL_CHECK,
    select: {
      id: true,
      customerId: true,
      status: true,
      createdAt: true,
      approvals: {
        where: USABLE_APPROVAL,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { createdAt: true },
      },
    },
  });
  const stages = new Map<string, CreditStageEntry>();
  if (!candidates.length) return stages;
  const latestIds = await loadLatestFullCheckIds(
    db,
    candidates.map((row) => row.customerId),
  );
  for (const row of candidates) {
    if (!latestIds.has(row.id)) continue;
    stages.set(row.customerId, classifyCreditStage(row, row.approvals[0]?.createdAt ?? null));
  }
  return stages;
}

/**
 * ระบบสิทธิ์รายคน: ขั้นเครดิตเป็นข้อมูลเครดิต — เห็นเฉพาะลูกค้าในขอบเขตที่อ่านใบตรวจเครดิตได้ครบทุกใบ
 * (เกณฑ์เดียวกับ `creditCheckStatus` ใน `PartyQueryPlan.identity`) ไม่ครบ = ไม่มีขั้น ไม่ใช่ขั้นที่เดาจากใบบางส่วน
 */
export async function visibleCreditStages(
  plan: PartyQueryPlan,
  stages: Map<string, CreditStageEntry>,
): Promise<Map<string, CreditStageEntry>> {
  const visible = new Map<string, CreditStageEntry>();
  if (!stages.size || !plan.creditAuthorityComplete()) return visible;
  const ids = [...stages.keys()];
  // คนนอกขอบเขตต้องไม่ถูกถาม creditInfo — คนที่ไม่เคยเตรียมไว้ยิงคำค้นต่อคน
  const inScope = await plan.db.customer.findMany({
    where: { AND: [plan.customer, { id: { in: ids } }] },
    select: { id: true },
  });
  if (!inScope.length) return visible;
  const scopedIds = inScope.map((row) => row.id);
  await plan.prepareCredit({ id: { in: scopedIds } });
  for (const id of scopedIds) {
    if ((await plan.creditInfo(id)).availability === 'complete') visible.set(id, stages.get(id)!);
  }
  return visible;
}

export function customerIdsInStage(
  stages: ReadonlyMap<string, CreditStageEntry>,
  stage: CustomerCreditStage,
  sinceAtOrBefore?: Date,
): string[] {
  const ids: string[] = [];
  for (const [customerId, entry] of stages) {
    if (entry.stage === stage && (!sinceAtOrBefore || entry.since <= sinceAtOrBefore)) {
      ids.push(customerId);
    }
  }
  return ids;
}
