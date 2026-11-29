/**
 * title + description ของหน้ารุ่น (`/products/<slug>` — ผลตรวจ SEO ข้อ 9)
 *
 * ข้อความที่ Google อ่าน จึงใช้ "มือสอง" (คำที่คนค้น) — บนหน้าใช้ "มือ 2" (copy.modelPage)
 * ถ้อยคำเจ้าของอนุมัติ 29 พ.ย. 2569 · ส่วนที่ไม่มีข้อมูลถูกตัดออก ไม่เติมคำใหม่
 * title ใช้สภาพที่รุ่นเคยมี (ไม่เปลี่ยนรายวัน) · description ใช้สต๊อกตอนนี้
 */
import { DESCRIPTION_SUFFIX } from './product-meta';

export interface ModelPageMetaInput {
  model: string;
  everNew: boolean;
  everUsed: boolean;
  count: number;
  newFrom: number | null;
  usedFrom: number | null;
}

export function buildModelPageTitle(input: ModelPageMetaInput): string {
  const condition =
    input.everNew && input.everUsed
      ? 'มือ 1 และมือสอง'
      : input.everUsed
        ? 'มือสอง'
        : input.everNew
          ? 'มือ 1'
          : null;
  return condition ? `${input.model} ${condition} ผ่อนได้` : `${input.model} ผ่อนได้`;
}

/** ตัวคั่นหลักพันแบบ en-US — ไม่ขึ้นกับ locale ของเบราว์เซอร์ที่ prerender (แบบเดียวกับ product-meta) */
const baht = (value: number) => value.toLocaleString('en-US');

export function buildModelPageDescription(input: ModelPageMetaInput): string {
  if (input.count <= 0) return `${input.model} ${DESCRIPTION_SUFFIX}`;
  const parts = [`${input.model} พร้อมขาย ${input.count} เครื่อง`];
  if (input.newFrom != null) parts.push(`มือ 1 เริ่ม ${baht(input.newFrom)} บาท`);
  if (input.usedFrom != null) parts.push(`มือสองเริ่ม ${baht(input.usedFrom)} บาท`);
  parts.push(DESCRIPTION_SUFFIX);
  return parts.join(' ');
}
