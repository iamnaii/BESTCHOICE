import type {
  Company,
  OwnerHomeProfit,
  OwnerProfitComparison,
  OwnerProfitWindow,
} from '@installment/shared';
import { Button } from '@/components/ui/button';
import { ArrowUpRight, BarChart3, Minus, TrendingDown, TrendingUp } from '@/lib/icons';
import { thaiDateShort, timeHHMM } from '@/pages/ShopHomePage/format';
import { amount } from './owner-home';

type FigureValue = Pick<OwnerProfitWindow, 'status' | 'amount'>;

function value(period?: FigureValue) {
  if (period?.status === 'ready' && period.amount != null) return amount(period.amount);
  return period?.status === 'review'
    ? 'รอตรวจยอดระหว่าง SHOP กับ FINANCE'
    : 'ข้อมูลกำไรยังไม่พร้อม';
}

function range(period: OwnerProfitWindow, timed: boolean) {
  const first = thaiDateShort(period.start);
  const last = thaiDateShort(period.end);
  const days = first === last ? first : first + ' – ' + last;
  return timed ? days + ' ถึง ' + timeHHMM(period.end) + ' น.' : days;
}

function Figure({
  label,
  period,
  fallback,
  prominent = false,
  timed = true,
}: {
  label: string;
  period?: OwnerProfitWindow;
  fallback?: FigureValue;
  prominent?: boolean;
  timed?: boolean;
}) {
  const figure = period ?? fallback;
  return (
    <div className="min-w-0">
      <dt className="text-sm font-medium">{label}</dt>
      <dd
        className={
          figure?.status === 'ready'
            ? 'mt-1 break-words font-semibold leading-tight tracking-tight tabular-nums ' +
              (prominent ? 'text-4xl lg:text-5xl' : 'text-xl sm:text-2xl')
            : 'mt-2 text-base font-medium'
        }
      >
        {figure?.status === 'ready' && figure.amount != null ? (
          <>
            {figure.amount.toLocaleString('th-TH', { maximumFractionDigits: 2 })}{' '}
            <span className="text-sm font-normal tracking-normal">บาท</span>
          </>
        ) : (
          value(figure)
        )}
      </dd>
      {period && (
        <dd
          className={'mt-1 text-xs leading-relaxed ' + (prominent ? '' : 'text-muted-foreground')}
        >
          {range(period, timed)}
        </dd>
      )}
    </div>
  );
}

function ComparisonBars({ comparison }: { comparison: OwnerProfitComparison }) {
  const { monthToDate, previousToDate, previousMonth } = comparison;
  if (
    monthToDate.status !== 'ready' ||
    previousToDate.status !== 'ready' ||
    monthToDate.amount == null ||
    previousToDate.amount == null
  ) {
    return (
      <p className="text-sm text-muted-foreground">รอข้อมูลกำไรที่ตรวจสอบแล้วสำหรับเปรียบเทียบ</p>
    );
  }
  const low = Math.min(0, monthToDate.amount, previousToDate.amount);
  const high = Math.max(0, monthToDate.amount, previousToDate.amount);
  const width = high - low || 1;
  const axis = (-low / width) * 100;
  const rows = [
    {
      label: 'เดือนนี้',
      period: monthToDate,
      net: monthToDate.amount,
      timed: true,
      fill: 'bg-primary',
    },
    {
      label: 'ฐานเปรียบเทียบ',
      period: previousToDate,
      net: previousToDate.amount,
      timed: previousToDate.end !== previousMonth.end,
      fill: 'bg-muted-foreground',
    },
  ];
  return (
    <dl className="space-y-2.5" aria-label="เปรียบเทียบกำไรสะสมตามช่วงเวลา">
      {rows.map(({ label, period, net, timed, fill }) => (
        <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
          <dt className="text-xs leading-relaxed text-muted-foreground">
            {label} · {range(period, timed)}
          </dt>
          <dd className="text-right text-xs font-semibold leading-relaxed tabular-nums">
            {amount(net)}
          </dd>
          <dd
            aria-hidden="true"
            className="relative col-span-2 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <span
              className={'absolute inset-y-0 rounded-full ' + fill}
              style={{
                left: (net < 0 ? ((net - low) / width) * 100 : axis) + '%',
                width: (Math.abs(net) / width) * 100 + '%',
              }}
            />
            {low < 0 && high > 0 && (
              <span
                className="absolute inset-y-0 w-px bg-foreground"
                style={{ left: axis + '%' }}
              />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ProfitComparison({
  report,
  companies,
  open,
}: {
  report?: OwnerHomeProfit;
  companies: Company[];
  open: () => void;
}) {
  const comparison = report?.comparison;
  const current = report?.current;
  const combined = companies.length === 2;
  const companyAmount = current?.perCompany[companies[0]];
  const currentValue: FigureValue = combined
    ? (current?.consolidated ?? { amount: null, status: 'unavailable' })
    : { amount: companyAmount ?? null, status: companyAmount == null ? 'unavailable' : 'ready' };
  const title = combined ? 'กำไรสุทธิรวมตามบัญชี' : 'กำไรสุทธิ ' + companies[0] + ' ตามบัญชี';
  const delta = comparison?.changeAmount;
  const percent = comparison?.changePercent;
  const Trend = delta == null || delta === 0 ? Minus : delta > 0 ? TrendingUp : TrendingDown;
  const fullPrior = comparison && comparison.previousToDate.end === comparison.previousMonth.end;
  return (
    <section aria-label={title} className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-1.5 sm:px-5">
        <h2 className="flex items-center gap-2 py-1 text-base font-semibold">
          <BarChart3 aria-hidden="true" className="size-5 shrink-0 text-primary" />
          {title}
        </h2>
        <Button className="min-h-11 px-2 focus-visible:ring-2" variant="ghost" onClick={open}>
          ดูรายละเอียดกำไร <ArrowUpRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="grid md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="flex flex-col justify-between gap-4 bg-primary px-5 py-4 text-primary-foreground sm:px-6 sm:py-5">
          <dl>
            <Figure
              label="เดือนนี้ถึงวันนี้"
              period={comparison?.monthToDate}
              fallback={currentValue}
              prominent
            />
          </dl>
          {delta != null && (
            <div className="border-t border-current/30 pt-3">
              <p className="flex items-center gap-2">
                <Trend aria-hidden="true" className="size-5 shrink-0" />
                <strong className="text-base tabular-nums">
                  {delta === 0
                    ? 'เท่ากัน'
                    : (delta > 0 ? 'เพิ่มขึ้น ' : 'ลดลง ') + amount(Math.abs(delta))}
                  {delta !== 0 &&
                    percent != null &&
                    ' (' +
                      Math.abs(percent).toLocaleString('th-TH', { maximumFractionDigits: 2 }) +
                      '%)'}
                </strong>
              </p>
              <p className="mt-1 text-xs">
                {fullPrior ? 'เทียบกับยอดเต็มเดือนก่อน' : 'เทียบช่วงเดียวกันของเดือนก่อน'}
              </p>
            </div>
          )}
        </div>
        <div className="grid content-center gap-4 px-4 py-4 sm:px-6">
          <dl className="grid grid-cols-2 gap-3">
            <Figure label="วันนี้" period={comparison?.today} />
            <Figure
              label="เดือนที่แล้วเต็มเดือน"
              period={comparison?.previousMonth}
              timed={false}
            />
          </dl>
          {comparison && (
            <div className="border-t border-border pt-3">
              <ComparisonBars comparison={comparison} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
