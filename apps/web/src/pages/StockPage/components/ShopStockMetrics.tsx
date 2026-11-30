import { useState, type ReactNode } from 'react';
import type { StockInventoryScope } from '@installment/shared';
import { NativeSelect } from '@/components/ui/native-select';
import { formatThaiDate } from '@/lib/date';
import { StockSalesSourcesDialog } from './StockSalesSourcesDialog';
import type { StockDashboard } from '../types';

export function monthLabel(key: string) {
  return new Date(key + '-01T00:00:00+07:00').toLocaleDateString('th-TH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Bangkok',
  });
}
export function ShopStockMetrics({
  dashboard,
  count,
  cost,
  scope,
  month,
  setMonth,
  onReady,
  children,
}: {
  dashboard?: StockDashboard;
  count: number | null;
  cost: number | null;
  scope: StockInventoryScope;
  month: string;
  setMonth: (key: string) => void;
  onReady: () => void;
  children: ReactNode;
}) {
  const [showSources, setSources] = useState(false);
  const analytics = dashboard?.salesAnalytics,
    unit = scope === 'devices' ? 'เครื่อง' : 'ชิ้น';
  const period = analytics?.monthly?.find((item) => item.key === month) ?? analytics?.current;
  const historical =
    analytics &&
    month &&
    month !== analytics.month &&
    analytics.monthly?.some((m) => m.key === month);
  const key = historical ? month : analytics?.month;
  const lastDay = key
    ? new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0, 12))
    : null;
  const end = historical && lastDay ? lastDay.toISOString() : analytics?.asOf;
  const hasSales = analytics && (analytics.importedIncluded || analytics.nativeIncluded);
  return (
    <div className="grid items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <article className="flex flex-col gap-2 rounded-xl border border-primary/25 bg-primary/5 p-4">
        <h2 className="font-semibold">
          {scope === 'devices'
            ? 'เครื่องพร้อมขาย'
            : scope === 'accessories'
              ? 'อุปกรณ์เสริมพร้อมจ่าย'
              : 'พร้อมขาย'}
        </h2>
        <p>
          <strong className="text-4xl font-semibold tabular-nums text-primary">
            {count?.toLocaleString() ?? '—'}
          </strong>{' '}
          {unit}
        </p>
        {cost != null && (
          <p className="text-sm text-muted-foreground">ต้นทุน {cost.toLocaleString()} ฿</p>
        )}
        <button
          className="mt-auto min-h-11 border-t text-left text-sm font-semibold text-primary"
          onClick={onReady}
        >
          ดูรายการพร้อมขาย
        </button>
      </article>
      <article className="flex flex-col gap-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            {scope === 'devices'
              ? 'ยอดขายเครื่อง'
              : scope === 'accessories'
                ? 'จ่ายอุปกรณ์เสริม'
                : 'ขาย / จ่าย'}
          </h2>
          {hasSales && !!analytics.monthly?.length && (
            <NativeSelect
              aria-label="เดือนของยอดขาย"
              value={key}
              onChange={(e) => setMonth(e.target.value)}
              className="w-auto"
            >
              {analytics.monthly.map((m) => (
                <option key={m.key} value={m.key}>
                  {monthLabel(m.key)}
                </option>
              ))}
            </NativeSelect>
          )}
        </div>
        <p>
          <strong className="text-4xl font-semibold tabular-nums">
            {hasSales ? period?.count.toLocaleString() : '—'}
          </strong>{' '}
          {unit}
        </p>
        {hasSales && period && (
          <p className="text-sm text-muted-foreground">
            ยอดขาย {Number(period.revenue).toLocaleString()} ฿
            {period.giftCount > 0 && ` · ของแถม ${period.giftCount} ชิ้น`}
          </p>
        )}
        {hasSales && !historical && analytics.comparison && (
          <p className="text-xs text-muted-foreground">
            วันที่ 1–{analytics.comparison.throughDay} ของทั้งสองเดือน · เดือนนี้{' '}
            {analytics.comparison.current} / {monthLabel(analytics.comparison.previousMonth)}{' '}
            {analytics.comparison.previous} {unit}
          </p>
        )}
        {hasSales && (
          <button
            className="mt-auto min-h-11 border-t text-left text-sm font-semibold text-primary"
            onClick={() => setSources(true)}
          >
            {analytics.importedIncluded && 'รวม Tooltify · '}ดูที่มาของยอด
          </button>
        )}
        {hasSales && period && key && end && (
          <StockSalesSourcesDialog
            open={showSources}
            onOpenChange={setSources}
            analytics={{
              ...analytics,
              current: period,
              startDate: key + '-01T00:00:00+07:00',
              asOf: end,
            }}
            computedAt={analytics.asOf}
            unit={unit}
            historical={!!historical}
          />
        )}
      </article>
      <div className="min-w-0 sm:col-span-2 xl:col-span-1">{children}</div>
    </div>
  );
}

export function ShopStockMovement({
  dashboard,
  month,
  onMonth,
  unit,
}: {
  dashboard: StockDashboard;
  month: string;
  onMonth: (key: string) => void;
  unit: string;
}) {
  const rows = dashboard.stockMovement;
  const selected = rows.find((row) => row.month === month) ?? rows[rows.length - 1];
  const max = Math.max(1, ...rows.flatMap((row) => [row.in, row.out]));
  const showOutgoing = !!(
    dashboard.salesAnalytics?.nativeIncluded || dashboard.salesAnalytics?.importedIncluded
  );
  return (
    <section className="min-w-0 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">การเคลื่อนไหวสต๊อก</h2>
      <p className="text-sm text-muted-foreground">
        {rows.length > 0 &&
          monthLabel(rows[0].month) + ' – ' + monthLabel(rows[rows.length - 1].month)}
      </p>
      <div className="my-2 flex gap-4 text-xs">
        <span>
          <i
            aria-hidden
            className="mr-1 inline-block size-2 rounded-sm border border-success bg-success/30"
          />
          รับเข้า
        </span>
        {showOutgoing && (
          <span>
            <i aria-hidden className="mr-1 inline-block size-2 rounded-sm bg-primary" />
            ขาย / จ่าย
          </span>
        )}
      </div>
      <div className="flex gap-1">
        {rows.map((row) => (
          <button
            type="button"
            key={row.month}
            className="min-w-0 flex-1 rounded px-1 hover:bg-muted aria-pressed:bg-muted"
            aria-pressed={selected?.month === row.month}
            onClick={() => onMonth(row.month)}
            aria-label={`${monthLabel(row.month)} รับเข้า ${row.in}${showOutgoing ? ' ขายหรือจ่าย ' + row.out : ''}`}
          >
            <span className="flex h-28 items-end justify-center gap-1 border-b">
              <span
                className="w-1/4 rounded-t-sm border border-success bg-success/30"
                style={{ height: (row.in / max) * 100 + '%' }}
              />
              {showOutgoing && (
                <span
                  className="w-1/4 rounded-t-sm bg-primary"
                  style={{ height: (row.out / max) * 100 + '%' }}
                />
              )}
            </span>
            <span className="text-xs">
              {new Date(row.month + '-15').toLocaleDateString('th-TH', {
                month: 'short',
                timeZone: 'Asia/Bangkok',
              })}
            </span>
          </button>
        ))}
      </div>
      {selected && (
        <p aria-live="polite" className="mt-3 text-sm">
          {monthLabel(selected.month)} · รับเข้า {selected.in} {unit}
          {showOutgoing && ` · ขาย / จ่าย ${selected.out} ${unit}`}
        </p>
      )}
      {!!dashboard.intakeAnalytics?.coverage.length && (
        <details className="mt-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">ที่มาของประวัติรับเข้า</summary>
          {dashboard.intakeAnalytics.coverage.map((r) => (
            <p key={r.from + r.to}>
              Tooltify · {formatThaiDate(r.from, 'Asia/Bangkok')} –{' '}
              {formatThaiDate(r.to, 'Asia/Bangkok')}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
