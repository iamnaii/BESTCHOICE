import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ShopCatalogService } from './shop-catalog.service';
import { InstallmentPreviewService } from './installment-preview.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ListProductsDto } from './dto/list-products.dto';
import * as gfinQuote from './shop-gfin-quote.util';

/**
 * สเปค 2026-11-25 รอบ 2 — เงินดาวน์เป็นบาท (สถานะ ②)
 * fixture ชุดเดียวกับ shop-catalog.rate2.spec.ts: ดาวน์ขั้นต่ำเรท 1 = 15% · เรท 2 ดาวน์ขั้นต่ำ 30%
 * ราคาส่งเรท 2 ของ iPhone 14 Pro 128GB = 22,500 → ราคาขาย 15,000 = ฟรีดาวน์ · 16,700 = ดาวน์ 1,000 · 19,900 = ดาวน์ 4,200
 */
function usedUnit(over: Record<string, unknown> = {}) {
  return {
    id: 'u-free',
    brand: 'Apple',
    model: 'iPhone 14 Pro',
    storage: '128GB',
    color: 'ดำ',
    category: 'PHONE_USED',
    deviceOrigin: 'THAI',
    cashPrice: 14000,
    installmentPrice: 15000,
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
const MAPPING_USED = {
  id: 'm1',
  gfinSeries: 'iPhone 14',
  gfinVariant: 'Pro',
  storage: '128GB',
  condition: 'HAND_2',
  maxPrice: new Prisma.Decimal('21500'),
  modelMatchPattern: 'iPhone 14 Pro',
  isActive: true,
};
const MAPPING_NEW = { ...MAPPING_USED, id: 'm2', condition: 'HAND_1' };
const RULE_USED = {
  id: 'r1',
  label: 'iPhone 14 มือ 2',
  seriesPattern: 'iPhone 14|iPhone 15',
  condition: 'HAND_2',
  allowance: new Prisma.Decimal('1000'),
  maxMonths: null,
  minDownPct: null,
  isActive: true,
};
const RULE_NEW = { ...RULE_USED, id: 'r2', label: 'iPhone 14 มือ 1', condition: 'HAND_1' };
const FACTOR = {
  months: 12,
  shopCommissionPct: 15,
  factor: new Prisma.Decimal('0.179238'),
  feePerInstallment: new Prisma.Decimal('100'),
  isActive: true,
};

// เครื่องตัวอย่าง — ดาวน์ขั้นต่ำเรท 1 = ราคาผ่อน × 15% ปัดขึ้นหลักร้อย
/** ราคาผ่อน 15,000 → เรท 1 ขั้นต่ำ 2,300 · เรท 2 ฟรีดาวน์ */
const free = () => usedUnit();
/** ราคาผ่อน 19,900 → เรท 1 ขั้นต่ำ 3,000 · เรท 2 ดาวน์ 4,200 */
const paid = () => usedUnit({ id: 'u-paid', installmentPrice: 19900, cashPrice: 18000 });
/** ราคาผ่อน 30,000 → เรท 1 ขั้นต่ำ 4,500 · ไม่มีเรท 2 (ไม่มีราคากลางของรุ่น) */
const bcOnly = () =>
  usedUnit({ id: 'u-bc', model: 'iPhone 8', installmentPrice: 30000, cashPrice: 28000 });
/** ราคาผ่อน 30,000 → เรท 1 ขั้นต่ำ 4,500 · ราคาขายเรท 2 16,700 → เรท 2 ดาวน์ 1,000 */
const low2 = () =>
  usedUnit({
    id: 'u-low2',
    installmentPrice: 30000,
    cashPrice: 28000,
    financePrice: new Prisma.Decimal('16700'),
  });
/** ไม่มีราคาผ่อน → คิดไม่ได้ทั้งสองเรท */
const noQuote = () =>
  usedUnit({ id: 'u-none', model: 'iPhone 8', installmentPrice: null, cashPrice: 9000 });
const all = () => [free(), paid(), bcOnly(), low2(), noQuote()];

describe('หน้ารวม: เงินดาวน์เป็นบาท (สถานะ ②)', () => {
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
      gfinModelMapping: { findMany: jest.fn().mockResolvedValue([MAPPING_USED, MAPPING_NEW]) },
      gfinOverpriceRule: { findMany: jest.fn().mockResolvedValue([RULE_USED, RULE_NEW]) },
      gfinRateFactor: {
        findMany: jest.fn().mockResolvedValue([FACTOR]),
        findFirst: jest.fn().mockResolvedValue(FACTOR),
      },
      pricingTemplate: { findMany: jest.fn().mockResolvedValue([]) },
      systemConfig: {
        findFirst: jest.fn(({ where }: { where: { key: string } }) =>
          Promise.resolve(where.key === 'gfin.minDownPct' ? { value: '30' } : null),
        ),
      },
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

  const ids = (res: { data: Array<{ id: string }> }) => res.data.map((d) => d.id).sort();

  it('ไม่ส่ง downAmount → รายการและตัวเลขเท่าเดิม · overBudgetCount 0 · nextDownFrom null', async () => {
    prisma.product.findMany.mockResolvedValue(all());
    const res = await catalog.listGroupedByModel({});
    const byId = new Map(res.data.map((d) => [d.id, d]));
    expect(res.total).toBe(5);
    expect(res.overBudgetCount).toBe(0);
    expect(res.nextDownFrom).toBeNull();
    expect(byId.get('u-free')!.downAmount).toBe(2300);
    expect(byId.get('u-paid')!.downAmount).toBe(3000);
    expect(byId.get('u-bc')!.downAmount).toBe(4500);
    expect(byId.get('u-low2')!.rate2).toEqual({ down: 1000, monthly: 2923, months: 12 });
    expect(byId.get('u-none')!.monthlyPaymentFrom).toBeNull();
    expect(byId.get('u-none')!.rate2).toBeNull();
  });

  it('downAmount ≥ ดาวน์ขั้นต่ำเรท 1 → ดาวน์เท่าที่ส่ง ค่างวดลดลง', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const base = await catalog.listGroupedByModel({});
    const res = await catalog.listGroupedByModel({ downAmount: 5000 });
    expect(res.data[0].downAmount).toBe(5000);
    expect(res.data[0].installmentMonths).toBe(12);
    expect(res.data[0].monthlyPaymentFrom).toBeLessThan(base.data[0].monthlyPaymentFrom!);
    expect(res.overBudgetCount).toBe(0);
  });

  it('เท่าดาวน์ขั้นต่ำพอดี → เรท 1 เท่าตอนไม่ใส่อะไร ไม่มีธง · ต่ำกว่า 1 บาท → เรท 1 ที่ขั้นต่ำ + ธง (สเปค 2026-11-30)', async () => {
    prisma.product.findMany.mockResolvedValue([free()]);
    const base = await catalog.listGroupedByModel({});
    const exact = await catalog.listGroupedByModel({ downAmount: 2300 });
    expect(exact.data[0].downAmount).toBe(2300);
    expect(exact.data[0].monthlyPaymentFrom).toBe(base.data[0].monthlyPaymentFrom);
    expect(exact.data[0].downAtMinimum).toBeUndefined();

    const under = await catalog.listGroupedByModel({ downAmount: 2299 });
    expect(under.data).toHaveLength(1);
    expect(under.data[0].downAmount).toBe(2300);
    expect(under.data[0].monthlyPaymentFrom).toBe(base.data[0].monthlyPaymentFrom);
    expect(under.data[0].installmentMonths).toBe(12);
    expect(under.data[0].downAtMinimum).toBe(true);
    // เรท 2 ฟรีดาวน์ (ขั้นต่ำ 0) → ที่เงินที่ใส่ ปัดขึ้นหลักร้อย · คิดแบบเครื่องมือพนักงาน (แบบ ก 4/12/2569):
    // 15,750 − 2,300 = 13,450 ÷ 70% → 19,500 · ดาวน์ 5,850 · ยอดจัด 13,650 → ceil(2,446.60) + 100 = 2,547
    expect(under.data[0].rate2).toEqual({ down: 2300, monthly: 2547, months: 12 });
  });

  it('เกินเพดาน → ตรึงที่ 90% ของราคาผ่อน (ปัดลงเป็นบาทเต็ม)', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const res = await catalog.listGroupedByModel({ downAmount: 50000 });
    expect(res.data[0].downAmount).toBe(17910);
    expect(res.data[0].monthlyPaymentFrom).not.toBeNull();
  });

  it('เงินไม่พอเรท 1 แต่ดาวน์ขั้นต่ำเรท 2 ≤ เงิน → อยู่ในรายการ · เรท 1 ที่ขั้นต่ำ + ธง · เรท 2 ที่เงินที่ใส่', async () => {
    prisma.product.findMany.mockResolvedValue([low2()]);
    const base = await catalog.listGroupedByModel({});
    const res = await catalog.listGroupedByModel({ downAmount: 2000 });
    expect(res.data).toHaveLength(1);
    expect(res.data[0].downAmount).toBe(4500);
    expect(res.data[0].monthlyPaymentFrom).toBe(base.data[0].monthlyPaymentFrom);
    expect(res.data[0].downAtMinimum).toBe(true);
    // ราคาขายเรท 2 16,700 · ขั้นต่ำ 1,000 · 15,750 − 1,000 = 14,750 ÷ 70% → 21,500 · ยอดจัด 15,050 → 2,798
    expect(res.data[0].rate2).toEqual({ down: 2000, monthly: 2798, months: 12 });
    expect(res.overBudgetCount).toBe(0);
    expect(res.nextDownFrom).toBeNull();
  });

  it('ไม่พอทั้งสองเรท → ตัดออก + นับ · nextDownFrom = ค่าน้อยสุดของ min(เรท 1, เรท 2) · เครื่องที่คิดไม่ได้เลยไม่แสดงและไม่นับ', async () => {
    prisma.product.findMany.mockResolvedValue(all());
    const low = await catalog.listGroupedByModel({ downAmount: 500 });
    expect(ids(low)).toEqual(['u-free']);
    expect(low.total).toBe(1);
    expect(low.overBudgetCount).toBe(3); // u-paid (3,000) · u-bc (4,500) · u-low2 (1,000)
    expect(low.nextDownFrom).toBe(1000);

    const mid = await catalog.listGroupedByModel({ downAmount: 2500 });
    expect(ids(mid)).toEqual(['u-free', 'u-low2']);
    expect(mid.overBudgetCount).toBe(2);
    expect(mid.nextDownFrom).toBe(3000);
    const byMid = new Map(mid.data.map((d) => [d.id, d]));
    expect(byMid.get('u-free')!.downAmount).toBe(2500);
    // ตัวนับ/การตัดรายการยังใช้ดาวน์ขั้นต่ำของสองเรท แต่ตัวเลขบนการ์ดคิดที่เงินที่ใส่
    // 15,750 − (2,500 − 1,000) = 14,250 ÷ 70% → 20,500 · ยอดจัด 14,350 → 2,673
    expect(byMid.get('u-low2')!.rate2).toEqual({ down: 2500, monthly: 2673, months: 12 });
    expect(byMid.get('u-low2')!.downAtMinimum).toBe(true);
  });

  it('ตัวนับไม่ขึ้นกับการแบ่งหน้า · freeDownCount นับก่อนตัดเงิน', async () => {
    prisma.product.findMany.mockResolvedValue(all());
    const res = await catalog.listGroupedByModel({ downAmount: 2500, limit: 1, page: 2 });
    expect(res.data).toHaveLength(1);
    expect(res.total).toBe(2);
    expect(res.overBudgetCount).toBe(2);
    expect(res.nextDownFrom).toBe(3000);
    expect(res.freeDownCount).toBe(1);
  });

  it('freeDown=true ชนะ downAmount · downAmount=0 = freeDown=true', async () => {
    prisma.product.findMany.mockResolvedValue(all());
    const both = await catalog.listGroupedByModel({ freeDown: true, downAmount: 500 });
    expect(ids(both)).toEqual(['u-free']);
    expect(both.overBudgetCount).toBe(0);
    expect(both.nextDownFrom).toBeNull();
    expect(both.data[0].downAmount).toBe(2300); // ไม่ใช้เงิน 500 กับเรท 1

    const zero = await catalog.listGroupedByModel({ downAmount: 0 });
    expect(ids(zero)).toEqual(['u-free']);
    expect(zero.overBudgetCount).toBe(0);
    expect(zero.nextDownFrom).toBeNull();
  });

  it('ส่งทั้ง downAmount และ downPct → downAmount ชนะ · ไม่ส่ง downAmount → downPct เดิมยังใช้ได้', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const both = await catalog.listGroupedByModel({ downAmount: 5000, downPct: 40 });
    expect(both.data[0].downAmount).toBe(5000);
    const legacy = await catalog.listGroupedByModel({ downPct: 40 });
    expect(legacy.data[0].downAmount).toBe(8000); // 19,900 × 40% = 7,960 → ปัดขึ้นหลักร้อย
    expect(legacy.overBudgetCount).toBe(0);
  });

  it('parity: เรท 1 ที่เงินดาวน์ X = หน้ารายละเอียดที่ส่ง customDownAmount X', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    prisma.product.findFirst.mockResolvedValue({
      id: 'u-paid',
      installmentPrice: new Prisma.Decimal('19900'),
      financePrice: null,
      prices: [],
      category: 'PHONE_USED',
      brand: 'Apple',
      model: 'iPhone 14 Pro',
      storage: '128GB',
      deviceOrigin: 'THAI',
      warrantyExpired: null,
      warrantyExpireDate: null,
      deletedAt: null,
    });
    const list = await catalog.listGroupedByModel({ downAmount: 5000, months: 12 });
    const detail = await preview.preview({
      productId: 'u-paid',
      provider: 'BC',
      months: 12,
      customDownAmount: 5000,
    });
    expect(detail.available).toBe(true);
    expect(list.data[0].downAmount).toBe(5000);
    expect(list.data[0].downAmount).toBe(Math.ceil(detail.downAmount!));
    expect(list.data[0].monthlyPaymentFrom).toBe(Math.ceil(detail.monthlyPayment!));
    expect(list.data[0].installmentMonths).toBe(detail.months);
  });

  it('การ์ดกลุ่ม (มือ 1): เรท 1 คิดจากราคาผ่อนต่ำสุดของกลุ่ม · เงินไม่พอเรท 1 แต่ฟรีดาวน์ → ยังอยู่', async () => {
    prisma.product.groupBy.mockResolvedValue([
      {
        brand: 'Apple',
        model: 'iPhone 14 Pro',
        storage: '128GB',
        category: 'PHONE_NEW',
        deviceOrigin: 'THAI',
        _min: {
          cashPrice: new Prisma.Decimal('14000'),
          installmentPrice: new Prisma.Decimal('15000'),
        },
        _max: { createdAt: new Date('2026-01-01T00:00:00Z') },
        _count: { id: 2 },
      },
    ]);
    prisma.product.findFirst.mockResolvedValue({
      id: 's1',
      gallery: [],
      conditionGrade: null,
      installmentPrice: new Prisma.Decimal('15000'),
      financePrice: null,
      warrantyExpired: null,
      warrantyExpireDate: null,
    });
    const under = await catalog.listGroupedByModel({ condition: 'NEW', downAmount: 2000 });
    expect(under.data).toHaveLength(1);
    expect(under.data[0].kind).toBe('GROUP');
    expect(under.data[0].downAmount).toBe(2300);
    expect(under.data[0].downAtMinimum).toBe(true);
    // เรท 2 จากเครื่องที่การ์ดลิงก์ไป (ราคาผ่อน 15,000 · ฟรีดาวน์) ที่เงิน 2,000 · แบบเครื่องมือพนักงาน:
    // 15,750 − 2,000 = 13,750 ÷ 70% → 20,000 · ยอดจัด 14,000 → 2,610
    expect(under.data[0].rate2).toEqual({ down: 2000, monthly: 2610, months: 12 });

    const enough = await catalog.listGroupedByModel({ condition: 'NEW', downAmount: 2300 });
    expect(enough.data[0].downAmount).toBe(2300);
    expect(enough.data[0].monthlyPaymentFrom).not.toBeNull();
    expect(enough.data[0].downAtMinimum).toBeUndefined();
  });

  it('ไม่ส่งตัวเลขภายใน (ดาวน์ขั้นต่ำที่ใช้ตัดรายการ · ราคาส่ง / ส่วนลดดาวน์ของเรท 2) ออกในคำตอบ', async () => {
    prisma.product.findMany.mockResolvedValue(all());
    const res = await catalog.listGroupedByModel({ downAmount: 2500 });
    for (const item of res.data) {
      expect(Object.keys(item)).not.toContain('rate1MinDown');
      expect(Object.keys(item)).not.toContain('rate2MinDown');
    }
    expect(JSON.stringify(res)).not.toMatch(/gfinSubmitPrice|downDiscount|maxPrice/);
  });

  it('สถานะ ②: เรท 2 คิดที่เงินที่ใส่ · ต่ำกว่าดาวน์ขั้นต่ำเรท 2 → ขั้นต่ำ + ธง', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const above = await catalog.listGroupedByModel({ downAmount: 10000 });
    // 15,750 − (10,000 − 4,200) = 9,950 ÷ 70% → 14,500 · ยอดจัด 10,150 → 1,920
    expect(above.data[0].rate2).toEqual({ down: 10000, monthly: 1920, months: 12 });
    const below = await catalog.listGroupedByModel({ downAmount: 3500 });
    expect(below.data[0].downAmount).toBe(3500);
    expect(below.data[0].downAtMinimum).toBeUndefined();
    expect(below.data[0].rate2).toEqual({ down: 4200, monthly: 2923, months: 12, atMinimum: true });
  });

  it('เรท 2 เท่าดาวน์ขั้นต่ำพอดี → ผลเดียวกับค่าตั้งต้น ไม่มีธง', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const res = await catalog.listGroupedByModel({ downAmount: 4200 });
    expect(res.data[0].rate2).toEqual({ down: 4200, monthly: 2923, months: 12 });
  });

  it('เรท 2 เพดาน: 90% ของราคาขายเรท 2 และดาวน์ที่แจ้ง GFIN ไม่เกิน 80% ของราคาส่ง', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const res = await catalog.listGroupedByModel({ downAmount: 50000 });
    // 90%: 17,900 · GFIN: 0.8 × 22,500 − ส่วนลด 2,600 = 15,400 (ตัวต่ำกว่า)
    // 15,750 − 11,200 = 4,550 ÷ 70% → 6,500 · ยอดจัด 4,550 → 916
    expect(res.data[0].rate2).toEqual({ down: 15400, monthly: 916, months: 12 });
  });

  it('พิมพ์เงินดาวน์แล้ว freeDownCount ยังนับจากแผนค่าตั้งต้น', async () => {
    prisma.product.findMany.mockResolvedValue(all());
    const base = await catalog.listGroupedByModel({});
    const typed = await catalog.listGroupedByModel({ downAmount: 10000 });
    expect(typed.freeDownCount).toBe(base.freeDownCount);
  });

  it('parity: เรท 2 ที่เงินดาวน์ X = หน้ารายละเอียด GFIN ที่ส่ง customDownAmount X (รวมธงขั้นต่ำ)', async () => {
    // paid = ราคาขายเรท 2 = ราคาผ่อน · low2 = ราคาขายเรท 2 (financePrice) ≠ ราคาผ่อน · free = ขั้นต่ำเรท 2 เป็น 0
    for (const unit of [paid(), low2(), free()]) {
      prisma.product.findMany.mockResolvedValue([unit]);
      prisma.product.findFirst.mockResolvedValue({
        id: unit.id,
        installmentPrice: new Prisma.Decimal(String(unit.installmentPrice)),
        financePrice: unit.financePrice,
        prices: [],
        category: unit.category,
        brand: unit.brand,
        model: unit.model,
        storage: unit.storage,
        deviceOrigin: unit.deviceOrigin,
        warrantyExpired: null,
        warrantyExpireDate: null,
        deletedAt: null,
      });
      for (const x of [5000, 3500]) {
        const list = await catalog.listGroupedByModel({ downAmount: x });
        const detail = await preview.preview({
          productId: unit.id,
          provider: 'GFIN',
          customDownAmount: x,
        });
        expect(detail.available).toBe(true);
        expect(list.data).toHaveLength(1);
        expect(list.data[0].rate2).toEqual({
          down: Math.ceil(detail.downAmount!),
          monthly: Math.ceil(detail.monthlyPayment!),
          months: detail.months,
          ...(detail.atMinimum ? { atMinimum: true } : {}),
        });
      }
    }
  });

  it('เรท 2 ที่เงินที่ใส่คิดไม่ได้ (ไม่มีกล่อง) → ดาวน์ขั้นต่ำเรท 2 ยังถูกนับ (ฟรีดาวน์ · ตัดรายการ)', async () => {
    // ยอดจัด ≤ 0 ไม่เกิดกับค่าตั้งจริง (เพดาน GFIN 80%) — จำลองผลของตัวคิดที่คืน { card: null, minDown }
    const actual = gfinQuote.quoteCardRate2;
    const spy = jest
      .spyOn(gfinQuote, 'quoteCardRate2')
      .mockImplementation((ctx, product, salePrice, templateMonths, downAmount) => {
        const quoted = actual(ctx, product, salePrice, templateMonths, downAmount);
        return downAmount !== undefined && quoted
          ? { card: null, minDown: quoted.minDown }
          : quoted;
      });
    try {
      prisma.product.findMany.mockResolvedValue(all());
      const base = await catalog.listGroupedByModel({});
      const low = await catalog.listGroupedByModel({ downAmount: 500 });
      expect(low.freeDownCount).toBe(base.freeDownCount);
      expect(low.freeDownCount).toBe(1);
      // u-free: เรท 1 ขั้นต่ำ 2,300 > 500 แต่เรท 2 ขั้นต่ำ 0 ≤ 500 → ยังอยู่ (ไม่มีกล่องเรท 2)
      expect(ids(low)).toEqual(['u-free']);
      expect(low.data[0].rate2).toBeNull();
      // u-low2 ยังนับด้วยขั้นต่ำเรท 2 (1,000)
      expect(low.overBudgetCount).toBe(3);
      expect(low.nextDownFrom).toBe(1000);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('ListProductsDto.downAmount', () => {
  // ValidationPipe กลางเปิด enableImplicitConversion — จำลองแบบเดียวกัน
  const parse = (raw: Record<string, unknown>) =>
    plainToInstance(ListProductsDto, raw, { enableImplicitConversion: true });
  const messages = (raw: Record<string, unknown>) =>
    validateSync(parse(raw))
      .filter((e) => e.property === 'downAmount')
      .flatMap((e) => Object.values(e.constraints ?? {}));

  it('สตริงตัวเลข → จำนวนเต็มบาท · ไม่ส่ง / สตริงว่าง → undefined (ไม่ใช่ 0 ซึ่งแปลว่าฟรีดาวน์)', () => {
    expect(parse({ downAmount: '5000' }).downAmount).toBe(5000);
    expect(parse({ downAmount: '0' }).downAmount).toBe(0);
    expect(parse({ downAmount: '' }).downAmount).toBeUndefined();
    expect(parse({}).downAmount).toBeUndefined();
    expect(parse({ downAmount: ' ' }).downAmount).toBeUndefined();
    expect(parse({ downAmount: '  5000 ' }).downAmount).toBe(5000);
    expect(messages({ downAmount: '5000' })).toEqual([]);
    expect(messages({ downAmount: '' })).toEqual([]);
    expect(messages({ downAmount: ' ' })).toEqual([]);
  });

  it('ติดลบ / ทศนิยม / ไม่ใช่ตัวเลข / เกินเพดาน → ปฏิเสธด้วยข้อความไทย', () => {
    expect(messages({ downAmount: '-1' })).toContain('เงินดาวน์ต้องไม่ติดลบ');
    expect(messages({ downAmount: '12.5' })).toContain('เงินดาวน์ต้องเป็นจำนวนเต็มบาท');
    expect(messages({ downAmount: 'abc' })).toContain('เงินดาวน์ต้องเป็นจำนวนเต็มบาท');
    expect(messages({ downAmount: '10000000' })).toContain('เงินดาวน์เกินจำนวนที่รับได้');
  });
});
