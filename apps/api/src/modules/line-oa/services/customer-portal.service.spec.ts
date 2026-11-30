import { Prisma } from '@prisma/client';
import { NotFoundException } from '@nestjs/common';
import { CustomerPortalService } from './customer-portal.service';
import type { PrismaService } from '../../../prisma/prisma.service';

describe('CustomerPortalService (unit)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  let portal: CustomerPortalService;

  beforeEach(() => {
    prisma = {
      customer: { findFirst: jest.fn() },
      contract: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
      receipt: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
      eDocument: { findFirst: jest.fn() },
      sale: { findFirst: jest.fn() },
      loyaltyPoint: { aggregate: jest.fn().mockResolvedValue({ _sum: { points: null } }) },
    };
    portal = new CustomerPortalService(prisma as PrismaService);
  });

  it('getReceipts: ใบของลูกค้าคนนี้ที่ไม่ยกเลิก 50 ใบล่าสุด + เลขสัญญา + hasFile', async () => {
    prisma.receipt.findMany.mockResolvedValue([
      {
        id: 'r1',
        receiptNumber: 'RT-1',
        receiptType: 'INSTALLMENT',
        amount: new Prisma.Decimal('1515.83'),
        paidDate: new Date('2026-11-01T03:00:00.000Z'),
        paymentMethod: 'CASH',
        installmentNo: 1,
        fileUrl: 'f.pdf',
        contractId: 'c1',
      },
    ]);
    prisma.contract.findMany.mockResolvedValue([{ id: 'c1', contractNumber: 'BC-1' }]);
    const rows = await portal.getReceipts('cust1');
    expect(prisma.receipt.findMany.mock.calls[0][0]).toMatchObject({
      where: { contract: { customerId: 'cust1', deletedAt: null }, isVoided: false },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    expect(rows).toEqual([
      {
        id: 'r1',
        receiptNumber: 'RT-1',
        receiptType: 'INSTALLMENT',
        amount: 1515.83,
        paidDate: '2026-11-01T03:00:00.000Z',
        paymentMethod: 'CASH',
        installmentNo: 1,
        contractNumber: 'BC-1',
        hasFile: true,
      },
    ]);
  });

  it('findContractForCustomer: ต้องเป็นของลูกค้าคนนี้และไม่ถูกลบ', async () => {
    await portal.findContractForCustomer('con1', 'cust1');
    expect(prisma.contract.findFirst).toHaveBeenCalledWith({
      where: { id: 'con1', customerId: 'cust1', deletedAt: null },
    });
  });

  it('resolveDownloadDocumentId: สัญญาของคนอื่น = 404 ไม่พบสัญญา (ไม่ค้นเอกสาร)', async () => {
    prisma.contract.findFirst.mockResolvedValue(null);
    await expect(
      portal.resolveDownloadDocumentId('cust1', 'contract-document', 'con-x'),
    ).rejects.toThrow(new NotFoundException('ไม่พบสัญญา'));
    expect(prisma.eDocument.findFirst).not.toHaveBeenCalled();
  });

  it('assertOwnSaleReceipt: ใบขายของคนอื่น = 404 ไม่พบใบเสร็จ', async () => {
    prisma.sale.findFirst.mockResolvedValue(null);
    await expect(portal.assertOwnSaleReceipt('cust1', 'sale-x')).rejects.toThrow('ไม่พบใบเสร็จ');
    expect(prisma.sale.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'sale-x',
      customerId: 'cust1',
    });
  });
});
