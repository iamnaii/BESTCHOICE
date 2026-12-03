/**
 * มือถือมือสองจากหน้าเพิ่มสินค้า — ระบบหลังบ้านเลือกสถานะเอง กติกาเดียวกับรับสินค้าจากใบสั่งซื้อ
 * (คำตัดสินเจ้าของ 2026-12-03): ครบ 6 มุม = พร้อมขาย · ไม่ครบ = รอถ่ายรูป
 * ตัวบังคับจริงคือ `resolveUsedPhoneCreateStatus` ฝั่ง API — ไฟล์นี้แค่ไม่ส่งสถานะ และบอกผลให้พนักงานรู้
 */
export const USED_PHONE_STATUS_NOTE =
  'มือถือมือสอง: ถ่ายรูปครบ 6 มุมแล้วจะขึ้นขายทันที ถ้ายังไม่ครบ เครื่องจะเข้าหน้า "รอถ่ายรูป" ถ่ายต่อได้ที่แท็บ "รูปถ่าย" ของหน้าสินค้า';
export const CREATED_MESSAGE = 'เพิ่มสินค้าสำเร็จ';
export const CREATED_PHOTO_PENDING_MESSAGE =
  'เพิ่มสินค้าแล้ว — รูปยังไม่ครบ 6 มุม เครื่องอยู่ในหน้า "รอถ่ายรูป"';

export const isUsedPhone = (category: string): boolean => category === 'PHONE_USED';

/** มือสอง = ไม่ส่งสถานะ ให้ระบบเลือกจากรูป · หมวดอื่นส่งค่าที่เลือกในฟอร์ม */
export function createStatusPayload(category: string, status: string): { status?: string } {
  return isUsedPhone(category) ? {} : { status };
}

/** toast หลังบันทึก — อ่านจากสถานะที่ API ตอบกลับ ไม่เดาจากฟอร์ม */
export function createdMessage(returnedStatus: string | undefined): string {
  return returnedStatus === 'PHOTO_PENDING' ? CREATED_PHOTO_PENDING_MESSAGE : CREATED_MESSAGE;
}
