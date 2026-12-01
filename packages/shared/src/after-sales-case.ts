/**
 * เคสหลังการขายที่ลูกค้าเห็น — รูปคำตอบของ `GET /line-oa/liff/my-after-sales-cases` และ
 * `GET /api/shop/account/after-sales-cases` (ตัวสร้างเดียวกันฝั่ง API `liff-after-sales.service.ts`)
 */
export interface LiffAfterSalesStep {
  title: string;
  state: 'done' | 'now' | 'idle';
  hint: string | null;
}

export interface LiffAfterSalesCase {
  caseNumber: string;
  outcome: 'REPAIR' | 'SAME_MODEL_EXCHANGE' | 'PRICED_EXCHANGE' | 'CASH_SAME_MODEL_EXCHANGE' | null;
  stageLabel: string;
  deviceName: string;
  branchName: string;
  steps: LiffAfterSalesStep[];
  updatedAt: string;
  costLine: string;
}

export interface LiffAfterSalesResponse {
  linked: boolean;
  cases: LiffAfterSalesCase[];
}

/** warning = ร้านกำลังทำ · primary = รอลูกค้ามาสาขา · neutral = ปิดเคส / ยกเลิก / ป้ายที่ไม่รู้จัก */
export type AfterSalesStageTone = 'warning' | 'primary' | 'neutral';

const WARNING_STAGE_LABELS: ReadonlySet<string> = new Set([
  'กำลังซ่อม',
  'รอผู้จัดการยืนยัน',
  'รออนุมัติ',
  'รับเรื่องแล้ว',
]);
// 'รอทำสัญญาใหม่' = PRICED อนุมัติแล้ว ลูกค้าต้องมาสาขา (คู่กับ 'รอรับเครื่อง')
const PRIMARY_STAGE_LABELS: ReadonlySet<string> = new Set(['รอรับเครื่อง', 'รอทำสัญญาใหม่']);

export function afterSalesStageTone(label: string): AfterSalesStageTone {
  if (WARNING_STAGE_LABELS.has(label)) return 'warning';
  if (PRIMARY_STAGE_LABELS.has(label)) return 'primary';
  return 'neutral';
}

const OUTCOME_LABEL: Record<NonNullable<LiffAfterSalesCase['outcome']>, string> = {
  REPAIR: 'ส่งซ่อม',
  SAME_MODEL_EXCHANGE: 'เปลี่ยนเครื่อง',
  CASH_SAME_MODEL_EXCHANGE: 'เปลี่ยนเครื่อง',
  PRICED_EXCHANGE: 'เปลี่ยนรุ่น',
};

export function afterSalesOutcomeLabel(outcome: LiffAfterSalesCase['outcome']): string | null {
  return outcome ? OUTCOME_LABEL[outcome] : null;
}
