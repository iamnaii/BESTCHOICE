import { tradeInCatalogCategory } from '@installment/shared';
import { tradeInPreparedFile } from '../helpers/trade-in-file-preparation';
import { domainAccessClient, currentDomainAccess } from '../../employee-access/access-execution-context';
import { resolveTradeInDeviceOrigin } from '../../../utils/trade-in-device-origin.util';
import { ShopTenderRecorder } from '../../shop-tenders/shop-tender.recorder';
import {
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
  HttpException,
  ConflictException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { TradeInCreditService } from './trade-in-credit.service';
import type { OnlineAppraisalService } from './online-appraisal.service';
import { PrismaService } from '../../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import {
  CreateTradeInDto,
  AppraiseTradeInDto,
  AcceptTradeInDto,
  UpdateTradeInDto,
  QuickBuyTradeInDto,
} from '../dto/trade-in.dto';
import { TradeInVoucherService } from './voucher.service';
import { ContactResolverService } from '../../contacts/contact-resolver.service';
import { CustomerPiiService } from '../../customers/customer-pii.service';
import { assertCustomerHasPhone } from '../../contracts/services/contract-create-policy';
import { Prisma, TradeInFlow } from '@prisma/client';
import { TRADE_IN_DECLARATION_VERSION, TRADE_IN_DECLARATION_TEXT, TRADE_IN_DECLARATION_VERSION_ERROR } from '@installment/shared';
import { tradeInEvidenceError, TradeInEvidence } from '@installment/shared';
import {
  normalizeNationalId,
  buildTradeInPiiEncryptedFields,
  validateThaiNationalId,
  decodeBase64Image,
} from '../helpers/trade-in.helpers';
import { TradeInQueryService } from './trade-in-query.service';
import { TradeInValuationService } from './trade-in-valuation.service';
import { ShopTradeInTemplate } from '../../journal/cpa-templates/shop-trade-in.template';
import { ShopAccountResolver } from '../../journal/shop-account-resolver.service';
import { fillFinancePriceFromTemplate, resolveHasWarranty, templateKeyOf } from '../../../utils/product-finance-price.util';
import { autofillProductPriceFromTemplate } from '../../../utils/product-price-autofill.util';
import {
  isTestCustomer,
  TEST_NAME_PREFIX,
  TEST_SIDE_CUSTOMER_SELECT,
} from '../../../utils/test-data-markers';

export class TradeInLifecycleService {
  // Fix round 1 [Important 1]: plain class (not @Injectable) — constructed via `new`
  // from TradeInService, so NestJS DI never populates a Logger for us.
  private readonly logger = new Logger('TradeInLifecycle');

  private get prisma(): PrismaService { return domainAccessClient(this.basePrisma); }

  constructor(
    private readonly basePrisma: PrismaService,
    private storage: StorageService,
    private voucher: TradeInVoucherService,
    private contactResolver: ContactResolverService,
    private pii: CustomerPiiService,
    private query: TradeInQueryService,
    private valuation: TradeInValuationService,
    private shopTradeInTemplate: ShopTradeInTemplate,
    private shopAccountResolver: ShopAccountResolver,
    private credits = new TradeInCreditService(basePrisma),
  ) {}

  // ─── Create ───────────────────────────────────────────────
  async create(dto: CreateTradeInDto, flow: TradeInFlow = 'EXCHANGE', request: Pick<Prisma.TradeInUncheckedCreateInput,
    'quickBuyRequestId' | 'quickBuyRequestHash' | 'quickBuyRequestedById' | 'quoteBreakdown' | 'conditionAnswers' | 'basePriceAtAppraisal'> = {}) {
    // Walk-in หรือ existing customer ก็ได้ — ต้องมีอย่างน้อยหนึ่งอย่าง:
    // customerId, sellerContactId (party-master), หรือ sellerName (free-text)
    if (!dto.customerId && !dto.sellerContactId && !dto.sellerName) {
      throw new BadRequestException(
        'ต้องระบุลูกค้าหรือข้อมูลผู้ขาย (ชื่อหรือรายชื่อผู้ขาย) อย่างน้อยหนึ่งอย่าง',
      );
    }

    if (dto.customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
      });
      if (!customer || customer.deletedAt) {
        throw new NotFoundException('ไม่พบลูกค้า');
      }
      // ผู้สนใจจากแชทที่ยังไม่มีเบอร์รับซื้อไม่ได้ (spec 2026-09-13-chat-prospects) — ผู้ขาย walk-in
      // ที่ไม่ผูก customerId ไม่เข้าด่านนี้ (เบอร์อยู่ที่ sellerPhone ของรายการเอง)
      assertCustomerHasPhone(customer, 'รับซื้อเครื่อง');
    }

    if (dto.productId) {
      const product = await this.prisma.product.findUnique({
        where: { id: dto.productId },
      });
      if (!product || product.deletedAt) {
        throw new NotFoundException('ไม่พบสินค้า');
      }
    }

    if (
      dto.sellerIdCardNumber &&
      !validateThaiNationalId(dto.sellerIdCardNumber)
    ) {
      throw new BadRequestException('เลขบัตรประชาชนไม่ถูกต้อง');
    }

    // เช็ค IMEI ซ้ำ (anti-stolen-goods พื้นฐาน)
    let imeiBlacklistResult: 'clean' | 'duplicate' | null = null;
    if (dto.imei) {
      const check = await this.query.checkImei(dto.imei);
      imeiBlacklistResult = check.result;
    }

    // อัปโหลดรูปบัตร ปชช. ถ้ามี
    const staged=tradeInPreparedFile.getStore();
    let idCardPhotoKey: string | undefined=staged?.key;
    if(staged) staged.used=true;
    if (dto.idCardPhotoBase64 && !staged) {
      const { buffer, contentType } = decodeBase64Image(dto.idCardPhotoBase64);
      const ext = contentType.split('/')[1] || 'jpg';
      const key = `trade-ins/_pending/${Date.now()}-id-card.${ext}`;
      await this.storage.upload(key, buffer, contentType);
      idCardPhotoKey = key;
    }

    return this.prisma.$transaction(async (tx) => {
      // Task 3 (contact-hardening): unify the trade-in seller with their
      // existing party Contact when we can derive a national-id hash.
      //  - customerId present → reuse the customer's own nationalIdHash so a
      //    buyer who also sells maps onto the SAME Contact.
      //  - else sellerIdCardNumber present → hash it the SAME way Customer
      //    does (normalize spaces/dashes + uppercase, then sha256) so the
      //    resolver matches an existing party keyed by that id.
      //  - neither → keyless (null): resolver creates a fresh Contact
      //    (safe no-auto-merge policy for anonymous walk-ins).
      let sellerNationalIdHash: string | null = null;
      if (dto.customerId) {
        const cust = await tx.customer.findUnique({
          where: { id: dto.customerId },
          select: { nationalIdHash: true },
        });
        sellerNationalIdHash = cust?.nationalIdHash ?? null;
      } else if (dto.sellerIdCardNumber) {
        sellerNationalIdHash = this.pii.hash(
          normalizeNationalId(dto.sellerIdCardNumber),
        );
      }

      // If the caller already resolved the Contact (e.g. via ensureRole), use it
      // directly; otherwise auto-resolve/create via natural-key lookup.
      let resolvedSellerContactId: string;
      if (dto.sellerContactId) {
        resolvedSellerContactId = dto.sellerContactId;
      } else {
        const sellerContact = await this.contactResolver.findOrCreateByNaturalKey(tx, {
          name: dto.sellerName ?? 'ไม่ระบุชื่อ',
          taxId: null,
          nationalIdHash: sellerNationalIdHash,
          phone: dto.sellerPhone ?? null,
          role: 'TRADE_IN_SELLER',
        });
        resolvedSellerContactId = sellerContact.id;
      }

      return tx.tradeIn.create({
        data: {
          ...request,
          flow,
          customerId: dto.customerId,
          productId: dto.productId,
          branchId: dto.branchId,
          deviceBrand: dto.deviceBrand,
          deviceModel: dto.deviceModel,
          deviceStorage: dto.deviceStorage,
          deviceColor: dto.deviceColor,
          deviceCondition: dto.deviceCondition,
          imei: dto.imei,
          serialNumber: dto.serialNumber?.trim() || null,
          imeiMissingReason: dto.imei ? null : dto.imeiMissingReason?.trim(),
          serialNumberMissingReason: dto.serialNumber?.trim() ? null : dto.serialNumberMissingReason?.trim(),
          estimatedValue: dto.estimatedValue,
          notes: dto.notes,
          sellerName: dto.sellerName,
          sellerPhone: dto.sellerPhone,
          sellerIdCardNumber: dto.sellerIdCardNumber,
          sellerAddress: dto.sellerAddress,
          idCardPhotoUrl: idCardPhotoKey,
          idCardSource: dto.idCardSource,
          sellerConsentSigned: dto.sellerConsentSigned ?? false,
          policeReportAcknowledged: dto.policeReportAcknowledged ?? false,
          imeiBlacklistResult,
          imeiBlacklistCheckedAt: dto.imei ? new Date() : null,
          status: 'PENDING_APPRAISAL',
          // Scalar FK form — the rest of this create uses scalar foreign keys
          // (customerId/productId/branchId), so we stay in the Unchecked variant.
          // Using the relation form (sellerContact.connect) here would trip the
          // Prisma XOR between TradeInCreateInput and TradeInUncheckedCreateInput.
          sellerContactId: resolvedSellerContactId,
        },
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          branch: { select: { id: true, name: true } },
        },
      });
    });
  }

  // ─── Update (basic info) ──────────────────────────────────
  async update(id: string, dto: UpdateTradeInDto) {
    const existing = await this.query.findOne(id);
    // ห้ามแก้ข้อมูลผู้ขายหลังจาก accept แล้ว — กันลบหลักฐาน anti-stolen-goods
    if (existing.idCardVerifiedAt || existing.sellerDeclarationSnapshot || existing.status === 'ACCEPTED' || existing.status === 'COMPLETED') {
      const sellerFields = [
        dto.sellerName,
        dto.sellerPhone,
        dto.sellerIdCardNumber,
        dto.sellerAddress,
      ];
      if (sellerFields.some((v) => v !== undefined)) {
        throw new BadRequestException(
          'ไม่สามารถแก้ข้อมูลผู้ขายหลังจากยอมรับรายการแล้ว',
        );
      }
    }
    if (
      dto.sellerIdCardNumber &&
      !validateThaiNationalId(dto.sellerIdCardNumber)
    ) {
      throw new BadRequestException('เลขบัตรประชาชนไม่ถูกต้อง');
    }
    return this.prisma.tradeIn.update({
      where: { id, ...([dto.sellerName, dto.sellerPhone, dto.sellerIdCardNumber, dto.sellerAddress].some((v) => v !== undefined)
        ? { idCardVerifiedAt: null, deletedAt: null, status: { notIn: ['ACCEPTED', 'COMPLETED'] as const } } : {}) },
      data: { ...dto },
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new ConflictException('รายการลงนามรับเครื่องแล้ว กรุณาโหลดข้อมูลใหม่');
      throw error;
    });
  }

  // ─── Appraise ─────────────────────────────────────────────
  /** offeredPrice must stay within ±15% of the valuation base table (P2Q2=A). */
  static readonly PRICE_CEILING_RATIO = 1.15;
  static readonly PRICE_FLOOR_RATIO = 0.85;

  /**
   * T5-C17: appraise() is now idempotent per price.
   * - First call sets offeredPrice and locks it (appraisalLocked=true,
   *   firstAppraisedAt=now).
   * - Subsequent calls with the SAME offeredPrice are no-ops (return current).
   * - Subsequent calls with a DIFFERENT offeredPrice are rejected unless
   *   userRole === 'OWNER' AND dto.force === true AND dto.forceReason supplied.
   *   In that case an AuditLog entry is written.
   *
   * Why: prevents price drift (staff re-appraising downward until the seller
   * agrees). The lock is authoritative; the existing ±15% ceiling guard
   * stays for the first-appraise path.
   */
  async appraise(
    id: string,
    dto: AppraiseTradeInDto,
    userId: string,
    userRole?: string,
  ) {
    const tradeIn = await this.query.findOne(id);

    // T5-C17: If already locked, enforce immutability unless OWNER-forced.
    const previousPrice =
      tradeIn.offeredPrice !== null && tradeIn.offeredPrice !== undefined
        ? Number(tradeIn.offeredPrice)
        : null;
    if (tradeIn.idCardVerifiedAt || tradeIn.sellerDeclarationSnapshot) {
      if (previousPrice === dto.offeredPrice) return tradeIn;
      throw new BadRequestException('รับเครื่องและลงนามแล้ว ไม่สามารถเปลี่ยนราคาที่รับรองไว้');
    }

    if (tradeIn.appraisalLocked) {
      const sameRequest = previousPrice !== null && previousPrice === dto.offeredPrice;
      if (sameRequest) {
        // Idempotent no-op: caller asked to set the same price again.
        return tradeIn;
      }
      // Different price requested — OWNER override gate
      if (!dto.force) {
        throw new ForbiddenException(
          (currentDomainAccess() ? 'รายการนี้ถูกตีราคาไปแล้ว — ' : `รายการนี้ถูกตีราคาไปแล้ว (${previousPrice?.toLocaleString()} บาท) — `) +
            `ไม่สามารถแก้ราคาซ้ำโดยไม่ผ่านการอนุมัติจากเจ้าของร้าน`,
        );
      }
      if (!(currentDomainAccess() ? currentDomainAccess()!.snapshot.isOwner : userRole === 'OWNER')) {
        throw new ForbiddenException(
          'เฉพาะเจ้าของร้าน (OWNER) เท่านั้นที่สามารถบังคับแก้ราคาที่ตีไปแล้ว',
        );
      }
      if (!dto.forceReason || dto.forceReason.trim().length < 3) {
        throw new BadRequestException(
          'ต้องระบุเหตุผลในการแก้ราคาที่ตีไปแล้ว (forceReason) อย่างน้อย 3 ตัวอักษร',
        );
      }

      // Write audit trail before mutating — so even if update fails, we see the attempt
      await this.prisma.auditLog.create({
        data: {
          userId,
          action: 'TRADE_IN_APPRAISAL_FORCE_OVERRIDE',
          entity: 'trade_in',
          entityId: id,
          oldValue: { offeredPrice: previousPrice, firstAppraisedAt: tradeIn.firstAppraisedAt },
          newValue: {
            offeredPrice: dto.offeredPrice,
            deviceCondition: dto.deviceCondition,
            forceReason: dto.forceReason,
          },
        },
      });
    } else if (tradeIn.status !== 'PENDING_APPRAISAL') {
      // Only enforce the "must be PENDING_APPRAISAL" rule for first-time
      // appraisals. Re-appraisal under OWNER force-override bypasses the
      // status check (auditLog above captures the move).
      throw new BadRequestException('รายการนี้ไม่อยู่ในสถานะรอประเมิน');
    }

    // Instant-quote records (มี quoteBreakdown) ต้องยืนยันผ่าน appraise-online
    // (§7.4) — valuation-band ของ path นี้ใช้เกรด staff ซึ่งไม่สัมพันธ์กับราคา
    // ที่ engine หักไว้ และจะ block/หลุด guard แบบสุ่มตามว่ามีแถวเกรดนั้นไหม
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((tradeIn as any).quoteBreakdown) {
      throw new BadRequestException(
        'รายการนี้มาจากใบเสนอราคาออนไลน์ — กรุณายืนยันราคาผ่านหน้าจอยืนยันราคาออนไลน์',
      );
    }

    // Snapshot the valuation base price if we can find one for this spec.
    // If the table has no row (new brand/storage/condition combo) we allow
    // the price through — staff has no reference to compare against.
    const valuation = tradeIn.deviceStorage
      ? await this.valuation.lookupValuation(
          tradeIn.deviceBrand,
          tradeIn.deviceModel,
          tradeIn.deviceStorage,
          dto.deviceCondition,
        )
      : null;

    let basePriceAtAppraisal: number | null = null;
    if (valuation?.found && valuation.suggestedPrice !== null) {
      basePriceAtAppraisal = valuation.suggestedPrice;
      const ceiling = basePriceAtAppraisal * TradeInLifecycleService.PRICE_CEILING_RATIO;
      const floor = basePriceAtAppraisal * TradeInLifecycleService.PRICE_FLOOR_RATIO;
      if (dto.offeredPrice > ceiling || dto.offeredPrice < floor) {
        throw new BadRequestException(
          currentDomainAccess() ? 'ราคาที่เสนออยู่นอกช่วง ±15% ของราคากลาง' :
          `ราคาที่เสนอ ${dto.offeredPrice.toLocaleString()} บาท อยู่นอกช่วง ±15% ` +
            `ของราคากลาง (${basePriceAtAppraisal.toLocaleString()} บาท, ` +
            `ช่วง ${floor.toLocaleString()}–${ceiling.toLocaleString()} บาท) — ` +
            `ต้องได้รับอนุมัติจากหัวหน้างาน`,
        );
      }
    }

    return this.prisma.tradeIn.update({
      where: { id },
      data: {
        offeredPrice: dto.offeredPrice,
        deviceCondition: dto.deviceCondition,
        notes: dto.notes ?? tradeIn.notes,
        appraisedById: userId,
        status: 'APPRAISED',
        basePriceAtAppraisal: basePriceAtAppraisal ?? undefined,
        // T5-C17: Lock the price on first appraise (don't overwrite firstAppraisedAt on re-appraise)
        appraisalLocked: true,
        firstAppraisedAt: tradeIn.firstAppraisedAt ?? new Date(),
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        appraisedBy: { select: { id: true, name: true, nickname: true } },
      },
    });
  }

  // ─── Accept (with anti-theft gate) ────────────────────────
  private async assertEvidence(evidence: TradeInEvidence, sellerContactId?: string | null, customerId?: string | null,
    db: Prisma.TransactionClient = this.prisma) {
    const error = tradeInEvidenceError(evidence);
    if (error) throw new BadRequestException(error);
    const hash = this.pii.hash(normalizeNationalId(evidence.sellerIdCardNumber!));
    if (sellerContactId) {
      const contact = await db.contact.findUnique({ where: { id: sellerContactId } });
      if (!contact || contact.deletedAt || !contact.isActive) throw new BadRequestException('ไม่พบรายชื่อผู้ขายที่ใช้งานได้');
      if (contact.nationalIdHash && contact.nationalIdHash !== hash) throw new BadRequestException('เลขบัตรประชาชนไม่ตรงกับผู้ขายที่เลือก');
    }
    if (customerId) {
      const customer = await db.customer.findUnique({ where: { id: customerId }, select: { nationalIdHash: true, deletedAt: true, contactId: true } });
      if (!customer || customer.deletedAt || (customer.nationalIdHash && customer.nationalIdHash !== hash)
        || (sellerContactId && customer.contactId && sellerContactId !== customer.contactId)) {
        throw new BadRequestException('ข้อมูลบัตรประชาชนไม่ตรงกับลูกค้าที่เลือก');
      }
    }
  }

  /**
   * ผูก contact ผู้ขายที่ยังไม่มีเลขบัตร (national_id_hash ว่าง) ด้วยเลขบัตรที่ตรวจแล้วตอน accept
   * — ตัวตนที่แข็งที่สุดที่ natural-key policy ใช้อยู่แล้ว (Part E 2026-09-17)
   *  - มี contact อื่น (ยังไม่ถูกลบ) ถือเลขบัตรนี้ = คนเดิมมีอยู่แล้ว → ใช้ contact นั้น
   *    (findOrCreateByNaturalKey เติมบทบาท TRADE_IN_SELLER ให้แบบ idempotent) · contact keyless เดิมไม่ถูกแตะ
   *  - ไม่มี → เติม hash ให้ contact เดิมในทรานแซกชันเดียวกัน (มีคนชิงเติมพร้อมกัน = 409 ให้ลองใหม่)
   * contact มีเลขบัตรแล้ว / ไม่มี salt (hash = null) → คืน id เดิม ไม่เปลี่ยนอะไร
   * ไม่ล็อกเบอร์ (กติกาลำดับล็อก — accept ไม่ถือล็อกเบอร์)
   */
  private async keySellerContactByNationalId(
    tx: Prisma.TransactionClient,
    contactId: string,
    evidence: Pick<TradeInEvidence, 'sellerName' | 'sellerPhone' | 'sellerIdCardNumber'>,
  ): Promise<string> {
    const contact = await tx.contact.findFirst({
      where: { id: contactId, deletedAt: null },
      select: { id: true, nationalIdHash: true },
    });
    if (!contact || contact.nationalIdHash) return contactId;
    const hash = this.pii.hash(normalizeNationalId(evidence.sellerIdCardNumber!));
    if (!hash) return contactId;
    const holder = await tx.contact.findFirst({
      where: { nationalIdHash: hash, deletedAt: null, id: { not: contactId } },
      select: { id: true },
    });
    if (holder) {
      // contact ที่ถือเลขยังไม่มีลูกค้า แต่ contact keyless มีลูกค้า (stub จากการรับครั้งก่อน) อยู่แล้ว
      // → คงรายการไว้ที่ contact เดิม (พฤติกรรมเดิม) ไม่งั้น ensureRole สร้าง stub ตัวที่สองบน holder
      // แล้วเครดิตเทิร์นของคนเดียวกันแตกสองแถว · คู่นี้ CLI repair รายงานเป็น contactIdConflicts ให้แก้มือ
      const [holderCustomer, keylessCustomer] = await Promise.all([
        tx.customer.findFirst({ where: { contactId: holder.id, deletedAt: null }, select: { id: true } }),
        tx.customer.findFirst({ where: { contactId, deletedAt: null }, select: { id: true } }),
      ]);
      if (!holderCustomer && keylessCustomer) return contactId;
      const existing = await this.contactResolver.findOrCreateByNaturalKey(tx, {
        name: evidence.sellerName!, phone: evidence.sellerPhone!, taxId: null,
        nationalIdHash: hash, role: 'TRADE_IN_SELLER',
      });
      return existing.id;
    }
    let count: number;
    try {
      ({ count } = await tx.contact.updateMany({
        where: { id: contactId, deletedAt: null, nationalIdHash: null },
        data: { nationalIdHash: hash },
      }));
    } catch (e) {
      // partial unique contacts_national_id_hash_active_key — อีกทรานแซกชันเติมเลขบัตรเดียวกันก่อน
      if ((e as { code?: string })?.code === 'P2002') {
        throw new ConflictException('ผู้ติดต่อนี้ถูกสร้างพร้อมกัน กรุณาลองใหม่อีกครั้ง');
      }
      throw e;
    }
    if (count === 0) {
      throw new ConflictException('ผู้ติดต่อนี้ถูกแก้ไขพร้อมกัน กรุณาลองใหม่อีกครั้ง');
    }
    return contactId;
  }

  private assertSellerDeclaration(dto: Pick<AcceptTradeInDto, 'declarationVersion' | 'sellerSignatureBase64'>) {
    if (dto.declarationVersion !== TRADE_IN_DECLARATION_VERSION) {
      throw new BadRequestException(TRADE_IN_DECLARATION_VERSION_ERROR);
    }
    if (!dto.sellerSignatureBase64?.trim()) {
      throw new BadRequestException('กรุณาให้ผู้ขายอ่านคำรับรองและลงลายเซ็นก่อนรับเครื่อง');
    }
    if (dto.sellerSignatureBase64.length > 200_000) {
      throw new BadRequestException('ลายเซ็นมีขนาดใหญ่เกินไป');
    }
  }

  // เมื่อ ACCEPTED → auto-create Product (PHONE_USED, PHOTO_PENDING) + ลิงก์ TradeIn.productId
  // ตาม pattern เดียวกับ PurchaseOrder.receive() — สินค้ามือสองต้องถ่ายรูป 6 มุมก่อนเข้าคลังจริง
  async accept(id: string, dto: AcceptTradeInDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const tradeIn = await tx.tradeIn.findUnique({ where: { id } });
      if (!tradeIn || tradeIn.deletedAt) {
        throw new NotFoundException('ไม่พบรายการเทรดอิน');
      }
      if (tradeIn.status !== 'APPRAISED') {
        throw new BadRequestException('รายการนี้ยังไม่ได้ประเมินราคา');
      }
      if (tradeIn.idCardVerifiedAt || tradeIn.sellerSignatureBase64 || tradeIn.sellerSignatureUrl || tradeIn.sellerDeclarationSnapshot) {
        throw new BadRequestException('รายการนี้มีหลักฐานการรับเครื่องแล้ว ไม่สามารถลงนามรับเครื่องซ้ำได้');
      }
      if (!dto.idCardVerified) {
        throw new BadRequestException('ต้องยืนยันว่าตรวจบัตรประชาชนผู้ขายแล้ว');
      }
      if (!dto.sellerConsentSigned) {
        throw new BadRequestException('ต้องให้ผู้ขายเซ็นยืนยันความเป็นเจ้าของก่อน');
      }
      this.assertSellerDeclaration(dto);
      const paymentMethod = tradeIn.flow === 'EXCHANGE' ? 'TRADE_IN_CREDIT' : dto.paymentMethod;
      if (tradeIn.flow !== 'EXCHANGE' && !['CASH', 'TRANSFER'].includes(paymentMethod)) {
        throw new BadRequestException('รายการรับซื้อต้องเลือกจ่ายเงินสดหรือโอนให้ผู้ขาย');
      }
      if (paymentMethod === 'TRANSFER') {
        if (!dto.transferBankName || !dto.transferAccountNumber || !dto.transferAccountName) {
          throw new BadRequestException(
            'กรณีโอนต้องระบุธนาคาร, เลขบัญชี และชื่อบัญชีผู้รับโอน',
          );
        }
      }
      // Record ออนไลน์เกิดมา branchId=null — ให้ staff เลือกสาขาตอน accept ได้
      // (BranchGuard เช็ค body.branchId ไปแล้วก่อนถึงตรงนี้ — BM เลือกสาขาอื่น = 403)
      if (tradeIn.branchId && dto.branchId && dto.branchId !== tradeIn.branchId) {
        throw new BadRequestException('รายการนี้ผูกสาขาแล้ว');
      }
      const effectiveBranchId = tradeIn.branchId ?? dto.branchId ?? null;
      if (!effectiveBranchId) {
        throw new BadRequestException(
          'รายการเทรดอินไม่มีข้อมูลสาขา — กรุณาเลือกสาขาที่รับเครื่อง',
        );
      }

      // เก็บลายเซ็นผู้ขายเป็น base64 ตรง ๆ (ไม่พึ่ง S3)
      // size guard: ลายเซ็นจาก SignaturePadFull canvas ปกติ < 30KB
      const signatureBase64 = dto.sellerSignatureBase64!;
      const acceptedAt = new Date();
      // Staff can confirm identifiers on online/appraised records before signing.
      const imei = dto.imei === undefined ? tradeIn.imei : dto.imei;
      const serialNumber = dto.serialNumber === undefined
        ? tradeIn.serialNumber : dto.serialNumber?.trim() || null;
      const evidence = {
        sellerName: (dto.sellerName ?? tradeIn.sellerName)?.trim(),
        sellerPhone: (dto.sellerPhone ?? tradeIn.sellerPhone)?.trim(),
        sellerIdCardNumber: (dto.sellerIdCardNumber ?? tradeIn.sellerIdCardNumber)?.trim(),
        sellerAddress: (dto.sellerAddress ?? tradeIn.sellerAddress)?.trim(),
        imei, serialNumber,
        imeiMissingReason: imei ? null : (dto.imeiMissingReason ?? tradeIn.imeiMissingReason)?.trim(),
        serialNumberMissingReason: serialNumber ? null : (dto.serialNumberMissingReason ?? tradeIn.serialNumberMissingReason)?.trim(),
      };
      await this.assertEvidence(evidence, tradeIn.sellerContactId, tradeIn.customerId, tx);
      let creditCustomerId = tradeIn.customerId;
      let sellerContactId = tradeIn.sellerContactId;
      if (tradeIn.flow === 'EXCHANGE' && !creditCustomerId) {
        if (!sellerContactId) {
          const contact = await this.contactResolver.findOrCreateByNaturalKey(tx, {
            name: evidence.sellerName!, phone: evidence.sellerPhone!, taxId: null,
            nationalIdHash: this.pii.hash(normalizeNationalId(evidence.sellerIdCardNumber!)), role: 'TRADE_IN_SELLER',
          });
          sellerContactId = contact.id;
        } else {
          // contact ที่สร้างตอนเปิดรายการโดยไม่มีเลขบัตร (keyless) — ผูกด้วยเลขบัตรที่เพิ่งตรวจก่อนสร้าง stub
          // ไม่งั้นพนักงานสร้างลูกค้าคนเดียวกันด้วยเลขบัตรจะได้ contact ใหม่แล้วชน 409 เบอร์ของ stub โดยไม่มีทางไปต่อ
          sellerContactId = await this.keySellerContactByNationalId(tx, sellerContactId, evidence);
        }
        creditCustomerId = (await this.contactResolver.ensureRole(tx, sellerContactId, 'CUSTOMER')).customerId!;
        await this.assertEvidence(evidence, sellerContactId, creditCustomerId, tx);
      }

      // T5-C12: IMEI uniqueness check — เฉพาะ active products (soft-deleted
      // ถือว่าคืน IMEI กลับเข้า pool ได้) ตรงกับ partial unique index ใน DB
      // (migration 20260525200000_product_imei_partial_unique).
      if (imei) {
        const existing = await tx.product.findFirst({
          where: { imeiSerial: imei, deletedAt: null },
          select: { id: true, name: true },
        });
        if (existing) {
          throw new BadRequestException(
            currentDomainAccess() ? 'IMEI นี้มีอยู่ในระบบแล้ว' : `IMEI ${imei} มีอยู่ในระบบแล้ว: ${existing.name}`,
          );
        }
      }

      // ─── สร้าง Product (PHONE_USED → PHOTO_PENDING) ───
      // mirror pattern จาก purchase-orders.service.ts receive() เพื่อ workflow สอดคล้อง
      const nameParts = [
        tradeIn.deviceBrand,
        tradeIn.deviceModel,
        tradeIn.deviceColor,
        tradeIn.deviceStorage,
      ].filter(Boolean);
      // test-data fence auto-mark (spec 2026-09-05 §5.3): เครื่องที่รับซื้อจากลูกค้าทดสอบต้องมี
      // marker ติดตัวตั้งแต่เกิด ไม่งั้นคลังจะมองเป็นของจริง
      // (IMEI ไม่แตะ — เป็นของจริงของเครื่องทดสอบ)
      // ใช้ลูกค้าเครดิตที่ resolve แล้ว (ทาง EXCHANGE ที่ tradeIn.customerId ว่างอาจผูกไปลูกค้าที่มีอยู่ ซึ่งอาจเป็นลูกค้าทดสอบ)
      const sellerCustomerId = creditCustomerId ?? tradeIn.customerId;
      const seller = sellerCustomerId
        ? await tx.customer.findUnique({
            where: { id: sellerCustomerId },
            select: TEST_SIDE_CUSTOMER_SELECT,
          })
        : null;
      const baseName = nameParts.join(' ');
      const productName =
        seller && isTestCustomer(seller) ? `${TEST_NAME_PREFIX} ${baseName}` : baseName;
      // เทิร์น (EXCHANGE instant): ต้นทุนสต็อก = ราคาเงินสด — โบนัสเทิร์นเป็นส่วนลด
      // ฝั่งเครื่องใหม่ ไม่ใช่ต้นทุนเครื่องเก่า (spec /sell §1.5/§7.4) ไม่งั้น COGS
      // บวมเท่าโบนัสทุกเครื่อง; BUYBACK/walk-in = เงินที่จ่ายจริงเหมือนเดิม
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const exchangeCash = tradeIn.flow === 'EXCHANGE' ? (tradeIn.quoteBreakdown as any)?.cashPrice : null;
      const costPrice = exchangeCash
        ? new Prisma.Decimal(exchangeCash)
        : (tradeIn.offeredPrice ?? tradeIn.estimatedValue ?? new Prisma.Decimal(0));

      const catalogCategory = tradeInCatalogCategory(tradeIn.deviceBrand, tradeIn.deviceModel);
      if (catalogCategory && dto.acceptedCategory && dto.acceptedCategory !== catalogCategory) {
        throw new BadRequestException('ประเภทเครื่องไม่ตรงกับรุ่นในแคตตาล็อก');
      }
      const acceptedCategory = catalogCategory ?? dto.acceptedCategory ?? null;
      const stockCategory = acceptedCategory ?? 'PHONE_USED';
      const product = await tx.product.create({
        data: {
          name: productName,
          deviceOrigin: resolveTradeInDeviceOrigin(dto.deviceOrigin, tradeIn.conditionAnswers),
          brand: tradeIn.deviceBrand,
          model: tradeIn.deviceModel,
          color: tradeIn.deviceColor ?? null,
          storage: tradeIn.deviceStorage ?? null,
          category: stockCategory,
          costPrice,
          branchId: effectiveBranchId,
          status: 'PHOTO_PENDING',
          imeiSerial: imei ?? null,
          serialNumber: serialNumber ?? null,
          checklistResults: {
            source: 'trade-in',
            tradeInId: tradeIn.id,
            deviceCondition: tradeIn.deviceCondition ?? null,
            agreedPrice: Number(costPrice),
            notes: tradeIn.notes ?? null,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      // B0 §2.1: เครื่องเทิร์น/รับซื้อยังไม่มีราคาขาย — เติมจากตารางราคากลาง (มือสอง)
      // สถานะประกัน: resolveHasWarranty(product) — ไม่รู้ = null (util จะใช้แถว "ไม่มีประกัน" = ถูกกว่า)
      //
      // Fix round 1 [Important 2]: autofill เป็น "ของประดับ" อยู่ใน tx เดียวกับ JE รับซื้อ
      // (ShopTradeInTemplate ด้านล่าง) และ accept() ไม่มี retry loop เหมือน po-receiving —
      // error ใดๆ จาก autofill (เช่น template lookup พัง) จะ rollback การรับซื้อ+JE ทั้งก้อน
      // ถ้าไม่ห่อ. fail-soft: log error แล้วรับซื้อต่อ — เครื่องไม่มีราคาตั้งต้น (กรอกทีหลังได้)
      // ดีกว่ารับซื้อไม่ได้เลย. ไม่มี retry loop ในเส้นทางนี้ (ต่างจาก po-receiving) จึง swallow
      // ทุก error code ได้ ไม่ต้องแยก P2002/P2034
      try {
        await autofillProductPriceFromTemplate(
          tx,
          {
            productId: product.id,
            deviceOrigin: product.deviceOrigin,
            brand: product.brand,
            model: product.model,
            storage: product.storage,
            category: stockCategory,
            // ใช้ตัวตัดสินประกันตัวเดียวกับขั้นราคาขาย GFIN (templateKeyOf) ⇒ สองขั้นเลือกแถวราคากลางแถวเดียวกันเสมอ
            hasWarranty: resolveHasWarranty(product),
            currentCashPrice: null,
          },
          this.logger,
        );
      } catch (e) {
        this.logger.error(
          `[autofill] product=${product.id} ข้ามการเติมราคาอัตโนมัติ — เกิด error ระหว่างเรียก autofillProductPriceFromTemplate (รับซื้อต่อได้ปกติ ไม่มีราคาตั้งต้นให้กรอกทีหลัง): ${e instanceof Error ? e.message : String(e)}`,
        );
      }

      // สเปค 2026-11-19 ข้อ 3.2: ราคาขาย GFIN เป็นขั้นของตัวเอง — fail-soft เหมือนตัวเติมราคาด้านบน
      try {
        await fillFinancePriceFromTemplate(tx, product.id, templateKeyOf(product));
      } catch (e) {
        this.logger.error(
          `[finance-price] product=${product.id} ข้ามการเติมราคาขาย GFIN (รับซื้อต่อได้ปกติ): ${e instanceof Error ? e.message : String(e)}`,
        );
      }

      const updated = await tx.tradeIn.update({
        // Conditional write also prevents concurrent accept requests replacing signed evidence.
        where: { id, status: 'APPRAISED', deletedAt: null, idCardVerifiedAt: null, sellerSignatureBase64: null,
          sellerSignatureUrl: null, sellerDeclarationSnapshot: { equals: Prisma.DbNull } },
        data: {
          ...evidence,
          customerId: creditCustomerId,
          sellerContactId,
          branchId: effectiveBranchId,
          status: 'ACCEPTED',
          acceptedCategory,
          imei,
          serialNumber,
          agreedPrice: tradeIn.offeredPrice,
          productId: product.id,
          idCardVerifiedAt: acceptedAt,
          idCardVerifiedById: userId,
          sellerConsentSigned: true,
          policeReportAcknowledged: dto.policeReportAcknowledged ?? false,
          paymentMethod,
          transferBankName: paymentMethod === 'TRANSFER' ? dto.transferBankName : null,
          transferAccountNumber:
            paymentMethod === 'TRANSFER' ? dto.transferAccountNumber : null,
          transferAccountName:
            paymentMethod === 'TRANSFER' ? dto.transferAccountName : null,
          ...buildTradeInPiiEncryptedFields({
            paymentMethod,
            transferAccountNumber: dto.transferAccountNumber,
            transferAccountName: dto.transferAccountName,
          }),
          sellerSignatureBase64: signatureBase64,
          sellerDeclarationSnapshot: {
            version: TRADE_IN_DECLARATION_VERSION,
            text: TRADE_IN_DECLARATION_TEXT,
            acceptedAt: acceptedAt.toISOString(),
            acceptedByUserId: userId,
          },
        },
      }).catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
          throw new BadRequestException('รายการรับเครื่องถูกเปลี่ยนแปลงแล้ว กรุณารีเฟรชหน้าเพื่อตรวจสอบ');
        }
        throw error;
      });

      // Receipt of an exchange phone creates stock and a liability for its base value.
      if (tradeIn.flow === 'EXCHANGE') {
        await this.credits.issue(tx, tradeIn.id, costPrice, new Prisma.Decimal(tradeIn.offeredPrice ?? 0).minus(costPrice));
      }
      // A BUYBACK pays the seller immediately.
      if (tradeIn.flow === 'BUYBACK' && costPrice.gt(0)) {
        const cashAccountCode = await this.shopAccountResolver.resolveOutflowCashAccount(
          effectiveBranchId,
          paymentMethod,
          tx,
        );
        await this.shopTradeInTemplate.execute(
          {
            idempotencyKey: `shop-trade-in:${tradeIn.id}`,
            tradeInId: tradeIn.id,
            cashAccountCode,
            tradeInPrice: costPrice,
          },
          tx,
        );
        // สมุดเงินหน้าร้าน: เงินออกจ่ายรับซื้อ (ผู้จ่าย = ผู้กดยอมรับราคา)
        await new ShopTenderRecorder(this.prisma).recordPayout(tx, { tradeInId: tradeIn.id, branchId: effectiveBranchId,
          actorId: userId, method: paymentMethod, amount: costPrice });
      }

      return updated;
    });
  }

  // ─── Quick Buy: orchestrator ที่เรียก stages เดิมตามลำดับ ──
  /**
   * Orchestrator pattern — เรียก service methods ที่มีอยู่จริงตามลำดับ:
   *   create() → appraise() → accept() → voucher.allocate()
   *
   * ข้อดี:
   *  - "Full layer" — ทุก stage รัน validation + business logic ของตัวเอง (single source of truth)
   *  - Audit trail ครบ: PENDING_APPRAISAL → APPRAISED → ACCEPTED → voucher allocated
   *  - ไม่ duplicate logic — บั๊กแก้ที่เดียว fix ทุก flow
   *  - User experience: คลิกครั้งเดียว แต่ backend run 4 stage
   *
   * Trade-off:
   *  - ไม่ atomic ใน 1 transaction (แต่ละ stage มี tx ของตัวเอง)
   *  - ถ้า fail กลางทาง → record ค้างใน intermediate state (PENDING/APPRAISED)
   *    ซึ่งสามารถกู้คืนได้ผ่าน legacy modals (appraise/accept ทีละขั้น)
   */
  async quickBuy(
    dto: QuickBuyTradeInDto,
    userId: string,
    userBranchId?: string | null,
    appraisal?: Pick<OnlineAppraisalService, 'prepareQuickBuy'>,
  ) {
    if (!dto.requestId) throw new BadRequestException('กรุณารีเฟรชหน้าเพื่อเริ่มรายการรับซื้อ');
    const effectiveBranch = dto.branchId ?? userBranchId ?? null;
    const payload = { ...dto, branchId: effectiveBranch, userId };
    // Sort every object, preserving nested questionnaire answers. A top-level replacer
    // array silently drops questionKey/choiceIds; primitive legacy DTO hashes stay identical.
    const requestHash = createHash('sha256').update(JSON.stringify(payload, (_key, value: unknown) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value)).digest('hex');
    const replay = await this.prisma.tradeIn.findUnique({ where: { quickBuyRequestId: dto.requestId } });
    if (replay) {
      if (replay.quickBuyRequestedById !== userId || replay.quickBuyRequestHash !== requestHash) {
        throw new ConflictException('รหัสรายการนี้ถูกใช้กับข้อมูลอื่นแล้ว กรุณาตรวจรายการเดิมก่อนเริ่มรับซื้อใหม่');
      }
      return this.replayQuickBuy(replay);
    }
    const computed = dto.answers !== undefined || dto.previewToken !== undefined || dto.deviceEligibilityConfirmed !== undefined;
    if (computed && !appraisal) throw new BadRequestException('ไม่สามารถตรวจผลประเมินรับซื้อได้ กรุณาโหลดหน้าใหม่');
    // Recompute before any seller/device/storage/payout write. Completed retries above
    // return their historical result even if the price table has changed since then.
    const assessment = computed ? await appraisal!.prepareQuickBuy(dto, userId) : null;
    resolveTradeInDeviceOrigin(dto.deviceOrigin, assessment?.data.conditionAnswers);
    // Resolve branch — prefer DTO (explicit pick), fall back to user's home branch.
    // OWNER/cross-branch users have no default branch, so they must pass branchId
    // explicitly; surface a clear error instead of letting accept() fail later.
    const branchId = dto.branchId ?? userBranchId ?? null;
    if (!branchId) {
      throw new BadRequestException(
        'กรุณาเลือกสาขาที่รับซื้อก่อน — บัญชีของคุณไม่ได้ผูกกับสาขาเริ่มต้น',
      );
    }
    if (!Number.isFinite(dto.agreedPrice) || dto.agreedPrice < 0.01 || new Prisma.Decimal(dto.agreedPrice).decimalPlaces() > 2) {
      throw new BadRequestException('ราคารับซื้อต้องอย่างน้อย 0.01 บาท และมีทศนิยมไม่เกิน 2 ตำแหน่ง');
    }
    if (!dto.idCardVerified || !dto.sellerConsentSigned) {
      throw new BadRequestException('กรุณายืนยันการตรวจบัตรและความยินยอมก่อนรับซื้อ');
    }
    this.assertSellerDeclaration(dto);
    await this.assertEvidence(dto, dto.sellerContactId);
    if (!['CASH', 'TRANSFER'].includes(dto.paymentMethod)) {
      throw new BadRequestException('กรุณาเลือกจ่ายเงินสดหรือโอนให้ผู้ขาย');
    }
    if (dto.paymentMethod === 'TRANSFER' &&
      (!dto.transferBankName?.trim() || !dto.transferAccountNumber?.trim() || !dto.transferAccountName?.trim())) {
      throw new BadRequestException('กรุณาระบุธนาคาร เลขบัญชี และชื่อบัญชีผู้ขายที่รับเงิน');
    }
    // Fail before creating an intermediate record when the SHOP funding account is missing.
    await this.shopAccountResolver.resolveOutflowCashAccount(branchId, dto.paymentMethod);

    // ─── Stage 1: Create (PENDING_APPRAISAL) ───
    // ใช้ create() เดิม — validation seller/IMEI dup/ID card upload เกิดที่นี่
    const created = await this.create({
      branchId,
      deviceBrand: assessment?.device.deviceBrand ?? dto.deviceBrand,
      deviceModel: assessment?.device.deviceModel ?? dto.deviceModel,
      deviceStorage: assessment?.device.deviceStorage ?? dto.deviceStorage,
      deviceColor: dto.deviceColor,
      deviceCondition: assessment?.data.deviceCondition ?? dto.deviceCondition,
      imei: dto.imei,
      serialNumber: dto.serialNumber,
      imeiMissingReason: dto.imeiMissingReason,
      serialNumberMissingReason: dto.serialNumberMissingReason,
      estimatedValue: dto.agreedPrice,
      notes: dto.notes,
      sellerContactId: dto.sellerContactId,
      sellerName: dto.sellerName,
      sellerPhone: dto.sellerPhone,
      sellerIdCardNumber: dto.sellerIdCardNumber,
      sellerAddress: dto.sellerAddress,
      idCardPhotoBase64: dto.idCardPhotoBase64,
      idCardSource: dto.idCardSource,
    }, 'BUYBACK', { quickBuyRequestId: dto.requestId, quickBuyRequestHash: requestHash, quickBuyRequestedById: userId,
      ...(assessment ? { quoteBreakdown: assessment.data.quoteBreakdown, conditionAnswers: assessment.data.conditionAnswers,
        basePriceAtAppraisal: assessment.data.basePriceAtAppraisal } : {}) })
      .catch(async (error: unknown) => {
        if (currentDomainAccess()) throw error;
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const existing = await this.prisma.tradeIn.findUnique({ where: { quickBuyRequestId: dto.requestId } });
          if (existing) {
            if (existing.quickBuyRequestedById !== userId || existing.quickBuyRequestHash !== requestHash) {
              throw new ConflictException('รหัสรายการนี้ถูกใช้กับข้อมูลอื่นแล้ว');
            }
            // Only the request which created this row may execute the remaining stages.
            throw new ConflictException({ message: 'รายการนี้กำลังบันทึกอยู่ กรุณาตรวจสถานะรายการเดิม', tradeInId: existing.id });
          }
        }
        throw error;
      });

    try {
      // ─── Stage 2: Appraise (PENDING_APPRAISAL → APPRAISED) ───
      if (assessment) {
        const applied = await this.prisma.tradeIn.updateMany({ where: { id: created.id, status: 'PENDING_APPRAISAL',
          appraisalLocked: false, deletedAt: null, updatedAt: created.updatedAt }, data: { ...assessment.data,
          status: 'APPRAISED', appraisalLocked: true, firstAppraisedAt: new Date(), appraisedById: userId } });
        if (applied.count !== 1) throw new ConflictException('รายการรับซื้อเปลี่ยนแล้ว กรุณาเปิดรายการเดิมเพื่อตรวจสอบ');
      } else {
        await this.appraise(created.id, { offeredPrice: dto.agreedPrice, deviceCondition: dto.deviceCondition || 'B' }, userId);
      }

      // ─── Stage 3: Accept (APPRAISED → ACCEPTED) ───
      // Validation consent + payment + signature เกิดที่นี่
      const accepted = await this.accept(
        created.id,
        {
          deviceOrigin: dto.deviceOrigin,
          acceptedCategory: dto.acceptedCategory,
          idCardVerified: dto.idCardVerified,
          sellerConsentSigned: dto.sellerConsentSigned,
          declarationVersion: dto.declarationVersion,
          paymentMethod: dto.paymentMethod,
          transferBankName: dto.transferBankName,
          transferAccountNumber: dto.transferAccountNumber,
          transferAccountName: dto.transferAccountName,
          sellerSignatureBase64: dto.sellerSignatureBase64,
        },
        userId,
      );

      // ─── Stage 4: Allocate voucher number ───
      const voucher = await this.voucher.allocate(created.id);

      // Re-fetch เพื่อตอบ IMEI warning (create() บันทึก imeiBlacklistResult ให้แล้ว)
      const final = await this.prisma.tradeIn.findUnique({
        where: { id: created.id },
        select: { imeiBlacklistResult: true },
      });

      return {
        id: created.id,
        productId: accepted.productId,
        productStatus: 'PHOTO_PENDING' as const,
        voucherNumber: voucher.voucherNumber,
        voucherDate: voucher.voucherDate,
        imeiWarning: final?.imeiBlacklistResult === 'duplicate',
      };
    } catch (error) {
      if(currentDomainAccess()) throw error;
      const response = error instanceof HttpException ? error.getResponse() : null;
      const detail = typeof response === 'string' ? response
        : response && typeof response === 'object' && 'message' in response ? response.message : null;
      throw new BadRequestException({
        message: `บันทึกรายการ ${created.id} แล้ว แต่ยังทำไม่ครบขั้นตอน${detail ? `: ${detail}` : ''} — เปิดรายละเอียดรายการเดิมเพื่อตรวจสถานะก่อนทำต่อ`,
        tradeInId: created.id,
      });
    }
  }

  async quickBuyStatus(requestId: string, userId: string) {
    const row = await this.prisma.tradeIn.findUnique({ where: { quickBuyRequestId: requestId } });
    if (!row || row.quickBuyRequestedById !== userId) return { found: false as const };
    return { found: true as const, id: row.id, status: row.status, productId: row.productId, voucherNumber: row.voucherNumber };
  }

  private async replayQuickBuy(row: { id: string; status: string; productId: string | null; deletedAt: Date | null; imeiBlacklistResult: string | null }) {
    if (row.deletedAt || !['ACCEPTED', 'COMPLETED'].includes(row.status)) {
      throw new ConflictException({ message: 'มีรายการรับซื้อนี้แล้ว กรุณาเปิดรายการเดิมเพื่อตรวจสถานะก่อนทำต่อ', tradeInId: row.id });
    }
    const voucher = await this.voucher.allocate(row.id);
    return { id: row.id, productId: row.productId, productStatus: 'PHOTO_PENDING' as const,
      voucherNumber: voucher.voucherNumber, voucherDate: voucher.voucherDate,
      imeiWarning: row.imeiBlacklistResult === 'duplicate' };
  }

  // ─── Reject / Complete ────────────────────────────────────
  async reject(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const tradeIn = await tx.tradeIn.findUnique({ where: { id } });
      if (!tradeIn || tradeIn.deletedAt) throw new NotFoundException('ไม่พบรายการเทรดอิน');
      if (tradeIn.status !== 'APPRAISED') {
        throw new BadRequestException('รายการนี้ยังไม่ได้ประเมินราคา');
      }
      return tx.tradeIn.update({ where: { id }, data: { status: 'REJECTED' } });
    });
  }

  async complete(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const tradeIn = await tx.tradeIn.findUnique({ where: { id } });
      if (!tradeIn || tradeIn.deletedAt) throw new NotFoundException('ไม่พบรายการเทรดอิน');
      if (tradeIn.status !== 'ACCEPTED') {
        throw new BadRequestException('รายการนี้ยังไม่ได้ตอบรับ');
      }
      return tx.tradeIn.update({ where: { id }, data: { status: 'COMPLETED' } });
    });
  }
}
