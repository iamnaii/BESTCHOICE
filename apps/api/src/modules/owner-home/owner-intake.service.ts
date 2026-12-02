import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  tradeInCatalogCategory,
  type OwnerIntake,
  type OwnerIntakeCategory,
  type OwnerIntakeRow,
  type OwnerIntakeSource,
} from '@installment/shared';
import { Prisma, ProductCategory } from '@prisma/client';
import { compareIntakeRows, intakeCostSummary } from './owner-intake-summary';
import { countDeviceEvents, periodEntries, type DevicePeriods } from './owner-device-periods';
import { PrismaService } from '../../prisma/prisma.service';
import { bangkokDateRange, bangkokDateString } from '../../utils/date.util';
import { currentDomainAccess } from '../employee-access/access-execution-context';
import { readTooltifyIntakeHistory } from '../products/services/tooltify-intake-history';

interface IntakeFilters {
  category?: string;
  branchId?: string;
  source?: string;
  page?: number;
  limit?: number;
  date?: string;
  asOf?: string;
}

type Day = { gte: Date; lte: Date };
/** `replaced`: native products whose receipt is listed from Tooltify history instead. */
type SourceRead = { rows: OwnerIntakeRow[]; incomplete?: boolean; replaced?: Set<string> };
const logger = new Logger('OwnerHome');
const intakeBranch = {
  deletedAt: null,
  company: { companyCode: 'SHOP', isActive: true, deletedAt: null },
};
const branchesSelect = { id: true, name: true } as const;
const deviceCategories: ProductCategory[] = ['PHONE_NEW', 'PHONE_USED', 'TABLET'];
const sources: OwnerIntakeSource[] = [
  'SUPPLIER',
  'TRADE_IN',
  'TRANSFER',
  'DIRECT_STOCK',
  'TOOLTIFY_HISTORY',
];
const categories: OwnerIntakeCategory[] = ['PHONE', 'TABLET', 'UNKNOWN'];

function positiveInt(value: number | undefined, fallback: number, max: number) {
  const n = Number(value ?? fallback);
  if (!Number.isSafeInteger(n) || n <= 0 || n > max)
    throw new BadRequestException('เลขหน้าและจำนวนรายการไม่ถูกต้อง');
  return n;
}

function deviceCategory(category: ProductCategory | null): OwnerIntakeCategory {
  if (category === 'TABLET') return 'TABLET';
  return category === 'PHONE_NEW' || category === 'PHONE_USED' ? 'PHONE' : 'UNKNOWN';
}

type TradeDevice = {
  acceptedCategory: ProductCategory | null;
  deviceBrand: string;
  deviceModel: string;
};
function tradeCategory(trade: TradeDevice) {
  return deviceCategory(
    trade.acceptedCategory ?? tradeInCatalogCategory(trade.deviceBrand, trade.deviceModel),
  );
}

function receivedTrades(
  day: Day,
  branchIds: string[],
  replaced: string[] = [],
): Prisma.TradeInWhereInput {
  return {
    status: { in: ['ACCEPTED', 'COMPLETED'] },
    deletedAt: null,
    productId: { not: null, ...(replaced.length && { notIn: replaced }) },
    product: { category: { in: deviceCategories } },
    branchId: { in: branchIds },
    idCardVerifiedAt: day,
  };
}

function supplierDeviceRows(day: Day, branchIds: string[], companyWide: boolean) {
  // Every passed unit in a GR was created at one warehouse in the same transaction.
  // For legacy documents, an untouched sibling unit can still prove that warehouse.
  // Moving a product through a transfer or editing its branch changes updated_at.
  // An ambiguous document contributes only a health signal, never a presumed branch.
  const ids = Prisma.join(branchIds);
  return Prisma.sql`
      WITH receipts AS (
        SELECT gr.id, gr.gr_number, gr.po_id, gr.created_at, po.access_branch_id, po.access_company_code, po.supplier_id,
          COALESCE(gr.received_branch_id, legacy.branch_id) AS origin
        FROM goods_receivings gr JOIN purchase_orders po ON po.id = gr.po_id
        LEFT JOIN LATERAL (
          SELECT MIN(p.branch_id) AS branch_id
          FROM goods_receiving_items gi JOIN products p ON p.id = gi.product_id
          WHERE gr.received_branch_id IS NULL AND gi.receiving_id = gr.id AND gi.status = 'PASS'
            AND gi.deleted_at IS NULL AND p.po_id = gr.po_id AND p.created_at = p.updated_at
          HAVING COUNT(DISTINCT p.branch_id) = 1
        ) legacy ON true
        WHERE gr.created_at BETWEEN ${day.gte.toISOString()}::timestamp AND ${day.lte.toISOString()}::timestamp
          AND gr.deleted_at IS NULL
          AND po.deleted_at IS NULL AND po.status <> 'CANCELLED'
          AND (po.access_company_code IS NULL OR po.access_company_code = 'SHOP')
      )
      SELECT p.id AS "productId", gr.id AS "documentId", gr.po_id AS "poId",
        gr.gr_number AS "documentNumber", gr.created_at AS "receivedAt",
        COALESCE(NULLIF(pi.brand, ''), p.brand) AS brand, COALESCE(NULLIF(pi.model, ''), p.model) AS model,
        COALESCE(NULLIF(pi.category, ''), p.category::text) AS category,
        COALESCE(NULLIF(pi.storage, ''), p.storage) AS storage, COALESCE(NULLIF(pi.color, ''), p.color) AS color,
        COALESCE(gi.received_cost, p.cost_price)::float8 AS "unitCost", s.id AS "supplierId", s.name AS "supplierName",
        RIGHT(COALESCE(NULLIF(gi.imei_serial, ''), NULLIF(gi.serial_number, '')), 4) AS "identifierSuffix",
        gr.origin AS "branchId", b.name AS "branchName"
      FROM receipts gr JOIN goods_receiving_items gi ON gi.receiving_id = gr.id
      JOIN po_items pi ON pi.id = gi.po_item_id JOIN products p ON p.id = gi.product_id
      LEFT JOIN suppliers s ON s.id = gr.supplier_id
      LEFT JOIN branches b ON b.id = gr.origin
      WHERE gi.status = 'PASS' AND gi.deleted_at IS NULL AND pi.deleted_at IS NULL
        AND COALESCE(NULLIF(pi.category, ''), p.category::text) IN ('PHONE_NEW','PHONE_USED','TABLET')
        AND (gr.origin IN (${ids}) OR (gr.origin IS NULL AND
          (gr.access_branch_id IN (${ids}) OR p.branch_id IN (${ids})
           OR (${companyWide} AND gr.access_company_code = 'SHOP'))))
    `;
}

// A register entry supplies the receipt only when the product has no purchasing or trade-in
// document. Check links across all dates, including voided documents, to avoid reviving them.
// `keepDeletedBefore` (Tooltify history mode): a unit received before the cutover stays a receipt
// of its day even if it was written off later, as in the stock graph, so history never shrinks.
function directStockRows(day: Day, branchIds: string[], keepDeletedBefore?: Date) {
  const live = keepDeletedBefore
    ? Prisma.sql`(p.deleted_at IS NULL OR p.stock_in_date < ${keepDeletedBefore.toISOString()}::timestamp)`
    : Prisma.sql`p.deleted_at IS NULL`;
  return Prisma.sql`
    SELECT p.id AS "productId", p.stock_in_date AS "receivedAt", p.category, p.brand, p.model, p.storage, p.color,
      p.cost_price::float8 AS "unitCost", s.id AS "supplierId", s.name AS "supplierName",
      RIGHT(COALESCE(NULLIF(p.imei_serial, ''), NULLIF(p.serial_number, '')), 4) AS "identifierSuffix",
      b.id AS "branchId", b.name AS "branchName"
    FROM products p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    LEFT JOIN LATERAL (
      SELECT t.from_branch_id FROM stock_transfers t
      WHERE t.product_id = p.id AND t.deleted_at IS NULL AND t.status = 'CONFIRMED'
        AND t.confirmed_at >= p.stock_in_date
      ORDER BY t.confirmed_at, t.created_at, t.id LIMIT 1
    ) first_move ON true
    JOIN branches b ON b.id = COALESCE(first_move.from_branch_id, p.branch_id)
    WHERE b.id IN (${Prisma.join(branchIds)}) AND ${live}
      AND p.stock_in_date BETWEEN ${day.gte.toISOString()}::timestamp AND ${day.lte.toISOString()}::timestamp
      AND p.category IN ('PHONE_NEW','PHONE_USED','TABLET') AND p.po_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM goods_receiving_items gi WHERE gi.product_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM trade_ins ti WHERE ti.product_id = p.id)
  `;
}

/** Tooltify receipts name the device only; the old category or name tells an iPad from an iPhone. */
function receiptCategory(rawCategory: string, productName: string): OwnerIntakeCategory {
  const text = rawCategory + ' ' + productName;
  return /ipad/i.test(text) ? 'TABLET' : /iphone/i.test(text) ? 'PHONE' : 'UNKNOWN';
}

/**
 * Tooltify DEVICE receipts in `window` before `cutover`, and the native device rows of `window` they
 * replace (stock graph rule). Links are read up to `asOf` (the reader's cutoff, not the window end)
 * so a receipt dated later than its opening-stock copy still hides the copy.
 */
async function deviceIntakeHistory(
  db: Prisma.TransactionClient,
  window: Day,
  asOf: Date,
  cutover: Date,
  branchId?: string,
) {
  const products = await db.product.findMany({
    where: {
      category: { in: deviceCategories },
      OR: [{ stockInDate: window }, { stockInDate: null, createdAt: window }],
    },
    select: { id: true, stockInDate: true, createdAt: true, deletedAt: true },
  });
  const history = await readTooltifyIntakeHistory(db, {
    branchId,
    start: window.gte,
    asOf,
    kind: 'DEVICE',
    products,
  });
  return {
    suppressed: history.suppressed,
    imported: history.imported.filter(
      (receipt) => receipt.receivedAt <= window.lte && receipt.receivedAt < cutover,
    ),
  };
}

@Injectable()
export class OwnerIntakeService {
  constructor(private readonly db: PrismaService) {}

  /** `historyUntil` (owner allowed to read Tooltify history): see `receivedDevices`. */
  async read(
    now: Date,
    filters: IntakeFilters = {},
    allowedBranchIds?: readonly string[],
    historyUntil?: Date,
  ): Promise<OwnerIntake> {
    let cutoff = now;
    if (filters.asOf !== undefined) {
      const match =
        /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(
          filters.asOf,
        );
      const timestamp = Date.parse(filters.asOf);
      if (!match || !Number.isFinite(timestamp))
        throw new BadRequestException('เวลาตัดยอดไม่ถูกต้อง');
      bangkokDateRange(match[1]);
      cutoff = new Date(Math.min(timestamp, now.getTime()));
    }
    const date = filters.date ?? bangkokDateString(cutoff);
    const { gte, lt } = bangkokDateRange(date, date);
    if (gte! > cutoff) throw new BadRequestException('วันที่รับเข้าต้องไม่อยู่ในอนาคต');
    const day = { gte: gte!, lte: new Date(Math.min(cutoff.getTime(), lt!.getTime() - 1)) };
    const history = historyUntil && +day.gte < +historyUntil ? historyUntil : undefined;
    const page = positiveInt(filters.page, 1, Number.MAX_SAFE_INTEGER);
    const limit = positiveInt(filters.limit, 5, 100);
    if (filters.source !== undefined && !sources.some((s) => s === filters.source))
      throw new BadRequestException('แหล่งรับเข้าไม่ถูกต้อง');
    if (filters.category !== undefined && !categories.some((c) => c === filters.category))
      throw new BadRequestException('ประเภทเครื่องไม่ถูกต้อง');

    const branches = await this.db.branch.findMany({
      where: {
        ...intakeBranch,
        ...(allowedBranchIds ? { id: { in: [...allowedBranchIds] } } : {}),
      },
      select: branchesSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    const ids = branches
      .filter((b) => !filters.branchId || b.id === filters.branchId)
      .map((b) => b.id);
    const results: PromiseSettledResult<SourceRead>[] =
      ids.length === 0
        ? []
        : await Promise.allSettled([
            this.supplierUnits(day, ids, !allowedBranchIds && !filters.branchId),
            this.tradeUnits(day, ids),
            this.transferUnits(day, ids),
            this.directStockUnits(day, ids, history),
            history
              ? this.historyUnits(day, cutoff, history, ids, branches, filters.branchId)
              : { rows: [] },
          ]);
    const failedSources: OwnerIntakeSource[] = [];
    const units = new Map<string, OwnerIntakeRow>();
    const replaced = new Set(
      results.flatMap((result) =>
        result.status === 'fulfilled' ? [...(result.value.replaced ?? [])] : [],
      ),
    );
    results.forEach((result, index) => {
      if (result.status === 'rejected' || result.value.incomplete)
        failedSources.push(sources[index]);
      if (result.status === 'fulfilled') {
        for (const row of result.value.rows)
          if (row.source === 'TRANSFER' || !replaced.has(row.productId)) units.set(row.id, row);
      }
    });
    const selected = [...units.values()].filter(
      (row) => !filters.category || filters.category === row.category,
    );
    const external = selected.filter(
      (row) =>
        row.source !== 'TRANSFER' &&
        (!filters.source || filters.source === 'TRANSFER' || row.source === filters.source),
    );
    const transferRows = selected.filter((row) => row.source === 'TRANSFER');
    const list = (filters.source === 'TRANSFER' ? transferRows : external).sort(compareIntakeRows);
    return {
      asOf: day.lte.toISOString(),
      date,
      page,
      limit,
      branches,
      failedSources,
      counts: failedSources.length
        ? null
        : {
            total: external.length,
            phones: external.filter((row) => row.category === 'PHONE').length,
            tablets: external.filter((row) => row.category === 'TABLET').length,
            unknown: external.filter((row) => row.category === 'UNKNOWN').length,
          },
      transfers: failedSources.includes('TRANSFER') ? null : transferRows.length,
      costSummary: failedSources.length ? null : intakeCostSummary(list),
      totalRows: list.length,
      rows: list.slice((page - 1) * limit, page * limit),
    };
  }

  /** Confirmed external device intake. Internal transfers are reported separately on the owner dashboard. */
  async shopNotificationRows(day: Day, branchIds: string[]): Promise<SourceRead> {
    if (!branchIds.length) return { rows: [] };
    const sources = await Promise.all([
      this.supplierUnits(day, branchIds, true),
      this.tradeUnits(day, branchIds),
      this.directStockUnits(day, branchIds),
    ]);
    return {
      rows: sources.flatMap((source) => source.rows),
      incomplete: sources.some((source) => source.incomplete),
    };
  }

  /**
   * `historyUntil` (the cutover, when the owner may read Tooltify history): in windows that start
   * before it, add verified Tooltify DEVICE receipts and drop the native rows they replace, by the
   * stock graph's rule (`readTooltifyIntakeHistory`). If that read fails, only those windows are
   * withheld (null); later windows keep their native count.
   */
  async receivedDevices(periods: DevicePeriods, historyUntil?: Date) {
    const entries = periodEntries(periods);
    const cutover =
      historyUntil && entries.some(([, window]) => +window.start < +historyUntil)
        ? historyUntil
        : undefined;
    // All overlapping windows must see the same accepted receipts and trades.
    const read = async (db: Prisma.TransactionClient, history?: Date) => {
      const branches = await db.branch.findMany({ where: intakeBranch, select: { id: true } });
      const ids = branches.map((branch) => branch.id);
      if (!ids.length) return { today: 0, monthToDate: 0, previousToDate: 0, previousMonth: 0 };
      const span = { gte: periods.previousMonth.start, lte: periods.today.end };
      const tooltify = history
        ? await deviceIntakeHistory(db, span, span.lte, history)
        : { suppressed: new Set<string>(), imported: [] as { receivedAt: Date }[] };
      const replaced = [...tooltify.suppressed];
      const counts = await countDeviceEvents(
        db,
        periods,
        Prisma.sql`
      SELECT DISTINCT "receivedAt" AS at, CASE WHEN "branchId" IS NOT NULL THEN 1 END AS units,
        "documentId", "productId" FROM (${supplierDeviceRows(span, ids, true)}) receipts
      WHERE NOT ("productId" = ANY(${replaced}::text[]))
      UNION ALL
      SELECT "receivedAt", 1, NULL, "productId" FROM (${directStockRows(span, ids, history)}) direct_stock
      WHERE NOT ("productId" = ANY(${replaced}::text[]))
    `,
      );
      for (const [key, { start, end }] of entries) {
        if (counts[key] === null) continue;
        counts[key] +=
          (await db.tradeIn.count({
            where: receivedTrades({ gte: start, lte: end }, ids, replaced),
          })) +
          tooltify.imported.filter((r) => r.receivedAt >= start && r.receivedAt <= end).length;
      }
      return counts;
    };
    const ctx = cutover ? currentDomainAccess() : undefined;
    const run = (history?: Date) =>
      ctx
        ? read(ctx.client, history)
        : this.db.$transaction((db) => read(db, history), {
            isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
            timeout: 15000,
          });
    if (!cutover) return run();
    try {
      return await run(cutover);
    } catch (error) {
      logger.warn(
        `อ่านประวัติรับเข้าระบบเก่าไม่สำเร็จ (${error instanceof Error ? error.name : 'unknown'})`,
      );
      // A failed query aborts the transaction: count the native receipts again on their own.
      const counts = await run();
      for (const [key, window] of entries) if (+window.start < +cutover) counts[key] = null;
      return counts;
    }
  }

  /** Verified Tooltify DEVICE receipts of the day, shown with the fields the receipt has. */
  private async historyUnits(
    day: Day,
    asOf: Date,
    cutover: Date,
    branchIds: string[],
    branches: { id: string; name: string }[],
    branchId?: string,
  ): Promise<SourceRead> {
    const { imported, suppressed } = await deviceIntakeHistory(
      currentDomainAccess()?.client ?? this.db,
      day,
      asOf,
      cutover,
      branchId,
    );
    const names = new Map(branches.map((branch) => [branch.id, branch.name]));
    return {
      replaced: suppressed,
      rows: imported
        .filter((receipt) => branchIds.includes(receipt.batch.branchId))
        .map((receipt) => ({
          id: `TOOLTIFY_HISTORY:${receipt.id}`,
          productId: '',
          source: 'TOOLTIFY_HISTORY',
          receivedAt: receipt.receivedAt.toISOString(),
          category: receiptCategory(receipt.rawCategory, receipt.productName),
          brand: '',
          model: receipt.productName,
          storage: null,
          color: null,
          unitCost: receipt.cost.toNumber(),
          supplierId: null,
          supplierName: null,
          identifierSuffix: receipt.barcode.trim().slice(-4) || null,
          branchId: receipt.batch.branchId,
          branchName: names.get(receipt.batch.branchId) ?? '—',
          documentNumber: '',
          href: '',
        })),
    };
  }

  private async directStockUnits(
    day: Day,
    branchIds: string[],
    keepDeletedBefore?: Date,
  ): Promise<SourceRead> {
    type DirectStockRow = Pick<
      OwnerIntakeRow,
      | 'productId'
      | 'brand'
      | 'model'
      | 'identifierSuffix'
      | 'branchId'
      | 'branchName'
      | 'storage'
      | 'color'
      | 'unitCost'
      | 'supplierId'
      | 'supplierName'
    > & { receivedAt: Date; category: ProductCategory };
    const records = await this.db.$queryRaw<DirectStockRow[]>(
      directStockRows(day, branchIds, keepDeletedBefore),
    );
    return {
      rows: records.map((row) => ({
        ...row,
        id: `DIRECT_STOCK:${row.productId}`,
        source: 'DIRECT_STOCK',
        receivedAt: row.receivedAt.toISOString(),
        category: deviceCategory(row.category),
        documentNumber: 'ดูทะเบียนเครื่อง',
        href: `/products/${encodeURIComponent(row.productId)}?zone=shop`,
      })),
    };
  }

  private async supplierUnits(
    day: Day,
    branchIds: string[],
    companyWide: boolean,
  ): Promise<SourceRead> {
    const units = await this.db.$queryRaw<
      {
        productId: string;
        documentId: string;
        poId: string;
        documentNumber: string;
        receivedAt: Date;
        brand: string;
        model: string;
        storage: string | null;
        color: string | null;
        unitCost: number;
        supplierId: string | null;
        supplierName: string | null;
        category: ProductCategory;
        identifierSuffix: string | null;
        branchId: string | null;
        branchName: string | null;
      }[]
    >(Prisma.sql`
      WITH visible_units AS (${supplierDeviceRows(day, branchIds, companyWide)})
      SELECT * FROM visible_units WHERE "branchId" IS NOT NULL
      UNION ALL
      SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
      WHERE EXISTS (SELECT 1 FROM visible_units WHERE "branchId" IS NULL)
    `);
    return {
      incomplete: units.some((row) => !row.branchId),
      rows: units.flatMap((row) =>
        row.branchId && row.branchName
          ? [
              {
                id: `SUPPLIER:${row.documentId}:${row.productId}`,
                source: 'SUPPLIER',
                productId: row.productId,
                brand: row.brand,
                model: row.model,
                storage: row.storage,
                color: row.color,
                unitCost: row.unitCost,
                supplierId: row.supplierId,
                supplierName: row.supplierName,
                identifierSuffix: row.identifierSuffix,
                receivedAt: row.receivedAt.toISOString(),
                category: deviceCategory(row.category),
                branchId: row.branchId,
                branchName: row.branchName,
                documentNumber: row.documentNumber,
                href: `/purchase-orders/${encodeURIComponent(row.poId)}/goods-receivings/${encodeURIComponent(row.documentId)}/print?zone=shop`,
              },
            ]
          : [],
      ),
    };
  }

  private async tradeUnits(day: Day, branchIds: string[]): Promise<SourceRead> {
    const records = await this.db.tradeIn.findMany({
      where: receivedTrades(day, branchIds),
      select: {
        id: true,
        productId: true,
        voucherNumber: true,
        deviceStorage: true,
        deviceColor: true,
        agreedPrice: true,
        product: { select: { costPrice: true, color: true, storage: true } },
        deviceBrand: true,
        deviceModel: true,
        imei: true,
        serialNumber: true,
        idCardVerifiedAt: true,
        branch: { select: branchesSelect },
        acceptedCategory: true,
      },
    });
    return {
      rows: records.map((r) => ({
        id: `TRADE_IN:${r.id}:${r.productId}`,
        productId: r.productId!,
        source: 'TRADE_IN',
        receivedAt: r.idCardVerifiedAt!.toISOString(),
        category: tradeCategory(r),
        brand: r.deviceBrand,
        model: r.deviceModel,
        storage: r.deviceStorage || r.product!.storage,
        color: r.deviceColor || r.product!.color,
        unitCost: Number(r.agreedPrice ?? r.product!.costPrice),
        supplierId: null,
        supplierName: null,
        identifierSuffix: (r.imei || r.serialNumber)?.slice(-4) ?? null,
        branchId: r.branch!.id,
        branchName: r.branch!.name,
        documentNumber: r.voucherNumber || r.id,
        href: `/trade-in?zone=shop&tradeInId=${encodeURIComponent(r.id)}`,
      })),
    };
  }

  private async transferUnits(day: Day, branchIds: string[]): Promise<SourceRead> {
    const records = await this.db.stockTransfer.findMany({
      where: {
        status: 'CONFIRMED',
        deletedAt: null,
        confirmedAt: day,
        toBranchId: { in: branchIds },
        fromBranch: { company: { companyCode: 'SHOP', isActive: true, deletedAt: null } },
        product: { category: { in: deviceCategories } },
      },
      select: {
        id: true,
        productId: true,
        confirmedAt: true,
        fromBranchId: true,
        batchNumber: true,
        toBranch: { select: branchesSelect },
        product: {
          select: {
            brand: true,
            model: true,
            storage: true,
            color: true,
            costPrice: true,
            supplier: { select: { id: true, name: true } },
            category: true,
            imeiSerial: true,
            serialNumber: true,
            tradeIns: {
              where: { deletedAt: null, status: { in: ['ACCEPTED', 'COMPLETED'] } },
              select: { acceptedCategory: true, deviceBrand: true, deviceModel: true },
              take: 1,
              orderBy: { id: 'asc' },
            },
          },
        },
      },
    });
    return {
      rows: records
        .filter((r) => r.fromBranchId !== r.toBranch.id)
        .map((r) => {
          const product = r.product;
          return {
            id: `TRANSFER:${r.id}:${r.productId}`,
            productId: r.productId,
            source: 'TRANSFER',
            receivedAt: r.confirmedAt!.toISOString(),
            brand: product.brand,
            model: product.model,
            storage: product.storage,
            color: product.color,
            unitCost: Number(product.costPrice),
            supplierId: product.supplier?.id ?? null,
            supplierName: product.supplier?.name ?? null,
            identifierSuffix: (product.imeiSerial || product.serialNumber)?.slice(-4) ?? null,
            category: product.tradeIns[0]
              ? tradeCategory(product.tradeIns[0])
              : deviceCategory(product.category),
            branchId: r.toBranch.id,
            branchName: r.toBranch.name,
            documentNumber: r.batchNumber || r.id,
            href: `/stock/transfers?zone=shop&view=history&transferId=${encodeURIComponent(r.id)}`,
          };
        }),
    };
  }
}
