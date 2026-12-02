import { expenseLineCreateData, payrollLineCreateData } from './expense-line-data';
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { Prisma, type DocumentStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { maskPayrollTaxIds } from '../payroll-pii-mask.util';
import {
  assertCategoriesAreExpense,
  validateAdjustments,
} from '../expense-validators.util';
import { DocNumberService } from './doc-number.service';
import { StatusTransitionService } from './status-transition.service';
import { LineAggregatorService } from './line-aggregator.service';
import { SsoConfigService } from '../../sso-config/sso-config.service';
import { PettyCashService } from './petty-cash.service';
import { PayrollCustomService, assertIncomeWhitelisted } from './payroll-custom.service';
import { PayrollSystemRowsService } from '../payroll-system/payroll-system-rows.service';
import { payrollDocumentLockKey, payrollPeriodStart } from '../payroll-system/payroll-pay';
import {
  attachSystemRows,
  notInBranchMessage,
  writeWithCommissionGuard,
  type ClientPayrollLine,
  type MergePayrollOptions,
} from '../payroll-system/payroll-save';
import { PAYROLL_COMMISSION_ITEMS_INCLUDE } from '../payroll-system/payroll-commission-items';
import { hasCrossBranchAccess } from '../../auth/branch-access.util';
import { readBoolFlag, readIntFlag } from '../../../utils/config.util';
import { CreateExpenseDocumentDto } from '../dto/create.dto';
import { UpdateExpenseDocumentDto } from '../dto/update.dto';
import { CreateCreditNoteDto } from '../dto/create-credit-note.dto';
import {
  CreatePayrollDto,
  UpdatePayrollDto,
  PayrollLineInput,
} from '../dto/create-payroll.dto';
import { CreateSettlementDto } from '../dto/create-settlement.dto';
import { CreatePettyCashDto } from '../dto/create-petty-cash.dto';

/** PATCH ใบเงินเดือนได้ในสถานะเหล่านี้ (Payroll D4 — แก้ใบรออนุมัติ/อนุมัติแล้ว = ส่งกลับเป็นร่าง) */
const PAYROLL_EDITABLE_STATUSES: DocumentStatus[] = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'];

/**
 * บรรทัดเงินเดือนเรียงตามลำดับที่บันทึก (lineNo) — แถวเก่าก่อนมีคอลัมน์ (lineNo 0) เรียงตาม createdAt ·
 * D4 ส่วนที่ 2 (P2-R28): คำตอบของสร้าง/แก้ใบมีรายการค่าคอม (include ชุดเดียวกับ findOne) — เว็บเติมฟอร์มจากคำตอบนี้ ·
 * ใบที่เพิ่งบันทึกมีแต่รายการที่ยังมีผล
 */
const PAYROLL_LINES_INCLUDE = {
  payroll: {
    include: {
      lines: {
        orderBy: [{ lineNo: 'asc' }, { createdAt: 'asc' }],
        include: {
          customIncome: { orderBy: { createdAt: 'asc' } },
          customDeduction: { orderBy: { createdAt: 'asc' } },
          commissionItems: PAYROLL_COMMISSION_ITEMS_INCLUDE,
        },
      },
    },
  },
} satisfies Prisma.ExpenseDocumentInclude;

/**
 * Phase 3 (final) of the transactional-core decompose: the CREATE-FAMILY +
 * `update` methods of ExpenseDocumentsService, extracted VERBATIM. The facade
 * delegates to this service so the public contract (controller + callers) is
 * unchanged.
 *
 * Owns: create, createDraftForRepair, createCreditNote, createPayroll,
 * createSettlement, createPettyCash, update — plus the
 * private `readBoolFlag` config-flag wrapper (createSettlement + createPettyCash
 * use `this.readBoolFlag`).
 *
 * Shared persistence mappings live in expense-line-data; calculations, validation
 * and transaction boundaries remain here.
 */
@Injectable()
export class ExpenseDocumentCreateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docNumber: DocNumberService,
    private readonly aggregator: LineAggregatorService,
    private readonly transition: StatusTransitionService,
    private readonly ssoConfig: SsoConfigService,
    private readonly payrollCustom: PayrollCustomService,
    private readonly pettyCash: PettyCashService,
    // Payroll D4 — trailing @Optional(): many specs build this service by hand. Absent +
    // a PAYROLL with linked lines → attachSystemRows throws 'PayrollSystemRowsService not wired'.
    @Optional() private readonly systemRows?: PayrollSystemRowsService,
  ) {}

  // ─── D1.* — Service-side SystemConfig flag readers ─────────────────────
  // Delegates to shared `readBoolFlag` in utils/config.util
  // so every service uses identical parsing + defensive try/catch semantics.
  // Kept as private wrappers for ergonomic (this.readBoolFlag) call sites.
  // Spec-defined defaults flow through `fallback` and preserve first-boot
  // behaviour when the SystemConfig row is missing.
  private async readBoolFlag(
    tx: Prisma.TransactionClient | PrismaService,
    key: string,
    fallback: boolean,
  ): Promise<boolean> {
    return readBoolFlag(tx, key, fallback);
  }


  // ─── Create ──────────────────────────────────────────────────────────
  async create(dto: CreateExpenseDocumentDto, userId: string) {
    const documentDate = new Date(dto.documentDate);
    const priceType = dto.priceType ?? 'EXCLUSIVE';

    // Compute per-line totals + aggregate
    const linesPrepared = dto.lines.map((l, idx) => {
      const out = this.aggregator.computeLine(l, priceType);
      return { ...l, lineNo: idx + 1, ...out };
    });
    const totals = this.aggregator.aggregateLines(linesPrepared);

    return this.prisma.$transaction(async (tx) => {
      // CoA validation — every category must exist + be type "ค่าใช้จ่าย"
      await assertCategoriesAreExpense(
        tx,
        linesPrepared.map((l) => l.category),
      );

      // Fix Report P0-4 — multi-line adjustment validation (V12/V13/V14).
      // Shared helper used here (EXPENSE) and by createSettlement (B2 / SE).
      const totalAmount = new Prisma.Decimal(totals.totalAmount.toString());
      const wht = new Prisma.Decimal(totals.withholdingTax.toString());
      const netExpected = totalAmount.minus(wht);
      const amountPaid =
        dto.amountPaid !== undefined ? new Prisma.Decimal(dto.amountPaid) : netExpected;
      const adjustments = dto.adjustments ?? [];
      await validateAdjustments(tx, { adjustments, netExpected, amountPaid });

      const number = await this.docNumber.next(tx, 'EXPENSE', documentDate);

      return tx.expenseDocument.create({
        data: {
          number,
          documentType: 'EXPENSE',
          branchId: dto.branchId,
          documentDate,
          vendorName: dto.vendorName ?? null,
          vendorTaxId: dto.vendorTaxId ?? null,
          // Party-master link (Phase 3 P3) — durable FK when the picker resolved a supplier.
          vendorSupplierId: dto.vendorSupplierId ?? null,
          taxInvoiceNo: dto.taxInvoiceNo ?? null,
          description: dto.description ?? null,
          subtotal: totals.subtotal,
          vatAmount: totals.vatAmount,
          withholdingTax: totals.withholdingTax,
          whtFormType: dto.whtFormType ?? null,
          totalAmount: totals.totalAmount,
          netPayment: dto.depositAccountCode ? amountPaid : null,
          paymentMethod: (dto.paymentMethod as never) ?? null,
          depositAccountCode: dto.depositAccountCode ?? null,
          status: 'DRAFT',
          reference: dto.reference ?? null,
          receiptImageUrl: dto.receiptImageUrl ?? null,
          note: dto.note ?? null,
          fromTemplateId: dto.fromTemplateId ?? null,
          approvedById: null,
          // Phase A.5 — tax-disallowed flag (ม.65 ตรี). Lines inherit from doc-level
          // unless they set their own override.
          taxDisallowed: dto.taxDisallowed ?? false,
          createdById: userId,
          expenseDetail: {
            create: {
              priceType,
              lines: {
                create: linesPrepared.map(expenseLineCreateData),
              },
            },
          },
          adjustments:
            adjustments.length > 0
              ? {
                  create: adjustments.map((a, idx) => ({
                    lineNo: idx + 1,
                    accountCode: a.accountCode,
                    side: a.side,
                    amount: new Prisma.Decimal(a.amount),
                    note: a.note ?? null,
                  })),
                }
              : undefined,
        },
        include: {
          expenseDetail: { include: { lines: { orderBy: { lineNo: 'asc' } } } },
          adjustments: { orderBy: { lineNo: 'asc' } },
        },
      });
    });
  }

  // ─── SP5 Phase 2 — Repair-ticket auto-doc helper ──────────────────────────
  /**
   * Creates a DRAFT ExpenseDocument of type REPAIR_SERVICE within an existing
   * transaction. Called by RepairTicketsService.returnToCustomer() (payer=SHOP
   * path) so the repair cost doc and the ticket state-flip land atomically.
   *
   * Design notes:
   * - Takes a `Prisma.TransactionClient` so the entire returnToCustomer flow
   *   is a single atomic unit — no partial state if doc creation fails.
   * - `amount` is accepted as `Prisma.Decimal` to keep full precision across
   *   the module boundary (no Number() drift).
   * - Skips the CoA-type guard (5x-xxxx "ค่าใช้จ่าย" check) because the
   *   account code comes from SystemConfig, not from user input. Validated at
   *   configuration time by the OWNER.
   * - Skips the multi-line adjustment validation (V12/V13/V14) — single-line
   *   doc with no adjustments.
   */
  async createDraftForRepair(
    dto: {
      vendorName: string;
      vendorSupplierId?: string;
      amount: Prisma.Decimal;
      accountCode: string;
      description: string;
      branchId: string;
      createdById: string;
      metadata: Record<string, unknown>;
    },
    tx: Prisma.TransactionClient,
  ): Promise<{ id: string }> {
    const documentDate = new Date();

    const line = this.aggregator.computeLine(
      {
        quantity: 1,
        unitPrice: dto.amount,
        vatPercent: 0,
        whtPercent: 0,
      },
      'EXCLUSIVE',
    );
    const totals = this.aggregator.aggregateLines([line]);

    const number = await this.docNumber.next(tx, 'REPAIR_SERVICE', documentDate);

    const doc = await tx.expenseDocument.create({
      data: {
        number,
        documentType: 'REPAIR_SERVICE',
        branchId: dto.branchId,
        documentDate,
        vendorName: dto.vendorName,
        ...(dto.vendorSupplierId ? { vendorSupplierId: dto.vendorSupplierId } : {}),
        description: dto.description,
        subtotal: totals.subtotal,
        vatAmount: totals.vatAmount,
        withholdingTax: totals.withholdingTax,
        totalAmount: totals.totalAmount,
        status: 'DRAFT',
        taxDisallowed: false,
        createdById: dto.createdById,
        // W6: human-readable note (metadata traceability via FK repairTicketId on
        // the RepairTicket → expenseDocumentId back-reference; no need to embed JSON).
        note: `Auto-created from repair ticket ${(dto.metadata as { repairTicketId?: string }).repairTicketId ?? ''}`,
        expenseDetail: {
          create: {
            priceType: 'EXCLUSIVE',
            lines: {
              create: [
                {
                  lineNo: 1,
                  category: dto.accountCode,
                  description: dto.description,
                  quantity: new Prisma.Decimal(1),
                  unitPrice: dto.amount,
                  discount: new Prisma.Decimal(0),
                  vatPercent: new Prisma.Decimal(0),
                  whtPercent: new Prisma.Decimal(0),
                  amountBeforeVat: line.amountBeforeVat,
                  vatAmount: line.vatAmount,
                  whtAmount: line.whtAmount,
                  taxDisallowed: false,
                },
              ],
            },
          },
        },
      },
      select: { id: true },
    });

    return { id: doc.id };
  }

  // ─── Credit Note create (validates + computes totals from lines) ──────────
  // C4 · 2-Mode:
  //   - LINKED (default): full path with original lookup, advisory lock, cap
  //     check, branch match, no-WHT guard.
  //   - STANDALONE: free-form refund with no source FK. Requires vendorName.
  //     Skips lookup + cap + branch match (no original to match against).
  //     JE template branches on creditNote.mode to omit the original Dr leg.
  async createCreditNote(dto: CreateCreditNoteDto, userId: string) {
    const mode = dto.mode ?? 'LINKED';
    if (mode === 'LINKED' && !dto.originalDocumentId) {
      throw new BadRequestException('โหมด LINKED ต้องระบุเอกสารต้นฉบับ');
    }
    if (mode === 'STANDALONE' && !dto.vendorName?.trim()) {
      throw new BadRequestException('โหมด STANDALONE ต้องระบุชื่อผู้ขาย');
    }

    // Compute per-line totals + aggregate server-side.
    // dto.subtotal/vatAmount are IGNORED — server is the source of truth.
    const priceType = 'EXCLUSIVE';
    const linesPrepared = dto.lines.map((l, idx) => {
      const out = this.aggregator.computeLine(l, priceType);
      return { ...l, lineNo: idx + 1, ...out };
    });
    const totals = this.aggregator.aggregateLines(linesPrepared);

    return this.prisma.$transaction(async (tx) => {
      // CoA validation — every category must exist + be type "ค่าใช้จ่าย"
      await assertCategoriesAreExpense(
        tx,
        linesPrepared.map((l) => l.category),
      );

      // LINKED-mode validation: source lookup + cap + WHT guard under advisory lock.
      // STANDALONE-mode skips this — there is no source document.
      let originalVendorName: string | null = null;
      let originalVendorTaxId: string | null = null;
      let originalVendorSupplierId: string | null = null;
      if (mode === 'LINKED') {
        // I2 fix — acquire the advisory lock BEFORE loading the original so a
        // concurrent void/edit can't slip between the read and the cap check.
        await tx.$executeRawUnsafe(
          `SELECT pg_advisory_xact_lock(hashtext($1))`,
          dto.originalDocumentId!,
        );

        const original = await tx.expenseDocument.findUniqueOrThrow({
          where: { id: dto.originalDocumentId! },
          include: { expenseDetail: { include: { lines: { orderBy: { lineNo: 'asc' } } } } },
        });
        if (original.deletedAt) {
          throw new NotFoundException('เอกสารต้นฉบับถูกลบแล้ว');
        }
        if (original.branchId !== dto.branchId) {
          throw new BadRequestException('ใบลดหนี้ต้องอยู่สาขาเดียวกับเอกสารต้นฉบับ');
        }
        if (original.documentType !== 'EXPENSE') {
          throw new BadRequestException('ใบลดหนี้ใช้ลดเอกสารรายจ่ายเท่านั้น');
        }
        if (!['ACCRUAL', 'POSTED'].includes(original.status)) {
          throw new BadRequestException(`ไม่สามารถออกใบลดหนี้บนเอกสารสถานะ ${original.status}`);
        }

        const origWht = new Prisma.Decimal(original.withholdingTax?.toString() ?? '0');
        if (origWht.gt(0)) {
          throw new BadRequestException(
            'ไม่รองรับใบลดหนี้บนเอกสารที่มีการหัก ณ ที่จ่าย — กรุณาใช้การยกเลิก (void) แล้วสร้างเอกสารใหม่',
          );
        }

        // Cumulative cap check — use server-computed totals.totalAmount
        const priorAgg = await tx.expenseDocument.aggregate({
          where: {
            documentType: 'CREDIT_NOTE',
            status: { not: 'VOIDED' },
            deletedAt: null,
            creditNote: { originalDocumentId: dto.originalDocumentId },
          },
          _sum: { totalAmount: true },
        });
        const priorTotal = new Prisma.Decimal(priorAgg._sum.totalAmount ?? 0);

        const cap = new Prisma.Decimal(original.totalAmount.toString()).minus(priorTotal);
        if (totals.totalAmount.gt(cap)) {
          throw new BadRequestException(
            `จำนวนเงินเกินยอดที่ลดได้ (เหลือ ${cap.toFixed(2)} ฿)`,
          );
        }

        // Inherit vendor info from source for traceability on the CN doc.
        originalVendorName = original.vendorName;
        originalVendorTaxId = original.vendorTaxId;
        // Party-master link (Phase 3 P3) — carry the source doc's supplier FK forward.
        originalVendorSupplierId = original.vendorSupplierId;
      }

      const documentDate = new Date(dto.documentDate);
      const number = await this.docNumber.next(tx, 'CREDIT_NOTE', documentDate);

      return tx.expenseDocument.create({
        data: {
          number,
          documentType: 'CREDIT_NOTE',
          branchId: dto.branchId,
          documentDate,
          // LINKED inherits vendor from source; STANDALONE takes from DTO.
          vendorName:
            mode === 'STANDALONE' ? (dto.vendorName?.trim() ?? null) : originalVendorName,
          vendorTaxId:
            mode === 'STANDALONE' ? (dto.vendorTaxId?.trim() ?? null) : originalVendorTaxId,
          // Party-master link (Phase 3 P3) — STANDALONE from DTO, LINKED from source.
          vendorSupplierId:
            mode === 'STANDALONE' ? (dto.vendorSupplierId ?? null) : originalVendorSupplierId,
          description: dto.description ?? null,
          subtotal: totals.subtotal,
          vatAmount: totals.vatAmount,
          withholdingTax: new Prisma.Decimal(0),
          totalAmount: totals.totalAmount,
          netPayment: dto.depositAccountCode ? totals.netPayment : null,
          depositAccountCode: dto.depositAccountCode ?? null,
          status: 'DRAFT',
          reference: dto.reference ?? null,
          receiptImageUrl: dto.receiptImageUrl ?? null,
          note: dto.note ?? null,
          fromTemplateId: dto.fromTemplateId ?? null,
          createdById: userId,
          creditNote: {
            create: {
              mode,
              originalDocumentId: mode === 'LINKED' ? dto.originalDocumentId! : null,
              reason: dto.reason,
            },
          },
          expenseDetail: {
            create: {
              priceType,
              lines: {
                create: linesPrepared.map((l) => ({
                  lineNo: l.lineNo,
                  category: l.category,
                  description: l.description ?? null,
                  quantity: new Prisma.Decimal(l.quantity),
                  unitPrice: new Prisma.Decimal(l.unitPrice),
                  discount: new Prisma.Decimal(l.discount ?? 0),
                  vatPercent: new Prisma.Decimal(l.vatPercent ?? 0),
                  whtPercent: new Prisma.Decimal(l.whtPercent ?? 0),
                  whtFormType: l.whtFormType ?? null,
                  amountBeforeVat: l.amountBeforeVat,
                  vatAmount: l.vatAmount,
                  whtAmount: l.whtAmount,
                })),
              },
            },
          },
        },
        include: {
          creditNote: true,
          expenseDetail: { include: { lines: { orderBy: { lineNo: 'asc' } } } },
        },
      });
    });
  }

  // ─── Payroll form meta (delegate — facade → here → PayrollCustomService) ──
  async getPayrollMeta(scope: 'SHOP' | 'FINANCE') {
    return this.payrollCustom.getMeta(scope);
  }

  // ─── Payroll create — multi-line, computes netPaid per line ──────────
  async createPayroll(
    dto: CreatePayrollDto,
    user: { id: string; branchId?: string | null; role?: string | null },
    opts: MergePayrollOptions = {},
  ) {
    // Branch access enforcement: users without cross-branch role
    // can only create payroll documents for their own branch.
    if (!hasCrossBranchAccess(user) && user.branchId !== dto.branchId) {
      throw new ForbiddenException('ไม่สามารถสร้างเอกสารในสาขาอื่นได้');
    }

    const now = new Date();
    const { entityScope, documentDate, lines: clientLines } = await this.preparePayrollInput(
      this.prisma,
      dto,
      { branchId: dto.branchId, user },
    );

    const doc = await this.prisma.$transaction(async (tx) => {
      // กันสร้างงวดซ้ำ (สาขา + งวด + ฝั่ง) — advisory lock ปิด race ระหว่าง 2 คน
      // กดพร้อมกัน แล้วเช็คว่ามีใบเดิมที่ยังไม่ถูก VOID/ลบอยู่หรือไม่.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${payrollDocumentLockKey(dto.branchId, dto.payrollPeriod, entityScope)}))`;
      const duplicate = await tx.expenseDocument.findFirst({
        where: {
          documentType: 'PAYROLL',
          branchId: dto.branchId,
          deletedAt: null,
          status: { not: 'VOIDED' },
          payroll: { payrollPeriod: dto.payrollPeriod, entityScope },
        },
        select: { number: true },
      });
      if (duplicate) {
        throw new BadRequestException(
          `มีใบเงินเดือนงวด ${dto.payrollPeriod} ของสาขานี้ (ฝั่ง ${entityScope}) อยู่แล้ว — ` +
            `เอกสาร ${duplicate.number} ต้องยกเลิก (VOID) ก่อนจึงจะสร้างใหม่ได้`,
        );
      }

      // Payroll D4 — แถว OT/ทำงานวันหยุดจากการลงเวลา (server คิดเองทุกครั้ง) → netPaid + ยอดหัวใบ
      const { lines, totals } = await attachSystemRows(
        tx,
        this.systemRows,
        clientLines,
        { branchId: dto.branchId, entityScope, payrollPeriod: dto.payrollPeriod, now },
        opts,
      );

      const number = await this.docNumber.next(tx, 'PAYROLL', documentDate);
      // P2-R4 — ชนดัชนีรายการ PAY ที่ยังมีผล = 409 PAYROLL_COMMISSION_TAKEN (ไม่รัน query ต่อบนธุรกรรมที่ abort แล้ว)
      return writeWithCommissionGuard(() => tx.expenseDocument.create({
        data: {
          number,
          documentType: 'PAYROLL',
          branchId: dto.branchId,
          documentDate,
          description: dto.description ?? null,
          subtotal: totals.subtotal,
          vatAmount: new Prisma.Decimal(0),
          withholdingTax: totals.withholdingTax,
          totalAmount: totals.totalAmount,
          netPayment: totals.netPayment,
          depositAccountCode: dto.depositAccountCode,
          paymentMethod: (dto.paymentMethod as never) ?? null,
          status: 'DRAFT',
          reference: dto.reference ?? null,
          note: dto.note ?? null,
          fromTemplateId: dto.fromTemplateId ?? null,
          createdById: user.id,
          payroll: {
            create: {
              payrollPeriod: dto.payrollPeriod,
              entityScope,
              lines: {
                create: lines.map(payrollLineCreateData),
              },
            },
          },
        },
        include: PAYROLL_LINES_INCLUDE,
      }));
    });

    // PR-C PII — the snapshot employeeTaxId === the employee's nationalId (or
    // override). Mask it in the response for roles PR-A blocks from national
    // IDs, so a draft payroll can't enumerate them.
    maskPayrollTaxIds(doc, user.role);
    return doc;
  }

  // ─── Payroll update (R3-2, 2026-08-06) — replaces lines ───────────────
  // Payroll D4 — "แก้ไข" ใบที่รออนุมัติ/อนุมัติแล้ว = ส่งกลับเป็นร่าง (ไม่มี route ใหม่)
  async updatePayroll(
    id: string,
    dto: UpdatePayrollDto,
    user: { id: string; branchId?: string | null; role?: string | null },
  ) {
    const now = new Date();
    const doc = await this.prisma.$transaction((tx) => this.updatePayrollInTx(tx, id, dto, user, now));
    maskPayrollTaxIds(doc, user.role);
    return doc;
  }

  /**
   * แก้ใบเงินเดือนในธุรกรรมของผู้เรียก (PATCH + ตอนส่งขออนุมัติ — Task 5) — ไม่เปิด `$transaction` ซ้อน ·
   * ล็อก `post:${id}` ก่อนเสมอ (advisory xact lock reentrant ใน session เดียวกัน ⇒ ผู้เรียกที่ถือไว้แล้วผ่านได้) ·
   * DRAFT คงเป็น DRAFT · PENDING_APPROVAL / APPROVED → DRAFT + ล้างผู้อนุมัติ + audit `SENT_BACK_TO_DRAFT` ใน tx ·
   * ผลลัพธ์ไม่ปิด taxId — ผู้เรียกที่ส่งคืน client ต้อง `maskPayrollTaxIds` เอง
   * `opts.storedLines` (ตอนส่งขออนุมัติเท่านั้น): บรรทัดมาจากที่เก็บไว้ ผู้ส่งไม่ได้เปลี่ยนรายชื่อ และรายชื่อผ่านด่าน
   * NOT_IN_BRANCH ไปแล้วตอนบันทึก ⇒ ข้ามด่านนั้นด่านเดียว (ด่านอื่นทั้งหมดยังตรวจตามเดิม)
   */
  async updatePayrollInTx(
    tx: Prisma.TransactionClient,
    id: string,
    dto: UpdatePayrollDto,
    user: { id: string; branchId?: string | null; role?: string | null },
    now: Date,
    opts: { storedLines?: boolean } = {},
  ) {
    // Review W1 (2026-08-06) — serialize with post()/approve()/voidDocument()/
    // submitForApproval() via the SAME per-document advisory key, then read the
    // status under the lock. Without this, a racing post() could build the JE
    // from the OLD lines while this tx replaces them.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`post:${id}`}))`;
    const existing = await tx.expenseDocument.findUnique({
      where: { id },
      include: { payroll: { select: { entityScope: true } } },
    });
    if (!existing || existing.deletedAt) throw new NotFoundException('ไม่พบเอกสาร');
    if (existing.documentType !== 'PAYROLL') {
      throw new BadRequestException('เอกสารนี้ไม่ใช่ใบเงินเดือน (PR)');
    }
    if (!PAYROLL_EDITABLE_STATUSES.includes(existing.status)) {
      throw new BadRequestException(
        `แก้ไขได้เฉพาะร่าง (DRAFT) ใบรออนุมัติ หรือใบอนุมัติแล้ว — สถานะปัจจุบัน ${existing.status}. ` +
          'ใบที่โพสต์แล้วต้องกลับรายการ (VOID) แล้วสร้างใหม่',
      );
    }
    if (!hasCrossBranchAccess(user) && user.branchId !== existing.branchId) {
      throw new ForbiddenException('ไม่สามารถแก้ไขเอกสารของสาขาอื่นได้');
    }

    const { entityScope, documentDate, lines: clientLines } = await this.preparePayrollInput(
      tx,
      {
        ...dto,
        entityScope:
          dto.entityScope ??
          (existing.payroll?.entityScope === 'FINANCE' ? 'FINANCE' : 'SHOP'),
      },
      { branchId: existing.branchId, user, skipBranchMembership: opts.storedLines === true },
    );

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${payrollDocumentLockKey(existing.branchId, dto.payrollPeriod, entityScope)}))`;
    const duplicate = await tx.expenseDocument.findFirst({
      where: {
        id: { not: id }, // งวดซ้ำนับเฉพาะใบอื่น — แก้ใบเดิมงวดเดิมต้องผ่าน
        documentType: 'PAYROLL',
        branchId: existing.branchId,
        deletedAt: null,
        status: { not: 'VOIDED' },
        payroll: { payrollPeriod: dto.payrollPeriod, entityScope },
      },
      select: { number: true },
    });
    if (duplicate) {
      throw new BadRequestException(
        `มีใบเงินเดือนงวด ${dto.payrollPeriod} ของสาขานี้ (ฝั่ง ${entityScope}) อยู่แล้ว — ` +
          `เอกสาร ${duplicate.number}`,
      );
    }

    // ใบนี้เองไม่นับเป็น "ใบอื่นที่ถือ OT ของคนนี้แล้ว"
    const { lines, totals } = await attachSystemRows(tx, this.systemRows, clientLines, {
      branchId: existing.branchId,
      entityScope,
      payrollPeriod: dto.payrollPeriod,
      excludeDocumentId: id,
      now,
    });

    // No JE references the detail rows before POSTED (DRAFT / PENDING_APPROVAL /
    // APPROVED); hard-delete + recreate is the same shape
    // IntercoSettlementService.updateBatch uses. deleteMany (not delete)
    // tolerates a legacy PAYROLL doc created without a detail.
    // ลบรายละเอียดเดิม cascade → บรรทัด → แถวรายได้/หัก + รายการค่าคอมของร่าง (ไม่ใช่ "ปล่อย" — ใบยังไม่ลงบัญชี ไม่มีค่าคอมถูกจ่าย)
    await tx.payrollDetail.deleteMany({ where: { documentId: id } });
    const sentBack = existing.status !== 'DRAFT';
    // P2-R4 — ชนดัชนีรายการ PAY ที่ยังมีผล = 409 PAYROLL_COMMISSION_TAKEN (ไม่รัน query ต่อบนธุรกรรมที่ abort แล้ว)
    const doc = await writeWithCommissionGuard(() => tx.expenseDocument.update({
      where: { id },
      data: {
        documentDate,
        description: dto.description ?? null,
        subtotal: totals.subtotal,
        withholdingTax: totals.withholdingTax,
        totalAmount: totals.totalAmount,
        netPayment: totals.netPayment,
        depositAccountCode: dto.depositAccountCode,
        paymentMethod: (dto.paymentMethod as never) ?? null,
        reference: dto.reference ?? null,
        note: dto.note ?? null,
        ...(sentBack ? { status: 'DRAFT' as const, approvedById: null } : {}),
        payroll: {
          create: {
            payrollPeriod: dto.payrollPeriod,
            entityScope,
            lines: {
              create: lines.map(payrollLineCreateData),
            },
          },
        },
      },
      include: PAYROLL_LINES_INCLUDE,
    }));

    if (!sentBack && !opts.storedLines) {
      // ประวัติการทำงาน (2026-11-19) — แก้ร่างใบเงินเดือนด้วยมือ = "แก้ไขเอกสาร" · ไม่เก็บเงินเดือนรายคน (PII)
      // ใบรอ/อนุมัติแล้วที่ถูกแก้มี SENT_BACK_TO_DRAFT อยู่แล้ว · ตอนส่งขออนุมัติ (storedLines) ไม่ใช่การแก้ของผู้ใช้
      await tx.auditLog.create({
        data: {
          action: 'UPDATED',
          entity: 'expense_document',
          entityId: id,
          userId: user.id,
          oldValue: { totalAmount: existing.totalAmount?.toString() ?? null },
          newValue: {
            documentNumber: existing.number,
            changedFields: ['payroll'],
            totalAmount: totals.totalAmount?.toString() ?? null,
          },
        },
      });
    }

    if (sentBack) {
      // Expense lifecycle pattern — audit atomic with the status flip (tx.auditLog.create).
      // PII-safe payload: no salary lines.
      await tx.auditLog.create({
        data: {
          action: 'SENT_BACK_TO_DRAFT',
          entity: 'expense_document',
          entityId: id,
          userId: user.id,
          oldValue: { status: existing.status },
          newValue: { status: 'DRAFT', documentNumber: existing.number, documentType: existing.documentType },
        },
      });
    }
    return doc;
  }

  /**
   * Shared create/update validation + line preparation (extracted 2026-08-06
   * so updatePayroll runs the EXACT same validator chain as createPayroll):
   * scope infer + deposit↔scope, dup-userId, SSO cap, V17 (client rows), V19,
   * employee-registry snapshot derive (+ resigned-in-period, NOT_IN_BRANCH).
   * Returns client rows only — attachSystemRows (inside the tx) appends the
   * attendance rows, then computes netPaid and runs V18 on the merged line.
   */
  private async preparePayrollInput(
    client: Prisma.TransactionClient | PrismaService,
    dto: {
      entityScope?: 'SHOP' | 'FINANCE';
      depositAccountCode: string;
      documentDate: string;
      payrollPeriod: string;
      lines: PayrollLineInput[];
    },
    ctx: { branchId: string; user: { branchId?: string | null; role?: string | null }; skipBranchMembership?: boolean },
  ): Promise<{ entityScope: 'SHOP' | 'FINANCE'; documentDate: Date; lines: ClientPayrollLine[] }> {
    // คำสั่งเจ้าของ 2026-08-06 — payroll สังกัดฝั่งเดียวต่อใบ. SHOP = พนักงานสาขา
    // → ผัง S + companyId SHOP; FINANCE = ส่วนกลาง → ผังเดิม. UI ส่ง entityScope
    // เสมอ (default SHOP บนฟอร์ม); caller เก่าที่ไม่ส่ง (recurring template /
    // instantiate เดิม) infer จากบัญชีจ่าย — template เดิมถือรหัส 11-XXXX จึงตก
    // FINANCE ตรงกับรหัสบัญชีที่มันจะโพสต์จริง แทนที่จะ error ทั้ง cron.
    const entityScope: 'SHOP' | 'FINANCE' =
      dto.entityScope ?? (dto.depositAccountCode.startsWith('S') ? 'SHOP' : 'FINANCE');

    // Scope-consistency of the cash leg: a SHOP payroll pays out of a SHOP
    // cash/bank account (S11-XXXX) and vice versa. The DTO's @IsIn already
    // limited the code to the union whitelist; this pins it to the scope.
    const depositIsShop = dto.depositAccountCode.startsWith('S');
    if (entityScope === 'SHOP' && !depositIsShop) {
      throw new BadRequestException(
        'เงินเดือนพนักงานสาขา (SHOP) ต้องจ่ายจากบัญชีเงินสด/ธนาคารของหน้าร้าน (S11-XXXX) — ' +
          `พบ ${dto.depositAccountCode}`,
      );
    }
    if (entityScope === 'FINANCE' && depositIsShop) {
      throw new BadRequestException(
        'เงินเดือนส่วนกลาง (FINANCE) ต้องจ่ายจากบัญชีเงินสด/ธนาคารของ FINANCE (11-XXXX) — ' +
          `พบ ${dto.depositAccountCode}`,
      );
    }

    // กันพนักงานคนเดียวกันซ้ำหลายแถวในใบเดียว (จ่ายซ้ำ = เงินออกจริง). DB ก็มี
    // unique (payroll_id, user_id) รองรับอีกชั้น — ตรงนี้ให้ error ภาษาไทยอ่านรู้เรื่อง.
    const seenUserIds = new Set<string>();
    for (const l of dto.lines) {
      if (!l.userId) continue;
      if (seenUserIds.has(l.userId)) {
        throw new BadRequestException(
          'มีพนักงานคนเดียวกันซ้ำมากกว่า 1 แถวในใบเงินเดือน — กรุณารวมเป็นแถวเดียว',
        );
      }
      seenUserIds.add(l.userId);
    }

    // SSO cap is law-mandated (กฎกระทรวง) and changes ~every 3 years. The
    // applicable cap depends on the payroll's documentDate, not the static
    // value we'd otherwise hardcode in the DTO @Max decorator. Validate each
    // line against the period-effective cap from sso_config.
    const docDate = new Date(dto.documentDate);
    for (const l of dto.lines) {
      await this.ssoConfig.validateContribution(docDate, l.ssoEmployee);
    }

    // C2 — V17 whitelist lookup once (per request, per scope).
    const whitelist = await this.payrollCustom.loadWhitelist(entityScope);

    // V19 — deduction accounts must exist in the CoA and match the scope
    // partition (SHOP → S-codes). Collected across all lines, checked once.
    await this.payrollCustom.validateDeductionAccounts(
      dto.lines.flatMap((l) => (l.customDeduction ?? []).map((d) => d.accountCode)),
      entityScope,
    );

    // PR-C — resolve linked employees once. Lines with a userId get their
    // name/taxId snapshot derived from the registry (spec §4.2 — never trust
    // the client-sent snapshot). A userId that isn't an ACTIVE payroll
    // employee (no profile / soft-deleted / resigned before the period) is rejected.
    const linkedUserIds = [
      ...new Set(dto.lines.filter((l) => l.userId).map((l) => l.userId as string)),
    ];
    const employeeByUserId = new Map<string, { name: string; taxId: string | null; branchId: string | null }>();
    if (linkedUserIds.length > 0) {
      const profiles = await client.employeeProfile.findMany({
        where: {
          userId: { in: linkedUserIds },
          deletedAt: null,
          // Payroll D4 — ลาออกระหว่างงวด (รวมวันสุดท้าย) ยังรับเงินเดือนงวดนี้ได้ · ลาออกก่อนวันที่ 1 ของงวด = ปฏิเสธ
          OR: [{ resignedDate: null }, { resignedDate: { gte: payrollPeriodStart(dto.payrollPeriod) } }],
          user: { is: { isActive: true, deletedAt: null } },
        },
        include: { user: { select: { id: true, name: true, nickname: true, nationalId: true, branchId: true } } },
      });
      for (const p of profiles) {
        employeeByUserId.set(p.userId, {
          name: p.user.name,
          taxId: p.taxIdOverride ?? p.user.nationalId,
          branchId: p.user.branchId,
        });
      }
      const missing = linkedUserIds.filter((id) => !employeeByUserId.has(id));
      if (missing.length > 0) {
        throw new BadRequestException(
          'พนักงานที่เลือกบางรายไม่อยู่ในทะเบียนพนักงาน หรือลาออก/ถูกลบแล้ว — ' +
            'กรุณาเลือกใหม่หรือเพิ่มที่หน้าทะเบียนพนักงาน',
        );
      }
      // อัตราต่อชั่วโมงที่เก็บในแถว OT เผยเงินเดือนทะเบียน (เห็นได้เฉพาะ OWNER/ACCOUNTANT/FINANCE_MANAGER) ⇒
      // role ที่ไม่ข้ามสาขาใส่ได้เฉพาะพนักงานของสาขาเอกสาร
      if (!ctx.skipBranchMembership && !hasCrossBranchAccess(ctx.user)) {
        const outsiders = linkedUserIds
          .map((id) => employeeByUserId.get(id)!)
          .filter((e) => e.branchId !== ctx.branchId);
        if (outsiders.length > 0) {
          throw new ForbiddenException({
            code: 'NOT_IN_BRANCH',
            message: notInBranchMessage(outsiders.map((e) => e.name).join(', ')),
          });
        }
      }
    }

    const lines = dto.lines.map((l): ClientPayrollLine => {
      // PR-C — derive snapshot from the linked employee when present.
      const linked = l.userId ? employeeByUserId.get(l.userId) ?? null : null;
      const employeeName = linked ? linked.name : (l.employeeName ?? '').trim();
      const employeeTaxId = linked ? linked.taxId : (l.employeeTaxId ?? null);
      if (!l.userId && employeeName.length < 2) {
        throw new BadRequestException(
          'แต่ละแถวต้องเลือกพนักงานจากทะเบียน หรือระบุชื่อพนักงาน (อย่างน้อย 2 ตัวอักษร)',
        );
      }
      // V17 on the client rows only — attendance system rows take their account from account_role_map.
      assertIncomeWhitelisted({ employeeName, customIncome: l.customIncome }, whitelist);
      return {
        userId: l.userId ?? null,
        employeeName,
        employeeTaxId,
        baseSalary: new Prisma.Decimal(l.baseSalary),
        ssoEmployee: new Prisma.Decimal(l.ssoEmployee ?? 0),
        whtAmount: new Prisma.Decimal(l.whtAmount ?? 0),
        customIncome: (l.customIncome ?? []).map((r) => ({
          accountCode: r.accountCode,
          name: r.name,
          amount: new Prisma.Decimal(r.amount),
          isTaxable: r.isTaxable !== false,
          source: r.isAdjustment === true ? 'ADJUSTMENT' : 'MANUAL',
        })),
        // P2-R3 — รายการหักที่ client ส่งเป็น MANUAL เสมอ (หักคืนค่าคอมเป็นแถวของระบบเท่านั้น — payroll-save.ts)
        customDeduction: (l.customDeduction ?? []).map((r) => ({
          accountCode: r.accountCode,
          name: r.name,
          amount: new Prisma.Decimal(r.amount),
          source: 'MANUAL' as const,
        })),
      };
    });

    if (lines.length === 0) {
      throw new BadRequestException('ต้องมีพนักงานอย่างน้อย 1 คน');
    }

    return { entityScope, documentDate: new Date(dto.documentDate), lines };
  }

  // ─── Vendor Settlement create — multi-line clears ACCRUAL EXs ────────
  async createSettlement(
    dto: CreateSettlementDto,
    user: { id: string; branchId?: string | null; role?: string },
  ) {
    if (!hasCrossBranchAccess(user) && user.branchId !== dto.branchId) {
      throw new ForbiddenException('ไม่สามารถสร้างเอกสารในสาขาอื่นได้');
    }

    // D1.3.6.1 — `settlement_max_bills_per_doc` (default 100, clamp 1–500).
    // Enforce the cap before any DB lookups so a 1000-line payload can't burn
    // advisory locks / aggregate queries unnecessarily. Reads from the plain
    // PrismaService here (outside the $transaction below) because
    // SystemConfig values rarely change mid-request and this is a soft gate
    // rather than a row-level invariant.
    const maxBills = await readIntFlag(
      this.prisma,
      'settlement_max_bills_per_doc',
      100,
      1,
      500,
    );
    if (dto.lines.length > maxBills) {
      throw new BadRequestException(
        `จำนวนใบที่จะเคลียร์ในเอกสารเดียวเกินจำกัด (สูงสุด ${maxBills} ใบ ต่อเอกสาร)`,
      );
    }

    // D1.3.6.3 — `settlement_partial_payment_enabled` (default true). Read
    // outside the $transaction since this is a doc-creation policy gate and
    // SystemConfig values rarely change mid-request. When OFF, every line's
    // `amountSettled` must equal the remaining cap (full settlement only) —
    // we apply that check INSIDE the transaction after we've read the
    // current cap, so partial-flag toggling between request fetch + commit
    // is fine.
    const partialPaymentEnabled = await this.readBoolFlag(
      this.prisma,
      'settlement_partial_payment_enabled',
      true,
    );

    // Dedup: prevent same cleared doc from appearing twice in one SE
    const seenClearedIds = new Set<string>();
    for (const line of dto.lines) {
      if (seenClearedIds.has(line.clearedDocumentId)) {
        throw new BadRequestException(
          `เอกสาร ${line.clearedDocumentId} ปรากฏซ้ำในรายการ`,
        );
      }
      seenClearedIds.add(line.clearedDocumentId);
    }

    return this.prisma.$transaction(async (tx) => {
      // Acquire advisory locks in sorted order to prevent deadlock under concurrent
      // SEs targeting overlapping cleared docs.
      const sortedClearedIds = [...new Set(dto.lines.map((l) => l.clearedDocumentId))].sort();
      for (const clearedId of sortedClearedIds) {
        await tx.$executeRawUnsafe(
          `SELECT pg_advisory_xact_lock(hashtext($1))`,
          clearedId,
        );
      }
      // Validate + load each cleared doc
      let sumSettled = new Prisma.Decimal(0);
      for (const line of dto.lines) {
        const cleared = await tx.expenseDocument.findUniqueOrThrow({
          where: { id: line.clearedDocumentId },
        });
        if (cleared.deletedAt) {
          throw new BadRequestException(`เอกสาร ${cleared.number} ถูกลบไปแล้ว`);
        }
        if (cleared.branchId !== dto.branchId) {
          throw new BadRequestException(`เอกสาร ${cleared.number} อยู่สาขาอื่น`);
        }
        if (cleared.documentType !== 'EXPENSE') {
          throw new BadRequestException(
            `เอกสาร ${cleared.number} ไม่ใช่ใบรายจ่าย (EX)`,
          );
        }
        if (cleared.status !== 'ACCRUAL') {
          throw new BadRequestException(
            `เอกสาร ${cleared.number} ไม่ได้อยู่ในสถานะ ACCRUAL (ขณะนี้: ${cleared.status})`,
          );
        }
        // Cap: amountSettled <= cleared.totalAmount minus prior settlements.
        // Only count POSTED SEs (DRAFT SEs not yet posted should not consume cap,
        // otherwise unposted drafts could starve other SEs from clearing the same doc).
        const priorAgg = await tx.settlementLine.aggregate({
          where: {
            clearedDocumentId: line.clearedDocumentId,
            settlement: {
              document: {
                status: 'POSTED',
                deletedAt: null,
              },
            },
          },
          _sum: { amountSettled: true },
        });
        const priorTotal = new Prisma.Decimal(priorAgg._sum.amountSettled ?? 0);
        const cap = new Prisma.Decimal(cleared.totalAmount.toString()).minus(priorTotal);
        const amount = new Prisma.Decimal(line.amountSettled);
        if (amount.gt(cap)) {
          throw new BadRequestException(
            `เอกสาร ${cleared.number} จำนวนที่จ่ายเกินยอดที่ค้าง (เหลือ ${cap.toFixed(2)} ฿)`,
          );
        }
        // D1.3.6.3 — when partial-payment is disabled, every line must clear
        // the FULL remaining cap. `amount < cap` is the partial-payment
        // condition; allow ≤0.01 ฿ rounding slop just like the tolerance
        // policy elsewhere (BadRequestException is still the right call —
        // the user can edit the line amount and resubmit).
        if (!partialPaymentEnabled && cap.minus(amount).gt(new Prisma.Decimal('0.01'))) {
          throw new BadRequestException(
            `เอกสาร ${cleared.number} ต้องชำระเต็มจำนวน (ค้าง ${cap.toFixed(2)} ฿) — ` +
              `การชำระบางส่วนถูกปิดในการตั้งค่าระบบ`,
          );
        }
        sumSettled = sumSettled.plus(amount);
      }

      const wht = new Prisma.Decimal(dto.withholdingTax ?? 0);
      if (wht.gt(sumSettled)) {
        throw new BadRequestException(
          `หัก ณ ที่จ่าย (${wht}) เกินยอดรวมที่จ่าย (${sumSettled})`,
        );
      }

      // B2 — V12/V13/V14 Multi-line Adjustment validation on SETTLEMENT.
      // Mirrors EXPENSE_SAMEDAY: when the actual cash leg (amountPaid) differs
      // from the expected `sumSettled − wht`, adjustments balance the gap.
      const netExpected = sumSettled.minus(wht);
      const amountPaid =
        dto.amountPaid !== undefined ? new Prisma.Decimal(dto.amountPaid) : netExpected;
      const adjustments = dto.adjustments ?? [];
      await validateAdjustments(tx, { adjustments, netExpected, amountPaid });

      const documentDate = new Date(dto.documentDate);
      const number = await this.docNumber.next(tx, 'VENDOR_SETTLEMENT', documentDate);

      return tx.expenseDocument.create({
        data: {
          number,
          documentType: 'VENDOR_SETTLEMENT',
          branchId: dto.branchId,
          documentDate,
          vendorName: dto.vendorName ?? null,
          // Party-master link (Phase 3 P3) — durable FK to the settled supplier.
          vendorSupplierId: dto.vendorSupplierId ?? null,
          description: dto.description ?? null,
          subtotal: sumSettled,
          vatAmount: new Prisma.Decimal(0),
          withholdingTax: wht,
          whtFormType: dto.whtFormType ?? null,
          totalAmount: sumSettled,
          // netPayment = actual cash leg. With no adjustments this equals
          // `sumSettled − wht`; with adjustments it absorbs the signed delta.
          netPayment: amountPaid,
          depositAccountCode: dto.depositAccountCode,
          paymentMethod: (dto.paymentMethod as never) ?? null,
          status: 'DRAFT',
          reference: dto.reference ?? null,
          note: dto.note ?? null,
          fromTemplateId: dto.fromTemplateId ?? null,
          createdById: user.id,
          settlement: {
            create: {
              settlementLines: {
                create: dto.lines.map((l) => ({
                  clearedDocumentId: l.clearedDocumentId,
                  amountSettled: new Prisma.Decimal(l.amountSettled),
                })),
              },
            },
          },
          adjustments:
            adjustments.length > 0
              ? {
                  create: adjustments.map((a, idx) => ({
                    lineNo: idx + 1,
                    accountCode: a.accountCode,
                    side: a.side,
                    amount: new Prisma.Decimal(a.amount),
                    note: a.note ?? null,
                  })),
                }
              : undefined,
        },
        include: {
          settlement: { include: { settlementLines: true } },
          adjustments: { orderBy: { lineNo: 'asc' } },
        },
      });
    });
  }

  // ─── Petty Cash create (C1) — multi-supplier single-doc ──────────────
  async createPettyCash(
    dto: CreatePettyCashDto,
    user: { id: string; branchId?: string | null; role?: string | null },
  ) {
    // D1.1.5.1 — feature flag gate. OWNER can disable Petty Cash entirely via
    // SystemConfig `petty_cash_enabled = false`. Default true (feature shipped
    // and active). Checked against PrismaService (not in $transaction) since
    // failure is a 400 long before any DB writes happen.
    const enabled = await this.readBoolFlag(this.prisma, 'petty_cash_enabled', true);
    if (!enabled) {
      throw new BadRequestException('ระบบเงินสดย่อยถูกปิดใช้งาน');
    }

    // Branch access — same rule as other doc types.
    if (!hasCrossBranchAccess(user) && user.branchId !== dto.branchId) {
      throw new ForbiddenException('ไม่สามารถสร้างเอกสารในสาขาอื่นได้');
    }

    const documentDate = new Date(dto.documentDate);
    const config = await this.pettyCash.getConfig();

    // Compute per-line totals + aggregate. Petty Cash uses EXCLUSIVE pricing
    // implicitly — `amount` is the pre-VAT base, `vatPercent` adds on top.
    const linesPrepared = dto.lines.map((l, idx) => {
      const base = new Prisma.Decimal(l.amount);
      const vatPct = new Prisma.Decimal(l.vatPercent ?? 0);
      const vat = base.times(vatPct).div(100).toDecimalPlaces(2);
      return {
        lineNo: idx + 1,
        category: l.category,
        description: l.description ?? null,
        supplierName: l.supplierName,
        // Party-master link (Phase 3 P3) — durable FK to the per-line supplier.
        supplierId: l.supplierId ?? null,
        quantity: new Prisma.Decimal(1),
        unitPrice: base,
        discount: new Prisma.Decimal(0),
        vatPercent: vatPct,
        whtPercent: new Prisma.Decimal(0),
        whtFormType: null,
        amountBeforeVat: base,
        vatAmount: vat,
        whtAmount: new Prisma.Decimal(0),
        taxInvoiceNo: l.taxInvoiceNo ?? null,
      };
    });

    const subtotal = linesPrepared.reduce(
      (s, l) => s.plus(l.amountBeforeVat),
      new Prisma.Decimal(0),
    );
    const vatTotal = linesPrepared.reduce(
      (s, l) => s.plus(l.vatAmount),
      new Prisma.Decimal(0),
    );
    const total = subtotal.plus(vatTotal);

    // V20 — Petty Cash invariants (total ≤ limit, supplier on every line, account match).
    this.pettyCash.validate(
      {
        total,
        depositAccountCode: dto.depositAccountCode,
        lines: dto.lines.map((l) => ({ supplierName: l.supplierName })),
      },
      config,
    );

    return this.prisma.$transaction(async (tx) => {
      // CoA validation — each category must exist + be type "ค่าใช้จ่าย"
      await assertCategoriesAreExpense(
        tx,
        linesPrepared.map((l) => l.category),
      );

      const number = await this.docNumber.next(tx, 'PETTY_CASH_REIMBURSEMENT', documentDate);

      return tx.expenseDocument.create({
        data: {
          number,
          documentType: 'PETTY_CASH_REIMBURSEMENT',
          branchId: dto.branchId,
          documentDate,
          // Doc-level vendor stays null — supplier moves per-line.
          vendorName: dto.custodianName ?? null,
          description: dto.description ?? null,
          subtotal,
          vatAmount: vatTotal,
          withholdingTax: new Prisma.Decimal(0),
          whtFormType: null,
          totalAmount: total,
          netPayment: total,
          depositAccountCode: dto.depositAccountCode,
          paymentMethod: 'CASH',
          status: 'DRAFT',
          reference: dto.reference ?? null,
          note: dto.note ?? null,
          createdById: user.id,
          expenseDetail: {
            create: {
              priceType: 'EXCLUSIVE',
              lines: {
                create: linesPrepared.map((l) => ({
                  lineNo: l.lineNo,
                  category: l.category,
                  description: l.description,
                  supplierName: l.supplierName,
                  supplierId: l.supplierId,
                  quantity: l.quantity,
                  unitPrice: l.unitPrice,
                  discount: l.discount,
                  vatPercent: l.vatPercent,
                  whtPercent: l.whtPercent,
                  whtFormType: l.whtFormType,
                  amountBeforeVat: l.amountBeforeVat,
                  vatAmount: l.vatAmount,
                  whtAmount: l.whtAmount,
                })),
              },
            },
          },
        },
        include: {
          expenseDetail: { include: { lines: { orderBy: { lineNo: 'asc' } } } },
        },
      });
    });
  }

  // ─── Update (DRAFT only) ─────────────────────────────────────────────
  async update(id: string, dto: UpdateExpenseDocumentDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `post:${id}`);
      const existing = await tx.expenseDocument.findUniqueOrThrow({
        where: { id },
        include: { expenseDetail: { include: { lines: true } } },
      });
      if (existing.deletedAt) throw new NotFoundException('เอกสารถูกลบแล้ว');
      this.transition.assertCanEdit({ from: existing.status });

      const data: Prisma.ExpenseDocumentUpdateInput = {};
      if (dto.documentDate) data.documentDate = new Date(dto.documentDate);
      if (dto.vendorName !== undefined) data.vendorName = dto.vendorName;
      if (dto.vendorTaxId !== undefined) data.vendorTaxId = dto.vendorTaxId;
      // Party-master link (Phase 3 P3) — set/clear the supplier FK on edit.
      if (dto.vendorSupplierId !== undefined) {
        data.vendorSupplier = dto.vendorSupplierId
          ? { connect: { id: dto.vendorSupplierId } }
          : { disconnect: true };
      }
      if (dto.taxInvoiceNo !== undefined) data.taxInvoiceNo = dto.taxInvoiceNo;
      if (dto.description !== undefined) data.description = dto.description;
      if (dto.whtFormType !== undefined) data.whtFormType = dto.whtFormType;
      if (dto.paymentMethod !== undefined) data.paymentMethod = dto.paymentMethod as never;
      if (dto.depositAccountCode !== undefined) data.depositAccountCode = dto.depositAccountCode;
      if (dto.reference !== undefined) data.reference = dto.reference;
      if (dto.receiptImageUrl !== undefined) data.receiptImageUrl = dto.receiptImageUrl;
      if (dto.note !== undefined) data.note = dto.note;

      // Phase A.5 — accountants may flip the flag retroactively while a doc
      // is still editable (DRAFT/ACCRUAL). Persisted as plain Boolean.
      if (dto.taxDisallowed !== undefined) data.taxDisallowed = dto.taxDisallowed;

      if (dto.lines !== undefined) {
        const priceType = dto.priceType ?? existing.expenseDetail?.priceType ?? 'EXCLUSIVE';
        const linesPrepared = dto.lines.map((l, idx) => {
          const out = this.aggregator.computeLine(l, priceType as never);
          return { ...l, lineNo: idx + 1, ...out };
        });

        // CoA validation — every category must exist + be type "ค่าใช้จ่าย"
        await assertCategoriesAreExpense(
          tx,
          linesPrepared.map((l) => l.category),
        );

        const totals = this.aggregator.aggregateLines(linesPrepared);

        data.subtotal = totals.subtotal;
        data.vatAmount = totals.vatAmount;
        data.withholdingTax = totals.withholdingTax;
        data.totalAmount = totals.totalAmount;
        data.netPayment = (dto.depositAccountCode ?? existing.depositAccountCode)
          ? totals.netPayment
          : null;

        // Replace lines wholesale — expenseDetailId FK = documentId
        await tx.expenseLine.deleteMany({ where: { expenseDetailId: id } });
        await tx.expenseDetail.update({
          where: { documentId: id },
          data: {
            priceType: priceType as string,
            lines: {
              create: linesPrepared.map(expenseLineCreateData),
            },
          },
        });
      }

      const updated = await tx.expenseDocument.update({
        where: { id },
        data,
        include: { expenseDetail: { include: { lines: { orderBy: { lineNo: 'asc' } } } } },
      });

      // ประวัติการทำงานของเอกสาร (2026-11-19) — "แก้ไขเอกสาร" โดยใคร · ช่องไหน · ยอดรวมก่อน/หลัง
      // atomic กับการแก้ (pattern เดียวกับ SENT_BACK_TO_DRAFT / lifecycle) · ไม่เก็บค่าของช่องอื่น
      const changedFields = Object.keys(dto).filter(
        (k) => (dto as Record<string, unknown>)[k] !== undefined,
      );
      const totalAfter = (data.totalAmount as Prisma.Decimal | undefined) ?? existing.totalAmount;
      await tx.auditLog.create({
        data: {
          action: 'UPDATED',
          entity: 'expense_document',
          entityId: id,
          userId,
          oldValue: { totalAmount: existing.totalAmount?.toString() ?? null },
          newValue: {
            documentNumber: existing.number,
            changedFields,
            totalAmount: totalAfter?.toString() ?? null,
          },
        },
      });
      return updated;
    });
  }
}
