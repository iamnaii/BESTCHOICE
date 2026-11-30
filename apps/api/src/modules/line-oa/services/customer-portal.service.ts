import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { LiffContractResponse, LiffEarlyPayoffQuote } from '@installment/shared';
import { splitWarrantyTerms } from '@installment/shared';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_WARRANTY_CONTRACT_STATUSES } from '../../customers/services/customer-warranty-ending';
import { loadReceiptTerms } from '../../sales/services/receipt-terms';
import {
  PURCHASE_SALE_SELECT,
  PURCHASE_SALE_WHERE,
  WARRANTY_PRODUCT_SELECT,
  toDeviceWarranty,
  toPurchases,
} from './device-warranty-view';
import { JOURNEY_APPROVAL_SELECT, buildContractJourney } from './contract-journey';
import type { LiffEDocumentKind } from './liff-download-ticket.service';
import { toNum, calcOutstanding, dAdd, dRound } from '../../../utils/decimal.util';
import type { ContractPaymentService } from '../../contracts/contract-payment.service';

export interface LiffHistoryPayment {
  contractNumber: string;
  installmentNo: number;
  amountPaid: number;
  paidDate: string | null;
  paymentMethod: string | null;
  lateFee: number;
  receiptId: string | null;
}
export interface LiffHistoryResponse {
  customer: { name: string };
  payments: LiffHistoryPayment[];
}
export interface LiffProfileResponse {
  name: string;
  phone: string;
  lineDisplayName: string;
  contractCount: number;
  totalPoints: number;
}
export type CustomerReceiptRow = {
  id: string;
  receiptNumber: string;
  receiptType: string;
  amount: number;
  paidDate: string;
  paymentMethod: string | null;
  installmentNo: number | null;
  contractNumber: string;
  hasFile: boolean;
};

/** เพดานลิงก์ชำระต่อสัญญาต่อ 24 ชม. — นับทุกแถว `payment_links` ของสัญญา (ลิงก์ + แถวติดตาม intent) · เดิมอยู่ใน LiffApiController */
export const PAYMENT_LINK_DAILY_LIMIT = 5;
export const PAYMENT_LINK_DAILY_LIMIT_MESSAGE = 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง';

export type CustomerPayoffQuoteSource = Pick<
  Awaited<ReturnType<ContractPaymentService['getEarlyPayoffQuote']>>,
  | 'remainingMonths'
  | 'dueMonths'
  | 'discountPct'
  | 'remainingCost'
  | 'grossProfit'
  | 'discountAmount'
  | 'advancePayment'
  | 'advanceBalanceApplied'
  | 'unpaidLateFees'
  | 'totalPayoff'
>;

/**
 * ยอดปิดของสูตรกลาง → คำของลูกค้า (`LiffEarlyPayoffQuote` ใน shared/liff-types.ts) — ไม่มีศัพท์ต้นทุน/กำไรภายใน · ย้ายมาจาก
 * `LiffApiController.getLiffEarlyPayoffQuote` (หน้าร้านใช้ตัวเดียวกัน) · PR5ข: เงินรับล่วงหน้าถังรวมที่ยอดปิดหักรวมในแถว
 * "หักยอดชำระบางส่วน" ⇒ "ยอดเต็มก่อนหักส่วนลด" บนจอยังเท่ายอดค้างเต็ม
 */
export function toCustomerPayoffQuote(
  quote: CustomerPayoffQuoteSource,
  contractNumber: string,
  customerName: string,
): LiffEarlyPayoffQuote {
  return {
    remainingMonths: quote.remainingMonths,
    dueMonths: quote.dueMonths,
    discountPct: quote.discountPct,
    remainingPrincipal: quote.remainingCost,
    remainingInterest: Math.max(0, quote.grossProfit),
    discount: quote.discountAmount,
    partiallyPaidCredit: dRound(dAdd(quote.advancePayment, quote.advanceBalanceApplied)).toNumber(),
    unpaidLateFees: quote.unpaidLateFees,
    totalPayoff: quote.totalPayoff,
    contractNumber,
    customerName,
  };
}

/**
 * CRM ก้อน 3 — แกนกลางของหน้า "สัญญาของฉัน" ที่รับ**รหัสลูกค้าที่ยืนยันตัวตนแล้ว** (ไม่รู้จัก LINE):
 * - LINE (`LiffApiService`) หาลูกค้าจากแถว OTP (`findOtpVerifiedCustomerId`) แล้วเรียกแกนนี้ — คำตอบรูปเดิมทุกคีย์
 * - หน้าร้าน (`/api/shop/account/*`) ส่งรหัสลูกค้าจาก session ที่ยืนยันด้วยรหัส SMS
 * ข้อมูลต้องห้าม (คะแนน/วงเงินเครดิต · เหตุผล · หมายเหตุพนักงาน · รหัส LINE) ไม่มีใน select ใดของไฟล์นี้ — ตัดที่นี่จุดเดียว
 * ความเป็นเจ้าของ (สัญญา · ใบเสร็จ · ใบขาย) ตรวจด้วยรหัสลูกค้าในคำค้นเสมอ ไม่ใช่ของคนอื่น = 404
 */
@Injectable()
export class CustomerPortalService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Contracts ──────────────────────────────────────

  async getContracts(customerId: string): Promise<LiffContractResponse | null> {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, deletedAt: null },
      select: {
        id: true,
        name: true,
        contracts: {
          // CRM ก้อน 2 — รายการเดียวกับประกัน (สัญญาที่ลูกค้ายังถือเครื่อง)
          where: { status: { in: SHOP_WARRANTY_CONTRACT_STATUSES }, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            contractNumber: true,
            status: true,
            // T4-C5 — surface the dunning stage so the LIFF badge can show
            // the customer where they are in the collection cycle rather
            // than them only finding out via a surprise SMS.
            dunningStage: true,
            sellingPrice: true,
            downPayment: true,
            monthlyPayment: true,
            totalMonths: true,
            createdAt: true,
            deviceReceivedAt: true,
            shopWarrantyStartDate: true,
            shopWarrantyEndDate: true,
            product: { select: { name: true, ...WARRANTY_PRODUCT_SELECT } },
            creditApprovals: JOURNEY_APPROVAL_SELECT,
            payments: {
              orderBy: { installmentNo: 'asc' },
              select: {
                id: true,
                installmentNo: true,
                dueDate: true,
                amountDue: true,
                amountPaid: true,
                lateFee: true,
                status: true,
                paidDate: true,
                paymentMethod: true,
              },
            },
          },
        },
        // CRM ก้อน 2 — เครื่องที่ซื้อสด / ไฟแนนซ์นอก (การ์ดประกัน + ปุ่มดูใบเสร็จ)
        sales: {
          where: PURCHASE_SALE_WHERE,
          orderBy: { createdAt: 'desc' },
          select: PURCHASE_SALE_SELECT,
        },
      },
    });

    if (!customer) return null;

    const now = new Date();
    const warrantyTerms = splitWarrantyTerms(await loadReceiptTerms(this.prisma));

    return {
      customer: { name: customer.name },
      contracts: customer.contracts.map((c) => {
        const totalPaid = c.payments.filter((p) => p.status === 'PAID').length;
        const totalOutstanding = calcOutstanding(c.payments.filter((p) => p.status !== 'PAID'));

        // T4-C5 — compute days past due from the oldest unpaid installment.
        // The LIFF badge uses this number directly; service is the single
        // source of truth so the client never invents a count of its own.
        const oldestUnpaid = c.payments
          .filter((p) => p.status !== 'PAID')
          .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
        const daysOverdue =
          oldestUnpaid && oldestUnpaid.dueDate.getTime() < now.getTime()
            ? Math.floor((now.getTime() - oldestUnpaid.dueDate.getTime()) / 86_400_000)
            : 0;

        return {
          id: c.id,
          contractNumber: c.contractNumber,
          status: c.status,
          dunningStage: c.dunningStage ?? 'NONE',
          daysOverdue,
          product: c.product
            ? `${c.product.brand || ''} ${c.product.model || c.product.name}`.trim()
            : '-',
          sellingPrice: toNum(c.sellingPrice),
          downPayment: toNum(c.downPayment),
          monthlyPayment: toNum(c.monthlyPayment),
          totalMonths: c.totalMonths,
          paidInstallments: totalPaid,
          totalOutstanding: Math.round(totalOutstanding * 100) / 100,
          createdAt: c.createdAt.toISOString(),
          payments: c.payments.map((p) => ({
            installmentNo: p.installmentNo,
            dueDate: p.dueDate.toISOString(),
            amountDue: toNum(p.amountDue),
            amountPaid: toNum(p.amountPaid),
            lateFee: toNum(p.lateFee),
            status: p.status,
            paidDate: p.paidDate ? p.paidDate.toISOString() : null,
            paymentMethod: p.paymentMethod,
          })),
          journey: buildContractJourney(c),
          warranty: toDeviceWarranty(c.product, { contract: c }, now),
        };
      }),
      purchases: toPurchases(customer.sales ?? [], now),
      warrantyTerms,
    };
  }

  // ─── History & Profile ──────────────────────────────

  async getPaymentHistory(customerId: string): Promise<LiffHistoryResponse | null> {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, deletedAt: null },
      select: {
        name: true,
        contracts: {
          where: { deletedAt: null },
          select: {
            contractNumber: true,
            payments: {
              where: { status: 'PAID' },
              orderBy: { paidDate: 'desc' },
              select: {
                id: true,
                installmentNo: true,
                amountPaid: true,
                paidDate: true,
                paymentMethod: true,
                lateFee: true,
              },
            },
          },
        },
      },
    });

    if (!customer) return null;

    // Collect paymentIds to look up receipts in one follow-up query.
    // Receipt has a scalar paymentId (no Prisma back-relation on Payment),
    // so we can't `include` it from the payment tree above.
    const paymentIds = customer.contracts.flatMap((c) => c.payments.map((p) => p.id));
    const receipts = paymentIds.length
      ? await this.prisma.receipt.findMany({
          where: {
            paymentId: { in: paymentIds },
            isVoided: false,
            deletedAt: null,
          },
          select: { id: true, paymentId: true },
        })
      : [];
    const receiptByPaymentId = new Map<string, string>();
    for (const r of receipts) {
      if (r.paymentId) receiptByPaymentId.set(r.paymentId, r.id);
    }

    const payments = customer.contracts.flatMap((c) =>
      c.payments.map((p) => ({
        contractNumber: c.contractNumber,
        installmentNo: p.installmentNo,
        amountPaid: toNum(p.amountPaid),
        paidDate: p.paidDate ? p.paidDate.toISOString() : null,
        paymentMethod: p.paymentMethod,
        lateFee: toNum(p.lateFee),
        receiptId: receiptByPaymentId.get(p.id) ?? null,
      })),
    );

    payments.sort((a, b) => {
      if (!a.paidDate || !b.paidDate) return 0;
      return new Date(b.paidDate).getTime() - new Date(a.paidDate).getTime();
    });

    return { customer: { name: customer.name }, payments };
  }

  async getProfile(customerId: string): Promise<LiffProfileResponse | null> {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, deletedAt: null },
      select: {
        id: true,
        name: true,
        phone: true,
        _count: { select: { contracts: { where: { deletedAt: null } } } },
      },
    });

    if (!customer) return null;

    const pointsAggregate = await this.prisma.loyaltyPoint.aggregate({
      where: { customerId: customer.id, deletedAt: null },
      _sum: { points: true },
    });

    return {
      name: customer.name,
      phone: customer.phone || '-',
      lineDisplayName: '-', // Frontend overlays with LIFF profile displayName
      contractCount: customer._count.contracts,
      totalPoints: pointsAggregate._sum.points ?? 0,
    };
  }

  // ─── Receipts (ย้ายมาจาก LiffApiController.getLiffReceipts) ─────

  async getReceipts(customerId: string): Promise<CustomerReceiptRow[]> {
    const receipts = await this.prisma.receipt.findMany({
      where: {
        contract: { customerId, deletedAt: null },
        isVoided: false,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        receiptNumber: true,
        receiptType: true,
        amount: true,
        paidDate: true,
        paymentMethod: true,
        installmentNo: true,
        fileUrl: true,
        contractId: true,
      },
    });

    // Resolve contract numbers
    const contractIds = [...new Set(receipts.map((r) => r.contractId))];
    const contracts = await this.prisma.contract.findMany({
      where: { id: { in: contractIds } },
      select: { id: true, contractNumber: true },
    });
    const contractMap = new Map(contracts.map((c) => [c.id, c.contractNumber]));

    return receipts.map((r) => ({
      id: r.id,
      receiptNumber: r.receiptNumber,
      receiptType: r.receiptType,
      amount: toNum(r.amount),
      paidDate: r.paidDate.toISOString(),
      paymentMethod: r.paymentMethod,
      installmentNo: r.installmentNo,
      contractNumber: contractMap.get(r.contractId) || '-',
      hasFile: !!r.fileUrl,
    }));
  }

  // ─── Ownership ──────────────────────────────────────

  async findContractForCustomer(contractId: string, customerId: string) {
    return this.prisma.contract.findFirst({
      where: { id: contractId, customerId, deletedAt: null },
    });
  }

  /**
   * เอกสารที่ลูกค้าคนนี้เปิดได้ (สัญญาของตัวเอง / ใบเสร็จที่ยังไม่ยกเลิกของตัวเอง) → id ของ eDocument · ไม่ใช่ของตัวเอง/ไม่มีไฟล์ = 404 ภาษาไทย
   * (Task 22 M-3 เดิม — LINE เรียกผ่าน `LiffApiService.resolveDownloadDocumentId` · หน้าร้านเรียกตรงด้วยรหัสลูกค้าจาก session)
   */
  async resolveDownloadDocumentId(
    customerId: string,
    kind: LiffEDocumentKind,
    resourceId: string,
  ): Promise<string> {
    if (kind === 'contract-document') {
      const contract = await this.findContractForCustomer(resourceId, customerId);
      if (!contract) throw new NotFoundException('ไม่พบสัญญา');
      const doc = await this.prisma.eDocument.findFirst({
        where: { contractId: resourceId, documentType: 'CONTRACT' },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (!doc) throw new NotFoundException('ยังไม่มีเอกสารสัญญา กรุณาติดต่อพนักงาน');
      return doc.id;
    }

    const receipt = await this.prisma.receipt.findFirst({
      where: {
        id: resourceId,
        contract: { customerId, deletedAt: null },
        isVoided: false,
      },
      select: { id: true, fileUrl: true },
    });
    if (!receipt) throw new NotFoundException('ไม่พบใบเสร็จ');
    if (!receipt.fileUrl) {
      throw new NotFoundException('ใบเสร็จนี้ยังไม่มีไฟล์ PDF กรุณาติดต่อพนักงาน 063-134-6356');
    }
    const doc = await this.prisma.eDocument.findFirst({
      where: { fileUrl: receipt.fileUrl },
      select: { id: true },
    });
    if (!doc) throw new NotFoundException('ไม่พบไฟล์ใบเสร็จ กรุณาติดต่อพนักงาน 063-134-6356');
    return doc.id;
  }

  /** ใบเสร็จขายสด/ไฟแนนซ์นอกของลูกค้าคนนี้ (CRM ก้อน 2) · ไม่ใช่ใบของเขา/ใบยกเลิก/ใบของสัญญาผ่อน = 404 */
  async assertOwnSaleReceipt(customerId: string, saleId: string): Promise<void> {
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, customerId, ...PURCHASE_SALE_WHERE },
      select: { id: true },
    });
    if (!sale) throw new NotFoundException('ไม่พบใบเสร็จ');
  }

  /** เพดาน 5 ลิงก์ชำระ/สัญญา/24 ชม. — `liff/create-payment-link` ของ LINE และ `POST /shop/account/pay` ทั้งสองแบบ */
  async assertPaymentLinkQuota(contractId: string): Promise<void> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await this.prisma.paymentLink.count({
      where: { contractId, createdAt: { gte: since } },
    });
    if (recent >= PAYMENT_LINK_DAILY_LIMIT) {
      throw new BadRequestException(PAYMENT_LINK_DAILY_LIMIT_MESSAGE);
    }
  }
}
