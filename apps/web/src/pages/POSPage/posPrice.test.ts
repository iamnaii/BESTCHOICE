import { describe, expect, it } from 'vitest';
import { MISSING_PRICE_MESSAGE, resolvePosPrice } from './posPrice';

const base = { prices: [] as { label: string; amount: string; isDefault: boolean }[] };

describe('resolvePosPrice', () => {
  it('เงินสดใช้ราคาเงินสด', () =>
    expect(
      resolvePosPrice(
        { ...base, cashPrice: 9000, installmentPrice: 10000, financePrice: 9500 },
        'CASH',
      ),
    ).toEqual({ amount: 9000, label: 'ราคาเงินสด' }));

  it('ไฟแนนซ์นอกใช้ราคาผ่อนไฟแนนซ์', () =>
    expect(
      resolvePosPrice(
        { ...base, cashPrice: 9000, installmentPrice: 10000, financePrice: 9500 },
        'EXTERNAL_FINANCE',
      ),
    ).toEqual({ amount: 9500, label: 'ราคาผ่อนไฟแนนซ์' }));

  it('ไม่มีราคาผ่อนไฟแนนซ์ ถอยไปราคาผ่อน BESTCHOICE', () =>
    expect(
      resolvePosPrice(
        { ...base, cashPrice: 9000, installmentPrice: 10000, financePrice: 0 },
        'EXTERNAL_FINANCE',
      ),
    ).toEqual({ amount: 10000, label: 'ราคาผ่อน BESTCHOICE' }));

  it('ไฟแนนซ์นอกไม่มีทั้งสองราคา ไม่ถอยไปราคาเงินสด', () =>
    expect(resolvePosPrice({ ...base, cashPrice: 9000 }, 'EXTERNAL_FINANCE')).toEqual({
      amount: null,
      label: 'ราคาผ่อนไฟแนนซ์',
    }));

  it('เงินสดไม่มีราคา ไม่ถอยไปราคาผ่อน', () =>
    expect(resolvePosPrice({ ...base, cashPrice: null, installmentPrice: 10000 }, 'CASH')).toEqual({
      amount: null,
      label: 'ราคาเงินสด',
    }));

  it('คอลัมน์ว่างแต่มีแถวราคาป้ายมาตรฐาน ใช้แถวนั้น', () =>
    expect(
      resolvePosPrice(
        { prices: [{ label: 'ราคาเงินสด', amount: '8900', isDefault: true }] },
        'CASH',
      ).amount,
    ).toBe(8900));

  it('ข้อความเมื่อไม่มีราคา', () => {
    expect(MISSING_PRICE_MESSAGE.CASH).toBe(
      'ยังไม่ได้ตั้งราคาเงินสด กรุณาตรวจราคาสินค้าก่อนบันทึก',
    );
    expect(MISSING_PRICE_MESSAGE.EXTERNAL_FINANCE).toBe(
      'ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก',
    );
  });
});
