import type { CustomerCreditStage } from '@installment/shared';
import { customerCreditStatusMap, type StatusConfig } from '@/lib/status-badges';
import type { ProspectRow } from '../types';

/**
 * คำบนการ์ดและดรอปดาวน์ของขั้นเครดิต — ช่องเครดิตในตาราง/ไฟล์ส่งออกใช้คำนี้เฉพาะ CHECKING
 * ส่วน APPROVED_WAITING ช่องเครดิตคงป้าย "ผ่านเต็ม" เดิม (ตาม mockup ของเจ้าของ)
 */
export const CREDIT_STAGE_LABELS: Record<CustomerCreditStage, string> = {
  CHECKING: 'กำลังเช็คเครดิต',
  APPROVED_WAITING: 'เครดิตผ่าน รอทำสัญญา',
};

/**
 * ช่องเครดิตผู้สนใจใช้ขั้นสดก่อน — `creditCheckStatus` บนตัวลูกค้าไม่ถูกเขียนจากผลวิเคราะห์ของ AI
 * ใช้ร่วมกันทั้งคอลัมน์ตาราง (`prospectColumns.tsx`) และไฟล์ส่งออก (`customersExport.ts`)
 */
export const PROSPECT_CREDIT_MAP: Record<string, StatusConfig> = {
  ...customerCreditStatusMap,
  CHECKING: { variant: 'warning', appearance: 'light', label: CREDIT_STAGE_LABELS.CHECKING },
};

export function prospectCreditStatus(
  row: Pick<ProspectRow, 'creditStage' | 'creditCheckStatus'>,
): string {
  if (row.creditStage === 'APPROVED_WAITING') return 'FULL_CHECK_PASSED';
  if (row.creditStage === 'CHECKING') return 'CHECKING';
  return row.creditCheckStatus;
}
