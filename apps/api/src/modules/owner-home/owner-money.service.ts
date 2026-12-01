import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  OwnerHomeBanks,
  OwnerHomeFinance,
  OwnerHomeProfit,
  OwnerMoneyCompany,
  OwnerProfitMonth,
  OwnerProfitWindow,
} from '@installment/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  bangkokCalendarParts,
  bangkokDateString,
  bangkokMidnight,
  bangkokStartOfDay,
} from '../../utils/date.util';
import { GeneralLedgerReportService } from '../accounting/general-ledger-report.service';
import { CompanyResolverService } from '../journal/company-resolver.service';
import { installmentCash, installmentPortfolio } from './owner-money-receivables';
import { outstandingDifferences, reconcilePeriod } from './owner-money-reconciliation';

@Injectable()
export class OwnerMoneyService {
  private readonly logger = new Logger(OwnerMoneyService.name);
  private readonly companies: CompanyResolverService;
  private readonly ledger: GeneralLedgerReportService;

  constructor(private readonly prisma: PrismaService) {
    this.companies = new CompanyResolverService(prisma);
    this.ledger = new GeneralLedgerReportService(prisma, this.companies);
  }

  private async read<T>(source: string, operation: Promise<T>): Promise<T | null> {
    try {
      return await operation;
    } catch (error) {
      this.logger.warn(
        `Owner overview could not read ${source} (${error instanceof Error ? error.name : 'error'})`,
      );
      return null;
    }
  }

  async finance(now: Date, branchId?: string): Promise<OwnerHomeFinance> {
    const id = await this.companies.getFinanceCompanyId();
    const [receipts, portfolio] = await Promise.all([
      this.read('installment receipts', installmentCash(this.prisma, id, now, branchId)),
      this.read('installment portfolio', installmentPortfolio(this.prisma, id, now, branchId)),
    ]);
    return { receipts: receipts ?? { status: 'unavailable', amount: null, rows: [] }, portfolio };
  }

  async profit(
    now: Date,
    companies: readonly string[],
    months: 1 | 6 = 6,
  ): Promise<OwnerHomeProfit> {
    const { year, month } = bangkokCalendarParts(now);
    // The summary also needs last month's closing balance. The detail still loads six months.
    const monthCount = months === 1 ? 2 : months;
    const monthly = Array.from({ length: monthCount }, (_, index) => {
      const start = bangkokMidnight(year, month - monthCount + 1 + index, 1);
      const end =
        index === monthCount - 1
          ? now
          : new Date(bangkokMidnight(year, month - monthCount + 2 + index, 1).getTime() - 1);
      return { start, end };
    });
    const currentIndex = monthCount - 1;
    const currentMonth = monthly[currentIndex];
    const previousMonth = monthly[currentIndex - 1];
    const ranges = [...monthly];
    // On the first of the month, today and month-to-date are the same read.
    function rangeIndex(start: Date, end: Date) {
      const existing = ranges.findIndex((range) => +range.start === +start && +range.end === +end);
      return existing >= 0 ? existing : ranges.push({ start, end }) - 1;
    }
    const comparison =
      months === 1
        ? {
            today: rangeIndex(bangkokStartOfDay(now), now),
            previousToDate: rangeIndex(
              previousMonth.start,
              new Date(
                Math.min(+previousMonth.end, +previousMonth.start + (+now - +currentMonth.start)),
              ),
            ),
          }
        : undefined;

    const scope = (['SHOP', 'FINANCE'] as const).filter((company) => companies.includes(company));
    const ids = new Map<OwnerMoneyCompany, string>();
    await Promise.all(
      scope.map(async (company) => {
        const id = await this.read(
          company,
          company === 'SHOP'
            ? this.companies.getShopCompanyId()
            : this.companies.getFinanceCompanyId(),
        );
        if (id) ids.set(company, id);
      }),
    );
    const books = (client?: Prisma.TransactionClient) =>
      Promise.all(
        ranges.map(async ({ start, end }, i) => {
          const result: OwnerProfitMonth = {
            month: bangkokDateString(start).slice(0, 7),
            partial: i === currentIndex || i >= monthCount,
            perCompany: {},
          };
          await Promise.all(
            scope.map(async (company) => {
              const id = ids.get(company);
              if (!id) return;
              const query = this.ledger.getProfitLossFromJournal(start, end, id, company, client);
              // PostgreSQL aborts a transaction on a failed query. Allow it to roll
              // back and read each available company's figures independently below.
              const pl = client
                ? await query
                : await this.read(company + ' income statement', query);
              if (!pl) return;
              result.perCompany[company] = pl.netIncome.toNumber();
              if (company === 'SHOP') {
                const total = (rows: { code: string; amount: Prisma.Decimal }[], prefix: string) =>
                  rows
                    .filter((row) => row.code.startsWith(prefix))
                    .reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
                result.shopGross = total(pl.revenue.rows, 'S41')
                  .minus(total(pl.expenses.rows, 'S50'))
                  .toNumber();
              }
            }),
          );
          return result;
        }),
      );

    const snapshot =
      ids.size === scope.length && scope.length > 0
        ? await this.read(
            'profit periods',
            this.prisma.$transaction(
              async (tx) => {
                const periods = await books(tx);
                if (scope.length !== 2) return periods;
                const shop = ids.get('SHOP')!;
                const finance = ids.get('FINANCE')!;
                const balances = await outstandingDifferences(
                  tx,
                  ranges.map((range) => range.end),
                  shop,
                  finance,
                );
                for (const [i, period] of periods.entries()) {
                  const { start, end } = ranges[i];
                  const check = await reconcilePeriod(tx, start, end, shop, finance);
                  for (const row of balances) {
                    if (row.cutoffKey === end.toISOString())
                      check.issues.add('ตรวจยอดคงค้างของเอกสาร ' + row.reference);
                  }
                  const issues = [...check.issues];
                  period.consolidated = {
                    status: issues.length ? 'review' : 'ready',
                    amount: issues.length
                      ? null
                      : new Prisma.Decimal(period.perCompany.SHOP!)
                          .plus(period.perCompany.FINANCE!)
                          .toNumber(),
                    count: issues.length ? null : check.count,
                    eliminated: issues.length ? null : check.eliminated.toNumber(),
                    issues,
                  };
                }
                return periods;
              },
              { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15000 },
            ),
          )
        : null;
    // Keep the existing per-company diagnostic figures if reconciliation or the snapshot fails.
    const periods = snapshot ?? (await books());
    if (!snapshot && scope.length === 2) {
      for (const period of periods) {
        period.consolidated = {
          status: 'unavailable',
          amount: null,
          count: null,
          eliminated: null,
          issues: [],
        };
      }
    }
    const current = periods[currentIndex];
    const result: OwnerHomeProfit = { current, trend: months === 1 ? [current] : periods };
    if (comparison) {
      function window(index: number): OwnerProfitWindow {
        const period = periods[index];
        const range = ranges[index];
        const amount =
          scope.length === 2 ? period.consolidated?.amount : period.perCompany[scope[0]];
        return {
          start: range.start.toISOString(),
          end: range.end.toISOString(),
          status: !snapshot
            ? 'unavailable'
            : (period.consolidated?.status ?? (amount == null ? 'unavailable' : 'ready')),
          amount: snapshot ? (amount ?? null) : null,
        };
      }
      const monthToDate = window(currentIndex);
      const previousToDate = window(comparison.previousToDate);
      const delta =
        monthToDate.amount == null || previousToDate.amount == null
          ? null
          : new Prisma.Decimal(monthToDate.amount).minus(previousToDate.amount);
      result.comparison = {
        today: window(comparison.today),
        monthToDate,
        previousMonth: window(currentIndex - 1),
        previousToDate,
        changeAmount: delta?.toNumber() ?? null,
        changePercent:
          delta && previousToDate.amount != null && previousToDate.amount > 0
            ? delta.times(100).div(previousToDate.amount).toDecimalPlaces(2).toNumber()
            : null,
      };
    }
    return result;
  }

  async banks(now: Date, companies: readonly string[]): Promise<OwnerHomeBanks> {
    const scope = (['SHOP', 'FINANCE'] as const).filter((code) => companies.includes(code));
    if (!scope.length) return { rows: [] };
    const ids = await Promise.all(
      scope.map((code) =>
        code === 'SHOP' ? this.companies.getShopCompanyId() : this.companies.getFinanceCompanyId(),
      ),
    );
    // Some historical company records have no code. A relational settlement FK
    // connecting BOTH authorized books is positive provenance for that journal.
    // A shared account code, account name or free-text metadata proves nothing.
    const legacy =
      scope.length === 2
        ? Prisma.sql`OR (co.company_code IS NULL AND EXISTS (
      SELECT 1 FROM inter_company_transactions t
      WHERE t.journal_entry_id = je.id AND t.deleted_at IS NULL
        AND t.from_company_id IN (${Prisma.join(ids)}) AND t.to_company_id IN (${Prisma.join(ids)})
        AND t.from_company_id <> t.to_company_id
    ))`
        : Prisma.empty;
    type Row = {
      company: OwnerMoneyCompany | 'UNATTRIBUTED';
      accountCode: string;
      name: string;
      balance: Prisma.Decimal;
    };
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT COALESCE(co.company_code, 'UNATTRIBUTED') AS company, l.account_code AS "accountCode",
             COALESCE(b.account_name, a.name, l.account_code) AS name, SUM(l.debit-l.credit) AS balance
      FROM journal_entries je JOIN company_info co ON co.id = je.company_id AND co.deleted_at IS NULL
      JOIN journal_lines l ON l.journal_entry_id = je.id AND l.deleted_at IS NULL
      LEFT JOIN bank_accounts b ON b.account_code = l.account_code AND b.deleted_at IS NULL
      LEFT JOIN chart_of_accounts a ON a.code = l.account_code AND a."deletedAt" IS NULL
      WHERE (je.company_id IN (${Prisma.join(ids)}) ${legacy})
        AND je.status = 'POSTED' AND je.deleted_at IS NULL AND je.entry_date <= ${now.toISOString()}::timestamp
        AND (b.account_type IN ('SAVINGS','CURRENT','FIXED') OR (b.id IS NULL AND l.account_code ~ '^S?11-12[0-9]{2}$'))
      GROUP BY co.company_code, l.account_code, b.account_name, a.name ORDER BY company, l.account_code
    `;
    return { rows: rows.map((row) => ({ ...row, balance: row.balance.toNumber() })) };
  }
}
