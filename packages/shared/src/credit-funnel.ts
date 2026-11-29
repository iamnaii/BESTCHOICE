import type { ProspectSource } from './customer-sort';

/** ช่วงเวลาของตาราง "อัตราผ่านแต่ละช่วง" (หน้า "ลูกค้า" แท็บผู้สนใจ — CRM ก้อน 1B-2) */
export const CREDIT_FUNNEL_PERIODS = ['30d', '90d', 'year'] as const;
export type CreditFunnelPeriod = (typeof CREDIT_FUNNEL_PERIODS)[number];
export const CREDIT_FUNNEL_DEFAULT_PERIOD: CreditFunnelPeriod = '30d';

/** ตัวเลขของหนึ่งแถว — วันเฉลี่ยปัดทศนิยม 1 ตำแหน่ง · null = ยังไม่มีคนในช่วงนั้น */
export interface CreditFunnelCounts {
  /** ลูกค้าที่ใบตรวจเครดิต FULL ใบแรกอยู่ในช่วงที่เลือก */
  checked: number;
  /** ในกลุ่มนั้น มีผลยืนยันยอดผ่อน (CreditApproval) หลังเช็คครั้งแรก */
  approved: number;
  /** ในกลุ่มที่ผ่าน มีสัญญาที่ไม่ใช่ร่าง/ยกเลิก หลังวันยืนยันยอดผ่อน */
  contracted: number;
  avgDaysCheckToApproved: number | null;
  avgDaysApprovedToContract: number | null;
  avgDaysCheckToContract: number | null;
}

export interface CreditFunnelSourceRow extends CreditFunnelCounts {
  source: ProspectSource;
}

export interface CreditFunnelResponse {
  period: CreditFunnelPeriod;
  /** ISO — 00:00 น. เวลาไทยของวันแรกในช่วง */
  since: string;
  /** ISO — เวลาที่คำนวณ */
  asOf: string;
  total: CreditFunnelCounts;
  /** เรียงตาม checked มากไปน้อย · เฉพาะที่มาที่มีคน */
  bySource: CreditFunnelSourceRow[];
}
