import type { ReactNode } from 'react';
import { customerReceiptLabel } from '@installment/shared';
import { Button } from '@/components';
import { HistoryNav } from '@/components/contract/HistoryNav';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import { useShopReceipts } from '@/hooks/useShopAccount';
import { FileText } from '@/lib/icons';
import { portalUrl } from '@/lib/portal-api';
import { portalCopy } from '@/lib/portal-copy';
import { formatBaht } from '@/lib/portal-format';

const r = portalCopy.receipts;

/** กระดาน 10 แท็บที่สอง — ใบเสร็จเปิดในแท็บใหม่ (host เดียวกัน · cookie ตามไปเอง ไม่มีตั๋ว) */
export default function ReceiptsPage() {
  const receipts = useShopReceipts();

  let body: ReactNode;
  if (receipts.isPending) {
    body = <PortalLoading />;
  } else if (receipts.isError) {
    body = <ErrorState onRetry={() => void receipts.refetch()} />;
  } else if (receipts.data.length === 0) {
    body = <p className="text-sm text-muted-foreground">{r.empty}</p>;
  } else {
    body = (
      <>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {receipts.data.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold text-foreground">{row.receiptNumber}</p>
                <p className="text-xs text-muted-foreground">
                  {r.line(customerReceiptLabel(row), formatBaht(row.amount))}
                </p>
              </div>
              {row.hasFile ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={portalUrl(`receipts/${row.id}/download`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={r.pdfAria(row.receiptNumber)}
                  >
                    <FileText className="size-4" aria-hidden="true" />
                    {r.pdf}
                  </a>
                </Button>
              ) : (
                <span className="shrink-0 text-xs text-muted-foreground">{r.noFile}</span>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{r.note}</p>
      </>
    );
  }

  return (
    <PortalPage title={portalCopy.titles.history} back>
      <HistoryNav current="receipts" />
      <h1 className="font-head text-xl font-bold text-primary">{portalCopy.history.tabReceipts}</h1>
      {body}
    </PortalPage>
  );
}
