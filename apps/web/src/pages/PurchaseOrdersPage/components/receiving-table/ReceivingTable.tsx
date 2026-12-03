// ตารางตรวจรับ (แบบรอบ 8 ที่เจ้าของรับ 3/12) — ทุกเครื่องในตารางเดียว จัดกลุ่มตามรายการสั่ง
// ตารางเป็นเจ้าของ แถวที่เปิด · ช่องที่กำลังแก้ · ตัวกรอง · แผงรายละเอียด · การย้ายโฟกัสด้วย Enter
import {
  forwardRef,
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CircleHelp } from '@/lib/icons';
import { useIsMobile } from '@/hooks/useIsMobile';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toLocalDateString } from '@/lib/date';
import { cn } from '@/lib/utils';
import type { ReceivingUnitForm } from '../../types';
import { isAccessoryUnit, setUnitStatus, unitGroupKey } from '../../receiving-flow.util';
import {
  accessoryGroupState,
  accessoryMissingFields,
  buildGroups,
  duplicatePartners,
  filterTabs,
  matchesFilter,
  missingFields,
  nextTodoIndex,
  receivingGaps,
  rowState,
  type CellField,
  type RowFilter,
} from '../../receiving-table.util';
import { templateLookupQuery } from '../../receiving-price.util';
import { useReceivingTemplates } from '../../hooks/useReceivingTemplates';
import { COLUMN_COUNT, COLUMN_WIDTHS, TABLE_MIN_WIDTH } from './cells';
import { cellKey, type ReceivingTableNav } from './table-context';
import { FailPickerRow, PhoneRow } from './PhoneRow';
import { AccessoryRow } from './AccessoryRow';
import { GroupHeaderRow } from './GroupHeaderRow';
import { ReceivingUnitDrawer } from './ReceivingUnitDrawer';
import { MobileCardList } from './MobileCards';

export interface ReceivingTableHandle {
  /** ไปที่เครื่อง (เปิดแถว + โฟกัสช่อง) — ใช้จากแถบ "ยังขาด" และข้อความเตือนตอนกดยืนยัน */
  focusUnit: (idx: number, field?: CellField) => void;
}

interface ReceivingTableProps {
  units: ReceivingUnitForm[];
  setUnits: React.Dispatch<React.SetStateAction<ReceivingUnitForm[]>>;
}

const HEADERS: { label: string; required?: boolean; right?: boolean; srOnly?: boolean }[] = [
  { label: '#' },
  { label: 'IMEI', required: true },
  { label: 'ซีเรียล', required: true },
  { label: 'ผลตรวจ', required: true },
  { label: 'แบต %', required: true, right: true },
  { label: 'ประกันศูนย์', required: true },
  { label: 'เงินสด', required: true, right: true },
  { label: 'ผ่อน BESTCHOICE', required: true, right: true },
  { label: 'ผ่อน GFIN', right: true },
  { label: 'รายละเอียด', srOnly: true },
];

const PRICE_FIELDS: ReadonlySet<CellField> = new Set(['cash', 'bc', 'finance']);
const FOCUSABLE = 'input,button,select,textarea,[tabindex]';

/** ช่องที่โฟกัสต้องห่างขอบบนของแถบล่างอย่างน้อยเท่านี้ (px) */
const STICKY_BOTTOM_GAP = 12;

/**
 * แถบที่ติดขอบล่างจอ (`data-sticky-bottom` — เช่นแถบปุ่มของหน้าซื้อสินค้าบนมือถือ) บังช่องที่เพิ่งย้ายโฟกัสมาได้
 * โดยที่ `scrollIntoView` ไม่เลื่อนให้ เพราะช่องยังอยู่ในจอ (scroll-margin ไม่ช่วย — Chrome ตรวจ 3/12)
 * ⇒ เลื่อนกล่องเลื่อนที่ใกล้ที่สุดขึ้นเท่าส่วนที่บัง · ไม่มีแถบ/ไม่บัง = ไม่ทำอะไร
 */
function clearStickyBottom(el: HTMLElement) {
  let barTop = Infinity;
  document.querySelectorAll<HTMLElement>('[data-sticky-bottom]').forEach((bar) => {
    const r = bar.getBoundingClientRect();
    if (r.height > 0 && r.top < window.innerHeight) barTop = Math.min(barTop, r.top);
  });
  if (barTop === Infinity) return;
  const overlap = el.getBoundingClientRect().bottom + STICKY_BOTTOM_GAP - barTop;
  if (overlap <= 0) return;
  let scroller: HTMLElement | null = el.parentElement;
  while (scroller) {
    const { overflowY } = getComputedStyle(scroller);
    if (/(auto|scroll)/.test(overflowY) && scroller.scrollHeight > scroller.clientHeight) break;
    scroller = scroller.parentElement;
  }
  (scroller ?? document.scrollingElement ?? document.documentElement).scrollBy({ top: overlap });
}

const SHORTCUTS: [string, string][] = [
  ['Enter', 'ไปช่องที่ยังขาดถัดไป · ครบแล้วไปเครื่องถัดไป'],
  ['สแกน IMEI', 'เครื่องสแกนกด Enter ให้เอง ไปช่องซีเรียลต่อ'],
  ['Esc', 'ปิดช่องที่กำลังแก้'],
  ['กดที่แถว', 'เปิดเครื่องนั้นเพื่อแก้'],
  ['ปุ่ม › ท้ายแถว', 'ดูรายละเอียดเครื่อง ไทย/นอก และการ์ดราคา'],
];

interface PendingFocus {
  idx: number;
  field?: CellField;
  center?: boolean;
}

export const ReceivingTable = forwardRef<ReceivingTableHandle, ReceivingTableProps>(
  function ReceivingTable({ units, setUnits }, ref) {
    const rootRef = useRef<HTMLDivElement>(null);
    const unitsRef = useRef(units);
    unitsRef.current = units;
    const isMobile = useIsMobile();
    const [activeIdx, setActiveIdx] = useState<number | null>(null);
    const [editField, setEditField] = useState<{ idx: number; field: CellField } | null>(null);
    const [filter, setFilter] = useState<RowFilter>('all');
    const [drawerIdx, setDrawerIdx] = useState<number | null>(null);
    const [pendingFocus, setPendingFocus] = useState<PendingFocus | null>(null);
    const today = useMemo(() => toLocalDateString(), []);
    const templates = useReceivingTemplates(units, setUnits);
    const templatesRef = useRef(templates);
    templatesRef.current = templates;

    const dups = useMemo(() => duplicatePartners(units), [units]);
    const groups = useMemo(() => buildGroups(units), [units]);

    // ── โฟกัส: ตั้งเป้าแล้วให้ effect หาช่องหลัง render (ช่องกรอกเพิ่งโผล่ตอนแถวเปิด) ──
    useEffect(() => {
      if (!pendingFocus) return;
      const root = rootRef.current;
      setPendingFocus(null);
      if (!root) return;
      const { idx, field, center } = pendingFocus;
      let el: HTMLElement | null = field
        ? root.querySelector<HTMLElement>(`[data-cell="${cellKey(idx, field)}"]`)
        : null;
      if (el && !el.matches(FOCUSABLE)) el = el.querySelector<HTMLElement>(FOCUSABLE);
      if (!el) {
        const row = root.querySelector<HTMLElement>(`[data-row="${idx}"]`);
        el = row?.querySelector<HTMLElement>('input,button') ?? null;
        row?.scrollIntoView({ block: center ? 'center' : 'nearest' });
      }
      if (!el) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: center ? 'center' : 'nearest' });
      clearStickyBottom(el);
    }, [pendingFocus]);

    /** แถวที่ตัวกรองซ่อนอยู่ = เปิดตัวกรองเป็น "ทั้งหมด" ก่อน (ไม่งั้นช่องที่จะโฟกัสไม่อยู่บนจอ) */
    const revealRow = useCallback(
      (idx: number) => {
        const u = unitsRef.current[idx];
        if (!u || isAccessoryUnit(u)) return;
        const st = rowState(u, duplicatePartners(unitsRef.current).has(idx));
        if (!matchesFilter(st, filter)) setFilter('all');
      },
      [filter],
    );

    const goTo = useCallback(
      (idx: number, field?: CellField, center = false) => {
        revealRow(idx);
        setActiveIdx(idx);
        setPendingFocus({ idx, field, center });
      },
      [revealRow],
    );

    /** ราคายังรอราคากลาง (กุญแจเปลี่ยนแล้วแต่ผลยังไม่มา) — Enter ข้ามช่องราคาไปก่อน ราคาขึ้นเองตามมา */
    const priceWaiting = (u: ReceivingUnitForm) => {
      const key = templateLookupQuery(u);
      return key !== null && u.templateKey !== key && !templatesRef.current.failed.has(key);
    };

    const firstMissing = (all: ReceivingUnitForm[], idx: number): CellField | undefined => {
      const u = all[idx];
      if (isAccessoryUnit(u)) {
        const key = unitGroupKey(u);
        const indices = all.map((x, i) => (unitGroupKey(x) === key ? i : -1)).filter((i) => i >= 0);
        return accessoryMissingFields(all, indices)[0]?.field ?? 'count';
      }
      const isDup = duplicatePartners(all).has(idx);
      return missingFields(u, isDup).filter(
        (m) => !(PRICE_FIELDS.has(m.field) && priceWaiting(u)),
      )[0]?.field;
    };

    const advance = useCallback(
      (idx: number, nextUnit: ReceivingUnitForm, from: CellField) => {
        const all = [...unitsRef.current];
        let u = nextUnit;
        // สแกนครบ IMEI + ซีเรียล = ผ่านโดยไม่ต้องกด (เจ้าของ: ผ่าน = ไม่ต้องติ๊กอะไร)
        if (
          (from === 'imei' || from === 'serial') &&
          u.status === '' &&
          u.imeiSerial.trim() !== '' &&
          u.serialNumber.trim() !== ''
        )
          u = setUnitStatus(u, 'PASS');
        all[idx] = u;
        setUnits((prev) => {
          const next = [...prev];
          next[idx] = u;
          return next;
        });
        setEditField(null);
        const dupMap = duplicatePartners(all);
        if (from === 'imei' && dupMap.has(idx)) return goTo(idx, 'imei');
        if (from === 'imei' && u.serialNumber.trim() === '') return goTo(idx, 'serial');
        const missing = missingFields(u, dupMap.has(idx)).filter(
          (m) => !(PRICE_FIELDS.has(m.field) && priceWaiting(u)),
        );
        if (missing.length > 0) return goTo(idx, missing[0].field);
        const todo = nextTodoIndex(all, idx);
        if (todo !== null) return goTo(todo, 'imei');
        const gap = receivingGaps(all, dupMap).find(
          (g) => !(PRICE_FIELDS.has(g.field) && priceWaiting(all[g.idx])),
        );
        if (gap) return goTo(gap.idx, gap.field, true);
        setActiveIdx(null);
      },
      [goTo, setUnits],
    );

    const nav: ReceivingTableNav = {
      activeIdx,
      editField,
      activate: (idx) => {
        if (activeIdx === idx) return;
        setEditField(null);
        goTo(idx, firstMissing(unitsRef.current, idx));
      },
      edit: (idx, field) => {
        setEditField({ idx, field });
        goTo(idx, field);
      },
      hold: (idx, field) => {
        setActiveIdx(idx);
        setEditField((cur) => (cur?.idx === idx && cur.field === field ? cur : { idx, field }));
      },
      stopEdit: () => setEditField(null),
      collapse: () => {
        setActiveIdx(null);
        setEditField(null);
      },
      update: (idx, fn) =>
        setUnits((prev) => {
          const next = [...prev];
          next[idx] = fn(prev[idx]);
          return next;
        }),
      updateUnits: (fn) => setUnits(fn),
      advance,
      openDrawer: (idx) => {
        setActiveIdx(idx);
        setDrawerIdx(idx);
      },
      templates,
    };

    useImperativeHandle(ref, () => ({ focusUnit: (idx, field) => goTo(idx, field, true) }), [goTo]);

    // ── ตัวกรอง ──
    const filters = useMemo(() => filterTabs(groups, units, dups), [groups, units, dups]);

    const visibleGroups = groups
      .map((g) => {
        if (g.kind === 'accessory') {
          const show =
            matchesFilter(accessoryGroupState(units, g.indices), filter) ||
            g.indices[0] === activeIdx;
          return { g, rows: show ? g.indices : [] };
        }
        const rows = g.indices.filter(
          (i) => i === activeIdx || matchesFilter(rowState(units[i], dups.has(i)), filter),
        );
        return { g, rows };
      })
      .filter((x) => x.rows.length > 0);

    return (
      <div
        ref={rootRef}
        className="space-y-3"
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          const target = e.target as HTMLElement;
          if (target.closest('[data-radix-popper-content-wrapper],[role="dialog"]')) return;
          if (editField) {
            setEditField(null);
            e.stopPropagation();
          }
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="กรองเครื่อง" className="flex flex-wrap items-center gap-2">
            {filters.map((f) => {
              const on = filter === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium leading-snug transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30',
                    isMobile && 'min-h-10 text-sm',
                    on
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-card text-foreground hover:bg-accent',
                  )}
                >
                  {isMobile && (f.value === 'issue' || f.value === 'reject') && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'size-2 rounded-full',
                        f.value === 'issue' ? 'bg-warning' : 'bg-destructive',
                      )}
                    />
                  )}
                  {f.label}
                </button>
              );
            })}
          </div>
          {!isMobile && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <CircleHelp className="size-4" aria-hidden="true" />
                  ปุ่มลัด
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[340px]">
                <p className="mb-2 text-sm font-semibold leading-snug">ปุ่มลัดในตารางตรวจรับ</p>
                <dl className="space-y-1.5 text-[13px] leading-snug">
                  {SHORTCUTS.map(([k, v]) => (
                    <div key={k} className="flex gap-3">
                      <dt className="w-28 shrink-0 font-medium">{k}</dt>
                      <dd className="text-muted-foreground">{v}</dd>
                    </div>
                  ))}
                </dl>
              </PopoverContent>
            </Popover>
          )}
        </div>

        {isMobile ? (
          visibleGroups.length === 0 ? (
            <p className="rounded-xl border border-border bg-card px-4 py-10 text-center text-sm leading-snug text-muted-foreground">
              ไม่มีเครื่องที่ตรงกับตัวกรองนี้{' '}
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="font-medium text-primary underline underline-offset-2"
              >
                ดูทั้งหมด
              </button>
            </p>
          ) : (
            <MobileCardList
              visibleGroups={visibleGroups}
              units={units}
              dups={dups}
              nav={nav}
              today={today}
            />
          )
        ) : (
          <>
            {/* relative: หัวคอลัมน์ sr-only (position:absolute) ต้องยึดกล่องนี้ — ไม่งั้นยึด body แล้วดันหน้ามือถือกว้าง 1,300px
            (Chrome มือถือขยาย layout viewport ตาม ⇒ แถบล่าง/เมนูล่างหลุดจอ) */}
            <div className="relative overflow-x-auto rounded-xl border border-border bg-card">
              <table
                className="w-full table-fixed border-collapse"
                style={{ minWidth: TABLE_MIN_WIDTH }}
              >
                <thead>
                  <tr className="border-b border-border">
                    {HEADERS.map((h, i) => (
                      <th
                        key={h.label}
                        scope="col"
                        style={{ width: COLUMN_WIDTHS[i] }}
                        className={cn(
                          'py-2.5 text-xs font-medium leading-snug text-muted-foreground',
                          i === 0 ? 'pl-3 pr-1' : 'px-3',
                          h.right ? 'text-right' : 'text-left',
                        )}
                      >
                        {h.srOnly ? (
                          <span className="sr-only">{h.label}</span>
                        ) : (
                          <>
                            {h.label}
                            {h.required && <span className="text-destructive"> *</span>}
                          </>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleGroups.length === 0 ? (
                    <tr>
                      <td
                        colSpan={COLUMN_COUNT}
                        className="px-3 py-10 text-center text-sm leading-snug text-muted-foreground"
                      >
                        ไม่มีเครื่องที่ตรงกับตัวกรองนี้{' '}
                        <button
                          type="button"
                          onClick={() => setFilter('all')}
                          className="font-medium text-primary underline underline-offset-2"
                        >
                          ดูทั้งหมด
                        </button>
                      </td>
                    </tr>
                  ) : (
                    visibleGroups.map(({ g, rows }) => (
                      <Fragment key={g.key}>
                        <GroupHeaderRow group={g} units={units} nav={nav} today={today} />
                        {g.kind === 'accessory' ? (
                          <AccessoryRow units={units} indices={g.indices} nav={nav} />
                        ) : (
                          rows.map((i) => (
                            <Fragment key={i}>
                              <PhoneRow
                                u={units[i]}
                                idx={i}
                                dupPartner={dups.get(i)}
                                nav={nav}
                                today={today}
                              />
                              {i === activeIdx && units[i].status === 'REJECT' && (
                                <FailPickerRow u={units[i]} idx={i} nav={nav} />
                              )}
                            </Fragment>
                          ))
                        )}
                      </Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        <ReceivingUnitDrawer
          units={units}
          idx={drawerIdx}
          onIdxChange={(i) => {
            setDrawerIdx(i);
            setActiveIdx(i);
          }}
          onClose={() => setDrawerIdx(null)}
          nav={nav}
          dups={dups}
          today={today}
        />
      </div>
    );
  },
);
