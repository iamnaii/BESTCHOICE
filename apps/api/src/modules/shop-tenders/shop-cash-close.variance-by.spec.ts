import { receiveVarianceBy } from './shop-cash-close.service';

/** งานเตือนส่วนต่าง "รับเงินปิดยอด" — ผู้รับ/ผู้นับคั่นด้วยจุดกลาง ไม่ซ้อนวงเล็บหลัง "(ชื่อเล่น)" */
describe('receiveVarianceBy', () => {
  it('ผู้รับและผู้นับมีชื่อเล่น → "รับโดย A (a) · นับโดย B (b)"', () => {
    expect(
      receiveVarianceBy({ name: 'วิภา ดีงาม', nickname: 'ต้น' }, { name: 'ธนา ใจดี', nickname: 'นา' }),
    ).toBe('รับโดย วิภา ดีงาม (ต้น) · นับโดย ธนา ใจดี (นา)');
  });

  it('ไม่มีชื่อเล่น → ชื่อจริงอย่างเดียว · ไม่มีผู้รับ → "-"', () => {
    expect(receiveVarianceBy(null, { name: 'ธนา ใจดี', nickname: null })).toBe('รับโดย - · นับโดย ธนา ใจดี');
  });
});
