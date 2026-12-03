// แถบ "ยังขาด:" ในแถบปุ่มล่าง — ลิงก์ไปช่องที่ยังขาด 3 รายการแรก + จำนวนที่เหลือ
import { AlertCircle, ArrowRight } from '@/lib/icons';
import type { ReceivingGap } from '../../receiving-table.util';

const MAX_LINKS = 3;

export function ReceivingGapBar({
  gaps,
  onGo,
  compact = false,
}: {
  gaps: ReceivingGap[];
  onGo: (gap: ReceivingGap) => void;
  /** มือถือ: "ยังไม่ครบ N" + ลิงก์ไปรายการแรกอย่างเดียว */
  compact?: boolean;
}) {
  if (gaps.length === 0) return null;
  if (compact) {
    const first = gaps[0];
    return (
      <div
        className="flex min-h-11 min-w-0 items-center justify-between gap-2.5 leading-snug"
        data-testid="receiving-gaps"
      >
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap text-warning-strong">
          <AlertCircle className="size-[18px]" aria-hidden="true" />
          ยังไม่ครบ {gaps.length}
        </span>
        <button
          type="button"
          onClick={() => onGo(first)}
          aria-label={`ไปที่ ${first.text}`}
          className="inline-flex min-h-11 min-w-0 items-center gap-1 rounded-md px-1 text-sm font-semibold text-primary outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <span className="truncate">ไป{first.target}</span>
          <ArrowRight className="size-[15px] shrink-0" aria-hidden="true" />
        </button>
      </div>
    );
  }
  const shown = gaps.slice(0, MAX_LINKS);
  const rest = gaps.length - shown.length;
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-snug"
      data-testid="receiving-gaps"
    >
      <span className="inline-flex items-center gap-1.5 font-medium text-warning-strong">
        <AlertCircle className="size-4" aria-hidden="true" />
        ยังขาด:
      </span>
      {shown.map((g, i) => (
        <span key={`${g.idx}:${g.field}`} className="inline-flex items-center gap-2">
          {i > 0 && (
            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
          )}
          <button
            type="button"
            onClick={() => onGo(g)}
            className="rounded-sm font-medium text-primary underline underline-offset-2 hover:text-primary/80 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            {g.text}
          </button>
        </span>
      ))}
      {rest > 0 && <span className="text-muted-foreground">+{rest}</span>}
    </div>
  );
}
