import { api } from '@/lib/api';
import { isUnauthorized } from '@/lib/portal-errors';
import { PORTAL_API_PREFIX } from '@/lib/portal-paths';

/**
 * CRM ก้อน 3 — ทาง HTTP เดียวของหน้า "สัญญาของฉัน" (`/api/shop/account/*` · cookie `__session`)
 * `api` ของหน้าร้านส่ง cookie + `X-Requested-With` อยู่แล้ว และไม่แนบ token LINE ให้ prefix นี้ (Task 3)
 * 401 = session หมด/ถูกยกเลิก → ตัวจัดการที่ `PortalGate` ลงทะเบียน (พากลับหน้ายืนยัน) — ไม่แตะล็อกอิน LINE
 */
let sessionExpiredHandler: (() => void) | null = null;

export function setPortalSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export function portalUrl(path: string): string {
  return `${PORTAL_API_PREFIX}/${path.replace(/^\/+/, '')}`;
}

interface PortalRequestOptions {
  /** ไม่เรียกตัวจัดการ session หมดเมื่อได้ 401 (คำขอที่ 401 เป็นคำตอบปกติ: session · otp · logout) */
  quiet401?: boolean;
}

async function call<T>(send: () => Promise<{ data: T }>, opts: PortalRequestOptions): Promise<T> {
  try {
    const res = await send();
    return res.data;
  } catch (err) {
    if (!opts.quiet401 && isUnauthorized(err)) sessionExpiredHandler?.();
    throw err;
  }
}

export const portalApi = {
  get<T>(path: string, opts: PortalRequestOptions = {}): Promise<T> {
    return call(() => api.get<T>(portalUrl(path)), opts);
  },
  post<T>(path: string, body: unknown = {}, opts: PortalRequestOptions = {}): Promise<T> {
    return call(() => api.post<T>(portalUrl(path), body), opts);
  },
};

/** test seam — ไปหน้าชำระของ PaySolutions (ออกจากเว็บเรา) */
export const portalRuntime = {
  assign(url: string): void {
    window.location.assign(url);
  },
};
