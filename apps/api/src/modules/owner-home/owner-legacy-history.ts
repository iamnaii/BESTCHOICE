import { Prisma } from '@prisma/client';
import type {
  OwnerEmployeeSales,
  OwnerHomeProfit,
  OwnerHomeResponse,
  OwnerPeriod,
  OwnerProfitMonth,
  OwnerSection,
} from '@installment/shared';
import { tooltifyInventoryKind } from '../imported-sales/tooltify-inventory-kind';
import { profitChange } from './owner-device-periods';

/**
 * Tooltify (pre-cutover) sales on the owner overview. Owner decision 2 Dec 2026:
 * periods before 1 Dec 2026 use the old system's sold units, sales and profit
 * (Tooltify profit = its own sale price minus cost, not a ledger figure).
 * Every number the overview adds from history is merged here, in one place.
 */
export type LegacySaleLine = {
  soldAt: Date;
  category: string;
  productName: string;
  salePrice: Prisma.Decimal;
  profit: Prisma.Decimal;
  salespersonName: string;
};
export interface LegacyPeriodFigures {
  units: number;
  sales: Prisma.Decimal;
  profit: Prisma.Decimal;
  employees: OwnerEmployeeSales[];
}
export type LegacyHistory = Record<OwnerPeriod, LegacyPeriodFigures>;
type Window = { start: Date; end: Date };

export const LEGACY_EMPLOYEE_ID_PREFIX = 'tooltify:';
const UNNAMED_SALESPERSON = 'ไม่ระบุพนักงาน';
const PERIODS: OwnerPeriod[] = ['today', 'monthToDate', 'previousToDate', 'previousMonth'];
const ZERO = new Prisma.Decimal(0);

// Windows are inclusive on both ends, like the native `BETWEEN lo AND hi`.
const inWindow = (at: Date, { start, end }: Window) => +at >= +start && +at <= +end;
const cents = (amount: number) => Math.round(amount * 100);

/** Native employee order: net amount desc, device units desc, then name. */
export function compareEmployeeSales(a: OwnerEmployeeSales, b: OwnerEmployeeSales) {
  return (
    cents(b.amount) - cents(a.amount) ||
    b.units - a.units ||
    a.name.localeCompare(b.name, 'th') ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

function summarize(lines: LegacySaleLine[]): LegacyPeriodFigures {
  const employees = new Map<string, { amount: Prisma.Decimal; units: number }>();
  let units = 0;
  let sales = ZERO;
  let profit = ZERO;
  for (const line of lines) {
    const device = tooltifyInventoryKind(line.category, line.productName) === 'devices' ? 1 : 0;
    const name = line.salespersonName.trim() || UNNAMED_SALESPERSON;
    const employee = employees.get(name) ?? { amount: ZERO, units: 0 };
    employees.set(name, {
      amount: employee.amount.plus(line.salePrice),
      units: employee.units + device,
    });
    units += device;
    sales = sales.plus(line.salePrice);
    profit = profit.plus(line.profit);
  }
  return {
    units,
    sales,
    profit,
    employees: [...employees]
      .map(([name, row]) => ({
        id: LEGACY_EMPLOYEE_ID_PREFIX + name,
        name,
        amount: row.amount.toNumber(),
        units: row.units,
      }))
      .sort(compareEmployeeSales),
  };
}

export function summarizeLegacySales(
  lines: LegacySaleLine[],
  windows: Record<OwnerPeriod, Window>,
): LegacyHistory {
  const history = {} as LegacyHistory;
  for (const period of PERIODS)
    history[period] = summarize(lines.filter((line) => inWindow(line.soldAt, windows[period])));
  return history;
}

/** Σ Tooltify profit per profit-trend month (keyed by `YYYY-MM`); months without history are omitted. */
export function legacyMonthlyProfit(
  lines: LegacySaleLine[],
  months: (Window & { month: string })[],
): Map<string, Prisma.Decimal> {
  const result = new Map<string, Prisma.Decimal>();
  for (const month of months) {
    const inMonth = lines.filter((line) => inWindow(line.soldAt, month));
    if (inMonth.length)
      result.set(
        month.month,
        inMonth.reduce((sum, line) => sum.plus(line.profit), ZERO),
      );
  }
  return result;
}

function withMonthProfit(month: OwnerProfitMonth, profit: Prisma.Decimal | undefined) {
  return profit && !profit.isZero() ? { ...month, legacyProfit: profit.toNumber() } : month;
}

/** Profit trend (`GET /owner-home/profit`): history sits beside the ledger figures, never in them. */
export function withLegacyProfit(
  report: OwnerHomeProfit,
  monthly: Map<string, Prisma.Decimal>,
): OwnerHomeProfit {
  const trend = report.trend.map((month) => withMonthProfit(month, monthly.get(month.month)));
  const current =
    trend.find((month) => month.month === report.current.month) ??
    withMonthProfit(report.current, monthly.get(report.current.month));
  return { ...report, current, trend };
}

/**
 * `legacy` undefined or `data: null` = history excluded for this reader: the native response is returned.
 * `unavailable` = the history read failed: every figure that should include history is withheld
 * rather than shown as a native-only number (the reason the overview showed November as zero).
 */
export function mergeLegacyHistory(
  response: OwnerHomeResponse,
  legacy: OwnerSection<LegacyHistory | null> | undefined,
): OwnerHomeResponse {
  if (!legacy || (legacy.status === 'ready' && !legacy.data)) return response;
  const shop = response.shop;
  if (legacy.status === 'unavailable') {
    return {
      ...response,
      ...(response.devices && {
        devices: { ...response.devices, sold: { status: 'unavailable' } },
      }),
      ...(shop?.status === 'ready' && {
        shop: { status: 'ready', data: { ...shop.data, sales: { status: 'unavailable' } } },
      }),
      profit: { status: 'unavailable' },
    };
  }
  const history = legacy.data!;
  const merged: OwnerHomeResponse = { ...response };

  const sold = response.devices?.sold;
  if (response.devices && sold?.status === 'ready') {
    const counts = { ...sold.data };
    for (const period of PERIODS) {
      const native = counts[period];
      counts[period] = native == null ? native : native + history[period].units;
    }
    merged.devices = { ...response.devices, sold: { status: 'ready', data: counts } };
  }

  const sales = shop?.status === 'ready' ? shop.data.sales : undefined;
  if (shop?.status === 'ready' && sales?.status === 'ready') {
    const employeesByPeriod = { ...sales.data.employeesByPeriod };
    for (const period of PERIODS) {
      const rows = history[period].employees;
      if (rows.length)
        employeesByPeriod[period] = [...employeesByPeriod[period], ...rows].sort(
          compareEmployeeSales,
        );
    }
    merged.shop = {
      status: 'ready',
      data: {
        ...shop.data,
        sales: {
          status: 'ready',
          data: { ...sales.data, employees: employeesByPeriod.today, employeesByPeriod },
        },
      },
    };
  }

  if (response.profit.status === 'ready') {
    const report = response.profit.data;
    const current = withMonthProfit(report.current, history.monthToDate.profit);
    const trend = report.trend.map((month) => (month === report.current ? current : month));
    let comparison = report.comparison;
    if (comparison) {
      const add = (period: OwnerPeriod) => {
        const window = comparison![period];
        const profit = history[period].profit;
        return window.status === 'unavailable' || window.amount == null || profit.isZero()
          ? window
          : { ...window, amount: profit.plus(window.amount).toNumber() };
      };
      const monthToDate = add('monthToDate');
      const previousToDate = add('previousToDate');
      comparison = {
        today: add('today'),
        monthToDate,
        previousMonth: add('previousMonth'),
        previousToDate,
        ...profitChange(monthToDate.amount, previousToDate.amount),
      };
    }
    merged.profit = {
      status: 'ready',
      data: { ...report, current, trend, ...(comparison && { comparison }) },
    };
  }

  const periods = PERIODS.filter(
    (period) => history[period].units > 0 || !history[period].profit.isZero(),
  );
  if (periods.length) merged.legacyHistory = { periods };
  return merged;
}
