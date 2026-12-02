import type { OwnerIntake, OwnerIntakeRow, OwnerIntakeVariant } from '@installment/shared';
import { normalizeStorage, storageGb } from '../../utils/device-query-normalize.util';

const collator = new Intl.Collator('th', { numeric: true, sensitivity: 'base' });

export function compareIntakeRows(a: OwnerIntakeRow, b: OwnerIntakeRow) {
  return (
    collator.compare(a.model, b.model) ||
    collator.compare(a.brand, b.brand) ||
    (storageGb(a.storage) ?? Infinity) - (storageGb(b.storage) ?? Infinity) ||
    collator.compare(normalizeStorage(a.storage), normalizeStorage(b.storage)) ||
    collator.compare(a.color ?? '', b.color ?? '') ||
    b.receivedAt.localeCompare(a.receivedAt) ||
    a.id.localeCompare(b.id)
  );
}

// Rows are already in display order. Accumulate integer satang before paginating the list.
export function intakeCostSummary(rows: OwnerIntakeRow[]): NonNullable<OwnerIntake['costSummary']> {
  const groups = new Map<string, OwnerIntakeVariant & { quantity: number; satang: number }>();
  const suppliers = new Map<string, { name: string; quantity: number; satang: number }>();
  let totalSatang = 0;
  for (const row of rows) {
    const variant = {
      brand: row.brand.trim(),
      model: row.model.trim(),
      storage: normalizeStorage(row.storage) || null,
      color: row.color?.trim() || null,
    };
    const key = JSON.stringify([
      variant.brand,
      variant.model,
      variant.storage,
      variant.color,
    ]).toLowerCase();
    const group = groups.get(key) ?? { ...variant, quantity: 0, satang: 0 };
    const satang = Math.round(row.unitCost * 100);
    group.quantity += 1;
    group.satang += satang;
    totalSatang += satang;
    groups.set(key, group);

    const isTrade = row.source === 'TRADE_IN';
    const supplierKey = row.supplierId
      ? `supplier:${row.supplierId}`
      : isTrade
        ? 'trade-in'
        : 'unknown';
    const supplier = suppliers.get(supplierKey) ?? {
      name: row.supplierName || (isTrade ? 'รับซื้อ / เทิร์นจากลูกค้า' : 'ไม่ระบุผู้จัดจำหน่าย'),
      quantity: 0,
      satang: 0,
    };
    supplier.quantity += 1;
    supplier.satang += satang;
    suppliers.set(supplierKey, supplier);
  }
  return {
    totalCost: totalSatang / 100,
    suppliers: Array.from(suppliers, ([key, { name, quantity, satang }]) => ({
      key,
      name,
      quantity,
      totalCost: satang / 100,
    })).sort(
      (a, b) =>
        b.totalCost - a.totalCost || collator.compare(a.name, b.name) || a.key.localeCompare(b.key),
    ),
    variants: Array.from(groups.values(), ({ satang, ...group }) => ({
      ...group,
      totalCost: satang / 100,
    })),
  };
}
