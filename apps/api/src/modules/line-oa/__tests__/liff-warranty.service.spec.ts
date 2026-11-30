import { Test } from '@nestjs/testing';
import { LiffWarrantyService } from '../liff-warranty.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { LEGACY_SHOP_LINE_ID_CUTOFF } from '../services/otp-verified-customer';

const PRODUCT = {
  brand: 'Samsung',
  model: 'A16',
  storage: '128GB',
  imeiSerial: 'IMEI-1',
  warrantyExpireDate: null,
};

const future = (days: number) => new Date(Date.now() + days * 86_400_000);
const past = (days: number) => new Date(Date.now() - days * 86_400_000);

describe('LiffWarrantyService.getMyWarranties', () => {
  let service: LiffWarrantyService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue({ id: 'c-1', name: 'นาย ก' }) },
      customerLineLink: { findFirst: jest.fn().mockResolvedValue(null) },
      sale: { findMany: jest.fn().mockResolvedValue([]) },
      contract: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const mod = await Test.createTestingModule({
      providers: [LiffWarrantyService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = mod.get(LiffWarrantyService);
  });

  it('CRM ก้อน 3: getWarrantiesForCustomer ใช้รหัสลูกค้าที่ส่งมาตรง — ไม่ค้นแถว LINE และไม่อ่านลูกค้าซ้ำ', async () => {
    const res = await service.getWarrantiesForCustomer({ id: 'c-shop', name: 'นาย ค' });
    expect(res).toEqual({ linked: true, customerName: 'นาย ค', devices: [] });
    expect(prisma.customerLineLink.findFirst).not.toHaveBeenCalled();
    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
    expect(prisma.sale.findMany.mock.calls[0][0].where.customerId).toBe('c-shop');
    expect(prisma.contract.findMany.mock.calls[0][0].where.customerId).toBe('c-shop');
  });

  it('ยังไม่ผูกบัญชี → linked:false ไม่ throw (หน้าจอจะบอกวิธีผูกเอง)', async () => {
    prisma.customer.findFirst.mockResolvedValue(null);
    const res = await service.getMyWarranties('U-unlinked');
    expect(res).toEqual({ linked: false, customerName: null, devices: [] });
    // ต้องไม่ยิง query อื่นเลยเมื่อยังไม่ผูก
    expect(prisma.sale.findMany).not.toHaveBeenCalled();
  });

  it('Task 22: ตัวตน = แถว OTP (FINANCE) ของ LINE เดียวกันก่อน แล้วอ่านชื่อจากลูกค้าคนนั้น — ไม่ค้น lineIdShop', async () => {
    prisma.customerLineLink.findFirst.mockResolvedValue({ customerId: 'c-otp' });
    prisma.customer.findFirst.mockResolvedValue({ id: 'c-otp', name: 'นาย ข' });
    const res = await service.getMyWarranties('U-verified');
    expect(res).toMatchObject({ linked: true, customerName: 'นาย ข' });
    expect(prisma.customerLineLink.findFirst.mock.calls[0][0].where).toMatchObject({
      lineUserId: 'U-verified',
      channel: 'FINANCE',
      unlinkedAt: null,
    });
    expect(prisma.customer.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.customer.findFirst.mock.calls[0][0].where).toEqual({
      id: 'c-otp',
      deletedAt: null,
    });
    expect(prisma.sale.findMany.mock.calls[0][0].where.customerId).toBe('c-otp');
  });

  it('Task 22: ยังไม่ยืนยัน OTP → สำรองด้วย lineIdShop เฉพาะแถวที่แก้ล่าสุดก่อน Task 20', async () => {
    await service.getMyWarranties('U-shop-1');
    expect(prisma.customer.findFirst.mock.calls[0][0]).toEqual({
      where: {
        lineIdShop: 'U-shop-1',
        deletedAt: null,
        updatedAt: { lt: LEGACY_SHOP_LINE_ID_CUTOFF },
      },
      select: { id: true },
    });
  });

  it('ใบขายที่ผูกสัญญาแล้วต้องถูกกรองออก — ไม่งั้นเครื่องเดียวโผล่สองแถว', async () => {
    await service.getMyWarranties('U-shop-1');
    expect(prisma.sale.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ contractId: null, deletedAt: null }),
      }),
    );
  });

  it('ขายสดที่ยังอยู่ในประกันร้าน → IN_SHOP_WARRANTY + นับวันคงเหลือ', async () => {
    prisma.sale.findMany.mockResolvedValue([
      { createdAt: past(30), shopWarrantyEndDate: future(30), product: PRODUCT },
    ]);
    const res = await service.getMyWarranties('U-shop-1');

    expect(res.linked).toBe(true);
    expect(res.devices).toHaveLength(1);
    expect(res.devices[0].title).toBe('Samsung A16 128GB');
    expect(res.devices[0].status).toBe('IN_SHOP_WARRANTY');
    expect(res.devices[0].shopWarrantyDaysLeft).toBeGreaterThanOrEqual(29);
    expect(res.devices[0].shopWarrantyDaysLeft).toBeLessThanOrEqual(30);
  });

  it('เครื่องใหม่ขายสด (ไม่มีประกันร้าน) แต่ประกันศูนย์ยังอยู่ → IN_MANUFACTURER', async () => {
    prisma.sale.findMany.mockResolvedValue([
      {
        createdAt: past(10),
        shopWarrantyEndDate: null,
        product: { ...PRODUCT, warrantyExpireDate: future(180) },
      },
    ]);
    const res = await service.getMyWarranties('U-shop-1');

    expect(res.devices[0].status).toBe('IN_MANUFACTURER');
    expect(res.devices[0].shopWarrantyDaysLeft).toBeNull();
    expect(res.devices[0].manufacturerWarrantyDaysLeft).toBeGreaterThan(170);
  });

  it('ประกันหมดทุกชั้น → EXPIRED และวันคงเหลือเป็น null ไม่ใช่ติดลบ', async () => {
    prisma.sale.findMany.mockResolvedValue([
      {
        createdAt: past(400),
        shopWarrantyEndDate: past(340),
        product: { ...PRODUCT, warrantyExpireDate: past(30) },
      },
    ]);
    const res = await service.getMyWarranties('U-shop-1');

    expect(res.devices[0].status).toBe('EXPIRED');
    expect(res.devices[0].shopWarrantyDaysLeft).toBeNull();
    expect(res.devices[0].manufacturerWarrantyDaysLeft).toBeNull();
  });

  it('รวมเครื่องจากทั้งใบขายและสัญญาผ่อนในรายการเดียว', async () => {
    prisma.sale.findMany.mockResolvedValue([
      { createdAt: past(5), shopWarrantyEndDate: future(55), product: PRODUCT },
    ]);
    prisma.contract.findMany.mockResolvedValue([
      {
        createdAt: past(100),
        deviceReceivedAt: past(100),
        shopWarrantyEndDate: past(40),
        product: { ...PRODUCT, imeiSerial: 'IMEI-2' },
      },
    ]);
    const res = await service.getMyWarranties('U-shop-1');

    expect(res.devices).toHaveLength(2);
    expect(res.devices.map((d) => d.imeiSerial)).toEqual(['IMEI-1', 'IMEI-2']);
    expect(res.devices[0].status).toBe('IN_SHOP_WARRANTY');
    expect(res.devices[1].status).toBe('EXPIRED');
  });

  it('แถวที่ไม่มีสินค้าผูกอยู่ ต้องถูกตัดทิ้ง ไม่ทำให้ทั้งหน้าพัง', async () => {
    prisma.sale.findMany.mockResolvedValue([
      { createdAt: past(1), shopWarrantyEndDate: null, product: null },
    ]);
    const res = await service.getMyWarranties('U-shop-1');
    expect(res.devices).toEqual([]);
  });

  it('CRM ก้อน 2: กรองสัญญาเฉพาะที่ลูกค้ายังถือเครื่อง และใบขายเฉพาะขายสด/ไฟแนนซ์นอก', async () => {
    prisma.customerLineLink.findFirst.mockResolvedValue({ customerId: 'c-1' });
    await service.getMyWarranties('U-verified');
    expect(prisma.contract.findMany.mock.calls[0][0].where).toEqual({
      customerId: 'c-1',
      deletedAt: null,
      status: { in: ['ACTIVE', 'OVERDUE', 'DEFAULT', 'COMPLETED', 'EARLY_PAYOFF'] },
    });
    expect(prisma.sale.findMany.mock.calls[0][0].where).toEqual({
      customerId: 'c-1',
      contractId: null,
      deletedAt: null,
      saleType: { in: ['CASH', 'EXTERNAL_FINANCE'] },
      product: { category: { in: ['PHONE_NEW', 'PHONE_USED', 'TABLET'] } },
    });
  });

  it('CRM ก้อน 2: อุปกรณ์มีช่องช่วงเปลี่ยนเครื่องและจำนวนวันประกันร้าน', async () => {
    prisma.customerLineLink.findFirst.mockResolvedValue({ customerId: 'c-1' });
    prisma.contract.findMany.mockResolvedValue([
      {
        createdAt: past(3),
        deviceReceivedAt: past(2),
        shopWarrantyStartDate: past(2),
        shopWarrantyEndDate: future(58),
        product: { ...PRODUCT, category: 'PHONE_USED' },
      },
    ]);
    const res = await service.getMyWarranties('U-verified');
    expect(res.devices[0]).toMatchObject({ shopWarrantyDays: 60, exchangeDaysLeft: 5 });
    expect(res.devices[0].exchangeUntil).not.toBeNull();
  });
});
