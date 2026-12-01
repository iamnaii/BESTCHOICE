import { productCatalog } from './product-catalog';

export type OwnerIntakeCategory = 'PHONE' | 'TABLET' | 'UNKNOWN';
export type OwnerIntakeSource = 'SUPPLIER' | 'TRADE_IN' | 'TRANSFER';

export interface OwnerIntakeRow {
  id: string;
  productId: string;
  receivedAt: string;
  brand: string;
  model: string;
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
