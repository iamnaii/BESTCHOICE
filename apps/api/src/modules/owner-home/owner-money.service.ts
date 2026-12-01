import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  OwnerHomeBanks,
  OwnerHomeFinance,
  OwnerHomeProfit,
  OwnerMoneyCompany,
  OwnerProfitMonth,
} from '@installment/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { bangkokCalendarParts, bangkokDateString, bangkokMidnight } from '../../utils/date.util';
import { GeneralLedgerReportService } from '../accounting/general-ledger-report.service';
import { CompanyResolverService } from '../journal/company-resolver.service';
import { installmentCash, installmentPortfolio } from './owner-money-receivables';
import { reconcilePeriods } from './owner-money-reconciliation';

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
    const ranges = Array.from({ length: months }, (_, index) => {
      const start = bangkokMidnight(year, month - months + 1 + index, 1);
      const end =
        index === months - 1
          ? now
          : new Date(bangkokMidnight(year, month - months + 2 + index, 1).getTime() - 1);
      return { start, end };
    });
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
            partial: i === months - 1,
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
      scope.length === 2 && ids.size === 2
        ? await this.read(
            'consolidation',
            this.prisma.$transaction(
              async (tx) => {
                const [trend, checks] = await Promise.all([
                  books(tx),
                  reconcilePeriods(tx, ranges[0].start, now, ids.get('SHOP')!, ids.get('FINANCE')!),
                ]);
                return { trend, checks };
              },
              { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15000 },
            ),
          )
        : null;
    const trend = snapshot?.trend ?? (await books());
    if (scope.length === 2)
      for (const m of trend) {
        const check = snapshot?.checks.get(m.month);
        const issues = Array.from(check?.issues ?? []);
        const status = !snapshot ? 'unavailable' : issues.length ? 'review' : 'ready';
        m.consolidated = {
          status,
          amount:
            status === 'ready'
              ? new Prisma.Decimal(m.perCompany.SHOP!).plus(m.perCompany.FINANCE!).toNumber()
              : null,
          count: status === 'ready' ? (check?.count ?? 0) : null,
          eliminated: status === 'ready' ? (check?.eliminated.toNumber() ?? 0) : null,
          issues,
        };
      }
    return { current: trend[months - 1], trend };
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
