import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { portalCopy } from '@/lib/portal-copy';

const TABS = [
  { key: 'history', to: '/contract/history', label: portalCopy.history.tabHistory },
  { key: 'receipts', to: '/contract/receipts', label: portalCopy.history.tabReceipts },
] as const;

/** แท็บ "ประวัติชำระเงิน | ใบเสร็จของฉัน" (กระดาน 10) — เป็นลิงก์สองหน้า ไม่ใช่ tab panel */
export function HistoryNav({ current }: { current: 'history' | 'receipts' }) {
  return (
    <nav
      aria-label={portalCopy.history.tabsLabel}
      className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1"
    >
      {TABS.map((tab) => {
        const active = tab.key === current;
        return (
          <Link
            key={tab.key}
            to={tab.to}
            replace
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-h-11 items-center justify-center rounded-full px-3 font-head text-sm font-semibold leading-snug',
              active
                ? 'bg-card text-primary shadow-sm'
                : 'text-muted-foreground hover:text-primary',
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
