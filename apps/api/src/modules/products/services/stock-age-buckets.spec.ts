import { Prisma } from '@prisma/client';
import { stockAgeBuckets } from './stock-age-buckets';

describe('ready-stock age bands', () => {
  it('counts units and product variants from the same receipt-date boundaries', () => {
    const now = new Date('2026-11-30T10:00:00Z');
    const products = [0, 15, 16, 30, 31, 60, 61, 90, 91].map((days, i) => ({
      name: 'iPhone 13',
      brand: 'Apple',
      model: 'iPhone 13',
      storage: '128GB',
      color: i === 2 ? 'Blue' : 'Pink',
      category: 'PHONE_USED' as const,
      stockInDate: i === 8 ? null : new Date(+now - days * 86400000),
      createdAt: new Date(+now - 120 * 86400000),
      costPrice: new Prisma.Decimal(12),
    }));
    const bands = stockAgeBuckets(products, now);
    expect(bands.map((b) => b.count)).toEqual([2, 2, 2, 2, 1]);
    expect(bands[0].items).toHaveLength(1);
    expect(bands[1].items).toHaveLength(2);
    for (const band of bands) {
      expect(band.items.reduce((sum, item) => sum + item.quantity, 0)).toBe(band.count);
      expect(band.value).toBe(band.count * 12);
      expect(band.items.every((item) => !('costPrice' in item))).toBe(true);
    }
  });
});
