import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from '@/lib/icons';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { AgingBucket } from '../types';

function AgeProducts({ bucket }: { bucket: AgingBucket }) {
  if (!bucket.count)
    return <p className="text-sm text-muted-foreground">ไม่มีสินค้าพร้อมขายในช่วงอายุนี้</p>;
  if (!bucket.items)
    return <p className="text-sm text-muted-foreground">ยังไม่มีรายละเอียดสินค้าในช่วงนี้</p>;
  return (
    <ul className="divide-y">
      {bucket.items.map((item) => (
        <li
          key={JSON.stringify([item.name, item.category])}
          className="flex items-baseline justify-between gap-3 py-2 text-sm"
        >
          <span className="min-w-0 break-words">{item.name}</span>
          <b className="shrink-0 tabular-nums">
            {item.quantity.toLocaleString()} {item.category === 'ACCESSORY' ? 'ชิ้น' : 'เครื่อง'}
          </b>
        </li>
      ))}
    </ul>
  );
}

export function StockAgePanel({ buckets, unit, showCost = false }: { buckets: AgingBucket[]; unit: string; showCost?: boolean }) {
  useEffect(() => {
    if (window.location.hash === '#stock-age') document.getElementById('stock-age')?.scrollIntoView?.();
  }, []);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const active = buckets.find((bucket) => bucket.label === selected);
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  return (
    <section id="stock-age" className="min-w-0 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">อายุสต๊อกพร้อมขาย</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        นับจากวันรับสินค้า หากไม่มีใช้วันสร้างรายการ
      </p>
      {buckets.map((bucket) => {
        const label = bucket.min === 91 ? 'เกิน 90 วัน' : bucket.label;
        return (
          <Tooltip
            key={bucket.label}
            open={hover === bucket.label && !active}
            onOpenChange={(open) =>
              setHover((prev) => (open ? bucket.label : prev === bucket.label ? null : prev))
            }
            delayDuration={100}
          >
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`ดูสินค้าอายุ ${label} จำนวน ${bucket.count} ${unit}`}
                className="grid min-h-11 w-full grid-cols-[5rem_1fr_auto_1rem] items-center gap-2 rounded px-1 text-left text-sm hover:bg-muted focus-visible:ring-2"
                onClick={(e) => {
                  trigger.current = e.currentTarget;
                  setHover(null);
                  setSelected(bucket.label);
                }}
              >
                <span>{label}</span>
                <span aria-hidden="true" className="h-1.5 rounded-full bg-muted">
                  <span
                    className={`block h-full rounded-full ${bucket.min === 91 ? 'bg-destructive' : (bucket.min ?? 0) >= 31 ? 'bg-warning' : 'bg-success'}`}
                    style={{ width: `${total ? (100 * bucket.count) / total : 0}%` }}
                  />
                </span>
                <b className="tabular-nums">
                  {bucket.count.toLocaleString()} {unit}
                  {showCost && bucket.value != null && <span className="block text-xs font-normal text-muted-foreground">ทุน {bucket.value.toLocaleString('th-TH')} บาท</span>}
                </b>
                <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
              </button>
            </TooltipTrigger>
            <TooltipContent variant="light" aria-label={`สินค้าอายุ ${label} รวม ${bucket.count} ${unit}`}
              side="left"
              collisionPadding={12}
              className="max-h-[50dvh] w-80 max-w-[90vw] overflow-auto"
            >
              <strong>สินค้าอายุ {label}</strong>
              <p className="text-sm text-muted-foreground">
                รวม {bucket.count} {unit}
              </p>
              <AgeProducts bucket={bucket} />
            </TooltipContent>
          </Tooltip>
        );
      })}
      <Dialog
        open={!!active}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null);
            setHover(null);
          }
        }}
      >
        <DialogContent
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            trigger.current?.focus();
          }}
          className="max-h-[82dvh] overflow-auto"
        >
          <DialogTitle>สินค้าอายุ {active?.min === 91 ? 'เกิน 90 วัน' : active?.label}</DialogTitle>
          <DialogDescription>
            เฉพาะสาขาและหมวดที่เลือก · รวม {active?.count.toLocaleString()} {unit}
          </DialogDescription>
          {active && <AgeProducts bucket={active} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
