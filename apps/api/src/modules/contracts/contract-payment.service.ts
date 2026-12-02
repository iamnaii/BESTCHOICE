import { managedShopSettlement } from './managed-shop-settlement';
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
  Inject,
  forwardRef,
  ForbiddenException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ProductsService } from '../products/products.service';
import { ReceiptsService } from '../receipts/receipts.service';
import { JournalAutoService } from '../journal/journal-auto.service';
import { EarlyPayoffJP4Template } from '../journal/cpa-templates/early-payoff-jp4.template';
import { ShopCollectSettlementTemplate } from '../journal/cpa-templates/shop-collect-settlement.template';
import { ShopCollectShopLegs } from '../journal/cpa-templates/shop-collect-shop-legs.template';
import { shopCollectShopBalance } from '../interco-settlement/interco-typed-balance';
import { EclStageReverseTemplate } from '../journal/cpa-templates/ecl-stage-reverse.template';
import { Vat60dayReversalTemplate } from '../journal/cpa-templates/vat-60day-reversal.template';
import { glContractBalance } from '../journal/gl-contract-balance';
import {
  EARLY_PAYOFF_ROUNDING_TOLERANCE,
  buildEarlyPayoffJournal,
  earlyPayoffExcessDescription,
} from '../journal/compute-early-payoff-je';
import { emitDeferredWarnings, type DeferredWarning } from '../journal/deferred-warning';
import { ADVANCE_VAT_CONSUME_DESCRIPTION, ADVANCE_VAT_META } from '../journal/advance-vat';
import { computeInstallmentBreakdown } from '../journal/compute-installment-breakdown';
import { reconstructPriorCleared } from '../journal/reconstruct-prior';
import { earlyPayoffReceiptTax, ReceiptTaxBreakdown } from '../journal/receipt-tax-breakdown';
import { remainingInstallmentVat } from '../journal/early-payoff-receipt-vat';
import { computePayoffQuote, countNotDueInstallments, PayoffQuoteResult } from './compute-payoff-quote';
import { JourneyEntryWriter } from '../customer-journey/journey-entry-writer.service';
import { journeyDedupeKey } from '../customer-journey/journey-data-schemas';
import { Decimal } from '@prisma/client/runtime/library';
import { isJournalBalanced } from '../journal/journal-balance';
import { validatePeriodOpen } from '../../utils/period-lock.util';
import {
  assertNoPendingBankRefund,
  type PendingBankRefundAudience,
} from '../refunds/pending-bank-refund';
import { isFutureBkkDay } from '../../utils/date.util';
import { EarlyPayoffDto, ShopCollectSettlementDto } from './dto/contract.dto';
import {
  consumePaymentApproval,
  type PaymentApprovalContext,
  canonical,
} from '../payments/services/payment-approval-request.util';
import { d, dAdd, dSub, dRound, dClose } from '../../utils/decimal.util';
import { reportReceiptIssueFailure } from '../receipts/services/receipt-issue-alert';
import { GatewayPayoffMismatchError, type GatewayMatchAuthorization } from './early-payoff-gateway';
import { onDomainCommit } from '../employee-access/access-execution-context';
import {
  assertUnmanagedPayoffActor,
  managedPayoffExecution,
  lockPayoffPeriod,
  ManagedPayoffExecution,
} from './managed-payoff-execution';

/**
 * ปิดสัญญาด้วยสลิปที่ตรวจแล้ว (คำสั่งเจ้าของ 2026-09-24: "ยอดตรงกับสลิป ปิดยอดได้เลยไม่ต้องอนุมัติ")
 * — ทางเข้าที่สองของ earlyPayoff() คู่กับคิวอนุมัติ. ผู้เรียก (EarlyPayoffSlipService) ตรวจ 5 ข้อ
 * และเซ็นตั๋วไว้แล้ว; ใน tx ยังตรวจซ้ำว่ายอดปิดสดยังตรง + ลายนิ้วมือสลิปยังไม่ถูกใช้ (unique)
 */
export interface SlipMatchAuthorization {
  /** key ในที่เก็บไฟล์ (เก็บลง PaymentEvidence.imageUrl เหมือนบอท) */
  imageKey: string;
  /** ลายนิ้วมือสลิป — สูตรเดียวกับบอท (slip-checks.slipFingerprint) */
  hash: string;
  /** ยอดที่อ่านได้จากสลิป — ต้องเท่ายอดปิดสด ±0.01 */
  amount: number;
  refNo: string | null;
  bankName: string | null;
  date: string | null;
  confidence: number;
}

/**
 * คำขออนุมัติปิดยอดอนุมัติ "ตัวเงิน" ของ quote (PR5): ทุกฟิลด์ยกเว้น `journalPreview` — ยอดที่ลูกค้าจ่าย ส่วนลด %
 * งวดคงเหลือ ฯลฯ มาจากตารางงวดและคอลัมน์สัญญา ส่วนรายการบัญชีใน preview อ่านยอดในบัญชี จึงเปลี่ยนได้เมื่อรอบตั้งลูกหนี้งวด
 * (2A) ลงระหว่างส่งคำขอกับกดอนุมัติ ทั้งที่ยอดเงินเท่าเดิม · รายการที่ลงสร้างจากยอดในบัญชีในธุรกรรมตอนทำรายการ
 * (`buildEarlyPayoffJournal`) — snapshot ของคำขอยังเก็บทั้งก้อนเหมือนเดิม.
 */
function earlyPayoffApprovalMoney(summary: unknown): unknown {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) return summary;
  return Object.fromEntries(Object.entries(summary).filter(([key]) => key !== 'journalPreview'));
}

type PayoffAmounts = Pick<
  PayoffQuoteResult,
  | 'totalRemaining'
  | 'advancePayment'
  | 'remainingBalance'
  | 'remainingExVat'
  | 'remainingCost'
  | 'grossProfit'
  | 'notDueMonths'
  | 'dueMonths'
  | 'discountableMonths'
  | 'discountBase'
  | 'discountAmount'
  | 'unpaidLateFees'
  | 'totalPayoff'
  | 'rescheduleAdvanceApplied'
  | 'advanceBalanceApplied'
> & { monthlyPayment: number; remainingMonths: number; discountPct: number };
type PayoffJournalPreview = {
  lines: {
    accountCode: string;
    accountName: string;
    debit: string;
    credit: string;
    description: string;
  }[];
  totalDebit: string;
  totalCredit: string;
  isBalanced: boolean;
};

@Injectable()
export class ContractPaymentService {
  private readonly logger = new Logger(ContractPaymentService.name);
  // 2026-10-17 — กลับ VAT บังคับ 60 วัน (21-2103) ของงวดที่ถูกตั้งไว้ขณะสัญญายังเดิน ตอนปิดยอดก่อนกำหนด (เดิมมีเฉพาะใน
  // EarlyPayoffJP4Template ซึ่งไม่มีผู้เรียกใน production). สร้างภายในเพราะ spec 10 ไฟล์ `new` service นี้ด้วยมือ
  private readonly vat60Reversal: Vat60dayReversalTemplate;

  constructor(
    private prisma: PrismaService,
    private productsService: ProductsService,
    private journalAutoService: JournalAutoService,
    private earlyPayoffJP4Template: EarlyPayoffJP4Template,
    private shopCollectSettlementTemplate: ShopCollectSettlementTemplate,
    // forwardRef: ContractsModule → ReceiptsModule → LineOaModule → ContractsModule cycle.
    @Inject(forwardRef(() => ReceiptsService))
    private receiptsService: ReceiptsService,
    // C1 (2026-07-30): releases any leftover 11-2102 ECL allowance on early payoff.
    private eclStageReverseTemplate: EclStageReverseTemplate,
    // การเดินทางของลูกค้า (2026-09-24): เขียน EARLY_PAYOFF หลัง commit — optional เพื่อให้ spec ที่ new ด้วยมือ 10 ไฟล์ไม่ต้องส่ง
    @Optional() private journeyEntries?: JourneyEntryWriter,
  ) {
    this.vat60Reversal = new Vat60dayReversalTemplate(journalAutoService, prisma);
  }

  /**
   * F-3-027 part 2/3 follow-up: Resolve FINANCE companyId for HP installment
   * journal entries triggered by early payoff. Mirrors PaymentsService helper —
   * payments on installment contracts post to FINANCE-side accounts and must
   * pass companyId explicitly (Task 9 will validate via allowedCompanies).
   */
  private async resolveFinanceCompanyId(): Promise<string> {
    const financeCompany = await this.prisma.companyInfo.findFirst({
      where: { companyCode: 'FINANCE', deletedAt: null },
      select: { id: true },
    });
    if (!financeCompany) {
      throw new InternalServerErrorException('FINANCE company not configured');
    }
    return financeCompany.id;
  }

  /**
   * Phase A.1b: Resolve SHOP companyId for the SHOP-side commission JE leg
   * triggered by early payoff. Returns null if SHOP not configured —
   * JournalAutoService will skip the commission entry rather than fail.
   */
  private async resolveShopCompanyId(): Promise<string | null> {
    const shop = await this.prisma.companyInfo.findFirst({
      where: { companyCode: 'SHOP', deletedAt: null },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    return shop?.id ?? null;
  }

  async getSchedule(id: string) {
    await this.findOne(id);
    return this.prisma.payment.findMany({
      where: { contractId: id, deletedAt: null },
      orderBy: { installmentNo: 'asc' },
    });
  }

  /**
   * ค่าปรับค้างที่ "ยังไม่เคยลง Cr 42-1103" (NETTED) — สำหรับขา JE ปิดยอดเท่านั้น.
   *
   * 2B partial (FEE-FIRST, PR #1313) ลงรายได้ค่าปรับตอนรับเงินโดยไม่ reset
   * Payment.lateFee — ค่าดิบใน DB จึงรวมค่าปรับที่รับรู้รายได้ไปแล้ว. ขา JE ต้อง
   * หักส่วนที่ลงแล้วออก (reconstruct จาก JE เดิม — กลไกเดียวกับ
   * payment-receipt.template) ไม่งั้น Cr 42-1103 ถูกลงซ้ำ.
   *
   * หมายเหตุ: ยอดเก็บลูกค้า (quote.totalPayoff/unpaidLateFees) ใช้ค่าดิบต่อไป —
   * ถูกต้องแล้ว: เงินค่าปรับที่จ่ายผ่าน partial อยู่ใน amountPaid ซึ่งสูตร quote
   * หักเป็น advance อยู่แล้ว จึงหักลบกันเองพอดี.
   */
  private async computeUnbookedLateFees(
    client: Prisma.TransactionClient | PrismaService,
    contract: {
      id: string;
      financedAmount: Prisma.Decimal;
      storeCommission: Prisma.Decimal | null;
      interestTotal: Prisma.Decimal;
      vatAmount: Prisma.Decimal | null;
      installmentRoundingPolicy?: string | null;
      totalMonths: number;
    },
    payments: Array<{
      installmentNo: number;
      status: string;
      lateFee: Prisma.Decimal;
      lateFeeWaived: boolean | null;
    }>,
  ): Promise<Decimal> {
    const feeRows = payments.filter(
      (p) => p.status !== 'PAID' && !p.lateFeeWaived && d(p.lateFee).gt(0),
    );
    if (feeRows.length === 0) return new Decimal(0);

    // installmentTotal ใช้เป็น discriminator ของ legacy-2B ใน reconstructPriorCleared
    const { installmentExclVat, vatPerInst } = computeInstallmentBreakdown({
      financedAmount: contract.financedAmount.toString(),
      storeCommission:
        contract.storeCommission != null ? contract.storeCommission.toString() : null,
      interestTotal: contract.interestTotal.toString(),
      vatAmount: contract.vatAmount != null ? contract.vatAmount.toString() : null,
      installmentRoundingPolicy: contract.installmentRoundingPolicy,
      totalMonths: contract.totalMonths,
    });
    const installmentTotal = installmentExclVat.plus(vatPerInst);

    const scheds = await client.installmentSchedule.findMany({
      where: { contractId: contract.id, deletedAt: null },
      select: { id: true, installmentNo: true },
    });
    const schedByNo = new Map(scheds.map((s) => [s.installmentNo, s.id]));

    let total = new Decimal(0);
    for (const p of feeRows) {
      const schedId = schedByNo.get(p.installmentNo);
      if (!schedId) {
        // ไม่มี schedule row (ข้อมูล legacy) → ไม่มี JE เดิมให้ชน — นับเต็ม
        total = total.plus(d(p.lateFee));
        continue;
      }
      const { priorLateFeeBooked } = await reconstructPriorCleared(
        client,
        schedId,
        installmentTotal,
      );
      const remaining = d(p.lateFee).minus(priorLateFeeBooked);
      if (remaining.gt(0)) total = total.plus(remaining);
    }
    return total;
  }

  /**
   * คำนวณยอดปิดสัญญาก่อนกำหนด (FINANCE perspective)
   *
   * Logic:
   *   (1) รวมค้างชำระ      = ค่างวด × งวดคงเหลือ (รวม VAT)
   *   (2) ยอดชำระล่วงหน้า  = creditBalance + partialPayments
   *   (3) คงเหลือยอดค้าง   = (1) - (2)
   *   (4) ค่างวดไม่รวม VAT = (3) ÷ (1 + vatPct)
   *   (5) ต้นทุนยอดค้าง    = ((sellingPrice - downPayment) + storeCommission) ÷ totalMonths × งวดคงเหลือ
   *                          (ยอดจัดจริง + ค่าคอมที่ FINANCE จ่ายให้ SHOP, เฉลี่ยต่อง่วด)
   *   (6) กำไรขั้นต้น      = (4) - (5)
   *   (7) ส่วนลด           = (6) × discountPct
   *   (8) ยอดชำระปิดยอด    = (3) - (7)
   */
  async getEarlyPayoffQuote(
    id: string,
    discountPctInput: number | undefined,
    depositAccountCode: string | undefined,
    client: Prisma.TransactionClient,
    options: { skipJournalPreview: true },
  ): Promise<PayoffAmounts & { journalPreview: null }>;
  async getEarlyPayoffQuote(
    id: string,
    discountPctInput?: number,
    depositAccountCode?: string,
    client?: Prisma.TransactionClient,
  ): Promise<PayoffAmounts & { journalPreview: PayoffJournalPreview }>;
  async getEarlyPayoffQuote(
    id: string,
    discountPctInput?: number,
    depositAccountCode?: string,
    client: Prisma.TransactionClient = this.prisma,
    options?: { skipJournalPreview: true },
  ): Promise<PayoffAmounts & { journalPreview: PayoffJournalPreview | null }> {
    // This shared calculator needs no Customer/Product/document payload. Staff
    // owns source authorization outside it; existing internal/customer callers
    // retain their independent authentication and the exact raw monetary result.
    const contract = await client.contract.findUnique({
      where: { id },
      select: {
        id: true,
        contractNumber: true,
        deletedAt: true,
        status: true,
        installmentRoundingPolicy: true,
        totalMonths: true,
        monthlyPayment: true,
        creditBalance: true,
        rescheduleAdvanceBalance: true,
        advanceBalance: true,
        vatPct: true,
        sellingPrice: true,
        downPayment: true,
        storeCommission: true,
        financedAmount: true,
        interestTotal: true,
        vatAmount: true,
        payments: {
          where: { deletedAt: null },
          orderBy: { installmentNo: 'asc' },
          select: {
            installmentNo: true,
            status: true,
            amountPaid: true,
            lateFee: true,
            lateFeeWaived: true,
          },
        },
      },
    });
    if (!contract || contract.deletedAt) throw new NotFoundException('ไม่พบสัญญา');
    if (!['ACTIVE', 'OVERDUE', 'DEFAULT'].includes(contract.status)) {
      throw new BadRequestException('สัญญาต้องอยู่ในสถานะ ACTIVE, OVERDUE หรือ DEFAULT');
    }
    if (!contract.totalMonths || contract.totalMonths <= 0) {
      throw new BadRequestException('ข้อมูลสัญญาผิดพลาด: จำนวนงวดต้องมากกว่า 0');
    }

    // Align with EarlyPayoffJP4Template.execute: count distinct installment
    // schedules NOT covered by a PAID Payment row (Set lookup) — instead of
    // simply counting PAID payments. Both yield the same number under
    // 1:1 invariant, but using the same shape as the template guarantees
    // preview and post never drift if the data model evolves (e.g.,
    // multiple Payment rows per installment from PARTIAL flows).
    const allInstNos = await client.installmentSchedule.findMany({
      where: { contractId: contract.id, deletedAt: null },
      select: { installmentNo: true, dueDate: true },
    });
    const paidInstNos = new Set(
      contract.payments.filter((p) => p.status === 'PAID').map((p) => p.installmentNo),
    );
    const unpaidInsts = allInstNos.filter((i) => !paidInstNos.has(i.installmentNo));
    const remainingMonths = unpaidInsts.length;
    if (remainingMonths <= 0) {
      throw new BadRequestException('ไม่มีงวดค้างชำระ ไม่จำเป็นต้องปิดก่อนกำหนด');
    }
    // ฝ่ายบัญชี 16/10/2569 ข้อ 18.1 แบบ (ค): ส่วนลดเฉพาะดอกเบี้ยของงวดที่ยังไม่ถึงกำหนด — ตัวนับเดียวกับยึดคืน (parity JP4/JP5)
    const notDueMonths = countNotDueInstallments(unpaidInsts);

    // สูตรทั้งหมดอยู่ใน computePayoffQuote — single source of truth ที่
    // RepossessionsService (JP5) ใช้ด้วย เพื่อให้ยอดปิดยึดคืน = ยอดปิดก่อนกำหนดเสมอ
    const quote = computePayoffQuote({
      monthlyPayment: contract.monthlyPayment,
      remainingMonths,
      totalMonths: contract.totalMonths,
      creditBalance: contract.creditBalance,
      rescheduleAdvanceBalance: contract.rescheduleAdvanceBalance,
      // PR5ข (เจ้าของเคาะ 01/10/2569): เงินรับล่วงหน้าถังรวม หักแบบเดียวกับเงินพักค่าปรับดิว
      advanceBalance: contract.advanceBalance,
      vatPct: contract.vatPct,
      sellingPrice: contract.sellingPrice,
      downPayment: contract.downPayment,
      storeCommission: contract.storeCommission,
      discountPctInput,
      payments: contract.payments,
      notDueMonths,
    });
    const discountPercent = quote.discountPercent;
    const amounts: PayoffAmounts = {
      monthlyPayment: dRound(d(contract.monthlyPayment)).toNumber(),
      remainingMonths,
      totalRemaining: quote.totalRemaining,
      advancePayment: quote.advancePayment,
      remainingBalance: quote.remainingBalance,
      remainingExVat: quote.remainingExVat,
      remainingCost: quote.remainingCost,
      grossProfit: quote.grossProfit,
      discountPct: discountPercent, // percentage 0-100
      // ฝ่ายบัญชี 16/10/2569 ข้อ 18.1 แบบ (ค): งวดที่ถึงกำหนดแล้วไม่ได้ส่วนลด — ฐานส่วนลดคือกำไรของงวดที่ยังไม่ถึงกำหนด
      notDueMonths: quote.notDueMonths,
      dueMonths: quote.dueMonths,
      discountableMonths: quote.discountableMonths,
      discountBase: quote.discountBase,
      discountAmount: quote.discountAmount,
      unpaidLateFees: quote.unpaidLateFees,
      totalPayoff: quote.totalPayoff,
      // ยอดถังพักที่ยอดปิดดูดซับจริง — earlyPayoff() ใช้ต่อเป็นขา Dr 21-1103
      rescheduleAdvanceApplied: quote.rescheduleAdvanceApplied,
      // เงินรับล่วงหน้าถังรวมที่ยอดปิดหัก (PR5ข) — บรรทัดของตัวเองบนหน้าปิดยอด · ขา Dr 21-1103 บรรทัดที่สอง
      advanceBalanceApplied: quote.advanceBalanceApplied,
    };
    // Internal-only option: a staff projection must not traverse hidden books
    // or let their validation/errors influence the monetary-only response.
    if (options?.skipJournalPreview) return { ...amounts, journalPreview: null };

    // ── JE preview (PR5 — ตามยอดในบัญชี · buildEarlyPayoffJournal) ─────────────
    // ฟังก์ชันเดียวกับที่ earlyPayoff() ใช้ลงรายการ ⇒ preview ที่ UI/LIFF เห็น === รายการที่ลงจริง
    // (คำขออนุมัติเก็บ quote นี้ทั้งก้อน — earlyPayoff() คำนวณซ้ำในธุรกรรมแล้วเทียบเฉพาะตัวเงิน ไม่เทียบ journalPreview).
    // เงินสด = เงินที่ลูกค้าจ่าย (totalPayoff) · 52-1106 = ลูกหนี้ตามบัญชี − เงินที่รับ − เงินของลูกค้าที่หัก
    // (คำตอบฝ่ายบัญชี เล่ม 1 ข้อ 5.1–5.4). Cash dimension: caller-provided > fallback 11-1201
    // (KBank — owner rule 2026-07-08: direct FINANCE receipt is KBank-only)
    const epDepositCode = depositAccountCode ?? '11-1201';
    const je = await buildEarlyPayoffJournal(client, {
      contract,
      depositAccountCode: epDepositCode,
      cashReceived: quote.totalPayoff,
      // ขา JE ใช้ค่าปรับ NETTED (หัก Cr 42-1103 ที่เคยลงผ่าน partial แล้ว) —
      // กัน double-book; quote.unpaidLateFees (ยอดเก็บ/แถว UI) เป็นค่าดิบโดยตั้งใจ
      unpaidLateFees: await this.computeUnbookedLateFees(client, contract, contract.payments),
      // ถังพักงวดสุดท้ายที่ยอดปิดหักให้ → ขา Dr 21-1103 แทนเงินสด (คำสั่งเจ้าของ 2026-08-16 §จุดหัก 3)
      parkReliefApplied: quote.rescheduleAdvanceApplied,
      // เงินรับล่วงหน้าถังรวมที่ยอดปิดหักให้ → ขา Dr 21-1103 บรรทัดของตัวเอง (PR5ข — เจ้าของเคาะ 01/10/2569)
      advanceReliefApplied: quote.advanceBalanceApplied,
      quoteDiscountAmount: quote.discountAmount,
      discountPercent,
    });

    // Resolve all account names from CoA so preview shows real labels.
    const epCodes = je.lines.map((l) => l.accountCode);
    const epCoaRows = await client.chartOfAccount.findMany({
      where: { code: { in: epCodes } },
      select: { code: true, name: true },
    });
    const epNameMap = new Map(epCoaRows.map((r) => [r.code, r.name]));
    const nameOf = (code: string) => epNameMap.get(code) ?? code;

    // Per-line UI descriptions (human-facing). Only the money — accountCode +
    // debit + credit, shared via buildEarlyPayoffJournal — must match the posting;
    // the ledger words its descriptions differently and that's intentional.
    // บรรทัดที่ PR5 เพิ่ม (11-2103 · 21-5101 · 53-1503) และบรรทัด 21-1103 ของถังรวม (PR5ข) ไม่มีคำอธิบาย — การ์ดแสดง
    // ชื่อบัญชีจากผังบัญชี
    const epDescriptions: Record<string, string> = {
      [epDepositCode]: `รับ ${je.cashReceived.toFixed(2)} ฿ ปิดยอด`,
      '21-1103': `หักเงินพักปรับดิว ${je.parkRelief.toFixed(2)}`,
      '11-2106': `ยกเลิกค่าอนาคต ${je.deferredInterest.toFixed(2)}`,
      '21-2102': `ล้าง 21-2102 ${je.deferredVat.toFixed(2)}`,
      '52-1106': `ส่วนลดดอกเบี้ย ${discountPercent}%`,
      '11-2101': `ล้าง Gross ${je.ledger.gross.toFixed(2)}`,
      '11-2105': `ล้าง 11-2105 ${je.ledger.vatReceivable.toFixed(2)}`,
      '41-1101': 'รับรู้รายได้',
      '21-2101': `VAT ถึงกำหนด ${je.deferredVat.toFixed(2)}`,
      '42-1103': `ค่าปรับค้างชำระ ${je.lateFees.toFixed(2)} (ไม่คิด VAT)`,
    };

    type JeLine = {
      accountCode: string;
      accountName: string;
      debit: string;
      credit: string;
      description: string;
    };
    const jeLines: JeLine[] = je.lines.map((l) => ({
      accountCode: l.accountCode,
      accountName: nameOf(l.accountCode),
      debit: l.dr.toFixed(2),
      credit: l.cr.toFixed(2),
      description: l.advanceVatReversal
        ? ADVANCE_VAT_CONSUME_DESCRIPTION
        : l.excessIncome
          ? earlyPayoffExcessDescription(l.accountCode)
          : l.generalAdvance
            ? ''
            : (epDescriptions[l.accountCode] ?? ''),
    }));

    let jeTotalDr = new Decimal(0);
    let jeTotalCr = new Decimal(0);
    for (const l of jeLines) {
      jeTotalDr = jeTotalDr.plus(l.debit);
      jeTotalCr = jeTotalCr.plus(l.credit);
    }
    // re-review m4: the single Dr = Cr rule (exact — owner decision 2026-10-31), not a hand-written comparison
    const jeIsBalanced = isJournalBalanced(jeTotalDr, jeTotalCr);

    return {
      ...amounts,
      journalPreview: {
        lines: jeLines,
        totalDebit: jeTotalDr.toFixed(2),
        totalCredit: jeTotalCr.toFixed(2),
        isBalanced: jeIsBalanced,
      },
    };
  }

  /**
   * คำตัดสินเจ้าของ #24 — ด่านต้นทางของการปิดยอด (บอกก่อนเสียเวลา: หน้า LIFF ยอดปิด/ลิงก์ปิดยอด · ตรวจสลิป) ·
   * ด่านที่ผูกมัดอยู่ในธุรกรรมของ `earlyPayoff` · กติกาเดียว `refunds/pending-bank-refund.ts`
   */
  async assertNoPendingBankRefundForPayoff(
    contractId: string,
    audience: PendingBankRefundAudience = 'staff',
  ): Promise<void> {
    await assertNoPendingBankRefund(this.prisma, contractId, 'EARLY_PAYOFF', audience);
  }

  async earlyPayoff(
    id: string,
    userId: string,
    dto: EarlyPayoffDto,
    approvalContext?: PaymentApprovalContext,
    slipMatch?: SlipMatchAuthorization,
    gatewayMatch?: GatewayMatchAuthorization,
  ) {
    if (!approvalContext && !slipMatch && !gatewayMatch)
      throw new ForbiddenException('กรุณาส่งคำขอปิดยอดผ่านหน้ารออนุมัติ หรือแนบสลิปที่ยอดตรง');
    // ทาง QR (Task 41) ไม่มีพนักงาน/คำขอ/สลิป และไม่อยู่ในทางเข้า managed — ผู้เรียกเดียวคือ webhook
    if (gatewayMatch && (approvalContext || slipMatch))
      throw new ForbiddenException('รายการนี้มีทางเข้ามากกว่าหนึ่งทาง');
    const managed = gatewayMatch ? undefined : await managedPayoffExecution(this.prisma, id, userId);
    // The legacy approval consumer is not the managed owner/source/money consumer.
    // Keep even old unmarked requests closed until that integration owns this seam.
    if (managed && approvalContext)
      throw new ForbiddenException('รายการนี้ยังรอขั้นตอนอนุมัติของเจ้าของที่รองรับสิทธิ์ปัจจุบัน');
    if (managed && dto.collectedByShop)
      throw new ForbiddenException('หลักฐานรับชำระนี้ใช้สำหรับบริษัทการเงินเท่านั้น');
    // Resolve cash dimension once: dto > 11-1201 (KBank). Owner rule 2026-07-08:
    // direct FINANCE receipt is KBank-only — cash collected at a branch goes
    // through collectedByShop → 11-2107 instead.
    const depositAccountCode = dto.depositAccountCode ?? '11-1201';
    // Shop-collect substitution: server overrides depositAccountCode with 11-2107
    // when collectedByShop=true. The DTO's @IsIn([KBANK_ACCOUNT_CODE]) validator
    // stays intact — the client never names 11-2107 directly.
    const effectiveDepositCode = dto.collectedByShop ? '11-2107' : depositAccountCode;
    let quote = await this.getEarlyPayoffQuote(
      id,
      dto.discountPct,
      effectiveDepositCode,
      managed?.client ?? gatewayMatch?.tx,
    );
    const paidDate = dto.paymentDate ? new Date(dto.paymentDate) : new Date();
    if (!Number.isFinite(paidDate.getTime())) throw new BadRequestException('วันที่ชำระไม่ถูกต้อง');
    // Future check on BKK calendar days (mirror the payment wizard).
    if (isFutureBkkDay(paidDate)) {
      throw new BadRequestException('วันที่ชำระต้องไม่เป็นวันในอนาคต');
    }

    // referenceNo / slipUrl are OPTIONAL for every method — stored on the Payment
    // rows when supplied, never required. The overlay sends BANK_TRANSFER with no
    // ref (owner 2026-07-20, PR #1365 dropped the Ref field); a non-CASH guard
    // here 400-ed every UI payoff from 2026-07-20 until 2026-09-05. Neither the
    // payment wizard nor the repossession flow requires a ref either — do not
    // re-add one here without a matching UI field.

    // F-3-027 part 2/3 follow-up + Phase A.1b: resolve FINANCE + SHOP
    // companyIds once BEFORE the transaction (and BEFORE the per-installment
    // loop) so the early-payoff JE callers pass both explicitly to
    // JournalAutoService.
    const financeCompanyId = managed?.financeCompanyId ?? (await this.resolveFinanceCompanyId());

    // Period-lock guard (audit finding J3): cannot back-date an early payoff
    // into a closed (FINANCE) accounting period.
    if (managed) await lockPayoffPeriod(managed.client, paidDate, financeCompanyId);
    await validatePeriodOpen(managed?.client ?? gatewayMatch?.tx ?? this.prisma, paidDate, financeCompanyId);

    // สัญญาณเตือน (คอลัมน์เงินของลูกค้าไม่ตรงยอดในบัญชี) — ส่งหลังธุรกรรม commit เท่านั้น
    let epWarnings: readonly DeferredWarning[] = [];
    let receiptNumber: string | null = null;
    let receiptId: string | null = null;
    let paymentEvidenceId: string | null = null;
    let slipFingerprintId: string | null = null;
    const journalEntries: Array<{ id: string; entryNumber: string }> = [];
    // เลขที่รายการ JP4 — ใบเสร็จปิดยอดผูกรายการนี้และคัดลอก receiptTax (ฝ่ายบัญชี 16.1 · 2026-10-18)
    let jp4EntryNumber: string | undefined;
    const execute = async (tx: Prisma.TransactionClient) => {
      if (!managed && !gatewayMatch) await assertUnmanagedPayoffActor(tx, userId);
      if (approvalContext) {
        const approval = await consumePaymentApproval(tx, approvalContext, 'EARLY_PAYOFF', id);
        if (approval.requestedById !== userId)
          throw new ForbiddenException('ผู้ขออนุมัติไม่ตรงกับผู้ทำรายการ');
        quote = await this.getEarlyPayoffQuote(id, dto.discountPct, effectiveDepositCode, tx);
        if (
          canonical(earlyPayoffApprovalMoney(quote)) !==
          canonical(earlyPayoffApprovalMoney(approval.reviewSummary))
        ) {
          throw new ConflictException('ยอดปิดสัญญาเปลี่ยนแล้ว กรุณาส่งขออนุมัติใหม่');
        }
      } else if (gatewayMatch) {
        // ทาง QR (Task 41) — ยอดปิดสด ณ เวลาที่เงินเข้า (ในธุรกรรมเดียวกับ JE · % ส่วนลดจาก snapshot ของ intent) ต้องตรงเงินที่รับ ±0.01 ·
        // ไม่ตรง (ข้ามวันแล้วมีงวดถึงกำหนด / ค่าปรับเพิ่ม / มีเงินเข้าทางอื่น) = ไม่ลง JP4 — webhook ถอยเป็น FIFO + งานแจ้ง
        quote = await this.getEarlyPayoffQuote(id, dto.discountPct, effectiveDepositCode, tx);
        if (!dClose(quote.totalPayoff, gatewayMatch.paidAmount)) {
          throw new GatewayPayoffMismatchError(quote.totalPayoff, d(gatewayMatch.paidAmount).toFixed(2));
        }
        // audit ใน tx (atomic กับ JE — แบบเดียวกับสลิปตรง) — "ปิดโดยไม่ผ่านคิวอนุมัติเพราะเงินเข้าทาง QR เท่ายอดปิด"
        await tx.auditLog.create({
          data: {
            userId,
            action: 'EARLY_PAYOFF_GATEWAY_MATCHED',
            entity: 'contract',
            entityId: id,
            newValue: {
              totalPayoff: d(quote.totalPayoff).toFixed(2),
              paidAmount: d(gatewayMatch.paidAmount).toFixed(2),
              discountPct: quote.discountPct,
              refno: gatewayMatch.refno,
              transactionId: gatewayMatch.transactionId,
              paymentLinkId: gatewayMatch.paymentLinkId,
              quotedTotalPayoff: gatewayMatch.quoteSnapshot.totalPayoff,
              quoteDate: gatewayMatch.quoteSnapshot.quoteDate,
            },
          },
        });
      } else {
        // ทางสลิปตรง — ตรวจซ้ำในทรานแซกชันเดียวกับ JE: ยอดปิดสดยังตรงกับสลิป และสลิปยังไม่ถูกใช้
        // (SlipFingerprint.hash unique — ชนกับสลิปที่ลูกค้าเคยส่งบอทหรือปิดยอดไปแล้ว → 409)
        const match = slipMatch!;
        quote = await this.getEarlyPayoffQuote(id, dto.discountPct, effectiveDepositCode, tx);
        if (managed && quote.discountAmount !== 0)
          throw new ForbiddenException('รายการลดดอกเบี้ยต้องผ่านการอนุมัติจากเจ้าของ');
        // เทียบเป็นสตางค์ กันเศษ float (11106.01 − 11106 = 0.0100000000002)
        if (Math.round(Math.abs(quote.totalPayoff - match.amount) * 100) > 1) {
          throw new ConflictException(
            'ยอดปิดสัญญาเปลี่ยนแล้ว ไม่ตรงกับสลิป กรุณาแนบสลิปใหม่หรือส่งขออนุมัติ',
          );
        }
        try {
          const fingerprint = await tx.slipFingerprint.create({
            data: { hash: match.hash, contractId: id },
          });
          if (managed) slipFingerprintId = fingerprint.id;
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            throw new ConflictException('สลิปนี้ถูกใช้บันทึกรายการอื่นไปแล้ว');
          }
          throw err;
        }
        const evidence = await tx.paymentEvidence.create({
          data: {
            contractId: id,
            imageUrl: match.imageKey,
            amount: match.amount,
            status: 'APPROVED',
            reviewedById: userId,
            reviewedAt: new Date(),
            reviewNote: 'EARLY_PAYOFF_SLIP_MATCH',
          },
        });
        if (managed) paymentEvidenceId = evidence.id;
        // audit ใน tx (atomic กับ JE) — แถวนี้บอกว่า "ปิดโดยไม่ผ่านคิวอนุมัติเพราะสลิปตรง" ใครกด ยอดเท่าไร
        if (!managed)
          await tx.auditLog.create({
            data: {
              userId,
              action: 'EARLY_PAYOFF_SLIP_MATCHED',
              entity: 'contract',
              entityId: id,
              newValue: {
                totalPayoff: quote.totalPayoff.toFixed(2),
                slipAmount: match.amount.toFixed(2),
                refNo: match.refNo,
                bankName: match.bankName,
                slipDate: match.date,
                confidence: match.confidence,
                imageKey: match.imageKey,
                hash: match.hash,
              },
            },
          });
      }

      // คำตัดสินเจ้าของ #24 (2026-10-31): ห้ามปิดยอดขณะมีคำขอคืนเงินที่อนุมัติแล้วแต่ยังไม่บันทึกผลธนาคาร — อ่านใต้ล็อกแถวสัญญา
      // (managed ถือ FOR UPDATE อยู่แล้วจาก managedPayoffExecution · ทางปกติล็อกที่นี่) ซึ่ง approveRefund ล็อก FOR SHARE ก่อนอ่าน
      // สถานะสัญญา. ธุรกรรมนี้เป็น Serializable ⇒ กลไกจริง (review m-a · ปักด้วย `refunds/__tests__/pending-bank-refund-race.db.spec.ts`):
      // ปิดยอดมาก่อน → อนุมัติที่รอล็อกได้ 40001 → 409 · อนุมัติมาก่อน → ธุรกรรมนี้ได้ล็อกแล้วอ่านคำขอด้วย snapshot เดิม (ยังไม่เห็น)
      // แต่ SSI ยกเลิกตอนเขียน (40001 — คิวอนุมัติตอบ 409) · ลองใหม่ = เห็นคำขอ → 400 · ไม่ใช่ "มาทีหลังเห็นผล" ในทุกกรณี
      // ลำดับล็อก (review m-b — ไม่เปลี่ยนลำดับโดยตั้งใจ · ลำดับเดียวกับทาง managed): ทางนี้ล็อกแถวสัญญาก่อนแก้แถวงวด ส่วนรับชำระ /
      // กระจายเงิน / ใช้เครดิต / webhook PaySolutions แก้แถวงวดก่อนแถวสัญญา ⇒ แข่งกันบนสัญญาเดียวกันอาจจบด้วย deadlock 40P01 (เดิม 40001)
      // ฝั่งที่แพ้: ปิดยอดทางคิวอนุมัติ → 409 (I-2) กดใหม่ได้ · webhook → ธุรกรรม rollback ทั้งก้อน (รวมการ claim ลิงก์) controller ตอบ 500 +
      // Sentry `payment_callback_je_failure` → PaySolutions ส่งซ้ำ (สูงสุด 3 ครั้งตามคอมเมนต์ของ controller) และรอบส่งซ้ำ claim ลิงก์ได้อีก
      if (!managed) await tx.$queryRaw`SELECT id FROM contracts WHERE id=${id} FOR UPDATE`;
      await assertNoPendingBankRefund(tx, id, 'EARLY_PAYOFF');

      const freshContract = await tx.contract.findUnique({
        where: { id },
        select: { status: true, contractNumber: true, branchId: true },
      });
      if (!freshContract || !['ACTIVE', 'OVERDUE', 'DEFAULT'].includes(freshContract.status)) {
        throw new BadRequestException('สถานะสัญญาไม่อนุญาตให้ปิดก่อนกำหนด');
      }

      const unpaidPayments = await tx.payment.findMany({
        where: { contractId: id, status: { not: 'PAID' }, deletedAt: null },
        orderBy: { installmentNo: 'asc' },
      });

      // Distribute totalPayoff across unpaid installments (FIFO).
      // We update each Payment row individually but post ONE aggregated JE
      // at the end via createEarlyPayoffJournal — per-installment JEs were
      // unbalanced when discount > 0 (cash partial vs full breakdown).
      // Snapshot the breakdown BEFORE any updates so the JE math reflects
      // the as-of-payoff state, not the post-update partial payment.
      const installmentSnapshots = unpaidPayments.map((p) => ({
        amountDue: p.amountDue,
        amountPaidBefore: p.amountPaid,
        monthlyPrincipal: p.monthlyPrincipal,
        monthlyInterest: p.monthlyInterest,
        monthlyCommission: p.monthlyCommission,
        vatAmount: p.vatAmount,
        lateFee: p.lateFee,
        lateFeeWaived: p.lateFeeWaived,
      }));

      let remainingPayoff = d(quote.totalPayoff);
      for (const payment of unpaidPayments) {
        const lateFee = payment.lateFeeWaived ? d(0) : d(payment.lateFee);
        const owed = dSub(dAdd(payment.amountDue, lateFee), payment.amountPaid);
        const owedNum = owed.toNumber();
        const payAmountNum = Math.min(remainingPayoff.toNumber(), Math.max(0, owedNum));
        const payAmount = d(payAmountNum);
        remainingPayoff = dSub(remainingPayoff, payAmount);

        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: 'PAID',
            paidDate,
            amountPaid: dAdd(payment.amountPaid, payAmount).toDecimalPlaces(2),
            paymentMethod: dto.paymentMethod as PaymentMethod,
            recordedById: userId,
            evidenceUrl: dto.slipUrl ?? payment.evidenceUrl,
            gatewayRef: dto.referenceNo ?? payment.gatewayRef,
            notes: dto.notes ? `[ปิดก่อนกำหนด] ${dto.notes}` : '[ปิดก่อนกำหนด]',
            // ทาง QR (Task 41) — ช่อง gateway ของแถวงวดแบบเดียวกับที่ webhook ตั้งให้งวดที่ชำระผ่าน Pay Solutions (refno ของแถวติดตาม)
            ...(gatewayMatch
              ? {
                  gatewayRef: gatewayMatch.refno,
                  gatewayStatus: 'SUCCESS',
                  gatewayResponse: gatewayMatch.webhookData as object,
                  // คำตัดสินเจ้าของ #45 — บัญชีเดียวกับขา Dr ของ JP4 (บัญชีรับเงินของ Pay Solutions)
                  depositAccountCode: effectiveDepositCode,
                }
              : {}),
          },
        });
      }

      // PR5 (คำตอบฝ่ายบัญชี เล่ม 1 ข้อ 5.1–5.4 · 29/09/2569): รายการ JP4 ล้างตามยอดในบัญชีของสัญญา —
      // buildEarlyPayoffJournal ตัวเดียวกับที่ getEarlyPayoffQuote() ใช้ทำ preview ⇒ ที่ลงที่นี่ = รายการที่เห็นก่อนกด
      // (preview === posted). เงินสด = quote.totalPayoff (เงินที่รับจริง — ก้อนเดียวกับที่กระจายเข้าแถว Payment
      // ข้างบนและพิมพ์ในใบเสร็จ) · 52-1106 = ลูกหนี้ตามบัญชี − เงินที่รับ − เงินของลูกค้าที่หัก (ส่วนที่เหลือให้สมดุล
      // — แทน ACCOUNTANT NOTE Wave-1 #11 เดิมที่เงินสดในรายการคิดจากงวด × ยอดต่องวด ไม่เท่าเงินที่รับ).
      // The JP4 template can't be called directly here: it also creates Payment
      // rows, which were already updated above (duplicate conflict).
      {
        const epContract = await tx.contract.findUniqueOrThrow({ where: { id } });
        const epUnpaid = installmentSnapshots.length;
        // ค่าปรับเข้า JE เป็นยอด NETTED — หัก Cr 42-1103 ที่เคยลงผ่านใบเสร็จ
        // partial (FEE-FIRST) แล้ว กัน double-book (owner 2026-07-20 + review
        // 2026-07-20). ใช้ unpaidPayments (สถานะก่อน flip PAID ข้างบน) + JE
        // history ใน tx — JE ปิดยอดของรอบนี้ยังไม่ post จึงไม่ปนเข้ามา
        const epLateFees = await this.computeUnbookedLateFees(tx, epContract, unpaidPayments);
        // ถังพักงวดสุดท้าย (คำสั่งเจ้าของ 2026-08-16 §จุดหัก 3): quote หักเงินก้อนนี้ออกจากยอดที่ลูกค้าจ่าย →
        // Dr 21-1103 แทนเงินสด · clamp ด้วยคอลัมน์ถังพักและยอด 21-1103 ในบัญชี ณ ตอนอยู่ใน tx (R-3 — กติกาเดียวกับ
        // JP5) · เงินเกินของลูกค้า 21-5101 = min(คอลัมน์ที่ยอดปิดหักให้, ยอดในบัญชี) (X2) · ทั้งหมดใน buildEarlyPayoffJournal
        const epJe = await buildEarlyPayoffJournal(tx, {
          contract: epContract,
          depositAccountCode: effectiveDepositCode,
          cashReceived: quote.totalPayoff,
          unpaidLateFees: epLateFees,
          parkReliefApplied: quote.rescheduleAdvanceApplied,
          // PR5ข: เงินรับล่วงหน้าถังรวมที่ยอดปิดหักให้ — clamp ด้วยคอลัมน์ถังรวมและยอด 21-1103 ในบัญชีที่เหลือหลังเงินพัก
          advanceReliefApplied: quote.advanceBalanceApplied,
          quoteDiscountAmount: quote.discountAmount,
          discountPercent: quote.discountPct,
        });
        // คอลัมน์ไม่ตรงบัญชี / 52-1106 ต่างจากส่วนลดบนหน้าจอเกิน 1.00 — ส่งหลัง commit
        epWarnings = epJe.warnings;
        // เงินที่รับ + เงินของลูกค้าที่หัก เกินลูกหนี้ตามบัญชีเกิน 1.00 → รายได้ 42-1106 + ภาษีขาย 7/107 (ฝ่ายบัญชี 18.2 ·
        // 16/10/2569 — เดิมปฏิเสธทั้งธุรกรรม · เจ้าของ 16/10 ไม่คืนลูกค้า) · ไม่ใช่เส้นทางปกติ (เครดิตมากกว่าหนี้ / บัญชีของ
        // สัญญาผิดปกติ) → สัญญาณเตือนหลัง commit ให้ฝ่ายบัญชีตรวจ
        if (epJe.excessIncome.gt(0)) {
          epWarnings = [
            ...epWarnings,
            {
              message:
                `[early-payoff] money received + customer money exceeds the contract ledger receivable by ` +
                `${epJe.excessIncome.toFixed(2)} — recognised as income 42-1106 (18.2)`,
              tags: { module: 'contracts', action: 'early-payoff-excess-income', flow: 'early-payoff' },
              extra: {
                contractId: id,
                contractNumber: freshContract.contractNumber,
                excessIncome: epJe.excessIncome.toFixed(2),
                excessVat: epJe.excessVat.toFixed(2),
                cashReceived: epJe.cashReceived.toFixed(2),
                receivableCleared: epJe.receivableCleared.toFixed(2),
                parkRelief: epJe.parkRelief.toFixed(2),
                advanceRelief: epJe.advanceRelief.toFixed(2),
                creditRelief: epJe.creditRelief.toFixed(2),
              },
            },
          ];
        }

        // ใบปิดยอดเป็นใบกำกับภาษีตามบัญชี (ฝ่ายบัญชี 16/10/2569 ข้อ 16.1/16.2 · mockup เจ้าของเคาะ 18/10/2569): ค่าที่ใบต้องพิมพ์
        // ประทับบน JP4 (generateReceipt คัดลอกลงแถว Receipt) — ภาษีของแถวค่างวด = Σ ภาษีคงเหลือของงวดตามกติกา PR3 (ใบที่ทำให้ครบ
        // รับส่วนที่เหลือ) · ฐาน = ลูกหนี้ตามบัญชี − ภาษี · ส่วนลด 52-1106 เป็นแถวแยกไม่ลดฐานภาษี · เงินของลูกค้าที่หักเป็นแถวติดลบ
        // ภาษี = ขากลับที่ลงจริง (ข้อ 13–14). ประทับไม่ได้ (เงินรับเกิน 18.2 / ข้อมูลงวดผิดปกติ) = ใบพิมพ์แบบเดิม + สัญญาณเตือน
        // หลัง commit — ห้ามทำให้การปิดยอดล้ม
        const unpaidNos = unpaidPayments.map((p) => p.installmentNo);
        let receiptTax: ReceiptTaxBreakdown | null = null;
        // ตารางงวดไม่ตรงบัญชีเกิน 1.00 (เช่นแถวงวดถูกตั้ง PAID โดยไม่มีรายการรับชำระ) = ภาษีตามงวดกับฐานตามบัญชีไม่ใช่ใบเดียวกัน
        // → ไม่ประทับ (ใบพิมพ์แบบเดิม) + สัญญาณเดียว (ผู้ตรวจอิสระ I1) · ต่างไม่เกิน 1.00 = เศษสตางค์ ประทับได้
        let scheduleMismatch = false;
        try {
          const remaining = await remainingInstallmentVat(tx, epContract, unpaidNos);
          if (!remaining.total.eq(epJe.receivableCleared)) {
            scheduleMismatch = remaining.total.minus(epJe.receivableCleared).abs().gt(EARLY_PAYOFF_ROUNDING_TOLERANCE);
            epWarnings = [
              ...epWarnings,
              {
                message:
                  `[early-payoff] installment schedule remainder ${remaining.total.toFixed(2)} differs from the ledger ` +
                  `receivable ${epJe.receivableCleared.toFixed(2)} — ${scheduleMismatch ? 'receipt tax NOT stamped (prints the legacy way)' : 'within 1.00, receipt base follows the ledger, VAT per installment'}`,
                tags: { module: 'contracts', action: 'early-payoff-receipt-schedule-vs-ledger', flow: 'early-payoff' },
                extra: {
                  contractId: id,
                  contractNumber: freshContract.contractNumber,
                  scheduleRemainder: remaining.total.toFixed(2),
                  receivableCleared: epJe.receivableCleared.toFixed(2),
                  installmentVat: remaining.vat.toFixed(2),
                  stamped: !scheduleMismatch,
                },
              },
            ];
          }
          if (!scheduleMismatch) receiptTax = earlyPayoffReceiptTax({
            amount: epJe.cashReceived,
            receivableCleared: epJe.receivableCleared,
            installmentVat: remaining.vat,
            lateFees: epJe.lateFees,
            discount: epJe.discount,
            parkRelief: epJe.parkRelief,
            advanceRelief: epJe.advanceRelief,
            creditRelief: epJe.creditRelief,
            advanceVatReversal: epJe.advanceVatReversal,
            roundingGain: epJe.roundingGain,
            excessIncome: epJe.excessIncome,
          });
        } catch (err) {
          this.logger.warn(
            `[early-payoff] receipt tax assembly failed for contract ${id}: ${err instanceof Error ? err.message : err}`,
          );
        }
        if (!receiptTax && !scheduleMismatch) {
          epWarnings = [
            ...epWarnings,
            {
              message:
                '[early-payoff] receipt tax could not be stamped on the JP4 — the EARLY_PAYOFF receipt prints the legacy way',
              tags: { module: 'contracts', action: 'early-payoff-receipt-tax-unavailable', flow: 'early-payoff' },
              extra: {
                contractId: id,
                contractNumber: freshContract.contractNumber,
                cashReceived: epJe.cashReceived.toFixed(2),
                excessIncome: epJe.excessIncome.toFixed(2),
              },
            },
          ];
        }

        // Ledger-side line descriptions (the preview words them differently —
        // only the money, shared via buildEarlyPayoffJournal, must match).
        const epDescriptions: Record<string, string> = {
          [effectiveDepositCode]: dto.collectedByShop
            ? `หน้าร้านรับ ${epJe.cashReceived.toFixed(2)} ฿ ปิดยอด (ลูกหนี้-หน้าร้าน)`
            : `รับ ${epJe.cashReceived.toFixed(2)} ฿ ปิดยอด`,
          '21-1103': 'หักเงินพักปรับดิว (ปิดสัญญาก่อนกำหนด)',
          '11-2106': 'ยกเลิกรายได้รอตัดบัญชี-ดอกเบี้ย',
          '21-2102': 'ล้างภาษีขายรอเรียกเก็บ',
          '52-1106': 'ส่วนลดดอกเบี้ย-ปิดยอดก่อนกำหนด',
          '11-2101': 'ล้างลูกหนี้ Gross (excl. VAT)',
          '11-2105': 'ล้างลูกหนี้ภาษีขายรอฯ',
          '41-1101': 'รับรู้รายได้ดอกเบี้ย',
          '21-2101': 'ภาษีขาย ภ.พ.30 ถึงกำหนด',
          '42-1103': 'ค่าปรับชำระล่าช้า',
        };

        // 2026-10-17 — งวดที่รอบภาษีขาย 60 วันตั้ง `Dr 11-2104 / Cr 21-2103` ไว้ขณะสัญญายังเดิน: ปิดยอดแล้วลูกหนี้ของงวดถูกล้าง
        // ตามยอดในบัญชีด้วย JP4 และภาษีขายของมันลง 21-2101 ผ่านขาล้าง 21-2102 / 2A ⇒ กลับ `Dr 21-2103 / Cr 11-2104` ทุกงวดใน
        // ธุรกรรมเดียวกันก่อนลง JP4 (Vat60dayReversalTemplate — idempotent · ล้างธง) ไม่งั้นคู่บัญชีนี้ค้างถาวรหลังปิดยอด และ
        // ภ.พ.30 ที่รวม 21-2103 นับภาษีของงวดเดียวกันซ้ำ. บรรทัดของ JP4 ไม่เปลี่ยน (preview === posted) — เลขที่รายการกลับอยู่ใน
        // metadata `vat60dayReversals`. ตัวกรอง truthy ในโค้ด เพราะ spec ที่ mock `findMany` คืนทุกแถวโดยไม่สนใจ where ·
        // วันที่ = `paidDate` ตัวเดียวกับ JP4 (ปิดยอดย้อนวันข้ามเดือน → รายการกลับอยู่เดือนเดียวกับ JP4 · template กันไม่ให้
        // ก่อนวันที่ของรายการตั้ง — ภ.พ.30 รายเดือนไม่นับซ้ำทั้งสองเดือน) · managed: รายการกลับเข้า evidence ของการปิดยอดด้วย
        const vat60Flagged = await tx.installmentSchedule.findMany({
          where: { contractId: id, deletedAt: null, vat60dayJournalEntryId: { not: null } },
          select: { id: true, vat60dayJournalEntryId: true },
          orderBy: { installmentNo: 'asc' },
        });
        const vat60dayReversals: string[] = [];
        for (const inst of vat60Flagged) {
          if (!inst.vat60dayJournalEntryId) continue;
          const reversal = await this.vat60Reversal.execute(inst.id, tx, paidDate);
          if (!reversal) continue;
          vat60dayReversals.push(reversal.entryNo);
          if (managed)
            journalEntries.push(await tx.journalEntry.findUniqueOrThrow({
              where: { entryNumber: reversal.entryNo },
              select: { id: true, entryNumber: true },
            }));
        }

        // Build metadata — stamp shop-collect flags when applicable
        const jeMetadata: Prisma.JsonObject = {
          tag: 'JP4',
          flow: 'early-payoff',
          contractId: id,
          unpaidInstallments: epUnpaid,
          discount: epJe.discount.toFixed(2),
          interestDiscountPercent: quote.discountPct,
          // 18.1 (2026-10-18) + ใบปิดยอด 16.1: บริบทของใบ (งวดที่ปิด · งวดที่ถึงกำหนดแล้วไม่ได้ส่วนลด) + ค่าที่ใบต้องพิมพ์
          notDueMonths: quote.notDueMonths,
          dueMonths: quote.dueMonths,
          ...(unpaidNos.length > 0
            ? { firstUnpaidInstallmentNo: unpaidNos[0], lastUnpaidInstallmentNo: unpaidNos[unpaidNos.length - 1] }
            : {}),
          ...(receiptTax ? { receiptTax: receiptTax as unknown as Prisma.JsonObject } : {}),
          lateFees: epJe.lateFees.toFixed(2),
          // PR5: ฐานของรายการ — เงินที่รับ · ลูกหนี้ตามบัญชีที่ล้าง · ส่วนลดตามสูตรยอดปิด (ต่างจาก 52-1106 ได้เศษสตางค์)
          cashReceived: epJe.cashReceived.toFixed(2),
          receivableCleared: epJe.receivableCleared.toFixed(2),
          quoteDiscountAmount: d(quote.discountAmount).toFixed(2),
          ...(epJe.parkRelief.gt(0) ? { parkRelief: epJe.parkRelief.toFixed(2) } : {}),
          ...(epJe.advanceRelief.gt(0) ? { advanceRelief: epJe.advanceRelief.toFixed(2) } : {}),
          ...(epJe.creditRelief.gt(0) ? { creditRelief: epJe.creditRelief.toFixed(2) } : {}),
          ...(epJe.roundingGain.gt(0) ? { roundingGain: epJe.roundingGain.toFixed(2) } : {}),
          // 2026-10-17 — เลขที่รายการกลับ VAT บังคับ 60 วัน (21-2103) ที่ลงพร้อมการปิดยอดนี้: stamp เฉพาะเมื่อมี
          ...(vat60dayReversals.length > 0 ? { vat60dayReversals } : {}),
          // 18.2: เงินที่รับเกินยอดปิดที่รับรู้เป็นรายได้ 42-1106 (รวมภาษี) + ภาษีขาย 7/107 ของมัน
          ...(epJe.excessIncome.gt(0)
            ? { excessIncome: epJe.excessIncome.toFixed(2), excessVat: epJe.excessVat.toFixed(2) }
            : {}),
          // PR4 (ต8): ขากลับภาษีของเงินรับล่วงหน้าที่ยอดปิดหัก + stamp consume (advanceVatOutstanding ของสัญญาลดลงเท่านี้)
          ...(epJe.advanceVatReversal.gt(0)
            ? {
                advanceVatReversal: epJe.advanceVatReversal.toFixed(2),
                [ADVANCE_VAT_META.consume]: epJe.advanceVatReversal.toFixed(2),
              }
            : {}),
          // ส่วนของ 52-1106 ที่เกินฐานข้อ 5.2 (% ส่วนลด × ดอกเบี้ยรอตัดบัญชี) — เกิน 1.00 เท่านั้น (ไม่นับเศษสตางค์)
          ...(epJe.discountBeyondDeferredBase.gt(EARLY_PAYOFF_ROUNDING_TOLERANCE)
            ? { discountBeyondDeferredBase: epJe.discountBeyondDeferredBase.toFixed(2) }
            : {}),
          ...(dto.collectedByShop
            ? {
                collectedByShop: true,
                shopReceivable: '11-2107',
                shopReceivableType: 'SHOP_COLLECT',
              }
            : {}),
          // ทาง QR (Task 41) — เงินเข้าทาง Pay Solutions (แถวติดตาม intent ปิดยอด)
          ...(gatewayMatch
            ? {
                source: 'PAYSOLUTIONS_GATEWAY',
                gatewayRefno: gatewayMatch.refno,
                ...(gatewayMatch.transactionId ? { gatewayTransactionId: gatewayMatch.transactionId } : {}),
                paymentLinkId: gatewayMatch.paymentLinkId,
              }
            : {}),
        };

        const posted = await this.journalAutoService.createAndPost(
          {
            description: `ปิดยอดก่อนกำหนด — สัญญา ${freshContract.contractNumber} (${epUnpaid} งวดคงเหลือ)`,
            reference: `${id}:early-payoff`,
            // Backdate fix (2026-07-09): dto.paymentDate already drove
            // Payment.paidDate + the period-lock guard, but the JE landed on
            // "now" — a backdated payoff split the Payment date and the
            // ledger date across months. Thread the same date through.
            postedAt: paidDate,
            ...(managed ? { companyId: financeCompanyId, createdById: managed.actorId } : {}),
            metadata: jeMetadata,
            lines: epJe.lines.map((l) => ({
              accountCode: l.accountCode,
              dr: l.dr,
              cr: l.cr,
              description: l.advanceVatReversal
                ? ADVANCE_VAT_CONSUME_DESCRIPTION
                : l.excessIncome
                  ? earlyPayoffExcessDescription(l.accountCode)
                  : l.generalAdvance
                    ? ''
                    : (epDescriptions[l.accountCode] ?? ''),
            })),
          },
          tx,
        );
        jp4EntryNumber = posted.entryNumber;
        if (managed) journalEntries.push(posted);

        // ปลดถังพักงวดสุดท้ายให้ตรงกับขา Dr 21-1103 ที่เพิ่งลง — ต้องอยู่ใน tx
        // เดียวกับ JE. ส่วนที่ยอดปิดดูดซับไม่หมด (ส่วนลดกินไปบางส่วน / ชน
        // max(0,…)) คงค้างในถังตามเดิม ไม่ปลดเกินที่ลูกค้าได้ลดจริง.
        if (epJe.parkRelief.gt(0)) {
          await tx.contract.update({
            where: { id },
            data: { rescheduleAdvanceBalance: { decrement: epJe.parkRelief } },
          });
          await tx.auditLog.create({
            data: {
              userId,
              action: 'RESCHEDULE_ADVANCE_CONSUMED',
              entity: 'contract',
              entityId: id,
              newValue: managed
                ? { source: 'EARLY_PAYOFF_PARK_RELIEF', contractId: id }
                : {
                    parkRelief: epJe.parkRelief.toFixed(2),
                    beforeParkBalance: d(epContract.rescheduleAdvanceBalance ?? 0).toFixed(2),
                    afterParkBalance: dSub(
                      d(epContract.rescheduleAdvanceBalance ?? 0),
                      epJe.parkRelief,
                    ).toFixed(2),
                    source: 'EARLY_PAYOFF_PARK_RELIEF',
                  },
            },
          });
        }

        // PR5ข (เจ้าของเคาะ 01/10/2569): ถังรวมลดเท่าบรรทัด Dr 21-1103 ของถังรวมที่เพิ่งลง — tx เดียวกับ JE (แบบเดียวกับ
        // ถังพักข้างบน) · ส่วนที่ยอดปิดหักไม่หมด (ถังรวมใหญ่กว่ายอดค้าง) คงค้างในคอลัมน์ = ยอดในบัญชี
        if (epJe.advanceRelief.gt(0)) {
          await tx.contract.update({
            where: { id },
            data: { advanceBalance: { decrement: epJe.advanceRelief } },
          });
        }

        // AuditLog for shop-collect payoff path
        if (dto.collectedByShop) {
          await tx.auditLog.create({
            data: {
              userId,
              action: 'SHOP_COLLECT_PAYOFF',
              entity: 'contract',
              entityId: id,
              newValue: {
                shopReceivable: '11-2107',
                shopReceivableType: 'SHOP_COLLECT',
                // PR5: ยอดที่หน้าร้านรับแทน = Dr 11-2107 = เงินที่ลูกค้าจ่าย (รวมค่าปรับ)
                cashReceived: epJe.cashReceived.toFixed(2),
                lateFees: epJe.lateFees.toFixed(2),
                unpaidInstallments: epUnpaid,
              },
            },
          });
        }
      }

      // Reset credit balance (used up by the early payoff) — PR5: รายการ JP4 ล้าง 21-5101 เท่าที่ยอดปิดหักให้และมีในบัญชี
      // (X2) · ยอดในบัญชีที่เกินคอลัมน์ยังเป็นเงินของลูกค้า ค้างใน 21-5101 (สัญญาณเตือนหลัง commit)
      const updated = await tx.contract.update({
        where: { id },
        data: {
          status: 'EARLY_PAYOFF',
          creditBalance: 0,
        },
        select: { productId: true },
      });

      // C1 (2026-07-30 owner decision): early payoff derecognizes the HP
      // receivable in full — any ECL allowance still sitting on 11-2102 for
      // this contract is now stale and must release back to P&L. Same
      // convention as the JP5/write-off consume-then-release helper
      // (glContractBalance + EclStageReverseTemplate), minus the "consume"
      // leg — JP4 has no loss to net the provision against.
      // รีวิว M-2 (Task 41): สัญญาณเตือน 11-2102 ติดลบของทางไม่ managed ส่งหลัง commit (`epWarnings`) — เดิมยิงในธุรกรรม ⇒ ทาง QR ที่ถอย
      // savepoint (JP4 ไม่ได้ลง) ยังได้ warning ของ JP4 ที่ไม่เกิด
      const eclWarnings: DeferredWarning[] = [];
      const ecl = await this.releaseEclOnPayoff(tx, id, managed, paidDate, eclWarnings);
      if (eclWarnings.length > 0) epWarnings = [...epWarnings, ...eclWarnings];
      if (managed && ecl) {
        const entry = await tx.journalEntry.findUniqueOrThrow({
          where: { entryNumber: ecl.entryNo },
          select: { id: true, entryNumber: true },
        });
        journalEntries.push(entry);
      }

      // Ownership release: FINANCE → null. Customer owns the device once
      // the contract is closed via payoff, same semantics as COMPLETED.
      if (updated?.productId) {
        if (managed) {
          await this.productsService.transferOwnership(updated.productId, null, tx);
        } else {
          try {
            await this.productsService.transferOwnership(updated.productId, null, tx);
          } catch (err) {
            this.logger.error(
              `Failed to release product ownership on early payoff for contract ${id}: ${err instanceof Error ? err.message : err}`,
            );
          }
        }
      }
      if (managed) {
        const receipt = await this.receiptsService.generateReceipt(
          id,
          null,
          'EARLY_PAYOFF',
          quote.totalPayoff,
          null,
          dto.paymentMethod,
          dto.referenceNo ?? null,
          userId,
          paidDate,
          jp4EntryNumber, // ผูกรายการ JP4 + คัดลอก receiptTax (ใบกำกับภาษีตามบัญชี 16.1 · 2026-10-18)
          { client: tx, financeCompanyId },
        );
        receiptNumber = receipt.receiptNumber;
        receiptId = receipt.id;
        await tx.auditLog.create({
          data: {
            userId,
            action: 'EARLY_PAYOFF_EXECUTED',
            entity: 'contract',
            entityId: id,
            newValue: {
              actorId: managed.actorId,
              contractId: id,
              financeCompanyId,
              originShopCompanyId: managed.originShopCompanyId,
              originBranchId: managed.originBranchId,
              productId: managed.productId,
              paymentIds: unpaidPayments.map((payment) => payment.id),
              receiptId,
              receiptNumber,
              journalEntryIds: journalEntries.map((entry) => entry.id),
              journalEntryNumbers: journalEntries.map((entry) => entry.entryNumber),
              paymentEvidenceId,
              slipFingerprintId,
              status: 'EARLY_PAYOFF',
            },
          },
        });
      }
    };
    if (managed) await execute(managed.client);
    // ทาง QR (Task 41) — ธุรกรรมของ webhook (commit โดย webhook หลัง claim ลิงก์ในก้อนเดียวกัน)
    else if (gatewayMatch) await execute(gatewayMatch.tx);
    else
      await this.prisma.$transaction(execute, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    if (!managed && !gatewayMatch) emitDeferredWarnings(epWarnings);

    // Issue the EARLY_PAYOFF receipt (post-commit; generateReceipt has its own tx +
    // sequence lock). Mirrors the normal recordPayment path — a receipt failure must
    // NOT roll back the committed payoff, so it's logged and swallowed.
    const issueReceipt = async () => {
      try {
        const receipt = await this.receiptsService.generateReceipt(
          id,
          null,
          'EARLY_PAYOFF',
          quote.totalPayoff,
          null,
          dto.paymentMethod,
          dto.referenceNo ?? null,
          userId,
          paidDate, // D4 backdating — ใบเสร็จลงวันที่รับเงินจริง (ตรงกับ Payment/JE)
          jp4EntryNumber, // ผูกรายการ JP4 + คัดลอก receiptTax (ใบกำกับภาษีตามบัญชี 16.1 · 2026-10-18)
        );
        receiptNumber = receipt?.receiptNumber ?? null;
      } catch (err) {
        this.logger.error(
          `Failed to generate EARLY_PAYOFF receipt for contract ${id}: ${err instanceof Error ? err.message : err}`,
        );
        // ทาง QR (Task 41): ไม่มีพนักงานเห็นหน้าจอ และ PaySolutions ส่งซ้ำก็จบที่ claim — แจ้ง Sentry พร้อมอาร์กิวเมนต์ของการออกใบซ้ำ
        // (แบบเดียวกับใบรับชำระงวดของ webhook — accounting.md "ออกใบเสร็จซ้ำ")
        if (gatewayMatch)
          reportReceiptIssueFailure(err, {
            path: 'paysolutions-webhook-payoff',
            contractId: id,
            paymentId: null,
            installmentNo: null,
            journalEntryNumber: jp4EntryNumber ?? null,
            paymentMethod: dto.paymentMethod,
            amount: d(quote.totalPayoff).toFixed(2),
            transactionRef: dto.referenceNo ?? null,
            issuedById: userId,
            paidDate: paidDate.toISOString(),
          });
      }
    };
    if (!managed && !gatewayMatch) await issueReceipt();

    const afterCommit = async () => {
      if (managed) emitDeferredWarnings(epWarnings);
      // การเดินทางของลูกค้า (เจ้าของ 2026-09-24 "ไม่มีประวัติว่าลูกค้าปิดยอด"): เขียนหลัง tx commit
      // เหมือน CONTRACT_ACTIVATED — recordAfterCommit ไม่โยน และห้ามทำให้ปิดยอดที่สำเร็จแล้วล้มเหลว
      // data = เลขสัญญา/เลขใบเสร็จ/ยอดปิดเท่านั้น (PDPA — ไม่คัดลอกข้อมูลลูกค้า)
      if (this.journeyEntries) {
        try {
          const closed = await this.prisma.contract.findUnique({
            where: { id },
            select: { customerId: true, contractNumber: true },
          });
          if (closed) {
            await this.journeyEntries.recordAfterCommit({
              customerId: closed.customerId,
              kind: 'EARLY_PAYOFF',
              occurredAt: paidDate,
              // ทาง QR (Task 41) — ลูกค้าปิดยอดเองในไลน์ ไม่มีพนักงานกด
              actorType: gatewayMatch ? 'CUSTOMER' : 'STAFF',
              actorUserId: gatewayMatch ? null : userId,
              refType: 'contract',
              refId: id,
              data: {
                contractNumber: closed.contractNumber,
                receiptNumber,
                totalPayoff: quote.totalPayoff,
              },
              dedupeKey: journeyDedupeKey('EARLY_PAYOFF', id),
            });
          }
        } catch (err) {
          this.logger.error(
            `Failed to record EARLY_PAYOFF journey entry for contract ${id}: ${err instanceof Error ? err.message : err}`,
          );
        }
      }
    };
    if (managed) onDomainCommit(afterCommit);
    // ทาง QR (Task 41) — ลำดับเดียวกับทางปกติ (สัญญาณเตือน → ใบ EARLY_PAYOFF → journey) แต่เรียกโดย webhook หลังธุรกรรมของมัน commit
    else if (gatewayMatch)
      gatewayMatch.onCommit(async () => {
        emitDeferredWarnings(epWarnings);
        await issueReceipt();
        await afterCommit();
      });
    else await afterCommit();

    return {
      ...quote,
      status: 'EARLY_PAYOFF',
      paidDate,
      ...(managed ? { receiptId, receiptNumber } : {}),
    };
  }

  /**
   * Task 3: Shop→FINANCE settlement — posts `Dr depositAccountCode / Cr 11-2107`.
   * Call this after a `collectedByShop` early payoff when the shop remits the
   * collected cash to FINANCE, clearing the Dr 11-2107 receivable.
   */
  async shopCollectSettlement(id: string, userId: string, dto: ShopCollectSettlementDto) {
    const managed = await managedShopSettlement(this.prisma, id, userId);
    const execute = async (tx: Prisma.TransactionClient) => {
      if (!managed) await assertUnmanagedPayoffActor(tx, userId);
      const result = await this.shopCollectSettlementTemplate.execute(
        {
          contractId: id,
          depositAccountCode: dto.depositAccountCode,
          amount: dto.amount,
          postedById: userId,
          requestId: dto.requestId,
          ...(managed
            ? {
                postedAt: managed.checkedDate,
                ownedPosting: {
                  client: managed.client,
                  companyId: managed.financeCompanyId,
                  createdById: managed.actorId,
                  beforePost: (client) => managed.beforePost(client, managed.financeCompanyId),
                },
              }
            : {}),
        },
        tx,
      );

      // ขาคู่ฝั่ง SHOP (2026-09-05): Dr S21-1104 / Cr S11-1202 — เฉพาะเมื่อสมุด SHOP มี
      // เจ้าหนี้ SHOP_COLLECT ของสัญญานี้คุ้มยอด (ต้นทาง JP5 หลังฟีเจอร์นี้). แถวต้นทาง JP4
      // หรือแถวก่อนฟีเจอร์ไม่มีขา Cr S21-1104 มาก่อน → ข้ามพร้อม flag ไม่ดัน S21-1104 ติดลบ.
      // ใบ FINANCE ที่ dedupe (requestId ซ้ำ) → ไม่โพสต์ซ้ำเช่นกัน.
      let shopLegEntryNo: string | null = null;
      let shopLegSkipped: 'DEDUPED' | 'NO_SHOP_PAYABLE' | null = null;
      if (result.deduped) {
        shopLegSkipped = 'DEDUPED';
      } else {
        const amount = new Prisma.Decimal(String(dto.amount));
        const shopPayable = await shopCollectShopBalance(tx, id);
        if (shopPayable.plus('0.01').gte(amount)) {
          const shopCompany = managed
            ? { id: managed.shopCompanyId }
            : await tx.companyInfo.findFirst({
                where: { companyCode: 'SHOP', deletedAt: null },
                select: { id: true },
              });
          if (!shopCompany) throw new InternalServerErrorException('SHOP company not configured');
          if (managed) await managed.beforePost(tx, managed.shopCompanyId);
          const shopLeg = await new ShopCollectShopLegs(this.journalAutoService).postSettlement(
            {
              contractId: id,
              amount,
              shopCompanyId: shopCompany.id,
              requestId: dto.requestId,
              ...(managed
                ? {
                    postedAt: managed.checkedDate,
                    createdById: managed.actorId,
                  }
                : {}),
            },
            tx,
          );
          shopLegEntryNo = shopLeg.entryNumber;
        } else {
          shopLegSkipped = 'NO_SHOP_PAYABLE';
        }
      }

      const financeEntry = managed
        ? await tx.journalEntry.findUniqueOrThrow({
            where: { entryNumber: result.entryNo },
            select: { id: true },
          })
        : undefined;
      const shopEntry =
        managed && shopLegEntryNo
          ? await tx.journalEntry.findUniqueOrThrow({
              where: { entryNumber: shopLegEntryNo },
              select: { id: true },
            })
          : undefined;
      await tx.auditLog.create({
        data: {
          userId,
          action: 'SHOP_COLLECT_SETTLED',
          entity: 'contract',
          entityId: id,
          newValue: {
            ...(managed
              ? {
                  financeCompanyId: managed.financeCompanyId,
                  shopCompanyId: managed.shopCompanyId,
                  originBranchId: managed.originBranchId,
                  financeJournalEntryId: financeEntry!.id,
                  financeEntryNo: result.entryNo,
                  shopJournalEntryId: shopEntry?.id ?? null,
                }
              : {}),
            depositAccountCode: dto.depositAccountCode,
            amount: String(dto.amount),
            requestId: dto.requestId ?? null,
            deduped: result.deduped,
            shopLegEntryNo,
            shopLegSkipped,
          },
        },
      });
    };
    if (managed) await execute(managed.client);
    else
      await this.prisma.$transaction(execute, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });

    return { success: true, contractId: id };
  }
  /**
   * C1 (owner decision 2026-07-30): early payoff (JP4) never touched 11-2102 —
   * once the contract leaves the daily bad-debt-provision cron's scope
   * (ACTIVE/OVERDUE/DEFAULT/TERMINATED only), any ECL allowance still booked
   * on 11-2102 for it would sit on the balance sheet forever, with stale
   * ACTIVE BadDebtProvision rows never reconciled.
   *
   * Mirrors the JP5/write-off release convention exactly (see
   * `RepossessionsService.create` + `glContractBalance` +
   * `EclStageReverseTemplate`), minus the "consume against loss" leg — JP4 is
   * a full cash settlement with no derecognition loss to net the provision
   * against, so the entire GL balance (if any) releases straight to P&L.
   *
   * `EclStageReverseTemplate.execute` self-skips when reverseAmount <= 0, so
   * calling this twice on an already-released contract posts nothing new
   * (idempotent) — the GL balance nets to 0 after the first release.
   */
  private async releaseEclOnPayoff(
    tx: Prisma.TransactionClient,
    contractId: string,
    managed?: ManagedPayoffExecution,
    paidDate?: Date,
    /** ทางไม่ managed: สัญญาณเตือนถูกเก็บที่นี่ให้ผู้เรียกส่งหลัง commit (ไม่ยิงในธุรกรรม) */
    deferredWarnings?: DeferredWarning[],
  ): Promise<{ entryNo: string } | null> {
    let result: { entryNo: string } | null = null;
    const bal = await glContractBalance(tx, contractId, '11-2102', 'cr');
    // Negative 11-2102 = GL anomaly (Dr > Cr — e.g. past mis-posted JE). Same
    // alarm-and-skip convention as JP5/write-off (M1 hardening) — never
    // auto-heal, surface for manual investigation instead.
    if (bal.lt(0)) {
      const warn = async () => {
        Sentry.captureMessage('JP4 payoff: negative 11-2102 balance', {
          level: 'warning',
          tags: { subsystem: 'bad-debt' },
          extra: { contractId, balance: bal.toFixed(2) },
        });
      };
      if (managed) onDomainCommit(warn);
      else if (deferredWarnings)
        deferredWarnings.push({
          message: 'JP4 payoff: negative 11-2102 balance',
          tags: { subsystem: 'bad-debt' },
          extra: { contractId, balance: bal.toFixed(2) },
        });
      else await warn();
    }
    if (bal.gt(0)) {
      const activeRow = await tx.badDebtProvision.findFirst({
        where: { contractId, status: 'ACTIVE', deletedAt: null },
        orderBy: { provisionDate: 'desc' },
      });
      result = await this.eclStageReverseTemplate.execute(
        {
          contractId,
          reverseAmount: bal,
          fromBucket: activeRow?.agingBucket ?? 'CURRENT',
          toBucket: 'CURRENT',
          ...(managed
            ? {
                companyId: managed.financeCompanyId,
                createdById: managed.actorId,
                postedAt: paidDate,
              }
            : {}),
        },
        tx,
      );
    }

    // ALWAYS mark ACTIVE rows REVERSED — the contract is now settled in full,
    // so there is no more receivable left to provide against. Same convention
    // as RepossessionsService's "REVERSE stale ACTIVE rows" step after JP5.
    await tx.badDebtProvision.updateMany({
      where: { status: 'ACTIVE', contractId, deletedAt: null },
      data: { status: 'REVERSED' },
    });
    return result;
  }

  /** Shared findOne - reuses Prisma query for contract with full includes */
  private async findOne(id: string, client: Prisma.TransactionClient = this.prisma) {
    const contract = await client.contract.findUnique({
      where: { id },
      include: {
        customer: true,
        product: { include: { prices: true } },
        branch: { select: { id: true, name: true } },
        salesperson: { select: { id: true, name: true, nickname: true } },
        reviewedBy: { select: { id: true, name: true, nickname: true } },
        interestConfig: true,
        payments: { where: { deletedAt: null }, orderBy: { installmentNo: 'asc' } },
        signatures: true,
        eDocuments: true,
        contractDocuments: {
          orderBy: { createdAt: 'desc' },
          include: { uploadedBy: { select: { id: true, name: true, nickname: true } } },
        },
        creditCheck: {
          include: {
            checkedBy: { select: { id: true, name: true, nickname: true } },
          },
        },
      },
    });
    if (!contract || contract.deletedAt) throw new NotFoundException('ไม่พบสัญญา');
    return contract;
  }
}
