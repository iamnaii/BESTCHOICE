import { bangkokDateString } from '../../../utils/date.util';

/**
 * งานติดตามลูกค้าที่เครดิตผ่านแล้วยังไม่ทำสัญญา (สเปก 2026-11-28-customer-crm-design ก้อน 1)
 * ไฟล์นี้เป็นฟังก์ชันบริสุทธิ์ทั้งหมด — ไม่แตะฐานข้อมูล
 *
 * "เครดิตผ่าน" ที่นี่ = มี CreditApproval (ผู้จัดการยืนยันยอดผ่อนแล้ว) ไม่ใช่ CreditCheck.status = APPROVED
 * ซึ่ง AI ตั้งเองได้โดยยังทำสัญญาไม่ได้ — กลุ่มนั้นเป็นงานของคิวหน้า /credit-checks
 *
 * PDPA: ข้อความงานมีได้แค่ชื่อลูกค้า ห้ามมีเบอร์โทร เลขบัตร คะแนนเครดิต หรือยอดอนุมัติ
 */

export const CRM_FOLLOWUP_TAG = 'crm-followup';
const APPROVED_TAG = `${CRM_FOLLOWUP_TAG}:credit-approved`;

/** SystemConfig — ไม่มีแถว = เปิด */
export const CRM_FOLLOWUP_ENABLED_KEY = 'crm_followup_enabled';
export const CRM_CREDIT_APPROVED_DAYS_KEY = 'crm_credit_approved_followup_days';
export const CRM_FOLLOWUP_MAX_AGE_DAYS_KEY = 'crm_followup_max_age_days';

/** คำตัดสินเจ้าของ 2026-11-28 ข้อ 8 */
export const CRM_CREDIT_APPROVED_DAYS_DEFAULT = 3;
/** การอนุมัติที่เก่ากว่านี้ไม่ได้งาน — กันรอบแรกสร้างงานจากของค้างเก่าทั้งกอง (คำตัดสินเจ้าของ 2026-11-28) */
export const CRM_FOLLOWUP_MAX_AGE_DAYS_DEFAULT = 14;
export const CRM_FOLLOWUP_MIN_DAYS = 1;
export const CRM_FOLLOWUP_MAX_DAYS = 60;
export const CRM_FOLLOWUP_MAX_AGE_LIMIT = 365;

const DAY_MS = 86_400_000;

export interface ApprovedFollowUp {
  approvalId: string;
  customerId: string;
  customerName: string;
  approvedAt: Date;
  /** ผู้ที่กดอนุมัติยอดผ่อน — null เมื่อบัญชีนั้นปิดใช้งานหรือถูกลบแล้ว */
  approverId: string | null;
}

export interface FollowUpTodoData {
  requestKey: string;
  title: string;
  description: string;
  priority: 'MEDIUM';
  tags: string[];
  dueDate: Date;
}

export interface FollowUpWindow {
  /** การอนุมัติที่เก่ากว่านี้ไม่ได้งาน */
  oldest: Date;
  /** การอนุมัติที่ `createdAt <= cutoff` ถือว่าค้างเกินเกณฑ์ */
  cutoff: Date;
}

/** นับเป็นช่วง 24 ชั่วโมงเต็ม ไม่ใช่วันปฏิทิน */
export function followUpWindow(now: Date, thresholdDays: number, maxAgeDays: number): FollowUpWindow {
  return {
    oldest: new Date(now.getTime() - maxAgeDays * DAY_MS),
    cutoff: new Date(now.getTime() - thresholdDays * DAY_MS),
  };
}

export function waitedDays(since: Date, now: Date): number {
  return Math.floor((now.getTime() - since.getTime()) / DAY_MS);
}

/** ผูกกับการอนุมัติ ⇒ หนึ่งงานต่อการอนุมัติหนึ่งครั้ง ปิดงานแล้วไม่ถูกสร้างซ้ำ */
export function followUpRequestKey(approvalId: string): string {
  return `${APPROVED_TAG}:${approvalId}`;
}

export function buildFollowUpTodo(candidate: ApprovedFollowUp, now: Date): FollowUpTodoData {
  const days = waitedDays(candidate.approvedAt, now);
  return {
    requestKey: followUpRequestKey(candidate.approvalId),
    title: `เครดิตผ่านแล้วยังไม่ทำสัญญา — ${candidate.customerName} ผ่านมา ${days} วัน`,
    description: [
      `อนุมัติยอดผ่อนเมื่อ ${bangkokDateString(candidate.approvedAt)} ลูกค้ายังไม่มีสัญญา`,
      `ติดต่อลูกค้าเพื่อนัดทำสัญญา แล้วสร้างสัญญาที่ /contracts/create?customerId=${candidate.customerId}`,
      `หน้าลูกค้า: /customers/${candidate.customerId}`,
      'ถ้าลูกค้าไม่ต่อแล้ว กด "ติดป้ายหลุด" ที่หน้าลูกค้า',
      `ข้อมูล ณ ${bangkokDateString(now)} (เวลาไทย)`,
    ].join('\n'),
    priority: 'MEDIUM',
    tags: [CRM_FOLLOWUP_TAG, APPROVED_TAG],
    // ต้องตั้งเสมอ — งานที่ไม่มี dueDate ไม่ขึ้นในมุมมอง "วันนี้" ของเมนูงาน และเรียงท้ายงานที่มีกำหนด
    dueDate: now,
  };
}
