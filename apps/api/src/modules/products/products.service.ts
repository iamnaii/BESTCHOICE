import { ProductEditTracker, productEditWrite } from '../staff-notify/shop-product-edit-event';
import { hydrateListingGalleries } from '../../utils/product-listing-gallery.util';
import { validateEvidencePhoto } from '../quality-control/evidence-photo.util';
import { pickAnglePhotos, pickEvidencePhotos, anglesComplete } from '../quality-control/photo-angles.util';
import { stockInventoryWhere, stockOver90Where } from './stock-inventory-filter';
import { purchaseOrderScopeWhere } from '../employee-access/access-procurement-scope';
import { permissionScopes } from '../employee-access/access-context';
import { domainAccessClient, currentDomainAccess, currentProductScopeSql, transferScopeWhere } from '../employee-access/access-execution-context';
import {
  Injectable, Optional,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isAccessoryCompatible } from '@installment/shared';
import { formatDateShort } from '../../utils/thai-date.util';
import { PrismaService } from '../../prisma/prisma.service';
import { paginatedResponse } from '../../common/helpers/pagination.helper';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { syncPriceRowsFromColumns } from '../../utils/product-price-sync.util';
import { assertManualStatusChangeAllowed, productStatusLabel } from './product-status.util';
import {
  assertSellableOnEnterStock,
  assertUsedPhoneStockEntry,
  CREATE_NO_SELLING_PRICE_MESSAGE,
  enterStockAuditData,
  hasSellingPrice,
  positiveDecimalOrNull,
  resolveUsedPhoneCreateStatus,
  unconfirmedLeftoverPrices,
  unconfirmedPriceMessage,
} from './product-enter-stock.util';
import { ReceivingAcceptanceJournal } from '../purchase-orders/services/receiving-acceptance-journal';
import { assertProductNotHeld, changedIdentityFields } from './product-hold.util';
import { resolveBookedInventory } from '../inventory/booked-inventory.util';
import { autofillProductPriceFromTemplate } from '../../utils/product-price-autofill.util';
import { loadTemplateTerms } from '../../utils/pricing-template-terms.util';
import {
  fillFinancePriceFromTemplate,
  resolveHasWarranty,
  syncFinancePriceRow,
  templateFinancePrice,
  templateKeyOf,
} from '../../utils/product-finance-price.util';
import { isAccessoryProductCode } from '../../utils/accessory-type.util';
import { findAccessoryGroupWhere, findStockGroups, StockListFilters } from './products-stock-groups';
import { parseCategoryFilter } from './product-category-filter';
import {
  attachCompatibleGroups,
  CompatibleCandidate,
  CompatibleGroup,
  CompatibleKind,
  groupCompatibleAccessories,
} from './products-compatible-kinds';

/** One accessory SKU as the PO picker sees it (see findAccessorySkus). */
export interface AccessorySku {
  /** old Tooltify code when the SKU was imported (F1601, CCCT01), null for PO-created ones */
  code: string | null;
  name: string;
  accessoryType: string | null;
  accessoryBrand: string | null;
  model: string;
  inStock: number;
  lastCost: number | null;
}

interface AccessorySkuRow {
  name: string;
  accessory_type: string | null;
  accessory_brand: string | null;
  model: string;
  in_stock: bigint | number;
  last_cost: unknown;
}
import { resolveShopWarrantyDays, SHOP_WARRANTY_DAYS_CONFIG_KEY } from '../warranty/shop-warranty-policy';
import { readStringFlag } from '../../utils/config.util';
import { DEFAULT_RECEIPT_WARRANTY_TERMS, RECEIPT_WARRANTY_TERMS_KEY } from '@installment/shared';
import { evaluateReadiness } from '../../utils/product-readiness.util';
import {
  toActiveContractSummary,
  type ActiveContractSummary,
} from './products-active-contract.util';

const productInclude = {
  /**
   * Fix round 4 [Important 2 ก] — แถวราคาที่ถูก soft-delete **ห้ามหลุดออกไปกับ payload**
   *
   * เดิม include นี้ไม่กรอง `deletedAt` ⇒ ผู้อ่านฝั่งเว็บที่หยิบ `product.prices` ตรง ๆ
   * (dropdown ราคาใน POS, ตัวเลือกราคาตอนเปิดสัญญา, `PriceManagementModal`,
   * mirror ของด่านนำเข้าคลังใน `ReturnToStockAction`) เห็นแถวที่ถูกลบเหมือนแถวปกติ
   * ขณะที่ฝั่ง API กรองเองใน `product-enter-stock.util` (`liveRows`) — asymmetry
   * ตัวเดียวกับ Minor 3 แค่ย้ายฝั่ง: mirror บล็อกการนำเข้าคลังด้วยแถวที่ API ยอมรับไปแล้ว
   *
   * กรองที่ต้นทางแทนที่จะไล่กรองรายผู้อ่าน — ตรวจแล้วไม่มีผู้อ่านรายใดต้องการแถวที่ถูกลบ
   * (`liveRows` คงไว้เป็น defense-in-depth ให้ผู้เรียกที่ `select` ชุดของตัวเอง เช่น
   * `ProductPhotosService.completePhotos`)
   */
  prices: { where: { deletedAt: null }, orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] },
  supplier: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true } },
  po: { select: { id: true, poNumber: true } },
  inspection: { select: { id: true, overallGrade: true, isCompleted: true } },
  productPhotos: { select: { id: true, isCompleted: true } },
  // PR 2 ล็อกเครื่องใบจอง — ใบ PAID ที่ล็อกเครื่องนี้ (0–1 แถวตาม partial unique) ให้หน้าสต็อก/รายละเอียดชี้ไปใบจอง
  lockedByBookings: {
    where: { status: 'PAID' as const, deletedAt: null },
    select: { id: true, bookingNumber: true, customer: { select: { name: true } } },
    take: 1,
  },
};

// Re-export for use by other services if needed
export { productInclude };

@Injectable()
export class ProductsService {
  private get prisma(): PrismaService { return domainAccessClient(this.basePrisma); }
  private readonly logger = new Logger(ProductsService.name);

  constructor(private readonly basePrisma: PrismaService, @Optional() private readonly edits?: ProductEditTracker) {}

  async findAll(filters: StockListFilters) {
    const result = await this.findAllRows(filters);
    // One batch per page; use the same model terms as the product detail quote.
    const terms = await loadTemplateTerms(this.prisma, result.data);
    return {
      ...result,
      data: result.data.map((product) => ({
        ...product,
        templateTerms: terms.get(product.id) ?? null,
      })),
    };
  }

  private async findAllRows(filters: StockListFilters) {
    if (filters.groupCompatible && !filters.compatibleWithProductId) {
      throw new BadRequestException('การรวมของแถมต้องระบุสินค้าหลัก');
    }
    if (filters.compatibleWithProductId && (filters.groupAccessories || filters.accessoryGroupId || filters.sortBy)) {
      throw new BadRequestException('ตัวกรองของแถมใช้กับรายการสินค้าแต่ละชิ้นเท่านั้น');
    }
    if (filters.groupAccessories && !filters.accessoryGroupId) {
      return findStockGroups(this.prisma, filters, productInclude);
    }
    if (filters.sortBy) {
      if (filters.accessoryGroupId && !await findAccessoryGroupWhere(this.prisma, filters.accessoryGroupId, filters.branchId)) {
        throw new NotFoundException('ไม่พบกลุ่มอุปกรณ์');
      }
      return findStockGroups(this.prisma, filters, productInclude);
    }
    const where: Record<string, unknown> = { deletedAt: null, AND: [stockInventoryWhere(filters.inventoryScope), ...(filters.aging === 'over90' ? [stockOver90Where(new Date())] : [])] };

    if (filters.accessoryGroupId) {
      const group = await findAccessoryGroupWhere(this.prisma, filters.accessoryGroupId, filters.branchId);
      if (!group) throw new NotFoundException('ไม่พบกลุ่มอุปกรณ์');
      (where.AND as unknown[]).push(group);
    }
    if (filters.deviceOrigin) {
      if (!['THAI', 'IMPORTED', 'UNKNOWN'].includes(filters.deviceOrigin)) throw new BadRequestException('Invalid device origin');
      where.deviceOrigin = filters.deviceOrigin === 'UNKNOWN' ? null : filters.deviceOrigin;
    }
    if (filters.branchId) where.branchId = filters.branchId;
    // status รับได้ทั้ง ?status=A, ?status=A&status=B (array) และ ?status=A,B
    // — FE ของ B1 ส่งแบบ comma เพื่อไม่ต้องพึ่ง query serializer ของ axios
    const statuses = (Array.isArray(filters.status) ? filters.status : [filters.status ?? ''])
      .flatMap((s) => String(s).split(','))
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (statuses.length === 1) where.status = statuses[0];
    else if (statuses.length > 1) where.status = { in: statuses };
    const categories = parseCategoryFilter(filters.category);
    if (categories.length === 1) where.category = categories[0];
    else if (categories.length > 1) where.category = { in: categories };
    if (filters.brand) where.brand = filters.brand;
    if (filters.model) where.model = filters.model;
    if (filters.storage) where.storage = filters.storage;
    if (filters.supplierId) where.supplierId = filters.supplierId;

    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { brand: { contains: filters.search, mode: 'insensitive' } },
        { model: { contains: filters.search, mode: 'insensitive' } },
        { imeiSerial: { contains: filters.search, mode: 'insensitive' } },
        { accessoryType: { contains: filters.search, mode: 'insensitive' } },
        { legacyProductCode: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 50));
    let compatibleTotal: number | undefined;
    // Set only when groupCompatible: this page's kinds, in display order.
    let compatibleKinds: CompatibleKind[] | undefined;

    if (filters.compatibleWithProductId) {
      const device = await this.prisma.product.findFirst({
        where: { id: filters.compatibleWithProductId, deletedAt: null, ...(filters.branchId ? { branchId: filters.branchId } : {}) },
        select: { brand: true, model: true, category: true, branchId: true },
      });
      if (!device) throw new NotFoundException('ไม่พบสินค้าหลักในสาขานี้');
      // Filter compatibility BEFORE pagination; ten unrelated units must not hide a matching film.
      Object.assign(where, { category: 'ACCESSORY', status: 'IN_STOCK', branchId: device.branchId });
      // The POS quick picks hand out the oldest unit of a kind and never send a damage acknowledgement
      // for freebies — a previously damaged unit would fail every save and be picked again.
      if (filters.groupCompatible) where.wasPreviouslyDamaged = false;
      // Scan bounded batches and retain only this page's IDs, even for large inventories.
      const pageIds: string[] = [];
      const offset = (page - 1) * limit;
      // groupCompatible keeps every compatible unit (bounded by one branch's accessory stock)
      // and paginates over kinds afterwards; otherwise paginate over units as before.
      const compatibleUnits: CompatibleCandidate[] = [];
      compatibleTotal = 0;
      let cursor: string | undefined;
      for (;;) {
        const candidates = await this.prisma.product.findMany({
          where,
          select: {
            id: true,
            brand: true,
            model: true,
            category: true,
            // kind identity (accessoryGroupWhere) + received order — used only by groupCompatible
            name: true,
            accessoryType: true,
            accessoryBrand: true,
            color: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 500,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        for (const candidate of candidates) {
          if (!isAccessoryCompatible(candidate, device)) continue;
          if (filters.groupCompatible) {
            compatibleUnits.push(candidate);
            continue;
          }
          if (compatibleTotal >= offset && pageIds.length < limit) pageIds.push(candidate.id);
          compatibleTotal++;
        }
        if (candidates.length < 500) break;
        cursor = candidates[candidates.length - 1].id;
      }
      if (filters.groupCompatible) {
        const kinds = groupCompatibleAccessories(compatibleUnits);
        compatibleTotal = kinds.length;
        compatibleKinds = kinds.slice(offset, offset + limit);
        pageIds.push(...compatibleKinds.map((kind) => kind.representativeId));
      }
      where.id = { in: pageIds };
    }

    const [data, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: compatibleTotal === undefined ? (page - 1) * limit : 0,
        take: limit,
        include: productInclude,
      }),
      compatibleTotal === undefined ? this.prisma.product.count({ where }) : Promise.resolve(compatibleTotal),
    ]);

    const rows: Array<(typeof data)[number] & { compatibleGroup?: CompatibleGroup }> =
      compatibleKinds ? attachCompatibleGroups(data, compatibleKinds) : data;
    const defaults = await readStringFlag(this.prisma, SHOP_WARRANTY_DAYS_CONFIG_KEY, '');
    return paginatedResponse(
      rows.map((p) => ({
        ...p,
        effectiveShopWarrantyDays: resolveShopWarrantyDays(p, defaults) ?? 0,
      })),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: productInclude,
    });
    if (!product || product.deletedAt) throw new NotFoundException('ไม่พบสินค้า');
    const defaults = await readStringFlag(this.prisma, SHOP_WARRANTY_DAYS_CONFIG_KEY, '');
    return { ...product, effectiveShopWarrantyDays: resolveShopWarrantyDays(product, defaults) ?? 0 };
  }

  /**
   * GET /products/:id — เหมือน findOne + สรุปสัญญาที่ผูกกับเครื่อง (`activeContract`) เฉพาะเครื่องที่
   * ขายผ่อนแล้ว: หน้ารายละเอียดใช้แสดงการ์ดสัญญาแทนเครื่องคำนวณค่างวด (spec 2026-09-11 §4)
   * แยกจาก findOne เพราะ update/returnToStock/ด่านต่าง ๆ เรียก findOne ภายในและไม่ต้องการ query เพิ่ม
   */
  async findOneDetail(id: string) {
    const product = await this.findOne(id);
    const activeContract =
      product.status === 'SOLD_INSTALLMENT' ? await this.loadActiveContract(product.id) : null;
    // เงื่อนไขผ่อนของราคากลาง — ค่าตั้งต้นของเครื่องคำนวณ/สรุปส่งลูกค้าชุดเดียวกับหน้าราคาและบอท (final review C1 I1)
    const templateTerms = (await loadTemplateTerms(this.prisma, [product])).get(product.id) ?? null;
    const [listing] = await hydrateListingGalleries(this.prisma, [product]);
    const [warrantyDaysConfig, warrantyTermsConfig] = await Promise.all([
      readStringFlag(this.prisma, SHOP_WARRANTY_DAYS_CONFIG_KEY, ''),
      readStringFlag(this.prisma, RECEIPT_WARRANTY_TERMS_KEY, ''),
    ]);
    return {
      ...listing, activeContract, templateTerms,
      defaultShopWarrantyDays: resolveShopWarrantyDays({ category: product.category }, warrantyDaysConfig) ?? 0,
      defaultWarrantyTerms: warrantyTermsConfig.trim() || DEFAULT_RECEIPT_WARRANTY_TERMS,
    };
  }

  private async loadActiveContract(productId: string): Promise<ActiveContractSummary | null> {
    const row = await this.prisma.contract.findFirst({
      where: { productId, deletedAt: null, status: { notIn: ['DRAFT', 'CANCELED'] } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        contractNumber: true,
        status: true,
        createdAt: true,
        sellingPrice: true,
        downPayment: true,
        totalMonths: true,
        monthlyPayment: true,
        customer: { select: { name: true } },
        salesperson: { select: { name: true, nickname: true } },
        payments: { where: { deletedAt: null }, select: { status: true, dueDate: true } },
      },
    });
    return row ? toActiveContractSummary(row) : null;
  }

  async create(dto: CreateProductDto) {
    const { prices, costPrice, warrantyExpireDate, cashPrice, installmentPrice, financePrice, accessoriesIncluded, anglePhotos, evidencePhotos, ...data } = dto;
    const angles = pickAnglePhotos(anglePhotos);
    const evidence = pickEvidencePhotos(evidencePhotos);
    Object.values(evidence).forEach(validateEvidencePhoto);
    if (data.category === 'ACCESSORY' && (Object.keys(angles).length || Object.keys(evidence).length)) {
      throw new BadRequestException('ช่องรูป 6 มุมและหลักฐานใช้กับมือถือ/แท็บเล็ตเท่านั้น');
    }

    // DTO guard: prices[] ที่มี isDefault:true (หรือ fallback ของ element แรกที่ไม่ได้ระบุ)
    // มากกว่า 1 รายการ จะชน DB partial unique index `product_prices_one_default` เป็น P2002
    // ดิบ → ต้องคำนวณ "effective default" หลัง apply fallback `isDefault ?? (i===0)` ก่อนนับ
    // (นับแค่ isDefault===true ตรงๆ พลาดเคส element 0 ที่ fallback เป็น true โดยปริยาย เช่น
    // [{...}, {..., isDefault:true}] → element 0 fallback true + element 1 explicit true = ชน)
    const effectiveDefaultCount = (prices ?? []).filter((p, i) => p.isDefault ?? i === 0).length;
    if (effectiveDefaultCount > 1) {
      throw new BadRequestException('ตั้งราคา default ได้เพียงรายการเดียว');
    }

    // มือสอง: ระบบเลือกสถานะจากรูป 6 มุม — กติกาเดียวกับรับสินค้าจากใบสั่งซื้อ (คำตัดสินเจ้าของ 2026-12-03)
    // หมวดอื่นตามที่ส่งมา · ไม่ตรงกติกา = 400 ก่อนเปิดธุรกรรม
    const status =
      data.category === 'PHONE_USED'
        ? resolveUsedPhoneCreateStatus(data.status, anglesComplete(angles))
        : data.status;
    const isInStock = !status || status === 'IN_STOCK';
    // 3 สถานะ: undefined = ไม่แตะ | null = เคลียร์คอลัมน์ | Decimal = ตั้งราคา
    // ห้ามยุบเป็น `!== undefined ? new Prisma.Decimal(x) : undefined` — new Prisma.Decimal(null) throw
    const cashDecimal =
      cashPrice === undefined ? undefined : cashPrice === null ? null : new Prisma.Decimal(cashPrice);
    const installmentDecimal =
      installmentPrice === undefined
        ? undefined
        : installmentPrice === null
          ? null
          : new Prisma.Decimal(installmentPrice);
    const financeDecimal =
      financePrice === undefined ? undefined : financePrice === null ? null : new Prisma.Decimal(financePrice);
    // Json? column: ส่ง JS `null` ตรงๆ เขียนเป็น JSON literal null (column ไม่เป็น SQL NULL —
    // `accessories_included IS NULL` จะ false, Prisma filter หา null ไม่เจอ) ต้องแปลงเป็น
    // Prisma.DbNull ตอนต้องการ "เคลียร์" คอลัมน์จริงๆ
    const accessoriesIncludedValue =
      accessoriesIncluded === undefined
        ? undefined
        : accessoriesIncluded === null
          ? Prisma.DbNull
          : accessoriesIncluded;

    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          ...data,
          ...(status !== undefined ? { status } : {}),
          costPrice,
          ...(cashDecimal !== undefined ? { cashPrice: cashDecimal } : {}),
          ...(installmentDecimal !== undefined ? { installmentPrice: installmentDecimal } : {}),
          ...(financeDecimal !== undefined ? { financePrice: financeDecimal } : {}),
          ...(accessoriesIncludedValue !== undefined
            ? { accessoriesIncluded: accessoriesIncludedValue }
            : {}),
          warrantyExpireDate: warrantyExpireDate ? new Date(warrantyExpireDate) : null,
          ...(isInStock ? { stockInDate: new Date() } : {}),
          ...(prices && prices.length > 0
            ? {
                prices: {
                  create: prices.map((p, i) => ({
                    label: p.label,
                    amount: p.amount,
                    isDefault: p.isDefault ?? (i === 0),
                  })),
                },
              }
            : {}),
        } as Prisma.ProductUncheckedCreateInput,
      });

      if (Object.keys(angles).length || Object.keys(evidence).length) {
        await tx.productPhoto.create({
          data: { productId: product.id, ...angles, ...evidence, isCompleted: anglesComplete(angles) },
        });
      }

      // B0 §2.1: ไม่ได้กรอกราคาเงินสดมา → ลองเติมจากตารางราคากลาง
      // `=== undefined` ตั้งใจ: ส่ง `cashPrice: null` มาชัดๆ = "ยืนยันว่ายังไม่มีราคา"
      // ห้าม autofill ทับ (ไม่งั้นกดล้างราคาแล้วราคาเด้งกลับมาเอง)
      //
      // Fix round 1 [Critical]: guard เดิมเช็คแค่คอลัมน์ cashPrice อย่างเดียว — แต่
      // ProductCreatePage (หน้าเพิ่มสินค้าหลัก) ไม่เคยส่งคอลัมน์ cashPrice เลย ส่งแต่
      // prices[] เสมอ ⇒ autofill ทำงานทุกครั้งที่เพิ่มสินค้าผ่านหน้าจอ แล้ว
      // syncPriceRowsFromColumns ภายใน util จะ relabel+overwrite แถว default ที่พนักงาน
      // กรอกเอง (repro จริง: กรอก 25,000 → โดนเทมเพลตทับเป็น 28,900 เงียบๆ) — เลือกวิธี
      // "skip autofill ไปเลยเมื่อมี prices[]" แทนการ derive currentCashPrice จาก
      // effective-default row เพราะเรียบกว่า/ไม่ต้อง duplicate logic การหา default row
      // ที่มีอยู่แล้วด้านบน (บรรทัด ~90) — ผู้ใช้ที่ตั้งใจส่ง prices[] มา ถือว่า "มีราคาแล้ว"
      // เสมอไม่ว่า amount จะเท่าไหร่ (แม้จะเป็น 0 หรือราคาพิเศษก็ตาม ไม่ใช่หน้าที่ autofill
      // ตัดสินใจแทน)
      const hasManualPrices = (prices?.length ?? 0) > 0;
      if (cashDecimal === undefined && !hasManualPrices) {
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
      }

      // สเปค 2026-11-19 ข้อ 3.2: ราคาขาย GFIN เป็นขั้นของตัวเอง — เติมจากราคากลางแม้ผู้สร้างกรอกราคาเงินสดเอง
      // ไม่ส่งมา (undefined) = เติม · ส่ง null = ยืนยันว่าไม่มี ห้ามเติม
      if (financeDecimal === undefined) {
        await fillFinancePriceFromTemplate(tx, product.id, templateKeyOf(product));
      }

      // B0 §2.1: write-through คอลัมน์ → prices[] (ผู้อ่านเดิม POS/สัญญา/บอท ไม่พัง)
      // null ส่งเข้าไปได้ — util จะ "ข้ามฟิลด์นั้น" (ไม่ sync ไม่ลบแถว) ตามกติกาข้อ 4
      await syncPriceRowsFromColumns(tx, product.id, {
        cashPrice: cashDecimal ?? null,
        installmentPrice: installmentDecimal ?? null,
        financePrice: financeDecimal ?? null,
      });

      const created = await tx.product.findUnique({ where: { id: product.id }, include: productInclude });
      // IN_STOCK = ขายที่ POS ได้ทันที ⇒ ต้องมีราคาเงินสดหรือผ่อน BESTCHOICE หลังเติมจากราคากลางแล้ว
      // (ราคาขาย GFIN / แถว "ราคาผ่อนไฟแนนซ์" ไม่นับ — `hasSellingPrice` ตัวเดียวกับประตูเข้าคลังอื่น) · ล้ม = ถอยทั้งธุรกรรม
      if (isInStock && (!created || !hasSellingPrice(created))) {
        throw new BadRequestException(CREATE_NO_SELLING_PRICE_MESSAGE);
      }
      return created;
    });
  }

  async update(id: string, dto: UpdateProductDto, actorUserId?: string) {
    const existing = await this.findOne(id);
    // สถานะขาย/จอง/ยึด ระบบตั้งผ่าน flow — ห้ามแก้ข้าม lifecycle จากหน้าแก้ไขสินค้า
    if (dto.status !== undefined) {
      assertManualStatusChangeAllowed(existing.status, dto.status);
    }
    // มือถือมือสองขึ้นขายผ่าน "ยืนยันรูปครบ" เท่านั้น — ต้องก่อนด่านราคา ให้ข้อความเรื่องรูปขึ้นก่อน (2026-12-03)
    assertUsedPhoneStockEntry(existing, dto);

    /**
     * Fix round 1 [Important 1] — **ด่านปลายทาง** ไม่ใช่ด่านราย transition
     *
     * `MANUAL_TRANSITION_DENY` ปิดได้แค่คู่ `REFURBISHED → IN_STOCK` ตรง ๆ; ผู้ใช้ที่
     * เพิ่งโดนด่านราคาบล็อกจากปุ่ม สามารถ "ฟอกสถานะ" ผ่านสถานะกลาง
     * (`REFURBISHED → QC_PENDING → IN_STOCK`) แล้วเข้าคลังได้ในสองคลิก — เดิมขาที่สอง
     * ไม่มีเช็คราคา ไม่มี `stockInDate` ไม่มี AuditLog ⇒ ได้ผลลัพธ์ที่ "เงียบกว่า" ปุ่ม
     *
     * ตอนนี้ทุกประตูที่ "คนกด" ได้ ใช้ helper ชุดเดียวกัน (`product-enter-stock.util.ts`
     * — ปุ่มนำเข้าคลัง / PATCH นี้ / ยืนยันรูป 6 มุม): มีราคาขาย + `stockInDate` ใหม่ +
     * AuditLog `PRODUCT_RETURNED_TO_STOCK` ⇒ การฟอกสถานะไม่ได้ประโยชน์อะไรเลยนอกจาก
     * เสีย audit trail เพิ่มหนึ่งแถว
     *
     * **ยังไม่ครบทุกประตู** (carry — ดูรายงาน Phase 5): `stock-adjustments` reason
     * `FOUND` ตั้ง IN_STOCK ตรง ๆ (กันเฉพาะ REFURBISHED แล้ว, ที่เหลือพึ่ง 4-eyes +
     * แถว StockAdjustment เป็นหลักฐาน) และ `po-receiving` (สายรับของใหม่ อัตโนมัติ)
     *
     * เช็ค "ราคาหลังอัปเดต" ไม่ใช่ราคาปัจจุบัน — ผู้ใช้ตั้งราคาพร้อมเปลี่ยนสถานะในใบเดียวได้
     */
    const entersStock = dto.status === 'IN_STOCK' && existing.status !== 'IN_STOCK';
    if (entersStock) {
      assertSellableOnEnterStock({
        cashPrice: dto.cashPrice !== undefined ? dto.cashPrice : existing.cashPrice,
        installmentPrice:
          dto.installmentPrice !== undefined ? dto.installmentPrice : existing.installmentPrice,
        prices: existing.prices,
      });
    }
    // แก้ IMEI/Serial บนเครื่องที่ยังถูกถือครอง = ปลด IMEI เดิมให้ว่างโดยไม่ต้องลบ
    // (ช่องเดียวกับ remove() และเปิดกว้างกว่าเพราะ PATCH ให้สิทธิ์ถึง BRANCH_MANAGER)
    const identityFields = changedIdentityFields(existing, dto);
    if (identityFields.length > 0) {
      await assertProductNotHeld(this.prisma, existing, 'CHANGE_IDENTITY', identityFields);
    }
    const { costPrice, warrantyExpireDate, cashPrice, installmentPrice, financePrice, accessoriesIncluded, ...data } = dto;
    const touchesPrice = cashPrice !== undefined || installmentPrice !== undefined || financePrice !== undefined;
    // 3 สถานะเหมือน create — null ต้องเขียนลงคอลัมน์ได้ (ล้างราคา) ห้ามส่งเข้า Prisma.Decimal
    const cashDecimal =
      cashPrice === undefined ? undefined : cashPrice === null ? null : new Prisma.Decimal(cashPrice);
    const installmentDecimal =
      installmentPrice === undefined
        ? undefined
        : installmentPrice === null
          ? null
          : new Prisma.Decimal(installmentPrice);
    const financeDecimal =
      financePrice === undefined ? undefined : financePrice === null ? null : new Prisma.Decimal(financePrice);
    // Json? column — เหมือน create: null ต้องแปลงเป็น Prisma.DbNull ไม่งั้นเขียนเป็น JSON
    // literal null (SQL column ไม่เป็น NULL จริง)
    const accessoriesIncludedValue =
      accessoriesIncluded === undefined
        ? undefined
        : accessoriesIncluded === null
          ? Prisma.DbNull
          : accessoriesIncluded;

    return productEditWrite(this.prisma, this.edits, actorUserId, [id], Object.keys(dto), async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          ...data,
          // เข้าคลังเมื่อไร = วันที่เครื่องกลายเป็นสต็อกที่ขายได้ (นิยามเดียวกับ PO receiving /
          // markReadyForSale / ปุ่มนำเข้าคลัง) — เส้นทาง PATCH ต้องสตางค์ให้ตรงกัน
          ...(entersStock ? { stockInDate: new Date() } : {}),
          ...(costPrice !== undefined ? { costPrice } : {}),
          ...(cashDecimal !== undefined ? { cashPrice: cashDecimal } : {}),
          ...(installmentDecimal !== undefined ? { installmentPrice: installmentDecimal } : {}),
          ...(financeDecimal !== undefined ? { financePrice: financeDecimal } : {}),
          ...(accessoriesIncludedValue !== undefined
            ? { accessoriesIncluded: accessoriesIncludedValue }
            : {}),
          // แก้ราคามือ = เลิกเป็นราคาที่เติมอัตโนมัติ (badge ฝั่ง B1 อ่านฟิลด์นี้)
          ...(touchesPrice ? { priceAutofilledAt: null } : {}),
          ...(warrantyExpireDate !== undefined
            ? { warrantyExpireDate: warrantyExpireDate ? new Date(warrantyExpireDate) : null }
            : {}),
        } as Prisma.ProductUncheckedUpdateInput,
      });

      if (touchesPrice) {
        await syncPriceRowsFromColumns(tx, id, {
          cashPrice: cashDecimal ?? null,
          installmentPrice: installmentDecimal ?? null,
        });
      }

      // แก้ราคาขาย GFIN ด้วยมือ: เขียนเฉพาะเมื่อส่งมา · null = ล้างคอลัมน์และลบแถวสำเนา
      if (financeDecimal !== undefined) {
        await syncFinancePriceRow(tx, id, financeDecimal);
      }

      // เครื่องจากใบสั่งซื้อที่ยังไม่ลงบัญชีรับของ (รอถ่ายรูป) → ลงตอนเข้าคลัง (คำตอบฝ่ายบัญชี 2026-09-30 ข้อ 8)
      if (entersStock) {
        await new ReceivingAcceptanceJournal(this.prisma).bookIfPending(tx, id);
      }

      // audit ชุดเดียวกับปุ่ม (action เดียวกัน) — `actorUserId` มาจาก controller เสมอ;
      // ผู้เรียกภายในที่ไม่มีตัวตนผู้ใช้จะข้ามการเขียน audit แต่ยังได้ stockInDate
      if (entersStock && actorUserId) {
        await tx.auditLog.create({
          data: enterStockAuditData({
            productId: id,
            userId: actorUserId,
            fromStatus: existing.status,
            via: 'PATCH',
            before: existing,
            // ราคาที่ใบนี้เขียนจริง (ถ้ามี) — ไม่ส่ง = ไม่แตะ ⇒ helper จะ echo ราคาเดิม
            after: {
              cashPrice: cashDecimal ?? null,
              installmentPrice: installmentDecimal ?? null,
              ...(financeDecimal !== undefined ? { financePrice: financeDecimal } : {}),
            },
          }),
        });
      }

      return tx.product.findUnique({ where: { id }, include: productInclude });
    }, true);
  }

  /**
   * นำเครื่องมือสองที่รับคืนมา (ยึดเครื่อง / เปลี่ยนเครื่อง) กลับเข้าคลังพร้อมขาย
   *
   * คำตัดสินเจ้าของ 2026-08-21: **หน้าร้านกดเอง** — POS ยังขายเฉพาะ `IN_STOCK`
   * ตามเดิม (`sale-writer.service.ts`) เพราะระหว่าง REFURBISHED กับพร้อมขายจริงมี
   * จังหวะตรวจสภาพ/ตั้งราคา. endpoint นี้คือจุดที่บันทึกว่าใครยืนยัน
   *
   * **ด่านราคา = บังคับ "ยืนยันราคา" ไม่ใช่แค่ "มีราคา" (fix round 1, Important 2).**
   * รอบแรกเขียนด่านเป็น `hasSellingPrice(product)` ด้วยเหตุผลที่ **กลับด้านกับความจริง**:
   * สำรวจแล้วพบว่า **ไม่มี flow ไหนล้าง `cashPrice`/`installmentPrice` เลย** — A.4
   * (เปลี่ยนเครื่อง) เขียนแค่ `costPrice`, ยึดเครื่องเขียน `cashPrice` จาก resellPrice
   * ⇒ เครื่องมือสองที่คืนมา **ยังถือราคาเครื่องใหม่ติดมาเต็ม ๆ** ด่านแบบเดิมจึงผ่านเสมอ
   * และให้ความมั่นใจผิด ๆ ว่า "มีคนตั้งราคาแล้ว" ทั้งที่ราคาที่ค้างอยู่คือราคาเครื่องใหม่
   * ⇒ เครื่องมือสองจะเข้าคลังไปขายที่ราคาเครื่องใหม่
   *
   * ตอนนี้ผู้กดต้องส่งราคาที่ยืนยัน (เงินสด และ/หรือ ผ่อน) มาด้วยเสมอ แล้วราคานั้นถูก
   * **เขียนทับใน tx เดียวกับการเปลี่ยนสถานะ** + บันทึกราคาเก่า→ใหม่ลง AuditLog
   * (UI เติมราคาปัจจุบันให้ล่วงหน้าพร้อมป้ายว่าเป็นราคาจากตอนขายครั้งก่อน — กดยืนยัน
   * โดยไม่แก้ก็ได้ แต่ต้องผ่านตาคน ซึ่งคือเจตนา "มีจังหวะตรวจสภาพ/ตั้งราคาก่อนขาย")
   *
   * `stockInDate` ตั้งใหม่ทุกครั้ง: นิยามของคอลัมน์นี้คือ "วันที่เครื่องกลายเป็นสต็อกที่
   * ขายได้" (PO receiving / `markReadyForSale` ก็ตั้งด้วยนิยามนี้) — ไม่งั้นเครื่องจาก
   * เปลี่ยนเครื่องจะติดวันที่รับเข้าครั้งแรก (เก่าหลายเดือน) แล้วรายงานอายุสต็อกอ่านผิด
   */
  async returnToStock(
    id: string,
    userId: string,
    input: { cashPrice?: number; installmentPrice?: number; note?: string },
  ) {
    const product = await this.findOne(id);

    if (product.status !== 'REFURBISHED') {
      throw new BadRequestException(
        `สินค้าอยู่สถานะ ${productStatusLabel(product.status)} — ปุ่มนี้ใช้ได้เฉพาะเครื่องมือสองที่รับคืนแล้ว ` +
          '(สถานะ REFURBISHED (ซ่อมแล้ว)) เท่านั้น: เครื่องที่ขาย/จอง/ยึดอยู่ต้องจัดการผ่าน flow ของมันก่อน',
      );
    }

    const cashDecimal = positiveDecimalOrNull(input.cashPrice);
    const installmentDecimal = positiveDecimalOrNull(input.installmentPrice);
    if (!cashDecimal && !installmentDecimal) {
      throw new BadRequestException(
        'กรุณายืนยันราคาขายของเครื่องนี้ก่อนนำเข้าคลัง (ราคาเงินสด และ/หรือ ราคาผ่อน ต้องมากกว่า 0) — ' +
          'ราคาที่ค้างอยู่บนเครื่องคือราคาจากตอนขายครั้งก่อน ต้องให้คนตรวจก่อนขายซ้ำ',
      );
    }

    /**
     * Fix round 2 [Important 2] — **ทุกราคาเก่าที่ค้างอยู่ ต้องถูกยืนยัน**
     * Fix round 3 [Minor 3] — "ค้างอยู่" นับ **แถว `ProductPrice`** ด้วย ไม่ใช่แค่คอลัมน์
     *
     * ยืนยันมาช่องเดียวแล้วปล่อยอีกช่องว่างไว้ = คอลัมน์นั้นไม่ถูกแตะ ราคาเครื่องใหม่ค้างต่อ
     * และ `syncPriceRowsFromColumns` ก็ข้ามฝั่งนั้น (`keepDefaultId` เป็น null เมื่อมีแถว
     * default เดิมอยู่แล้ว) ⇒ **แถว default ที่ POS อ่านยังเป็นราคาเครื่องใหม่** ซึ่งคือ
     * ความเสียหายที่ด่านยืนยันราคาตั้งใจกันพอดี — และเคสเดียวกันเกิดได้ทั้งที่**คอลัมน์
     * ว่างทั้งคู่** ถ้ามีแถวราคาเก่าค้าง จึงต้องเช็คทั้งสองที่ (ตรรกะอยู่ใน helper เดียวกับ
     * `hasSellingPrice` ที่รู้จักแถวอยู่แล้ว — ห้ามแยกกติกา)
     *
     * **รู้ตัวและตั้งใจ:** ด่าน "ยืนยัน" นี้เข้มกว่าด่านของ `update()` (PATCH) ซึ่งบังคับแค่
     * "มีราคา" ⇒ ผู้ที่โดนบล็อกตรงนี้ยังฟอกสถานะสองคลิก (`REFURBISHED → QC_PENDING →
     * IN_STOCK`) เพื่อเลี่ยงได้ แต่จะได้ `stockInDate` + AuditLog ชุดเดียวกันเสมอ
     * (ไม่ได้ผลลัพธ์ที่เงียบกว่า). การปิดขาดต้องใช้ provenance (เครื่องที่มีแถว
     * `Repossession`/เป็น `oldProduct` ของ `ContractExchangeRequest` ห้าม PATCH เข้า
     * IN_STOCK) — เป็น carry ของ Task 6 ตามรายงาน Phase 5 ไม่ใช่งานรอบนี้
     */
    const message = unconfirmedPriceMessage(
      unconfirmedLeftoverPrices(product, {
        cashPrice: cashDecimal,
        installmentPrice: installmentDecimal,
      }),
    );
    if (message) {
      throw new BadRequestException(message);
    }

    return productEditWrite(this.prisma, this.edits, userId, [id], ['status', 'cashPrice', 'installmentPrice'], async (tx) => {
      // สเปค 2026-11-19 ข้อ 3.2: ระบบตั้งราคาเครื่องใหม่ → ราคาขาย GFIN ตามราคากลางของหมวดปัจจุบัน · ไม่มี = ล้าง
      const financePrice = await templateFinancePrice(tx, templateKeyOf(product));
      // updateMany + count===1 = ด่านกันแข่ง (double-click / สองคนกดพร้อมกัน): เงื่อนไข
      // สถานะอยู่ใน WHERE เอง ⇒ ผู้กดคนที่สองไม่ได้แถว และไม่มี AuditLog ใบซ้ำตามมา
      const locked = await tx.product.updateMany({
        where: { id, status: 'REFURBISHED', deletedAt: null },
        data: {
          status: 'IN_STOCK',
          stockInDate: new Date(),
          // ไม่ส่งราคาไหนมา = ไม่แตะคอลัมน์นั้น (ไม่ล้างเป็น null)
          ...(cashDecimal ? { cashPrice: cashDecimal } : {}),
          ...(installmentDecimal ? { installmentPrice: installmentDecimal } : {}),
          financePrice,
          // ราคาที่มนุษย์ยืนยัน = เลิกเป็นราคาที่เติมอัตโนมัติ (badge ฝั่ง B1 อ่านฟิลด์นี้)
          priceAutofilledAt: null,
        },
      });
      if (locked.count !== 1) {
        throw new ConflictException('สถานะสินค้าเปลี่ยนไปแล้ว — โหลดหน้าใหม่แล้วลองอีกครั้ง');
      }

      // write-through คอลัมน์ → แถว `ProductPrice` เหมือนเส้นทางแก้ราคาปกติ (B0 §2.1)
      await syncPriceRowsFromColumns(tx, id, {
        cashPrice: cashDecimal,
        installmentPrice: installmentDecimal,
      });
      await syncFinancePriceRow(tx, id, financePrice);
      await new ReceivingAcceptanceJournal(this.prisma).bookIfPending(tx, id);

      await tx.auditLog.create({
        data: enterStockAuditData({
          productId: id,
          userId,
          fromStatus: product.status,
          via: 'BUTTON',
          before: product,
          after: { cashPrice: cashDecimal, installmentPrice: installmentDecimal, financePrice },
          note: input.note,
        }),
      });

      return tx.product.findUnique({ where: { id }, include: productInclude });
    }, true);
  }

  async remove(id: string) {
    const product = await this.findOne(id);

    // ด่านเดียวกับตอนแก้ IMEI (product-hold.util.ts) — ลบ = ปลด IMEI ออกจาก
    // partial unique index ⇒ รับเครื่องเดิมเข้าสต็อกแล้วขายซ้ำได้
    await assertProductNotHeld(this.prisma, product, 'DELETE');

    // ก้อน 3 (2026-10-05) — เครื่องที่ลงบัญชีสินค้าคงคลังแล้ว ลบตรงไม่ได้: บัญชี S11-200x จะค้างโดยไม่มีเครื่อง
    // ต้องผ่านคำขอตัดจำหน่ายให้เจ้าของอนุมัติและลง Dr S53-1102 (คำตอบฝ่ายบัญชี ข6)
    const booked = await resolveBookedInventory(this.prisma, id);
    if (booked.booked) {
      throw new BadRequestException(
        `เครื่องนี้ลงบัญชีสินค้าคงคลังแล้ว (${booked.journalEntryNo ?? booked.source}) ลบไม่ได้ — ` +
          'ใช้เมนู คลังสินค้า › ตัดสินค้า › ตัดจำหน่าย เพื่อให้เจ้าของอนุมัติและลงบัญชี',
      );
    }

    return this.prisma.product.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  // === Ownership Tracking (SHOP ↔ FINANCE) ===

  /**
   * Transfer legal ownership of a product to another company entity.
   *
   * Use cases:
   *  - Installment contract activated → SHOP → FINANCE
   *  - Customer completes payoff  → FINANCE → customer (ownership cleared)
   *  - Repossession / early termination → stays with FINANCE
   *
   * Must run inside a Prisma transaction together with the triggering
   * contract/inter-company record so ownership cannot drift from the
   * journal. Pass `tx` when calling from a larger transaction.
   */
  async transferOwnership(
    productId: string,
    toCompanyId: string | null,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    const product = await client.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true, ownedByCompanyId: true },
    });
    if (!product) {
      throw new NotFoundException('ไม่พบสินค้า');
    }
    if (product.ownedByCompanyId === toCompanyId) {
      return product;
    }
    this.logger.log(
      `Product ${productId} ownership: ${product.ownedByCompanyId ?? 'null'} → ${toCompanyId ?? 'null'}`,
    );
    return client.product.update({
      where: { id: productId },
      data: { ownedByCompanyId: toCompanyId },
      select: { id: true, ownedByCompanyId: true },
    });
  }

  // === Workflow Tracker ===

  /**
   * Get workflow status for a product showing which step it's at
   * Steps: 1.เช็ค Stock → 2.สั่งสินค้า → 3.ตรวจรับ → 4.ถ่ายรูป 6 มุม → 5.เข้าคลัง → 6.ส่งไปสาขา → 7.สาขาเช็ครับ
   */
  async getWorkflowStatus(productId: string) {
    const stockTransferSelect = {
      id: true,
      batchNumber: true,
      productId: true,
      fromBranchId: true,
      toBranchId: true,
      transferredBy: true,
      notes: true,
      status: true,
      confirmedById: true,
      confirmedAt: true,
      dispatchedById: true,
      dispatchedAt: true,
      trackingNote: true,
      expectedDeliveryDate: true,
      createdAt: true,
    };

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        po: { select: { id: true, poNumber: true, status: true, approvedBy: { select: { name: true, nickname: true } } } },
        branch: { select: { id: true, name: true, isMainWarehouse: true } },
        supplier: { select: { id: true, name: true } },
        receivingItem: {
          select: {
            id: true, status: true, createdAt: true,
            receiving: { select: { receivedBy: { select: { name: true, nickname: true } } } },
          },
        },
        productPhotos: { select: { id: true, isCompleted: true } },
      },
    });

    if (!product || product.deletedAt) throw new NotFoundException('ไม่พบสินค้า');

    const access = currentDomainAccess();
    if (access && !access.snapshot.isOwner && product.po) {
      const procurementScope = { ...access.scope, permission: 'purchase-orders.read' as const, tuples: permissionScopes({ id: access.snapshot.userId, access: access.snapshot }, 'purchase-orders.read', access.scope.company) };
      const permitted = await access.client.purchaseOrder.findFirst({ where: { id: product.po.id, ...purchaseOrderScopeWhere(procurementScope) }, select: { id: true } });
      if (!permitted) { product.po = null; product.poId = null; }
    }

    // Get photo completion count without loading base64 data
    let photoAngles = 0;
    if (product.productPhotos) {
      const raw = await this.prisma.$queryRaw<[{ count: bigint }]>`
        SELECT (CASE WHEN front IS NOT NULL THEN 1 ELSE 0 END
             + CASE WHEN back IS NOT NULL THEN 1 ELSE 0 END
             + CASE WHEN "left" IS NOT NULL THEN 1 ELSE 0 END
             + CASE WHEN "right" IS NOT NULL THEN 1 ELSE 0 END
             + CASE WHEN top IS NOT NULL THEN 1 ELSE 0 END
             + CASE WHEN bottom IS NOT NULL THEN 1 ELSE 0 END) as count
        FROM product_photos WHERE product_id = ${productId}`;
      photoAngles = Number(raw[0]?.count || 0);
    }

    // Find transfer history
    const transfers = await this.prisma.stockTransfer.findMany({
      where: { productId, deletedAt: null, ...(access ? { AND: [transferScopeWhere(access.scope)] } : {}) },
      select: {
        ...stockTransferSelect,
        fromBranch: { select: { id: true, name: true } },
        toBranch: { select: { id: true, name: true } },
        branchReceiving: { select: { id: true, status: true, createdAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const latestTransfer = transfers[0] || null;

    const isUsedPhone = product.category === 'PHONE_USED';
    const photoCompleted = product.productPhotos?.isCompleted === true;

    const rawSteps: { name: string; status: 'completed' | 'in_progress' | 'pending'; description: string }[] = [
      {
        name: 'เช็ค Stock',
        status: 'completed',
        description: 'ตรวจสอบสต๊อคก่อนสั่งซื้อ',
      },
      {
        name: 'สั่งสินค้า (PO)',
        status: product.poId ? 'completed' : 'pending',
        description: product.po ? `PO: ${product.po.poNumber} (${product.po.status})` : 'ยังไม่ได้สั่งซื้อ',
      },
      {
        name: 'ตรวจรับสินค้า (QC)',
        status: product.receivingItem ? 'completed' : 'pending',
        description: product.receivingItem
          ? `QC: ${product.receivingItem.status} (${formatDateShort(product.receivingItem.createdAt)})`
          : 'ยังไม่ได้ตรวจรับ',
      },
    ];

    // ถ่ายรูป 6 มุม เฉพาะมือสอง
    if (isUsedPhone) {
      rawSteps.push({
        name: 'ถ่ายรูปสินค้า 6 มุม',
        status: photoCompleted
          ? 'completed'
          : product.status === 'PHOTO_PENDING' ? 'in_progress'
          : photoAngles > 0 ? 'in_progress'
          : 'pending',
        description: photoCompleted
          ? 'ถ่ายรูปครบ 6 มุมแล้ว'
          : photoAngles > 0
          ? `ถ่ายแล้ว ${photoAngles}/6 มุม`
          : 'รอถ่ายรูปสินค้า',
      });
    }

    rawSteps.push(
      {
        name: 'สินค้าเข้าคลัง',
        status: (['IN_STOCK', 'RESERVED', 'SOLD_INSTALLMENT', 'SOLD_CASH', 'SOLD_RESELL'].includes(product.status))
          ? 'completed'
          : product.status === 'QC_PENDING' ? 'in_progress'
          : product.status === 'PHOTO_PENDING' ? 'pending'
          : 'pending',
        description: product.status === 'QC_PENDING' ? 'รอยืนยัน QC เข้าคลัง'
          : product.status === 'PHOTO_PENDING' ? 'รอถ่ายรูป 6 มุมก่อนเข้าคลัง'
          : product.status === 'IN_STOCK' ? 'อยู่ในคลัง'
          : 'รอดำเนินการ',
      },
      {
        name: 'ส่งไปสาขา',
        status: latestTransfer
          ? latestTransfer.status === 'CONFIRMED' ? 'completed'
            : latestTransfer.status === 'REJECTED' ? 'pending'
            : latestTransfer.status === 'IN_TRANSIT' ? 'in_progress'
            : 'pending'
          : 'pending',
        description: latestTransfer
          ? `${latestTransfer.fromBranch.name} → ${latestTransfer.toBranch.name} (${latestTransfer.status})`
          : 'ยังไม่ได้โอนไปสาขา',
      },
      {
        name: 'สาขาเช็ครับ',
        status: latestTransfer?.branchReceiving
          ? 'completed'
          : latestTransfer?.status === 'IN_TRANSIT' ? 'pending'
          : 'pending',
        description: latestTransfer?.branchReceiving
          ? `ตรวจรับแล้ว (${latestTransfer.branchReceiving.status})`
          : 'ยังไม่ได้ตรวจรับที่สาขา',
      },
    );

    const steps = rawSteps.map((s, i) => ({ step: i + 1, ...s }));

    let currentStep = 1;
    for (let i = steps.length - 1; i >= 0; i--) {
      if (steps[i].status === 'completed' || steps[i].status === 'in_progress') {
        currentStep = steps[i].step;
        break;
      }
    }

    return {
      productId: product.id,
      productName: product.name,
      currentStep,
      status: product.status,
      branch: product.branch,
      steps,
    };
  }

  // === Get available brands for filter ===
  async getBrands() {
    const brands = await this.prisma.product.findMany({
      where: { deletedAt: null },
      select: { brand: true },
      distinct: ['brand'],
      orderBy: { brand: 'asc' },
    });
    return brands.map((b) => b.brand);
  }

  /**
   * Accessory "SKUs" for the PO picker — one row per product NAME (units are one row each),
   * searchable by name or by the old Tooltify code the importer left in `accessoryType`.
   * Returns the raw fields a PO line copies (accessoryType / accessoryBrand / model) so the
   * received units get the same name (see buildProductName), plus stock + last cost.
   *
   * `lastCost` เติมลงช่องราคาต่อหน่วยของใบสั่งซื้อใบถัดไป ซึ่งเป็นราคา **ก่อน VAT ก่อนส่วนลด**
   * (computePoAmounts บวก VAT ให้ทีหลัง) — จึงอ่านจากราคาในใบสั่งซื้อของชิ้นล่าสุด ไม่ใช่ `cost_price`
   * ที่ตั้งแต่ 2026-09-29 เป็นต้นทุนรวม VAT หลังส่วนลด (ไม่งั้น VAT ทบเข้าไปทุกรอบที่สั่งซ้ำ).
   * ชิ้นที่ไม่ได้มาจากใบรับของ (นำเข้า/เพิ่มด้วยมือ) ใช้ `cost_price` ตามเดิม
   */
  async findAccessorySkus(search: string, limit = 20): Promise<AccessorySku[]> {
    const term = `%${(search ?? '').trim()}%`;
    const rows = await this.prisma.$queryRaw<AccessorySkuRow[]>(Prisma.sql`
      SELECT p.name, p.accessory_type, p.accessory_brand, p.model,
             COUNT(*) FILTER (WHERE p.status = 'IN_STOCK') AS in_stock,
             (SELECT COALESCE(pi.unit_price, p2.cost_price) FROM products p2
                LEFT JOIN goods_receiving_items gri ON gri.product_id = p2.id AND gri.deleted_at IS NULL
                LEFT JOIN po_items pi ON pi.id = gri.po_item_id
                WHERE p2.name = p.name AND p2.category = 'ACCESSORY' AND p2.deleted_at IS NULL AND ${currentProductScopeSql('p2')}
                ORDER BY p2.created_at DESC LIMIT 1) AS last_cost
      FROM products p
      WHERE p.category = 'ACCESSORY' AND p.deleted_at IS NULL AND ${currentProductScopeSql()}
        AND (p.name ILIKE ${term} OR p.accessory_type ILIKE ${term})
      GROUP BY p.name, p.accessory_type, p.accessory_brand, p.model
      ORDER BY in_stock DESC, p.name ASC
      LIMIT ${limit}
    `);
    return rows.map((r) => ({
      code: isAccessoryProductCode(r.accessory_type) ? r.accessory_type : null,
      name: r.name,
      accessoryType: r.accessory_type,
      accessoryBrand: r.accessory_brand,
      model: r.model,
      inStock: Number(r.in_stock),
      lastCost: r.last_cost == null ? null : Number(r.last_cost),
    }));
  }

  /** B0 §2.3 — checklist "พร้อมขึ้นเว็บ" รายข้อ (หน้าสินค้า admin ใน B1 กินอันนี้) */
  async getReadiness(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: {
        id: true, name: true, brand: true, category: true, status: true,
        cashPrice: true, installmentPrice: true, gallery: true,
        conditionGrade: true, isOnlineVisible: true, deletedAt: true,
        priceAutofilledAt: true,
      },
    });
    if (!product || product.deletedAt) throw new NotFoundException('ไม่พบสินค้า');
    const [listing] = await hydrateListingGalleries(this.prisma, [product]);
    const result = evaluateReadiness(listing);
    return {
      productId: product.id,
      // ⚠️ ชื่อคีย์ต้องเป็น `isReady` — B1 (useProductReadiness/ReadinessCard/fixture)
      // อ่าน `data.isReady` ทั้งหมด; ถ้าส่ง `ready` B1 จะได้ undefined = โชว์
      // "ยังขึ้นเว็บไม่ได้" ตลอด โดยไม่มีเทสต์ไหนแดง
      isReady: result.ready,
      checks: result.checks,
      // non-blocking note (owner decision 2026-08) — B1 ใช้โชว์ป้ายเตือน "สินค้าตัวอย่าง"
      // ไม่กระทบ isReady (ดู evaluateReadiness/ProductReadinessOptions.excludeDemo)
      isDemo: result.isDemo,
      // B1 โชว์สวิตช์ "แสดงบนเว็บ" คู่กับการ์ดนี้ — ส่งค่ามาด้วยจะได้ไม่ต้องยิงซ้ำ
      isOnlineVisible: product.isOnlineVisible,
      priceAutofilledAt: product.priceAutofilledAt,
      hasInstallmentPrice: product.installmentPrice != null,
    };
  }
}
