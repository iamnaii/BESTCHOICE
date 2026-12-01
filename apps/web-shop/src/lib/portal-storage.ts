import type { ShopPayPurpose } from '@/types/shop-account';

/**
 * CRM ก้อน 3 — storage ของหน้าสัญญา: **ไม่มีชื่อ เบอร์ หรือยอดเงิน** (ตัวตนอยู่ที่ cookie HttpOnly เท่านั้น)
 * ทุกการอ่าน/เขียนห่อ try/catch — โหมดส่วนตัวของ Safari โยน error
 */
const VERIFIED_KEY = 'bc.portal.verified';
const PENDING_PAY_KEY = 'bc.portal.pendingPay';
const RETURN_REF_KEY = 'bc.portal.returnRef';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

/** เครื่องนี้เคยยืนยันสำเร็จ — ใช้เลือกข้อความ "ยืนยันตัวตนอีกครั้ง" เมื่อได้ 401 (ไม่ใช่หลักฐานตัวตน) */
export function markPortalVerified(): void {
  safe(() => localStorage.setItem(VERIFIED_KEY, '1'), undefined);
}

export function clearPortalVerified(): void {
  safe(() => localStorage.removeItem(VERIFIED_KEY), undefined);
}

export function hadPortalSession(): boolean {
  return safe(() => localStorage.getItem(VERIFIED_KEY) === '1', false);
}

export function isTrackingId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** การชำระที่เปิดหน้า PaySolutions ไปแล้วในแท็บนี้ — ใช้แสดงผลหลังกลับมา */
export interface PendingPay {
  trackingId: string;
  purpose: ShopPayPurpose;
  contractId: string;
  /** งวดที่ชำระ (ค่างวด) · null = ปิดยอด */
  installmentNo: number | null;
}

export function savePendingPay(pending: PendingPay): void {
  safe(() => sessionStorage.setItem(PENDING_PAY_KEY, JSON.stringify(pending)), undefined);
}

export function readPendingPay(): PendingPay | null {
  const raw = safe(() => sessionStorage.getItem(PENDING_PAY_KEY), null);
  if (!raw) return null;
  const value = safe<unknown>(() => JSON.parse(raw), null);
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!isTrackingId(v.trackingId)) return null;
  if (v.purpose !== 'INSTALLMENT' && v.purpose !== 'PAYOFF') return null;
  if (typeof v.contractId !== 'string') return null;
  const installmentNo = typeof v.installmentNo === 'number' ? v.installmentNo : null;
  return { trackingId: v.trackingId, purpose: v.purpose, contractId: v.contractId, installmentNo };
}

export function clearPendingPay(): void {
  safe(() => sessionStorage.removeItem(PENDING_PAY_KEY), undefined);
}

/** `?ref=` ที่กลับจาก PaySolutions ขณะ session หลุด — เก็บไว้แสดงผลหลังยืนยันตัวตนใหม่ */
export function stashReturnRef(ref: string): void {
  if (!isTrackingId(ref)) return;
  safe(() => sessionStorage.setItem(RETURN_REF_KEY, ref), undefined);
}

export function takeReturnRef(): string | null {
  const ref = safe(() => sessionStorage.getItem(RETURN_REF_KEY), null);
  safe(() => sessionStorage.removeItem(RETURN_REF_KEY), undefined);
  return isTrackingId(ref) ? ref : null;
}

/** ออกจากระบบ — ล้างทุกอย่างของหน้าสัญญาบนเครื่องนี้ */
export function clearPortalStorage(): void {
  clearPortalVerified();
  clearPendingPay();
  safe(() => sessionStorage.removeItem(RETURN_REF_KEY), undefined);
}
