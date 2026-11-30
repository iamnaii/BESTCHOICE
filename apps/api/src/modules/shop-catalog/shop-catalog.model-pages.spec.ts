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

  beforeEach(async () => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        groupBy: jest.fn(async (args: { by: string[]; where?: unknown }) =>
          isInStockQuery(args) ? inStockRows : registryRows,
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
      ([args]: [{ by: string[]; where?: unknown }]) => !isInStockQuery(args),
    );
    expect(registryCall.by).toEqual(['model', 'category']);
    expect(registryCall.where).toEqual(
      productReadinessWhere({ requireInStock: false, excludeDemo: false }),
    );
  });

  it('getModelPage: การ์ดของรุ่น + สรุป + รุ่นใกล้เคียง', async () => {
    const spy = jest
      .spyOn(service, 'listGroupedByModel')
      .mockResolvedValue(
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

  it.each(['iPhone-15', '../etc', ''])(
    'getModelPage(%s) รูปแบบผิด = null โดยไม่แตะฐานข้อมูล',
    async (slug) => {
      expect(await service.getModelPage(slug)).toBeNull();
      expect(prisma.product.groupBy).not.toHaveBeenCalled();
    },
  );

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
