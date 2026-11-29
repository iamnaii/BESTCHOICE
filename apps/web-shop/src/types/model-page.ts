import type { ProductGroup } from '@/components/catalog/ProductCard';

/** a-z 0-9 คั่นด้วย - ยาวไม่เกิน 60 — กติกาเดียวกับ API (`model-page.util.ts`) */
const MODEL_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isModelSlug(value: string | undefined): value is string {
  return !!value && value.length <= 60 && MODEL_SLUG.test(value);
}

/** คำตอบของ GET /api/shop/model-pages/:slug */
export interface ModelPageData {
  slug: string;
  brand: string;
  model: string;
  /** สภาพที่รุ่นนี้เคยมีบนเว็บ — ใช้ตั้งชื่อหน้า */
  everNew: boolean;
  everUsed: boolean;
  items: ProductGroup[];
  summary: { count: number; newFrom: number | null; usedFrom: number | null };
  related: { slug: string; model: string }[];
}
