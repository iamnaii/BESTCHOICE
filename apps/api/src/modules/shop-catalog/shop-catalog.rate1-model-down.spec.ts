import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ShopCatalogService } from './shop-catalog.service';
import { InstallmentPreviewService } from './installment-preview.service';
import { PrismaService } from '../../prisma/prisma.service';

const INTEREST_CONFIG = {
  id: 'c1',
  minDownPaymentPct: new Prisma.Decimal('0.15'),
  storeCommissionPct: new Prisma.Decimal('0.10'),
  vatPct: new Prisma.Decimal('0.07'),
  minInstallmentMonths: 5,
  maxInstallmentMonths: 12,
  interestRate: new Prisma.Decimal('0.0417'),
  rates: [{ months: 12, ratePct: new Prisma.Decimal('0.50'), deletedAt: null }],
};

function usedUnit(over: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    brand: 'Apple',
    model: 'iPhone 14 Pro',
    storage: '128GB',
    color: 'ดำ',
    category: 'PHONE_USED',
    deviceOrigin: null,
    cashPrice: 17900,
    installmentPrice: 19900,
    financePrice: null,
    conditionGrade: 'A',
    batteryHealth: null,
    hasBox: null,
    warrantyExpireDate: null,
    warrantyExpired: null,
    stockInDate: null,
    imeiSerial: null,
    gallery: [],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  };
}

/** แถวราคากลางของ iPhone 14 Pro 128GB มือ 2 — ราคาผ่อน 19,900 ดาวน์เรท 1 = rate1Down */
function template(over: Record<string, unknown> = {}) {
  return {
    id: 't1',
    brand: 'Apple',
    model: 'iPhone 14 Pro',
    storage: '128GB',
    category: 'PHONE_USED',
    hasWarranty: false,
    deviceOrigin: 'UNSPECIFIED',
    installmentBestchoicePrice: new Prisma.Decimal('19900'),
    rate1TermMonths: 12,
    rate1DownPayment: new Prisma.Decimal('5000'),
    rate2TermMonths: null,
    ...over,
  };
}

describe('การ์ดหน้าร้าน: ดาวน์ขั้นต่ำเรท 1 รายรุ่น (สเปค 2026-11-30)', () => {
  let catalog: ShopCatalogService;
  let preview: InstallmentPreviewService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      interestConfig: { findFirst: jest.fn().mockResolvedValue(INTEREST_CONFIG) },
      companyInfo: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ vatRegistered: true, vatRate: new Prisma.Decimal('0.07') }),
      },
      pricingTemplate: { findMany: jest.fn().mockResolvedValue([template()]) },
      systemConfig: { findFirst: jest.fn() },
    };
    const mod: TestingModule = await Test.createTestingModule({
      providers: [
        ShopCatalogService,
        InstallmentPreviewService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    catalog = mod.get(ShopCatalogService);
    preview = mod.get(InstallmentPreviewService);
  });

  it('ค่าตั้งต้น: ราคาผ่อนเท่าราคากลาง → ดาวน์รายรุ่น 5,000 (ไม่ใช่ 15% = 3,000) ไม่มีธง', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ downAmount: 5000 });
    expect(list.data[0]).not.toHaveProperty('downAtMinimum');
  });

  it('ราคาผ่อนต่างจากราคากลาง → ขั้นต่ำ 15% เดิม (3,000 · ค่างวด 2,409)', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit({ installmentPrice: 19900 })]);
    prisma.pricingTemplate.findMany.mockResolvedValue([
      template({ installmentBestchoicePrice: new Prisma.Decimal('20900') }),
    ]);
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ downAmount: 3000, monthlyPaymentFrom: 2409 });
  });

  it('ดาวน์รายรุ่นต่ำกว่า 15% → ใช้ 15% (ค่าที่มากกว่า)', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    prisma.pricingTemplate.findMany.mockResolvedValue([
      template({ rate1DownPayment: new Prisma.Decimal('2000') }),
    ]);
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ downAmount: 3000, monthlyPaymentFrom: 2409 });
  });

  it('อ่านราคากลางไม่ได้ → การ์ดยังขึ้นด้วยขั้นต่ำ 15%', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      prisma.pricingTemplate.findMany.mockRejectedValue(new Error('db down'));
      const list = await catalog.listGroupedByModel({});
      expect(list.data[0]).toMatchObject({ downAmount: 3000, monthlyPaymentFrom: 2409 });
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('parity ค่าตั้งต้น: การ์ด = หน้ารายละเอียดที่ไม่ส่งดาวน์', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    prisma.product.findFirst.mockResolvedValue({
      ...usedUnit(),
      installmentPrice: new Prisma.Decimal('19900'),
      prices: [],
      deletedAt: null,
    });
    const list = await catalog.listGroupedByModel({});
    const p = await preview.preview({ productId: 'u1', provider: 'BC', months: 12 });
    expect(p.available).toBe(true);
    expect(list.data[0].monthlyPaymentFrom).toBe(Math.ceil(p.monthlyPayment!));
    expect(list.data[0].downAmount).toBe(p.downAmount);
  });

  it('เพดาน 90%: ดาวน์ราคากลาง 18,000 → การ์ด 17,910 เท่ากับหน้ารายละเอียด', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    prisma.product.findFirst.mockResolvedValue({
      ...usedUnit(),
      installmentPrice: new Prisma.Decimal('19900'),
      prices: [],
      deletedAt: null,
    });
    prisma.pricingTemplate.findMany.mockResolvedValue([
      template({ rate1DownPayment: new Prisma.Decimal('18000') }),
    ]);
    const list = await catalog.listGroupedByModel({});
    const p = await preview.preview({ productId: 'u1', provider: 'BC', months: 12 });
    expect(list.data[0]).toMatchObject({ downAmount: 17910 });
    expect(p.downAmount).toBe(17910);
  });

  it('ใส่เงินดาวน์ต่ำกว่าดาวน์รายรุ่น → การ์ดคิดที่ 5,000 + ธง · ตัดรายการ/nextDownFrom ใช้ 5,000', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    const atFloor = await catalog.listGroupedByModel({ downAmount: 4000 });
    // ไม่มีเรท 2 ในเทสนี้ ⇒ เงิน 4,000 ไม่พอเรท 1 (ต้อง 5,000) → ถูกตัด
    expect(atFloor.data).toHaveLength(0);
    expect(atFloor.overBudgetCount).toBe(1);
    expect(atFloor.nextDownFrom).toBe(5000);

    const enough = await catalog.listGroupedByModel({ downAmount: 5000 });
    expect(enough.data[0]).toMatchObject({ downAmount: 5000 });
    expect(enough.data[0]).not.toHaveProperty('downAtMinimum');
  });

  it('ส่ง downPct (เว็บรุ่นเก่า) ที่ได้ดาวน์ต่ำกว่าดาวน์รายรุ่น → ยกขึ้นเป็น 5,000', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    const list = await catalog.listGroupedByModel({ downPct: 20 });
    expect(list.data[0]).toMatchObject({ downAmount: 5000 });
  });

  it('การ์ดกลุ่ม (มือ 1): ราคาผ่อนต่ำสุดของกลุ่มเทียบราคากลางของเครื่องตัวอย่าง', async () => {
    prisma.product.groupBy.mockResolvedValue([
      {
        brand: 'Apple',
        model: 'iPhone 14 Pro',
        storage: '128GB',
        category: 'PHONE_NEW',
        deviceOrigin: null,
        _min: { cashPrice: 17900, installmentPrice: 19900 },
        _max: { createdAt: new Date('2026-01-01T00:00:00Z') },
        _count: { id: 2 },
      },
    ]);
    prisma.product.findFirst.mockResolvedValue({
      id: 'n1',
      gallery: [],
      conditionGrade: null,
      installmentPrice: 19900,
      financePrice: null,
      warrantyExpired: null,
      warrantyExpireDate: null,
    });
    prisma.pricingTemplate.findMany.mockResolvedValue([template({ category: 'PHONE_NEW' })]);
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ kind: 'GROUP', downAmount: 5000 });
  });

  it('parity: การ์ดค่าตั้งต้น = หน้ารายละเอียดที่ customDownAmount 5,000', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    prisma.product.findFirst.mockResolvedValue({
      ...usedUnit(),
      installmentPrice: new Prisma.Decimal('19900'),
      prices: [],
      deletedAt: null,
    });
    const list = await catalog.listGroupedByModel({});
    const p = await preview.preview({
      productId: 'u1',
      provider: 'BC',
      months: 12,
      customDownAmount: 5000,
    });
    expect(p.available).toBe(true);
    expect(list.data[0].monthlyPaymentFrom).toBe(Math.ceil(p.monthlyPayment!));
    expect(list.data[0].downAmount).toBe(p.downAmount);
  });

  it('listRelated: การ์ดรุ่นอื่นใช้ดาวน์รายรุ่นเหมือนกัน', async () => {
    prisma.product.findFirst
      .mockResolvedValueOnce({ id: 'head', model: 'iPhone 13' })
      .mockResolvedValue({
        ...usedUnit(),
        installmentPrice: 19900,
      });
    prisma.product.groupBy.mockResolvedValue([
      {
        brand: 'Apple',
        model: 'iPhone 14 Pro',
        storage: '128GB',
        category: 'PHONE_USED',
        deviceOrigin: null,
        _min: { cashPrice: 17900, installmentPrice: 19900 },
        _count: { id: 1 },
      },
    ]);
    const related = await catalog.listRelated('head');
    expect(related[0]).toMatchObject({ downAmount: 5000 });
  });
});
