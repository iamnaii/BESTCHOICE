import { Link, useSearchParams } from 'react-router';
import type { OwnerHomeIntake } from '@installment/shared';
import { ArrowUpRight, PackageCheck } from '@/lib/icons';
import { timeHHMM } from '@/pages/ShopHomePage/format';
import { Button } from '@/components/ui/button';

export const categoryLabels = {
  PHONE: 'มือถือ',
  TABLET: 'แท็บเล็ต',
  UNKNOWN: 'รอยืนยันประเภท',
} as const;
export const sourceLabels = {
  SUPPLIER: 'ผู้จัดจำหน่าย',
  TRADE_IN: 'รับซื้อ / เทิร์น',
  TRANSFER: 'รับโอนจากสาขาอื่น',
} as const;

export function IntakeList({
  data,
  retry,
  full = false,
  transferView = false,
  filtered = false,
}: {
  data: OwnerHomeIntake;
  retry: () => void;
  full?: boolean;
  transferView?: boolean;
  filtered?: boolean;
}) {
  const [currentParams] = useSearchParams();
  const params = full ? new URLSearchParams(currentParams) : new URLSearchParams();
  params.set('zone', 'shop');
  params.set('date', data.date);
  params.set('asOf', data.asOf);
  params.delete('page');
  const listHref = '/owner-home/intake?' + params;
  params.set('source', 'TRANSFER');
  const transfersHref = '/owner-home/intake?' + params;
  const rows = full ? data.rows : data.rows.slice(0, 5);
  return (
    <section
      aria-label="รายการรับเข้า"
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4 sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          <PackageCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold leading-snug">
              {full
                ? transferView
                  ? 'รับโอนจากสาขาอื่น'
                  : 'รับเข้าจากภายนอก'
                : 'มือถือและแท็บเล็ตที่รับเข้าวันนี้'}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              SHOP · อัปเดต {timeHHMM(data.asOf)} น.
            </p>
          </div>
        </div>
        {!full && (
          <Button variant="outline" size="sm" asChild>
            <Link to={listHref}>
              ดูทั้งหมด <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
      <div className="space-y-3 p-4 sm:px-5">
        {!transferView && data.counts && (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <strong className="text-base">
              รวม {data.counts.total.toLocaleString('th-TH')} เครื่อง
            </strong>
            <span>มือถือ {data.counts.phones}</span>
            <span>แท็บเล็ต {data.counts.tablets}</span>
            {data.counts.unknown > 0 && (
              <span className="text-warning-strong">รอยืนยันประเภท {data.counts.unknown}</span>
            )}
          </div>
        )}
        {data.transfers !== null &&
          (transferView ? (
            <strong className="text-base">รับโอน {data.transfers} เครื่อง</strong>
          ) : (
            <Link
              className="inline-flex min-h-8 items-center text-sm text-primary underline-offset-2 hover:underline"
              to={transfersHref}
            >
              รับโอนจากสาขาอื่น {data.transfers} เครื่อง{' '}
              <ArrowUpRight className="ml-1 size-3.5" aria-hidden="true" />
            </Link>
          ))}
        {data.failedSources.length > 0 && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 text-sm text-warning-strong"
          >
            โหลดแหล่งรับเข้าไม่ได้ ·{' '}
            {data.failedSources.map((source) => sourceLabels[source]).join(' และ ')}
            <Button variant="outline" size="sm" onClick={retry}>
              ลองใหม่
            </Button>
          </div>
        )}
        {rows.length === 0 && !data.failedSources.length && (
          <p className="py-3 text-sm text-muted-foreground">
            {transferView || filtered
              ? 'ไม่มีรายการตามตัวกรอง'
              : full
                ? 'วันที่เลือกยังไม่มีมือถือหรือแท็บเล็ตรับเข้า'
                : 'วันนี้ยังไม่มีมือถือหรือแท็บเล็ตรับเข้า'}
          </p>
        )}
        {rows.length > 0 && (
          <ul className="divide-y divide-border border-t border-border">
            {rows.map((row) => (
              <li
                key={row.id}
                className="grid min-w-0 grid-cols-[3rem_minmax(0,1fr)] items-start gap-x-2 py-3.5 text-sm md:grid-cols-[3.5rem_minmax(10rem,1.5fr)_minmax(4rem,.6fr)_minmax(5rem,.8fr)_minmax(5rem,1fr)] md:items-center"
              >
                <time
                  className="pt-0.5 text-xs tabular-nums text-muted-foreground"
                  dateTime={row.receivedAt}
                >
                  {timeHHMM(row.receivedAt)}
                </time>
                <div className="min-w-0">
                  <p className="break-words font-semibold">
                    {[row.brand, row.model].filter(Boolean).join(' ')}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {categoryLabels[row.category]}
                    {row.identifierSuffix && ' · เลขท้าย ' + row.identifierSuffix}
                  </p>
                </div>
                <span className="col-start-2 mt-1 break-words text-xs text-muted-foreground md:col-start-auto md:mt-0 md:text-sm">
                  {row.branchName}
                </span>
                <span className="col-start-2 break-words text-xs text-muted-foreground md:col-start-auto md:text-sm">
                  {sourceLabels[row.source]}
                </span>
                <Link
                  to={row.href}
                  className="col-start-2 inline-flex min-h-8 min-w-0 items-center gap-1 break-all text-sm font-medium text-primary hover:underline md:col-start-auto md:justify-self-end"
                >
                  {row.documentNumber}
                  <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
