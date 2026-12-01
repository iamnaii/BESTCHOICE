import { describe, it, expect } from 'vitest';
import {
  buildGfinQuote,
  defaultCommissionPct,
  gfinCategoryOf,
  gfinMinDownPctFor,
  resolveGfinQuote,
  type GfinTables,
} from './gfinQuote';
import { pickDefaultMonths } from './monthsOptions';

// ตารางราคา GFIN 15 ส.ค. 2569: iPhone 15 128GB มือ 1 = 23,000 · OVER 1,000 · ผ่อนสูงสุด 12
const tables: GfinTables = {
  mappings: [
    {
      id: 'm15',
      gfinSeries: 'iPhone 15',
      gfinVariant: null,
      storage: '128GB',
      condition: 'HAND_1',
      maxPrice: '23000',
      modelMatchPattern: 'iPhone 15',
      isActive: true,
    },
  ],
  rules: [
    {
      id: 'r15',
      label: 'iPhone 15 มือ 1',
      seriesPattern: 'iPhone 15',
      condition: 'HAND_1',
      allowance: '1000',
      maxMonths: 12,
      isActive: true,
    },
  ],
  factors: [
    { id: 'f10', months: 10, shopCommissionPct: 15, factor: '0.200952', feePerInstallment: '100', isActive: true },
    { id: 'f12', months: 12, shopCommissionPct: 15, factor: '0.179238', feePerInstallment: '100', isActive: true },
    { id: 'f15', months: 15, shopCommissionPct: 15, factor: '0.1467', feePerInstallment: '100', isActive: true },
    { id: 'f12c5', months: 12, shopCommissionPct: 5, factor: '0.16', feePerInstallment: '100', isActive: true },
    { id: 'f8off', months: 8, shopCommissionPct: 15, factor: '0.23', feePerInstallment: '100', isActive: false },
  ],
  settings: {
    minDownPct: 25,
    maxDownPct: 80,
    downStepPct: 5,
    contractFee: 100,
    commissionPctByCategory: { PHONE: 15, TABLET: 5 },
  },
};
const iphone15 = { brand: 'Apple', model: 'iPhone 15', storage: '128GB', category: 'PHONE_NEW' };

describe('buildGfinQuote', () => {
  it('มีราคาในใบราคาแต่ไม่มีกติกาของรุ่น → no_rule', () => {
    const q = buildGfinQuote({ ...tables, rules: [] }, {
      product: iphone15,
      installmentPrice: 25000,
      months: 12,
      downPct: 25,
      commissionPct: 15,
    });
    expect(q).toEqual({ available: false, reason: 'no_rule', maxMonths: null, monthsOptions: [] });
  });

  it('12 งวด ดาวน์ 25% คอม 15 → 3,327/เดือน ลูกค้าดาวน์จริง 1,900 · ตัวเลือกงวด [10, 12] (15 ถูกตัดโดยผ่อนสูงสุด 12, 8 ปิดใช้งาน)', () => {
    const q = buildGfinQuote(tables, {
      product: iphone15,
      installmentPrice: 19900,
      months: 12,
      downPct: 25,
      commissionPct: 15,
    });
    expect(q.available).toBe(true);
    if (!q.available) return;
    expect(q.result.gfinSubmitPrice.toNumber()).toBe(24000);
    expect(q.result.downAmountActual.toNumber()).toBe(1900);
    expect(q.result.monthlyPayment.toNumber()).toBe(3327);
    expect(q.result.netTransferToShop.toNumber()).toBe(20600);
    expect(q.maxMonths).toBe(12);
    expect(q.monthsOptions.map((o) => o.months)).toEqual([10, 12]);
    expect(q.monthsOptions[1].monthly).toBe(3327);
    // ceil(18000 × 0.200952 = 3617.14) = 3618 + 100
    expect(q.monthsOptions[0].monthly).toBe(3718);
  });

  it('เครื่องนอก → OVER ครึ่งเดียว (ราคาส่ง 23,500) ทั้งค่างวดที่เลือกและตัวเลือกงวด · เครื่องไทย/ไม่ส่งมา = เต็ม', () => {
    const imported = buildGfinQuote(tables, {
      product: { ...iphone15, deviceOrigin: 'IMPORTED' },
      installmentPrice: 19900,
      months: 12,
      downPct: 25,
      commissionPct: 15,
    });
    expect(imported.available).toBe(true);
    if (!imported.available) return;
    expect(imported.result.allowanceApplied.toNumber()).toBe(500);
    expect(imported.result.gfinSubmitPrice.toNumber()).toBe(23500);
    expect(imported.result.downAmountActual.toNumber()).toBe(2300); // 5,875 − 3,600 = 2,275 → ปัดขึ้นหลักร้อย
    expect(imported.result.monthlyPayment.toNumber()).toBe(3260);
    expect(imported.monthsOptions.find((o) => o.months === 12)?.monthly).toBe(3260);

    const unknown = buildGfinQuote(tables, {
      product: { ...iphone15, deviceOrigin: null },
      installmentPrice: 19900,
      months: 12,
      downPct: 25,
      commissionPct: 15,
    });
    expect(unknown.available && unknown.result.gfinSubmitPrice.toNumber()).toBe(23500);

    const thai = buildGfinQuote(tables, {
      product: { ...iphone15, deviceOrigin: 'THAI' },
      installmentPrice: 19900,
      months: 12,
      downPct: 25,
      commissionPct: 15,
    });
    expect(thai.available && thai.result.monthlyPayment.toNumber()).toBe(3327);
  });

  it('คอม 5% ใช้เรทคนละชุด: ceil(18000 × 0.16) + 100 = 2,980', () => {
    const q = buildGfinQuote(tables, {
      product: iphone15,
      installmentPrice: 19900,
      months: 12,
      downPct: 25,
      commissionPct: 5,
    });
    expect(q.available).toBe(true);
    if (!q.available) return;
    expect(q.result.monthlyPayment.toNumber()).toBe(2980);
    expect(q.result.shopCommissionAmount.toNumber()).toBe(900);
  });

  it('รุ่นไม่อยู่ในตาราง (Samsung) → no_mapping', () => {
    const q = buildGfinQuote(tables, {
      product: { brand: 'Samsung', model: 'Galaxy S24', storage: '256GB', category: 'PHONE_USED' },
      installmentPrice: 18900,
      months: 12,
      downPct: 25,
      commissionPct: 15,
    });
    expect(q).toMatchObject({ available: false, reason: 'no_mapping', monthsOptions: [] });
  });

  it('งวดที่เลือกไม่มีเรท → no_factor พร้อมตัวเลือกงวดที่มีให้เลือกใหม่', () => {
    const q = buildGfinQuote(tables, {
      product: iphone15,
      installmentPrice: 19900,
      months: 6,
      downPct: 25,
      commissionPct: 15,
    });
    expect(q.available).toBe(false);
    if (q.available) return;
    expect(q.reason).toBe('no_factor');
    expect(q.monthsOptions.map((o) => o.months)).toEqual([10, 12]);
  });

  it('หมวดที่ GFIN ไม่รับ (ACCESSORY) → unsupported_category', () => {
    const q = buildGfinQuote(tables, {
      product: { brand: 'Apple', model: 'AirPods', storage: null, category: 'ACCESSORY' },
      installmentPrice: 5900,
      months: 12,
      downPct: 25,
      commissionPct: 15,
    });
    expect(q).toMatchObject({ available: false, reason: 'unsupported_category' });
  });
});

describe('gfinCategoryOf / defaultCommissionPct / pickDefaultMonths', () => {
  it('แมปหมวดสินค้าเป็นหมวดของ GFIN', () => {
    expect(gfinCategoryOf('PHONE_NEW')).toBe('PHONE_NEW');
    expect(gfinCategoryOf('PHONE_USED')).toBe('PHONE_USED');
    expect(gfinCategoryOf('TABLET')).toBe('TABLET');
    expect(gfinCategoryOf('ACCESSORY')).toBeNull();
  });

  it('คอมตั้งต้น: iPad 5 · มือถือ 15', () => {
    expect(defaultCommissionPct(tables.settings, 'TABLET')).toBe(5);
    expect(defaultCommissionPct(tables.settings, 'PHONE_USED')).toBe(15);
  });

  it('pickDefaultMonths: มี 12 → 12 · ไม่มี → ตัวใหญ่สุดที่ไม่เกิน 12 · ไม่มีเลย → ตัวแรก · ว่าง → null', () => {
    expect(pickDefaultMonths([6, 9, 12, 18])).toBe(12);
    expect(pickDefaultMonths([6, 10, 15])).toBe(10);
    expect(pickDefaultMonths([15, 18])).toBe(15);
    expect(pickDefaultMonths([])).toBeNull();
  });
});

describe('gfinMinDownPctFor — ดาวน์ขั้นต่ำของเครื่อง (กติกา OVER ก่อน ไม่มีแล้วค่าตั้ง)', () => {
  const tables30: GfinTables = { ...tables, rules: [{ ...tables.rules[0], minDownPct: 30 }] };

  it('กติกาของรุ่นตั้ง 30 → 30', () => {
    expect(gfinMinDownPctFor(tables30, iphone15)).toBe(30);
  });

  it('กติกาไม่ตั้ง → ค่าตั้ง 25 · รุ่นไม่อยู่ในใบราคา / หมวดที่ไม่รับ → ค่าตั้ง', () => {
    expect(gfinMinDownPctFor(tables, iphone15)).toBe(25);
    expect(
      gfinMinDownPctFor(tables30, { brand: 'Samsung', model: 'Galaxy S24', storage: '256GB', category: 'PHONE_USED' }),
    ).toBe(25);
    expect(gfinMinDownPctFor(tables30, { brand: 'Apple', model: 'AirPods', storage: null, category: 'ACCESSORY' })).toBe(25);
  });
});

describe('resolveGfinQuote — ตัวเดียวของหน้าสินค้าและแท็บทดลองคำนวณ', () => {
  const none = { months: null, downPct: null, commissionPct: null };

  it('ไม่ส่งค่าเอง → ดาวน์ขั้นต่ำของรุ่น (ค่ากลาง 25) · งวด = ผ่อนสูงสุดของกติกา (12) · คอมมือถือ 15', () => {
    const r = resolveGfinQuote(tables, iphone15, 25000, none);
    expect(r).toMatchObject({ months: 12, downPct: 25, minDownPct: 25, commissionPct: 15 });
    expect(r.quote.available).toBe(true);
  });

  it('กติกาของรุ่นตั้งดาวน์ 30 → ดาวน์เริ่ม 30', () => {
    const t30: GfinTables = { ...tables, rules: [{ ...tables.rules[0], minDownPct: 30 }] };
    expect(resolveGfinQuote(t30, iphone15, 25000, none)).toMatchObject({ downPct: 30, minDownPct: 30 });
  });

  it('งวดของราคากลางมาก่อนผ่อนสูงสุดของกติกา · ค่าที่ผู้ใช้เลือกมาก่อนทั้งหมด', () => {
    expect(resolveGfinQuote(tables, iphone15, 25000, { ...none, templateMonths: 10 }).months).toBe(10);
    expect(resolveGfinQuote(tables, iphone15, 25000, { ...none, months: 10, templateMonths: 12 }).months).toBe(10);
  });

  it('งวดที่เลือกไม่มีเรท → ถอยไปงวดที่ใหญ่สุดที่ไม่เกินงวดที่เลือก (pickDefaultMonths) — 13 → 12', () => {
    const r = resolveGfinQuote(tables, iphone15, 25000, { ...none, months: 13 });
    expect(r.months).toBe(12);
    expect(r.quote.available).toBe(true);
  });

  it('งวดที่เลือกต่ำกว่าทุกตัวเลือก → ถอยไปงวดน้อยสุดที่มีเรท (ไม่นับเรทที่ปิดใช้) — 9 → 10', () => {
    const r = resolveGfinQuote(tables, iphone15, 25000, { ...none, months: 9 });
    expect(r.months).toBe(10);
    expect(r.quote.available).toBe(true);
  });

  it('ไม่มีกติกาของรุ่น → no_rule และ months = null', () => {
    const r = resolveGfinQuote({ ...tables, rules: [] }, iphone15, 25000, none);
    expect(r.months).toBeNull();
    expect(r.quote).toMatchObject({ available: false, reason: 'no_rule' });
  });
});

describe('resolveGfinQuote — เครื่องฟรีดาวน์ ดาวน์ที่เพิ่มลดยอดจัด 1:1 เหมือนหน้าร้าน (คำตัดสินเจ้าของ 2026-12-01)', () => {
  // ราคาส่ง 24,000 · ขาย 16,000 → ส่วนลดดาวน์ 8,000 ≥ ดาวน์ขั้นต่ำ 25% = 6,000 (ฟรีดาวน์)
  const none = { months: null, downPct: null, commissionPct: null };
  const freeDownAt = (downPct: number | null) =>
    resolveGfinQuote(tables, iphone15, 16000, { ...none, downPct });

  it('ดาวน์ขั้นต่ำ → ผลเดิม: แจ้ง GFIN 6,000 · ลูกค้าจ่าย 0 · ยอดจัด 18,000', () => {
    const r = freeDownAt(null);
    if (!r.quote.available) throw new Error('quote unavailable');
    expect(r.quote.result.downAmountByFormula.toNumber()).toBe(6000);
    expect(r.quote.result.downAmountActual.toNumber()).toBe(0);
    expect(r.quote.result.financedAmount.toNumber()).toBe(18000);
    expect(r.quote.result.monthlyPayment.toNumber()).toBe(3327);
  });

  it('เลือก 40% → แจ้ง GFIN 9,600 · ลูกค้าจ่าย 3,600 (เดิม 1,600) · ส่วนลดที่ใช้ 6,000', () => {
    const r = freeDownAt(40);
    if (!r.quote.available) throw new Error('quote unavailable');
    expect(r.quote.result.downAmountByFormula.toNumber()).toBe(9600);
    expect(r.quote.result.downDiscountApplied.toNumber()).toBe(6000);
    // ปัดขึ้นหลักร้อย(9,600 − 6,000)
    expect(r.quote.result.downAmountActual.toNumber()).toBe(3600);
    expect(r.quote.result.financedAmount.toNumber()).toBe(14400);
    // ceil(14,400 × 0.179238 = 2,581.03) + 100
    expect(r.quote.result.monthlyPayment.toNumber()).toBe(2682);
  });

  it('พิมพ์จำนวนเงินดาวน์ 8,000 (ส่งเป็น % เต็มความละเอียด) → แจ้ง GFIN 8,000 พอดี · ลูกค้าจ่าย 2,000', () => {
    const r = freeDownAt((8000 / 24000) * 100);
    if (!r.quote.available) throw new Error('quote unavailable');
    expect(r.quote.result.downAmountByFormula.toNumber()).toBe(8000);
    expect(r.quote.result.downAmountActual.toNumber()).toBe(2000);
    expect(r.quote.result.financedAmount.toNumber()).toBe(16000);
    // ceil(16,000 × 0.179238 = 2,867.81) + 100
    expect(r.quote.result.monthlyPayment.toNumber()).toBe(2968);
  });

  it('เครื่องไม่ฟรีดาวน์ (ขาย 19,900 · ส่วนลด 4,100 < 6,000) เลือก 40% → ส่วนลดเต็มตามเดิม', () => {
    const r = resolveGfinQuote(tables, iphone15, 19900, { ...none, downPct: 40 });
    if (!r.quote.available) throw new Error('quote unavailable');
    expect(r.quote.result.downDiscountApplied.toNumber()).toBe(4100);
    // ปัดขึ้นหลักร้อย(9,600 − 4,100)
    expect(r.quote.result.downAmountActual.toNumber()).toBe(5500);
  });
});
