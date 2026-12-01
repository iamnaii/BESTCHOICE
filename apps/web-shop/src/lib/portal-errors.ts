import { isAxiosError } from 'axios';

/** ข้อความกลางเมื่อ server ไม่ส่งข้อความ (ใหม่ — หัวข้อท้ายแผน) */
export const GENERIC_ERROR_MESSAGE = 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง';
export const NETWORK_ERROR_MESSAGE = 'เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง';
/** throttle ของ Nest ตอบอังกฤษ — ไม่แสดงกับลูกค้า */
export const THROTTLED_MESSAGE = 'ลองถี่เกินไป รอสักครู่แล้วลองใหม่';

export const SHOP_OTP_BUDGET_EXHAUSTED_CODE = 'SHOP_OTP_BUDGET_EXHAUSTED';
/** คำขึ้นต้นของข้อความเพดาน QR ต่อสัญญา (`PAYMENT_LINK_DAILY_LIMIT_MESSAGE` ของ API) */
export const PAY_LIMIT_PREFIX = 'สร้างลิงก์ชำระเงินได้สูงสุด';

interface ErrorBody {
  message?: unknown;
  code?: unknown;
}

function errorBody(err: unknown): ErrorBody | null {
  if (!isAxiosError(err)) return null;
  const data: unknown = err.response?.data;
  return data && typeof data === 'object' ? (data as ErrorBody) : null;
}

export function httpStatus(err: unknown): number | null {
  return isAxiosError(err) ? (err.response?.status ?? null) : null;
}

export function isUnauthorized(err: unknown): boolean {
  return httpStatus(err) === 401;
}

export function serverCode(err: unknown): string | null {
  const code = errorBody(err)?.code;
  return typeof code === 'string' ? code : null;
}

/** มีอักษรไทย — ข้อความของ guard (Nest · กันบอท · CSRF) เป็นอังกฤษ เช่น "Forbidden" ไม่แสดงกับลูกค้า (review m2) */
const THAI_TEXT_RE = /[\u0E00-\u0E7F]/;

/**
 * ข้อความของ server ตามตัวอักษร (string หรือข้อแรกของ array) · ไม่มี = ข้อความกลางตามประเภท
 * 403 (กันบอท `ShopBotDefenseGuard` / `CsrfGuard` — ลูกค้าแก้เองไม่ได้) และข้อความที่ไม่มีอักษรไทย = ข้อความกลาง (review m2)
 */
export function serverMessage(err: unknown): string {
  if (isAxiosError(err) && !err.response) return NETWORK_ERROR_MESSAGE;
  const status = httpStatus(err);
  if (status === 429 && !serverCode(err)) return THROTTLED_MESSAGE;
  if (status === 403) return GENERIC_ERROR_MESSAGE;
  const raw = errorBody(err)?.message;
  const text = Array.isArray(raw) ? raw.find((m): m is string => typeof m === 'string') : raw;
  return typeof text === 'string' && THAI_TEXT_RE.test(text) ? text.trim() : GENERIC_ERROR_MESSAGE;
}

export type OtpError =
  | { kind: 'budget'; message: string }
  | { kind: 'cooldown'; message: string; waitSeconds: number }
  | { kind: 'locked'; message: string; waitSeconds: number }
  | { kind: 'wrong'; message: string; remaining: number }
  | { kind: 'restart'; message: string }
  | { kind: 'message'; message: string };

// ข้อความเดิมของ VerificationService (LINE ไม่เปลี่ยนข้อความ — แผน ข-1 Global Constraints)
const COOLDOWN_RE = /^รบกวนรอ (\d+) วินาทีก่อนขอ OTP ใหม่$/;
const LOCKED_RE = /ขอรหัสใหม่ได้ในอีก (\d+) นาที$/;
const WRONG_RE = /^OTP ไม่ถูกต้อง \(เหลือ (\d+) ครั้ง\)$/;
const RESTART_MESSAGES: ReadonlySet<string> = new Set([
  'OTP หมดอายุ กรุณาขอใหม่',
  'กรุณาขอ OTP ใหม่',
]);

export function classifyOtpError(err: unknown): OtpError {
  const message = serverMessage(err);
  if (serverCode(err) === SHOP_OTP_BUDGET_EXHAUSTED_CODE) return { kind: 'budget', message };
  const cooldown = COOLDOWN_RE.exec(message);
  if (cooldown) return { kind: 'cooldown', message, waitSeconds: Number(cooldown[1]) };
  const locked = LOCKED_RE.exec(message);
  if (locked) return { kind: 'locked', message, waitSeconds: Number(locked[1]) * 60 };
  const wrong = WRONG_RE.exec(message);
  if (wrong) return { kind: 'wrong', message, remaining: Number(wrong[1]) };
  if (RESTART_MESSAGES.has(message)) return { kind: 'restart', message };
  return { kind: 'message', message };
}

export type PayError = { kind: 'limit'; message: string } | { kind: 'message'; message: string };

export function classifyPayError(err: unknown): PayError {
  const message = serverMessage(err);
  return httpStatus(err) === 400 && message.startsWith(PAY_LIMIT_PREFIX)
    ? { kind: 'limit', message }
    : { kind: 'message', message };
}
