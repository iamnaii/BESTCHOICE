import { maskShopPhone } from '../shop-account-phone';

describe('maskShopPhone', () => {
  it('10 หลัก → 0XX-XXX-NNNN', () => {
    expect(maskShopPhone('0812345678')).toBe('081-XXX-5678');
  });
  it('รูปแบบมีขีด / +66 → ซ่อนเหมือนกัน', () => {
    expect(maskShopPhone('081-234-5678')).toBe('081-XXX-5678');
    expect(maskShopPhone('+66812345678')).toBe('081-XXX-5678');
  });
  it('ซ่อนแล้ว / "-" / ว่าง / null → คืนค่าเดิม (ซ้ำได้)', () => {
    expect(maskShopPhone('081-XXX-5678')).toBe('081-XXX-5678');
    expect(maskShopPhone('-')).toBe('-');
    expect(maskShopPhone('')).toBe('');
    expect(maskShopPhone(null)).toBe('');
    expect(maskShopPhone(undefined)).toBe('');
  });
  it('เบอร์บ้าน 9 หลัก → ซ่อน และซ่อนซ้ำได้ผลเดิม', () => {
    expect(maskShopPhone('021234567')).toBe('021-XXX-4567');
    expect(maskShopPhone(maskShopPhone('021234567'))).toBe('021-XXX-4567');
  });
  it('มีตัวเลขแต่ไม่ใช่เบอร์เดียว → "-" ไม่ส่งตัวเลขที่ซ่อนไม่ได้ออกไป (review batch 2 minor 1)', () => {
    expect(maskShopPhone('0812345678 / 0898765432')).toBe('-');
    expect(maskShopPhone('081-234-5678 ต่อ 12')).toBe('-');
    expect(maskShopPhone('660812345678')).toBe('-');
    expect(maskShopPhone('12345')).toBe('-');
  });
});
