import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ProductsService } from './products.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ReceivingAcceptanceJournal } from '../purchase-orders/services/receiving-acceptance-journal';
import {
  USED_PHONE_NO_REFURBISHED_MESSAGE,
  USED_PHONE_PHOTO_FIRST_MESSAGE,
  USED_PHONE_RECATEGORY_MESSAGE,
  USED_PHONE_SET_PHOTO_PENDING_MESSAGE,
} from './product-enter-stock.util';

// ขั้นลงบัญชีรับสินค้าตอนเครื่องเข้าคลัง (คำตอบฝ่ายบัญชี 2026-09-30 ข้อ 8) ทดสอบกับฐานจริงที่
// po-receiving-journal.integration.spec.ts — ที่นี่ตรวจแค่ว่าทางเข้าคลังเรียกมัน
let bookIfPending: jest.SpyInstance;
beforeEach(() => {
  bookIfPending = jest.spyOn(ReceivingAcceptanceJournal.prototype, 'bookIfPending').mockResolvedValue(null);
});
afterEach(() => bookIfPending.mockRestore());

describe('ProductsService.transferOwnership', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  beforeEach(async () => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  it('transfers ownership when the target company differs', async () => {
    prisma.product.findFirst.mockResolvedValue({ id: 'p-1', ownedByCompanyId: 'shop-id' });
    prisma.product.update.mockResolvedValue({ id: 'p-1', ownedByCompanyId: 'finance-id' });

    const result = await service.transferOwnership('p-1', 'finance-id');

    expect(prisma.product.findFirst).toHaveBeenCalledWith({
      where: { id: 'p-1', deletedAt: null },
      select: { id: true, ownedByCompanyId: true },
    });
    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'p-1' },
      data: { ownedByCompanyId: 'finance-id' },
      select: { id: true, ownedByCompanyId: true },
    });
    expect(result).toEqual({ id: 'p-1', ownedByCompanyId: 'finance-id' });
  });

  it('is a no-op when ownership is already at the target', async () => {
    prisma.product.findFirst.mockResolvedValue({ id: 'p-1', ownedByCompanyId: 'finance-id' });

    await service.transferOwnership('p-1', 'finance-id');

    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('supports releasing ownership to null (customer owns after payoff)', async () => {
    prisma.product.findFirst.mockResolvedValue({ id: 'p-1', ownedByCompanyId: 'finance-id' });
    prisma.product.update.mockResolvedValue({ id: 'p-1', ownedByCompanyId: null });

    await service.transferOwnership('p-1', null);

    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'p-1' },
      data: { ownedByCompanyId: null },
      select: { id: true, ownedByCompanyId: true },
    });
  });

  it('refuses to transfer a soft-deleted (or missing) product', async () => {
    prisma.product.findFirst.mockResolvedValue(null);

    await expect(service.transferOwnership('p-deleted', 'finance-id')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('uses the passed tx client when provided instead of the injected Prisma', async () => {
    const tx = {
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 'p-1', ownedByCompanyId: null }),
        update: jest.fn().mockResolvedValue({ id: 'p-1', ownedByCompanyId: 'finance-id' }),
      },
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await service.transferOwnership('p-1', 'finance-id', tx as any);

    expect(tx.product.findFirst).toHaveBeenCalled();
    expect(tx.product.update).toHaveBeenCalled();
    expect(prisma.product.findFirst).not.toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
  });
});

describe('ProductsService.findAll — filters สำหรับการ์ด "เครื่องอื่นรุ่นเดียวกัน" (B1)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  beforeEach(async () => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  const whereOf = () => prisma.product.findMany.mock.calls[0][0].where;

  it('กรอง model + storage แบบ exact', async () => {
    await service.findAll({ model: 'iPhone 13', storage: '128GB' });
    expect(whereOf()).toMatchObject({ deletedAt: null, model: 'iPhone 13', storage: '128GB' });
  });

  it('status เดี่ยว = ค่าเดิม (ไม่ใช่ { in: [...] })', async () => {
    await service.findAll({ status: 'IN_STOCK' });
    expect(whereOf().status).toBe('IN_STOCK');
  });

  it('status เป็น array → { in: [...] }', async () => {
    await service.findAll({ status: ['IN_STOCK', 'RESERVED'] });
    expect(whereOf().status).toEqual({ in: ['IN_STOCK', 'RESERVED'] });
  });

  it('status เป็น comma string → { in: [...] } (กัน query serializer ต่างกัน)', async () => {
    await service.findAll({ status: 'IN_STOCK,RESERVED' });
    expect(whereOf().status).toEqual({ in: ['IN_STOCK', 'RESERVED'] });
  });

  it('category เดี่ยว = ค่าเดิม', async () => {
    await service.findAll({ category: 'ACCESSORY' });
    expect(whereOf().category).toBe('ACCESSORY');
  });

  it('category เป็น comma string → { in: [...] } (หน้าสร้างสัญญาขอเฉพาะมือถือ/แท็บเล็ต)', async () => {
    await service.findAll({ category: 'PHONE_NEW, PHONE_USED,TABLET' });
    expect(whereOf().category).toEqual({ in: ['PHONE_NEW', 'PHONE_USED', 'TABLET'] });
  });

  it('category เป็น array → { in: [...] } และตัดค่าซ้ำ', async () => {
    await service.findAll({ category: ['PHONE_NEW', 'PHONE_NEW', 'TABLET'] });
    expect(whereOf().category).toEqual({ in: ['PHONE_NEW', 'TABLET'] });
  });

  it('category ที่ไม่ใช่หมวดของระบบ = 400 ไม่ถึงฐานข้อมูล', async () => {
    await expect(service.findAll({ category: 'PHONE_NEW,PHONE' })).rejects.toThrow(
      'ไม่รู้จักหมวดสินค้า: PHONE',
    );
    expect(prisma.product.findMany).not.toHaveBeenCalled();
  });

  it('ค่าว่างถูกทิ้ง — ไม่โผล่ใน where', async () => {
    await service.findAll({ model: '', storage: '', status: '', category: ' , ' });
    const where = whereOf();
    expect(where).not.toHaveProperty('model');
    expect(where).not.toHaveProperty('storage');
    expect(where).not.toHaveProperty('status');
    expect(where).not.toHaveProperty('category');
  });
});

describe('ProductsService.remove — guard กันลบเครื่องที่ยังถูกถือครอง (Phase 5 T1)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  const productRow = (status: string) => ({
    id: 'p-1',
    name: 'iPhone 13 128GB',
    imeiSerial: '350000000000001',
    status,
    deletedAt: null,
  });

  beforeEach(async () => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'p-1', deletedAt: new Date() }),
      },
      contract: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      productReservation: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      onlineOrder: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      // ก้อน 3 — resolveBookedInventory (เครื่องที่ลงบัญชีรับเข้าแล้วลบไม่ได้)
      goodsReceivingItem: { findFirst: jest.fn().mockResolvedValue(null) },
      journalEntry: { findFirst: jest.fn().mockResolvedValue(null), findUnique: jest.fn().mockResolvedValue(null) },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('ลบไม่ได้เมื่อสถานะ SOLD_INSTALLMENT (อยู่ในสัญญา) — บอกทางออกให้ยกเลิกสัญญา/ยึดเครื่อง', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('SOLD_INSTALLMENT'));

    await expect(service.remove('p-1')).rejects.toThrow(BadRequestException);
    await expect(service.remove('p-1')).rejects.toThrow(/ยกเลิกสัญญา/);
    await expect(service.remove('p-1')).rejects.toThrow(/ยึดเครื่อง/);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('ลบไม่ได้เมื่อสถานะ RESERVED (ติดจอง) — บอกให้ยกเลิกจองก่อน', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('RESERVED'));

    await expect(service.remove('p-1')).rejects.toThrow(BadRequestException);
    await expect(service.remove('p-1')).rejects.toThrow(/ยกเลิกจอง/);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('ลบไม่ได้เมื่อสถานะ REPOSSESSED (เครื่องยึดที่ยังไม่ขายต่อ) — บอกให้ขายต่อ/ตีราคาใหม่ก่อน', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('REPOSSESSED'));

    await expect(service.remove('p-1')).rejects.toThrow(BadRequestException);
    await expect(service.remove('p-1')).rejects.toThrow(/ขายต่อ/);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('ลบไม่ได้เมื่อมีสัญญาที่ยังไม่จบอ้างอิงอยู่ แม้สถานะจะเป็น IN_STOCK (สถานะเพี้ยน)', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('IN_STOCK'));
    prisma.contract.findFirst.mockResolvedValue({
      contractNumber: 'CT-20260101-0001',
      status: 'ACTIVE',
    });

    await expect(service.remove('p-1')).rejects.toThrow(BadRequestException);
    await expect(service.remove('p-1')).rejects.toThrow(/CT-20260101-0001/);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('ค้นสัญญาค้างด้วย exclude-list ของสถานะที่จบแล้ว (notIn) — สถานะใหม่ในอนาคตต้องไม่หลุด guard', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('IN_STOCK'));

    await service.remove('p-1');

    const where = prisma.contract.findFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({ productId: 'p-1', deletedAt: null });
    expect(where.status.notIn).toEqual(
      expect.arrayContaining([
        'CANCELED',
        'COMPLETED',
        'EARLY_PAYOFF',
        'CLOSED_BAD_DEBT',
        'EXCHANGED',
        'DEFECT_EXCHANGED',
      ]),
    );
    // สถานะที่ยังเดินอยู่ห้ามอยู่ใน exclude list
    for (const live of ['DRAFT', 'ACTIVE', 'OVERDUE', 'DEFAULT', 'TERMINATED']) {
      expect(where.status.notIn).not.toContain(live);
    }
  });

  it('ลบได้เมื่อ IN_STOCK และไม่มีสัญญาค้าง', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('IN_STOCK'));

    await service.remove('p-1');

    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'p-1' },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('ลบได้เมื่อ SOLD_CASH (ขายจบแล้ว — IMEI กลับมาใหม่ได้ตามเจตนา T5-C12)', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('SOLD_CASH'));

    await service.remove('p-1');

    expect(prisma.product.update).toHaveBeenCalled();
  });

  it('ลบได้เมื่อ SOLD_RESELL (ขายต่อจบแล้ว)', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('SOLD_RESELL'));

    await service.remove('p-1');

    expect(prisma.product.update).toHaveBeenCalled();
  });
});

describe('ProductsService.remove — จอง/ออเดอร์ออนไลน์ (review fix I2: flow นี้ไม่แตะ product.status)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  beforeEach(async () => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'p-1', name: 'iPhone 13', status: 'IN_STOCK', deletedAt: null }),
        update: jest.fn().mockResolvedValue({ id: 'p-1' }),
      },
      contract: { findFirst: jest.fn().mockResolvedValue(null) },
      productReservation: { findFirst: jest.fn().mockResolvedValue(null) },
      onlineOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      goodsReceivingItem: { findFirst: jest.fn().mockResolvedValue(null) },
      journalEntry: { findFirst: jest.fn().mockResolvedValue(null), findUnique: jest.fn().mockResolvedValue(null) },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('ลบไม่ได้เมื่อมีการจองบนเว็บที่ยัง ACTIVE (product ยัง IN_STOCK และไม่มีสัญญา)', async () => {
    prisma.productReservation.findFirst.mockResolvedValue({
      expiresAt: new Date('2026-09-01T00:00:00Z'),
    });

    await expect(service.remove('p-1')).rejects.toThrow(BadRequestException);
    await expect(service.remove('p-1')).rejects.toThrow(/จอง/);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('การจองที่หมดอายุแล้วไม่บล็อก — query กรอง status ACTIVE + expiresAt > now', async () => {
    await service.remove('p-1');

    const where = prisma.productReservation.findFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({ productId: 'p-1', status: 'ACTIVE' });
    expect(where.expiresAt.gt).toBeInstanceOf(Date);
    expect(prisma.product.update).toHaveBeenCalled();
  });

  it('ลบไม่ได้เมื่อมีออเดอร์ออนไลน์ที่ fulfilment ยังเปิด (เงินเข้าแล้วแต่ของยังไม่ถึงมือ)', async () => {
    prisma.onlineOrder.findFirst.mockResolvedValue({
      orderNumber: 'OO-20260101-0001',
      status: 'PAID',
    });

    await expect(service.remove('p-1')).rejects.toThrow(BadRequestException);
    await expect(service.remove('p-1')).rejects.toThrow(/OO-20260101-0001/);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('ออเดอร์ใช้ exclude-list (notIn) — ยังไม่จ่าย/จบแล้ว ไม่บล็อก, PAID/PACKING/SHIPPED/รอตรวจสลิป บล็อก', async () => {
    await service.remove('p-1');

    const where = prisma.onlineOrder.findFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({ productId: 'p-1', deletedAt: null });
    expect(where.status.notIn).toEqual(
      expect.arrayContaining([
        'DRAFT',
        'PENDING_PAYMENT',
        'DELIVERED',
        'COMPLETED',
        'CANCELLED',
        'REFUNDED',
        'PAYMENT_RECEIVED_UNFULFILLABLE',
      ]),
    );
    for (const open of ['PAID', 'PACKING', 'SHIPPED', 'PENDING_BANK_REVIEW']) {
      expect(where.status.notIn).not.toContain(open);
    }
  });
});

describe('ProductsService.update — กันแก้ IMEI/Serial บนเครื่องที่ยังถูกถือครอง (review fix I1)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  const setProduct = (status: string) =>
    prisma.product.findUnique.mockResolvedValue({
      id: 'p-1',
      name: 'iPhone 13',
      status,
      imeiSerial: '350000000000001',
      serialNumber: 'SN-001',
      brand: 'Apple',
      model: 'iPhone 13',
      storage: '128GB',
      category: 'PHONE_NEW',
      deletedAt: null,
    });

  beforeEach(async () => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: { findUnique: jest.fn() },
      contract: { findFirst: jest.fn().mockResolvedValue(null) },
      productReservation: { findFirst: jest.fn().mockResolvedValue(null) },
      onlineOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      // ไม่เรียก callback — เทสนี้สนใจแค่ "ผ่านด่านแล้วไปเขียนจริงหรือไม่"
      $transaction: jest.fn().mockResolvedValue({ id: 'p-1' }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('แก้ IMEI บนเครื่อง SOLD_INSTALLMENT → reject (ปลด IMEI ให้ว่างโดยไม่ต้องลบ)', async () => {
    setProduct('SOLD_INSTALLMENT');

    await expect(service.update('p-1', { imeiSerial: '350000000000999' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.update('p-1', { imeiSerial: '350000000000999' })).rejects.toThrow(/IMEI/);
    await expect(service.update('p-1', { imeiSerial: '350000000000999' })).rejects.toThrow(
      /ยกเลิกสัญญา/,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('แก้ serialNumber บนเครื่อง RESERVED → reject (ฟิลด์ระบุตัวเครื่องเหมือนกัน)', async () => {
    setProduct('RESERVED');

    await expect(service.update('p-1', { serialNumber: 'SN-999' })).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('ล้าง IMEI (ส่งค่าว่าง) บนเครื่องที่ถูกถือครอง → reject เช่นกัน', async () => {
    setProduct('SOLD_INSTALLMENT');

    await expect(service.update('p-1', { imeiSerial: '' })).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('แก้ฟิลด์อื่น (ชื่อ/สี) บนเครื่องที่ถูกถือครอง → ยังทำได้', async () => {
    setProduct('SOLD_INSTALLMENT');

    await service.update('p-1', { name: 'iPhone 13 แก้ชื่อ', color: 'Midnight' });

    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('ส่ง IMEI ค่าเดิม (no-op) บนเครื่องที่ถูกถือครอง → ผ่าน ไม่ยิงด่าน', async () => {
    setProduct('SOLD_INSTALLMENT');

    await service.update('p-1', { imeiSerial: '350000000000001' });

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.contract.findFirst).not.toHaveBeenCalled();
  });

  it('แก้ IMEI บนเครื่อง IN_STOCK ที่ว่างจริง → ทำได้', async () => {
    setProduct('IN_STOCK');

    await service.update('p-1', { imeiSerial: '350000000000999' });

    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('แก้ IMEI บนเครื่อง IN_STOCK ที่ยังมีสัญญาเดินอยู่ → reject (สถานะเพี้ยน)', async () => {
    setProduct('IN_STOCK');
    prisma.contract.findFirst.mockResolvedValue({ contractNumber: 'CT-1', status: 'ACTIVE' });

    await expect(service.update('p-1', { imeiSerial: '350000000000999' })).rejects.toThrow(/CT-1/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('แก้ IMEI บนเครื่อง IN_STOCK ที่ถูกจองบนเว็บ → reject', async () => {
    setProduct('IN_STOCK');
    prisma.productReservation.findFirst.mockResolvedValue({ expiresAt: new Date('2026-09-01') });

    await expect(service.update('p-1', { imeiSerial: '350000000000999' })).rejects.toThrow(/จอง/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // Phase 5 Task 3 — ปิดทางแก้มือ REFURBISHED → IN_STOCK ผ่าน PATCH (ต้องใช้ปุ่ม)
  it('PATCH เปลี่ยน REFURBISHED → IN_STOCK ตรง ๆ ไม่ได้อีกต่อไป — บอกให้ใช้ปุ่ม', async () => {
    setProduct('REFURBISHED');

    await expect(service.update('p-1', { status: 'IN_STOCK' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.update('p-1', { status: 'IN_STOCK' })).rejects.toThrow(
      /นำเข้าคลังพร้อมขาย/,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('PATCH REFURBISHED → INSPECTION ยังทำได้ (ไม่ล็อกทั้งสถานะ)', async () => {
    setProduct('REFURBISHED');

    await expect(service.update('p-1', { status: 'INSPECTION' })).resolves.toBeDefined();
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  // ก้อน 3 (2026-10-05) — เสียหาย/สูญหาย/ตัดจำหน่าย ต้องผ่านคำขอให้เจ้าของอนุมัติ ไม่ใช่ PATCH
  it('PATCH → DAMAGED ตรง ๆ ไม่ได้อีกต่อไป — บอกให้ใช้เมนูตัดสินค้า', async () => {
    setProduct('REFURBISHED');

    await expect(service.update('p-1', { status: 'DAMAGED' })).rejects.toThrow(/ตัดสินค้า/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

/**
 * Phase 5 Task 3 — ปุ่ม "นำเข้าคลังพร้อมขาย" (REFURBISHED → IN_STOCK)
 *
 * เครื่องมือสองที่รับคืน (ยึดเครื่อง markReadyForSale / เปลี่ยนเครื่อง A.4) จบที่สถานะ
 * REFURBISHED แต่ POS ขายได้เฉพาะ IN_STOCK (`sale-writer.service.ts`) ⇒ เดิมต้องแก้สถานะ
 * มือผ่าน PATCH ซึ่งไม่ทิ้งร่องรอยว่าใครเป็นคนตัดสินว่าเครื่องพร้อมขาย
 * คำตัดสินเจ้าของ 2026-08-21: หน้าร้านกดเอง (มีจังหวะตรวจสภาพ/ตั้งราคาก่อนขาย)
 */
describe('ProductsService.returnToStock — นำเข้าคลังพร้อมขาย (Phase 5 T3)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let tx: any;

  const productRow = (over: Record<string, unknown> = {}) => ({
    id: 'p-1',
    name: 'iPhone 13 128GB',
    imeiSerial: '350000000000001',
    status: 'REFURBISHED',
    // fix round 1 [Important 2]: เครื่องที่คืนมาจาก swap/ยึด **ยังถือราคาเครื่องใหม่**
    // (ไม่มี flow ไหนล้างคอลัมน์ราคา) — ฟิกซ์เจอร์จึงมีราคาเก่าติดมาเสมอ
    cashPrice: '15900',
    installmentPrice: '19900',
    prices: [],
    deletedAt: null,
    ...over,
  });

  // fix round 2 [Important 2]: ฟิกซ์เจอร์มีราคาเก่าทั้งสองช่อง ⇒ ต้องยืนยันครบทั้งคู่
  const dto = { cashPrice: 9900, installmentPrice: 11900, note: 'ตรวจสภาพแล้ว' };
  const usedRowForAudit = { brand: 'Apple', model: 'iPhone 13', storage: '128GB', category: 'PHONE_USED', deviceOrigin: 'THAI', warrantyExpired: true, warrantyExpireDate: null };

  beforeEach(async () => {
    tx = {
      product: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue(productRow({ status: 'IN_STOCK' })),
      },
      productPrice: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'pr-new' }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      pricingTemplate: { findMany: jest.fn().mockResolvedValue([]) },
    };
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: { findUnique: jest.fn().mockResolvedValue(productRow()) },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('เขียนราคาที่ยืนยัน + สถานะ + stockInDate ใน tx เดียว (ราคาเก่าถูกทับ ไม่ใช่แค่ผ่านด่าน)', async () => {
    await service.returnToStock('p-1', 'user-1', { cashPrice: 9900, installmentPrice: 11900 });

    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'p-1', status: 'REFURBISHED', deletedAt: null },
      data: expect.objectContaining({ status: 'IN_STOCK' }),
    });
    const data = tx.product.updateMany.mock.calls[0][0].data;
    expect(data.cashPrice.toString()).toBe('9900');
    expect(data.installmentPrice.toString()).toBe('11900');
    expect(data.stockInDate).toBeInstanceOf(Date);
    // ราคาที่มนุษย์ยืนยัน = ไม่ใช่ราคาที่เติมอัตโนมัติอีกต่อไป
    expect(data.priceAutofilledAt).toBeNull();
    // write-through ไปแถว prices[] เหมือนเส้นทางแก้ราคาปกติ
    expect(tx.productPrice.findMany).toHaveBeenCalled();
    // ทุกทางเข้าคลังเรียกขั้นลงบัญชีรับสินค้า (ไม่มีอะไรให้ลง = คืน null เอง) — คำตอบฝ่ายบัญชี 2026-09-30 ข้อ 8
    expect(bookIfPending).toHaveBeenCalledWith(tx, 'p-1');
  });

  it('AuditLog PRODUCT_RETURNED_TO_STOCK บันทึกราคาเก่า→ใหม่ (ตรวจย้อนได้ว่าใครตั้งราคาเท่าไร)', async () => {
    await service.returnToStock('p-1', 'user-1', dto);

    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'PRODUCT_RETURNED_TO_STOCK',
        entity: 'product',
        entityId: 'p-1',
        oldValue: expect.objectContaining({
          status: 'REFURBISHED',
          cashPrice: '15900',
          installmentPrice: '19900',
        }),
        newValue: expect.objectContaining({
          status: 'IN_STOCK',
          cashPrice: '9900',
          note: 'ตรวจสภาพแล้ว',
        }),
      }),
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('AuditLog บันทึกราคาขาย GFIN เก่า→ใหม่ (ระบบตั้งใหม่จากราคากลาง)', async () => {
    prisma.product.findUnique.mockResolvedValue(
      productRow({ ...usedRowForAudit, financePrice: '21900' }),
    );
    tx.pricingTemplate.findMany.mockResolvedValue([
      {
        id: 't13', brand: 'Apple', model: 'iPhone 13', storage: '128GB', category: 'PHONE_USED',
        hasWarranty: false, deviceOrigin: 'UNSPECIFIED',
        cashPrice: new Prisma.Decimal('12500'), installmentBestchoicePrice: new Prisma.Decimal('10200'),
        installmentFinancePrice: new Prisma.Decimal('9600'),
      },
    ]);
    await service.returnToStock('p-1', 'user-1', dto);
    const data = tx.auditLog.create.mock.calls[0][0].data;
    expect(data.oldValue.financePrice).toBe('21900');
    expect(data.newValue.financePrice).toBe('9600');
  });

  it('AuditLog: ไม่มีราคากลาง → financePrice ใหม่เป็น null (ล้าง) ไม่ echo ค่าเก่า', async () => {
    prisma.product.findUnique.mockResolvedValue(
      productRow({ ...usedRowForAudit, financePrice: '21900' }),
    );
    await service.returnToStock('p-1', 'user-1', dto);
    const data = tx.auditLog.create.mock.calls[0][0].data;
    expect(data.oldValue.financePrice).toBe('21900');
    expect(data.newValue.financePrice).toBeNull();
  });

  it('note เป็น optional — ไม่ส่งก็บันทึกได้ (newValue.note = null)', async () => {
    await service.returnToStock('p-1', 'user-1', { cashPrice: 9900, installmentPrice: 11900 });

    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        newValue: expect.objectContaining({ status: 'IN_STOCK', note: null }),
      }),
    });
  });

  it('ไม่ส่งราคามาเลย → reject (บังคับให้ราคาผ่านตาคน ไม่ใช่แค่ "มีราคาเก่าค้างอยู่")', async () => {
    await expect(service.returnToStock('p-1', 'user-1', {})).rejects.toThrow(BadRequestException);
    await expect(service.returnToStock('p-1', 'user-1', {})).rejects.toThrow(/ยืนยันราคาขาย/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('ส่งราคา 0/ติดลบ → reject เช่นกัน', async () => {
    await expect(service.returnToStock('p-1', 'user-1', { cashPrice: 0 })).rejects.toThrow(
      /ยืนยันราคาขาย/,
    );
    await expect(service.returnToStock('p-1', 'user-1', { installmentPrice: -1 })).rejects.toThrow(
      /ยืนยันราคาขาย/,
    );
  });

  it('เครื่องที่ไม่มีราคาเงินสดเดิม → ยืนยันเฉพาะราคาผ่อนได้ และไม่แตะคอลัมน์เงินสด', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow({ cashPrice: null }));

    await expect(
      service.returnToStock('p-1', 'user-1', { installmentPrice: 11900 }),
    ).resolves.toBeDefined();
    const data = tx.product.updateMany.mock.calls[0][0].data;
    expect(data.installmentPrice.toString()).toBe('11900');
    expect(data.cashPrice).toBeUndefined();
  });

  /**
   * fix round 2 [Important 2] — ยืนยันช่องเดียวแล้วปล่อยอีกช่องว่าง = ราคาเครื่องใหม่ค้าง
   * ในคอลัมน์นั้น และ `syncPriceRowsFromColumns` ก็ข้ามฝั่งนั้น (`keepDefaultId` = null
   * เมื่อมีแถว default เดิมอยู่) ⇒ **แถว default ที่ POS อ่านยังเป็นราคาเครื่องใหม่**
   */
  it('มีราคาเงินสดเก่าอยู่แต่ไม่ส่งมายืนยัน → reject พร้อมระบุยอดที่ค้าง', async () => {
    await expect(
      service.returnToStock('p-1', 'user-1', { installmentPrice: 11900 }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.returnToStock('p-1', 'user-1', { installmentPrice: 11900 }),
    ).rejects.toThrow(/ราคาเงินสดเดิม 15900/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('ทิศกลับกัน: มีราคาผ่อนเก่าอยู่แต่ยืนยันมาเฉพาะเงินสด → reject เช่นกัน', async () => {
    await expect(service.returnToStock('p-1', 'user-1', { cashPrice: 9900 })).rejects.toThrow(
      /ราคาผ่อนเดิม 19900/,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('ส่งราคา 0 มาในช่องที่มีราคาเก่า = ยังไม่นับว่ายืนยัน → reject (ยกเลิกราคาทำที่หน้าแก้ราคา)', async () => {
    await expect(
      service.returnToStock('p-1', 'user-1', { cashPrice: 9900, installmentPrice: 0 }),
    ).rejects.toThrow(/ราคาผ่อนเดิม 19900/);
  });

  it.each(['IN_STOCK', 'SOLD_INSTALLMENT', 'DAMAGED', 'REPOSSESSED'])(
    'สถานะ %s → reject ภาษาไทย (บอกสถานะปัจจุบัน) และไม่แตะสถานะ',
    async (status) => {
      prisma.product.findUnique.mockResolvedValue(productRow({ status }));

      await expect(service.returnToStock('p-1', 'user-1', dto)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.returnToStock('p-1', 'user-1', dto)).rejects.toThrow(
        new RegExp(status),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('สินค้าที่ถูกลบ → NotFound (ไม่มีทางปลุกเครื่องที่ลบแล้วกลับเข้าสต็อก)', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow({ deletedAt: new Date() }));

    await expect(service.returnToStock('p-1', 'user-1', dto)).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('มีคนกดพร้อมกัน (แถวถูกเปลี่ยนสถานะไปแล้ว) → 409 และไม่มี AuditLog ใบซ้ำ', async () => {
    tx.product.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.returnToStock('p-1', 'user-1', dto)).rejects.toThrow(ConflictException);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
  // สเปค 2026-11-19 ข้อ 3.2 — ระบบตั้งราคาเครื่องใหม่ ⇒ ราคาขาย GFIN ตามราคากลางของหมวดปัจจุบัน
  const usedRow = { brand: 'Apple', model: 'iPhone 13', storage: '128GB', category: 'PHONE_USED', deviceOrigin: 'THAI', warrantyExpired: true, warrantyExpireDate: null };

  it('ราคาขาย GFIN ตั้งใหม่จากราคากลางมือ 2 ใน tx เดียวกับการเข้าคลัง', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow(usedRow));
    tx.pricingTemplate.findMany.mockResolvedValue([
      {
        id: 't13', brand: 'Apple', model: 'iPhone 13', storage: '128GB', category: 'PHONE_USED',
        hasWarranty: false, deviceOrigin: 'UNSPECIFIED',
        cashPrice: new Prisma.Decimal('12500'), installmentBestchoicePrice: new Prisma.Decimal('10200'),
        installmentFinancePrice: new Prisma.Decimal('9600'),
      },
    ]);
    await service.returnToStock('p-1', 'user-1', dto);
    expect(tx.product.updateMany.mock.calls[0][0].data.financePrice.toString()).toBe('9600');
    expect(tx.productPrice.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ label: 'ราคาผ่อนไฟแนนซ์', isDefault: false }) }),
    );
  });

  it('ไม่มีราคากลาง → ล้างราคาขาย GFIN และลบแถวสำเนา', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow(usedRow));
    await service.returnToStock('p-1', 'user-1', dto);
    expect(tx.product.updateMany.mock.calls[0][0].data.financePrice).toBeNull();
    expect(tx.productPrice.updateMany).toHaveBeenCalledWith({
      where: { productId: 'p-1', label: 'ราคาผ่อนไฟแนนซ์', isDefault: false, deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('แถว "ราคาผ่อนไฟแนนซ์" ที่ค้างอยู่ไม่บล็อกการนำเข้าคลัง (ระบบตั้งใหม่ให้เอง)', async () => {
    prisma.product.findUnique.mockResolvedValue(
      productRow({ ...usedRow, prices: [{ label: 'ราคาผ่อนไฟแนนซ์', amount: new Prisma.Decimal('21900'), isDefault: false, deletedAt: null }] }),
    );
    await expect(service.returnToStock('p-1', 'user-1', dto)).resolves.toBeDefined();
  });
});

/**
 * Fix round 1 [Important 1] — ปิด two-hop `REFURBISHED → QC_PENDING → IN_STOCK`
 *
 * deny-list ราย transition ปิดได้แค่คู่ตรง ๆ; ผู้ใช้ที่เพิ่งโดนด่านราคาบล็อกสามารถ
 * "ฟอกสถานะ" ผ่านสถานะกลางแล้วเข้า IN_STOCK ได้ในสองคลิก โดยไม่มีเช็คราคา/stockInDate/audit
 * ⇒ ย้ายด่านไปที่ **ปลายทาง**: ทุกการเปลี่ยนสถานะด้วยมือที่ลงเอยที่ IN_STOCK ต้องมีราคาขาย
 * และต้องได้ stockInDate + AuditLog ชุดเดียวกับปุ่ม (ฟอกสถานะแล้วไม่ได้ผลลัพธ์ที่เงียบกว่า)
 */
describe('ProductsService.update — ด่านปลายทาง IN_STOCK (fix round 1)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let tx: any;

  const setProduct = (over: Record<string, unknown>) =>
    prisma.product.findUnique.mockResolvedValue({
      id: 'p-1',
      name: 'iPhone 13',
      status: 'QC_PENDING',
      imeiSerial: '350000000000001',
      serialNumber: 'SN-001',
      cashPrice: null,
      installmentPrice: null,
      prices: [],
      deletedAt: null,
      ...over,
    });

  beforeEach(async () => {
    tx = {
      product: {
        update: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue({ id: 'p-1', status: 'IN_STOCK' }),
      },
      productPrice: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'pr-1' }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: { findUnique: jest.fn() },
      contract: { findFirst: jest.fn().mockResolvedValue(null) },
      productReservation: { findFirst: jest.fn().mockResolvedValue(null) },
      onlineOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('two-hop: QC_PENDING → IN_STOCK ที่ยังไม่มีราคาขาย → reject (ขาที่สองของการฟอกสถานะ)', async () => {
    setProduct({ status: 'QC_PENDING' });

    await expect(service.update('p-1', { status: 'IN_STOCK' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.update('p-1', { status: 'IN_STOCK' })).rejects.toThrow(/ราคาขาย/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each(['PHOTO_PENDING', 'INSPECTION', 'DAMAGED', 'PO_RECEIVED'])(
    'สถานะกลางอื่น (%s) → IN_STOCK ที่ยังไม่มีราคา ก็ถูกกันเหมือนกัน',
    async (status) => {
      setProduct({ status });

      await expect(service.update('p-1', { status: 'IN_STOCK' })).rejects.toThrow(/ราคาขาย/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('มีราคาขายอยู่แล้ว → ผ่าน แต่ต้องได้ stockInDate + AuditLog เหมือนกดปุ่ม', async () => {
    setProduct({ status: 'QC_PENDING', cashPrice: '15900' });

    await service.update('p-1', { status: 'IN_STOCK' }, 'user-9');

    const data = tx.product.update.mock.calls[0][0].data;
    expect(data.stockInDate).toBeInstanceOf(Date);
    // minor fix round 2: audit ฝั่ง PATCH ต้องมีราคาเก่า→ใหม่เหมือนฝั่งปุ่ม ไม่งั้นสูตร
    // ตรวจ residual ("เข้าคลังโดยไม่ยืนยันราคา") แยกแยะแถวไม่ได้เลย
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'PRODUCT_RETURNED_TO_STOCK',
        entity: 'product',
        entityId: 'p-1',
        oldValue: expect.objectContaining({ status: 'QC_PENDING', cashPrice: '15900' }),
        newValue: expect.objectContaining({
          status: 'IN_STOCK',
          via: 'PATCH',
          cashPrice: '15900',
        }),
      }),
    });
    expect(bookIfPending).toHaveBeenCalledWith(tx, 'p-1');
  });

  it('ราคาที่อยู่ในแถว prices[] ที่ถูกลบไปแล้ว ไม่นับเป็น "มีราคา" (minor fix round 1)', async () => {
    setProduct({
      status: 'QC_PENDING',
      prices: [{ id: 'pr-1', amount: '9900', deletedAt: new Date() }],
    });

    await expect(service.update('p-1', { status: 'IN_STOCK' })).rejects.toThrow(/ราคาขาย/);
  });

  it('แถว prices[] ที่ยังไม่ถูกลบ นับเป็นมีราคา → ผ่าน', async () => {
    setProduct({
      status: 'QC_PENDING',
      prices: [{ id: 'pr-1', amount: '9900', deletedAt: null }],
    });

    await expect(service.update('p-1', { status: 'IN_STOCK' })).resolves.toBeDefined();
  });

  it('ตั้งราคาพร้อมเปลี่ยนสถานะในใบเดียว → ผ่าน (ด่านเช็คราคา "หลังอัปเดต")', async () => {
    setProduct({ status: 'QC_PENDING', cashPrice: null });

    await expect(
      service.update('p-1', { status: 'IN_STOCK', cashPrice: 15900 }, 'user-9'),
    ).resolves.toBeDefined();
  });

  it('ผู้เรียกภายในที่ไม่มีตัวตนผู้ใช้ → ยังได้ stockInDate แต่ข้ามการเขียน audit (ตั้งใจ)', async () => {
    setProduct({ status: 'QC_PENDING', cashPrice: '15900' });

    await service.update('p-1', { status: 'IN_STOCK' });

    expect(tx.product.update.mock.calls[0][0].data.stockInDate).toBeInstanceOf(Date);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('แก้ฟิลด์อื่นบนเครื่องที่ IN_STOCK อยู่แล้ว (ส่ง status เดิม) ไม่โดนด่านนี้', async () => {
    setProduct({ status: 'IN_STOCK', cashPrice: null });

    await expect(
      service.update('p-1', { status: 'IN_STOCK', name: 'ชื่อใหม่' }, 'user-9'),
    ).resolves.toBeDefined();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
    expect(bookIfPending).not.toHaveBeenCalled(); // อยู่ในคลังอยู่แล้ว ไม่ได้ "เข้าคลัง"
  });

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

    it('มือสองรอถ่ายรูป → ตั้ง "ซ่อมแล้ว" ด้วยมือ → 400 ก่อนเปิดธุรกรรม (กันอ้อมปุ่มนำเข้าคลัง · 2026-12-03 Q1)', async () => {
      setProduct({ category: 'PHONE_USED', status: 'PHOTO_PENDING', cashPrice: '12900' });
      await expect(service.update('p-1', { status: 'REFURBISHED' }, 'user-9')).rejects.toThrow(
        new BadRequestException(USED_PHONE_NO_REFURBISHED_MESSAGE),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('เปลี่ยนหมวดมือสอง → มือถือใหม่ (สถานะเดิม รอถ่ายรูป) → ผ่าน — ยอมรับโดยเจ้าของ 2026-12-03 (ทางแก้หมวดที่บันทึกผิด)', async () => {
      setProduct({ category: 'PHONE_USED', status: 'PHOTO_PENDING', cashPrice: '12900' });
      await expect(
        service.update('p-1', { category: 'PHONE_NEW' }, 'user-9'),
      ).resolves.toBeDefined();
    });
  });
});

/**
 * Fix round 3 [Minor 3] — ด่านยืนยันราคาเช็ค **คอลัมน์** แต่ POS/บอทอ่าน **แถว**
 *
 * เคสจริงที่เกิดได้: `cashPrice = null`, `installmentPrice = null` แต่มีแถว
 * `{amount: 15900, isDefault: true}` ค้าง (จาก PATCH `cashPrice: null` หรือ
 * `POST /products/:id/prices` ที่ตั้ง label เอง) → ยืนยันเฉพาะราคาผ่อน → `unconfirmed`
 * ว่าง (สองคอลัมน์ไม่บวก) → `syncPriceRowsFromColumns` ได้ `keepDefaultId = null`
 * ⇒ แถว 15,900 ยังเป็น default และ POS หยิบไปขาย
 */
describe('ProductsService.returnToStock — ราคาค้างระดับแถว (fix round 3)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let tx: any;

  const staleRowProduct = (over: Record<string, unknown> = {}) => ({
    id: 'p-1',
    name: 'iPhone 13 128GB',
    status: 'REFURBISHED',
    // คอลัมน์ว่างทั้งคู่ — ด่านเดิมจึงมองไม่เห็นอะไรเลย
    cashPrice: null,
    installmentPrice: null,
    prices: [
      { id: 'pr-old', label: 'ราคาขาย', amount: '15900', isDefault: true, deletedAt: null },
    ],
    deletedAt: null,
    ...over,
  });

  beforeEach(async () => {
    tx = {
      product: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn().mockResolvedValue({ id: 'p-1', status: 'IN_STOCK' }),
      },
      productPrice: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'pr-new' }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: { findUnique: jest.fn().mockResolvedValue(staleRowProduct()) },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('ยืนยันเฉพาะราคาผ่อน ขณะมีแถว default เก่าค้าง → reject (แถวนั้นจะยังเป็นราคาที่ POS อ่าน)', async () => {
    await expect(
      service.returnToStock('p-1', 'user-1', { installmentPrice: 11900 }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.returnToStock('p-1', 'user-1', { installmentPrice: 11900 }),
    ).rejects.toThrow(/แถวราคา "ราคาขาย" 15900/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('ยืนยันราคาเงินสด → sync ทับแถว default นั้นเอง ⇒ ผ่านได้', async () => {
    await expect(
      service.returnToStock('p-1', 'user-1', { cashPrice: 9900 }),
    ).resolves.toBeDefined();
    expect(tx.product.updateMany).toHaveBeenCalled();
  });

  it('แถวเก่าถูก soft-delete แล้ว → ไม่ค้าง ยืนยันช่องไหนก็ผ่าน', async () => {
    prisma.product.findUnique.mockResolvedValue(
      staleRowProduct({
        prices: [
          { id: 'pr-old', label: 'ราคาขาย', amount: '15900', isDefault: true, deletedAt: new Date() },
        ],
      }),
    );

    await expect(
      service.returnToStock('p-1', 'user-1', { installmentPrice: 11900 }),
    ).resolves.toBeDefined();
  });

  /**
   * Fix round 3 [Important 2] — ข้อความเดิมชี้ให้ไป "แก้ราคาขาย" เพื่อล้างคอลัมน์
   * ทั้งที่ฟอร์มนั้นล้างคอลัมน์ไม่ได้ (ช่องว่าง ⇒ undefined ⇒ ไม่แตะคอลัมน์)
   */
  it('ข้อความของคอลัมน์ที่ค้าง ต้องไม่ชี้ไปหน้า "แก้ราคาขาย" (ทางออกที่ไม่มีจริง)', async () => {
    prisma.product.findUnique.mockResolvedValue(
      staleRowProduct({ cashPrice: '15900', installmentPrice: '19900', prices: [] }),
    );

    await expect(
      service.returnToStock('p-1', 'user-1', { cashPrice: 9900 }),
    ).rejects.toThrow(/ยืนยันราคาเดิมหรือพิมพ์ราคาใหม่ทับ/);
    await expect(
      service.returnToStock('p-1', 'user-1', { cashPrice: 9900 }),
    ).rejects.not.toThrow(/แก้ราคาขาย/);
  });
});

/**
 * Phase 5 fix round 4 [Important 2 ก] — payload ของสินค้าต้องไม่พาแถวราคาที่ถูกลบออกไป
 *
 * `productInclude.prices` เดิมไม่กรอง `deletedAt` ⇒ ทุกผู้อ่านฝั่งเว็บที่หยิบ
 * `product.prices` ตรง ๆ (dropdown ราคาใน POS, ตัวเลือกราคาตอนเปิดสัญญา,
 * `PriceManagementModal`, การ์ดราคาบนหน้าสินค้า, mirror ของด่านนำเข้าคลัง) เห็นแถวที่
 * ถูกลบแล้วเหมือนแถวปกติ — ฝั่ง API กรองเองใน `product-enter-stock.util` (`liveRows`)
 * จึงเกิด asymmetry: mirror ฝั่งเว็บบล็อกการนำเข้าคลังด้วยแถวที่ API ยอมรับไปแล้ว
 *
 * แก้ที่ต้นทาง (include) แทนที่จะไล่กรองรายผู้อ่าน — ไม่มีผู้อ่านรายใดต้องการแถวที่ถูกลบ
 * (`liveRows` ยังอยู่เป็น defense-in-depth ให้ผู้เรียกที่ select เองต่างหาก)
 */
describe('ProductsService — แถวราคาที่ถูกลบต้องไม่หลุดออกไปกับ payload (fix round 4)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  const ROWS = [
    { id: 'live', label: 'ราคาเงินสด', amount: '15900', isDefault: true, deletedAt: null },
    { id: 'dead', label: 'ราคาโปรเก่า', amount: '12900', isDefault: false, deletedAt: new Date() },
  ];

  beforeEach(async () => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        // fake ที่ **เคารพ where ของ include จริง** — ไม่ใช่ echo: ถ้า include ไม่กรอง
        // `deletedAt` แถวที่ถูกลบจะหลุดออกไปเหมือนบน DB จริง
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        findUnique: jest.fn(async (args: any) => {
          const where = args?.include?.prices?.where;
          const rows = where?.deletedAt === null ? ROWS.filter((r) => !r.deletedAt) : ROWS;
          return { id: 'p-1', status: 'IN_STOCK', deletedAt: null, prices: rows };
        }),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('findOne ส่งเฉพาะแถวราคาที่ยังไม่ถูกลบ', async () => {
    const product = await service.findOne('p-1');

    expect((product.prices as { id: string }[]).map((r) => r.id)).toEqual(['live']);
  });
});

describe('ProductsService.findOne — activeContract (สรุปสัญญาที่ผูกกับเครื่อง)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  const productRow = (status: string) => ({ id: 'p-1', status, deletedAt: null, prices: [] });

  beforeEach(async () => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: { findUnique: jest.fn() },
      contract: { findFirst: jest.fn() },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('exposes shop defaults separately from per-device warranty edits', async () => {
    prisma.product.findUnique.mockResolvedValue({ ...productRow('IN_STOCK'), category: 'PHONE_USED', shopWarrantyDays: 30, warrantyTerms: null });
    prisma.systemConfig = { findFirst: jest.fn(async ({ where }) => ({ value: where.key === 'warranty.shopWarrantyDays' ? '90' : 'เงื่อนไขมาตรฐานของร้าน' })) };
    const product = await service.findOneDetail('p-1');
    expect(product).toMatchObject({ shopWarrantyDays: 30, effectiveShopWarrantyDays: 30, warrantyTerms: null, defaultShopWarrantyDays: 90, defaultWarrantyTerms: 'เงื่อนไขมาตรฐานของร้าน' });
  });

  it('เครื่องขายผ่อนแล้ว → แนบสรุปสัญญาล่าสุด (ชื่อลูกค้า · งวดละ · ชำระแล้ว/งวดถัดไป)', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('SOLD_INSTALLMENT'));
    prisma.contract.findFirst.mockResolvedValue({
      id: 'c-1',
      contractNumber: 'CT-2026-09-0123',
      status: 'ACTIVE',
      createdAt: new Date('2026-09-05T03:00:00Z'),
      sellingPrice: new Prisma.Decimal('19900'),
      downPayment: new Prisma.Decimal('2985'),
      totalMonths: 12,
      monthlyPayment: new Prisma.Decimal('1838.26'),
      customer: { name: 'วรรณา สุขใจ' },
      salesperson: { name: 'เอ' },
      payments: [
        { status: 'PAID', dueDate: new Date('2026-10-05T00:00:00Z') },
        { status: 'PENDING', dueDate: new Date('2026-12-05T00:00:00Z') },
        { status: 'PENDING', dueDate: new Date('2026-11-05T00:00:00Z') },
      ],
    });

    const product = await service.findOneDetail('p-1');

    expect(prisma.contract.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { productId: 'p-1', deletedAt: null, status: { notIn: ['DRAFT', 'CANCELED'] } },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(product.activeContract).toEqual({
      id: 'c-1',
      contractNumber: 'CT-2026-09-0123',
      status: 'ACTIVE',
      createdAt: new Date('2026-09-05T03:00:00Z'),
      customerName: 'วรรณา สุขใจ',
      salespersonName: 'เอ',
      sellingPrice: '19900',
      downPayment: '2985',
      totalMonths: 12,
      monthlyPayment: '1838.26',
      paidInstallments: 1,
      nextDueDate: new Date('2026-11-05T00:00:00Z'),
    });
  });

  it('เครื่องยังไม่ขาย → activeContract = null และไม่ query สัญญา', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('IN_STOCK'));

    const product = await service.findOneDetail('p-1');

    expect(product.activeContract).toBeNull();
    expect(prisma.contract.findFirst).not.toHaveBeenCalled();
  });

  it('แนบเงื่อนไขผ่อนของราคากลางของเครื่อง (templateTerms) ให้เครื่องคำนวณ/สรุปส่งลูกค้าเริ่มจากค่าเดียวกับหน้าราคา', async () => {
    prisma.product.findUnique.mockResolvedValue({
      ...productRow('IN_STOCK'),
      brand: 'Apple', model: 'iPhone 17 Pro', storage: '256GB', category: 'PHONE_NEW',
      deviceOrigin: 'THAI', warrantyExpired: null, warrantyExpireDate: null,
    });
    prisma.pricingTemplate = {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 't', brand: 'Apple', model: 'iPhone 17 Pro', storage: '256GB', category: 'PHONE_NEW',
          hasWarranty: false, deviceOrigin: 'UNSPECIFIED', installmentBestchoicePrice: new Prisma.Decimal('49900'),
          rate1TermMonths: 12, rate1DownPayment: new Prisma.Decimal('15000'), rate2TermMonths: null,
        },
      ]),
    };

    const product = await service.findOneDetail('p-1');

    expect(product.templateTerms).toEqual({ bcPrice: '49900', rate1TermMonths: 12, rate1DownPayment: '15000', rate2TermMonths: null });
  });

  it('เครื่องที่หาราคากลางไม่ได้ → templateTerms = null', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('IN_STOCK'));
    const product = await service.findOneDetail('p-1');
    expect(product.templateTerms).toBeNull();
  });

  it('ขายผ่อนแล้วแต่หาสัญญาไม่เจอ (ข้อมูลเก่า) → activeContract = null', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow('SOLD_INSTALLMENT'));
    prisma.contract.findFirst.mockResolvedValue(null);

    const product = await service.findOneDetail('p-1');

    expect(product.activeContract).toBeNull();
  });
});

/**
 * ก้อน 3 (2026-10-05) — เครื่องที่ลงบัญชีสินค้าคงคลังแล้ว (ใบรับของมี JE / รับซื้อ / รับคืน / เปลี่ยนเครื่อง) ลบตรงไม่ได้:
 * ลบ = สินค้าหายจากสต๊อกโดยบัญชี S11-200x ยังค้าง — ต้องไปเมนู ตัดสินค้า › ตัดจำหน่าย ให้เจ้าของอนุมัติและลงบัญชี
 */
describe('ProductsService.remove — เครื่องที่ลงบัญชีรับเข้าแล้วต้องผ่านคำขอตัดสินค้า (ก้อน 3)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  beforeEach(async () => {
    prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'p-1',
          name: 'iPhone 15',
          imeiSerial: '350000000000009',
          status: 'IN_STOCK',
          deletedAt: null,
          checklistResults: null,
        }),
        update: jest.fn().mockResolvedValue({ id: 'p-1' }),
      },
      contract: { findFirst: jest.fn().mockResolvedValue(null) },
      productReservation: { findFirst: jest.fn().mockResolvedValue(null) },
      onlineOrder: { findFirst: jest.fn().mockResolvedValue(null) },
      goodsReceivingItem: { findFirst: jest.fn().mockResolvedValue(null) },
      journalEntry: { findFirst: jest.fn().mockResolvedValue(null), findUnique: jest.fn().mockResolvedValue(null) },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<ProductsService>(ProductsService);
  });

  it('ใบรับของมี JE → 400 ชี้เมนูตัดสินค้า และระบุเลขรายการ', async () => {
    prisma.goodsReceivingItem.findFirst.mockResolvedValue({
      receivedCost: new Prisma.Decimal('10486.00'),
      journalEntryId: 'je-gr',
      receiving: { grNumber: 'GR-20261001-001' },
    });
    prisma.journalEntry.findUnique.mockResolvedValue({ entryNumber: 'JE-202610-00012' });
    await expect(service.remove('p-1')).rejects.toThrow(BadRequestException);
    await expect(service.remove('p-1')).rejects.toThrow(/ตัดสินค้า/);
    await expect(service.remove('p-1')).rejects.toThrow(/JE-202610-00012/);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('ใบรับของยังไม่มี JE (รอถ่ายรูป) → ลบได้ตามเดิม', async () => {
    prisma.goodsReceivingItem.findFirst.mockResolvedValue({
      receivedCost: new Prisma.Decimal('3000.00'),
      journalEntryId: null,
      receiving: { grNumber: 'GR-20261001-002' },
    });
    await service.remove('p-1');
    expect(prisma.product.update).toHaveBeenCalledWith({ where: { id: 'p-1' }, data: { deletedAt: expect.any(Date) } });
  });

  it('ไม่มีหลักฐานลงบัญชีเลย (ของยกมา/เพิ่มด้วยมือ) → ลบได้', async () => {
    await service.remove('p-1');
    expect(prisma.product.update).toHaveBeenCalled();
  });
});

describe('ProductsService stock list template terms', () => {
  it('batch-loads per-model terms for the current page without exposing template cost fields', async () => {
    const row = {
      id: 'p1',
      category: 'PHONE_NEW',
      brand: 'Apple',
      model: 'iPhone 15',
      storage: '128GB',
      deviceOrigin: 'THAI',
      warrantyExpired: null,
      warrantyExpireDate: null,
    };
    const pricingTemplate = {
      findMany: jest
        .fn()
        .mockResolvedValue([
          {
            id: 't',
            category: 'PHONE_NEW',
            brand: 'Apple',
            model: 'iPhone 15',
            storage: '128GB',
            deviceOrigin: 'UNSPECIFIED',
            hasWarranty: false,
            installmentBestchoicePrice: new Prisma.Decimal(25000),
            rate1DownPayment: new Prisma.Decimal(5000),
            rate1TermMonths: 6,
            rate2TermMonths: 12,
            costPrice: new Prisma.Decimal(18000),
          },
        ]),
    };
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        findMany: jest.fn().mockResolvedValue([row, { ...row, id: 'p2' }]),
        count: jest.fn().mockResolvedValue(2),
      },
      pricingTemplate,
    };
    const service = new ProductsService(prisma as unknown as PrismaService);
    const result = await service.findAll({ inventoryScope: 'devices' });
    expect(pricingTemplate.findMany).toHaveBeenCalledTimes(1);
    expect(result.data.map((p) => p.templateTerms)).toEqual(
      [1, 2].map(() => ({
        bcPrice: '25000',
        rate1DownPayment: '5000',
        rate1TermMonths: 6,
        rate2TermMonths: 12,
      })),
    );
    expect(result.data[0].templateTerms).not.toHaveProperty('costPrice');
  });
});
