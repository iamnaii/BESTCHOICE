/**
 * ซ่อนเบอร์ลูกค้าบนคำตอบหน้าร้าน (คำตัดสินเจ้าของ 30 พ.ย. / 1 ธ.ค. — ซ่อนที่ server เพราะเครื่องที่จำไว้ 30 วันอาจเป็นเครื่องใช้ร่วมกัน) ·
 * `0812345678` → `081-XXX-5678` · ไม่ใช่เบอร์ (เช่น `-`, ว่าง, ซ่อนแล้ว) = คืนค่าเดิม (ซ้ำกี่ครั้งก็ผลเดิม) · ใช้เฉพาะทางหน้าร้าน — LINE ไม่ซ่อน
 * (ไม่ใช้ `chatbot-finance/utils/mask-phone` เพราะรูปแบบ `089-***-4567` ต่างกัน และมีผู้เรียกอื่น)
 */
export function maskShopPhone(phone: string | null | undefined): string {
  if (!phone) return phone ?? '';
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('66') && (digits.length === 11 || digits.length === 10)) {
    digits = `0${digits.slice(2)}`;
  }
  if (!/^0\d{8,9}$/.test(digits)) return phone;
  return `${digits.slice(0, 3)}-XXX-${digits.slice(-4)}`;
}
