/**
 * ชื่อสีบนจอ — คำตัดสินเจ้าของ 2 ธ.ค. 2569: ชื่อสีอังกฤษ (ชื่อการตลาดของ Apple) ต่อชื่อไทยในวงเล็บ
 * "Sierra Blue (สีฟ้า)" · ค่าที่มีภาษาไทยอยู่แล้ว ("สีดำ" — แถวส่วนใหญ่บน production) แสดงตามเดิม ·
 * ชื่ออังกฤษที่ไม่อยู่ในตาราง แสดงตามเดิมไม่มีวงเล็บ · ว่าง = ไม่แสดง (null)
 *
 * ตารางเดียวของทั้งระบบ — เจ้าของแก้/เพิ่มได้ที่นี่ (คีย์ไม่สนตัวพิมพ์ ตัดช่องว่างหัวท้าย)
 * ทุกสีใน `product-catalog.ts` ต้องมีคีย์ที่นี่ (ปักด้วยเทส)
 */
export const COLOR_THAI_NAMES: Record<string, string> = {
  Black: 'สีดำ',
  White: 'สีขาว',
  Blue: 'สีน้ำเงิน',
  Red: 'สีแดง',
  '(PRODUCT)RED': 'สีแดง',
  Green: 'สีเขียว',
  Purple: 'สีม่วง',
  Yellow: 'สีเหลือง',
  Pink: 'สีชมพู',
  Gold: 'สีทอง',
  Silver: 'สีเงิน',
  'Space Gray': 'สีเทา',
  'Space Grey': 'สีเทา',
  Gray: 'สีเทา',
  Grey: 'สีเทา',
  Orange: 'สีส้ม',
  'Space Black': 'สีดำ',
  Graphite: 'สีเทาเข้ม',
  'Sierra Blue': 'สีฟ้า',
  'Pacific Blue': 'สีน้ำเงิน',
  'Alpine Green': 'สีเขียว',
  'Midnight Green': 'สีเขียวเข้ม',
  Midnight: 'สีดำ',
  Starlight: 'สีขาวอมทอง',
  'Deep Purple': 'สีม่วงเข้ม',
  Teal: 'สีเขียวอมฟ้า',
  Ultramarine: 'สีน้ำเงินเข้ม',
  'Natural Titanium': 'สีไทเทเนียม',
  'Blue Titanium': 'สีไทเทเนียมน้ำเงิน',
  'White Titanium': 'สีไทเทเนียมขาว',
  'Black Titanium': 'สีไทเทเนียมดำ',
  'Desert Titanium': 'สีไทเทเนียมทะเลทราย',
  // สีในแคตตาล็อกรุ่นที่ไม่อยู่ในรายการของเจ้าของ (2 ธ.ค. 2569) — ชื่อไทยธรรมดา รอเจ้าของยืนยัน
  Burgundy: 'สีแดงเลือดหมู',
  'Cloud White': 'สีขาว',
  Coral: 'สีส้มอมชมพู',
  'Cosmic Orange': 'สีส้ม',
  'Deep Blue': 'สีน้ำเงินเข้ม',
  Glacier: 'สีขาวอมฟ้า',
  Lavender: 'สีม่วงอ่อน',
  'Light Gold': 'สีทองอ่อน',
  'Mist Blue': 'สีฟ้าอมเทา',
  'Rose Gold': 'สีชมพูทอง',
  Sage: 'สีเขียวอมเทา',
  'Sky Blue': 'สีฟ้า',
};

const normalizeColorKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

const COLOR_THAI_LOOKUP = new Map(
  Object.entries(COLOR_THAI_NAMES).map(([english, thai]) => [normalizeColorKey(english), thai]),
);

const HAS_THAI = /[฀-๿]/;

export function colorDisplayName(color?: string | null): string | null {
  const value = color?.trim();
  if (!value) return null;
  if (HAS_THAI.test(value)) return value;
  const thai = COLOR_THAI_LOOKUP.get(normalizeColorKey(value));
  return thai ? `${value} (${thai})` : value;
}
