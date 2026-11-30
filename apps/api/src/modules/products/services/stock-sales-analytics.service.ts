import { importedSalesCoverage, type ImportedSalesCoverage } from '../../imported-sales/imported-sales-coverage';
import { tooltifyInventoryKind } from '../../imported-sales/tooltify-inventory-kind';
import { completedSaleWhere } from '../../sales/services/completed-sale-policy';
import { salesBranchWhere } from '../../sales/services/sales-read-policy';
import { Prisma } from '@prisma/client';
import type { StockInventoryScope } from '@installment/shared';
import { PrismaService } from '../../../prisma/prisma.service';
import { readSaleOrigins } from '../../../cli/tooltify-cutover/plan-targets';
import { bkkYearMonth } from '../../../utils/date.util';
import {
  currentProductReadWhere,
  currentDomainAccess,
  currentPermissionScope,
} from '../../employee-access/access-execution-context';
import {
  importedCompanyAllows,
  assertImportedSource,
} from '../../employee-access/access-imported-source';
import { inventorySaleScopeWhere } from '../../employee-access/access-inventory-scope';

type Kind = 'devices' | 'accessories' | 'unknown' | 'non-stock';
type Event = {
  source: 'native' | 'imported';
  date: Date;
  kind: Kind;
  name: string | null;
  amount: Prisma.Decimal;
  gift: boolean;
};
const nativeKind = (category: string): Kind =>
  ['PHONE_NEW', 'PHONE_USED', 'TABLET'].includes(category)
    ? 'devices'
    : category === 'ACCESSORY'
      ? 'accessories'
      : 'unknown';

export type StockSalesActor = {
  id?: string;
  role: string;
  branchId?: string | null;
  access?: { managed: boolean };
};
export function stockAnalyticsWindow(asOf: Date) {
  const key = bkkYearMonth(asOf);
  const [year, month] = key.split('-').map(Number);
  return {
    key,
    year,
    month,
    start: new Date(Date.UTC(year, month - 6, 1) - 7 * 3600000),
    startMonth: new Date(Date.UTC(year, month - 1, 1) - 7 * 3600000),
  };
}
/** Read-only sales events, never Product.updatedAt: one device can be sold repeatedly. */
export class StockSalesAnalyticsService {
  constructor(private readonly base: PrismaService) {}

  async read(
    branchId: string | undefined,
    scope: StockInventoryScope,
    asOf: Date,
    actor?: StockSalesActor,
  ) {
    const ctx = currentDomainAccess();
    const db = ctx?.client ?? this.base;
    const nativeScope = currentPermissionScope('sales.read');
    // No domain context is also a real legacy HTTP path. Never treat it as an owner.
    const legacy = !ctx && actor && !actor.access?.managed ? actor : undefined;
    const nativeIncluded = ctx
      ? !!nativeScope?.tuples.length && ctx.scope.company === 'SHOP'
      : !!legacy &&
        ['OWNER', 'ACCOUNTANT', 'FINANCE_MANAGER', 'BRANCH_MANAGER', 'SALES'].includes(legacy.role);
    const importedIncluded = ctx
      ? importedCompanyAllows('imported-sales.read')
      : !!legacy && ['OWNER', 'ACCOUNTANT', 'FINANCE_MANAGER'].includes(legacy.role);
    const { key, year, month, start, startMonth } = stockAnalyticsWindow(asOf);
    const previousKey = bkkYearMonth(new Date(startMonth.getTime() - 1));
    const events: Event[] = [];
    if (nativeIncluded) {
      const sales = await db.sale.findMany({
        where: {
          deletedAt: null,
          createdAt: { gte: start, lte: asOf },
          ...(ctx
            ? branchId
              ? { branchId }
              : {}
            : salesBranchWhere({ ...legacy!, id: legacy?.id ?? '' }, branchId)),
          AND: [
            completedSaleWhere,
            ...(ctx
              ? [inventorySaleScopeWhere(ctx.scope), inventorySaleScopeWhere(nativeScope!)]
              : []),
          ],
        },
        select: {
          id: true,
          createdAt: true,
          netAmount: true,
          bundleProductIds: true,
          product: { select: { id: true, category: true } },
        },
      });
      const bundleIds = [...new Set(sales.flatMap((s) => s.bundleProductIds))];
      // These product references are reached through authorized historical sale records.
      // Their current branch/status may have changed; never use current stock to scope a sale.
      const bundles = bundleIds.length
        ? await db.product.findMany({
            where: { id: { in: bundleIds } },
            select: { id: true, category: true },
          })
        : [];
      const productIds = [...new Set([...sales.map((s) => s.product.id), ...bundleIds])];
      const visibleProducts = productIds.length
        ? await db.product.findMany({
            where: {
              id: { in: productIds },
              deletedAt: null,
              AND: currentProductReadWhere() ?? {},
            },
            select: { id: true, brand: true, model: true, name: true },
          })
        : [];
      const visibleById = new Map(visibleProducts.map((p) => [p.id, p]));
      const byId = new Map(bundles.map((p) => [p.id, p]));
      for (const sale of sales) {
        const kind = nativeKind(sale.product.category);
        events.push({
          source: 'native',
          date: sale.createdAt,
          kind,
          name: visibleById.has(sale.product.id)
            ? `${visibleById.get(sale.product.id)!.brand} ${visibleById.get(sale.product.id)!.model}`
            : null,
          amount: sale.netAmount,
          gift: kind === 'accessories' && sale.netAmount.isZero(),
        });
        for (const id of new Set(sale.bundleProductIds)) {
          const product = byId.get(id);
          events.push({
            source: 'native',
            date: sale.createdAt,
            kind: product ? nativeKind(product.category) : 'unknown',
            name: visibleById.get(id)?.name ?? null,
            amount: new Prisma.Decimal(0),
            gift: true,
          });
        }
      }
    }
    let unattributedCount = 0;
    let coverage: ImportedSalesCoverage | null = null;
    if (importedIncluded) {
      if (ctx) await assertImportedSource();
      const rows = await db.importedSale.findMany({
        where: { source: 'TOOLTIFY', soldAt: { gte: start, lte: asOf } },
        select: {
          id: true,
          barcode: true,
          orderNumber: true,
          importBatch: true,
          sourceOccurrence: true,
          soldAt: true,
          category: true,
          productName: true,
          salePrice: true,
        },
      });
      const origins = await readSaleOrigins(db, rows);
      const branchTuples = ctx?.scope.tuples.filter((t) => t.userId === ctx.scope.userId) ?? [];
      const companyAccess = !ctx || branchTuples.some((t) => t.scope === 'COMPANY');
      const permittedBranches = new Set(
        branchTuples.flatMap((t) => (t.scope === 'BRANCHES' ? [...t.branchIds] : [])),
      );
      const liveBranches = await db.branch.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          company: { companyCode: 'SHOP', isActive: true, deletedAt: null },
        },
        select: { id: true },
      });
      const validBranches = new Set(liveBranches.map((b) => b.id));
      const visibleHistory: {id:string;soldAt:Date;source:string;importBatch:string|null}[]=[];
      for (const row of rows) {
        const origin = origins.get(row.id);
        if (!origin) {
          if (companyAccess && !branchId) unattributedCount++;
          continue;
        }
        if (
          !validBranches.has(origin.branchId) ||
          (branchId && origin.branchId !== branchId) ||
          (!companyAccess && !permittedBranches.has(origin.branchId))
        )
          continue;
        const kind = tooltifyInventoryKind(row.category, row.productName);
        if(scope==='all' || scope===kind) visibleHistory.push({...row,source:'TOOLTIFY'});
        events.push({
          source: 'imported',
          date: row.soldAt,
          kind,
          name: row.productName,
          amount: row.salePrice,
          gift: kind === 'accessories' && row.salePrice.isZero(),
        });
      }
      coverage=await importedSalesCoverage(db,visibleHistory,origins,start);
    }
    // The cutover writer writes ONLY ImportedSale, never Sale; distinct events are
    // identified by their source row, not their barcode (including sourceOccurrence).
    const selected = events
      .filter((e) => scope === 'all' || e.kind === scope)
      .map((e) => ({ ...e, monthKey: bkkYearMonth(e.date) }));
    const summarize = (monthKey: string) => {
      const monetaryRows = selected.filter((e) => e.monthKey === monthKey);
      const rows = monetaryRows.filter((e) => e.kind !== 'non-stock');
      return {
        count: rows.length,
        nativeCount: rows.filter((e) => e.source === 'native').length,
        importedCount: rows.filter((e) => e.source === 'imported').length,
        giftCount: rows.filter((e) => e.gift).length,
        unknownCount: rows.filter((e) => e.kind === 'unknown').length,
        revenue: monetaryRows.reduce((total, e) => total.plus(e.amount), new Prisma.Decimal(0)).toString(),
      };
    };
    const monthly = Array.from({ length: 6 }, (_, i) => {
      const date = new Date(Date.UTC(year, month - 6 + i, 1) - 7 * 3600000);
      const monthKey = bkkYearMonth(date);
      return { key: monthKey, ...summarize(monthKey) };
    });
    const dayInBangkok = (date: Date) => new Date(date.getTime() + 7 * 3600000).getUTCDate();
    const daysWithSales = (monthKey: string) =>
      selected
        .filter((row) => row.monthKey === monthKey && row.kind !== 'non-stock')
        .map((row) => dayInBangkok(row.date));
    const thisDays = daysWithSales(key),
      previousDays = daysWithSales(previousKey);
    const throughDay = Math.min(
      thisDays.reduce((last, d) => Math.max(last, d), 0),
      previousDays.reduce((last, d) => Math.max(last, d), 0),
    );
    const comparison = throughDay
      ? {
          throughDay,
          previousMonth: previousKey,
          current: thisDays.filter((d) => d <= throughDay).length,
          previous: previousDays.filter((d) => d <= throughDay).length,
        }
      : null;
    const sellers = new Map<string, number>();
    for (const e of selected)
      if (e.name !== null && e.kind !== 'non-stock') sellers.set(e.name, (sellers.get(e.name) ?? 0) + 1);
    return {
      asOf: asOf.toISOString(),
      coverage,
      comparison,
      month: key,
      startDate: startMonth.toISOString(),
      nativeIncluded,
      importedIncluded,
      unattributedCount,
      current: summarize(key),
      previous: summarize(previousKey),
      monthly,
      topSellers: [...sellers]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
    };
  }
}
