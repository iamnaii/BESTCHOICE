// แถบ "ยังขาด:" ในแถบปุ่มล่าง — ลิงก์ไปช่องที่ยังขาด 3 รายการแรก + จำนวนที่เหลือ
import { AlertCircle } from '@/lib/icons';
import type { ReceivingGap } from '../../receiving-table.util';

const MAX_LINKS = 3;

export function ReceivingGapBar({
  gaps,
  onGo,
}: {
  gaps: ReceivingGap[];
  onGo: (gap: ReceivingGap) => void;
}) {
  if (gaps.length === 0) return null;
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
