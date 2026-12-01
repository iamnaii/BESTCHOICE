import { Prisma } from '@prisma/client';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  CustomerPortalService,
  PAYMENT_LINK_DAILY_LIMIT_MESSAGE,
  toCustomerPayoffQuote,
} from './customer-portal.service';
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

  describe('assertPaymentLinkQuota (ย้ายมาจาก LiffApiController — ใช้ทั้ง LINE และหน้าร้าน)', () => {
    beforeEach(() => {
      prisma.paymentLink = { count: jest.fn() };
    });

    it('4 แถวใน 24 ชม. = ผ่าน · นับทุกแถวของสัญญา (รวมแถวติดตาม intent)', async () => {
      prisma.paymentLink.count.mockResolvedValue(4);
      await expect(portal.assertPaymentLinkQuota('con1')).resolves.toBeUndefined();
      const where = prisma.paymentLink.count.mock.calls[0][0].where;
      expect(where.contractId).toBe('con1');
      expect(Date.now() - where.createdAt.gte.getTime()).toBeGreaterThanOrEqual(
        24 * 60 * 60 * 1000 - 1000,
      );
    });

    it('5 แถว = 400 ข้อความเดิมของ LINE', async () => {
      prisma.paymentLink.count.mockResolvedValue(5);
      await expect(portal.assertPaymentLinkQuota('con1')).rejects.toThrow(
        new BadRequestException(PAYMENT_LINK_DAILY_LIMIT_MESSAGE),
      );
      expect(PAYMENT_LINK_DAILY_LIMIT_MESSAGE).toBe(
        'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง',
      );
    });
  });

  it('toCustomerPayoffQuote: คีย์และลำดับเดิมของ LIFF · ไม่มีศัพท์ต้นทุน/กำไร', () => {
    const view = toCustomerPayoffQuote(
      {
        remainingMonths: 12,
        dueMonths: 0,
        discountPct: 50,
        remainingCost: 10697.64,
        grossProfit: 5554.66,
        discountAmount: 2777.33,
        advancePayment: 300,
        advanceBalanceApplied: 500,
        unpaidLateFees: 0,
        totalPayoff: 14612.63,
      },
      'BC-001',
      'สมชาย',
    );
    expect(Object.keys(view)).toEqual([
      'remainingMonths',
      'dueMonths',
      'discountPct',
      'remainingPrincipal',
      'remainingInterest',
      'discount',
      'partiallyPaidCredit',
      'unpaidLateFees',
      'totalPayoff',
      'contractNumber',
      'customerName',
    ]);
    expect(view).toMatchObject({ partiallyPaidCredit: 800, remainingInterest: 5554.66 });
    const negative = toCustomerPayoffQuote(
      {
        remainingMonths: 1,
        dueMonths: 0,
        discountPct: 50,
        remainingCost: 1,
        grossProfit: -3,
        discountAmount: 0,
        advancePayment: 0,
        advanceBalanceApplied: 0,
        unpaidLateFees: 0,
        totalPayoff: 1,
      },
      'X',
      'Y',
    );
    expect(negative.remainingInterest).toBe(0);
  });
});
