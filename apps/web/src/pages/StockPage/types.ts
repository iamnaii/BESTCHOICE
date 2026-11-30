export interface StockProduct {
  templateTerms?: import('@/pages/ProductDetailPage/utils/resolveQuotes').TemplateTermsJson | null;
  deviceOrigin?: 'THAI' | 'IMPORTED' | null;
  shopWarrantyDays?: number | null;
  effectiveShopWarrantyDays?: number | null;
  warrantyTerms?: string | null;
  id: string;
  name: string;
  brand: string;
  model: string;
  imeiSerial: string | null;
  category: string;
  costPrice: string;
  // B0 column source-of-truth (Task 13) — already returned by GET /products and
  // GET /products/stock (Prisma `include` returns all scalars by default), just
  // not previously typed here.
  cashPrice: string | null;
  installmentPrice: string | null;
  financePrice?: string | null;
  status: string;
  color: string | null;
  storage: string | null;
  accessoryType?: string | null;
  legacyProductCode?: string | null;
  stockGroup?: {
    key: string;
    unitCount: number;
    inStockQuantity: number;
    statuses: string[];
    costPriceMax: string | null;
    cashPriceMax: string | null;
    cashPriceMissingCount: number;
  } | null;
  batteryHealth?: number | null;
  hasBox?: boolean | null;
  warrantyExpired?: boolean | null;
  warrantyExpireDate?: string | null;
  stockInDate?: string | null;
  createdAt?: string;
  branch: { id: string; name: string };
  supplier: { id: string; name: string } | null;
  prices: { id: string; label: string; amount: string; isDefault: boolean }[];
  /** ใบจอง PAID ที่ล็อกเครื่องนี้ (0–1 แถว) — PR 2 */
  lockedByBookings?: { id: string; bookingNumber: string; customer: { name: string } }[];
}

export interface BranchSummary {
  branch: { id: string; name: string };
  total: number;
  inStock: number;
  totalValue: number | null;
}

/** `value` = ผลรวม costPrice — SALES ได้ null จาก server (ไม่มีสิทธิ์ดูต้นทุน) */
export interface AgingBucket {
  items?: { name: string; category: string; quantity: number }[];
  label: string;
  min?: number;
  max?: number;
  count: number;
  value: number | null;
}

export interface BreakdownItem {
  name: string;
  count: number;
  value: number | null;
}

export interface StockDashboard {
  salesAnalytics?: {
    asOf: string;
    comparison?: {throughDay:number;previousMonth:string;current:number;previous:number}|null;
    coverage?: {firstSoldAt:string|null;lastSoldAt:string|null;verifiedThrough:string|null} | null;
    month: string;
    startDate: string;
    nativeIncluded: boolean;
    importedIncluded: boolean;
    unattributedCount: number;
    current: {
      count: number;
      nativeCount: number;
      importedCount: number;
      giftCount: number;
      unknownCount: number;
      revenue: string;
    };
    monthly?: { key: string; count: number; nativeCount: number; importedCount: number; giftCount: number; unknownCount: number; revenue: string }[];
    previous: {
      count: number;
      nativeCount: number;
      importedCount: number;
      giftCount: number;
      unknownCount: number;
      revenue: string;
    };
  };
  stockAging: AgingBucket[];
  actionRequired: {
    inspection: number;
    qcPending: number;
    photoPending: number;
    pendingTransfers: number;
    receivingByBranch?: {branchId:string;count:number}[];
    repossessed: number;
    agingOver90: number;
  };
  valueByStatus: { status: string; count: number; value: number | null }[];
  byCategory: BreakdownItem[];
  byBrand: BreakdownItem[];
  byColor: BreakdownItem[];
  byStorage: BreakdownItem[];
  intakeAnalytics?: { importedIncluded: boolean; coverage: { from: string; to: string }[]; importedCount: number; suppressedOpeningCopies: number };
  stockMovement: { month: string; in: number; out: number }[];
  stockTurnover: {
    avgDaysInStock: number;
    soldThisMonth: number;
    soldLastMonth: number;
    currentStock: number;
  };
  topSellers: { name: string; count: number }[];
  /** costPrice ไม่มีเมื่อ server ตัดต้นทุนออก (SALES) */
  slowMovers: { name: string; days: number; costPrice?: number }[];
  /** null เมื่อ server ตัดต้นทุนออก (SALES) */
  marginOverview: {
    totalCost: number | null;
    totalSell: number;
    totalMargin: number;
    avgMarginPct: number | null;
    avgMarginPerUnit: number;
    itemsWithPrice: number;
  } | null;
}
