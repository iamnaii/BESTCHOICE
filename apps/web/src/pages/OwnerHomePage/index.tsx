import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { Company, OwnerHomeResponse } from '@installment/shared';
import {
  ArrowUpRight,
  Banknote,
  BarChart3,
  Building2,
  ChevronRight,
  CircleDollarSign,
  HandCoins,
  Landmark,
  Package,
  RefreshCw,
  Store,
  Wallet,
  type AppIcon,
} from '@/lib/icons';
import api from '@/lib/api';
import { toBangkokDateString } from '@/lib/date';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Button } from '@/components/ui/button';
import PageHeader from '@/components/ui/PageHeader';
import QueryBoundary from '@/components/QueryBoundary';
import { DashboardSkeleton } from '@/components/ui/page-skeletons';
import { thaiDateLong, thaiDateShort, timeHHMM } from '@/pages/ShopHomePage/format';
import { IntakeList } from './IntakeList';
import WorkQueue from './WorkQueue';
import OwnerDetails, { Unavailable, detailTitles, type Detail } from './OwnerDetails';
import { amount, ready, salesHref, useOwnerScope } from './owner-home';

function Metric({
  title,
  value,
  message,
  period,
  icon: Icon,
  href,
  onClick,
}: {
  title: string;
  value?: number | null;
  message?: string;
  period: string;
  icon: AppIcon;
  href?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <Icon className="size-5 text-primary" aria-hidden="true" />
        <ArrowUpRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-medium leading-snug">{title}</h3>
      {value != null ? (
        <p className="mt-1 break-words text-xl font-semibold leading-snug tracking-tight tabular-nums lg:text-2xl">
          {value.toLocaleString('th-TH')}{' '}
          <span className="whitespace-nowrap text-xs font-normal text-muted-foreground">บาท</span>
        </p>
      ) : (
        <p className="mt-1 text-sm font-semibold leading-snug text-warning-strong">
          {message || 'ข้อมูลยังไม่พร้อม'}
        </p>
      )}
      <p className="mt-auto pt-2 text-xs leading-relaxed text-muted-foreground">{period}</p>
    </>
  );
  const style =
    'group flex min-w-0 flex-col items-stretch bg-card p-3.5 text-left hover:bg-muted/40 focus-visible:outline-primary sm:p-5';
  return href ? (
    <Link className={style} to={href}>
      {content}
    </Link>
  ) : (
    <button type="button" className={style} onClick={onClick}>
      {content}
    </button>
  );
}

function Report({
  children,
  icon: Icon,
  href,
  onClick,
}: {
  children: ReactNode;
  icon: AppIcon;
  href?: string;
  onClick?: () => void;
}) {
  const style =
    'flex min-h-12 w-full items-center gap-2.5 rounded-md py-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-primary';
  const body = (
    <>
      <Icon className="ml-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </>
  );
  return href ? (
    <Link to={href} className={style}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={style}>
      {body}
    </button>
  );
}

function Overview({
  home,
  companies,
  retry,
}: {
  home: OwnerHomeResponse;
  companies: Company[];
  retry: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const shop = companies.includes('SHOP');
  const finance = companies.includes('FINANCE');
  const shopData = shop ? ready(home.shop) : undefined;
  const receipts = finance ? ready(home.finance)?.receipts : undefined;
  const portfolio = finance ? ready(home.finance)?.portfolio : undefined;
  const sales = ready(shopData?.sales);
  const intake = shop ? ready(home.intake) : undefined;
  const payables = ready(shopData?.payables);
  const profit = ready(home.profit)?.current;
  const combined = companies.length === 2;
  const date = toBangkokDateString(new Date(home.asOf));
  const time = timeHHMM(home.asOf) + ' น.';
  const dayPeriod = thaiDateShort(home.asOf) + ' · 00:00–' + time;
  const monthPeriod = (date.endsWith('-01') ? '' : '1–') + thaiDateShort(home.asOf) + ' · ' + time;
  const profitLabel = combined ? 'กำไรสุทธิรวมตามบัญชี' : 'กำไรสุทธิ ' + companies[0] + ' ตามบัญชี';

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        title="ภาพรวมเจ้าของ"
        subtitle={
          companies.join(' และ ') +
          ' · ' +
          thaiDateLong(home.asOf) +
          ' · ตัดยอด ' +
          time +
          ' เวลาไทย'
        }
        className="mb-0 pt-1"
        action={
          <Button variant="outline" onClick={retry}>
            <RefreshCw className="size-4" aria-hidden="true" /> อัปเดตข้อมูล
          </Button>
        }
      />
      <WorkQueue home={home} shop={shop} finance={finance} retry={retry} />
      <section
        aria-label="ตัวเลขหลัก"
        className={
          'grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border ' +
          (combined ? 'xl:grid-cols-4' : finance ? 'md:grid-cols-3' : '')
        }
      >
        {shop && (
          <Metric
            icon={Store}
            title="ยอดขาย SHOP วันนี้"
            period={dayPeriod}
            value={sales?.amount}
            href={sales ? salesHref(home.asOf) : undefined}
            onClick={retry}
            message="โหลดยอดขายไม่ได้ · ลองใหม่"
          />
        )}
        {finance && (
          <Metric
            icon={HandCoins}
            title="ค่างวดที่ FINANCE รับวันนี้"
            period={dayPeriod}
            value={receipts?.status === 'ready' ? receipts.amount : null}
            message={
              receipts?.status === 'review' ? 'รอตรวจใบเสร็จ' : 'โหลดเงินรับไม่ได้ · ลองใหม่'
            }
            onClick={() => setDetail('receipts')}
          />
        )}
        <Metric
          icon={BarChart3}
          title={profitLabel + ' เดือนนี้'}
          period={monthPeriod}
          value={
            combined
              ? profit?.consolidated?.status === 'ready'
                ? profit.consolidated.amount
                : null
              : profit?.perCompany[companies[0]]
          }
          message={
            combined && profit?.consolidated?.status === 'review'
              ? 'รอตรวจยอดระหว่าง SHOP กับ FINANCE'
              : combined
                ? 'ข้อมูลกำไรรวมยังไม่พร้อม'
                : 'ข้อมูลกำไรยังไม่พร้อม'
          }
          onClick={() => setDetail('profit')}
        />
        {finance && (
          <Metric
            icon={Wallet}
            title="ยอดงวดค้าง FINANCE"
            period={'ณ ' + thaiDateShort(home.asOf) + ' · ' + time}
            value={portfolio?.overdue}
            message="โหลดยอดงวดค้างไม่ได้ · ลองใหม่"
            onClick={() => setDetail('portfolio')}
          />
        )}
      </section>
      {shop &&
        (intake ? (
          <IntakeList data={intake} retry={retry} />
        ) : (
          <section className="space-y-3 rounded-xl border border-border bg-card p-5">
            <h2 className="font-semibold">มือถือและแท็บเล็ตที่รับเข้าวันนี้</h2>
            <Unavailable retry={retry}>โหลดรายการรับเข้าไม่ได้</Unavailable>
          </section>
        ))}
      <section aria-labelledby="owner-reports" className="space-y-2">
        <h2 id="owner-reports" className="text-base font-semibold">
          เปิดรายละเอียด
        </h2>
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {shop && (
            <div className="min-w-0 rounded-xl border border-border bg-card p-4">
              <h3 className="border-b border-border pb-2 text-sm font-semibold">
                งานหน้าร้าน · SHOP
              </h3>
              <Report icon={Store} href="/shop/overview?zone=shop">
                หน้าหลักหน้าร้าน
              </Report>
              <Report icon={Banknote} href={'/shop/daily-cash?zone=shop&date=' + date}>
                เงินปิดลิ้นชักและประวัติผลต่าง
              </Report>
              <Report icon={BarChart3} href="/shop/overview?zone=shop#top-sellers">
                รุ่นขายดีใน 30 วัน
              </Report>
              <Report icon={Package} href="/stock/alerts?zone=shop">
                สินค้าใกล้หมด
              </Report>
              <Report icon={Package} href="/stock?zone=shop&inventoryScope=devices#stock-age">
                ทุนเครื่องค้าง 61–90 วันและเกิน 90 วัน
              </Report>
              {payables ? (
                <Report icon={CircleDollarSign} onClick={() => setDetail('payables')}>
                  เจ้าหนี้จัดซื้อครบกำหนดใน 7 วัน{' '}
                  <span className="block text-xs text-muted-foreground">
                    {payables.count} รายการ · {amount(payables.amount)}
                  </span>
                </Report>
              ) : (
                <Unavailable retry={retry}>โหลดเจ้าหนี้จัดซื้อครบกำหนดใน 7 วันไม่ได้</Unavailable>
              )}
            </div>
          )}
          <div className="min-w-0 rounded-xl border border-border bg-card p-4">
            <h3 className="border-b border-border pb-2 text-sm font-semibold">
              บัญชีและรายงาน · {companies.join(' / ')}
            </h3>
            {finance && (
              <Report icon={Wallet} onClick={() => setDetail('portfolio')}>
                {detailTitles.portfolio}
              </Report>
            )}
            <Report icon={Landmark} onClick={() => setDetail('banks')}>
              {detailTitles.banks}
            </Report>
            <Report icon={BarChart3} onClick={() => setDetail('profit')}>
              {detailTitles.profit}
            </Report>
            <Report icon={Building2} onClick={() => setDetail('branches')}>
              {detailTitles.branches}
            </Report>
          </div>
        </div>
      </section>
      {detail && (
        <OwnerDetails
          detail={detail}
          home={home}
          companies={companies}
          close={() => setDetail(null)}
          retry={retry}
        />
      )}
    </div>
  );
}

export default function OwnerHomePage() {
  useDocumentTitle('ภาพรวมเจ้าของ');
  const scope = useOwnerScope();
  const query = useQuery({
    queryKey: [...scope.queryKey, 'summary'],
    queryFn: async ({ signal }) =>
      (await api.get<OwnerHomeResponse>('/owner-home', { signal })).data,
    enabled: scope.companies.length > 0,
  });
  const companies = scope.companies.filter((company) => query.data?.companies.includes(company));
  return (
    <QueryBoundary
      isLoading={query.isLoading}
      isError={query.isError}
      error={query.error}
      onRetry={query.refetch}
      errorTitle="โหลดภาพรวมเจ้าของไม่ได้"
      loadingFallback={<DashboardSkeleton />}
    >
      {query.data &&
        (companies.length ? (
          <Overview home={query.data} companies={companies} retry={query.refetch} />
        ) : (
          <p role="alert">ไม่มีสิทธิ์เข้าถึงข้อมูลบริษัท</p>
        ))}
    </QueryBoundary>
  );
}
