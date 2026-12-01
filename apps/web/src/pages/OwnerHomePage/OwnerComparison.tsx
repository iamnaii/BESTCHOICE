import type {
  Company,
  OwnerDeviceActivity,
  OwnerDeviceCounts,
  OwnerHomeProfit,
  OwnerPeriod,
} from '@installment/shared';
import { Button } from '@/components/ui/button';
import { ArrowUpRight, BarChart3 } from '@/lib/icons';
import { currentProfit, ownerPeriodLabel, profitText, ready } from './owner-home';

const rows: { key: OwnerPeriod; label: string }[] = [
  { key: 'today', label: 'วันนี้' },
  { key: 'monthToDate', label: 'เดือนนี้ถึงวันนี้' },
  { key: 'previousToDate', label: 'ช่วงเดียวกันเดือนก่อน' },
  { key: 'previousMonth', label: 'เดือนที่แล้วเต็มเดือน' },
];

function change(
  delta: number | null | undefined,
  percent: number | null | undefined,
  unit: string,
) {
  if (delta == null) return;
  if (delta === 0) return 'เท่าเดิม';
  return (
    (delta > 0 ? 'เพิ่ม ' : 'ลด ') +
    Math.abs(delta).toLocaleString('th-TH', { maximumFractionDigits: 2 }) +
    ' ' +
    unit +
    (percent == null
      ? ''
      : ' (' + Math.abs(percent).toLocaleString('th-TH', { maximumFractionDigits: 2 }) + '%)')
  );
}

function deviceChange(counts?: OwnerDeviceCounts) {
  if (counts?.monthToDate == null || counts.previousToDate == null) return;
  const prior = counts.previousToDate;
  const delta = counts.monthToDate - prior;
  return change(delta, prior === 0 ? null : (delta * 100) / prior, 'เครื่อง');
}

function Cell({
  label,
  n,
  unit,
  prominent,
  status,
  difference,
}: {
  label: string;
  n?: number | null;
  unit: 'เครื่อง' | 'บาท';
  prominent: boolean;
  status: string;
  difference?: string;
}) {
  return (
    <td className="min-w-0 px-2 pb-3 align-top tabular-nums first:pl-3 sm:px-4 sm:py-3 sm:text-right">
      <span aria-hidden="true" className="mb-1 block text-xs text-muted-foreground sm:hidden">
        {label}
      </span>
      {n == null ? (
        <span className="text-xs text-muted-foreground">{status}</span>
      ) : (
        <>
          <span
            className={
              '[overflow-wrap:anywhere] font-semibold tracking-tight ' +
              (prominent ? 'text-xl sm:text-2xl' : 'text-base')
            }
          >
            {n.toLocaleString('th-TH', { maximumFractionDigits: 2 })}
          </span>{' '}
          <span className="text-xs">{unit}</span>
        </>
      )}
      {prominent && difference && <div className="mt-1 text-xs leading-relaxed">{difference}</div>}
    </td>
  );
}

export function OwnerComparison({
  devices,
  report,
  companies,
  openProfit,
  retry,
}: {
  devices?: OwnerDeviceActivity;
  report?: OwnerHomeProfit;
  companies: Company[];
  openProfit: () => void;
  retry: () => void;
}) {
  const sold = ready(devices?.sold);
  const received = ready(devices?.received);
  const profit = report?.comparison;
  const periods = devices?.periods ?? profit;
  const fullPrior = periods && periods.previousToDate.end === periods.previousMonth.end;
  return (
    <section
      aria-labelledby="owner-comparison-heading"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-3 sm:px-5">
        <div className="flex items-start gap-2">
          <BarChart3 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h2 id="owner-comparison-heading" className="font-semibold leading-snug">
              ยอดขาย รับเข้า และกำไรสุทธิ
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              มือถือและแท็บเล็ตของ SHOP · กำไรตามบัญชี {companies.join(' + ')}
            </p>
          </div>
        </div>
        <Button size="sm" variant="ghost" onClick={openProfit}>
          ดูรายละเอียดกำไร <ArrowUpRight aria-hidden="true" />
        </Button>
      </div>
      <table role="table" className="block w-full table-fixed border-collapse text-sm sm:table">
        <caption className="sr-only">
          จำนวนเครื่องขาย จำนวนเครื่องรับเข้า และกำไรสุทธิแยกตามช่วงเวลา
        </caption>
        <thead
          role="rowgroup"
          className="sr-only border-y border-border bg-muted/40 text-xs text-muted-foreground sm:not-sr-only sm:table-header-group"
        >
          <tr role="row">
            <th scope="col" className="w-[30%] px-5 py-2 text-left">
              ช่วงเวลา
            </th>
            <th scope="col" className="w-[19%] px-4 py-2 text-right">
              ขายได้
            </th>
            <th scope="col" className="w-[19%] px-4 py-2 text-right">
              รับเข้า
            </th>
            <th scope="col" className="px-4 py-2 text-right">
              กำไรสุทธิ
            </th>
          </tr>
        </thead>
        <tbody
          role="rowgroup"
          className="block divide-y divide-border border-t border-border sm:table-row-group sm:border-0"
        >
          {rows
            .filter(({ key }) => key !== 'previousToDate' || !fullPrior)
            .map(({ key, label }) => {
              const current = key === 'monthToDate';
              const figure =
                profit?.[key] ?? (current ? currentProfit(report, companies) : undefined);
              return (
                <tr
                  key={key}
                  role="row"
                  className={
                    'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)] px-1 sm:table-row ' +
                    (current ? 'bg-accent/60' : '')
                  }
                >
                  <th
                    scope="row"
                    role="rowheader"
                    className="col-span-3 px-2 pb-2 pt-3 text-left align-top font-semibold leading-snug sm:px-5 sm:py-3"
                  >
                    {label}
                    {periods && (
                      <span className="ml-2 inline-block text-xs font-normal leading-relaxed text-muted-foreground sm:ml-0 sm:mt-1 sm:block">
                        {ownerPeriodLabel(periods[key], key !== 'previousMonth')}
                      </span>
                    )}
                  </th>
                  <Cell
                    label="ขายได้"
                    n={sold?.[key]}
                    unit="เครื่อง"
                    prominent={current}
                    status={sold ? 'รอตรวจยอด' : 'โหลดไม่ได้'}
                    difference={deviceChange(sold)}
                  />
                  <Cell
                    label="รับเข้า"
                    n={received?.[key]}
                    unit="เครื่อง"
                    prominent={current}
                    status={received ? 'รอตรวจยอด' : 'โหลดไม่ได้'}
                    difference={deviceChange(received)}
                  />
                  <Cell
                    label="กำไรสุทธิ"
                    n={figure?.status === 'ready' ? figure.amount : null}
                    unit="บาท"
                    prominent={current}
                    status={profitText(figure)}
                    difference={change(profit?.changeAmount, profit?.changePercent, 'บาท')}
                  />
                </tr>
              );
            })}
        </tbody>
      </table>
      <div className="space-y-1 border-t border-border px-4 py-3 text-xs leading-relaxed text-muted-foreground sm:px-5">
        <p>
          ยอดเพิ่มหรือลดเทียบกับ{fullPrior ? 'ยอดเต็มเดือนก่อน' : 'วันและเวลาเดียวกันของเดือนก่อน'}
        </p>
        <p>ขายได้นับทุกเครื่องในบิลขายสดและขายผ่อน รวมเครื่องแถม</p>
        <p>
          รับเข้านับเครื่องจากผู้จัดจำหน่ายและเครื่องรับซื้อหรือเทิร์น
          ส่วนเครื่องโอนระหว่างสาขาดูได้ในรายการรับเข้า
        </p>
        {(!sold || !received) && (
          <Button size="sm" variant="outline" onClick={retry}>
            โหลดจำนวนเครื่องอีกครั้ง
          </Button>
        )}
      </div>
    </section>
  );
}
