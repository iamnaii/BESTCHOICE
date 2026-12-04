import { describe, expect, it } from 'vitest';
import { quoteGfinSale, type GfinSaleTables } from './gfin-sale';

export const tables: GfinSaleTables = {
  mappings: [{ id: 'm', gfinSeries: 'iPhone 15 Pro', gfinVariant: null, storage: '256GB', condition: 'HAND_2', maxPrice: '23900', modelMatchPattern: 'iPhone 15 Pro', isActive: true }],
  rules: [{ id: 'r', label: '15 Pro', seriesPattern: 'iPhone 15 Pro', condition: 'HAND_2', allowance: '2000', maxMonths: 12, minDownPct: null, isActive: true }],
  factors: [{ months: 12, shopCommissionPct: 15, factor: '.17', feePerInstallment: '100', isActive: true }],
  settings: { minDownPct: 25, maxDownPct: 80, downStepPct: 5, contractFee: 100, commissionPctByCategory: { PHONE: 15, TABLET: 5 } },
};
const product = { brand: 'Apple', model: 'iPhone 15 Pro', storage: '256GB', category: 'PHONE_USED', deviceOrigin: 'THAI' as const };

describe('GFIN POS settlement', () => {
  it('19400 with zero customer down yields 22239.00, not the base sale price', () => {
    const q = quoteGfinSale(tables, product, 19400);
    expect(q).toMatchObject({ available: true, calculation: { downAmountActual: '0.00', financedAmount: '19425.00', shopCommissionAmount: '2913.75', contractFee: '100.00', grossTransferToShop: '22339.00', netTransferToShop: '22239.00' } });
  });
  it('uses half OVER for imported/unknown origin and the selected down percentage', () => {
    for (const deviceOrigin of ['IMPORTED', null] as const) {
      expect(quoteGfinSale(tables, { ...product, deviceOrigin }, 19400)).toMatchObject({ available: true, calculation: { gfinSubmitPrice: '24900.00', downAmountActual: '800.00', netTransferToShop: '21377.00' } });
    }
    expect(quoteGfinSale(tables, product, 19400, 30)).toMatchObject({ available: true, calculation: { downAmountActual: '1300.00', netTransferToShop: '20750.00' } });
  });
  it('fails closed when the quote is unsupported, overpriced, or down is outside configured steps', () => {
    expect(quoteGfinSale({ ...tables, rules: [] }, product, 19400).available).toBe(false);
    expect(quoteGfinSale(tables, product, 26000).available).toBe(false);
    for (const down of [0, 24, 26, 85]) expect(quoteGfinSale(tables, product, 19400, down).available).toBe(false);
  });
  describe('เงินดาวน์เป็นบาท (หน้าขาย 4/12/2569)', () => {
    // ใบราคา 23,900 + OVER 2,000 = ราคาส่ง 25,900 · ดาวน์ขั้นต่ำ 25% = 6,475 · ยอดจัดขั้นต่ำ 19,425
    // ราคาขาย 19,400 → ส่วนลดดาวน์ที่ใช้ 6,475 → ลูกค้าวางขั้นต่ำ 0
    // ดาวน์เพิ่ม = คง % ขั้นต่ำ แล้วลดราคาสินค้าที่กรอก GFIN ปัดขึ้นหลัก 500 (เครื่องมือพนักงาน · เจ้าของเลือกแบบ ก 4/12/2569)
    it('ดาวน์เพิ่ม → คง 25% แล้วลดราคาสินค้าใน GFIN (ปัดขึ้นหลัก 500) · ยอดจัด/ยอดโอนตามที่ GFIN คิดจริง', () => {
      // ยอดจัดที่ต้องการ 19,425 − 5,000 = 14,425 → ÷ 75% = 19,233.33 → 19,500 → ยอดจัด 14,625 · วางดาวน์ 4,875
      expect(quoteGfinSale(tables, product, 19400, { amount: 5000 })).toMatchObject({
        available: true,
        calculation: {
          downPct: 25, gfinSubmitPrice: '25900.00', gfinListPrice: '23900.00', gfinPriceIn: '19500.00',
          gfinOver: '0.00', gfinListDiscount: '4400.00',
          downAmountByFormula: '4875.00', downAmountActual: '5000.00',
          financedAmount: '14625.00', shopCommissionAmount: '2193.75', netTransferToShop: '16719.00',
        },
      });
    });
    it('ไม่ลงหลักร้อยปัดขึ้น (4,250 → 4,300)', () => {
      expect(quoteGfinSale(tables, product, 19400, { amount: 4250 })).toMatchObject({
        available: true,
        calculation: { downAmountActual: '4300.00', gfinPriceIn: '20500.00', downAmountByFormula: '5125.00', financedAmount: '15375.00', netTransferToShop: '17582.00' },
      });
    });
    it('ดาวน์เพิ่มนับจากดาวน์ขั้นต่ำที่ปัดหลักร้อยแล้ว (ราคา 22,500 → ขั้นต่ำ 3,075 → 3,100)', () => {
      // ยอดจัดที่ต้องการ 19,425 − (7,000 − 3,100) = 15,525 → ÷ 75% = 20,700 → 21,000 → ยอดจัด 15,750
      expect(quoteGfinSale(tables, product, 22500, { amount: 7000 })).toMatchObject({
        available: true,
        calculation: {
          gfinPriceIn: '21000.00', gfinOver: '0.00', gfinListDiscount: '2900.00', downAmountByFormula: '5250.00',
          downAmountActual: '7000.00', financedAmount: '15750.00', netTransferToShop: '18013.00',
        },
      });
    });
    it('ราคาที่ลดแล้วยังสูงกว่าใบราคา → ลด OVER ก่อน ไม่มีส่วนลด', () => {
      // 19,425 − 1,100 = 18,325 → ÷ 75% = 24,433.33 → 24,500 → OVER 600
      expect(quoteGfinSale(tables, product, 19400, { amount: 1100 })).toMatchObject({
        available: true,
        calculation: { gfinPriceIn: '24500.00', gfinOver: '600.00', gfinListDiscount: '0.00', financedAmount: '18375.00' },
      });
    });
    it('ดาวน์เพิ่มนิดเดียว ปัดหลัก 500 แล้วไม่ต่ำกว่าราคาส่ง → กรอกราคาเต็ม ยอดจัดเท่าขั้นต่ำ', () => {
      // 19,425 − 200 = 19,225 → ÷ 75% = 25,633.33 → 26,000 → ไม่เกิน 25,900
      expect(quoteGfinSale(tables, product, 19400, { amount: 200 })).toMatchObject({
        available: true,
        calculation: {
          gfinPriceIn: '25900.00', gfinOver: '2000.00', gfinListDiscount: '0.00', downAmountByFormula: '6475.00',
          downAmountActual: '200.00', financedAmount: '19425.00', netTransferToShop: '22239.00',
        },
      });
    });
    it('ใส่เท่าดาวน์ขั้นต่ำพอดี = ผลเดียวกับดาวน์ขั้นต่ำ', () => {
      // ราคา 25,000 → ขั้นต่ำ 6,475 − 900 = 5,575 → 5,600
      const atMin = quoteGfinSale(tables, product, 25000);
      expect(atMin).toMatchObject({ available: true, calculation: { downAmountActual: '5600.00', financedAmount: '19425.00' } });
      expect(quoteGfinSale(tables, product, 25000, { amount: 5600 })).toMatchObject({
        available: true,
        calculation: { downPct: 25, gfinPriceIn: '25900.00', downAmountByFormula: '6475.00', downAmountActual: '5600.00', financedAmount: '19425.00' },
      });
    });
    it('โหมดเปอร์เซ็นต์กรอกราคาส่งเต็ม (ใบราคา + OVER เต็ม)', () => {
      expect(quoteGfinSale(tables, product, 19400, 30)).toMatchObject({
        available: true,
        calculation: { gfinPriceIn: '25900.00', gfinListPrice: '23900.00', gfinOver: '2000.00', gfinListDiscount: '0.00' },
      });
    });
    it('บอกช่วงเงินที่ใส่ได้ทั้งโหมดบาทและโหมดเปอร์เซ็นต์', () => {
      expect(quoteGfinSale(tables, product, 19400)).toMatchObject({ available: true, downAmountRange: { min: 0, max: 14200 } });
      expect(quoteGfinSale(tables, product, 19400, { amount: 14200 })).toMatchObject({ available: true, downAmountRange: { min: 0, max: 14200 } });
    });
    it('เกินดาวน์สูงสุดหรือต่ำกว่าแผนขั้นต่ำ → คิดไม่ได้ พร้อมบอกช่วงที่ใส่ได้', () => {
      expect(quoteGfinSale(tables, product, 19400, { amount: 14201 })).toEqual({
        available: false, reason: 'เงินดาวน์ใส่ได้ 0 – 14,200 บาท (ดาวน์ 25%–80% ตามเงื่อนไข GFIN)',
      });
      // ราคา 25,000 ส่วนลดดาวน์เหลือ 900 → ต้องวางอย่างน้อย 6,475 − 900 = 5,575 → 5,600
      expect(quoteGfinSale(tables, product, 25000, { amount: 5500 })).toEqual({
        available: false, reason: 'เงินดาวน์ใส่ได้ 5,600 – 19,800 บาท (ดาวน์ 25%–80% ตามเงื่อนไข GFIN)',
      });
      expect(quoteGfinSale(tables, product, 25000, { amount: 5600 })).toMatchObject({ available: true, calculation: { downAmountActual: '5600.00' } });
    });
    it('พิมพ์ศูนย์เกิน (50,000 แทน 5,000) → บอกช่วงเงินดาวน์ ไม่ใช่ "ตรวจสอบราคาขาย"', () => {
      expect(quoteGfinSale(tables, product, 19400, { amount: 50000 })).toEqual({
        available: false, reason: 'เงินดาวน์ใส่ได้ 0 – 14,200 บาท (ดาวน์ 25%–80% ตามเงื่อนไข GFIN)',
      });
    });
    it('จำนวนเงินติดลบหรือไม่ใช่ตัวเลข → คิดไม่ได้', () => {
      for (const amount of [-100, Number.NaN]) {
        expect(quoteGfinSale(tables, product, 19400, { amount })).toEqual({ available: false, reason: 'กรุณาระบุเงินดาวน์ให้ถูกต้อง' });
      }
    });
  });
  it('caps the applied subsidy at the minimum plan like stock and product detail', () => {
    const freeDownTables = {
      ...tables,
      mappings: tables.mappings.map(m => ({ ...m, maxPrice: '20500' })),
      rules: tables.rules.map(r => ({ ...r, minDownPct: 30 })),
    };
    expect(quoteGfinSale(freeDownTables, product, 15000, 40)).toMatchObject({
      available: true,
      calculation: { downDiscount: '7500.00', downDiscountApplied: '6750.00', downAmountActual: '2300.00', financedAmount: '13500.00', netTransferToShop: '15425.00' },
    });
  });
});
