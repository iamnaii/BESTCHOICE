import { Link, useSearchParams } from 'react-router';
import { colorDisplayName, type OwnerHomeIntake } from '@installment/shared';
import { ArrowUpRight, PackageCheck } from '@/lib/icons';
import { timeHHMM } from '@/pages/ShopHomePage/format';
import { amount } from './owner-home';
import { Button } from '@/components/ui/button';

export const categoryLabels = {
  PHONE: 'มือถือ',
  TABLET: 'แท็บเล็ต',
  UNKNOWN: 'รอยืนยันประเภท',
} as const;
export const sourceLabels = {
  SUPPLIER: 'ผู้จัดจำหน่าย',
  TRADE_IN: 'รับซื้อ / เทิร์น',
  DIRECT_STOCK: 'ลงรับตรงในทะเบียน',
  TRANSFER: 'รับโอนจากสาขาอื่น',
  TOOLTIFY_HISTORY: 'ประวัติจากระบบเก่า',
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
        {data.costSummary && (
          <div className="space-y-2">
            <p className="text-base font-semibold tabular-nums">
              ต้นทุนรวม {amount(data.costSummary.totalCost)}
            </p>
            {data.costSummary.suppliers.length > 0 && (
              <table className="w-full border-collapse text-sm">
                <caption className="pb-2 pt-1 text-left font-semibold">
                  ต้นทุนแยกตามผู้จัดจำหน่าย
                </caption>
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 text-left font-medium">
                      ผู้จัดจำหน่าย
                    </th>
                    <th scope="col" className="pl-2 text-right font-medium">
                      เครื่อง
                    </th>
                    <th scope="col" className="pl-2 text-right font-medium">
                      ต้นทุนรวม
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.costSummary.suppliers.map((supplier) => (
                    <tr key={supplier.key}>
                      <th
                        scope="row"
                        className="py-2 text-left font-normal [overflow-wrap:anywhere]"
                      >
                        {supplier.name}
                      </th>
                      <td className="pl-2 text-right tabular-nums">
                        {supplier.quantity.toLocaleString('th-TH')}
                      </td>
                      <td className="pl-2 text-right font-medium tabular-nums">
                        {amount(supplier.totalCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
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
          <section id="intake-devices" className="space-y-3 pt-3" aria-label="รายการรายเครื่อง">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="text-base font-semibold">รายการรายเครื่อง</h3>
              <span className="text-xs text-muted-foreground tabular-nums">
                {rows.length < data.totalRows
                  ? `แสดง ${rows.length.toLocaleString('th-TH')} จาก ${data.totalRows.toLocaleString('th-TH')} เครื่อง`
                  : `${rows.length.toLocaleString('th-TH')} เครื่อง`}
              </span>
            </div>
            <div
              role="region"
              aria-label="เลื่อนดูคอลัมน์รายการรายเครื่อง"
              tabIndex={0}
              className="overflow-x-auto rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-primary"
            >
              <table
                aria-label="รายการรายเครื่อง"
                className="w-full min-w-[46rem] table-fixed text-left text-sm [overflow-wrap:anywhere]"
              >
                <thead className="bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="w-[26%] px-4 py-3 font-medium">
                      รุ่น
                    </th>
                    <th scope="col" className="w-[10%] px-3 py-3 font-medium">
                      ความจุ
                    </th>
                    <th scope="col" className="w-[12%] px-3 py-3 font-medium">
                      สี
                    </th>
                    <th scope="col" className="w-[18%] px-3 py-3 font-medium">
                      สาขาที่รับ
                    </th>
                    <th scope="col" className="w-[20%] px-3 py-3 font-medium">
                      ผู้จัดจำหน่าย
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      ต้นทุน
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row" className="px-4 py-2 font-normal">
                        <p className="font-semibold">
                          {[row.brand, row.model].filter(Boolean).join(' ')}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {categoryLabels[row.category]}
                          {row.identifierSuffix && ' · เลขท้าย ' + row.identifierSuffix}
                        </p>
                        {row.href && (
                          <Link
                            to={row.href}
                            className="inline-flex min-h-11 min-w-11 max-w-full items-center gap-1 rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            <span>{row.documentNumber}</span>
                            <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
                          </Link>
                        )}
                      </th>
                      <td className="px-3 py-2 tabular-nums">{row.storage || 'ไม่ระบุ'}</td>
                      <td className="px-3 py-2 leading-snug">{colorDisplayName(row.color) || 'ไม่ระบุ'}</td>
                      <td className="px-3 py-2">
                        <p>{row.branchName}</p>
                        <time
                          dateTime={row.receivedAt}
                          className="text-xs text-muted-foreground tabular-nums"
                        >
                          {timeHHMM(row.receivedAt)} น.
                        </time>
                      </td>
                      <td className="px-3 py-2">
                        <p>
                          {row.source === 'TRADE_IN'
                            ? 'รับจากลูกค้า'
                            : row.supplierName ||
                              (row.source === 'TOOLTIFY_HISTORY' ? '—' : 'ไม่ระบุ')}
                        </p>
                        <p className="text-xs text-muted-foreground">{sourceLabels[row.source]}</p>
                      </td>
                      <td className="px-4 py-2 text-right font-semibold tabular-nums">
                        {amount(row.unitCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
