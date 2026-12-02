import { AuditService } from '../../audit/audit.service';
import { AccessAfterSalesStreams } from '../../employee-access/access-after-sales-streams';
import type { AfterSalesDocumentCase } from '../../employee-access/access-after-sales-streams';
import { afterSalesActor } from '../../employee-access/access-after-sales-source.service';
import {
  currentDomainAccess,
  domainAccessClient,
} from '../../employee-access/access-execution-context';
import {
  repairEstimateIsCustomerCharge,
  repairActualIsCustomerCharge,
} from '../../repair-tickets/utils/repair-charge-visibility';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import type { DeliveredAccessories } from '../utils/delivered-accessories';
import type { Readable } from 'stream';
import { PrismaService } from '../../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { AfterSalesQueryService } from './after-sales-query.service';
import { AfterSalesPdfRenderer } from '../documents/after-sales-pdf.renderer';
import { buildAfterSalesDocHtml, type DocCompany } from '../documents/after-sales-doc-html';
import {
  composeHandoverDoc,
  composeReceiptDoc,
  composeReplacementHandoverDoc,
  composeReturnDoc,
  handoverBlockReason,
  PHOTO_ANGLES,
  returnBlockReason,
  type DocPayer,
  type DocSource,
} from '../documents/after-sales-doc-compose';
import { dropOffOutcome } from '../utils/after-sales-outcomes.util';
import { addDays } from 'date-fns';
import { shopWarrantyDatesFor } from '../../sales/services/sale-shop-warranty.util';
import { staffDisplayName, colorDisplayName } from '@installment/shared';

type ReqUser = { id: string; role: string; branchId?: string | null };
type CaseDetail = Awaited<ReturnType<AfterSalesQueryService['getCase']>>;
export type AfterSalesDocKind = 'RECEIPT' | 'HANDOVER' | 'RETURN' | 'REPLACEMENT_HANDOVER';

const DOC_NOTE: Record<AfterSalesDocKind, string> = {
  RECEIPT: 'ใบรับฝากเครื่อง',
  HANDOVER: 'ใบส่งมอบ',
  RETURN: 'ใบรับคืนเครื่อง',
  REPLACEMENT_HANDOVER: 'ใบส่งมอบเครื่องทดแทน',
};
const CASH_DOCS_NOTE = 'พิมพ์ใบรับคืนเครื่อง + ใบส่งมอบเครื่องทดแทน';
const PRINT_DEDUPE_MS = 5 * 60 * 1000;
/** Employee-access generation evidence kind: one rendered document, or PR 5's two-page cash pack. */
type GeneratedDocKind = AfterSalesDocKind | 'RETURN+REPLACEMENT_HANDOVER';

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
const CONDITION_TEXT: Record<string, string> = { PHONE_USED: 'มือสอง', PHONE_NEW: 'เครื่องใหม่' };

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream)
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

const toDate = (v: unknown): Date | null =>
  typeof v === 'string' && !Number.isNaN(Date.parse(v))
    ? new Date(v)
    : v instanceof Date
      ? v
      : null;

const label = (...parts: (string | null | undefined)[]) =>
  parts.filter((p): p is string => !!p && p.trim().length > 0).join(' · ');

/**
 * ใบรับฝากเครื่อง / ใบส่งมอบ (PR 4, สเปก 6) + ใบรับคืนเครื่อง / ใบส่งมอบเครื่องทดแทน (PR 5).
 * ขอบเขตสาขา + stage จริงมาจาก `getCase` เสมอ (route มีแต่ :id — security.md) และต้องผ่านก่อนแตะ
 * storage หรือ Chromium · การพิมพ์ลงไทม์ไลน์เป็น `AfterSalesEvent` kind PRINTED (กันซ้ำ 5 นาที).
 * Managed documents authorize current sources independently of JSON views. Rendered bytes and
 * required generation evidence join the actual outer transaction; controllers deliver only after
 * commit. Historical PRINTED events are never rewritten.
 */
@Injectable()
export class AfterSalesDocumentService {
  private readonly logger = new Logger(AfterSalesDocumentService.name);

  constructor(
    private readonly basePrisma: PrismaService,
    private readonly storage: StorageService,
    private readonly query: AfterSalesQueryService,
    private readonly renderer: AfterSalesPdfRenderer,
    @Optional() private readonly streams?: AccessAfterSalesStreams,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private get prisma(): PrismaService {
    return domainAccessClient(this.basePrisma);
  }

  async render(
    caseId: string,
    kind: AfterSalesDocKind,
    user: ReqUser,
  ): Promise<{ pdf: Buffer; caseNumber: string }> {
    const managed = await afterSalesActor(this.basePrisma, user.id, this.prisma);
    if (managed && !this.streams) throw new ForbiddenException('ระบบเอกสารยังไม่พร้อม');
    // Managed export authority: the streams boundary only distinguishes RECEIPT (intake photo
    // keys) from every other case document; RETURN/REPLACEMENT_HANDOVER load no photos.
    const loaded = managed
      ? await this.streams!.document(caseId, user.id, kind === 'RECEIPT' ? 'RECEIPT' : 'HANDOVER')
      : null;
    const c = loaded?.documentCase ?? (await this.query.getCase(caseId, user));
    const isCash = c.outcome === 'CASH_SAME_MODEL_EXCHANGE';
    // PR 5 — route handover.pdf เดิมของเคสขายสดให้ใบส่งมอบเครื่องทดแทน
    const effective: AfterSalesDocKind =
      kind === 'HANDOVER' && isCash ? 'REPLACEMENT_HANDOVER' : kind;
    this.assertPrintable(c, effective);
    const source = await this.loadSource(c, effective, user);
    if (loaded && effective === 'RECEIPT') source.outcome = loaded.receiptOutcome;
    const doc = this.compose(source, effective);
    const pdf = await this.renderer.htmlToPdf(buildAfterSalesDocHtml(doc));
    await this.recordRendered(caseId, effective, DOC_NOTE[effective], user.id);
    return { pdf, caseNumber: c.caseNumber };
  }

  /** PR 5 — ปุ่ม "พิมพ์ใบรับคืน + ใบส่งมอบ (2 ใบ)": PDF เดียว 2 หน้า · PRINTED ใบเดียว */
  async renderCashExchangeDocs(
    caseId: string,
    user: ReqUser,
  ): Promise<{ pdf: Buffer; caseNumber: string }> {
    const managed = await afterSalesActor(this.basePrisma, user.id, this.prisma);
    if (managed && !this.streams) throw new ForbiddenException('ระบบเอกสารยังไม่พร้อม');
    const loaded = managed ? await this.streams!.document(caseId, user.id, 'HANDOVER') : null;
    const c = loaded?.documentCase ?? (await this.query.getCase(caseId, user));
    this.assertPrintable(c, 'RETURN');
    const source = await this.loadSource(c, 'REPLACEMENT_HANDOVER', user);
    const pdf = await this.renderer.htmlToPdf(
      buildAfterSalesDocHtml([composeReturnDoc(source), composeReplacementHandoverDoc(source)]),
    );
    await this.recordRendered(caseId, 'RETURN+REPLACEMENT_HANDOVER', CASH_DOCS_NOTE, user.id);
    return { pdf, caseNumber: c.caseNumber };
  }

  private assertPrintable(c: CaseDetail | AfterSalesDocumentCase, kind: AfterSalesDocKind) {
    const hasRepairTicket = !!c.repairTicket && !c.repairTicket.deletedAt;
    const reason =
      kind === 'HANDOVER'
        ? handoverBlockReason({ outcome: c.outcome, stage: c.stage, hasRepairTicket })
        : kind === 'RETURN' || kind === 'REPLACEMENT_HANDOVER'
          ? returnBlockReason({ outcome: c.outcome, stage: c.stage })
          : null;
    if (reason) throw new BadRequestException(reason);
  }

  private compose(source: DocSource, kind: AfterSalesDocKind) {
    switch (kind) {
      case 'RECEIPT':
        return composeReceiptDoc(source);
      case 'HANDOVER':
        return composeHandoverDoc(source);
      case 'RETURN':
        return composeReturnDoc(source);
      case 'REPLACEMENT_HANDOVER':
        return composeReplacementHandoverDoc(source);
    }
  }

  private async loadSource(
    c: CaseDetail | AfterSalesDocumentCase,
    kind: AfterSalesDocKind,
    user: ReqUser,
  ): Promise<DocSource> {
    if (!c.customer || !c.branch || !c.receivedBy)
      throw new ForbiddenException('ไม่พบแหล่งเอกสารที่ตรวจสอบได้');
    const ex = c.exchange;
    const printedAt = new Date();
    const [row, printer, company, contract, sale, product, newContract, newProduct, approver] =
      await Promise.all([
        this.prisma.afterSalesCase.findUniqueOrThrow({
          where: { id: c.id },
          select: { photoKeys: true, deliveredAccessories: true },
        }),
        this.prisma.user.findUnique({ where: { id: user.id }, select: { name: true, nickname: true } }),
        this.loadCompany(c.branchId),
        c.contractId
          ? this.prisma.contract.findUnique({
              where: { id: c.contractId },
              select: { contractNumber: true, shopWarrantyEndDate: true },
            })
          : null,
        c.saleId
          ? this.prisma.sale.findUnique({
              where: { id: c.saleId },
              select: {
                saleNumber: true,
                saleType: true,
                financeCompany: true,
                createdAt: true,
                shopWarrantyStartDate: true,
                shopWarrantyEndDate: true,
              },
            })
          : null,
        c.productId
          ? this.prisma.product.findUnique({
              where: { id: c.productId },
              select: { color: true, category: true, warrantyExpireDate: true },
            })
          : null,
        kind === 'HANDOVER' && ex?.replacementContract
          ? this.prisma.contract.findUnique({
              where: { id: ex.replacementContract.id },
              select: { contractNumber: true, shopWarrantyEndDate: true },
            })
          : null,
        (kind === 'HANDOVER' || kind === 'REPLACEMENT_HANDOVER') && ex?.newProduct
          ? this.prisma.product.findUnique({
              where: { id: ex.newProduct.id },
              // PR 5 — shopWarrantyDays/deviceOrigin/warrantyTerms ให้ shopWarrantyDatesFor ของใบส่งมอบที่พิมพ์ก่อนส่งมอบ
              select: {
                color: true,
                category: true,
                warrantyExpireDate: true,
                shopWarrantyDays: true,
                deviceOrigin: true,
                warrantyTerms: true,
              },
            })
          : null,
        // PR 5 — ผู้ยืนยันเปลี่ยนเครื่อง (พิมพ์บนใบรับคืน)
        c.approvedById
          ? this.prisma.user.findUnique({ where: { id: c.approvedById }, select: { name: true, nickname: true } })
          : null,
      ]);
    const photos = kind === 'RECEIPT' ? await this.loadPhotos(row.photoKeys) : [];
    const w = (c.warrantySnapshot ?? {}) as Record<string, unknown>;
    const a = (c.accessories ?? {}) as Record<string, unknown>;
    const t = c.repairTicket && !c.repairTicket.deletedAt ? c.repairTicket : null;
    const shopWarrantyEnd = toDate(w.shopWarrantyEndDate);
    // PR 5 — ใบส่งมอบเครื่องทดแทนที่พิมพ์ก่อนกดส่งมอบ (READY_FOR_PICKUP): แถว Sale ยังถือวันของการขายรอบแรก
    // (deliverCash ตั้งใหม่ตอนส่งมอบเท่านั้น) ⇒ คิดล่วงหน้าด้วยตัวคำนวณเดียวกับ deliverCash จากวันพิมพ์
    // (ตัวเลขบนใบที่ลูกค้าเซ็น = ตัวเลขที่จะเขียนลงใบขาย) · หลังปิดเคสอ่านค่าที่ deliverCash เขียนไว้ตามเดิม
    const cashPending =
      c.outcome === 'CASH_SAME_MODEL_EXCHANGE' && !c.closedAt && newProduct
        ? await shopWarrantyDatesFor(this.prisma, newProduct, printedAt)
        : null;

    return {
      company,
      caseNumber: c.caseNumber,
      branchName: c.branch.name,
      receivedAt: c.receivedAt,
      receivedByName: staffDisplayName(c.receivedBy),
      receivedBySignName: c.receivedBy.name.trim(),
      printedAt,
      printedByName: staffDisplayName(printer) || '—',
      printedBySignName: printer?.name?.trim() || '—',
      customerName: c.customer.name,
      customerPhone: c.customer.phone ?? null,
      lineLinked: c.lineLinked === true,
      source: c.source,
      contractNumber: contract?.contractNumber ?? null,
      saleNumber: sale?.saleNumber ?? null,
      deviceLabel: label(
        [c.deviceBrand, c.deviceModel].filter(Boolean).join(' ') || 'ไม่ระบุรุ่น',
        colorDisplayName(product?.color),
        product ? CONDITION_TEXT[product.category] : null,
      ),
      deviceImei: c.deviceImei,
      deviceSerial: c.deviceSerial,
      accessories: {
        box: a.box === true,
        charger: a.charger === true,
        case: a.case === true,
        other: typeof a.other === 'string' && a.other.trim() ? a.other.trim() : null,
      },
      unlockConfirmed: c.unlockConfirmed,
      symptom: c.symptom,
      photoCount: row.photoKeys.length,
      photos,
      warranty: {
        purchasedAt: toDate(w.purchasedAt),
        shopWarrantyEnd,
        manufacturerWarrantyEnd: toDate(w.manufacturerWarrantyEndDate),
        within7Days:
          w.within7Days === true ||
          (typeof w.daysRemainingIn7Day === 'number' && w.daysRemainingIn7Day > 0),
      },
      // ใบรับฝากพิมพ์ซ้ำ = ทางออกที่ลูกค้าเซ็นไว้ตอนรับฝาก · ใบส่งมอบ = ทางออกปัจจุบัน
      outcome:
        kind === 'RECEIPT'
          ? dropOffOutcome({
              outcome: c.outcome,
              repairTicketStatus: t?.status ?? null,
              outcomeNotes: c.timeline.filter((e) => e.kind === 'OUTCOME_SET').map((e) => e.note),
            })
          : c.outcome,
      stage: c.stage,
      closedAt: c.closedAt,
      repair: t
        ? {
            payer: t.payer as DocPayer,
            estimatedCostPayer: t.estimatedCostPayer,
            estimatedCost:
              repairEstimateIsCustomerCharge(t) && t.estimatedCost != null
                ? t.estimatedCost.toString()
                : null,
            actualCost:
              repairActualIsCustomerCharge(t) && t.actualCost != null
                ? t.actualCost.toString()
                : null,
            supplierName: t.repairSupplier?.name ?? null,
            externalClaimNo: t.externalClaimNo,
            sentToRepairAt: t.sentToRepairAt,
            repairedAt: t.repairedAt,
            returnedToCustomerAt: t.returnedToCustomerAt,
          }
        : null,
      exchange: ex
        ? {
            mode: ex.mode ?? null,
            // confirmSameModel ของเคส REPAIR (ซ่อมไม่ได้) ส่ง originRepairTicketId → DefectExchangeService
            // เรียก markReplaced ⇒ ใบซ่อมของเคสเป็น REPLACED (เคสเปลี่ยนรุ่นเดิมปกติไม่มีใบซ่อม)
            fromRepair: t?.status === 'REPLACED',
            oldDeviceLabel: ex.oldProduct
              ? [ex.oldProduct.brand, ex.oldProduct.model, ex.oldProduct.storage]
                  .filter(Boolean)
                  .join(' ')
              : [c.deviceBrand, c.deviceModel].filter(Boolean).join(' ') || 'ไม่ระบุรุ่น',
            oldImei: ex.oldProduct?.imeiSerial ?? c.deviceImei,
            newDeviceLabel: ex.newProduct
              ? label(
                  [ex.newProduct.brand, ex.newProduct.model, ex.newProduct.storage]
                    .filter(Boolean)
                    .join(' '),
                  colorDisplayName(newProduct?.color),
                )
              : null,
            newImei: ex.newProduct?.imeiSerial ?? null,
            replacementContractNumber:
              newContract?.contractNumber ?? ex.replacementContract?.contractNumber ?? null,
            // PR 5 — เคสขายสด: ประกันร้านของเครื่องทดแทนอยู่บนใบขาย (ตั้งใหม่ตอนส่งมอบ)
            newShopWarrantyEnd:
              c.outcome === 'CASH_SAME_MODEL_EXCHANGE'
                ? cashPending
                  ? cashPending.shopWarrantyEndDate
                  : (sale?.shopWarrantyEndDate ?? null)
                : (newContract?.shopWarrantyEndDate ??
                  contract?.shopWarrantyEndDate ??
                  shopWarrantyEnd),
            newManufacturerWarrantyEnd: newProduct?.warrantyExpireDate ?? null,
            saleType:
              sale?.saleType === 'CASH' || sale?.saleType === 'EXTERNAL_FINANCE'
                ? sale.saleType
                : null,
            financeCompany: sale?.financeCompany ?? null,
            sevenDayEnd:
              c.outcome !== 'CASH_SAME_MODEL_EXCHANGE'
                ? null
                : cashPending
                  ? addDays(printedAt, 6)
                  : sale?.shopWarrantyStartDate
                    ? new Date(sale.shopWarrantyStartDate.getTime() + 6 * 86_400_000)
                    : null,
            deliveredNote: c.timeline.find((e) => e.kind === 'DELIVERED')?.note ?? null,
            deliveredAccessories: (row.deliveredAccessories as DeliveredAccessories | null | undefined) ?? null,
            approvedByName: staffDisplayName(approver) || null,
            approvedAt: c.approvedAt ?? null,
            repairTicketNumber: t?.ticketNumber ?? null,
          }
        : null,
    };
  }

  private async loadCompany(branchId: string): Promise<DocCompany> {
    const select = { nameTh: true, address: true, taxId: true, phone: true } as const;
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { company: { select } },
    });
    const company =
      branch?.company ??
      (await this.prisma.companyInfo.findFirst({
        where: { companyCode: 'SHOP', deletedAt: null },
        select,
      }));
    return company ?? { nameTh: 'BESTCHOICE', address: '', taxId: '', phone: null };
  }

  /** อ่านทีละรูป (หน่วยความจำไม่พุ่ง) · อ่านไม่ได้ = null → ช่อง "เปิดรูปไม่ได้" ไม่ทำให้ PDF ล้ม */
  private async loadPhotos(keys: string[]): Promise<(string | null)[]> {
    const out: (string | null)[] = [];
    for (const key of keys.slice(0, PHOTO_ANGLES.length)) {
      const mime = MIME_BY_EXT[key.split('.').pop()?.toLowerCase() ?? ''];
      if (!mime) {
        out.push(null);
        continue;
      }
      try {
        const buf = await readAll(await this.storage.getStream(key));
        out.push(`data:${mime};base64,${buf.toString('base64')}`);
      } catch {
        this.logger.warn('after-sales photo unavailable for PDF');
        out.push(null);
      }
    }
    return out;
  }

  /**
   * Timeline/evidence after a successful render. Unmanaged callers keep main's PRINTED event
   * (5-minute dedupe, best-effort) plus additive best-effort generation audit. Managed actors
   * (employee-access) record only the required atomic GENERATED evidence inside the owned
   * transaction — that path never claims a paper print (epic ruling; no main behaviour exists there).
   */
  private async recordRendered(
    caseId: string,
    kind: GeneratedDocKind,
    note: string,
    actorId: string,
  ) {
    if (currentDomainAccess()) return this.recordGenerated(caseId, kind, actorId);
    await this.recordPrinted(caseId, note, actorId);
    await this.recordGenerated(caseId, kind, actorId);
  }

  private async recordPrinted(caseId: string, note: string, actorId: string) {
    try {
      const recent = await this.prisma.afterSalesEvent.findFirst({
        where: {
          caseId,
          kind: 'PRINTED',
          note,
          actorId,
          createdAt: { gte: new Date(Date.now() - PRINT_DEDUPE_MS) },
        },
        select: { id: true },
      });
      if (recent) return;
      await this.prisma.afterSalesEvent.create({
        data: { caseId, kind: 'PRINTED', note, actorId },
      });
    } catch (err) {
      this.logger.warn(
        `after-sales PRINTED event not recorded for ${caseId}: ${(err as Error).message}`,
      );
    }
  }

  private async recordGenerated(caseId: string, kind: GeneratedDocKind, actorId: string) {
    const entry = {
      userId: actorId,
      action: 'AFTER_SALES_DOCUMENT_GENERATED',
      entity: 'after_sales_case',
      entityId: caseId,
      newValue: { kind, result: 'GENERATED', delivery: 'NOT_OBSERVED', paperPrinted: false },
    };
    const ctx = currentDomainAccess();
    if (ctx) {
      // Required/atomic: a failure aborts the render transaction and prevents delivery.
      await ctx.client.auditLog.create({ data: entry });
      return;
    }
    // Preserve legacy best-effort evidence policy, but never claim paper was printed.
    // AuditService uses its root hash-chain transaction outside the render operation.
    try {
      if (!this.audit) throw new Error('Generation audit unavailable');
      await this.audit.log(entry);
    } catch {
      this.logger.warn('after-sales document generation evidence unavailable');
    }
  }
}
