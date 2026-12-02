import {
  Injectable,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
  Logger,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  UpdateRepossessionDto,
  REPOSSESSION_RETURN_REASONS,
  RepossessionReturnReason,
} from './dto/create-repossession.dto';
import { ConditionGrade, RepossessionStatus, ProductStatus, Repossession } from '@prisma/client';
import { d, dAdd, dSub } from '../../utils/decimal.util';
import { computePayoffQuote, countNotDueInstallments } from '../contracts/compute-payoff-quote';
import { JournalAutoService } from '../journal/journal-auto.service';
import {
  RepossessionJP5Template,
  RepossessionJePreview,
} from '../journal/cpa-templates/repossession-jp5.template';
import { RefundPayoutTemplate } from '../journal/cpa-templates/refund-payout.template';
import { RefundWaiveTemplate } from '../journal/cpa-templates/refund-waive.template';
import { TradeInValuationService } from '../trade-in/services/trade-in-valuation.service';
import { TradeInLifecycleService } from '../trade-in/services/trade-in-lifecycle.service';
import { lookupTableBase, TableBaseHint } from './table-base.util';
import { ShopCollectShopLegs } from '../journal/cpa-templates/shop-collect-shop-legs.template';
import {
  shopCollectTypedBalance,
  deviceReturnFinanceBalance,
  // helper ของ Phase 1 — Σ deviceReturnAmount ของ item ใน batch POSTED ต่อสัญญา (same-type only)
  postedDeductionsByContract,
  DEVICE_RETURN_DEDUCTION_COLUMNS,
} from '../interco-settlement/interco-typed-balance';
import { CreditNoteDocumentService } from '../receipts/services/credit-note-document.service';
import { CreditNoteDeliveryService } from '../receipts/services/credit-note-delivery.service';
import { CONTRACT_ADVANCE_COLUMNS_CLEARED } from '../journal/contract-close-advances';
import { DeferredWarning, warningsOf } from '../journal/deferred-warning';
import { Decimal } from '@prisma/client/runtime/library';
import { validatePeriodOpen } from '../../utils/period-lock.util';
import { isFutureBkkDay, bkkYearMonth } from '../../utils/date.util';
import { getBranchScope } from '../auth/branch-access.util';
import { syncPriceRowsFromColumns } from '../../utils/product-price-sync.util';
import { syncFinancePriceRow, templateFinancePrice, templateKeyOf } from '../../utils/product-finance-price.util';
import { countPhotoAngles } from '../quality-control/photo-angles.util';
import {
  assertNoPendingBankRefund,
  findPendingBankRefunds,
  pendingBankRefundMessage,
} from '../refunds/pending-bank-refund';

/** Authenticated request user — service-level branch scoping (BranchGuard delegates to us). */
export type RequestUser = { id: string; role?: string; branchId?: string | null };

const TWO_DP = (d: Prisma.Decimal) => d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

// Valid status transitions for repossession workflow
// 2026-09-05: "ขายแล้ว" ตั้งด้วยมือไม่ได้อีกต่อไป — ขายเครื่องยึดผ่าน POS แล้ว
// SaleWriterService.closeRepossessionOnSale ปิดรายการให้เอง (พร้อมราคาขายจริง + JE ฝั่ง SHOP)
const VALID_TRANSITIONS: Record<string, string[]> = {
  REPOSSESSED: ['UNDER_REPAIR', 'READY_FOR_SALE'],
  UNDER_REPAIR: ['READY_FOR_SALE'],
  READY_FOR_SALE: [],
};

/** ราคาเดียว (2026-09-05): มีค่าเมื่อส่งราคาประเมินมาเท่านั้น — ไม่มี 'MARKET' อีกต่อไป */
type MarketValueSource = 'APPRAISAL' | null;

/** ยึดได้ไหม ณ ตอน preview — สถานะสัญญา + strict mode (กติกาเดียวกับ create()) */
/** ข้อความด่านยึดที่ preview (`eligibility`) และ `create()` ต้องใช้ตัวเดียวกัน (review 2026-09-05) */
export const ZERO_OUTSTANDING_MSG =
  'สัญญานี้ไม่มียอดค้างชำระ — ผ่อนครบแล้วเครื่องเป็นของลูกค้า ยึดคืนไม่ได้ (ถ้ายอดค้างหายเพราะข้อมูลผิด ให้ตรวจงวดชำระของสัญญาก่อน)';
export const RE_REPOSSESSION_MSG =
  'เครื่องนี้เคยถูกยึดคืนมาแล้ว — ระบบรองรับการยึดเครื่องเดียวกันได้ครั้งเดียว (แจ้งผู้ดูแลระบบ)';

export interface RepossessionEligibility {
  canRepossess: boolean;
  reason: string | null;
}

/**
 * ข้อมูลตั้งต้นของการยึด/รับคืนที่ผ่านการยืนยันแล้ว (2026-09-20) — มาจากใบรับเครื่องคืน
 * (DeviceReturnsService.confirm) ไม่ใช่ DTO สาธารณะ. company ids มาจาก assertRepossessionPeriodsOpen.
 */
export interface RepossessionCreateInput {
  contractId: string;
  /** วันรับเครื่องจริง (DeviceReturn.deviceReceivedAt) */
  repossessedDate: Date;
  /** วันลงบัญชี — JP5 entryDate + period guard (ต้องผ่าน assertRepossessionPeriodsOpen ก่อน) */
  paymentDate: Date;
  conditionGrade: string;
  /** ราคาประเมิน 2 ตำแหน่ง — คอลัมน์ Decimal(12,2) ของใบ แปลงเป็น number ได้ตรงตัว */
  appraisalPrice: number;
  repairCost?: number;
  notes?: string;
  returnReason?: RepossessionReturnReason;
  discountPct?: number;
  /** ผู้ตรวจสภาพ/ตีราคาที่สาขา (DeviceReturn.receivedById) */
  appraisedById: string;
  /** สาขาที่รับเครื่องจริง — ไปเป็น product.branchId (D7 รับข้ามสาขาได้) */
  receivingBranchId: string;
  deviceReturnId: string;
  financeCompanyId: string;
  shopCompanyId: string;
}

export interface RepossessionCreateResult {
  repossession: Repossession;
  outstandingBalance: Prisma.Decimal;
  totalPaid: Prisma.Decimal;
  creditNote?: { outcome: string; receiptId?: string };
  /** สัญญาณเตือนของ JP5 (คอลัมน์เงินของลูกค้าไม่ตรงบัญชี) — ผู้เรียกส่งหลังธุรกรรม commit (emitDeferredWarnings) */
  warnings: readonly DeferredWarning[];
}

/** ราคากลางแนะนำจากตารางรับซื้อมือสอง — รูปเดียวกับใบรับเครื่องคืน (table-base.util.ts) */
export type RepossessionValuationHint = TableBaseHint;

@Injectable()
export class RepossessionsService {
  private readonly logger = new Logger(RepossessionsService.name);

  constructor(
    private prisma: PrismaService,
    private journalAutoService: JournalAutoService,
    private repossessionJP5Template: RepossessionJP5Template,
    private refundPayoutTemplate: RefundPayoutTemplate,
    private refundWaiveTemplate: RefundWaiveTemplate,
    private creditNoteDocumentService: CreditNoteDocumentService,
    private cnDeliveryService: CreditNoteDeliveryService,
  ) {}

  /** ตารางรับซื้อมือสอง — สร้างภายในเพราะพึ่งแค่ PrismaService (ไม่แตะ constructor ที่มี 4 จุดสร้างใน spec) */
  private readonly valuationService = new TradeInValuationService(this.prisma);

  /** ขาคู่ฝั่ง SHOP ของการยึด (2026-09-05) — สร้างภายในด้วยเหตุผลเดียวกับ valuationService */
  private readonly shopLegs = new ShopCollectShopLegs(this.journalAutoService);

  /** ราคาประเมินต่างจากตารางรับซื้อเกินสัดส่วนนี้ → ต้องระบุเหตุผลในหมายเหตุ (ตัวเลขชุดเดียวกับหน้ารับซื้อ ±15%) */
  /** ±15% — ชุดเดียวกับหน้ารับซื้อ (`TradeInLifecycleService.PRICE_CEILING_RATIO` = 1.15) */
  static readonly TABLE_DEVIATION_LIMIT = new Prisma.Decimal(
    TradeInLifecycleService.PRICE_CEILING_RATIO,
  ).minus(1);

  async findAll(
    filters: { status?: string; branchId?: string; page?: number; limit?: number },
    user?: RequestUser,
  ) {
    const where: Record<string, unknown> = { deletedAt: null };

    if (filters.status) {
      where.status = filters.status;
    }

    const scope = getBranchScope(user);
    if (user && !scope.all) {
      // Branch-scoped role (BM) — บังคับสาขาตัวเอง ไม่สน branchId จาก client
      if (!scope.branchId) {
        return { data: [], total: 0, page: 1, limit: filters.limit || 20, totalPages: 0 };
      }
      where.contract = { branchId: scope.branchId };
    } else if (filters.branchId) {
      where.contract = { branchId: filters.branchId };
    }

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(200, Math.max(1, filters.limit || 20));

    const [data, total] = await Promise.all([
      this.prisma.repossession.findMany({
        where,
        include: {
          contract: {
            select: {
              id: true,
              contractNumber: true,
              customer: { select: { id: true, name: true, phone: true } },
              branch: { select: { id: true, name: true } },
              sellingPrice: true,
              financedAmount: true,
            },
          },
          product: {
            select: {
              id: true,
              name: true,
              brand: true,
              model: true,
              imeiSerial: true,
              status: true,
            },
          },
          appraisedBy: { select: { id: true, name: true, nickname: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.repossession.count({ where }),
    ]);

    // Phase 3 Task 6 — batch-attach the ใบลดหนี้ (CN) auto-issued at JP5
    // repossession time (CreditNoteDocumentService.issueForContract, source
    // REPOSSESSION), so RepossessionsPage can render a "ใบลดหนี้"/resend
    // action without a per-row Receipt lookup. Two small batched queries
    // (never per-row) scoped to just the contracts on this page.
    const contractIds = data.map((r) => r.contract.id).filter(Boolean);
    const receiptByContractId = new Map<
      string,
      { id: string; receiptNumber: string; contractId: string }
    >();
    if (contractIds.length) {
      const receipts = await this.prisma.receipt.findMany({
        where: { contractId: { in: contractIds }, cnSource: 'REPOSSESSION', deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: { id: true, receiptNumber: true, contractId: true },
      });
      for (const r of receipts) {
        if (r.contractId && !receiptByContractId.has(r.contractId)) {
          receiptByContractId.set(r.contractId, r);
        }
      }
    }
    const cnReceiptIds = [...receiptByContractId.values()].map((r) => r.id);
    const lastStatusByReceiptId = new Map<string, string>();
    if (cnReceiptIds.length) {
      const logs = await this.prisma.notificationLog.findMany({
        where: { category: 'CREDIT_NOTE', relatedId: { in: cnReceiptIds } },
        orderBy: { createdAt: 'desc' },
        select: { relatedId: true, status: true },
      });
      for (const log of logs) {
        if (log.relatedId && !lastStatusByReceiptId.has(log.relatedId)) {
          lastStatusByReceiptId.set(log.relatedId, log.status);
        }
      }
    }
    // ยอด 11-2107 SHOP_COLLECT คงค้างต่อสัญญา (2026-09-05) — ปุ่ม "รับโอนหน้าร้าน" โชว์เฉพาะ
    // แถวที่ยังมียอดให้ล้าง (เดิมโชว์ทุกแถวแล้วไป 400 ตอนกด). helper เดียวกับ guard ตอนยกเลิกสัญญา.
    const outstandingByContract = new Map<string, Prisma.Decimal>(
      await Promise.all(
        contractIds.map(
          async (cid) => [cid, await shopCollectTypedBalance(this.prisma, cid)] as const,
        ),
      ),
    );
    // ค่าเครื่องคืน (11-2107 typed DEVICE_RETURN) ที่ยังรอหักในรอบจ่าย INTER-CO (2026-09-20) —
    // NET = typed gross − Σ deviceReturnAmount ของ item ใน batch POSTED ของสัญญานั้น (**same-type เท่านั้น**
    // — กติกาที่ Phase 1 ตัดสิน; ขาหักของ batch ไม่ stamp contractId จึงอ่านจาก item). สูตร/helper เดียวกับ
    // IntercoPendingService.getPendingDeviceReturns — ห้ามเขียนสูตรรวม deduction ใหม่ที่นี่
    const deviceReturnByContract = new Map<string, Prisma.Decimal>();
    if (contractIds.length) {
      const deductedByContract = await postedDeductionsByContract(
        this.prisma,
        contractIds,
        DEVICE_RETURN_DEDUCTION_COLUMNS,
      );
      for (const cid of contractIds) {
        const gross = await deviceReturnFinanceBalance(this.prisma, cid);
        const net = gross.minus(deductedByContract.get(cid) ?? 0);
        deviceReturnByContract.set(cid, net.gt(0) ? net : new Prisma.Decimal(0));
      }
    }
    // "รอถ่ายรูป n/6" บนแถวพร้อมขาย (2026-09-07) — นับมุมจากตารางรูป ไม่โหลด base64
    const photoAngles = await countPhotoAngles(
      this.prisma,
      data.map((r) => r.product.id),
    );
    const dataWithCn = data.map((r) => {
      const cn = receiptByContractId.get(r.contract.id);
      return {
        ...r,
        product: { ...r.product, photoAngles: photoAngles.get(r.product.id) ?? 0 },
        shopCollectOutstanding: (
          outstandingByContract.get(r.contract.id) ?? new Prisma.Decimal(0)
        ).toFixed(2),
        deviceReturnOutstanding: (
          deviceReturnByContract.get(r.contract.id) ?? new Prisma.Decimal(0)
        ).toFixed(2),
        creditNote: cn
          ? {
              receiptId: cn.id,
              receiptNumber: cn.receiptNumber,
              lastDeliveryStatus: lastStatusByReceiptId.get(cn.id) ?? null,
            }
          : null,
      };
    });

    return { data: dataWithCn, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /**
   * Preview repossession P&L calculation for a contract.
   * Used by frontend to show live breakdown before creating.
   */
  async previewCalculation(
    contractId: string,
    options: {
      appraisalPrice?: number;
      discountPct?: number;
      /** เกรดสภาพ A-D — ถ้าส่งมา preview จะค้นตารางรับซื้อ (TradeInValuation) ให้เป็นราคากลางแนะนำ */
      conditionGrade?: string;
      /**
       * โหมดยืนยันใบรับเครื่องคืน (2026-09-20): เกรด/ราคาประเมินอ่านจากใบ (DeviceReturn) — query
       * conditionGrade/appraisalPrice ถูกละเลย เพื่อให้ preview === ใบที่จะถูกยืนยัน; discountPct ยังมาจาก
       * query. ใบต้องเป็นของสัญญานี้และยังไม่ถูกลบ ไม่งั้น 404.
       */
      deviceReturnId?: string;
    },
    user?: RequestUser,
  ) {
    const contract = await this.prisma.contract.findUnique({
      where: { id: contractId },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            brand: true,
            model: true,
            storage: true,
            costPrice: true,
            status: true,
          },
        },
        customer: { select: { id: true, name: true, phone: true } },
        payments: { where: { deletedAt: null }, orderBy: { installmentNo: 'asc' } },
      },
    });
    if (!contract || contract.deletedAt) throw new NotFoundException('ไม่พบสัญญา');

    const scope = getBranchScope(user);
    if (user && !scope.all) {
      // ตอบ 404 เดียวกับ "ไม่มีอยู่" — ไม่ยืนยันว่ามีสัญญาของสาขาอื่น
      if (!scope.branchId || contract.branchId !== scope.branchId) {
        throw new NotFoundException('ไม่พบสัญญา');
      }
    }

    let conditionGrade = options.conditionGrade;
    let appraisalInput: Prisma.Decimal | null =
      options.appraisalPrice != null ? new Prisma.Decimal(options.appraisalPrice) : null;
    if (options.deviceReturnId) {
      const deviceReturn = await this.prisma.deviceReturn.findFirst({
        where: { id: options.deviceReturnId, contractId, deletedAt: null },
        select: { conditionGrade: true, appraisalPrice: true },
      });
      if (!deviceReturn) throw new NotFoundException('ไม่พบใบรับเครื่องคืนของสัญญานี้');
      conditionGrade = deviceReturn.conditionGrade;
      appraisalInput = deviceReturn.appraisalPrice;
    }

    if (!contract.totalMonths || contract.totalMonths <= 0) {
      throw new BadRequestException('ข้อมูลสัญญาผิดพลาด: จำนวนงวดต้องมากกว่า 0');
    }

    // ยึดได้ไหม (2026-09-05): กติกาชุดเดียวกับ create() — บอกล่วงหน้าบนจอ แทนปล่อยให้กด
    // ยืนยันแล้วชน 400 (ปุ่ม "คืนเครื่อง" ในวิซาร์ดรับชำระเปิด overlay นี้กับสัญญา ACTIVE/OVERDUE/
    // DEFAULT ซึ่งใต้ strict mode ยึดไม่ได้เลย)
    const strictConfig = await this.prisma.systemConfig.findUnique({
      where: { key: 'jp5_require_terminated_status' },
    });
    const requireTerminated = strictConfig?.value === 'true';
    let eligibility: RepossessionEligibility = { canRepossess: true, reason: null };
    if (!['TERMINATED', 'DEFAULT', 'OVERDUE'].includes(contract.status)) {
      eligibility = {
        canRepossess: false,
        reason:
          'สัญญานี้ไม่อยู่ในสถานะที่ยึดคืนได้ — ต้องบอกเลิกสัญญาแล้ว (TERMINATED) หรือ DEFAULT/OVERDUE',
      };
    } else if (requireTerminated && contract.status !== 'TERMINATED') {
      eligibility = {
        canRepossess: false,
        reason:
          'ต้องส่งหนังสือบอกเลิกสัญญาก่อนยึดเครื่อง — เมื่อสัญญาเป็น "บอกเลิกแล้ว" ให้กดยึดจากหน้ายึดคืน รายการ "รอยึดเครื่อง"',
      };
    }
    if (eligibility.canRepossess && contract.product.status === 'REPOSSESSED') {
      eligibility = { canRepossess: false, reason: 'สินค้านี้ถูกยึดคืนแล้ว' };
    }
    if (eligibility.canRepossess) {
      // Repossession.productId @unique — เครื่องที่เคยมีแถวยึด (ยึด→ขายต่อ→ผ่อนใหม่→ค้างอีก) บันทึกซ้ำไม่ได้
      const priorRepossession = await this.prisma.repossession.findFirst({
        where: { productId: contract.productId, deletedAt: null },
        select: { id: true },
      });
      if (priorRepossession) eligibility = { canRepossess: false, reason: RE_REPOSSESSION_MSG };
    }

    // Use Prisma.Decimal throughout — chained Math.round on JS numbers
    // accumulates float drift on long installment plans (24+ months) and
    // can show users the wrong refund/profit by a few baht.
    let totalPaid = new Prisma.Decimal(0);
    // ยอดลูกหนี้คงค้างตามบัญชี (สูตรเดียวกับ create()) — ใช้ gate JOURNAL AUTO
    // ให้ตรงกับเงื่อนไขที่ create() จะลง JE จริง (outstanding > 0) เท่านั้น
    let outstandingForJe = new Prisma.Decimal(0);
    let remainingMonths = 0;
    for (const p of contract.payments) {
      if (p.status !== 'PAID') {
        remainingMonths += 1;
        const lateFee = p.lateFeeWaived ? new Prisma.Decimal(0) : new Prisma.Decimal(p.lateFee);
        outstandingForJe = outstandingForJe.add(p.amountDue).sub(p.amountPaid).add(lateFee);
      }
      totalPaid = totalPaid.add(p.amountPaid);
    }
    // ไม่มียอดค้าง = ผ่อนครบ เครื่องเป็นของลูกค้า — กติกาเดียวกับ create() (review 2026-09-05)
    if (eligibility.canRepossess && outstandingForJe.lte(0)) {
      eligibility = { canRepossess: false, reason: ZERO_OUTSTANDING_MSG };
    }
    // คำตัดสินเจ้าของ #24 (2026-10-31): คำขอคืนเงินที่อนุมัติแล้วแต่ยังไม่บันทึกผลธนาคาร — กติกาและข้อความเดียวกับ createInTx
    if (eligibility.canRepossess) {
      const pendingRefunds = await findPendingBankRefunds(this.prisma, contractId);
      if (pendingRefunds.length > 0) {
        eligibility = {
          canRepossess: false,
          reason: pendingBankRefundMessage(pendingRefunds, 'REPOSSESSION'),
        };
      }
    }

    // ยอดปิดสัญญา = สูตรเดียวกับปิดสัญญาก่อนกำหนด (computePayoffQuote — owner
    // 2026-07-20: ยอดยึดคืนต้องตรงกับ JP4 quote เสมอ). จุดที่เคยเพี้ยน: สูตรเก่า
    // หักส่วนลดจากฐาน ex-VAT และเอาค่าปรับไปหาร 1.07 + โดนส่วนลดด้วย
    const quote = computePayoffQuote({
      monthlyPayment: contract.monthlyPayment,
      remainingMonths,
      totalMonths: contract.totalMonths,
      creditBalance: contract.creditBalance,
      rescheduleAdvanceBalance: contract.rescheduleAdvanceBalance,
      // PR5ข (เจ้าของเคาะ 01/10/2569): ถังรวมหักแบบเงินพักค่าปรับดิว — สูตรเดียวกับหน้าปิดยอด (ยอดปิดเท่ากันเสมอ)
      advanceBalance: contract.advanceBalance,
      vatPct: contract.vatPct,
      sellingPrice: contract.sellingPrice,
      downPayment: contract.downPayment,
      storeCommission: contract.storeCommission,
      discountPctInput: options.discountPct,
      payments: contract.payments,
      // ฝ่ายบัญชี 16/10/2569 ข้อ 18.1 แบบ (ค) — ส่วนลดเฉพาะงวดที่ยังไม่ถึงกำหนด (ตัวนับเดียวกับปิดยอด · เจ้าของ 16/10 ใช้กับ JP5 ด้วย)
      notDueMonths: countNotDueInstallments(contract.payments.filter((p) => p.status !== 'PAID')),
    });
    const closingAmount = new Prisma.Decimal(quote.totalPayoff);
    // ราคาเดียว (2026-09-05): ราคาที่ใช้คำนวณกำไร/ขาดทุน = ราคาประเมินเท่านั้น — ตรงกับ create()
    // ทุกไบต์ (create ไม่อ่าน marketValue จาก DTO). ไม่มีราคาประเมิน = ยังคำนวณไม่ได้ (source null);
    // ไม่ถอยไป costPrice — ต้นทุนซื้อเข้าไม่ใช่ราคากลาง เคยทำให้จอโชว์เลขที่ไม่มีวันถูกบันทึกจริง
    const marketValueSource: MarketValueSource = appraisalInput ? 'APPRAISAL' : null;
    const marketValue = appraisalInput ?? new Prisma.Decimal(0);

    // ราคากลางแนะนำจากตารางรับซื้อมือสอง (ยี่ห้อ+รุ่น+ความจุ+เกรด) — ตารางเดียวกับ
    // หน้ารับซื้อ (TradeInValuationService.lookupValuation). ไม่พบ = ให้พนักงานกรอกเอง.
    // preview-only: ล้มเหลวต้องไม่ล้มทั้ง response (pattern เดียวกับ journalPreview)
    const valuation = conditionGrade
      ? await lookupTableBase(this.valuationService, contract.product, conditionGrade)
      : null;
    // คำตัดสินเจ้าของ 2026-09-05: ไม่มีเงินคืนส่วนต่างให้ลูกค้า (ปพพ. ม.574 ไม่บังคับคืน) —
    // supersede คำสั่ง 2026-08-08 ข้อ 2. กำไร/ขาดทุนบนจอ = ราคาประเมิน − ยอดปิดสัญญา
    const customerRefund = new Prisma.Decimal(0);
    const profitLoss = TWO_DP(marketValue.sub(closingAmount));
    // ถังพักงวดสุดท้ายที่ยอดปิด "ดูดซับจริง" — clamp ด้วยยอดในถังจริงอีกชั้น
    const parkReliefPreview = Prisma.Decimal.max(
      0,
      Prisma.Decimal.min(
        d(quote.rescheduleAdvanceApplied),
        d(contract.rescheduleAdvanceBalance ?? 0),
      ),
    );

    // JOURNAL AUTO preview (owner 2026-07-20) — dry-run JP5 ผ่าน buildJe ตัวเดียวกับตอน post จริง
    // ใน createInTx จึงตรงกันเสมอ. ใบรับเครื่องคืน (2026-09-20): ขา Dr = 11-2107 ลูกหนี้-หน้าร้าน
    // typed DEVICE_RETURN เสมอ (ไม่มีขาเงินสดวันรับเครื่อง — ค่าเครื่องหักในรอบจ่าย INTER-CO).
    // Preview fail ต้องไม่ล้มทั้ง response.
    let journalPreview: RepossessionJePreview | null = null;
    if (outstandingForJe.greaterThan(0)) {
      try {
        journalPreview = await this.repossessionJP5Template.previewJe({
          contractId,
          depositAccountCode: '11-2107',
          repossessionValue: marketValue,
          shopReceivableType: 'DEVICE_RETURN',
          deviceReturnId: options.deviceReturnId,
          customerRefund: customerRefund.gt(0) ? customerRefund : undefined,
          // ถังพักงวดสุดท้ายที่ยอดปิดดูดซับจริง → Dr 21-1103 (คำสั่งเจ้าของ
          // 2026-08-16 §จุดหัก 3). ต้องส่งทั้ง preview และ createInTx ไม่งั้น
          // preview ≠ posted
          parkRelief: parkReliefPreview.gt(0) ? parkReliefPreview : undefined,
          // ส่วนลดยอดปิดตัวเดียวกับบนจอ (quote) → Dr 52-1106 (คำตอบฝ่ายบัญชี ฉบับรวม ข้อ 5 · 30/09/2569
          // แบบ (ก)) — ส่งทั้ง preview และ createInTx เช่นเดียวกัน
          discount: quote.discountAmount > 0 ? d(quote.discountAmount) : undefined,
        });
      } catch (err) {
        this.logger.warn(
          `JP5 preview failed for contract ${contractId}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    // Internally calculated with Decimal for precision; return as numbers
    // since frontend uses .toLocaleString() and numeric comparisons.
    // The Decimal accumulators above guarantee no float drift; the .toNumber()
    // at the end is safe because each value is already rounded to 2 decimals.
    return {
      contract: {
        id: contract.id,
        contractNumber: contract.contractNumber,
        customer: contract.customer,
        product: {
          name: contract.product.name,
          brand: contract.product.brand,
          model: contract.product.model,
        },
        totalMonths: contract.totalMonths,
        monthlyPayment: Number(contract.monthlyPayment),
        sellingPrice: Number(contract.sellingPrice),
        financedAmount: Number(contract.financedAmount),
        storeCommission: Number(contract.storeCommission || 0),
      },
      calculation: {
        remainingMonths,
        totalPaid: TWO_DP(totalPaid).toNumber(),
        // ยอดค้างก่อนหัก (ค่างวด × งวดคงเหลือ) + บรรทัดที่หักออก — จอต้องไล่
        // "รวมค้าง → หักล่วงหน้า → หักค่าปรับดิวพัก → หักถังรวม → ยอดค้าง" เหมือนหน้าปิดก่อนกำหนด
        // เพราะ outstandingBalance หักถังพัก (เจ้าของ 2026-09-23) และถังรวม (PR5ข) ไปแล้ว
        totalRemaining: quote.totalRemaining,
        advancePayment: quote.advancePayment,
        outstandingBalance: quote.remainingBalance,
        principalExVat: quote.remainingExVat,
        financeCost: quote.financeCost,
        remainingCost: quote.remainingCost,
        grossProfit: quote.grossProfit,
        // ฝ่ายบัญชี 16/10/2569 ข้อ 18.1 แบบ (ค): งวดที่ถึงกำหนดแล้วไม่ได้ส่วนลด (ยึดคืนส่วนใหญ่ค้างหลายงวด ⇒ ส่วนลดเล็กลง · 51-1102 สูงขึ้น)
        notDueMonths: quote.notDueMonths,
        dueMonths: quote.dueMonths,
        discountableMonths: quote.discountableMonths,
        discountBase: quote.discountBase,
        discountPct: quote.discountPercent,
        discountAmount: quote.discountAmount,
        unpaidLateFees: quote.unpaidLateFees,
        rescheduleAdvanceApplied: quote.rescheduleAdvanceApplied,
        // PR5ข: เงินรับล่วงหน้าถังรวมที่ยอดปิดหัก (JP5 ล้าง 21-1103 ทั้งยอดในบัญชีอยู่แล้ว — บรรทัดเงินพักไม่รวมยอดนี้)
        advanceBalanceApplied: quote.advanceBalanceApplied,
        closingAmount: closingAmount.toNumber(),
        marketValue: TWO_DP(marketValue).toNumber(),
        marketValueSource,
        customerRefundEnabled: false,
        customerRefund: customerRefund.toNumber(),
        profitLoss: profitLoss.toNumber(),
      },
      journalPreview,
      valuation,
      eligibility,
    };
  }

  async findOne(id: string, user?: RequestUser) {
    const repo = await this.prisma.repossession.findUnique({
      where: { id },
      include: {
        contract: {
          include: {
            customer: true,
            branch: { select: { id: true, name: true } },
            payments: { where: { deletedAt: null }, orderBy: { installmentNo: 'asc' } },
          },
        },
        product: { include: { prices: true } },
        appraisedBy: { select: { id: true, name: true, nickname: true } },
      },
    });
    if (!repo) throw new NotFoundException('ไม่พบข้อมูลการยึดคืน');

    const scope = getBranchScope(user);
    if (user && !scope.all) {
      // ตอบ 404 เดียวกับ "ไม่มีอยู่" — ไม่ยืนยันว่ามี record ของสาขาอื่น
      if (!scope.branchId || repo.contract.branchId !== scope.branchId) {
        throw new NotFoundException('ไม่พบข้อมูลการยึดคืน');
      }
    }

    return repo;
  }

  /**
   * ด่านนอก tx ของการยึด/รับคืน (2026-09-20 — เดิมอยู่ต้น create()): วันลงบัญชีต้องไม่เป็นอนาคต
   * (วันปฏิทินไทย), ต้องอยู่เดือนปัจจุบัน (ใบลดหนี้ออกเดือนปัจจุบันเสมอ — คำสั่งเจ้าของ 2026-08-08
   * ข้อ 3 — JE ต้องอยู่งวดภาษีเดียวกัน), และงวดบัญชีของ **ทั้งสองบริษัท** ต้องเปิด (JP5 ลงสมุด
   * FINANCE, ใบรับเข้าสต็อกลงสมุด SHOP). บริษัทไม่ครบ = fail LOUD (validatePeriodOpen เงียบเมื่อไม่มี
   * companyId ซึ่งจะปิด guard ที่ด่านนี้มีไว้). ผู้เรียก: DeviceReturnsService.confirm ก่อนเปิด tx.
   */
  async assertRepossessionPeriodsOpen(
    paymentDate: Date,
  ): Promise<{ financeCompanyId: string; shopCompanyId: string }> {
    if (isFutureBkkDay(paymentDate)) {
      throw new BadRequestException('วันที่รับเงินต้องไม่เป็นวันในอนาคต');
    }
    if (bkkYearMonth(paymentDate) !== bkkYearMonth(new Date())) {
      throw new BadRequestException(
        'วันที่รับเงินย้อนหลังได้เฉพาะภายในเดือนปัจจุบัน (ใบลดหนี้ต้องอยู่งวดภาษีเดียวกับ JE)',
      );
    }
    const financeCompany = await this.prisma.companyInfo.findFirst({
      where: { companyCode: 'FINANCE', deletedAt: null },
      select: { id: true },
    });
    if (!financeCompany) {
      throw new InternalServerErrorException('FINANCE company not configured');
    }
    await validatePeriodOpen(this.prisma, paymentDate, financeCompany.id);
    const shopCompany = await this.prisma.companyInfo.findFirst({
      where: { companyCode: 'SHOP', deletedAt: null },
      select: { id: true },
    });
    if (!shopCompany) {
      throw new InternalServerErrorException('SHOP company not configured');
    }
    await validatePeriodOpen(this.prisma, paymentDate, shopCompany.id);
    return { financeCompanyId: financeCompany.id, shopCompanyId: shopCompany.id };
  }

  /**
   * ยึด/รับเครื่องคืน — ตรรกะใน tx ของ create() เดิม (2026-09-20 ใบรับเครื่องคืน). ผู้เรียก
   * (DeviceReturnsService.confirm) เปิด $transaction เอง, เรียก assertRepossessionPeriodsOpen ก่อน,
   * แปลง P2002 (Repossession.productId @unique แพ้ race) เป็น 409 เอง (tx ของมัน abort แล้ว —
   * re-query ที่นี่ไม่ได้), และส่งไลน์ใบลดหนี้ **หลัง commit** (cnDeliveryService.deliver) เอง.
   *
   * โพสต์ใน tx: แถว Repossession → สัญญา CLOSED_BAD_DEBT → JP5 (ขา Dr 11-2107 typed DEVICE_RETURN
   * เสมอ — ไม่มีขาเงินสด/โหมดโอนสดอีกต่อไป) → ขาคู่ SHOP (Dr S11-2002 / Cr S21-1104 DEVICE_RETURN)
   * → คอลัมน์เงินของลูกค้าทั้งสาม = 0 + audit ถังพัก (PR6 — JP5 หักเงินของลูกค้าทุกประเภทตามบัญชีแล้ว) → flip
   * ECL rows → ใบลดหนี้ → เครื่อง REPOSSESSED + กรรมสิทธิ์ SHOP + มือสอง + branchId = สาขาที่รับ → audit
   * REPOSSESSION (tx.auditLog.create — atomic กับสถานะ; หลุด Merkle chain โดยตั้งใจเหมือนเดิม · PR6: มี
   * `closeAdvances` = คอลัมน์ก่อนตั้งเป็นศูนย์คู่กับยอดที่ JP5 หักตามบัญชี). สัญญาณเตือนของ JP5 คืนใน `warnings`
   * ให้ผู้เรียกส่งหลัง commit.
   */
  async createInTx(
    tx: Prisma.TransactionClient,
    input: RepossessionCreateInput,
    actorUserId: string,
  ): Promise<RepossessionCreateResult> {
    if (
      input.returnReason != null &&
      !Object.prototype.hasOwnProperty.call(REPOSSESSION_RETURN_REASONS, input.returnReason)
    ) {
      throw new BadRequestException('กรุณาเลือกเหตุผลคืนเครื่องที่ถูกต้อง');
    }
    if (input.returnReason === 'OTHER' && !input.notes?.trim()) {
      throw new BadRequestException('กรุณาระบุรายละเอียดเหตุผลคืนเครื่อง');
    }
    const validGrades = ['A', 'B', 'C', 'D'];
    if (!validGrades.includes(input.conditionGrade)) {
      throw new BadRequestException(`เกรดสภาพต้องเป็น ${validGrades.join(', ')}`);
    }

    // #24 — ล็อกแถวสัญญาก่อนอ่าน (ผู้เรียกจองใบรับเครื่องคืนก่อนแตะสัญญา — ลำดับเดียวกับ reject/cancel): ด่านคำขอคืนเงินข้างล่าง
    // อ่านใต้ล็อกนี้ และ approveRefund ล็อกแถวเดียวกัน FOR SHARE ก่อนอ่านสถานะสัญญา ⇒ อนุมัติคืนเงินกับยึดเรียงกันเสมอ
    await tx.$queryRaw`SELECT id FROM contracts WHERE id=${input.contractId} FOR UPDATE`;
    const contract = await tx.contract.findUnique({
      where: { id: input.contractId },
      include: {
        product: true,
        // mirror previewCalculation — แถว soft-deleted ห้ามเข้าสูตรยอดปิด/JP5 gate
        payments: { where: { deletedAt: null }, orderBy: { installmentNo: 'asc' } },
      },
    });

    if (!contract || contract.deletedAt) throw new NotFoundException('ไม่พบสัญญา');
    // CPA Manual Termination Policy (ปพพ.386 + termination_policy.docx):
    //   ยึดเครื่อง (JP5) ต้องมีหนังสือบอกเลิกสัญญาดิสแพตช์แล้ว = status='TERMINATED'
    //   ใบรับเครื่องคืนแบบคืนเอง (VOLUNTARY) ถูก flip เป็น TERMINATED ตั้งแต่ตอนสาขาบันทึก (D4)
    //   จึงผ่านด่านนี้โดยโครงสร้าง. DEFAULT/OVERDUE คงไว้เพื่อ legacy compat (strict mode ปิด)
    if (!['TERMINATED', 'DEFAULT', 'OVERDUE'].includes(contract.status)) {
      throw new BadRequestException(
        'สัญญานี้ไม่อยู่ในสถานะที่สามารถยึดคืนได้ — ต้องเป็น TERMINATED (ส่งหนังสือบอกเลิกแล้ว) หรือ DEFAULT/OVERDUE',
      );
    }
    const strictTerminationConfig = await tx.systemConfig.findUnique({
      where: { key: 'jp5_require_terminated_status' },
    });
    const requireTerminated = strictTerminationConfig?.value === 'true';
    if (requireTerminated && contract.status !== 'TERMINATED') {
      throw new BadRequestException(
        'JP5 strict mode: ต้องส่งหนังสือบอกเลิกสัญญา (CONTRACT_TERMINATION_60D) ก่อนยึดเครื่อง — ' +
          'เมื่อสัญญาเป็น TERMINATED แล้ว ให้กดยึดเครื่องจากหน้ายึดคืน (/repossessions) รายการ "รอยึดเครื่อง"',
      );
    }

    if (contract.product.status === 'REPOSSESSED') {
      throw new BadRequestException('สินค้านี้ถูกยึดคืนแล้ว');
    }
    // Repossession.productId @unique — loop ยึด→ขายต่อ→ผ่อนใหม่→ยึดซ้ำ ชนด่านนี้ก่อน JP5 (ไม่ใช่ P2002 กลางทาง)
    const priorRepossession = await tx.repossession.findFirst({
      where: { productId: contract.productId, deletedAt: null },
      select: { id: true },
    });
    if (priorRepossession) {
      throw new ConflictException(RE_REPOSSESSION_MSG);
    }

    if (!contract.totalMonths || contract.totalMonths <= 0) {
      throw new BadRequestException('ข้อมูลสัญญาผิดพลาด: จำนวนงวดต้องมากกว่า 0');
    }

    // ยอดค้าง (รวมค่าปรับ) — ใช้เฉพาะ gate JP5 + audit trail/return ไม่ใช่ฐานคำนวณยอดปิด
    let outstandingBalance = new Prisma.Decimal(0);
    let totalPaid = new Prisma.Decimal(0);
    let remainingMonths = 0;
    for (const p of contract.payments) {
      if (p.status !== 'PAID') {
        const lateFee = p.lateFeeWaived ? new Prisma.Decimal(0) : d(p.lateFee);
        outstandingBalance = dAdd(
          outstandingBalance,
          dSub(dAdd(d(p.amountDue), lateFee), d(p.amountPaid)),
        );
        remainingMonths += 1;
      }
      totalPaid = dAdd(totalPaid, d(p.amountPaid));
    }

    // review 2026-09-05: ไม่มียอดค้าง = ผ่อนครบ เครื่องเป็นของลูกค้า (ปพพ. ม.572) — ยึดไม่ได้
    // และห้ามปล่อยให้เครื่องไหลเข้าสต็อก SHOP โดยไม่มีใบรับเข้า. preview.eligibility ใช้กติกาเดียวกัน
    if (outstandingBalance.lte(0)) {
      throw new BadRequestException(ZERO_OUTSTANDING_MSG);
    }
    // คำตัดสินเจ้าของ #24 (2026-10-31): ห้ามยืนยันรับเครื่องคืน/ยึดขณะมีคำขอคืนเงินที่อนุมัติแล้วแต่ยังไม่บันทึกผลธนาคาร —
    // ไม่งั้นการบันทึกผลธนาคารภายหลังจะยกเลิกการรับชำระบนสัญญาที่ปิดแล้ว (Task 28 M1 คงไว้เป็นตาข่าย) · preview ใช้กติกาเดียวกัน
    await assertNoPendingBankRefund(tx, input.contractId, 'REPOSSESSION');

    // ยอดปิดสัญญา = สูตรเดียวกับปิดสัญญาก่อนกำหนด (computePayoffQuote) — owner 2026-07-20
    const quote = computePayoffQuote({
      monthlyPayment: contract.monthlyPayment,
      remainingMonths,
      totalMonths: contract.totalMonths,
      creditBalance: contract.creditBalance,
      rescheduleAdvanceBalance: contract.rescheduleAdvanceBalance,
      // PR5ข (เจ้าของเคาะ 01/10/2569): ถังรวมหักแบบเงินพักค่าปรับดิว — สูตรเดียวกับหน้าปิดยอด (ยอดปิดเท่ากันเสมอ)
      advanceBalance: contract.advanceBalance,
      vatPct: contract.vatPct,
      sellingPrice: contract.sellingPrice,
      downPayment: contract.downPayment,
      storeCommission: contract.storeCommission,
      discountPctInput: input.discountPct,
      payments: contract.payments,
      // ฝ่ายบัญชี 16/10/2569 ข้อ 18.1 แบบ (ค) — สูตรเดียวกับ preview/ปิดยอด (parity JP4/JP5)
      notDueMonths: countNotDueInstallments(contract.payments.filter((p) => p.status !== 'PAID')),
    });
    const financeCost = new Prisma.Decimal(quote.financeCost);
    const remainingCost = new Prisma.Decimal(quote.remainingCost);
    const discountPct = quote.discountPercent;
    const discountAmount = new Prisma.Decimal(quote.discountAmount);
    const closingAmount = new Prisma.Decimal(quote.totalPayoff);
    // ราคาเดียว (คำตัดสินเจ้าของ 2026-09-05): ราคาประเมิน = ราคาที่หน้าร้านรับเครื่อง = ยอดที่ลงบัญชี.
    // ตารางรับซื้อเป็นตัวเทียบ: snapshot ในคอลัมน์ marketValue (ไม่มีในตาราง = ราคาประเมิน)
    // และบังคับเหตุผลเมื่อต่างจากตารางเกิน ±15% (ใบรับเครื่องคืนตรวจชั้นแรกตอนสาขาบันทึกด้วยกติกาเดียวกัน)
    const appraisal = d(input.appraisalPrice);
    const table = await lookupTableBase(
      this.valuationService,
      contract.product,
      input.conditionGrade,
    );
    const tableBase = table?.found && table.suggestedPrice != null ? d(table.suggestedPrice) : null;
    if (tableBase && tableBase.gt(0)) {
      const deviation = appraisal.sub(tableBase).div(tableBase).abs();
      if (deviation.gt(RepossessionsService.TABLE_DEVIATION_LIMIT) && !input.notes?.trim()) {
        throw new BadRequestException(
          `ราคาประเมิน ${appraisal.toFixed(2)} ฿ ต่างจากตารางรับซื้อ (เกรด ${input.conditionGrade}: ${tableBase.toFixed(2)} ฿) ` +
            `${deviation.mul(100).toDecimalPlaces(0)}% เกิน 15% — กรุณาระบุเหตุผลในหมายเหตุ`,
        );
      }
    }
    const marketValue = tableBase ?? appraisal;
    const customerRefund = new Prisma.Decimal(0);
    const profitLoss = TWO_DP(appraisal.sub(closingAmount));
    // ถังพักงวดสุดท้าย (คำสั่งเจ้าของ 2026-08-16 §จุดหัก 3) — ยอดที่ยอดปิดดูดซับจริง clamp ด้วยยอดในถัง
    const parkRelief = Prisma.Decimal.max(
      0,
      Prisma.Decimal.min(
        d(quote.rescheduleAdvanceApplied),
        d(contract.rescheduleAdvanceBalance ?? 0),
      ),
    );

    const repossession = await tx.repossession.create({
      data: {
        contractId: input.contractId,
        productId: contract.productId,
        repossessedDate: input.repossessedDate,
        conditionGrade: input.conditionGrade as ConditionGrade,
        appraisalPrice: input.appraisalPrice,
        appraisedById: input.appraisedById,
        repairCost: input.repairCost || 0,
        notes: input.returnReason
          ? [
              `เหตุผลคืนเครื่อง: ${REPOSSESSION_RETURN_REASONS[input.returnReason]}`,
              input.notes?.trim(),
            ]
              .filter(Boolean)
              .join('\n')
          : input.notes,
        status: 'REPOSSESSED',
        marketValue,
        remainingMonths,
        financeCost,
        remainingCost,
        discountPct,
        discountAmount,
        closingAmount,
        customerRefundEnabled: false,
        customerRefund,
        profitLoss,
      },
    });

    // แถวที่คืนมา (UPDATE … RETURNING) อ่านหลังได้ row lock ของสัญญา — audit ข้างล่างใช้คอลัมน์เงินของลูกค้าจากแถวนี้
    // (ค่า "ก่อนล้าง") แทน `contract` ที่อ่านก่อนล็อก ซึ่งเก่าได้ถ้ารายการเงินของสัญญาเดียวกัน commit คั่น (ผลตรวจสุดท้าย PR6 M1)
    const lockedContract = await tx.contract.update({
      where: { id: input.contractId },
      data: { status: 'CLOSED_BAD_DEBT' },
    });

    // JP5 ใน tx เดียวกับสถานะ (ปพพ.ม.392 — เลิกสัญญาต้องกลับสู่ฐานะเดิม; JE fail = rollback ทั้งชุด)
    let creditNote: { outcome: string; receiptId?: string } | undefined;
    let warnings: readonly DeferredWarning[] = [];
    let closeAdvances: Record<string, string> | undefined;
    if (outstandingBalance.greaterThan(0)) {
      const repoValue = new Decimal(String(input.appraisalPrice));
      // ใบรับเครื่องคืน (2026-09-20): ขา Dr เป็นลูกหนี้-หน้าร้าน 11-2107 typed DEVICE_RETURN เสมอ —
      // SHOP ค้างจ่ายค่าเครื่อง แล้วหักจากยอดโอนในรอบจ่าย INTER-CO (IntercoPendingService.
      // getPendingDeviceReturns) หรือรับเงินสดผ่าน settleDeductionCash('DEVICE_RETURN').
      // ไม่มีขาเงินสด/โหมดโอนสดวันยึดอีกต่อไป (ยอดธนาคารในสมุดเคยเกินจริงเท่าราคาประเมิน).
      const jp5Result = await this.repossessionJP5Template.execute(
        {
          contractId: input.contractId,
          depositAccountCode: '11-2107',
          repossessionValue: repoValue,
          shopReceivableType: 'DEVICE_RETURN',
          deviceReturnId: input.deviceReturnId,
          postedAt: input.paymentDate,
          customerRefund: customerRefund.gt(0) ? customerRefund : undefined,
          parkRelief: parkRelief.gt(0) ? parkRelief : undefined,
          // ส่วนลดยอดปิดตัวเดียวกับที่เก็บในแถวยึด (quote) → Dr 52-1106 (คำตอบฝ่ายบัญชี ฉบับรวม ข้อ 5 แบบ (ก))
          discount: discountAmount.gt(0) ? discountAmount : undefined,
        },
        tx,
      );

      // ขาคู่ฝั่ง SHOP (คำตัดสินเจ้าของ 2026-09-05): SHOP รับเครื่องเข้าสต็อกมือสองที่ราคาประเมิน คู่กับ
      // ที่ FINANCE ลง Dr — ค้างจ่าย Cr S21-1104 typed DEVICE_RETURN เสมอ (2026-09-20). tx เดียวกับ JP5.
      // ราคาประเมิน 0 → SHOP รับเครื่องเข้าโดยไม่มีต้นทุน ไม่มีใบรับเข้า (ไม่มีบรรทัดศูนย์บาท)
      if (repoValue.gt(0)) {
        await this.shopLegs.postRepossessionIntake(
          {
            contractId: input.contractId,
            contractNumber: contract.contractNumber,
            productId: contract.productId,
            appraisal: repoValue,
            shopCompanyId: input.shopCompanyId,
            deviceReturnId: input.deviceReturnId,
            postedAt: input.paymentDate,
          },
          tx,
        );
      }

      // PR6 — คำตอบฝ่ายบัญชี เล่ม 1 ข้อ 6 (29/09/2569): JP5 หักเงินของลูกค้าที่ค้างทุกประเภท (21-1103 ทุกถัง +
      // 21-5101) ตามยอดในบัญชีแล้ว → คอลัมน์เงินของลูกค้าทั้งสามของสัญญาเป็นศูนย์ในธุรกรรมเดียวกัน. คอลัมน์ที่ไม่ตรง
      // บัญชีเป็นสัญญาณเตือนของ template — คืนให้ผู้เรียกส่งหลัง commit
      await tx.contract.update({
        where: { id: input.contractId },
        data: CONTRACT_ADVANCE_COLUMNS_CLEARED,
      });
      warnings = warningsOf(jp5Result);
      // หลักฐานถาวร (ผลตรวจแผน PR6 M-4 — สัญญาณเตือน Sentry เก็บไม่นาน): คอลัมน์ก่อนตั้งเป็นศูนย์ (แถวที่ล็อกแล้ว
      // `lockedContract` — ชุดเดียวกับ beforeParkBalance ของ audit ถังพัก และค่าที่ JP5 เทียบกับบัญชี) คู่กับยอดที่ JP5 หักตาม
      // บัญชี → เขียนใน audit REPOSSESSION ข้างล่าง. สองฝั่งไม่เท่ากัน = ส่วนที่คอลัมน์ทิ้งไป
      closeAdvances = {
        advanceBalanceBefore: d(lockedContract.advanceBalance).toFixed(2),
        rescheduleAdvanceBalanceBefore: d(lockedContract.rescheduleAdvanceBalance).toFixed(2),
        creditBalanceBefore: d(lockedContract.creditBalance).toFixed(2),
        ledger21_1103Cleared: d(jp5Result.parkRelief).add(d(jp5Result.advanceRelief)).toFixed(2),
        ledger21_5101Cleared: d(jp5Result.creditRelief).toFixed(2),
      };
      // audit ถังพักคงรูปเดิม: ยอดที่บรรทัดเงินพักลงจริง (template clamp ด้วย GL) + ยอดถังก่อน/หลัง (หลัง = 0 เสมอ —
      // ส่วนที่ยอดปิดไม่ได้ดูดซับถูกหักด้วยบรรทัดเงินรับล่วงหน้าที่เหลือของ JE เดียวกัน)
      const postedParkRelief = d(jp5Result.parkRelief);
      const beforeParkBalance = d(lockedContract.rescheduleAdvanceBalance ?? 0);
      if (postedParkRelief.gt(0) || beforeParkBalance.gt(0)) {
        await tx.auditLog.create({
          data: {
            userId: actorUserId,
            action: 'RESCHEDULE_ADVANCE_CONSUMED',
            entity: 'contract',
            entityId: input.contractId,
            newValue: {
              parkRelief: postedParkRelief.toFixed(2),
              beforeParkBalance: beforeParkBalance.toFixed(2),
              afterParkBalance: '0.00',
              repossessionId: repossession.id,
              source: 'REPOSSESSION_PARK_RELIEF',
            },
          },
        });
      }

      // Task 5 (2026-07-26) — JP5 ปล่อย 11-2102 ที่เหลือคืน 51-1103 แล้ว; flip แถว DB ให้ตรง
      await tx.badDebtProvision.updateMany({
        where: { status: 'ACTIVE', contractId: input.contractId, deletedAt: null },
        data: { status: 'REVERSED' },
      });

      // ใบลดหนี้ (ม.82/5) ใน tx เดียวกับ JE — ส่งไลน์เป็นหน้าที่ผู้เรียกหลัง commit เท่านั้น
      const cnResult = await this.creditNoteDocumentService.issueForContract(
        {
          contractId: input.contractId,
          source: 'REPOSSESSION',
          sourceJournalEntryNo: jp5Result.entryNo,
          actorUserId,
        },
        tx,
      );
      creditNote = {
        outcome: cnResult.outcome,
        receiptId: cnResult.outcome === 'ISSUED' ? cnResult.receiptId : undefined,
      };
    }

    // เครื่อง: REPOSSESSED + กรรมสิทธิ์กลับ SHOP + มือถือกลายเป็นมือสอง (S11-2002) +
    // ที่อยู่จริง = สาขาที่รับเครื่อง (D7 รับข้ามสาขาได้ — 2026-09-20)
    await tx.product.update({
      where: { id: contract.productId },
      data: {
        status: 'REPOSSESSED',
        ownedByCompanyId: input.shopCompanyId,
        branchId: input.receivingBranchId,
        ...(contract.product.category === 'PHONE_NEW' ? { category: 'PHONE_USED' as const } : {}),
      },
    });

    // audit REPOSSESSION (Decimal → string 2dp เพื่อให้ diff ได้)
    await tx.auditLog.create({
      data: {
        userId: actorUserId,
        action: 'REPOSSESSION',
        entity: 'repossession',
        entityId: repossession.id,
        newValue: {
          contractId: input.contractId,
          contractNumber: contract.contractNumber,
          productId: contract.productId,
          conditionGrade: input.conditionGrade,
          ...(input.returnReason
            ? {
                returnReason: input.returnReason,
                returnReasonLabel: REPOSSESSION_RETURN_REASONS[input.returnReason],
              }
            : {}),
          appraisalPrice: input.appraisalPrice,
          outstandingBalance: outstandingBalance.toFixed(2),
          totalPaid: totalPaid.toFixed(2),
          deviceReturnId: input.deviceReturnId,
          receivingBranchId: input.receivingBranchId,
          ...(closeAdvances ? { closeAdvances } : {}),
        },
        ipAddress: '',
      },
    });

    this.logger.log(
      `Repossession created for contract ${contract.contractNumber} (device return ${input.deviceReturnId})`,
    );

    return { repossession, outstandingBalance, totalPaid, creditNote, warnings };
  }

  /**
   * Task 2 (คำสั่งเจ้าของ 2026-08-08 ข้อ 2): จ่ายเงินคืนส่วนต่างลูกค้าที่ JP5
   * ตั้งไว้ที่ 21-1107 ตอนยึดเครื่อง — Dr 21-1107 / Cr depositAccountCode.
   * findOne(id, user) ให้ branch scope ฟรี (404 แทน 403 ถ้าข้ามสาขา). ต้อง
   * ติ๊ก "ตั้งลูกหนี้เงินคืน" ไว้ตอนยึดจริง (customerRefundEnabled) ไม่งั้น
   * ไม่มี 21-1107 ให้ล้าง — RefundPayoutTemplate เองก็จะ throw ถ้ายอดคงเหลือ
   * เป็น 0 อยู่แล้ว แต่เช็คตรงนี้ก่อนให้ error message เจาะจงกว่า.
   *
   * I3 (review): period-lock guard — mirror create()'s guard so a refund JE
   * cannot post into a CLOSED FINANCE period. Missing FINANCE row fails LOUD
   * (same pattern as create()) instead of silently no-opping the guard.
   */
  async refundPayment(
    id: string,
    user: RequestUser,
    dto: { depositAccountCode: string; amount: number; requestId?: string },
  ) {
    const repo = await this.findOne(id, user);

    if (!repo.customerRefundEnabled) {
      throw new BadRequestException('ไม่ได้ติ๊กคืนเงินส่วนต่างไว้ตอนยึด');
    }

    const financeCompany = await this.prisma.companyInfo.findFirst({
      where: { companyCode: 'FINANCE', deletedAt: null },
      select: { id: true },
    });
    if (!financeCompany) {
      throw new InternalServerErrorException('FINANCE company not configured');
    }
    await validatePeriodOpen(this.prisma, new Date(), financeCompany.id);

    const payoutResult = await this.prisma.$transaction(
      async (tx) => {
        const result = await this.refundPayoutTemplate.execute(
          {
            contractId: repo.contractId,
            depositAccountCode: dto.depositAccountCode,
            amount: dto.amount,
            postedById: user.id,
            requestId: dto.requestId,
          },
          tx,
        );

        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: 'REFUND_PAYOUT',
            entity: 'repossession',
            entityId: id,
            newValue: {
              amount: new Prisma.Decimal(dto.amount).toFixed(2),
              depositAccountCode: dto.depositAccountCode,
              requestId: dto.requestId ?? null,
              deduped: result.deduped,
            },
          },
        });

        return result;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return { success: true, repossessionId: id, ...payoutResult };
  }

  /**
   * คำสั่งเจ้าของ 2026-08-08 เพิ่มเติม: ล้างหนี้ 21-1107 ที่เหลือทั้งหมดเข้ารายได้
   * จากการยึดสินค้า (41-1102) เมื่อเจ้าของตัดสินใจ "ไม่คืนเงิน" ส่วนต่างที่ JP5
   * ตั้งไว้ตอนยึดเครื่อง — Dr 21-1107 / Cr 41-1102. mirror ของ refundPayment
   * ทุกจุด (findOne branch scope → customerRefundEnabled check → FINANCE
   * company resolve → period guard → $transaction Serializable) ต่างกันแค่
   * ไม่มี amount input (เคลียร์ทั้งยอดคงเหลือเสมอ).
   */
  async waiveRefund(id: string, user: RequestUser, dto: { requestId?: string }) {
    const repo = await this.findOne(id, user);

    if (!repo.customerRefundEnabled) {
      throw new BadRequestException('ไม่ได้ติ๊กคืนเงินส่วนต่างไว้ตอนยึด');
    }

    const financeCompany = await this.prisma.companyInfo.findFirst({
      where: { companyCode: 'FINANCE', deletedAt: null },
      select: { id: true },
    });
    if (!financeCompany) {
      throw new InternalServerErrorException('FINANCE company not configured');
    }
    await validatePeriodOpen(this.prisma, new Date(), financeCompany.id);

    const waiveResult = await this.prisma.$transaction(
      async (tx) => {
        const result = await this.refundWaiveTemplate.execute(
          {
            contractId: repo.contractId,
            postedById: user.id,
            requestId: dto.requestId,
          },
          tx,
        );

        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: 'REFUND_WAIVED',
            entity: 'repossession',
            entityId: id,
            newValue: {
              contractId: repo.contractId,
              waivedAmount: result.waivedAmount,
              requestId: dto.requestId ?? null,
              deduped: result.deduped,
            },
          },
        });

        return result;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return { success: true, repossessionId: id, ...waiveResult };
  }

  /**
   * Update repossession (repair cost, resell price, status) with workflow validation
   */
  async update(id: string, dto: UpdateRepossessionDto, user?: RequestUser) {
    const repo = await this.findOne(id, user);

    const data: Record<string, unknown> = {};
    if (dto.repairCost !== undefined) data.repairCost = dto.repairCost;
    if (dto.resellPrice !== undefined) data.resellPrice = dto.resellPrice;
    if (dto.notes !== undefined) data.notes = dto.notes;

    // เครื่องที่ขายแล้ว: repairCost/resellPrice ถูกใช้คำนวณกำไรในรายงานไปแล้ว —
    // แก้ย้อนหลังโดยไม่มี JE = ตัวเลขรายงานเปลี่ยนเงียบๆ ไม่มี audit trail
    if (repo.status === 'SOLD' && (dto.repairCost !== undefined || dto.resellPrice !== undefined)) {
      throw new BadRequestException(
        'เครื่องที่ขายแล้วแก้ไขค่าซ่อม/ราคาขายไม่ได้ (แก้ไขได้เฉพาะหมายเหตุ)',
      );
    }

    // แถวที่ประกาศขายแล้ว (READY_FOR_SALE) ห้ามล้างราคาขายเป็น 0 ผ่าน self-transition/PATCH ตรง
    if (
      repo.status === 'READY_FOR_SALE' &&
      dto.resellPrice !== undefined &&
      new Prisma.Decimal(dto.resellPrice).lessThanOrEqualTo(0)
    ) {
      throw new BadRequestException('กรุณาระบุราคาขายต่อมากกว่า 0');
    }

    // 2026-09-05: ขายเครื่องยึดต้องผ่าน POS เท่านั้น (ลง JE ฝั่ง SHOP + ปิดรายการยึดให้เอง)
    if (dto.status === 'SOLD' && repo.status !== 'SOLD') {
      throw new BadRequestException(
        'ตั้ง "ขายแล้ว" ด้วยมือไม่ได้ — กด "พร้อมขาย" (ตั้งสองราคา) แล้วถ่ายรูป 6 มุมให้ครบ เครื่องจะเข้าคลังเอง จากนั้นขายผ่านหน้าขาย (POS) หรือเปิดสัญญาผ่อนใหม่ ระบบจะปิดรายการยึดพร้อมลงบัญชีให้เอง',
      );
    }

    // ฟอร์มหน้าเว็บส่งสถานะปัจจุบันติดมาด้วยเสมอ — สถานะเดิมไม่ใช่การเปลี่ยนสถานะ
    // (เช็คแบบ inline แทนตัวแปร statusChanged แยก — TS ไม่ narrow dto.status ผ่าน
    // boolean ที่เก็บแยกเมื่อ dto.status เป็น property access ไม่ใช่ local variable)
    if (dto.status !== undefined && dto.status !== repo.status) {
      // Validate status transition
      const currentStatus = repo.status;
      const allowedTransitions = VALID_TRANSITIONS[currentStatus] || [];

      if (!allowedTransitions.includes(dto.status)) {
        throw new BadRequestException(
          `ไม่สามารถเปลี่ยนสถานะจาก ${currentStatus} เป็น ${dto.status} ได้ (สถานะที่อนุญาต: ${allowedTransitions.join(', ') || 'ไม่มี'})`,
        );
      }

      // Validate resell price is set when marking as READY_FOR_SALE or SOLD
      // Wave 3 / Task 4 (W-2): use Decimal comparison instead of Number() cast
      // to avoid float precision drift on large amounts.
      if (['READY_FOR_SALE', 'SOLD'].includes(dto.status)) {
        const resellPrice =
          dto.resellPrice != null
            ? new Prisma.Decimal(dto.resellPrice)
            : new Prisma.Decimal(repo.resellPrice ?? 0);
        if (resellPrice.lessThanOrEqualTo(0)) {
          throw new BadRequestException('กรุณาระบุราคาขายต่อก่อนเปลี่ยนสถานะ');
        }
      }

      data.status = dto.status as RepossessionStatus;

      // พร้อมขาย = ประตูเดียวคือ `markReadyForSale` (ปุ่ม "พร้อมขาย" — 2026-09-07 ต้องตั้ง
      // สองราคาแล้วส่งเครื่องเข้าคิวรอถ่ายรูป) — PATCH สถานะตรงจะได้ราคาผ่อนเก่าติดเครื่องไป
      if (dto.status === 'READY_FOR_SALE') {
        throw new BadRequestException(
          'เปลี่ยนเป็น พร้อมขาย ผ่านปุ่ม "พร้อมขาย" ในหน้ายึดเครื่องเท่านั้น (ต้องตั้งราคาเงินสด + ราคาผ่อน แล้วเครื่องจะเข้าคิวรอถ่ายรูป)',
        );
      }

      // Update product status based on repossession status
      // SOLD ไม่มีในตารางนี้อีกต่อไป (2026-09-05) — ปิดผ่าน POS/เปิดสัญญาใหม่เท่านั้น (ด่านด้านบน)
      // READY_FOR_SALE ไม่มีในตารางนี้ (ด่านด้านบน) — ตั้งผ่าน markReadyForSale เท่านั้น
      const productStatusMap: Record<string, ProductStatus> = {
        UNDER_REPAIR: 'REPOSSESSED',
      };

      // Use transaction to ensure product status and repossession update are atomic
      const newProductStatus = productStatusMap[dto.status];
      if (newProductStatus) {
        const updatedRepo = await this.prisma.$transaction(async (tx) => {
          await tx.product.update({
            where: { id: repo.product.id },
            data: { status: newProductStatus },
          });
          return tx.repossession.update({
            where: { id },
            data,
            include: {
              contract: {
                select: { contractNumber: true, customer: { select: { name: true } } },
              },
              product: { select: { name: true, brand: true, model: true } },
            },
          });
        });

        return updatedRepo;
      }
    }

    return this.prisma.repossession.update({
      where: { id },
      data,
      include: {
        contract: {
          select: { contractNumber: true, customer: { select: { name: true } } },
        },
        product: { select: { name: true, brand: true, model: true } },
      },
    });
  }

  /**
   * "พร้อมขาย" — ตั้งราคาขายสองราคาแล้วส่งเครื่องยึดคืนเข้าคิว "รอถ่ายรูป" เหมือนเครื่องรับซื้อ
   * (คำสั่งเจ้าของ 2026-09-07 — เดิมเครื่องเป็น REFURBISHED แล้วต้องไปกด "นำเข้าคลังพร้อมขาย"
   * โดยไม่มีรูปสักใบ)
   *
   * - สถานะเครื่อง → PHOTO_PENDING: ถ่ายครบ 6 มุมแล้ว `ProductPhotosService.completePhotos`
   *   พาเข้า IN_STOCK เอง (ด่านราคาผ่านเพราะราคาตั้งที่นี่แล้ว)
   * - ราคา: เงินสด = ราคาขายต่อ, ผ่อน = `installmentPrice` — ต้องมาทั้งคู่ เพราะเครื่องยังถือ
   *   ราคาผ่อนตอนเป็นเครื่องใหม่ (ไม่มี flow ล้างราคา — ดู .claude/rules/database.md)
   * - รูป 6 มุมชุดเก่า (ถ้าเครื่องเคยเป็นมือสองมาก่อน) ถูกล้าง — สภาพเปลี่ยนไปแล้ว ต้องถ่ายใหม่
   * - costPrice = ราคาประเมิน (R-007 / TAS 2) ตามเดิม, กลับคลังหลักตามเดิม
   */
  async markReadyForSale(
    id: string,
    prices: { resellPrice: number; installmentPrice: number },
    user?: RequestUser,
  ) {
    const repo = await this.findOne(id, user);
    const { resellPrice, installmentPrice } = prices;

    if (repo.status !== 'UNDER_REPAIR' && repo.status !== 'REPOSSESSED') {
      throw new BadRequestException('สถานะไม่ถูกต้อง ต้องเป็น REPOSSESSED หรือ UNDER_REPAIR');
    }

    if (!resellPrice || resellPrice <= 0) {
      throw new BadRequestException('กรุณาระบุราคาขายต่อ');
    }
    if (!installmentPrice || installmentPrice <= 0) {
      throw new BadRequestException('กรุณาระบุราคาผ่อน');
    }

    // Use transaction to ensure all updates are atomic
    return this.prisma.$transaction(async (tx) => {
      // Find main warehouse for re-stocking
      const mainWarehouse = await tx.branch.findFirst({
        where: { isMainWarehouse: true, isActive: true },
      });

      // R-007: Adjust costPrice to appraised/fair value per TAS 2 when refurbishing
      // Wave 3 / Task 4 (W-2): Decimal arithmetic preserves precision; fall back
      // to resellPrice when appraisal is zero/null.
      const appraisalPrice = new Prisma.Decimal(repo.appraisalPrice ?? 0);
      await tx.product.update({
        where: { id: repo.product.id },
        data: {
          status: 'PHOTO_PENDING',
          costPrice: appraisalPrice.greaterThan(0)
            ? appraisalPrice
            : new Prisma.Decimal(resellPrice),
          ...(mainWarehouse ? { branchId: mainWarehouse.id } : {}),
        },
      });

      // B0 §2.1: คอลัมน์ราคาเป็นแหล่งจริง — write-through สร้าง/อัปเดตแถว ProductPrice ให้เอง
      // สเปค 2026-11-19 ข้อ 3.2: ราคาขาย GFIN = ราคากลางของหมวดปัจจุบัน (มือ 2 — เปลี่ยนตอนยึด) · ไม่มี = ล้าง
      const cashPrice = new Prisma.Decimal(resellPrice);
      const installment = new Prisma.Decimal(installmentPrice);
      const financePrice = await templateFinancePrice(tx, templateKeyOf(repo.product));
      await tx.product.update({
        where: { id: repo.product.id },
        data: { cashPrice, installmentPrice: installment, financePrice },
      });
      await syncPriceRowsFromColumns(tx, repo.product.id, {
        cashPrice,
        installmentPrice: installment,
      });
      await syncFinancePriceRow(tx, repo.product.id, financePrice);

      // รูป 6 มุมชุดเก่าใช้ไม่ได้แล้ว — เครื่องต้องถูกถ่ายใหม่ในคิว
      await tx.productPhoto.updateMany({
        where: { productId: repo.product.id },
        data: {
          front: null,
          back: null,
          left: null,
          right: null,
          top: null,
          bottom: null,
          imeiScreen: null,
          regulatory: null,
          batteryScreen: null,
          partsHistoryScreen: null,
          isCompleted: false,
        },
      });

      return tx.repossession.update({
        where: { id },
        data: { status: 'READY_FOR_SALE', resellPrice },
      });
    });
  }

  /**
   * Get profit/loss summary (aggregate + itemized)
   */
  async getProfitLossSummary(page = 1, limit = 50) {
    const safeLimit = Math.min(limit, 100);
    const where = { status: 'SOLD' as const, deletedAt: null as Date | null };

    const [repos, total, aggregation] = await Promise.all([
      this.prisma.repossession.findMany({
        where,
        include: {
          contract: {
            select: { contractNumber: true, customer: { select: { name: true } } },
          },
          product: {
            select: { name: true, brand: true, model: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.repossession.count({ where }),
      this.prisma.repossession.aggregate({
        where,
        _sum: { appraisalPrice: true, repairCost: true, resellPrice: true },
      }),
    ]);

    const data = repos.map((r) => {
      const appraisal = new Prisma.Decimal(r.appraisalPrice ?? 0);
      const repair = new Prisma.Decimal(r.repairCost ?? 0);
      const resell = new Prisma.Decimal(r.resellPrice ?? 0);
      const profit = resell.sub(appraisal).sub(repair);

      return {
        id: r.id,
        contract: r.contract.contractNumber,
        customer: r.contract.customer.name,
        product: `${r.product.brand} ${r.product.model}`,
        conditionGrade: r.conditionGrade,
        appraisalPrice: appraisal.toNumber(),
        repairCost: repair.toNumber(),
        resellPrice: resell.toNumber(),
        profit: profit.toNumber(),
        marginPct: resell.greaterThan(0)
          ? profit.div(resell).mul(100).toDecimalPlaces(1).toString()
          : '0',
      };
    });

    const totalAppraisal = new Prisma.Decimal(aggregation._sum.appraisalPrice ?? 0);
    const totalRepairCost = new Prisma.Decimal(aggregation._sum.repairCost ?? 0);
    const totalResellPrice = new Prisma.Decimal(aggregation._sum.resellPrice ?? 0);

    return {
      summary: {
        count: total,
        totalAppraisal: totalAppraisal.toNumber(),
        totalRepairCost: totalRepairCost.toNumber(),
        totalResellPrice: totalResellPrice.toNumber(),
        totalProfit: totalResellPrice.sub(totalAppraisal).sub(totalRepairCost).toNumber(),
      },
      data,
      total,
      page,
      limit: safeLimit,
    };
  }
}
