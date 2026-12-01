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
