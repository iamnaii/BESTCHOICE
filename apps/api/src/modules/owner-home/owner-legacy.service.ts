import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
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

/**
 * Reads Tooltify sale history (before `cutover`) for the owner overview. Callers check
 * `ownerHistoryAllowed` first. Every line counts toward sales and profit (rule 3); a line counts as
 * a sold device only when the stock graph would count it (`visibleImportedSales`).
 */
@Injectable()
export class OwnerLegacyService {
  constructor(private readonly db: PrismaService) {}

  async periods(periods: DevicePeriods, cutover: Date): Promise<LegacyHistory> {
    const lines =
      +periods.previousMonth.start < +cutover
        ? await this.lines(periods.previousMonth.start, periods.today.end, cutover)
        : [];
    return summarizeLegacySales(lines, periods, cutover);
  }

  async monthlyProfit(months: ReturnType<typeof ownerProfitMonths>, cutover: Date) {
    if (+months[0].start >= +cutover) return new Map<string, Prisma.Decimal>();
    return legacyMonthlyProfit(
      await this.lines(months[0].start, months.at(-1)!.end, cutover),
      months,
      cutover,
    );
  }

  private async lines(start: Date, end: Date, cutover: Date): Promise<LegacySaleLine[]> {
    const ctx = currentDomainAccess();
    if (ctx) await assertImportedSource();
    const db = ctx?.client ?? this.db;
    const rows = await db.importedSale.findMany({
      where: { source: 'TOOLTIFY', soldAt: { gte: start, lte: end, lt: cutover } },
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
    const visible = new Set((await visibleImportedSales(db, rows)).visible.map((row) => row.id));
    return rows.map((row) => ({ ...row, visible: visible.has(row.id) }));
  }
}
