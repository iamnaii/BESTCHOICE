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
});
