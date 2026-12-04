import { colorDisplayName, productCatalog } from '@installment/shared';
import { getPositiveDisplayPrices } from '@/utils/getDisplayPrices';
import type { Product } from './types';

/**
 * ขั้นเลือกสินค้าของสัญญาผ่อน — แบบ ก ตารางเดียว (เจ้าของเลือก 4/12/2569)
 * ขอเฉพาะเครื่อง: อุปกรณ์เสริมเลือกเป็นของแถมในขั้นที่ 3 · ถ้าขอทุกหมวด อุปกรณ์เสริมกินเพดาน 100 ชิ้นของ API จนมือถือหาย
 */
export const CONTRACT_PRODUCT_CATEGORIES = ['PHONE_NEW', 'PHONE_USED', 'TABLET'] as const;

export type ConditionFilter = 'ALL' | 'USED' | 'NEW' | 'TABLET';

export function conditionLabel(category: string): string {
  if (category === 'PHONE_NEW') return 'มือ 1';
  if (category === 'PHONE_USED') return 'มือ 2';
  if (category === 'TABLET') return 'แท็บเล็ต';
  if (category === 'ACCESSORY') return 'อุปกรณ์เสริม';
  return category;
}

export function matchesCondition(product: Product, filter: ConditionFilter): boolean {
  if (filter === 'USED') return product.category === 'PHONE_USED';
  if (filter === 'NEW') return product.category === 'PHONE_NEW';
  if (filter === 'TABLET') return product.category === 'TABLET';
  return true;
}

const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

/** ลำดับในแคตตาล็อกกลาง = ใหม่ไปเก่า (Pro Max → Pro → Plus/Air → ธรรมดา → e/mini/SE) */
const CATALOG_RANK = new Map<string, number>();
productCatalog.forEach((brand) =>
  brand.models.forEach((model) => {
    const key = `${normalize(brand.brand)}|${normalize(model.name)}`;
    if (!CATALOG_RANK.has(key)) CATALOG_RANK.set(key, CATALOG_RANK.size);
  }),
);

/** รุ่นนอกแคตตาล็อก: ระดับรุ่นภายในรุ่นเดียวกัน (ใหญ่ก่อน) */
function tierRank(model: string): number {
  const m = normalize(model);
  if (/\b(pro max|ultra)\b/.test(m)) return 0;
  if (/\bpro\b/.test(m)) return 1;
  if (/\b(plus|air)\b|\+/.test(m)) return 2;
  if (/\b(mini|se|lite|fe)\b|\d+e\b/.test(m)) return 4;
  return 3;
}

function generation(model: string): number {
  const found = model.match(/\d+/);
  return found ? Number(found[0]) : -1;
}

/** "128GB" → 128 · "1TB" → 1024 · อ่านไม่ได้ = null (ไปท้ายกลุ่ม) */
export function storageInGb(storage?: string | null): number | null {
  const found = storage?.match(/(\d+(?:\.\d+)?)\s*(tb|gb)/i);
  if (!found) return null;
  const size = Number(found[1]);
  return found[2].toLowerCase() === 'tb' ? size * 1024 : size;
}

const CONDITION_ORDER: Record<string, number> = { PHONE_NEW: 0, TABLET: 0, PHONE_USED: 1 };

function compareNumbers(a: number, b: number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

/**
 * เรียงรุ่นใหม่ไปเก่า (คำตัดสินเจ้าของ 4/12/2569) → ในรุ่นเดียวกันความจุน้อยไปมาก → มือ 1 ก่อนมือ 2 → แบตมากไปน้อย
 * รุ่นที่อยู่ในแคตตาล็อกกลางใช้ลำดับของแคตตาล็อก · รุ่นนอกแคตตาล็อกต่อท้าย เรียงยี่ห้อ → เลขรุ่นมากไปน้อย → ระดับรุ่น → ชื่อ
 */
export function compareContractProducts(a: Product, b: Product): number {
  const rankA = CATALOG_RANK.get(`${normalize(a.brand)}|${normalize(a.model)}`);
  const rankB = CATALOG_RANK.get(`${normalize(b.brand)}|${normalize(b.model)}`);
  if (rankA !== undefined || rankB !== undefined) {
    if (rankA === undefined) return 1;
    if (rankB === undefined) return -1;
    if (rankA !== rankB) return rankA - rankB;
  } else {
    const byBrand = normalize(a.brand).localeCompare(normalize(b.brand));
    if (byBrand) return byBrand;
    const byGeneration = compareNumbers(generation(b.model), generation(a.model));
    if (byGeneration) return byGeneration;
    const byTier = compareNumbers(tierRank(a.model), tierRank(b.model));
    if (byTier) return byTier;
    const byName = normalize(a.model).localeCompare(normalize(b.model));
    if (byName) return byName;
  }
  const storageA = storageInGb(a.storage);
  const storageB = storageInGb(b.storage);
  if (storageA !== storageB) {
    if (storageA === null) return 1;
    if (storageB === null) return -1;
    return storageA - storageB;
  }
  const byCondition = compareNumbers(CONDITION_ORDER[a.category] ?? 2, CONDITION_ORDER[b.category] ?? 2);
  if (byCondition) return byCondition;
  const byBattery = compareNumbers(b.batteryHealth ?? -1, a.batteryHealth ?? -1);
  if (byBattery) return byBattery;
  return a.id.localeCompare(b.id);
}

/** หัวกลุ่มของตาราง = รุ่น + ความจุ + สภาพ */
export function productGroupKey(product: Product): string {
  return [normalize(product.brand), normalize(product.model), product.storage ?? '', product.category].join('|');
}

/**
 * ค้นในเครื่องที่โหลดมาแล้ว — ทุกคำต้องเจอ ในรุ่น/ความจุ/สี (อังกฤษและไทย)/IMEI/ชื่อสินค้า/สาขา/สภาพ
 * "15 pro max" · "ชมพู" · "0417" (IMEI 4 ตัวท้าย)
 */
export function matchesProductQuery(product: Product, query: string): boolean {
  const words = normalize(query).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalize(
    [
      product.brand,
      product.model,
      product.storage,
      product.color,
      colorDisplayName(product.color),
      product.imeiSerial,
      product.name,
      product.branch?.name,
      conditionLabel(product.category),
    ]
      .filter(Boolean)
      .join(' '),
  );
  return words.every((word) => haystack.includes(word));
}

export function imeiTail(imei?: string | null): string | null {
  const value = imei?.trim();
  return value ? value.slice(-4) : null;
}

/**
 * ราคาที่ใช้คิดสัญญา — ตรงกับ `useContractCalculation.getSellingPrice` (ราคาผ่อนก่อน ไม่มีค่อยใช้ราคาเงินสด)
 * `isInstallment = false` = เครื่องนี้ยังไม่ได้ตั้งราคาผ่อน
 */
export function contractPrice(product: Product): { amount: number | null; isInstallment: boolean } {
  const { installment, cash } = getPositiveDisplayPrices(product);
  if (installment != null && installment > 0) return { amount: installment, isInstallment: true };
  if (cash != null && cash > 0) return { amount: cash, isInstallment: false };
  return { amount: null, isInstallment: false };
}

export function formatBaht(amount: number | null | undefined): string {
  return amount != null && amount > 0 ? amount.toLocaleString('th-TH') : '—';
}
