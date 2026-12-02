import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { currentDomainAccess } from '../employee-access/access-execution-context';
import {
  assertImportedSource,
  importedCompanyAllows,
} from '../employee-access/access-imported-source';
import { visibleImportedSales } from '../imported-sales/visible-imported-sales';
import type { DevicePeriods, ownerProfitMonths } from './owner-device-periods';
import {
  legacyMonthlyProfit,
  summarizeLegacySales,
  type LegacyHistory,
  type LegacySaleLine,
} from './owner-legacy-history';

/**
 * Same gate as the sales history's imported bills (`importedReportBills`) for the owner: never a
 * non-owner; in a managed execution only an owner with company-wide SHOP imported-sales access.
 */
export function ownerHistoryAllowed(role: string): boolean {
  const ctx = currentDomainAccess();
  return (
    role === 'OWNER' &&
    (!ctx || (ctx.snapshot.isOwner && importedCompanyAllows('imported-sales.read')))
  );
}

/** Reads Tooltify sale history for the owner overview. Callers check `ownerHistoryAllowed` first. */
@Injectable()
export class OwnerLegacyService {
  constructor(private readonly db: PrismaService) {}

  async periods(periods: DevicePeriods): Promise<LegacyHistory> {
    return summarizeLegacySales(
      await this.lines(periods.previousMonth.start, periods.today.end),
      periods,
    );
  }

  async monthlyProfit(months: ReturnType<typeof ownerProfitMonths>) {
    return legacyMonthlyProfit(await this.lines(months[0].start, months.at(-1)!.end), months);
  }

  private async lines(start: Date, end: Date): Promise<LegacySaleLine[]> {
    const ctx = currentDomainAccess();
    if (ctx) await assertImportedSource();
    const db = ctx?.client ?? this.db;
    const rows = await db.importedSale.findMany({
      where: { source: 'TOOLTIFY', soldAt: { gte: start, lte: end } },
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
        profit: true,
        salespersonName: true,
      },
      orderBy: [{ soldAt: 'asc' }, { id: 'asc' }],
    });
    // Count exactly what the stock graph counts: lines with a verified origin at a live SHOP branch.
    return (await visibleImportedSales(db, rows)).visible;
  }
}
