import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CASH_LABEL, FINANCE_LABEL, INSTALLMENT_LABEL } from '../../utils/product-price-sync.util';

/**
 * ด่านเดียวของคำถาม "เครื่องนี้เข้า IN_STOCK ได้หรือยัง" + รูป AuditLog ของการเข้าคลัง
 *
 * `IN_STOCK` = "ขายที่ POS ได้ทันที" (`sale-writer.service.ts` รับเฉพาะสถานะนี้) ⇒ ทุก
 * ประตูที่พาเครื่องเข้าสถานะนี้ต้องผ่านกติกาชุดเดียวกัน ไม่งั้นประตูที่หลวมที่สุดคือกติกาจริง
 *
 * ผู้ใช้ helper นี้ = **ประตูที่คนกดเพื่อพาเครื่องเข้าคลัง** (ณ 2026-08-22):
 * 1. `ProductsService.returnToStock` — ปุ่ม "นำเข้าคลังพร้อมขาย" (บังคับ **ยืนยันราคา**)
 * 2. `ProductsService.update`        — PATCH เปลี่ยนสถานะด้วยมือ (บังคับ **มีราคา** · **มือถือมือสองห้าม** —
 *    `assertUsedPhoneStockEntry` ต้องผ่าน "ยืนยันรูปครบ" · 2026-12-03)
 * 3. `ProductPhotosService.completePhotos` — ยืนยันรูป 6 มุม `PHOTO_PENDING → IN_STOCK`
 *    (soft gate: ไม่มีราคา = ไม่เลื่อนสถานะ ไม่ใช่ปฏิเสธงานทั้งใบ — ดู Minor 4 รอบ 3)
 *
 * การนำเข้า Tooltify จาก snapshot ใช้ `hasSellingPrice` กับ Product และแถวราคาที่อ่านซ้ำ
 * ใน transaction ก่อนเปลี่ยนสินค้าใหม่จาก `QC_PENDING` เป็น `IN_STOCK`
 *
 * ประตูที่ **ไม่** ผ่านด่านราคา/ยืนยันราคาของ helper นี้โดยตั้งใจ (ครบทุกจุดที่เขียน `status: 'IN_STOCK'`
 * นอกเหนือจาก 3 ข้อบน — ตรวจซ้ำ 2026-08-22, fix round 4 Minor 3):
 * - `po-receiving` — สายรับ**ของใหม่** อัตโนมัติ (ตั้งราคาในใบเดียวกันอยู่แล้ว)
 * - `ProductsService.create` (หน้าเพิ่มสินค้า) — ด่านราคาของตัวเอง (`CREATE_NO_SELLING_PRICE_MESSAGE`) ·
 *   มือถือมือสองเลือกสถานะจากรูป 6 มุมด้วย `resolveUsedPhoneCreateStatus` (กติกาเดียวกับ `po-receiving` · 2026-12-03) ·
 *   ไม่มีใบรับของ จึงไม่เรียก `bookIfPending`
 * - `stock-adjustments` reason `FOUND` — มี allow-list ของตัวเอง (กู้ของหาย/ของเสีย
 *   เท่านั้น) + 4-eyes + แถว `StockAdjustment` เป็นหลักฐาน
 * - เส้นทาง **ยกเลิก** (`contract-cancellation.service.ts`,
 *   `contract-exchange-cancel.service.ts`) — เครื่องกลับมาพร้อมราคาของตัวเองและมี audit
 *   ของ flow นั้นเอง (เปิดไว้ถูกแล้ว ไม่ใช่ carry)
 * - **ปลดจอง** `RESERVED → IN_STOCK` (`stock-reservation.service.ts` `unreserve`,
 *   `contract-lifecycle.service.ts` ตอนยกเลิกสัญญาที่ยังจองอยู่) — benign โดยโครงสร้าง:
 *   เครื่องต้องเป็น `IN_STOCK` (มีราคาแล้ว) มาก่อนจึงจะถูกจองได้ การปลดจองคือคืนสภาพเดิม
 *   ไม่ใช่การพาเครื่องใหม่เข้าคลัง
 * - **ยกเลิกใบขาย** (`sale-void.service.ts`) · **ปลดของแถม** (`contract-bundle.util.ts`) — คืนสภาพ
 *   เครื่องที่เคยเป็น `IN_STOCK` ก่อนขาย/จัดชุด (เหตุผลเดียวกับปลดจอง)
 * - **ปลดล็อกใบจอง** `RESERVED → IN_STOCK` (`bookings.service.ts` `unlockBookedDevice` — ยกเลิก/หมดอายุ;
 *   เครื่องมีราคาอยู่ก่อนถูกล็อก เหตุผลเดียวกับปลดจอง)
 * - **CLI สร้างข้อมูลทดสอบ** (`cli/seed-test-contracts.cli.ts`, `cli/test-pack/_drive.ts`,
 *   `cli/test-pack/device-swap.seed.ts`) — สร้างเครื่องทดสอบตรง ไม่มีใบรับของ
 *
 * **ลงบัญชีรับสินค้า (คำตอบฝ่ายบัญชี 2026-09-30 ข้อ 8):** ประตู 1–3 ข้างบน + stock adjustment `FOUND`
 * เรียก `ReceivingAcceptanceJournal.bookIfPending` ใน tx เดียวกับการเปลี่ยนสถานะ — เครื่องจากใบสั่งซื้อ
 * ที่ยังไม่ลงบัญชี (รอถ่ายรูปตอนรับของ) ลงตอนนี้. ประตูที่เหลือในรายการยกเว้นเป็นการคืนสภาพเครื่องที่เคย
 * `IN_STOCK` (ผ่านประตูและลงบัญชีมาแล้ว) หรือไม่มีใบรับของ จึงไม่ต้องเรียก. ประตูใหม่ที่พาเครื่องจาก
 * สถานะก่อนเข้าคลังมา `IN_STOCK` ต้องเรียกด้วย (`.claude/rules/accounting.md` "รับสินค้าเข้าจากใบสั่งซื้อ")
 */

export const ENTER_STOCK_AUDIT_ACTION = 'PRODUCT_RETURNED_TO_STOCK';

/** ช่องทางที่พาเครื่องเข้าคลัง — ลงใน AuditLog เพื่อแยกแยะตอนตรวจย้อนหลัง */
export type EnterStockVia = 'BUTTON' | 'PATCH' | 'PHOTO_COMPLETE';

/**
 * แถว `ProductPrice` เท่าที่ด่านนี้ต้องรู้ — `label`/`isDefault` **บังคับ**: `hasSellingPrice`
 * ต้องแยกแถว "ราคาผ่อนไฟแนนซ์" (สำเนาราคาขาย GFIN) ออก ผู้เรียกที่ `select` แถวราคาเอง
 * ต้องดึงสองฟิลด์นี้มาด้วย ไม่งั้นไม่ผ่าน type check (fail closed)
 */
export interface EnterStockPriceRow {
  label: string;
  amount: Prisma.Decimal | string | number;
  isDefault: boolean;
  deletedAt?: Date | null;
}

export interface EnterStockProduct {
  cashPrice?: Prisma.Decimal | string | number | null;
  installmentPrice?: Prisma.Decimal | string | number | null;
  financePrice?: Prisma.Decimal | string | number | null;
  prices?: EnterStockPriceRow[];
}

/** ค่าที่ "เป็นราคาจริง" — null/ว่าง/0/ติดลบ ถือว่ายังไม่ได้ตั้งราคา */
export function isPositiveAmount(
  v: Prisma.Decimal | string | number | null | undefined,
): boolean {
  if (v === null || v === undefined || v === '') return false;
  return new Prisma.Decimal(v.toString()).gt(0);
}

/** number จาก DTO → Decimal เมื่อเป็นค่าบวกจริงเท่านั้น (ไม่งั้น null) */
export function positiveDecimalOrNull(v: number | null | undefined): Prisma.Decimal | null {
  return isPositiveAmount(v) ? new Prisma.Decimal(v as number) : null;
}

/**
 * แถวที่ยังมีผลจริง (ไม่ถูก soft-delete)
 *
 * **เหตุผลอัปเดต (final review M-3):** `productInclude.prices` กรอง `deletedAt: null`
 * ให้แล้วตั้งแต่ fix round 4 (Important 2 ก — กรองที่ต้นทางแทนไล่กรองรายผู้อ่าน) ⇒
 * ผู้เรียกทาง `ProductsService` ไม่ต้องพึ่งชั้นนี้อีก. ที่ยังต้องมีเพราะ **ผู้เรียกที่
 * `select` ชุดของตัวเอง**: `ProductPhotosService.completePhotos`
 * (`prices: { select: { amount, deletedAt } }` — ไม่มี `where`) ⇒ แถวที่ถูกลบยังไหลเข้ามา
 * ที่นี่ได้จริง. defense-in-depth ของประตูอื่นด้วย — อย่าลบทิ้งเพราะ "ต้นทางกรองแล้ว"
 */
function liveRows(product: EnterStockProduct): EnterStockPriceRow[] {
  return (product.prices ?? []).filter((r) => !r.deletedAt);
}

/**
 * เครื่องนี้มีราคาขายแล้วหรือยัง
 *
 * ต่างจาก `evaluateReadiness` (product-readiness.util.ts) ที่ถามว่า "พร้อม**ขึ้นเว็บ**ไหม"
 * — อันนั้นบังคับ cashPrice, gallery, แบรนด์ Apple, isOnlineVisible. ที่นี่ถามแค่ว่า
 * "ขายหน้าร้านได้ไหม" ⇒ ราคาเงินสด **หรือ** ราคาผ่อนก็พอ และยอมรับ `prices[]` เป็น
 * fallback สำหรับเครื่องเก่าที่ตั้งราคาไว้ก่อนยุคคอลัมน์ (B0 write-through)
 */
export function hasSellingPrice(product: EnterStockProduct): boolean {
  if (isPositiveAmount(product.cashPrice) || isPositiveAmount(product.installmentPrice)) {
    return true;
  }
  // แถว "ราคาผ่อนไฟแนนซ์" ที่ไม่ใช่ค่าเริ่มต้นคือสำเนาราคาขาย GFIN — ไม่ใช่ราคาที่ POS ขายได้
  return liveRows(product).some(
    (r) => !(r.label === FINANCE_LABEL && !r.isDefault) && isPositiveAmount(r.amount),
  );
}

export const NO_PRICE_MESSAGE =
  'ยังไม่ได้ตั้งราคาขายของเครื่องนี้ — ตั้งราคาขาย (เงินสด/ผ่อน) ก่อนจึงจะนำเข้าคลังพร้อมขายได้ ' +
  '(เครื่องที่อยู่ในคลังต้องขายที่ POS ได้ทันที)';

/**
 * หน้าเพิ่มสินค้า (`POST /products`) สร้างเครื่องเป็น IN_STOCK แต่ไม่มีราคาเงินสด/ผ่อน BESTCHOICE (เช่นกรอกแต่ราคาขาย GFIN)
 * — ชี้ช่องในฟอร์มเดียวกัน (ข้อความเดียวกับ toast ของหน้าเพิ่มสินค้า)
 */
export const CREATE_NO_SELLING_PRICE_MESSAGE =
  'กรุณากรอกราคาเงินสดหรือราคาผ่อน BESTCHOICE อย่างน้อย 1 ราคา — เครื่องที่เข้าคลังต้องขายที่ POS ได้ทันที ' +
  '(ราคาขาย GFIN ไม่นับเป็นราคาขาย)';

/** โยน `BadRequestException` เมื่อเครื่องยังไม่มีราคาขาย — ใช้ทุกประตูที่เข้า IN_STOCK */
export function assertSellableOnEnterStock(product: EnterStockProduct): void {
  if (!hasSellingPrice(product)) {
    throw new BadRequestException(NO_PRICE_MESSAGE);
  }
}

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

/**
 * ตั้ง "ซ่อมแล้ว" (REFURBISHED) ด้วยมือกับมือถือมือสองไม่ได้ (คำตัดสินเจ้าของ 2026-12-03 Q1) — REFURBISHED → พร้อมขายมีปุ่ม
 * "นำเข้าคลังพร้อมขาย" (`returnToStock`) ที่ไม่ตรวจรูป ⇒ รอถ่ายรูป → ซ่อมแล้ว → ปุ่ม = ขึ้นขายโดยไม่มีรูป · ทางออกที่ทำได้จริง:
 * ตั้งสถานะเป็น "รอถ่ายรูป" (ทุกสถานะต้นทางที่ตั้งมือได้ — `assertManualStatusChangeAllowed`) แล้วถ่ายที่แท็บ "รูปถ่าย"
 * (อัปโหลดรับเฉพาะรอถ่ายรูป/พร้อมขาย/ติดจอง) และกด "ยืนยันรูปครบ" · เครื่องที่เป็นซ่อมแล้วอยู่ก่อน (ระบบตั้งไว้) ไม่แตะ
 */
export const USED_PHONE_NO_REFURBISHED_MESSAGE =
  'มือถือมือสองตั้งสถานะ "ซ่อมแล้ว" ไม่ได้ — ซ่อมเสร็จแล้วให้เปลี่ยนสถานะเป็น "รอถ่ายรูป" ' +
  'แล้วถ่ายที่แท็บ "รูปถ่าย" ของหน้าสินค้า และกด "ยืนยันรูปครบ"';

export function assertUsedPhoneStockEntry(
  existing: { status: string; category: string },
  dto: { status?: string; category?: string },
): void {
  const nextCategory = dto.category ?? existing.category;
  if (existing.category !== 'PHONE_USED' && nextCategory !== 'PHONE_USED') return;
  if (dto.status === 'REFURBISHED' && existing.status !== 'REFURBISHED') {
    throw new BadRequestException(USED_PHONE_NO_REFURBISHED_MESSAGE);
  }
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

/** ราคาบวกที่ยังค้างอยู่บนเครื่องหลังการยืนยัน — แยกตามที่อยู่ของมัน */
export interface UnconfirmedPrices {
  /** คอลัมน์ `cashPrice`/`installmentPrice` ที่มีราคาเก่าแต่ไม่ถูกยืนยันมา */
  columns: string[];
  /** แถว `ProductPrice` ที่ `syncPriceRowsFromColumns` จะ **ไม่** ทับ ⇒ ราคาเก่ารอดต่อ */
  rows: string[];
  /**
   * Fix round 4 [Important 2 ข] — "ยืนยันราคาเงินสดเพิ่ม จะทับแถวที่ค้างอย่างน้อยหนึ่งแถว"
   *
   * ใช้เลือก **คำแนะนำที่ทำได้จริง**: รอบก่อนหน้าสั่งให้ "ลบหรือแก้แถวราคานั้น" ทุกกรณี
   * แต่ `ProductsPricingService.removePrice` เป็น soft delete ที่ปฏิเสธเมื่อเหลือแถวเดียว
   * (`'ต้องมีอย่างน้อย 1 ราคาขาย'`) ⇒ เคส headline (แถว default เดียวค้าง + ยืนยันเฉพาะ
   * ราคาผ่อน) ทำตามคำแนะนำแล้วตัน ทั้งที่ทางออกอยู่ในฟอร์มเดียวกันนี้เอง
   *
   * `undefined` (ผู้เรียกที่ประกอบ object เอง เช่นเทสต์ข้อความ) = ถือว่าทับไม่ได้
   */
  cashConfirmAbsorbs?: boolean;
}

const INSTALLMENT_PREFIX = 'ราคาผ่อน';

/**
 * ราคาบวกที่ค้างอยู่บนเครื่องแต่ **ไม่ถูกทับ** ด้วยราคาที่คนยืนยันมา
 *
 * Fix round 3 [Minor 3] — เดิมด่านนี้อ่านเฉพาะ **คอลัมน์** ขณะที่ `hasSellingPrice`
 * (ในไฟล์เดียวกัน) รู้จัก **แถว** ด้วย ⇒ asymmetry ที่เปิดช่องจริง: คอลัมน์ว่างทั้งคู่
 * แต่มีแถว `{15900, isDefault:true}` ค้าง (เกิดจาก PATCH `cashPrice: null` หรือ
 * `POST /products/:id/prices` ที่ตั้ง label เอง) → ยืนยันเฉพาะราคาผ่อน → ด่านผ่าน →
 * `syncPriceRowsFromColumns` ได้ `keepDefaultId = null` (มี default เดิมอยู่แล้ว) ⇒
 * แถว 15,900 ยังเป็น default ที่ POS/บอท (`isDefault take:1`) หยิบไปขาย
 *
 * การเลือก "แถวที่จะถูกทับ" **สะท้อน `syncPriceRowsFromColumns` ตรง ๆ** (label ตรงก่อน
 * แล้วค่อย default row ฝั่งเงินสด) — คำนวณบนแถวที่ยังไม่ถูกลบ **ทุกแถว** รวมแถวยอด 0
 * เพราะ sync เองก็เลือกเป้าหมายจากชุดนั้น (แถว "ราคาเงินสด" ยอด 0 จะดูดการทับไป
 * แล้วปล่อยแถว default ที่มียอดจริงรอดต่อ — ต้องรายงาน ไม่ใช่มองข้าม)
 */
export function unconfirmedLeftoverPrices(
  product: EnterStockProduct,
  confirmed: { cashPrice: Prisma.Decimal | null; installmentPrice: Prisma.Decimal | null },
): UnconfirmedPrices {
  const columns: string[] = [];
  if (!confirmed.cashPrice && isPositiveAmount(product.cashPrice)) {
    columns.push('ราคาเงินสดเดิม ' + product.cashPrice?.toString());
  }
  if (!confirmed.installmentPrice && isPositiveAmount(product.installmentPrice)) {
    columns.push('ราคาผ่อนเดิม ' + product.installmentPrice?.toString());
  }

  const rows = liveRows(product);
  // mirror ของ `syncPriceRowsFromColumns` phase 1 ฝั่งเงินสด (label ตรง → default row)
  const cashTargetIndex = (() => {
    const exact = rows.findIndex((r) => r.label === CASH_LABEL);
    if (exact >= 0) return exact;
    return rows.findIndex((r) => r.isDefault && !(r.label ?? '').startsWith(INSTALLMENT_PREFIX));
  })();

  const overwritten = new Set<number>();
  if (confirmed.cashPrice && cashTargetIndex >= 0) overwritten.add(cashTargetIndex);
  if (confirmed.installmentPrice) {
    const idx = rows.findIndex((r) => r.label === INSTALLMENT_LABEL);
    if (idx >= 0) overwritten.add(idx);
  }
  // สเปค 2026-11-19 ข้อ 3.2: ปุ่มนำเข้าคลังตั้งราคาขาย GFIN ใหม่จากราคากลางเสมอ (`syncFinancePriceRow`) ⇒
  // แถว "ราคาผ่อนไฟแนนซ์" ที่ไม่ใช่ค่าเริ่มต้นถูกระบบทับ/ลบ ไม่ใช่ราคาที่ต้องให้คนยืนยัน
  const financeIdx = rows.findIndex((r) => r.label === FINANCE_LABEL && !r.isDefault);
  if (financeIdx >= 0) overwritten.add(financeIdx);

  const leftoverIndexes = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => !overwritten.has(i) && isPositiveAmount(r.amount));

  // ยังไม่ได้ยืนยันเงินสด และแถวที่ค้างอยู่คือแถวที่การยืนยันเงินสดจะทับพอดี
  // ⇒ ทางออกอยู่ในฟอร์มเดียวกันนี้ ไม่ต้องส่งไปหน้าจัดการราคา (ซึ่งลบแถวสุดท้ายไม่ได้)
  const cashConfirmAbsorbs =
    !confirmed.cashPrice && leftoverIndexes.some(({ i }) => i === cashTargetIndex);

  return {
    columns,
    rows: leftoverIndexes.map(
      ({ r }) => 'แถวราคา "' + (r.label ?? '(ไม่มีชื่อ)') + '" ' + r.amount.toString(),
    ),
    cashConfirmAbsorbs,
  };
}

/**
 * ข้อความไทยของราคาที่ยังไม่ถูกยืนยัน — `null` เมื่อยืนยันครบ
 *
 * Fix round 3 [Important 2] — ข้อความต้องชี้ **ทางออกที่ทำได้จริงวันนี้** เท่านั้น
 * ของเดิมบอกให้ไป "แก้ราคาขาย" เพื่อ *ล้าง* ราคาช่องนั้น ทั้งที่ฟอร์มนั้นล้างคอลัมน์
 * ไม่ได้เลย (ช่องว่าง ⇒ `undefined` ⇒ ไม่แตะคอลัมน์; และ `PriceManagementModal`
 * ปฏิเสธ `<= 0`) ⇒ ส่งผู้ใช้ไปชนกำแพง. ความสามารถ "ล้างราคา" เป็น carry → Task 6
 * (ต้องยุ่งกับแถว `ProductPrice`/แถว default ซึ่งเป็นกติกาของหน้าแก้ราคา = กติกาชุดที่สอง)
 *
 * Fix round 4 [Important 2 ข] — ส่วน **แถว** ก็ชี้ผิดเหมือนกัน: ของเดิมสั่งให้ "ลบหรือ
 * แก้แถวราคานั้น" ที่หน้า "จัดการราคา" ทุกกรณี แต่ `removePrice` เป็น soft delete ที่
 * ปฏิเสธเมื่อเหลือแถวเดียว (`'ต้องมีอย่างน้อย 1 ราคาขาย'`) ⇒ เคส headline (แถว default
 * เดียวค้าง เพราะยืนยันมาแต่ราคาผ่อน) ทำตามแล้วตัน. ตอนนี้แยกสองทาง:
 * - `cashConfirmAbsorbs` → บอกให้ยืนยัน "ราคาเงินสด" ในฟอร์มนี้เลย (sync จะทับแถวนั้นเอง)
 * - นอกนั้น → หน้า "จัดการราคา" ซึ่งแก้ยอดได้เสมอ และลบได้เมื่อเหลือมากกว่า 1 แถว
 */
export function unconfirmedPriceMessage(u: UnconfirmedPrices): string | null {
  const parts: string[] = [];
  if (u.columns.length > 0) {
    parts.push(
      u.columns.join(' และ ') +
        ' ยังค้างอยู่บนเครื่อง — ยืนยันราคาเดิมหรือพิมพ์ราคาใหม่ทับให้ครบทุกช่องก่อนนำเข้าคลัง ' +
        '(ช่องที่ไม่ได้ยืนยันจะยังเป็นราคาจากตอนขายครั้งก่อน และกลายเป็นราคาตั้งต้นที่ POS)',
    );
  }
  if (u.rows.length > 0) {
    parts.push(
      u.rows.join(' และ ') +
        ' ยังค้างอยู่ และราคาที่ยืนยันจะไม่ทับแถวนี้ — ' +
        (u.cashConfirmAbsorbs
          ? 'ยืนยัน "ราคาเงินสด" ในฟอร์มนี้ด้วย ราคาที่ยืนยันจะถูกเขียนทับลงแถวนั้นให้เอง'
          : 'แก้ยอดแถวนั้นให้เป็นราคาปัจจุบันที่หน้าสต็อก ปุ่ม "จัดการราคา" ก่อน ' +
            '(ลบแถวได้เมื่อเครื่องมีราคามากกว่า 1 แถว)') +
        ' (แถวราคาตั้งต้นคือค่าที่ POS/บอทหยิบไปขาย)',
    );
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

const amountText = (v: Prisma.Decimal | string | number | null | undefined): string | null =>
  v === null || v === undefined || v === '' ? null : v.toString();

/**
 * รูป AuditLog เดียวของ "เครื่องเข้าคลัง" — ทุกประตูใช้ payload หน้าตาเดียวกัน
 * (บันทึกราคาเก่า→ใหม่เสมอ ไม่ว่าประตูไหน ⇒ ตรวจย้อนได้ว่าเครื่องไหนเข้าคลังโดยไม่มีการ
 * ยืนยันราคา: `newValue.via !== 'BUTTON'` แต่ราคาใน `newValue` เท่ากับ `oldValue`)
 */
export function enterStockAuditData(input: {
  productId: string;
  userId: string;
  fromStatus: string;
  via: EnterStockVia;
  before: EnterStockProduct;
  after?: {
    cashPrice?: Prisma.Decimal | null;
    installmentPrice?: Prisma.Decimal | null;
    /** undefined = ประตูนั้นไม่แตะ (echo ค่าเดิม) · null = ล้างจริง */
    financePrice?: Prisma.Decimal | null;
  };
  note?: string | null;
}) {
  const beforeCash = amountText(input.before.cashPrice);
  const beforeInstallment = amountText(input.before.installmentPrice);
  const beforeFinance = amountText(input.before.financePrice);
  return {
    userId: input.userId,
    action: ENTER_STOCK_AUDIT_ACTION,
    entity: 'product',
    entityId: input.productId,
    oldValue: {
      status: input.fromStatus,
      cashPrice: beforeCash,
      installmentPrice: beforeInstallment,
      financePrice: beforeFinance,
    },
    newValue: {
      status: 'IN_STOCK',
      via: input.via,
      // ไม่ส่งค่าใหม่มา = ประตูนั้นไม่ได้แตะราคา → ราคาหลังเข้าคลัง = ราคาเดิม
      cashPrice: amountText(input.after?.cashPrice) ?? beforeCash,
      installmentPrice: amountText(input.after?.installmentPrice) ?? beforeInstallment,
      financePrice:
        input.after?.financePrice === undefined ? beforeFinance : amountText(input.after.financePrice),
      note: input.note ?? null,
    },
  };
}
