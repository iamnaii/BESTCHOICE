import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { staffDisplayName } from '@installment/shared';
import { reportDayEnd, reportDayStart } from '../../../utils/date.util';
import {
  ADVANCE_SURPLUS_RECEIPT_TYPE,
  INSTALLMENT_MONEY_RECEIPT_TYPES,
} from '../receipt-types.constants';
import { attachReceiptPaymentHistory } from './receipt-payment-history';
import { getReceiptDocumentBalance } from './receipt-document-balance';
import { attachReceiptFeeBreakdowns } from './receipt-fee-breakdown';
import { resolveExchangeCreditSource } from './exchange-credit-source';
import { DEFECT_EXCHANGE_CN_SOURCE } from '../../defect-exchange/defect-exchange-credit';

/** Read-only receipt queries (list, by-contract, by-id, by-number). */
export class ReceiptQueryService {
  constructor(private prisma: PrismaService) {}

  /** List receipts with search, filter, pagination */
  async findAll(filters: {
    search?: string;
    receiptType?: string;
    dateFrom?: string;
    dateTo?: string;
    branchId?: string;
    page?: number;
    limit?: number;
  }) {
    const page = filters.page || 1;
    const limit = Math.min(filters.limit || 20, 200);
    const where: Prisma.ReceiptWhereInput = { deletedAt: null, isVoided: false };

    if (filters.search) {
      where.OR = [
        { receiptNumber: { contains: filters.search, mode: 'insensitive' } },
        { payerName: { contains: filters.search, mode: 'insensitive' } },
        { contract: { contractNumber: { contains: filters.search, mode: 'insensitive' } } },
        { contract: { customer: { phone: { contains: filters.search } } } },
      ];
    }

    if (filters.receiptType) {
      where.receiptType = filters.receiptType;
    }

    if (filters.dateFrom || filters.dateTo) {
      where.paidDate = {};
      if (filters.dateFrom) {
        where.paidDate.gte = reportDayStart(filters.dateFrom);
      }
      if (filters.dateTo) {
        where.paidDate.lte = reportDayEnd(filters.dateTo);
      }
    }

    if (filters.branchId) {
      where.contract = {
        ...(typeof where.contract === 'object' ? where.contract : {}),
        branchId: filters.branchId,
      } as Prisma.ContractWhereInput;
    }

    const [data, total, summary] = await Promise.all([
      this.prisma.receipt.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          contract: {
            select: {
              contractNumber: true,
              customer: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.receipt.count({ where }),
      this.prisma.receipt.aggregate({
        where,
        _sum: { amount: true },
        _count: true,
      }),
    ]);

    // Phase 3 Task 6 — batch-attach the latest CN LINE-delivery status onto
    // CN rows (cnSource != null) so ReceiptsTab can render a
    // ส่งแล้ว/ส่งไม่สำเร็จ/ยังไม่ส่ง chip without an N+1 NotificationLog
    // lookup per row. Only fires when the current page actually has CN rows.
    const cnReceiptIds = data.filter((r) => r.cnSource != null).map((r) => r.id);
    const lastCnDeliveryByReceiptId = new Map<string, { status: string; createdAt: Date }>();
    if (cnReceiptIds.length) {
      const logs = await this.prisma.notificationLog.findMany({
        where: { category: 'CREDIT_NOTE', relatedId: { in: cnReceiptIds } },
        orderBy: { createdAt: 'desc' },
        select: { relatedId: true, status: true, createdAt: true },
      });
      for (const log of logs) {
        if (log.relatedId && !lastCnDeliveryByReceiptId.has(log.relatedId)) {
          lastCnDeliveryByReceiptId.set(log.relatedId, { status: log.status, createdAt: log.createdAt });
        }
      }
    }
    const dataWithCn = data.map((r) => ({
      ...r,
      lastCnDelivery: r.cnSource ? (lastCnDeliveryByReceiptId.get(r.id) ?? null) : undefined,
    }));

    return {
      data: await attachReceiptFeeBreakdowns(this.prisma, dataWithCn),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      summary: {
        totalAmount: summary._sum.amount || 0,
        totalCount: summary._count,
      },
    };
  }

  /** Get receipts for a contract. includeVoided=true → the receipt-level history
   *  modal shows VOIDED rows (struck-through); default false keeps existing callers
   *  unchanged. Attaches issuedByName via one batch lookup (no Receipt→User relation
   *  in schema) — needed for receipts whose payment is null (e.g. EARLY_PAYOFF). */
  async getContractReceipts(contractId: string, includeVoided = false) {
    const receipts = await this.prisma.receipt.findMany({
      where: { contractId, deletedAt: null, ...(includeVoided ? {} : { isVoided: false }) },
      orderBy: { createdAt: 'desc' },
    });
    const ids = [...new Set(receipts.map((r) => r.issuedById).filter(Boolean))];
    const users = ids.length
      ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, nickname: true } })
      : [];
    const nameById = new Map(users.map((u) => [u.id, staffDisplayName(u)]));
    const withFees = await attachReceiptFeeBreakdowns(this.prisma, receipts.map((r) => ({
      ...r, issuedByName: nameById.get(r.issuedById) ?? null,
    })));
    return attachReceiptPaymentHistory(this.prisma, withFees);
  }

  /** Get a single receipt */
  async getReceipt(id: string) {
    const receipt = await this.prisma.receipt.findUnique({
      where: { id },
      include: {
        contract: {
          select: {
            contractNumber: true,
            productDisclosure: true,
            // Money fields for the per-installment VAT breakdown on the PDF
            // (computeInstallmentBreakdown — same rounding as the 2A ledger,
            // per CPA manual: Gross/งวด 1,416.66 + VAT/งวด 99.17 = 1,515.83).
            installmentRoundingPolicy: true,
            totalMonths: true,
            financedAmount: true,
            storeCommission: true,
            interestTotal: true,
            vatAmount: true,
            parentContractId: true,
            parentContract: { select: { contractNumber: true } },
            customer: {
              select: {
                name: true,
                phone: true,
                email: true,
                nationalId: true,
                addressIdCard: true,
                addressCurrent: true,
              },
            },
            branch: {
              select: { id: true, name: true, location: true, phone: true },
            },
            product: {
              select: { id: true, name: true, imeiSerial: true, serialNumber: true },
            },
          },
        },
      },
    });
    if (!receipt || receipt.deletedAt) throw new NotFoundException('ไม่พบใบเสร็จ');

    const company = await this.prisma.companyInfo.findFirst({
      where: { isActive: true, deletedAt: null },
      select: {
        nameTh: true,
        nameEn: true,
        taxId: true,
        address: true,
        phone: true,
        logoUrl: true,
        bankName: true,
        bankAccountName: true,
        bankAccountNumber: true,
      },
    });

    const issuer = await this.prisma.user.findUnique({
      where: { id: receipt.issuedById },
      select: { name: true, nickname: true, role: true },
    });

    // Look up the underlying installment to derive partial-payment context
    // + late-fee/waiver display (fee is VAT-exempt — shown as its own line).
    const payment = receipt.paymentId
      ? await this.prisma.payment.findUnique({
          where: { id: receipt.paymentId },
          select: {
            amountDue: true,
            lateFee: true,
            amountPaid: true,
            status: true,
            lateFeeWaived: true,
            waivedAmount: true,
            waivedReason: true,
          },
        })
      : null;

    // Late fee is displayed on the FIRST receipt of an installment only
    // (owner convention 2026-07-02 — mirrors computeReceiptFeeDisplay on the
    // web). Count earlier non-voided INSTALLMENT-MONEY receipts of the same
    // installment: the web mirror excludes CREDIT_NOTE / RESCHEDULE_FEE /
    // EARLY_PAYOFF / DOWN_PAYMENT, so a reschedule-fee receipt issued before
    // the first real installment receipt must not steal "first receipt"
    // status (it would silently drop the late-fee/waiver lines off the PDF
    // and fold VAT-exempt penalty cash into the VAT base).
    const priorReceiptCount =
      receipt.contractId && receipt.installmentNo != null
        ? await this.prisma.receipt.count({
            where: {
              contractId: receipt.contractId,
              installmentNo: receipt.installmentNo,
              id: { not: receipt.id },
              isVoided: false,
              deletedAt: null,
              receiptType: { in: [...INSTALLMENT_MONEY_RECEIPT_TYPES] },
              createdAt: { lt: receipt.createdAt },
            },
          })
        : 0;

    // Credit note → reference the voided original on the document.
    const voidedRef = receipt.voidedReceiptId
      ? await this.prisma.receipt.findUnique({
          where: { id: receipt.voidedReceiptId },
          select: { receiptNumber: true, paidDate: true },
        })
      : null;

    // 15ข — ใบลดหนี้เปลี่ยนเครื่องอ้างสัญญาใหม่ (ลูกของสัญญานี้) · ใบใช้เครดิตบอกที่มา (ตัดสินตอนพิมพ์ — spec §6)
    const exchangeTarget =
      receipt.receiptType === 'CREDIT_NOTE' && receipt.cnSource === DEFECT_EXCHANGE_CN_SOURCE
        ? await this.prisma.contract.findFirst({
            where: { parentContractId: receipt.contractId, deletedAt: null },
            orderBy: { createdAt: 'desc' },
            select: { contractNumber: true },
          })
        : null;
    const exchangeCreditSource = await resolveExchangeCreditSource(this.prisma, receipt, receipt.contract);

    const [receiptWithFees] = await attachReceiptFeeBreakdowns(this.prisma, [receipt]);
    const [[receiptWithHistory], documentBalance, advanceTargetInstallmentNo] = await Promise.all([
      attachReceiptPaymentHistory(this.prisma, [receiptWithFees]),
      getReceiptDocumentBalance(this.prisma, receipt, {
        financedAmount: receipt.contract.financedAmount,
        storeCommission: receipt.contract.storeCommission,
        interestTotal: receipt.contract.interestTotal,
        vatAmount: receipt.contract.vatAmount,
        installmentRoundingPolicy: receipt.contract.installmentRoundingPolicy,
        totalMonths: receipt.contract.totalMonths,
      }),
      receipt.receiptType === 'CREDIT_NOTE' && receipt.voidedReceiptId
        ? this.voidedAdvanceTarget(receipt.voidedReceiptId)
        : Promise.resolve(null),
    ]);
    // PR4ข: บริบทบน PDF ของใบปรับดิว 6a (เลื่อนนัดชำระ) และใบส่วนเกินลิงก์ชำระ (ยอดโอน / เข้างวด / ใบงวดพี่น้อง) — จาก
    // metadata ของรายการบัญชีต้นทาง เฉพาะสองชนิดนี้ (ใบอื่นไม่โหลดอะไรเพิ่ม)
    const { rescheduleContext, surplusContext, payoffContext } = await this.loadDocumentContext(receipt);
    return {
      ...receiptWithHistory,
      ...documentBalance,
      company,
      issuer,
      payment,
      priorReceiptCount,
      voidedRef,
      advanceTargetInstallmentNo,
      exchangeTarget,
      exchangeCreditSource,
      rescheduleContext,
      surplusContext,
      payoffContext,
    };
  }

  /**
   * PR4ข — บริบทจาก metadata ของรายการบัญชีต้นทาง (`sourceJournalEntryId`):
   *   ใบปรับดิว (`reschedule-collect`): งวดที่เลื่อน · จำนวนวัน · วันครบกำหนดใหม่ (รายการก่อน PR4ข ไม่มี = null ไม่เดา)
   *   ใบส่วนเกินลิงก์ชำระ (`paysolutions-surplus-advance`): refno · ยอดโอน · ยอดที่เข้างวด · งวดที่เงินไปถึง · งวดถัดไปที่จะหัก ·
   *   ใบค่างวดพี่น้องของลิงก์เดียวกัน (transactionRef เดียวกัน · ไม่ถูกยกเลิก)
   */
  private async loadDocumentContext(receipt: {
    receiptType: string;
    sourceJournalEntryId: string | null;
    contractId: string;
    transactionRef: string | null;
    installmentNo: number | null;
  }): Promise<{
    rescheduleContext: { installmentNo: number; daysToShift: number; newDueDate: string | null } | null;
    surplusContext: {
      refno: string | null;
      paidAmount: string | null;
      appliedAmount: string | null;
      installmentNos: number[];
      nextInstallmentNo: number | null;
      siblingReceipts: Array<{ receiptNumber: string; installmentNo: number | null }>;
    } | null;
    /**
     * ใบปิดยอดก่อนกำหนด (ฝ่ายบัญชี 16.1/16.2 · 2026-10-18) — จาก metadata ของ JP4: งวดที่ปิด · ลูกหนี้ตามบัญชี · งวดที่ถึงกำหนดแล้ว
     * (18.1) · % ส่วนลด · เงินของลูกค้าที่หัก + ภาษีที่ออกใบกำกับไปแล้ว · เลขที่ใบ 6a ล่าสุดของสัญญา (เมื่อหักเงินพัก)
     */
    payoffContext: {
      unpaidInstallments: number | null;
      firstNo: number | null;
      lastNo: number | null;
      receivableCleared: string | null;
      dueMonths: number;
      notDueMonths: number;
      discountPct: number | null;
      parkRelief: string | null;
      advanceRelief: string | null;
      creditRelief: string | null;
      advanceVatReversal: string | null;
      parkReceiptNumber: string | null;
    } | null;
  }> {
    const none = { rescheduleContext: null, surplusContext: null, payoffContext: null };
    const isReschedule = receipt.receiptType === 'RESCHEDULE_FEE';
    const isSurplus = receipt.receiptType === ADVANCE_SURPLUS_RECEIPT_TYPE;
    const isPayoff = receipt.receiptType === 'EARLY_PAYOFF';
    if ((!isReschedule && !isSurplus && !isPayoff) || !receipt.sourceJournalEntryId) return none;
    const source = await this.prisma.journalEntry.findUnique({
      where: { id: receipt.sourceJournalEntryId },
      select: { metadata: true },
    });
    const raw = source?.metadata;
    const meta: Record<string, unknown> =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const positiveInt = (v: unknown): number | null =>
      typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null;
    const money = (v: unknown): string | null => {
      if (typeof v !== 'string' && typeof v !== 'number') return null;
      try {
        return new Prisma.Decimal(v).toFixed(2);
      } catch {
        return null;
      }
    };
    if (isPayoff) {
      if (meta.tag !== 'JP4') return none;
      const nonNegativeInt = (v: unknown): number =>
        typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0;
      const parkRelief = money(meta.parkRelief);
      const parkReceipt =
        parkRelief && new Prisma.Decimal(parkRelief).gt(0)
          ? await this.prisma.receipt.findFirst({
              where: {
                contractId: receipt.contractId,
                receiptType: 'RESCHEDULE_FEE',
                isVoided: false,
                deletedAt: null,
              },
              orderBy: { paidDate: 'desc' },
              select: { receiptNumber: true },
            })
          : null;
      return {
        rescheduleContext: null,
        surplusContext: null,
        payoffContext: {
          unpaidInstallments: positiveInt(meta.unpaidInstallments),
          firstNo: positiveInt(meta.firstUnpaidInstallmentNo),
          lastNo: positiveInt(meta.lastUnpaidInstallmentNo),
          receivableCleared: money(meta.receivableCleared),
          dueMonths: nonNegativeInt(meta.dueMonths),
          notDueMonths: nonNegativeInt(meta.notDueMonths),
          discountPct:
            typeof meta.interestDiscountPercent === 'number' && Number.isFinite(meta.interestDiscountPercent)
              ? meta.interestDiscountPercent
              : null,
          parkRelief,
          advanceRelief: money(meta.advanceRelief),
          creditRelief: money(meta.creditRelief),
          advanceVatReversal: money(meta.advanceVatReversal),
          parkReceiptNumber: parkReceipt?.receiptNumber ?? null,
        },
      };
    }
    if (isReschedule) {
      const daysToShift = positiveInt(meta.daysToShift);
      const installmentNo = positiveInt(meta.installmentNo) ?? receipt.installmentNo;
      const newDueDate =
        typeof meta.newDueDate === 'string' && !Number.isNaN(Date.parse(meta.newDueDate))
          ? meta.newDueDate
          : null;
      return {
        rescheduleContext:
          daysToShift && installmentNo ? { installmentNo, daysToShift, newDueDate } : null,
        surplusContext: null,
        payoffContext: null,
      };
    }
    const siblingReceipts = receipt.transactionRef
      ? await this.prisma.receipt.findMany({
          where: {
            contractId: receipt.contractId,
            transactionRef: receipt.transactionRef,
            receiptType: { in: [...INSTALLMENT_MONEY_RECEIPT_TYPES] },
            isVoided: false,
            deletedAt: null,
          },
          select: { receiptNumber: true, installmentNo: true },
          orderBy: { installmentNo: 'asc' },
        })
      : [];
    return {
      rescheduleContext: null,
      payoffContext: null,
      surplusContext: {
        refno: typeof meta.refno === 'string' ? meta.refno : null,
        paidAmount: money(meta.paidAmount),
        appliedAmount: money(meta.appliedAmount),
        installmentNos: Array.isArray(meta.installmentNos)
          ? meta.installmentNos.flatMap((n) => (positiveInt(n) ? [n as number] : []))
          : [],
        nextInstallmentNo: positiveInt(meta.nextInstallmentNo),
        siblingReceipts: siblingReceipts.map((r) => ({
          receiptNumber: r.receiptNumber,
          installmentNo: r.installmentNo,
        })),
      },
    };
  }

  /**
   * ใบลดหนี้ตอนยกเลิกใบเสร็จ (PR3): งวดเป้าหมายของเงินพักค่าปรับดิวในใบที่ถูกยกเลิก — ประวัติการจัดสรรของใบลดหนี้เอง
   * ไม่มี (CREDIT_NOTE ไม่ใช่ใบรับเงิน) จึงอ่านจากใบเดิม เพื่อให้ป้ายแถวเงินรับล่วงหน้าบนใบลดหนี้เท่าใบเดิม
   */
  private async voidedAdvanceTarget(voidedReceiptId: string): Promise<number | null> {
    const voided = await this.prisma.receipt.findUnique({ where: { id: voidedReceiptId } });
    if (!voided) return null;
    const [withHistory] = await attachReceiptPaymentHistory(this.prisma, [voided]);
    return (
      withHistory.installmentAllocations?.find((a) => a.kind === 'RESCHEDULE_ADVANCE')
        ?.installmentNo ?? null
    );
  }

  /**
   * Resolve a customer-facing CN public link (receipts-public.controller.ts,
   * NO auth). Scoped to `cnSource != null` so an ordinary receipt or a legacy
   * void-CN (which never gets a publicToken) can never be served through this
   * public path even if some future bug ever populated `publicToken` on one.
   * Returns null for: unknown token, soft-deleted receipt, non-CN receipt —
   * the caller collapses all of these into one generic 404 (no oracle).
   */
  async findByPublicToken(token: string) {
    const receipt = await this.prisma.receipt.findUnique({
      where: { publicToken: token },
      select: {
        id: true,
        receiptNumber: true,
        cnSource: true,
        publicTokenExpiresAt: true,
        deletedAt: true,
      },
    });
    if (!receipt || receipt.deletedAt || !receipt.cnSource) return null;
    return receipt;
  }

  /** Get receipt by number */
  async getReceiptByNumber(receiptNumber: string) {
    const receipt = await this.prisma.receipt.findUnique({
      where: { receiptNumber },
      include: {
        contract: {
          select: {
            contractNumber: true,
            customer: { select: { name: true } },
            branch: {
              select: {
                id: true,
                name: true,
                location: true,
                phone: true,
              },
            },
            product: {
              select: {
                id: true,
                name: true,
                imeiSerial: true,
                serialNumber: true,
              },
            },
          },
        },
      },
    });
    if (!receipt || receipt.deletedAt) throw new NotFoundException('ไม่พบใบเสร็จ');

    // Get company info
    const company = await this.prisma.companyInfo.findFirst({
      where: { isActive: true, deletedAt: null },
      select: {
        nameTh: true,
        nameEn: true,
        taxId: true,
        address: true,
        phone: true,
        logoUrl: true,
      },
    });

    const [receiptWithFees] = await attachReceiptFeeBreakdowns(this.prisma, [receipt]);
    return { ...receiptWithFees, company };
  }
}
