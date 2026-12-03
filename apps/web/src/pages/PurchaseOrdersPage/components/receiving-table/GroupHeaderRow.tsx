// หัวกลุ่มในตารางตรวจรับ — ชื่อรายการสั่ง · ป้ายสภาพ · จำนวน/ทุน · ปุ่ม "ตั้งทั้งกลุ่ม" (ผ่านทั้งกลุ่ม · ไทย/นอก · ประกัน · กล่อง · ราคา)
import { useState } from 'react';
import { CheckCircle2, SlidersHorizontal, Tag } from '@/lib/icons';
import { NumberInput } from '@/components/ui/NumberInput';
import ThaiDateInput from '@/components/ui/ThaiDateInput';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { ReceivingUnitForm } from '../../types';
import { setUnitStatus } from '../../receiving-flow.util';
import { rowState, type ReceivingGroup } from '../../receiving-table.util';
import { COLUMN_COUNT, Segmented, tableInputCls } from './cells';
import { formatCost, type ReceivingTableNav } from './table-context';

export const KIND_PILL: Record<ReceivingGroup['kind'], { label: string; cls: string }> = {
  new: { label: 'ใหม่', cls: 'border-info/30 bg-info/10 text-foreground' },
  used: { label: 'มือสอง', cls: 'border-warning/30 bg-warning/15 text-warning-strong' },
  accessory: { label: 'อุปกรณ์', cls: 'border-border bg-muted text-muted-foreground' },
};

/** ค่าเดียวกันทุกเครื่อง = ค่านั้น · ต่างกัน = null (ปุ่มสองทางไม่เลือกข้างไหน) */
function common<T>(values: T[]): T | null {
  return values.length > 0 && values.every((v) => v === values[0]) ? values[0] : null;
}

/** Radix popover ซ้อน (ปฏิทินของช่องวันที่) — คลิกในปฏิทินไม่ปิดหน้าต่าง "ตั้งทั้งกลุ่ม" */
export const keepOpenForNestedPopper = (e: { target: EventTarget | null; preventDefault: () => void }) => {
  if ((e.target as HTMLElement | null)?.closest('[data-radix-popper-content-wrapper]'))
    e.preventDefault();
};

const sectionLabelCls = 'mb-1.5 text-[13px] font-medium leading-snug text-muted-foreground';

export function GroupSettings({
  group,
  units,
  nav,
  today,
}: {
  group: ReceivingGroup;
  units: ReceivingUnitForm[];
  nav: ReceivingTableNav;
  today: string;
}) {
  const pieces = group.indices.map((i) => units[i]);
  const live = group.indices.filter((i) => units[i].status !== 'REJECT');
  const passable = group.indices.filter(
    (i) => units[i].status === '' && rowState(units[i]) !== 'todo',
  );
  const used = group.kind === 'used';
  const [prices, setPrices] = useState({ cash: '', bc: '', finance: '' });

  const apply = (indices: number[], fn: (u: ReceivingUnitForm) => ReceivingUnitForm) =>
    nav.updateUnits((all) => {
      const next = [...all];
      indices.forEach((i) => {
        next[i] = fn(next[i]);
      });
      return next;
    });

  const origin = common(pieces.map((u) => u.deviceOrigin ?? ''));
  const livePieces = live.map((i) => units[i]);
  const warranty = common(
    livePieces.map((u) =>
      u.warrantyExpired === null ? '' : u.warrantyExpired ? 'EXPIRED' : 'HAS',
    ),
  );
  const warrantyDate = common(livePieces.map((u) => u.warrantyExpireDate));
  const box = common(livePieces.map((u) => (u.hasBox ? 'YES' : 'NO')));
  const anyPrice =
    prices.cash.trim() !== '' || prices.bc.trim() !== '' || prices.finance.trim() !== '';

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-semibold leading-snug">ตั้งทั้งกลุ่ม</p>
        <p className="text-xs leading-snug text-muted-foreground">
          {group.title} · ใช้กับทุกเครื่องในกลุ่มที่ยังไม่ "ไม่ผ่าน"
        </p>
      </div>

      <div>
        <button
          type="button"
          disabled={passable.length === 0}
          onClick={() => apply(passable, (u) => setUnitStatus(u, 'PASS'))}
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <CheckCircle2 className="size-4" aria-hidden="true" />
          ผ่านทั้งกลุ่ม{passable.length > 0 ? ` (${passable.length} เครื่อง)` : ''}
        </button>
        <p className="mt-1 text-xs leading-snug text-muted-foreground">
          {passable.length > 0
            ? 'เฉพาะเครื่องที่สแกนแล้วและยังไม่ได้เลือกผลตรวจ'
            : 'ไม่มีเครื่องที่สแกนแล้วรอเลือกผลตรวจ'}
        </p>
      </div>

      <div>
        <p className={sectionLabelCls}>เครื่องไทย / เครื่องนอก</p>
        <Segmented
          value={origin === '' ? null : (origin as 'THAI' | 'IMPORTED' | null)}
          label="เครื่องไทย หรือ เครื่องนอก ทั้งกลุ่ม"
          options={[
            { value: 'THAI', label: 'เครื่องไทย' },
            { value: 'IMPORTED', label: 'เครื่องนอก' },
          ]}
          onChange={(v) => apply(group.indices, (u) => ({ ...u, deviceOrigin: v }))}
        />
      </div>

      {used && (
        <>
          <div>
            <p className={sectionLabelCls}>ประกันศูนย์</p>
            <Segmented
              value={warranty === '' ? null : (warranty as 'HAS' | 'EXPIRED' | null)}
              label="ประกันศูนย์ทั้งกลุ่ม"
              options={[
                { value: 'HAS', label: 'ยังมี' },
                { value: 'EXPIRED', label: 'หมดแล้ว' },
              ]}
              onChange={(v) =>
                apply(live, (u) =>
                  v === 'HAS'
                    ? { ...u, warrantyExpired: false }
                    : { ...u, warrantyExpired: true, warrantyExpireDate: '' },
                )
              }
            />
            {warranty === 'HAS' && (
              <div className="mt-2">
                <ThaiDateInput
                  value={warrantyDate ?? ''}
                  onChange={(e) =>
                    apply(live, (u) => ({ ...u, warrantyExpireDate: e.target.value }))
                  }
                  min={today}
                  aria-label="วันหมดประกันศูนย์ทั้งกลุ่ม"
                  placeholder={
                    warrantyDate === null ? 'วันต่างกัน · เลือกเพื่อใช้วันเดียว' : 'วันหมดประกัน'
                  }
                />
              </div>
            )}
          </div>
          <div>
            <p className={sectionLabelCls}>กล่อง</p>
            <Segmented
              value={box as 'YES' | 'NO' | null}
              label="กล่องทั้งกลุ่ม"
              options={[
                { value: 'YES', label: 'มีกล่อง' },
                { value: 'NO', label: 'ไม่มีกล่อง' },
              ]}
              onChange={(v) => apply(live, (u) => ({ ...u, hasBox: v === 'YES' }))}
            />
          </div>
        </>
      )}

      <div>
        <p className={sectionLabelCls}>ราคา (เว้นว่าง = ไม่เปลี่ยน)</p>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['cash', 'เงินสด'],
              ['bc', 'ผ่อน BC'],
              ['finance', 'ผ่อน GFIN'],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="min-w-0">
              <span className="mb-1 block text-xs leading-snug text-muted-foreground">{label}</span>
              <NumberInput
                unstyled
                value={prices[k]}
                onChange={(e) => setPrices((p) => ({ ...p, [k]: e.target.value }))}
                min={0}
                placeholder="–"
                className={cn(tableInputCls, 'text-right tabular-nums')}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={!anyPrice || live.length === 0}
          onClick={() => {
            apply(live, (u) => ({
              ...u,
              ...(prices.cash.trim() !== '' ? { sellingPrice: prices.cash } : {}),
              ...(prices.bc.trim() !== '' ? { installmentPrice: prices.bc } : {}),
              ...(prices.finance.trim() !== '' ? { financePrice: prices.finance } : {}),
            }));
            setPrices({ cash: '', bc: '', finance: '' });
          }}
          className="mt-2 inline-flex min-h-9 w-full items-center justify-center rounded-lg border border-border bg-card px-3 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          ใช้กับทุกเครื่องในกลุ่ม{live.length > 0 ? ` (${live.length})` : ''}
        </button>
      </div>
    </div>
  );
}

export function GroupHeaderRow({
  group,
  units,
  nav,
  today,
}: {
  group: ReceivingGroup;
  units: ReceivingUnitForm[];
  nav: ReceivingTableNav;
  today: string;
}) {
  const first = units[group.indices[0]];
  const pill = KIND_PILL[group.kind];
  const count = group.indices.length;
  const cost = formatCost(first.costPrice);
  const hasTemplate = group.indices.some((i) => units[i].templatePrices);
  const meta =
    group.kind === 'accessory'
      ? `${count} ชิ้น · ทุน ${cost} · รับเป็นจำนวน ไม่ต้องสแกนทีละชิ้น`
      : `${count} เครื่อง · ทุน ${cost}${group.kind === 'used' ? ' · รูปแนบทีหลัง' : ''}`;

  return (
    <tr className="border-b border-border bg-muted/40">
      <td colSpan={COLUMN_COUNT} className="px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-sm font-semibold leading-snug">{group.title}</span>
            <span
              className={cn(
                'inline-flex h-6 items-center rounded-full border px-2 text-xs font-medium whitespace-nowrap',
                pill.cls,
              )}
            >
              {pill.label}
            </span>
            <span className="text-[13px] leading-snug text-muted-foreground">{meta}</span>
          </div>
          {group.kind === 'accessory' ? (
            <span className="text-[13px] leading-snug text-muted-foreground">
              อุปกรณ์มีราคาเดียว ไม่มีผ่อน
            </span>
          ) : (
            <div className="flex items-center gap-3">
              {hasTemplate && (
                <span className="inline-flex items-center gap-1.5 text-[13px] leading-snug text-muted-foreground">
                  <Tag className="size-4 text-primary" aria-hidden="true" />
                  {group.kind === 'used'
                    ? 'ราคาตามราคากลาง · แยกตามประกันศูนย์'
                    : 'ราคาตามราคากลาง · มือ 1'}
                </span>
              )}
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-[13px] font-medium transition-colors hover:bg-accent outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
                  >
                    <SlidersHorizontal className="size-4" aria-hidden="true" />
                    ตั้งทั้งกลุ่ม
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-[360px]"
                  onInteractOutside={keepOpenForNestedPopper}
                >
                  <GroupSettings group={group} units={units} nav={nav} today={today} />
                </PopoverContent>
              </Popover>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}
