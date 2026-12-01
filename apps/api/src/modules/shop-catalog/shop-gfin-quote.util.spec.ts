import Decimal from 'decimal.js';
import { GFIN_SETTINGS_DEFAULTS, type GfinSettings } from '../gfin-config/gfin-settings.util';
import {
  computeShopGfinQuote,
  pickDefaultMonths,
  quoteCardRate2,
  resolveShopGfinPlan,
  toGfinFactorRow,
  toGfinMappingRows,
  toGfinRuleRows,
  type ShopGfinContext,
  type ShopGfinProduct,
} from './shop-gfin-quote.util';

// ตัวอย่างเดียวกับ installment-preview.service.spec.ts "GFIN: returns canonical worked example"
const SETTINGS: GfinSettings = { ...GFIN_SETTINGS_DEFAULTS, minDownPct: 30 };
const PRODUCT: ShopGfinProduct = {
  brand: 'Apple',
  model: 'iPhone 14 Pro',
  storage: '128GB',
  category: 'PHONE_USED',
  deviceOrigin: 'THAI',
};
const MAPPINGS = toGfinMappingRows([
  {
    id: 'm1',
    gfinSeries: 'iPhone 14',
    gfinVariant: 'Pro',
    storage: '128GB',
    condition: 'HAND_2',
    maxPrice: '21500',
    modelMatchPattern: 'iPhone 14 Pro',
    isActive: true,
  },
]);
const rules = (over: Record<string, unknown> = {}) =>
  toGfinRuleRows([
    {
      id: 'r1',
      label: 'iPhone 14 มือ 2',
      seriesPattern: 'iPhone 14|iPhone 15',
      condition: 'HAND_2',
      allowance: '1000',
      isActive: true,
      ...over,
    },
  ]);
const FACTOR_12 = toGfinFactorRow({
  months: 12,
  shopCommissionPct: 15,
  factor: '0.179238',
  feePerInstallment: '100',
  isActive: true,
});

function plan(over: Partial<Parameters<typeof resolveShopGfinPlan>[0]> = {}) {
  return resolveShopGfinPlan({
    product: PRODUCT,
    settings: SETTINGS,
    mappings: MAPPINGS,
    rules: rules(),
    factorMonths: [12],
    templateMonths: null,
    ...over,
  });
}

describe('pickDefaultMonths', () => {
  it('ตรงในรายการ → ใช้เลย · ไม่ตรง → งวดมากสุดที่ไม่เกิน · ต่ำกว่าทุกตัว → งวดแรก', () => {
    expect(pickDefaultMonths(12, [10, 12, 15])).toBe(12);
    expect(pickDefaultMonths(15, [10, 12])).toBe(12);
    expect(pickDefaultMonths(6, [10, 12])).toBe(10);
    expect(pickDefaultMonths(12, [])).toBe(12);
  });
});

describe('resolveShopGfinPlan', () => {
  it('ไม่มีราคากลางของรุ่น → no_gfin_mapping', () => {
    const r = plan({ product: { ...PRODUCT, model: 'iPhone 8' } });
    expect(r).toEqual({ ok: false, reason: 'no_gfin_mapping' });
  });

  it('มีราคากลางแต่ไม่มีเงื่อนไขของรุ่น → no_gfin_rule', () => {
    expect(plan({ rules: [] })).toEqual({ ok: false, reason: 'no_gfin_rule' });
  });

  it('งวดตั้งต้น = งวดของราคากลาง ถ้าไม่มีใช้เพดานของรุ่น · ดาวน์ขั้นต่ำจากค่าตั้ง', () => {
    const r = plan({ factorMonths: [10, 12, 15], templateMonths: 15, rules: rules({ maxMonths: 12 }) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.allowedMonths).toEqual([10, 12]);
    expect(r.defaultMonths).toBe(12);
    expect(r.months).toBe(12);
    expect(r.commissionPct).toBe(15);
    expect(r.minDownPct.toString()).toBe('0.3');
  });

  it('ขอเกินเพดานงวดของรุ่น → months_over_max พร้อมงวดที่เลือกได้', () => {
    const r = plan({ factorMonths: [10, 12, 15], rules: rules({ maxMonths: 12 }), requestedMonths: 15 });
    expect(r).toEqual({ ok: false, reason: 'months_over_max', allowedMonths: [10, 12], defaultMonths: 12 });
  });

  it('เงื่อนไขของรุ่นตั้งดาวน์ขั้นต่ำเอง → ใช้ค่านั้นแทนค่าตั้ง', () => {
    const r = plan({ rules: rules({ minDownPct: 25 }) });
    expect(r.ok && r.minDownPct.toString()).toBe('0.25');
  });
});

describe('computeShopGfinQuote', () => {
  const quote = (salePrice: string, over: Record<string, unknown> = {}) => {
    const p = plan();
    if (!p.ok) throw new Error('plan failed');
    return computeShopGfinQuote(p, {
      product: PRODUCT,
      salePrice: new Decimal(salePrice),
      settings: SETTINGS,
      factor: FACTOR_12,
      ...over,
    });
  };

  it('ตัวอย่างหลัก: ราคา 19,900 → ดาวน์ 4,200 ผ่อน 2,923 × 12 · ดาวน์ขั้นต่ำ 4,200', () => {
    // ราคาส่ง 22,500 · ดาวน์ตามสูตร 6,750 − ส่วนต่าง 2,600 = 4,150 → ปัดขึ้นหลักร้อย 4,200
    expect(quote('19900')).toEqual({
      ok: true,
      monthlyPayment: 2923,
      downAmount: 4200,
      financedAmount: 15750,
      months: 12,
      minDownAmount: 4200,
      atMinimum: false,
    });
  });

  it('ส่วนต่างราคาครอบดาวน์ทั้งก้อน → ดาวน์ 0 (ฟรีดาวน์) ค่างวดเท่าเดิม', () => {
    // ราคา 15,000 → ส่วนต่าง 7,500 ≥ ดาวน์ตามสูตร 6,750
    expect(quote('15000')).toMatchObject({ ok: true, downAmount: 0, monthlyPayment: 2923, months: 12 });
  });

  it('ไม่ส่ง % ดาวน์ = ดาวน์ขั้นต่ำ · ส่งต่ำกว่าขั้นต่ำ = ยกขึ้นเป็นขั้นต่ำ + atMinimum', () => {
    expect(quote('19900', { downPct: new Decimal('0.10') })).toEqual({
      ...quote('19900'),
      atMinimum: true,
    });
  });

  it('ส่ง % ดาวน์สูงกว่าขั้นต่ำ → ดาวน์เพิ่ม ยอดจัดลด', () => {
    const r = quote('19900', { downPct: new Decimal('0.50') });
    // ดาวน์ตามสูตร 11,250 − 2,600 = 8,650 → 8,700 · ยอดจัด 11,250
    expect(r).toMatchObject({ ok: true, downAmount: 8700, financedAmount: 11250 });
  });

  it('ส่ง % เกินเพดาน GFIN (maxDownPct 80%) → ตรึงที่ 80% (0.9 ได้แผนเดียวกับ 0.8)', () => {
    expect(quote('19900', { downPct: new Decimal('0.9') })).toEqual(
      quote('19900', { downPct: new Decimal('0.8') }),
    );
  });

  it('ไม่มีเรทของงวดนั้น → no_rate_factor', () => {
    expect(quote('19900', { factor: null })).toEqual({ ok: false, reason: 'no_rate_factor' });
  });

  it('เรทไม่ตรงงวดของแผน → invalid พร้อมข้อความ', () => {
    const r = quote('19900', { factor: { ...FACTOR_12, months: 10 } });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toBe('invalid');
    expect(!r.ok && r.errors?.length).toBeGreaterThan(0);
  });

  describe('ดาวน์เป็นบาท (downAmount — สเปค 2026-11-30)', () => {
    it('มากกว่าขั้นต่ำ → ดาวน์ = เท่าที่ส่ง · ยอดจัด = ราคาขาย − ดาวน์', () => {
      expect(quote('19900', { downAmount: 10000 })).toEqual({
        ok: true,
        monthlyPayment: 1875,
        downAmount: 10000,
        financedAmount: 9900,
        months: 12,
        minDownAmount: 4200,
        atMinimum: false,
      });
    });

    it('ไม่ลงหลักร้อย → ปัดขึ้น (4,250 → 4,300 · 2,897)', () => {
      expect(quote('19900', { downAmount: 4250 })).toMatchObject({
        downAmount: 4300,
        financedAmount: 15600,
        monthlyPayment: 2897,
        atMinimum: false,
      });
    });

    it('ต่ำกว่าขั้นต่ำ → แผนขั้นต่ำ + atMinimum · ปัดแล้วชนขั้นต่ำก็นับว่าต่ำกว่า (4,150 < 4,200)', () => {
      for (const down of [2000, 4150]) {
        expect(quote('19900', { downAmount: down })).toEqual({ ...quote('19900'), atMinimum: true });
      }
    });

    it('เท่าขั้นต่ำพอดี → แผนขั้นต่ำตัวเดียวกับค่าตั้งต้น ไม่มีธง (ดาวน์เท่ากันได้ค่างวดเท่ากัน)', () => {
      expect(quote('19900', { downAmount: 4200 })).toEqual(quote('19900'));
    });

    it('เพดาน 90% ของราคาขาย ปัดลงหลักร้อย (17,910 → 17,900 · ยอดจัด 2,000 · 459) — เมื่อเพดาน GFIN สูงกว่า', () => {
      // maxDownPct 100: เพดาน GFIN = 22,500 − 2,600 = 19,900 > 17,900 ⇒ เพดาน 90% เป็นตัวตรึง
      expect(
        quote('19900', { downAmount: 50000, settings: { ...SETTINGS, maxDownPct: 100 } }),
      ).toMatchObject({
        downAmount: 17900,
        financedAmount: 2000,
        monthlyPayment: 459,
        atMinimum: false,
      });
    });

    it('เพดาน GFIN maxDownPct (80%) ของราคาส่ง: 17,900 → 15,400 · ดาวน์ที่แจ้ง GFIN 18,000 = 80% · เท่าแผน downPct 0.80', () => {
      // ราคาส่ง 22,500 · ส่วนลดดาวน์ 2,600 · 0.8 × 22,500 − 2,600 = 15,400 (เดิมได้ 17,900 / 459 = แจ้ง GFIN 20,500 = 91.1%)
      const r = quote('19900', { downAmount: 17900 });
      expect(r).toEqual(quote('19900', { downPct: new Decimal('0.80') }));
      expect(r).toMatchObject({
        ok: true,
        downAmount: 15400,
        financedAmount: 4500,
        monthlyPayment: 907,
        atMinimum: false,
      });
      expect(quote('19900', { downAmount: 50000 })).toEqual(r);
    });

    it('เพดาน GFIN กับเครื่องฟรีดาวน์ (ราคา 15,000 · ส่วนลด 7,500 · ดาวน์ขั้นต่ำ 6,750): 13,500 → 11,200', () => {
      // สเปค 2026-12-01: ส่วนลดที่บวกเข้าดาวน์ที่แจ้ง GFIN = min(7,500, 6,750) = 6,750
      // เพดาน = 0.8 × 22,500 − 6,750 = 11,250 → ปัดลง 11,200 · แจ้ง GFIN 17,950 ≤ 18,000 · ยอดจัด 4,550
      const r = quote('15000', { downAmount: 13500 });
      expect(r).toMatchObject({
        ok: true,
        downAmount: 11200,
        financedAmount: 4550,
        // ceil(4,550 × 0.179238 = 815.53) + 100
        monthlyPayment: 916,
        atMinimum: false,
      });
      expect(r).toEqual(quote('15000', { downAmount: 11200 }));
      if (!r.ok) throw new Error('quote failed');
      expect(r.downAmount + 6750).toBeLessThanOrEqual(0.8 * 22500);
    });

    it('ต่ำกว่าเพดานทั้งสอง → ไม่เปลี่ยน (15,300 ได้ 15,300)', () => {
      expect(quote('19900', { downAmount: 15300 })).toMatchObject({
        downAmount: 15300,
        financedAmount: 4600,
        atMinimum: false,
      });
    });

    it('เพดาน GFIN ปัดลงหลักร้อย: ราคา 19,950 (ส่วนลด 2,550) เพดานดิบ 15,450 → 15,400 ไม่ใช่ 15,500', () => {
      // 0.8 × 22,500 − 2,550 = 15,450 → ปัดลง 15,400 · แจ้ง GFIN 15,400 + 2,550 = 17,950 ≤ 18,000
      // แผน downPct 0.80 ให้ดาวน์ 15,450 (ไม่ปัด) — ไม่ใช่ตัวเทียบ · เทียบกับแผนที่เงิน 15,400 ตรง ๆ (ต่ำกว่าเพดาน ไม่ถูกตรึง)
      const at15400 = quote('19950', { downAmount: 15400 });
      for (const downAmount of [20000, 15450]) {
        const r = quote('19950', { downAmount });
        expect(r).toMatchObject({
          ok: true,
          downAmount: 15400,
          financedAmount: 4550,
          atMinimum: false,
        });
        expect(r).toEqual(at15400);
        if (!r.ok) throw new Error('quote failed');
        expect(r.downAmount + 2550).toBeLessThanOrEqual(0.8 * 22500);
      }
    });

    it('ยอดจัด ≤ 0 → invalid (ราคาขาย 26,000 สูงกว่าราคาส่ง 22,500 · เพดาน GFIN 100% ⇒ ดาวน์ 22,500)', () => {
      expect(
        quote('26000', { downAmount: 30000, settings: { ...SETTINGS, maxDownPct: 100 } }),
      ).toEqual({ ok: false, reason: 'invalid', errors: ['เงินดาวน์ต้องน้อยกว่าราคาขาย'] });
      // ค่าตั้งจริง (80%) ไม่ถึงกรณีนี้ — ตรึงที่ 0.8 × 22,500 = 18,000 · ยอดจัด 4,500
      expect(quote('26000', { downAmount: 30000 })).toMatchObject({
        ok: true,
        downAmount: 18000,
        financedAmount: 4500,
        monthlyPayment: 907,
        minDownAmount: 6800,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ (ขั้นต่ำ 0) → ใส่เงินเท่าไรได้ดาวน์เท่านั้น · ยอดจัดลด 1:1 (สเปค 2026-12-01)', () => {
      // ยอดจัดแผนขั้นต่ำ 15,750 − 2,000 = 13,750 (เดิม 13,000 — ส่วนลดเกินขั้นต่ำ 750 ถูกใช้ทั้งก้อน)
      expect(quote('15000', { downAmount: 2000 })).toMatchObject({
        downAmount: 2000,
        financedAmount: 13750,
        // ceil(13,750 × 0.179238 = 2,464.52) + 100
        monthlyPayment: 2565,
        minDownAmount: 0,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ ใส่ 100 → ยอดจัด 15,650 (แผนขั้นต่ำ 15,750 − 100 · เดิม 14,900)', () => {
      expect(quote('15000', { downAmount: 100 })).toMatchObject({
        downAmount: 100,
        financedAmount: 15650,
        // ceil(15,650 × 0.179238 = 2,805.07) + 100
        monthlyPayment: 2906,
        minDownAmount: 0,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ ใส่ 0 → แผนขั้นต่ำ (ยอดจัด 15,750) ไม่มีธง', () => {
      expect(quote('15000', { downAmount: 0 })).toEqual(quote('15000'));
    });

    it('เส้นแบ่งฟรีดาวน์: ส่วนลดเท่าดาวน์ขั้นต่ำพอดี (ราคา 15,750 · ส่วนลด 6,750) → ใส่ 1,000 ยอดจัด 14,750', () => {
      expect(quote('15750', { downAmount: 1000 })).toMatchObject({
        downAmount: 1000,
        financedAmount: 14750,
        // ceil(14,750 × 0.179238 = 2,643.76) + 100
        monthlyPayment: 2744,
        minDownAmount: 0,
        atMinimum: false,
      });
    });

    it('เกือบฟรีดาวน์ (ราคา 15,800 · ส่วนลด 6,700 < 6,750) → ส่วนลดเต็มเหมือนเดิม: ใส่ 1,000 ยอดจัด 14,800', () => {
      expect(quote('15800', { downAmount: 1000 })).toMatchObject({
        downAmount: 1000,
        financedAmount: 14800,
        // ceil(14,800 × 0.179238 = 2,652.72) + 100
        monthlyPayment: 2753,
        // ดาวน์ขั้นต่ำ 6,750 − 6,700 = 50 → ปัดขึ้น 100
        minDownAmount: 100,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ราคาต่ำ (12,000 · ส่วนลด 10,500): เพดาน 90% (10,800) ต่ำกว่าเพดาน GFIN (11,200) → ตรึงที่ 10,800', () => {
      expect(quote('12000', { downAmount: 20000 })).toMatchObject({
        ok: true,
        downAmount: 10800,
        // 22,500 − 6,750 − 10,800
        financedAmount: 4950,
        // ceil(4,950 × 0.179238 = 887.23) + 100
        monthlyPayment: 988,
        atMinimum: false,
      });
    });

    it('ส่งทั้ง downPct และ downAmount → ใช้ downAmount', () => {
      expect(quote('19900', { downPct: new Decimal('0.50'), downAmount: 10000 })).toMatchObject({
        downAmount: 10000,
      });
    });
  });
});

describe('quoteCardRate2', () => {
  const ctx = (): ShopGfinContext => ({
    settings: SETTINGS,
    mappings: MAPPINGS,
    rules: rules(),
    factors: [FACTOR_12],
  });

  it('ไม่ส่งเงินดาวน์ → แผนค่าตั้งต้น · minDown = ดาวน์ของแผนนั้น · ไม่มีธง', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, new Decimal('19900'), null)).toEqual({
      card: { down: 4200, monthly: 2923, months: 12 },
      minDown: 4200,
    });
  });

  it('ส่งเงินดาวน์ → แผนที่เงินนั้น · minDown ยังเป็นของแผนค่าตั้งต้น', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, new Decimal('19900'), null, 10000)).toEqual({
      card: { down: 10000, monthly: 1875, months: 12 },
      minDown: 4200,
    });
  });

  it('เงินดาวน์ต่ำกว่าขั้นต่ำ → แผนขั้นต่ำ + atMinimum', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, new Decimal('19900'), null, 2000)).toEqual({
      card: { down: 4200, monthly: 2923, months: 12, atMinimum: true },
      minDown: 4200,
    });
  });

  it('ไม่มีราคาขาย → null', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, null, null, 2000)).toBeNull();
  });

  it('เครื่องฟรีดาวน์ ใส่ 100 → ยอดจัดลด 1:1 ค่างวด 2,906 (สเปค 2026-12-01)', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, new Decimal('15000'), null, 100)).toEqual({
      card: { down: 100, monthly: 2906, months: 12 },
      minDown: 0,
    });
  });

  it('แผนที่เงินดาวน์คิดไม่ได้ (ยอดจัด ≤ 0) → ไม่มีกล่องเรท 2 แต่ยังคืนดาวน์ขั้นต่ำ', () => {
    // ราคาขาย 26,000 สูงกว่าราคาส่ง 22,500 · เพดาน GFIN 100% ⇒ ดาวน์ 22,500 = ราคาส่ง → ยอดจัด 0
    const wide = { ...ctx(), settings: { ...SETTINGS, maxDownPct: 100 } };
    expect(quoteCardRate2(wide, PRODUCT, new Decimal('26000'), null, 30000)).toEqual({
      card: null,
      minDown: 6800,
    });
    // แผนค่าตั้งต้นของเครื่องเดียวกันยังคิดได้
    expect(quoteCardRate2(wide, PRODUCT, new Decimal('26000'), null)).toEqual({
      card: { down: 6800, monthly: 2923, months: 12 },
      minDown: 6800,
    });
  });

  it('แผนค่าตั้งต้นคิดไม่ได้ (ไม่มีเรท) → null (ไม่รู้ดาวน์ขั้นต่ำ)', () => {
    const noFactor = { ...ctx(), factors: [] };
    expect(quoteCardRate2(noFactor, PRODUCT, new Decimal('19900'), null, 10000)).toBeNull();
  });
});
