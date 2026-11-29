# หน้าถาวรต่อรุ่น iPhone (ผลตรวจ SEO ข้อ 9) — แผนลงมือ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทุกรุ่นที่เคยขึ้นเว็บมีหน้าถาวร `/products/<slug>` (เช่น `/products/iphone-15`) ที่ Google เก็บแทนหน้าของเครื่องแต่ละเครื่อง

**Architecture:** API คำนวณรายชื่อรุ่นจากสินค้าที่เคยผ่านเงื่อนไขขึ้นเว็บ (ไม่มีตารางใหม่) และส่งหน้ารุ่นที่ใช้การ์ดชุดเดียวกับหน้าสินค้าทั้งหมด · เว็บเลือกหน้าจากรูปแบบของ `/products/:id` (UUID = หน้าเครื่อง · อื่น = หน้ารุ่น) · หน้าเครื่องชี้ canonical ไปหน้ารุ่นและพาเครื่องที่ขายแล้วไปหน้ารุ่น · prerender เก็บหน้ารุ่นและ sitemap มีเฉพาะหน้ารุ่น

**Tech Stack:** NestJS + Prisma (jest) · React 18 + react-router + React Query (vitest, jsdom) · prerender ด้วย Playwright (`node --test`)

**Spec:** `docs/superpowers/specs/2026-11-29-shop-model-pages-design.md`

## Global Constraints

- **ห้าม commit / push / PR / deploy จนกว่าเจ้าของสั่งตรง ๆ** — ขั้น "Commit" ทุกงานทำเมื่อได้คำสั่งแล้วเท่านั้น ไม่งั้นข้ามไปงานถัดไปโดยไม่ commit
- **ส่งเป็นสองก้อน:** ส่วน A (งาน 1–3, API) ขึ้นเว็บก่อนและตรวจ endpoint บน prod ให้ผ่าน แล้วจึงส่งส่วน B (งาน 4–9, เว็บ + prerender) — `deploy-web` ไม่รอ `deploy-api` และ prerender เรียก API จริงตอน build
- ข้อความใหม่ที่ลูกค้าเห็นอยู่ใน `apps/web-shop/src/lib/copy.ts` ทั้งหมด และต้องตรงตัวอักษรกับตาราง "ข้อความที่ลูกค้าเห็น" ของ spec — ห้ามแต่งเพิ่ม
- บนหน้าใช้ "มือ 2" · คำว่า "มือสอง" อยู่ได้เฉพาะ title/description (`lib/model-page-meta.ts`)
- ห้ามแตะการเชื่อม MDM · ห้ามแตะหน้าแชร์ของ API (`shop-share.controller.ts` — canonical/redirect ของหน้านั้นต้องชี้หน้าเครื่องตามเดิม)
- รูปแบบ slug ตรงกันสามที่: `^[a-z0-9]+(?:-[a-z0-9]+)*$` ยาวไม่เกิน 60 (API `model-page.util.ts` · เว็บ `types/model-page.ts` · prerender `prerender-products.mjs`)
- vitest ของหน้าร้านไม่รันใน CI — ต้องรันเองทุกงานในส่วน B
- Prettier: semi · singleQuote · printWidth 100 · tabWidth 2

## ก่อนเริ่ม (ทำครั้งเดียว)

```bash
cd "D:/BESTCHOICE APP/BESTCHOICE/.worktrees/shop-model-pages"
git branch --show-current          # ต้องได้ feat/shop-model-pages
npm ci
cd apps/api && npx prisma generate && npx prisma generate --schema=prisma-finance/schema.prisma && cd ../..
```

## ไฟล์ที่แตะ

| ไฟล์ | งาน | หน้าที่ |
|---|---|---|
| `apps/api/src/modules/shop-catalog/model-page.util.ts` (ใหม่) | 1 | slug · รายชื่อรุ่น · รุ่นใกล้เคียง · สรุปจำนวน/ราคา (ฟังก์ชันล้วน) |
| `apps/api/src/modules/shop-catalog/shop-catalog.service.ts` | 2 | `listModelPages` · `getModelPage` · `ProductDetail.modelSlug` |
| `apps/api/src/modules/shop-catalog/shop-catalog.controller.ts` | 3 | `GET shop/model-pages` · `GET shop/model-pages/:slug` |
| `apps/api/src/modules/employee-access/access-policy.manifest.json` | 3 | ลงทะเบียน route ใหม่ (public) |
| `apps/web-shop/src/lib/copy.ts` · `lib/product-meta.ts` · `lib/model-page-meta.ts` (ใหม่) · `src/test/used-wording.test.ts` | 4 | ข้อความ + title/description |
| `apps/web-shop/src/lib/product-json-ld.ts` · `src/hooks/usePageMeta.ts` | 5 | JSON-LD หน้ารุ่น · `canonicalPath` |
| `apps/web-shop/src/types/model-page.ts` (ใหม่) · `src/pages/ModelPage.tsx` (ใหม่) · `src/pages/ProductRoute.tsx` (ใหม่) · `src/App.tsx` · `src/App.redirects.test.tsx` | 6 | หน้ารุ่น + เลือกหน้า |
| `apps/web-shop/src/pages/ProductDetailPage.tsx` | 7 | canonical · ลิงก์ breadcrumb · พาเครื่องที่ขายแล้วไปหน้ารุ่น |
| `apps/web-shop/scripts/prerender-products.mjs` · `scripts/prerender.mjs` · `tools/shop-refresh/sitemap-products.mjs` | 8 | เก็บหน้ารุ่น · sitemap · ด่าน |

---

# ส่วน A — API (ส่งก่อน)

### งาน 1: ฟังก์ชันล้วนของหน้ารุ่น

**Files:**
- Create: `apps/api/src/modules/shop-catalog/model-page.util.ts`
- Test: `apps/api/src/modules/shop-catalog/model-page.util.spec.ts`

**Interfaces:**
- Consumes: `modelRank(model: string): number` จาก `./catalog-item.util` · `ProductGroup` (type) จาก `./shop-catalog.service`
- Produces:
  - `MODEL_SLUG_PATTERN: RegExp`
  - `toModelSlug(model: string | null | undefined): string` — `''` = ทำ slug ไม่ได้
  - `isModelSlug(value: string): boolean`
  - `interface ModelRegistryRow { model: string; category: string; count: number }`
  - `interface ModelRegistryEntry { slug: string; model: string; models: string[]; everNew: boolean; everUsed: boolean }`
  - `buildModelRegistry(rows: ModelRegistryRow[]): ModelRegistryEntry[]` — เรียงรุ่นใหม่ก่อน
  - `interface RelatedModel { slug: string; model: string }`
  - `pickRelatedModels(currentSlug: string, currentModel: string, inStockModels: string[], limit?: number): RelatedModel[]`
  - `interface ModelPageSummary { count: number; newFrom: number | null; usedFrom: number | null }`
  - `summarizeModelItems(items: Array<Pick<ProductGroup, 'condition' | 'minPrice' | 'stockCount'>>): ModelPageSummary`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```ts
// apps/api/src/modules/shop-catalog/model-page.util.spec.ts
import {
  buildModelRegistry,
  isModelSlug,
  pickRelatedModels,
  summarizeModelItems,
  toModelSlug,
} from './model-page.util';

describe('toModelSlug', () => {
  it.each([
    ['iPhone 15', 'iphone-15'],
    ['iPhone 15 Pro Max', 'iphone-15-pro-max'],
    ['  iPhone  15  ', 'iphone-15'],
    ['iPhone SE (2022)', 'iphone-se-2022'],
    ['iPhone 16e', 'iphone-16e'],
    ['', ''],
    ['ไอโฟน', ''],
  ])('%s → %s', (model, slug) => expect(toModelSlug(model)).toBe(slug));

  it('ยาวไม่เกิน 60 และไม่ลงท้ายด้วย -', () => {
    const slug = toModelSlug(`${'a'.repeat(59)} b`);
    expect(slug).toBe('a'.repeat(59));
  });
});

describe('isModelSlug', () => {
  it.each(['iphone-15', 'iphone-15-pro-max', 'iphone-16e'])('%s ใช้ได้', (s) =>
    expect(isModelSlug(s)).toBe(true),
  );
  it.each(['', 'iPhone-15', 'iphone--15', '-iphone', 'iphone-15-', 'iphone 15', 'a'.repeat(61), '../x'])(
    '%s ใช้ไม่ได้',
    (s) => expect(isModelSlug(s)).toBe(false),
  );
});

describe('buildModelRegistry', () => {
  it('รวมตาม slug · ชื่อที่แสดง = ชื่อที่มีเครื่องมากสุด · เคยมีมือ 1/มือ 2 · รุ่นใหม่ก่อน · ข้ามชื่อที่ทำ slug ไม่ได้', () => {
    expect(
      buildModelRegistry([
        { model: 'iPhone 15', category: 'PHONE_USED', count: 5 },
        { model: 'iPhone 15', category: 'PHONE_NEW', count: 1 },
        { model: 'iPhone 15 Pro Max', category: 'PHONE_USED', count: 2 },
        { model: 'iphone 15  pro max', category: 'PHONE_USED', count: 1 },
        { model: 'iPhone 12', category: 'PHONE_NEW', count: 1 },
        { model: 'ไอโฟน', category: 'PHONE_USED', count: 3 },
      ]),
    ).toEqual([
      {
        slug: 'iphone-15-pro-max',
        model: 'iPhone 15 Pro Max',
        models: ['iPhone 15 Pro Max', 'iphone 15  pro max'],
        everNew: false,
        everUsed: true,
      },
      { slug: 'iphone-15', model: 'iPhone 15', models: ['iPhone 15'], everNew: true, everUsed: true },
      { slug: 'iphone-12', model: 'iPhone 12', models: ['iPhone 12'], everNew: true, everUsed: false },
    ]);
  });
});

describe('pickRelatedModels', () => {
  const inStock = [
    'iPhone 17 Pro Max',
    'iPhone 16',
    'iPhone 15 Pro Max',
    'iPhone 15 Pro',
    'iPhone 15 Plus',
    'iPhone 15',
    'iPhone 14',
    'iphone 15 pro',
  ];

  it('ไม่เกิน 3 รุ่นที่ใกล้ที่สุด ไม่รวมรุ่นนี้ ไม่ซ้ำ slug', () => {
    expect(pickRelatedModels('iphone-15', 'iPhone 15', inStock)).toEqual([
      { slug: 'iphone-15-plus', model: 'iPhone 15 Plus' },
      { slug: 'iphone-15-pro', model: 'iPhone 15 Pro' },
      { slug: 'iphone-15-pro-max', model: 'iPhone 15 Pro Max' },
    ]);
  });

  it('ไม่มีรุ่นอื่นที่มีของ = รายการว่าง', () => {
    expect(pickRelatedModels('iphone-15', 'iPhone 15', ['iPhone 15'])).toEqual([]);
  });
});

describe('summarizeModelItems', () => {
  it('นับเครื่อง + ราคาเริ่มของมือ 1 / มือ 2', () => {
    expect(
      summarizeModelItems([
        { condition: 'NEW', minPrice: 25900, stockCount: 1 },
        { condition: 'USED', minPrice: 18900, stockCount: 1 },
        { condition: 'USED', minPrice: 19900, stockCount: 1 },
        { condition: 'USED', minPrice: null, stockCount: 1 },
      ]),
    ).toEqual({ count: 4, newFrom: 25900, usedFrom: 18900 });
  });

  it('ไม่มีของ = 0 และไม่มีราคา', () => {
    expect(summarizeModelItems([])).toEqual({ count: 0, newFrom: null, usedFrom: null });
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/api && npx jest src/modules/shop-catalog/model-page.util.spec.ts`
Expected: FAIL — `Cannot find module './model-page.util'`

- [ ] **Step 3: เขียนโค้ด**

```ts
// apps/api/src/modules/shop-catalog/model-page.util.ts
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
  const bySlug = new Map<string, { names: Map<string, number>; everNew: boolean; everUsed: boolean }>();
  for (const row of rows) {
    const slug = toModelSlug(row.model);
    if (!slug) continue;
    const entry = bySlug.get(slug) ?? { names: new Map<string, number>(), everNew: false, everUsed: false };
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
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `cd apps/api && npx jest src/modules/shop-catalog/model-page.util.spec.ts`
Expected: PASS ทุกเคส

- [ ] **Step 5: Commit (เฉพาะเมื่อเจ้าของสั่งแล้ว)**

```bash
git add apps/api/src/modules/shop-catalog/model-page.util.ts apps/api/src/modules/shop-catalog/model-page.util.spec.ts
git commit -m "หน้ารุ่นหน้าร้าน: ฟังก์ชัน slug รายชื่อรุ่น รุ่นใกล้เคียง สรุปราคา"
```

---

### งาน 2: บริการหน้ารุ่น + `modelSlug` บนหน้าเครื่อง

**Files:**
- Modify: `apps/api/src/modules/shop-catalog/shop-catalog.service.ts` (imports บรรทัด 8 · `ProductDetail` บรรทัด 59–77 · เพิ่มเมธอดหลัง `listAvailableModels` บรรทัด ~259 · `getProductDetail` return บรรทัด ~682)
- Test: `apps/api/src/modules/shop-catalog/shop-catalog.model-pages.spec.ts`

**Interfaces:**
- Consumes: งาน 1 ทั้งหมด · `listGroupedByModel(filters)` · `listAvailableModels()` · `productReadinessWhere` · `SHOP_BRAND`
- Produces:
  - `interface ModelPageListing { slug: string; model: string; everNew: boolean; everUsed: boolean }`
  - `interface ModelPage extends ModelPageListing { brand: string; items: ProductGroup[]; summary: ModelPageSummary; related: RelatedModel[] }`
  - `ShopCatalogService.listModelPages(): Promise<ModelPageListing[]>`
  - `ShopCatalogService.getModelPage(slug: string): Promise<ModelPage | null>`
  - `ProductDetail.modelSlug: string | null`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```ts
// apps/api/src/modules/shop-catalog/shop-catalog.model-pages.spec.ts
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ShopCatalogService, type ProductGroup } from './shop-catalog.service';
import { PrismaService } from '../../prisma/prisma.service';
import { productReadinessWhere } from '../../utils/product-readiness.util';

function card(over: Partial<ProductGroup>): ProductGroup {
  return {
    deviceOrigin: 'THAI',
    id: 'c1',
    brand: 'Apple',
    model: 'iPhone 15',
    storage: '128GB',
    minPrice: 18900,
    stockCount: 1,
    images: [],
    kind: 'UNIT',
    tags: [],
    downAmount: null,
    installmentMonths: null,
    conditionGrades: [],
    monthlyPaymentFrom: null,
    rate2: null,
    condition: 'USED',
    ...over,
  };
}

function listResult(data: ProductGroup[]) {
  return {
    data,
    total: data.length,
    page: 1,
    limit: 100,
    minDownPct: null,
    monthsOptions: [],
    freeDownCount: 0,
    overBudgetCount: 0,
    nextDownFrom: null,
  };
}

describe('ShopCatalogService — หน้ารุ่น', () => {
  let service: ShopCatalogService;
  let prisma: any;
  // groupBy สองแบบ: รายชื่อรุ่น (by model+category, รวมเครื่องที่ขายแล้ว) · รุ่นที่มีของ (listAvailableModels, by model)
  const registryRows = [
    { model: 'iPhone 15', category: 'PHONE_USED', _count: { id: 5 } },
    { model: 'iPhone 15', category: 'PHONE_NEW', _count: { id: 1 } },
    { model: 'iPhone 15 Plus', category: 'PHONE_USED', _count: { id: 1 } },
  ];
  const inStockRows = [
    { model: 'iPhone 15', _count: { id: 6 } },
    { model: 'iPhone 15 Plus', _count: { id: 1 } },
  ];

  beforeEach(async () => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        groupBy: jest.fn(async (args: { by: string[] }) =>
          args.by.length === 2 ? registryRows : inStockRows,
        ),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn(),
      },
      systemConfig: { findFirst: jest.fn() },
      interestConfig: { findFirst: jest.fn().mockResolvedValue(null) },
      companyInfo: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ vatRegistered: true, vatRate: new Prisma.Decimal('0.07') }),
      },
    };
    const module = await Test.createTestingModule({
      providers: [ShopCatalogService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(ShopCatalogService);
  });

  it('listModelPages: รุ่นที่เคยขึ้นเว็บ (ไม่บังคับ IN_STOCK) รุ่นใหม่ก่อน', async () => {
    expect(await service.listModelPages()).toEqual([
      { slug: 'iphone-15-plus', model: 'iPhone 15 Plus', everNew: false, everUsed: true },
      { slug: 'iphone-15', model: 'iPhone 15', everNew: true, everUsed: true },
    ]);
    const [registryCall] = prisma.product.groupBy.mock.calls.find(
      ([args]: [{ by: string[] }]) => args.by.length === 2,
    );
    expect(registryCall.by).toEqual(['model', 'category']);
    expect(registryCall.where).toEqual(
      productReadinessWhere({ requireInStock: false, excludeDemo: false }),
    );
  });

  it('getModelPage: การ์ดของรุ่น + สรุป + รุ่นใกล้เคียง', async () => {
    const spy = jest.spyOn(service, 'listGroupedByModel').mockResolvedValue(
      listResult([
        card({ id: 'n1', kind: 'GROUP', condition: 'NEW', minPrice: 25900 }),
        card({ id: 'u1' }),
        card({ id: 'u2' }),
      ]),
    );
    const page = await service.getModelPage('iphone-15');
    expect(spy).toHaveBeenCalledWith({ model: 'iPhone 15', limit: 100 });
    expect(page).toMatchObject({
      slug: 'iphone-15',
      brand: 'Apple',
      model: 'iPhone 15',
      everNew: true,
      everUsed: true,
      summary: { count: 3, newFrom: 25900, usedFrom: 18900 },
      related: [{ slug: 'iphone-15-plus', model: 'iPhone 15 Plus' }],
    });
    expect(page!.items.map((i) => i.id)).toEqual(['n1', 'u1', 'u2']);
  });

  it('getModelPage: รุ่นที่ขายหมดยังได้หน้า (ไม่มีการ์ด)', async () => {
    jest.spyOn(service, 'listGroupedByModel').mockResolvedValue(listResult([]));
    expect(await service.getModelPage('iphone-15-plus')).toMatchObject({
      model: 'iPhone 15 Plus',
      items: [],
      summary: { count: 0, newFrom: null, usedFrom: null },
    });
  });

  it('getModelPage: รุ่นที่ไม่เคยขึ้นเว็บ = null', async () => {
    const spy = jest.spyOn(service, 'listGroupedByModel');
    expect(await service.getModelPage('iphone-99')).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it.each(['iPhone-15', '../etc', ''])('getModelPage(%s) รูปแบบผิด = null โดยไม่แตะฐานข้อมูล', async (slug) => {
    expect(await service.getModelPage(slug)).toBeNull();
    expect(prisma.product.groupBy).not.toHaveBeenCalled();
  });

  it('getProductDetail ส่ง modelSlug ของรุ่น', async () => {
    prisma.product.findFirst.mockResolvedValue({
      id: 'p1',
      brand: 'Apple',
      model: 'iPhone 15 Pro Max',
      category: 'PHONE_USED',
      cashPrice: 15000,
      installmentPrice: null,
      gallery: [],
      gallery360: [],
    });
    expect((await service.getProductDetail('p1'))!.modelSlug).toBe('iphone-15-pro-max');
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/api && npx jest src/modules/shop-catalog/shop-catalog.model-pages.spec.ts`
Expected: FAIL — `service.listModelPages is not a function` และ `modelSlug` เป็น `undefined`

- [ ] **Step 3: เขียนโค้ด**

แก้ import บรรทัด 8:

```ts
import { productReadinessWhere, SHOP_BRAND } from '../../utils/product-readiness.util';
```

เพิ่มต่อจาก import ของ `./catalog-item.util` (ราวบรรทัด 98–103):

```ts
import {
  buildModelRegistry,
  isModelSlug,
  pickRelatedModels,
  summarizeModelItems,
  toModelSlug,
  type ModelPageSummary,
  type ModelRegistryEntry,
  type RelatedModel,
} from './model-page.util';

/** การ์ดต่อชื่อรุ่นบนหน้ารุ่น — วันนี้รุ่นที่มากที่สุดมีไม่ถึง 10 ใบ */
const MODEL_PAGE_ITEM_LIMIT = 100;
```

ใน `interface ProductDetail` เพิ่มบรรทัดหลัง `installmentPrice: number | null;`:

```ts
  /** slug ของหน้ารุ่น `/products/<slug>` · null = ชื่อรุ่นทำ slug ไม่ได้ */
  modelSlug: string | null;
```

เพิ่ม interface หลัง `interface ProductUnit { ... }`:

```ts
/** หนึ่งแถวของ GET /shop/model-pages */
export interface ModelPageListing {
  slug: string;
  model: string;
  everNew: boolean;
  everUsed: boolean;
}

/** GET /shop/model-pages/:slug — items ยังไม่มีป้ายสต๊อก (controller ใส่ด้วย stockLabelFor) */
export interface ModelPage extends ModelPageListing {
  brand: string;
  items: ProductGroup[];
  summary: ModelPageSummary;
  related: RelatedModel[];
}
```

เพิ่มเมธอดต่อจาก `listAvailableModels()`:

```ts
  /** รุ่นที่เคยขึ้นเว็บ (รวมเครื่องที่ขายแล้ว — การขายไม่ปิด isOnlineVisible) = รุ่นที่มีหน้าถาวร */
  private async loadModelRegistry(): Promise<ModelRegistryEntry[]> {
    const excludeDemo = await readBoolFlag(this.prisma, 'shop_hide_demo_products', false);
    const rows = await this.prisma.product.groupBy({
      by: ['model', 'category'],
      where: productReadinessWhere({ requireInStock: false, excludeDemo }),
      _count: { id: true },
    });
    return buildModelRegistry(
      rows.map((r) => ({ model: r.model, category: r.category, count: r._count?.id ?? 0 })),
    );
  }

  async listModelPages(): Promise<ModelPageListing[]> {
    const registry = await this.loadModelRegistry();
    return registry.map(({ slug, model, everNew, everUsed }) => ({ slug, model, everNew, everUsed }));
  }

  async getModelPage(slug: string): Promise<ModelPage | null> {
    if (!isModelSlug(slug)) return null;
    const entry = (await this.loadModelRegistry()).find((e) => e.slug === slug);
    if (!entry) return null;

    const lists = await Promise.all(
      entry.models.map((model) => this.listGroupedByModel({ model, limit: MODEL_PAGE_ITEM_LIMIT })),
    );
    lists.forEach((list, i) => {
      if (list.total > list.data.length) {
        this.logger.warn(
          `หน้ารุ่น ${slug}: ${entry.models[i]} มี ${list.total} การ์ด แสดงได้ ${list.data.length}`,
        );
      }
    });
    const items = lists.flatMap((list) => list.data);
    const inStock = await this.listAvailableModels();

    return {
      slug: entry.slug,
      model: entry.model,
      everNew: entry.everNew,
      everUsed: entry.everUsed,
      brand: SHOP_BRAND,
      items,
      summary: summarizeModelItems(items),
      related: pickRelatedModels(
        entry.slug,
        entry.model,
        inStock.map((row) => row.model),
      ),
    };
  }
```

ใน `getProductDetail` เพิ่มบรรทัดท้าย object ที่ return (หลัง `installmentPrice: ...`):

```ts
      modelSlug: toModelSlug(product.model) || null,
```

- [ ] **Step 4: รันให้ผ่าน + เทสต์เดิมของโมดูล**

Run: `cd apps/api && npx jest src/modules/shop-catalog`
Expected: PASS ทุกไฟล์ (รวม `shop-catalog.service.spec.ts` เดิม)

- [ ] **Step 5: Commit (เฉพาะเมื่อเจ้าของสั่งแล้ว)**

```bash
git add apps/api/src/modules/shop-catalog/shop-catalog.service.ts apps/api/src/modules/shop-catalog/shop-catalog.model-pages.spec.ts
git commit -m "หน้ารุ่นหน้าร้าน: บริการรายชื่อรุ่นและหน้ารุ่น + modelSlug บนหน้าเครื่อง"
```

---

### งาน 3: route ของหน้ารุ่น + ลงทะเบียนสิทธิ์

**Files:**
- Modify: `apps/api/src/modules/shop-catalog/shop-catalog.controller.ts` (เพิ่มสอง route หลัง `models()`)
- Modify: `apps/api/src/modules/employee-access/access-policy.manifest.json` (สองแถวระหว่าง `ShopCatalogController.list` กับ `ShopCatalogController.models`)
- Test: `apps/api/src/modules/shop-catalog/shop-catalog.controller.model-pages.spec.ts`

**Interfaces:**
- Consumes: `listModelPages()` · `getModelPage(slug)` · `stockLabelFor(g)` (งาน 2)
- Produces: `GET /api/shop/model-pages` → `ModelPageListing[]` · `GET /api/shop/model-pages/:slug` → `ModelPage` ที่การ์ดมี `stock: { display, tone }` · ไม่พบ = 404 `ไม่พบรุ่นนี้`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```ts
// apps/api/src/modules/shop-catalog/shop-catalog.controller.model-pages.spec.ts
import { NotFoundException } from '@nestjs/common';
import { ShopCatalogController } from './shop-catalog.controller';

describe('ShopCatalogController — หน้ารุ่น', () => {
  const catalog = {
    listModelPages: jest
      .fn()
      .mockResolvedValue([{ slug: 'iphone-15', model: 'iPhone 15', everNew: true, everUsed: true }]),
    getModelPage: jest.fn(),
    stockLabelFor: jest.fn().mockReturnValue({ display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' }),
  };
  const controller = new ShopCatalogController(catalog as any, {} as any);

  beforeEach(() => catalog.getModelPage.mockReset());

  it('GET model-pages คืนรายชื่อรุ่น', async () => {
    expect(await controller.modelPages()).toEqual([
      { slug: 'iphone-15', model: 'iPhone 15', everNew: true, everUsed: true },
    ]);
  });

  it('GET model-pages/:slug ใส่ป้ายสต๊อกให้การ์ดแบบเดียวกับหน้าสินค้าทั้งหมด', async () => {
    catalog.getModelPage.mockResolvedValue({
      slug: 'iphone-15',
      items: [{ id: 'u1', kind: 'UNIT', stockCount: 1 }],
    });
    const res = await controller.modelPage('iphone-15');
    expect(catalog.getModelPage).toHaveBeenCalledWith('iphone-15');
    expect(res.items).toEqual([
      { id: 'u1', kind: 'UNIT', stockCount: 1, stock: { display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' } },
    ]);
  });

  it('ไม่พบรุ่น = 404 ภาษาไทย', async () => {
    catalog.getModelPage.mockResolvedValue(null);
    await expect(controller.modelPage('iphone-99')).rejects.toThrow(
      new NotFoundException('ไม่พบรุ่นนี้'),
    );
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/api && npx jest src/modules/shop-catalog/shop-catalog.controller.model-pages.spec.ts`
Expected: FAIL — `controller.modelPages is not a function`

- [ ] **Step 3: เขียนโค้ด** — ต่อจาก `models()` ใน controller:

```ts
  // หน้ารุ่นถาวร /products/<slug> (ผลตรวจ SEO ข้อ 9) — รายชื่อใช้กับ prerender + sitemap
  @Get('model-pages')
  async modelPages() {
    return this.catalogService.listModelPages();
  }

  @Get('model-pages/:slug')
  async modelPage(@Param('slug') slug: string) {
    const page = await this.catalogService.getModelPage(slug);
    if (!page) throw new NotFoundException('ไม่พบรุ่นนี้');
    return {
      ...page,
      items: page.items.map((g) => ({ ...g, stock: this.catalogService.stockLabelFor(g) })),
    };
  }
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `cd apps/api && npx jest src/modules/shop-catalog/shop-catalog.controller.model-pages.spec.ts`
Expected: PASS

- [ ] **Step 5: คำนวณ surface ของสอง route ใหม่**

Run (ที่รากของ worktree):

```bash
node --input-type=module -e "
import crypto from 'node:crypto';
import { inventory } from './tools/lib/access-entrypoints.mjs';
const keep = /^(Controller|WebSocketGateway|UseGuards|Roles|Public|Entity|RequireAudience|AccessPolicy|Get|Post|Put|Patch|Delete|Head|Options|All|Sse|SubscribeMessage)\(/;
for (const e of inventory()) if (e.controller === 'ShopCatalogController' && e.method.startsWith('modelPage'))
  console.log(e.method, e.transport, crypto.createHash('sha256').update(JSON.stringify([...e.classDecorators, ...e.decorators].filter((d) => keep.test(d)))).digest('hex').slice(0, 20));
"
```

Expected: สองบรรทัด `modelPage Get('model-pages/:slug') <hash>` และ `modelPages Get('model-pages') <hash>` (สูตรเดียวกับ `tools/check-access-coverage.mjs`)

- [ ] **Step 6: เพิ่มสองแถวใน manifest** — ระหว่างแถว `"ShopCatalogController.list"` กับ `"ShopCatalogController.models"` (แทน `<hash>` ด้วยค่าจาก Step 5):

```json
  "ShopCatalogController.modelPage": {"classification":"public","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-catalog/shop-catalog.controller.ts","transport":"Get('model-pages/:slug')","surface":"<hash ของ modelPage>","resolution":"none"},
  "ShopCatalogController.modelPages": {"classification":"public","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-catalog/shop-catalog.controller.ts","transport":"Get('model-pages')","surface":"<hash ของ modelPages>","resolution":"none"},
```

- [ ] **Step 7: ตรวจ manifest + type**

Run: `node tools/check-access-coverage.mjs 2>&1 | grep ShopCatalog`
Expected: ไม่มีบรรทัดใดเลย (ตัวตรวจนี้ยังแดงจาก route อื่นบน main อยู่แล้ว — ดูแค่ว่า ShopCatalog ไม่อยู่ในรายการ)

Run: `./tools/check-types.sh api`
Expected: 0 errors

Run: `cd apps/api && npx jest src/modules/shop-catalog src/modules/employee-access/access-attendance-boundary.spec.ts`
Expected: PASS

- [ ] **Step 8: Commit (เฉพาะเมื่อเจ้าของสั่งแล้ว)**

```bash
git add apps/api/src/modules/shop-catalog/shop-catalog.controller.ts apps/api/src/modules/shop-catalog/shop-catalog.controller.model-pages.spec.ts apps/api/src/modules/employee-access/access-policy.manifest.json
git commit -m "หน้ารุ่นหน้าร้าน: GET shop/model-pages และ shop/model-pages/:slug"
```

- [ ] **Step 9: หลังส่วน A ขึ้น prod (เมื่อเจ้าของสั่ง deploy) — ตรวจก่อนเริ่มส่วน B**

```bash
curl -s https://www.bestchoicephone.com/api/shop/model-pages | head -c 600
curl -s https://www.bestchoicephone.com/api/shop/model-pages/iphone-15 | head -c 600
curl -s -o /dev/null -w "%{http_code}\n" https://www.bestchoicephone.com/api/shop/model-pages/iphone-99
```

Expected: รายชื่อราว 19 รุ่น · หน้า iphone-15 มี `items` และ `summary` · iphone-99 ได้ `404`

---

# ส่วน B — เว็บ + prerender (เริ่มเมื่อส่วน A อยู่บน prod แล้ว)

### งาน 4: ข้อความหน้ารุ่น + title/description

**Files:**
- Modify: `apps/web-shop/src/lib/copy.ts` (เพิ่มบล็อก `modelPage` ก่อน `notFound:`)
- Modify: `apps/web-shop/src/lib/product-meta.ts` (export `DESCRIPTION_SUFFIX`)
- Create: `apps/web-shop/src/lib/model-page-meta.ts`
- Modify: `apps/web-shop/src/test/used-wording.test.ts`
- Test: `apps/web-shop/src/lib/model-page-meta.test.ts`

**Interfaces:**
- Produces:
  - `copy.modelPage.summary(count, newFrom, usedFrom): string` · `filterAll(n)` · `filterNew(n)` · `filterUsed(n)` · `soldOut(model)` · `soldOutCta` · `soldOutLinePrefill(model)` · `relatedTitle` · `loadError`
  - `DESCRIPTION_SUFFIX` (export จาก `product-meta.ts`)
  - `interface ModelPageMetaInput { model; everNew; everUsed; count; newFrom; usedFrom }`
  - `buildModelPageTitle(input): string` · `buildModelPageDescription(input): string`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```ts
// apps/web-shop/src/lib/model-page-meta.test.ts
import { describe, expect, it } from 'vitest';
import { buildModelPageDescription, buildModelPageTitle } from './model-page-meta';
import { copy } from './copy';

// ถ้อยคำเจ้าของอนุมัติ 29 พ.ย. 2569 (ร่าง จ1 — artifact AgbMBrUtpYQJJ6R6z1Q6Lp)
const base = { model: 'iPhone 15', everNew: true, everUsed: true, count: 6, newFrom: 25900, usedFrom: 18900 };

describe('buildModelPageTitle — ใช้สภาพที่รุ่นเคยมี ไม่ขึ้นกับสต๊อกวันนี้', () => {
  it.each([
    [{ everNew: true, everUsed: true }, 'iPhone 15 มือ 1 และมือสอง ผ่อนได้'],
    [{ everNew: false, everUsed: true }, 'iPhone 15 มือสอง ผ่อนได้'],
    [{ everNew: true, everUsed: false }, 'iPhone 15 มือ 1 ผ่อนได้'],
  ])('%o → %s', (flags, title) => {
    expect(buildModelPageTitle({ ...base, ...flags })).toBe(title);
  });

  it('ขายหมดวันนี้ title เท่าเดิม', () => {
    expect(buildModelPageTitle({ ...base, count: 0, newFrom: null, usedFrom: null })).toBe(
      'iPhone 15 มือ 1 และมือสอง ผ่อนได้',
    );
  });
});

describe('buildModelPageDescription', () => {
  it('ข้อความที่อนุมัติ', () => {
    expect(buildModelPageDescription(base)).toBe(
      'iPhone 15 พร้อมขาย 6 เครื่อง มือ 1 เริ่ม 25,900 บาท มือสองเริ่ม 18,900 บาท ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
    );
  });

  it('วันนี้ไม่มีมือ 1 = ตัดช่วงมือ 1', () => {
    expect(buildModelPageDescription({ ...base, count: 5, newFrom: null })).toBe(
      'iPhone 15 พร้อมขาย 5 เครื่อง มือสองเริ่ม 18,900 บาท ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
    );
  });

  it('ขายหมด', () => {
    expect(buildModelPageDescription({ ...base, count: 0, newFrom: null, usedFrom: null })).toBe(
      'iPhone 15 ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
    );
  });
});

describe('copy.modelPage', () => {
  it('บรรทัดสรุปที่อนุมัติ', () => {
    expect(copy.modelPage.summary(6, 25900, 18900)).toBe(
      'พร้อมขาย 6 เครื่อง · มือ 1 เริ่ม ฿25,900 · มือ 2 เริ่ม ฿18,900',
    );
  });

  it('บรรทัดสรุปตัดช่วงที่ไม่มี', () => {
    expect(copy.modelPage.summary(5, null, 18900)).toBe('พร้อมขาย 5 เครื่อง · มือ 2 เริ่ม ฿18,900');
  });

  it('กล่องขายหมดที่อนุมัติ', () => {
    expect(copy.modelPage.soldOut('iPhone 15')).toBe(
      'ตอนนี้ iPhone 15 หมด ทักไลน์ไว้ได้ เครื่องเข้าเมื่อไรเจ้าหน้าที่แจ้งให้',
    );
    expect(copy.modelPage.soldOutCta).toBe('ทักไลน์');
    expect(copy.modelPage.relatedTitle).toBe('รุ่นใกล้เคียงที่มีตอนนี้');
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/lib/model-page-meta.test.ts`
Expected: FAIL — `Failed to resolve import "./model-page-meta"`

- [ ] **Step 3: export ตัวท้ายประโยค** — `apps/web-shop/src/lib/product-meta.ts`:

```ts
export const DESCRIPTION_SUFFIX = 'ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี';
```

- [ ] **Step 4: สร้าง `apps/web-shop/src/lib/model-page-meta.ts`**

```ts
/**
 * title + description ของหน้ารุ่น (`/products/<slug>` — ผลตรวจ SEO ข้อ 9)
 *
 * ข้อความที่ Google อ่าน จึงใช้ "มือสอง" (คำที่คนค้น) — บนหน้าใช้ "มือ 2" (copy.modelPage)
 * ถ้อยคำเจ้าของอนุมัติ 29 พ.ย. 2569 · ส่วนที่ไม่มีข้อมูลถูกตัดออก ไม่เติมคำใหม่
 * title ใช้สภาพที่รุ่นเคยมี (ไม่เปลี่ยนรายวัน) · description ใช้สต๊อกตอนนี้
 */
import { DESCRIPTION_SUFFIX } from './product-meta';

export interface ModelPageMetaInput {
  model: string;
  everNew: boolean;
  everUsed: boolean;
  count: number;
  newFrom: number | null;
  usedFrom: number | null;
}

export function buildModelPageTitle(input: ModelPageMetaInput): string {
  const condition =
    input.everNew && input.everUsed
      ? 'มือ 1 และมือสอง'
      : input.everUsed
        ? 'มือสอง'
        : input.everNew
          ? 'มือ 1'
          : null;
  return condition ? `${input.model} ${condition} ผ่อนได้` : `${input.model} ผ่อนได้`;
}

/** ตัวคั่นหลักพันแบบ en-US — ไม่ขึ้นกับ locale ของเบราว์เซอร์ที่ prerender (แบบเดียวกับ product-meta) */
const baht = (value: number) => value.toLocaleString('en-US');

export function buildModelPageDescription(input: ModelPageMetaInput): string {
  if (input.count <= 0) return `${input.model} ${DESCRIPTION_SUFFIX}`;
  const parts = [`${input.model} พร้อมขาย ${input.count} เครื่อง`];
  if (input.newFrom != null) parts.push(`มือ 1 เริ่ม ${baht(input.newFrom)} บาท`);
  if (input.usedFrom != null) parts.push(`มือสองเริ่ม ${baht(input.usedFrom)} บาท`);
  parts.push(DESCRIPTION_SUFFIX);
  return parts.join(' ');
}
```

- [ ] **Step 5: เพิ่มข้อความใน `copy.ts`** — แทรกก่อนบรรทัด `  notFound: {`:

```ts
  // หน้ารุ่น /products/<slug> (ผลตรวจ SEO ข้อ 9) — ถ้อยคำเจ้าของอนุมัติ 29 พ.ย. 2569 (ร่าง จ1)
  modelPage: {
    summary: (count: number, newFrom: number | null, usedFrom: number | null) =>
      [
        `พร้อมขาย ${count} เครื่อง`,
        newFrom != null ? `มือ 1 เริ่ม ฿${formatNumber(newFrom)}` : null,
        usedFrom != null ? `มือ 2 เริ่ม ฿${formatNumber(usedFrom)}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    // ปุ่มกรองตาม mockup ที่อนุมัติ ("ทั้งหมด 6 · มือ 1 · 1 · มือ 2 · 5")
    filterAll: (count: number) => `ทั้งหมด ${count}`,
    filterNew: (count: number) => `มือ 1 · ${count}`,
    filterUsed: (count: number) => `มือ 2 · ${count}`,
    soldOut: (model: string) =>
      `ตอนนี้ ${model} หมด ทักไลน์ไว้ได้ เครื่องเข้าเมื่อไรเจ้าหน้าที่แจ้งให้`,
    soldOutCta: 'ทักไลน์',
    // ข้อความเดียวกับการ์ด "ฝากหา" (WaitlistCard) ต่อด้วยชื่อรุ่น
    soldOutLinePrefill: (model: string) => `อยากได้รุ่นนี้ครับ/ค่ะ: ${model}`,
    relatedTitle: 'รุ่นใกล้เคียงที่มีตอนนี้',
    // ประโยคเดียวกับการ์ดโหลดไม่สำเร็จของหน้าสินค้า (ProductDetailPage)
    loadError:
      'โหลดข้อมูลสินค้าไม่สำเร็จ อาจเป็นเพราะเน็ตหลุดหรือระบบขัดข้องชั่วคราว ลองใหม่อีกครั้งได้เลย',
  },

```

- [ ] **Step 6: รันให้ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/lib/model-page-meta.test.ts src/lib/product-meta.test.ts`
Expected: PASS

- [ ] **Step 7: รันด่านคำว่า "มือสอง" ให้เห็นว่าไม่ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/test/used-wording.test.ts`
Expected: FAIL — มีบรรทัด `lib/model-page-meta.ts` (และบน Windows มีไฟล์ใน `ALLOWED_FILES` ทุกไฟล์ เพราะ `relative()` คืน `\`)

- [ ] **Step 8: แก้ด่าน** — `apps/web-shop/src/test/used-wording.test.ts`:

```ts
import { dirname, join, relative, resolve, sep } from 'node:path';
```

```ts
const ALLOWED_FILES = new Set([
  'hooks/usePageMeta.ts', // คำอธิบายหน้าตั้งต้น
  'lib/product-meta.ts', // ชื่อหน้าและคำอธิบายของหน้าสินค้า
  'lib/model-page-meta.ts', // ชื่อหน้าและคำอธิบายของหน้ารุ่น
  'pages/landing/UsedIphoneLopburiPage.tsx', // หน้าเจาะคำค้น "iPhone มือสอง ลพบุรี"
]);
```

```ts
    // เทียบด้วย / ทุกระบบ — บน Windows relative() คืน \ แล้วไม่ตรงกับ ALLOWED_FILES
    const name = relative(SRC, file).split(sep).join('/');
```

- [ ] **Step 9: รันให้ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/test/used-wording.test.ts src/lib/model-page-meta.test.ts`
Expected: PASS

- [ ] **Step 10: Commit (เฉพาะเมื่อเจ้าของสั่งแล้ว)**

```bash
git add apps/web-shop/src/lib/copy.ts apps/web-shop/src/lib/product-meta.ts apps/web-shop/src/lib/model-page-meta.ts apps/web-shop/src/lib/model-page-meta.test.ts apps/web-shop/src/test/used-wording.test.ts
git commit -m "หน้ารุ่นหน้าร้าน: ข้อความที่อนุมัติ + title/description"
```

---

### งาน 5: JSON-LD ของหน้ารุ่น + `canonicalPath`

**Files:**
- Modify: `apps/web-shop/src/lib/product-json-ld.ts`
- Modify: `apps/web-shop/src/hooks/usePageMeta.ts`
- Test: `apps/web-shop/src/lib/product-json-ld.test.ts` (ต่อท้าย) · `apps/web-shop/src/hooks/usePageMeta.test.tsx` (ต่อท้าย)

**Interfaces:**
- Produces:
  - `modelPageUrl(slug: string): string`
  - `interface ModelProductJsonLdInput { name; brand; description?; url; images: string[]; prices: number[]; offerCount: number }`
  - `buildModelProductJsonLd(input): Record<string, unknown>`
  - `usePageMeta(title?, description?, options?: { noindex?; image?; canonicalPath?: string })`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน** — ต่อท้าย `product-json-ld.test.ts` (แก้ import บรรทัด 2 ให้รวม `buildModelProductJsonLd, modelPageUrl`):

```ts
import {
  buildBreadcrumbJsonLd,
  buildModelProductJsonLd,
  buildProductJsonLd,
  jsonLdForScript,
  modelPageUrl,
} from './product-json-ld';
```

```ts
describe('หน้ารุ่น', () => {
  const model = {
    name: 'iPhone 15',
    brand: 'Apple',
    description: 'iPhone 15 พร้อมขาย 6 เครื่อง',
    url: `${BASE}/products/iphone-15`,
    images: ['/api/shop/products/u1/photos/front?v=1'],
  };

  it('modelPageUrl = URL เต็มของหน้ารุ่น', () => {
    expect(modelPageUrl('iphone-15')).toBe(`${BASE}/products/iphone-15`);
  });

  it('มีของ = AggregateOffer ช่วงราคา + จำนวนเครื่อง · ไม่ระบุสภาพ (รวมมือ 1 และมือ 2)', () => {
    const ld = buildModelProductJsonLd({ ...model, prices: [25900, 18900, 18900], offerCount: 6 });
    expect(ld).toMatchObject({
      '@type': 'Product',
      name: 'iPhone 15',
      brand: { '@type': 'Brand', name: 'Apple' },
      image: [`${BASE}/api/shop/products/u1/photos/front?v=1`],
      offers: {
        '@type': 'AggregateOffer',
        url: `${BASE}/products/iphone-15`,
        priceCurrency: 'THB',
        lowPrice: '18900',
        highPrice: '25900',
        offerCount: 6,
        availability: 'https://schema.org/InStock',
      },
    });
    expect(ld).not.toHaveProperty('itemCondition');
  });

  it('ขายหมด = ไม่มี offers (หน้าไม่แสดงราคา) และไม่มีรูป', () => {
    const ld = buildModelProductJsonLd({ ...model, images: [], prices: [], offerCount: 0 });
    expect(ld).not.toHaveProperty('offers');
    expect(ld).not.toHaveProperty('image');
  });
});
```

ต่อท้าย `usePageMeta.test.tsx`:

```tsx
describe('usePageMeta — canonicalPath', () => {
  const ogUrl = () => document.querySelector<HTMLMetaElement>('meta[property="og:url"]');

  afterEach(() => {
    ogUrl()?.remove();
    window.history.replaceState(null, '', '/');
  });

  it('ส่ง canonicalPath = canonical และ og:url ชี้ path นั้นแทน path ของหน้า', () => {
    const og = document.createElement('meta');
    og.setAttribute('property', 'og:url');
    document.head.appendChild(og);
    window.history.replaceState(null, '', '/products/00000000-0000-4000-8000-000000000001');
    renderHook(() => usePageMeta('t', 'd', { canonicalPath: '/products/iphone-15' }));
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://www.bestchoicephone.com/products/iphone-15',
    );
    expect(ogUrl()?.content).toBe('https://www.bestchoicephone.com/products/iphone-15');
  });

  it('ไม่ส่ง = path ของหน้าเหมือนเดิม', () => {
    window.history.replaceState(null, '', '/products/abc');
    renderHook(() => usePageMeta('t'));
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://www.bestchoicephone.com/products/abc',
    );
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/lib/product-json-ld.test.ts src/hooks/usePageMeta.test.tsx`
Expected: FAIL — `modelPageUrl is not a function` และ canonical ยังเป็น `/products/00000000-…`

- [ ] **Step 3: เขียนโค้ด** — ต่อท้าย `product-json-ld.ts` (ก่อน `jsonLdForScript`):

```ts
/** URL เต็มของหน้ารุ่น (`/products/<slug>`) — canonical ของหน้ารุ่นและของหน้าเครื่องในรุ่นนั้น */
export function modelPageUrl(slug: string): string {
  return `${CANONICAL_ORIGIN}/products/${encodeURIComponent(slug)}`;
}

export interface ModelProductJsonLdInput {
  name: string;
  brand: string;
  description?: string;
  url: string;
  images: string[];
  /** ราคาของการ์ดที่แสดงบนหน้า */
  prices: number[];
  /** จำนวนเครื่องพร้อมขาย */
  offerCount: number;
}

/** หน้ารุ่นรวมมือ 1 และมือ 2 จึงไม่ใส่ itemCondition · offers เฉพาะเมื่อหน้าแสดงราคา (มีของ) */
export function buildModelProductJsonLd(input: ModelProductJsonLdInput): Record<string, unknown> {
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: input.name,
  };
  if (input.description) jsonLd.description = input.description;
  jsonLd.brand = { '@type': 'Brand', name: input.brand };
  if (input.images.length > 0) jsonLd.image = input.images.map(absoluteUrl);
  const prices = input.prices.filter((p) => p > 0);
  if (prices.length > 0 && input.offerCount > 0) {
    jsonLd.offers = {
      '@type': 'AggregateOffer',
      url: input.url,
      priceCurrency: 'THB',
      lowPrice: String(Math.min(...prices)),
      highPrice: String(Math.max(...prices)),
      offerCount: input.offerCount,
      availability: 'https://schema.org/InStock',
    };
  }
  return jsonLd;
}
```

`usePageMeta.ts` — เพิ่มข้อในคอมเมนต์หัว hook:

```ts
 * - `canonicalPath` = path ที่ canonical/og:url ชี้แทน path ของหน้า (หน้าเครื่องชี้หน้ารุ่น — ข้อ 9)
```

แก้ signature และการคำนวณ canonical:

```ts
export function usePageMeta(
  title?: string,
  description?: string,
  options?: { noindex?: boolean; image?: string; canonicalPath?: string },
) {
  const noindex = options?.noindex === true;
  const image = options?.image;
  const canonicalPath = options?.canonicalPath;
```

```ts
    const canonicalUrl = `${CANONICAL_BASE}${canonicalPath ?? window.location.pathname}`;
```

```ts
  }, [title, description, noindex, image, canonicalPath]);
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/lib/product-json-ld.test.ts src/hooks/usePageMeta.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit (เฉพาะเมื่อเจ้าของสั่งแล้ว)**

```bash
git add apps/web-shop/src/lib/product-json-ld.ts apps/web-shop/src/lib/product-json-ld.test.ts apps/web-shop/src/hooks/usePageMeta.ts apps/web-shop/src/hooks/usePageMeta.test.tsx
git commit -m "หน้ารุ่นหน้าร้าน: JSON-LD AggregateOffer + canonicalPath"
```

---

### งาน 6: หน้ารุ่น + เลือกหน้าตามรูปแบบของ `/products/:id`

**Files:**
- Create: `apps/web-shop/src/types/model-page.ts`
- Create: `apps/web-shop/src/pages/ModelPage.tsx`
- Create: `apps/web-shop/src/pages/ProductRoute.tsx`
- Modify: `apps/web-shop/src/App.tsx` (import บรรทัด 8 · route บรรทัด 58)
- Modify: `apps/web-shop/src/App.redirects.test.tsx`
- Test: `apps/web-shop/src/pages/ModelPage.test.tsx`

**Interfaces:**
- Consumes: งาน 4 (`copy.modelPage.*`, `buildModelPageTitle/Description`) · งาน 5 (`modelPageUrl`, `buildModelProductJsonLd`) · `GET /api/shop/model-pages/:slug` (งาน 3) · `ProductCard`, `Pill`, `Breadcrumb`, `NotFoundPage`
- Produces: `isModelSlug(value): value is string` · `interface ModelPageData` · หน้า `ModelPage` (default export) · `ProductRoute` (default export)

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```tsx
// apps/web-shop/src/pages/ModelPage.test.tsx
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ModelPage from './ModelPage';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const BASE = 'https://www.bestchoicephone.com';

const card = (over: Record<string, unknown>) => ({
  kind: 'UNIT',
  brand: 'Apple',
  model: 'iPhone 15',
  storage: '128GB',
  condition: 'USED',
  minPrice: 18900,
  stockCount: 1,
  monthlyPaymentFrom: null,
  images: [],
  tags: [],
  stock: { display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' },
  ...over,
});

const page = {
  slug: 'iphone-15',
  brand: 'Apple',
  model: 'iPhone 15',
  everNew: true,
  everUsed: true,
  items: [
    card({ id: 'n1', kind: 'GROUP', condition: 'NEW', minPrice: 25900, images: ['/api/shop/products/n1/photos/front?v=1'] }),
    card({ id: 'u1' }),
    card({ id: 'u2', storage: '256GB', minPrice: 21900 }),
  ],
  summary: { count: 3, newFrom: 25900, usedFrom: 18900 },
  related: [{ slug: 'iphone-15-plus', model: 'iPhone 15 Plus' }],
};

function respond(data: unknown) {
  get.mockImplementation((url: string) =>
    url === '/api/shop/model-pages/iphone-15'
      ? Promise.resolve({ data })
      : Promise.reject({ response: { status: 404 } }),
  );
}

function open(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/products/:id" element={<ModelPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function jsonLd(container: HTMLElement): Array<Record<string, unknown>> {
  return Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map(
    (s) => JSON.parse(s.innerHTML) as Record<string, unknown>,
  );
}

const cardIds = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[data-product-card]')).map((e) =>
    e.getAttribute('data-product-card'),
  );

beforeEach(() => {
  get.mockReset();
  const meta = document.createElement('meta');
  meta.setAttribute('name', 'description');
  document.head.appendChild(meta);
});

afterEach(() => {
  document.head
    .querySelectorAll('meta[name="description"], meta[name="robots"], link[rel="canonical"]')
    .forEach((el) => el.remove());
});

it('มีของ: หัวข้อ บรรทัดสรุป การ์ด และ meta ตามที่อนุมัติ', async () => {
  respond(page);
  const { container } = open('/products/iphone-15');
  expect(await screen.findByRole('heading', { level: 1, name: 'iPhone 15' })).toBeTruthy();
  expect(screen.getByText('พร้อมขาย 3 เครื่อง · มือ 1 เริ่ม ฿25,900 · มือ 2 เริ่ม ฿18,900')).toBeTruthy();
  expect(cardIds(container)).toEqual(['n1', 'u1', 'u2']);
  await waitFor(() =>
    expect(document.title).toBe('iPhone 15 มือ 1 และมือสอง ผ่อนได้ | BESTCHOICE ลพบุรี'),
  );
  expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
    'iPhone 15 พร้อมขาย 3 เครื่อง มือ 1 เริ่ม 25,900 บาท มือสองเริ่ม 18,900 บาท ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
  );
  expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
    `${BASE}/products/iphone-15`,
  );
  const product = jsonLd(container).find((j) => j['@type'] === 'Product');
  expect(product?.offers).toMatchObject({
    '@type': 'AggregateOffer',
    lowPrice: '18900',
    highPrice: '25900',
    offerCount: 3,
  });
  expect(jsonLd(container).some((j) => j['@type'] === 'BreadcrumbList')).toBe(true);
  expect(screen.queryByText('รุ่นใกล้เคียงที่มีตอนนี้')).toBeNull();
});

it('ปุ่มกรองมือ 1 / มือ 2 / ความจุ · "ทั้งหมด" ล้างตัวกรอง', async () => {
  respond(page);
  const { container } = open('/products/iphone-15');
  fireEvent.click(await screen.findByRole('button', { name: 'มือ 2 · 2' }));
  expect(cardIds(container)).toEqual(['u1', 'u2']);
  fireEvent.click(screen.getByRole('button', { name: '256GB' }));
  expect(cardIds(container)).toEqual(['u2']);
  fireEvent.click(screen.getByRole('button', { name: 'ทั้งหมด 3' }));
  expect(cardIds(container)).toEqual(['n1', 'u1', 'u2']);
  expect(screen.getByRole('button', { name: 'มือ 1 · 1' })).toBeTruthy();
});

it('ความจุเดียว ไม่มีปุ่มความจุ', async () => {
  respond({ ...page, items: page.items.slice(0, 2), summary: { count: 2, newFrom: 25900, usedFrom: 18900 } });
  open('/products/iphone-15');
  await screen.findByRole('button', { name: 'ทั้งหมด 2' });
  expect(screen.queryByRole('button', { name: '128GB' })).toBeNull();
});

it('ขายหมด: กล่องทักไลน์ + รุ่นใกล้เคียง + ไม่มี offers', async () => {
  respond({ ...page, items: [], summary: { count: 0, newFrom: null, usedFrom: null } });
  const { container } = open('/products/iphone-15');
  expect(
    await screen.findByText('ตอนนี้ iPhone 15 หมด ทักไลน์ไว้ได้ เครื่องเข้าเมื่อไรเจ้าหน้าที่แจ้งให้'),
  ).toBeTruthy();
  const line = screen.getByRole('link', { name: 'ทักไลน์' });
  expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('อยากได้รุ่นนี้ครับ/ค่ะ: iPhone 15');
  expect(screen.getByText('รุ่นใกล้เคียงที่มีตอนนี้')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'iPhone 15 Plus' }).getAttribute('href')).toBe(
    '/products/iphone-15-plus',
  );
  expect(jsonLd(container).find((j) => j['@type'] === 'Product')).not.toHaveProperty('offers');
  await waitFor(() =>
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      'iPhone 15 ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
    ),
  );
});

it('ไม่พบรุ่น (API 404) = หน้า "ไม่พบหน้านี้" + noindex', async () => {
  get.mockRejectedValue({ response: { status: 404 } });
  open('/products/iphone-99');
  expect(await screen.findByRole('heading', { level: 1, name: 'ไม่พบหน้านี้' })).toBeTruthy();
  expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
});

it('ที่อยู่ผิดรูปแบบ = หน้า "ไม่พบหน้านี้" โดยไม่เรียก API', () => {
  open('/products/iPhone_15');
  expect(screen.getByRole('heading', { level: 1, name: 'ไม่พบหน้านี้' })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});
```

แก้ `apps/web-shop/src/App.redirects.test.tsx`:

```tsx
vi.mock('./pages/ModelPage', () => ({ default: () => <Probe name="model" /> }));

/** id สินค้าจริงเป็น UUID — /products/<ไม่ใช่ UUID> คือหน้ารุ่น (ข้อ 9) */
const PID = '00000000-0000-4000-8000-000000000001';
```

ในตารางแรก แทนแถว `['/apply/abc-123', …]` ด้วย:

```tsx
    [`/apply/${PID}`, `product|/products/${PID}|${PID}`],
```

ในตารางที่สอง แทนแถว `['/apply/abc-123?utm_source=fb', …]` ด้วย:

```tsx
    [`/apply/${PID}?utm_source=fb`, `product|/products/${PID}?utm_source=fb|${PID}`],
```

เพิ่มท้ายไฟล์:

```tsx
describe('/products/:id เลือกหน้าตามรูปแบบ', () => {
  it.each([
    [`/products/${PID}`, `product|/products/${PID}|${PID}`],
    ['/products/iphone-15', 'model|/products/iphone-15|iphone-15'],
  ])('%s → %s', (from, expected) => {
    expect(landed(from)).toBe(expected);
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/pages/ModelPage.test.tsx src/App.redirects.test.tsx`
Expected: FAIL — `Failed to resolve import "./ModelPage"` / route `/products/iphone-15` ยังได้ `product|…`

- [ ] **Step 3: สร้าง `apps/web-shop/src/types/model-page.ts`**

```ts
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
```

- [ ] **Step 4: สร้าง `apps/web-shop/src/pages/ModelPage.tsx`**

```tsx
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { api } from '@/lib/api';
import { copy, lineOaMessageUrl } from '@/lib/copy';
import { usePageMeta } from '@/hooks/usePageMeta';
import ShopLayout from '@/components/layout/ShopLayout';
import { Breadcrumb, type Crumb } from '@/components/catalog/Breadcrumb';
import { Pill } from '@/components/catalog/Pill';
import { Button, Container, ProductCard, Skeleton, type ProductGroup } from '@/components';
import {
  absoluteUrl,
  buildBreadcrumbJsonLd,
  buildModelProductJsonLd,
  jsonLdForScript,
  modelPageUrl,
} from '@/lib/product-json-ld';
import { buildModelPageDescription, buildModelPageTitle } from '@/lib/model-page-meta';
import { isModelSlug, type ModelPageData } from '@/types/model-page';
import NotFoundPage from './NotFoundPage';

/**
 * หน้ารุ่นถาวร `/products/<slug>` (ผลตรวจ SEO ข้อ 9) — การ์ดชุดเดียวกับหน้าสินค้าทั้งหมด
 * รุ่นที่ขายหมดยังเปิดได้: กล่องทักไลน์ + รุ่นใกล้เคียง (คำตัดสิน ค1)
 *
 * แยกสามชั้นให้มีผู้เรียก usePageMeta ได้ตัวเดียวต่อจอ: NotFoundPage หรือ ModelPageContent
 * (สองตัวเรียกพร้อมกัน = effect ของตัวนอกทับ title ของตัวใน)
 */
export default function ModelPage() {
  const { id } = useParams<{ id: string }>();
  if (!isModelSlug(id)) return <NotFoundPage />;
  return <ModelPageLoader key={id} slug={id} />;
}

function ModelPageLoader({ slug }: { slug: string }) {
  const { data, isLoading, isError, isFetching, error, refetch } = useQuery({
    queryKey: ['shop-model-page', slug],
    queryFn: () => api.get(`/api/shop/model-pages/${slug}`).then((r) => r.data as ModelPageData),
    // 404 = ไม่มีรุ่นนี้จริง ไม่ต้องลองซ้ำ · อย่างอื่น (429/5xx/เน็ต) ลองอีก 2 ครั้ง
    retry: (failureCount, err) =>
      (err as AxiosError)?.response?.status !== 404 && failureCount < 2,
  });

  if (isError && !data) {
    if ((error as AxiosError | null)?.response?.status === 404) return <NotFoundPage />;
    return (
      <ShopLayout>
        <Container className="py-16">
          <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-8 text-center leading-snug">
            <h1 className="text-xl font-semibold text-foreground">{copy.common.error}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{copy.modelPage.loadError}</p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button
                variant="primary"
                size="lg"
                onClick={() => refetch()}
                disabled={isFetching}
                loading={isFetching}
              >
                {copy.common.retry}
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link to="/products">{copy.notFound.productsCta}</Link>
              </Button>
            </div>
          </div>
        </Container>
      </ShopLayout>
    );
  }

  if (isLoading || !data) {
    return (
      <ShopLayout>
        <Container className="py-6 md:py-8">
          <Skeleton className="h-5 w-48 rounded-full" />
          <Skeleton className="mt-4 h-8 w-40 rounded-full" />
          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-6 md:gap-x-6">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="aspect-[3/4] w-full rounded-2xl" />
            ))}
          </div>
        </Container>
      </ShopLayout>
    );
  }

  return <ModelPageContent data={data} />;
}

type ConditionFilter = 'ALL' | 'NEW' | 'USED';

const deviceCount = (items: ProductGroup[]) => items.reduce((n, p) => n + p.stockCount, 0);
const cardImage = (p: ProductGroup) => p.images?.[0] ?? p.thumbnailUrl;

function ModelPageContent({ data }: { data: ModelPageData }) {
  const [condition, setCondition] = useState<ConditionFilter>('ALL');
  const [storage, setStorage] = useState<string | null>(null);

  const storages = useMemo(
    () => [...new Set(data.items.map((p) => p.storage).filter((s): s is string => !!s))],
    [data.items],
  );
  const newCount = deviceCount(data.items.filter((p) => p.condition === 'NEW'));
  const usedCount = deviceCount(data.items.filter((p) => p.condition === 'USED'));
  const shown = data.items.filter(
    (p) =>
      (condition === 'ALL' || p.condition === condition) && (storage == null || p.storage === storage),
  );
  const soldOut = data.items.length === 0;

  const metaInput = {
    model: data.model,
    everNew: data.everNew,
    everUsed: data.everUsed,
    ...data.summary,
  };
  const description = buildModelPageDescription(metaInput);
  const images = data.items
    .map(cardImage)
    .filter((src): src is string => !!src)
    .slice(0, 3);
  usePageMeta(buildModelPageTitle(metaInput), description, {
    image: images[0] ? absoluteUrl(images[0]) : undefined,
  });

  // แถบเส้นทางที่มองเห็นกับ BreadcrumbList ใน JSON-LD สร้างจากรายการเดียวกัน
  const crumbs: Crumb[] = [
    { label: 'หน้าแรก', to: '/' },
    { label: 'สินค้าทั้งหมด', to: '/products' },
    { label: data.model },
  ];
  const pageUrl = modelPageUrl(data.slug);
  const productJsonLd = jsonLdForScript(
    buildModelProductJsonLd({
      name: data.model,
      brand: data.brand,
      description,
      url: pageUrl,
      images,
      prices: data.items.map((p) => p.minPrice).filter((n): n is number => n != null),
      offerCount: data.summary.count,
    }),
  );
  const breadcrumbJsonLd = jsonLdForScript(buildBreadcrumbJsonLd(crumbs, pageUrl));

  return (
    <ShopLayout>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLd }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd }} />
      <Container className="py-6 md:py-8">
        <Breadcrumb items={crumbs} />
        <h1 className="mt-3 font-display text-2xl md:text-3xl font-semibold leading-snug">
          {data.model}
        </h1>

        {soldOut ? (
          <div className="mt-4 max-w-xl rounded-2xl border border-border bg-card p-5 leading-snug">
            <p className="text-sm md:text-base text-foreground">{copy.modelPage.soldOut(data.model)}</p>
            {/* ปุ่มทักไลน์แบบเดียวกับการ์ด "ไม่พบสินค้า" ของหน้าเครื่อง (variant cta ไม่มีไอคอน) */}
            <Button asChild variant="cta" size="lg" className="mt-4">
              <a
                href={lineOaMessageUrl(copy.modelPage.soldOutLinePrefill(data.model))}
                target="_blank"
                rel="noopener noreferrer"
              >
                {copy.modelPage.soldOutCta}
              </a>
            </Button>
          </div>
        ) : (
          <>
            <p className="mt-1 text-sm md:text-base text-muted-foreground leading-snug">
              {copy.modelPage.summary(data.summary.count, data.summary.newFrom, data.summary.usedFrom)}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Pill
                active={condition === 'ALL' && storage == null}
                onClick={() => {
                  setCondition('ALL');
                  setStorage(null);
                }}
              >
                {copy.modelPage.filterAll(data.summary.count)}
              </Pill>
              {newCount > 0 && (
                <Pill active={condition === 'NEW'} onClick={() => setCondition('NEW')}>
                  {copy.modelPage.filterNew(newCount)}
                </Pill>
              )}
              {usedCount > 0 && (
                <Pill active={condition === 'USED'} onClick={() => setCondition('USED')}>
                  {copy.modelPage.filterUsed(usedCount)}
                </Pill>
              )}
              {storages.length > 1 &&
                storages.map((s) => (
                  <Pill
                    key={s}
                    active={storage === s}
                    onClick={() => setStorage(storage === s ? null : s)}
                  >
                    {s}
                  </Pill>
                ))}
            </div>
            <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-6 md:gap-x-6">
              {shown.map((p, i) => (
                <div key={p.id} data-product-card={p.id} className="flex [&>article]:w-full">
                  <ProductCard product={p} priority={i < 4} />
                </div>
              ))}
            </div>
          </>
        )}

        {soldOut && data.related.length > 0 && (
          <section className="mt-8">
            <h2 className="font-display text-lg md:text-xl font-semibold leading-snug">
              {copy.modelPage.relatedTitle}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {data.related.map((r) => (
                <li key={r.slug}>
                  <Link
                    to={`/products/${r.slug}`}
                    className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-sm font-medium leading-snug ring-1 ring-inset ring-border hover:bg-muted"
                  >
                    {r.model}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Container>
    </ShopLayout>
  );
}
```

- [ ] **Step 5: สร้าง `apps/web-shop/src/pages/ProductRoute.tsx`**

```tsx
import { useParams } from 'react-router';
import ProductDetailPage from './ProductDetailPage';
import ModelPage from './ModelPage';

/** id สินค้าเป็น UUID เสมอ (`@default(uuid())`) — นอกนั้นคือ slug ของหน้ารุ่น */
const PRODUCT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/products/:id` — react-router ประกาศสอง pattern บนช่องเดียวกันไม่ได้ จึงเลือกหน้าจากรูปแบบของช่อง */
export default function ProductRoute() {
  const { id } = useParams<{ id: string }>();
  return id && PRODUCT_ID.test(id) ? <ProductDetailPage /> : <ModelPage />;
}
```

- [ ] **Step 6: ต่อ route ใน `App.tsx`** — แทน `import ProductDetailPage from './pages/ProductDetailPage';` ด้วย:

```tsx
import ProductRoute from './pages/ProductRoute';
```

และแทน route:

```tsx
        {/* UUID = หน้าเครื่อง · อื่น = หน้ารุ่น /products/<slug> (ข้อ 9) — sitemap/prerender มีหน้ารุ่นด้วย */}
        <Route path="/products/:id" element={<ProductRoute />} />
```

- [ ] **Step 7: รันให้ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/pages/ModelPage.test.tsx src/App.redirects.test.tsx src/test/used-wording.test.ts`
Expected: PASS

- [ ] **Step 8: Commit (เฉพาะเมื่อเจ้าของสั่งแล้ว)**

```bash
git add apps/web-shop/src/types/model-page.ts apps/web-shop/src/pages/ModelPage.tsx apps/web-shop/src/pages/ModelPage.test.tsx apps/web-shop/src/pages/ProductRoute.tsx apps/web-shop/src/App.tsx apps/web-shop/src/App.redirects.test.tsx
git commit -m "หน้ารุ่นหน้าร้าน: หน้า /products/<รุ่น> พร้อมตัวกรองและกล่องขายหมด"
```

---

### งาน 7: หน้าเครื่องชี้หน้ารุ่น

**Files:**
- Modify: `apps/web-shop/src/pages/ProductDetailPage.tsx` (import บรรทัด 2 และ 22–28 · `interface ProductDetail` บรรทัด 50–67 · หลังบรรทัด 138 · `usePageMeta` บรรทัด 199 · หลังบล็อก `if (isLoading || !data)` · `crumbs` บรรทัด 314 · `pageUrl` บรรทัด 320)
- Test: `apps/web-shop/src/pages/ProductDetailPage.model-link.test.tsx`

**Interfaces:**
- Consumes: `ProductDetail.modelSlug` (งาน 2) · `modelPageUrl` · `usePageMeta({ canonicalPath })` (งาน 5)

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```tsx
// apps/web-shop/src/pages/ProductDetailPage.model-link.test.tsx
import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ProductDetailPage from './ProductDetailPage';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/components/InstallmentCalculatorCard', () => ({ InstallmentCalculatorCard: () => null }));
vi.mock('@/components/catalog/ProductGallery', () => ({ ProductGallery: () => null }));
vi.mock('@/components/catalog/RelatedSection', () => ({ RelatedSection: () => null }));
vi.mock('@/components/catalog/UnitPicker', () => ({ UnitPicker: () => null }));
vi.mock('@/components/catalog/SpecTable', () => ({ SpecTable: () => null }));
vi.mock('@/components/catalog/WarrantyDetails', () => ({ WarrantyDetails: () => null }));

const BASE = 'https://www.bestchoicephone.com';
const unit = {
  id: 'u1',
  conditionGrade: 'A',
  deviceOrigin: 'THAI',
  cashPrice: 18000,
  installmentPrice: 20000,
  batteryHealth: 84,
  shopWarrantyDays: 60,
  gallery: [],
  gallery360: [],
};
const detail = {
  id: 'u1',
  brand: 'Apple',
  model: 'iPhone 15',
  storage: '128GB',
  color: 'ดำ',
  category: 'PHONE_USED',
  condition: 'USED',
  deviceOrigin: 'THAI',
  gallery: [],
  gallery360: [],
  cashPrice: 18000,
  installmentPrice: 20000,
  tiers: { A: { minPrice: 18000, maxPrice: 18000, units: [unit] } },
};

function mockDetail(url: string, product: unknown) {
  get.mockImplementation((requested: string) => {
    if (requested === url) return Promise.resolve({ data: product });
    if (requested.startsWith('/api/shop/installment-preview')) {
      return Promise.resolve({ data: { available: false } });
    }
    return Promise.reject({ response: { status: 404 } });
  });
}

function Where() {
  return <output aria-label="where">{useLocation().pathname}</output>;
}

function open(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/products/:id" element={<ProductDetailPage />} />
        </Routes>
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function jsonLd(container: HTMLElement): Array<Record<string, unknown>> {
  return Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map(
    (s) => JSON.parse(s.innerHTML) as Record<string, unknown>,
  );
}

beforeEach(() => get.mockReset());
afterEach(() => document.head.querySelectorAll('link[rel="canonical"]').forEach((el) => el.remove()));

it('มี modelSlug: canonical และ url ใน JSON-LD ชี้หน้ารุ่น · ชื่อรุ่นใน breadcrumb เป็นลิงก์', async () => {
  mockDetail('/api/shop/products/u1', { ...detail, modelSlug: 'iphone-15' });
  const { container } = open('/products/u1');
  await waitFor(() =>
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${BASE}/products/iphone-15`,
    ),
  );
  const product = jsonLd(container).find((j) => j['@type'] === 'Product');
  expect((product?.offers as { url: string }).url).toBe(`${BASE}/products/iphone-15`);
  expect(
    screen.getByRole('navigation', { name: 'เส้นทาง' }).querySelector('a[href="/products/iphone-15"]')
      ?.textContent,
  ).toBe('iPhone 15');
  expect(screen.getByLabelText('where').textContent).toBe('/products/u1');
});

it('เครื่องที่ขอขายไปแล้ว (ไม่อยู่ในรายการพร้อมขาย) → พาไปหน้ารุ่น', async () => {
  mockDetail('/api/shop/products/sold', { ...detail, id: 'sold', modelSlug: 'iphone-15' });
  open('/products/sold');
  await waitFor(() => expect(screen.getByLabelText('where').textContent).toBe('/products/iphone-15'));
});

it('API รุ่นเก่า (ไม่มี modelSlug) = ทำงานแบบเดิม ไม่พาไปไหน canonical เป็นของหน้าเอง', async () => {
  mockDetail('/api/shop/products/sold', { ...detail, id: 'sold' });
  open('/products/sold');
  await waitFor(() =>
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${BASE}/products/sold`,
    ),
  );
  expect(screen.getByLabelText('where').textContent).toBe('/products/sold');
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/web-shop && npx vitest run src/pages/ProductDetailPage.model-link.test.tsx`
Expected: FAIL — canonical ยังเป็น `/products/u1` และไม่ถูกพาไป `/products/iphone-15`

- [ ] **Step 3: เขียนโค้ด**

บรรทัด 2:

```tsx
import { useParams, useSearchParams, Link, Navigate } from 'react-router';
```

ในบล็อก import ของ `@/lib/product-json-ld` (บรรทัด 22–28) เพิ่ม `modelPageUrl,`

ใน `interface ProductDetail` เพิ่มหลัง `installmentPrice: number | null;`:

```tsx
  /** slug ของหน้ารุ่น — API รุ่นเก่าไม่ส่ง */
  modelSlug?: string | null;
```

ต่อจากบรรทัด `const selectedUnit = …` (บรรทัด 138):

```tsx
  // หน้ารุ่นของเครื่องนี้ (ผลตรวจ SEO ข้อ 9) — API รุ่นเก่าไม่ส่ง modelSlug = ทำงานแบบเดิมทุกอย่าง
  const modelPath = data?.modelSlug ? `/products/${data.modelSlug}` : null;
  // ลิงก์ของเครื่องที่ขายแล้ว (ไม่อยู่ในรายการพร้อมขาย) พาไปหน้ารุ่น — ตามที่หน้าแผนบอกเจ้าของ
  const requestedGone = !!data && !flatUnits.some((u) => u.id === id);
```

`usePageMeta` (บรรทัด 199–202):

```tsx
  usePageMeta(isGone ? PRODUCT_GONE_TITLE : metaTitle, metaDescription, {
    noindex: isGone,
    image: gallery[0] ? absoluteUrl(gallery[0]) : undefined,
    // canonical ของหน้าเครื่องชี้หน้ารุ่น — Google เก็บหน้ารุ่นหน้าเดียวแทนหน้าเครื่องที่เกือบซ้ำกัน
    canonicalPath: modelPath ?? undefined,
  });
```

ต่อจากบล็อก `if (isLoading || !data) { … }` ที่ return Skeleton (ก่อนบรรทัด `const monthlyFrom` / ตัวแปรของหน้าที่โหลดแล้ว — ใต้จุดนี้ไม่มี hook แล้ว):

```tsx
  if (modelPath && requestedGone) return <Navigate to={modelPath} replace />;
```

`crumbs` (บรรทัด 314–318):

```tsx
  const crumbs: Crumb[] = [
    { label: 'หน้าแรก', to: '/' },
    { label: 'สินค้าทั้งหมด', to: '/products' },
    { label: data.model, to: modelPath ?? undefined },
  ];
```

`pageUrl` (บรรทัด 320):

```tsx
  const pageUrl = data.modelSlug ? modelPageUrl(data.modelSlug) : productPageUrl(id ?? data.id);
```

- [ ] **Step 4: รันให้ผ่าน + เทสต์เดิมของหน้าเครื่อง**

Run: `cd apps/web-shop && npx vitest run src/pages/ProductDetailPage.model-link.test.tsx src/pages/ProductDetailPage.seo.test.tsx src/pages/ProductDetailPage.down.test.tsx`
Expected: PASS ทั้งสามไฟล์ (เทสต์เดิมไม่มี `modelSlug` จึงได้พฤติกรรมเดิม)

- [ ] **Step 5: Commit (เฉพาะเมื่อเจ้าของสั่งแล้ว)**

```bash
git add apps/web-shop/src/pages/ProductDetailPage.tsx apps/web-shop/src/pages/ProductDetailPage.model-link.test.tsx
git commit -m "หน้าเครื่อง: canonical ชี้หน้ารุ่น และพาเครื่องที่ขายแล้วไปหน้ารุ่น"
```

---

### งาน 8: prerender หน้ารุ่น + sitemap มีเฉพาะหน้ารุ่น

**Files:**
- Modify: `apps/web-shop/scripts/prerender-products.mjs`
- Modify: `apps/web-shop/scripts/prerender.mjs` (import บรรทัด 38–42 · `captureRoute` บรรทัด 132–192 · ช่วง "หน้าสินค้าที่ขายอยู่" บรรทัด 270–318 · sitemap บรรทัด 331–339)
- Modify: `tools/shop-refresh/sitemap-products.mjs` (ถ้อยคำ log เท่านั้น)
- Test: `apps/web-shop/scripts/prerender-products.test.mjs` (ต่อท้าย)

**Interfaces:**
- Consumes: `GET /api/shop/model-pages` (งาน 3) · หน้ารุ่น (งาน 6) · canonical ของหน้าเครื่อง (งาน 7)
- Produces: `listModelPageSlugs(apiBase): Promise<string[]>` · `canonicalMatches(route, canonical, kind: 'page' | 'unit' | 'model'): boolean` · `MAX_MODEL_ROUTES`

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน** — แก้ import บรรทัด 5 แล้วต่อท้ายไฟล์:

```js
import {
  canonicalMatches,
  createSpacer,
  listModelPageSlugs,
  unexpectedlyMissingProducts,
} from './prerender-products.mjs';
```

```js
test('canonicalMatches: หน้าทั่วไปและหน้ารุ่นต้องชี้ตัวเอง', () => {
  assert.equal(canonicalMatches('/about', 'https://www.bestchoicephone.com/about', 'page'), true);
  const thai = '/ผ่อนไอโฟนลพบุรี';
  assert.equal(canonicalMatches(thai, `https://www.bestchoicephone.com${encodeURI(thai)}`, 'page'), true);
  assert.equal(
    canonicalMatches('/products/iphone-15', 'https://www.bestchoicephone.com/products/iphone-15', 'model'),
    true,
  );
  assert.equal(
    canonicalMatches('/products/iphone-15', 'https://www.bestchoicephone.com/products/iphone-15-pro', 'model'),
    false,
  );
});

test('canonicalMatches: หน้าเครื่องชี้ตัวเอง (API รุ่นเก่า) หรือชี้หน้ารุ่นได้ — นอกนั้นไม่ได้', () => {
  const route = `/products/${A}`;
  assert.equal(canonicalMatches(route, `https://www.bestchoicephone.com${route}`, 'unit'), true);
  assert.equal(canonicalMatches(route, 'https://www.bestchoicephone.com/products/iphone-15', 'unit'), true);
  assert.equal(canonicalMatches(route, `https://www.bestchoicephone.com/products/${B}`, 'unit'), false);
  assert.equal(canonicalMatches(route, 'https://www.bestchoicephone.com/products', 'unit'), false);
  assert.equal(canonicalMatches(route, 'https://evil.example/products/iphone-15', 'unit'), false);
});

test('listModelPageSlugs: แกะ { success, data } · กรองรูปแบบ · ไม่ซ้ำ · ไม่รับ UUID', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    new Response(
      JSON.stringify({
        success: true,
        data: [
          { slug: 'iphone-15' },
          { slug: 'iphone-15' },
          { slug: 'iPhone 15' },
          { slug: A },
          { slug: '../x' },
          { slug: 'iphone-16-pro' },
          {},
        ],
      }),
      { status: 200 },
    ),
  );
  assert.deepEqual(await listModelPageSlugs('https://api.example'), ['iphone-15', 'iphone-16-pro']);
});

test('listModelPageSlugs: API ตอบไม่ได้ = throw', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 404 }));
  await assert.rejects(listModelPageSlugs('https://api.example'), /model-pages.*404/);
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `node --test apps/web-shop/scripts/prerender-products.test.mjs`
Expected: FAIL — `does not provide an export named 'canonicalMatches'`

- [ ] **Step 3: เขียนโค้ดใน `prerender-products.mjs`** — ต่อจาก `const PAGE_LIMIT = 100;`:

```js
const ORIGIN = 'https://www.bestchoicephone.com';
/** slug หน้ารุ่น — กติกาเดียวกับ API (model-page.util.ts) และเว็บ (src/types/model-page.ts) */
const MODEL_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** เพดานรายชื่อหน้ารุ่น — วันนี้ 19 รุ่น */
export const MAX_MODEL_ROUTES = 200;

/** หน้ารุ่นทุกหน้า (ผลตรวจ SEO ข้อ 9) — รุ่นที่เคยขึ้นเว็บ รวมรุ่นที่ขายหมด · เรียงรุ่นใหม่ก่อน */
export async function listModelPageSlugs(apiBase) {
  const res = await fetch(`${apiBase}/api/shop/model-pages`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`GET /api/shop/model-pages → ${res.status}`);
  const body = await res.json();
  // API ห่อด้วย { success, data } — เผื่อรุ่นที่ไม่ห่อด้วย
  const payload = body && typeof body === 'object' && 'success' in body ? body.data : body;
  const rows = Array.isArray(payload) ? payload : [];
  const slugs = [];
  for (const row of rows) {
    const slug = row?.slug;
    if (typeof slug === 'string' && slug.length <= 60 && MODEL_SLUG.test(slug) && !UUID.test(slug)) {
      if (!slugs.includes(slug)) slugs.push(slug);
    }
  }
  return slugs.slice(0, MAX_MODEL_ROUTES);
}

/**
 * canonical ที่ยอมรับของ snapshot — หน้าทั่วไป/หน้ารุ่นต้องชี้ตัวเอง · หน้าเครื่อง (`unit`) ชี้ตัวเอง
 * (API รุ่นเก่าที่ยังไม่ส่ง modelSlug) หรือชี้หน้ารุ่นได้ (ข้อ 9)
 * canonical จาก usePageMeta percent-encode อักษรไทยแล้ว — เทียบกับ route ที่ encode ให้ตรงกัน
 */
export function canonicalMatches(route, canonical, kind) {
  if (canonical === `${ORIGIN}${encodeURI(route)}`) return true;
  if (kind !== 'unit') return false;
  const m = /^https:\/\/www\.bestchoicephone\.com\/products\/([^/?#]+)$/.exec(canonical);
  return !!m && MODEL_SLUG.test(m[1]) && !UUID.test(m[1]);
}
```

แก้คอมเมนต์ของ `sitemapWithProducts` (ตัวโค้ดเดิมใช้ได้กับ slug เพราะสร้าง `/products/<key>`):

```js
/**
 * แทรก <url> ของหน้าสินค้าก่อน </urlset> — static 14 หน้าคงเดิมทุกตัวอักษร
 * ตั้งแต่ข้อ 9 ผู้เรียกส่ง slug ของหน้ารุ่น (หน้าเครื่องไม่เข้า sitemap แล้ว — canonical ชี้หน้ารุ่น)
 */
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `node --test apps/web-shop/scripts/prerender-products.test.mjs`
Expected: PASS ทุกเทสต์ (รวมของเดิม)

- [ ] **Step 5: แก้ `prerender.mjs`**

import (บรรทัด 38–42) เพิ่ม `canonicalMatches,` และ `listModelPageSlugs,`

`captureRoute` — แทนบรรทัดประกาศ:

```js
// kind: 'page' = หน้า marketing · 'unit' = หน้าเครื่อง /products/<uuid> · 'model' = หน้ารุ่น /products/<slug> (ข้อ 9)
async function captureRoute(context, { path: route, apiDependent, kind = 'page' }) {
  const product = kind !== 'page';
```

ต่อจากบรรทัดที่อ่าน `canonical` เพิ่ม:

```js
    const finalPath = new URL(page.url()).pathname;
```

ก่อนด่าน `if (!title.includes('BESTCHOICE'))` เพิ่ม:

```js
    // หน้าเครื่องที่ขายระหว่าง build ถูกพาไปหน้ารุ่น — ห้ามแช่หน้ารุ่นไว้ใต้ที่อยู่ของเครื่อง
    if (finalPath !== encodeURI(route)) {
      throw new Error(`${route}: ถูกพาไปหน้าอื่น (${decodeURI(finalPath)})`);
    }
```

แทนด่าน canonical เดิม (`if (canonical !== \`https://www.bestchoicephone.com${encodeURI(route)}\`) { … }`) ด้วย:

```js
    if (!canonicalMatches(route, canonical, kind)) {
      throw new Error(`${route}: canonical ไม่ตรง ("${canonical}")`);
    }
```

ใต้ `captureWithRetry` (ก่อน `const preview = startPreview();`) เพิ่ม helper:

```js
const PRODUCT_CONCURRENCY = 4;

/** ดึงรายการ — ไม่ได้ = โหมดเข้มล้ม / ปกติเตือนแล้วข้ามทั้งชุด */
async function listOrSkip(label, load) {
  try {
    return await load();
  } catch (err) {
    if (STRICT) throw new Error(`โหมดเข้ม: ดึง${label}ไม่สำเร็จ — ${err.message}`);
    console.warn(`⚠ ดึง${label}ไม่สำเร็จ — ข้าม snapshot ชุดนี้: ${err.message}`);
    return [];
  }
}

/** เก็บทีละ PRODUCT_CONCURRENCY หน้า · หน้าที่ล้มถูกข้าม · snapshot ติดป้าย `tag` = key ของหน้า */
async function captureMany(context, keys, toPath, kind, tag) {
  const out = [];
  for (let i = 0; i < keys.length; i += PRODUCT_CONCURRENCY) {
    const batch = keys.slice(i, i + PRODUCT_CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map((key) => captureWithRetry(context, { path: toPath(key), apiDependent: true, kind })),
    );
    results.forEach((r, j) => {
      if (r.status === 'fulfilled') out.push({ ...r.value, [tag]: batch[j] });
      else console.warn(`⚠ ข้าม ${toPath(batch[j])}: ${r.reason?.message ?? r.reason}`);
    });
  }
  return out;
}

/** สรุปบรรทัดเดียวต่อชุด — ข้ามทีละหน้าเงียบเกินไปถ้าล้มทั้งชุด (build ไม่ล้ม ตั้งใจ best effort) */
function reportCaptured(label, keys, snapshots, tag, emptyWarning) {
  if (keys.length === 0) return;
  const captured = snapshots.filter((s) => s[tag]).length;
  const summary = `${label}: เก็บได้ ${captured} จาก ${keys.length} หน้า`;
  if (captured === 0) console.warn(`⚠ ${summary}${emptyWarning ? ` — ${emptyWarning}` : ''}`);
  else console.log(`${captured < keys.length ? '⚠' : '✓'} ${summary}`);
}

/** โหมดเข้ม: หน้าที่ตั้งใจเก็บแต่เก็บไม่ได้ และยังอยู่ในรายการรอบสอง ⇒ ล้ม (ดู unexpectedlyMissingProducts) */
async function assertNoneMissing(label, keys, snapshots, tag, relist) {
  const captured = snapshots.filter((s) => s[tag]).map((s) => s[tag]);
  let stillListed;
  if (captured.length < keys.length) {
    try {
      stillListed = await relist();
    } catch (err) {
      stillListed = null;
      console.warn(`⚠ ดึงรายการ${label}รอบสองไม่สำเร็จ: ${err.message}`);
    }
  }
  const missing = unexpectedlyMissingProducts(keys, captured, stillListed);
  if (missing.length > 0) {
    throw new Error(`โหมดเข้ม: เก็บ${label}ไม่ได้ ${missing.length} หน้าที่ยังอยู่ในรายการ (${missing.join(', ')})`);
  }
}
```

แทนช่วงตั้งแต่ `// หน้าสินค้าที่ขายอยู่ (ส่วน B6)` จนจบบล็อก `if (STRICT) { … }` (ก่อน `} finally {`) ด้วย:

```js
    // หน้าเครื่องที่ขายอยู่ (ส่วน B6 — เก็บไว้ให้ลิงก์ในแชทมีตัวอย่างชื่อรุ่น) + หน้ารุ่น (ข้อ 9 — เข้า sitemap)
    // best effort ทั้งชุด: ล้มเฉพาะตัวไหนก็ข้ามตัวนั้น · โหมดเข้มตัดสินท้ายรอบ
    const productIds = await listOrSkip('รายการสินค้า', () => listInStockProductIds(API_BASE));
    const modelSlugs = await listOrSkip('รายชื่อหน้ารุ่น', () => listModelPageSlugs(API_BASE));
    snapshots.push(
      ...(await captureMany(context, productIds, (id) => `/products/${id}`, 'unit', 'productId')),
      ...(await captureMany(context, modelSlugs, (slug) => `/products/${slug}`, 'model', 'modelSlug')),
    );
    reportCaptured('หน้าเครื่อง', productIds, snapshots, 'productId');
    reportCaptured('หน้ารุ่น', modelSlugs, snapshots, 'modelSlug', 'sitemap รอบนี้ไม่มีหน้าสินค้าเลย');
    if (STRICT) {
      await assertNoneMissing('หน้าเครื่อง', productIds, snapshots, 'productId', () =>
        listInStockProductIds(API_BASE),
      );
      await assertNoneMissing('หน้ารุ่น', modelSlugs, snapshots, 'modelSlug', () =>
        listModelPageSlugs(API_BASE),
      );
    }
```

แทนช่วง sitemap (บรรทัด 331–339) ด้วย:

```js
  // sitemap.xml = 14 หน้าเดิมจาก public + หน้ารุ่นที่ snapshot สำเร็จ (ข้อ 9)
  // หน้าเครื่องไม่เข้า sitemap แล้ว — canonical ของหน้าเครื่องชี้หน้ารุ่น
  const modelSlugsDone = snapshots.filter((s) => s.modelSlug).map((s) => s.modelSlug);
  const sitemapPath = path.join(DIST, 'sitemap.xml');
  const today = new Date().toISOString().slice(0, 10);
  await writeFile(
    sitemapPath,
    sitemapWithProducts(await readFile(sitemapPath, 'utf8'), modelSlugsDone, today),
  );
  console.log(`✓ sitemap.xml + ${modelSlugsDone.length} หน้ารุ่น`);
```

ในคอมเมนต์หัวไฟล์ ต่อท้ายข้อของโหมดเข้มหนึ่งบรรทัด:

```js
 * - หน้ารุ่น /products/<slug> (ผลตรวจ SEO ข้อ 9) เก็บทุกรุ่นที่เคยขึ้นเว็บ และเป็นหน้าสินค้าชุดเดียวใน sitemap
```

- [ ] **Step 6: แก้ถ้อยคำ log ของ `tools/shop-refresh/sitemap-products.mjs`** (โค้ดเดิมนับ `/products/<อะไรก็ได้>` จึงนับหน้ารุ่นได้เลย) — แทนคำว่า "หน้าเครื่อง" ด้วย "หน้าสินค้า" ใน: คอมเมนต์หัวไฟล์ (สามบรรทัด) · คอมเมนต์ของ `productUrls` · ข้อความใน `dropProblem` · `liveMismatch` · `console.log` ของ `check-drop` · `console.log` ของ `verify-live` · และเพิ่มคอมเมนต์ใต้หัวไฟล์:

```js
 * ตั้งแต่ข้อ 9 (หน้ารุ่น) sitemap มีหน้ารุ่นแทนหน้าเครื่อง — รอบแรกหลังเปลี่ยนจำนวนลดจาก ~47 เหลือ ~19
 * ถ้ารอบตั้งเวลาวิ่งก่อน deploy หลักขึ้น sitemap ใหม่ ด่าน check-drop จะล้มหนึ่งครั้ง ⇒ กด Run workflow ติ๊ก allow_big_drop
```

- [ ] **Step 7: รันเทสต์ของสองเครื่องมือ**

Run: `node --test apps/web-shop/scripts/prerender-products.test.mjs tools/shop-refresh/sitemap-products.test.mjs`
Expected: PASS

- [ ] **Step 8: Commit (เฉพาะเมื่อเจ้าของสั่งแล้ว)**

```bash
git add apps/web-shop/scripts/prerender-products.mjs apps/web-shop/scripts/prerender-products.test.mjs apps/web-shop/scripts/prerender.mjs tools/shop-refresh/sitemap-products.mjs
git commit -m "prerender: เก็บหน้ารุ่น + sitemap มีเฉพาะหน้ารุ่น"
```

---

### งาน 9: ตรวจทั้งชุดก่อนส่ง

**Files:** ไม่มีไฟล์ใหม่

- [ ] **Step 1: API**

Run: `cd apps/api && npx jest src/modules/shop-catalog && cd ../.. && ./tools/check-types.sh api`
Expected: PASS · 0 errors

- [ ] **Step 2: เว็บ (vitest ไม่รันใน CI — ต้องรันที่นี่)**

Run: `cd apps/web-shop && npx vitest run`
Expected: PASS ทุกไฟล์

Run: `cd apps/web-shop && npx tsc --noEmit && npx eslint "src/**/*.{ts,tsx}"`
Expected: 0 errors

- [ ] **Step 3: build + prerender จริงกับ API บน prod (ส่วน A ต้องขึ้นแล้ว)**

Run: `npx playwright install chromium && npm run build:prerender --workspace=apps/web-shop`
Expected: log มี `✓ หน้ารุ่น: เก็บได้ 19 จาก 19 หน้า` (ตัวเลขตามวันนั้น) · `✓ sitemap.xml + 19 หน้ารุ่น`

Run:

```bash
grep -o '<title>[^<]*</title>' apps/web-shop/dist/products/iphone-15/index.html
grep -o '<link rel="canonical"[^>]*>' apps/web-shop/dist/products/iphone-15/index.html
grep -c '"AggregateOffer"' apps/web-shop/dist/products/iphone-15/index.html
grep -c '<loc>https://www.bestchoicephone.com/products/' apps/web-shop/dist/sitemap.xml
grep -cE '/products/[0-9a-f]{8}-' apps/web-shop/dist/sitemap.xml
```

Expected: title `iPhone 15 มือ 1 และมือสอง ผ่อนได้ | BESTCHOICE ลพบุรี` · canonical `https://www.bestchoicephone.com/products/iphone-15` · AggregateOffer ≥ 1 · จำนวน `<loc>` หน้าสินค้า = จำนวนรุ่น · UUID ใน sitemap = 0

ดูหน้าเครื่องหนึ่งหน้า: `grep -o '<link rel="canonical"[^>]*>' apps/web-shop/dist/products/<uuid>/index.html` → ชี้ `/products/<slug>`

- [ ] **Step 4: เปิดดูบนเบราว์เซอร์ (มือถือ + เดสก์ท็อป)** — `npm run preview --workspace=apps/web-shop` แล้วเปิด `/products/iphone-15` · ปุ่มกรอง · การ์ดกดแล้วไปหน้าเครื่อง · รุ่นที่ขายหมด (เลือกจาก `GET /api/shop/model-pages` ตัวที่ `items` ว่าง ถ้ามี) · `/products/iphone-99` = ไม่พบหน้านี้

- [ ] **Step 5: หลัง deploy ส่วน B (เมื่อเจ้าของสั่ง)**

```bash
curl -s https://www.bestchoicephone.com/products/iphone-15 | grep -o '<title>[^<]*</title>'
curl -s https://www.bestchoicephone.com/sitemap.xml | grep -c '/products/'
```

แล้วเจ้าของส่ง sitemap ใหม่ใน Search Console · ถ้ารอบ shop-refresh ล้มที่ "หน้าเครื่องไม่หายเกินครึ่ง" ในรอบแรก = กด Run workflow ติ๊ก `allow_big_drop` หนึ่งครั้ง
