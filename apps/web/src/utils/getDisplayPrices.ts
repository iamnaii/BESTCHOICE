export interface ProductPriceRow {
  label: string;
  amount: string | number;
  isDefault: boolean;
}

/**
 * Canonical `ProductPrice.label` values — the labels
 * `syncPriceRowsFromColumns` (apps/api) write-through targets when
 * `Product.cashPrice`/`installmentPrice`/`financePrice` (columns, source of truth) change.
 * A price row with one of these labels is not an independent editable row —
 * it mirrors a column and must be edited via `PATCH /products/:id` instead
 * of the generic `/products/:id/prices` CRUD (Task 13, StockPage
 * PriceManagementModal column-awareness).
 */
export const CASH_LABEL = 'ราคาเงินสด';
export const INSTALLMENT_LABEL = 'ราคาผ่อน BESTCHOICE';
/** แถวสำเนาของ `Product.financePrice` — ขึ้นต้น `ราคาผ่อน` แต่ไม่ใช่ราคาผ่อน BESTCHOICE ห้ามอ่านผ่าน prefix fallback */
export const FINANCE_LABEL = 'ราคาผ่อนไฟแนนซ์';
export const CANONICAL_PRICE_LABELS = [CASH_LABEL, INSTALLMENT_LABEL, FINANCE_LABEL] as const;

export interface ProductForDisplay {
  cashPrice?: string | number | null;
  installmentPrice?: string | number | null;
  financePrice?: string | number | null;
  prices: ProductPriceRow[];
}

export interface DisplayPrices {
  cash: number | null;
  installment: number | null;
}

function pickFromPrices(prices: ProductPriceRow[], exactLabel: string, prefix: string): number | null {
  const exact = prices.find((p) => p.label === exactLabel);
  if (exact) return Number(exact.amount);
  const prefixMatch = prices.find((p) => p.label.startsWith(prefix) && p.label !== FINANCE_LABEL);
  if (prefixMatch) return Number(prefixMatch.amount);
  return null;
}

export function getDisplayPrices(product: ProductForDisplay): DisplayPrices {
  const cash =
    product.cashPrice != null
      ? Number(product.cashPrice)
      : pickFromPrices(product.prices, CASH_LABEL, CASH_LABEL);

  const installment =
    product.installmentPrice != null
      ? Number(product.installmentPrice)
      : pickFromPrices(product.prices, INSTALLMENT_LABEL, 'ราคาผ่อน');

  return { cash, installment };
}

/**
 * Non-positive (0 / '' / negative / NaN) column value treated as "absent".
 * Exported so callers can independently check "is this raw column actually positive"
 * — e.g. ProductDetailPage/index.tsx compares this against `getPositiveDisplayPrices`'s
 * result to detect when the displayed price is a fallback (prices[] label match) rather
 * than a real column value (fix-round I1, 2026-08-06).
 */
export function normalizePositive(v?: string | number | null): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * B0 fix-round-1 (reviewer Important finding): `getDisplayPrices` guards its
 * column read with `!= null` only — a column that is exactly `0` (or `''` /
 * negative) is "not null", so it short-circuits straight past the
 * `pickFromPrices` label-chain lookup ('ราคาผ่อน BESTCHOICE' / 'ราคาเงินสด')
 * to whatever the caller does next, silently skipping a real label match.
 *
 * This wrapper normalizes non-positive columns to `null` BEFORE calling
 * `getDisplayPrices`, so the label-chain fallback still runs exactly as it
 * did before columns existed. Callers that need "real money or nothing" (the
 * contract-pricing hook, the product-select price display) should use this
 * instead of calling `getDisplayPrices` directly with raw column values.
 */
export function getPositiveDisplayPrices(product: ProductForDisplay): DisplayPrices {
  return getDisplayPrices({
    cashPrice: normalizePositive(product.cashPrice),
    installmentPrice: normalizePositive(product.installmentPrice),
    prices: product.prices,
  });
}

/** GFIN stock/detail/POS share the product's canonical base and the same BC fallback. */
export function getGfinSalePrice(product: ProductForDisplay): number | null {
  return normalizePositive(product.financePrice) ??
    normalizePositive(getPositiveDisplayPrices(product).installment);
}
