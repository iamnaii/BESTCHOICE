import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  assertUsedPhoneStockEntry,
  ENTER_STOCK_AUDIT_ACTION,
  hasSellingPrice,
  resolveUsedPhoneCreateStatus,
  unconfirmedLeftoverPrices,
  unconfirmedPriceMessage,
  USED_PHONE_CREATE_STATUS_MESSAGE,
  USED_PHONE_PHOTO_FIRST_MESSAGE,
  USED_PHONE_NO_REFURBISHED_MESSAGE,
  USED_PHONE_RECATEGORY_MESSAGE,
  USED_PHONE_SET_PHOTO_PENDING_MESSAGE,
} from './product-enter-stock.util';

const D = (v: string) => new Prisma.Decimal(v);

/**
 * Fix round 3 [Minor 3] — asymmetry ในไฟล์เดียวกัน: `hasSellingPrice` รู้จัก **แถว**
 * `prices[]` (fallback ของเครื่องยุคก่อนคอลัมน์) แต่ด่าน "ยืนยันราคา" เดิมอ่านเฉพาะ
 * **คอลัมน์** ⇒ เครื่องที่คอลัมน์ว่างทั้งคู่แต่มีแถว default ค้างอยู่ (เกิดได้จาก PATCH
 * `cashPrice: null` หรือ `POST /products/:id/prices` ที่ตั้ง label เอง) ผ่านด่านได้ทั้งที่
 * `syncPriceRowsFromColumns` จะไม่ทับแถวนั้น (`keepDefaultId` = null เมื่อมี default เดิม)
 * ⇒ แถวราคาเก่ายังเป็น default ที่ POS/บอท (`isDefault take:1`) หยิบไปขาย
 */
describe('unconfirmedLeftoverPrices — ราคาบวกที่ค้างอยู่ต้องถูกยืนยัน ไม่ว่าอยู่ในคอลัมน์หรือแถว', () => {
  const staleDefaultRow = {
    label: 'ราคาขาย',
    amount: D('15900'),
    isDefault: true,
    deletedAt: null,
  };

  it('เคส headline: คอลัมน์ว่างทั้งคู่ + แถว default ค้าง 15900 → ยืนยันเฉพาะราคาผ่อนไม่พอ', () => {
    const product = { cashPrice: null, installmentPrice: null, prices: [staleDefaultRow] };
    // `hasSellingPrice` มองเห็นแถวนี้อยู่แล้ว — ด่านยืนยันต้องมองเห็นด้วย ไม่งั้นไม่สมมาตร
    expect(hasSellingPrice(product)).toBe(true);

    const left = unconfirmedLeftoverPrices(product, {
      cashPrice: null,
      installmentPrice: D('19900'),
    });
    expect(left.columns).toEqual([]);
    expect(left.rows).toEqual(['แถวราคา "ราคาขาย" 15900']);

    /**
     * Fix round 4 [Important 2 ข] — ข้อความเดิมสั่งให้ "ลบหรือแก้แถวราคานั้น" ที่หน้า
     * "จัดการราคา" แต่เคสนี้ (แถวเดียว) **ลบไม่ได้**: `removePrice` ปฏิเสธด้วย
     * 'ต้องมีอย่างน้อย 1 ราคาขาย' ⇒ ทำตามคำแนะนำแล้วตัน. ทางออกที่ได้ผลจริงคือ
     * ยืนยัน "ราคาเงินสด" ในฟอร์มเดียวกันนี้ ซึ่ง sync จะทับแถว default นั้นให้เอง
     */
    expect(left.cashConfirmAbsorbs).toBe(true);
    const msg = unconfirmedPriceMessage(left)!;
    expect(msg).toMatch(/ยืนยัน "ราคาเงินสด"/);
    expect(msg).not.toContain('ลบ');
  });

  it('แถวที่ค้างอยู่จะถูกทับถ้ายืนยันราคาเงินสด → cashConfirmAbsorbs = true', () => {
    const left = unconfirmedLeftoverPrices(
      { cashPrice: null, installmentPrice: null, prices: [staleDefaultRow] },
      { cashPrice: null, installmentPrice: null },
    );
    expect(left.cashConfirmAbsorbs).toBe(true);
  });

  it('ยืนยันราคาเงินสดแทน → sync จะทับแถว default นั้นเอง ⇒ ไม่มีอะไรค้าง', () => {
    const left = unconfirmedLeftoverPrices(
      { cashPrice: null, installmentPrice: null, prices: [staleDefaultRow] },
      { cashPrice: D('9900'), installmentPrice: null },
    );
    expect(left.rows).toEqual([]);
    expect(unconfirmedPriceMessage(left)).toBeNull();
  });

  it('แถว canonical ที่ sync ทับแน่ ๆ (ราคาเงินสด / ราคาผ่อน BESTCHOICE) ไม่นับเป็นค้าง', () => {
    const left = unconfirmedLeftoverPrices(
      {
        cashPrice: null,
        installmentPrice: null,
        prices: [
          { label: 'ราคาเงินสด', amount: D('15900'), isDefault: true, deletedAt: null },
          { label: 'ราคาผ่อน BESTCHOICE', amount: D('19900'), isDefault: false, deletedAt: null },
        ],
      },
      { cashPrice: D('9900'), installmentPrice: D('11900') },
    );
    expect(left.rows).toEqual([]);
  });

  it('แถว "ราคาผ่อนไฟแนนซ์" ที่ไม่ใช่ค่าเริ่มต้นไม่นับเป็นค้าง — ปุ่มนำเข้าคลังตั้งราคาขาย GFIN ใหม่เอง (สเปค 2026-11-19 ข้อ 3.2)', () => {
    const left = unconfirmedLeftoverPrices(
      {
        cashPrice: null,
        installmentPrice: null,
        prices: [
          { label: 'ราคาเงินสด', amount: D('15900'), isDefault: true, deletedAt: null },
          { label: 'ราคาผ่อนไฟแนนซ์', amount: D('21900'), isDefault: false, deletedAt: null },
        ],
      },
      { cashPrice: D('9900'), installmentPrice: null },
    );
    expect(left.rows).toEqual([]);
  });

  it('แถวที่ไม่ถูกทับแม้ยืนยันครบสองช่อง (แถวโปรโมชั่นค้าง) → ยังต้องจัดการก่อน', () => {
    const left = unconfirmedLeftoverPrices(
      {
        cashPrice: null,
        installmentPrice: null,
        prices: [
          { label: 'ราคาเงินสด', amount: D('15900'), isDefault: true, deletedAt: null },
          { label: 'ราคาโปรโมชั่น', amount: D('12900'), isDefault: false, deletedAt: null },
        ],
      },
      { cashPrice: D('9900'), installmentPrice: D('11900') },
    );
    expect(left.rows).toEqual(['แถวราคา "ราคาโปรโมชั่น" 12900']);

    // fix round 4: ยืนยันเงินสดไปแล้วแต่แถวนี้ยังรอด ⇒ ทางออกอยู่ที่หน้า "จัดการราคา"
    // (เครื่องมี 2 แถว จึงลบแถวโปรโมชั่นได้จริง — `removePrice` ต้องเหลืออย่างน้อย 1 แถว)
    expect(left.cashConfirmAbsorbs).toBe(false);
    expect(unconfirmedPriceMessage(left)).toMatch(/จัดการราคา/);
  });

  it('แถวที่ถูก soft-delete / ยอด 0 ไม่นับ (ตรงกับ hasSellingPrice)', () => {
    const left = unconfirmedLeftoverPrices(
      {
        cashPrice: null,
        installmentPrice: null,
        prices: [
          { label: 'ราคาเก่า', amount: D('15900'), isDefault: false, deletedAt: new Date() },
          { label: 'ราคาศูนย์', amount: D('0'), isDefault: false, deletedAt: null },
        ],
      },
      { cashPrice: null, installmentPrice: D('11900') },
    );
    expect(left.rows).toEqual([]);
  });

  it('คอลัมน์ที่มีราคาเก่าแต่ไม่ยืนยัน → ยังรายงานเหมือนเดิม (round 2)', () => {
    const left = unconfirmedLeftoverPrices(
      { cashPrice: D('15900'), installmentPrice: D('19900'), prices: [] },
      { cashPrice: null, installmentPrice: D('11900') },
    );
    expect(left.columns).toEqual(['ราคาเงินสดเดิม 15900']);
  });

  /**
   * Fix round 3 [Important 2] — ข้อความเดิมชี้ไปที่ "แก้ราคาขาย" เพื่อ **ล้าง** ราคา
   * ทั้งที่ฟอร์มนั้นล้างคอลัมน์ไม่ได้เลย (ช่องว่าง ⇒ `undefined` ⇒ ไม่แตะคอลัมน์)
   * ⇒ ส่งผู้ใช้ไปชนกำแพง. ข้อความต้องบอกสิ่งที่ทำได้จริงวันนี้เท่านั้น
   */
  it('ข้อความของคอลัมน์ต้องไม่ชี้ไป "แก้ราคาขาย" (ฟอร์มนั้นล้างคอลัมน์ไม่ได้)', () => {
    const msg = unconfirmedPriceMessage({ columns: ['ราคาเงินสดเดิม 15900'], rows: [] })!;
    expect(msg).toContain('ราคาเงินสดเดิม 15900');
    expect(msg).toMatch(/ยืนยันราคาเดิมหรือพิมพ์ราคาใหม่ทับ/);
    expect(msg).not.toContain('แก้ราคาขาย');
  });

  it('ไม่มีอะไรค้าง → null (ไม่โยน)', () => {
    expect(unconfirmedPriceMessage({ columns: [], rows: [] })).toBeNull();
  });

  it('action ของ AuditLog เข้าคลังเป็นค่าคงที่ตัวเดียวทุกประตู', () => {
    expect(ENTER_STOCK_AUDIT_ACTION).toBe('PRODUCT_RETURNED_TO_STOCK');
  });
});

describe('hasSellingPrice — แถว "ราคาผ่อนไฟแนนซ์" ไม่ใช่ราคาขายหน้าร้าน', () => {
  const row = (label: string, isDefault = false) => ({ label, amount: D('21900'), isDefault, deletedAt: null });

  it('เครื่องที่มีแค่ราคาขาย GFIN (แถวไม่ใช่ค่าเริ่มต้น) → false', () => {
    expect(
      hasSellingPrice({ cashPrice: null, installmentPrice: null, prices: [row('ราคาผ่อนไฟแนนซ์')] }),
    ).toBe(false);
  });

  it('มีแถวเงินสด หรือแถวผ่อน BESTCHOICE → true', () => {
    expect(hasSellingPrice({ prices: [row('ราคาเงินสด', true), row('ราคาผ่อนไฟแนนซ์')] })).toBe(true);
    expect(hasSellingPrice({ prices: [row('ราคาผ่อน BESTCHOICE')] })).toBe(true);
  });
});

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

  describe('ตั้ง "ซ่อมแล้ว" (REFURBISHED) ด้วยมือไม่ได้ — กันอ้อมปุ่ม "นำเข้าคลังพร้อมขาย" (2026-12-03 Q1)', () => {
    it.each(['PHOTO_PENDING', 'DAMAGED', 'INSPECTION'])('มือสอง %s → ซ่อมแล้ว = ปฏิเสธ', (status) => {
      expect(() => assertUsedPhoneStockEntry(used(status), { status: 'REFURBISHED' })).toThrow(
        new BadRequestException(USED_PHONE_NO_REFURBISHED_MESSAGE),
      );
    });

    it('มือสองที่เป็น ซ่อมแล้ว อยู่แล้ว (ระบบตั้งไว้ก่อน) แก้ฟิลด์อื่น/ส่งสถานะเดิม = ผ่าน', () => {
      expect(() => assertUsedPhoneStockEntry(used('REFURBISHED'), { status: 'REFURBISHED' })).not.toThrow();
      expect(() => assertUsedPhoneStockEntry(used('REFURBISHED'), {})).not.toThrow();
    });

    it('มือถือใหม่ → ซ่อมแล้ว = ผ่าน (กติกาเฉพาะมือสอง)', () => {
      expect(() =>
        assertUsedPhoneStockEntry({ status: 'DAMAGED', category: 'PHONE_NEW' }, { status: 'REFURBISHED' }),
      ).not.toThrow();
    });

    it('เปลี่ยนหมวดเป็นมือสอง + ตั้งซ่อมแล้วในครั้งเดียว = ปฏิเสธ', () => {
      expect(() =>
        assertUsedPhoneStockEntry(
          { status: 'IN_STOCK', category: 'PHONE_NEW' },
          { category: 'PHONE_USED', status: 'REFURBISHED' },
        ),
      ).toThrow(new BadRequestException(USED_PHONE_NO_REFURBISHED_MESSAGE));
    });
  });
});
