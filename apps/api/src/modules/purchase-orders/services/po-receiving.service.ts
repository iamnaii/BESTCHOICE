import { domainAccessClient, currentDomainAccess } from '../../employee-access/access-execution-context';
import { NotFoundException, BadRequestException, ConflictException, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { GoodsReceivingDto, DirectReceiveDto } from '../dto/create-po.dto';
import { buildProductName } from './po-product-naming.util';
import {
  SUPPLIER_TERMS_SELECT,
  assertPoNetNotNegative,
  computePoAmounts,
  resolvePaymentTerms,
} from './po-amounts.util';
import { poLineCosts, poUnitCostAt } from './po-unit-cost.util';
import { poLineVats } from './po-unit-vat.util';
import {
  RECEIVING_PERIOD_TODO_TAG,
  receivingCategory,
  receivingPeriodTodoKey,
  receivingPostingCandidates,
} from './receiving-acceptance-journal';
import {
  SupplierDoc,
  isPeriodClosedForBackdating,
  normalizeDocNumber,
  normalizeSupplierDoc,
  parseSupplierDocDate,
  supplierDocMetadata,
  supplierDocRef,
} from './supplier-doc.util';
import { bangkokCalendarParts, bangkokDateString } from '../../../utils/date.util';
import { formatDateShort, formatMonthName } from '../../../utils/thai-date.util';
import { d } from '../../../utils/decimal.util';
import { validatePeriodOpen } from '../../../utils/period-lock.util';
import {
  ShopGoodsReceivingTemplate,
  ShopGoodsReceivingUnit,
} from '../../journal/cpa-templates/shop-goods-receiving.template';
import { ShopAccountResolver } from '../../journal/shop-account-resolver.service';
import { CompanyResolverService } from '../../journal/company-resolver.service';
import { SupplierPaymentService } from './supplier-payment.service';
import { ensureDepositRejectTodo } from './po-deposit-reject-todo';
import { assertProductNotHeld } from '../../products/product-hold.util';
import { resolveBookedInventory } from '../../inventory/booked-inventory.util';
import { loadVatRateDecimal } from '../../../utils/vat-rate.util';
import { generateGRNumber, generatePONumber } from '../../../utils/sequence.util';
import { syncPriceRowsFromColumns } from '../../../utils/product-price-sync.util';
import { anglesComplete, pickAnglePhotos } from '../../quality-control/photo-angles.util';
import {
  fillFinancePriceFromTemplate,
  resolveHasWarranty,
  syncFinancePriceRow,
  templateKeyOf,
} from '../../../utils/product-finance-price.util';
import { autofillProductPriceFromTemplate } from '../../../utils/product-price-autofill.util';

/**
 * ไทย/นอก บังคับทีละเครื่อง (คำตัดสินเจ้าของ 2026-12-04 "เลือกเครื่องใครเครื่องมัน") — ทุกหน่วยที่ตรวจผ่าน
 * (`PASS`) ที่ไม่ใช่อุปกรณ์เสริมต้องมี `deviceOrigin` · ไม่ผ่าน (`REJECT`) ไม่เข้าคลังจึงไม่ต้องเลือก ·
 * ราคากลาง GFIN ต่างกันตามไทย/นอก (`gfinAllowanceFactor`) ⇒ ว่าง = ราคาไฟแนนซ์ผิดตั้งแต่เข้าคลัง
 */
export function assertDeviceOriginChosen(
  items: ReadonlyArray<{
    poItemId: string;
    status: string;
    deviceOrigin?: string | null;
    imeiSerial?: string;
    serialNumber?: string;
  }>,
  poItems: ReadonlyArray<{ id: string; category: string | null; brand: string | null; model: string | null }>,
): void {
  for (const item of items) {
    if (item.status !== 'PASS' || item.deviceOrigin) continue;
    const poItem = poItems.find((p) => p.id === item.poItemId);
    if (!poItem || receivingCategory(poItem.category) === 'ACCESSORY') continue;
    const name = [poItem.brand, poItem.model].filter(Boolean).join(' ') || 'เครื่อง';
    const id = item.imeiSerial?.trim()
      ? ` IMEI ${item.imeiSerial.trim()}`
      : item.serialNumber?.trim()
        ? ` S/N ${item.serialNumber.trim()}`
        : '';
    throw new BadRequestException(
      `${name}${id} ยังไม่ได้เลือกเครื่องไทย หรือ เครื่องนอก — เลือกในช่อง "ไทย / นอก" ของตารางตรวจรับ แล้วบันทึกอีกครั้ง`,
    );
  }
}

/** Journal dependencies handed in by the PurchaseOrdersService facade (Nest-managed). */
export interface PoReceivingJournalDeps {
  goodsReceivingTemplate: ShopGoodsReceivingTemplate;
  shopAccountResolver: ShopAccountResolver;
  companyResolver: CompanyResolverService;
  /** ก้อน 2 (2026-10-05) — หักมัดจำเข้าเจ้าหนี้อัตโนมัติตอนรับของ */
  supplierPayments: SupplierPaymentService;
}

/**
 * Inventory-mutating goods-receiving flows. Owns the 2 write transactions:
 *  - goodsReceiving() — Serializable $transaction (per-unit IMEI/photo flow) +
 *                       รายการบัญชีรับสินค้าเข้าฝั่ง SHOP ใน tx เดียวกัน (2026-09-29)
 *  - rejectQC()       — $transaction (ตัดเครื่องที่ยังรอถ่ายรูปออกจากคลัง)
 *
 * Each $transaction callback lives WHOLE inside a single method — the tx client
 * is closure-bound and never crosses a service boundary, so the Serializable
 * isolation + re-read + ceiling-check + product-create + POItem.update +
 * PO-status-recompute pipeline stays intact.
 *
 * Plain class (not @Injectable) — constructed internally by the
 * PurchaseOrdersService facade.
 */
export class PoReceivingService {
  // Fix round 1 [Important 1]: plain class (not @Injectable, see class doc above) —
  // constructed via `new`, so NestJS DI never populates a Logger for us; instantiate
  // one module-scope like other plain classes in this codebase do.
  private readonly logger = new Logger('PoReceiving');

  /**
   * Prisma ตัด interactive transaction ที่ 5 วินาทีเป็นค่าเริ่มต้น และ P2028 ไม่อยู่ในรายการ retry —
   * ใบรับของใบใหญ่ (อุปกรณ์เสริมหนึ่งแถวต่อชิ้น) + รายการบัญชี จึงตั้งเวลาเองเหมือน
   * stock-transfer / contract-lifecycle
   */
  private static readonly RECEIVE_TX_OPTIONS = {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    timeout: 30_000,
  } as const;

  private get prisma(): PrismaService { return domainAccessClient(this.basePrisma); }

  constructor(
    private basePrisma: PrismaService,
    private journal: PoReceivingJournalDeps,
  ) {}

  /**
   * New goods receiving flow with IMEI/Serial/photos/pass-reject per unit
   *
   * T5-C16: wrapped in Serializable transaction — two concurrent GR batches
   * cannot both pass the `totalReceived > quantity` ceiling check against
   * stale in-memory receivedQty. Ceiling is recomputed from SUM() of all
   * POItem rows by id inside the tx so no cached copy is trusted.
   */
  async goodsReceiving(id: string, dto: GoodsReceivingDto, userId: string) {
    const doc = normalizeSupplierDoc(dto);
    const MAX_ATTEMPTS = 3;
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await this.prisma.$transaction(
          async (tx) => this.runReceiveInTx(tx, id, dto, userId, doc),
          PoReceivingService.RECEIVE_TX_OPTIONS,
        );
        // ห้าม throw (จับเองทั้งหมด) — การรับของ commit แล้ว ห้ามตกไปที่ retry ด้านล่างแล้วรับซ้ำ
        return { ...result, accountingNotified: await this.alertIfDocPeriodClosed(result, userId) };
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (!currentDomainAccess() && (code === 'P2002' || code === 'P2034') && attempt < MAX_ATTEMPTS) continue;
        throw e;
      }
    }
  }

  /**
   * Shared per-unit receiving pipeline. Runs INSIDE a caller-provided
   * Serializable tx (standard goodsReceiving OR direct-receive auto-PO).
   * Closure-bound tx — never crosses a service boundary. T5-C16 ceiling
   * re-read + IMEI dup guard + product create + POItem.update + status
   * recompute all live here, unchanged.
   */
  private async runReceiveInTx(
    tx: Prisma.TransactionClient,
    id: string,
    dto: GoodsReceivingDto,
    userId: string,
    doc: SupplierDoc,
  ) {
    const po = await tx.purchaseOrder.findUnique({
      where: { id },
      include: { items: true, supplier: true },
    });

    if (!po || po.deletedAt) throw new NotFoundException('ไม่พบใบสั่งซื้อ');
    if (!['APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      throw new BadRequestException('PO นี้ไม่อยู่ในสถานะที่สามารถรับสินค้าได้ (ต้อง APPROVED, ORDERED หรือ PARTIALLY_RECEIVED)');
    }
    assertDeviceOriginChosen(dto.items, po.items);

    // ต้นทุนต่อหน่วย = ส่วนแบ่งของยอดสุทธิที่ต้องจ่ายผู้จัดจำหน่าย (รวม VAT หลังส่วนลดท้ายบิล)
    // — คำตอบฝ่ายบัญชี 2026-09-29 ข้อ ข2 + ข5
    const costLines = po.items.filter((i) => !i.deletedAt);
    const lineCosts = poLineCosts({ netAmount: this.resolveNetAmount(po, costLines), lines: costLines });
    // ก้อน 5 — ภาษีซื้อต่อหน่วย: ปัน vatAmount ของใบสั่งซื้อตามสัดส่วนราคา (ฝ่ายบัญชี 2.2) · ไม่จด VAT = 0 ทุกหน่วย
    const lineVats = poLineVats({ vatAmount: d(po.vatAmount), lines: costLines });

    // Managed execution pins the destination which was resolved and locked.
    const receivingBranchId = currentDomainAccess()?.receivingBranchId;
    if (currentDomainAccess() && !receivingBranchId) throw new BadRequestException('ไม่พบคลังที่ผ่านการตรวจสิทธิ์');
    // Find main warehouse branch
    let mainWarehouse = await tx.branch.findFirst({
      where: { ...(receivingBranchId ? { id: receivingBranchId } : { isMainWarehouse: true }), isActive: true, deletedAt: null },
    });
    if (!mainWarehouse && !receivingBranchId) {
      // Fallback: use first active branch
      mainWarehouse = await tx.branch.findFirst({
        where: { isActive: true, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      });
    }
    if (!mainWarehouse) {
      throw new BadRequestException('ไม่พบคลังกลาง กรุณาตั้งค่าสาขาคลังกลางก่อน');
    }

    // Generate GR number inside the serializable tx; @unique is the backstop.
    const grNumber = await generateGRNumber(tx);
    const receiving = await tx.goodsReceiving.create({
      data: {
        grNumber,
        poId: id,
        receivedById: userId,
        receivedBranchId: mainWarehouse.id,
        notes: dto.notes,
        supplierDocType: doc.type,
        supplierDocNumber: doc.number,
        supplierDocDate: doc.date,
      },
    });

    const passedProducts: Awaited<ReturnType<typeof tx.product.update>>[] = [];
    const rejectedItems: Awaited<ReturnType<typeof tx.goodsReceivingItem.create>>[] = [];

    // Group items by poItemId to count per PO item
    const countByPoItem: Record<string, number> = {};
    for (const item of dto.items) {
      if (item.status === 'PASS') {
        countByPoItem[item.poItemId] = (countByPoItem[item.poItemId] || 0) + 1;
      }
    }

    // T5-C16: Re-read POItem rows inside the serializable tx to get the
    // authoritative receivedQty at this instant. Any parallel GR batch
    // that committed before us will be visible here; any that commits
    // after us will be serialized and retry. `countByPoItem` inside this
    // batch is already aggregated to avoid double-counting when the same
    // poItemId appears twice in dto.items.
    const freshPoItems = await tx.pOItem.findMany({
      where: { id: { in: Object.keys(countByPoItem) } },
      select: { id: true, quantity: true, receivedQty: true, brand: true, model: true },
    });
    const freshByPoItem = new Map(freshPoItems.map((p) => [p.id, p]));

    // Validate quantities using fresh DB rows (not cached po.items)
    for (const [poItemId, passCount] of Object.entries(countByPoItem)) {
      const fresh = freshByPoItem.get(poItemId);
      if (!fresh) throw new NotFoundException(`ไม่พบรายการ PO: ${poItemId}`);

      const totalReceived = fresh.receivedQty + passCount;
      if (totalReceived > fresh.quantity) {
        throw new BadRequestException(
          `จำนวนรับเกิน: ${fresh.brand ?? ''} ${fresh.model ?? ''} (สั่ง ${fresh.quantity}, รับแล้ว ${fresh.receivedQty}, กำลังรับ ${passCount})`,
        );
      }
    }

    // Validate duplicate IMEI/Serial in this batch
    const imeiList = dto.items
      .filter((i) => i.status === 'PASS' && i.imeiSerial)
      .map((i) => i.imeiSerial!);
    const uniqueImeis = new Set(imeiList);
    if (uniqueImeis.size !== imeiList.length) {
      throw new BadRequestException('พบ IMEI ซ้ำกันในรายการที่กำลังรับเข้า');
    }

    // Validate IMEI not already exists in system (include soft-deleted due to DB unique constraint)
    if (imeiList.length > 0) {
      const existingProducts = await tx.product.findMany({
        where: { imeiSerial: { in: imeiList } },
        select: { imeiSerial: true, name: true, deletedAt: true },
      });
      if (existingProducts.length > 0) {
        const dupes = existingProducts.map((p) => {
          const suffix = p.deletedAt ? ' [ตัดจำหน่ายแล้ว]' : '';
          return `${p.imeiSerial} (${p.name}${suffix})`;
        }).join(', ');
        throw new BadRequestException(`IMEI ซ้ำกับสินค้าที่มีในระบบแล้ว: ${dupes}`);
      }
    }

    const unitCosts = this.resolveUnitCosts(lineCosts, po.items, dto.items, freshByPoItem);
    const unitVats = this.resolveUnitCosts(lineVats, po.items, dto.items, freshByPoItem);
    // ลงบัญชีตอนรับของเฉพาะหน่วยที่เข้าคลังทันที — หน่วยที่รอถ่ายรูปลงตอนผ่านเข้าคลัง
    // (ReceivingAcceptanceJournal) ตามคำตอบฝ่ายบัญชี 2026-09-30 ข้อ 8
    const journalUnits: ShopGoodsReceivingUnit[] = [];
    const bookedReceivingItemIds: string[] = [];
    let unitsAwaitingStockEntry = 0;

    // Process each item
    for (const [index, item] of dto.items.entries()) {
      const poItem = po.items.find((i) => i.id === item.poItemId);
      if (!poItem) throw new NotFoundException(`ไม่พบรายการ PO: ${item.poItemId}`);

      if (item.status === 'PASS') {
        // Build product name from PO item details
        const productCategory = receivingCategory(poItem.category);
        const productName = buildProductName(poItem, productCategory);

        // Create product for passed items
        // PHONE_NEW / ACCESSORY → IN_STOCK (เข้าคลังได้เลย)
        // PHONE_USED → ถ่ายรูป 6 มุมได้ตั้งแต่หน้ารับสินค้า (คำสั่งเจ้าของ 2026-09-07):
        //   ครบ 6 มุม + มีราคาขายในใบเดียวกัน → IN_STOCK ทันที (ไม่ผ่านคิว)
        //   ไม่ครบ / ไม่มีราคา          → PHOTO_PENDING (คิว "รอถ่ายรูป" — มุมที่ถ่ายแล้วถูกเก็บไว้)
        // ประตูนี้จงใจไม่ผ่าน product-enter-stock.util เหมือนของใหม่ — ราคาถูกตั้งในใบรับของ
        // ใบเดียวกัน ไม่มีราคาเก่าค้างให้ต้องยืนยัน (ดู .claude/rules/database.md)
        const anglePhotos = productCategory === 'PHONE_USED' ? pickAnglePhotos(item.anglePhotos) : {};
        const pricedOnReceipt =
          (item.sellingPrice !== undefined && item.sellingPrice > 0) ||
          (item.installmentPrice !== undefined && item.installmentPrice > 0);
        const initialStatus =
          productCategory !== 'PHONE_USED' || (anglesComplete(anglePhotos) && pricedOnReceipt)
            ? 'IN_STOCK'
            : 'PHOTO_PENDING';
        const product = await tx.product.create({
          data: {
            name: productName,
            brand: poItem.brand || '',
            model: poItem.model || '',
            color: poItem.color || null,
            storage: poItem.storage || null,
            category: productCategory,
            costPrice: unitCosts.get(index)!,
            supplierId: po.supplierId,
            poId: po.id,
            branchId: mainWarehouse!.id,
            status: initialStatus,
            imeiSerial: item.imeiSerial || null,
            serialNumber: item.serialNumber || null,
            photos: item.photos || [],
            batteryHealth: item.batteryHealth ?? null,
            deviceOrigin: item.deviceOrigin ?? null,
            shopWarrantyDays: item.shopWarrantyDays ?? null,
            warrantyTerms: item.warrantyTerms?.trim() || null,
            warrantyExpired: item.warrantyExpired ?? null,
            warrantyExpireDate: item.warrantyExpireDate ? new Date(item.warrantyExpireDate) : null,
            hasBox: item.hasBox ?? null,
            checklistResults: item.checklistResults ? (item.checklistResults as unknown as Prisma.InputJsonValue) : undefined,
            accessoryType: poItem.accessoryType || null,
            accessoryBrand: poItem.accessoryBrand || null,
          },
        });

        // รูป 6 มุมที่ถ่ายตอนรับ → แถว ProductPhoto ของเครื่อง (ครบ = isCompleted เหมือนกดยืนยันที่คิว)
        if (Object.keys(anglePhotos).length > 0) {
          await tx.productPhoto.create({
            data: {
              productId: product.id,
              ...anglePhotos,
              isCompleted: anglesComplete(anglePhotos),
              uploadedById: userId,
            },
          });
        }

        // B0 §2.1: ราคาขายที่กรอกตอนรับเข้า = ราคาเงินสดของเครื่อง (คอลัมน์คือแหล่งจริง);
        // 2026-09-07 ร้านขายสองราคา — ราคาผ่อนที่กรอกมาด้วยลง installmentPrice ทางเดียวกัน
        const keyedPrices: { cashPrice?: Prisma.Decimal; installmentPrice?: Prisma.Decimal } = {};
        if (item.sellingPrice && item.sellingPrice > 0) keyedPrices.cashPrice = new Prisma.Decimal(item.sellingPrice);
        if (item.installmentPrice && item.installmentPrice > 0) {
          keyedPrices.installmentPrice = new Prisma.Decimal(item.installmentPrice);
        }
        if (keyedPrices.cashPrice || keyedPrices.installmentPrice) {
          await tx.product.update({ where: { id: product.id }, data: keyedPrices });
          await syncPriceRowsFromColumns(tx, product.id, keyedPrices);
        } else {
          // ไม่ได้กรอกราคา → เติมจากตารางราคากลาง (ครอบ direct-receive ที่ delegate เข้ามาที่นี่)
          //
          // Fix round 1 [Important 2]: autofill เป็น "ของประดับ" ไม่ใช่ path การเงินหลัก —
          // ห้าม fail-hard rollback การรับเข้าทั้ง batch เพราะ template lookup พัง เครื่องไม่มี
          // ราคาตั้งต้น (กรอกทีหลังได้) ดีกว่ารับเข้าไม่ได้เลย. ห้าม swallow P2002/P2034 —
          // 2 โค้ดนี้ต้องหลุดขึ้นไปให้ retry loop ใน goodsReceiving() จับแล้ว retry ทั้ง tx
          // เหมือนเดิม (ไม่งั้น retry-on-conflict ที่มีอยู่แล้วจะไม่ทำงาน)
          try {
            await autofillProductPriceFromTemplate(
              tx,
              {
                productId: product.id,
                deviceOrigin: product.deviceOrigin,
                brand: product.brand,
                model: product.model,
                storage: product.storage,
                category: product.category,
                hasWarranty: resolveHasWarranty(product),
                currentCashPrice: null,
              },
              this.logger,
            );
          } catch (e) {
            const code = (e as { code?: string })?.code;
            if (code === 'P2002' || code === 'P2034') throw e;
            this.logger.error(
              `[autofill] product=${product.id} ข้ามการเติมราคาอัตโนมัติ — เกิด error ระหว่างเรียก autofillProductPriceFromTemplate (รับเข้าต่อได้ปกติ ไม่มีราคาตั้งต้นให้กรอกทีหลัง): ${e instanceof Error ? e.message : String(e)}`,
            );
          }
        }

        // สเปค 2026-11-19 ข้อ 3.2: ราคาขาย GFIN เป็นขั้นของตัวเอง — เติมแม้กรอกราคาขายตอนรับมาแล้ว
        // 2026-12-03 (ตรวจรับเป็นตาราง): หน้าจอแสดงราคา GFIN จากราคากลางให้แก้ได้ — กรอกมา (> 0) = ใช้ค่าที่กรอก
        // ไม่กรอก = เติมจากราคากลางตามเดิม
        // fail-soft เหมือนตัวเติมราคา แต่ปล่อย P2002/P2034 ขึ้นไปให้ retry loop ของ goodsReceiving()
        try {
          if (item.financePrice !== undefined && item.financePrice > 0) {
            const financePrice = new Prisma.Decimal(item.financePrice);
            await tx.product.update({ where: { id: product.id }, data: { financePrice } });
            await syncFinancePriceRow(tx, product.id, financePrice);
          } else {
            await fillFinancePriceFromTemplate(tx, product.id, templateKeyOf(product));
          }
        } catch (e) {
          const code = (e as { code?: string })?.code;
          if (code === 'P2002' || code === 'P2034') throw e;
          this.logger.error(
            `[finance-price] product=${product.id} ข้ามการเติมราคาขาย GFIN (รับเข้าต่อได้ปกติ): ${e instanceof Error ? e.message : String(e)}`,
          );
        }

        // Create receiving item linked to product
        const receivingItem = await tx.goodsReceivingItem.create({
          data: {
            receivingId: receiving.id,
            poItemId: item.poItemId,
            imeiSerial: item.imeiSerial,
            serialNumber: item.serialNumber,
            photos: item.photos || [],
            status: 'PASS',
            productId: product.id,
            receivedCost: unitCosts.get(index)!,
            receivedVat: unitVats.get(index)!,
            batteryHealth: item.batteryHealth ?? null,
            warrantyExpired: item.warrantyExpired ?? null,
            warrantyExpireDate: item.warrantyExpireDate ? new Date(item.warrantyExpireDate) : null,
            hasBox: item.hasBox ?? null,
            checklistResults: item.checklistResults ? (item.checklistResults as unknown as Prisma.InputJsonValue) : undefined,
          },
        });

        passedProducts.push(product);
        if (initialStatus === 'IN_STOCK') {
          journalUnits.push({
            productId: product.id,
            inventoryAccountCode: this.journal.shopAccountResolver.resolveProductAccounts(productCategory).inventoryAccountCode,
            payableAccountCode: this.journal.shopAccountResolver.resolveSupplierPayableAccount(productCategory),
            cost: unitCosts.get(index)!,
          });
          bookedReceivingItemIds.push(receivingItem.id);
        } else {
          unitsAwaitingStockEntry += 1;
        }
      } else {
        // Create receiving item for rejected items (no product created)
        const rejectedItem = await tx.goodsReceivingItem.create({
          data: {
            receivingId: receiving.id,
            poItemId: item.poItemId,
            imeiSerial: item.imeiSerial,
            serialNumber: item.serialNumber,
            photos: item.photos || [],
            status: 'REJECT',
            rejectReason: item.rejectReason,
            defectReason: item.defectReason ?? null,
            // 2026-12-03: เครื่องไม่ผ่านเก็บผลตรวจรายข้อ (ข้อที่ติ๊กว่าไม่ผ่าน) ไว้เป็นหลักฐานคืนผู้ขาย
            checklistResults: item.checklistResults ? (item.checklistResults as unknown as Prisma.InputJsonValue) : undefined,
          },
        });

        rejectedItems.push(rejectedItem);
      }
    }

    // T5-C16: Update PO item received quantities using fresh values
    // (not cached po.items which could be stale against a parallel tx).
    for (const [poItemId, passCount] of Object.entries(countByPoItem)) {
      const fresh = freshByPoItem.get(poItemId)!;
      await tx.pOItem.update({
        where: { id: poItemId },
        data: { receivedQty: fresh.receivedQty + passCount },
      });
    }

    // Check if all items fully received
    const updatedPO = await tx.purchaseOrder.findUnique({
      where: { id },
      include: { items: true },
    });

    const allReceived = updatedPO!.items.every((item) => item.receivedQty >= item.quantity);
    const newStatus = allReceived ? 'FULLY_RECEIVED' : 'PARTIALLY_RECEIVED';

    await tx.purchaseOrder.update({
      where: { id },
      data: { status: newStatus },
    });

    // วันที่ลงบัญชี (ข3): วันที่ในเอกสาร → งวดของวันนั้นปิดแล้ว (ตามสถานะงวด ไม่มีช่วงผ่อนผัน) = วันที่รับของแทน (แบบ ข).
    // เช็คแม้ไม่มีหน่วยให้ลงตอนนี้ — หน่วยที่รอถ่ายรูปจะลงวันที่รับของเหมือนกัน (`receivingPostingCandidates`)
    const shopCompanyId = await this.journal.companyResolver.getShopCompanyId(tx);
    const [preferredDate, receiveDate] = receivingPostingCandidates(receiving);
    const docPeriodClosed = doc.date !== null && (await isPeriodClosedForBackdating(tx, preferredDate, shopCompanyId));
    const journalPostedAt = docPeriodClosed ? receiveDate : preferredDate;
    const posted = await this.postReceivingJournal(tx, {
      receivingId: receiving.id,
      grNumber,
      poId: id,
      poNumber: po.poNumber,
      supplierId: po.supplierId,
      supplierName: po.supplier.name,
      units: journalUnits,
      postedAt: journalPostedAt,
      shopCompanyId,
      postedOnReceiveDate: docPeriodClosed,
      doc,
    });
    // แจ้งเฉพาะเมื่อมีรายการที่ลง (หรือจะลงตอนเข้าคลัง) ด้วยวันอื่นจริง — ตรวจไม่ผ่านทั้งใบ / ของแถมต้นทุนศูนย์ = ไม่มีอะไรต้องบอก
    const supplierDocPeriodClosed = docPeriodClosed && (posted !== null || unitsAwaitingStockEntry > 0);
    if (posted && bookedReceivingItemIds.length > 0) {
      await tx.goodsReceivingItem.updateMany({
        where: { id: { in: bookedReceivingItemIds } },
        data: { journalEntryId: posted.journalEntryId },
      });
    }
    // ก้อน 2 (ข้อสมมติ ค): มัดจำที่จ่ายไว้ก่อนรับของ หักเข้าเจ้าหนี้ที่เพิ่งตั้ง ใน tx เดียวกัน วันเดียวกับรายการรับของ —
    // ไม่มีมัดจำ = null · หน่วยที่รอถ่ายรูปหักตอนผ่านเข้าคลัง (ReceivingAcceptanceJournal)
    const depositApplied = posted
      ? await this.journal.supplierPayments.applyDepositInTx(tx, id, {
          receivingId: receiving.id,
          grNumber,
          postedAt: journalPostedAt,
          userId,
        })
      : null;

    return {
      receivingId: receiving.id,
      grNumber,
      poId: id,
      status: newStatus,
      passed: passedProducts.length,
      rejected: rejectedItems.length,
      products: passedProducts,
      mainWarehouse: mainWarehouse!.name,
      journalEntryNo: posted?.entryNo ?? null,
      /** มัดจำที่ถูกหักเข้าเจ้าหนี้ในการรับครั้งนี้ (null = ใบนี้ไม่มีมัดจำค้าง) */
      depositApplied: depositApplied ? { amount: depositApplied.amount, journalEntryNo: depositApplied.journalEntryNo } : null,
      /** หน่วยที่รอถ่ายรูป — ลงบัญชีรับเข้าคลังตอนผ่านเข้าคลัง ไม่ใช่ตอนนี้ */
      unitsAwaitingStockEntry,
      receivedAt: receiving.createdAt,
      supplierDocType: doc.type,
      supplierDocNumber: doc.number,
      supplierDocDate: doc.date,
      /**
       * งวดของวันที่ในเอกสารปิดแล้ว และมีรายการที่ลง (หรือจะลงตอนเข้าคลัง) ด้วยวันที่รับของแทน — หน้าจอบอกผู้ใช้ +
       * แจ้งฝ่ายบัญชีหลัง commit (`accountingNotified` บอกว่าสร้างงานแจ้งสำเร็จไหม)
       */
      supplierDocPeriodClosed,
      /** วันที่ของรายการบัญชีรับสินค้า (null = ไม่มีรายการตอนนี้) */
      journalPostedAt: posted ? journalPostedAt : null,
    };
  }

  /**
   * ยอดสุทธิที่ใช้ปันต้นทุน = มูลค่าของรายการ − ส่วนลดก่อน VAT + VAT − ส่วนลดหลัง VAT (สูตรเดียวกับ
   * computePoAmounts) คิดจาก "องค์ประกอบ" ที่เก็บไว้ ไม่ใช่เชื่อคอลัมน์ `netAmount` ตรง ๆ:
   * คอลัมน์นั้นเพิ่มทีหลังด้วยค่าเริ่มต้น 0 และแถวที่สร้างข้าม service (seed / ข้อมูลเก่า) ไม่ได้ตั้งค่า —
   * ถ้าเชื่อ 0 ต้นทุนของทุกเครื่องจะเป็นศูนย์และไม่มีรายการบัญชีโดยไม่มีใครรู้ (ผลตรวจทาน 2026-09-29).
   * แถวปกติสองค่าตรงกันเสมอ (ยอดของใบสั่งซื้อแก้ไม่ได้หลังสร้าง); ไม่ตรง = เตือนใน log แล้วใช้ค่าที่คิดได้
   *
   * ยอดสุทธิติดลบสร้างไม่ได้แล้ว (assertPoNetNotNegative) — ด่านนี้เหลือไว้สำหรับแถวเก่า
   */
  private resolveNetAmount(
    po: {
      poNumber: string;
      netAmount?: Prisma.Decimal | null;
      discount?: Prisma.Decimal | null;
      vatAmount?: Prisma.Decimal | null;
      discountAfterVat?: Prisma.Decimal | null;
    },
    lines: { quantity: number; unitPrice: Prisma.Decimal }[],
  ): Prisma.Decimal {
    const itemsValue = lines.reduce((sum, line) => sum.add(d(line.unitPrice).mul(line.quantity)), new Prisma.Decimal(0));
    const net = itemsValue.sub(d(po.discount)).add(d(po.vatAmount)).sub(d(po.discountAfterVat));
    if (net.lt(0)) {
      throw new BadRequestException(
        `ใบสั่งซื้อ ${po.poNumber} มียอดสุทธิติดลบ (ส่วนลดมากกว่ามูลค่าสินค้า) จึงคำนวณต้นทุนต่อเครื่องไม่ได้ — ` +
          'ถ้าใบนี้ยังไม่เคยรับของ ให้กดปุ่ม "ยกเลิก PO" ในหน้ารายละเอียดใบสั่งซื้อแล้วสร้างใบใหม่ด้วยส่วนลดที่ถูกต้อง ' +
          'ถ้ารับของไปบางส่วนแล้ว กรุณาแจ้งผู้ดูแลระบบ',
      );
    }
    if (d(po.netAmount).sub(net).abs().gt('0.01')) {
      this.logger.warn(
        `[receiving] ${po.poNumber}: netAmount ที่เก็บไว้ ${d(po.netAmount).toFixed(2)} ไม่ตรงกับยอดที่คิดจากองค์ประกอบ ` +
          `${net.toFixed(2)} — ใช้ยอดที่คิดจากองค์ประกอบปันต้นทุน`,
      );
    }
    return net;
  }

  /**
   * ต้นทุนของแต่ละหน่วยที่ตรวจผ่านในใบรับของนี้ (key = ลำดับใน dto.items).
   *
   * หน่วยที่ตรวจผ่านเป็นลำดับที่ k ของรายการ (นับต่อจากที่รับไปแล้วในใบก่อนหน้า) ได้ต้นทุนของ
   * หน่วยที่ k จาก po-unit-cost.util — ไม่ขึ้นกับว่ารับกี่ครั้งหรือรับรายการไหนก่อน.
   * หน่วยที่ตรวจไม่ผ่านไม่กินลำดับ (receivedQty นับเฉพาะหน่วยที่ผ่าน).
   * ใช้กับภาษีซื้อต่อหน่วยด้วย (ก้อน 5) — ส่ง Map จาก poLineVats แทน poLineCosts.
   */
  private resolveUnitCosts(
    lineCosts: Map<string, Prisma.Decimal>,
    poItems: { id: string; quantity: number; receivedQty: number }[],
    dtoItems: GoodsReceivingDto['items'],
    freshByPoItem: Map<string, { receivedQty: number }>,
  ): Map<number, Prisma.Decimal> {
    const costs = new Map<number, Prisma.Decimal>();
    const passedInBatch = new Map<string, number>();
    for (const [index, item] of dtoItems.entries()) {
      if (item.status !== 'PASS') continue;
      const poItem = poItems.find((i) => i.id === item.poItemId);
      const lineCost = lineCosts.get(item.poItemId);
      if (!poItem || !lineCost) throw new NotFoundException(`ไม่พบรายการ PO: ${item.poItemId}`);
      const receivedBefore = freshByPoItem.get(poItem.id)?.receivedQty ?? poItem.receivedQty;
      const seen = passedInBatch.get(poItem.id) ?? 0;
      passedInBatch.set(poItem.id, seen + 1);
      costs.set(index, poUnitCostAt(lineCost, poItem.quantity, receivedBefore + seen + 1));
    }
    return costs;
  }

  /**
   * Dr สินค้าคงคลัง / Cr เจ้าหนี้ผู้จัดจำหน่าย — โพสต์ใน tx เดียวกับการรับของ (รายการบัญชีพัง =
   * การรับของไม่เกิด). `createAndPost` ไม่ตรวจงวดบัญชีเอง จึงตรวจที่นี่ด้วยบริษัท SHOP.
   * ไม่มีหน่วยที่เข้าคลังทันที = ไม่มีรายการ (คืน null)
   */
  private async postReceivingJournal(
    tx: Prisma.TransactionClient,
    input: {
      receivingId: string;
      grNumber: string;
      poId: string;
      poNumber: string;
      supplierId: string;
      supplierName: string;
      units: ShopGoodsReceivingUnit[];
      postedAt: Date;
      shopCompanyId: string;
      postedOnReceiveDate: boolean;
      doc: SupplierDoc;
    },
  ): Promise<{ entryNo: string; journalEntryId: string } | null> {
    if (input.units.length === 0) return null;
    // วันที่รับของอยู่ในงวดที่ปิดด้วย = ปฏิเสธตามเดิม (ไม่มีวันถัดไปให้ข้าม)
    await validatePeriodOpen(tx, input.postedAt, input.shopCompanyId);
    return this.journal.goodsReceivingTemplate.execute(
      {
        idempotencyKey: `shop-goods-receiving:${input.receivingId}`,
        receivingId: input.receivingId,
        grNumber: input.grNumber,
        poId: input.poId,
        poNumber: input.poNumber,
        supplierId: input.supplierId,
        supplierName: input.supplierName,
        units: input.units,
        postedAt: input.postedAt,
        postedOnReceiveDate: input.postedOnReceiveDate,
        supplierDocRef: supplierDocRef(input.doc),
        supplierDocMetadata: supplierDocMetadata(input.doc),
      },
      tx,
    );
  }

  /**
   * แบบ ข (เจ้าของเคาะ 2026-10-01): งวดของวันที่ในเอกสารปิดแล้ว — รับของได้ ลงบัญชีวันที่รับของแทน และ "แจ้งฝ่ายบัญชีให้ทราบ"
   * = งานในหน้า "งานของทีม" (`/todos`) หนึ่งใบต่อใบรับของ (ช่องทางเดียวกับส่วนต่างปิดยอดเงินสด). เรียก **หลัง commit** และห้าม
   * throw — ของรับเข้าแล้ว การเตือนพังต้องไม่ทำให้ผู้ใช้เห็นว่ารับของไม่สำเร็จ
   * Managed access joins the owning transaction: the Todo is durable on commit;
   * an insert failure must abort that transaction, not continue it after a DB error.
   */
  private async alertIfDocPeriodClosed(
    result: {
      grNumber: string;
      poId: string;
      receivedAt: Date;
      journalEntryNo: string | null;
      unitsAwaitingStockEntry: number;
      supplierDocPeriodClosed: boolean;
      supplierDocType: SupplierDoc['type'];
      supplierDocNumber: string | null;
      supplierDocDate: Date | null;
    },
    userId: string,
  ): Promise<boolean> {
    if (!result.supplierDocPeriodClosed || !result.supplierDocDate) return false;
    try {
      const docDate = result.supplierDocDate;
      const month = `${formatMonthName(docDate)} ${bangkokCalendarParts(docDate).year + 543}`;
      const ref = supplierDocRef({ type: result.supplierDocType, number: result.supplierDocNumber }) ?? 'เอกสารผู้จัดจำหน่าย';
      // ผลลัพธ์ของรับตามใบสั่งซื้อไม่มีเลขใบสั่งซื้อ (หน้าจอใช้ poNumber บอกว่าเป็นรับเข้าตรง) — อ่านเฉพาะกรณีแจ้งเตือนที่เกิดไม่บ่อย
      const po = await this.prisma.purchaseOrder.findUnique({ where: { id: result.poId }, select: { poNumber: true } });
      await this.prisma.todo.create({
        data: {
          title: `รับสินค้า ${result.grNumber} ลงบัญชีวันที่รับของแทนวันที่ในเอกสาร (งวด${month}ปิดแล้ว)`,
          description:
            `${ref} ลงวันที่ ${formatDateShort(docDate)} อยู่ในงวดบัญชีที่ปิดแล้ว — ระบบลงบัญชีรับสินค้าด้วยวันที่รับของ ` +
            `${formatDateShort(result.receivedAt)} แทน และเก็บวันที่ในเอกสารไว้ตามจริง\n` +
            `ใบสั่งซื้อ ${po?.poNumber ?? '-'}` +
            (result.journalEntryNo ? ` · รายการบัญชี ${result.journalEntryNo}` : '') +
            (result.unitsAwaitingStockEntry > 0
              ? ` · เครื่องรอถ่ายรูป ${result.unitsAwaitingStockEntry} เครื่องลงบัญชีตอนผ่านเข้าคลัง ` +
                '(วันที่รับของ หรือวันที่รับเข้าคลังถ้างวดของวันที่รับของปิดแล้วด้วย)'
              : '') +
            '\nตรวจว่าต้องปรับปรุงรายการหรือไม่ — ระบบไม่ลงรายการปรับปรุงให้อัตโนมัติ',
          priority: 'MEDIUM',
          // คีย์ "รับของ" เดียวกับงานของเครื่องรอถ่ายรูปที่ลงวันที่รับของ — งานนี้บอกเรื่องเครื่องพวกนั้นไว้แล้ว
          tags: [RECEIVING_PERIOD_TODO_TAG, receivingPeriodTodoKey(result.grNumber, 'receive')],
          createdById: userId,
        },
      });
      return true;
    } catch (error) {
      if (currentDomainAccess()) throw error;
      this.logger.error(
        `สร้างงานแจ้งฝ่ายบัญชีไม่สำเร็จ (${result.grNumber} งวดของวันที่ในเอกสารปิดแล้ว)`,
        error instanceof Error ? error.stack : String(error),
      );
      Sentry.captureException(error, { tags: { subsystem: 'goods-receiving-period' }, extra: { grNumber: result.grNumber } });
      return false;
    }
  }

  /**
   * ตัวตรวจก่อนกดยืนยันรับของ (หน้าจอเตือน ไม่บล็อก): เลขที่เอกสารเคยใช้กับใบรับของของผู้จัดจำหน่ายรายนี้แล้วหรือยัง
   * (ตัดช่องว่าง/ไม่สนตัวพิมพ์) และงวดของวันที่ในเอกสารปิดแล้วหรือยัง — ตัวตัดสินงวดตัวเดียวกับตอนลงบัญชี
   */
  async checkReceivingDoc(input: { supplierId: string; docNumber?: string; docDate?: string }) {
    const docNumber = normalizeDocNumber(input.docNumber);
    const duplicates = docNumber
      ? (
          await this.prisma.goodsReceiving.findMany({
            where: {
              deletedAt: null,
              supplierDocNumber: { equals: docNumber, mode: 'insensitive' },
              po: { supplierId: input.supplierId, deletedAt: null },
            },
            select: { grNumber: true, createdAt: true, po: { select: { poNumber: true } } },
            orderBy: { createdAt: 'desc' },
            take: 5,
          })
        ).map((row) => ({ grNumber: row.grNumber, receivedAt: row.createdAt, poNumber: row.po.poNumber }))
      : [];
    let periodClosed = false;
    if (input.docDate?.trim()) {
      const shopCompanyId = await this.journal.companyResolver.getShopCompanyId(this.prisma as never);
      periodClosed = await isPeriodClosedForBackdating(this.prisma as Prisma.TransactionClient, parseSupplierDocDate(input.docDate), shopCompanyId);
    }
    return { duplicates, periodClosed };
  }

  /**
   * B3 — Supplier-direct receive ("รับเข้าตรง") = auto-PO.
   *
   * Urgent buys from a vendor with no pre-made PO. Instead of threading a
   * nullable poId through the PO-centric read paths, we auto-create a REAL PO
   * (supplier + line items, unitPrice = costPrice) and advance it
   * APPROVED -> ORDERED in ONE Serializable $transaction, bypassing the OWNER
   * approval gate (audited), then run the existing receiving pipeline.
   * Net: GoodsReceiving.poId is never null; GR history / AP / progress / the
   * T5-C16 ceiling check all work unchanged. The receiving journal entry is posted
   * by the shared pipeline (runReceiveInTx) — the payment fields here still post nothing.
   */
  async directReceive(dto: DirectReceiveDto, userId: string) {
    const doc = normalizeSupplierDoc(dto);
    // Up-front guard: every line must carry a positive costPrice (COGS reads it).
    const badCost = dto.items.find((i) => !(Number(i.unitPrice) > 0));
    if (badCost) {
      throw new BadRequestException('กรุณาระบุราคาทุน (costPrice) มากกว่า 0 ให้ครบทุกรายการ');
    }
    // ก้อน 2 (2026-10-05): จ่ายทันทีตอนรับเข้าตรง = โอนธนาคารเท่านั้น + สลิปบังคับ แล้วลงรายการผ่าน SupplierPaymentService
    // ใน tx เดียวกับรับของ — ใบสั่งซื้อเริ่มที่ UNPAID 0 เสมอ (ยอดสรุปมาจากตารางการจ่าย)
    const paying = (dto.paidAmount ?? 0) > 0 || (!!dto.paymentStatus && dto.paymentStatus !== 'UNPAID');
    if (paying) {
      if (!((dto.paidAmount ?? 0) > 0)) throw new BadRequestException('กรุณาระบุจำนวนเงินที่จ่าย');
      if (dto.paymentMethod && ['CASH', 'CHECK', 'CHEQUE'].includes(dto.paymentMethod.toUpperCase())) {
        throw new BadRequestException('รับเข้าตรงจ่ายทันทีรับเฉพาะโอนธนาคาร — จ่ายเงินสดย่อยให้บันทึกทีหลังที่ปุ่ม "บันทึกการจ่าย" ในใบสั่งซื้อ (ไม่มีเช็ค)');
      }
      if (!dto.attachments?.length || !dto.attachments[0]?.trim()) throw new BadRequestException('กรุณาแนบสลิปโอนเงิน');
    }

    const MAX_ATTEMPTS = 3;
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await this.prisma.$transaction(
          async (tx) => {
            // 1) Validate supplier (+ VAT flag and payment terms, same select as create())
            const supplier = await tx.supplier.findUnique({
              where: { id: dto.supplierId },
              select: { id: true, ...SUPPLIER_TERMS_SELECT },
            });
            if (!supplier || supplier.deletedAt) throw new NotFoundException('ไม่พบ Supplier');

            // 2) Create the auto-PO (unitPrice = costPrice). Starts APPROVED so the
            //    OWNER approval gate is structurally bypassed (audited at step 4).
            //    Money math / due date / bank snapshot are the create() rules
            //    (po-amounts.util) — a VAT supplier's payable and a purchase paid on the
            //    spot were booked wrong before 2026-09-06 (net = total, always UNPAID).
            const poNumber = await generatePONumber(tx);
            const orderDate = new Date(dto.orderDate);
            const vatRate = supplier.hasVat ? await loadVatRateDecimal(tx) : 0;
            const amounts = computePoAmounts(dto.items, {
              supplierHasVat: !!supplier.hasVat,
              vatRate,
              discount: dto.discount,
              discountAfterVat: dto.discountAfterVat,
            });
            assertPoNetNotNegative(amounts);
            const terms = resolvePaymentTerms(supplier, dto.paymentMethod, orderDate);
            const po = await tx.purchaseOrder.create({
              data: {
                poNumber,
                ...(currentDomainAccess() ? { accessCompanyCode: currentDomainAccess()!.scope.company, accessBranchId: dto.accessBranchId ?? null } : {}),
                supplierId: dto.supplierId,
                orderDate,
                totalAmount: amounts.totalAmount,
                discount: amounts.discount,
                discountAfterVat: amounts.discountAfterVat,
                vatAmount: amounts.vatAmount,
                netAmount: amounts.netAmount,
                dueDate: terms.dueDate,
                bankAccountSnapshot: terms.bankAccountSnapshot,
                bankNameSnapshot: terms.bankNameSnapshot,
                notes: dto.notes ?? null,
                createdById: userId,
                approvedById: userId,
                status: 'APPROVED',
                isDirectReceive: true,
                paymentStatus: 'UNPAID',
                paymentMethod: dto.paymentMethod || null,
                paidAmount: 0,
                paymentNotes: dto.paymentNotes || null,
                attachments: dto.attachments || [],
                items: {
                  create: dto.items.map((i) => ({
                    brand: i.brand || null,
                    model: i.model || null,
                    color: i.color || null,
                    storage: i.storage || null,
                    category: i.category || null,
                    accessoryType: i.accessoryType || null,
                    accessoryBrand: i.accessoryBrand || null,
                    quantity: i.quantity,
                    unitPrice: i.unitPrice,
                  })),
                },
              },
              include: { items: true, supplier: { select: { id: true, name: true } } },
            });

            // 3) Advance APPROVED -> ORDERED (mirrors PoLifecycleService.order from B0)
            await tx.purchaseOrder.update({
              where: { id: po.id },
              data: { status: 'ORDERED', orderedAt: new Date() },
            });

            // 4) Audit the approval-bypass (no cross-module import — auditLog is on PrismaService)
            await tx.auditLog.create({
              data: {
                userId,
                action: 'PO_DIRECT_RECEIVE_APPROVAL_BYPASS',
                entity: 'purchase_order',
                entityId: po.id,
                newValue: {
                  poNumber: po.poNumber,
                  supplierId: dto.supplierId,
                  isDirectReceive: true,
                  reason: 'รับเข้าตรงจาก supplier (ไม่มี PO ล่วงหน้า) — ข้ามขั้นอนุมัติ',
                  itemCount: dto.items.length,
                },
              },
            });

            // 5) Map each DTO line onto the freshly-created POItem id, then run the
            //    SAME per-unit receiving pipeline (in this tx) the standard flow uses.
            const grItems = dto.items.map((line, idx) => ({
              poItemId: po.items[idx].id,
              imeiSerial: line.imeiSerial,
              serialNumber: line.serialNumber,
              photos: line.photos,
              status: line.status,
              rejectReason: line.rejectReason,
              defectReason: line.defectReason,
              batteryHealth: line.batteryHealth,
              deviceOrigin: line.deviceOrigin,
              shopWarrantyDays: line.shopWarrantyDays,
              warrantyTerms: line.warrantyTerms,
              warrantyExpired: line.warrantyExpired,
              warrantyExpireDate: line.warrantyExpireDate,
              hasBox: line.hasBox,
              checklistResults: line.checklistResults,
              sellingPrice: line.sellingPrice,
              installmentPrice: line.installmentPrice,
              financePrice: line.financePrice,
              anglePhotos: line.anglePhotos,
            }));

            const gr = await this.runReceiveInTx(tx, po.id, { items: grItems, notes: dto.notes }, userId, doc);

            // จ่ายทันที: ชำระเจ้าหนี้ที่เพิ่งตั้ง (หน่วยรอถ่ายรูปยังไม่มีเจ้าหนี้ → ส่วนนั้นเป็นมัดจำ รอหักตอนเข้าคลัง)
            const payment = paying
              ? await this.journal.supplierPayments.recordInTx(
                  tx,
                  po.id,
                  // วันโอน = วันนี้ (จ่ายทันที) — ไม่ใช่ orderDate ซึ่งอาจเป็นวันล่วงหน้า (ผู้ตรวจอิสระ M9)
                  { paidAt: bangkokDateString(new Date()), amount: dto.paidAmount!, slipUrl: dto.attachments![0], note: dto.paymentNotes },
                  userId,
                )
              : null;

            return { poNumber: po.poNumber, ...gr, payment };
          },
          PoReceivingService.RECEIVE_TX_OPTIONS,
        );
        // ห้าม throw (จับเองทั้งหมด) — การรับของ commit แล้ว ห้ามตกไปที่ retry ด้านล่างแล้วรับซ้ำ
        const accountingNotified = await this.alertIfDocPeriodClosed(result, userId);
        const paymentNotified = result.payment?.periodClosed
          ? await this.journal.supplierPayments.notifyPeriodClosed(result.payment, userId)
          : false;
        return { ...result, accountingNotified: accountingNotified || paymentNotified };
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (!currentDomainAccess() && (code === 'P2002' || code === 'P2034') && attempt < MAX_ATTEMPTS) continue;
        throw e;
      }
    }
  }

  /**
   * "ไม่รับเข้าคลัง" จากคิวรอถ่ายรูป (PHOTO_PENDING): soft-delete เครื่องที่ตรวจแล้วไม่ผ่าน
   * พร้อมเหตุผล — ไม่แตะ JE/บัญชี: เครื่องจากใบสั่งซื้อที่ยังรอถ่ายรูปยังไม่เคยลงบัญชีรับของ
   * (ลงตอนผ่านเข้าคลัง — ReceivingAcceptanceJournal) จึงไม่มีอะไรต้องกลับรายการ. ขั้น QC_PENDING ถูกยกเลิก 2026-09-07 (ไม่มี flow ไหน
   * สร้างมันตั้งแต่ 2026-03-06 และปุ่มยืนยันเป็นช่องอ้อมด่านราคา) จึงรับเฉพาะ PHOTO_PENDING
   */
  async rejectQC(productIds: string[], reason: string, userId: string) {
    if (!productIds || productIds.length === 0) {
      throw new BadRequestException('กรุณาเลือกสินค้าที่ไม่ผ่าน QC อย่างน้อย 1 ชิ้น');
    }

    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, deletedAt: null },
      });

      const notFound = productIds.filter((id) => !products.find((p) => p.id === id));
      if (notFound.length > 0) {
        throw new BadRequestException(`ไม่พบสินค้า ID: ${notFound.join(', ')}`);
      }

      const invalid = products.filter((p) => p.status !== 'PHOTO_PENDING');
      if (invalid.length > 0) {
        throw new BadRequestException(
          `สินค้าต่อไปนี้ไม่ได้อยู่ในคิวรอถ่ายรูป: ${invalid.map((p) => p.name).join(', ')}`,
        );
      }

      // คำตัดสินเจ้าของ 2026-12-03 Q3: "ไม่รับเข้าคลัง" = ลบเครื่อง (soft delete ปลด IMEI) ⇒ ผ่านด่านเดียวกับลบสินค้า
      // (`ProductsService.remove`) — เครื่องที่ยังถูกจอง/ผูกสัญญา/ออเดอร์ค้าง ห้ามลบ (ไม่งั้นรับ IMEI เดิมเข้าใหม่แล้วขายซ้ำได้)
      for (const product of products) {
        await assertProductNotHeld(tx, product, 'DELETE');
      }

      // ลบเฉพาะเครื่องที่ยังอยู่ในคิวรอถ่ายรูปจริง ณ ตอนเขียน — กดพร้อมกับยืนยันรูป/เปลี่ยนสถานะเข้าคลัง
      // แล้วอีกฝั่ง commit ก่อน (ค่าที่อ่านข้างบนเก่าไปแล้ว) ต้องไม่ลบเครื่องที่เพิ่งเข้าคลังและลงบัญชีไปแล้ว
      const removed = await tx.product.updateMany({
        where: { id: { in: productIds }, status: 'PHOTO_PENDING', deletedAt: null },
        data: { deletedAt: new Date() },
      });
      if (removed.count !== products.length) {
        throw new ConflictException(
          'สินค้าบางชิ้นเพิ่งถูกยืนยันรูปหรือเปลี่ยนสถานะระหว่างทำรายการ — กรุณารีเฟรชหน้าจอแล้วเลือกใหม่',
        );
      }

      // เครื่องที่ลงบัญชีรับเข้าคลังไปแล้ว (เคยอยู่ในคลังแล้วถูกเปลี่ยนสถานะกลับมารอถ่ายรูป) ตีกลับจากคิวนี้
      // ไม่ได้ — ลบทิ้งจะเหลือสินค้าคงคลังและเจ้าหนี้ค้างในบัญชีโดยไม่มีเครื่อง (คำตอบฝ่ายบัญชี 2026-09-30 ข้อ 8).
      // ตรวจ **หลัง** คำสั่งลบ: ตอนนี้ถือล็อกแถวสินค้าแล้ว และทุกประตูเข้าคลังเขียนแถวสินค้าก่อนลงบัญชี ⇒ การลงบัญชี
      // ของเครื่องเหล่านี้ commit ไปแล้ว (อ่านเห็น) หรือต้องรอเรา — ตรวจก่อนลบจะพลาดเคส ยืนยันรูปเข้าคลังแล้วมีคน
      // เปลี่ยนกลับเป็นรอถ่ายรูป ในช่วงระหว่างที่อ่านกับที่ลบ (ผลตรวจทานอิสระรอบ 3). พบ = โยน ทั้ง tx ย้อนกลับ
      const booked = await tx.goodsReceivingItem.findMany({
        where: { productId: { in: productIds }, journalEntryId: { not: null }, deletedAt: null },
        select: { productId: true },
      });
      if (booked.length > 0) {
        const names = products.filter((p) => booked.some((b) => b.productId === p.id)).map((p) => p.name);
        throw new BadRequestException(
          `สินค้าต่อไปนี้ลงบัญชีรับเข้าคลังแล้ว จึงตีกลับจากคิวรอถ่ายรูปไม่ได้ — กรุณาแจ้งฝ่ายบัญชี: ${names.join(', ')}`,
        );
      }

      // ด่านลงบัญชีสินค้าคงคลังของ `ProductsService.remove` — เครื่องรับซื้อ/เทิร์น/ยึด/เปลี่ยนเครื่องที่ลงบัญชีรับเข้าแล้ว
      // (ไม่มีใบรับของ จึงหลุดด่านใบรับของข้างบน) ลบแล้วสินค้าคงคลังค้างโดยไม่มีเครื่อง ⇒ ต้องตัดจำหน่ายผ่านคำขอให้เจ้าของอนุมัติ
      // (ถึงตรงนี้ได้ = ไม่มีเครื่องที่ใบรับของลงบัญชีแล้ว เพราะด่านข้างบนโยนไปก่อน ข้อความจึงไม่ซ้ำกัน)
      const bookedElsewhere: string[] = [];
      for (const product of products) {
        if ((await resolveBookedInventory(tx, product.id)).booked) bookedElsewhere.push(product.name);
      }
      if (bookedElsewhere.length > 0) {
        throw new BadRequestException(
          `สินค้าต่อไปนี้ลงบัญชีสินค้าคงคลังแล้ว จึงตีกลับจากคิวรอถ่ายรูปไม่ได้ — ใช้เมนู คลังสินค้า › ตัดสินค้า เหตุผล "ตัดจำหน่าย" แทน: ${bookedElsewhere.join(', ')}`,
        );
      }

      // คำตัดสินเจ้าของ 2026-10-06/11 (Todo ตีกลับ): ใบสั่งซื้อที่จ่ายมัดจำไว้แล้วมีเครื่องถูกตีกลับ — มัดจำส่วนของเครื่องนั้น
      // ค้างใน S11-4201 โดยไม่มีเจ้าหนี้มาหัก ⇒ แจ้งฝ่ายบัญชีหนึ่งงานต่อใบ (ไม่ซ้ำ) · ปิดเองเมื่อปิดใบ/ยกเลิกใบระบุผลมัดจำ
      const depositTodos: string[] = [];
      const byPo = new Map<string, number>();
      for (const p of products) if (p.poId) byPo.set(p.poId, (byPo.get(p.poId) ?? 0) + 1);
      for (const [poId, rejectedCount] of byPo) {
        const po = await tx.purchaseOrder.findUnique({
          where: { id: poId },
          select: { id: true, poNumber: true, netAmount: true, status: true, items: { where: { deletedAt: null }, select: { quantity: true, receivedQty: true } } },
        });
        // ใบที่ยกเลิก/ปิดไปแล้วไม่มีทางออกให้ชี้ (วันนี้ไปไม่ถึง — ปิดใบปฏิเสธขณะมีเครื่องรอถ่ายรูป · ยกเลิกต้องยังไม่รับของ)
        if (!po || po.status === 'CANCELLED' || po.status === 'CLOSED_SHORT') continue;
        const position = await this.journal.supplierPayments.positionInTx(tx, po);
        if (!position.depositOutstanding.gt(0)) continue;
        const created = await ensureDepositRejectTodo(tx, {
          poId: po.id,
          poNumber: po.poNumber,
          depositOutstanding: position.depositOutstanding,
          rejectedCount,
          reason,
          createdById: userId,
          poStatus: po.status,
          hasUnreceivedQty: po.items.some((i) => i.quantity > i.receivedQty),
        });
        if (created) depositTodos.push(po.poNumber);
      }

      return {
        rejected: productIds.length,
        reason,
        message: `บันทึกไม่ผ่าน QC ${productIds.length} ชิ้น (ตัดออกจากคลังแล้ว): ${reason}`,
        /** ใบสั่งซื้อที่สร้างงานแจ้งฝ่ายบัญชีเรื่องมัดจำค้างในรอบนี้ (ไม่รวมใบที่มีงานเปิดอยู่แล้ว) */
        depositTodosCreated: depositTodos,
      };
    });
  }

}
