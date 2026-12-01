import { describe, expect, it } from 'vitest';
import { earlyPayoffAmounts } from './early-payoff-amounts';

describe('ยอดบนหน้าปิดยอด (สูตรเดียวกับหน้า LINE)', () => {
  it('ตัวเลขของ mockup EarlyPayoff: ยอดปิด 10,126.65 ส่วนลด 1,999.99', () => {
    expect(
      earlyPayoffAmounts({
        totalPayoff: 10126.65,
        discount: 1999.99,
        unpaidLateFees: 0,
        partiallyPaidCredit: 0,
      }),
    ).toEqual({ baseBeforeDiscount: 12126.64, savings: 1999.99, fullWithFees: 12126.64 });
  });

  it('มีค่าปรับค้างและยอดชำระบางส่วน — คิดด้วย Decimal ไม่มีเศษทศนิยมลอย', () => {
    expect(
      earlyPayoffAmounts({
        totalPayoff: 10000.1,
        discount: 2000.2,
        unpaidLateFees: 100.1,
        partiallyPaidCredit: 50.3,
      }),
    ).toEqual({ baseBeforeDiscount: 11950.5, savings: 2050.5, fullWithFees: 12050.6 });
  });
});
