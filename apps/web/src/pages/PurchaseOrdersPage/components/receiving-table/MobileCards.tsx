// ตรวจรับบนมือถือ — การ์ดละเครื่อง (แบบ ก ที่เจ้าของเลือก 3/12) แทนตารางเมื่อจอแคบ
// ใช้ nav ชุดเดียวกับตาราง (เครื่องที่เปิด = การ์ดที่กาง · ช่องที่กำลังแก้ · Enter ไปช่องถัดไป · แผงรายละเอียด)
// การ์ดต้องคง `data-row` / `data-cell` ไว้ — ตารางใช้หาช่องที่จะโฟกัส
import type { ReactNode } from 'react';
import { colorDisplayName } from '@installment/shared';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Info,
  Minus,
  PencilLine,
  Plus,
  ScanLine,
  SlidersHorizontal,
  Tag,
  X,
} from '@/lib/icons';
import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
import ThaiDateInput from '@/components/ui/ThaiDateInput';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatThaiDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import type { DefectReasonValue, ReceivingUnitForm } from '../../types';
import { defectReasonOptions } from '../../constants';
import {
  failedItemLabels,
  hasDeviceOrigin,
  isUsedUnit,
  originLabel,
  setGroupField,
  setGroupReceived,
  setUnitStatus,
  toggleFailedItem,
} from '../../receiving-flow.util';
import {
  accessoryGroupState,
  accessoryMissingFields,
  missingFields,
  rowState,
  warrantyMonthsLeft,
  type CellField,
  type ReceivingGroup,
  type RowState,
} from '../../receiving-table.util';
import { unitEditedKeys } from '../../receiving-price.util';
import { ImeiText, Segmented, StateDot } from './cells';
import { FailChips, needsRejectDetail, RejectDetailInput } from './FailChips';
import { GroupSettings, KIND_PILL, keepOpenForNestedPopper } from './GroupHeaderRow';
import { PRICE_LABEL, PRICE_OF, priceNoteFor, type PriceField } from './PhoneRow';
import {
  cellKey,
  formatCost,
  formatPrice,
  holdFocusedCell,
  onEnter,
  type ReceivingTableNav,
} from './table-context';

/**
 * ช่องกรอกบนมือถือ — สูง 48 ตัวอักษร 16px (iOS ไม่ซูมเมื่อแตะ)
 * scroll-mb/mt: เผื่อที่ให้แถบปุ่มล่าง/หัวที่ติดจอ ตอนเบราว์เซอร์ต้องเลื่อนช่องเข้าจอ (เช่นแป้นพิมพ์ iOS เด้ง)
 * — ช่องที่ยังอยู่ในจอแต่ถูกแถบล่างบัง เบราว์เซอร์ไม่เลื่อนให้ (Chrome ตรวจ 3/12) ⇒ ตัวย้ายโฟกัสของตาราง
 * เลื่อนเองด้วย `clearStickyBottom` (แถบที่ติด `data-sticky-bottom`)
 */
const mInputCls =
  'h-12 w-full min-w-0 scroll-mb-48 scroll-mt-24 rounded-[10px] border border-input bg-card px-3 text-base leading-snug outline-hidden transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/30 aria-[invalid=true]:border-destructive';

const PRICE_FIELDS: PriceField[] = ['cash', 'bc', 'finance'];
const PRICE_CELLS: ReadonlySet<CellField> = new Set<CellField>(PRICE_FIELDS);

/** แตะที่ตัวการ์ด (ไม่ใช่ปุ่ม/ช่องกรอก) = กางการ์ด */
const isControl = (t: EventTarget) =>
  !!(t as HTMLElement).closest('button,input,select,textarea,a,label');

// ───────────────────────────── ชิ้นเล็ก ─────────────────────────────

const PILL: Record<RowState, { cls: string; label: string; icon?: typeof Check }> = {
  done: { cls: 'bg-primary/10 text-primary', label: 'ผ่าน', icon: Check },
  reject: { cls: 'bg-destructive/10 text-destructive', label: 'ไม่ผ่าน', icon: X },
  issue: { cls: 'bg-warning/15 text-warning-strong', label: 'ยังไม่ครบ' },
  todo: { cls: 'bg-muted text-muted-foreground', label: 'ยังไม่สแกน' },
};

function StatePill({ state }: { state: RowState }) {
  const p = PILL[state];
  const Icon = p.icon;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-medium leading-snug',
        p.cls,
      )}
    >
      {Icon && <Icon className="size-3.5" aria-hidden="true" />}
      {p.label}
    </span>
  );
}

/** หัวการ์ด — วงสถานะ · "เครื่องที่ N" · ป้ายผล · ลูกศร (กาง/ย่อ) */
function CardHead({
  n,
  state,
  expanded,
  onToggle,
}: {
  n: number;
  state: RowState;
  expanded: boolean;
  onToggle?: () => void;
}) {
  const inner = (
    <>
      {/* ป้ายท้ายหัวบอกสถานะเป็นคำอยู่แล้ว — วงสถานะไม่ต้องอ่านซ้ำ */}
      <span aria-hidden="true">
        <StateDot state={state} size="lg" />
      </span>
      <span className="text-[15px] font-semibold leading-snug">เครื่องที่ {n}</span>
      <span className="flex-1" />
      <StatePill state={state} />
      {onToggle &&
        (expanded ? (
          <span className="inline-flex items-center gap-0.5 text-[13px] font-medium text-primary">
            ย่อ
            <ChevronUp className="size-4" aria-hidden="true" />
          </span>
        ) : (
          <ChevronDown className="size-[18px] text-muted-foreground" aria-hidden="true" />
        ))}
    </>
  );
  const cls = 'flex min-h-12 w-full items-center gap-2.5 text-left';
  if (!onToggle) return <div className={cls}>{inner}</div>;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className={cn(
        cls,
        'rounded-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30',
      )}
    >
      {inner}
    </button>
  );
}

/** หัวช่องกรอก — ชื่อ (+ * บังคับ) ซ้าย · คำอธิบายสั้นขวา */
function FieldLabel({
  children,
  htmlFor,
  required,
  note,
}: {
  children: ReactNode;
  htmlFor?: string;
  required?: boolean;
  note?: ReactNode;
}) {
  const Tag = htmlFor ? 'label' : 'p';
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <Tag {...(htmlFor ? { htmlFor } : {})} className="text-sm font-medium leading-snug">
        {children}
        {required && (
          <span className="text-destructive" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </Tag>
      {note && (
        <span className="text-right text-xs leading-snug text-muted-foreground">{note}</span>
      )}
    </div>
  );
}

function SerialLine({ sn }: { sn: string }) {
  return (
    <div className="mt-0.5 flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="rounded bg-muted px-1 py-px text-[10px] font-bold leading-snug text-muted-foreground"
      >
        S/N
      </span>
      <span className="font-mono text-sm break-all">
        <span className="sr-only">ซีเรียล </span>
        {sn}
      </span>
    </div>
  );
}

/** ค่าหนึ่งช่องในการ์ดที่ย่อ (ชื่อจางบน · ค่าเข้มล่าง) */
function Fact({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs leading-snug text-muted-foreground">{label}</p>
      <div className="text-[15px] font-semibold leading-snug tabular-nums">{children}</div>
      {sub}
    </div>
  );
}

function warrantyLeftText(date: string, today: string) {
  const left = warrantyMonthsLeft(date, today);
  return {
    text:
      left === null
        ? 'วันที่นี้ผ่านมาแล้ว'
        : left === 0
          ? 'เหลือไม่ถึงเดือน'
          : `เหลือประมาณ ${left} เดือน`,
    late: left === null,
  };
}

// ───────────────────────────── การ์ดมือถือ ─────────────────────────────

interface PhoneCardProps {
  u: ReceivingUnitForm;
  idx: number;
  dupPartner?: number;
  nav: ReceivingTableNav;
  today: string;
}

function PhoneCard({ u, idx, dupPartner, nav, today }: PhoneCardProps) {
  const isDup = dupPartner !== undefined;
  const state = rowState(u, isDup);
  const expanded = nav.activeIdx === idx;
  const reject = u.status === 'REJECT';
  const n = idx + 1;

  return (
    <div
      data-row={idx}
      onFocusCapture={holdFocusedCell(nav, idx)}
      onClick={(e) => {
        if (!expanded && !isControl(e.target)) nav.activate(idx);
      }}
      className={cn(
        'rounded-xl border bg-card px-3.5 pt-1 transition-shadow',
        expanded ? 'pb-3.5' : 'pb-3',
        expanded
          ? reject
            ? 'border-destructive/45 ring-[3px] ring-destructive/[0.08]'
            : 'border-primary/50 ring-[3px] ring-primary/10'
          : isDup
            ? 'border-destructive/45'
            : 'border-border',
      )}
    >
      {expanded ? (
        <>
          <CardHead n={n} state={state} expanded onToggle={nav.collapse} />
          <ExpandedBody u={u} idx={idx} dupPartner={dupPartner} nav={nav} today={today} />
        </>
      ) : state === 'todo' ? (
        <>
          <CardHead n={n} state={state} expanded={false} />
          <button
            type="button"
            onClick={() => nav.activate(idx)}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-dashed border-primary/45 bg-primary/[0.04] text-[15px] font-semibold leading-snug text-primary outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <ScanLine className="size-5" aria-hidden="true" />
            แตะเพื่อสแกน IMEI
            <span className="sr-only"> เครื่องที่ {n}</span>
          </button>
        </>
      ) : (
        <>
          <CardHead n={n} state={state} expanded={false} onToggle={() => nav.activate(idx)} />
          <CollapsedBody u={u} idx={idx} dupPartner={dupPartner} nav={nav} today={today} />
        </>
      )}
    </div>
  );
}

/** การ์ดที่ย่อ — IMEI · S/N แล้วแต่สถานะ: ข้อที่ไม่ผ่าน / ยังขาดอะไร / แบต ประกัน ราคา */
function CollapsedBody({ u, idx, dupPartner, nav, today }: PhoneCardProps) {
  const isDup = dupPartner !== undefined;
  const used = isUsedUnit(u);
  const priceNote = priceNoteFor(u, idx, nav, 'start');
  const missing = missingFields(u, isDup).filter(
    (m) => !(isDup && m.field === 'imei') && !(priceNote && PRICE_CELLS.has(m.field)),
  );
  const missingSet = new Set(missingFields(u, isDup).map((m) => m.field));
  const edited = new Set(unitEditedKeys(u));

  const ident = (
    <div>
      {u.imeiSerial.trim() ? (
        <ImeiText
          imei={u.imeiSerial}
          className={cn('text-[15px]', isDup && '[&_*]:text-destructive text-destructive')}
        />
      ) : (
        <span className="text-sm text-muted-foreground">ยังไม่มี IMEI</span>
      )}
      {isDup && (
        <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-medium leading-snug text-destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          ซ้ำกับเครื่องที่ {dupPartner + 1} สแกนใหม่
        </p>
      )}
      {u.serialNumber.trim() && <SerialLine sn={u.serialNumber} />}
    </div>
  );

  if (u.status === 'REJECT') {
    const labels = failedItemLabels(u);
    return (
      <div className="flex flex-col gap-2.5">
        {ident}
        {labels.length === 0 ? (
          <button
            type="button"
            onClick={() => nav.edit(idx, 'failed')}
            className="inline-flex min-h-9 items-center gap-1.5 self-start text-sm font-medium leading-snug text-warning-strong"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            ยังไม่ได้เลือกข้อที่ไม่ผ่าน
          </button>
        ) : (
          <div>
            <p className="text-sm font-semibold leading-snug">{labels.join(' · ')}</p>
            <p className="text-[13px] leading-snug text-muted-foreground">
              {[u.rejectReason.trim(), 'ไม่เข้าคลัง'].filter(Boolean).join(' · ')}
            </p>
          </div>
        )}
      </div>
    );
  }

  const showUsedFacts =
    used && u.status === 'PASS' && u.warrantyExpired !== null && !missingSet.has('battery');
  const showPrices = u.status === 'PASS' && !priceNote;

  return (
    <div className="flex flex-col gap-2.5">
      {ident}
      {missing.length > 0 && (
        <p className="flex items-start gap-1.5 text-sm font-medium leading-snug text-warning-strong">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ยังขาด {missing.map((m) => m.label).join(' · ')}
        </p>
      )}
      {priceNote && <div className="text-[13px] leading-snug">{priceNote}</div>}
      {u.status === 'PASS' && hasDeviceOrigin(u) && (
        <p className="text-[13px] font-semibold leading-snug">{originLabel(u.deviceOrigin)}</p>
      )}
      {showUsedFacts && (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-3">
          <Fact label="แบต">{u.batteryHealth}%</Fact>
          {u.warrantyExpired ? (
            <Fact label="ประกันศูนย์">
              <span className="font-medium text-muted-foreground">หมดแล้ว</span>
            </Fact>
          ) : u.warrantyExpireDate ? (
            <Fact
              label="ประกันศูนย์"
              sub={(() => {
                const w = warrantyLeftText(u.warrantyExpireDate, today);
                return (
                  <p
                    className={cn(
                      'text-xs leading-snug',
                      w.late ? 'text-warning-strong' : 'text-muted-foreground',
                    )}
                  >
                    {w.text}
                  </p>
                );
              })()}
            >
              ถึง {formatThaiDate(u.warrantyExpireDate)}
            </Fact>
          ) : (
            <Fact label="ประกันศูนย์">ยังมี</Fact>
          )}
        </div>
      )}
      {showPrices && (
        <div className="grid grid-cols-3 gap-2">
          {PRICE_FIELDS.map((f) => {
            const v = u[PRICE_OF[f]];
            const isEdited = edited.has(f);
            const tpl = u.templatePrices?.[f] ?? '';
            return (
              <Fact
                key={f}
                label={PRICE_LABEL[f]}
                sub={
                  isEdited && Number(tpl) > 0 ? (
                    <p className="text-xs leading-snug text-warning-strong">
                      ราคากลาง {formatPrice(tpl)}
                    </p>
                  ) : undefined
                }
              >
                {Number(v) > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    {isEdited && (
                      <PencilLine className="size-3.5 text-warning-strong" aria-label="แก้เอง" />
                    )}
                    {formatPrice(v)}
                  </span>
                ) : (
                  <span className="font-normal text-muted-foreground" aria-label="ไม่มี">
                    –
                  </span>
                )}
              </Fact>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** การ์ดที่กาง — กรอกได้ทุกช่องของเครื่องนี้ */
function ExpandedBody({ u, idx, dupPartner, nav, today }: PhoneCardProps) {
  const isDup = dupPartner !== undefined;
  const state = rowState(u, isDup);
  const reject = u.status === 'REJECT';
  const used = isUsedUnit(u);
  const n = idx + 1;
  const missing = new Set(missingFields(u, isDup).map((m) => m.field));
  const editing = (f: CellField) => nav.editField?.idx === idx && nav.editField.field === f;
  const set = (patch: Partial<ReceivingUnitForm>) => nav.update(idx, (x) => ({ ...x, ...patch }));
  const go = (from: CellField, next: ReceivingUnitForm = u) => nav.advance(idx, next, from);
  const id = (f: string) => `m-${f}-${idx}`;

  // ── IMEI / ซีเรียล — ช่องกรอกเมื่อยังไม่ครบ/ซ้ำ/กำลังแก้ · ครบแล้วเป็นกล่องอ่าน + ปุ่ม "แก้" ──
  const identOpen =
    state === 'todo' ||
    missing.has('imei') ||
    missing.has('serial') ||
    isDup ||
    editing('imei') ||
    editing('serial');
  const ident = identOpen ? (
    <>
      <div>
        <FieldLabel htmlFor={id('imei')} required note="สแกน หรือ พิมพ์ 15 หลัก">
          IMEI
        </FieldLabel>
        <div className="relative">
          <ScanLine
            className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id={id('imei')}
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
            className={cn(mInputCls, 'pl-[42px] font-mono')}
          />
        </div>
        {isDup && (
          <p className="mt-1 flex items-center gap-1.5 text-[13px] leading-snug text-destructive">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            ซ้ำกับเครื่องที่ {dupPartner + 1} สแกนใหม่
          </p>
        )}
      </div>
      <div>
        <FieldLabel htmlFor={id('serial')} required note="แยกช่องจาก IMEI">
          ซีเรียล
        </FieldLabel>
        <input
          id={id('serial')}
          data-cell={cellKey(idx, 'serial')}
          value={u.serialNumber}
          onChange={(e) => set({ serialNumber: e.target.value.toUpperCase() })}
          onKeyDown={onEnter(() => go('serial'))}
          aria-label={`ซีเรียลเครื่องที่ ${n}`}
          placeholder="ซีเรียล"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className={cn(mInputCls, 'font-mono')}
        />
      </div>
    </>
  ) : (
    <div className="flex items-start justify-between gap-3 rounded-[10px] bg-muted/50 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-xs leading-snug text-muted-foreground">IMEI · ซีเรียล</p>
        <ImeiText imei={u.imeiSerial} className="text-[15px]" />
        <SerialLine sn={u.serialNumber} />
      </div>
      <button
        type="button"
        onClick={() => nav.edit(idx, 'imei')}
        aria-label={`แก้ IMEI และซีเรียลเครื่องที่ ${n}`}
        className="-mr-1 inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] font-medium text-primary outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <PencilLine className="size-4" aria-hidden="true" />
        แก้
      </button>
    </div>
  );

  // ── ผลตรวจ ──
  const result = (
    <div>
      <FieldLabel required>ผลตรวจ</FieldLabel>
      <Segmented
        value={u.status || null}
        label={`ผลตรวจเครื่องที่ ${n}`}
        dataCell={cellKey(idx, 'status')}
        size="lg"
        options={[
          {
            value: 'PASS',
            label: (
              <>
                <Check className="size-4" aria-hidden="true" />
                ผ่าน
              </>
            ),
            tone: 'success',
          },
          {
            value: 'REJECT',
            label: (
              <>
                <X className="size-4" aria-hidden="true" />
                ไม่ผ่าน
              </>
            ),
            tone: 'destructive',
          },
        ]}
        onChange={(v) => go('status', setUnitStatus(u, v))}
      />
      {!reject && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0 text-info" aria-hidden="true" />
          สแกน IMEI กับซีเรียลครบ = ผ่านให้เอง ไม่ต้องติ๊กอะไร · ไม่ผ่านค่อยกดเปลี่ยน
        </p>
      )}
    </div>
  );

  // ── มือสองที่ผ่าน: แบต % · ประกันศูนย์ — ไทย/นอก ทุกเครื่องที่ผ่าน (เจ้าของ 4/12) อยู่ระหว่างสองช่องนี้ ──
  const usedPass = used && u.status === 'PASS';
  const originMissing = missing.has('origin');
  const originField = u.status === 'PASS' && (
    <div>
      <FieldLabel required>เครื่องไทย / เครื่องนอก</FieldLabel>
      <Segmented
        value={u.deviceOrigin || null}
        label={`เครื่องที่ ${n} เครื่องไทย หรือ เครื่องนอก`}
        dataCell={cellKey(idx, 'origin')}
        size="lg"
        invalid={originMissing}
        describedBy={originMissing ? id('origin-err') : undefined}
        options={[
          { value: 'THAI', label: 'เครื่องไทย' },
          { value: 'IMPORTED', label: 'เครื่องนอก' },
        ]}
        onChange={(v) => go('origin', { ...u, deviceOrigin: v })}
      />
      {originMissing && (
        <p
          id={id('origin-err')}
          className="mt-1.5 flex items-center gap-1.5 text-[13px] leading-snug text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          ต้องเลือกก่อนบันทึก
        </p>
      )}
    </div>
  );
  const batteryField = usedPass && (
    <>
      <div>
        <FieldLabel htmlFor={id('battery')} required note="ดูที่ การตั้งค่า › แบตเตอรี่">
          แบตเตอรี่ %
        </FieldLabel>
        <div className="relative w-[120px]">
          <NumberInput
            unstyled
            id={id('battery')}
            data-cell={cellKey(idx, 'battery')}
            value={u.batteryHealth}
            onChange={(e) => set({ batteryHealth: e.target.value })}
            onKeyDown={onEnter(() => go('battery'))}
            min={0}
            max={100}
            aria-label={`แบตเตอรี่ % เครื่องที่ ${n}`}
            aria-invalid={u.batteryHealth.trim() !== '' && missing.has('battery')}
            placeholder="เช่น 89"
            className={cn(mInputCls, 'pr-8 text-right tabular-nums')}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-base text-muted-foreground"
          >
            %
          </span>
        </div>
      </div>
    </>
  );
  const warrantyField = usedPass && (
    <>
      <div>
        <FieldLabel
          required
          note={u.warrantyExpired === null ? 'ยังมี = ใส่วันหมดประกันต่อ' : undefined}
        >
          ประกันศูนย์
        </FieldLabel>
        <Segmented
          value={u.warrantyExpired === null ? null : u.warrantyExpired ? 'EXPIRED' : 'HAS'}
          label={`ประกันศูนย์เครื่องที่ ${n}`}
          dataCell={cellKey(idx, 'warranty')}
          size="lg"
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
        {u.warrantyExpired === false && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <div data-cell={cellKey(idx, 'warrantyDate')} className="w-[168px] scroll-mb-48">
              <ThaiDateInput
                value={u.warrantyExpireDate}
                onChange={(e) => go('warrantyDate', { ...u, warrantyExpireDate: e.target.value })}
                min={today}
                aria-label={`วันหมดประกันศูนย์เครื่องที่ ${n}`}
                aria-invalid={missing.has('warrantyDate')}
                placeholder="วันหมดประกัน"
                className="h-12 rounded-[10px] text-base"
              />
            </div>
            {u.warrantyExpireDate &&
              (() => {
                const w = warrantyLeftText(u.warrantyExpireDate, today);
                return (
                  <span
                    className={cn(
                      'text-[13px] leading-snug',
                      w.late ? 'text-warning-strong' : 'text-muted-foreground',
                    )}
                  >
                    {w.text}
                  </span>
                );
              })()}
          </div>
        )}
      </div>
    </>
  );

  // ── ราคา 3 ช่อง (เครื่องที่ผ่าน) ──
  const priceNote = priceNoteFor(u, idx, nav, 'start');
  const edited = new Set(unitEditedKeys(u));
  const tplTag = u.templatePrices
    ? !used
      ? 'ราคากลาง · มือ 1'
      : u.warrantyExpired
        ? 'ราคากลาง · หมดประกันศูนย์'
        : 'ราคากลาง · มีประกันศูนย์'
    : null;
  const prices = u.status === 'PASS' && (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[15px] font-semibold leading-snug">ราคาขาย</p>
        {tplTag && !priceNote && (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium leading-snug text-primary">
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            {tplTag}
          </span>
        )}
      </div>
      {priceNote ? (
        <div className="py-1.5 text-sm leading-snug">{priceNote}</div>
      ) : (
        <div className="divide-y divide-border/60">
          {PRICE_FIELDS.map((f) => {
            const isEdited = edited.has(f);
            const tpl = u.templatePrices?.[f] ?? '';
            return (
              <div key={f} className="flex items-center justify-between gap-3 py-2">
                <label htmlFor={id(f)} className="min-w-0 text-sm font-medium leading-snug">
                  {PRICE_LABEL[f]}
                  {f === 'finance' ? (
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      ไม่บังคับ
                    </span>
                  ) : (
                    <span className="text-destructive" aria-hidden="true">
                      {' '}
                      *
                    </span>
                  )}
                </label>
                <div className="flex shrink-0 flex-col items-end">
                  <NumberInput
                    unstyled
                    id={id(f)}
                    data-cell={cellKey(idx, f)}
                    value={u[PRICE_OF[f]]}
                    onChange={(e) => set({ [PRICE_OF[f]]: e.target.value })}
                    onKeyDown={onEnter(() => go(f))}
                    min={0}
                    aria-label={`ราคา${PRICE_LABEL[f]} เครื่องที่ ${n}`}
                    aria-invalid={missing.has(f)}
                    placeholder={f === 'finance' ? 'ไม่บังคับ' : '0'}
                    className={cn(mInputCls, 'h-11 w-32 text-right tabular-nums')}
                  />
                  {isEdited && Number(tpl) > 0 && (
                    <span className="mt-1 inline-flex items-center gap-1 text-xs leading-snug text-warning-strong">
                      <PencilLine className="size-3.5" aria-hidden="true" />
                      ราคากลาง {formatPrice(tpl)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // ── ไม่ผ่าน: ข้อที่ไม่ผ่าน + รายละเอียด ──
  const picked = u.failedItems.length;
  const detailRequired = needsRejectDetail(u);
  const rejectFields = reject && (
    <>
      <div>
        <FieldLabel
          required
          note={`เลือกได้หลายข้อ · ${picked > 0 ? `เลือกแล้ว ${picked}` : 'ยังไม่ได้เลือก'}`}
        >
          อะไรไม่ผ่าน
        </FieldLabel>
        <FailChips
          stacked
          u={u}
          onToggle={(k) => nav.update(idx, (x) => toggleFailedItem(x, k))}
          firstChipCell={cellKey(idx, 'failed')}
        />
      </div>
      <div>
        <FieldLabel
          htmlFor={`reject-detail-${idx}`}
          required={detailRequired}
          note={detailRequired ? undefined : 'ไม่บังคับ'}
        >
          รายละเอียด
        </FieldLabel>
        <RejectDetailInput
          id={`reject-detail-${idx}`}
          u={u}
          dataCell={cellKey(idx, 'detail')}
          onChange={(v) => nav.update(idx, (x) => ({ ...x, rejectReason: v }))}
          onEnterKey={onEnter(() => nav.advance(idx, u, 'detail'))}
          className="h-12 scroll-mb-48 rounded-[10px] text-base"
        />
      </div>
      <p className="flex items-start gap-2 rounded-[10px] border border-destructive/20 bg-destructive/[0.05] px-3 py-2.5 text-[13px] leading-snug text-destructive">
        <Info className="mt-px size-4 shrink-0" aria-hidden="true" />
        ไม่ผ่าน = ไม่เข้าคลัง ไม่ต้องกรอก แบต % · ไทย/นอก · ประกันศูนย์ · ราคา
      </p>
    </>
  );

  return (
    <div className="mt-1.5 flex flex-col gap-4">
      {ident}
      {state !== 'todo' && result}
      {batteryField}
      {originField}
      {warrantyField}
      {prices}
      {rejectFields}
      {!reject && state !== 'todo' && (
        <button
          type="button"
          onClick={() => nav.openDrawer(idx)}
          className="flex min-h-12 w-full items-center gap-2.5 rounded-[10px] border border-border bg-muted/40 px-3 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <span className="shrink-0 text-sm font-medium leading-snug">รายละเอียดเพิ่ม</span>
          <span className="min-w-0 flex-1 truncate text-[13px] leading-snug text-muted-foreground">
            {originLabel(u.deviceOrigin)} · {u.hasBox ? 'มีกล่อง' : 'ไม่มีกล่อง'}
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// ───────────────────────────── อุปกรณ์เสริม ─────────────────────────────

const stepBtnCls =
  'grid size-11 place-items-center border border-input bg-card text-foreground transition-colors hover:bg-accent disabled:opacity-40 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30';

function AccessoryCard({
  units,
  indices,
  nav,
}: {
  units: ReceivingUnitForm[];
  indices: number[];
  nav: ReceivingTableNav;
}) {
  const first = indices[0];
  const pieces = indices.map((i) => units[i]);
  const ordered = indices.length;
  const received = pieces.filter((u) => u.status === 'PASS').length;
  const short = ordered - received;
  const state = accessoryGroupState(units, indices);
  const missing = new Set(accessoryMissingFields(units, indices).map((m) => m.field));
  const priced = pieces.find((u) => u.status === 'PASS') ?? pieces[0];
  const last = pieces[pieces.length - 1];
  const setReceived = (n: number) => nav.updateUnits((all) => setGroupReceived(all, indices, n));
  const setGroup = <K extends keyof ReceivingUnitForm>(field: K, value: ReceivingUnitForm[K]) =>
    nav.updateUnits((all) => setGroupField(all, indices, field, value));
  const reasonId = `m-acc-reason-${first}`;
  const detailId = `m-acc-detail-${first}`;

  return (
    <div
      data-row={first}
      onFocusCapture={holdFocusedCell(nav, first)}
      className={cn(
        'rounded-xl border bg-card px-3.5 py-3',
        state === 'issue' ? 'border-warning/50' : 'border-border',
      )}
    >
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          {/* "จากที่สั่ง N" อยู่บรรทัดหัวข้อ — วางข้างปุ่มเพิ่ม/ลดแล้วชนช่องราคาบนจอ 390px */}
          <p className="mb-1.5 text-sm font-medium leading-snug">
            รับจริง{' '}
            <span className="text-[13px] font-normal whitespace-nowrap text-muted-foreground">
              · จากที่สั่ง {ordered}
            </span>
          </p>
          <div className="flex items-center">
            <div
              data-cell={cellKey(first, 'count')}
              role="group"
              aria-label="จำนวนที่รับได้"
              className="flex items-center"
            >
              <button
                type="button"
                aria-label="ลดจำนวนที่รับได้"
                disabled={received <= 0}
                onClick={() => setReceived(received - 1)}
                className={cn(stepBtnCls, 'rounded-l-[10px]')}
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <span
                aria-live="polite"
                className="grid h-11 w-[52px] place-items-center border-y border-input bg-card text-base font-semibold tabular-nums"
              >
                {received}
              </span>
              <button
                type="button"
                aria-label="เพิ่มจำนวนที่รับได้"
                disabled={received >= ordered}
                onClick={() => setReceived(received + 1)}
                className={cn(stepBtnCls, 'rounded-r-[10px]')}
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
        {received > 0 && (
          <div className="shrink-0">
            <label
              htmlFor={`m-acc-cash-${first}`}
              className="mb-1.5 block text-right text-sm font-medium leading-snug"
            >
              ราคา
              <span className="text-destructive" aria-hidden="true">
                {' '}
                *
              </span>
            </label>
            <NumberInput
              unstyled
              id={`m-acc-cash-${first}`}
              data-cell={cellKey(first, 'cash')}
              value={priced.sellingPrice}
              onChange={(e) => setGroup('sellingPrice', e.target.value)}
              onKeyDown={onEnter(() => nav.stopEdit())}
              min={0}
              aria-label="ราคาเงินสดต่อชิ้น"
              aria-invalid={missing.has('cash')}
              placeholder="เช่น 590"
              className={cn(mInputCls, 'h-11 w-[120px] text-right tabular-nums')}
            />
          </div>
        )}
      </div>
      <p className="mt-2 text-xs leading-snug text-muted-foreground">
        รับเป็นจำนวน ไม่ต้องสแกนทีละชิ้น
      </p>
      {short > 0 && (
        <div className="mt-3 flex flex-col gap-3 border-t border-dashed border-warning/40 pt-3">
          <p className="flex items-center gap-1.5 text-sm font-medium leading-snug text-warning-strong">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            ขาด {short} ชิ้น
          </p>
          <div>
            <FieldLabel htmlFor={reasonId} required>
              สาเหตุที่ขาด
            </FieldLabel>
            <div data-cell={cellKey(first, 'reason')}>
              <NativeSelect
                wrapperClassName="w-full max-w-full"
                id={reasonId}
                value={last.defectReason}
                onChange={(e) => setGroup('defectReason', e.target.value as DefectReasonValue | '')}
                aria-invalid={missing.has('reason')}
                className="h-12 scroll-mb-48 text-base aria-[invalid=true]:border-destructive"
              >
                <option value="">เลือกสาเหตุ…</option>
                {defectReasonOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor={detailId} note="ไม่บังคับ">
              รายละเอียด
            </FieldLabel>
            <input
              id={detailId}
              value={last.rejectReason}
              onChange={(e) => setGroup('rejectReason', e.target.value)}
              placeholder="เช่น ผู้ขายส่งตามมาอาทิตย์หน้า"
              autoComplete="off"
              className={mInputCls}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────────── หัวกลุ่ม + รายการ ─────────────────────────────

function MobileGroupHeader({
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
  const accessory = group.kind === 'accessory';
  const hasTemplate = group.indices.some((i) => units[i].templatePrices);
  const main = accessory
    ? group.title
    : [first.model, first.storage].filter((s) => s && s.trim() !== '').join(' · ') || group.title;
  const colorLine = !accessory && first.color ? colorDisplayName(first.color) : '';
  const meta = accessory
    ? `${count} ชิ้น · ทุน ${cost}`
    : `${count} เครื่อง · ทุน ${cost}${group.kind === 'used' ? ' · รูปแนบทีหลัง' : ''}`;

  return (
    <div>
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-base font-semibold leading-snug">{main}</h3>
          {colorLine && (
            <p className="text-[13px] leading-snug text-muted-foreground">{colorLine}</p>
          )}
        </div>
        <span
          className={cn(
            'inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium leading-snug',
            pill.cls,
          )}
        >
          {pill.label}
        </span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-[13px] leading-snug text-muted-foreground">{meta}</p>
          {accessory ? (
            <p className="text-[13px] leading-snug text-muted-foreground">
              อุปกรณ์มีราคาเดียว ไม่มีผ่อน
            </p>
          ) : (
            hasTemplate && (
              <p className="flex items-center gap-1.5 text-[13px] leading-snug">
                <Tag className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="font-semibold">ราคาตามราคากลาง</span>
                <span className="text-muted-foreground">
                  · {group.kind === 'used' ? 'แยกตามประกันศูนย์' : 'มือ 1'}
                </span>
              </p>
            )
          )}
        </div>
        {!accessory && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-card px-3 text-[13px] font-medium text-primary transition-colors hover:bg-accent outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                ตั้งทั้งกลุ่ม
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-[calc(100vw-32px)] max-w-[360px]"
              onInteractOutside={keepOpenForNestedPopper}
            >
              <GroupSettings group={group} units={units} nav={nav} today={today} />
            </PopoverContent>
          </Popover>
        )}
      </div>
    </div>
  );
}

export function MobileCardList({
  visibleGroups,
  units,
  dups,
  nav,
  today,
}: {
  visibleGroups: { g: ReceivingGroup; rows: number[] }[];
  units: ReceivingUnitForm[];
  dups: Map<number, number>;
  nav: ReceivingTableNav;
  today: string;
}) {
  return (
    <div className="space-y-6">
      {visibleGroups.map(({ g, rows }) => (
        <section key={g.key} aria-label={g.title} className="space-y-2">
          <MobileGroupHeader group={g} units={units} nav={nav} today={today} />
          {g.kind === 'accessory' ? (
            <AccessoryCard units={units} indices={g.indices} nav={nav} />
          ) : (
            rows.map((i) => (
              <PhoneCard
                key={i}
                u={units[i]}
                idx={i}
                dupPartner={dups.get(i)}
                nav={nav}
                today={today}
              />
            ))
          )}
        </section>
      ))}
    </div>
  );
}
