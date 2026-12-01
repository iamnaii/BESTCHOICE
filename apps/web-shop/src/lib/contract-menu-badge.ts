/**
 * CRM ก้อน 3 — ป้าย "ใหม่" ของเมนูหัวเว็บ "สัญญาของฉัน" แสดงถึงสิ้นวัน 31 ม.ค. 2570 เวลาไทย
 * (คำตัดสินเจ้าของ 30 พ.ย. 2026) · ตั้งแต่ 00:00 น. 1 ก.พ. 2570 เวลาไทยซ่อนเอง — ไม่ต้องแก้โค้ดออก
 */
export const CONTRACT_MENU_BADGE_HIDDEN_FROM = '2027-02-01T00:00:00+07:00';

const HIDDEN_FROM_MS = Date.parse(CONTRACT_MENU_BADGE_HIDDEN_FROM);

export function showContractMenuBadge(now: Date): boolean {
  return now.getTime() < HIDDEN_FROM_MS;
}
