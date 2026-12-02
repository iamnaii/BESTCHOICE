import { staffDisplayName, type StaffNameParts } from './staff-display-name';

/**
 * ชื่อพนักงานในช่องแคบ (แถวรายการแชท · ชิปผู้ดูแล · คอลัมน์ผู้ดูแล) = "ชื่อต้น (ชื่อเล่น)"
 * — ชื่อเต็ม "ชื่อ นามสกุล (ชื่อเล่น)" ใส่ใน `title` ด้วย `staffDisplayName`
 *
 * ชื่อต้น = คำแรกของชื่อ (ตัดช่องว่างหัวท้ายแล้ว) · กติกาชื่อเล่นเดียวกับ `staffDisplayName`
 * (ว่าง / ซ้ำกับชื่อต้นแบบไม่สนตัวพิมพ์ → ชื่อต้นอย่างเดียว · ไม่มีชื่อ → ชื่อเล่น · ไม่มีทั้งคู่ → สตริงว่าง)
 */
export function staffShortName(staff: StaffNameParts | null | undefined): string {
  if (!staff) return '';
  const firstName = staff.name?.trim().split(/\s+/)[0] ?? '';
  return staffDisplayName({ name: firstName, nickname: staff.nickname });
}
