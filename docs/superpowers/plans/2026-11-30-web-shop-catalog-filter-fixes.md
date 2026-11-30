# หน้าร้าน /products: ตัวกรองรุ่นเรียงใหม่→เก่า · รุ่นตามมือ 1 / มือ 2 · ถอดตัวกรองเครื่องไทย/นอก — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ดรอปดาวน์ "รุ่น" ในตัวกรองหน้า `/products` เรียงรุ่นใหม่ → รุ่นเก่า, แสดงเฉพาะรุ่นที่มีของตามที่เลือก "iPhone มือ 1 / มือ 2" (ตัวเลขในวงเล็บนับตามประเภทนั้น), และเอาตัวกรอง "เครื่องไทย / เครื่องนอก" ออก

**Architecture:** `GET /api/shop/models` (`ShopCatalogService.listAvailableModels`) group ตาม (รุ่น, หมวด) แล้วคืนจำนวนแยกมือ 1 / มือ 2 พร้อมเรียงด้วย `modelRank` ตัวเดียวกับที่เรียงการ์ดและหน้ารุ่น · ฝั่งเว็บ `lib/model-options.ts` ตัดรายการรุ่นตามประเภทเครื่อง และล้างรุ่นที่เลือกเมื่อเปลี่ยนประเภทแล้วรุ่นนั้นไม่มีของ · ถอดกลุ่มปุ่มไทย/นอกออกจาก `FilterSidebar` (ลิงก์เก่าที่มี `?deviceOrigin=` ยังกรองได้และมีป้ายกดล้างเหมือนเดิม — ป้ายไทย/นอกบนการ์ดยังอยู่)

**Tech Stack:** NestJS + Prisma + jest (API) · React + TanStack Query + react-router + vitest/testing-library + Playwright (web-shop)

**Spec:** คำสั่งเจ้าของ 2026-11-30 (สามข้อ) — บันทึกใน `docs/superpowers/specs/2026-11-30-web-shop-rate2-follows-down-design.md` หัวข้อ 10 "PR 1" · งานนี้เคยทำบนโค้ดเก่าใน working tree หลัก (ล้าหลัง origin/main 277 commit) — **ห้ามคัดลอกจากที่นั่น** โค้ดในแผนนี้เขียนจาก origin/main `9e9bc4c02`

## Global Constraints

- ทำใน worktree ใหม่ `d:\BESTCHOICE APP\BESTCHOICE\.worktrees\shop-catalog-filters` branch `fix/web-shop-catalog-filters` (แตกจาก `origin/main`) เท่านั้น — ทุก path ในแผนนับจาก root ของ worktree นั้น · **ห้ามแตะ** working tree หลัก `d:\BESTCHOICE APP\BESTCHOICE` (มีงานค้างของ session อื่น) และ worktree อื่น
- **ห้าม `git commit` / `git push` / เปิด PR จนกว่าเจ้าของจะสั่งตรง ๆ** — ทุก task จบที่ "Checkpoint" (รันเทสต์ แล้วรายงาน)
- ลำดับรุ่น = `modelRank` (`apps/api/src/modules/shop-catalog/catalog-item.util.ts`) ตัวเดียวกับการ์ดและหน้ารุ่น — **ห้ามเขียนกติกาเรียงรุ่นชุดใหม่** · รุ่นที่ `modelRank` อ่านไม่ออก (ได้ 0) ไปท้าย เรียงตามชื่อ
- ไม่แตะหน้า `/sell` (`ShopBuybackService.getCatalog` ใช้ลำดับของตัวเองอยู่ — นอกขอบเขต)
- ลิงก์เก่าที่มี `?deviceOrigin=` ยังกรองได้ + ป้าย "เครื่องไทย/เครื่องนอก ✕" เหนือรายการยังกดล้างได้ (โค้ดเดิมใน `CatalogPage`) · API ยังรับ `deviceOrigin` · ป้ายไทย/นอกบนการ์ดและหน้ารายละเอียดยังอยู่
- API รุ่นเก่ากับเว็บใหม่ต้องไม่พัง: `newCount` / `usedCount` ไม่มี → ใช้ `count` (ไม่ตัดรุ่น ไม่ล้างรุ่น)
- ข้อความ UI ภาษาไทยเดิม ไม่มีข้อความใหม่บนหน้าจอ · ไม่มีสีใหม่
- คำสั่งรันเทสต์ API: จาก `apps/api` ใช้ `NODE_OPTIONS=--max-old-space-size=8192 npm test -- <ไฟล์>` (jest แบบ runInBand — รันขนานแล้วหน่วยความจำไม่พอ)
- Prettier ตรวจบนรูป LF (working copy เป็น CRLF): `tr -d '\r' < <ไฟล์> | npx prettier --stdin-filepath <ไฟล์> --check` — ตรวจเฉพาะไฟล์ที่สร้างใหม่ ไฟล์เดิมหลายไฟล์ยังไม่ได้จัดรูปบน main

---

### Task 0: เตรียม worktree

**Files:** ไม่มี (ตั้งค่าเครื่อง)

- [ ] **Step 1: สร้าง worktree จาก origin/main**

```bash
cd "/d/BESTCHOICE APP/BESTCHOICE"
git fetch origin main
git worktree add -b fix/web-shop-catalog-filters .worktrees/shop-catalog-filters origin/main
```

- [ ] **Step 2: ติดตั้งแพ็กเกจในตัว worktree**

worktree ที่ไม่มี `node_modules` ของตัวเองจะไปเจอ `node_modules` ของ working tree หลัก ซึ่ง `@installment/shared` ชี้ไป `packages/shared` ของโค้ดเก่า ⇒ ต้องติดตั้งในตัว worktree

```bash
cd "/d/BESTCHOICE APP/BESTCHOICE/.worktrees/shop-catalog-filters"
npm install
npm run build --workspace=@installment/shared
cd apps/api && npx prisma generate && npx prisma generate --schema=prisma-finance/schema.prisma
```

Expected: ติดตั้งจบไม่มี error · `ls -la node_modules/@installment/shared` ชี้ไป `.worktrees/shop-catalog-filters/packages/shared`

- [ ] **Step 3: Checkpoint** — รายงานว่า worktree พร้อม (branch + commit ฐาน `git log --oneline -1`)

---

### Task 1: API — รายชื่อรุ่นเรียงใหม่→เก่า และนับแยกมือ 1 / มือ 2

**Files:**
- Modify: `apps/api/src/modules/shop-catalog/shop-catalog.service.ts` (เมธอด `listAvailableModels` ราวบรรทัด 601)
- Modify: `apps/api/src/modules/shop-catalog/shop-catalog.service.spec.ts` (describe `listAvailableModels` ราวบรรทัด 620)
- Modify: `apps/api/src/modules/shop-catalog/shop-catalog.model-pages.spec.ts` (mock `groupBy` ราวบรรทัด 46–63 และบรรทัด 87)

**Interfaces:**
- Produces: `listAvailableModels(): Promise<Array<{ model: string; count: number; newCount: number; usedCount: number }>>` — `count` = ทุกหมวด · `newCount` = `PHONE_NEW` · `usedCount` = `PHONE_USED` · เรียง `modelRank` มาก → น้อย แล้วชื่อ
- Consumes: `modelRank` จาก `./catalog-item.util` (import อยู่แล้วในไฟล์นี้)

- [ ] **Step 1: แก้เทสต์ให้คาดพฤติกรรมใหม่ (ต้องแดง)**

ใน `shop-catalog.service.spec.ts` แทน describe `listAvailableModels` ทั้งก้อนด้วย:

```ts
  describe('listAvailableModels', () => {
    it('group ตามรุ่น + หมวด · นับแยกมือ 1 / มือ 2 · เรียงรุ่นใหม่ → เก่า (modelRank ตัวเดียวกับการ์ด)', async () => {
      prisma.product.groupBy.mockResolvedValue([
        { model: 'iPhone 15', category: 'PHONE_USED', _count: { id: 9 } },
        { model: 'iPhone 16', category: 'PHONE_NEW', _count: { id: 1 } },
        { model: 'iPhone 16', category: 'PHONE_USED', _count: { id: 3 } },
        { model: 'iPhone SE (3rd gen)', category: 'PHONE_USED', _count: { id: 2 } },
        { model: 'iPhone 17 Pro', category: 'PHONE_NEW', _count: { id: 2 } },
        { model: 'iPhone 16 Pro Max', category: 'PHONE_USED', _count: { id: 1 } },
      ]);

      const result = await service.listAvailableModels();

      expect(prisma.product.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['model', 'category'],
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              { brand: 'Apple' },
              { status: 'IN_STOCK' },
              { deletedAt: null },
            ]),
          }),
        }),
      );
      expect(result).toEqual([
        { model: 'iPhone 17 Pro', count: 2, newCount: 2, usedCount: 0 },
        { model: 'iPhone 16 Pro Max', count: 1, newCount: 0, usedCount: 1 },
        { model: 'iPhone 16', count: 4, newCount: 1, usedCount: 3 },
        { model: 'iPhone 15', count: 9, newCount: 0, usedCount: 9 },
        // modelRank อ่านไม่ออก (0) → ท้ายสุด ไม่ว่ามีของกี่เครื่อง
        { model: 'iPhone SE (3rd gen)', count: 2, newCount: 0, usedCount: 2 },
      ]);
    });

    it('รุ่นที่ modelRank เท่ากัน → เรียงตามชื่อ', async () => {
      prisma.product.groupBy.mockResolvedValue([
        { model: 'iPhone SE (3rd gen)', category: 'PHONE_USED', _count: { id: 1 } },
        { model: 'iPhone SE (2nd gen)', category: 'PHONE_USED', _count: { id: 5 } },
      ]);
      const result = await service.listAvailableModels();
      expect(result.map((r) => r.model)).toEqual(['iPhone SE (2nd gen)', 'iPhone SE (3rd gen)']);
    });
  });
```

- [ ] **Step 2: แก้ mock ของเทสต์หน้ารุ่น ไม่ให้แยกสองคำขอด้วยจำนวนคอลัมน์**

หลังแก้ ทั้งรายชื่อหน้ารุ่นและรุ่นที่มีของ group สองคอลัมน์เหมือนกัน ⇒ แยกด้วยเงื่อนไข `IN_STOCK` แทน · ใน `shop-catalog.model-pages.spec.ts`:

แทนคอมเมนต์ + `inStockRows` + mock `groupBy` (บรรทัดราว 46–63) ด้วย:

```ts
  // groupBy สองแบบ: รายชื่อรุ่น (รวมเครื่องที่ขายแล้ว — ไม่มี IN_STOCK) · รุ่นที่มีของ (listAvailableModels — มี IN_STOCK)
  // ทั้งคู่ group ตาม model + category จึงแยกด้วยเงื่อนไขสถานะ ไม่ใช่จำนวนคอลัมน์
  const registryRows = [
    { model: 'iPhone 15', category: 'PHONE_USED', _count: { id: 5 } },
    { model: 'iPhone 15', category: 'PHONE_NEW', _count: { id: 1 } },
    { model: 'iPhone 15 Plus', category: 'PHONE_USED', _count: { id: 1 } },
  ];
  const inStockRows = [
    { model: 'iPhone 15', category: 'PHONE_USED', _count: { id: 6 } },
    { model: 'iPhone 15 Plus', category: 'PHONE_USED', _count: { id: 1 } },
  ];
  const isInStockQuery = (args: { where?: unknown }) =>
    JSON.stringify(args.where ?? {}).includes('"IN_STOCK"');
```

และใน `beforeEach` แทน mock `groupBy` เดิมด้วย:

```ts
        groupBy: jest.fn(async (args: { by: string[]; where?: unknown }) =>
          isInStockQuery(args) ? inStockRows : registryRows,
        ),
```

ในเทสต์ `listModelPages` (บรรทัดราว 87) แทนการหา call ด้วย `by.length === 2`:

```ts
    const [registryCall] = prisma.product.groupBy.mock.calls.find(
      ([args]: [{ by: string[]; where?: unknown }]) => !isInStockQuery(args),
    );
```

- [ ] **Step 3: รันเทสต์ — ต้องแดงเฉพาะ `listAvailableModels`**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/shop-catalog.service.spec.ts src/modules/shop-catalog/shop-catalog.model-pages.spec.ts`
Expected: FAIL 2 เทสต์ใน describe `listAvailableModels` (ได้ `by: ['model']` / ลำดับตามจำนวน) · เทสต์หน้ารุ่นผ่าน

- [ ] **Step 4: แก้ `listAvailableModels`**

ใน `shop-catalog.service.ts` แทนเมธอดเดิมทั้งเมธอดด้วย:

```ts
  /**
   * รุ่นที่มีของ (ดรอปดาวน์ "รุ่น" ของหน้ารวม) · นับแยกมือ 1 / มือ 2 ให้หน้าเว็บตัดรุ่นตามประเภทที่เลือกได้
   * เรียงรุ่นใหม่ → เก่าด้วย `modelRank` ตัวเดียวกับการ์ดและหน้ารุ่น (เจ้าของ 2026-11-30) · อ่านไม่ออกไปท้าย เรียงตามชื่อ
   */
  async listAvailableModels(): Promise<
    Array<{ model: string; count: number; newCount: number; usedCount: number }>
  > {
    const excludeDemo = await readBoolFlag(this.prisma, 'shop_hide_demo_products', false);
    const rows = await this.prisma.product.groupBy({
      by: ['model', 'category'],
      where: shopBaseWhere(excludeDemo),
      _count: { id: true },
    });
    const byModel = new Map<
      string,
      { model: string; count: number; newCount: number; usedCount: number }
    >();
    for (const r of rows) {
      const n = r._count?.id ?? 0;
      const entry = byModel.get(r.model) ?? { model: r.model, count: 0, newCount: 0, usedCount: 0 };
      entry.count += n;
      if (r.category === 'PHONE_NEW') entry.newCount += n;
      else if (r.category === 'PHONE_USED') entry.usedCount += n;
      byModel.set(r.model, entry);
    }
    return [...byModel.values()].sort(
      (a, b) =>
        modelRank(b.model) - modelRank(a.model) ||
        (a.model < b.model ? -1 : a.model > b.model ? 1 : 0),
    );
  }
```

- [ ] **Step 5: รันเทสต์ — ต้องเขียว**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/`
Expected: PASS ทั้งโฟลเดอร์ (รวม `shop-catalog.controller.model-pages.spec.ts`)

- [ ] **Step 6: ตรวจ type**

Run: `cd apps/api && npx tsc --noEmit`
Expected: ไม่มี error

- [ ] **Step 7: Checkpoint** — รายงานผลเทสต์ + type check

---

### Task 2: เว็บ — ตัวช่วยรายชื่อรุ่นตามประเภทเครื่อง

**Files:**
- Create: `apps/web-shop/src/lib/model-options.ts`
- Test: `apps/web-shop/src/lib/model-options.test.ts`

**Interfaces:**
- Produces:
  - `interface ModelOption { model: string; count: number; newCount?: number; usedCount?: number }`
  - `modelOptionsFor(models: ModelOption[], condition: 'NEW' | 'USED' | undefined, selected?: string): Array<{ model: string; count: number }>`
  - `clearModelWithoutStock<T extends { condition?: 'NEW' | 'USED'; model?: string }>(next: T, previous: { condition?: 'NEW' | 'USED'; model?: string }, models: ModelOption[] | undefined): T`

- [ ] **Step 1: เขียนเทสต์ (ต้องแดง)**

สร้าง `apps/web-shop/src/lib/model-options.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { clearModelWithoutStock, modelOptionsFor, type ModelOption } from './model-options';

const MODELS: ModelOption[] = [
  { model: 'iPhone 17 Pro', count: 2, newCount: 2, usedCount: 0 },
  { model: 'iPhone 16', count: 4, newCount: 1, usedCount: 3 },
  { model: 'iPhone 15', count: 9, newCount: 0, usedCount: 9 },
];

describe('modelOptionsFor', () => {
  it('ไม่เลือกประเภท → ทุกรุ่น ตัวเลขรวม ลำดับตาม API', () => {
    expect(modelOptionsFor(MODELS, undefined)).toEqual([
      { model: 'iPhone 17 Pro', count: 2 },
      { model: 'iPhone 16', count: 4 },
      { model: 'iPhone 15', count: 9 },
    ]);
  });

  it('มือ 1 → เฉพาะรุ่นที่มีมือ 1 · ตัวเลขนับมือ 1', () => {
    expect(modelOptionsFor(MODELS, 'NEW')).toEqual([
      { model: 'iPhone 17 Pro', count: 2 },
      { model: 'iPhone 16', count: 1 },
    ]);
  });

  it('มือ 2 → เฉพาะรุ่นที่มีมือ 2 · ตัวเลขนับมือ 2', () => {
    expect(modelOptionsFor(MODELS, 'USED')).toEqual([
      { model: 'iPhone 16', count: 3 },
      { model: 'iPhone 15', count: 9 },
    ]);
  });

  it('รุ่นที่เลือกอยู่ยังอยู่ในรายการแม้ไม่มีของในประเภทนั้น (ดรอปดาวน์ต้องแสดงค่าที่เลือก)', () => {
    expect(modelOptionsFor(MODELS, 'USED', 'iPhone 17 Pro')).toEqual([
      { model: 'iPhone 17 Pro', count: 0 },
      { model: 'iPhone 16', count: 3 },
      { model: 'iPhone 15', count: 9 },
    ]);
  });

  it('API รุ่นเก่า (ไม่มี newCount / usedCount) → ใช้ count ไม่ตัดรุ่น', () => {
    const legacy: ModelOption[] = [{ model: 'iPhone 15', count: 3 }];
    expect(modelOptionsFor(legacy, 'NEW')).toEqual([{ model: 'iPhone 15', count: 3 }]);
  });
});

describe('clearModelWithoutStock', () => {
  it('เปลี่ยนเป็นมือ 2 แล้วรุ่นที่เลือกไม่มีมือ 2 → ล้างรุ่น', () => {
    const next = clearModelWithoutStock(
      { condition: 'USED' as const, model: 'iPhone 17 Pro', search: 'x' },
      { condition: undefined, model: 'iPhone 17 Pro' },
      MODELS,
    );
    expect(next).toEqual({ condition: 'USED', model: undefined, search: 'x' });
  });

  it('รุ่นยังมีของในประเภทใหม่ → คงรุ่น (คืน object เดิม)', () => {
    const requested = { condition: 'NEW' as const, model: 'iPhone 16' };
    expect(clearModelWithoutStock(requested, { condition: 'USED', model: 'iPhone 16' }, MODELS)).toBe(
      requested,
    );
  });

  it('ไม่ได้เปลี่ยนประเภท / ไม่มีรุ่น / ยังไม่รู้รายชื่อรุ่น → ไม่แตะ', () => {
    const sameCondition = { condition: 'USED' as const, model: 'iPhone 17 Pro' };
    expect(clearModelWithoutStock(sameCondition, { condition: 'USED' }, MODELS)).toBe(sameCondition);
    const noModel = { condition: 'USED' as const };
    expect(clearModelWithoutStock(noModel, { condition: 'NEW' }, MODELS)).toBe(noModel);
    const unknown = { condition: 'USED' as const, model: 'iPhone 17 Pro' };
    expect(clearModelWithoutStock(unknown, { condition: 'NEW' }, undefined)).toBe(unknown);
  });

  it('รุ่นที่ไม่อยู่ในรายชื่อเลย (หมดทุกประเภท) + เปลี่ยนประเภท → ล้างรุ่น', () => {
    const next = clearModelWithoutStock(
      { condition: 'NEW' as const, model: 'iPhone 12' },
      { condition: undefined },
      MODELS,
    );
    expect(next.model).toBeUndefined();
  });

  it('API รุ่นเก่า → ไม่ล้าง (ไม่รู้จำนวนแยกประเภท)', () => {
    const requested = { condition: 'USED' as const, model: 'iPhone 15' };
    expect(
      clearModelWithoutStock(requested, { condition: 'NEW' }, [{ model: 'iPhone 15', count: 3 }]),
    ).toBe(requested);
  });
});
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/web-shop && npx vitest run src/lib/model-options.test.ts`
Expected: FAIL "Failed to resolve import './model-options'"

- [ ] **Step 3: เขียนตัวช่วย**

สร้าง `apps/web-shop/src/lib/model-options.ts`:

```ts
/** หนึ่งรุ่นจาก GET /api/shop/models — `newCount` / `usedCount` ไม่มีใน API รุ่นเก่า */
export interface ModelOption {
  model: string;
  count: number;
  newCount?: number;
  usedCount?: number;
}

type Condition = 'NEW' | 'USED' | undefined;

/** จำนวนเครื่องของรุ่นในประเภทที่เลือก · API รุ่นเก่าไม่มีจำนวนแยก → ใช้ยอดรวม */
function countIn(option: ModelOption, condition: Condition): number {
  if (condition === 'NEW') return option.newCount ?? option.count;
  if (condition === 'USED') return option.usedCount ?? option.count;
  return option.count;
}

/**
 * ตัวเลือกของดรอปดาวน์ "รุ่น": เฉพาะรุ่นที่มีของในประเภทที่เลือก (มือ 1 / มือ 2 — เจ้าของ 2026-11-30)
 * ตัวเลขนับตามประเภทนั้น · ลำดับตาม API (รุ่นใหม่ → เก่า) · รุ่นที่เลือกอยู่ยังอยู่แม้ไม่มีของ
 * (ดรอปดาวน์ต้องแสดงค่าที่เลือกได้ — ปกติ `clearModelWithoutStock` ล้างไปก่อนแล้ว)
 */
export function modelOptionsFor(
  models: ModelOption[],
  condition: Condition,
  selected?: string,
): Array<{ model: string; count: number }> {
  return models
    .map((m) => ({ model: m.model, count: countIn(m, condition) }))
    .filter((m) => m.count > 0 || m.model === selected);
}

/**
 * เปลี่ยนประเภทเครื่องแล้วรุ่นที่เลือกไม่มีของในประเภทใหม่ → ล้างรุ่น (ไม่งั้นได้หน้าว่าง)
 * ไม่ได้เปลี่ยนประเภท / ไม่ได้เลือกรุ่น / ยังไม่รู้รายชื่อรุ่น → คืนค่าเดิม
 */
export function clearModelWithoutStock<T extends { condition?: 'NEW' | 'USED'; model?: string }>(
  next: T,
  previous: { condition?: 'NEW' | 'USED'; model?: string },
  models: ModelOption[] | undefined,
): T {
  if (!models || !next.model || next.condition === previous.condition) return next;
  const option = models.find((m) => m.model === next.model);
  if (option && countIn(option, next.condition) > 0) return next;
  return { ...next, model: undefined };
}
```

- [ ] **Step 4: รัน — ต้องเขียว**

Run: `cd apps/web-shop && npx vitest run src/lib/model-options.test.ts`
Expected: PASS 10 tests

- [ ] **Step 5: Prettier ไฟล์ใหม่**

Run: `cd apps/web-shop && for f in src/lib/model-options.ts src/lib/model-options.test.ts; do tr -d '\r' < $f | npx prettier --stdin-filepath $f --check || echo "FIX $f"; done`
Expected: ไม่มีบรรทัด `FIX` (ถ้ามี — `npx prettier --write <ไฟล์>` แล้วรันซ้ำ)

- [ ] **Step 6: Checkpoint**

---

### Task 3: เว็บ — ดรอปดาวน์รุ่นตามประเภท · ถอดตัวกรองไทย/นอก · ล้างรุ่นเมื่อเปลี่ยนประเภท

**Files:**
- Modify: `apps/web-shop/src/components/catalog/FilterSidebar.tsx`
- Modify: `apps/web-shop/src/pages/CatalogPage.tsx` (`updateFilters` ราวบรรทัด 126)
- Modify: `apps/web-shop/src/components/catalog/FilterSidebar.restyle.test.tsx` (ลบเทสต์ไทย/นอก 2 ตัว + ตัวช่วย `origin`)
- Test: `apps/web-shop/src/components/catalog/FilterSidebar.models.test.tsx` (ใหม่)

**Interfaces:**
- Consumes: `ModelOption`, `modelOptionsFor`, `clearModelWithoutStock` จาก `@/lib/model-options` (Task 2)
- Produces: `FilterSidebar` ยัง `export type { ModelOption }` (CatalogPage import จาก `@/components/catalog/FilterSidebar` เหมือนเดิม)

- [ ] **Step 1: เขียนเทสต์ใหม่ (ต้องแดง)**

สร้าง `apps/web-shop/src/components/catalog/FilterSidebar.models.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FilterSidebar, type CatalogFilters, type ModelOption } from './FilterSidebar';

const MODELS: ModelOption[] = [
  { model: 'iPhone 17 Pro', count: 2, newCount: 2, usedCount: 0 },
  { model: 'iPhone 16', count: 4, newCount: 1, usedCount: 3 },
];

function options(filters: CatalogFilters) {
  render(<FilterSidebar filters={filters} onChange={vi.fn()} models={MODELS} />);
  const select = screen.getByLabelText('รุ่น');
  return within(select)
    .getAllByRole('option')
    .map((o) => o.textContent);
}

describe('ดรอปดาวน์รุ่นตามประเภทเครื่อง (เจ้าของ 2026-11-30)', () => {
  it('ไม่เลือกประเภท → ทุกรุ่น ตัวเลขรวม', () => {
    expect(options({})).toEqual(['ทุกรุ่น', 'iPhone 17 Pro (2)', 'iPhone 16 (4)']);
  });

  it('มือ 2 → เฉพาะรุ่นที่มีมือ 2 ตัวเลขนับมือ 2', () => {
    expect(options({ condition: 'USED' })).toEqual(['ทุกรุ่น', 'iPhone 16 (3)']);
  });

  it('มือ 1 → ตัวเลขนับมือ 1', () => {
    expect(options({ condition: 'NEW' })).toEqual(['ทุกรุ่น', 'iPhone 17 Pro (2)', 'iPhone 16 (1)']);
  });
});

describe('ไม่มีตัวกรองเครื่องไทย / เครื่องนอก (เจ้าของ 2026-11-30 — ร้านขายแต่เครื่องไทย)', () => {
  it('ไม่มีกลุ่มปุ่มและไม่มีคำว่าเครื่องไทย/เครื่องนอกในแถบตัวกรอง', () => {
    render(<FilterSidebar filters={{}} onChange={vi.fn()} models={MODELS} />);
    expect(screen.queryByRole('group', { name: 'เครื่องไทย / เครื่องนอก' })).not.toBeInTheDocument();
    expect(screen.queryByText('เครื่องไทย')).not.toBeInTheDocument();
    expect(screen.queryByText('เครื่องนอก')).not.toBeInTheDocument();
  });

  it('ลิงก์เก่าที่มี deviceOrigin → ยังนับว่ามีตัวกรอง (ปุ่มล้างขึ้น)', () => {
    render(<FilterSidebar filters={{ deviceOrigin: 'IMPORTED' }} onChange={vi.fn()} models={MODELS} />);
    expect(screen.getByRole('button', { name: 'ล้างตัวกรองทั้งหมด' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/web-shop && npx vitest run src/components/catalog/FilterSidebar.models.test.tsx`
Expected: FAIL — มือ 2 ยังได้ทั้งสองรุ่น · ยังมีกลุ่ม "เครื่องไทย / เครื่องนอก"

- [ ] **Step 3: แก้ `FilterSidebar.tsx`**

3.1 แทน `import type { DeviceOrigin } ...` บรรทัด 5 คงไว้ (ยังใช้ใน `CatalogFilters`) แล้วเพิ่มหลังบรรทัด import `Pill`:

```ts
import { modelOptionsFor, type ModelOption } from '@/lib/model-options';

export type { ModelOption };
```

3.2 ลบ `export interface ModelOption { ... }` (บรรทัด 20–23)

3.3 ลบค่าคงที่ `ORIGINS` (บรรทัด 56–61) แต่คงคอมเมนต์เรื่องตัวกรองสภาพเครื่องไว้เหนือ `DEVICE_TYPES`:

```ts
/** ตัวกรองสภาพเครื่อง (เกรด) ถูกเอาออกจาก UI — เจ้าของ 2026-11-25 · ป้ายเกรดบนการ์ดยังอยู่
 *  ตัวกรองเครื่องไทย/นอกถูกเอาออก — เจ้าของ 2026-11-30 (ร้านขายแต่เครื่องไทย) · ลิงก์เก่า `?deviceOrigin=`
 *  ยังกรองได้ (CatalogPage มีป้ายกดล้าง) · ป้ายไทย/นอกบนการ์ดยังอยู่ */
```

3.4 คอมเมนต์เหนือ `const body = (` เปลี่ยน "ปุ่มคู่ (ประเภท / ไทย-นอก / ช่วงราคา)" เป็น "ปุ่มคู่ (ประเภท / ช่วงราคา)"

3.5 แทน `{models?.map((m) => (` ในดรอปดาวน์รุ่น:

```tsx
          {modelOptionsFor(models ?? [], filters.condition, filters.model).map((m) => (
            <option key={m.model} value={m.model}>
              {m.model} ({m.count})
            </option>
          ))}
```

3.6 ลบบล็อกทั้งก้อนตั้งแต่ `{/* อยู่ใต้ "รุ่น" (คำสั่งเจ้าของ 2026-11-27) ...` จนถึง `</div>` ปิดของ `role="group" aria-labelledby={`${idPrefix}-origin-label`}` (บรรทัด 175–193)

(`active` ยังมี `filters.deviceOrigin ||` — ลิงก์เก่ายังนับเป็นตัวกรอง ตามเทสต์ Step 1)

- [ ] **Step 4: แก้เทสต์เดิมที่ทดสอบปุ่มไทย/นอก**

ใน `FilterSidebar.restyle.test.tsx`:
- ลบบรรทัด `const origin = () => screen.getByRole('group', { name: 'เครื่องไทย / เครื่องนอก' });`
- ลบ `it('เครื่องไทย / เครื่องนอก เป็นปุ่มกด 3 ตัว สูง 44px — กดแล้วแจ้งกลับ', ...)` ทั้งตัว
- ลบ `it('ตัวที่เลือกอยู่ถูกกดค้าง · กด "ทั้งหมด" ล้างเฉพาะตัวกรองนี้', ...)` ทั้งตัว

(เทสต์ไทย/นอกแบบใหม่อยู่ใน `FilterSidebar.models.test.tsx` แล้ว)

- [ ] **Step 5: ล้างรุ่นเมื่อเปลี่ยนประเภทใน `CatalogPage.tsx`**

5.1 เพิ่ม import ใต้ `import { buildCatalogParams, parseDownParam } from './catalog-params';`:

```ts
import { clearModelWithoutStock } from '@/lib/model-options';
```

5.2 แทนหัวฟังก์ชัน `updateFilters` สองบรรทัดแรก:

```ts
  function updateFilters(next: CatalogFilters) {
    setFilters(next);
```

ด้วย:

```ts
  function updateFilters(requested: CatalogFilters) {
    // เปลี่ยนมือ 1 / มือ 2 แล้วรุ่นที่เลือกไม่มีของในประเภทใหม่ → ล้างรุ่น (ไม่งั้นได้หน้าว่าง)
    const next = clearModelWithoutStock(requested, filters, models);
    setFilters(next);
```

(ส่วนที่เหลือของฟังก์ชันใช้ `next` อยู่แล้ว — ไม่ต้องแก้ · `models` ประกาศก่อนฟังก์ชันนี้แล้ว)

- [ ] **Step 6: รันเทสต์ web-shop ที่เกี่ยว — ต้องเขียว**

Run: `cd apps/web-shop && npx vitest run src/components/catalog/ src/lib/model-options.test.ts src/pages/`
Expected: PASS ทั้งหมด

- [ ] **Step 7: ตรวจ type + ทั้งชุดเทสต์ web-shop**

Run: `cd apps/web-shop && npx tsc --noEmit && npx vitest run`
Expected: tsc ไม่มี error · vitest ผ่านทั้งหมด — **ยกเว้น** `src/styles/typography-utilities.test.ts` บน Windows (cmd แปลง regex ของ grep ไม่ได้ — พังอยู่แล้วบน main ไม่เกี่ยวกับงานนี้; ตรวจซ้ำด้วย bash: `grep -rnE "font-extrabold|tracking-tight|Looped|Prompt" src --include=*.tsx | grep -v test` ต้องว่าง)

- [ ] **Step 8: Prettier ไฟล์ใหม่**

Run: `cd apps/web-shop && f=src/components/catalog/FilterSidebar.models.test.tsx; tr -d '\r' < $f | npx prettier --stdin-filepath $f --check`
Expected: ผ่าน

- [ ] **Step 9: Checkpoint**

---

### Task 4: Playwright — ลิงก์เก่ายังกรองได้ · ไม่มีปุ่มไทย/นอก · เปลี่ยนประเภทแล้วรุ่นถูกล้าง

**Files:**
- Modify: `apps/web-shop/e2e/catalog-origin.spec.ts` (fixture `/api/shop/models` + เทสต์ 1, 2 + เทสต์ใหม่ 1 ตัว)

- [ ] **Step 1: แก้ fixture รายชื่อรุ่น**

แทนบรรทัด `if (url.pathname === '/api/shop/models') data = [{ model: 'iPhone 15', count: 3 }];` ด้วย:

```ts
    if (url.pathname === '/api/shop/models') {
      data = [
        { model: 'iPhone 17 Pro', count: 1, newCount: 1, usedCount: 0 },
        { model: 'iPhone 15', count: 3, newCount: 0, usedCount: 3 },
      ];
    }
```

- [ ] **Step 2: แทนเทสต์ 1 และ 2 (สองตัวแรกของไฟล์)**

แทน `test('desktop filters, refreshes a shared link, clears and displays device origin', ...)` และ `test('mobile filter combines with condition/model/search and resets without clearing search', ...)` ทั้งสองตัวด้วย:

```ts
test('old shared link with deviceOrigin still filters · chip clears it · no Thai/imported buttons', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/products?mode=cash&deviceOrigin=IMPORTED');
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.locator('article')).toContainText('เครื่องนอก');
  await expect(page.getByRole('group', { name: 'เครื่องไทย / เครื่องนอก' })).toHaveCount(0);
  await page.getByRole('button', { name: 'ล้างตัวกรองเครื่องนอก', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(3);
  await expect(page.locator('article').filter({ hasText: 'ยังไม่ระบุไทย/นอก' })).toHaveCount(1);
  await expect(page).not.toHaveURL(/deviceOrigin/);
  await page.goto('/products/11111111-1111-4111-8111-111111111111');
  await expect(page.getByText('เครื่องนอก', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'รายละเอียดเครื่อง', exact: true })).toBeVisible();
});

test('mobile filter dialog has no Thai/imported buttons · clear-all keeps search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/products?condition=USED&model=iPhone+15&search=iPhone&mode=cash&deviceOrigin=IMPORTED');
  await page.getByRole('button', { name: 'ตัวกรอง', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('group', { name: 'เครื่องไทย / เครื่องนอก' })).toHaveCount(0);
  await expect(page.locator('article')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'ล้างตัวกรองทั้งหมด' }).click();
  await expect(page).not.toHaveURL(/deviceOrigin/);
  await expect(page).toHaveURL(/search=iPhone/);
  await expect(page.locator('article')).toHaveCount(3);
});

test('model list follows มือ 1 / มือ 2 and a model without stock in the new type is dropped', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/products?mode=cash&model=iPhone+17+Pro');
  const model = page.locator('#filter-model');
  await expect(model.locator('option')).toHaveText(['ทุกรุ่น', 'iPhone 17 Pro (1)', 'iPhone 15 (3)']);
  await page.getByRole('button', { name: /มือ.2/ }).click();
  await expect(page).toHaveURL(/condition=USED/);
  await expect(page).not.toHaveURL(/model=/);
  await expect(model.locator('option')).toHaveText(['ทุกรุ่น', 'iPhone 15 (3)']);
});
```

- [ ] **Step 3: รัน Playwright**

Run: `cd apps/web-shop && npx playwright test e2e/catalog-origin.spec.ts`
Expected: PASS 5 tests (3 ข้างบน + "invalid origin" + "warranty" เดิม)
(ครั้งแรกบนเครื่องอาจต้อง `npx playwright install chromium`)

- [ ] **Step 4: Checkpoint**

---

### Task 5: ตรวจรวมก่อนส่งงาน

**Files:** ไม่มี

- [ ] **Step 1: เทสต์ API ที่เกี่ยว + type**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/ && npx tsc --noEmit`
Expected: PASS · ไม่มี error

- [ ] **Step 2: เทสต์ web-shop ทั้งชุด + type + build**

Run: `cd apps/web-shop && npx tsc --noEmit && npx vitest run && npx vite build`
Expected: ผ่าน (ข้อยกเว้น typography บน Windows ตาม Task 3 Step 7)

- [ ] **Step 3: ส่ง code-reviewer agent**

ให้ `code-reviewer` ตรวจ `git diff origin/main` ของ worktree — แก้ Critical/Warning ก่อนรายงาน

- [ ] **Step 4: Checkpoint — รายงานเจ้าของ**

รายงาน: ไฟล์ที่แก้ · ผลเทสต์ทุกชุด · ข้อที่ต้องรู้ (ลิงก์เก่า `?deviceOrigin=` ยังกรองได้ · `/sell` ไม่ได้แตะ) · รอคำสั่ง commit / PR
