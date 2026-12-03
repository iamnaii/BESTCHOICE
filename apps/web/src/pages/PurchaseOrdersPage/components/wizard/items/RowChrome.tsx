import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
import { Copy, Minus, X } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { formatNumberDecimal } from '@/utils/formatters';
import { vatOf } from '../../../poTotals';
import { QtyStepper } from './QtyStepper';

/**
 * Whether the picked supplier charges VAT — decided by the supplier above the table,
 * never toggled per row (owner 2026-12-03 แบบ ก). UNKNOWN = no supplier picked yet.
 */
export type VatState = 'VAT' | 'NO_VAT' | 'UNKNOWN';

export function toVatState(supplierHasVat: boolean | null | undefined): VatState {
  if (supplierHasVat == null) return 'UNKNOWN';
  return supplierHasVat ? 'VAT' : 'NO_VAT';
}

/*
 * Shared table cells so device and accessory rows share the same columns.
 * Airy sizing (owner 2026-09-06 "มันแน่นไปป่าว"): 40px controls, 12px/10px cell padding.
 */

export const cellCls = 'px-2.5 py-3 align-middle';

export const selectCls =
  'h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-hidden ' +
  'focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

export const inputCls =
  'h-10 rounded-md border border-input bg-background px-2.5 text-sm outline-hidden placeholder:text-muted-foreground ' +
  'focus-visible:ring-2 focus-visible:ring-ring/30';

/**
 * Fixed 72px label track + a control that fills the rest — every accessory row gets the
 * same control width no matter how long its label is (owner: "ปรับให้ความกว้างเท่ากัน").
 */
export function LabeledControl({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-18 shrink-0 text-xs leading-snug text-muted-foreground">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function CompactSelect({
  label,
  value,
  options,
  placeholder,
  onChange,
  disabled,
  className,
  formatLabel,
}: {
  label: string;
  value: string;
  options: string[];
  placeholder: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
  /** ข้อความที่แสดงของแต่ละตัวเลือก — ค่าที่ส่งกลับ (`value`) ยังเป็นค่าเดิม */
  formatLabel?: (option: string) => string;
}) {
  return (
    <NativeSelect wrapperClassName="max-w-full w-full"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      className={cn(selectCls, className)}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {formatLabel ? formatLabel(o) : o}
        </option>
      ))}
    </NativeSelect>
  );
}

/**
 * จำนวน · ราคา/ชิ้น · VAT · รวม — the money columns, identical for every row type.
 * The price is entered before VAT; the row's VAT is that line × 7% (rounded per row, so the
 * rows can differ from the footer by a satang — the footer is the figure that gets booked).
 */
export function MoneyCells({
  quantity,
  unitPrice,
  vat,
  onQuantity,
  onUnitPrice,
}: {
  quantity: string;
  unitPrice: string;
  vat: VatState;
  onQuantity: (v: string) => void;
  onUnitPrice: (v: string) => void;
}) {
  const beforeVat = (Number(quantity) || 0) * (Number(unitPrice) || 0);
  const rowVat = vat === 'VAT' ? vatOf(beforeVat) : 0;
  return (
    <>
      <td className={cellCls}>
        <QtyStepper value={quantity} onChange={onQuantity} />
      </td>
      <td className={cellCls}>
        <span className="relative block">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">฿</span>
          <NumberInput unstyled
            aria-label="ราคาต่อชิ้น"
            min={0}
            step="0.01"
            inputMode="decimal"
            value={unitPrice}
            onChange={(e) => onUnitPrice(e.target.value)}
            placeholder="0.00"
            className={cn(inputCls, 'w-full pl-6 pr-2 text-right tabular-nums', !unitPrice && 'border-warning/70')}
          />
        </span>
      </td>
      <td className={cn(cellCls, 'text-right')} data-testid="row-vat">
        <RowVat vat={vat} amount={rowVat} />
      </td>
      <td className={cn(cellCls, 'text-right')}>
        <span className="font-mono text-sm font-semibold tabular-nums text-foreground">{formatNumberDecimal(beforeVat + rowVat, 2)}</span>
      </td>
    </>
  );
}

/** The VAT cell: the amount when the supplier charges VAT, "ไม่คิด" when not — never colour alone. */
function RowVat({ vat, amount }: { vat: VatState; amount: number }) {
  if (vat === 'VAT') {
    return <span className="font-mono text-sm tabular-nums text-primary">+{formatNumberDecimal(amount, 2)}</span>;
  }
  if (vat === 'NO_VAT') {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs leading-snug text-muted-foreground">
        <Minus className="size-3.5" aria-hidden="true" />
        ไม่คิด
      </span>
    );
  }
  return (
    <span className="text-sm text-muted-foreground">
      <span aria-hidden="true">—</span>
      <span className="sr-only">รอเลือกผู้ขาย</span>
    </span>
  );
}

export function ActionsCell({ onDuplicate, onRemove }: { onDuplicate: () => void; onRemove: () => void }) {
  const base =
    'grid size-8 place-items-center rounded-md text-muted-foreground transition-colors cursor-pointer hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/40';
  return (
    <td className={cn(cellCls, 'pl-1 pr-1.5')}>
      <div className="flex items-center justify-end gap-0.5">
        <button type="button" aria-label="ทำซ้ำรายการ" title="ทำซ้ำ — รุ่นเดิม เปลี่ยนความจุ/สี" onClick={onDuplicate} className={cn(base, 'hover:text-foreground')}>
          <Copy className="size-4" />
        </button>
        <button type="button" aria-label="ลบรายการ" title="ลบรายการ" onClick={onRemove} className={cn(base, 'hover:text-destructive')}>
          <X className="size-4" />
        </button>
      </div>
    </td>
  );
}
