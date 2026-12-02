import { productCatalog } from './product-catalog';

export type OwnerIntakeCategory = 'PHONE' | 'TABLET' | 'UNKNOWN';
/** `TOOLTIFY_HISTORY`: a verified old-system receipt (no product, document, supplier or link). */
export type OwnerIntakeSource =
  | 'SUPPLIER'
  | 'TRADE_IN'
  | 'TRANSFER'
  | 'DIRECT_STOCK'
  | 'TOOLTIFY_HISTORY';

export interface OwnerIntakeVariant {
  brand: string;
  model: string;
  storage: string | null;
  color: string | null;
}

export interface OwnerIntakeRow extends OwnerIntakeVariant {
  id: string;
  productId: string;
  receivedAt: string;
  unitCost: number;
  supplierId: string | null;
  supplierName: string | null;
  identifierSuffix: string | null;
  category: OwnerIntakeCategory;
  branchId: string;
  branchName: string;
  source: OwnerIntakeSource;
  documentNumber: string;
  href: string;
}

export interface OwnerIntake {
  date: string;
  asOf: string;
  counts: { total: number; phones: number; tablets: number; unknown: number } | null;
  costSummary: {
    totalCost: number;
    suppliers: { key: string; name: string; quantity: number; totalCost: number }[];
    variants: (OwnerIntakeVariant & { quantity: number; totalCost: number })[];
  } | null;
  transfers: number | null;
  rows: OwnerIntakeRow[];
  totalRows: number;
  page: number;
  limit: number;
  failedSources: OwnerIntakeSource[];
  branches: { id: string; name: string }[];
}

export type OwnerHomeIntake = OwnerIntake;

/** An exact model in the same catalogue used by the buying form establishes the device type. */
export function tradeInCatalogCategory(
  brand: string,
  model: string,
): 'PHONE_USED' | 'TABLET' | null {
  const normalized = (value: string) => value.trim().toLowerCase();
  const catalog = productCatalog.find((entry) => normalized(entry.brand) === normalized(brand));
  const match = catalog?.models.find((entry) => normalized(entry.name) === normalized(model));
  return match ? (match.category === 'TABLET' ? 'TABLET' : 'PHONE_USED') : null;
}
