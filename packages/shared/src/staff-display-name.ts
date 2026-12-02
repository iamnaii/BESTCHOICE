/**
 * ชื่อพนักงานบนจอ = "ชื่อ นามสกุล (ชื่อเล่น)" — คำตัดสินเจ้าของ 2 ธ.ค. 2569 ใช้ทั้งระบบ
 * (ผู้ขาย · ผู้ยกเลิก · ไฟล์ Excel ฯลฯ) · ตัวจัดรูปเดียว ห้ามต่อวงเล็บเองที่หน้าจอ
 *
 * - ตัดช่องว่างหัวท้ายทั้งสองช่อง
 * - ไม่มีชื่อเล่น / ชื่อเล่นว่าง / ชื่อเล่นซ้ำกับชื่อ (ไม่สนตัวพิมพ์) → ชื่ออย่างเดียว
 * - ชื่อมี "(ชื่อเล่น)" ต่อท้ายอยู่แล้ว (ไม่สนตัวพิมพ์) → ชื่อตามเดิม ไม่ต่อซ้ำ
 * - ไม่มีชื่อแต่มีชื่อเล่น (ข้อมูลเก่า) → ชื่อเล่น · ไม่มีทั้งคู่ / ไม่มีพนักงาน → สตริงว่าง
 */
export interface StaffNameParts {
  name?: string | null;
  nickname?: string | null;
}

export function staffDisplayName(staff: StaffNameParts | null | undefined): string {
  const name = staff?.name?.trim() ?? '';
  const nickname = staff?.nickname?.trim() ?? '';
  if (!nickname) return name;
  if (!name) return nickname;
  const lowerName = name.toLowerCase();
  const lowerNickname = nickname.toLowerCase();
  // ชื่อเล่นซ้ำกับชื่อ หรือชื่อมี "(ชื่อเล่น)" ต่อท้ายอยู่แล้ว — ไม่สนตัวพิมพ์
  if (lowerNickname === lowerName || lowerName.endsWith(`(${lowerNickname})`)) return name;
  return `${name} (${nickname})`;
}
