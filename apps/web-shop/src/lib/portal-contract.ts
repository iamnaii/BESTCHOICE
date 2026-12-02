import Decimal from 'decimal.js';
import {
  bkkDayIndex,
  type LiffContract,
  type LiffDeviceWarranty,
  type LiffHistoryPayment,
  type LiffPayment,
} from '@installment/shared';
import { portalCopy } from './portal-copy';
import { formatThaiDate } from './portal-format';

/** CRM ก้อน 3 — สูตรของหน้า "สัญญาของฉัน" (ไม่มี JSX · เทสได้ทุกตัว) */

/** สถานะที่ `POST /api/shop/account/pay` รับทั้งสองแบบ (นอกนี้ server ตอบ 400) */
export const PAYABLE_CONTRACT_STATUSES: ReadonlySet<string> = new Set([
  'ACTIVE',
  'OVERDUE',
  'DEFAULT',
]);

export function isPayableContract(c: Pick<LiffContract, 'status'>): boolean {
  return PAYABLE_CONTRACT_STATUSES.has(c.status);
}

const NAME_PREFIXES: ReadonlySet<string> = new Set([
  'นาย',
  'นาง',
  'นางสาว',
  'น.ส.',
  'ด.ช.',
  'ด.ญ.',
]);

export function firstName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const name = parts.find((p) => !NAME_PREFIXES.has(p));
  return name ?? fullName.trim();
}

/** สัญญาที่ยังผ่อนอยู่ก่อน · ไม่มี = สัญญาแรก */
export function pickInitialContractIndex(contracts: LiffContract[]): number {
  const index = contracts.findIndex(isPayableContract);
  return index >= 0 ? index : 0;
}

/** ค่างวด + ค่าปรับ − ชำระแล้ว — สูตร `calcOutstanding` ที่ `POST pay` ใช้เทียบ `expectedAmount` */
export function installmentDue(
  p: Pick<LiffPayment, 'amountDue' | 'lateFee' | 'amountPaid'>,
): number {
  return new Decimal(p.amountDue).plus(p.lateFee).minus(p.amountPaid).toDecimalPlaces(2).toNumber();
}

function byInstallmentNo(c: Pick<LiffContract, 'payments'>): LiffPayment[] {
  return [...c.payments].sort((a, b) => a.installmentNo - b.installmentNo);
}

/** งวดค้างเลขน้อยสุด — งวดเดียวกับที่ server เลือกตอนชำระค่างวด */
export function nextInstallment(c: Pick<LiffContract, 'payments'>): LiffPayment | null {
  return byInstallmentNo(c).find((p) => p.status !== 'PAID') ?? null;
}

export function canPayInstallment(c: LiffContract): boolean {
  const next = nextInstallment(c);
  return isPayableContract(c) && next !== null && installmentDue(next) > 0;
}

export function canPayoff(c: LiffContract): boolean {
  return isPayableContract(c) && nextInstallment(c) !== null;
}

/** จำนวนวันปฏิทินไทยจากวันนี้ถึงวันครบกำหนด (ติดลบ = เลยกำหนด) */
export function daysUntilDue(dueIso: string, now: Date = new Date()): number {
  return bkkDayIndex(now.toISOString(), new Date(dueIso));
}

export function daysUntilLabel(days: number): string {
  if (days > 0) return portalCopy.home.daysLeft(days);
  if (days === 0) return portalCopy.home.dueToday;
  return portalCopy.home.daysOverdue(-days);
}

/** ตาราง 4 แถว: 2 งวดก่อนงวดถัดไป + งวดถัดไป + งวดหลัง (mockup งวด 3–6) */
export function scheduleWindow(c: Pick<LiffContract, 'payments'>): LiffPayment[] {
  const rows = byInstallmentNo(c);
  const nextIndex = rows.findIndex((p) => p.status !== 'PAID');
  const anchor = nextIndex >= 0 ? nextIndex : rows.length;
  const start = Math.max(0, Math.min(anchor - 2, rows.length - 4));
  return rows.slice(start, start + 4);
}

export type StatusTone = 'primary' | 'warning' | 'success' | 'neutral';

export function contractStatus(status: string): { label: string; tone: StatusTone } {
  const labels = portalCopy.home.status;
  switch (status) {
    case 'ACTIVE':
      return { label: labels.ACTIVE, tone: 'primary' };
    case 'OVERDUE':
      return { label: labels.OVERDUE, tone: 'warning' };
    case 'DEFAULT':
      return { label: labels.DEFAULT, tone: 'warning' };
    case 'COMPLETED':
      return { label: labels.COMPLETED, tone: 'success' };
    case 'EARLY_PAYOFF':
      return { label: labels.EARLY_PAYOFF, tone: 'success' };
    default:
      return { label: labels.OTHER, tone: 'neutral' };
  }
}

export function paymentMethodLabel(method: string | null): string {
  return method ? (portalCopy.history.methods[method] ?? '') : '';
}

export function warrantyStatusLine(w: LiffDeviceWarranty): string {
  const line = portalCopy.devices.homeLine;
  if (w.status === 'IN_SHOP_WARRANTY' && w.shopWarrantyEndDate) {
    return line.IN_SHOP_WARRANTY(formatThaiDate(w.shopWarrantyEndDate));
  }
  if (w.status === 'IN_MANUFACTURER' && w.manufacturerWarrantyEndDate) {
    return line.IN_MANUFACTURER(formatThaiDate(w.manufacturerWarrantyEndDate));
  }
  return line.EXPIRED;
}

/** ข้อความแทนแถบเวลาประกันร้าน (แถบเป็นภาพ — ต้องมีข้อความคู่) · ไม่มีสิทธิ์เปลี่ยน = null */
export function warrantyTimelineAria(w: LiffDeviceWarranty): string | null {
  if (w.status !== 'IN_SHOP_WARRANTY' || !w.exchangeUntil) return null;
  return portalCopy.devices.timelineAria(formatThaiDate(w.exchangeUntil));
}

/** "ชำระแล้ว x จาก y งวด · รวม z บาท" — รวมจากแถวที่ชำระแล้วของสัญญานั้น (รวมค่าปรับ) */
export function historySummary(
  rows: LiffHistoryPayment[],
  contract?: Pick<LiffContract, 'paidInstallments' | 'totalMonths'>,
): { paid: number; total: number | null; sum: number } {
  const sum = rows
    .reduce((acc, r) => acc.plus(r.amountPaid), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();
  const paid = contract?.paidInstallments ?? new Set(rows.map((r) => r.installmentNo)).size;
  return { paid, total: contract?.totalMonths ?? null, sum };
}
