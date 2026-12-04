import { BadRequestException } from '@nestjs/common';
import { ProductCategory } from '@prisma/client';

const KNOWN_CATEGORIES = new Set<string>(Object.values(ProductCategory));

/**
 * ตัวกรองหมวดของรายการสินค้า — รับ `?category=A`, `?category=A,B` หรือ `?category=A&category=B`
 * (รูปเดียวกับตัวกรองสถานะ) · ค่าว่าง = ไม่กรอง · ค่าที่ไม่ใช่หมวดของระบบ = 400
 * (เดิมส่งตรงให้ Prisma ⇒ ค่าผิดได้ 500)
 *
 * หน้าสร้างสัญญาขอ `PHONE_NEW,PHONE_USED,TABLET` — ไม่งั้นอุปกรณ์เสริมกินเพดาน 100 ชิ้นจนมือถือหายจากรายการ
 */
export function parseCategoryFilter(raw: string | string[] | undefined): ProductCategory[] {
  const values = (Array.isArray(raw) ? raw : [raw ?? ''])
    .flatMap((value) => String(value).split(','))
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  const unknown = values.filter((value) => !KNOWN_CATEGORIES.has(value));
  if (unknown.length > 0) {
    throw new BadRequestException(`ไม่รู้จักหมวดสินค้า: ${unknown.join(', ')}`);
  }
  return [...new Set(values)] as ProductCategory[];
}
