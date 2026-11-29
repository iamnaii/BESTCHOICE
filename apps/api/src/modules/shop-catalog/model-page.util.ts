/**
 * หน้ารุ่นถาวร `/products/<slug>` (ผลตรวจ SEO ข้อ 9 · spec 2026-11-29-shop-model-pages-design.md)
 * ฟังก์ชันล้วน — ผู้เรียก (ShopCatalogService) เป็นคนดึงข้อมูล
 */
import { modelRank } from './catalog-item.util';
import type { ProductGroup } from './shop-catalog.service';

/** a-z 0-9 คั่นด้วย - · รูปแบบเดียวกับเว็บ (types/model-page.ts) และ prerender (prerender-products.mjs) */
export const MODEL_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 60;

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** "iPhone 15 Pro Max" → "iphone-15-pro-max" · ชื่อที่ต่างกันแค่ตัวพิมพ์/ช่องว่างได้ slug เดียวกัน · '' = ทำ slug ไม่ได้ */
export function toModelSlug(model: string | null | undefined): string {
  return (model ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '');
}

export function isModelSlug(value: string): boolean {
  return value.length > 0 && value.length <= MAX_SLUG_LENGTH && MODEL_SLUG_PATTERN.test(value);
}

export interface ModelRegistryRow {
  model: string;
  category: string;
  count: number;
}

export interface ModelRegistryEntry {
  slug: string;
  /** ชื่อที่แสดง = ชื่อที่มีเครื่องมากที่สุดใน slug นี้ */
  model: string;
  /** ชื่อรุ่นทุกแบบที่ได้ slug นี้ — ใช้ดึงการ์ด */
  models: string[];
  everNew: boolean;
  everUsed: boolean;
}

/** รายชื่อรุ่นที่มีหน้าถาวร เรียงรุ่นใหม่ก่อน (modelRank) */
export function buildModelRegistry(rows: ModelRegistryRow[]): ModelRegistryEntry[] {
  const bySlug = new Map<
    string,
    { names: Map<string, number>; everNew: boolean; everUsed: boolean }
  >();
  for (const row of rows) {
    const slug = toModelSlug(row.model);
    if (!slug) continue;
    const entry = bySlug.get(slug) ?? {
      names: new Map<string, number>(),
      everNew: false,
      everUsed: false,
    };
    entry.names.set(row.model, (entry.names.get(row.model) ?? 0) + row.count);
    if (row.category === 'PHONE_NEW') entry.everNew = true;
    if (row.category === 'PHONE_USED') entry.everUsed = true;
    bySlug.set(slug, entry);
  }
  return [...bySlug.entries()]
    .map(([slug, e]) => {
      const ranked = [...e.names.entries()].sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]));
      return {
        slug,
        model: ranked[0][0],
        models: [...e.names.keys()].sort(compareText),
        everNew: e.everNew,
        everUsed: e.everUsed,
      };
    })
    .sort((a, b) => modelRank(b.model) - modelRank(a.model) || compareText(a.slug, b.slug));
}

export interface RelatedModel {
  slug: string;
  model: string;
}

/** รุ่นอื่นที่มีของตอนนี้ ใกล้รุ่นนี้ที่สุดตาม modelRank (เท่ากัน = รุ่นใหม่กว่าก่อน) */
export function pickRelatedModels(
  currentSlug: string,
  currentModel: string,
  inStockModels: string[],
  limit = 3,
): RelatedModel[] {
  const bySlug = new Map<string, RelatedModel>();
  for (const model of inStockModels) {
    const slug = toModelSlug(model);
    if (!slug || slug === currentSlug || bySlug.has(slug)) continue;
    bySlug.set(slug, { slug, model });
  }
  const here = modelRank(currentModel);
  const distance = (m: RelatedModel) => Math.abs(modelRank(m.model) - here);
  return [...bySlug.values()]
    .sort(
      (a, b) =>
        distance(a) - distance(b) ||
        modelRank(b.model) - modelRank(a.model) ||
        compareText(a.slug, b.slug),
    )
    .slice(0, limit);
}

export interface ModelPageSummary {
  /** จำนวนเครื่องพร้อมขาย (Σ stockCount — การ์ดมือ 1 หนึ่งใบมีได้หลายเครื่อง) */
  count: number;
  newFrom: number | null;
  usedFrom: number | null;
}

export function summarizeModelItems(
  items: Array<Pick<ProductGroup, 'condition' | 'minPrice' | 'stockCount'>>,
): ModelPageSummary {
  let count = 0;
  let newFrom: number | null = null;
  let usedFrom: number | null = null;
  for (const item of items) {
    count += item.stockCount;
    const price = item.minPrice;
    if (price == null || price <= 0) continue;
    if (item.condition === 'NEW') newFrom = newFrom == null ? price : Math.min(newFrom, price);
    else usedFrom = usedFrom == null ? price : Math.min(usedFrom, price);
  }
  return { count, newFrom, usedFrom };
}
