import Decimal from 'decimal.js';
import { DOWN_PAYMENT_STEP, roundUpToStep } from '@installment/shared';
import {
  calcGfinInstallment,
  findGfinMapping,
  findGfinOverpriceRule,
  resolveGfinDownPct,
} from '../../utils/installment-calc.util';
import type {
  GfinCondition,
  GfinModelMappingRow,
  GfinOverpriceRuleRow,
  GfinRateFactorRow,
  ProductCategoryForGfin,
} from '../../utils/installment-calc.types';
import {
  commissionPctForCategory,
  loadGfinSettings,
  type GfinSettings,
} from '../gfin-config/gfin-settings.util';
import type { SystemConfigReader } from '../../utils/config.util';

/**
 * สูตร "เรท 2" ของหน้าร้าน (เว็บ shop) — ที่เดียวของทั้งหน้ารายละเอียดเครื่อง (`InstallmentPreviewService`)
 * และการ์ดหน้ารวม (`ShopCatalogService`) · สเปค 2026-11-25 หัวข้อ 8
 * ฟังก์ชันในไฟล์นี้ไม่อ่านฐานข้อมูล ยกเว้น `loadShopGfinContext`
 */

type Numeric = { toString(): string };

/** ข้อมูลเครื่องเท่าที่สูตรเรท 2 ใช้ */
export interface ShopGfinProduct {
  brand: string | null;
  model: string;
  storage: string | null;
  category: string;
  deviceOrigin: 'THAI' | 'IMPORTED' | null;
}

export function shopGfinCategory(category: string): ProductCategoryForGfin {
  return category === 'TABLET' ? 'TABLET' : category === 'PHONE_NEW' ? 'PHONE_NEW' : 'PHONE_USED';
}

export function toGfinMappingRows(
  rows: Array<{
    id: string;
    gfinSeries: string;
    gfinVariant: string | null;
    storage: string;
    condition: string;
    maxPrice: Numeric;
    modelMatchPattern: string;
    isActive: boolean;
  }>,
): GfinModelMappingRow[] {
  return rows.map((m) => ({
    id: m.id,
    gfinSeries: m.gfinSeries,
    gfinVariant: m.gfinVariant,
    storage: m.storage,
    condition: m.condition as GfinCondition,
    maxPrice: new Decimal(m.maxPrice.toString()),
    modelMatchPattern: m.modelMatchPattern,
    isActive: m.isActive,
  }));
}

export function toGfinRuleRows(
  rows: Array<{
    id: string;
    label: string;
    seriesPattern: string;
    condition: string;
    allowance: Numeric;
    maxMonths?: number | null;
    minDownPct?: number | null;
    isActive: boolean;
  }>,
): GfinOverpriceRuleRow[] {
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    seriesPattern: r.seriesPattern,
    condition: r.condition as GfinCondition,
    allowance: new Decimal(r.allowance.toString()),
    maxMonths: r.maxMonths ?? null,
    minDownPct: r.minDownPct ?? null,
    isActive: r.isActive,
  }));
}

export function toGfinFactorRow(row: {
  months: number;
  shopCommissionPct: number;
  factor: Numeric;
  feePerInstallment: Numeric;
  isActive: boolean;
}): GfinRateFactorRow {
  return {
    months: row.months,
    shopCommissionPct: Number(row.shopCommissionPct),
    factor: new Decimal(row.factor.toString()),
    feePerInstallment: new Decimal(row.feePerInstallment.toString()),
    isActive: row.isActive,
  };
}

/** งวดตั้งต้นที่ใช้ได้จริง: ตรงในรายการ → ใช้เลย · ไม่ตรง → งวดมากสุดที่ไม่เกิน · ไม่มีเลย → งวดแรก */
export function pickDefaultMonths(wanted: number, allowed: number[]): number {
  if (allowed.length === 0 || allowed.includes(wanted)) return wanted;
  const below = allowed.filter((m) => m <= wanted);
  return below.length > 0 ? below[below.length - 1] : allowed[0];
}

export interface ShopGfinPlan {
  ok: true;
  mapping: GfinModelMappingRow;
  rule: GfinOverpriceRuleRow;
  commissionPct: number;
  /** งวดที่จะคิด (ที่ขอมา หรืองวดตั้งต้น) */
  months: number;
  allowedMonths: number[];
  defaultMonths: number;
  /** ดาวน์ขั้นต่ำของเรท 2 เป็นสัดส่วน (0.30) */
  minDownPct: Decimal;
}

export interface ShopGfinPlanFailure {
  ok: false;
  reason: 'no_gfin_mapping' | 'no_gfin_rule' | 'months_over_max';
  allowedMonths?: number[];
  defaultMonths?: number;
}

/**
 * ขั้นที่ 1 — หาราคากลาง/เงื่อนไขของรุ่น แล้วตัดสินงวดกับดาวน์ขั้นต่ำ
 * `templateMonths` = งวดเรท 2 ของราคากลาง (null = ไม่มี → ใช้เพดานงวดของรุ่น ไม่มีอีก = 12)
 */
export function resolveShopGfinPlan(input: {
  product: ShopGfinProduct;
  settings: GfinSettings;
  mappings: GfinModelMappingRow[];
  rules: GfinOverpriceRuleRow[];
  /** งวดที่มีเรทของ % คอมหมวดนี้ */
  factorMonths: number[];
  templateMonths: number | null;
  /** ไม่ส่ง = งวดตั้งต้น */
  requestedMonths?: number;
}): ShopGfinPlan | ShopGfinPlanFailure {
  const { product, settings } = input;
  const mapping = findGfinMapping(
    {
      brand: product.brand ?? '',
      model: product.model,
      storage: product.storage ?? '',
      category: shopGfinCategory(product.category),
    },
    input.mappings,
  );
  if (!mapping) return { ok: false, reason: 'no_gfin_mapping' };

  const rule = findGfinOverpriceRule(mapping, input.rules);
  // สเปก 2026-11-20 §4: มีราคาแต่ไม่มีเงื่อนไขของรุ่น = ยังคิดไม่ได้
  if (!rule) return { ok: false, reason: 'no_gfin_rule' };

  const allowedMonths = [...new Set(input.factorMonths)]
    .filter((m) => rule.maxMonths == null || m <= rule.maxMonths)
    .sort((a, b) => a - b);
  const defaultMonths = pickDefaultMonths(input.templateMonths ?? rule.maxMonths ?? 12, allowedMonths);
  const months = input.requestedMonths ?? defaultMonths;
  if (rule.maxMonths != null && months > rule.maxMonths) {
    return { ok: false, reason: 'months_over_max', allowedMonths, defaultMonths };
  }

  return {
    ok: true,
    mapping,
    rule,
    commissionPct: commissionPctForCategory(settings, product.category),
    months,
    allowedMonths,
    defaultMonths,
    minDownPct: resolveGfinDownPct(rule, new Decimal(settings.minDownPct).div(100)),
  };
}

export type ShopGfinQuoteResult =
  | {
      ok: true;
      monthlyPayment: number;
      downAmount: number;
      financedAmount: number;
      months: number;
      /** ดาวน์ขั้นต่ำของเรท 2 เป็นบาท = ดาวน์ที่ลูกค้าวางเมื่อดาวน์ขั้นต่ำ (0 = ฟรีดาวน์) */
      minDownAmount: number;
      /** ดาวน์ที่ขอมาต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ */
      atMinimum: boolean;
    }
  | { ok: false; reason: 'no_rate_factor' | 'invalid'; errors?: string[] };

/**
 * เพดานที่ 1 ของเงินดาวน์เรท 2 = 90% ของราคาขายเรท 2 ปัดลงหลักร้อย (สเปค 2026-11-30 หัวข้อ 4)
 * เพดานที่ 2 = `maxDownPct`% ของราคาส่ง − ส่วนลดดาวน์ที่ใช้ ปัดลงหลักร้อย (ดู `computeShopGfinQuote`) — ใช้ตัวที่ต่ำกว่า
 * ด้วยค่าตั้งปัจจุบัน (maxDownPct 80) เพดานที่ 2 ต่ำกว่าเกือบทุกเครื่อง · ยกเว้นเครื่องฟรีดาวน์ที่ราคาขายต่ำกว่า
 * (0.8 − ดาวน์ขั้นต่ำ%) ÷ 0.9 ของราคาส่ง (ขั้นต่ำ 30% ≈ 56%) — ตั้งแต่ส่วนลดถูกตรึงที่ดาวน์ขั้นต่ำ (สเปค 2026-12-01)
 */
const MAX_RATE2_DOWN_RATIO = new Decimal('0.90');

/** ปัดลงเป็นหลักร้อย (ขั้นของดาวน์เรท 2) */
function floorToStep(amount: Decimal): Decimal {
  return amount.div(DOWN_PAYMENT_STEP).floor().mul(DOWN_PAYMENT_STEP);
}

/**
 * ขั้นที่ 2 — คิดดาวน์/ค่างวดของแผน · `factor` = เรทของ (งวดของแผน, % คอมของแผน) ผู้เรียกหามาให้
 * ดาวน์ (เลือกหนึ่ง — `downAmount` ชนะ):
 * - `downAmount` = เงินที่ลูกค้าวางเป็นบาท (สเปค 2026-11-30): ปัดขึ้นหลักร้อย ไม่เกินเพดาน · ไม่เกินดาวน์ขั้นต่ำ = แผนขั้นต่ำ
 *   ตัวเดียวกับค่าตั้งต้น (ดาวน์เท่ากันได้ค่างวดเท่ากัน) · `atMinimum` = เงินที่ส่ง **น้อยกว่า** ดาวน์ขั้นต่ำ
 * - `downPct` เป็นสัดส่วน (0.30) — ต่ำกว่าขั้นต่ำถูกยกขึ้น + `atMinimum` · เกินเพดาน GFIN ตรึงที่ `maxDownPct`
 * - ไม่ส่งทั้งคู่ = ดาวน์ขั้นต่ำ
 * โหมดบาท: **วิธีเครื่องมือพนักงาน** (เจ้าของเลือกแบบ ก 4/12/2569 — ตัวเดียวกับหน้าขาย /pos) — คง % ดาวน์ขั้นต่ำ
 * แล้วลดราคาสินค้าที่กรอก GFIN ปัดขึ้นหลัก 500 ⇒ ค่างวดตรงสัญญาที่ GFIN ออกจริง (เดิม 1:1 ของสเปค 2026-12-01 —
 * ยอดจัดลดเท่าเงินที่เพิ่มพอดี แต่ GFIN ไม่ได้คิดแบบนั้น) · ส่วนลดดาวน์ที่ใช้ยังตรึงที่ดาวน์ตามสูตรของแผนขั้นต่ำ (ใช้คิดเพดาน)
 * เพดานของเงินที่ลูกค้าวาง (โหมดบาท) = ตัวที่ต่ำกว่าของ (1) 90% ของราคาขายเรท 2 ปัดลงหลักร้อย และ
 * (2) เพดานดาวน์ของ GFIN: ดาวน์ที่แจ้ง GFIN ไม่เกิน `settings.maxDownPct`% ของราคาส่ง
 * — ปัดลงหลักร้อย (หน้า GFIN / GfinPanel ของพนักงานรับได้ไม่เกินนี้ ⇒ ค่างวดที่หน้าร้านโชว์ต้องทำสัญญาได้จริง)
 * สรุป: เพดานเรท 2 = ต่ำกว่าของ (ก) 90% ของราคาขายเรท 2 ปัดลงหลักร้อย กับ (ข) `maxDownPct`% ของราคาส่ง
 * − ส่วนลดดาวน์ที่ใช้ ปัดลงหลักร้อย — ด้วยค่าตั้งปัจจุบัน (ข) ต่ำกว่าเกือบทุกเครื่อง (ข้อยกเว้นดู `MAX_RATE2_DOWN_RATIO`)
 * โหมด `downPct` (เว็บรุ่นเก่า) คงสูตรเดิม — บวกส่วนลดเต็ม
 * ผลลัพธ์ไม่มีราคาส่ง/ส่วนลดดาวน์ (ห้ามออกหน้าร้าน)
 */
export function computeShopGfinQuote(
  plan: ShopGfinPlan,
  input: {
    product: ShopGfinProduct;
    salePrice: Decimal;
    settings: GfinSettings;
    factor: GfinRateFactorRow | null;
    downPct?: Decimal;
    downAmount?: number;
  },
): ShopGfinQuoteResult {
  const factor = input.factor;
  if (!factor) return { ok: false, reason: 'no_rate_factor' };

  const calc = (down: { downPct?: Decimal; customerDownAmount?: Decimal; minDownPct?: Decimal }) =>
    calcGfinInstallment({
      installmentPrice: input.salePrice,
      product: {
        brand: input.product.brand ?? '',
        model: input.product.model,
        storage: input.product.storage ?? '',
        category: shopGfinCategory(input.product.category),
      },
      months: plan.months,
      ...down,
      shopCommissionPct: new Decimal(plan.commissionPct),
      contractFee: new Decimal(input.settings.contractFee),
      mapping: plan.mapping,
      overpriceRule: plan.rule,
      // เรท 2 ให้ส่วนเกินราคาเต็มเฉพาะเครื่องไทย — เครื่องนอก/ยังไม่ระบุได้ครึ่งเดียว
      deviceOrigin: input.product.deviceOrigin,
      rateFactor: factor,
    });

  // ส่ง minDownPct ด้วย — ที่ดาวน์ขั้นต่ำผลเท่าเดิม แต่ได้ downDiscountApplied ไว้คิดเพดาน
  const atMin = calc({ downPct: plan.minDownPct, minDownPct: plan.minDownPct });
  if (!atMin.isValid) return { ok: false, reason: 'invalid', errors: atMin.errors };

  let result = atMin;
  let atMinimum = false;
  // เพดานดาวน์ของ GFIN เป็นสัดส่วนของราคาส่ง (0.80)
  const maxDownRatio = new Decimal(input.settings.maxDownPct).div(100);
  if (input.downAmount !== undefined) {
    const cap90 = floorToStep(input.salePrice.mul(MAX_RATE2_DOWN_RATIO));
    // ราคาส่งและส่วนลดดาวน์ไม่ขึ้นกับเงินดาวน์ — ใช้ของแผนขั้นต่ำ
    // ส่วนลดดาวน์ที่ใช้ไม่เกินดาวน์ตามสูตรของแผนขั้นต่ำ (สเปค 2026-12-01) — ค่าจาก calcGfinInstallment เอง
    // ⇒ เพดานเดียวกับช่วงเงินดาวน์ของหน้าขาย (quoteGfinSale)
    const capGfin = floorToStep(atMin.gfinSubmitPrice.mul(maxDownRatio).sub(atMin.downDiscountApplied));
    const target = Decimal.min(roundUpToStep(new Decimal(input.downAmount)), cap90, capGfin);
    // เพดานไม่สูงกว่าแผนขั้นต่ำเกิดได้: ดาวน์ขั้นต่ำ (ค่าตั้งส่วนกลางหรือกติการายรุ่น — ตั้งได้ถึง 80% เท่า maxDownPct)
    // ชนเพดาน GFIN · หรือ 90% ของราคาขายเรท 2 ต่ำกว่าดาวน์ขั้นต่ำ — ถ้าเกิด = แผนขั้นต่ำ
    if (target.lte(atMin.downAmountActual)) {
      atMinimum = new Decimal(input.downAmount).lt(atMin.downAmountActual);
    } else {
      result = calc({ customerDownAmount: target, minDownPct: plan.minDownPct });
      if (result.financedAmount.lte(0)) {
        return { ok: false, reason: 'invalid', errors: ['เงินดาวน์ต้องน้อยกว่าราคาขาย'] };
      }
      if (!result.isValid) return { ok: false, reason: 'invalid', errors: result.errors };
    }
  } else if (input.downPct !== undefined) {
    // เพดานเดียวกับโหมดบาท: % ที่แจ้ง GFIN ไม่เกิน maxDownPct
    const downPct = Decimal.min(input.downPct, maxDownRatio);
    if (input.downPct.lt(plan.minDownPct)) {
      atMinimum = true;
    } else if (downPct.gt(plan.minDownPct)) {
      result = calc({ downPct });
      if (!result.isValid) return { ok: false, reason: 'invalid', errors: result.errors };
    }
  }

  return {
    ok: true,
    monthlyPayment: result.monthlyPayment.toNumber(),
    downAmount: result.downAmountActual.toNumber(),
    financedAmount: result.financedAmount.toNumber(),
    months: plan.months,
    minDownAmount: atMin.downAmountActual.toNumber(),
    atMinimum,
  };
}

// ── หน้ารวมสินค้า: อ่านตั้งค่าครั้งเดียวต่อคำขอ แล้วคิดทุกการ์ดในหน่วยความจำ ──

export interface ShopGfinContext {
  settings: GfinSettings;
  mappings: GfinModelMappingRow[];
  rules: GfinOverpriceRuleRow[];
  /** เรทที่เปิดใช้ทุก (งวด, % คอม) */
  factors: GfinRateFactorRow[];
}

type FindMany<T> = { findMany(args: { where: { deletedAt: null; isActive: true } }): Promise<T[]> };

export type ShopGfinReader = SystemConfigReader & {
  gfinModelMapping: FindMany<Parameters<typeof toGfinMappingRows>[0][number]>;
  gfinOverpriceRule: FindMany<Parameters<typeof toGfinRuleRows>[0][number]>;
  gfinRateFactor: FindMany<Parameters<typeof toGfinFactorRow>[0]>;
};

export async function loadShopGfinContext(prisma: ShopGfinReader): Promise<ShopGfinContext> {
  const where = { deletedAt: null, isActive: true } as const;
  const [settings, mappings, rules, factors] = await Promise.all([
    loadGfinSettings(prisma),
    prisma.gfinModelMapping.findMany({ where }),
    prisma.gfinOverpriceRule.findMany({ where }),
    prisma.gfinRateFactor.findMany({ where }),
  ]);
  return {
    settings,
    mappings: toGfinMappingRows(mappings),
    rules: toGfinRuleRows(rules),
    factors: factors.map(toGfinFactorRow),
  };
}

/** ราคาที่ใช้คิดเรท 2: ราคาขายเรท 2 ของเครื่องถ้ามี ไม่งั้นราคาผ่อน (กติกาเดียวกับหน้ารายละเอียด) */
export function shopGfinSalePrice(p: {
  financePrice?: Numeric | null;
  installmentPrice?: Numeric | null;
}): Decimal | null {
  const finance = p.financePrice != null ? new Decimal(p.financePrice.toString()) : null;
  if (finance && finance.gt(0)) return finance;
  const installment = p.installmentPrice != null ? new Decimal(p.installmentPrice.toString()) : null;
  return installment && installment.gt(0) ? installment : null;
}

/**
 * แผนเรท 2 ที่การ์ดหน้ารวมแสดง — ดาวน์/ค่างวดปัดขึ้นเป็นบาทเต็ม (แบบเดียวกับเรท 1 บนการ์ด)
 * ข้อสังเกตเรื่องคำนวณราคาขายเรท 2 กลับ: ดู `toStorefrontPreview` (installment-preview.service.ts) — หน้ารวมตอนนี้คืน
 * ค่างวดที่เงิน X ของทุกการ์ดในคำขอเดียว ⇒ ข้อเดียวกันใช้ได้ทีละหลายเครื่อง · เรื่องที่รอเจ้าของตัดสินครอบทั้งสองที่
 * ที่ X สูง ดาวน์เรท 2 ของการ์ด = เพดาน (ข) จึงเผย `0.8 × ราคาส่ง − ส่วนลดดาวน์ที่ใช้` ต่อการ์ด — กลุ่มเดียวกับหมายเหตุใน
 * `toStorefrontPreview` (มีอยู่เดิมผ่าน `downPct`) และอยู่ในเรื่องที่รอเจ้าของตัดสิน
 */
export interface CardRate2 {
  down: number;
  monthly: number;
  months: number;
  /** สถานะ ②: เงินที่ลูกค้าใส่ไม่ถึงดาวน์ขั้นต่ำเรท 2 → คิดที่ขั้นต่ำ (มีเฉพาะเมื่อ true) */
  atMinimum?: boolean;
}

/**
 * แผนเรท 2 ของการ์ด (งวดตั้งต้นของเครื่องเสมอ)
 * - ไม่ส่ง `downAmount` = ค่าตั้งต้น (ดาวน์ขั้นต่ำ) = ผลเดียวกับ `/shop/installment-preview?provider=GFIN` ที่ไม่ส่งดาวน์
 * - ส่ง `downAmount` (สถานะ ② — สเปค 2026-11-30) = ที่เงินนั้น = ผลเดียวกับ preview GFIN ที่ส่ง `customDownAmount`
 *   (คำนวณราคากลับได้ทีละหลายเครื่อง — ดูหมายเหตุที่ `CardRate2` / `toStorefrontPreview`)
 * `minDown` = ดาวน์ขั้นต่ำของเรท 2 (ดาวน์ของแผนค่าตั้งต้น · 0 = ฟรีดาวน์) — ใช้นับฟรีดาวน์และตัดรายการ
 * - แผนที่เงินนั้นคิดไม่ได้ (เช่น ยอดจัด ≤ 0) แต่แผนค่าตั้งต้นคิดได้ → `card: null` (ไม่มีกล่องเรท 2) + `minDown` ยังนับ
 * - แผนค่าตั้งต้นคิดไม่ได้ → null (ไม่รู้ดาวน์ขั้นต่ำ)
 */
export function quoteCardRate2(
  ctx: ShopGfinContext,
  product: ShopGfinProduct,
  salePrice: Decimal | null,
  templateMonths: number | null,
  downAmount?: number,
): { card: CardRate2 | null; minDown: number } | null {
  if (!salePrice) return null;
  const commissionPct = commissionPctForCategory(ctx.settings, product.category);
  const factors = ctx.factors.filter((f) => f.isActive && f.shopCommissionPct === commissionPct);
  const plan = resolveShopGfinPlan({
    product,
    settings: ctx.settings,
    mappings: ctx.mappings,
    rules: ctx.rules,
    factorMonths: factors.map((f) => f.months),
    templateMonths,
  });
  if (!plan.ok) return null;
  const quoteAt = (down?: number) =>
    computeShopGfinQuote(plan, {
      product,
      salePrice,
      settings: ctx.settings,
      factor: factors.find((f) => f.months === plan.months) ?? null,
      downAmount: down,
    });
  const quote = quoteAt(downAmount);
  if (!quote.ok) {
    if (downAmount === undefined) return null;
    // แผนที่เงิน X คิดไม่ได้ — แผนค่าตั้งต้นคิดได้ = ยังรู้ดาวน์ขั้นต่ำ (นับฟรีดาวน์ / ตัดรายการ)
    const base = quoteAt();
    return base.ok ? { card: null, minDown: Math.ceil(base.minDownAmount) } : null;
  }
  return {
    card: {
      down: Math.ceil(quote.downAmount),
      monthly: Math.ceil(quote.monthlyPayment),
      months: quote.months,
      ...(quote.atMinimum ? { atMinimum: true } : {}),
    },
    minDown: Math.ceil(quote.minDownAmount),
  };
}
