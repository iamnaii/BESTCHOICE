import Decimal from 'decimal.js';
import { calcGfinInstallment, findGfinMapping, findGfinOverpriceRule, resolveGfinDownPct } from './installment-calc';
import { DOWN_PAYMENT_STEP, roundUpToStep } from './installment-rounding';
import type { GfinDeviceOrigin, GfinModelMappingRow, GfinOverpriceRuleRow, GfinRateFactorRow, ProductCategoryForGfin } from './installment-calc.types';

export interface GfinSaleTables {
  mappings: Array<Omit<GfinModelMappingRow, 'maxPrice'> & { maxPrice: string }>;
  rules: Array<Omit<GfinOverpriceRuleRow, 'allowance' | 'minDownPct' | 'maxMonths'> & { allowance: string; minDownPct?: number | null; maxMonths?: number | null }>;
  factors: Array<Omit<GfinRateFactorRow, 'factor' | 'feePerInstallment'> & { factor: string; feePerInstallment: string }>;
  settings: { minDownPct: number; maxDownPct: number; downStepPct: number; contractFee: number; commissionPctByCategory: { PHONE: number; TABLET: number } };
}

/** Immutable monetary snapshot. Version 2 posts the whole-baht GFIN settlement; version 1 retains its original satang. */
export interface GfinSaleCalculation {
  version: 1 | 2;
  mappingId: string;
  ruleId: string;
  deviceOrigin: GfinDeviceOrigin | null;
  saleNetAmount: string;
  downPct: number;
  shopCommissionPct: number;
  gfinSubmitPrice: string;
  downDiscount: string;
  downDiscountApplied: string;
  downAmountByFormula: string;
  /**
   * ค่าที่พนักงานกรอกในฟอร์มขอสินเชื่อ GFIN (แบบ ก 4/12/2569) — ใบราคา · ราคาที่กรอก (= ใบราคา + OVER − ส่วนลด) · OVER · ส่วนลด
   * ไม่มีในสแนปช็อตที่บันทึกก่อนฟีเจอร์นี้
   */
  gfinListPrice?: string;
  gfinPriceIn?: string;
  gfinOver?: string;
  gfinListDiscount?: string;
  downAmountActual: string;
  financedAmount: string;
  shopCommissionAmount: string;
  contractFee: string;
  grossTransferToShop: string;
  netTransferToShop: string;
}

export function isGfinCompany(name: string | undefined): boolean {
  return name?.trim().toUpperCase() === 'GFIN';
}

/** เงินดาวน์ที่ลูกค้าวางเป็นบาทที่ใส่ได้ (หลักร้อย) — ดาวน์ตามสัญญาต้องอยู่ในช่วงดาวน์ขั้นต่ำ–สูงสุดของ GFIN */
export interface GfinDownAmountRange {
  min: number;
  max: number;
}

/** เลือกดาวน์ได้สองแบบ: เปอร์เซ็นต์ (ตามขั้นที่ตั้งไว้) หรือเงินที่ลูกค้าวางเป็นบาท (ชนะเปอร์เซ็นต์) */
export type GfinDownSelection = number | { pct?: number; amount?: number };

const formatBaht = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Uses the same calculator as the product quote; settlement does not depend on the term. */
export function quoteGfinSale(
  tables: GfinSaleTables,
  product: { brand: string; model: string; storage?: string | null; category: string; deviceOrigin?: GfinDeviceOrigin | null },
  saleNetAmount: number,
  selection?: GfinDownSelection,
):
  | { available: false; reason: string }
  | { available: true; calculation: GfinSaleCalculation; downOptions: number[]; downAmountRange: GfinDownAmountRange } {
  const unavailable = (reason: string) => ({ available: false as const, reason });
  const selectedDownPct = typeof selection === 'number' ? selection : selection?.pct;
  const customerDownAmount = typeof selection === 'object' ? selection.amount : undefined;
  if (customerDownAmount !== undefined && (!Number.isFinite(customerDownAmount) || customerDownAmount < 0)) {
    return unavailable('กรุณาระบุเงินดาวน์ให้ถูกต้อง');
  }
  if (!['PHONE_NEW', 'PHONE_USED', 'TABLET'].includes(product.category)) return unavailable('สินค้าหมวดนี้ไม่รองรับ GFIN');
  if (!Number.isFinite(saleNetAmount) || saleNetAmount <= 0) return unavailable('กรุณาระบุราคาขายให้ถูกต้อง');
  const device = { ...product, storage: product.storage ?? '', category: product.category as ProductCategoryForGfin };
  const mapping = findGfinMapping(device, tables.mappings.map(m => ({ ...m, maxPrice: new Decimal(m.maxPrice) })));
  if (!mapping) return unavailable('ยังไม่มีราคากลาง GFIN สำหรับรุ่นนี้');
  const rule = findGfinOverpriceRule(mapping, tables.rules.map(r => ({ ...r, minDownPct: r.minDownPct ?? null, maxMonths: r.maxMonths ?? null, allowance: new Decimal(r.allowance) })));
  if (!rule) return unavailable('ยังไม่มีเงื่อนไข GFIN สำหรับรุ่นนี้');
  const settings = tables.settings;
  const minDown = resolveGfinDownPct(rule, new Decimal(settings.minDownPct).div(100)).mul(100).toNumber();
  const downOptions: number[] = [];
  for (let pct = minDown; pct <= settings.maxDownPct; pct += Math.max(1, settings.downStepPct)) downOptions.push(pct);
  const pctMode = customerDownAmount === undefined;
  const selectedPct = selectedDownPct ?? minDown;
  if (pctMode && !downOptions.includes(selectedPct)) return unavailable('เปอร์เซ็นต์ดาวน์ไม่ตรงเงื่อนไข GFIN กรุณาเลือกใหม่');
  const commission = product.category === 'TABLET' ? settings.commissionPctByCategory.TABLET : settings.commissionPctByCategory.PHONE;
  const factor = tables.factors.find(f => f.isActive && f.shopCommissionPct === commission && (rule.maxMonths == null || f.months <= rule.maxMonths));
  if (!factor) return unavailable('ยังไม่มีเรท GFIN ที่ใช้งานได้สำหรับรุ่นนี้');
  const result = calcGfinInstallment({
    product: device, installmentPrice: new Decimal(saleNetAmount), months: factor.months,
    downPct: new Decimal(selectedPct).div(100), shopCommissionPct: new Decimal(commission), contractFee: new Decimal(settings.contractFee),
    customerDownAmount: pctMode ? undefined : new Decimal(customerDownAmount),
    minDownPct: new Decimal(minDown).div(100),
    mapping, overpriceRule: rule, deviceOrigin: product.deviceOrigin ?? null,
    rateFactor: { ...factor, factor: new Decimal(factor.factor), feePerInstallment: new Decimal(factor.feePerInstallment) },
  });
  const priceRefused = () => unavailable('ราคาหรือเงื่อนไขไม่รองรับการขาย GFIN กรุณาตรวจสอบราคาขาย');
  if (result.priceAboveSubmit) return priceRefused();
  // ช่วงเงินที่วางได้: ดาวน์ตามสัญญา (เงินที่วาง + ส่วนลดดาวน์ที่ใช้) อยู่ระหว่างดาวน์ขั้นต่ำกับ maxDownPct ของราคาส่ง
  // ต่ำสุดปัดขึ้นหลักร้อย · สูงสุดปัดลง (เงินที่ใส่ถูกปัดขึ้นหลักร้อยก่อนคิด ⇒ ปัดขึ้นแล้วต้องไม่เกินสูงสุด)
  const minAmount = roundUpToStep(
    Decimal.max(result.gfinSubmitPrice.mul(minDown).div(100).sub(result.downDiscountApplied), 0),
  ).toNumber();
  const maxAmount = result.gfinSubmitPrice.mul(settings.maxDownPct).div(100).sub(result.downDiscountApplied)
    .div(DOWN_PAYMENT_STEP).floor().mul(DOWN_PAYMENT_STEP).toNumber();
  const downAmountRange = { min: minAmount, max: maxAmount };
  if (!pctMode && (result.downAmountActual.lt(minAmount) || result.downAmountActual.gt(maxAmount))) {
    return unavailable(
      maxAmount < minAmount
        ? 'ราคานี้ใส่เงินดาวน์เป็นบาทไม่ได้ กรุณาเลือกเปอร์เซ็นต์ดาวน์'
        : `เงินดาวน์ใส่ได้ ${formatBaht(minAmount)} – ${formatBaht(maxAmount)} บาท (ดาวน์ ${minDown}%–${settings.maxDownPct}% ตามเงื่อนไข GFIN)`,
    );
  }
  // ตรวจหลังช่วงเงิน — ใส่เงินเกินเพดาน ตัวคำนวณนับยอดโอนติดลบเป็น error (isValid = false)
  // ⇒ ต้องได้ข้อความช่วงเงินก่อน ไม่ใช่ "ตรวจสอบราคาขาย" (ราคาส่ง/ส่วนลดดาวน์ไม่ขึ้นกับเงินดาวน์)
  if (!result.isValid || result.netTransferToShop.lt(0)) return priceRefused();
  const downPct = pctMode ? selectedPct : result.downPct.mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  return { available: true, downOptions, downAmountRange, calculation: {
    version: 2, mappingId: mapping.id, ruleId: rule.id, deviceOrigin: product.deviceOrigin ?? null,
    saleNetAmount: new Decimal(saleNetAmount).toFixed(2), downPct, shopCommissionPct: commission,
    gfinSubmitPrice: result.gfinSubmitPrice.toFixed(2), downDiscount: result.downDiscount.toFixed(2),
    downDiscountApplied: result.downDiscountApplied.toFixed(2),
    downAmountByFormula: result.downAmountByFormula.toFixed(2),
    gfinListPrice: result.gfinListPrice.toFixed(2), gfinPriceIn: result.gfinPriceIn.toFixed(2),
    gfinOver: result.gfinOver.toFixed(2), gfinListDiscount: result.gfinListDiscount.toFixed(2),
    downAmountActual: result.downAmountActual.toFixed(2),
    financedAmount: result.financedAmount.toFixed(2), shopCommissionAmount: result.shopCommissionAmount.toFixed(2),
    contractFee: result.contractFee.toFixed(2), grossTransferToShop: result.netTransferToShop.plus(result.contractFee).toFixed(2),
    netTransferToShop: result.netTransferToShop.toFixed(2),
  } };
}
