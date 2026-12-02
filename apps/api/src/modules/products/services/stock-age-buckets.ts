import type { Prisma } from '@prisma/client';
import { calculateDaysElapsed } from '../../../utils/date.util';
import { storageGb } from '../../../utils/device-query-normalize.util';
import { colorDisplayName } from '@installment/shared';

type AgingProduct = {
  name: string;
  brand: string;
  model: string;
  storage: string | null;
  color: string | null;
  category: string;
  stockInDate: Date | null;
  createdAt: Date;
  costPrice: Prisma.Decimal;
};

const variantNames = new Intl.Collator('th', { numeric: true, sensitivity: 'accent' });

function compareVariants(a: AgingProduct, b: AgingProduct) {
  return (
    variantNames.compare(a.model.trim() || a.name, b.model.trim() || b.name) ||
    (storageGb(a.storage) ?? Number.MAX_SAFE_INTEGER) - (storageGb(b.storage) ?? Number.MAX_SAFE_INTEGER) ||
    variantNames.compare(a.color ?? '', b.color ?? '') ||
    a.name.localeCompare(b.name, 'th', { numeric: true }) ||
    variantNames.compare(a.category, b.category)
  );
}

export function stockAgeBuckets(products: AgingProduct[], now: Date) {
  const ranges = [
    [0, 15],
    [16, 30],
    [31, 60],
    [61, 90],
    [91, Infinity],
  ];
  const buckets = ranges.map(([min, max]) => ({
    min,
    max,
    label: min === 91 ? '90+ วัน' : `${min}–${max} วัน`,
    count: 0,
    value: 0,
    groups: new Map<string, { name: string; category: string; quantity: number }>(),
  }));
  for (const product of [...products].sort(compareVariants)) {
    const days = Math.max(0, calculateDaysElapsed(product.stockInDate ?? product.createdAt, now));
    const bucket = buckets.find((range) => days <= range.max)!;
    const title = product.name || [product.brand, product.model].filter(Boolean).join(' ');
    const name = [
      title,
      ...[product.storage, product.color]
        .filter((part): part is string => !!part && !title.toLowerCase().includes(part.toLowerCase()))
        // สีบนป้าย = "Sierra Blue (สีฟ้า)" (colorDisplayName) · ตรวจซ้ำกับชื่อด้วยค่าดิบ
        .map((part) => (part === product.color ? (colorDisplayName(part) ?? part) : part)),
    ].join(' ');
    const key = JSON.stringify([product.category, name]);
    const entry = bucket.groups.get(key) ?? { name, category: product.category, quantity: 0 };
    entry.quantity++;
    bucket.groups.set(key, entry);
    bucket.count++;
    bucket.value += Number(product.costPrice);
  }
  return buckets.map(({ groups, ...bucket }) => ({
    ...bucket,
    items: [...groups.values()],
  }));
}
