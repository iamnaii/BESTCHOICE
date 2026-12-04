// ชิ้นเล็กที่แถวของตารางตรวจรับใช้ร่วมกัน (แบบรอบ 8 ที่เจ้าของรับ 3/12) — ไม่มี state
import type { ReactNode } from 'react';
import { AlertCircle, Check, Circle, X } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { imeiGroups, type RowState } from '../../receiving-table.util';

/**
 * ความกว้างคอลัมน์ (px) — ผืนผ้าใบ/บางเบราว์เซอร์ไม่อ่าน colgroup จึงใส่ที่หัวช่องแถวแรกด้วย
 * # · IMEI · ซีเรียล · ผลตรวจ · แบต % · ไทย/นอก (เจ้าของ 4/12) · ประกันศูนย์ · เงินสด · ผ่อน BC · ผ่อน GFIN · รายละเอียด
 */
export const COLUMN_WIDTHS = [64, 184, 132, 136, 84, 120, 216, 128, 140, 120, 48] as const;
export const TABLE_MIN_WIDTH = COLUMN_WIDTHS.reduce((a, b) => a + b, 0);
export const COLUMN_COUNT = COLUMN_WIDTHS.length;

/** ช่องในแถว — สูงพอให้นิ้วกดได้ ไม่ใช้ padding แนวตั้งเยอะ (ตารางยาว) */
export const cellCls = 'px-3 py-2.5 align-middle';
/** ช่องกรอกในตาราง — สูง 40 ตัวเลขชิดขวา */
export const tableInputCls =
  'h-10 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-sm leading-snug outline-hidden transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/30 aria-[invalid=true]:border-destructive';

const STATE_META: Record<RowState, { icon: typeof Check; cls: string; word: string }> = {
  done: { icon: Check, cls: 'bg-primary/10 text-primary', word: 'ครบแล้ว' },
  issue: { icon: AlertCircle, cls: 'bg-warning/15 text-warning-strong', word: 'ยังไม่ครบ' },
  reject: { icon: X, cls: 'bg-destructive/10 text-destructive', word: 'ไม่ผ่าน' },
  todo: { icon: Circle, cls: 'bg-muted text-muted-foreground', word: 'ยังไม่สแกน' },
};

/** วงกลมสถานะท้ายเลขแถว — ไอคอน + คำที่โปรแกรมอ่านหน้าจออ่านได้ (ไม่บอกด้วยสีอย่างเดียว) */
export function StateDot({ state, size = 'sm' }: { state: RowState; size?: 'sm' | 'lg' }) {
  const m = STATE_META[state];
  const Icon = m.icon;
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full',
        size === 'lg' ? 'size-[26px]' : 'size-5',
        m.cls,
      )}
    >
      <Icon className={size === 'lg' ? 'size-3.5' : 'size-3'} aria-hidden="true" />
      <span className="sr-only">{m.word}</span>
    </span>
  );
}

/** IMEI แบ่ง 2-6-6-1 — รหัสรุ่น (8 หลักแรก) จาง · เลขเครื่องเข้ม · ไม่ใช่ 15 หลัก = แสดงตามที่กรอก */
export function ImeiText({ imei, className }: { imei: string; className?: string }) {
  const g = imeiGroups(imei);
  if (!g) return <span className={cn('font-mono text-sm break-all', className)}>{imei}</span>;
  return (
    <span className={cn('font-mono text-sm whitespace-nowrap', className)} aria-label={imei}>
      <span className="text-muted-foreground">
        {g[0]} {g[1]}
      </span>{' '}
      <span className="font-semibold text-foreground">
        {g[2]} {g[3]}
      </span>
    </span>
  );
}

/** "✓ ผ่าน" ในช่องผลตรวจ */
export function PassMark() {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
      <Check className="size-4" aria-hidden="true" />
      ผ่าน
    </span>
  );
}

/** ป้าย "✕ ไม่ผ่าน" ในช่องผลตรวจ */
export function RejectPill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[13px] font-medium leading-snug text-destructive">
      <X className="size-3.5" aria-hidden="true" />
      ไม่ผ่าน
    </span>
  );
}

export const Dash = () => (
  <span className="text-muted-foreground" aria-label="ไม่มี">
    –
  </span>
);

/**
 * ปุ่มสองทางแบบติดกัน (ผ่าน/ไม่ผ่าน · ยังมี/หมดแล้ว · มีกล่อง/ไม่มีกล่อง) — `aria-pressed` บอกตัวที่เลือก
 * `tone` ของตัวเลือกกำหนดสีตอนถูกเลือก (ไม่ผ่าน = แดง)
 */
export interface SegOption<V extends string> {
  value: V;
  label: ReactNode;
  tone?: 'default' | 'destructive' | 'success';
}

export function Segmented<V extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
  dataCell,
  onKeyDown,
  invalid,
  describedBy,
  stretch,
  className,
}: {
  value: V | null;
  options: SegOption<V>[];
  onChange: (v: V) => void;
  label: string;
  /** `lg` = มือถือ: เต็มความกว้าง แบ่งครึ่ง สูง 48 */
  size?: 'sm' | 'md' | 'lg';
  /** ตัวแรกได้ `data-cell` เพื่อให้ตารางย้ายโฟกัสมาได้ */
  dataCell?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  /** ยังไม่ได้เลือกแต่ต้องเลือก — ขอบแดง (คู่กับข้อความ "ต้องเลือก" ที่ `describedBy` ชี้) */
  invalid?: boolean;
  describedBy?: string;
  /** เต็มความกว้างช่อง แบ่งเท่ากัน (ขนาด sm/md ในช่องตารางแคบ) */
  stretch?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      className={cn(
        size === 'lg'
          ? 'grid w-full grid-cols-2 rounded-[10px] bg-muted p-[3px]'
          : stretch
            ? 'grid w-full auto-cols-fr grid-flow-col rounded-lg bg-muted p-1'
            : 'inline-flex rounded-lg bg-muted p-1',
        invalid && 'ring-[1.5px] ring-destructive',
        className,
      )}
    >
      {options.map((o, i) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            data-cell={i === 0 ? dataCell : undefined}
            onClick={() => onChange(o.value)}
            onKeyDown={onKeyDown}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring/30 outline-hidden',
              stretch && size !== 'lg' && 'justify-center px-2',
              size === 'sm' && 'min-h-8 text-[13px]',
              size === 'md' && 'min-h-9 text-sm',
              size === 'lg' && 'min-h-[42px] justify-center rounded-lg text-[15px] leading-snug',
              size === 'lg' && on && 'font-semibold',
              on
                ? cn(
                    'bg-card shadow-sm',
                    o.tone === 'destructive'
                      ? 'text-destructive'
                      : o.tone === 'success'
                        ? 'text-primary'
                        : 'text-foreground',
                  )
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
