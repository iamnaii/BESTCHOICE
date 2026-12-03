import ScreenTable from '@/components/ui/ScreenTable';
import { useEffect, useRef } from 'react';
import { Info, Minus, Package, Percent } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { formatNumberDecimal } from '@/utils/formatters';
import type { ItemForm } from '../../types';
import type { AccessorySku, CatalogEntry, PhoneMode } from '../../po-catalog.util';
import { vatOf } from '../../poTotals';
import { CatalogPicker } from './items/CatalogPicker';
import { DeviceItemRow } from './items/DeviceItemRow';
import { AccessoryItemRow } from './items/AccessoryItemRow';
import { toVatState, type VatState } from './items/RowChrome';

interface StepItemsProps {
  items: ItemForm[];
  updateItem: (idx: number, field: string, value: string) => void;
  toggleModel: (idx: number, modelName: string) => void;
  removeItem: (idx: number) => void;
  duplicateItem: (idx: number) => void;
  addCatalogItem: (entry: CatalogEntry, phoneMode: PhoneMode) => void;
  addAccessoryItem: (accessoryType: string) => void;
  addExistingAccessoryItem: (sku: AccessorySku) => void;
  searchAccessorySkus: (search: string) => Promise<AccessorySku[]>;
  subtotal: number;
  /**
   * Whether the picked supplier charges VAT (`null` = no supplier picked yet). Drives the VAT
   * column, the status chip and the footer breakdown — staff see in the table whether VAT is
   * added (owner 2026-12-03 "อยากให้เห็นช่อง VAT ด้วย", mockup แบบ ก).
   */
  supplierHasVat?: boolean | null;
  /** Wording overrides — รับเข้าตรง reuses the step with cost-price labels. */
  labels?: {
    title?: string;
    hint?: string;
    price?: string;
    total?: string;
    footerTotal?: string;
    footerBeforeVat?: string;
    footerWithVat?: string;
  };
}

const th = 'px-2.5 py-2.5 text-left align-bottom text-2xs font-medium uppercase tracking-wider text-muted-foreground';
const DEFAULT_LABELS = {
  title: 'รายการสินค้า',
  hint: 'ค้นหารุ่นแล้วกดเพิ่ม — สภาพ / ความจุ / สี / จำนวน / ราคา เลือกในตาราง · อุปกรณ์เสริมค้นจากสินค้าเดิมหรือสร้างรายการใหม่',
  price: 'ราคา/ชิ้น',
  total: 'รวม',
  footerTotal: '',
  footerBeforeVat: 'ยอดก่อน VAT',
  footerWithVat: 'ยอดรวม VAT',
};

/** Second line under a column header — part of the header's accessible name. */
function HeaderSub({ children }: { children: React.ReactNode }) {
  return <span className="block text-2xs font-normal normal-case leading-snug tracking-normal text-muted-foreground">{children}</span>;
}

/** Header sub-lines per VAT state (mockup แบบ ก): the price is always entered before VAT. */
const HEADER_SUB: Record<VatState, { price?: string; vat?: string; total?: string }> = {
  VAT: { price: 'ก่อน VAT', vat: 'ของแถวนี้', total: 'รวม VAT' },
  NO_VAT: { price: 'ราคาที่จ่ายจริง', vat: 'ไม่คิด', total: 'ไม่มี VAT' },
  UNKNOWN: {},
};

/** Status chip beside the title — icon + words, never colour alone. `short` drops the reason (footer). */
function VatChip({ vat, short = false, className }: { vat: VatState; short?: boolean; className?: string }) {
  const base = 'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold leading-snug';
  if (vat === 'VAT') {
    return (
      <span className={cn(base, 'bg-primary/10 text-primary dark:bg-primary/15', className)}>
        <Percent className="size-3.5" aria-hidden="true" />
        คิด VAT 7%
        {!short && <span className="font-normal">· ผู้ขายจด VAT</span>}
      </span>
    );
  }
  if (vat === 'NO_VAT') {
    return (
      <span className={cn(base, 'bg-muted text-muted-foreground', className)}>
        <Minus className="size-3.5" aria-hidden="true" />
        ไม่คิด VAT
        {!short && <span className="font-normal">· ผู้ขายไม่จด VAT</span>}
      </span>
    );
  }
  return (
    <span className={cn(base, 'bg-muted font-medium text-muted-foreground', className)}>
      <Info className="size-3.5" aria-hidden="true" />
      VAT: รอเลือกผู้ขาย
    </span>
  );
}

/**
 * Step 2 of the PO wizard — search-first picker + one table row per line.
 * Top: one search box (catalog for โทรศัพท์/แท็บเล็ต, existing products for อุปกรณ์เสริม)
 * plus one-click chips. Below: a table whose columns line up across every row
 * (รุ่น | สภาพ | ความจุ | สี | จำนวน | ราคา/ชิ้น | VAT | รวม); accessory rows merge the middle
 * columns. Same ItemForm shape as before, so totals/submit are untouched. The VAT column and
 * the footer only display what computePoTotals will book (VAT 7% on the pre-VAT price).
 */
export function StepItems({
  items,
  updateItem,
  toggleModel,
  removeItem,
  duplicateItem,
  addCatalogItem,
  addAccessoryItem,
  addExistingAccessoryItem,
  searchAccessorySkus,
  subtotal,
  supplierHasVat = null,
  labels,
}: StepItemsProps) {
  const t = { ...DEFAULT_LABELS, ...labels };
  const pieces = items.reduce((n, i) => n + (Number(i.quantity) || 0), 0);
  const vat = toVatState(supplierHasVat);
  const sub = HEADER_SUB[vat];
  // Same formula as the summary step before any discount (computePoTotals) — the summary
  // recomputes VAT after the discount entered there.
  const vatAmount = vat === 'VAT' ? vatOf(subtotal) : 0;

  // A quick-chip add lands the user on the new row (its first choice), not back in the
  // search box — the parent appends the row, so the focus moves once the row exists.
  const tableRef = useRef<HTMLTableElement>(null);
  const focusNewRow = useRef(false);
  useEffect(() => {
    if (!focusNewRow.current) return;
    focusNewRow.current = false;
    const row = tableRef.current?.querySelector('tbody tr:last-of-type');
    row?.querySelector<HTMLElement>('select[aria-label="ความจุ"], input[aria-label="ยี่ห้ออุปกรณ์"]')?.focus();
  }, [items.length]);

  return (
    <div className="rounded-xl border border-border/50 bg-card p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Package className="size-4.5" />
        </div>
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-sm font-semibold leading-snug text-foreground">{t.title}</h3>
          <p className="text-xs leading-snug text-muted-foreground">{t.hint}</p>
        </div>
        <VatChip vat={vat} />
      </div>

      <CatalogPicker
        onPick={(entry, via) => {
          if (via === 'chip') focusNewRow.current = true;
          addCatalogItem(entry, 'PHONE_NEW');
        }}
        onPickAccessory={(type) => {
          focusNewRow.current = true;
          addAccessoryItem(type);
        }}
        onPickExisting={addExistingAccessoryItem}
        searchAccessorySkus={searchAccessorySkus}
      />

      <div
        role="region"
        aria-label="รายการสินค้า"
        className="mt-5 overflow-x-auto rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {/* Reserve model space beside the fixed columns, including inside a phone drawer. */}
        <ScreenTable ref={tableRef} className="w-full min-w-[74rem] table-fixed border-collapse text-sm">
          <colgroup>
            {/* # 32 | รุ่น (rest — ≥ 196px at min-w 74rem) | สภาพ 104 | ความจุ 120 ("256GB" + chevron — 112 clipped it) | สี 160 | จำนวน 132 (stepper 110) | ราคา 136 | VAT 104 | รวม 120 | ⧉ × 80 */}
            <col className="w-8" />
            <col />
            <col className="w-26" />
            <col className="w-30" />
            <col className="w-40" />
            <col className="w-33" />
            <col className="w-34" />
            <col className="w-26" />
            <col className="w-30" />
            <col className="w-20" />
          </colgroup>
          <thead className="bg-muted/50">
            <tr>
              <th scope="col" className={th}>#</th>
              <th scope="col" className={th}>รุ่น</th>
              <th scope="col" className={th}>สภาพ</th>
              <th scope="col" className={th}>ความจุ</th>
              <th scope="col" className={th}>สี</th>
              <th scope="col" className={th}>จำนวน</th>
              <th scope="col" className={th}>
                {t.price}
                {sub.price && <> <HeaderSub>{sub.price}</HeaderSub></>}
              </th>
              <th scope="col" className={`${th} text-right`}>
                {vat === 'VAT' ? 'VAT 7%' : 'VAT'}
                {sub.vat && <> <HeaderSub>{sub.vat}</HeaderSub></>}
              </th>
              <th scope="col" className={`${th} text-right`}>
                {t.total}
                {sub.total && <> <HeaderSub>{sub.total}</HeaderSub></>}
              </th>
              <th scope="col" className={th}>
                <span className="sr-only">จัดการ</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center">
                  <p className="text-sm font-medium text-foreground">ยังไม่มีรายการ</p>
                  <p className="mt-1 text-xs leading-snug text-muted-foreground">
                    พิมพ์ชื่อรุ่นในช่องค้นหา หรือกดรุ่นล่าสุดด้านบนเพื่อเพิ่มแถว
                  </p>
                </td>
              </tr>
            ) : (
              items.map((item, idx) =>
                item.category === 'ACCESSORY' ? (
                  <AccessoryItemRow
                    key={idx}
                    item={item}
                    idx={idx}
                    vat={vat}
                    onChange={(field, value) => updateItem(idx, field, value)}
                    onToggleModel={(name) => toggleModel(idx, name)}
                    onDuplicate={() => duplicateItem(idx)}
                    onRemove={() => removeItem(idx)}
                  />
                ) : (
                  <DeviceItemRow
                    key={idx}
                    item={item}
                    idx={idx}
                    vat={vat}
                    onChange={(field, value) => updateItem(idx, field, value)}
                    onDuplicate={() => duplicateItem(idx)}
                    onRemove={() => removeItem(idx)}
                  />
                ),
              )
            )}
          </tbody>
        </ScreenTable>
      </div>

      {/* Running subtotal footer — split into before VAT + VAT 7% = with VAT when the supplier charges VAT */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-muted/50 px-4 py-3">
        <span className="text-sm leading-snug text-muted-foreground">
          รวม {items.length} รายการ · {pieces} ชิ้น
        </span>
        {vat === 'VAT' ? (
          <div className="flex flex-wrap items-end justify-end gap-x-3 gap-y-1" data-testid="vat-breakdown">
            <FooterFigure label={t.footerBeforeVat} value={subtotal} />
            <span aria-hidden="true" className="pb-0.5 text-muted-foreground">+</span>
            <FooterFigure label="VAT 7%" value={vatAmount} tone="text-primary" />
            <span aria-hidden="true" className="pb-0.5 text-muted-foreground">=</span>
            <span className="text-right">
              <span className="block text-xs leading-snug text-muted-foreground">{t.footerWithVat}</span>
              <span className="font-mono text-base font-semibold tabular-nums text-foreground">
                {formatNumberDecimal(subtotal + vatAmount, 2)} บาท
              </span>
            </span>
          </div>
        ) : (
          <span className="inline-flex flex-wrap items-baseline justify-end gap-2">
            {vat === 'NO_VAT' && <VatChip vat={vat} short className="self-center py-0.5" />}
            {t.footerTotal && <span className="text-xs text-muted-foreground">{t.footerTotal}</span>}
            <span className="font-mono text-base font-semibold tabular-nums text-foreground">
              {formatNumberDecimal(subtotal, 2)} บาท
            </span>
          </span>
        )}
      </div>
      {vat !== 'UNKNOWN' && (
        <p className="mt-2 flex items-start gap-1.5 px-0.5 text-xs leading-snug text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {vat === 'VAT'
            ? 'VAT คิดจากยอดก่อน VAT × 7% · ใส่ส่วนลดได้ในขั้น สรุป + จ่ายเงิน แล้ว VAT จะคิดใหม่หลังหักส่วนลด'
            : 'ผู้จัดจำหน่ายรายนี้ไม่จด VAT — ราคาในตารางคือยอดที่จ่ายจริง ไม่มี VAT บวกเพิ่ม'}
        </p>
      )}
    </div>
  );
}

function FooterFigure({ label, value, tone = 'text-foreground' }: { label: string; value: number; tone?: string }) {
  return (
    <span className="text-right">
      <span className={cn('block text-xs leading-snug', tone === 'text-foreground' ? 'text-muted-foreground' : tone)}>{label}</span>
      <span className={cn('font-mono text-sm font-medium tabular-nums', tone)}>{formatNumberDecimal(value, 2)}</span>
    </span>
  );
}
