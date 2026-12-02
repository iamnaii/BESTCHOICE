/**
 * ชื่อพนักงานบนจอ = "ชื่อ นามสกุล (ชื่อเล่น)" — คำตัดสินเจ้าของ 2 ธ.ค. 2569 ใช้ทั้งระบบ
 * (ผู้ขาย · ผู้ยกเลิก · ไฟล์ Excel ฯลฯ) · ตัวจัดรูปเดียว ห้ามต่อวงเล็บเองที่หน้าจอ
 *
 * - ตัดช่องว่างหัวท้ายทั้งสองช่อง
 * - ไม่มีชื่อเล่น / ชื่อเล่นว่าง / ชื่อเล่นซ้ำกับชื่อ → ชื่ออย่างเดียว
 * - ไม่มีชื่อแต่มีชื่อเล่น (ข้อมูลเก่า) → ชื่อเล่น · ไม่มีทั้งคู่ / ไม่มีพนักงาน → สตริงว่าง
 */
export interface StaffNameParts {
  name?: string | null;
  nickname?: string | null;
}

export function staffDisplayName(staff: StaffNameParts | null | undefined): string {
  const name = staff?.name?.trim() ?? '';
  const nickname = staff?.nickname?.trim() ?? '';
  if (!nickname || nickname === name) return name;
  if (!name) return nickname;
  return `${name} (${nickname})`;
}
