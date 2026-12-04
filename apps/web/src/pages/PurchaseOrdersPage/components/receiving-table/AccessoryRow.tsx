// แถวอุปกรณ์เสริม — หนึ่งแถวต่อรายการสั่ง (นับจำนวน ไม่สแกนทีละชิ้น) + แถวสาเหตุที่ขาดเมื่อรับไม่ครบ
import { AlertCircle, ChevronRight, Minus, Plus } from '@/lib/icons';
import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import type { DefectReasonValue, ReceivingUnitForm } from '../../types';
import { defectReasonOptions } from '../../constants';
import { setGroupField, setGroupReceived } from '../../receiving-flow.util';
import { accessoryGroupState, accessoryMissingFields } from '../../receiving-table.util';
import {
  COLUMN_COUNT,
  cellCls,
  Dash,
  PassMark,
  RejectPill,
  StateDot,
  tableInputCls,
} from './cells';
import {
  cellKey,
  formatPrice,
  holdFocusedCell,
  onEnter,
  type ReceivingTableNav,
} from './table-context';
import { activeEdge, valueBtnCls } from './PhoneRow';

interface AccessoryRowProps {
  units: ReceivingUnitForm[];
  indices: number[];
  nav: ReceivingTableNav;
}

const stepBtnCls =
  'grid size-9 place-items-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30';

export function AccessoryRow({ units, indices, nav }: AccessoryRowProps) {
  const first = indices[0];
  const pieces = indices.map((i) => units[i]);
  const ordered = indices.length;
  const received = pieces.filter((u) => u.status === 'PASS').length;
  const short = ordered - received;
  const state = accessoryGroupState(units, indices);
  const missing = new Set(accessoryMissingFields(units, indices).map((m) => m.field));
  const active = nav.activeIdx === first;
  const editingCash = nav.editField?.idx === first && nav.editField.field === 'cash';
  // ราคา/สาเหตุ อ่านจากชิ้นที่เกี่ยว (ชิ้นที่ผ่านถือราคา · ชิ้นสุดท้ายถือสาเหตุ — ชิ้นที่ขาดอยู่ท้ายกลุ่ม)
  const priced = pieces.find((u) => u.status === 'PASS') ?? pieces[0];
  const last = pieces[pieces.length - 1];
  const reasonLabel = defectReasonOptions.find((o) => o.value === last.defectReason)?.label;
  const setReceived = (n: number) => nav.updateUnits((all) => setGroupReceived(all, indices, n));
  const setGroup = <K extends keyof ReceivingUnitForm>(field: K, value: ReceivingUnitForm[K]) =>
    nav.updateUnits((all) => setGroupField(all, indices, field, value));

  const countCell = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {active && (
        <div
          data-cell={cellKey(first, 'count')}
          role="group"
          aria-label="จำนวนที่รับได้"
          className="inline-flex items-stretch overflow-hidden rounded-lg border border-border bg-card"
        >
          <button
            type="button"
            aria-label="ลดจำนวนที่รับได้"
            disabled={received <= 0}
            onClick={() => setReceived(received - 1)}
            className={stepBtnCls}
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span className="grid w-10 place-items-center border-x border-border text-sm font-semibold tabular-nums">
            {received}
          </span>
          <button
            type="button"
            aria-label="เพิ่มจำนวนที่รับได้"
            disabled={received >= ordered}
            onClick={() => setReceived(received + 1)}
            className={stepBtnCls}
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
      <span className="text-sm leading-snug">
        รับจริง <span className="font-semibold tabular-nums">{received}</span>{' '}
        <span className="text-muted-foreground">จากที่สั่ง {ordered}</span>
        {short > 0 && (
          <span className="text-warning-strong">
            {' '}
            · ขาด {short}
            {reasonLabel ? ` (${reasonLabel})` : ''}
          </span>
        )}
      </span>
    </div>
  );

  const statusCell =
    received === ordered ? (
      <PassMark />
    ) : received === 0 ? (
      <RejectPill />
    ) : (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-warning-strong">
        <AlertCircle className="size-4" aria-hidden="true" />
        ขาด {short} ชิ้น
      </span>
    );

  const cashCell =
    received === 0 ? (
      <Dash />
    ) : active || editingCash || missing.has('cash') ? (
      <NumberInput
        unstyled
        data-cell={cellKey(first, 'cash')}
        value={priced.sellingPrice}
        onChange={(e) => setGroup('sellingPrice', e.target.value)}
        onKeyDown={onEnter(() => nav.stopEdit())}
        min={0}
        aria-label="ราคาเงินสดต่อชิ้น"
        aria-invalid={missing.has('cash')}
        placeholder="เช่น 590"
        className={cn(tableInputCls, 'text-right tabular-nums')}
      />
    ) : (
      <button
        type="button"
        onClick={() => nav.edit(first, 'cash')}
        aria-label={`ราคาเงินสด ${formatPrice(priced.sellingPrice)} บาท · กดเพื่อแก้`}
        className={cn(valueBtnCls, 'ml-auto block tabular-nums')}
      >
        {formatPrice(priced.sellingPrice)}
      </button>
    );

  const showReason = short > 0 && (active || missing.has('reason'));
  const reasonId = `acc-reason-${first}`;
  const detailId = `acc-detail-${first}`;

  return (
    <>
      <tr
        data-row={first}
        onFocusCapture={holdFocusedCell(nav, first)}
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest('button,input,select,textarea,a,label'))
            nav.activate(first);
        }}
        className={cn(
          'border-b border-border transition-colors',
          active ? 'bg-primary/[0.03]' : 'hover:bg-muted/30',
        )}
      >
        <td className={cn('py-2.5 pl-3 pr-1 align-middle', active && activeEdge(false))}>
          <div className="flex items-center gap-1.5">
            <span className="min-w-5" aria-hidden="true" />
            <StateDot state={state} />
          </div>
        </td>
        <td colSpan={2} className={cellCls}>
          {countCell}
        </td>
        <td className={cellCls}>{statusCell}</td>
        <td className={cn(cellCls, 'text-right')}>
          <Dash />
        </td>
        {/* ไทย/นอก — อุปกรณ์เสริมไม่ต้องเลือก */}
        <td className={cellCls}>
          <Dash />
        </td>
        <td className={cellCls}>
          <Dash />
        </td>
        <td className={cn(cellCls, 'text-right')}>{cashCell}</td>
        <td className={cn(cellCls, 'text-right')}>
          <Dash />
        </td>
        <td className={cn(cellCls, 'text-right')}>
          <Dash />
        </td>
        <td className="py-2.5 pr-2 text-right align-middle">
          <button
            type="button"
            onClick={() => nav.activate(first)}
            aria-label="แก้จำนวนที่รับได้"
            className="inline-grid size-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </td>
      </tr>
      {showReason && (
        <tr className="border-b border-border bg-warning/[0.05]">
          <td colSpan={COLUMN_COUNT} className="px-3 pb-3 pt-0">
            <div className="ml-[52px] mr-12 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-dashed border-warning/40 pt-3">
              <label htmlFor={reasonId} className="text-sm font-medium leading-snug">
                สาเหตุที่ขาด<span className="text-destructive"> *</span>
              </label>
              <div data-cell={cellKey(first, 'reason')} className="w-56">
                <NativeSelect
                  wrapperClassName="w-full max-w-full"
                  id={reasonId}
                  value={last.defectReason}
                  onChange={(e) =>
                    setGroup('defectReason', e.target.value as DefectReasonValue | '')
                  }
                  aria-invalid={missing.has('reason')}
                  className="aria-[invalid=true]:border-destructive"
                >
                  <option value="">เลือกสาเหตุ…</option>
                  {defectReasonOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <label htmlFor={detailId} className="text-[13px] leading-snug text-muted-foreground">
                รายละเอียด
              </label>
              <input
                id={detailId}
                value={last.rejectReason}
                onChange={(e) => setGroup('rejectReason', e.target.value)}
                placeholder="ไม่บังคับ เช่น ผู้ขายส่งตามมาอาทิตย์หน้า"
                autoComplete="off"
                className={cn(tableInputCls, 'max-w-[420px] flex-1')}
              />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
