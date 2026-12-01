import { formatNumber } from './format';

const TIME_ZONE = 'Asia/Bangkok';
const dateFormatter = new Intl.DateTimeFormat('th-TH', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "15 ธ.ค. 2569" — ปฏิทินไทยตามเวลาไทย ไม่ขึ้นกับภาษาของเครื่อง */
export function formatThaiDate(value: string | Date): string {
  return dateFormatter.format(typeof value === 'string' ? new Date(value) : value);
}

/** "1,515.83" — 2 ตำแหน่งเสมอ */
export function formatBaht(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** เบอร์ที่ลูกค้ากรอก → ตัวเลขล้วน · +66 / 66 นำหน้า → 0 */
export function normalizePhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('66') && (digits.length === 11 || digits.length === 10)) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

/** มือถือ 10 หลักขึ้นต้น 0 — ตรงกับที่ server รับ (`VerificationService.normalizePhone`) · เบอร์บ้านรับ SMS ไม่ได้ */
export function isValidPhoneInput(phone: string): boolean {
  return /^0\d{9}$/.test(phone);
}

export function formatThaiPhone(phone: string): string {
  const d = normalizePhoneInput(phone);
  if (/^0\d{9}$/.test(d)) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (/^0\d{8}$/.test(d)) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return phone;
}

/** "081-XXX-5678" (mockup Profile) · ไม่ใช่เบอร์ = คืนค่าเดิม (API ส่ง "-" เมื่อไม่มีเบอร์) */
export function maskThaiPhone(phone: string): string {
  const d = normalizePhoneInput(phone);
  if (!/^0\d{8,9}$/.test(d)) return phone;
  return `${d.slice(0, 3)}-XXX-${d.slice(-4)}`;
}

/** "0:42" · "3:12" */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
