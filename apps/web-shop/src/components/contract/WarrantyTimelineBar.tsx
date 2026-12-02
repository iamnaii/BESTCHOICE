import { warrantyTimeline, type LiffDeviceWarranty } from '@installment/shared';
import { portalCopy } from '@/lib/portal-copy';
import { warrantyTimelineAria } from '@/lib/portal-contract';
import { formatThaiDate } from '@/lib/portal-format';

/** แถบเวลาประกันร้าน (สูตร `warrantyTimeline` ของหน้า LINE) — ภาพ + ข้อความแทนภาพ · ไม่ใช่ประกันร้าน = ไม่แสดง */
export function WarrantyTimelineBar({ device, now }: { device: LiffDeviceWarranty; now?: Date }) {
  const timeline = warrantyTimeline(device, now);
  if (!timeline || !device.shopWarrantyEndDate) return null;
  const c = portalCopy.devices;
  const label =
    warrantyTimelineAria(device) ??
    c.shopWarrantyCompact(device.shopWarrantyDays ?? 0, formatThaiDate(device.shopWarrantyEndDate));
  const hasExchange = timeline.exchangePct > 0;
  return (
    <div className="space-y-1">
      <div role="img" aria-label={label} className="relative h-2 rounded-full bg-muted">
        {hasExchange && (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-brand-green"
            style={{ width: `${timeline.exchangePct}%` }}
          />
        )}
        <div
          className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-primary"
          style={{ left: `${timeline.todayPct}%` }}
        />
      </div>
      <div aria-hidden="true" className="relative h-4 text-xs text-muted-foreground">
        <span
          className="absolute -translate-x-1/2 font-semibold text-primary"
          style={{ left: `${Math.min(92, Math.max(8, timeline.todayPct))}%` }}
        >
          {c.timelineToday}
        </span>
      </div>
      {hasExchange && (
        <div
          aria-hidden="true"
          className="flex justify-between gap-2 text-xs text-muted-foreground"
        >
          <span>{c.timelineExchange}</span>
          <span>{c.timelineRepair}</span>
        </div>
      )}
    </div>
  );
}
