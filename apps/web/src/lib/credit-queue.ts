/**
 * คิวหน้า "ตรวจเครดิต" (สเปก 2026-11-28-customer-crm-design ก้อน 1C)
 * นิยามคิวอยู่ฝั่ง API (`credit-check/services/credit-queue.ts`) — ไฟล์นี้แค่นับวันและจัดตัวเลขบนการ์ด
 * เกณฑ์วันมาจาก `summary.overdueDays` ของ API เสมอ ห้ามตั้งเลขเอง
 */
export const NEEDS_DECISION = 'NEEDS_DECISION';

const DAY_MS = 86_400_000;

export function waitedDays(createdAt: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / DAY_MS));
}

export function waitLabel(days: number): string {
  return days === 0 ? 'วันนี้' : `${days} วัน`;
}

/** ขอบเดียวกับตัวนับ `overdueCount` ฝั่ง API (`createdAt <= now − days`) */
export function isOverdue(createdAt: string, now: Date, days: number): boolean {
  return now.getTime() - new Date(createdAt).getTime() >= days * DAY_MS;
}

/** ยังไม่มีผล — แสดงจำนวนวันที่รอ (รวมรอผลวิเคราะห์) */
export function isUndecided(row: { status: string; awaitingConfirm?: boolean }): boolean {
  return row.status === 'PENDING' || isInQueue(row);
}

/** ใบที่ผู้จัดการต้องตัดสิน — ชุดเดียวกับที่ตัวนับ `overdueCount` ฝั่ง API นับ จึงใช้ติดป้าย "เกิน N วัน" */
export function isInQueue(row: { status: string; awaitingConfirm?: boolean }): boolean {
  return row.status === 'MANUAL_REVIEW' || !!row.awaitingConfirm;
}

export interface QueueSummary {
  pendingCount: number;
  approvedCount: number;
  /** ไม่มี = API รุ่นก่อนคิวใหม่ */
  awaitingConfirmCount?: number;
}

/** "รอตรวจ" รวมกลุ่มรอยืนยันยอดผ่อน · "ผ่าน" นับเฉพาะใบที่ทำสัญญาได้ */
export function queueCards(summary: QueueSummary): { waiting: number; approved: number } {
  const awaiting = summary.awaitingConfirmCount ?? 0;
  // ไม่ติดลบ — สองตัวเลขมาจากคำค้นคนละครั้ง ใบที่เปลี่ยนสถานะระหว่างนั้นทำให้คลาดได้
  return {
    waiting: summary.pendingCount + awaiting,
    approved: Math.max(0, summary.approvedCount - awaiting),
  };
}
