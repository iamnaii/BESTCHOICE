# หน้า POS ขายสินค้า — แต่ละอย่างอยู่ที่เดียว · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หน้า `/pos` แสดงข้อมูลแต่ละอย่างที่เดียว ไม่ต้องเลือกราคา ไม่ต้องเลือกชิ้นของแถม และบอกเหตุผลเมื่อบันทึกไม่ได้

**Architecture:** กติกาที่ตัดสินใจได้โดยไม่ต้องมีจอ (ราคาตามประเภท · ข้อความบรรทัดสินค้า · เหตุผลที่บันทึกไม่ได้ · การหยิบชิ้นของแถม) แยกเป็นฟังก์ชันบริสุทธิ์ที่เทสต์ตรง ๆ แล้วหน้าจอเรียกใช้ ฝั่ง API เพิ่มตัวเลือก `groupCompatible` ให้ `GET /products` เดิม (ไม่เพิ่ม route) คืนของแถมที่เข้ากับเครื่องแบบ "แบบละ 1 แถว" การ์ดสรุปฝั่งขวาเขียนเป็นคอมโพเนนต์ใหม่ `MoneySummary` แล้วค่อยสลับแทน `SaleSummary`

**Tech Stack:** React 18 + TypeScript + react-hook-form + @tanstack/react-query + Tailwind/shadcn (`apps/web`, vitest) · NestJS + Prisma (`apps/api`, jest) · `packages/shared`

**Spec:** `docs/superpowers/specs/2026-12-02-pos-page-dedupe-design.md` — ผู้ลงมืออ่านคู่กับแผนนี้ ถ้าขัดกัน ใช้ spec

## Global Constraints

- ข้อความบนจอภาษาไทยทั้งหมด ใช้ `leading-snug` กับข้อความไทย
- สีใช้ token เท่านั้น (`bg-card`, `text-muted-foreground`, `border-border`, `text-warning-strong` ฯลฯ) ห้าม hex และห้าม `text-gray-*`/`bg-white`
- สถานะห้ามบอกด้วยสีอย่างเดียว ต้องมีไอคอนจาก `@/lib/icons` หรือข้อความกำกับ
- ปุ่มสัมผัสสูงอย่างน้อย 44px (`min-h-11`)
- ตัวเลือกเลื่อนลงใช้ `NativeSelect` โดย **ไม่ส่ง class หน้าตา** ผ่าน `className` · ป้ายชื่อใช้ `formLabelClass` / `LabeledField` (DESIGN.md §Field primitives)
- ห้ามแก้: `POST /sales` และทุกอย่างใต้ `apps/api/src/modules/sales` · `/sales/gfin-quote` · ภายในของ `TenderInput` · `apps/api/src/modules/mdm` · `CashCloseReminderBanner` · `scanOutcome.ts` · `SaleDoneDialog`
- payload ของ `POST /sales` คงทุกคีย์เดิม (`sellingPrice`, `bundleProductIds`, `tenders`, `gfinDownPct`, `gfinExpectedTransfer` ฯลฯ)
- repo เป็นสาธารณะ: เทสต์และเอกสารใช้ข้อมูลสมมติเท่านั้น
- ทำงานใน worktree `BESTCHOICE-pos-dedupe` สาขา `feat/pos-page-dedupe` · commit ทีละงานในสาขานี้ · **ไม่ push ไม่เปิด PR ไม่ deploy จนกว่าเจ้าของสั่ง**
- รันเทสต์เว็บ: `npm --prefix apps/web test -- <path>` · API: `npm --prefix apps/api test -- <path>` · ชนิด: `./tools/check-types.sh all`

## Review Focus

1. สินค้าไม่มีความจุ/สี → บรรทัดสินค้าต้องเป็นรุ่นอย่างเดียว ไม่มี " · " ค้าง (เทสต์ในงาน 2)
2. กดปุ่มของแถมแบบเดิมซ้ำ หรือกดรัว → ได้ชิ้นคนละรหัส และ `bundleProductIds` ไม่มีรหัสซ้ำ · ชิ้นที่รู้จักหมดแล้วต้องไม่เพิ่ม (งาน 4)
3. กดไฟแนนซ์นอกแต่ไม่มีบริษัท GFIN ที่เปิดใช้ → ช่องบริษัทว่าง ปุ่มบันทึกปิดพร้อมเหตุผล "ยังไม่ได้เลือกบริษัทไฟแนนซ์" (งาน 6)
4. สินค้าไม่มีราคาของประเภทที่เลือก → ไม่ถอยไปราคาอื่น ไม่ส่ง `POST /sales` (งาน 1 และ 6)
5. ยอด GFIN กำลังคำนวณหรือผิดพลาด → สรุปเงินบอกสถานะ ปุ่มบันทึกปิดพร้อมเหตุผล และปุ่ม "ลองใหม่" เรียกคำนวณซ้ำ (งาน 5)

---

### Task 1: กติการาคาตามประเภทการขาย

**Files:**
- Create: `apps/web/src/pages/POSPage/posPrice.ts`
- Test: `apps/web/src/pages/POSPage/posPrice.test.ts`

**Interfaces:**
- Consumes: `CASH_LABEL`, `FINANCE_LABEL`, `INSTALLMENT_LABEL`, `getPositiveDisplayPrices`, `normalizePositive`, `ProductForDisplay` จาก `@/utils/getDisplayPrices`
- Produces:
  ```ts
  export type PosSaleType = 'CASH' | 'EXTERNAL_FINANCE';
  export interface PosPrice { amount: number | null; label: string }
  export function resolvePosPrice(product: ProductForDisplay, saleType: PosSaleType): PosPrice;
  export const MISSING_PRICE_MESSAGE: Record<PosSaleType, string>;
  ```

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```ts
const base = { prices: [] as { label: string; amount: string; isDefault: boolean }[] };
it('เงินสดใช้ราคาเงินสด', () =>
  expect(resolvePosPrice({ ...base, cashPrice: 9000, installmentPrice: 10000, financePrice: 9500 }, 'CASH'))
    .toEqual({ amount: 9000, label: 'ราคาเงินสด' }));
it('ไฟแนนซ์นอกใช้ราคาผ่อนไฟแนนซ์', () =>
  expect(resolvePosPrice({ ...base, cashPrice: 9000, installmentPrice: 10000, financePrice: 9500 }, 'EXTERNAL_FINANCE'))
    .toEqual({ amount: 9500, label: 'ราคาผ่อนไฟแนนซ์' }));
it('ไม่มีราคาผ่อนไฟแนนซ์ ถอยไปราคาผ่อน BESTCHOICE', () =>
  expect(resolvePosPrice({ ...base, cashPrice: 9000, installmentPrice: 10000, financePrice: 0 }, 'EXTERNAL_FINANCE'))
    .toEqual({ amount: 10000, label: 'ราคาผ่อน BESTCHOICE' }));
it('ไฟแนนซ์นอกไม่มีทั้งสองราคา ไม่ถอยไปราคาเงินสด', () =>
  expect(resolvePosPrice({ ...base, cashPrice: 9000 }, 'EXTERNAL_FINANCE'))
    .toEqual({ amount: null, label: 'ราคาผ่อนไฟแนนซ์' }));
it('เงินสดไม่มีราคา ไม่ถอยไปราคาผ่อน', () =>
  expect(resolvePosPrice({ ...base, cashPrice: null, installmentPrice: 10000 }, 'CASH'))
    .toEqual({ amount: null, label: 'ราคาเงินสด' }));
it('คอลัมน์ว่างแต่มีแถวราคาป้ายมาตรฐาน ใช้แถวนั้น', () =>
  expect(resolvePosPrice({ prices: [{ label: 'ราคาเงินสด', amount: '8900', isDefault: true }] }, 'CASH').amount).toBe(8900));
it('ข้อความเมื่อไม่มีราคา', () => {
  expect(MISSING_PRICE_MESSAGE.CASH).toBe('ยังไม่ได้ตั้งราคาเงินสด กรุณาตรวจราคาสินค้าก่อนบันทึก');
  expect(MISSING_PRICE_MESSAGE.EXTERNAL_FINANCE).toBe('ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก');
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npm --prefix apps/web test -- src/pages/POSPage/posPrice.test.ts` → FAIL (ไม่พบโมดูล)
- [ ] **Step 3: เขียน `resolvePosPrice` + `MISSING_PRICE_MESSAGE`** — เงินสด: `getPositiveDisplayPrices(product).cash` · ไฟแนนซ์นอก: `normalizePositive(product.financePrice)` ก่อน แล้ว `getPositiveDisplayPrices(product).installment` (ป้ายตามตัวที่ใช้จริง) · ค่าไม่เป็นบวกทุกกรณีคืน `amount: null`
- [ ] **Step 4: รันให้ผ่าน** — คำสั่งเดิม → PASS 7 เคส
- [ ] **Step 5: Commit** — `git add apps/web/src/pages/POSPage/posPrice.ts apps/web/src/pages/POSPage/posPrice.test.ts && git commit -m "feat(pos): price follows the sale type"`

---

### Task 2: บรรทัดสินค้า และเหตุผลที่บันทึกไม่ได้ (ฟังก์ชันบริสุทธิ์)

**Files:**
- Create: `apps/web/src/pages/POSPage/deviceLine.ts`, `apps/web/src/pages/POSPage/saveBlocker.ts`
- Test: `apps/web/src/pages/POSPage/deviceLine.test.ts`, `apps/web/src/pages/POSPage/saveBlocker.test.ts`

**Interfaces:**
- Consumes: `PosSaleType`, `MISSING_PRICE_MESSAGE` จากงาน 1
- Produces:
  ```ts
  // deviceLine.ts
  export function formatDeviceTitle(p: { model: string; storage?: string | null; color?: string | null }): string;
  export function formatDeviceCode(
    p: { imeiSerial: string | null; legacyProductCode?: string | null },
    branchName?: string,
  ): string | null;
  // saveBlocker.ts
  export interface SaveBlockerInput {
    hasProduct: boolean; hasCustomer: boolean; saleType: PosSaleType; priceAmount: number | null;
    creditReady: boolean; financeCompany: string; isGfin: boolean; gfinReady: boolean; gfinError?: string;
    tenderReady: boolean; tenderLabel: string;
  }
  export function resolveSaveBlocker(input: SaveBlockerInput): string | null;
  ```

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```ts
// deviceLine.test.ts
expect(formatDeviceTitle({ model: 'iPhone 15', storage: '128GB', color: 'Black' })).toBe('iPhone 15 · 128GB · Black');
expect(formatDeviceTitle({ model: 'iPhone 15', storage: null, color: '' })).toBe('iPhone 15');
expect(formatDeviceTitle({ model: 'iPhone 15', storage: ' ', color: 'Pink' })).toBe('iPhone 15 · Pink');
expect(formatDeviceCode({ imeiSerial: '356789104523871' })).toBe('IMEI: 356789104523871');
expect(formatDeviceCode({ imeiSerial: null, legacyProductCode: 'G-0012' })).toBe('รหัส: G-0012');
expect(formatDeviceCode({ imeiSerial: null })).toBeNull();
expect(formatDeviceCode({ imeiSerial: '356789104523871' }, 'สาขาทดสอบ')).toBe('IMEI: 356789104523871 · สาขาทดสอบ');
expect(formatDeviceCode({ imeiSerial: null }, 'สาขาทดสอบ')).toBe('สาขาทดสอบ');

// saveBlocker.test.ts — เรียงตามลำดับ ได้เหตุผลแรกที่ยังขาด
const ok: SaveBlockerInput = { hasProduct: true, hasCustomer: true, saleType: 'CASH', priceAmount: 9000,
  creditReady: true, financeCompany: '', isGfin: false, gfinReady: false, tenderReady: true, tenderLabel: 'รับครบแล้ว' };
expect(resolveSaveBlocker(ok)).toBeNull();
expect(resolveSaveBlocker({ ...ok, hasProduct: false, hasCustomer: false })).toBe('ยังไม่ได้เลือกสินค้า');
expect(resolveSaveBlocker({ ...ok, hasCustomer: false })).toBe('ยังไม่ได้เลือกลูกค้า');
expect(resolveSaveBlocker({ ...ok, priceAmount: null })).toBe(MISSING_PRICE_MESSAGE.CASH);
expect(resolveSaveBlocker({ ...ok, creditReady: false })).toBe('กรุณาตรวจเครดิตเทิร์นและยอดชำระเพิ่มก่อน');
const fin = { ...ok, saleType: 'EXTERNAL_FINANCE' as const };
expect(resolveSaveBlocker({ ...fin, creditReady: false, financeCompany: 'บริษัททดสอบ' })).toBeNull(); // เครดิตเทิร์นใช้เฉพาะเงินสด
expect(resolveSaveBlocker(fin)).toBe('ยังไม่ได้เลือกบริษัทไฟแนนซ์');
expect(resolveSaveBlocker({ ...fin, financeCompany: 'GFIN', isGfin: true })).toBe('กำลังคำนวณยอด GFIN…');
expect(resolveSaveBlocker({ ...fin, financeCompany: 'GFIN', isGfin: true, gfinError: 'ระบบคำนวณไม่ได้' })).toBe('ระบบคำนวณไม่ได้');
expect(resolveSaveBlocker({ ...fin, financeCompany: 'GFIN', isGfin: true, gfinReady: true, tenderReady: false, tenderLabel: 'ยังขาดเลขอ้างอิง' }))
  .toBe('ช่องรับเงินยังไม่ครบ — ยังขาดเลขอ้างอิง');
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npm --prefix apps/web test -- src/pages/POSPage/deviceLine.test.ts src/pages/POSPage/saveBlocker.test.ts` → FAIL
- [ ] **Step 3: เขียนสองไฟล์** — `formatDeviceTitle` ตัดช่องว่างแล้วข้ามส่วนที่ว่าง ต่อด้วย `' · '` · `resolveSaveBlocker` ตรวจตามลำดับ: สินค้า → ลูกค้า → ราคา → เครดิตเทิร์น (เฉพาะ `CASH`) → บริษัทไฟแนนซ์ (เฉพาะ `EXTERNAL_FINANCE`, ตัดช่องว่าง) → ยอด GFIN (เฉพาะ `isGfin`: `gfinError` ก่อน แล้ว `!gfinReady`) → ช่องรับเงิน
- [ ] **Step 4: รันให้ผ่าน** — คำสั่งเดิม → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(pos): device line and save-blocker rules"`

---

### Task 3: API — ของแถมที่เข้ากับเครื่อง คืนแบบละ 1 แถว

**Files:**
- Create: `apps/api/src/modules/products/products-compatible-kinds.ts`
- Modify: `apps/api/src/modules/products/dto/stock-list-pagination.dto.ts`, `apps/api/src/modules/products/products-stock-groups.ts` (`StockListFilters`), `apps/api/src/modules/products/products.controller.ts` (`findAll`), `apps/api/src/modules/products/products.service.ts` (`findAllRows` ช่วง `compatibleWithProductId`)
- Test: `apps/api/src/modules/products/products-compatible-kinds.spec.ts`, `apps/api/src/modules/products/products-compatibility.spec.ts`

**Interfaces:**
- Produces (ฟังก์ชันบริสุทธิ์):
  ```ts
  export interface CompatibleCandidate {
    id: string; name: string; model: string; accessoryType: string | null;
    accessoryBrand: string | null; color: string | null; createdAt: Date;
  }
  export interface CompatibleKind { key: string; representativeId: string; available: number; unitIds: string[] }
  export const COMPATIBLE_KIND_UNIT_CAP = 20;
  export function groupCompatibleAccessories(units: CompatibleCandidate[]): CompatibleKind[];
  ```
- Produces (HTTP): `GET /products?compatibleWithProductId=<id>&groupCompatible=true&search=&limit=&page=` → รูปคำตอบเดิม `{ data, total, page, limit }` โดย `data` = ชิ้นตัวแทนของแต่ละแบบ (ชิ้นที่รับเข้าก่อนสุด) พร้อมช่องเพิ่ม `compatibleGroup: { key: string; available: number; unitIds: string[] }` · `total` = จำนวนแบบ

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```ts
// products-compatible-kinds.spec.ts
const unit = (id: string, name: string, day: number, color: string | null = null): CompatibleCandidate =>
  ({ id, name, model: 'iPhone 15', accessoryType: 'FILM', accessoryBrand: 'TEST', color, createdAt: new Date(2026, 0, day) });
it('ชิ้นที่ชื่อ รุ่น ประเภท ยี่ห้อ สี เหมือนกัน = แบบเดียว นับจำนวน และเรียงชิ้นที่รับเข้าก่อนขึ้นก่อน', () => {
  const kinds = groupCompatibleAccessories([unit('c', 'ฟิล์ม ก', 3), unit('a', 'ฟิล์ม ก', 1), unit('b', 'ฟิล์ม ก', 2), unit('x', 'ฟิล์ม ข', 1)]);
  expect(kinds.map((k) => [k.available, k.representativeId, k.unitIds])).toEqual([[3, 'a', ['a', 'b', 'c']], [1, 'x', ['x']]]);
});
it('สีต่างกัน = คนละแบบ', () =>
  expect(groupCompatibleAccessories([unit('a', 'เคส', 1, 'ดำ'), unit('b', 'เคส', 2, 'ใส')])).toHaveLength(2));
it('เก็บรหัสชิ้นไม่เกิน 20 แต่นับจำนวนครบ', () => {
  const [kind] = groupCompatibleAccessories(Array.from({ length: 25 }, (_, i) => unit(`u${i}`, 'ฟิล์ม ก', i + 1)));
  expect([kind.available, kind.unitIds.length, kind.unitIds[0]]).toEqual([25, 20, 'u0']);
});

// products-compatibility.spec.ts — เพิ่ม 2 เคส (ใช้รูป mock เดียวกับเคสเดิมในไฟล์)
it('groupCompatible: 12 ชิ้นแบบเดียว + 1 ชิ้นอีกแบบ → 2 แถว แม้ limit 10', async () => {
  const device = { brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW', branchId: 'b1' };
  const acc = (id: string, name: string, day: number) => ({ id, name, brand: 'Apple', model: 'iPhone 15', category: 'ACCESSORY',
    accessoryType: 'FILM', accessoryBrand: 'TEST', color: null, createdAt: new Date(2026, 0, day) });
  const candidates = [...Array.from({ length: 12 }, (_, i) => acc(`a${i}`, 'ฟิล์ม ก', 20 - i)), acc('b0', 'ฟิล์ม ข', 5)];
  const db = { product: { findFirst: jest.fn().mockResolvedValue(device),
    findMany: jest.fn().mockResolvedValueOnce(candidates).mockResolvedValueOnce([acc('a11', 'ฟิล์ม ก', 9), acc('b0', 'ฟิล์ม ข', 5)]),
    count: jest.fn() }, systemConfig: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) } };
  const result = await new ProductsService(db as unknown as PrismaService)
    .findAll({ compatibleWithProductId: 'phone', groupCompatible: true, limit: 10 });
  expect([...db.product.findMany.mock.calls[1][0].where.id.in].sort()).toEqual(['a11', 'b0']); // ชิ้นที่รับเข้าก่อนสุดของแต่ละแบบ
  expect(result.total).toBe(2);
  expect(result.data.find((p: { id: string }) => p.id === 'a11')).toMatchObject({ compatibleGroup: { available: 12 } });
});
it('groupCompatible โดยไม่ระบุสินค้าหลัก → 400', async () => {
  const db = { product: { findFirst: jest.fn(), findMany: jest.fn() } };
  await expect(new ProductsService(db as unknown as PrismaService).findAll({ groupCompatible: true }))
    .rejects.toThrow('การรวมของแถมต้องระบุสินค้าหลัก');
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npm --prefix apps/api test -- src/modules/products/products-compatible-kinds.spec.ts src/modules/products/products-compatibility.spec.ts` → FAIL
- [ ] **Step 3: เขียน `groupCompatibleAccessories`** — คีย์ = `JSON.stringify([name, model, accessoryType, accessoryBrand, color])` (สาขาคงที่อยู่แล้วเพราะผู้เรียกกรองสาขาของเครื่องหลัก — นิยามเดียวกับ `accessoryGroupWhere`) · ชิ้นในแบบเรียง `createdAt` น้อยไปมาก แล้ว `id` · แบบเรียงตามชื่อ (`localeCompare('th')`) แล้วคีย์
- [ ] **Step 4: ต่อเข้ากับ `GET /products`**
  - DTO: `groupCompatible?: string` + `@IsOptional() @IsIn(['true', 'false'], { message: 'รูปแบบการรวมของแถมไม่ถูกต้อง' })`
  - `StockListFilters.groupCompatible?: boolean` · controller ส่ง `groupCompatible: pagination.groupCompatible === 'true'`
  - `findAllRows`: `groupCompatible` โดยไม่มี `compatibleWithProductId` → `BadRequestException('การรวมของแถมต้องระบุสินค้าหลัก')` · ในลูปสแกนเดิมเพิ่มช่องที่ต้องใช้ใน `select` · เมื่อ `groupCompatible`: เก็บทุกชิ้นที่เข้ากัน → `groupCompatibleAccessories` → ตัดหน้าตาม**แบบ** → `where.id = { in: representativeIds ของหน้านี้ }` → `total` = จำนวนแบบ → เรียง `data` ตามลำดับแบบและแนบ `compatibleGroup` · ไม่ส่ง `groupCompatible` = พฤติกรรมเดิมทุกไบต์ (เคสเดิม 3 เคสในไฟล์ต้องผ่านโดยไม่แก้)
- [ ] **Step 5: รันให้ผ่าน** — คำสั่งเดิม → PASS ทั้งเคสใหม่และเคสเดิม
- [ ] **Step 6: ตรวจชนิด** — `./tools/check-types.sh api` → 0 error
- [ ] **Step 7: Commit** — `git commit -m "feat(products): group compatible accessories by kind for POS freebies"`

---

### Task 4: ของแถม — กดครั้งเดียวได้ของ

**Files:**
- Create: `apps/web/src/components/bundle/bundle-kinds.ts`
- Modify: `apps/web/src/components/bundle/BundleSearch.tsx`, `apps/web/src/components/bundle/QuickBundlePicks.tsx`
- Test: `apps/web/src/components/bundle/bundle-kinds.test.ts`, `QuickBundlePicks.test.tsx`, `BundleSearch.test.tsx`

**Interfaces:**
- Consumes: คำตอบ `compatibleGroup` จากงาน 3
- Produces:
  ```ts
  // BundleSearch.tsx — เพิ่มใน BundleProduct
  compatibleGroup?: { key: string; available: number; unitIds: string[] };
  // BundleSearchProps — เพิ่ม
  title?: string;            // ค่าเริ่มต้น 'ของแถม / อุปกรณ์เสริม'
  compactSelected?: boolean; // true = แถวที่เลือกแล้วแสดงแค่ "{ชื่อ} · 0 บาท"
  // bundle-kinds.ts
  export function nextUnitOfKind<T extends BundleProduct>(kind: T, excludeIds: string[]): T | null;
  export function remainingOfKind(kind: BundleProduct, excludeIds: string[]): number;
  ```

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน**

```ts
// bundle-kinds.test.ts
const kind = { id: 'u0', name: 'ฟิล์มทดสอบ', brand: 'Apple', model: 'iPhone 15', category: 'ACCESSORY', imeiSerial: 'SN-0',
  compatibleGroup: { key: 'k', available: 3, unitIds: ['u0', 'u1', 'u2'] } };
expect(nextUnitOfKind(kind, [])).toMatchObject({ id: 'u0' });
expect(nextUnitOfKind(kind, ['u0'])).toMatchObject({ id: 'u1', name: 'ฟิล์มทดสอบ', imeiSerial: null });
expect(nextUnitOfKind(kind, ['u0', 'u1', 'u2'])).toBeNull();
expect(remainingOfKind(kind, ['u1'])).toBe(2);
expect(nextUnitOfKind({ ...kind, compatibleGroup: undefined }, ['u0'])).toBeNull(); // แถวแบบเดิมที่ไม่มีกลุ่ม
expect(remainingOfKind({ ...kind, compatibleGroup: undefined }, [])).toBe(1);
```

`QuickBundlePicks.test.tsx` — แทนเคส "asks which model when multiple units exist…" ด้วย:
- คำขอของปุ่มลัดมี `groupCompatible: 'true'` และ `limit: '20'`
- เซิร์ฟเวอร์คืน 1 แบบ `available: 12` → กด "ฟิล์ม" ครั้งเดียวเรียก `onAdd` ด้วย `id === unitIds[0]` ไม่มีรายการให้เลือก
- เซิร์ฟเวอร์คืน 2 แบบ → กดแล้วเห็นหัวกล่อง "เคสสำหรับรุ่นนี้มี 2 แบบ เลือกแบบที่จะแถม" และสองแถวที่มี "เหลือ 12 ชิ้น" / "เหลือ 3 ชิ้น" · กดแถวแรกเรียก `onAdd` ด้วยชิ้นของแบบนั้น
- แบบเดียวที่เลือกไปแล้ว 1 ชิ้น (`excludeIds = [unitIds[0]]`) → กดปุ่มเดิมเปิดรายการที่แสดง "เหลือ 11 ชิ้น" · กดแถวเรียก `onAdd` ด้วย `unitIds[1]` (Review Focus 2)
- ข้อความใต้ปุ่มเป็น "กดแล้วได้ของตรงรุ่น 1 ชิ้นทันที ไม่ต้องเลือกชิ้น"

`BundleSearch.test.tsx` — เพิ่ม:
- ส่ง `device` → คำขอค้นหามี `groupCompatible: 'true'` · ผลแต่ละแถวแสดงชื่อ + "เหลือ N ชิ้น" · กดแถวเรียก `onAddBundle` ด้วย `nextUnitOfKind`
- ไม่ส่ง `device` (หน้าสัญญา) → คำขอ**ไม่มี** `groupCompatible` และแถวผลค้นหาเหมือนเดิม
- `compactSelected` → แถวที่เลือกแล้วไม่มีบรรทัด "อุปกรณ์เสริม · …" · ไม่ส่ง = มีเหมือนเดิม
- `title="2. ของแถม (ไม่บังคับ)"` แสดงเป็นหัวการ์ด

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npm --prefix apps/web test -- src/components/bundle` → FAIL เฉพาะเคสใหม่
- [ ] **Step 3: เขียน `bundle-kinds.ts`** — `nextUnitOfKind`: ชิ้นแรกใน `unitIds` ที่ไม่อยู่ใน `excludeIds` คืน `{ ...kind, id, imeiSerial: id === kind.id ? kind.imeiSerial : null }` · ไม่มีกลุ่ม: คืน `kind` ถ้ายังไม่ถูกเลือก · `remainingOfKind`: `available − จำนวน unitIds ที่อยู่ใน excludeIds` (ไม่มีกลุ่ม = 1 หรือ 0)
- [ ] **Step 4: แก้ `QuickBundlePicks`** — ใส่ `groupCompatible: 'true'`, `limit: '20'` · `choices` = แบบที่ `remainingOfKind > 0` · กดปุ่มลัด: มีแบบเดียว และ `total === 1` และยังไม่มีชิ้นของแบบนั้นถูกเลือก → `add(nextUnitOfKind(...))` ทันที · นอกนั้นเปิดรายการ · เครื่องหมายถูกบนปุ่มเมื่อมีชิ้นของแบบใดในหมวดนั้นถูกเลือก · ลิงก์ "ค้นหา{หมวด}เพิ่มเติมสำหรับรุ่นนี้" แสดงเมื่อ `total > 20` · ข้อความ/การจัดวางตาม spec 4.10
- [ ] **Step 5: แก้ `BundleSearch`** — ตาม Interfaces และเทสต์ข้างบน · คง `aria-label`, ข้อความ "มือถือและแท็บเล็ตจะไม่ขึ้นในช่องนี้" และข้อความไม่พบเดิม
- [ ] **Step 6: รันให้ผ่าน** — `npm --prefix apps/web test -- src/components/bundle src/components/contract` → PASS (เทสต์ `ContractBundlesCard` ต้องผ่านโดยไม่แก้)
- [ ] **Step 7: Commit** — `git commit -m "feat(pos): one-tap freebies grouped by kind"`

---

### Task 5: การ์ด "สรุปเงิน" (คอมโพเนนต์ใหม่ ยังไม่ต่อเข้าหน้า)

**Files:**
- Create: `apps/web/src/pages/POSPage/components/MoneySummary.tsx`
- Test: `apps/web/src/pages/POSPage/components/MoneySummary.test.tsx`

**Interfaces:**
- Consumes: `PosPrice`, `PosSaleType` (งาน 1) · `AvailableTradeInCredit`, `GfinSaleCalculation` จาก `@installment/shared`
- Produces:
  ```ts
  export interface MoneySummaryProps {
    saleType: PosSaleType;
    price: PosPrice;
    discount: number;                               // ส่วนลดที่กรอกเอง ไม่รวมโบนัสเทิร์น
    netAmount: number;
    tradeInCredit?: AvailableTradeInCredit | null;  // เฉพาะเงินสด
    cashDue: number;
    finance?: {
      isGfin: boolean; downPayment: number; transferAmount: number | null;
      gfinCalculation?: GfinSaleCalculation; gfinError?: string; onGfinRetry?: () => void;
    };
    blocker: string | null;
    isSubmitting: boolean;
    onSubmit: () => void;
    onReset: () => void;
  }
  export default function MoneySummary(props: MoneySummaryProps): JSX.Element;
  ```

- [ ] **Step 1: เขียนเทสต์ที่ยังไม่ผ่าน** (ยอดแสดงรูปแบบ `9,000 ฿` เหมือนของเดิม)
  - เงินสด: หัวการ์ด "สรุปเงิน" · แถว "ราคาเงินสด 9,000 ฿" · "ส่วนลด -500 ฿" · "ยอดสุทธิ 8,500 ฿" · ปุ่ม "บันทึกการขาย" กดได้ · **ไม่มี**ข้อความ "สรุปรายการ", "สินค้าหลัก", "ลูกค้า", "ของแถม", "สรุปไฟแนนซ์" และไม่มีป้ายประเภทการขาย
  - ส่วนลด 0 → ไม่มีแถว "ส่วนลด"
  - `price.amount === null` → แถวราคาแสดง "—" · ปุ่มปิด · มีข้อความ "ยังบันทึกไม่ได้: {blocker}" พร้อมไอคอน (`role="status"`)
  - เครดิตเทิร์น (`bonusAmount: '300'`, `baseAmount: '2000'`, `cashDue: 6200`) → แถว "โบนัสเทิร์น -300 ฿" อยู่ก่อน "ยอดสุทธิ" · "ชำระด้วยมูลค่าเครื่องเทิร์น -2,000 ฿" · "ยอดชำระเพิ่ม 6,200 ฿"
  - GFIN `downDiscountApplied: '0'` → หัวข้อ "ลูกค้าจ่ายที่ร้านวันนี้" มีแถวเดียว "เงินดาวน์ (15% ตามสัญญา)" · หัวข้อ "GFIN โอนให้ร้าน" มี "ราคาส่ง GFIN", "ยอดจัด GFIN", "ค่าคอมร้าน 5%", "หักค่าทำสัญญา", "ยอดโอนสุทธิจาก GFIN"
  - GFIN `downDiscountApplied: '500'` → สามแถว "ดาวน์ตามสัญญา 15%", "ส่วนลดดาวน์ที่ใช้", "เงินดาวน์ที่ต้องรับ"
  - GFIN ไม่มี `gfinCalculation` และไม่มี error → "กำลังคำนวณยอด GFIN…" · มี `gfinError` → ข้อความนั้น (`role="alert"`) + ปุ่ม "ลองใหม่" ที่เรียก `onGfinRetry` (Review Focus 5)
  - ไฟแนนซ์บริษัทอื่น → แถว "เงินดาวน์" และ "ยอดที่ไฟแนนซ์ต้องโอน" ไม่มีหัวข้อ GFIN
  - กำลังบันทึก → ปุ่มแสดง "กำลังบันทึก..." และปิด
- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npm --prefix apps/web test -- src/pages/POSPage/components/MoneySummary.test.tsx` → FAIL
- [ ] **Step 3: เขียน `MoneySummary`** — ใช้ `Card` เดิม ไม่มีแถบไล่สีด้านบน · ลำดับแถวตาม spec 4.7 และ 4.10 · ตัวเลขใช้ `tabular-nums` · ข้อความ blocker ใช้ `text-warning-strong` + ไอคอน · ปุ่ม "ล้างข้อมูล" คงไว้
- [ ] **Step 4: รันให้ผ่าน** — คำสั่งเดิม → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat(pos): money-only summary card"`

---

### Task 6: การ์ด 4 "ส่วนลดและรับเงิน" + ราคาอัตโนมัติ + เลือก GFIN ให้เอง

**Files:**
- Modify: `apps/web/src/pages/POSPage/components/SaleDetailsForm.tsx`, `apps/web/src/pages/POSPage/index.tsx`
- Test: `apps/web/src/pages/POSPage/POSPage.test.tsx`

**Interfaces:**
- Consumes: `resolvePosPrice` (งาน 1) · `resolveSaveBlocker` (งาน 2)
- Produces — props ใหม่ของ `SaleDetailsForm` (แทนชุดเดิมทั้งหมด):
  ```ts
  interface SaleDetailsFormProps {
    saleForm: UseFormReturn<PosSaleFormData>;
    saleType: SaleType;
    priceAmount: number | null;          // ใช้คิดปุ่ม 0% / 5% / 10%
    isGfin: boolean;
    gfinDownPct?: number;                // ค่าที่ระบบใช้อยู่ (จากผลคำนวณ)
    gfinDownOptions: number[];
    onGfinDownChange: (pct: number) => void;
    tenderDue: number;
    tenderRows: TenderRow[];
    onTenderChange: (rows: TenderRow[]) => void;
  }
  ```
- Produces — ใน `index.tsx`: `const price: PosPrice` และ `const blocker: string | null` (งาน 7 ส่งต่อให้ `MoneySummary`)

- [ ] **Step 1: แก้เทสต์ใน `POSPage.test.tsx` ให้ตรงพฤติกรรมใหม่ (ยังไม่ผ่าน)**
  - ลบเคสที่ผูกกับการเลือกราคา: ตาราง `it.each` ของ "POS price selection" ส่วนที่กดปุ่มราคา · "reselects the default price…" · "prefers the cash column without highlighting…" · "does not highlight a loan row…" · "keeps an explicitly selected price when the customer changes" · ตัวช่วย `priceInput`
  - เพิ่ม:
    - เงินสด: เลือกเครื่อง + ลูกค้า → บันทึก → `POST /sales` มี `sellingPrice: 9000` · บนจอไม่มีช่องที่ป้ายขึ้นต้น "ราคาขาย" และไม่มีปุ่มที่ชื่อมี "ราคาเงินสด"
    - `mocks.get` คืน `[{ id: 'f1', name: 'GFIN', isActive: true }]` สำหรับเส้นบริษัทไฟแนนซ์ → กด "ไฟแนนซ์นอก" → ช่อง "บริษัทไฟแนนซ์ *" มีค่า `GFIN` โดยไม่ต้องเลือก และ `/sales/gfin-quote` ถูกเรียกด้วย `netAmount` = ราคาผ่อนไฟแนนซ์ของเครื่อง (ถ้าไม่มีใช้ 10000)
    - ไม่มีบริษัท GFIN ที่เปิดใช้ → ช่องบริษัทว่าง ปุ่มบันทึกปิด (Review Focus 3)
    - เลือกบริษัทอื่น → มีช่อง "เงินดาวน์" กรอกได้ · `POST /sales` มี `sellingPrice` = ราคาเดียวกับ GFIN
    - เครื่องไม่มีราคาผ่อนไฟแนนซ์และราคาผ่อน → ปุ่มบันทึกปิด ไม่มี `POST /sales` (Review Focus 4)
    - เลือกเครื่อง กรอกส่วนลด 500 แล้วสลับประเภท → ส่วนลดคง 500 ราคาเปลี่ยนตามประเภท
  - ปรับเคสเดิม: "shows a missing cash price…" คาดว่าปุ่มปิดและไม่มี POST (ข้อความย้ายไปงาน 7) · "one label size…" เปลี่ยนชื่อการ์ดเป็น "ส่วนลดและรับเงิน" และตัดส่วนปุ่มเลือกราคา · "keeps the discount chips…" คาดปุ่ม % สูง `min-h-11`
- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npm --prefix apps/web test -- src/pages/POSPage/POSPage.test.tsx` → FAIL
- [ ] **Step 3: แก้ `SaleDetailsForm`** — หัวการ์ด "4. ส่วนลดและรับเงิน" · ลบปุ่มเลือกราคา ช่อง "ราคาขาย (จากระบบ)" คำเตือนราคาเงินสด กล่องคำนวณ GFIN กล่องเขียวยอดโอน และช่องอ่านอย่างเดียว "เงินดาวน์ที่ลูกค้าจ่ายจริง" · จัดวางตาม spec 4.10 · ตัวเลือกบริษัทและ "ดาวน์ตามสัญญา GFIN" ใช้ `NativeSelect` ไม่ส่ง `className` (ตัวเลือก % ปิดไว้เมื่อ `gfinDownOptions` ว่าง) · บริษัทที่เปิดใช้เกิน 7 ใช้ `Combobox` จาก `@/components/ui/combobox` · ปุ่ม % เป็น `min-h-11 min-w-[52px]` · บริษัทอื่นคงช่อง "เงินดาวน์" กรอกเอง
- [ ] **Step 4: แก้ `index.tsx`** — ลบ `selectedPriceId`, `defaultPrice`, `applyDefaultPrice`, `handlePriceSelect` และการประกอบ `pricedProduct` ใน `handleSelectProduct` · `price = resolvePosPrice(selectedProduct, saleType)` (ไม่มีเครื่อง = `{ amount: null, label }` ของประเภทนั้น) · effect เดียวตั้ง `sellingPrice = price.amount ?? 0` เมื่อเครื่องหรือประเภทเปลี่ยน (แทน effect ของ GFIN เดิมที่ตั้งราคา) · กด "ไฟแนนซ์นอก": ตั้ง `financeCompany` เป็นชื่อบริษัทที่เปิดใช้ซึ่ง `isGfinCompany(name)` (อ่านจาก query เดียวกับ `externalFinanceKeys.companies`; ไม่มี = ไม่ตั้ง) · `blocker = resolveSaveBlocker(...)` และ `canSubmit = blocker === null` · ส่ง props ใหม่ให้ `SaleDetailsForm` · `SaleSummary` เดิมยังรับ props เดิมไปก่อน (เปลี่ยนในงาน 7)
- [ ] **Step 5: รันให้ผ่าน** — `npm --prefix apps/web test -- src/pages/POSPage` → PASS
- [ ] **Step 6: ตรวจชนิด** — `./tools/check-types.sh web` → 0 error
- [ ] **Step 7: Commit** — `git commit -m "feat(pos): auto price, GFIN preselected, slimmer payment card"`

---

### Task 7: ประกอบหน้า — สินค้า ลูกค้า สรุปเงิน หัวหน้า และกล่องตรวจรายการ

**Files:**
- Modify: `apps/web/src/pages/POSPage/index.tsx`, `apps/web/src/pages/POSPage/types.ts`, `apps/web/src/pages/POSPage/components/ProductSearch.tsx`, `apps/web/src/pages/POSPage/components/CustomerSearch.tsx`, `apps/web/src/components/trade-in/TradeInCreditPicker.tsx`, `apps/web/src/components/product/DeviceDisclosureSummary.tsx`
- Delete: `apps/web/src/pages/POSPage/components/SaleSummary.tsx`, `apps/web/src/pages/POSPage/components/SaleSummary.test.tsx`
- Test: `POSPage.test.tsx`, `components/ProductSearch.test.tsx`, `components/CustomerSearch.test.tsx`, `apps/web/src/components/product/DeviceDisclosureSummary.test.tsx` (สร้างถ้ายังไม่มี)

**Interfaces:**
- Consumes: `formatDeviceTitle`, `formatDeviceCode` (งาน 2) · `MoneySummary` (งาน 5) · `price`, `blocker` (งาน 6) · props `title`, `compactSelected` ของ `BundleSearch` (งาน 4)
- Produces:
  ```ts
  // types.ts — Product เพิ่ม
  color?: string | null;
  // ProductSearch props เพิ่ม
  showBranch: boolean;
  // CustomerSearch props เพิ่ม
  children?: React.ReactNode;   // แสดงใต้แถวลูกค้าที่เลือกแล้วเท่านั้น
  // TradeInCreditPicker props เพิ่ม
  bare?: boolean;               // true = ไม่มีกรอบ/ระยะขอบของตัวเอง
  // DeviceDisclosureSummary.tsx เพิ่ม
  export function deviceDisclosureHeadline(product: DeviceDisclosureInfo): string; // "เครื่องไทย · ประกันร้าน 60 วัน"
  ```

- [ ] **Step 1: เขียน/แก้เทสต์ที่ยังไม่ผ่าน**
  - `DeviceDisclosureSummary.test.tsx`: `deviceDisclosureHeadline({ deviceOrigin: 'THAI', effectiveShopWarrantyDays: 60 })` → `'เครื่องไทย · ประกันร้าน 60 วัน'` · `{ deviceOrigin: null, shopWarrantyDays: 0 }` → `'ยังไม่ระบุไทย/นอก · ไม่มีประกันร้าน'` · คอมโพเนนต์เดิมแสดงบรรทัดแรกเท่ากับค่านี้
  - `ProductSearch.test.tsx`: หัวการ์ด "1. สินค้า" · แถวรายการของเครื่อง `{ model: 'iPhone 15', storage: '128GB', color: 'Black', imeiSerial: 'TEST-IMEI' }` แสดง "iPhone 15 · 128GB · Black" และ "IMEI: TEST-IMEI" · ไม่มีชื่อสาขา ไม่มี "ประกันร้าน" ไม่มีราคา · `showBranch` → บรรทัดรหัสลงท้าย " · สาขาทดสอบ" · แถวหลังเลือกแล้วใช้รูปแบบเดียวกัน ไม่มีป้ายราคา · เคสยิง QR เดิมทั้งหมดยังผ่าน
  - `CustomerSearch.test.tsx`: หัวการ์ด "3. ลูกค้า" · `children` แสดงเมื่อเลือกลูกค้าแล้ว และไม่แสดงเมื่อยังไม่เลือก
  - `POSPage.test.tsx`:
    - หัวหน้า (heading) คือ "ขายสินค้า" ไม่มีคำว่า "POS -"
    - แถวประเภทการขายมีปุ่ม "ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา" กดแล้วเปิดกล่อง "ไปสร้างสัญญาผ่อนชำระ" · ไม่มีกล่องข้อความ "ระบบตัดสต๊อกและออกใบขายให้เองเมื่อเปิดใช้สัญญา" ท้ายหน้า · เคสส่งต่อเดิม 2 เคสยังผ่าน
    - หลังเลือกเครื่องและลูกค้า: ฝั่งสรุป (`#pos-summary`) ไม่มีชื่อเครื่อง ไม่มีชื่อลูกค้า · มี "สรุปเงิน"
    - เครื่องไม่มีราคาเงินสด → เห็น "ยังบันทึกไม่ได้: ยังไม่ได้ตั้งราคาเงินสด กรุณาตรวจราคาสินค้าก่อนบันทึก"
    - ยังไม่เลือกอะไร → เห็น "ยังบันทึกไม่ได้: ยังไม่ได้เลือกสินค้า"
    - กดบันทึก → กล่อง "ตรวจรายการก่อนบันทึก" แสดงบรรทัดสินค้ารูปแบบใหม่ + บรรทัด `deviceDisclosureHeadline` ของเครื่อง
    - `mocks.get` ของ `/branches` คืน 2 สาขาที่เปิดใช้ → `ProductSearch` (mock) ได้ `showBranch === true` · คืน 1 สาขา → `false`
- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน** — `npm --prefix apps/web test -- src/pages/POSPage src/components/product` → FAIL
- [ ] **Step 3: แก้ `DeviceDisclosureSummary` + `TradeInCreditPicker`** — แยกบรรทัดแรกเป็น `deviceDisclosureHeadline` แล้วให้คอมโพเนนต์เรียกใช้ · `bare` ตัดคลาส `rounded-xl border p-4` (ค่าเริ่มต้นคงกรอบเดิม)
- [ ] **Step 4: แก้ `ProductSearch` + `CustomerSearch`** — ตามเทสต์ · ตัด `DeviceDisclosureSummary`, ชื่อสาขา, ราคา และป้ายราคา ออกจากทั้งรายการและแถวที่เลือก · คง `DeviceOriginFilter`, แถบผลยิง, ปุ่ม "เปลี่ยน"
- [ ] **Step 5: แก้ `index.tsx`**
  - `PageHeader title="ขายสินค้า"` (subtitle เดิม)
  - แถวประเภท: เพิ่มปุ่มข้อความ "ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา" + ไอคอน `ArrowRight` ชิดขวา (`ml-auto`, `min-h-11`) → `setHandoffOpen(true)` · ลบกล่องท้ายหน้า
  - `showBranch`: `useQuery({ queryKey: ['branches'], queryFn: () => api.get('/branches').then((r) => r.data) })` นับสาขาที่ `isActive` > 1 (โหลดไม่สำเร็จ = `false`)
  - `BundleSearch`: ส่ง `title="2. ของแถม (ไม่บังคับ)"` และ `compactSelected`
  - `TradeInCreditPicker` (เฉพาะ `CASH`) ย้ายเข้าเป็น `children` ของ `CustomerSearch` พร้อม `bare`
  - แทน `SaleSummary` ด้วย `MoneySummary` (`discount` = ส่วนลดที่กรอก ไม่บวกโบนัส · `finance` เฉพาะ `EXTERNAL_FINANCE` · `onGfinRetry` = ของเดิม) แล้วลบไฟล์ `SaleSummary` ทั้งสอง
  - ลบตัวแปรที่ไม่มีผู้ใช้แล้ว (`amountReceived`, `changeAmount`, `contractNumber` ที่ส่งให้สรุป ฯลฯ) — `saleForm.setValue('amountReceived', undefined)` ที่เหลือให้คงไว้ถ้า schema ยังมีช่องนี้
  - กล่อง "ตรวจรายการก่อนบันทึก": บรรทัดสินค้า = `formatDeviceTitle` + `formatDeviceCode(…, showBranch ? ชื่อสาขา : undefined)` + บรรทัด `deviceDisclosureHeadline(selectedProduct)`
  - แถบล่างของมือถือคงเดิม
- [ ] **Step 6: รันให้ผ่าน** — `npm --prefix apps/web test -- src/pages/POSPage src/components/product src/components/trade-in` → PASS
- [ ] **Step 7: ตรวจชนิด** — `./tools/check-types.sh web` → 0 error
- [ ] **Step 8: Commit** — `git commit -m "feat(pos): each fact shown once — slim product row, money summary, review line"`

---

### Task 8: ตรวจทั้งชุด ดูบนเครื่อง และเตรียมส่ง

**Files:**
- Modify: `apps/web/e2e/pom/PosPage.ts` (คอมเมนต์ที่อ้าง "POS - ขายสินค้า"), `apps/web/package.json` (`version`)

- [ ] **Step 1: เทสต์เว็บทั้งชุด** — `npm --prefix apps/web test` → PASS ทั้งหมด (เทียบจำนวนที่ล้มกับ `main` ถ้ามีล้มอยู่ก่อน)
- [ ] **Step 2: เทสต์ API ของสินค้า** — `npm --prefix apps/api test -- src/modules/products` → PASS
- [ ] **Step 3: ชนิดและ lint** — `./tools/check-types.sh all` → 0 error · `npm --prefix apps/web run lint` → ไม่มี error ใหม่
- [ ] **Step 4: ด่านของโปรเจกต์** — รันสคริปต์ตรวจ access coverage ของ `apps/api` (หาชื่อสคริปต์ที่มีคำว่า `access` ใน `apps/api/package.json`) → ผ่านโดยไม่ต้องแก้ manifest (งานนี้ไม่เพิ่ม route และไม่เปลี่ยน `@Roles`)
- [ ] **Step 5: ดูบนเครื่องจริง** — เปิด API + เว็บในเครื่อง ล็อกอินบัญชี OWNER ทดสอบ เปิด `/pos?zone=shop` ที่ความกว้าง 1440 และ 390 เดินครบ: ขายเงินสด (ของแถม 2 ชิ้นจากปุ่มลัด) · ไฟแนนซ์นอก GFIN · ไฟแนนซ์บริษัทอื่น · เครื่องไม่มีราคา → เก็บภาพหน้าจอ 6 ภาพให้เจ้าของดู เทียบกับภาพที่เคาะ
- [ ] **Step 6: ปรับคอมเมนต์ POM** ให้ตรงหัวหน้าใหม่ (regex เดิม `/POS|ขายสินค้า/` ใช้ได้ ไม่ต้องแก้)
- [ ] **Step 7: เลขเวอร์ชัน** — ตั้ง `apps/web/package.json` `version` เป็นเลขถัดจากของ `origin/main` ณ วันที่จะรวม (วันนี้ main = `26.12.4`)
- [ ] **Step 8: Commit** — `git commit -m "chore(pos): verification pass and version bump"` แล้ว**หยุด** รายงานผลพร้อมภาพให้เจ้าของ รอคำสั่งก่อน push / เปิด PR / deploy
