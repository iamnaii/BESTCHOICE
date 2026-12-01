import Decimal from 'decimal.js';
import {
  calcGfinInstallment,
  findGfinMapping,
  findGfinOverpriceRule,
  findGfinRateFactor,
  resolveGfinDownPct,
  type GfinCalcOutput,
  type GfinDeviceOrigin,
  type GfinModelMappingRow,
  type GfinOverpriceRuleRow,
  type GfinRateFactorRow,
  type ModelQuoteGfinContext,
  type ProductCategoryForGfin,
} from '@installment/shared';
import { pickDefaultMonths, type MonthOption } from './monthsOptions';

// ── shapes ของ API ตั้งค่า GFIN (GET /gfin-config/*) ──────────────────────────────
export interface MaxPriceApi {
  id: string;
  gfinSeries: string;
  gfinVariant: string | null;
  storage: string;
  condition: 'HAND_1' | 'HAND_2';
  maxPrice: string;
  modelMatchPattern: string;
  isActive: boolean;
}
export interface OverpriceApi {
  id: string;
  label: string;
  seriesPattern: string;
  condition: 'HAND_1' | 'HAND_2';
  allowance: string;
  maxMonths?: number | null;
  /** ดาวน์ขั้นต่ำ % ของกลุ่มรุ่น (เต็มร้อย) — null/ไม่มี = ใช้ค่าตั้ง GFIN */
  minDownPct?: number | null;
  isActive: boolean;
}
export interface RateFactorApi {
  id: string;
  months: number;
  shopCommissionPct: number;
  factor: string;
  feePerInstallment: string;
  isActive: boolean;
}
export interface GfinSettingsApi {
  minDownPct: number;
  maxDownPct: number;
  downStepPct: number;
  contractFee: number;
  commissionPctByCategory: { PHONE: number; TABLET: number };
  /** เวอร์ชันใบเงื่อนไข G Finn เช่น "6.5" — API รุ่นก่อน PR 1 ไม่ส่ง */
  sheetVersion?: string | null;
  /** วันเริ่มใช้ใบเงื่อนไข YYYY-MM-DD */
  sheetEffectiveDate?: string | null;
}
export interface GfinTables {
  mappings: MaxPriceApi[];
  rules: OverpriceApi[];
  factors: RateFactorApi[];
  settings: GfinSettingsApi;
}

export interface GfinQuoteInput {
  product: {
    brand: string;
    model: string;
    storage: string | null;
    category: string;
    /**
     * ที่มาเครื่อง — GFIN ให้ OVER เต็มเฉพาะเครื่องไทย · เครื่องนอก/ยังไม่ระบุ (null) ได้ครึ่งเดียว
     * ไม่ส่งมา (undefined) = OVER เต็มตามเดิม — หน้าจอที่มีข้อมูลเครื่องต้องส่งค่าจริงเสมอ
     */
    deviceOrigin?: GfinDeviceOrigin | null;
  };
  installmentPrice: number;
  months: number;
  /** % ดาวน์ที่แจ้ง GFIN เช่น 25 — ไม่ปัดทศนิยม (จำนวนเงินที่พิมพ์แปลงเป็น % เต็มความละเอียด ⇒ ดาวน์ที่แจ้ง = ยอดที่พิมพ์) */
  downPct: number;
  /**
   * ดาวน์ขั้นต่ำของรุ่น (% เต็ม เช่น 25) — ส่วนลดดาวน์ที่ใช้ไม่เกินราคาส่ง × ค่านี้ ⇒ เครื่องฟรีดาวน์: ดาวน์ที่เพิ่มลดยอดจัด 1:1
   * เหมือนหน้าร้าน (คำตัดสินเจ้าของ 2026-12-01) · ไม่ส่ง = ส่วนลดเต็ม (ผลเดิม) · `resolveGfinQuote` ส่งให้เสมอ
   */
  minDownPct?: number;
  /** % คอมมิชชั่นที่ร้านเลือก เช่น 15 */
  commissionPct: number;
}

export type GfinQuote =
  | {
      available: false;
      reason: 'unsupported_category' | 'no_mapping' | 'no_rule' | 'no_factor';
      maxMonths: number | null;
      monthsOptions: MonthOption[];
    }
  | {
      available: true;
      result: GfinCalcOutput;
      mapping: MaxPriceApi;
      rule: OverpriceApi | null;
      /** เรทที่ใช้ (งวด + %คอม ที่เลือก) — โชว์ในรายละเอียดการคำนวณ */
      factor: RateFactorApi;
      maxMonths: number | null;
      monthsOptions: MonthOption[];
    };

/** หมวดสินค้าของเรา → หมวดที่ GFIN รับ (มือถือใหม่/มือสอง/iPad) · อื่น ๆ = ไม่รับ */
export function gfinCategoryOf(category: string): ProductCategoryForGfin | null {
  if (category === 'PHONE_NEW' || category === 'PHONE_USED' || category === 'TABLET') {
    return category;
  }
  return null;
}

/** % คอมมิชชั่นตั้งต้นตามหมวด — iPad ใช้ค่า TABLET, ที่เหลือใช้ค่ามือถือ */
export function defaultCommissionPct(settings: GfinSettingsApi, category: string): number {
  return category === 'TABLET'
    ? settings.commissionPctByCategory.TABLET
    : settings.commissionPctByCategory.PHONE;
}

function toMappingRow(m: MaxPriceApi): GfinModelMappingRow {
  return { ...m, maxPrice: new Decimal(m.maxPrice) };
}
function toRuleRow(r: OverpriceApi): GfinOverpriceRuleRow {
  return {
    ...r,
    allowance: new Decimal(r.allowance),
    maxMonths: r.maxMonths ?? null,
    minDownPct: r.minDownPct ?? null,
  };
}
/**
 * ดาวน์ขั้นต่ำ GFIN ของเครื่องนี้ เป็นเต็มร้อย (30) — กติกา OVER ของรุ่นก่อน ไม่มีแล้วใช้ค่าตั้ง GFIN
 * (เงื่อนไข GFIN v6.5: iPhone 17 / 18 / Air มือ 1 = 30% · มือ 2 = ค่าตั้ง 25%) · หมวดที่ไม่รับ / รุ่นไม่อยู่ในใบราคา = ค่าตั้ง
 */
export function gfinMinDownPctFor(tables: GfinTables, product: GfinQuoteInput['product']): number {
  const category = gfinCategoryOf(product.category);
  if (!category) return tables.settings.minDownPct;
  const mappingRow = findGfinMapping(
    { brand: product.brand, model: product.model, storage: product.storage ?? '', category },
    tables.mappings.map(toMappingRow),
  );
  const ruleRow = mappingRow ? findGfinOverpriceRule(mappingRow, tables.rules.map(toRuleRow)) : null;
  return resolveGfinDownPct(ruleRow, new Decimal(tables.settings.minDownPct).div(100)).mul(100).toNumber();
}

/**
 * งวดสูงสุดของกติกา OVER ของเครื่องนี้ — งวดเรท 2 ตั้งต้นเมื่อราคากลางไม่ได้ตั้งงวดเอง (กติกาเดียวกับ `buildModelQuote`)
 * null = หมวดไม่รับ / ไม่อยู่ในใบราคา / ไม่มีกติกาหรือกติกาไม่จำกัดงวด
 */
export function gfinMaxMonthsFor(tables: GfinTables, product: GfinQuoteInput['product']): number | null {
  const category = gfinCategoryOf(product.category);
  if (!category) return null;
  const mappingRow = findGfinMapping(
    { brand: product.brand, model: product.model, storage: product.storage ?? '', category },
    tables.mappings.map(toMappingRow),
  );
  const ruleRow = mappingRow ? findGfinOverpriceRule(mappingRow, tables.rules.map(toRuleRow)) : null;
  return ruleRow?.maxMonths ?? null;
}

function toFactorRow(f: RateFactorApi): GfinRateFactorRow {
  return {
    months: f.months,
    shopCommissionPct: f.shopCommissionPct,
    factor: new Decimal(f.factor),
    feePerInstallment: new Decimal(f.feePerInstallment),
    isActive: f.isActive,
  };
}

/**
 * ค่างวด GFIN ของเครื่องนี้ตามค่าที่เลือก (งวด · % ดาวน์ · % คอม) + ตัวเลือกงวดทั้งหมดพร้อมค่างวด
 * (ใช้ทำ dropdown "N งวด · ผ่อนเดือนละ X" แบบหน้าขอสินเชื่อของ GFIN)
 * งวดที่เกิน "ผ่อนสูงสุด" ของซีรีส์/สภาพ (กฎ OVER) ไม่โผล่ในตัวเลือก
 */
export function buildGfinQuote(tables: GfinTables, input: GfinQuoteInput): GfinQuote {
  const category = gfinCategoryOf(input.product.category);
  if (!category) {
    return { available: false, reason: 'unsupported_category', maxMonths: null, monthsOptions: [] };
  }
  const product = {
    brand: input.product.brand,
    model: input.product.model,
    storage: input.product.storage ?? '',
    category,
  };
  const mappingRows = tables.mappings.map(toMappingRow);
  const mappingRow = findGfinMapping(product, mappingRows);
  if (!mappingRow) {
    return { available: false, reason: 'no_mapping', maxMonths: null, monthsOptions: [] };
  }
  const mapping = tables.mappings.find((m) => m.id === mappingRow.id)!;
  const ruleRow = findGfinOverpriceRule(mappingRow, tables.rules.map(toRuleRow));
  // สเปก 2026-11-20 §4: มีราคาแต่ไม่มีเงื่อนไขของรุ่น = ยังคิดไม่ได้
  if (!ruleRow) {
    return { available: false, reason: 'no_rule', maxMonths: null, monthsOptions: [] };
  }
  const rule = tables.rules.find((r) => r.id === ruleRow.id) ?? null;
  const maxMonths = ruleRow.maxMonths ?? null;

  const factorRows = tables.factors.map(toFactorRow);
  const installmentPrice = new Decimal(input.installmentPrice);
  const downPct = new Decimal(input.downPct).div(100);
  const minDownPct = input.minDownPct != null ? new Decimal(input.minDownPct).div(100) : undefined;
  const shopCommissionPct = new Decimal(input.commissionPct);
  const contractFee = new Decimal(tables.settings.contractFee);

  const quoteFor = (months: number, rateFactor: GfinRateFactorRow) =>
    calcGfinInstallment({
      installmentPrice,
      product,
      months,
      downPct,
      minDownPct,
      shopCommissionPct,
      contractFee,
      mapping: mappingRow,
      overpriceRule: ruleRow,
      deviceOrigin: input.product.deviceOrigin,
      rateFactor,
    });

  const monthsOptions: MonthOption[] = factorRows
    .filter(
      (f) =>
        f.isActive &&
        f.shopCommissionPct === input.commissionPct &&
        (maxMonths == null || f.months <= maxMonths),
    )
    .sort((a, b) => a.months - b.months)
    .map((f) => ({ months: f.months, monthly: quoteFor(f.months, f).monthlyPayment.toNumber() }));

  const selected = findGfinRateFactor(factorRows, input.months, input.commissionPct);
  if (!selected || (maxMonths != null && input.months > maxMonths)) {
    return { available: false, reason: 'no_factor', maxMonths, monthsOptions };
  }

  const factor = tables.factors.find(
    (f) => f.isActive && f.months === input.months && f.shopCommissionPct === input.commissionPct,
  )!;
  return {
    available: true,
    result: quoteFor(input.months, selected),
    mapping,
    rule,
    factor,
    maxMonths,
    monthsOptions,
  };
}

/**
 * ตาราง GFIN ของเว็บ → บริบทของ `buildModelQuote` (สเปค 2026-11-19 ข้อ 5 — การ์ดราคาขายหน้าเพิ่มสินค้า)
 * ดาวน์ขั้นต่ำของตั้งค่าเป็น % เต็ม (25) → สัดส่วน (0.25) · คอมตามหมวด (มือถือ 15 · iPad 5)
 */
export function toModelQuoteGfinContext(tables: GfinTables, category: string): ModelQuoteGfinContext {
  return {
    mappings: tables.mappings.map(toMappingRow),
    rules: tables.rules.map(toRuleRow),
    rateFactors: tables.factors.map(toFactorRow),
    settingMinDownPct: new Decimal(tables.settings.minDownPct).div(100),
    commissionPct: defaultCommissionPct(tables.settings, category),
    contractFee: new Decimal(tables.settings.contractFee),
  };
}

/**
 * ใบราคา GFIN มีรุ่นนี้ไหม — ตัดสินจากตารางรุ่นอย่างเดียว (ไม่ขึ้นกับว่ากรอกราคาแล้วหรือยัง)
 * null = ยังตัดสินไม่ได้ (หมวดไม่รับ / ข้อมูลรุ่นไม่ครบ)
 */
export function hasGfinMapping(
  product: { brand: string; model: string; storage?: string | null; category: string },
  tables: GfinTables,
): boolean | null {
  const category = gfinCategoryOf(product.category);
  if (!category || !product.brand || !product.model) return null;
  return (
    findGfinMapping(
      { brand: product.brand, model: product.model, storage: product.storage ?? '', category },
      tables.mappings.map(toMappingRow),
    ) !== null
  );
}

export interface ResolvedGfin {
  /** null = ไม่มีงวดให้เลือกเลย (ตารางเรทว่าง / คิดไม่ได้) */
  months: number | null;
  downPct: number;
  /** ดาวน์ขั้นต่ำของรุ่นนี้ (เต็มร้อย) — กติกา OVER ก่อน ไม่มีแล้วค่าตั้ง GFIN · ตัวเลือก % ในการ์ดเริ่มที่ค่านี้ */
  minDownPct: number;
  commissionPct: number;
  quote: GfinQuote;
}

export interface GfinOverrides {
  months: number | null;
  downPct: number | null;
  commissionPct: number | null;
  /** งวดเรท 2 ของราคากลาง (หน้าสินค้า) — แท็บทดลองคำนวณส่ง null */
  templateMonths?: number | null;
}

/**
 * ประกอบใบเสนอ GFIN ของเครื่องหนึ่งเครื่อง — ตัวเดียวของหน้าสินค้า (การ์ด · สติกเกอร์ · สรุปส่งลูกค้า) และแท็บทดลองคำนวณ
 * (สเปก 2026-11-20 §6.4 — ห้ามเรียก buildGfinQuote ตรง เพราะดาวน์/งวดตั้งต้นต้องมาจากกติกาของรุ่น)
 * ดาวน์ = ที่ผู้ใช้เลือก ไม่งั้นขั้นต่ำของรุ่น (ส่วนลดดาวน์ที่ใช้ไม่เกินดาวน์ขั้นต่ำ — เครื่องฟรีดาวน์ 1:1 เหมือนหน้าร้าน) · งวด = ที่ผู้ใช้เลือก → งวดเรท 2 ของราคากลาง → ผ่อนสูงสุดของกติกา → 12
 * งวดที่ได้ไม่มีเรท → ถอยตาม pickDefaultMonths: งวดที่ใหญ่สุดที่ไม่เกินงวดที่ต้องการในตัวเลือกที่มี · ไม่มีเลยก็งวดที่น้อยสุด
 */
export function resolveGfinQuote(
  tables: GfinTables,
  product: GfinQuoteInput['product'],
  salePrice: number,
  overrides: GfinOverrides,
): ResolvedGfin {
  const commissionPct = overrides.commissionPct ?? defaultCommissionPct(tables.settings, product.category);
  const minDownPct = gfinMinDownPctFor(tables, product);
  const downPct = overrides.downPct ?? minDownPct;
  const preferred =
    overrides.months ?? overrides.templateMonths ?? gfinMaxMonthsFor(tables, product) ?? 12;
  let months: number | null = preferred;
  const base = { product, installmentPrice: salePrice, downPct, minDownPct, commissionPct };
  let quote = buildGfinQuote(tables, { ...base, months: preferred });
  if (!quote.available && quote.reason === 'no_factor') {
    months = pickDefaultMonths(
      quote.monthsOptions.map((o) => o.months),
      preferred,
    );
    if (months != null) {
      quote = buildGfinQuote(tables, { ...base, months });
    }
  }
  return { months: quote.available ? months : null, downPct, minDownPct, commissionPct, quote };
}
