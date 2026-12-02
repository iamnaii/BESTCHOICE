import { Prisma } from '@prisma/client';
import type {
  OwnerEmployeeSales,
  OwnerHomeProfit,
  OwnerHomeResponse,
  OwnerProfitMonth,
  OwnerProfitWindow,
} from '@installment/shared';
import { TOOLTIFY_CUTOVER_AT } from '../imported-sales/tooltify-cutover';
import { ownerPeriods, ownerProfitMonths } from './owner-device-periods';
import {
  historyPeriods,
  legacyMonthlyProfit,
  mergeLegacyHistory,
  summarizeLegacySales,
  withLegacyProfit,
  type LegacyHistory,
  type LegacySaleLine,
} from './owner-legacy-history';

const dec = (n: number) => new Prisma.Decimal(n);
const at = (iso: string) => new Date(iso + '+07:00');
const now = at('2026-12-02T10:00:00');
const periods = ownerPeriods(now);
const cutover = TOOLTIFY_CUTOVER_AT;
const before = historyPeriods(periods, cutover);

function line(
  soldAt: string,
  category: string,
  productName: string,
  salePrice: number,
  profit: number,
  salespersonName: string,
  visible = true,
): LegacySaleLine {
  return {
    soldAt: at(soldAt),
    category,
    productName,
    salePrice: dec(salePrice),
    profit: dec(profit),
    salespersonName,
    visible,
  };
}

// Fictional Tooltify lines (one bill = several lines).
const lines = [
  line('2026-11-01T09:00:00', 'iPhone มือ 2', 'iPhone 13', 10000, 2000, '  สมชาย  '),
  line('2026-11-01T09:00:00', 'Accessories', 'เคส', 0, -50, 'สมชาย'),
  line('2026-11-01T09:00:00', '-', 'ส่วนลดเงินดาวน์ 500', -500, -500, 'สมชาย'),
  line('2026-11-20T12:00:00', 'iPhone มือ 1', 'iPhone 16', 30000, 5000, 'สมหญิง'),
  line('2026-11-20T12:00:00', 'iPhone มือ 2', 'iPhone 11 แถม', 0, -4000, '  '),
  line('2026-11-30T23:59:59.999', 'Accessories', 'สายชาร์จ', 300, 100, 'สมหญิง'),
  line('2026-12-01T00:00:00', 'iPhone มือ 2', 'iPhone 12', 9999, 999, 'สมหญิง'),
  line('2026-10-31T23:59:59.999', 'iPhone มือ 2', 'iPhone X', 8888, 888, 'สมชาย'),
  // No verified branch origin (or origin branch now inactive): amounts count, units do not.
  line('2026-11-25T12:00:00', 'iPhone มือ 2', 'iPhone 7', 5000, 500, 'สมชาย', false),
  line('2026-11-26T12:00:00', 'Accessories', 'ฟิล์ม', 200, 150, 'สมหญิง', false),
];

const window = (
  amount: number | null,
  status: OwnerProfitWindow['status'] = 'ready',
): OwnerProfitWindow => ({ start: '', end: '', status, amount });

function month(key: string, partial = false): OwnerProfitMonth {
  return {
    month: key,
    partial,
    perCompany: { SHOP: 100, FINANCE: 200 },
    consolidated: { status: 'ready', amount: 300, count: 0, eliminated: 0, issues: [] },
  };
}

function response(): OwnerHomeResponse {
  const native: Record<string, OwnerEmployeeSales[]> = {
    today: [{ id: 'user-a', name: 'เอ', amount: 12000, units: 1 }],
    monthToDate: [{ id: 'user-a', name: 'เอ', amount: 12000, units: 1 }],
    previousToDate: [],
    previousMonth: [{ id: 'user-n', name: 'นภา', amount: 14500, units: 2 }],
  };
  const current = month('2026-12', true);
  return {
    asOf: now.toISOString(),
    companies: ['SHOP', 'FINANCE'],
    devices: {
      periods: {
        today: { start: '', end: '' },
        monthToDate: { start: '', end: '' },
        previousToDate: { start: '', end: '' },
        previousMonth: { start: '', end: '' },
      },
      sold: {
        status: 'ready',
        data: { today: 2, monthToDate: null, previousToDate: 0, previousMonth: 0 },
      },
      received: {
        status: 'ready',
        data: { today: 1, monthToDate: 1, previousToDate: 1, previousMonth: 1 },
      },
    },
    shop: {
      status: 'ready',
      data: {
        sales: {
          status: 'ready',
          data: {
            amount: 12000,
            units: 1,
            employees: native.today,
            employeesByPeriod: native as never,
          },
        },
        branches: {
          status: 'ready',
          data: [{ id: 'b', name: 'สาขา', sales: 12000, units: 1, profit: 1, known: 1, bills: 1 }],
        },
        cashVariance: { status: 'unavailable' },
        poApproval: { status: 'unavailable' },
        stockApproval: { status: 'unavailable' },
        payables: { status: 'unavailable' },
      },
    },
    profit: {
      status: 'ready',
      data: {
        current,
        trend: [current],
        comparison: {
          today: window(100),
          monthToDate: window(500),
          previousMonth: window(null, 'review'),
          previousToDate: window(200),
          changeAmount: 300,
          changePercent: 150,
        },
      },
    },
  };
}

describe('summarizeLegacySales', () => {
  const history = summarizeLegacySales(lines, periods, cutover);

  it('counts visible device lines only (gift devices included), sums every line amount and profit', () => {
    expect(history.previousMonth.units).toBe(3);
    expect(history.previousMonth.unattributedDevices).toBe(1);
    expect(history.previousMonth.sales.toString()).toBe('45000');
    expect(history.previousMonth.profit.toString()).toBe('3200');
    expect(history.previousToDate.units).toBe(1);
    expect(history.previousToDate.unattributedDevices).toBe(0);
    expect(history.previousToDate.sales.toString()).toBe('9500');
    expect(history.previousToDate.profit.toString()).toBe('1450');
  });

  it('uses inclusive window edges, ignores rows outside every window and stops at the cutover', () => {
    expect(history.monthToDate.units).toBe(0);
    expect(history.monthToDate.sales.isZero()).toBe(true);
    expect(history.monthToDate.employees).toEqual([]);
    expect(history.today.units).toBe(0);
    expect(history.today.profit.isZero()).toBe(true);
    expect(history.today.employees).toEqual([]);
    const later = summarizeLegacySales(lines, periods, at('2026-12-02T00:00:00'));
    expect(later.monthToDate.units).toBe(1);
    expect(later.monthToDate.sales.toString()).toBe('9999');
  });

  it('groups trimmed salesperson names, names blanks, prefixes ids and orders like native rows', () => {
    expect(history.previousMonth.employees).toEqual([
      { id: 'tooltify:สมหญิง', name: 'สมหญิง', amount: 30500, units: 1 },
      { id: 'tooltify:สมชาย', name: 'สมชาย', amount: 14500, units: 1 },
      { id: 'tooltify:ไม่ระบุพนักงาน', name: 'ไม่ระบุพนักงาน', amount: 0, units: 1 },
    ]);
  });

  it('lists only the windows that start before the cutover', () => {
    expect(before).toEqual(['previousToDate', 'previousMonth']);
    expect(historyPeriods(ownerPeriods(at('2027-01-15T10:00:00')), cutover)).toEqual([]);
    expect(historyPeriods(ownerPeriods(at('2026-11-15T10:00:00')), cutover)).toEqual([
      'today',
      'monthToDate',
      'previousToDate',
      'previousMonth',
    ]);
  });
});

describe('mergeLegacyHistory', () => {
  const history = summarizeLegacySales(lines, periods, cutover);
  const merged = mergeLegacyHistory(response(), { status: 'ready', data: history }, before);

  it('adds legacy units to resolved sold counts and keeps unresolved counts unresolved', () => {
    expect(merged.devices?.sold).toEqual({
      status: 'ready',
      data: { today: 2, monthToDate: null, previousToDate: 1, previousMonth: 3 },
    });
    expect(merged.devices?.received).toEqual(response().devices?.received);
  });

  it('adds legacy profit to ready windows only and recomputes the change with the same formula', () => {
    if (merged.profit.status !== 'ready') throw new Error('profit');
    const comparison = merged.profit.data.comparison!;
    expect(comparison.today.amount).toBe(100);
    expect(comparison.monthToDate.amount).toBe(500);
    expect(comparison.previousToDate.amount).toBe(1650);
    expect(comparison.previousMonth).toEqual(window(null, 'review'));
    expect(comparison.changeAmount).toBe(-1150);
    expect(comparison.changePercent).toBe(-69.7);
    expect(merged.profit.data.current.legacyProfit).toBeUndefined();
    expect(merged.profit.data.current.perCompany).toEqual({ SHOP: 100, FINANCE: 200 });
  });

  it('leaves an unavailable profit window untouched', () => {
    const base = response();
    if (base.profit.status !== 'ready') throw new Error('profit');
    base.profit.data.comparison!.previousToDate = window(null, 'unavailable');
    const result = mergeLegacyHistory(base, { status: 'ready', data: history }, before);
    if (result.profit.status !== 'ready') throw new Error('profit');
    expect(result.profit.data.comparison!.previousToDate).toEqual(window(null, 'unavailable'));
    expect(result.profit.data.comparison!.changeAmount).toBeNull();
    expect(result.profit.data.comparison!.changePercent).toBeNull();
  });

  it('appends legacy employees and orders each period by amount, units, then name', () => {
    if (merged.shop?.status !== 'ready' || merged.shop.data.sales.status !== 'ready')
      throw new Error('sales');
    const sales = merged.shop.data.sales.data;
    expect(sales.employeesByPeriod.previousMonth.map((row) => row.id)).toEqual([
      'tooltify:สมหญิง',
      'user-n',
      'tooltify:สมชาย',
      'tooltify:ไม่ระบุพนักงาน',
    ]);
    expect(sales.employeesByPeriod.monthToDate).toEqual([
      { id: 'user-a', name: 'เอ', amount: 12000, units: 1 },
    ]);
    expect(sales.employees).toEqual(sales.employeesByPeriod.today);
    expect(sales.amount).toBe(12000);
    const base = response().shop;
    if (base?.status !== 'ready') throw new Error('shop');
    expect(merged.shop.data.branches).toEqual(base.data.branches);
  });

  it('marks only periods with legacy units or legacy profit and reports unattributed devices', () => {
    expect(merged.legacyHistory).toEqual({
      periods: ['previousToDate', 'previousMonth'],
      unattributedDevices: { previousMonth: 1 },
    });
    const empty = {
      units: 0,
      unattributedDevices: 0,
      sales: dec(0),
      profit: dec(0),
      employees: [],
    };
    const quiet: LegacyHistory = {
      ...history,
      monthToDate: { ...empty, sales: dec(300) },
      previousToDate: empty,
      previousMonth: { ...empty, profit: dec(-1) },
    };
    expect(
      mergeLegacyHistory(response(), { status: 'ready', data: quiet }, before).legacyHistory,
    ).toEqual({ periods: ['previousMonth'] });
    const none: LegacyHistory = { ...quiet, previousMonth: empty };
    expect(
      mergeLegacyHistory(response(), { status: 'ready', data: none }, before),
    ).not.toHaveProperty('legacyHistory');
  });

  it('returns the native response when history is excluded', () => {
    const base = response();
    expect(mergeLegacyHistory(base, undefined, before)).toBe(base);
    expect(mergeLegacyHistory(base, { status: 'ready', data: null }, before)).toBe(base);
  });

  it('withholds only the pre-cutover periods when the history read failed', () => {
    const result = mergeLegacyHistory(response(), { status: 'unavailable' }, before);
    expect(result.devices?.sold).toEqual({
      status: 'ready',
      data: { today: 2, monthToDate: null, previousToDate: null, previousMonth: null },
    });
    expect(result.devices?.received).toEqual(response().devices?.received);
    if (result.profit.status !== 'ready') throw new Error('profit');
    const comparison = result.profit.data.comparison!;
    expect(comparison.today).toEqual(window(100));
    expect(comparison.monthToDate).toEqual(window(500));
    expect(comparison.previousToDate).toEqual(window(null, 'unavailable'));
    expect(comparison.previousMonth).toEqual(window(null, 'unavailable'));
    expect(comparison.changeAmount).toBeNull();
    expect(comparison.changePercent).toBeNull();
    if (result.shop?.status !== 'ready') throw new Error('shop');
    const base = response().shop;
    if (base?.status !== 'ready') throw new Error('shop');
    expect(result.shop.data.sales).toEqual(base.data.sales);
    expect(result.shop.data.branches.status).toBe('ready');
    expect(result.legacyHistory).toEqual({
      periods: [],
      unavailable: ['previousToDate', 'previousMonth'],
    });
  });
});

describe('legacy profit trend', () => {
  it('adds the month window total without touching ledger figures', () => {
    const months = ownerProfitMonths(now, 6);
    expect(months.map((m) => m.month)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    const monthly = legacyMonthlyProfit(lines, months, cutover);
    expect(Object.fromEntries([...monthly].map(([k, v]) => [k, v.toString()]))).toEqual({
      '2026-10': '888',
      '2026-11': '3200',
    });
    const trend = months.map((m, i) => month(m.month, i === 5));
    const report: OwnerHomeProfit = { current: trend[5], trend };
    const result = withLegacyProfit(report, monthly);
    expect(result.trend.map((m) => m.legacyProfit)).toEqual([
      undefined,
      undefined,
      undefined,
      888,
      3200,
      undefined,
    ]);
    expect(result.current).toBe(result.trend[5]);
    expect(result.trend[4].perCompany).toEqual({ SHOP: 100, FINANCE: 200 });
    expect(result.trend[4].consolidated?.amount).toBe(300);
  });
});
