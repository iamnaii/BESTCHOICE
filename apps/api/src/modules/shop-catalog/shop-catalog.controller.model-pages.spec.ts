// apps/api/src/modules/shop-catalog/shop-catalog.controller.model-pages.spec.ts
import { NotFoundException } from '@nestjs/common';
import { ShopCatalogController } from './shop-catalog.controller';

describe('ShopCatalogController — หน้ารุ่น', () => {
  const catalog = {
    listModelPages: jest
      .fn()
      .mockResolvedValue([
        { slug: 'iphone-15', model: 'iPhone 15', everNew: true, everUsed: true },
      ]),
    getModelPage: jest.fn(),
    stockLabelFor: jest.fn().mockReturnValue({ display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' }),
  };
  const controller = new ShopCatalogController(catalog as any, {} as any);

  beforeEach(() => catalog.getModelPage.mockReset());

  it('GET model-pages คืนรายชื่อรุ่น', async () => {
    expect(await controller.modelPages()).toEqual([
      { slug: 'iphone-15', model: 'iPhone 15', everNew: true, everUsed: true },
    ]);
  });

  it('GET model-pages/:slug ใส่ป้ายสต๊อกให้การ์ดแบบเดียวกับหน้าสินค้าทั้งหมด', async () => {
    catalog.getModelPage.mockResolvedValue({
      slug: 'iphone-15',
      items: [{ id: 'u1', kind: 'UNIT', stockCount: 1 }],
    });
    const res = await controller.modelPage('iphone-15');
    expect(catalog.getModelPage).toHaveBeenCalledWith('iphone-15');
    expect(res.items).toEqual([
      {
        id: 'u1',
        kind: 'UNIT',
        stockCount: 1,
        stock: { display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' },
      },
    ]);
  });

  it('ไม่พบรุ่น = 404 ภาษาไทย', async () => {
    catalog.getModelPage.mockResolvedValue(null);
    await expect(controller.modelPage('iphone-99')).rejects.toThrow(
      new NotFoundException('ไม่พบรุ่นนี้'),
    );
  });
});
