import { deriveSource } from './customer-source';

describe('deriveSource — ที่มาของลูกค้า (คอลัมน์ "ที่มา" และตารางอัตราผ่าน)', () => {
  it('บอทขายมาก่อนทุกอย่าง', () => {
    expect(deriveSource('AI_CHAT_FACEBOOK', 'LINE_FINANCE', 'r1')).toBe('BOT');
  });
  it('ช่องทางแชทที่บันทึกตอนได้ลูกค้ามาก่อนห้องที่คุยล่าสุด', () => {
    expect(deriveSource('CHAT_FACEBOOK', 'LINE_SHOP', null)).toBe('FACEBOOK');
  });
  it('ไม่มีที่มาจากแชท ใช้ห้องที่คุยล่าสุด', () => {
    expect(deriveSource(null, 'LINE_SHOP', 'r1')).toBe('LINE');
  });
  it('ไม่มีแชท มีคนแนะนำ = คนแนะนำ', () => {
    expect(deriveSource(null, null, 'r1')).toBe('REFERRAL');
  });
  it('ไม่มีอะไรเลย = หน้าร้าน', () => {
    expect(deriveSource(null, null, null)).toBe('WALK_IN');
  });
});
