import { describe, expect, it } from 'vitest';
import { nextUnitOfKind, remainingOfKind } from './bundle-kinds';

const kind = {
  id: 'u0',
  name: 'ฟิล์มทดสอบ',
  brand: 'Apple',
  model: 'iPhone 15',
  category: 'ACCESSORY',
  imeiSerial: 'SN-0',
  compatibleGroup: { key: 'k', available: 3, unitIds: ['u0', 'u1', 'u2'] },
};

describe('bundle-kinds — ระบบเลือกชิ้นของแถมแทนพนักงาน (spec 4.4)', () => {
  it('nextUnitOfKind หยิบชิ้นแรกที่ยังไม่ถูกเลือกตามลำดับ unitIds (รับเข้าก่อน)', () => {
    expect(nextUnitOfKind(kind, [])).toMatchObject({ id: 'u0', imeiSerial: 'SN-0' });
    expect(nextUnitOfKind(kind, ['u0'])).toMatchObject({
      id: 'u1',
      name: 'ฟิล์มทดสอบ',
      imeiSerial: null,
    });
    expect(nextUnitOfKind(kind, ['u0', 'u1', 'u2'])).toBeNull();
  });

  it('remainingOfKind = available − ชิ้นของแบบนี้ที่ถูกเลือกแล้ว', () => {
    expect(remainingOfKind(kind, [])).toBe(3);
    expect(remainingOfKind(kind, ['u1'])).toBe(2);
    expect(remainingOfKind(kind, ['other', 'u1'])).toBe(2);
  });

  it('แถวแบบเดิมที่ไม่มีกลุ่ม (หน้าสัญญา) = ชิ้นเดียวของตัวเอง', () => {
    const single = { ...kind, compatibleGroup: undefined };
    expect(nextUnitOfKind(single, [])).toBe(single);
    expect(nextUnitOfKind(single, ['u0'])).toBeNull();
    expect(remainingOfKind(single, [])).toBe(1);
    expect(remainingOfKind(single, ['u0'])).toBe(0);
  });
});
