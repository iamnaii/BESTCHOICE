import { productStatusMap } from '@/lib/status-badges';

/**
 * สถานะที่ระบบตั้งผ่าน flow ขาย/จอง/ยึดเครื่อง — แก้มือจากหน้านี้ไม่ได้
 * ต้องตรงกับ SYSTEM_MANAGED_STATUSES ฝั่ง API (products/product-status.util.ts)
 * ซึ่งเป็นตัวบังคับจริง — ฝั่งนี้แค่ไม่โชว์ตัวเลือกที่ยังไงก็โดนปฏิเสธ
 */
export const SYSTEM_MANAGED_STATUSES = new Set([
  'RESERVED',
  'SOLD_CASH',
  'SOLD_INSTALLMENT',
  'SOLD_RESELL',
  'REPOSSESSED',
]);

/**
 * Phase 5 Task 3 — คู่ transition ที่มีปุ่มเฉพาะของมันแล้ว ห้ามแก้ตรงจากฟอร์มนี้
 * ต้องตรงกับ `MANUAL_TRANSITION_DENY` ฝั่ง API (products/product-status.util.ts)
 * ซึ่งเป็นตัวบังคับจริง — ฝั่งนี้แค่ไม่โชว์ตัวเลือกที่ยังไงก็โดนปฏิเสธ
 */
export const DENIED_TARGETS_BY_STATUS: Record<string, { targets: Set<string>; hint: string }> = {
  REFURBISHED: {
    targets: new Set(['IN_STOCK']),
    hint: 'เครื่องมือสองที่รับคืน ต้องใช้ปุ่ม "นำเข้าคลังพร้อมขาย" ด้านบน — จะได้ตรวจว่ามีราคาขายแล้วและบันทึกว่าใครยืนยัน',
  },
};

export const USED_PHONE_STOCK_HINT =
  'มือถือมือสองขึ้นขายได้เมื่อถ่ายรูปครบ 6 มุม — ถ่ายที่แท็บ "รูปถ่าย" แล้วกด "ยืนยันรูปครบ"';

/** ตรงกับ `USED_PHONE_SET_PHOTO_PENDING_MESSAGE` ฝั่ง API — สถานะที่อัปโหลดรูปไม่ได้ (ไม่ใช่ รอถ่ายรูป) ต้องกลับไป รอถ่ายรูป ก่อน */
export const USED_PHONE_SET_PHOTO_PENDING_HINT =
  'มือถือมือสองขึ้นขายได้หลังถ่ายรูปครบ 6 มุมเท่านั้น — เปลี่ยนสถานะเป็น "รอถ่ายรูป" ก่อน แล้วถ่ายที่แท็บ "รูปถ่าย" ของหน้าสินค้า และกด "ยืนยันรูปครบ"';

/**
 * มือสองที่ยังไม่พร้อมขาย เลือก "พร้อมขาย" จากฟอร์มนี้ไม่ได้ (2026-12-03)
 * ตัวบังคับจริงคือ `assertUsedPhoneStockEntry` ฝั่ง API (products/product-enter-stock.util.ts)
 * อ่านหมวดจากฟอร์ม — เปลี่ยนหมวดมือสองเป็นมือถือใหม่ในฟอร์มเดียวกัน ตัวเลือกจะกลับมา และ API ตอบข้อความเอง
 */
export const usedPhoneStockLocked = (category: string, currentStatus: string): boolean =>
  category === 'PHONE_USED' && currentStatus !== 'IN_STOCK';

/** ข้อความใต้ช่องสถานะของมือสองที่ล็อกอยู่ — อัปโหลดรูปได้เฉพาะ รอถ่ายรูป/พร้อมขาย/ติดจอง จึงแยกตามสถานะเดิม */
export function usedPhoneStockHint(category: string, currentStatus: string): string | null {
  if (!usedPhoneStockLocked(category, currentStatus)) return null;
  return currentStatus === 'PHOTO_PENDING' ? USED_PHONE_STOCK_HINT : USED_PHONE_SET_PHOTO_PENDING_HINT;
}

/** ตัวเลือกสถานะของฟอร์มแก้ไข — ค่าปัจจุบันอยู่ในรายการเสมอ */
export function editStatusOptions(
  currentStatus: string,
  category: string,
): { value: string; label: string }[] {
  const denied = DENIED_TARGETS_BY_STATUS[currentStatus]?.targets;
  const usedLocked = usedPhoneStockLocked(category, currentStatus);
  // มือสองตั้ง "ซ่อมแล้ว" ด้วยมือไม่ได้ — อ้อมปุ่มนำเข้าคลังพร้อมขาย (API: assertUsedPhoneStockEntry)
  const usedNoRefurbished = category === 'PHONE_USED' && currentStatus !== 'REFURBISHED';
  return Object.entries(productStatusMap)
    .filter(
      ([val]) =>
        val === currentStatus ||
        (!SYSTEM_MANAGED_STATUSES.has(val) &&
          !denied?.has(val) &&
          !(usedLocked && val === 'IN_STOCK') &&
          !(usedNoRefurbished && val === 'REFURBISHED')),
    )
    .map(([value, s]) => ({ value, label: s.label }));
}
