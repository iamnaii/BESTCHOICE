import { describe, expect, it } from 'vitest';
import { payAllocationLineLabel, payAmountLabel } from './pay-link-display';

describe('ป้ายยอดของลิงก์ชำระ (ย้ายจากหน้า LINE)', () => {
  it('หัวยอดตามชนิดที่ server ส่ง · ไม่รู้จัก = "ยอดที่ต้องชำระ"', () => {
    expect(payAmountLabel('PAYOFF')).toBe('ยอดปิดสัญญา');
    expect(payAmountLabel('OUTSTANDING')).toBe('ยอดค้างชำระ');
    expect(payAmountLabel('PROMISE')).toBe('ยอดนัดชำระ');
    expect(payAmountLabel('DUE')).toBe('ยอดที่ต้องชำระ');
    expect(payAmountLabel(undefined)).toBe('ยอดที่ต้องชำระ');
  });

  it('แถว "นำไปชำระ (งวดเก่าก่อน)"', () => {
    expect(payAllocationLineLabel({ kind: 'INSTALLMENT', installmentNo: 5, amount: 1515.83 })).toBe(
      'งวดที่ 5 · ค่างวด',
    );
    expect(payAllocationLineLabel({ kind: 'LATE_FEE', installmentNo: 3, amount: 50 })).toBe(
      'งวดที่ 3 · ค่าปรับล่าช้า',
    );
    expect(payAllocationLineLabel({ kind: 'SURPLUS', amount: 10 })).toBe(
      'ส่วนเกิน · เก็บเป็นเงินรับล่วงหน้า',
    );
  });
});
