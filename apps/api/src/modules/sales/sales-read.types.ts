export type SalesReadActor = { id: string; role: string; branchId?: string | null; accessibleCompanies?: readonly string[] };

export interface SalesReadFilters {
  saleType?: string;
  branchId?: string;
  search?: string;
  startDate?: string;
  asOf?: string;
  missingCost?: boolean;
  ownerShopSales?: boolean;
  endDate?: string;
  paymentMethod?: string;
  salespersonId?: string;
  contractStatus?: string;
  includeHistory?: boolean;
  includeVoided?: boolean;
  page?: number;
  limit?: number;
}
