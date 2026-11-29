import type { StockInventoryScope } from '@installment/shared';
import type { PrismaService } from '../../../prisma/prisma.service';
import {
  currentDomainAccess,
  domainAccessClient,
} from '../../employee-access/access-execution-context';
import {
  assertImportedSource,
  importedCompanyAllows,
} from '../../employee-access/access-imported-source';
import { stockInventoryWhere } from '../stock-inventory-filter';
import { stockAnalyticsWindow, StockSalesActor } from './stock-sales-analytics.service';
import { bkkYearMonth } from '../../../utils/date.util';

/** Receipt evidence is a reporting ledger, never an inventory mutation. */
export class StockIntakeAnalyticsService {
  constructor(private readonly base: PrismaService) {}
  async read(
    branchId: string | undefined,
    scope: StockInventoryScope,
    asOf: Date,
    actor?: StockSalesActor,
  ) {
    const ctx = currentDomainAccess(),
      db = domainAccessClient(this.base);
    const legacy = !ctx && actor && !actor.access?.managed ? actor : undefined;
    const importedIncluded = ctx
      ? importedCompanyAllows('imported-sales.read')
      : !!legacy && ['OWNER', 'ACCOUNTANT', 'FINANCE_MANAGER'].includes(legacy.role);
    const { start, year, month } = stockAnalyticsWindow(asOf);
    const window = { gte: start, lte: asOf };
    const products = await db.product.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        AND: [stockInventoryWhere(scope)],
        OR: [{ stockInDate: window }, { stockInDate: null, createdAt: window }],
      },
      select: { id: true, stockInDate: true, createdAt: true, deletedAt: true },
    });
    let imported: { receivedAt: Date }[] = [];
    const suppressed = new Set<string>();
    let coverage: { from: string; to: string }[] = [];
    if (importedIncluded) {
      if (ctx) await assertImportedSource();
      const tuples = ctx?.scope.tuples.filter((t) => t.userId === ctx.scope.userId) ?? [];
      const companyAccess = !ctx || tuples.some((t) => t.scope === 'COMPANY');
      const allowed = tuples.flatMap((t) => (t.scope === 'BRANCHES' ? [...t.branchIds] : []));
      const branches = await db.branch.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          company: { companyCode: 'SHOP', isActive: true, deletedAt: null },
          ...(branchId ? { id: branchId } : {}),
          ...(!companyAccess ? { AND: { id: { in: allowed } } } : {}),
        },
        select: { id: true },
      });
      const batches = await db.importedStockReceiptBatch.findMany({
        where: {
          branchId: { in: branches.map((b) => b.id) },
          storeKey: { startsWith: 'TOOLTIFY_' },
          status: 'VERIFIED',
          deletedAt: null,
          rangeFrom: { lte: asOf },
          rangeTo: { gte: start },
        },
        select: { id: true, rangeFrom: true, rangeTo: true, proof: true },
      });
      for (const batch of batches) {
        const proof = batch.proof as {
          archivedCopies?: { productId: string; referenceStockInDate: string; deletedAt: string }[];
        };
        for (const a of proof.archivedCopies ?? []) {
          const p = products.find((p) => p.id === a.productId);
          if (
            p?.deletedAt?.toISOString() === a.deletedAt &&
            (p.stockInDate ?? p.createdAt).toISOString() === a.referenceStockInDate
          )
            suppressed.add(p.id);
        }
      }
      const batchIds = batches.map((b) => b.id);
      coverage = batches.map((b) => ({
        from: b.rangeFrom.toISOString(),
        to: b.rangeTo.toISOString(),
      }));
      const kind =
        scope === 'devices' ? 'DEVICE' : scope === 'accessories' ? 'ACCESSORY' : undefined;
      imported = await db.importedStockReceipt.findMany({
        where: {
          batchId: { in: batchIds },
          deletedAt: null,
          receivedAt: window,
          kind: kind ?? { in: ['DEVICE', 'ACCESSORY'] },
        },
        select: { receivedAt: true },
      });
      // Read links independently of the current graph window/category: the source
      // date or category can differ from its opening-stock copy.
      const links = await db.importedStockReceiptLink.findMany({
        where: {
          deletedAt: null,
          productId: { in: products.map((p) => p.id) },
          receipt: {
            deletedAt: null,
            receivedAt: { lte: asOf },
            batch: {
              branchId: { in: branches.map((b) => b.id) },
              status: 'VERIFIED',
              deletedAt: null,
              storeKey: { startsWith: 'TOOLTIFY_' },
            },
          },
        },
        select: { productId: true, referenceStockInDate: true },
      });
      for (const l of links) {
        const p = products.find((p) => p.id === l.productId);
        if (p && (p.stockInDate ?? p.createdAt).getTime() === l.referenceStockInDate.getTime())
          suppressed.add(p.id);
      }
    }
    const dates = [
      ...products.filter((p) => !suppressed.has(p.id)).map((p) => p.stockInDate ?? p.createdAt),
      ...imported.map((e) => e.receivedAt),
    ];
    return {
      importedIncluded,
      coverage,
      importedCount: imported.length,
      suppressedOpeningCopies: suppressed.size,
      monthly: Array.from({ length: 6 }, (_, i) => {
        const key = bkkYearMonth(new Date(Date.UTC(year, month - 6 + i, 1) - 7 * 3600000));
        return { key, count: dates.filter((d) => bkkYearMonth(d) === key).length };
      }),
    };
  }
}
