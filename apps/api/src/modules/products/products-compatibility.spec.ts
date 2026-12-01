import { ProductsService } from './products.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('POS compatible accessory query', () => {
  it('filters exact declared models before pagination and binds stock to the main device branch', async () => {
    const device = { brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW', branchId: 'b1' };
    const candidates = [
      ...Array.from({ length: 12 }, (_, i) => ({ id: `wrong-${i}`, brand: 'Apple', model: 'iPhone 15 Pro', category: 'ACCESSORY' })),
      { id: 'compatible', brand: 'Apple', model: 'iPhone 14, iPhone 15', category: 'ACCESSORY' },
    ];
    const db = { product: { findFirst: jest.fn().mockResolvedValue(device),
      findMany: jest.fn().mockResolvedValueOnce(candidates).mockResolvedValueOnce([]), count: jest.fn().mockResolvedValue(1) },
      systemConfig: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) } };
    const result = await new ProductsService(db as unknown as PrismaService).findAll({ compatibleWithProductId: 'phone', search: 'ฟิล์ม', limit: 10 });
    expect(db.product.findMany.mock.calls[0][0]).toMatchObject({ where: { branchId: 'b1', category: 'ACCESSORY', status: 'IN_STOCK', deletedAt: null } });
    expect(db.product.findMany.mock.calls[1][0]).toMatchObject({ where: { id: { in: ['compatible'] } }, take: 10 });
    expect(result.total).toBe(1);
  });
  it('scans bounded batches and retains only the requested page while counting every match', async () => {
    const device = { brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW', branchId: 'b1' };
    const candidate = (id: number) => ({ id: String(id), brand: 'Apple', model: 'iPhone 15', category: 'ACCESSORY' });
    const db = { product: { findFirst: jest.fn().mockResolvedValue(device),
      findMany: jest.fn().mockResolvedValueOnce(Array.from({ length: 500 }, (_, i) => candidate(i)))
        .mockResolvedValueOnce([candidate(500)]).mockResolvedValueOnce([]), count: jest.fn() },
      systemConfig: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) } };
    const result = await new ProductsService(db as unknown as PrismaService).findAll({ compatibleWithProductId: 'phone', page: 51, limit: 10 });
    expect(db.product.findMany.mock.calls[0][0].take).toBe(500);
    expect(db.product.findMany.mock.calls[1][0]).toMatchObject({ take: 500, cursor: { id: '499' }, skip: 1 });
    expect(db.product.findMany.mock.calls[2][0]).toMatchObject({ where: { id: { in: ['500'] } }, skip: 0, take: 10 });
    expect(db.product.count).not.toHaveBeenCalled();
    expect(result.total).toBe(501);
  });
  it('refuses a device outside the permitted branch', async () => {
    const db = { product: { findFirst: jest.fn().mockResolvedValue(null) } };
    await expect(new ProductsService(db as unknown as PrismaService).findAll({ compatibleWithProductId: 'phone', branchId: 'allowed' })).rejects.toThrow('ไม่พบสินค้าหลักในสาขานี้');
    expect(db.product.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'phone', deletedAt: null, branchId: 'allowed' } }));
  });
  it('groupCompatible: 12 ชิ้นแบบเดียว + 1 ชิ้นอีกแบบ → 2 แถว แม้ limit 10', async () => {
    const device = { brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW', branchId: 'b1' };
    const acc = (id: string, name: string, day: number) => ({
      id,
      name,
      brand: 'Apple',
      model: 'iPhone 15',
      category: 'ACCESSORY',
      accessoryType: 'FILM',
      accessoryBrand: 'TEST',
      color: null,
      createdAt: new Date(2026, 0, day),
    });
    const candidates = [
      ...Array.from({ length: 12 }, (_, i) => acc(`a${i}`, 'ฟิล์ม ก', 20 - i)),
      acc('b0', 'ฟิล์ม ข', 5),
    ];
    const db = {
      product: {
        findFirst: jest.fn().mockResolvedValue(device),
        findMany: jest
          .fn()
          .mockResolvedValueOnce(candidates)
          .mockResolvedValueOnce([acc('a11', 'ฟิล์ม ก', 9), acc('b0', 'ฟิล์ม ข', 5)]),
        count: jest.fn(),
      },
      systemConfig: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const result = await new ProductsService(db as unknown as PrismaService).findAll({
      compatibleWithProductId: 'phone',
      groupCompatible: true,
      limit: 10,
    });
    expect([...db.product.findMany.mock.calls[1][0].where.id.in].sort()).toEqual(['a11', 'b0']); // ชิ้นที่รับเข้าก่อนสุดของแต่ละแบบ
    expect(result.total).toBe(2);
    expect(result.data.find((p: { id: string }) => p.id === 'a11')).toMatchObject({
      compatibleGroup: { available: 12 },
    });
  });
  it('groupCompatible สแกนเฉพาะชิ้นที่ไม่เคยเสียหาย (POS ไม่ส่งการรับทราบความเสียหายของของแถม) · แบบไม่รวมกลุ่มคงเดิม', async () => {
    const device = { brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW', branchId: 'b1' };
    const makeDb = () => ({
      product: {
        findFirst: jest.fn().mockResolvedValue(device),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn(),
      },
      systemConfig: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    });
    const grouped = makeDb();
    await new ProductsService(grouped as unknown as PrismaService).findAll({
      compatibleWithProductId: 'phone',
      groupCompatible: true,
    });
    expect(grouped.product.findMany.mock.calls[0][0].where).toMatchObject({
      branchId: 'b1',
      category: 'ACCESSORY',
      status: 'IN_STOCK',
      deletedAt: null,
      wasPreviouslyDamaged: false,
    });
    const plain = makeDb();
    await new ProductsService(plain as unknown as PrismaService).findAll({
      compatibleWithProductId: 'phone',
    });
    expect(plain.product.findMany.mock.calls[0][0].where).not.toHaveProperty(
      'wasPreviouslyDamaged',
    );
  });
  it('groupCompatible โดยไม่ระบุสินค้าหลัก → 400', async () => {
    const db = { product: { findFirst: jest.fn(), findMany: jest.fn() } };
    await expect(
      new ProductsService(db as unknown as PrismaService).findAll({ groupCompatible: true }),
    ).rejects.toThrow('การรวมของแถมต้องระบุสินค้าหลัก');
  });
  it('groupCompatible: ตัดหน้าตามแบบ เรียงตามแบบ และข้ามชิ้นตัวแทนที่หายไประหว่างสแกน', async () => {
    const device = { brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW', branchId: 'b1' };
    const acc = (id: string, name: string, day: number) => ({
      id,
      name,
      brand: 'Apple',
      model: 'iPhone 15',
      category: 'ACCESSORY',
      accessoryType: 'FILM',
      accessoryBrand: 'TEST',
      color: null,
      createdAt: new Date(2026, 0, day),
    });
    const candidates = [
      acc('c0', 'ฟิล์ม ค', 3),
      acc('b0', 'ฟิล์ม ข', 2),
      acc('a1', 'ฟิล์ม ก', 4),
      acc('a0', 'ฟิล์ม ก', 1),
    ];
    const db = {
      product: {
        findFirst: jest.fn().mockResolvedValue(device),
        // ชิ้นตัวแทนของ "ฟิล์ม ข" ถูกขาย/ลบระหว่างสแกนกับดึงข้อมูลเต็ม — ข้ามเงียบ ๆ
        findMany: jest
          .fn()
          .mockResolvedValueOnce(candidates)
          .mockResolvedValueOnce([acc('a0', 'ฟิล์ม ก', 1)]),
        count: jest.fn(),
      },
      systemConfig: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const page1 = await new ProductsService(db as unknown as PrismaService).findAll({
      compatibleWithProductId: 'phone',
      groupCompatible: true,
      limit: 2,
    });
    expect(db.product.findMany.mock.calls[1][0]).toMatchObject({
      where: { id: { in: ['a0', 'b0'] } },
      skip: 0,
      take: 2,
    });
    expect(page1.total).toBe(3);
    expect(page1.data).toHaveLength(1);
    expect(page1.data[0]).toMatchObject({
      id: 'a0',
      compatibleGroup: { available: 2, unitIds: ['a0', 'a1'] },
    });
    expect(db.product.count).not.toHaveBeenCalled();

    db.product.findMany
      .mockResolvedValueOnce(candidates)
      .mockResolvedValueOnce([acc('c0', 'ฟิล์ม ค', 3)]);
    const page2 = await new ProductsService(db as unknown as PrismaService).findAll({
      compatibleWithProductId: 'phone',
      groupCompatible: true,
      limit: 2,
      page: 2,
    });
    expect(db.product.findMany.mock.calls[3][0]).toMatchObject({ where: { id: { in: ['c0'] } } });
    expect(page2).toMatchObject({
      total: 3,
      page: 2,
      data: [{ id: 'c0', compatibleGroup: { available: 1, unitIds: ['c0'] } }],
    });
  });
});
