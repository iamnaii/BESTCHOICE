import { useState } from 'react';
import { Link } from 'react-router';
import type { OwnerHomeResponse, OwnerSection, OwnerWorkItem } from '@installment/shared';
import { AlertCircle, CheckCircle, ChevronRight, ListChecks } from '@/lib/icons';
import { Button } from '@/components/ui/button';
import { amount, ready } from './owner-home';

function QueueLink({ item, company }: { item: OwnerWorkItem; company: string }) {
  const [open, setOpen] = useState(false);
  const style =
    'flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm hover:bg-muted/50 sm:px-5';
  const heading = (
    <>
      {' '}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="text-xs font-medium text-muted-foreground">{company}</span>
        <span className="font-medium">{item.label}</span>
        {!!item.branchNames?.length && (
          <span className="text-xs text-muted-foreground">{item.branchNames.join(' · ')}</span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="text-right tabular-nums">
          {item.count} รายการ
          {item.amount !== null && (
            <span className="block text-xs text-muted-foreground">{amount(item.amount)}</span>
          )}
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </span>
    </>
  );
  if (!item.documents?.length)
    return (
      <Link to={item.href} className={style}>
        {heading}
      </Link>
    );
  return (
    <>
      <button type="button" className={style} aria-expanded={open} onClick={() => setOpen(!open)}>
        {heading}
      </button>
      {open && (
        <ul className="max-h-72 divide-y divide-border overflow-y-auto bg-muted/30 px-4 sm:px-5">
          {item.documents.map((doc) => (
            <li key={doc.href}>
              <Link
                className="flex min-h-11 items-center justify-between gap-3 text-sm text-primary hover:underline"
                to={doc.href}
              >
                {doc.label}
                <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function WorkQueue({
  home,
  shop,
  finance,
  retry,
}: {
  home: OwnerHomeResponse;
  shop: boolean;
  finance: boolean;
  retry: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const shopData = ready(home.shop);
  const queues: { label: string; company: string; section?: OwnerSection<OwnerWorkItem> }[] = [];
  if (shop)
    queues.push(
      { label: 'เงินปิดลิ้นชักขาดเกิน', company: 'SHOP', section: shopData?.cashVariance },
      { label: 'อนุมัติใบสั่งซื้อ', company: 'SHOP', section: shopData?.poApproval },
      { label: 'อนุมัติใบปรับสต๊อก', company: 'SHOP', section: shopData?.stockApproval },
    );
  if (finance)
    queues.push({ label: 'นัดชำระที่ผิดนัด', company: 'FINANCE', section: home.financeWork });
  const visible = queues.filter(
    ({ section }) => !section || section.status === 'unavailable' || section.data.count > 0,
  );
  return (
    <section
      aria-labelledby="owner-queue"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex items-center gap-2.5 border-b border-border bg-muted/35 px-4 py-3.5 sm:px-5">
        <ListChecks className="size-5 text-primary" aria-hidden="true" />
        <h2 id="owner-queue" className="text-base font-semibold">
          เรื่องที่ต้องดูวันนี้
        </h2>
      </div>
      {visible.length === 0 && (
        <p className="flex items-center gap-2.5 px-5 py-4 text-sm">
          <CheckCircle className="size-5 text-primary" aria-hidden="true" />
          ไม่มีงานค้าง
        </p>
      )}
      <ul className="divide-y divide-border">
        {visible.map(({ label, company, section }, index) => {
          const item = ready(section);
          return (
            <li key={label} className={index >= 3 && !expanded ? 'hidden md:block' : undefined}>
              {item ? (
                <QueueLink item={item} company={company} />
              ) : (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 px-4 py-2 text-sm sm:px-5"
                >
                  <span className="flex items-center gap-2">
                    <AlertCircle
                      className="size-4 shrink-0 text-warning-strong"
                      aria-hidden="true"
                    />
                    {company} · โหลดคิว{label}ไม่ได้
                  </span>
                  <Button variant="outline" size="sm" onClick={retry}>
                    ลองใหม่
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {visible.length > 3 && (
        <Button
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          variant="ghost"
          className="w-full border-t border-border md:hidden"
        >
          {expanded ? 'แสดงสามเรื่องแรก' : 'ดูทั้งหมด (' + visible.length + ')'}
        </Button>
      )}
    </section>
  );
}
