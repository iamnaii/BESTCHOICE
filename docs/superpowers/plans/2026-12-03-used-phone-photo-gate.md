# มือถือมือสองต้องถ่ายรูป 6 มุมก่อนขึ้นขาย — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** มือถือมือสองที่เพิ่มจากหน้า "เพิ่มสินค้า" ใช้กติกาเดียวกับรับสินค้าจากใบสั่งซื้อ (ครบ 6 มุม = พร้อมขาย · ไม่ครบ = รอถ่ายรูป) และหน้าแก้ไขสินค้าเปลี่ยนมือสองเป็น "พร้อมขาย" ไม่ได้

**Architecture:** กติกาอยู่ฝั่ง API สองฟังก์ชันใน `product-enter-stock.util.ts` (ด่านเดียวของการเข้า `IN_STOCK`) — `resolveUsedPhoneCreateStatus` สำหรับ `ProductsService.create` และ `assertUsedPhoneStockEntry` สำหรับ `ProductsService.update` · หน้าเว็บแค่ไม่ส่ง/ไม่โชว์ตัวเลือกที่ API จะปฏิเสธ และบอกผลให้พนักงานรู้

**Tech Stack:** NestJS + Prisma (jest) · React 18 + Vite (vitest + Testing Library)

**Spec:** `docs/superpowers/specs/2026-12-03-used-phone-photo-gate-design.md`

## Global Constraints

- ทำงานใน worktree `C:\dev\BESTCHOICE\.worktrees\used-phone-photo-gate` (branch `feat/used-phone-photo-gate` จาก `origin/main` 3802965b5) เท่านั้น — **ห้ามแตะโฟลเดอร์หลัก `c:\dev\BESTCHOICE`** (main ตามหลัง 483 commit และมีไฟล์แก้ค้างของ session อื่น)
- **ห้าม commit / push / เปิด PR** จนกว่าเจ้าของสั่งตรง ๆ (คำสั่งเจ้าของ 2026-09-05) — ทุก task จบที่ "ทิ้งไว้ไม่ commit"
- ข้อความบนจอ/ข้อความ error เป็นภาษาไทย คัดตามตัวอักษรจากแผนนี้ (ตรงกับสเปค)
- ห้ามใช้ `text-gray-*` / `bg-white` / hex — ใช้ token (`bg-muted`, `text-muted-foreground`, `border-border`) · ข้อความไทยใช้ `leading-snug`
- ไม่มี migration · ไม่มีรายการบัญชีใหม่ · เครื่องที่ขึ้นขายอยู่แล้วไม่ถูกดึงกลับ
- หมวดมือสอง = `'PHONE_USED'` เท่านั้น (แท็บเล็ตไม่มีหมวดมือสองแยก — เหมือน `po-receiving`)

ข้อความที่ใช้ (คัดตรงตัว):

| ชื่อ | ข้อความ |
|---|---|
| `USED_PHONE_CREATE_STATUS_MESSAGE` | `มือถือมือสองไม่ต้องเลือกสถานะ — ระบบเลือกให้เอง: ถ่ายรูปครบ 6 มุม = พร้อมขาย · ยังไม่ครบ = รอถ่ายรูป` |
| `USED_PHONE_PHOTO_FIRST_MESSAGE` (ก) | `มือถือมือสองขึ้นขายได้หลังถ่ายรูปครบ 6 มุมเท่านั้น — ถ่ายที่แท็บ "รูปถ่าย" ของหน้าสินค้า แล้วกด "ยืนยันรูปครบ" (ถ้ามีราคาขายแล้ว เครื่องจะขึ้นขายเอง)` |
| `USED_PHONE_SET_PHOTO_PENDING_MESSAGE` (ข) | `มือถือมือสองขึ้นขายได้หลังถ่ายรูปครบ 6 มุมเท่านั้น — เปลี่ยนสถานะเป็น "รอถ่ายรูป" ก่อน แล้วถ่ายที่แท็บ "รูปถ่าย" ของหน้าสินค้า และกด "ยืนยันรูปครบ"` |
| `USED_PHONE_RECATEGORY_MESSAGE` (ค) | `เปลี่ยนหมวดเป็นมือถือมือสองต้องตั้งสถานะเป็น "รอถ่ายรูป" ในครั้งเดียวกัน — มือถือมือสองขึ้นขายได้หลังถ่ายรูปครบ 6 มุมเท่านั้น` |
| `USED_PHONE_STATUS_NOTE` (หน้าเพิ่มสินค้า) | `มือถือมือสอง: ถ่ายรูปครบ 6 มุมแล้วจะขึ้นขายทันที ถ้ายังไม่ครบ เครื่องจะเข้าหน้า "รอถ่ายรูป" ถ่ายต่อได้ที่แท็บ "รูปถ่าย" ของหน้าสินค้า` |
| `CREATED_PHOTO_PENDING_MESSAGE` (toast) | `เพิ่มสินค้าแล้ว — รูปยังไม่ครบ 6 มุม เครื่องอยู่ในหน้า "รอถ่ายรูป"` |
| `USED_PHONE_STOCK_HINT` (หน้าแก้ไข) | `มือถือมือสองขึ้นขายได้เมื่อถ่ายรูปครบ 6 มุม — ถ่ายที่แท็บ "รูปถ่าย" แล้วกด "ยืนยันรูปครบ"` |
| คำอธิบายคิว "รอถ่ายรูป" | `รวมมือถือมือสองจากใบสั่งซื้อ รับซื้อ ยึดคืน และหน้า "เพิ่มสินค้า" ที่ถ่ายรูปยังไม่ครบ 6 มุม ส่วนมือถือใหม่และอุปกรณ์เสริมพร้อมขายตั้งแต่รับเข้าคลัง ไม่ต้องผ่านคิวนี้` |

---

### Task 0: เตรียม worktree ให้รันเทสต์ได้

worktree ใหม่ยังไม่มี `node_modules` และ Prisma client

**Files:** ไม่มีไฟล์โค้ด

- [ ] **Step 1: ติดตั้ง + generate**

Run (จาก `C:\dev\BESTCHOICE\.worktrees\used-phone-photo-gate`):
```bash
npm install
cd apps/api && npx prisma generate && npx prisma generate --schema=prisma-finance/schema.prisma && cd ../..
npm run build --workspace=@installment/shared
```
Expected: จบโดยไม่มี error

- [ ] **Step 2: เช็คว่าเทสต์เดิมผ่านก่อนแก้**

Run:
```bash
cd apps/api && npm test -- src/modules/products/product-enter-stock.util.spec.ts src/modules/products/products-price-columns.service.spec.ts src/modules/products/products.service.spec.ts
cd ../web && npx vitest run src/pages/ProductCreatePage src/pages/QcCenterPage
```
Expected: PASS ทั้งหมด (ถ้าไม่ผ่านตั้งแต่ก่อนแก้ ให้หยุดรายงาน — ไม่ใช่งานของแผนนี้)

---

### Task 1: API — มือสองจากหน้าเพิ่มสินค้าใช้กติกาเดียวกับรับสินค้า

**Files:**
- Modify: `apps/api/src/modules/products/product-enter-stock.util.ts` (เพิ่มหลัง `assertSellableOnEnterStock` ~บรรทัด 132)
- Modify: `apps/api/src/modules/products/products.service.ts` (import ~บรรทัด 25–33 · `create()` ~บรรทัด 352 และ ~380)
- Test: `apps/api/src/modules/products/product-enter-stock.util.spec.ts`
- Test: `apps/api/src/modules/products/products-price-columns.service.spec.ts`

**Interfaces:**
- Produces: `resolveUsedPhoneCreateStatus(requested: string | undefined, anglesDone: boolean): 'IN_STOCK' | 'PHOTO_PENDING'` · `USED_PHONE_CREATE_STATUS_MESSAGE: string` (ทั้งคู่ export จาก `product-enter-stock.util.ts`)

- [ ] **Step 1: เขียนเทสต์ฟังก์ชัน (ล้ม)**

ใน `product-enter-stock.util.spec.ts` แก้ import บนสุดเป็น:
```ts
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ENTER_STOCK_AUDIT_ACTION,
  hasSellingPrice,
  resolveUsedPhoneCreateStatus,
  unconfirmedLeftoverPrices,
  unconfirmedPriceMessage,
  USED_PHONE_CREATE_STATUS_MESSAGE,
} from './product-enter-stock.util';
```
แล้วต่อท้ายไฟล์:
```ts
describe('resolveUsedPhoneCreateStatus — มือสองจากหน้าเพิ่มสินค้า ใช้กติกาเดียวกับรับสินค้า (2026-12-03)', () => {
  it('ไม่ส่งสถานะ + รูปครบ 6 มุม → พร้อมขาย', () => {
    expect(resolveUsedPhoneCreateStatus(undefined, true)).toBe('IN_STOCK');
  });

  it('ไม่ส่งสถานะ + รูปไม่ครบ → รอถ่ายรูป', () => {
    expect(resolveUsedPhoneCreateStatus(undefined, false)).toBe('PHOTO_PENDING');
  });

  it('ส่ง PHOTO_PENDING → รอถ่ายรูปเสมอ', () => {
    expect(resolveUsedPhoneCreateStatus('PHOTO_PENDING', true)).toBe('PHOTO_PENDING');
    expect(resolveUsedPhoneCreateStatus('PHOTO_PENDING', false)).toBe('PHOTO_PENDING');
  });

  it('ส่ง IN_STOCK + รูปครบ → พร้อมขาย', () => {
    expect(resolveUsedPhoneCreateStatus('IN_STOCK', true)).toBe('IN_STOCK');
  });

  it('ส่ง IN_STOCK + รูปไม่ครบ → 400 (ไม่เปลี่ยนให้เงียบ ๆ)', () => {
    expect(() => resolveUsedPhoneCreateStatus('IN_STOCK', false)).toThrow(
      new BadRequestException(USED_PHONE_CREATE_STATUS_MESSAGE),
    );
  });

  it.each(['PO_RECEIVED', 'INSPECTION', 'QC_PENDING', 'RESERVED', 'SOLD_CASH'])(
    'ส่ง %s → 400 แม้รูปครบ',
    (status) => {
      expect(() => resolveUsedPhoneCreateStatus(status, true)).toThrow(
        new BadRequestException(USED_PHONE_CREATE_STATUS_MESSAGE),
      );
    },
  );
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

Run: `cd apps/api && npm test -- src/modules/products/product-enter-stock.util.spec.ts`
Expected: FAIL — `Module './product-enter-stock.util' has no exported member 'resolveUsedPhoneCreateStatus'`

- [ ] **Step 3: เขียนฟังก์ชัน**

ใน `product-enter-stock.util.ts` ต่อจากฟังก์ชัน `assertSellableOnEnterStock` (ก่อน `/** ราคาบวกที่ยังค้างอยู่บนเครื่องหลังการยืนยัน`):
```ts
/**
 * มือถือมือสองจากหน้าเพิ่มสินค้า (`POST /products`) — กติกาเดียวกับรับสินค้าจากใบสั่งซื้อ
 * (คำตัดสินเจ้าของ 2026-12-03): ถ่ายรูปครบ 6 มุมในหน้านั้น = พร้อมขาย · ไม่ครบ = รอถ่ายรูป
 * (ไปกด "ยืนยันรูปครบ" ทีหลัง — `ProductPhotosService.completePhotos`)
 *
 * หน้าเว็บไม่ส่งสถานะของมือสอง ⇒ ข้อความนี้ถึงเฉพาะผู้เรียก API ตรง · สถานะที่ไม่ตรงกติกา = 400
 * ไม่เปลี่ยนให้เงียบ ๆ · ราคา: ผล `IN_STOCK` ยังผ่านด่าน `CREATE_NO_SELLING_PRICE_MESSAGE` ของ create ตามเดิม
 */
export const USED_PHONE_CREATE_STATUS_MESSAGE =
  'มือถือมือสองไม่ต้องเลือกสถานะ — ระบบเลือกให้เอง: ถ่ายรูปครบ 6 มุม = พร้อมขาย · ยังไม่ครบ = รอถ่ายรูป';

export function resolveUsedPhoneCreateStatus(
  requested: string | undefined,
  anglesDone: boolean,
): 'IN_STOCK' | 'PHOTO_PENDING' {
  if (!requested) return anglesDone ? 'IN_STOCK' : 'PHOTO_PENDING';
  if (requested === 'PHOTO_PENDING') return 'PHOTO_PENDING';
  if (requested === 'IN_STOCK' && anglesDone) return 'IN_STOCK';
  throw new BadRequestException(USED_PHONE_CREATE_STATUS_MESSAGE);
}
```

- [ ] **Step 4: รันเทสต์ฟังก์ชันให้ผ่าน**

Run: `cd apps/api && npm test -- src/modules/products/product-enter-stock.util.spec.ts`
Expected: PASS

- [ ] **Step 5: เขียนเทสต์ฝั่ง `create()` (ล้ม)**

ใน `products-price-columns.service.spec.ts`:

(ก) แก้ import บรรทัด 6 เป็น:
```ts
import { CREATE_NO_SELLING_PRICE_MESSAGE, USED_PHONE_CREATE_STATUS_MESSAGE } from './product-enter-stock.util';
```
(ข) ใน `beforeEach` เพิ่มคีย์ใน object `tx` ต่อจาก `systemConfig: { findFirst: jest.fn().mockResolvedValue(null) },`:
```ts
      productPhoto: { create: jest.fn().mockResolvedValue({ id: 'ph-1' }) },
```
(ค) ต่อท้ายไฟล์ ก่อน `});` ตัวสุดท้ายของ describe นอกสุด (หลัง describe `create: เครื่องที่เข้าคลังพร้อมขายต้องมีราคา…`):
```ts
  describe('create: มือสองใช้กติกาเดียวกับรับสินค้า — รูปครบ 6 มุมจึงขึ้นขาย (2026-12-03)', () => {
    const ALL_ANGLES = { front: 'f', back: 'b', left: 'l', right: 'r', top: 't', bottom: 'u' };
    const used = (extra: Record<string, unknown> = {}) =>
      ({
        name: 'iPhone 13', brand: 'Apple', model: '13', category: 'PHONE_USED',
        costPrice: 9000, branchId: 'b1', cashPrice: 12900, ...extra,
      }) as never;

    it('รูปครบ 6 มุม ไม่ส่งสถานะ → พร้อมขาย + วันเข้าคลัง + แถวรูปครบ', async () => {
      await service.create(used({ anglePhotos: ALL_ANGLES }));
      const data = tx.product.create.mock.calls[0][0].data;
      expect(data.status).toBe('IN_STOCK');
      expect(data.stockInDate).toBeInstanceOf(Date);
      expect(tx.productPhoto.create.mock.calls[0][0].data.isCompleted).toBe(true);
    });

    it('รูปไม่ครบ → รอถ่ายรูป ไม่มีวันเข้าคลัง · เก็บมุมที่ถ่ายแล้ว · ไม่ตรวจราคาตอนสร้าง', async () => {
      tx.product.findUnique.mockResolvedValue({
        id: 'p1', deletedAt: null, status: 'PHOTO_PENDING', cashPrice: null, installmentPrice: null, prices: [],
      });
      await expect(
        service.create(used({ cashPrice: null, anglePhotos: { front: 'f', back: 'b' } })),
      ).resolves.toBeTruthy();
      const data = tx.product.create.mock.calls[0][0].data;
      expect(data.status).toBe('PHOTO_PENDING');
      expect(data.stockInDate).toBeUndefined();
      expect(tx.productPhoto.create.mock.calls[0][0].data).toMatchObject({
        front: 'f', back: 'b', isCompleted: false,
      });
    });

    it('ไม่มีรูปเลย → รอถ่ายรูป ไม่สร้างแถวรูป', async () => {
      await service.create(used());
      expect(tx.product.create.mock.calls[0][0].data.status).toBe('PHOTO_PENDING');
      expect(tx.productPhoto.create).not.toHaveBeenCalled();
    });

    it('ส่ง IN_STOCK มาแต่รูปไม่ครบ → 400 ก่อนเปิดธุรกรรม', async () => {
      await expect(
        service.create(used({ status: 'IN_STOCK', anglePhotos: { front: 'f' } })),
      ).rejects.toThrow(new BadRequestException(USED_PHONE_CREATE_STATUS_MESSAGE));
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('ส่ง INSPECTION มา → 400', async () => {
      await expect(service.create(used({ status: 'INSPECTION', anglePhotos: ALL_ANGLES }))).rejects.toThrow(
        new BadRequestException(USED_PHONE_CREATE_STATUS_MESSAGE),
      );
    });

    it('มือถือใหม่ไม่เปลี่ยน: ไม่ส่งสถานะ → ไม่ตั้งสถานะเอง (ค่าเริ่มต้นของฐานข้อมูล) + วันเข้าคลัง', async () => {
      await service.create({
        name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
        costPrice: 15000, branchId: 'b1', cashPrice: 18000,
      } as never);
      const data = tx.product.create.mock.calls[0][0].data;
      expect(data.status).toBeUndefined();
      expect(data.stockInDate).toBeInstanceOf(Date);
    });
  });
```

- [ ] **Step 6: รันให้เห็นว่าล้ม**

Run: `cd apps/api && npm test -- src/modules/products/products-price-columns.service.spec.ts`
Expected: FAIL — เคส "รูปไม่ครบ → รอถ่ายรูป" ได้ `data.status` เป็น `undefined` และเคส "ส่ง IN_STOCK มาแต่รูปไม่ครบ" ไม่ throw

- [ ] **Step 7: ต่อเข้า `create()`**

ใน `products.service.ts`:

(ก) import block จาก `./product-enter-stock.util` (บรรทัด ~25) เพิ่ม `resolveUsedPhoneCreateStatus,` ต่อจาก `positiveDecimalOrNull,`

(ข) แทน
```ts
    const isInStock = !data.status || data.status === 'IN_STOCK';
```
ด้วย
```ts
    // มือสอง: ระบบเลือกสถานะจากรูป 6 มุม — กติกาเดียวกับรับสินค้าจากใบสั่งซื้อ (คำตัดสินเจ้าของ 2026-12-03)
    // หมวดอื่นตามที่ส่งมา · ไม่ตรงกติกา = 400 ก่อนเปิดธุรกรรม
    const status =
      data.category === 'PHONE_USED'
        ? resolveUsedPhoneCreateStatus(data.status, anglesComplete(angles))
        : data.status;
    const isInStock = !status || status === 'IN_STOCK';
```

(ค) ใน `tx.product.create` แทน
```ts
        data: {
          ...data,
          costPrice,
```
ด้วย
```ts
        data: {
          ...data,
          ...(status !== undefined ? { status } : {}),
          costPrice,
```

- [ ] **Step 8: รันเทสต์ products ทั้งชุดให้ผ่าน**

Run: `cd apps/api && npm test -- src/modules/products src/modules/quality-control`
Expected: PASS (เคสเดิม "มีแต่ราคาขาย GFIN แต่สถานะไม่ใช่ IN_STOCK" ใช้มือถือใหม่ จึงไม่ถูกกระทบ)

- [ ] **Step 9: ไม่ commit** — ทิ้งการแก้ไว้ใน worktree (รอเจ้าของสั่ง)

---

### Task 2: API — หน้าแก้ไขสินค้าเปลี่ยนมือสองเป็น "พร้อมขาย" ไม่ได้

**Files:**
- Modify: `apps/api/src/modules/products/product-enter-stock.util.ts` (ต่อจากโค้ดของ Task 1 + หัวไฟล์บรรทัด 11–15)
- Modify: `apps/api/src/modules/products/products.service.ts` (`update()` ~บรรทัด 466–469 + import)
- Test: `apps/api/src/modules/products/product-enter-stock.util.spec.ts`
- Test: `apps/api/src/modules/products/products.service.spec.ts`

**Interfaces:**
- Consumes: — (ไฟล์เดียวกับ Task 1)
- Produces: `assertUsedPhoneStockEntry(existing: { status: string; category: string }, dto: { status?: string; category?: string }): void` · `USED_PHONE_PHOTO_FIRST_MESSAGE` · `USED_PHONE_SET_PHOTO_PENDING_MESSAGE` · `USED_PHONE_RECATEGORY_MESSAGE` (export จาก `product-enter-stock.util.ts`)

- [ ] **Step 1: เขียนเทสต์ฟังก์ชัน (ล้ม)**

ใน `product-enter-stock.util.spec.ts` เพิ่มใน import จาก `./product-enter-stock.util`:
```ts
  assertUsedPhoneStockEntry,
  USED_PHONE_PHOTO_FIRST_MESSAGE,
  USED_PHONE_RECATEGORY_MESSAGE,
  USED_PHONE_SET_PHOTO_PENDING_MESSAGE,
```
แล้วต่อท้ายไฟล์:
```ts
describe('assertUsedPhoneStockEntry — มือสองขึ้นขายผ่าน "ยืนยันรูปครบ" เท่านั้น (2026-12-03)', () => {
  const used = (status: string) => ({ status, category: 'PHONE_USED' });

  it('รอถ่ายรูป → พร้อมขาย = ข้อความ ก', () => {
    expect(() => assertUsedPhoneStockEntry(used('PHOTO_PENDING'), { status: 'IN_STOCK' })).toThrow(
      new BadRequestException(USED_PHONE_PHOTO_FIRST_MESSAGE),
    );
  });

  it.each(['INSPECTION', 'DAMAGED', 'PO_RECEIVED'])('%s → พร้อมขาย = ข้อความ ข (อัปโหลดรูปในสถานะนี้ไม่ได้)', (status) => {
    expect(() => assertUsedPhoneStockEntry(used(status), { status: 'IN_STOCK' })).toThrow(
      new BadRequestException(USED_PHONE_SET_PHOTO_PENDING_MESSAGE),
    );
  });

  it('มือถือใหม่ที่พร้อมขาย → เปลี่ยนหมวดเป็นมือสอง (คงพร้อมขาย) = ข้อความ ค', () => {
    const newInStock = { status: 'IN_STOCK', category: 'PHONE_NEW' };
    expect(() => assertUsedPhoneStockEntry(newInStock, { category: 'PHONE_USED' })).toThrow(
      new BadRequestException(USED_PHONE_RECATEGORY_MESSAGE),
    );
    expect(() =>
      assertUsedPhoneStockEntry(newInStock, { category: 'PHONE_USED', status: 'IN_STOCK' }),
    ).toThrow(new BadRequestException(USED_PHONE_RECATEGORY_MESSAGE));
  });

  it('เปลี่ยนหมวดเป็นมือสองพร้อมตั้งรอถ่ายรูป = ผ่าน', () => {
    expect(() =>
      assertUsedPhoneStockEntry(
        { status: 'IN_STOCK', category: 'PHONE_NEW' },
        { category: 'PHONE_USED', status: 'PHOTO_PENDING' },
      ),
    ).not.toThrow();
  });

  it('มือสอง → มือถือใหม่ + พร้อมขายในครั้งเดียว = ข้อความ ก (ห้ามเปลี่ยนหมวดเพื่อข้ามรูป)', () => {
    expect(() =>
      assertUsedPhoneStockEntry(used('PHOTO_PENDING'), { category: 'PHONE_NEW', status: 'IN_STOCK' }),
    ).toThrow(new BadRequestException(USED_PHONE_PHOTO_FIRST_MESSAGE));
  });

  it('มือสองที่พร้อมขายอยู่แล้ว แก้ฟิลด์อื่น (ส่งสถานะเดิม / ไม่ส่ง) = ผ่าน', () => {
    expect(() => assertUsedPhoneStockEntry(used('IN_STOCK'), { status: 'IN_STOCK' })).not.toThrow();
    expect(() => assertUsedPhoneStockEntry(used('IN_STOCK'), {})).not.toThrow();
  });

  it('มือสองเปลี่ยนไปสถานะอื่นที่ไม่ใช่พร้อมขาย = ผ่าน', () => {
    expect(() => assertUsedPhoneStockEntry(used('PHOTO_PENDING'), { status: 'INSPECTION' })).not.toThrow();
  });

  it('หมวดอื่นไม่เกี่ยว', () => {
    expect(() =>
      assertUsedPhoneStockEntry({ status: 'PHOTO_PENDING', category: 'PHONE_NEW' }, { status: 'IN_STOCK' }),
    ).not.toThrow();
    expect(() =>
      assertUsedPhoneStockEntry({ status: 'INSPECTION', category: 'TABLET' }, { status: 'IN_STOCK' }),
    ).not.toThrow();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

Run: `cd apps/api && npm test -- src/modules/products/product-enter-stock.util.spec.ts`
Expected: FAIL — `has no exported member 'assertUsedPhoneStockEntry'`

- [ ] **Step 3: เขียนฟังก์ชัน**

ใน `product-enter-stock.util.ts` ต่อจาก `resolveUsedPhoneCreateStatus` (Task 1):
```ts
/**
 * มือถือมือสองขึ้นขาย (`IN_STOCK`) ผ่านหน้าแก้ไขสินค้า (`PATCH /products/:id`) ไม่ได้ — ต้องผ่าน "ยืนยันรูปครบ"
 * (`ProductPhotosService.completePhotos`) เท่านั้น (คำตัดสินเจ้าของ 2026-12-03) · ไม่ดูว่ารูปครบหรือยัง
 *
 * ข้อความแยกตามสถานะเดิม เพราะอัปโหลดรูปได้เฉพาะ รอถ่ายรูป/พร้อมขาย/ติดจอง
 * (`product-photos.service.ts` `ALLOWED_UPLOAD_STATUSES`) · "เกี่ยวกับมือสอง" = หมวดเดิม **หรือ** หมวดหลังแก้เป็นมือสอง
 * ⇒ เปลี่ยนหมวดมือสองเป็นมือถือใหม่พร้อมตั้งพร้อมขายในครั้งเดียวไม่ผ่าน (แก้หมวดผิดได้โดยบันทึกหมวดก่อน)
 * ผู้เรียกต้องเรียกหลัง `assertManualStatusChangeAllowed` และก่อนด่านราคา (ข้อความเรื่องรูปต้องขึ้นก่อน)
 */
export const USED_PHONE_PHOTO_FIRST_MESSAGE =
  'มือถือมือสองขึ้นขายได้หลังถ่ายรูปครบ 6 มุมเท่านั้น — ถ่ายที่แท็บ "รูปถ่าย" ของหน้าสินค้า แล้วกด "ยืนยันรูปครบ" ' +
  '(ถ้ามีราคาขายแล้ว เครื่องจะขึ้นขายเอง)';
export const USED_PHONE_SET_PHOTO_PENDING_MESSAGE =
  'มือถือมือสองขึ้นขายได้หลังถ่ายรูปครบ 6 มุมเท่านั้น — เปลี่ยนสถานะเป็น "รอถ่ายรูป" ก่อน ' +
  'แล้วถ่ายที่แท็บ "รูปถ่าย" ของหน้าสินค้า และกด "ยืนยันรูปครบ"';
export const USED_PHONE_RECATEGORY_MESSAGE =
  'เปลี่ยนหมวดเป็นมือถือมือสองต้องตั้งสถานะเป็น "รอถ่ายรูป" ในครั้งเดียวกัน — ' +
  'มือถือมือสองขึ้นขายได้หลังถ่ายรูปครบ 6 มุมเท่านั้น';

export function assertUsedPhoneStockEntry(
  existing: { status: string; category: string },
  dto: { status?: string; category?: string },
): void {
  const nextCategory = dto.category ?? existing.category;
  if (existing.category !== 'PHONE_USED' && nextCategory !== 'PHONE_USED') return;
  if (dto.status === 'IN_STOCK' && existing.status !== 'IN_STOCK') {
    throw new BadRequestException(
      existing.status === 'PHOTO_PENDING'
        ? USED_PHONE_PHOTO_FIRST_MESSAGE
        : USED_PHONE_SET_PHOTO_PENDING_MESSAGE,
    );
  }
  if (existing.category !== 'PHONE_USED' && (dto.status ?? existing.status) === 'IN_STOCK') {
    throw new BadRequestException(USED_PHONE_RECATEGORY_MESSAGE);
  }
}
```

ข้อความต้องเท่ากับตาราง Global Constraints ทุกตัวอักษร (การต่อสตริงด้วย `+` ต้องไม่มีช่องว่างเกิน/ขาด — เทียบด้วยตาของคน: "…แล้วกด "ยืนยันรูปครบ" (ถ้ามีราคา…" มีช่องว่างหนึ่งช่องก่อนวงเล็บ · "…"รอถ่ายรูป" ก่อน แล้วถ่าย…" · "…ในครั้งเดียวกัน — มือถือ…")

- [ ] **Step 4: แก้หัวไฟล์ `product-enter-stock.util.ts`**

แทนบรรทัด
```ts
 * 2. `ProductsService.update`        — PATCH เปลี่ยนสถานะด้วยมือ (บังคับ **มีราคา**)
```
ด้วย
```ts
 * 2. `ProductsService.update`        — PATCH เปลี่ยนสถานะด้วยมือ (บังคับ **มีราคา** · **มือถือมือสองห้าม** —
 *    `assertUsedPhoneStockEntry` ต้องผ่าน "ยืนยันรูปครบ" · 2026-12-03)
```
และต่อท้ายรายการ "ประตูที่ไม่ผ่าน helper นี้โดยตั้งใจ" หลังบรรทัด `* - `po-receiving` — สายรับ**ของใหม่** อัตโนมัติ (ตั้งราคาในใบเดียวกันอยู่แล้ว)` เพิ่ม:
```ts
 * - `ProductsService.create` (หน้าเพิ่มสินค้า) — ด่านราคาของตัวเอง (`CREATE_NO_SELLING_PRICE_MESSAGE`) ·
 *   มือถือมือสองเลือกสถานะจากรูป 6 มุมด้วย `resolveUsedPhoneCreateStatus` (กติกาเดียวกับ `po-receiving` · 2026-12-03) ·
 *   ไม่มีใบรับของ จึงไม่เรียก `bookIfPending`
```

- [ ] **Step 5: รันเทสต์ฟังก์ชันให้ผ่าน**

Run: `cd apps/api && npm test -- src/modules/products/product-enter-stock.util.spec.ts`
Expected: PASS

- [ ] **Step 6: เขียนเทสต์ฝั่ง `update()` (ล้ม)**

ใน `products.service.spec.ts` เพิ่ม import ต่อจากบรรทัด `import { ReceivingAcceptanceJournal } …`:
```ts
import {
  USED_PHONE_PHOTO_FIRST_MESSAGE,
  USED_PHONE_RECATEGORY_MESSAGE,
  USED_PHONE_SET_PHOTO_PENDING_MESSAGE,
} from './product-enter-stock.util';
```
แล้วใน describe `ProductsService.update — ด่านปลายทาง IN_STOCK (fix round 1)` แทรกก่อน `});` ปิดของ describe นี้ (ต่อจาก test `แก้ฟิลด์อื่นบนเครื่องที่ IN_STOCK อยู่แล้ว (ส่ง status เดิม) ไม่โดนด่านนี้` ซึ่งจบด้วย `expect(bookIfPending).not.toHaveBeenCalled(); // อยู่ในคลังอยู่แล้ว ไม่ได้ "เข้าคลัง"` และ `  });`):
```ts
  describe('มือถือมือสอง — ขึ้นขายผ่าน "ยืนยันรูปครบ" เท่านั้น (2026-12-03)', () => {
    it('รอถ่ายรูป → พร้อมขาย แม้มีราคาแล้ว → 400 ข้อความ ก ไม่เปิดธุรกรรม', async () => {
      setProduct({ category: 'PHONE_USED', status: 'PHOTO_PENDING', cashPrice: '12900' });
      await expect(service.update('p-1', { status: 'IN_STOCK' }, 'user-9')).rejects.toThrow(
        new BadRequestException(USED_PHONE_PHOTO_FIRST_MESSAGE),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each(['INSPECTION', 'DAMAGED', 'PO_RECEIVED'])(
      '%s → พร้อมขาย → 400 ข้อความ ข (ข้อความเรื่องรูปขึ้นก่อนเรื่องราคา)',
      async (status) => {
        setProduct({ category: 'PHONE_USED', status });
        await expect(service.update('p-1', { status: 'IN_STOCK' })).rejects.toThrow(
          new BadRequestException(USED_PHONE_SET_PHOTO_PENDING_MESSAGE),
        );
      },
    );

    it('มือถือใหม่ที่พร้อมขาย → เปลี่ยนหมวดเป็นมือสอง → 400 ข้อความ ค', async () => {
      setProduct({ category: 'PHONE_NEW', status: 'IN_STOCK', cashPrice: '15900' });
      await expect(service.update('p-1', { category: 'PHONE_USED' })).rejects.toThrow(
        new BadRequestException(USED_PHONE_RECATEGORY_MESSAGE),
      );
    });

    it('เปลี่ยนหมวดเป็นมือสองพร้อมตั้งรอถ่ายรูป → ผ่าน', async () => {
      setProduct({ category: 'PHONE_NEW', status: 'IN_STOCK', cashPrice: '15900' });
      await expect(
        service.update('p-1', { category: 'PHONE_USED', status: 'PHOTO_PENDING' }, 'user-9'),
      ).resolves.toBeDefined();
    });

    it('มือสอง → มือถือใหม่ + พร้อมขายในครั้งเดียว → 400 ข้อความ ก', async () => {
      setProduct({ category: 'PHONE_USED', status: 'PHOTO_PENDING', cashPrice: '12900' });
      await expect(
        service.update('p-1', { category: 'PHONE_NEW', status: 'IN_STOCK' }),
      ).rejects.toThrow(new BadRequestException(USED_PHONE_PHOTO_FIRST_MESSAGE));
    });

    it('มือสองที่พร้อมขายอยู่แล้ว แก้ชื่อ (ส่งสถานะเดิม) → ผ่าน', async () => {
      setProduct({ category: 'PHONE_USED', status: 'IN_STOCK', cashPrice: '12900' });
      await expect(
        service.update('p-1', { status: 'IN_STOCK', name: 'ชื่อใหม่' }, 'user-9'),
      ).resolves.toBeDefined();
    });
  });
```

- [ ] **Step 7: รันให้เห็นว่าล้ม**

Run: `cd apps/api && npm test -- src/modules/products/products.service.spec.ts`
Expected: FAIL — เคส "รอถ่ายรูป → พร้อมขาย แม้มีราคาแล้ว" resolve แทน reject และเคส `INSPECTION` ได้ข้อความเรื่องราคา (`ยังไม่ได้ตั้งราคาขาย…`)

- [ ] **Step 8: ต่อเข้า `update()`**

ใน `products.service.ts`:

(ก) import block จาก `./product-enter-stock.util` เพิ่ม `assertUsedPhoneStockEntry,` ต่อจาก `assertSellableOnEnterStock,`

(ข) แทน
```ts
      assertManualStatusChangeAllowed(existing.status, dto.status);
    }
```
ด้วย
```ts
      assertManualStatusChangeAllowed(existing.status, dto.status);
    }
    // มือสองขึ้นขายผ่าน "ยืนยันรูปครบ" เท่านั้น — ต้องก่อนด่านราคา ให้ข้อความเรื่องรูปขึ้นก่อน (2026-12-03)
    assertUsedPhoneStockEntry(existing, dto);
```

- [ ] **Step 9: รันเทสต์ products ทั้งชุดให้ผ่าน**

Run: `cd apps/api && npm test -- src/modules/products src/modules/quality-control src/modules/inventory`
Expected: PASS (เคสเดิม `it.each(['PHOTO_PENDING', 'INSPECTION', 'DAMAGED', 'PO_RECEIVED'])` ไม่มีหมวด จึงยังได้ข้อความราคาตามเดิม)

- [ ] **Step 10: ไม่ commit**

---

### Task 3: เว็บ — หน้า "เพิ่มสินค้า" ซ่อนช่องสถานะเมื่อเป็นมือสอง

**Files:**
- Create: `apps/web/src/pages/ProductCreatePage/utils/usedPhoneStatus.ts`
- Create: `apps/web/src/pages/ProductCreatePage/utils/usedPhoneStatus.test.ts`
- Modify: `apps/web/src/pages/ProductCreatePage/index.tsx` (import ~บรรทัด 49 · payload ~บรรทัด 304 · onSuccess ~บรรทัด 332 · ช่องสถานะ ~บรรทัด 571–590)
- Test: `apps/web/src/pages/ProductCreatePage/__tests__/ProductCreatePage.prices.test.tsx`

**Interfaces:**
- Consumes: API `POST /products` คืนแถวสินค้าที่มี `status` (Task 1)
- Produces: `isUsedPhone(category: string): boolean` · `createStatusPayload(category: string, status: string): { status?: string }` · `createdMessage(returnedStatus: string | undefined): string` · `USED_PHONE_STATUS_NOTE` · `CREATED_PHOTO_PENDING_MESSAGE` · `CREATED_MESSAGE`

- [ ] **Step 1: เขียนเทสต์ util (ล้ม)**

สร้าง `apps/web/src/pages/ProductCreatePage/utils/usedPhoneStatus.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import {
  CREATED_MESSAGE,
  CREATED_PHOTO_PENDING_MESSAGE,
  createdMessage,
  createStatusPayload,
  isUsedPhone,
} from './usedPhoneStatus';

describe('usedPhoneStatus — มือสองให้ระบบเลือกสถานะจากรูป 6 มุม (2026-12-03)', () => {
  it('isUsedPhone เฉพาะ PHONE_USED', () => {
    expect(isUsedPhone('PHONE_USED')).toBe(true);
    expect(isUsedPhone('PHONE_NEW')).toBe(false);
    expect(isUsedPhone('TABLET')).toBe(false);
  });

  it('มือสองไม่ส่งสถานะ · หมวดอื่นส่งค่าที่เลือก', () => {
    expect(createStatusPayload('PHONE_USED', 'IN_STOCK')).toEqual({});
    expect(createStatusPayload('PHONE_NEW', 'IN_STOCK')).toEqual({ status: 'IN_STOCK' });
    expect(createStatusPayload('TABLET', 'INSPECTION')).toEqual({ status: 'INSPECTION' });
    expect(createStatusPayload('ACCESSORY', 'IN_STOCK')).toEqual({ status: 'IN_STOCK' });
  });

  it('ข้อความหลังบันทึกตามสถานะที่ระบบตอบกลับ', () => {
    expect(createdMessage('PHOTO_PENDING')).toBe(CREATED_PHOTO_PENDING_MESSAGE);
    expect(createdMessage('IN_STOCK')).toBe(CREATED_MESSAGE);
    expect(createdMessage(undefined)).toBe(CREATED_MESSAGE);
    expect(CREATED_MESSAGE).toBe('เพิ่มสินค้าสำเร็จ');
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

Run: `cd apps/web && npx vitest run src/pages/ProductCreatePage/utils/usedPhoneStatus.test.ts`
Expected: FAIL — `Failed to resolve import "./usedPhoneStatus"`

- [ ] **Step 3: เขียน util**

สร้าง `apps/web/src/pages/ProductCreatePage/utils/usedPhoneStatus.ts`:
```ts
/**
 * มือถือมือสองจากหน้าเพิ่มสินค้า — ระบบหลังบ้านเลือกสถานะเอง กติกาเดียวกับรับสินค้าจากใบสั่งซื้อ
 * (คำตัดสินเจ้าของ 2026-12-03): ครบ 6 มุม = พร้อมขาย · ไม่ครบ = รอถ่ายรูป
 * ตัวบังคับจริงคือ `resolveUsedPhoneCreateStatus` ฝั่ง API — ไฟล์นี้แค่ไม่ส่งสถานะ และบอกผลให้พนักงานรู้
 */
export const USED_PHONE_STATUS_NOTE =
  'มือถือมือสอง: ถ่ายรูปครบ 6 มุมแล้วจะขึ้นขายทันที ถ้ายังไม่ครบ เครื่องจะเข้าหน้า "รอถ่ายรูป" ถ่ายต่อได้ที่แท็บ "รูปถ่าย" ของหน้าสินค้า';
export const CREATED_MESSAGE = 'เพิ่มสินค้าสำเร็จ';
export const CREATED_PHOTO_PENDING_MESSAGE =
  'เพิ่มสินค้าแล้ว — รูปยังไม่ครบ 6 มุม เครื่องอยู่ในหน้า "รอถ่ายรูป"';

export const isUsedPhone = (category: string): boolean => category === 'PHONE_USED';

/** มือสอง = ไม่ส่งสถานะ ให้ระบบเลือกจากรูป · หมวดอื่นส่งค่าที่เลือกในฟอร์ม */
export function createStatusPayload(category: string, status: string): { status?: string } {
  return isUsedPhone(category) ? {} : { status };
}

/** toast หลังบันทึก — อ่านจากสถานะที่ API ตอบกลับ ไม่เดาจากฟอร์ม */
export function createdMessage(returnedStatus: string | undefined): string {
  return returnedStatus === 'PHOTO_PENDING' ? CREATED_PHOTO_PENDING_MESSAGE : CREATED_MESSAGE;
}
```

- [ ] **Step 4: รันเทสต์ util ให้ผ่าน**

Run: `cd apps/web && npx vitest run src/pages/ProductCreatePage/utils/usedPhoneStatus.test.ts`
Expected: PASS

- [ ] **Step 5: เขียนเทสต์หน้า (ล้ม)**

ใน `ProductCreatePage.prices.test.tsx` เพิ่ม import ต่อจาก `import ProductCreatePage from '../index';`:
```ts
import { CREATED_PHOTO_PENDING_MESSAGE, USED_PHONE_STATUS_NOTE } from '../utils/usedPhoneStatus';
```
แล้วต่อท้ายไฟล์:
```tsx
describe('ProductCreatePage — มือสอง: ระบบเลือกสถานะจากรูป 6 มุม (2026-12-03)', () => {
  const save = async (user: UserEvent) => {
    const btn = screen.getByRole('button', { name: 'บันทึกสินค้า' });
    await waitFor(() => expect(btn).toBeEnabled());
    await user.click(btn);
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    return vi.mocked(api.post).mock.calls[0][1] as Record<string, unknown>;
  };

  it('เลือกมือสอง → ไม่มีช่องสถานะ มีข้อความอธิบาย · บันทึกแล้วไม่ส่งสถานะ', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'มือถือมือสอง' }));
    expect(screen.queryByLabelText('สถานะ *')).not.toBeInTheDocument();
    expect(screen.getByText(USED_PHONE_STATUS_NOTE)).toBeInTheDocument();
    await fillIphone15(user);
    const payload = await save(user);
    expect(payload).toMatchObject({ category: 'PHONE_USED' });
    expect(payload).not.toHaveProperty('status');
  });

  it('ระบบตอบว่าเครื่องเข้าหน้า "รอถ่ายรูป" → แจ้งพนักงาน', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 'product-1', status: 'PHOTO_PENDING' } });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'มือถือมือสอง' }));
    await fillIphone15(user);
    await save(user);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(CREATED_PHOTO_PENDING_MESSAGE));
  });

  it('มือถือใหม่ยังมีช่องสถานะ และส่งค่าที่เลือก', async () => {
    const user = userEvent.setup();
    renderPage();
    await fillIphone15(user);
    expect(screen.getByLabelText('สถานะ *')).toBeInTheDocument();
    const payload = await save(user);
    expect(payload).toMatchObject({ category: 'PHONE_NEW', status: 'IN_STOCK' });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('เพิ่มสินค้าสำเร็จ'));
  });
});
```

- [ ] **Step 6: รันให้เห็นว่าล้ม**

Run: `cd apps/web && npx vitest run src/pages/ProductCreatePage/__tests__/ProductCreatePage.prices.test.tsx`
Expected: FAIL — เคสแรกยังเจอช่อง `สถานะ *` และ payload มี `status: 'IN_STOCK'`

- [ ] **Step 7: แก้หน้า**

ใน `apps/web/src/pages/ProductCreatePage/index.tsx`:

(ก) ต่อจาก `import { buildAutoProductName } from './utils/autoProductName';` เพิ่ม:
```ts
import {
  createdMessage,
  createStatusPayload,
  isUsedPhone,
  USED_PHONE_STATUS_NOTE,
} from './utils/usedPhoneStatus';
```

(ข) ใน payload แทน
```ts
        status: form.status,
```
ด้วย
```ts
        ...createStatusPayload(form.category, form.status),
```

(ค) ใน `onSuccess` แทน
```ts
      toast.success('เพิ่มสินค้าสำเร็จ');
```
ด้วย
```ts
      toast.success(createdMessage(res.data?.status));
```

(ง) ใน children ของ `<BranchSupplierCard …>` แทนทั้งบล็อก
```tsx
              <div>
                <label
                  htmlFor={`${fieldId}-status`}
                  className="mb-3 block text-sm font-medium leading-snug text-foreground"
                >
                  สถานะ *
                </label>
                <NativeSelect
                  id={`${fieldId}-status`}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className={inputCls}
                >
                  {statusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
```
ด้วย
```tsx
              {isUsedPhone(form.category) ? (
                <p className="rounded-lg border border-border bg-muted px-3 py-2 text-sm leading-snug text-muted-foreground">
                  {USED_PHONE_STATUS_NOTE}
                </p>
              ) : (
                <div>
                  <label
                    htmlFor={`${fieldId}-status`}
                    className="mb-3 block text-sm font-medium leading-snug text-foreground"
                  >
                    สถานะ *
                  </label>
                  <NativeSelect
                    id={`${fieldId}-status`}
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className={inputCls}
                  >
                    {statusOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}
```

- [ ] **Step 8: รันเทสต์หน้าเพิ่มสินค้าทั้งโฟลเดอร์ให้ผ่าน**

Run: `cd apps/web && npx vitest run src/pages/ProductCreatePage`
Expected: PASS (เทสต์ประกันร้านเดิมที่บันทึกมือสองยังผ่าน — ตรวจแค่ช่องประกัน ไม่ตรวจสถานะ)

- [ ] **Step 9: ไม่ commit**

---

### Task 4: เว็บ — หน้าแก้ไขสินค้าไม่โชว์ "พร้อมขาย" ให้มือสองที่ยังไม่พร้อมขาย

**Files:**
- Create: `apps/web/src/pages/ProductDetailPage/utils/editStatusOptions.ts`
- Create: `apps/web/src/pages/ProductDetailPage/utils/editStatusOptions.test.ts`
- Modify: `apps/web/src/pages/ProductDetailPage/components/EditProductModal.tsx` (บรรทัด 8 · 31–54 · 128–145)

**Interfaces:**
- Produces: `SYSTEM_MANAGED_STATUSES: Set<string>` · `DENIED_TARGETS_BY_STATUS: Record<string, { targets: Set<string>; hint: string }>` · `USED_PHONE_STOCK_HINT: string` · `usedPhoneStockLocked(category: string, currentStatus: string): boolean` · `editStatusOptions(currentStatus: string, category: string): { value: string; label: string }[]`

- [ ] **Step 1: เขียนเทสต์ util (ล้ม)**

สร้าง `apps/web/src/pages/ProductDetailPage/utils/editStatusOptions.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { editStatusOptions, usedPhoneStockLocked } from './editStatusOptions';

const values = (current: string, category: string) =>
  editStatusOptions(current, category).map((o) => o.value);

describe('editStatusOptions — ตัวเลือกสถานะของหน้าแก้ไขสินค้า', () => {
  it('มือสองที่รอถ่ายรูป: ไม่มี "พร้อมขาย" (ต้องผ่านยืนยันรูปครบ) แต่ยังเลือกสถานะอื่นได้', () => {
    const v = values('PHOTO_PENDING', 'PHONE_USED');
    expect(v).not.toContain('IN_STOCK');
    expect(v).toContain('PHOTO_PENDING');
    expect(v).toContain('INSPECTION');
  });

  it('มือสองที่พร้อมขายอยู่แล้ว: "พร้อมขาย" คือค่าปัจจุบัน ยังอยู่', () => {
    expect(values('IN_STOCK', 'PHONE_USED')).toContain('IN_STOCK');
  });

  it('มือถือใหม่ไม่เปลี่ยน: เลือก "พร้อมขาย" ได้', () => {
    expect(values('PHOTO_PENDING', 'PHONE_NEW')).toContain('IN_STOCK');
  });

  it('ซ่อมแล้ว (REFURBISHED) ยังไม่มี "พร้อมขาย" ตามกติกาเดิม (ใช้ปุ่มนำเข้าคลังพร้อมขาย)', () => {
    expect(values('REFURBISHED', 'PHONE_NEW')).not.toContain('IN_STOCK');
  });

  it('สถานะที่ระบบจัดการไม่โผล่ เว้นแต่เป็นค่าปัจจุบัน', () => {
    expect(values('PHOTO_PENDING', 'PHONE_USED')).not.toContain('SOLD_CASH');
    expect(values('SOLD_CASH', 'PHONE_USED')).toContain('SOLD_CASH');
  });

  it('usedPhoneStockLocked เฉพาะมือสองที่ยังไม่พร้อมขาย', () => {
    expect(usedPhoneStockLocked('PHONE_USED', 'PHOTO_PENDING')).toBe(true);
    expect(usedPhoneStockLocked('PHONE_USED', 'IN_STOCK')).toBe(false);
    expect(usedPhoneStockLocked('PHONE_NEW', 'PHOTO_PENDING')).toBe(false);
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

Run: `cd apps/web && npx vitest run src/pages/ProductDetailPage/utils/editStatusOptions.test.ts`
Expected: FAIL — `Failed to resolve import "./editStatusOptions"`

- [ ] **Step 3: เขียน util (ย้ายค่าคงที่เดิมมาจาก modal)**

สร้าง `apps/web/src/pages/ProductDetailPage/utils/editStatusOptions.ts`:
```ts
import { productStatusMap } from '@/lib/status-badges';

/**
 * สถานะที่ระบบตั้งผ่าน flow ขาย/จอง/ยึดเครื่อง — แก้มือจากหน้านี้ไม่ได้
 * ต้องตรงกับ SYSTEM_MANAGED_STATUSES ฝั่ง API (products/product-status.util.ts)
 * ซึ่งเป็นตัวบังคับจริง — ฝั่งนี้แค่ไม่โชว์ตัวเลือกที่ยังไงก็โดนปฏิเสธ
 */
export const SYSTEM_MANAGED_STATUSES = new Set([
  'RESERVED',
  'SOLD_CASH',
  'SOLD_INSTALLMENT',
  'SOLD_RESELL',
  'REPOSSESSED',
]);

/**
 * Phase 5 Task 3 — คู่ transition ที่มีปุ่มเฉพาะของมันแล้ว ห้ามแก้ตรงจากฟอร์มนี้
 * ต้องตรงกับ `MANUAL_TRANSITION_DENY` ฝั่ง API (products/product-status.util.ts)
 * ซึ่งเป็นตัวบังคับจริง — ฝั่งนี้แค่ไม่โชว์ตัวเลือกที่ยังไงก็โดนปฏิเสธ
 */
export const DENIED_TARGETS_BY_STATUS: Record<string, { targets: Set<string>; hint: string }> = {
  REFURBISHED: {
    targets: new Set(['IN_STOCK']),
    hint: 'เครื่องมือสองที่รับคืน ต้องใช้ปุ่ม "นำเข้าคลังพร้อมขาย" ด้านบน — จะได้ตรวจว่ามีราคาขายแล้วและบันทึกว่าใครยืนยัน',
  },
};

export const USED_PHONE_STOCK_HINT =
  'มือถือมือสองขึ้นขายได้เมื่อถ่ายรูปครบ 6 มุม — ถ่ายที่แท็บ "รูปถ่าย" แล้วกด "ยืนยันรูปครบ"';

/**
 * มือสองที่ยังไม่พร้อมขาย เลือก "พร้อมขาย" จากฟอร์มนี้ไม่ได้ (2026-12-03)
 * ตัวบังคับจริงคือ `assertUsedPhoneStockEntry` ฝั่ง API (products/product-enter-stock.util.ts)
 * อ่านหมวดจากฟอร์ม — เปลี่ยนหมวดมือสองเป็นมือถือใหม่ในฟอร์มเดียวกัน ตัวเลือกจะกลับมา และ API ตอบข้อความเอง
 */
export const usedPhoneStockLocked = (category: string, currentStatus: string): boolean =>
  category === 'PHONE_USED' && currentStatus !== 'IN_STOCK';

/** ตัวเลือกสถานะของฟอร์มแก้ไข — ค่าปัจจุบันอยู่ในรายการเสมอ */
export function editStatusOptions(
  currentStatus: string,
  category: string,
): { value: string; label: string }[] {
  const denied = DENIED_TARGETS_BY_STATUS[currentStatus]?.targets;
  const usedLocked = usedPhoneStockLocked(category, currentStatus);
  return Object.entries(productStatusMap)
    .filter(
      ([val]) =>
        val === currentStatus ||
        (!SYSTEM_MANAGED_STATUSES.has(val) &&
          !denied?.has(val) &&
          !(usedLocked && val === 'IN_STOCK')),
    )
    .map(([value, s]) => ({ value, label: s.label }));
}
```

- [ ] **Step 4: รันเทสต์ util ให้ผ่าน**

Run: `cd apps/web && npx vitest run src/pages/ProductDetailPage/utils/editStatusOptions.test.ts`
Expected: PASS

- [ ] **Step 5: ให้ modal ใช้ util**

ใน `apps/web/src/pages/ProductDetailPage/components/EditProductModal.tsx`:

(ก) แทน
```ts
import { productStatusMap } from '@/lib/status-badges';
```
ด้วย
```ts
import {
  DENIED_TARGETS_BY_STATUS,
  editStatusOptions,
  SYSTEM_MANAGED_STATUSES,
  USED_PHONE_STOCK_HINT,
  usedPhoneStockLocked,
} from '../utils/editStatusOptions';
```

(ข) ลบบล็อกค่าคงที่เดิมทั้งสอง (ตั้งแต่ `/**\n * สถานะที่ระบบตั้งผ่าน flow ขาย/จอง/ยึดเครื่อง — แก้มือจากหน้านี้ไม่ได้` จนถึง `};` ปิดของ `DENIED_TARGETS_BY_STATUS` ก่อน `export default function EditProductModal(`)

(ค) แทน
```tsx
              {Object.entries(productStatusMap)
                .filter(
                  ([val]) =>
                    val === currentStatus ||
                    (!SYSTEM_MANAGED_STATUSES.has(val) && !deniedRule?.targets.has(val)),
                )
                .map(([val, s]) => (
                  <option key={val} value={val}>{s.label}</option>
                ))}
```
ด้วย
```tsx
              {editStatusOptions(currentStatus, editForm.category).map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
```

(ง) แทน
```tsx
            {!statusLocked && deniedRule && (
              <p className="mt-1 text-xs text-muted-foreground leading-snug">{deniedRule.hint}</p>
            )}
```
ด้วย
```tsx
            {!statusLocked && deniedRule && (
              <p className="mt-1 text-xs text-muted-foreground leading-snug">{deniedRule.hint}</p>
            )}
            {!statusLocked && !deniedRule && usedPhoneStockLocked(editForm.category, currentStatus) && (
              <p className="mt-1 text-xs text-muted-foreground leading-snug">{USED_PHONE_STOCK_HINT}</p>
            )}
```

- [ ] **Step 6: ตรวจชนิดฝั่งเว็บ + รันเทสต์หน้าสินค้า**

Run: `cd apps/web && npx tsc --noEmit && npx vitest run src/pages/ProductDetailPage`
Expected: ไม่มี error · PASS

- [ ] **Step 7: ไม่ commit**

---

### Task 5: เว็บ — หน้า "รอถ่ายรูป" รู้จักที่มา "เพิ่มเอง"

**Files:**
- Modify: `apps/web/src/pages/QcCenterPage/qcLabels.ts` (บรรทัด 8 และ 19–24)
- Modify: `apps/web/src/pages/QcCenterPage/index.tsx` (บรรทัด 135)
- Test: `apps/web/src/pages/QcCenterPage/qcLabels.test.ts`

**Interfaces:**
- Consumes: API คิว `qc-pending` ส่ง `source: 'OTHER'` ให้เครื่องที่ไม่มีใบสั่งซื้อ/รับซื้อ/ยึดคืน (มีอยู่แล้ว ไม่แก้)

- [ ] **Step 1: เขียนเทสต์ (ล้ม)**

ใน `qcLabels.test.ts` แก้ import เป็น:
```ts
import {
  canRejectFromQueue,
  filterByPoNumber,
  filterBySource,
  headerCheckState,
  primaryActionLabel,
  SOURCE_FILTER_OPTIONS,
  sourceLabels,
} from './qcLabels';
```
แล้วต่อท้ายไฟล์:
```ts
describe('ที่มา "เพิ่มเอง" — เครื่องจากหน้าเพิ่มสินค้า (2026-12-03)', () => {
  it('ป้าย OTHER = เพิ่มเอง และกรองได้', () => {
    expect(sourceLabels.OTHER).toBe('เพิ่มเอง');
    expect(SOURCE_FILTER_OPTIONS).toContainEqual({ value: 'OTHER', label: 'เพิ่มเอง' });
    const rows = [mk({ id: 'po' }), mk({ id: 'own', source: 'OTHER' })];
    expect(filterBySource(rows, 'OTHER').map((r) => r.id)).toEqual(['own']);
  });

  it('เครื่องที่เพิ่มเอง "ไม่รับเข้าคลัง" ได้', () => {
    expect(canRejectFromQueue(mk({ source: 'OTHER' }))).toBe(true);
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

Run: `cd apps/web && npx vitest run src/pages/QcCenterPage/qcLabels.test.ts`
Expected: FAIL — `expected 'อื่น ๆ' to be 'เพิ่มเอง'`

- [ ] **Step 3: แก้ป้าย + ตัวเลือกกรอง + คำอธิบาย**

ใน `qcLabels.ts`:
- แทน `  OTHER: 'อื่น ๆ',` (ใน `sourceLabels`) ด้วย `  OTHER: 'เพิ่มเอง',`
- ใน `SOURCE_FILTER_OPTIONS` ต่อจาก `  { value: 'REPOSSESSION', label: sourceLabels.REPOSSESSION },` เพิ่ม
```ts
  { value: 'OTHER', label: sourceLabels.OTHER },
```

ใน `index.tsx` แทน
```tsx
        help="รวมมือถือมือสองจากใบสั่งซื้อ รับซื้อ และยึดคืน ส่วนมือถือใหม่และอุปกรณ์เสริมพร้อมขายตั้งแต่รับเข้าคลัง ไม่ต้องผ่านคิวนี้"
```
ด้วย
```tsx
        help='รวมมือถือมือสองจากใบสั่งซื้อ รับซื้อ ยึดคืน และหน้า "เพิ่มสินค้า" ที่ถ่ายรูปยังไม่ครบ 6 มุม ส่วนมือถือใหม่และอุปกรณ์เสริมพร้อมขายตั้งแต่รับเข้าคลัง ไม่ต้องผ่านคิวนี้'
```

- [ ] **Step 4: รันเทสต์ให้ผ่าน**

Run: `cd apps/web && npx vitest run src/pages/QcCenterPage`
Expected: PASS

- [ ] **Step 5: ไม่ commit**

---

### Task 6: เอกสารกติกา + ตรวจทั้งระบบ

**Files:**
- Modify: `.claude/rules/database.md` (หัวข้อ "`product-enter-stock.util.ts` — ประตูเข้า `IN_STOCK` ทั้งหมด" + state diagram)

- [ ] **Step 1: แก้ตารางประตู**

แทนแถว
```
| `ProductsService.update` — PATCH เปลี่ยนสถานะด้วยมือ | บังคับ **มีราคา** (`assertSellableOnEnterStock`) | `PATCH` |
```
ด้วย
```
| `ProductsService.update` — PATCH เปลี่ยนสถานะด้วยมือ | บังคับ **มีราคา** (`assertSellableOnEnterStock`) · **มือถือมือสองห้าม** (`assertUsedPhoneStockEntry` — ต้องผ่าน "ยืนยันรูปครบ" · 2026-12-03) | `PATCH` |
```

- [ ] **Step 2: เพิ่มย่อหน้าหน้าเพิ่มสินค้า**

ต่อจากย่อหน้าที่ขึ้นต้น `**สามประตูนี้ + stock adjustment `FOUND`` (ก่อนย่อหน้า "ทุกประตูเขียน AuditLog รูปเดียวกัน") เพิ่ม:
```
**หน้าเพิ่มสินค้า (`ProductsService.create`) — มือถือมือสอง (คำตัดสินเจ้าของ 2026-12-03):** กติกาเดียวกับ `po-receiving` —
`resolveUsedPhoneCreateStatus`: รูปครบ 6 มุม = `IN_STOCK` (ด่านราคาเดิมของ create) · ไม่ครบ = `PHOTO_PENDING` (แถว `ProductPhoto` เก็บมุมที่ถ่ายแล้ว
`isCompleted = false` → เข้าคิว "รอถ่ายรูป" ที่มา "เพิ่มเอง") · สถานะที่ส่งมาไม่ตรงกติกา = 400 ไม่เปลี่ยนให้เงียบ ๆ · หน้าเว็บไม่ส่งสถานะของมือสอง ·
ไม่มีใบรับของ ⇒ "ยืนยันรูปครบ" ไม่ลงบัญชี (`bookIfPending` คืน `null`) · ต่างจาก `po-receiving` เรื่องเดียว: ไม่มีราคา = 400 (หน้าบังคับกรอกราคาอยู่แล้ว)
ไม่ใช่ส่งเข้าคิว · แท็บเล็ตไม่มีหมวดมือสองแยก จึงใช้เฉพาะ `PHONE_USED`
```

- [ ] **Step 3: เพิ่มเส้นใน state diagram**

ต่อจากบรรทัด
```
                           มือสองไม่ครบ ──▶ PHOTO_PENDING ──(ถ่ายครบ + มีราคา — completePhotos)──▶ IN_STOCK
```
เพิ่ม
```
เพิ่มสินค้าเอง (มือสอง):   ครบ 6 มุม + ราคา ──▶ IN_STOCK · ไม่ครบ ──▶ PHOTO_PENDING ──(ยืนยันรูปครบ)──▶ IN_STOCK
                           (PATCH เป็นพร้อมขายไม่ได้ — assertUsedPhoneStockEntry)
```

- [ ] **Step 4: ตรวจชนิดทั้งสองแอป**

Run (จาก root ของ worktree):
```bash
NODE_OPTIONS=--max-old-space-size=6144 ./tools/check-types.sh all
```
Expected: `API: OK` และ `Web: OK`

- [ ] **Step 5: รันเทสต์ที่เกี่ยวข้องทั้งหมด**

Run:
```bash
cd apps/api && npm test -- src/modules/products src/modules/quality-control src/modules/inventory src/modules/purchase-orders
cd ../web && npx vitest run src/pages/ProductCreatePage src/pages/ProductDetailPage src/pages/QcCenterPage src/components/product
```
Expected: PASS · (เทสต์ jest ที่ต้องต่อ Postgres แดงได้ถ้าไม่มีฐานข้อมูล — ตรวจว่าแดงด้วย `Can't reach database server` เท่านั้น ไม่ใช่ข้อความจากงานนี้)

หมายเหตุ: `products/services/__tests__/product-photo-evidence.integration.spec.ts` (vitest + ฐานข้อมูลทดสอบ) สร้างมือสองด้วยรูป 2 มุม → ตอนนี้ได้ `PHOTO_PENDING` · เคสนั้นตรวจแค่รูป จึงควรยังผ่าน — รันถ้ามีฐานข้อมูลทดสอบ ไม่มีก็บันทึกไว้ในรายงานว่ายังไม่ได้รัน

- [ ] **Step 6: สรุปให้เจ้าของ — ไม่ commit**

รายงานเป็นภาษาไทย: ไฟล์ที่แก้ · ผลเทสต์จริง (ผ่าน/แดงพร้อมข้อความ) · สิ่งที่ยังไม่ได้รัน · ถามว่าจะให้ commit / เปิด PR หรือไม่
