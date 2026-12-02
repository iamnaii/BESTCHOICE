import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import type {
  OwnerHomeResponse,
  OwnerHomeProfit,
  OwnerHomeBanks,
  OwnerSection,
  OwnerProfitMonth,
  Company,
} from '@installment/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { timeHHMM, thaiDateShort } from '@/pages/ShopHomePage/format';
import { amount, ready, salesHref, useOwnerScope } from './owner-home';
import { LegacyFootnote, LegacyPeriodLabel } from './LegacyHistory';

export const detailTitles = {
  receipts: 'ใบเสร็จค่างวดที่ตรวจแล้ว',
  payables: 'เจ้าหนี้จัดซื้อครบกำหนดใน 7 วัน',
  portfolio: 'พอร์ตลูกหนี้และอายุหนี้',
  profit: 'กำไรตามบัญชีและแนวโน้ม 6 เดือน',
  banks: 'ยอดธนาคารตามบัญชี',
  branches: 'เปรียบเทียบสาขา',
} as const;
export type Detail = keyof typeof detailTitles;

export function Unavailable({
  children = 'โหลดข้อมูลไม่ได้',
  retry,
}: {
  children?: ReactNode;
  retry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-warning-strong" role="alert">
      {children}
      <Button variant="outline" size="sm" onClick={retry}>
        ลองใหม่
      </Button>
    </div>
  );
}

const valueText = (value: number | null | undefined) =>
  value == null ? 'ยังไม่มีข้อมูล' : amount(value);
const linkStyle =
  'inline-flex min-h-8 items-center text-sm font-medium text-primary underline-offset-2 hover:underline';
const monthText = (month: string) =>
  new Date(month + '-01T00:00:00+07:00').toLocaleDateString('th-TH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Bangkok',
  });

/** A month's total including its Tooltify profit; a ledger figure that is not ready stays as is. */
const withLegacy = (value: number | null | undefined, legacy?: number) =>
  value == null || !legacy ? value : (Math.round(value * 100) + Math.round(legacy * 100)) / 100;

function Value({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-border/70 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function ProfitPeriod({ period, companies }: { period: OwnerProfitMonth; companies: Company[] }) {
  const combined = companies.length === 2 ? period.consolidated : undefined;
  return (
    <dl>
      {companies.map((company) => (
        <Value key={company} label={'กำไรสุทธิ ' + company}>
          {valueText(period.perCompany[company])}
        </Value>
      ))}
      {companies.includes('SHOP') && (
        <Value label="กำไรขั้นต้น SHOP ตามบัญชี">{valueText(period.shopGross)}</Value>
      )}
      {combined && (
        <Value label="กำไรสุทธิรวมตามบัญชี">
          {combined.status === 'review'
            ? 'รอตรวจยอดระหว่าง SHOP กับ FINANCE'
            : combined.status !== 'ready'
              ? 'ข้อมูลกำไรรวมยังไม่พร้อม'
              : valueText(combined.amount)}
        </Value>
      )}
      {combined?.status === 'ready' && (
        <Value label="รายการระหว่างกันที่ตัด">
          {combined.count} รายการ · {valueText(combined.eliminated)}
        </Value>
      )}
      {period.legacyProfit != null && (
        <Value label="กำไรจากระบบเก่า (Tooltify)">{amount(period.legacyProfit)}</Value>
      )}
    </dl>
  );
}

function useOwnerReport<T>(name: 'profit' | 'banks', asOf: string, open: boolean) {
  const scope = useOwnerScope();
  return useQuery({
    queryKey: [...scope.queryKey, name, asOf],
    queryFn: async ({ signal }) =>
      (await api.get<OwnerSection<T>>('/owner-home/' + name, { params: { asOf }, signal })).data,
    enabled: open && scope.companies.length > 0,
  });
}

export default function OwnerDetails({
  detail,
  home,
  companies,
  close,
  retry,
}: {
  detail: Detail;
  home: OwnerHomeResponse;
  companies: Company[];
  close: () => void;
  retry: () => void;
}) {
  const shop = companies.includes('SHOP');
  const finance = companies.includes('FINANCE');
  const shopData = shop ? ready(home.shop) : undefined;
  const money = finance ? ready(home.finance) : undefined;
  const profitQuery = useOwnerReport<OwnerHomeProfit>('profit', home.asOf, detail === 'profit');
  const bankQuery = useOwnerReport<OwnerHomeBanks>('banks', home.asOf, detail === 'banks');
  const current = ready(profitQuery.data)?.current ?? ready(home.profit)?.current;
  const banks = ready(bankQuery.data);
  const reportQuery =
    detail === 'profit' ? profitQuery : detail === 'banks' ? bankQuery : undefined;
  const branches = ready(shopData?.branches);
  const ar = money?.portfolio?.branches;
  const branchNames = new Map<string, string>([
    ...(branches ?? []).map((b) => [b.id, b.name] as const),
    ...(ar ?? []).map((b) => [b.branchId, b.branchName] as const),
  ]);
  let content: ReactNode;

  if (detail === 'receipts' && finance) {
    const receipts = money?.receipts;
    content =
      !receipts || receipts.status === 'unavailable' ? (
        <Unavailable retry={retry} />
      ) : (
        <>
          <p className="text-sm">
            {receipts.status === 'review'
              ? 'รอตรวจใบเสร็จ · หลักฐานเงินรับยังไม่ครบ'
              : 'เงินรับตามใบเสร็จ ' + valueText(receipts.amount)}
          </p>
          {receipts.rows.length === 0 && (
            <p className="text-sm text-muted-foreground">ไม่มีใบเสร็จค่างวดที่ตรวจแล้วในวันนี้</p>
          )}
          <ul className="divide-y divide-border">
            {receipts.rows.map((row) => (
              <li key={row.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link
                    to={'/receipts/verify/' + encodeURIComponent(row.number) + '?zone=fin'}
                    className={linkStyle}
                  >
                    {row.number}
                  </Link>
                  <strong className="tabular-nums">{amount(row.amount)}</strong>
                </div>
                <p className="text-xs text-muted-foreground">
                  {row.branchName} · รับเมื่อ {timeHHMM(row.paidAt)} น.
                </p>
                <details className="mt-1 text-sm">
                  <summary className="cursor-pointer py-2 text-primary">
                    ส่วนประกอบที่บันทึก
                  </summary>
                  <dl>
                    {(
                      [
                        ['ก่อนภาษี', row.beforeVat],
                        ['ภาษี', row.vat],
                        ['ค่าปรับ', row.lateFee],
                        ['ปัดเศษ', row.rounding],
                        ['รับล่วงหน้า', row.advance],
                      ] as const
                    ).map(
                      ([label, value]) =>
                        value !== null && (
                          <Value key={label} label={label}>
                            {amount(value)}
                          </Value>
                        ),
                    )}
                  </dl>
                </details>
              </li>
            ))}
          </ul>
        </>
      );
  } else if (detail === 'payables' && shop) {
    const payables = ready(shopData?.payables);
    content = !payables ? (
      <Unavailable retry={retry} />
    ) : (
      <>
        <p className="text-sm">
          {payables.count} ใบสั่งซื้อ · รวม {amount(payables.amount)}
        </p>
        <ul className="divide-y divide-border">
          {payables.rows.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                <Link
                  className={linkStyle}
                  to={'/purchase-orders?zone=shop&poId=' + encodeURIComponent(row.id)}
                >
                  {row.number}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  ครบกำหนด {thaiDateShort(row.dueDate)}
                </span>
              </span>
              <strong>{amount(row.amount)}</strong>
            </li>
          ))}
        </ul>
      </>
    );
  } else if (detail === 'portfolio' && finance) {
    const portfolio = money?.portfolio;
    content = !portfolio ? (
      <Unavailable retry={retry} />
    ) : (
      <>
        <dl>
          <Value label="ยอดงวดค้างก่อนวันนี้">{amount(portfolio.overdue)}</Value>
          <Value label="ยอดตามตารางที่ถึงกำหนดวันนี้">{amount(portfolio.dueToday)}</Value>
          <Value label="ยอดลูกหนี้คงเหลือทั้งพอร์ต">{amount(portfolio.outstanding)}</Value>
        </dl>
        <h3 className="mt-5 font-semibold">อายุหนี้</h3>
        <dl>
          {portfolio.aging.map((row) => (
            <Value label={row.label} key={row.label}>
              {row.count} รายการ · {amount(row.amount)}
            </Value>
          ))}
        </dl>
        <Link className={linkStyle} to="/finance-portfolio?zone=fin">
          เปิดพอร์ตลูกหนี้
        </Link>
      </>
    );
  } else if (detail === 'profit') {
    const profit = ready(profitQuery.data);
    content =
      !profit || !current ? (
        <Unavailable retry={profitQuery.refetch}>ข้อมูลกำไรยังไม่พร้อม</Unavailable>
      ) : (
        <>
          <h3 className="font-semibold">
            {monthText(current.month)}
            {current.partial && ' · เดือนยังไม่ครบ'}
          </h3>
          <ProfitPeriod period={current} companies={companies} />
          {companies.some((company) => current.perCompany[company] == null) && (
            <Unavailable retry={profitQuery.refetch}>โหลดกำไรรายฝ่ายไม่ได้</Unavailable>
          )}
          {companies.length === 2 &&
            (!current.consolidated || current.consolidated.status === 'unavailable') && (
              <Unavailable retry={profitQuery.refetch}>ข้อมูลกำไรรวมยังไม่พร้อม</Unavailable>
            )}
          {companies.length === 2 && current.consolidated?.status === 'review' && (
            <div className="space-y-2 text-sm">
              <ul className="list-inside list-disc">
                {current.consolidated.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
              <Link className={linkStyle} to="/accounting/intercompany?zone=fin">
                เปิดรายละเอียดกระทบยอด
              </Link>
            </div>
          )}
          <h3 className="mt-5 font-semibold">แนวโน้ม 6 เดือน</h3>
          <ul className="divide-y divide-border">
            {profit.trend.map((period) => {
              const ledger =
                companies.length === 1
                  ? period.perCompany[companies[0]]
                  : period.consolidated?.status === 'ready'
                    ? period.consolidated.amount
                    : undefined;
              const total = withLegacy(ledger, period.legacyProfit);
              return (
                <li key={period.month}>
                  <details>
                    <summary className="cursor-pointer py-3 text-sm leading-snug">
                      {monthText(period.month)}
                      {period.partial && ' · เดือนยังไม่ครบ'} ·{' '}
                      {companies.length === 1 || period.consolidated?.status === 'ready'
                        ? valueText(total)
                        : period.consolidated?.status === 'review'
                          ? 'รอตรวจยอดระหว่าง SHOP กับ FINANCE'
                          : 'ข้อมูลกำไรรวมยังไม่พร้อม'}
                      {total !== ledger && <LegacyPeriodLabel />}
                    </summary>
                    <ProfitPeriod period={period} companies={companies} />
                  </details>
                </li>
              );
            })}
          </ul>
          {profit.trend.some((period) => period.legacyProfit != null) && <LegacyFootnote />}
        </>
      );
  } else if (detail === 'banks') {
    const rows = banks?.rows.filter((row) =>
      row.company === 'UNATTRIBUTED' ? companies.length === 2 : companies.includes(row.company),
    );
    content = !rows ? (
      <Unavailable retry={bankQuery.refetch} />
    ) : !rows.length ? (
      <p className="text-sm">ไม่มีรายการธนาคารตามบัญชีในขอบเขตนี้</p>
    ) : (
      <>
        {[...companies, ...(companies.length === 2 ? (['UNATTRIBUTED'] as const) : [])].map(
          (company) => {
            const group = rows.filter((row) => row.company === company);
            return (
              group.length > 0 && (
                <div key={company}>
                  <h3 className="font-semibold">
                    {company === 'UNATTRIBUTED' ? 'ยังไม่ระบุฝ่าย' : company}
                  </h3>
                  <dl>
                    {company !== 'UNATTRIBUTED' && (
                      <Value label={'ยอดรวม ' + company}>
                        {amount(
                          group.reduce((cents, row) => cents + Math.round(row.balance * 100), 0) /
                            100,
                        )}
                      </Value>
                    )}
                    {group.map((row) => (
                      <Value key={row.accountCode} label={row.accountCode + ' · ' + row.name}>
                        {amount(row.balance)}
                      </Value>
                    ))}
                  </dl>
                </div>
              )
            );
          },
        )}
      </>
    );
  } else if (detail === 'branches') {
    content = (
      <>
        {shop && !branches && <Unavailable retry={retry}>โหลดข้อมูลสาขา SHOP ไม่ได้</Unavailable>}
        {finance && !ar && <Unavailable retry={retry}>โหลดข้อมูลสาขา FINANCE ไม่ได้</Unavailable>}
        {branchNames.size === 0 && (!shop || branches) && (!finance || ar) && (
          <p className="text-sm">ไม่มีรายการของสาขาในช่วงนี้</p>
        )}
        {Array.from(branchNames, ([id, name]) => {
          const sale = branches?.find((b) => b.id === id);
          return (
            <section key={id} className="rounded-lg border border-border p-3">
              <h3 className="font-semibold">{name}</h3>
              <dl>
                {shop && branches && (
                  <>
                    <Value label="ยอดขาย SHOP วันนี้">
                      {amount(sale?.sales ?? 0)} · {sale?.units ?? 0} เครื่อง
                    </Value>
                    <Value label="กำไรจากบิลที่มีต้นทุน">
                      {valueText(sale?.profit)} · คิดจาก {sale?.known ?? 0} ใน {sale?.bills ?? 0}{' '}
                      บิล
                    </Value>
                  </>
                )}
                {finance && ar && (
                  <Value label="ยอดงวดค้าง FINANCE">
                    {amount(ar.find((b) => b.branchId === id)?.overdue ?? 0)}
                  </Value>
                )}
              </dl>
              {shop && sale && (
                <div className="flex flex-wrap gap-x-5">
                  <Link className={linkStyle} to={salesHref(home.asOf, id)}>
                    เปิดบิลขาย
                  </Link>
                  {sale.known < sale.bills && (
                    <Link className={linkStyle} to={salesHref(home.asOf, id, true)}>
                      เปิดบิลที่ขาดต้นทุน ({sale.bills - sale.known})
                    </Link>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[88dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{detailTitles[detail]}</DialogTitle>
          <DialogDescription>
            ตัดยอด {thaiDateShort(home.asOf)} เวลา {timeHHMM(home.asOf)} น. (ไทย)
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-3">
          {reportQuery?.isLoading ? (
            <p role="status" className="py-6 text-sm text-muted-foreground">
              กำลังโหลดรายละเอียด…
            </p>
          ) : reportQuery && (reportQuery.isError || reportQuery.data?.status === 'unavailable') ? (
            <>
              {detail === 'profit' && current && (
                <ProfitPeriod period={current} companies={companies} />
              )}
              <Unavailable retry={reportQuery.refetch}>
                โหลด{detailTitles[detail]}ไม่ได้
              </Unavailable>
            </>
          ) : (
            content
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
