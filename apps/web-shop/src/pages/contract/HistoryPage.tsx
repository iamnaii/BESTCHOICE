import type { ReactNode } from 'react';
import type { LiffHistoryPayment } from '@installment/shared';
import { HistoryNav } from '@/components/contract/HistoryNav';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import { useShopContracts, useShopHistory } from '@/hooks/useShopAccount';
import { historySummary, paymentMethodLabel } from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';
import { formatBaht, formatThaiDate } from '@/lib/portal-format';

const h = portalCopy.history;

function groupByContract(rows: LiffHistoryPayment[]): Array<[string, LiffHistoryPayment[]]> {
  const groups = new Map<string, LiffHistoryPayment[]>();
  for (const row of rows) {
    const list = groups.get(row.contractNumber) ?? [];
    list.push(row);
    groups.set(row.contractNumber, list);
  }
  return [...groups.entries()];
}

/** กระดาน 10 — ประวัติชำระเงิน (ทุกสัญญาของลูกค้า · แยกหัวข้อเมื่อมีหลายสัญญา) */
export default function HistoryPage() {
  const history = useShopHistory();
  const contracts = useShopContracts();

  let body: ReactNode;
  if (history.isPending) {
    body = <PortalLoading />;
  } else if (history.isError) {
    body = <ErrorState onRetry={() => void history.refetch()} />;
  } else if (history.data.payments.length === 0) {
    body = <p className="text-sm text-muted-foreground">{h.empty}</p>;
  } else {
    const groups = groupByContract(history.data.payments);
    body = groups.map(([contractNumber, rows]) => {
      const contract = contracts.data?.contracts.find((c) => c.contractNumber === contractNumber);
      const summary = historySummary(rows, contract);
      return (
        <section key={contractNumber} className="space-y-2">
          {groups.length > 1 && (
            <h2 className="font-head text-base font-bold text-primary">
              {h.contractHeading(contractNumber)}
            </h2>
          )}
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {rows.map((row) => (
              <li
                key={`${row.contractNumber}-${row.installmentNo}-${row.paidDate ?? ''}`}
                className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-foreground">
                    {h.installment(row.installmentNo)}
                  </p>
                  {row.paidDate && (
                    <p className="text-xs text-muted-foreground">
                      {h.dateMethod(
                        formatThaiDate(row.paidDate),
                        paymentMethodLabel(row.paymentMethod),
                      )}
                    </p>
                  )}
                </div>
                <div className="space-y-0.5 text-right">
                  <p className="font-semibold text-foreground">{formatBaht(row.amountPaid)}</p>
                  {row.lateFee > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {h.withLateFee(formatBaht(row.lateFee))}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {summary.total !== null && (
            <p className="text-sm text-muted-foreground">
              {h.summary(summary.paid, summary.total, formatBaht(summary.sum))}
            </p>
          )}
        </section>
      );
    });
  }

  return (
    <PortalPage title={portalCopy.titles.history} back>
      <HistoryNav current="history" />
      <h1 className="font-head text-xl font-bold text-primary">{h.tabHistory}</h1>
      {body}
    </PortalPage>
  );
}
