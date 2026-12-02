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

  it('lists variants by model, capacity in GB, then color regardless of their quantity or label', () => {
    const now = new Date('2026-11-30T10:00:00Z');
    const phone = (name: string, model: string, storage: string | null, color: string | null) => ({
      name, model, storage, color, brand: 'Apple', category: 'PHONE_USED',
      stockInDate: now, createdAt: now, costPrice: new Prisma.Decimal(12),
    });
    const older = phone('iPhone 8', 'iPhone 8', '64GB', null);
    const white = phone('iPhone 13 128GB Starlight (สีขาว)', 'iPhone 13', '128GB', 'สีขาว');
    const black = phone('iPhone 13 128GB Midnight (สีดำ)', 'iPhone 13', '128GB', 'สีดำ');
    const larger = phone('iPhone 13', 'iphone 13', '512GB', 'Blue');
    const largest = phone('iPhone 13', 'iPhone 13', '1 TB', 'Blue');
    const unknown = phone('iPhone 13', 'iPhone 13', null, null);
    const pro = phone('iPhone 13 Pro', 'iPhone 13 Pro', '64GB', 'Gold');
    const products = [pro, largest, black, unknown, pro, larger, older, white, black, pro];
    const expected = [
      ['iPhone 8 64GB', 1], [white.name, 1], [black.name, 2],
      // สีอังกฤษบนป้าย = "English (ไทย)" (colorDisplayName · 2 ธ.ค. 2569)
      ['iPhone 13 512GB Blue (สีน้ำเงิน)', 1], ['iPhone 13 1 TB Blue (สีน้ำเงิน)', 1], ['iPhone 13', 1],
      ['iPhone 13 Pro 64GB Gold (สีทอง)', 3],
    ];
    for (const rows of [products, [...products].reverse()]) {
      const [band] = stockAgeBuckets(rows, now);
      expect(band.items.map(({ name, quantity }) => [name, quantity])).toEqual(expected);
      expect(band.count).toBe(products.length);
    }
  });
});
