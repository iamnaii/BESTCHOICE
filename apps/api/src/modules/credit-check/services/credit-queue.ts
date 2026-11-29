import { CreditCheckStatus, CreditCheckType, Prisma, PrismaClient } from '@prisma/client';
import { FOLLOWABLE_CUSTOMER } from '../../customers/crm-followup/crm-followup.loader';
import { loadLatestFullCheckIds } from './latest-full-check';

/**
 * คิวหน้า "ตรวจเครดิต" (สเปก 2026-11-28-customer-crm-design ก้อน 1C) — นิยามที่เดียว
 * ใช้ทั้งตัวกรอง `GET /credit-checks?status=NEEDS_DECISION` ป้ายต่อแถว และตัวนับบนการ์ด
 *
 * คิว = ใบที่ผู้จัดการต้องตัดสิน:
 * - `MANUAL_REVIEW` (AI ไม่ตัดสิน / ใบจากแชท) — เหมือนคิวเดิม
 * - "รอยืนยันยอดผ่อน": ใบ FULL **ใบล่าสุดของลูกค้า** สถานะผ่าน ไม่ผูกสัญญา ไม่มีผลอนุมัติที่ใช้ได้
 *   และลูกค้ายังติดตามได้ (ไม่ถูกลบ ไม่ติดป้ายหลุด) — ทำสัญญาไม่ได้จนกว่าผู้จัดการจะยืนยันยอดผ่อน
 *   เกิดได้สองทาง: AI ตั้งเป็นผ่านเองโดยไม่สร้าง CreditApproval (`credit-check-ai-analysis.service.ts`)
 *   · ผลอนุมัติถูกร่างสัญญาที่ลบแล้วใช้ไป (`contract-lifecycle.service.ts` softDelete ไม่คืนผลอนุมัติ)
 *
 * ต้องเป็นใบล่าสุด: ยืนยันยอดผ่อน (`readContext`) และสร้างสัญญา (`validateCurrentApproval`)
 * รับเฉพาะใบ FULL ใบล่าสุดของลูกค้า — ใบที่เก่ากว่ากดได้แค่ 409 จึงไม่ใช่งานของผู้จัดการ
 * เงื่อนไขนี้เทียบแถวกับแถวอื่นของลูกค้า เขียนใน `where` ของ Prisma ไม่ได้ จึงหาเป็นชุดเลขใบก่อน
 * แล้วใช้ชุดเดียวกันทั้งตัวกรอง ป้าย และตัวนับ (สามที่จึงนับตรงกันเสมอ)
 */
export const NEEDS_DECISION = 'NEEDS_DECISION';

/** คีย์เดียวกับเกณฑ์ "รอผลเครดิตเกิน 2 วัน" ของสเปก (คำตัดสินเจ้าของข้อ 8) */
export const CREDIT_QUEUE_OVERDUE_DAYS_KEY = 'crm_credit_pending_followup_days';
export const CREDIT_QUEUE_OVERDUE_DAYS_DEFAULT = 2;
export const CREDIT_QUEUE_OVERDUE_DAYS_MIN = 1;
export const CREDIT_QUEUE_OVERDUE_DAYS_MAX = 60;

const DAY_MS = 86_400_000;

export type CreditQueueDb = Pick<PrismaClient, 'creditCheck'>;

/** ผลอนุมัติที่ใช้กับสัญญาใหม่ได้ — ตรงกับเงื่อนไขของ `claimCreditApproval` */
export const USABLE_APPROVAL: Prisma.CreditApprovalWhereInput = {
  usedByContractId: null,
  supersededAt: null,
  deletedAt: null,
};

/** ผู้สมัครกลุ่มรอยืนยัน — ยังไม่ได้ตัดใบที่ไม่ใช่ใบล่าสุดของลูกค้า */
const AWAITING_CONFIRM_CANDIDATE: Prisma.CreditCheckWhereInput = {
  deletedAt: null,
  status: CreditCheckStatus.APPROVED,
  checkType: CreditCheckType.FULL,
  contractId: null,
  // 🔴 ต้องเท่ากับ "รอยืนยัน" ของ classifyCreditStage (customers/services/customer-credit-stage.ts)
  approvals: { none: USABLE_APPROVAL },
  customer: FOLLOWABLE_CUSTOMER,
};

/**
 * เลขใบของกลุ่ม "รอยืนยันยอดผ่อน" ทั้งระบบ (ยังไม่กรองสิทธิ์ — ผู้เรียก AND กับตัวกรองสิทธิ์เอง)
 * ใบล่าสุดหาแบบเดียวกับ `readContext`: ใบ FULL ทุกสถานะที่ไม่ถูกลบ เรียง createdAt แล้ว id จากใหม่ไปเก่า
 */
export async function loadAwaitingConfirmIds(db: CreditQueueDb): Promise<string[]> {
  const candidates = await db.creditCheck.findMany({
    where: AWAITING_CONFIRM_CANDIDATE,
    select: { id: true, customerId: true },
  });
  if (!candidates.length) return [];
  const latestIds = await loadLatestFullCheckIds(
    db,
    candidates.map((candidate) => candidate.customerId),
  );
  return candidates.filter((candidate) => latestIds.has(candidate.id)).map((candidate) => candidate.id);
}

/**
 * เช็คสถานะผ่านและไม่ผูกสัญญาซ้ำ — ชุดเลขโหลดก่อนคำค้นอื่น ใบที่ถูกตัดสิน/ผูกสัญญาระหว่างนั้นต้องไม่ถูกนับ
 * (ไม่งั้นการ์ด "ผ่าน" = ผ่านทั้งหมด − รอยืนยัน อาจติดลบ)
 */
export function awaitingConfirmWhere(ids: readonly string[]): Prisma.CreditCheckWhereInput {
  return { id: { in: [...ids] }, status: CreditCheckStatus.APPROVED, contractId: null };
}

export function needsDecisionWhere(ids: readonly string[]): Prisma.CreditCheckWhereInput {
  return { OR: [{ status: CreditCheckStatus.MANUAL_REVIEW }, awaitingConfirmWhere(ids)] };
}

/** นับเป็นช่วง 24 ชั่วโมงเต็มจาก `createdAt` เหมือนงานติดตาม 1A */
export function overdueCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}
