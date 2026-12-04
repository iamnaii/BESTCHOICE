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

  describe('ดาวน์เป็นบาท (downAmount — สเปค 2026-11-30 · คิดแบบเครื่องมือพนักงาน แบบ ก 4/12/2569)', () => {
    // ดาวน์เพิ่ม = คง 30% แล้วลดราคาที่กรอก GFIN ปัดขึ้นหลัก 500 ⇒ ยอดจัด = ราคาที่กรอก − ปัดขึ้นบาท(ราคาที่กรอก × 30%)
    // ยอดจัดที่ต้องการ = 15,750 − (เงินที่วาง − ดาวน์ขั้นต่ำ) · ราคาที่กรอก = ปัดขึ้นหลัก 500(ยอดจัดที่ต้องการ ÷ 70%) ไม่เกิน 22,500
    it('มากกว่าขั้นต่ำ → ดาวน์ = เท่าที่ส่ง · ยอดจัดตามราคาที่กรอก GFIN', () => {
      // 15,750 − (10,000 − 4,200) = 9,950 ÷ 70% = 14,214.29 → 14,500 · ดาวน์ 4,350 · ยอดจัด 10,150
      expect(quote('19900', { downAmount: 10000 })).toEqual({
        ok: true,
        // ceil(10,150 × 0.179238 = 1,819.27) + 100
        monthlyPayment: 1920,
        downAmount: 10000,
        financedAmount: 10150,
        months: 12,
        minDownAmount: 4200,
        atMinimum: false,
      });
    });

    it('ไม่ลงหลักร้อย → ปัดขึ้น (4,250 → 4,300) · เกินขั้นต่ำแค่ 100 ปัดหลัก 500 แล้วไม่ลด → ค่างวดเท่าแผนขั้นต่ำ', () => {
      // 15,750 − 100 = 15,650 ÷ 70% = 22,357.14 → 22,500 (ราคาส่งเต็ม)
      expect(quote('19900', { downAmount: 4250 })).toMatchObject({
        downAmount: 4300,
        financedAmount: 15750,
        monthlyPayment: 2923,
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

    it('เพดาน 90% ของราคาขาย ปัดลงหลักร้อย (17,910 → 17,900 · ยอดจัด 2,100 · 477) — เมื่อเพดาน GFIN สูงกว่า', () => {
      // maxDownPct 100: เพดาน GFIN = 22,500 − 2,600 = 19,900 > 17,900 ⇒ เพดาน 90% เป็นตัวตรึง
      expect(
        quote('19900', { downAmount: 50000, settings: { ...SETTINGS, maxDownPct: 100 } }),
      ).toMatchObject({
        downAmount: 17900,
        // 15,750 − 13,700 = 2,050 ÷ 70% → 3,000 · ดาวน์ 900 · ยอดจัด 2,100 · ceil(376.40) + 100
        financedAmount: 2100,
        monthlyPayment: 477,
        atMinimum: false,
      });
    });

    it('เพดาน GFIN maxDownPct (80%) ของราคาส่ง: 17,900 → 15,400 (0.8 × 22,500 − ส่วนลดดาวน์ 2,600)', () => {
      // เงินที่วางตรึงที่ 15,400 · 15,750 − 11,200 = 4,550 ÷ 70% = 6,500 · ดาวน์ 1,950 · ยอดจัด 4,550
      const r = quote('19900', { downAmount: 17900 });
      expect(r).toMatchObject({
        ok: true,
        downAmount: 15400,
        financedAmount: 4550,
        // ceil(4,550 × 0.179238 = 815.53) + 100
        monthlyPayment: 916,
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
      // 15,750 − 11,100 = 4,650 ÷ 70% = 6,642.86 → 7,000 · ดาวน์ 2,100 · ยอดจัด 4,900
      expect(quote('19900', { downAmount: 15300 })).toMatchObject({
        downAmount: 15300,
        financedAmount: 4900,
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

    it('เงินที่เพิ่มเท่ายอดจัดขั้นต่ำทั้งก้อน → invalid (รุ่นตั้งดาวน์ขั้นต่ำ 80% · เพดาน GFIN 100%)', () => {
      // ราคาส่ง 22,500 · ยอดจัดขั้นต่ำ 4,500 · ดาวน์ขั้นต่ำ 18,000 · ราคาขาย 26,000 ไม่มีส่วนลด ⇒ วาง 22,500 = เพิ่ม 4,500
      const p = plan({ rules: rules({ minDownPct: 80 }) });
      if (!p.ok) throw new Error('plan failed');
      expect(
        computeShopGfinQuote(p, {
          product: PRODUCT,
          salePrice: new Decimal('26000'),
          settings: { ...SETTINGS, maxDownPct: 100 },
          factor: FACTOR_12,
          downAmount: 30000,
        }),
      ).toEqual({ ok: false, reason: 'invalid', errors: ['เงินดาวน์มากเกินยอดจัดสินเชื่อ GFIN'] });
      // ค่าตั้งจริง (ขั้นต่ำ 30% · เพดาน 80%) ไม่ถึงกรณีนี้ — ตรึงที่ 0.8 × 22,500 = 18,000
      // 15,750 − 11,200 = 4,550 ÷ 70% = 6,500 · ยอดจัด 4,550
      expect(quote('26000', { downAmount: 30000 })).toMatchObject({
        ok: true,
        downAmount: 18000,
        financedAmount: 4550,
        monthlyPayment: 916,
        minDownAmount: 6800,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ (ขั้นต่ำ 0) → ใส่เงินเท่าไรได้ดาวน์เท่านั้น · ยอดจัดตามราคาที่กรอก GFIN', () => {
      // 15,750 − 2,000 = 13,750 ÷ 70% = 19,642.86 → 20,000 · ดาวน์ 6,000 · ยอดจัด 14,000 (1:1 เดิม 13,750)
      expect(quote('15000', { downAmount: 2000 })).toMatchObject({
        downAmount: 2000,
        financedAmount: 14000,
        // ceil(14,000 × 0.179238 = 2,509.33) + 100
        monthlyPayment: 2610,
        minDownAmount: 0,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ ใส่ 100 → ปัดหลัก 500 แล้วไม่ลด → ยอดจัดเท่าแผนขั้นต่ำ 15,750', () => {
      expect(quote('15000', { downAmount: 100 })).toMatchObject({
        downAmount: 100,
        financedAmount: 15750,
        monthlyPayment: 2923,
        minDownAmount: 0,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ ใส่ 0 → แผนขั้นต่ำ (ยอดจัด 15,750) ไม่มีธง', () => {
      expect(quote('15000', { downAmount: 0 })).toEqual(quote('15000'));
    });

    it('เส้นแบ่งฟรีดาวน์: ส่วนลดเท่าดาวน์ขั้นต่ำพอดี (ราคา 15,750 · ส่วนลด 6,750) → ใส่ 1,000 ยอดจัด 15,050', () => {
      // 15,750 − 1,000 = 14,750 ÷ 70% = 21,071.43 → 21,500 · ดาวน์ 6,450
      expect(quote('15750', { downAmount: 1000 })).toMatchObject({
        downAmount: 1000,
        financedAmount: 15050,
        // ceil(15,050 × 0.179238 = 2,697.53) + 100
        monthlyPayment: 2798,
        minDownAmount: 0,
        atMinimum: false,
      });
    });

    it('เกือบฟรีดาวน์ (ราคา 15,800 · ส่วนลด 6,700 < 6,750) → ใส่ 1,000 (เกินขั้นต่ำ 900) ยอดจัด 15,050', () => {
      // 15,750 − 900 = 14,850 ÷ 70% = 21,214.29 → 21,500
      expect(quote('15800', { downAmount: 1000 })).toMatchObject({
        downAmount: 1000,
        financedAmount: 15050,
        monthlyPayment: 2798,
        // ดาวน์ขั้นต่ำ 6,750 − 6,700 = 50 → ปัดขึ้น 100
        minDownAmount: 100,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ราคาต่ำ (12,000 · ส่วนลด 10,500): เพดาน 90% (10,800) ต่ำกว่าเพดาน GFIN (11,200) → ตรึงที่ 10,800', () => {
      expect(quote('12000', { downAmount: 20000 })).toMatchObject({
        ok: true,
        downAmount: 10800,
        // 15,750 − 10,800 = 4,950 ÷ 70% = 7,071.43 → 7,500 · ดาวน์ 2,250 · ยอดจัด 5,250
        financedAmount: 5250,
        // ceil(5,250 × 0.179238 = 941.00) + 100
        monthlyPayment: 1041,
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
      card: { down: 10000, monthly: 1920, months: 12 },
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

  it('เครื่องฟรีดาวน์ ใส่ 100 → ปัดหลัก 500 แล้วไม่ลด ค่างวดเท่าแผนขั้นต่ำ 2,923 (แบบ ก 4/12/2569)', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, new Decimal('15000'), null, 100)).toEqual({
      card: { down: 100, monthly: 2923, months: 12 },
      minDown: 0,
    });
  });

  it('แผนที่เงินดาวน์คิดไม่ได้ (เงินที่เพิ่มเท่ายอดจัดขั้นต่ำ) → ไม่มีกล่องเรท 2 แต่ยังคืนดาวน์ขั้นต่ำ', () => {
    // รุ่นตั้งดาวน์ขั้นต่ำ 80% · เพดาน GFIN 100% · ราคาขาย 26,000 ⇒ ดาวน์ขั้นต่ำ 18,000 · วาง 22,500 = เพิ่ม 4,500 = ยอดจัดขั้นต่ำ
    const wide = { ...ctx(), rules: rules({ minDownPct: 80 }), settings: { ...SETTINGS, maxDownPct: 100 } };
    expect(quoteCardRate2(wide, PRODUCT, new Decimal('26000'), null, 30000)).toEqual({
      card: null,
      minDown: 18000,
    });
    // แผนค่าตั้งต้นของเครื่องเดียวกันยังคิดได้ · ceil(4,500 × 0.179238 = 806.57) + 100
    expect(quoteCardRate2(wide, PRODUCT, new Decimal('26000'), null)).toEqual({
      card: { down: 18000, monthly: 907, months: 12 },
      minDown: 18000,
    });
  });

  it('แผนค่าตั้งต้นคิดไม่ได้ (ไม่มีเรท) → null (ไม่รู้ดาวน์ขั้นต่ำ)', () => {
    const noFactor = { ...ctx(), factors: [] };
    expect(quoteCardRate2(noFactor, PRODUCT, new Decimal('19900'), null, 10000)).toBeNull();
  });
});
