import { recordShopSaleEvent } from '../staff-notify/shop-sale-event';
import { assertValidContractConsent } from '../pdpa/contract-consent-evidence';
import { accountingPeriodOf, validatePeriodOpen } from '../../utils/period-lock.util';
import { hasCrossBranchAccess } from '../auth/branch-access.util';
import { currentDomainAccess, domainAccessClient, onDomainCommit } from '../employee-access/access-execution-context';
import { assertNamedContractAction, assertNamedSources, namedExecution } from '../promotions/contract-promotion-source';
import { assertContractPromotionTerms, assertNamedSignatures, consumeContractPromotion } from '../promotions/contract-promotion-terms';
import { contractSignatureRequirements } from '../../utils/validation.util';
import { cashDownPayment } from '../trade-in/services/trade-in-credit.service';
import { Injectable, Logger, Optional, NotFoundException, BadRequestException, ConflictException, ForbiddenException, InternalServerErrorException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { formatDateShort } from '../../utils/thai-date.util';
import { PrismaService } from '../../prisma/prisma.service';
import { findFinanceLineRecipient } from '../line-oa/services/otp-verified-customer';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationCategory } from '../notifications/notification-category.enum';
import {
  checkAgeEligibility,
  checkRequiredContractFields,
  checkRequiredDocuments,
  checkRequiredSignatures,
} from '../../utils/validation.util';
import { generateSaleNumber } from '../../utils/sequence.util';
import { buildInstallmentScheduleRows } from '../../utils/installment-schedule.util';
import { JournalAutoService } from '../journal/journal-auto.service';
import { ContractActivation1ATemplate } from '../journal/cpa-templates/contract-activation-1a.template';
import { ShopInventoryTransferTemplate } from '../journal/cpa-templates/shop-inventory-transfer.template';
import { resolveStoreCommission } from '../../utils/store-commission.util';
import { normalizeBundleIds, sellContractBundles } from './services/contract-bundle.util';
import { findPaidBookingLock } from '../bookings/booking-lock.util';
import { ensureContractCommission } from './services/contract-commission.util';
import { loadInstallmentConfig } from '../../utils/config.util';
import { ShopDownPaymentTemplate } from '../journal/cpa-templates/shop-down-payment.template';
import { ShopAccountResolver } from '../journal/shop-account-resolver.service';
import { InstallmentInputVatTemplate } from '../journal/cpa-templates/installment-input-vat.template';
import { claimInputVatOnActivation } from '../journal/input-vat/installment-input-vat.claim';
import { ProductsService } from '../products/products.service';
import { closeRepossessionOnSale } from '../repossessions/repossession-resale.util';
import { ModuleRef } from '@nestjs/core';
import { SaleCompletedNotifier } from '../staff-notify/sale-completed-notifier.service';
import { StaffNotifyService } from '../staff-notify/staff-notify.service';
import { PaymentsService } from '../payments/payments.service';
import { applyExchangeCreditAfterActivation, type CreditApplier } from './services/exchange-credit-autoapply';
import { ContractExchangeService } from '../contract-exchange/contract-exchange.service';
import { TestModeService } from '../test-mode/test-mode.service';
import { Decimal } from '@prisma/client/runtime/library';
import * as crypto from 'crypto';
import { CreditHistoryActor, visibleContractCredit } from '../credit-check/services/room-credit-access';
import { assertContractCreditApproval } from '../credit-check/services/credit-approval';
import { lockCreditCustomer } from '../credit-check/services/room-credit-history';
import { JourneyEntryWriter } from '../customer-journey/journey-entry-writer.service';
import { journeyDedupeKey } from '../customer-journey/journey-data-schemas';
import { exchangeActor } from '../employee-access/access-exchange-source.service';
import { AccessContractPreparationActions } from '../employee-access/access-contract-preparation-actions';
import { currentPreparationSource } from '../employee-access/access-contract-preparation-source';
import { assertBlacklistGate } from './services/contract-blacklist-gate';
import { assertCustomerContractPolicy } from './services/contract-create-policy';
import { CustomerBlacklistService } from '../customers/customer-blacklist.service';
import { AuditService } from '../audit/audit.service';
import type { CustomerBlacklistResult } from '@installment/shared';

@Injectable()
export class ContractWorkflowService {
  private readonly logger = new Logger(ContractWorkflowService.name);
  constructor(
    private basePrisma: PrismaService,
    private notificationsService: NotificationsService,
    private journalAutoService: JournalAutoService,
    private contractActivation1ATemplate: ContractActivation1ATemplate,
    private productsService: ProductsService,
    private contractExchangeService: ContractExchangeService,
    private shopInventoryTransferTemplate: ShopInventoryTransferTemplate,
    private shopDownPaymentTemplate: ShopDownPaymentTemplate,
    private shopAccountResolver: ShopAccountResolver,
    private installmentInputVatTemplate: InstallmentInputVatTemplate,
    private blacklist: CustomerBlacklistService, // ก้อน 5 C3 — บังคับ: ContractsModule import CustomerBlacklistModule
    @Optional() private testMode?: TestModeService,
    // การเดินทางของลูกค้า (CONTRACT_REVIEWED) — @Optional: เทสเดิมประกอบ service ด้วย 9-10 อาร์กิวเมนต์
    // ContractsModule import CustomerJourneyModule อยู่แล้ว (ContractsController ฉีดแบบบังคับ ถ้าลืม import แอปจะบูตไม่ขึ้น)
    @Optional() private journeyEntries?: JourneyEntryWriter,
    // Optional only for existing unmigrated/manual constructors; managed submit requires it.
    @Optional() private preparation?: AccessContractPreparationActions,
    // 15ข — ใช้เครดิตที่ย้ายมาจากการเปลี่ยนเครื่องชำระงวดทันทีหลังเปิดใช้: PaymentsService อยู่ใน PaymentsModule ซึ่ง import
    // ContractsModule (forwardRef) อยู่แล้ว — ให้ ContractsModule import กลับทำให้ LineOa → Contracts → Payments → LineOa/Mdm
    // ปิดวงที่ระดับไฟล์ (บูตไม่ขึ้น: "module at index … is undefined") ⇒ ดึงผ่าน ModuleRef ตอนใช้ (strict:false) แทนการ import
    // โมดูล · @Optional: spec เดิม `new` service ด้วย 9–11 อาร์กิวเมนต์ — ไม่มี = เครดิตค้าง + Sentry (NO_PAYMENTS_SERVICE)
    @Optional() private moduleRef?: ModuleRef,
    // ก้อน 5 C3 — audit การปลด SOFT ตอนเปิดใช้ (AuditModule เป็น @Global · @Optional เพื่อ spec/e2e ที่ `new` service)
    @Optional() private audit?: AuditService,
  ) {}

  private get prisma() { return domainAccessClient(this.basePrisma); }

  private async transitionContract(id: string, action: 'prepare' | 'contracts.approve' | 'contracts.activate', userId?: string) {
    if (action !== 'contracts.activate') {
      const execution = await exchangeActor(this.basePrisma, userId);
      if (execution) namedExecution(userId);
      if (execution && action === 'prepare') {
        if (!this.preparation)
          throw new InternalServerErrorException('ไม่พบตัวตรวจแหล่งข้อมูลคำขอสัญญา');
        const source = await currentPreparationSource(id, ['contracts.update']);
        await this.preparation.assertCurrentSources(source);
      }
    }
    if (action === 'contracts.activate' && currentDomainAccess()) {
      namedExecution(userId);
      await assertNamedContractAction(id, 'contracts.activate');
      if (!this.preparation)
        throw new InternalServerErrorException('ไม่พบตัวตรวจแหล่งข้อมูลคำขอสัญญา');
      const source = await this.prisma.contract.findUniqueOrThrow({ where: { id } });
      const sale = await this.prisma.sale.findFirst({ where: { contractId: id, deletedAt: null }, select: { bundleProductIds: true } });
      await this.preparation.assertRelatedSources(source, sale?.bundleProductIds ?? []);
      await this.prisma.$queryRaw`SELECT id FROM payments WHERE contract_id=${id} ORDER BY id FOR SHARE`;
      await this.prisma.$queryRaw`SELECT p.id FROM pdpa_consents p JOIN contracts c ON c.pdpa_consent_id=p.id WHERE c.id=${id} FOR SHARE OF p`;
    }
    if (currentDomainAccess()) await this.prisma.$queryRaw`SELECT id FROM contracts WHERE id = ${id} FOR UPDATE`;
    if (currentDomainAccess()) {
      await this.prisma.$queryRaw`SELECT id FROM signatures WHERE contract_id = ${id} ORDER BY id FOR SHARE`;
      await this.prisma.$queryRaw`SELECT id FROM contract_documents WHERE contract_id = ${id} ORDER BY id FOR SHARE`;
      if (action !== 'contracts.activate') {
        // These are internal validation/hash dependencies, not extra detail read grants.
        await this.prisma.$queryRaw`SELECT cu.id FROM customers cu JOIN contracts c ON c.customer_id=cu.id WHERE c.id=${id} FOR SHARE OF cu`;
        if (action === 'prepare') {
          await this.prisma.$queryRaw`SELECT id FROM credit_checks WHERE contract_id=${id} ORDER BY id FOR SHARE`;
          await this.prisma.$queryRaw`SELECT p.id FROM pdpa_consents p JOIN contracts c ON c.pdpa_consent_id=p.id WHERE c.id=${id} FOR SHARE OF p`;
        }
      }
    }
    const contract = await this.findOne(id);
    if (currentDomainAccess() && (action === 'prepare' || action === 'contracts.activate'))
      await assertValidContractConsent(this.prisma, contract);
    if (currentDomainAccess() && !contract.promotionFingerprint) {
      if (action === 'contracts.approve') await assertNamedContractAction(id, action);
    }
    if (contract.promotionFingerprint) {
      namedExecution(userId);
      if (action !== 'prepare') {
        await assertNamedContractAction(id, action);
        await assertNamedSources(contract);
      }
      await assertContractPromotionTerms(contract);
      assertNamedSignatures(contract);
      if (action === 'contracts.activate' && (contract.exchangedFromContractId || await this.prisma.sale.count({ where: { contractId: id } }))) {
        throw new BadRequestException('โปรโมชันต้องเปิดสัญญาขายใหม่เท่านั้น');
      }
    }
    return contract;
  }

  /**
   * T5-C20: compute the integrity hash for a contract.
   *
   * Covers the core money + identity fields AND the "weak" supporting
   * evidence — notes (free text that salespeople occasionally edit post-hoc),
   * customer.nationalId (a later change points to identity substitution),
   * signatures (id/signerType/signedAt/staffUserId — a re-sign would shift
   * timestamps) and contract documents (id + fileHash — a swapped PDF would
   * keep the id but flip the fileHash).
   *
   * Signatures and documents are sorted by id so insertion order can't
   * silently change the hash.
   *
   * We intentionally DO NOT include signatureImage/signatureSvg in the hash —
   * those are base64/SVG blobs; downstream code sometimes re-serializes them
   * (PNG optimization, etc.) without changing their legal effect. The
   * Signature row's id + signedAt + staffUserId is the authoritative
   * "this signature happened" fingerprint.
   */
  private computeContractHash(contract: {
    promotionFingerprint?: string | null;
    tradeInCreditSnapshot?: Prisma.JsonValue;
    contractNumber: string;
    customerId: string;
    productId: string;
    sellingPrice: Prisma.Decimal | number | string;
    downPayment: Prisma.Decimal | number | string;
    totalMonths: number;
    monthlyPayment: Prisma.Decimal | number | string;
    notes?: string | null;
    customer?: { nationalId?: string | null } | null;
    signatures?: Array<{
      id?: string;
      signerType?: string;
      signedAt?: Date | string;
      staffUserId?: string | null;
    }> | null;
    contractDocuments?: Array<{
      id?: string;
      fileHash?: string | null;
    }> | null;
  }): string {
    // Defensive sort — older fixtures may not carry an id. Fallback to
    // signerType/signedAt so the ordering is still deterministic.
    const sigKey = (s: { id?: string; signerType?: string; signedAt?: Date | string }) =>
      s.id ?? `${s.signerType ?? ''}|${s.signedAt ?? ''}`;
    const signatures = (contract.signatures ?? [])
      .slice()
      .sort((a, b) => sigKey(a).localeCompare(sigKey(b)))
      .map((s) => ({
        id: s.id ?? null,
        signerType: s.signerType,
        signedAt:
          s.signedAt instanceof Date
            ? s.signedAt.toISOString()
            : s.signedAt != null
              ? String(s.signedAt)
              : null,
        staffUserId: s.staffUserId ?? null,
      }));

    const docKey = (d: { id?: string; fileHash?: string | null }) =>
      d.id ?? d.fileHash ?? '';
    const documents = (contract.contractDocuments ?? [])
      .slice()
      .sort((a, b) => docKey(a).localeCompare(docKey(b)))
      .map((d) => ({ id: d.id ?? null, fileHash: d.fileHash ?? null }));

    // Decimal/number/string → string so we don't depend on JSON's numeric
    // formatting (1.00 vs 1 would otherwise hash differently).
    const asStr = (v: Prisma.Decimal | number | string) =>
      typeof v === 'string' ? v : v.toString();

    const payload = JSON.stringify({
      ...(contract.promotionFingerprint ? { promotionFingerprint: contract.promotionFingerprint } : {}),
      contractNumber: contract.contractNumber,
      customerId: contract.customerId,
      productId: contract.productId,
      sellingPrice: asStr(contract.sellingPrice),
      downPayment: asStr(contract.downPayment),
      totalMonths: contract.totalMonths,
      monthlyPayment: asStr(contract.monthlyPayment),
      notes: contract.notes ?? null,
      customerNationalId: contract.customer?.nationalId ?? null,
      signatures,
      documents,
      ...(contract.tradeInCreditSnapshot ? { tradeInCreditSnapshot: contract.tradeInCreditSnapshot } : {}),
    });
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  /**
   * T5-C20: re-validate the stored contractHash against the current state.
   * Throws BadRequestException (Thai message) on mismatch. Called at every
   * post-submit state transition (APPROVED, ACTIVE) so silent edits to
   * notes / docs / signatures are caught before money moves.
   */
  private verifyContractHash(
    contract: Parameters<ContractWorkflowService['computeContractHash']>[0] & {
      contractHash?: string | null;
    },
    transition: string,
  ): void {
    if (!contract.contractHash) {
      if (contract.promotionFingerprint) throw new BadRequestException('สัญญาโปรโมชันต้องมีหลักฐานตรวจสอบ');
      return; // legacy contracts without hash — skip
    }
    const current = this.computeContractHash(contract);
    if (current !== contract.contractHash) {
      this.logger.warn(
        `Contract hash mismatch on ${transition} — expected=${contract.contractHash} actual=${current}`,
      );
      throw new BadRequestException(
        'ข้อมูลสัญญาถูกแก้ไขหลังส่งตรวจสอบ — contractHash ไม่ตรงกัน กรุณาส่งตรวจใหม่',
      );
    }
  }

  // === WORKFLOW: ส่งตรวจสอบ (ตรวจ Validation ทั้งหมดก่อนส่ง) ===
  async submitForReview(id: string, userId: string, userRole = 'SALES') {
    const contract = await this.transitionContract(id, 'prepare', userId);

    if (contract.workflowStatus !== 'CREATING' && contract.workflowStatus !== 'REJECTED') {
      throw new BadRequestException('สัญญาต้องอยู่ในสถานะ กำลังสร้าง หรือ ปฏิเสธ เท่านั้น');
    }

    // Only the current persisted salesperson can submit; owner cannot substitute.
    if (contract.salespersonId !== userId) {
      throw new ForbiddenException('เฉพาะพนักงานที่สร้างสัญญาเท่านั้นที่สามารถส่งตรวจสอบ');
    }

    // Enforce mandatory steps before submit
    const isDev = process.env.NODE_ENV !== 'production';
    // Bypass the credit gate in dev OR when the OWNER test-mode toggle is on.
    // Fail-safe: if TestModeService isn't wired in or the read throws, the read
    // returns false so the production gate stays active.
    const testModeOn = this.testMode ? await this.testMode.isEnabled() : false;
    const creditGateBypass = isDev || testModeOn;

    // Step 1: Credit check must be approved
    if (!contract.creditCheck || contract.creditCheck.status !== 'APPROVED') {
      if (creditGateBypass) {
        this.logger.warn(`[DEV] Skipping credit check requirement for contract ${id}`);
      } else {
        throw new BadRequestException('ต้องผ่านการตรวจเครดิตก่อนส่งตรวจสอบ (ขั้นตอนที่ 1)');
      }
    }

    // Step 2: Required fields validation
    const customer = contract.customer;
    const product = contract.product;
    const missingFields = checkRequiredContractFields({
      customerName: customer?.name,
      customerNationalId: customer?.nationalId,
      customerPhone: customer?.phone,
      customerAddressIdCard: customer?.addressIdCard,
      customerAddressCurrent: customer?.addressCurrent,
      references: customer?.references as Prisma.JsonArray,
      productName: product?.name,
      productImei: product?.imeiSerial,
      sellingPrice: Number(contract.sellingPrice),
      downPayment: Number(contract.downPayment),
      totalMonths: contract.totalMonths,
      monthlyPayment: Number(contract.monthlyPayment),
    });
    if (missingFields.length > 0) {
      if (isDev) {
        this.logger.warn(`[DEV] Skipping required fields check: ${missingFields.join(', ')}`);
      } else {
        throw new BadRequestException(`ข้อมูลสัญญาไม่ครบ: ${missingFields.join(', ')} (ขั้นตอนที่ 2)`);
      }
    }

    // Step 3: PDPA consent
    if (!contract.pdpaConsentId) {
      if (isDev) {
        this.logger.warn(`[DEV] Skipping PDPA consent requirement for contract ${id}`);
      } else {
        throw new BadRequestException('ต้องได้รับความยินยอม PDPA จากลูกค้าก่อน (ขั้นตอนที่ 3)');
      }
    }

    // Step 5: Signatures (at minimum customer + company)
    const customerSigned = contract.signatures?.some((s: { signerType: string }) =>
      s.signerType === 'CUSTOMER'
    );
    const companySigned = contract.signatures?.some((s: { signerType: string }) =>
      s.signerType === 'COMPANY' || s.signerType === 'STAFF'
    );
    if (!customerSigned || !companySigned) {
      throw new BadRequestException('ต้องลงนามครบทั้งลูกค้าและผู้ขายก่อนส่งตรวจสอบ (ขั้นตอนที่ 5)');
    }

    // T5-C20: extended integrity hash — covers notes, customer nationalId,
    // signatures (id+type+timestamp+staff), and document fileHashes in
    // addition to the core money fields.
    const contractHash = this.computeContractHash(contract);

    await this.prisma.contract.update({
      where: { id, ...(currentDomainAccess() ? { status: 'DRAFT', workflowStatus: contract.workflowStatus, salespersonId: userId } : {}) },
      data: {
        workflowStatus: 'PENDING_REVIEW',
        contractHash,
        // Set legal clause flags
        hasOwnershipClause: true,
        hasRepossessionClause: true,
        hasEarlyPayoffClause: true,
        hasNoTransferClause: true,
        hasAcknowledgement: true,
      },
    });
    await this.recordDecisionAudit(contract, 'PENDING_REVIEW');

    return this.findOne(id, { id: userId, role: userRole });
  }

  // === WORKFLOW: อนุมัติสัญญา (ตรวจเอกสารครบก่อนอนุมัติ) ===
  async approveContract(id: string, userId: string, userRole: string, reviewNotes?: string) {
    const contract = await this.transitionContract(id, 'contracts.approve', userId);

    if (contract.workflowStatus !== 'PENDING_REVIEW') {
      throw new BadRequestException('สัญญาต้องอยู่ในสถานะ รอตรวจสอบ');
    }

    // T5-C20: verify extended hash — detects post-submit edits to notes,
    // customer nationalId, signatures or document contents as well as the
    // core money fields.
    this.verifyContractHash(contract, 'APPROVED');

    // Prevent self-approval: salesperson cannot approve their own contract
    // The preexisting protected-owner exception uses current authority for managed work.
    if (contract.salespersonId === userId && !(currentDomainAccess()?.snapshot.isOwner ?? (userRole === 'OWNER'))) {
      throw new ForbiddenException('ไม่สามารถอนุมัติสัญญาที่ตัวเองสร้างได้');
    }

    if ((currentDomainAccess() || contract.promotionFingerprint) && contract.salespersonId === userId) {
      const reason = reviewNotes?.trim();
      if (!reason || reason.length > 2000)
        throw new BadRequestException('เจ้าของอนุมัติสัญญาตัวเองต้องระบุเหตุผลไม่เกิน 2000 ตัวอักษร');
      await this.prisma.auditLog.create({
        data: {
          userId,
          action: contract.promotionFingerprint ? 'CONTRACT_PROMOTION_OWNER_SELF_APPROVED' : 'CONTRACT_OWNER_SELF_APPROVED',
          entity: 'contract',
          entityId: id,
          newValue: {
            makerId: contract.salespersonId,
            checkerId: userId,
            reason,
            ...(contract.promotionFingerprint ? { fingerprint: contract.promotionFingerprint } : {}),
          },
        },
      });
    }

    // Check age for guardian requirement
    let requiresGuardian = false;
    if (contract.customer?.birthDate) {
      const ageCheck = checkAgeEligibility(new Date(contract.customer.birthDate));
      requiresGuardian = ageCheck.requiresGuardian;
    }

    // Step 7: Manager ตรวจสอบเอกสารครบ
    const docCheck = checkRequiredDocuments(
      contract.contractDocuments || [],
      requiresGuardian,
    );
    if (!docCheck.complete) {
      const missing = docCheck.checklist
        .filter((c) => !c.present)
        .map((c) => c.label);
      throw new BadRequestException(`เอกสารไม่ครบ ไม่สามารถอนุมัติได้: ${missing.join(', ')}`);
    }

    // Check signatures completeness
    const sigCheck = checkRequiredSignatures(
      contract.signatures || [],
      requiresGuardian,
    );
    if (!sigCheck.complete) {
      const missing = sigCheck.checklist
        .filter((c) => !c.signed)
        .map((c) => c.label);
      throw new BadRequestException(`ลายเซ็นไม่ครบ ไม่สามารถอนุมัติได้: ${missing.join(', ')}`);
    }

    const reviewedAt = new Date();
    await this.prisma.contract.update({
      where: { id, ...(currentDomainAccess() ? { workflowStatus: 'PENDING_REVIEW', salespersonId: contract.salespersonId } : {}) },
      data: {
        workflowStatus: 'APPROVED',
        reviewedById: userId,
        reviewedAt,
        reviewNotes,
      },
    });
    await this.recordDecisionAudit(contract, 'APPROVED');
    await this.recordReviewRound(contract, 'APPROVED', userId, reviewedAt);

    return this.findOne(id);
  }

  // === WORKFLOW: ปฏิเสธสัญญา ===
  async rejectContract(id: string, userId: string, userRole: string, reviewNotes: string) {
    const contract = await this.transitionContract(id, 'contracts.approve', userId);

    if (contract.workflowStatus !== 'PENDING_REVIEW') {
      throw new BadRequestException('สัญญาต้องอยู่ในสถานะ รอตรวจสอบ');
    }

    // Preserve the existing protected-owner self-rejection exception.
    if (contract.salespersonId === userId && !(currentDomainAccess()?.snapshot.isOwner ?? (userRole === 'OWNER'))) {
      throw new ForbiddenException('ไม่สามารถปฏิเสธสัญญาที่ตัวเองสร้างได้');
    }
    if (!reviewNotes?.trim()) throw new BadRequestException('ต้องระบุเหตุผลปฏิเสธสัญญา');

    const reviewedAt = new Date();
    await this.prisma.contract.update({
      where: { id, ...(currentDomainAccess() ? { workflowStatus: 'PENDING_REVIEW', salespersonId: contract.salespersonId } : {}) },
      data: {
        workflowStatus: 'REJECTED',
        reviewedById: userId,
        reviewedAt,
        reviewNotes,
      },
    });
    await this.recordDecisionAudit(contract, 'REJECTED');
    await this.recordReviewRound(contract, 'REJECTED', userId, reviewedAt);

    return this.findOne(id);
  }

  /** Managed transitions require durable proof in their actual owned transaction.
   * No raw review notes, customer identity, signature or storage metadata. */
  private async recordDecisionAudit(
    contract: { id: string; salespersonId: string },
    workflowStatus: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED',
  ): Promise<void> {
    const ctx = currentDomainAccess();
    if (!ctx) return; // Explicit unmigrated compatibility; named execution is already strict.
    await ctx.client.auditLog.create({
      data: {
        userId: ctx.snapshot.userId,
        action: workflowStatus === 'PENDING_REVIEW' ? 'CONTRACT_SUBMITTED_FOR_REVIEW'
          : workflowStatus === 'APPROVED' ? 'CONTRACT_REVIEW_APPROVED' : 'CONTRACT_REVIEW_REJECTED',
        entity: 'contract',
        entityId: contract.id,
        newValue: {
          makerId: contract.salespersonId,
          checkerId: workflowStatus === 'PENDING_REVIEW' ? null : ctx.snapshot.userId,
          workflowStatus,
        },
      },
    });
  }

  /**
   * การเดินทางของลูกค้า — contracts.reviewedAt/workflowStatus ถูกเขียนทับทุกรอบ เหลือแค่รอบล่าสุด
   * ⇒ เก็บทุกรอบเป็น entry หลัง update สำเร็จ (update เดี่ยว = commit แล้ว) · dedupeKey ผูกเวลาของรอบ
   * ไม่คัดลอก reviewNotes: ข้อความอิสระอาจมีเบอร์/ที่อยู่ และคอลัมน์ data ถูก grant ให้ MCP
   * recordAfterCommit ไม่โยน error ⇒ การอนุมัติ/ตีกลับไม่มีทางล้มเพราะบันทึกนี้
   */
  private async recordReviewRound(
    contract: { id: string; customerId: string; contractNumber: string },
    decision: 'APPROVED' | 'REJECTED',
    userId: string,
    reviewedAt: Date,
  ): Promise<void> {
    if (!this.journeyEntries) return;
    const record = async () => { await this.journeyEntries!.recordAfterCommit({
      customerId: contract.customerId,
      kind: 'CONTRACT_REVIEWED',
      occurredAt: reviewedAt,
      actorType: 'STAFF',
      actorUserId: userId,
      refType: 'contract',
      refId: contract.id,
      data: { decision, contractNumber: contract.contractNumber },
      dedupeKey: journeyDedupeKey('CONTRACT_REVIEWED', contract.id, reviewedAt.toISOString()),
    }); };
    if (currentDomainAccess()) onDomainCommit(record); else await record();
  }

  /** Verifies the current legacy actor and returns its persisted role (not the caller-supplied one). */
  private async legacyActivationActor(id: string, actorId: string | undefined, tx: Prisma.TransactionClient = this.prisma, lock = false): Promise<string> {
    if (!actorId) throw new ForbiddenException('ต้องระบุผู้ดำเนินการเปิดสัญญา');
    if (lock) await tx.$queryRaw`SELECT id FROM users WHERE id=${actorId} FOR SHARE`;
    const actor = await tx.user.findUnique({ where: { id: actorId }, select: {
      id: true, role: true, branchId: true, accessManaged: true, isActive: true, deletedAt: true, isSystemUser: true,
    } });
    if (!actor || actor.accessManaged || !actor.isActive || actor.deletedAt || actor.isSystemUser ||
      !['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER'].includes(actor.role))
      throw new ForbiddenException('ต้องตรวจสิทธิ์ผู้ดำเนินการปัจจุบันก่อนเปิดสัญญา');
    const contract = await tx.contract.findUnique({ where: { id }, select: { branchId: true, deletedAt: true } });
    if (!contract || contract.deletedAt || (!hasCrossBranchAccess(actor) && (!actor.branchId || actor.branchId !== contract.branchId)))
      throw new ForbiddenException('ไม่มีสิทธิ์เปิดสัญญานี้');
    return actor.role;
  }

  async activate(id: string, actorId?: string, options?: { actorRole?: string; blacklistOverrideReason?: string | null }) {
    const execution = await exchangeActor(this.basePrisma, actorId);
    let legacyActorRole: string | undefined;
    if (execution) {
      namedExecution(actorId);
      if (execution.scope.company !== 'FINANCE' || execution.scope.permission !== 'contracts.activate')
        throw new ForbiddenException('ต้องเปิดสัญญาในงานการเงินด้วยสิทธิ์เปิดสัญญา');
    } else legacyActorRole = await this.legacyActivationActor(id, actorId);
    const contract = await this.transitionContract(id, 'contracts.activate', actorId);

    // Must be APPROVED workflow and DRAFT status
    if (contract.workflowStatus !== 'APPROVED') {
      throw new BadRequestException('สัญญาต้องได้รับการอนุมัติก่อนเปิดใช้งาน');
    }
    if (contract.status !== 'DRAFT') {
      throw new BadRequestException('สัญญาต้องอยู่ในสถานะ DRAFT');
    }

    // Verify PDPA consent exists (compliance: พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562)
    if (!contract.pdpaConsentId) {
      throw new BadRequestException('ต้องได้รับความยินยอม PDPA ก่อนเปิดใช้งานสัญญา');
    }

    // ก้อน 5 C3 — ด่าน blacklist ณ จุดที่สัญญาเริ่มมีผลจริง (ร่าง 2 ใบเปิดใช้ทั้งคู่ไม่ได้ · ติด tag/ถูกบอกเลิกหลังสร้างร่างก็ไม่ผ่าน)
    // สัญญาเปลี่ยนเครื่องข้าม — สัญญาเดิมของลูกค้าคนเดิมยัง ACTIVE โดยชอบ · SOFT ผ่านเฉพาะเมื่อร่างถูกปลดไว้ตอนสร้าง (blacklistOverriddenAt)
    // activate(id) ไม่มี actor จึงไม่มีทางปลดที่นี่ — ข้อความชี้ให้ลบร่างแล้วสร้างใหม่ (spec รอบ 3)
    const isExchangeContract = !!contract.exchangedFromContractId;
    // สัญญาทดแทนจากเปลี่ยนเครื่องตำหนิ 7 วัน (defect-exchange — parentContractId ชี้สัญญาที่ DEFECT_EXCHANGED) = ต่อเนื่องจาก
    // สัญญาเดิมของลูกค้าคนเดิม ข้ามด่านเช่นเดียวกับเปลี่ยนเครื่อง (review C1 — ไม่งั้นเงินลูกค้าค้างใน 21-1106 ไม่มีทางไปต่อ)
    const parentContractId = (contract as { parentContractId?: string | null }).parentContractId ?? null;
    const parent = parentContractId
      ? await this.prisma.contract.findUnique({ where: { id: parentContractId }, select: { status: true } }) : null;
    const skipBlacklistGate = isExchangeContract || parent?.status === 'DEFECT_EXCHANGED';
    let blacklistResult: CustomerBlacklistResult | null = null;
    let blacklistOverrideReason: string | null = null;
    if (!skipBlacklistGate) {
      blacklistResult = await this.blacklist.evaluate(contract.customerId);
      // OWNER/BM ปลด SOFT ได้ที่จุดนี้ด้วยเหตุผล (ร่างที่อนุมัติ/ลงนามแล้วลบไม่ได้ — review I1) · บทบาทอื่น = 409 ให้คนที่ปลดได้เปิดใช้
      // Managed execution never translates a legacy role name into the SOFT override (positions replace
      // roles): only the protected owner account overrides until a scoped exception exists. Legacy
      // actors use the persisted role verified above; the caller-supplied role is only a fallback.
      const blacklistActorRole = execution ? (execution.snapshot.isOwner ? 'OWNER' : 'MANAGED')
        : legacyActorRole ?? options?.actorRole ?? 'SYSTEM';
      blacklistOverrideReason = assertBlacklistGate({ result: blacklistResult, actorRole: blacklistActorRole, stage: 'ACTIVATE',
        persistedOverride: !!(contract as { blacklistOverriddenAt?: Date | null }).blacklistOverriddenAt,
        overrideReason: options?.blacklistOverrideReason });
    }

    // T5-C20: re-verify integrity hash before activation. Approval already
    // checked it, but documents/signatures can still drift between approve
    // and activate — activate is where money/ownership moves so a second
    // check is cheap insurance.
    this.verifyContractHash(contract, 'ACTIVE');

    const signatureRequirements = contractSignatureRequirements(contract);
    const missingSigners = signatureRequirements.checklist.filter(row => !row.signed);
    if (missingSigners.some(row => ['CUSTOMER', 'COMPANY'].includes(row.type))) {
      throw new BadRequestException('ต้องลงนามครบทั้งผู้ซื้อและผู้ขายก่อนเปิดใช้งานสัญญา');
    }
    if (missingSigners.some(row => ['WITNESS_1', 'WITNESS_2'].includes(row.type))) {
      throw new BadRequestException('ต้องมีพยานลงนามครบ 2 คนก่อนเปิดใช้งานสัญญา');
    }
    if (missingSigners.length) throw new BadRequestException('ลูกค้าอายุต่ำกว่า 20 ปี ต้องมีผู้ปกครองลงนาม');

    // Verify product is still reserved for this contract.
    // Phase 5 Task 2: `deletedAt: null` เป็นส่วนหนึ่งของด่าน — สถานะสินค้ากับการถูกลบเป็นคนละ
    // มิติกัน เครื่องที่ถูก soft-delete ยังค้างสถานะ RESERVED/IN_STOCK ได้ (ลบไม่ได้ล้างสถานะ)
    // ⇒ `findUnique({ id })` เดิมปล่อยให้เปิดสัญญาบนเครื่องที่หลุด partial unique index
    // `products_imei_serial_active_unique` ไปแล้ว = รับ IMEI เดิมเข้าสต็อกซ้ำแล้วขายซ้ำได้
    const product = await this.prisma.product.findFirst({
      where: { id: contract.productId, deletedAt: null },
    });
    if (!product || (product.status !== 'RESERVED' && product.status !== 'IN_STOCK')) {
      throw new BadRequestException('สินค้าไม่พร้อมสำหรับเปิดสัญญา (อาจถูกขายหรือลบไปแล้ว)');
    }
    // #1679: ตัดจบเร็วก่อน resolve บริษัท/เปิด tx — ด่านจริงคือตัวใน tx ด้านล่าง
    await this.assertReservedHeldByThisDraft(this.prisma, contract, product.status);

    // F-3-027 part 2/3: HP receivable + interest income are FINANCE-side accounts.
    // Resolve FINANCE companyId BEFORE the transaction so it can be passed
    // explicitly to the activation JE (instead of relying on the non-deterministic
    // resolveCompanyId fallback). Also reused below for product ownership transfer.
    const financeCompany = await this.prisma.companyInfo.findFirst({
      where: { companyCode: 'FINANCE', deletedAt: null },
      select: { id: true },
    });
    if (!financeCompany) {
      throw new InternalServerErrorException('FINANCE company not configured');
    }
    // Phase A.1b: contract activation now posts paired SHOP+FINANCE entries.
    // SHOP company is also required (Dr Cash + Dr Due-from-FINANCE / Cr Revenue + COGS).
    const shopCompany = await this.prisma.companyInfo.findFirst({
      where: { companyCode: 'SHOP', deletedAt: null },
      select: { id: true },
    });
    if (!shopCompany) {
      throw new InternalServerErrorException('SHOP company not configured');
    }

    // SP2 sign-then-activate branch: if this contract was born from an
    // exchange request (exchangedFromContractId non-null), the activation
    // path swaps the normal ContractActivation1A JE + Sale-record creation
    // for the exchange-specific JE chain (A.1-A.4) + old-side flips. The
    // new contract still becomes ACTIVE and the new product still flips to
    // SOLD_INSTALLMENT + FINANCE ownership — that part is identical.
    //
    // Capture as a plain bool so the closure inside $transaction reads it
    // without re-deriving from the contract object. (ประกาศไว้ข้างบนตั้งแต่ด่าน blacklist — ก้อน 5 C3)
    const activationReceipt = execution && isExchangeContract
      ? await this.contractExchangeService.prepareActivation(id, execution.client)
      : undefined;

    await this.prisma.$transaction(async (tx) => {
      if (!execution) await this.legacyActivationActor(id, actorId, tx, true);
      const postedAt = new Date();
      const bookIds = [financeCompany.id, shopCompany.id].sort();
      const { year, month } = accountingPeriodOf(postedAt); // the rows validatePeriodOpen reads (Bangkok calendar)
      await tx.$queryRaw`SELECT id FROM accounting_periods WHERE company_id=ANY(${bookIds}::text[]) AND year=${year} AND month=${month} ORDER BY id FOR SHARE`;
      await tx.$queryRaw`SELECT id FROM system_config WHERE key='period_grace_days' FOR SHARE`;
      for (const companyId of bookIds) await validatePeriodOpen(tx, postedAt, companyId);
      // Re-check product status inside transaction to prevent race condition
      await lockCreditCustomer(tx, contract.customerId);
      const current = await tx.contract.findUnique({ where: { id, deletedAt: null },
        include: { payments: { where: { deletedAt: null }, orderBy: { installmentNo: 'asc' } } } });
      if (!current || current.status !== 'DRAFT' || current.workflowStatus !== 'APPROVED') {
        throw new BadRequestException('สัญญาเปลี่ยนสถานะแล้ว กรุณาโหลดข้อมูลใหม่');
      }
      try { await assertContractCreditApproval(tx, { customerId: current.customerId, contractId: id,
        paymentDueDay: current.paymentDueDay,
        monthlyAmounts: current.payments.map(payment => Number(payment.amountDue)),
        firstPaymentDue: current.payments[0]?.dueDate });
      } catch (error) {
        if (execution && (error instanceof BadRequestException || error instanceof ConflictException))
          throw new BadRequestException('ผลอนุมัติยอดผ่อนไม่ตรงกับข้อมูลปัจจุบัน');
        throw error;
      }
      // ก้อน 5 C3 — ตาข่าย 1 คน 1 เครื่อง ใน tx: ร่างสองใบเปิดใช้พร้อมกัน ล็อกแถวลูกค้าทำให้ใบหลังเห็น ACTIVE ของใบแรก
      // (managed execution: same domain tx, no Contract details in the error)
      if (!skipBlacklistGate) await assertCustomerContractPolicy(tx, current.customerId);
      // (เงื่อนไข `deletedAt: null` ต้องเหมือนด่านนอก tx เป๊ะ — ไม่งั้นการลบที่แทรกเข้ามา
      // ระหว่างสองด่านจะหลุดผ่านด่านใน tx ซึ่งเป็นตาข่ายสุดท้ายก่อนเงิน/กรรมสิทธิ์ขยับ)
      const prod = await tx.product.findFirst({
        where: { id: contract.productId, deletedAt: null },
      });
      if (!prod || (prod.status !== 'RESERVED' && prod.status !== 'IN_STOCK')) {
        throw new BadRequestException('สินค้าไม่พร้อมสำหรับเปิดสัญญา (อาจถูกขายหรือลบไปแล้ว)');
      }
      // #1679: ตาข่ายสุดท้าย — สถานะที่อ่านใน tx อาจต่างจากนอก tx (ใบจองเพิ่งล็อกเครื่องคั่นกลาง)
      await this.assertReservedHeldByThisDraft(tx, contract, prod.status);
      // #1679 รอบแก้ 1: ตัดเครื่องเป็น SOLD_INSTALLMENT แบบ CAS บนสถานะที่เพิ่งอ่าน — tx นี้เป็น READ COMMITTED
      // ⇒ ใบจองรับมัดจำ (CAS IN_STOCK→RESERVED) commit คั่นระหว่างอ่านกับเขียนได้ update ตรง ๆ จะทับล็อกของใบจอง
      // ทำก่อนพลิกสัญญาเป็น ACTIVE: count 0 = ยังไม่มีอะไรถูกเขียน แล้วทั้ง tx rollback
      const sold = await tx.product.updateMany({
        where: { id: contract.productId, status: prod.status, deletedAt: null },
        data: { status: 'SOLD_INSTALLMENT' },
      });
      if (sold.count !== 1) {
        throw new ConflictException('สินค้าเปลี่ยนสถานะระหว่างเปิดสัญญา กรุณาโหลดข้อมูลใหม่แล้วลองอีกครั้ง');
      }
      // Step 8: สถานะเปลี่ยนเป็น ACTIVE → เริ่มนับงวด.
      // Phase A.4: unearnedInterest / unearnedCommission fields removed (A.2 deferred).
      await tx.contract.update({
        where: { id },
        data: {
          status: 'ACTIVE',
          // ก้อน 5 C3 — การปลด SOFT ที่กดตอนเปิดใช้ (เขียนที่นี่ ไม่ใช่ตอนสร้างร่าง)
          ...(blacklistOverrideReason
            ? { blacklistOverrideReason, blacklistOverriddenById: actorId ?? null, blacklistOverriddenAt: new Date() }
            : {}),
        },
      });
      // ของแถมของสัญญา (จองไว้ตั้งแต่ตอนสร้าง) → ตัดสต๊อกพร้อมเครื่องหลัก. อ่านจากแถวใน tx (`current`)
      // ไม่ใช่ snapshot นอก tx — การแก้ของแถมที่ commit คั่นกลางต้องถูกเห็น. สัญญาจากเปลี่ยนเครื่อง = [] เสมอ
      const contractBundleIds = normalizeBundleIds(current.bundleProductIds);
      await sellContractBundles(tx, contractBundleIds);
      // เครื่องยึดที่ถูกนำกลับเข้าคลังแล้วขายผ่อนใหม่ → ปิดรายการยึดเป็น SOLD พร้อมราคาขายจริง
      // (คู่ของ POS ใน SaleWriterService; ยกเลิกสัญญา C-1 เปิดกลับ — 2026-09-05). เครื่องปกติ = 0 แถว
      await closeRepossessionOnSale(tx, {
        productId: contract.productId,
        resellPrice: contract.sellingPrice,
        soldContractId: id,
      });

      // Ownership transfer: SHOP → FINANCE.
      // Per CLAUDE.md business rule: "กรรมสิทธิ์สินค้าย้ายจาก SHOP → FINANCE
      // (จนลูกค้าผ่อนครบ)". Runs inside the activation transaction so
      // ownership can never drift from contract status. Reuses financeCompany
      // resolved before the tx (F-3-027 part 2/3) — missing FINANCE entity
      // is now a hard error rather than a silent warn-and-continue.
      await this.productsService.transferOwnership(
        contract.productId,
        financeCompany.id,
        tx,
      );

      if (isExchangeContract) {
        // SP2 finalize: the exchange-specific JE chain (A.1 + A.2 + A.3 + A.4)
        // posts here + old contract flips to EXCHANGED + old product flips to
        // REFURBISHED+SHOP. Skip the normal ContractActivation1A JE (replaced
        // by A.1 inside finalizeAfterActivation) and the Sale row (an exchange
        // is not a fresh retail sale — no down payment, no new revenue
        // recognition; FINANCE side just rolls outstanding from old → new).
        try { await this.contractExchangeService.finalizeAfterActivation(
          {
            id: contract.id,
            productId: contract.productId,
            exchangedFromContractId: contract.exchangedFromContractId as string, // isExchangeContract ⇒ non-null
            financedAmount: contract.financedAmount,
            storeCommission: contract.storeCommission,
            // F2 (SHOP-leg wiring) — same pre-tx `contract`/`contract.product`
            // snapshot the normal (non-exchange) branch below already trusts
            // for its own ShopInventoryTransferTemplate call.
            contractNumber: contract.contractNumber,
            downPayment: contract.downPayment,
            productCategory: contract.product.category,
            productCostPrice: contract.product.costPrice,
          },
          tx,
          undefined,
          activationReceipt,
          postedAt,
        ); } catch (error) {
          if (execution && (error instanceof BadRequestException || error instanceof ConflictException))
            throw new BadRequestException('ข้อมูลเปลี่ยนเครื่องไม่พร้อมสำหรับเปิดสัญญา');
          throw error;
        }
      } else {
        // Standard activation flow — auto-create Sale record + post 1A JE.
        const existingSale = await tx.sale.findFirst({ where: { contractId: contract.id, deletedAt: null } });
        let contractSaleId = existingSale?.id;
        if (!existingSale) {
        const saleNumber = await generateSaleNumber(tx);
        const createdSale = await tx.sale.create({
          data: {
            saleNumber,
            saleType: 'INSTALLMENT',
            costSnapshot: { create: { mainProductCost: prod.costPrice } },
            tradeInCreditSnapshot: contract.tradeInCreditSnapshot ?? undefined,
            ...(contract.productDisclosure ? { productDisclosure: contract.productDisclosure as Prisma.InputJsonValue } : {}),
            customerId: contract.customerId,
            productId: contract.productId,
            branchId: contract.branchId,
            salespersonId: contract.salespersonId,
            sellingPrice: contract.sellingPrice,
            discount: 0,
            netAmount: contract.sellingPrice,
            paymentMethod: contract.downPaymentMethod ?? null,
            amountReceived: cashDownPayment(contract),
            downPaymentAmount: contract.downPayment,
            contractId: contract.id,
            // ของแถมผูกกับใบขาย — ขาต้นทุนด้านล่าง (saleForBundles → bundleCosts) อ่านจากตรงนี้
            bundleProductIds: contractBundleIds,
            notes: `สร้างอัตโนมัติจากสัญญา ${contract.contractNumber}`,
          },
        });
        contractSaleId = createdSale.id;
        }

        if (existingSale) {
          const net = new Decimal(contract.sellingPrice.toString());
          const gross = new Decimal(existingSale.sellingPrice.toString());
          await tx.sale.update({ where: { id: existingSale.id }, data: {
            costSnapshot: { upsert: { create: { mainProductCost: prod.costPrice }, update: {} } },
            netAmount: net, sellingPrice: gross.gte(net) ? gross : net, discount: gross.gte(net) ? gross.minus(net) : new Decimal(0),
            downPaymentAmount: contract.downPayment, amountReceived: cashDownPayment(contract),
            ...(contract.downPaymentMethod ? { paymentMethod: contract.downPaymentMethod } : {}),
            tradeInCreditSnapshot: contract.tradeInCreditSnapshot ?? undefined,
            // ใบขายจากเส้นทางเก่า (POST /sales) ถือของแถมของตัวเองอยู่แล้ว — รวมของแถมฝั่งสัญญาเข้าไปไม่ให้ตกหล่น
            ...(contractBundleIds.length
              ? { bundleProductIds: Array.from(new Set([...(existingSale.bundleProductIds ?? []), ...contractBundleIds])) }
              : {}),
          } });
        }

        // ค่าคอมพนักงานขาย — เจ้าของเคาะ 2026-09-20: เหมือนขายสด ตั้งตอนเปิดใช้สัญญา
        // (สัญญาจากเส้นทางเก่ามีค่าคอมตั้งแต่ตอนร่างแล้ว ⇒ helper ไม่สร้างซ้ำ)
        if (contractSaleId) {
          await ensureContractCommission(tx, { contractId: contract.id, saleId: contractSaleId,
            salespersonId: contract.salespersonId, netAmount: new Decimal(contract.sellingPrice.toString()) });
        }

        // Auto journal entry — record contract activation (HP receivable).
        // Wave 1 / Task 4: 1A JE now runs inside the outer $transaction by
        // passing `tx` to the template. If the JE fails (unbalanced, FK, etc.)
        // the entire activation rolls back — contract stays DRAFT, product
        // ownership is not transferred, sale row is not created. This closes
        // audit Wave 1 P0 W-1 (ปพพ.386 termination atomicity) which the prior
        // fire-and-forget pattern violated by leaving contracts ACTIVE without
        // any ledger entry when the JE failed.
        // ── ค่าคอมสำรอง: resolve จาก config ครั้งเดียว แล้ว "ตรึง" ลงสัญญา ──────
        // (คำวินิจฉัยผู้สอบ C2 รอบ 2, 2026-08-25 — "ตั้งอัตราสำรองได้ แก้ไขได้")
        //
        // ต้องทำ **ก่อน** 1A เพราะ 1A อ่าน `contract.storeCommission` เอง ส่วนขา SHOP
        // ด้านล่างรับค่าจาก caller ⇒ ถ้าปล่อยให้ต่างฝ่ายต่าง fallback แล้วอัตราถูกแก้
        // คั่นกลาง สองสมุดจะได้ค่าคอมคนละตัว = COMMISSION_ONLY_GAP กลับมา
        //
        // เขียนกลับลงสัญญาเพื่อให้ replay ได้ผลเดิมเสมอ แม้อัตราใน config จะเปลี่ยนภายหลัง
        if (contract.storeCommission == null) {
          const { storeCommissionPct } = await loadInstallmentConfig(this.prisma);
          const resolved = resolveStoreCommission({
            storeCommission: null,
            financedAmount: new Decimal(contract.financedAmount.toString()),
            fallbackRate: storeCommissionPct,
          });
          await tx.contract.update({
            where: { id: contract.id },
            data: { storeCommission: resolved },
          });
          // ให้ object ในหน่วยความจำตรงกับ DB — ขา SHOP ด้านล่างอ่านจากตัวนี้
          contract.storeCommission = resolved;
        }

        await this.contractActivation1ATemplate.execute(contract.id, tx, postedAt);

        // ก้อน 5 — ภาษีซื้อของเครื่องหลัก (FINANCE: Dr 11-4101 / Cr 42-1108) ใน tx เดียวกับ 1A ลงวันเดียวกัน.
        // ไม่เคลมของแถม (Q4) · ไม่มีใบรับของ/ไม่จด VAT = NOT_ELIGIBLE ไม่มี JE (Q6) · ใบกำกับยังไม่มา = PENDING_INVOICE
        await claimInputVatOnActivation(tx, this.installmentInputVatTemplate, {
          contractId: contract.id,
          contractNumber: contract.contractNumber,
          productId: contract.productId,
          postedAt,
        });

        // SHOP-side: post inventory transfer (COGS + revenue + receivables + down clearance),
        // atomic with the FINANCE 1A entry. salePrice is reconstructed as down+financed (D-8)
        // so the template's financing-identity assertion holds by construction.
        const downAmount = new Decimal(contract.downPayment.toString());
        const cashDown = cashDownPayment(contract);
        const financedAmt = new Decimal(contract.financedAmount.toString());

        // In-flight rollout guard (spec §12): a contract created BEFORE this feature
        // shipped never got a ShopDownPayment JE, but ShopInventoryTransfer below will
        // Dr S21-2001 to "clear" the down payable. If no down JE exists yet, post a
        // catch-up ShopDownPayment first so the clearance lands against a real credit.
        if (cashDown.gt(0)) {
          const downJe = await tx.journalEntry.findFirst({
            where: {
              AND: [
                { metadata: { path: ['flow'], equals: 'shop-down-payment' } },
                { metadata: { path: ['idempotencyKey'], equals: `shop-down-payment:${contract.id}` } },
              ],
              deletedAt: null,
            },
            select: { id: true },
          });
          if (!downJe) {
            if (!contract.downPaymentMethod || !contract.downPaymentReceivedAt) {
              throw new BadRequestException('ไม่พบหลักฐานรับเงินดาวน์ของสัญญาเดิม กรุณาตรวจสอบการรับเงินก่อนเปิดใช้งาน');
            }
            const cashAccountCode = await this.shopAccountResolver.resolveInflowCashAccount(contract.branchId, contract.downPaymentMethod, tx);
            await this.shopDownPaymentTemplate.execute(
              {
                idempotencyKey: `shop-down-payment:${contract.id}`,
                contractId: contract.id,
                contractNumber: contract.contractNumber,
                cashAccountCode,
                downAmount: cashDown,
                postedAt,
              },
              tx,
            );
          }
        }

        const acc = this.shopAccountResolver.resolveProductAccounts(contract.product.category);

        // ของแถมต้องตัดสต็อกทุกครั้ง (คำสั่งเจ้าของ 2026-08-26)
        // ของแถมผูกกับ **ใบขาย** ไม่ใช่สัญญา — Sale.bundleProductIds เก็บถาวร
        // และ Sale.contractId ชี้กลับมาที่สัญญานี้ ⇒ หาได้ตอน activate
        // เดิมตกหล่น: markBundleProductsSold พลิกสถานะเป็น SOLD_CASH ตอนสร้างใบขาย
        // แต่ไม่มีใครตัดต้นทุนออกจากสต็อก ⇒ สินค้าคงเหลือสูงเกินจริงถาวร
        const saleForBundles = await tx.sale.findFirst({
          where: { contractId: contract.id, deletedAt: null },
          select: { bundleProductIds: true },
        });
        const bundleProducts = saleForBundles?.bundleProductIds?.length
          ? await tx.product.findMany({
              where: { id: { in: saleForBundles.bundleProductIds } },
              select: { id: true, category: true, costPrice: true },
            })
          : [];

        if (contractSaleId) {
          const giftCost = bundleProducts.reduce((sum, product) => sum.plus(product.costPrice), new Decimal(0));
          await tx.sale.update({ where: { id: contractSaleId }, data: {
            costSnapshot: { update: { giftCost } },
          } });
        }

        await this.shopInventoryTransferTemplate.execute(
          {
            idempotencyKey: `shop-inventory-transfer:${contract.id}`,
            postedAt,
            bundleCosts: bundleProducts.map((bp) => {
              const bAcc = this.shopAccountResolver.resolveProductAccounts(bp.category);
              return {
                productId: bp.id,
                cogsAccountCode: bAcc.cogsAccountCode,
                inventoryAccountCode: bAcc.inventoryAccountCode,
                cost: new Decimal((bp.costPrice ?? 0).toString()),
              };
            }),
            contractId: contract.id,
            contractNumber: contract.contractNumber,
            productId: contract.productId,
            inventoryAccountCode: acc.inventoryAccountCode,
            cogsAccountCode: acc.cogsAccountCode,
            revenueAccountCode: acc.revenueAccountCode,
            costPrice: new Decimal(contract.product.costPrice.toString()),
            salePrice: downAmount.plus(financedAmt),
            downAmount,
            financedAmount: financedAmt,
            // CPA ruling C1 (2026-08-24): SHOP ต้องตั้งค่าคอมให้ตรง FINANCE เพราะเป็น
            // รายได้หน้าร้าน S41-1201 — เดิมตรงนี้ตั้ง 0 ขณะที่ 1A ตั้ง fallback 10%
            // ⇒ ค่าคอมโผล่สมุดเดียว (COMMISSION_ONLY_GAP). helper เดียวกับ 1A
            commission: resolveStoreCommission({
              storeCommission: contract.storeCommission,
              financedAmount: financedAmt,
            }),
          },
          tx,
        );
      }

      // Phase A.4 — generate installment_schedules rows so accrual cron + payment
      // preview API can find them. Per-installment due_date = startDate + (i × 1 month).
      // Runs inside the activation $transaction (same `tx`) and is awaited: if it
      // fails, the whole activation rolls back — contract stays DRAFT with no JE
      // and no schedule — rather than committing an ACTIVE contract with no
      // installment rows (which silently breaks the accrual cron + payment preview).
      // (Was fire-and-forget on this.prisma: not awaited, off-transaction, and a
      // failure left a broken ACTIVE contract behind a fire-and-forget log line.)
      await recordShopSaleEvent(tx, { contractId: id }, 'SALE', postedAt);
      await this.generateInstallmentSchedules(contract, tx);
      if (execution) await tx.auditLog.create({ data: {
        userId: execution.snapshot.userId, action: 'CONTRACT_ACTIVATED', entity: 'contract', entityId: id,
        newValue: { operation: 'activate', source: 'FINANCE', outcome: 'SUCCESS' },
      } });
      if (contract.promotionFingerprint) {
        const sale = await tx.sale.findFirstOrThrow({ where: { contractId: id, deletedAt: null } });
        await consumeContractPromotion(contract, sale.id);
      }
    });

    // ก้อน 5 C3 — audit การปลด SOFT ตอนเปิดใช้ หลัง commit (AuditService เปิด tx ของตัวเอง — ห้ามเรียกใน tx;
    // managed execution defers it to the actual outer commit, like the notification below)
    if (blacklistOverrideReason && blacklistResult && this.audit) {
      const audit = this.audit;
      const overrideAudit = { userId: actorId, action: 'CONTRACT_BLACKLIST_OVERRIDDEN', entity: 'contract', entityId: id,
        newValue: { customerId: contract.customerId, level: 'SOFT', stage: 'ACTIVATE', reasons: blacklistResult.reasons, overrideReason: blacklistOverrideReason } };
      const recordOverride = async () => { await audit.log(overrideAudit); };
      if (currentDomainAccess()) onDomainCommit(recordOverride); else await recordOverride();
    }
    // Send LINE notification to customer (non-blocking)
    const notify = async () => { await this.sendContractActivatedNotification(contract).catch(err =>
      this.logger.warn(`Failed to send contract activation notification: ${err?.message || err}`),
    ); };
    if (currentDomainAccess()) onDomainCommit(notify); else void notify();

    // 15ข (spec §6): เครดิตจากการเปลี่ยนเครื่องตำหนิ → ชำระงวดของสัญญานี้ทันที (หลัง tx commit — ล้มไม่ย้อนการเปิดใช้)
    const creditApplied = await applyExchangeCreditAfterActivation(
      { prisma: this.prisma, payments: this.resolveCreditApplier() },
      {
        id: contract.id,
        contractNumber: contract.contractNumber,
        parentContractId: contract.parentContractId,
        creditBalance: contract.creditBalance,
      },
      actorId,
    );
    const activated = await this.findOne(id);
    const notifyStaff = async () => {
      this.notifyContractActivated(activated);
      await this.moduleRef?.get(SaleCompletedNotifier, { strict: false })?.notifyInstallment(id);
    };
    const afterActivation = () => notifyStaff().catch(err => this.logger.warn(`แจ้งกลุ่มหลังเปิดสัญญาไม่ได้: ${String(err)}`));
    if (currentDomainAccess()) onDomainCommit(async () => { void afterActivation(); }); else void afterActivation();
    return { ...activated, creditApplied };
  }

  /** ก้อน 7 A16 — แจ้ง "สัญญาผ่อนเปิดใช้" ทาง LINE พนักงาน (fire-and-forget · ท่อกลางดึงผ่าน ModuleRef เหมือน PaymentsService) */
  private notifyContractActivated(c: {
    id: string;
    contractNumber: string;
    branchId: string;
    financedAmount: unknown;
    totalMonths: number;
    customer?: { name?: string | null } | null;
    product?: { brand?: string | null; model?: string | null; storage?: string | null } | null;
    branch?: { name?: string | null } | null;
  }): void {
    try {
      const hub = this.moduleRef?.get(StaffNotifyService, { strict: false });
      if (!hub) return;
      const productLabel = [c.product?.brand, c.product?.model, c.product?.storage].filter(Boolean).join(' ') || 'สินค้า';
      const financed = Number(c.financedAmount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      void hub
        .notify('contract.activated', {
          title: `สัญญาผ่อนเปิดใช้ ${c.contractNumber}`,
          lines: [`ลูกค้า ${c.customer?.name ?? '—'}`, `${productLabel} · ยอดจัด ${financed} บาท · ${c.totalMonths} งวด`, `สาขา ${c.branch?.name ?? '—'}`],
          link: `/contracts/${c.id}`,
          branchId: c.branchId,
          dedupeKey: c.id,
        })
        .catch(() => undefined);
    } catch (err) {
      this.logger.warn(`[staff-notify] contract.activated skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** 15ข — PaymentsService จาก container (ไม่ import PaymentsModule — ดูคอมเมนต์ที่ ctor) · ไม่มี = null */
  private resolveCreditApplier(): CreditApplier | null {
    if (!this.moduleRef) return null;
    try {
      return this.moduleRef.get(PaymentsService, { strict: false });
    } catch (err) {
      this.logger.warn(`[defect-exchange] PaymentsService unavailable for credit auto-apply: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  /**
   * #1679 ระยะสั้น (ไม่แก้สคีมา) — `RESERVED` ไม่มีเจ้าของในระดับสคีมา ระบบรู้แค่ว่าเครื่องถูกจอง ไม่รู้ว่าใครถือ
   * ⇒ ก่อนเปิดสัญญาบนเครื่อง RESERVED ต้องพิสูจน์ว่าไม่มีคนอื่นถืออยู่ ซึ่งในวันนี้มีได้สองแบบ:
   *   (ก) ใบจอง PAID ที่ล็อกเครื่องนี้ (`Booking.lockedProductId` — PR #1680)
   *   (ข) ร่างสัญญาอื่นที่ยังไม่ลบบนเครื่องเดียวกัน (ร่างสัญญา/คำขอเปลี่ยนเครื่องจองแบบ CAS แล้ว แต่ข้อมูลเก่าก่อน
   *       แก้อาจมีสองร่างบนเครื่องเดียว — ไม่รู้ว่าร่างไหนถือจริง จึงให้เคลียร์ร่างที่เกินก่อน)
   * ไม่มีทั้งสองแบบ = RESERVED นั้นเป็นของร่างนี้เอง (สร้างร่าง หรือ approve เปลี่ยนเครื่องที่สร้างร่าง EXCH- นี้)
   * `IN_STOCK` ผ่านตามเดิม (ไม่มีใครถือ). ระยะยาว: คอลัมน์เจ้าของการจองบน products (ดู issue #1679)
   */
  private async assertReservedHeldByThisDraft(
    db: Prisma.TransactionClient,
    contract: { id: string; productId: string },
    productStatus: string,
  ): Promise<void> {
    if (productStatus !== 'RESERVED') return;
    const bookingLock = await findPaidBookingLock(db, contract.productId);
    if (bookingLock) {
      throw new ConflictException(
        currentDomainAccess() ? 'สินค้าไม่พร้อมสำหรับเปิดสัญญา' : `เครื่องนี้ถูกใบจอง ${bookingLock.bookingNumber} ล็อกไว้ — เปิดสัญญาไม่ได้ กรุณาเลือกเครื่องอื่นหรือยกเลิกใบจองก่อน`,
      );
    }
    const otherDraft = await db.contract.findFirst({
      where: { productId: contract.productId, id: { not: contract.id }, status: 'DRAFT', deletedAt: null },
      select: { contractNumber: true },
    });
    if (otherDraft) {
      throw new ConflictException(
        currentDomainAccess() ? 'สินค้าไม่พร้อมสำหรับเปิดสัญญา' : `เครื่องนี้ถูกร่างสัญญา ${otherDraft.contractNumber} จองไว้ — เปิดสัญญาไม่ได้ กรุณาปฏิเสธ/ลบร่างสัญญานั้นก่อน หรือเลือกเครื่องอื่น`,
      );
    }
  }

  /**
   * Phase A.4 — generate installment_schedules rows on contract activation.
   * Idempotent: skips if rows already exist for this contract.
   * Per-installment values:
   *   principal = financedAmount / totalMonths (ROUND_DOWN truncate)
   *   interest  = interestTotal / totalMonths (ROUND_HALF_UP)
   *   amountDue = monthlyPayment (incl. VAT)
   *   dueDate   = startDate + (i months)
   */
  private async generateInstallmentSchedules(
    contract: { id: string; contractNumber: string },
    tx: Prisma.TransactionClient,
  ) {
    const c = await tx.contract.findUniqueOrThrow({
      where: { id: contract.id },
    });
    const existing = await tx.installmentSchedule.count({
      where: { contractId: c.id, deletedAt: null },
    });
    if (existing > 0) {
      this.logger.log(`Skipping schedule generation for contract ${c.contractNumber} — ${existing} rows already exist`);
      return;
    }
    const total = c.totalMonths;
    if (total <= 0) {
      this.logger.warn(`Cannot generate schedule for contract ${c.contractNumber} — totalMonths=${total}`);
      return;
    }

    // Algorithm consolidated into installment-schedule.util — single source of
    // truth shared with the backfill CLI and the payment-receipt lazy-gen path.
    const rows = buildInstallmentScheduleRows(c);
    await tx.installmentSchedule.createMany({ data: rows });
    this.logger.log(`Generated ${rows.length} installment_schedules rows for contract ${c.contractNumber}`);
  }

  private async sendContractActivatedNotification(contract: Awaited<ReturnType<ContractWorkflowService['findOne']>>) {
    if (!this.notificationsService) {
      this.logger.warn(
        `NotificationsService unavailable - cannot send activation notification for contract ${contract.contractNumber || contract.id}`,
      );
      return;
    }
    const customer = contract.customer;
    if (!customer) return;

    const firstPayment = await this.prisma.payment.findFirst({
      where: { contractId: contract.id, installmentNo: 1, deletedAt: null },
      select: { dueDate: true },
    });
    const firstDueDate = firstPayment
      ? formatDateShort(firstPayment.dueDate)
      : 'ตามสัญญา';

    const message = [
      `สัญญาผ่อนชำระ ${contract.contractNumber} อนุมัติแล้ว`,
      `สินค้า: ${contract.product?.brand || ''} ${contract.product?.model || ''}`,
      `ค่างวด: ${Number(contract.monthlyPayment).toLocaleString()} ฿/เดือน`,
      `งวดแรก: ${firstDueDate}`,
      `ขอบคุณที่ไว้วางใจ BESTCHOICE`,
    ].join('\n');

    // ปลายทาง LINE การเงิน = แถว OTP ของลูกค้า (Task 22 I-1 ง) ไม่ใช่คอลัมน์ line_id_finance ที่อาจค้าง
    const lineId = await findFinanceLineRecipient(this.prisma, customer.id);
    if (lineId) {
      await this.notificationsService.send({
        channel: 'LINE',
        channelKey: 'line-finance',
        recipient: lineId,
        message,
        relatedId: contract.id,
        fallbackPhone: customer.phone || undefined,
        customerId: customer.id,
        category: NotificationCategory.TRANSACTIONAL,
      });
    } else if (customer.phone) {
      await this.notificationsService.send({
        channel: 'SMS',
        recipient: customer.phone,
        message,
        relatedId: contract.id,
        customerId: customer.id,
        category: NotificationCategory.TRANSACTIONAL,
      });
    }
  }

  /** Shared findOne - reuses Prisma query for contract with full includes */
  private async findOne(id: string, actor?: CreditHistoryActor) {
    const contract = await this.prisma.contract.findUnique({
      where: { id },
      include: {
        customer: true,
        product: { include: { prices: true } },
        branch: { select: { id: true, name: true } },
        salesperson: { select: { id: true, name: true, nickname: true } },
        reviewedBy: { select: { id: true, name: true, nickname: true } },
        interestConfig: true,
        payments: { where: { deletedAt: null }, orderBy: { installmentNo: 'asc' } },
        signatures: { where: { deletedAt: null } },
        eDocuments: { where: { deletedAt: null } },
        contractDocuments: {
          where: { deletedAt: null },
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
    return visibleContractCredit(this.prisma, contract, actor);
  }
}
