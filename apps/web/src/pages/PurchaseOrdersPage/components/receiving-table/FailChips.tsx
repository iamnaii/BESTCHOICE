// ข้อที่ไม่ผ่าน 4 กลุ่ม (เลือกได้หลายข้อ) + รายละเอียด — ใช้ทั้งแถวใต้เครื่องที่ไม่ผ่านในตาราง และแผงรายละเอียดเครื่อง
import { Check } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type { ReceivingUnitForm } from '../../types';
import { failChipGroups, failChips } from '../../constants';
import { tableInputCls } from './cells';

export const needsRejectDetail = (u: Pick<ReceivingUnitForm, 'failedItems'>) =>
  failChips.some((c) => c.needsDetail && u.failedItems.includes(c.key));

export function FailChips({
  u,
  onToggle,
  firstChipCell,
  labelWidth = 'w-28',
}: {
  u: ReceivingUnitForm;
  onToggle: (key: string) => void;
  /** `data-cell` ของปุ่มแรก (ให้ตารางโฟกัสได้) */
  firstChipCell?: string;
  labelWidth?: string;
}) {
  return (
    <div className="space-y-2">
      {failChipGroups.map((group) => (
        <div key={group} role="group" aria-label={group} className="flex items-start gap-3">
          <span
            className={cn(
              'shrink-0 pt-2 text-[13px] leading-snug text-muted-foreground',
              labelWidth,
            )}
          >
            {group}
          </span>
          <div className="flex flex-wrap gap-2">
            {failChips
              .filter((c) => c.group === group)
              .map((c) => {
                const on = u.failedItems.includes(c.key);
                return (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={on}
                    data-cell={c.key === failChips[0].key ? firstChipCell : undefined}
                    onClick={() => onToggle(c.key)}
                    className={cn(
                      'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm leading-snug transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30',
                      on
                        ? 'border-destructive/40 bg-destructive/10 text-destructive'
                        : 'border-border bg-card text-foreground hover:bg-accent',
                    )}
                  >
                    {on && <Check className="size-3.5" aria-hidden="true" />}
                    {c.label}
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function RejectDetailInput({
  id,
  u,
  onChange,
  onEnterKey,
  dataCell,
  className,
}: {
  id: string;
  u: ReceivingUnitForm;
  onChange: (v: string) => void;
  onEnterKey?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  dataCell?: string;
  className?: string;
}) {
  const required = needsRejectDetail(u);
  return (
    <input
      id={id}
      data-cell={dataCell}
      value={u.rejectReason}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onEnterKey}
      aria-invalid={required && u.rejectReason.trim() === ''}
      placeholder={required ? 'พิมพ์ว่าไม่ผ่านเพราะอะไร' : 'ไม่บังคับ เช่น จอมีเส้นแนวตั้ง'}
      autoComplete="off"
      className={cn(tableInputCls, className)}
    />
  );
}
