/**
 * ใบเสร็จรับเงินขายสด (ก้อน 4 · 2026-10-23) — ค่าคงที่ที่ API (PDF) และเว็บ (หน้าตั้งค่า) ต้องตรงกัน.
 */

/** คีย์ SystemConfig (snake_case ตาม SettingItemDto) — ข้อความเงื่อนไขประกันร้านท้ายใบเสร็จ แก้ได้ที่ ตั้งค่า › สินค้า & การขาย › ใบเสร็จขายสด */
export const RECEIPT_WARRANTY_TERMS_KEY = 'receipt_shop_warranty_terms';

/** เงื่อนไขมาตรฐานตามเจ้าของร้าน 2026-11-24; จำนวนวันจริงระบุแยกตามเครื่อง/ใบขาย */
export const DEFAULT_RECEIPT_WARRANTY_TERMS = [
  '1. ระยะเวลารับประกัน ตามระยะประกันร้านที่ระบุ นับแต่วันที่ซื้อ',
  '2. ความคุ้มครอง ความผิดปกติของตัวเครื่องที่มิได้เกิดจากการตกหล่นหรือถูกน้ำ ได้แก่ เปิดเครื่องไม่ติด ระบบสัมผัสหน้าจอทำงานผิดปกติ ชาร์จไฟไม่เข้า สัญญาณ ลำโพง ไมโครโฟน กล้อง และ Face ID/Touch ID',
  '3. แบตเตอรี่ อุปกรณ์เสริม และหน้าจอ รับประกัน 7 วัน เฉพาะความบกพร่องจากโรงงาน',
  '4. การเปลี่ยนเครื่อง เปลี่ยนเครื่องให้ภายใน 7 วันแรก เมื่อตรวจสอบยืนยันได้ว่าความผิดปกติเกิดจากตัวเครื่อง',
  '5. ข้อยกเว้นความคุ้มครอง หน้าจอหรือฝาหลังแตก เครื่องตกน้ำหรือมีความชื้น การงัดแงะหรือซ่อมเอง การรูท/เจลเบรก และการใช้งานผิดวิธี',
  '6. ระยะเวลาซ่อม 3–7 วันทำการ',
].join('\n');

/** เติมวันเฉพาะข้อความมาตรฐาน ไม่แก้เงื่อนไขที่เจ้าของปรับเอง */
export function formatDefaultWarrantyTerms(terms: string, days: number): string {
  if (terms !== DEFAULT_RECEIPT_WARRANTY_TERMS || !Number.isInteger(days) || days <= 0)
    return terms;
  return terms.replace('ตามระยะประกันร้านที่ระบุ', `${days} วัน`);
}

/** ข้อ 1 "ระยะเวลารับประกัน …" ต้องเป็นบรรทัดแรกของข้อความ — ข้อ 3 "รับประกัน 7 วัน" ไม่โดนแตะ */
const CLAUSE_ONE_DURATION = /^(\s*1\.\s*ระยะเวลารับประกัน\s*)(?:\d+\s*วัน|ตามระยะประกันร้านที่ระบุ)/;

/**
 * ข้อ 1 ของเงื่อนไขประกันใช้จำนวนวันประกันร้านของเครื่องเสมอ (คำตัดสินเจ้าของ 3 ธ.ค. 2569) —
 * ข้อความที่เก็บไว้กับเครื่องเขียนตัวเลขตายตัวตอนเพิ่มสินค้า ("30 วัน") แล้วภายหลังแก้วันประกันเป็น 60
 * ข้อความจึงค้าง 30 → ตอนแสดงผลแทนตัวเลขในข้อ 1 ด้วยวันประกันจริง · ข้อความที่ไม่ได้ขึ้นต้นด้วยข้อ 1
 * แบบมาตรฐาน หรือไม่รู้วัน/ไม่มีประกันร้าน (0) = คืนข้อความเดิม
 */
export function alignWarrantyTermsDays(terms: string, days: number | null | undefined): string {
  if (days == null || !Number.isInteger(days) || days <= 0) return terms;
  return terms.replace(CLAUSE_ONE_DURATION, `$1${days} วัน`);
}

/** Listing defaults are projected at read time; explicit per-device terms remain authoritative (ข้อ 1 ตามวันประกันของเครื่อง). */
export function resolveListingWarrantyTerms(
  terms: string | null | undefined,
  days: number | null | undefined,
  standardTerms = DEFAULT_RECEIPT_WARRANTY_TERMS,
): string | undefined {
  if (terms?.trim()) return alignWarrantyTermsDays(terms.trim(), days);
  if (days == null || !Number.isInteger(days) || days <= 0) return undefined;
  return formatDefaultWarrantyTerms(standardTerms.trim() || DEFAULT_RECEIPT_WARRANTY_TERMS, days);
}

/**
 * แตกข้อความเงื่อนไขเป็นบรรทัดของหน้าต่างเงื่อนไขใน LINE (CRM ก้อน 2) — ข้อความมาตรฐานคั่นข้อด้วยการขึ้นบรรทัดใหม่ ·
 * ค่าที่ตั้งทับแบบบรรทัดเดียวคั่นด้วย "·" ได้ · ไม่มีตัวคั่น = บรรทัดเดียว
 * (เจ้าของเลือกใช้ชุด 6 ข้อของ 24 พ.ย. ทั้งใบเสร็จและ LINE — 29 พ.ย. 2026)
 */
export function splitWarrantyTerms(terms: string): string[] {
  return terms
    .split(/\r?\n|·/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** ป้ายวิธีรับเงินบนใบเสร็จ (คีย์ = Prisma enum `PaymentMethod`). */
export const PAYMENT_METHOD_RECEIPT_LABEL: Record<string, string> = {
  CASH: 'เงินสด',
  BANK_TRANSFER: 'โอน',
  QR_EWALLET: 'QR/e-Wallet',
  CARD: 'บัตร',
  CREDIT_BALANCE: 'เครดิตคงเหลือ',
  ONLINE_GATEWAY: 'ชำระออนไลน์',
};
