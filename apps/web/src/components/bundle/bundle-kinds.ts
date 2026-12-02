import type { BundleProduct } from './BundleSearch';

/**
 * ของแถม "แบบเดียวกัน" ตัดชิ้นไหนก็เหมือนกัน (คำตัดสินเจ้าของ 2026-12-02 · spec 4.4) — ระบบเลือกชิ้นแทนพนักงาน.
 *
 * แถวที่ `GET /products?groupCompatible=true` คืนเป็นแถวตัวแทนของหนึ่งแบบ (ชิ้นที่รับเข้าก่อน) พร้อม
 * `compatibleGroup.unitIds` = รหัสชิ้นจริงของแบบนั้นเรียงรับเข้าก่อน (สูงสุด 20) · `available` นับทุกชิ้น.
 * แถวที่ไม่มี `compatibleGroup` (หน้าสัญญา / ค้นแบบไม่จัดกลุ่ม) = ชิ้นเดียวของตัวเอง.
 * `unitIds` อาจเก่าไปแล้วตอนบันทึก — ด่าน IN_STOCK ของเซิร์ฟเวอร์ตอนสร้างใบขายเป็นตัวตัดสิน.
 */

const unitIdsOf = (kind: BundleProduct): string[] => kind.compatibleGroup?.unitIds ?? [kind.id];

/** ชิ้นถัดไปของแบบนี้ที่ยังไม่ถูกเลือก (รับเข้าก่อนได้ก่อน) · ไม่เหลือรหัสชิ้นให้หยิบ = null */
export function nextUnitOfKind<T extends BundleProduct>(kind: T, excludeIds: string[]): T | null {
  if (!kind.compatibleGroup) return excludeIds.includes(kind.id) ? null : kind;
  const id = kind.compatibleGroup.unitIds.find((unitId) => !excludeIds.includes(unitId));
  if (id === undefined) return null;
  // ชื่อ/รุ่น/สี/สาขาเหมือนกันทั้งแบบ — ต่างกันแค่รหัสชิ้นกับเลขเครื่องของชิ้นตัวแทน
  return { ...kind, id, imeiSerial: id === kind.id ? kind.imeiSerial : null };
}

/** จำนวนชิ้นของแบบนี้ที่ยังแถมได้ = available − ชิ้นของแบบนี้ที่เลือกไปแล้ว */
export function remainingOfKind(kind: BundleProduct, excludeIds: string[]): number {
  const available = kind.compatibleGroup?.available ?? 1;
  const taken = unitIdsOf(kind).filter((unitId) => excludeIds.includes(unitId)).length;
  return Math.max(0, available - taken);
}
