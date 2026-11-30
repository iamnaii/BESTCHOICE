/**
 * วิธีรับเครื่องของคำสั่งซื้อ — ค่าจาก API คือ enum OnlineShippingMethod ของ schema
 * (BRANCH_PICKUP · KERRY · FLASH · JT_EXPRESS · THAILAND_POST)
 *
 * คำสั่งซื้อแบบรับที่ร้านใช้ป้าย/ขั้นตอนของการรับเครื่อง แทนแพ็ค-จัดส่ง-ส่งถึง
 * (ร่างข้อความจัดส่ง 30 พ.ย. หมวด 4 · เจ้าของอนุมัติ "ตามร่างทั้งหมด")
 */
export const PICKUP_METHOD = 'BRANCH_PICKUP';

export function isPickupOrder(method: string | null | undefined): boolean {
  return method === PICKUP_METHOD;
}

/** ชื่อขนส่งที่ลูกค้าเห็น — ไม่แสดงรหัสระบบ */
const CARRIER_NAMES: Record<string, string> = {
  THAILAND_POST: 'EMS',
  KERRY: 'Kerry',
  FLASH: 'Flash',
  JT_EXPRESS: 'J&T',
};

/** null = ไม่รู้จักรหัส (แสดง "ค่าจัดส่ง" อย่างเดียว) */
export function carrierName(method: string | null | undefined): string | null {
  return method ? (CARRIER_NAMES[method] ?? null) : null;
}

/** ป้ายสถานะที่ต่างกันเมื่อรับที่ร้าน — สถานะอื่นใช้ป้ายเดียวกับจัดส่ง */
export const PICKUP_STATUS_TEXT: Record<string, string> = {
  PACKING: 'กำลังเตรียมเครื่อง',
  SHIPPED: 'พร้อมรับที่ร้าน',
  DELIVERED: 'รับเครื่องแล้ว',
};
