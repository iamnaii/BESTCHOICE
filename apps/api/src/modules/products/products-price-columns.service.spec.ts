import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { ProductsService } from './products.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CREATE_NO_SELLING_PRICE_MESSAGE, USED_PHONE_CREATE_STATUS_MESSAGE } from './product-enter-stock.util';

describe('ProductsService — คอลัมน์ราคา (B0)', () => {
  let service: ProductsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let tx: any;

  beforeEach(async () => {
    tx = {
      product: {
        create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p1', ...data })),
        update: jest.fn().mockResolvedValue({ id: 'p1' }),
        // หลังสร้าง: เครื่องมีราคาขายแล้ว (ด่าน IN_STOCK ของ create อ่านแถวนี้)
        findUnique: jest.fn().mockResolvedValue({ id: 'p1', deletedAt: null, cashPrice: new Prisma.Decimal('18000'), prices: [] }),
      },
      productPrice: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'row-1' }),
        update: jest.fn().mockResolvedValue({ id: 'row-1' }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      pricingTemplate: { findMany: jest.fn().mockResolvedValue([]) },
      systemConfig: { findFirst: jest.fn().mockResolvedValue(null) },
      productPhoto: { create: jest.fn().mockResolvedValue({ id: 'ph-1' }) },
    };
    prisma = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
      product: { findUnique: jest.fn().mockResolvedValue({ id: 'p1', deletedAt: null }) },
    };
    const module = await Test.createTestingModule({
      providers: [ProductsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(ProductsService);
  });

  it('create: เขียน cashPrice/installmentPrice เป็น Decimal ลงคอลัมน์', async () => {
    await service.create({
      name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
      costPrice: 15000, branchId: 'b1', cashPrice: 18000, installmentPrice: 20000,
    } as never);
    const data = tx.product.create.mock.calls[0][0].data;
    expect(data.cashPrice).toBeInstanceOf(Prisma.Decimal);
    expect(data.cashPrice.toString()).toBe('18000');
    expect(data.installmentPrice.toString()).toBe('20000');
  });

  it('create: write-through สร้างแถว ProductPrice ให้อัตโนมัติ', async () => {
    await service.create({
      name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
      costPrice: 15000, branchId: 'b1', cashPrice: 18000,
    } as never);
    // util สร้างแถวใหม่ด้วย isDefault:false ก่อนเสมอ (phase 1) แล้วค่อยปลด default เดิม +
    // ตั้งแถวนี้เป็น default ทีหลัง (phase 2) — ห้ามชนกับแถว default เก่าที่ยังไม่ถูกปลด
    expect(tx.productPrice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ label: 'ราคาเงินสด' }),
      }),
    );
    expect(tx.productPrice.update).toHaveBeenCalledWith({
      where: { id: 'row-1' },
      data: { isDefault: true },
    });
  });

  it('create: prices[] มี isDefault:true มากกว่า 1 รายการ → BadRequestException ภาษาไทย', async () => {
    await expect(
      service.create({
        name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
        costPrice: 15000, branchId: 'b1',
        prices: [
          { label: 'ราคา A', amount: 10000, isDefault: true },
          { label: 'ราคา B', amount: 12000, isDefault: true },
        ],
      } as never),
    ).rejects.toThrow(new BadRequestException('ตั้งราคา default ได้เพียงรายการเดียว'));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // Fix round 1 [Important]: guard เดิมนับเฉพาะ isDefault===true ตรงๆ พลาดเคส element 0
  // ที่ไม่ได้ระบุ isDefault แล้ว fallback เป็น true โดยปริยาย (`isDefault ?? (i===0)` ที่ :118)
  // payload นี้ reviewer reproduce แล้วว่าชน DB partial unique index เป็น P2002/500 ดิบ ถ้า
  // guard ไม่คำนวณ "effective default" หลัง apply fallback ก่อนนับ
  it('create: element แรกไม่ระบุ isDefault (fallback=true) + element ถัดไป isDefault:true ตรงๆ → BadRequestException ไทย เช่นกัน', async () => {
    await expect(
      service.create({
        name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
        costPrice: 15000, branchId: 'b1',
        prices: [
          { label: 'ราคาขาย', amount: 17000 },
          { label: 'ราคาโปร', amount: 15000, isDefault: true },
        ],
      } as never),
    ).rejects.toThrow(new BadRequestException('ตั้งราคา default ได้เพียงรายการเดียว'));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('create: element เดียวไม่ระบุ isDefault (fallback=true) → ผ่าน guard ปกติ', async () => {
    await expect(
      service.create({
        name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
        costPrice: 15000, branchId: 'b1',
        prices: [{ label: 'ราคาขาย', amount: 17000 }],
      } as never),
    ).resolves.toBeDefined();
  });

  // Fix round 1 [Minor]: accessoriesIncluded เป็น Json? column — ส่ง JS null ตรงๆ เขียนเป็น
  // JSON literal null (SQL column ไม่เป็น NULL จริง, `IS NULL` filter หาไม่เจอ) ต้องแปลงเป็น
  // Prisma.DbNull เมื่อต้องการเคลียร์คอลัมน์จริงๆ
  it('create: accessoriesIncluded: null → เขียนเป็น Prisma.DbNull (ไม่ใช่ JSON null)', async () => {
    await service.create({
      name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
      costPrice: 15000, branchId: 'b1', accessoriesIncluded: null,
    } as never);
    const data = tx.product.create.mock.calls[0][0].data;
    expect(data.accessoriesIncluded).toBe(Prisma.DbNull);
  });

  it('update: accessoriesIncluded: null → เขียนเป็น Prisma.DbNull (ไม่ใช่ JSON null)', async () => {
    await service.update('p1', { accessoriesIncluded: null } as never);
    const data = tx.product.update.mock.calls[0][0].data;
    expect(data.accessoriesIncluded).toBe(Prisma.DbNull);
  });

  it('update: แก้ราคามือ → เคลียร์ priceAutofilledAt เป็น null', async () => {
    await service.update('p1', { cashPrice: 19000 } as never);
    const data = tx.product.update.mock.calls[0][0].data;
    expect(data.priceAutofilledAt).toBeNull();
    expect(data.cashPrice.toString()).toBe('19000');
  });

  it('update: ไม่แตะราคา → ไม่เคลียร์ priceAutofilledAt', async () => {
    await service.update('p1', { cosmeticNotes: 'มีรอยขอบล่าง' } as never);
    const data = tx.product.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('priceAutofilledAt');
    expect(tx.productPrice.create).not.toHaveBeenCalled();
  });

  // BLOCKER regression: `new Prisma.Decimal(null)` throw ภายใน $transaction
  // → rollback การแก้ฟิลด์อื่นทั้งคำขอ (ฟอร์มของ B1 กดล้างราคาแล้ว 500)
  // Fix round 1 [Critical]: reviewer repro จริงว่า ProductCreatePage ไม่เคยส่งคอลัมน์
  // cashPrice เลย — ส่งแต่ prices[] เสมอ ⇒ guard เดิม (`cashDecimal === undefined`)
  // เข้าใจผิดว่า "ไม่มีราคา" แล้วให้ autofill ทำงาน → syncPriceRowsFromColumns เจอแถว
  // default ที่พนักงานกรอกเอง (25,000) แล้ว relabel+overwrite เป็นราคาเทมเพลต (28,900)
  // เงียบๆ. เทสต์นี้คุมว่า mock template ไม่ว่าง (ก่อนหน้านี้ mock findMany→[] ตลอด =
  // ไม่เคยแตะ branch นี้เลย) แล้วยืนยันว่า autofill ต้องไม่ทำงาน
  it('create: fix round 1 [Critical] — ส่ง prices[] อย่างเดียว (ไม่มีคอลัมน์ cashPrice) + มีเทมเพลตตรง → ต้องไม่ autofill ทับ', async () => {
    tx.pricingTemplate.findMany.mockResolvedValue([
      {
        id: 't1', deviceOrigin: 'UNSPECIFIED', brand: 'Apple', model: '15', storage: '', category: 'PHONE_NEW',
        hasWarranty: false, cashPrice: new Prisma.Decimal('28900'),
        installmentBestchoicePrice: new Prisma.Decimal('2500'),
      },
    ]);
    await service.create({
      name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
      costPrice: 15000, branchId: 'b1',
      prices: [{ label: 'ราคาขาย', amount: 25000, isDefault: true }],
    } as never);
    // ราคากลางถูกอ่านเพื่อหาราคาขาย GFIN (ขั้นของตัวเอง — สเปค 2026-11-19 ข้อ 3.2) แต่ราคาเงินสดต้องไม่ถูกเติมทับ
    // (เทมเพลตนี้ไม่มีราคาขาย GFIN ⇒ ไม่มี product.update เลย)
    expect(tx.product.update).not.toHaveBeenCalled();
    // แถวราคาที่พนักงานกรอกเองต้องไม่ถูก relabel/overwrite ผ่าน sync
    expect(tx.productPrice.update).not.toHaveBeenCalled();
  });

  it('create: ไม่ส่งอะไรเลย (ไม่มีทั้ง cashPrice และ prices[]) + มีเทมเพลตตรง → autofill ต้องทำงานจริง', async () => {
    tx.pricingTemplate.findMany.mockResolvedValue([
      {
        id: 't1', deviceOrigin: 'UNSPECIFIED', brand: 'Apple', model: '15', storage: '', category: 'PHONE_NEW',
        hasWarranty: false, cashPrice: new Prisma.Decimal('28900'),
        installmentBestchoicePrice: new Prisma.Decimal('2500'),
      },
    ]);
    // ตัวเลือกแถวกลางไม่อ่านฐานข้อมูลเมื่อไม่มียี่ห้อ/รุ่น → mock แถวที่สร้างต้องมีฟิลด์เครื่องจริง
    tx.product.create.mockResolvedValue({
      id: 'p1', brand: 'Apple', model: '15', storage: null, category: 'PHONE_NEW', deviceOrigin: null,
    });
    await service.create({
      name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
      costPrice: 15000, branchId: 'b1',
    } as never);
    expect(tx.pricingTemplate.findMany).toHaveBeenCalled();
    expect(tx.product.update).toHaveBeenCalled();
    const data = tx.product.update.mock.calls[0][0].data;
    expect(data.cashPrice.toString()).toBe('28900');
    expect(data.priceAutofilledAt).toBeInstanceOf(Date);
  });

  it('update: ส่ง cashPrice: null → เคลียร์คอลัมน์ ไม่ throw และไม่ลบแถวราคาเดิม', async () => {
    await expect(
      service.update('p1', { cashPrice: null, cosmeticNotes: 'ไม่ระบุราคา' } as never),
    ).resolves.toBeDefined();
    const data = tx.product.update.mock.calls[0][0].data;
    expect(data.cashPrice).toBeNull();
    expect(data.priceAutofilledAt).toBeNull(); // null ก็นับว่า "แตะราคา"
    // util ข้ามฟิลด์ที่เป็น null → ไม่สร้าง/ไม่ลบแถว
    expect(tx.productPrice.create).not.toHaveBeenCalled();
    expect(tx.productPrice.update).not.toHaveBeenCalled();
  });

  // ── สเปค 2026-11-19 ข้อ 3.2 — ราคาขาย GFIN ของเครื่อง ──────────────────────────────
  const GFIN_TEMPLATE = {
    id: 't1', brand: 'Apple', model: '15', storage: '', category: 'PHONE_NEW',
    hasWarranty: false, deviceOrigin: 'UNSPECIFIED',
    cashPrice: new Prisma.Decimal('28900'),
    installmentBestchoicePrice: new Prisma.Decimal('29900'),
    installmentFinancePrice: new Prisma.Decimal('30900'),
  };

  it('create: กรอกราคาเงินสดเอง + ไม่ส่ง financePrice → ยังเติมราคาขาย GFIN จากราคากลาง (ขั้นของตัวเอง)', async () => {
    tx.pricingTemplate.findMany.mockResolvedValue([GFIN_TEMPLATE]);
    await service.create({
      name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
      costPrice: 15000, branchId: 'b1', cashPrice: 25000,
    } as never);
    expect(tx.product.update).toHaveBeenCalledTimes(1);
    const data = tx.product.update.mock.calls[0][0].data;
    expect(data).toEqual({ financePrice: new Prisma.Decimal('30900') });
    expect(tx.productPrice.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ label: 'ราคาผ่อนไฟแนนซ์', isDefault: false }) }),
    );
  });

  it('create: ส่ง financePrice มาเอง → เขียนคอลัมน์ + แถวไฟแนนซ์ ไม่อ่านราคากลาง', async () => {
    await service.create({
      name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
      costPrice: 15000, branchId: 'b1', cashPrice: 25000, financePrice: 27000,
    } as never);
    expect(tx.product.create.mock.calls[0][0].data.financePrice.toString()).toBe('27000');
    expect(tx.pricingTemplate.findMany).not.toHaveBeenCalled();
    expect(tx.productPrice.create).toHaveBeenCalledWith({
      data: { productId: 'p1', label: 'ราคาผ่อนไฟแนนซ์', amount: new Prisma.Decimal('27000'), isDefault: false },
    });
  });

  it('create: financePrice: null = ยืนยันว่าไม่มี → ไม่เติมจากราคากลาง', async () => {
    tx.pricingTemplate.findMany.mockResolvedValue([GFIN_TEMPLATE]);
    await service.create({
      name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
      costPrice: 15000, branchId: 'b1', cashPrice: 25000, financePrice: null,
    } as never);
    expect(tx.product.create.mock.calls[0][0].data.financePrice).toBeNull();
    expect(tx.pricingTemplate.findMany).not.toHaveBeenCalled();
  });

  it('update: แก้ราคาขาย GFIN → เขียนคอลัมน์ + เคลียร์ป้ายเติมอัตโนมัติ + แถวไฟแนนซ์', async () => {
    await service.update('p1', { financePrice: 31900 } as never);
    const data = tx.product.update.mock.calls[0][0].data;
    expect(data.financePrice.toString()).toBe('31900');
    expect(data.priceAutofilledAt).toBeNull();
    expect(tx.productPrice.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ label: 'ราคาผ่อนไฟแนนซ์' }) }),
    );
  });

  it('update: financePrice: null → ล้างคอลัมน์ + ลบแถวไฟแนนซ์ (soft)', async () => {
    await service.update('p1', { financePrice: null } as never);
    expect(tx.product.update.mock.calls[0][0].data.financePrice).toBeNull();
    expect(tx.productPrice.updateMany).toHaveBeenCalledWith({
      where: { productId: 'p1', label: 'ราคาผ่อนไฟแนนซ์', isDefault: false, deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
  });
  describe('create: เครื่องที่เข้าคลังพร้อมขายต้องมีราคาเงินสดหรือราคาผ่อน BESTCHOICE (final review I-2)', () => {
    const FINANCE_ONLY = {
      id: 'p1', deletedAt: null, status: 'IN_STOCK', cashPrice: null, installmentPrice: null,
      financePrice: new Prisma.Decimal('26500'),
      prices: [{ label: 'ราคาผ่อนไฟแนนซ์', amount: new Prisma.Decimal('26500'), isDefault: false, deletedAt: null }],
    };

    it('มีแต่ราคาขาย GFIN + สถานะ IN_STOCK (ค่าเริ่มต้น) → 400 ภาษาไทย ทั้งธุรกรรมถอย', async () => {
      tx.product.findUnique.mockResolvedValue(FINANCE_ONLY);
      await expect(
        service.create({
          name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW',
          costPrice: 15000, branchId: 'b1', cashPrice: null, installmentPrice: null, financePrice: 26500,
        } as never),
      ).rejects.toThrow(new BadRequestException(CREATE_NO_SELLING_PRICE_MESSAGE));
    });

    it('มีแต่ราคาขาย GFIN แต่สถานะไม่ใช่ IN_STOCK → สร้างได้', async () => {
      tx.product.findUnique.mockResolvedValue({ ...FINANCE_ONLY, status: 'PHOTO_PENDING' });
      await expect(
        service.create({
          name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW', status: 'PHOTO_PENDING',
          costPrice: 15000, branchId: 'b1', cashPrice: null, installmentPrice: null, financePrice: 26500,
        } as never),
      ).resolves.toBeTruthy();
    });

    it('ราคาเงินสดมาจากราคากลาง (เติมอัตโนมัติ) → ตรวจหลังเติม ผ่าน', async () => {
      tx.product.findUnique.mockResolvedValue({ ...FINANCE_ONLY, cashPrice: new Prisma.Decimal('25900') });
      await expect(
        service.create({
          name: 'iPhone 15', brand: 'Apple', model: '15', category: 'PHONE_NEW', costPrice: 15000, branchId: 'b1',
        } as never),
      ).resolves.toBeTruthy();
    });
  });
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
});
