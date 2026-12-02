import type { StockInventoryScope } from '@installment/shared';
import type { PrismaService } from '../../../prisma/prisma.service';
import {
  currentDomainAccess,
  domainAccessClient,
} from '../../employee-access/access-execution-context';
import { importedCompanyAllows } from '../../employee-access/access-imported-source';
import { stockInventoryWhere } from '../stock-inventory-filter';
import { stockAnalyticsWindow, StockSalesActor } from './stock-sales-analytics.service';
import { bkkYearMonth } from '../../../utils/date.util';
import { readTooltifyIntakeHistory } from './tooltify-intake-history';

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
    let suppressed = new Set<string>();
    let coverage: { from: string; to: string }[] = [];
    if (importedIncluded) {
      const kind =
        scope === 'devices' ? 'DEVICE' : scope === 'accessories' ? 'ACCESSORY' : undefined;
      ({ imported, suppressed, coverage } = await readTooltifyIntakeHistory(db, {
        branchId,
        start,
        asOf,
        kind,
        products,
      }));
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
