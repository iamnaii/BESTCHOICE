// ราคา 3 ช่องของเครื่องที่ตรวจรับ (ตรวจรับเป็นตาราง — เจ้าของ 3/12 "ราคาต้องขึ้น 3 ราคาอัตโนมัติ เหมือนตอนเพิ่มเครื่อง"):
// ค้นราคากลางด้วยกุญแจเดียวกับหน้าเพิ่มเครื่อง (ยี่ห้อ · รุ่น · หมวด · ไทย/นอก · ความจุ · ประกันศูนย์ของมือสอง)
// แล้วเติมลงทุกเครื่องที่กุญแจตรงกัน ด้วยกติกา mergeTemplate ตัวเดียวกัน — ช่องที่แก้เองคงไว้ ช่องอัตโนมัติเปลี่ยนตามราคากลาง
import type { ReceivingPriceFields, ReceivingUnitForm } from './types';
import { isAccessoryUnit, isUsedUnit } from './receiving-flow.util';
import {
  editedKeys,
  mergeTemplate,
  type PriceFields,
  type PriceKey,
} from '@/pages/ProductCreatePage/utils/priceCard';

export const unitPriceFields = (u: ReceivingUnitForm): PriceFields => ({
  cash: u.sellingPrice,
  bc: u.installmentPrice,
  finance: u.financePrice,
});

export const withUnitPriceFields = (u: ReceivingUnitForm, f: PriceFields): ReceivingUnitForm => ({
  ...u,
  sellingPrice: f.cash,
  installmentPrice: f.bc,
  financePrice: f.finance,
});

/**
 * query string ของ `GET /pricing-templates/lookup` สำหรับเครื่องนี้ — null = ยังค้นไม่ได้
 * (อุปกรณ์เสริม · ไม่มียี่ห้อ/รุ่น · มือสองที่ยังไม่เลือกประกันศูนย์ — ราคามือสองต่างกันตามประกัน)
 */
export function templateLookupQuery(u: ReceivingUnitForm): string | null {
  if (isAccessoryUnit(u) || !u.brand || !u.model || !u.category) return null;
  if (isUsedUnit(u) && u.warrantyExpired === null) return null;
  return new URLSearchParams({
    brand: u.brand,
    model: u.model,
    category: u.category,
    deviceOrigin: u.deviceOrigin || 'UNSPECIFIED',
    ...(u.storage ? { storage: u.storage } : {}),
    ...(isUsedUnit(u) ? { hasWarranty: String(!u.warrantyExpired) } : {}),
  }).toString();
}

/**
 * คำตอบของการค้นราคากลางต่อกุญแจ: ราคา 3 ช่อง (พบ) · null (ไม่พบ — กรอกเอง) · ไม่มีในแผนที่ = ยังรอ / ค้นไม่สำเร็จ
 */
export type TemplateResults = ReadonlyMap<string, ReceivingPriceFields | null>;

/**
 * เติม/ล้างราคากลางของทุกเครื่องให้ตรงกุญแจปัจจุบันของมัน — คืน array เดิม (reference เดียวกัน) เมื่อไม่มีอะไรเปลี่ยน
 * - กุญแจเปลี่ยน (ไทย/นอก · ประกัน) แต่ผลยังไม่มา → ล้างช่องอัตโนมัติของชุดเดิมทันที (ไม่ให้ราคารุ่นก่อนค้าง)
 * - ผลมาแล้ว → mergeTemplate(ช่องตอนนี้, ชุดก่อน, ชุดใหม่) แล้วจำว่าเติมด้วยกุญแจนี้
 */
export function reconcileTemplates(
  units: ReceivingUnitForm[],
  results: TemplateResults,
): ReceivingUnitForm[] {
  let changed = false;
  const next = units.map((u) => {
    const key = templateLookupQuery(u);
    const applied = u.templateKey ?? null;
    if (key === null) {
      if (applied === null && !u.templatePrices) return u;
      changed = true;
      return {
        ...withUnitPriceFields(
          u,
          mergeTemplate(unitPriceFields(u), u.templatePrices ?? null, null),
        ),
        templatePrices: null,
        templateKey: null,
      };
    }
    if (applied === key) return u;
    if (!results.has(key)) {
      if (!u.templatePrices) return u;
      changed = true;
      return {
        ...withUnitPriceFields(u, mergeTemplate(unitPriceFields(u), u.templatePrices, null)),
        templatePrices: null,
      };
    }
    const tpl = results.get(key) ?? null;
    changed = true;
    return {
      ...withUnitPriceFields(u, mergeTemplate(unitPriceFields(u), u.templatePrices ?? null, tpl)),
      templatePrices: tpl,
      templateKey: key,
    };
  });
  return changed ? next : units;
}

/** ช่องที่แก้ไปจากราคากลาง (ดินสอ + "ราคากลาง X") */
export const unitEditedKeys = (u: ReceivingUnitForm): PriceKey[] =>
  editedKeys(unitPriceFields(u), u.templatePrices ?? null);

/** กุญแจค้นราคากลางที่ไม่ซ้ำของทั้งรายการ (ยิงครั้งเดียวต่อกุญแจ) */
export function uniqueLookupQueries(units: ReceivingUnitForm[]): string[] {
  return [...new Set(units.map(templateLookupQuery).filter((q): q is string => q !== null))];
}

/** เครื่องหนึ่งแถวในรูปที่ใช้เทียบ — ตัดกุญแจ/ราคากลางที่จำไว้ และถือว่าช่องราคาที่ว่างคือราคากลางที่ระบบจะเติมให้ */
function comparableUnit(u: ReceivingUnitForm, template: ReceivingPriceFields | null | undefined) {
  const rest: Partial<ReceivingUnitForm> = { ...u };
  delete rest.templatePrices;
  delete rest.templateKey;
  const fill = (value: string, auto: string | undefined) =>
    value === '' && template ? (auto ?? '') : value;
  return {
    ...rest,
    sellingPrice: fill(u.sellingPrice, template?.cash),
    installmentPrice: fill(u.installmentPrice, template?.bc),
    financePrice: fill(u.financePrice, template?.finance),
  };
}

/**
 * แก้อะไรไปจากตอนเปิดหน้าแล้วหรือยัง (ก่อนถามว่าจะทิ้งไหม) — ไม่นับสิ่งที่ระบบเติมเองหลังเปิดหน้า:
 * กุญแจ/ราคากลางที่จำไว้ และช่องราคาที่ว่างตอนเปิดแล้วราคากลางเติมให้ ⇒ เปิดแล้วปิดทันทีไม่ถูกถาม
 * แม้ราคากลางเพิ่งตอบกลับมา · ราคาที่พิมพ์ทับ ผลตรวจ IMEI ฯลฯ นับว่าแก้ · `baseline` null = ยังไม่ได้เปิด
 */
export function receivingUnitsEdited(
  units: ReceivingUnitForm[],
  baseline: readonly ReceivingUnitForm[] | null,
): boolean {
  if (baseline === null) return false;
  if (units.length !== baseline.length) return true;
  return units.some(
    (u, i) =>
      JSON.stringify(comparableUnit(u, u.templatePrices)) !==
      JSON.stringify(comparableUnit(baseline[i], u.templatePrices)),
  );
}
