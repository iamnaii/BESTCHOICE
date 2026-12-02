import { staffDisplayName } from '@installment/shared';
import { STAFF_NAME_SELECT, STAFF_REF_SELECT } from './staff-ref-select';

describe('STAFF_REF_SELECT / STAFF_NAME_SELECT', () => {
  it('always selects nickname next to name so staffDisplayName can format "ชื่อ นามสกุล (ชื่อเล่น)"', () => {
    expect(STAFF_REF_SELECT).toEqual({ id: true, name: true, nickname: true });
    expect(STAFF_NAME_SELECT).toEqual({ name: true, nickname: true });
    expect(staffDisplayName({ name: 'สมชาย ทดสอบ', nickname: 'ต้น' })).toBe('สมชาย ทดสอบ (ต้น)');
  });
});
