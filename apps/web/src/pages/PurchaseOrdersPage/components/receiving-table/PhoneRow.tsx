// แถวมือถือหนึ่งเครื่องในตารางตรวจรับ (แบบรอบ 8 ที่เจ้าของรับ 3/12) + แถวเลือกข้อที่ไม่ผ่านใต้เครื่องที่ไม่ผ่าน
// ช่องแสดงค่าเป็นตัวหนังสือ กดแล้วเป็นช่องกรอก · ช่องที่ยังขาดของแถวที่เริ่มแล้วเปิดเป็นช่องกรอกเอง
import type { ReactNode } from 'react';
import { AlertCircle, ChevronRight, Info, Loader2, PencilLine, ScanLine } from '@/lib/icons';
import { NumberInput } from '@/components/ui/NumberInput';
import ThaiDateInput from '@/components/ui/ThaiDateInput';
import { formatThaiDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import type { ReceivingUnitForm } from '../../types';
import {
  failedItemLabels,
  isUsedUnit,
  originLabel,
  setUnitStatus,
  toggleFailedItem,
} from '../../receiving-flow.util';
import {
  missingFields,
  rowState,
  warrantyMonthsLeft,
  type CellField,
} from '../../receiving-table.util';
import { templateLookupQuery, unitEditedKeys } from '../../receiving-price.util';
import {
  COLUMN_COUNT,
  cellCls,
  Dash,
  ImeiText,
  PassMark,
  RejectPill,
  Segmented,
  StateDot,
  tableInputCls,
} from './cells';
import { FailChips, RejectDetailInput } from './FailChips';
import {
  cellKey,
  formatPrice,
  holdFocusedCell,
  onEnter,
  type ReceivingTableNav,
} from './table-context';

/** ปุ่มที่ห่อค่าที่แสดงในช่อง (กดเพื่อแก้) */
export const valueBtnCls =
  'rounded-md px-1 py-1 -mx-1 text-sm leading-snug transition-colors hover:bg-accent outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30';

export type PriceField = 'cash' | 'bc' | 'finance';
export const PRICE_OF: Record<PriceField, 'sellingPrice' | 'installmentPrice' | 'financePrice'> = {
  cash: 'sellingPrice',
  bc: 'installmentPrice',
  finance: 'financePrice',
};
export const PRICE_LABEL: Record<PriceField, string> = {
  cash: 'เงินสด',
  bc: 'ผ่อน BESTCHOICE',
  finance: 'ผ่อน GFIN',
};

export const activeEdge = (reject: boolean) =>
  reject
    ? 'shadow-[inset_3px_0_0_hsl(var(--destructive))]'
    : 'shadow-[inset_3px_0_0_hsl(var(--primary))]';

/**
 * ข้อความแทนช่องราคา 3 ช่องเมื่อราคายังไม่ขึ้น (เครื่องที่ผ่าน · ไม่ได้กำลังแก้ราคา) — ใช้ทั้งแถวในตารางและการ์ดมือถือ
 * มือสองยังไม่เลือกประกันศูนย์ · ดึงราคากลางไม่สำเร็จ (ลองใหม่ / กรอกเอง) · กำลังดึงราคากลาง · ไม่มี = null
 */
export function priceNoteFor(
  u: ReceivingUnitForm,
  idx: number,
  nav: ReceivingTableNav,
  align: 'start' | 'end' = 'end',
): ReactNode {
  if (u.status !== 'PASS') return null;
  const ef = nav.editField;
  if (ef?.idx === idx && (ef.field === 'cash' || ef.field === 'bc' || ef.field === 'finance'))
    return null;
  if (isUsedUnit(u) && u.warrantyExpired === null)
    return (
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        <Info className="size-4 shrink-0 text-info" aria-hidden="true" />
        ราคาขึ้นเองหลังเลือกประกันศูนย์
      </span>
    );
  const key = templateLookupQuery(u);
  const pricesBlank = !(Number(u.sellingPrice) > 0) && !(Number(u.installmentPrice) > 0);
  if (!key || !pricesBlank || u.templateKey === key) return null;
  if (nav.templates.failed.has(key))
    return (
      <span
        className={cn(
          'inline-flex flex-wrap items-center gap-x-2 text-muted-foreground',
          align === 'end' ? 'justify-end' : 'justify-start',
        )}
      >
        <AlertCircle className="size-4 shrink-0 text-warning-strong" aria-hidden="true" />
        ดึงราคากลางไม่สำเร็จ
        <button
          type="button"
          onClick={() => nav.templates.retry(key)}
          className="min-h-9 font-medium text-primary underline-offset-2 hover:underline"
        >
          ลองใหม่
        </button>
        ·
        <button
          type="button"
          onClick={() => nav.edit(idx, 'cash')}
          className="min-h-9 font-medium text-primary underline-offset-2 hover:underline"
        >
          กรอกเอง
        </button>
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
      <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
      กำลังดึงราคากลาง…
    </span>
  );
}

interface PhoneRowProps {
  u: ReceivingUnitForm;
  idx: number;
  /** IMEI ซ้ำกับเครื่องนี้ (ลำดับ) */
  dupPartner?: number;
  nav: ReceivingTableNav;
  /** วันนี้ 'YYYY-MM-DD' — นับเดือนประกันที่เหลือ */
  today: string;
}

export function PhoneRow({ u, idx, dupPartner, nav, today }: PhoneRowProps) {
  const isDup = dupPartner !== undefined;
  const state = rowState(u, isDup);
  const active = nav.activeIdx === idx;
  const reject = u.status === 'REJECT';
  const missing = new Set(missingFields(u, isDup).map((m) => m.field));
  const started = state !== 'todo' || active;
  const editing = (f: CellField) => nav.editField?.idx === idx && nav.editField.field === f;
  const open = (f: CellField) => editing(f) || (started && missing.has(f));
  const used = isUsedUnit(u);
  const n = idx + 1;
  const set = (patch: Partial<ReceivingUnitForm>) => nav.update(idx, (x) => ({ ...x, ...patch }));
  const go = (from: CellField, next: ReceivingUnitForm = u) => nav.advance(idx, next, from);

  // ── IMEI / ซีเรียล ──
  const scanning = state === 'todo' && active;
  const imeiCell =
    open('imei') || scanning ? (
      <div>
        <input
          data-cell={cellKey(idx, 'imei')}
          value={u.imeiSerial}
          onChange={(e) => set({ imeiSerial: e.target.value })}
          onKeyDown={onEnter(() => go('imei'))}
          aria-label={`IMEI เครื่องที่ ${n}`}
          aria-invalid={isDup}
          placeholder="สแกน / พิมพ์ IMEI"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          className={cn(tableInputCls, 'font-mono')}
        />
        {isDup && (
          <p className="mt-1 flex items-center gap-1 text-xs leading-snug text-destructive">
            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
            ซ้ำกับเครื่องที่ {dupPartner + 1}
          </p>
        )}
      </div>
    ) : state === 'todo' ? (
      <button
        type="button"
        onClick={() => nav.edit(idx, 'imei')}
        className={cn(valueBtnCls, 'inline-flex items-center gap-1.5 text-muted-foreground')}
      >
        <ScanLine className="size-4" aria-hidden="true" />
        ยังไม่สแกน
      </button>
    ) : (
      <button
        type="button"
        onClick={() => nav.edit(idx, 'imei')}
        aria-label={`แก้ IMEI ${u.imeiSerial}`}
        className={valueBtnCls}
      >
        <ImeiText imei={u.imeiSerial} />
      </button>
    );

  const serialCell =
    open('serial') || scanning ? (
      <input
        data-cell={cellKey(idx, 'serial')}
        value={u.serialNumber}
        onChange={(e) => set({ serialNumber: e.target.value.toUpperCase() })}
        onKeyDown={onEnter(() => go('serial'))}
        aria-label={`ซีเรียลเครื่องที่ ${n}`}
        placeholder="ซีเรียล"
        autoComplete="off"
        spellCheck={false}
        className={cn(tableInputCls, 'font-mono')}
      />
    ) : u.serialNumber.trim() ? (
      <button
        type="button"
        onClick={() => nav.edit(idx, 'serial')}
        aria-label={`แก้ซีเรียล ${u.serialNumber}`}
        className={cn(valueBtnCls, 'font-mono')}
      >
        {u.serialNumber}
      </button>
    ) : (
      <Dash />
    );

  // ── ผลตรวจ ──
  const statusSeg = (u.status === '' && started) || (reject && active) || editing('status');
  const statusCell = statusSeg ? (
    <Segmented
      value={u.status || null}
      label={`ผลตรวจเครื่องที่ ${n}`}
      dataCell={cellKey(idx, 'status')}
      size="sm"
      options={[
        { value: 'PASS', label: 'ผ่าน' },
        { value: 'REJECT', label: 'ไม่ผ่าน', tone: 'destructive' },
      ]}
      onChange={(v) => go('status', setUnitStatus(u, v))}
    />
  ) : u.status === 'PASS' ? (
    <button
      type="button"
      onClick={() => nav.edit(idx, 'status')}
      aria-label="ผ่าน · กดเพื่อเปลี่ยน"
      className={valueBtnCls}
    >
      <PassMark />
    </button>
  ) : reject ? (
    <button
      type="button"
      onClick={() => nav.activate(idx)}
      aria-label="ไม่ผ่าน · กดเพื่อแก้"
      className="rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
    >
      <RejectPill />
    </button>
  ) : (
    <Dash />
  );

  // ── แบต % · ประกันศูนย์ (มือสองที่ผ่าน) ──
  const usedPass = used && u.status === 'PASS';
  const batteryBad = u.batteryHealth.trim() !== '' && missing.has('battery');
  const batteryCell = !usedPass ? (
    <Dash />
  ) : open('battery') ? (
    <NumberInput
      unstyled
      data-cell={cellKey(idx, 'battery')}
      value={u.batteryHealth}
      onChange={(e) => set({ batteryHealth: e.target.value })}
      onKeyDown={onEnter(() => go('battery'))}
      min={0}
      max={100}
      aria-label={`แบตเตอรี่ % เครื่องที่ ${n}`}
      aria-invalid={batteryBad}
      placeholder="เช่น 89"
      className={cn(tableInputCls, 'text-right tabular-nums')}
    />
  ) : (
    <button
      type="button"
      onClick={() => nav.edit(idx, 'battery')}
      aria-label={`แบต ${u.batteryHealth}% · กดเพื่อแก้`}
      className={cn(valueBtnCls, 'tabular-nums')}
    >
      {u.batteryHealth}%
    </button>
  );

  // ── ไทย/นอก (ทุกเครื่องที่ผ่าน — เจ้าของ 4/12 "เลือกเครื่องใครเครื่องมัน") ──
  const originMissing = missing.has('origin');
  const originErrId = `origin-err-${idx}`;
  const originCell =
    u.status !== 'PASS' ? (
      <Dash />
    ) : open('origin') ? (
      <div>
        <Segmented
          value={u.deviceOrigin || null}
          label={`เครื่องที่ ${n} เครื่องไทย หรือ เครื่องนอก`}
          dataCell={cellKey(idx, 'origin')}
          size="sm"
          stretch
          invalid={originMissing}
          describedBy={originMissing ? originErrId : undefined}
          options={[
            { value: 'THAI', label: 'ไทย' },
            { value: 'IMPORTED', label: 'นอก' },
          ]}
          onChange={(v) => go('origin', { ...u, deviceOrigin: v })}
        />
        {originMissing && (
          <p
            id={originErrId}
            className="mt-1 flex items-center gap-1 text-xs leading-snug text-destructive"
          >
            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
            ต้องเลือก
          </p>
        )}
      </div>
    ) : (
      <button
        type="button"
        onClick={() => nav.edit(idx, 'origin')}
        aria-label={`${originLabel(u.deviceOrigin)} · กดเพื่อเปลี่ยน`}
        className={valueBtnCls}
      >
        {originLabel(u.deviceOrigin)}
      </button>
    );

  const warrantyValue = u.warrantyExpired === null ? null : u.warrantyExpired ? 'EXPIRED' : 'HAS';
  const warrantySeg = (
    <Segmented
      value={warrantyValue}
      label={`ประกันศูนย์เครื่องที่ ${n}`}
      dataCell={cellKey(idx, 'warranty')}
      size="sm"
      options={[
        { value: 'HAS', label: 'ยังมี' },
        { value: 'EXPIRED', label: 'หมดแล้ว' },
      ]}
      onChange={(v) =>
        go(
          'warranty',
          v === 'HAS'
            ? { ...u, warrantyExpired: false }
            : { ...u, warrantyExpired: true, warrantyExpireDate: '' },
        )
      }
    />
  );
  const dateInput = (
    <div data-cell={cellKey(idx, 'warrantyDate')} className="mt-1.5">
      <ThaiDateInput
        value={u.warrantyExpireDate}
        onChange={(e) => go('warrantyDate', { ...u, warrantyExpireDate: e.target.value })}
        min={today}
        aria-label={`วันหมดประกันศูนย์เครื่องที่ ${n}`}
        aria-invalid={missing.has('warrantyDate')}
        placeholder="วันหมดประกัน"
      />
    </div>
  );
  let warrantyCell: ReactNode;
  if (!usedPass) warrantyCell = <Dash />;
  else if (u.warrantyExpired === null)
    warrantyCell = (
      <div>
        {warrantySeg}
        <p className="mt-1 text-xs leading-snug text-muted-foreground">
          ยังมี = ใส่วันหมดประกันต่อ
        </p>
      </div>
    );
  else if (editing('warranty') || (!u.warrantyExpired && open('warrantyDate')))
    warrantyCell = (
      <div>
        {warrantySeg}
        {!u.warrantyExpired && dateInput}
      </div>
    );
  else if (u.warrantyExpired)
    warrantyCell = (
      <button
        type="button"
        onClick={() => nav.edit(idx, 'warranty')}
        aria-label="ประกันศูนย์หมดแล้ว · กดเพื่อแก้"
        className={valueBtnCls}
      >
        หมดแล้ว
      </button>
    );
  else {
    const left = warrantyMonthsLeft(u.warrantyExpireDate, today);
    warrantyCell = (
      <button
        type="button"
        onClick={() => nav.edit(idx, 'warranty')}
        className={cn(valueBtnCls, 'text-left')}
      >
        <span className="block">ถึง {formatThaiDate(u.warrantyExpireDate)}</span>
        <span
          className={cn(
            'block text-xs',
            left === null ? 'text-warning-strong' : 'text-muted-foreground',
          )}
        >
          {left === null
            ? 'วันที่นี้ผ่านมาแล้ว'
            : left === 0
              ? 'เหลือไม่ถึงเดือน'
              : `เหลือประมาณ ${left} เดือน`}
        </span>
      </button>
    );
  }

  // ── ราคา 3 ช่อง ──
  const edited = new Set(unitEditedKeys(u));
  const priceNote = priceNoteFor(u, idx, nav);

  const priceCell = (f: PriceField) => {
    const v = u[PRICE_OF[f]];
    if (state === 'todo') return <Dash />;
    if (open(f))
      return (
        <NumberInput
          unstyled
          data-cell={cellKey(idx, f)}
          value={v}
          onChange={(e) => set({ [PRICE_OF[f]]: e.target.value })}
          onKeyDown={onEnter(() => go(f))}
          min={0}
          aria-label={`ราคา${PRICE_LABEL[f]} เครื่องที่ ${n}`}
          aria-invalid={missing.has(f)}
          placeholder={f === 'finance' ? 'ไม่บังคับ' : '0'}
          className={cn(tableInputCls, 'text-right tabular-nums')}
        />
      );
    if (Number(v) > 0) {
      const isEdited = edited.has(f);
      const tpl = u.templatePrices?.[f] ?? '';
      return (
        <button
          type="button"
          onClick={() => nav.edit(idx, f)}
          aria-label={`ราคา${PRICE_LABEL[f]} ${formatPrice(v)} บาท · กดเพื่อแก้`}
          className={cn(valueBtnCls, 'ml-auto flex flex-col items-end tabular-nums')}
        >
          <span className="inline-flex items-center gap-1">
            {isEdited && (
              <PencilLine className="size-3.5 text-muted-foreground" aria-hidden="true" />
            )}
            {formatPrice(v)}
          </span>
          {isEdited && Number(tpl) > 0 && (
            <span className="text-xs text-warning-strong">ราคากลาง {formatPrice(tpl)}</span>
          )}
        </button>
      );
    }
    if (u.status === 'PASS')
      return (
        <button
          type="button"
          onClick={() => nav.edit(idx, f)}
          aria-label={`กรอกราคา${PRICE_LABEL[f]}`}
          className={cn(valueBtnCls, 'ml-auto block text-muted-foreground')}
        >
          –
        </button>
      );
    return <Dash />;
  };

  // ── แถว ──
  const rejectSummary = (() => {
    if (active)
      return (
        <span className="text-muted-foreground">
          ไม่ผ่าน ไม่ต้องกรอก แบต % ไทย/นอก ประกันศูนย์ ราคา · เครื่องนี้ไม่เข้าคลัง
        </span>
      );
    const parts = [...failedItemLabels(u), u.rejectReason.trim()].filter(Boolean);
    if (u.failedItems.length === 0)
      return (
        <button
          type="button"
          onClick={() => nav.edit(idx, 'failed')}
          className="inline-flex items-center gap-1.5 text-warning-strong hover:underline"
        >
          <AlertCircle className="size-4" aria-hidden="true" />
          ยังไม่ได้เลือกข้อที่ไม่ผ่าน
        </button>
      );
    return (
      <span className="block truncate text-muted-foreground" title={parts.join(' · ')}>
        {parts.join(' · ')} · ไม่เข้าคลัง
      </span>
    );
  })();

  return (
    <tr
      data-row={idx}
      onFocusCapture={holdFocusedCell(nav, idx)}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest('button,input,select,textarea,a,label'))
          nav.activate(idx);
      }}
      className={cn(
        'border-b border-border transition-colors',
        active ? (reject ? 'bg-destructive/[0.04]' : 'bg-primary/[0.03]') : 'hover:bg-muted/30',
      )}
    >
      <td className={cn('py-2.5 pl-3 pr-1 align-middle', active && activeEdge(reject))}>
        <div className="flex items-center gap-1.5">
          <span className="min-w-5 text-right text-sm tabular-nums text-muted-foreground">{n}</span>
          <StateDot state={state} />
        </div>
      </td>
      <td className={cellCls}>{imeiCell}</td>
      <td className={cellCls}>{serialCell}</td>
      <td className={cellCls}>{statusCell}</td>
      {reject ? (
        <td colSpan={6} className={cn(cellCls, 'text-sm leading-snug')}>
          {rejectSummary}
        </td>
      ) : (
        <>
          <td className={cn(cellCls, 'text-right')}>{batteryCell}</td>
          <td className={cellCls}>{originCell}</td>
          <td className={cellCls}>{warrantyCell}</td>
          {priceNote ? (
            <td colSpan={3} className={cn(cellCls, 'text-right text-sm leading-snug')}>
              {priceNote}
            </td>
          ) : (
            <>
              <td className={cn(cellCls, 'text-right')}>{priceCell('cash')}</td>
              <td className={cn(cellCls, 'text-right')}>{priceCell('bc')}</td>
              <td className={cn(cellCls, 'text-right')}>{priceCell('finance')}</td>
            </>
          )}
        </>
      )}
      <td className="py-2.5 pr-2 text-right align-middle">
        <button
          type="button"
          onClick={() => nav.openDrawer(idx)}
          aria-label={`รายละเอียดเครื่องที่ ${n}`}
          className="inline-grid size-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </td>
    </tr>
  );
}

/** แถวเลือกข้อที่ไม่ผ่าน — ใต้เครื่องที่ไม่ผ่านที่กำลังเปิดอยู่ */
export function FailPickerRow({
  u,
  idx,
  nav,
}: {
  u: ReceivingUnitForm;
  idx: number;
  nav: ReceivingTableNav;
}) {
  const picked = u.failedItems.length;
  const detailId = `reject-detail-${idx}`;
  return (
    <tr className="border-b border-border bg-destructive/[0.04]">
      <td colSpan={COLUMN_COUNT} className={cn('px-3 pb-4 pt-0', activeEdge(true))}>
        <div className="ml-[52px] mr-12 border-t border-dashed border-destructive/30 pt-3">
          <p className="text-sm font-medium leading-snug">
            อะไรไม่ผ่าน<span className="text-destructive"> *</span>
            <span className="ml-3 text-[13px] font-normal text-muted-foreground">
              เลือกได้หลายข้อ · {picked > 0 ? `เลือกแล้ว ${picked} ข้อ` : 'ยังไม่ได้เลือก'}
            </span>
          </p>
          <div className="mt-3">
            <FailChips
              u={u}
              onToggle={(k) => nav.update(idx, (x) => toggleFailedItem(x, k))}
              firstChipCell={cellKey(idx, 'failed')}
            />
          </div>
          <div className="mt-2 flex items-center gap-3">
            <label
              htmlFor={detailId}
              className="w-28 shrink-0 text-[13px] leading-snug text-muted-foreground"
            >
              รายละเอียด
            </label>
            <RejectDetailInput
              id={detailId}
              u={u}
              dataCell={cellKey(idx, 'detail')}
              onChange={(v) => nav.update(idx, (x) => ({ ...x, rejectReason: v }))}
              onEnterKey={onEnter(() => nav.advance(idx, u, 'detail'))}
              className="max-w-[560px]"
            />
          </div>
        </div>
      </td>
    </tr>
  );
}
