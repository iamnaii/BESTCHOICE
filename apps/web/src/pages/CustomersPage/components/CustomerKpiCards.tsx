import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { CREDIT_STAGE_LABELS } from './creditStageLabels';
import type { CustomerTabSummary, CustomerView, ProspectTabSummary } from '../types';

/**
 * การ์ด KPI ต่อแท็บ (ลูกค้า 7 ใบ · ผู้สนใจ 5 ใบ) — **กดเพื่อกรอง** และเขียน URL param ชุดเดียวกับที่ดรอปดาวน์เขียน
 * ⇒ กดแล้วลิงก์บุ๊กมาร์กได้ และปุ่มส่งออก Excel ตามตัวกรองนั้นไปด้วย (buildParams ตัวเดียว)
 *
 * การ์ดแท็บลูกค้าต้อง **เขียนทับคีย์ของกันและกันครบ** — "มาจากแชท" ล้าง `purchase`/`state`
 * และใบการซื้อ/ค้างชำระล้าง `fromChat` ⇒ กดต่อกันแล้วไม่เหลือตัวกรองซ้อนที่มองไม่เห็น
 * และ `activeKpiKey` (index.tsx) จับคู่ได้ใบเดียวเสมอ
 * (เดิมกด "ผ่อนกับเรา" → "มาจากแชท" แล้ว purchase ค้าง ⇒ ไฮไลต์ค้างที่ "ผ่อนกับเรา")
 * ใบอื่นไม่แตะคีย์ของดรอปดาวน์ (`bought` / `tier` / `source` / `branchId`) — ยกเว้น "ลูกค้าทั้งหมด"
 * ที่ล้าง `purchase`/`state`/`fromChat` พร้อม `bought`/`source` ด้วย (แต่คง `tier`/`branchId` ไว้)
 *
 * การ์ดเครดิตของแท็บผู้สนใจยิง `credit=` (ขั้นเครดิตที่ API คำนวณสดจากใบตรวจเครดิต — CRM ก้อน 1B)
 * ไม่ใช่ `precheck=` เดิม: `Customer.creditCheckStatus` ไม่ถูกเขียนจากผลวิเคราะห์ของ AI จึงนับขาด
 */

type Tone = 'primary' | 'success' | 'info' | 'warning' | 'destructive' | 'muted';

const TONE_BAR: Record<Tone, string> = {
  primary: 'bg-primary',
  success: 'bg-success',
  info: 'bg-info',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
  muted: 'bg-muted-foreground',
};

const TONE_TEXT: Record<Tone, string> = {
  primary: 'text-foreground',
  success: 'text-success',
  info: 'text-info',
  warning: 'text-warning-strong',
  destructive: 'text-destructive',
  muted: 'text-muted-foreground',
};

export interface KpiCardSpec {
  key: string;
  label: string;
  tone: Tone;
  value: number;
  /** พารามิเตอร์ที่จะเขียน — ค่าว่างหมายถึงลบคีย์นั้น */
  params: Record<string, string>;
  /** บรรทัดเล็กใต้ตัวเลข — ไม่มี = ไม่แสดง */
  note?: string;
}

function creditApprovedNote(summary?: ProspectTabSummary): string | undefined {
  const count = summary?.creditApprovedOverdue ?? 0;
  if (!summary || count <= 0) return undefined;
  return `ค้างเกิน ${summary.creditApprovedOverdueDays} วัน ${count.toLocaleString()} ราย`;
}

export function customerKpiCards(summary?: CustomerTabSummary): KpiCardSpec[] {
  return [
    {
      key: 'all',
      label: 'ลูกค้าทั้งหมด',
      tone: 'primary',
      value: summary?.total ?? 0,
      params: { purchase: '', state: '', bought: '', fromChat: '', source: '' },
    },
    {
      key: 'installment',
      label: 'ผ่อนกับเรา',
      tone: 'success',
      value: summary?.installment ?? 0,
      params: { purchase: 'INSTALLMENT', state: '', fromChat: '' },
    },
    {
      key: 'cash',
      label: 'เงินสด',
      tone: 'info',
      value: summary?.cash ?? 0,
      params: { purchase: 'CASH', state: '', fromChat: '' },
    },
    {
      key: 'externalFinance',
      label: 'ไฟแนนซ์นอก',
      tone: 'warning',
      value: summary?.externalFinance ?? 0,
      params: { purchase: 'EXTERNAL_FINANCE', state: '', fromChat: '' },
    },
    {
      key: 'overdue',
      label: 'ค้างชำระ',
      tone: 'destructive',
      value: summary?.overdue ?? 0,
      params: { purchase: 'INSTALLMENT', state: 'OVERDUE', fromChat: '' },
    },
    {
      key: 'closed',
      label: 'ผ่อนหมด',
      tone: 'success',
      value: summary?.closed ?? 0,
      // ถัง CLOSED เดียวกับตัวกรอง "ปิดสัญญาแล้ว" ของดรอปดาวน์การซื้อ
      params: { purchase: 'INSTALLMENT', state: 'CLOSED', fromChat: '' },
    },
    {
      key: 'fromChat',
      label: 'มาจากแชท',
      tone: 'info',
      value: summary?.fromChat ?? 0,
      params: { fromChat: 'true', purchase: '', state: '' },
    },
  ];
}

export function prospectKpiCards(summary?: ProspectTabSummary): KpiCardSpec[] {
  return [
    {
      key: 'all',
      label: 'ผู้สนใจทั้งหมด',
      tone: 'primary',
      value: summary?.total ?? 0,
      params: { contacted: '', credit: '', source: '' },
    },
    {
      key: 'contacted7d',
      label: 'คุยกันใน 7 วัน',
      tone: 'success',
      value: summary?.contacted7d ?? 0,
      params: { contacted: '7d' },
    },
    {
      key: 'checkingCredit',
      label: CREDIT_STAGE_LABELS.CHECKING,
      tone: 'warning',
      value: summary?.checkingCredit ?? 0,
      params: { credit: 'CHECKING' },
    },
    {
      key: 'creditApproved',
      label: CREDIT_STAGE_LABELS.APPROVED_WAITING,
      tone: 'info',
      value: summary?.creditApproved ?? 0,
      params: { credit: 'APPROVED_WAITING' },
      note: creditApprovedNote(summary),
    },
    {
      key: 'silent30d',
      label: 'เงียบเกิน 30 วัน',
      tone: 'muted',
      value: summary?.silent30d ?? 0,
      params: { contacted: 'silent30' },
    },
  ];
}

export default function CustomerKpiCards({
  view,
  summary,
  activeKey,
  onPick,
}: {
  view: CustomerView;
  summary?: CustomerTabSummary | ProspectTabSummary;
  /** การ์ดที่ตรงกับตัวกรองปัจจุบัน (ไฮไลต์) */
  activeKey: string;
  onPick: (params: Record<string, string>) => void;
}) {
  const cards =
    view === 'customers'
      ? customerKpiCards(summary as CustomerTabSummary | undefined)
      : prospectKpiCards(summary as ProspectTabSummary | undefined);

  return (
    <div
      role="group"
      aria-label="ตัวเลขสรุป"
      className={cn(
        'mb-5 grid grid-cols-2 gap-2 sm:gap-3 lg:gap-4',
        // 7 ใบ = 4+3 บนแท็บเล็ต · 5 ใบ = แถวเดียวตั้งแต่แท็บเล็ต (md:grid-cols-3 จะตัดเป็น 3+2)
        cards.length === 7 ? 'md:grid-cols-4 lg:grid-cols-7' : 'md:grid-cols-5',
      )}
    >
      {cards.map((card) => {
        const on = card.key === activeKey;
        return (
          <Card
            key={card.key}
            className={cn(
              'overflow-hidden transition-all duration-200',
              on && 'ring-2 ring-primary/40',
            )}
          >
            <CardContent className="p-0">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(card.params)}
                className="relative h-full w-full cursor-pointer px-3 py-2.5 sm:px-4 sm:py-4 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span
                  aria-hidden="true"
                  className={cn('absolute inset-y-0 left-0 w-1', TONE_BAR[card.tone])}
                />
                <span className="block pl-2">
                  <span className="mb-1 sm:mb-1.5 block text-xs font-medium leading-snug text-muted-foreground">
                    {card.label}
                  </span>
                  <span
                    className={cn(
                      'block text-xl sm:text-2xl font-bold tabular-nums',
                      card.value > 0 ? TONE_TEXT[card.tone] : 'text-muted-foreground',
                    )}
                  >
                    {card.value.toLocaleString()}
                  </span>
                  {card.note && (
                    <span className="mt-1 block text-2xs leading-snug text-warning-strong">
                      {card.note}
                    </span>
                  )}
                </span>
              </button>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
