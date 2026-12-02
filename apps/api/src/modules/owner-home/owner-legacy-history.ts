import { Prisma } from '@prisma/client';
import type {
  OwnerEmployeeSales,
  OwnerHomeProfit,
  OwnerHomeResponse,
  OwnerPeriod,
  OwnerProfitMonth,
  OwnerProfitWindow,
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
  /** Counted as a sold device only when the stock graph would count it (`visibleImportedSales`). */
  visible: boolean;
};
export interface LegacyPeriodFigures {
  /** Visible device lines (stock graph parity). */
  units: number;
  /** Device lines in sales/profit but not in `units` (no verified live SHOP branch). */
  unattributedDevices: number;
  /** Σ sale price and Σ profit of every line. */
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
  let unattributedDevices = 0;
  let sales = ZERO;
  let profit = ZERO;
  for (const line of lines) {
    const device = tooltifyInventoryKind(line.category, line.productName) === 'devices';
    const counted = device && line.visible ? 1 : 0;
    const name = line.salespersonName.trim() || UNNAMED_SALESPERSON;
    const employee = employees.get(name) ?? { amount: ZERO, units: 0 };
    employees.set(name, {
      amount: employee.amount.plus(line.salePrice),
      units: employee.units + counted,
    });
    units += counted;
    if (device && !line.visible) unattributedDevices++;
    sales = sales.plus(line.salePrice);
    profit = profit.plus(line.profit);
  }
  return {
    units,
    unattributedDevices,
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

/** Windows that start before the cutover — the only ones Tooltify history can touch. */
export function historyPeriods(windows: Record<OwnerPeriod, Window>, cutover: Date): OwnerPeriod[] {
  return PERIODS.filter((period) => +windows[period].start < +cutover);
}

// History stops at the cutover: a Tooltify line dated on or after it is never added.
const beforeCutover = (lines: LegacySaleLine[], cutover: Date) =>
  lines.filter((line) => +line.soldAt < +cutover);

export function summarizeLegacySales(
  lines: LegacySaleLine[],
  windows: Record<OwnerPeriod, Window>,
  cutover: Date,
): LegacyHistory {
  const history = {} as LegacyHistory;
  const before = beforeCutover(lines, cutover);
  for (const period of PERIODS)
    history[period] = summarize(before.filter((line) => inWindow(line.soldAt, windows[period])));
  return history;
}

/** Σ Tooltify profit per profit-trend month (keyed by `YYYY-MM`); months without history are omitted. */
export function legacyMonthlyProfit(
  lines: LegacySaleLine[],
  months: (Window & { month: string })[],
  cutover: Date,
): Map<string, Prisma.Decimal> {
  const result = new Map<string, Prisma.Decimal>();
  const before = beforeCutover(lines, cutover);
  for (const month of months) {
    const inMonth = before.filter((line) => inWindow(line.soldAt, month));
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
 * `unavailable` = the history read failed: the figures of `history` periods (those that start before
 * the cutover — `historyPeriods`) are withheld rather than shown as native-only numbers (the reason
 * the overview showed November as zero); later periods stay native.
 */
export function mergeLegacyHistory(
  response: OwnerHomeResponse,
  legacy: OwnerSection<LegacyHistory | null> | undefined,
  history: OwnerPeriod[],
): OwnerHomeResponse {
  if (!legacy || (legacy.status === 'ready' && !legacy.data)) return response;
  const figures = legacy.status === 'ready' ? legacy.data! : null;
  const failed = (period: OwnerPeriod) => !figures && history.includes(period);
  const merged: OwnerHomeResponse = { ...response };

  const sold = response.devices?.sold;
  if (response.devices && sold?.status === 'ready') {
    const counts = { ...sold.data };
    for (const period of PERIODS) {
      const native = counts[period];
      counts[period] = failed(period)
        ? null
        : native == null || !figures
          ? native
          : native + figures[period].units;
    }
    merged.devices = { ...response.devices, sold: { status: 'ready', data: counts } };
  }

  const shop = response.shop;
  const sales = shop?.status === 'ready' ? shop.data.sales : undefined;
  if (figures && shop?.status === 'ready' && sales?.status === 'ready') {
    const employeesByPeriod = { ...sales.data.employeesByPeriod };
    for (const period of PERIODS) {
      const rows = figures[period].employees;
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
    const current = figures
      ? withMonthProfit(report.current, figures.monthToDate.profit)
      : report.current;
    const trend = report.trend.map((month) => (month === report.current ? current : month));
    let comparison = report.comparison;
    if (comparison) {
      const add = (period: OwnerPeriod): OwnerProfitWindow => {
        const window = comparison![period];
        if (failed(period)) return { ...window, status: 'unavailable', amount: null };
        const profit = figures?.[period].profit;
        return !profit ||
          window.status === 'unavailable' ||
          window.amount == null ||
          profit.isZero()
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

  if (!figures) {
    const unavailable = PERIODS.filter(failed);
    if (unavailable.length) merged.legacyHistory = { periods: [], unavailable };
    return merged;
  }
  const periods = PERIODS.filter(
    (period) => figures[period].units > 0 || !figures[period].profit.isZero(),
  );
  const unattributed = PERIODS.filter((period) => figures[period].unattributedDevices > 0);
  if (periods.length)
    merged.legacyHistory = {
      periods,
      ...(unattributed.length > 0 && {
        unattributedDevices: Object.fromEntries(
          unattributed.map((period) => [period, figures[period].unattributedDevices]),
        ),
      }),
    };
  return merged;
}
