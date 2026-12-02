import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StructuredLoggerService } from '../../common/logger';
import { FinanceReceivableStatus, Prisma } from '@prisma/client';
import { RecordReceiveDto, UpdateFinanceReceivableDto } from './dto/finance-receivable.dto';
import { ShopExternalFinanceReceiptTemplate } from '../journal/cpa-templates/shop-external-finance-receipt.template';
import { reportDayEnd, reportDayStart } from '../../utils/date.util';

@Injectable()
export class FinanceReceivableService {
  private readonly structuredLogger = new StructuredLoggerService(FinanceReceivableService.name);
  constructor(
    private prisma: PrismaService,
    private shopExternalFinanceReceiptTemplate: ShopExternalFinanceReceiptTemplate,
  ) {}

  async findAll(filters: {
    status?: FinanceReceivableStatus;
    financeCompany?: string;
    branchId?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
    externalFinanceCompanyId?: string;
    brokenPromiseOnly?: boolean;
  }) {
    const { status, financeCompany, branchId, search, startDate, endDate, page = 1, limit = 20, externalFinanceCompanyId, brokenPromiseOnly } = filters;
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));

    const where: Prisma.FinanceReceivableWhereInput = { deletedAt: null };
    if (status) where.status = status;
    if (financeCompany) where.financeCompany = financeCompany;
    if (branchId) where.branchId = branchId;
    if (externalFinanceCompanyId) where.externalFinanceCompanyId = externalFinanceCompanyId;
    if (startDate || endDate) {
      where.expectedDate = {};
      if (startDate) where.expectedDate.gte = reportDayStart(startDate);
      if (endDate) where.expectedDate.lte = reportDayEnd(endDate);
    }
    if (brokenPromiseOnly) {
      where.contactLogs = {
        some: {
          promisedBrokenAt: { not: null },
          promisedKeptAt: null,
          deletedAt: null,
        },
      };
    }
    if (search) {
      where.OR = [
        { financeRefNumber: { contains: search, mode: 'insensitive' } },
        { bankRef: { contains: search, mode: 'insensitive' } },
        { sale: { saleNumber: { contains: search, mode: 'insensitive' } } },
        { sale: { customer: { name: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.financeReceivable.findMany({
        where,
        include: {
          sale: {
            select: {
              id: true, saleNumber: true, saleType: true,
              sellingPrice: true, netAmount: true, financeCompany: true,
              financeAmount: true, downPaymentAmount: true, createdAt: true,
              customer: { select: { id: true, name: true, phone: true } },
              product: { select: { id: true, name: true, brand: true } },
              salesperson: { select: { id: true, name: true, nickname: true } },
            },
          },
          branch: { select: { id: true, name: true } },
          recordedBy: { select: { id: true, name: true, nickname: true } },
        },
        orderBy: { expectedDate: 'asc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.financeReceivable.count({ where }),
    ]);

    return { data, total, page: safePage, limit: safeLimit };
  }

  async findOne(id: string) {
    const record = await this.prisma.financeReceivable.findFirst({
      where: { id, deletedAt: null },
      include: {
        sale: {
          include: {
            customer: { select: { id: true, name: true, phone: true } },
            product: { select: { id: true, name: true, brand: true } },
            salesperson: { select: { id: true, name: true, nickname: true } },
          },
        },
        branch: { select: { id: true, name: true } },
        recordedBy: { select: { id: true, name: true, nickname: true } },
      },
    });
    if (!record) throw new NotFoundException('ไม่พบรายการเงินรับจากไฟแนนซ์');
    return record;
  }

  async recordReceive(id: string, dto: RecordReceiveDto, recordedById: string) {
    const record = await this.prisma.financeReceivable.findFirst({ where: { id, deletedAt: null } });
    if (!record) throw new NotFoundException('ไม่พบรายการเงินรับจากไฟแนนซ์');
    if (record.status === 'RECEIVED') {
      throw new BadRequestException('รายการนี้ได้รับเงินครบแล้ว');
    }

    const receivedAmount = new Prisma.Decimal(dto.receivedAmount);
    const netExpected = record.netExpectedAmount;
    const receivedDate = new Date(dto.receivedDate);

    const status: FinanceReceivableStatus = receivedAmount.gte(netExpected) ? 'RECEIVED' : 'PARTIALLY_RECEIVED';

    // ── ลงบัญชีฝั่ง SHOP เมื่อไฟแนนซ์ **ภายนอก** โอนเงินมา (C1) ──────────────
    //
    // `receivedAmount` เป็นการ **เซ็ตทับ** ไม่ใช่บวกสะสม ⇒ JE ต้องลงเฉพาะ **ส่วนต่าง**
    // ไม่งั้นการบันทึกรับเงินรอบสอง (บางส่วน → ครบ) จะนับเงินซ้ำทั้งก้อน
    //
    // ค่าธรรมเนียมลงเมื่อ **ปิดยอดครบ** เท่านั้น — ลงตอนรับบางส่วนจะล้างลูกหนี้เกินสัดส่วน
    // (template ล้าง `received + fee` ออกจาก S11-3101 เสมอ)
    //
    // ลูกหนี้ภายในเครือ (BESTCHOICE FINANCE) ล้างผ่านรอบจ่าย INTER-CO อยู่แล้ว
    // ⇒ ห้ามโพสต์ใบนี้ให้ ไม่งั้นล้างซ้ำสองทาง (template throw ถ้าเผลอเรียก)
    const isExternal =
      record.externalFinanceCompanyId != null && record.financeCompany !== 'BESTCHOICE FINANCE';
    const prevReceived = record.receivedAmount ?? new Prisma.Decimal(0);
    const deltaReceived = receivedAmount.minus(prevReceived);
    const feeThisTime =
      status === 'RECEIVED' ? (record.commissionAmount ?? new Prisma.Decimal(0)) : new Prisma.Decimal(0);

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.financeReceivable.update({
        where: { id },
        data: {
          receivedAmount,
          receivedDate,
          bankRef: dto.bankRef,
          note: dto.note ?? record.note,
          status,
          recordedById,
        },
        include: {
          sale: { select: { saleNumber: true } },
          branch: { select: { name: true } },
        },
      });

      // mark open PROMISED logs as kept if receivedDate <= promisedDate
      await tx.financeReceivableContactLog.updateMany({
        where: {
          financeReceivableId: id,
          deletedAt: null,
          result: 'PROMISED',
          promisedKeptAt: null,
          promisedBrokenAt: null,
          promisedDate: { gte: receivedDate },
        },
        data: { promisedKeptAt: receivedDate },
      });

      // โพสต์ JE ใน tx เดียวกับการบันทึกรับเงิน — ล้มก็ไม่มีสถานะครึ่ง ๆ
      // คืน null เงียบ ๆ เมื่อผังยังไม่มีบัญชี S11-3101/S51-1106 (การรับเงินต้องไม่ล่ม)
      if (isExternal && (deltaReceived.gt(0) || feeThisTime.gt(0))) {
        await this.shopExternalFinanceReceiptTemplate.execute(
          {
            idempotencyKey: `shop-ext-finance-receipt:${id}:${prevReceived.toFixed(2)}->${receivedAmount.toFixed(2)}`,
            financeReceivableId: id,
            saleId: record.saleId,
            isExternal: true,
            depositAccountCode: dto.depositAccountCode ?? 'S11-1201',
            receivedAmount: deltaReceived.gt(0) ? deltaReceived : new Prisma.Decimal(0),
            feeAmount: feeThisTime,
            financeCompany: record.financeCompany,
            postedAt: receivedDate,
          },
          tx,
        );
      }

      return result;
    });

    this.structuredLogger.log('financeReceivable.received', {
      financeReceivableId: id,
      financeCompany: record.financeCompany,
      branchId: record.branchId,
      expectedAmount: Number(record.netExpectedAmount),
      receivedAmount: dto.receivedAmount,
      status,
      bankRef: dto.bankRef ?? null,
      recordedById,
    });
    return updated;
  }

  async update(id: string, dto: UpdateFinanceReceivableDto) {
    const record = await this.prisma.financeReceivable.findFirst({ where: { id, deletedAt: null } });
    if (!record) throw new NotFoundException('ไม่พบรายการเงินรับจากไฟแนนซ์');

    const data: Prisma.FinanceReceivableUpdateInput = {};
    if (dto.financeRefNumber !== undefined) data.financeRefNumber = dto.financeRefNumber;
    if (dto.expectedDate !== undefined) data.expectedDate = new Date(dto.expectedDate);
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.note !== undefined) data.note = dto.note;

    if (dto.commissionRate !== undefined) {
      const sale = await this.prisma.sale.findUnique({ where: { id: record.saleId }, select: { gfinCalculation: true } });
      if (sale?.gfinCalculation) throw new BadRequestException('ค่าธรรมเนียมและยอดโอน GFIN คำนวณไว้ตอนขายแล้ว ไม่สามารถเปลี่ยนด้วยอัตราหักค่าธรรมเนียมทั่วไป');
      const rate = new Prisma.Decimal(dto.commissionRate);
      const commissionAmount = record.expectedAmount.mul(rate);
      const netExpected = record.expectedAmount.sub(commissionAmount);
      data.commissionRate = rate;
      data.commissionAmount = commissionAmount;
      data.netExpectedAmount = netExpected;
    }

    return this.prisma.financeReceivable.update({
      where: { id },
      data,
      include: {
        sale: { select: { saleNumber: true } },
        branch: { select: { name: true } },
      },
    });
  }

  async getSummary(branchId?: string) {
    const where: Prisma.FinanceReceivableWhereInput = { deletedAt: null };
    if (branchId) where.branchId = branchId;

    const records = await this.prisma.financeReceivable.findMany({
      where,
      select: { status: true, netExpectedAmount: true, receivedAmount: true },
    });

    const summary = {
      totalPending: 0, totalReceived: 0, totalOverdue: 0, totalDisputed: 0,
      pendingAmount: new Prisma.Decimal(0), receivedAmount: new Prisma.Decimal(0),
      overdueAmount: new Prisma.Decimal(0), disputedAmount: new Prisma.Decimal(0),
    };

    for (const r of records) {
      switch (r.status) {
        case 'PENDING': case 'PARTIALLY_RECEIVED':
          summary.totalPending++;
          summary.pendingAmount = summary.pendingAmount.add(r.netExpectedAmount.sub(r.receivedAmount ?? new Prisma.Decimal(0)));
          break;
        case 'RECEIVED':
          summary.totalReceived++;
          summary.receivedAmount = summary.receivedAmount.add(r.receivedAmount ?? new Prisma.Decimal(0));
          break;
        case 'OVERDUE':
          summary.totalOverdue++;
          summary.overdueAmount = summary.overdueAmount.add(r.netExpectedAmount.sub(r.receivedAmount ?? new Prisma.Decimal(0)));
          break;
        case 'DISPUTED':
          summary.totalDisputed++;
          summary.disputedAmount = summary.disputedAmount.add(r.netExpectedAmount);
          break;
      }
    }

    return summary;
  }

  async getFinanceCompanies() {
    const companies = await this.prisma.financeReceivable.findMany({
      where: { deletedAt: null },
      select: { financeCompany: true },
      distinct: ['financeCompany'],
      orderBy: { financeCompany: 'asc' },
    });
    return companies.map((c) => c.financeCompany);
  }
}
