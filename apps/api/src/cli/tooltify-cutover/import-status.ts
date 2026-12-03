import type { ProductCategory, ProductStatus } from '@prisma/client';

/**
 * สถานะที่ตัวนำเข้า Tooltify เขียนลงสินค้าจริง จากคำตัดสินในไฟล์ (`desiredStatus`) — ที่เดียว
 * (ตัวเขียน · การเทียบสินค้าที่นำเข้าไปแล้ว · battery backfill ใช้ตัวนี้)
 *
 * - คำตัดสิน `QC_PENDING` (= ยังขายไม่ได้ พักไว้) ของมือถือ/แท็บเล็ต → `PHOTO_PENDING`
 *   สถานะ QC_PENDING เลิกใช้แล้ว (product-status.util `RETIRED_TARGET_STATUSES`) ไม่มีคิวและยืนยันรูปไม่ได้
 *   ⇒ เครื่องค้างเงียบ (พบบน prod 2026-12-03: 3 เครื่องที่ลพบุรี) · "รอถ่ายรูป" มีคิวและทางออก (ยืนยันรูปครบ + มีราคา)
 * - มือถือมือสองที่คำตัดสินเป็น `IN_STOCK` → `PHOTO_PENDING` ด้วย (คำตัดสินเจ้าของ 2026-12-03: มือสองขึ้นขาย
 *   ได้หลังถ่ายรูปครบ 6 มุมเท่านั้น · ตัวนำเข้าไม่มีรูป) — ราคายังบังคับเหมือนเดิม ยืนยันรูปครบแล้วขึ้นขายเอง
 * - อุปกรณ์เสริม: ตามคำตัดสินเดิม (ไม่มีขั้นถ่ายรูป)
 */
export function importedProductStatus(
  category: ProductCategory,
  desiredStatus: ProductStatus,
): ProductStatus {
  if (category === 'ACCESSORY') return desiredStatus;
  if (desiredStatus === 'QC_PENDING') return 'PHOTO_PENDING';
  if (desiredStatus === 'IN_STOCK' && category === 'PHONE_USED') return 'PHOTO_PENDING';
  return desiredStatus;
}

/**
 * สินค้าที่นำเข้าไปแล้วตรงกับคำตัดสินไหม — ยอมทั้งสถานะตามกติกาปัจจุบัน และสถานะที่ตัวนำเข้ารุ่นก่อน
 * 2026-12-03 เขียนไว้ (= `desiredStatus` ตรง ๆ) ไม่งั้นทุกเครื่องของรอบนำเข้าเดิมกลายเป็น STOCK_TARGET_CONFLICT
 */
export function importedStatusMatches(
  status: ProductStatus,
  category: ProductCategory,
  desiredStatus: ProductStatus | null,
): boolean {
  if (desiredStatus === null) return false;
  return status === importedProductStatus(category, desiredStatus) || status === desiredStatus;
}
