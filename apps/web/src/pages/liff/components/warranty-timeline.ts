import type { LiffDeviceWarranty } from '@installment/shared';

const bkkDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const bkkMidnight = (d: Date) => new Date(`${bkkDate.format(d)}T00:00:00+07:00`).getTime();

/** จำนวนวันปฏิทินไทยจาก `fromIso` ถึง `to` (ไม่ขึ้นกับ TZ ของเครื่องลูกค้า) */
export function bkkDayIndex(fromIso: string, to: Date): number {
  return Math.round((bkkMidnight(to) - bkkMidnight(new Date(fromIso))) / 86_400_000);
}

export interface WarrantyTimeline {
  /** ความกว้างของช่วงเปลี่ยนเครื่อง (% ของประกันร้าน) · 0 = เครื่องนี้ไม่มีสิทธิ์เปลี่ยน */
  exchangePct: number;
  /** ตำแหน่งขีด "วันนี้" */
  todayPct: number;
  exchangePassed: boolean;
}

const clamp = (v: number) => Math.min(100, Math.max(0, v));

/** แถบเวลาประกันร้าน (CRM ก้อน 2) — แสดงเฉพาะเครื่องที่ยังอยู่ในประกันร้าน */
export function warrantyTimeline(d: LiffDeviceWarranty, now: Date = new Date()): WarrantyTimeline | null {
  if (d.status !== 'IN_SHOP_WARRANTY' || !d.shopWarrantyStartDate || !d.shopWarrantyEndDate) return null;
  const total = bkkDayIndex(d.shopWarrantyStartDate, new Date(d.shopWarrantyEndDate));
  if (total <= 0) return null;
  const exchangeDays = d.exchangeUntil ? bkkDayIndex(d.shopWarrantyStartDate, new Date(d.exchangeUntil)) + 1 : 0;
  return {
    exchangePct: clamp((exchangeDays / total) * 100),
    todayPct: clamp((bkkDayIndex(d.shopWarrantyStartDate, now) / total) * 100),
    exchangePassed: !!d.exchangeUntil && d.exchangeDaysLeft === null,
  };
}
