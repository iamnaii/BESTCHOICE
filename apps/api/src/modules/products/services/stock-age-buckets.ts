import type { Prisma } from '@prisma/client';
import { calculateDaysElapsed } from '../../../utils/date.util';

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
  for (const product of products) {
    const days = Math.max(0, calculateDaysElapsed(product.stockInDate ?? product.createdAt, now));
    const bucket = buckets.find((range) => days <= range.max)!;
    const title = product.name || [product.brand, product.model].filter(Boolean).join(' ');
    const name = [
      title,
      ...[product.storage, product.color].filter(
        (part) => part && !title.toLowerCase().includes(part.toLowerCase()),
      ),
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
    items: [...groups.values()].sort(
      (a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'th', { numeric: true }),
    ),
  }));
}
