import { SaleCompletedNotifier } from '../sale-completed-notifier.service';

jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

describe('SaleCompletedNotifier', () => {
  const sale = {
    id: 'sale-1', bundleProductIds: [], saleNumber: 'S-20261026-0012', saleType: 'CASH', netAmount: '28900', branchId: 'br-1',
    branch: { name: 'ลาดพร้าว' }, product: { brand: 'Apple', model: 'iPhone 15', storage: '128GB', imeiSerial: '000000000000000' }, salesperson: { name: 'เอก' },
  };
  it('SC1 loads the sale after commit and notifies sale.completed with branch, product, amount and seller', async () => {
    const prisma = { sale: { findUnique: jest.fn().mockResolvedValue(sale) }, shopSaleEvent: { findUnique: jest.fn().mockResolvedValue(null) } };
    const staffNotify = { notify: jest.fn().mockResolvedValue({ sent: 1 }) };
    await new SaleCompletedNotifier(prisma as never, staffNotify as never).notify('sale-1');
    expect(prisma.sale.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'sale-1' } }));
    expect(staffNotify.notify).toHaveBeenCalledWith('sale.completed', {
      title: 'ขายสดสำเร็จ S-20261026-0012',
      lines: ['สาขา ลาดพร้าว', 'Apple iPhone 15 128GB · 28,900.00 บาท', 'โดย เอก'],
      link: '/sales',
      branchId: 'br-1',
      dedupeKey: 'sale-1',
    });
  });
  it('SC1b seller line uses "ชื่อ นามสกุล (ชื่อเล่น)" (คำตัดสินเจ้าของ 2 ธ.ค. 2569)', async () => {
    const withNick = { ...sale, salesperson: { name: 'เอก ทดสอบ', nickname: 'เอ' } };
    const prisma = { sale: { findUnique: jest.fn().mockResolvedValue(withNick) }, shopSaleEvent: { findUnique: jest.fn().mockResolvedValue(null) } };
    const staffNotify = { notify: jest.fn().mockResolvedValue({ sent: 1 }) };
    await new SaleCompletedNotifier(prisma as never, staffNotify as never).notify('sale-1');
    expect(staffNotify.notify).toHaveBeenCalledWith('sale.completed', expect.objectContaining({
      lines: ['สาขา ลาดพร้าว', 'Apple iPhone 15 128GB · 28,900.00 บาท', 'โดย เอก ทดสอบ (เอ)'],
    }));
  });
  it('restarts a committed SHOP event and hands the snapshot to staff routing only once', async () => {
    const snapshot = { branch: 'ลาดพร้าว', receipt: sale.saleNumber, method: 'CASH',
      devices: [{ model: 'iPhone 15', imei: '000000000000000' }], seller: 'เอก' };
    const event = { id: 'event', saleId: sale.id, kind: 'SALE', branchId: sale.branchId,
      status: 'PENDING', nextAttemptAt: new Date(0), snapshot, amount: { toNumber: () => 28800 } };
    const prisma = { shopSaleEvent: {
      findMany: jest.fn().mockResolvedValue([{ id: event.id }]), findUnique: jest.fn().mockResolvedValue(event),
      updateMany: jest.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 }),
    } };
    const staff = { notify: jest.fn().mockResolvedValue({ recipients: 1, sent: 0, deduped: 0, queued: 1 }) };
    const notifier = new SaleCompletedNotifier(prisma as never, staff as never);
    await notifier.processPending();
    await notifier.processPending();
    expect(staff.notify).toHaveBeenCalledTimes(1);
    expect(staff.notify).toHaveBeenCalledWith('shop.sale', expect.objectContaining({
      dedupeKey: sale.id, lines: expect.arrayContaining(['IMEI 000000000000000', 'ยอดขายที่ทำได้ 28,800.00 บาท']),
    }));
    expect(prisma.shopSaleEvent.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'DONE' }),
    }));
  });
  it('SC2 sale not found / no hub / hub failure → never throws, nothing sent', async () => {
    const staffNotify = { notify: jest.fn().mockRejectedValue(new Error('boom')) };
    await expect(new SaleCompletedNotifier({ sale: { findUnique: jest.fn().mockResolvedValue(null) } } as never, staffNotify as never).notify('x')).resolves.toBeUndefined();
    expect(staffNotify.notify).not.toHaveBeenCalled();
    await expect(new SaleCompletedNotifier({ sale: { findUnique: jest.fn().mockResolvedValue(sale) } } as never, undefined).notify('sale-1')).resolves.toBeUndefined();
    await expect(new SaleCompletedNotifier({ sale: { findUnique: jest.fn().mockResolvedValue(sale) } } as never, staffNotify as never).notify('sale-1')).resolves.toBeUndefined();
  });
});
