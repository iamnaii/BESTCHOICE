import type { SupplierLinkDecision, StockSupplierLink } from './supplier-link';
import type { DeviceOrigin, ProductStatus } from '@prisma/client';
import type { ParsedSale } from '../../modules/imported-sales/tooltify-sales-parser';
import type { StockProductCategory } from '../../modules/imported-sales/tooltify-stock-parser';

export type FileRef = {
  path: string;
  sha256: string;
  kind: 'STOCK_SNAPSHOT' | 'SALES' | 'ENRICHMENT';
  storeKey: string;
  branchId: string | null;
  reportFrom: string | null;
  reportTo: string | null;
};

export type SourceRef = { fileSha256: string; sheet: string; row: number; storeKey: string };
export type ImportIssue = {
  code: string;
  source: SourceRef | null;
  message: string;
  kind?: 'STOCK' | 'SALES';
  stockDelta?: NullableStockTotals;
};
export type Disposition = 'CREATE' | 'MATCH' | 'CONFLICT' | 'EXCLUDE';

export type InputManifest = {
  version: 1;
  cutoverAt: string;
  companyCode: 'SHOP';
  files: FileRef[];
  copies?: { path: string; sha256: string }[];
  decisionsSha256: string;
  canonicalSetId: string;
  history?: { branchId: string; reportFrom: string; reportTo: string; evidenceRef: string }[];
};

export type ApplyReceipt = {
  batchId: string;
  created: number;
  matched: number;
  excluded: number;
  status: 'APPLIED' | 'FAILED';
};

export type SourceDecision = {
  fileSha256: string;
  sourceRows: number[];
  reason: string;
  evidenceRef: string;
} & (
  | {
      action: 'SELECT_SNAPSHOT';
      branchId: string;
      storeKey: string;
      asOf: string;
      summaryCostBasis?: 'EXTENDED' | 'PER_UNIT';
    }
  | {
      action: 'SELECT_SALES';
      branchId: string;
      storeKey: string;
      reportFrom: string;
      reportTo: string;
    }
  | { action: 'ZERO_SALES'; branchId: string; reportFrom: string; reportTo: string }
  | ({ action: 'RECONCILE_BILL_COUNT' } & BillCountBridge)
  // Evidence confirms both desiredStatus and that source importedAt is the unit's stockInDate.
  | {
      action: 'RESOLVE_STOCK';
      reviewedArchivedTargetIds?: string[];
      zeroPriceGift?: true;
      accessoryCompatibility?: { brand: string; model: string };
      supplier?: SupplierLinkDecision;
      desiredStatus: 'IN_STOCK' | 'QC_PENDING';
      deviceOrigin: DeviceOrigin | null;
      pricing: StockPricingDecision;
    }
  | {
      action: 'MAP_ACCESSORY_UNITS';
      sku: string;
      checkedQuantity: number;
      assignments: { row: number; targetId: string | null }[];
    }
  | {
      action: 'MAP_STOCK_ITEM';
      expectedBarcode: string;
      expectedName: string;
      expectedCategory: '';
      category: 'TABLET' | 'ACCESSORY';
    }
  | {
      action: 'RETAIN_LEGACY_SALE';
      expectedBarcode: string;
      expectedName: string;
      expectedCategory: string;
    }
  | { action: 'REPORT_DUPLICATE'; keepRow: number }
  | { action: 'EXCLUDE_FILE'; reportedUnitsPerRow?: 1; summaryCostBasis?: 'PER_UNIT' | 'EXTENDED' }
  | { action: 'EXCLUDE_ROW'; reportedUnitsPerRow?: 1 }
  | { action: 'DISTINCT_UNITS' | 'UNRESOLVED' }
);

export type StockPriceColumns = Pick<
  CanonicalStockUnit,
  'cashPrice' | 'installmentPrice' | 'financePrice'
>;
export type StockPricingDecision =
  | ({ mode: 'EXPLICIT' } & StockPriceColumns)
  // Preserve evidenced intake cash; resolve both installment bases from the current exact master.
  | { mode: 'MASTER_INSTALLMENTS'; cashPrice: string | null }
  | { mode: 'TEMPLATE' };
export type SourceDecisions = { entries: SourceDecision[] };

export type ExcludedSource = CanonicalSalesResult['excluded'][number];
export type StockTotals = { units: number; cost: string };
export type NullableStockTotals = { units: number | null; cost: string | null };
export type SalesGroup<T> = { month: string; channel: string; branchId: string; totals: T };
export type StockGroup<T> = {
  branchId: string;
  kind: 'DEVICE' | 'ACCESSORY';
  skuHash: string | null;
  totals: T;
};
type SourceSummary<T, G> = {
  reported: T | null;
  detail: T | null;
  delta: T | null;
  groups: G[] | null;
  evidenceFileSha256s: string[];
};
export type BillCountBridge = {
  fileSha256: string;
  reportedBills: number;
  distinctDetailBills: number;
  zeroLineHeaderRows: number[];
  repeatedEventHeaderRows: number[];
};
export type SalesSourceSummary = {
  kind: 'SALES';
  billCountBridges?: BillCountBridge[];
} & SourceSummary<NullableGrossSalesTotals, SalesGroup<NullableGrossSalesTotals>>;
export type StockSourceSummary = { kind: 'STOCK' } & SourceSummary<
  NullableStockTotals,
  StockGroup<NullableStockTotals>
>;
type SalesHistoryRange = { branchId: string; reportFrom: string; reportTo: string };
export type ReconciliationSnapshot = {
  history?: SalesHistoryRange[];
  version: 1;
  cannotVerifySource: boolean;
  files: { fileSha256: string; branchId: string | null }[];
  source: SalesSourceSummary | StockSourceSummary | null;
  exclusions: { reason: ExcludedSource['reason']; lines: number }[];
  adjustments: EconomicAggregate | null;
  uniquePhysicalRows: number | null;
  expectedTargetsHash: string;
  expectedReceiptsHash: string;
  canonical: EconomicAggregate;
};
export type EconomicAggregate =
  | { kind: 'SALES'; totals: GrossSalesTotals; groups: SalesGroup<GrossSalesTotals>[] }
  | { kind: 'STOCK'; totals: StockTotals; groups: StockGroup<StockTotals>[] };
export type CanonicalInput = {
  manifest: InputManifest;
  decisions: SourceDecisions;
  codeRevision: string;
  expectedDbIdentity: string;
  uniquePhysicalRows?: number;
  /** Aggregate inspection, validateManifest and parser/canonicalizer issues before planning. */
  issues: ImportIssue[];
  excluded: ExcludedSource[];
} & (
  | {
      kind: 'STOCK';
      rows: CanonicalStockUnit[];
      excludedEvidence?: CanonicalStockUnit[];
      sourceSummary?: StockSourceSummary;
    }
  | {
      kind: 'SALES';
      validatedHistory?: SalesHistoryRange[];
      rows: CanonicalSaleLine[];
      excludedEvidence?: CanonicalSaleLine[];
      sourceSummary?: SalesSourceSummary;
    }
);

export type StockResolution = StockPriceColumns & {
  supplierLink?: StockSupplierLink;
  companyId: string | null;
  templateId: string | null;
};
type PlanItemBase = {
  batchId: string;
  sourceKey: string;
  payloadHash: string;
  disposition: Disposition;
  targetId: string | null;
  reason: string | null;
  dependencyFingerprint: string;
  branchId: string;
};
export type PlannedStockItem = PlanItemBase & {
  kind: 'STOCK';
  original: CanonicalStockUnit;
  payload: CanonicalStockUnit;
  resolution: StockResolution;
  decision: Extract<SourceDecision, { action: 'RESOLVE_STOCK' }> | null;
  accessoryMapping: Extract<SourceDecision, { action: 'MAP_ACCESSORY_UNITS' }> | null;
  /**
   * Status of the Product this item creates (CREATE — `importedProductStatus`) or matched as observed
   * at planning (MATCH — an earlier batch may have written the decision status itself). null = CONFLICT.
   * The reconciliation snapshot expects this value, so CREATE and MATCH both reconcile.
   */
  targetStatus: ProductStatus | null;
};
export type PlannedSalesItem = PlanItemBase & {
  kind: 'SALES';
  payload: CanonicalSaleLine;
  multiplicityEvidence?: SourceDecision;
};
export type PlannedItem = PlannedStockItem | PlannedSalesItem;
export type TargetWriteResult = {
  targetType: 'PRODUCT' | 'IMPORTED_SALE';
  targetId: string;
  created: boolean;
  afterFingerprint: string;
};
export type PlannedExclusion = ExcludedSource & { receiptKey: string; payloadHash: string };
export type ImportPlan = {
  batchId: string;
  canonicalSetId: string;
  kind: 'STOCK' | 'SALES';
  sourceCutoverAt: string;
  codeRevision: string;
  dbIdentity: string;
  manifestHash: string;
  decisionsHash: string;
  planHash: string;
  dependencyFingerprint: string;
  items: PlannedItem[];
  excluded: PlannedExclusion[];
  reconciliationSnapshot: ReconciliationSnapshot;
  totals: {
    created: number;
    matched: number;
    conflicts: number;
    excluded: number;
    stockCost: string;
    sales: GrossSalesTotals | null;
  };
  issues: ImportIssue[];
};

export type DateRange = { start: string; end: string };
export type SectionInspection = {
  label: string;
  headerRow: number;
  columns: string[];
  declaredRowCount: number | null;
  sourceRowCount: number;
};
export type FileInspection = {
  sha256: string;
  inputs: { alias: string; pathSha256: string }[];
  byteSize: number;
  kind: FileRef['kind'] | 'UNKNOWN';
  sheet: string;
  declaredRange: DateRange | null;
  actualRange: DateRange | null;
  sections: SectionInspection[];
  sourceRowCount: number;
  billCount: number | null;
  rows: { row: number; occurredAt: string | null }[];
  shopLabelMeaning: 'UNRESOLVED' | null;
  shopLabelGroups: { key: string; rowCount: number; missingLabel: boolean }[];
  issues: ImportIssue[];
};

export type InspectionReport = {
  version: 1;
  files: FileInspection[];
  duplicateRows: {
    kind: 'STOCK_IMEI' | 'SALE_LINE_KEY';
    identical: boolean;
    rows: SourceRef[];
    equalRowGroups: SourceRef[][];
  }[];
  salesOverlaps: {
    fileSha256s: [string, string];
    declaredRange: DateRange | null;
    actualRange: DateRange | null;
  }[];
  issues: ImportIssue[];
};

export type ParseResult<T> = { rows: T[]; issues: ImportIssue[] };

export type CanonicalStockUnit = {
  /** Absent means no source evidence; never infer 100 or erase an existing value. */
  batteryHealth?: number;
  sourceMapping?: Extract<SourceDecision, { action: 'MAP_STOCK_ITEM' }>;
  supplierLabel?: string;
  source: SourceRef;
  sourceKey: string;
  kind: 'DEVICE' | 'ACCESSORY';
  barcode: string;
  category: StockProductCategory;
  deviceOrigin: DeviceOrigin | null;
  name: string;
  brand: string;
  model: string;
  storage: string | null;
  color: string | null;
  cost: string;
  cashPrice: string | null;
  installmentPrice: string | null;
  financePrice: string | null;
  branchId: string;
  sourceStatus: string | null;
  desiredStatus: ProductStatus | null;
  importedAt: string;
  priceEvidence: string | null;
};

export type CanonicalSaleLine = Omit<ParsedSale, 'source' | 'importBatch'> & {
  legacyIdentityEvidence?: Extract<SourceDecision, { action: 'RETAIN_LEGACY_SALE' }>;
  source: SourceRef;
  sourceKey: string;
  sourceStoreKey: string;
  occurrence: number;
};

export type GrossSalesTotals = {
  bills: number;
  lines: number;
  costTotal: string;
  listPrice: string;
  salePrice: string;
  profit: string;
};

// null marks an individual count or amount that the source cannot establish.
export type NullableGrossSalesTotals = {
  [K in keyof GrossSalesTotals]: GrossSalesTotals[K] | null;
};

export type SalesReportResult = ParseResult<CanonicalSaleLine> & {
  gross: {
    billCountBridge?: BillCountBridge;
    reported: NullableGrossSalesTotals | null;
    detail: NullableGrossSalesTotals | null;
    // Reported minus raw detail, before source decisions.
    delta: NullableGrossSalesTotals | null;
  };
  adjustments: {
    label: string;
    source: SourceRef;
    declaredRows: number | null;
    detailRows: number[];
    reported: NullableGrossSalesTotals | null;
  }[];
};

export type CanonicalSalesResult = ParseResult<CanonicalSaleLine> & {
  excluded: {
    source: SourceRef;
    // Absent when the source cannot be linked to one particular canonical occurrence.
    sourceKey: string | null;
    reason: 'IDENTICAL_FILE_COPY' | 'REPORT_DUPLICATE' | 'EXCLUDE_FILE' | 'EXCLUDE_ROW';
  }[];
};

export type MetricDelta = {
  dimensions: Record<string, string | null>;
  values: Record<string, string | number | null>;
};
export type ReconciliationReport = {
  batchId: string;
  kind: 'SALES' | 'STOCK';
  status: string;
  canOpen: boolean;
  issues: string[];
  source: ReconciliationSnapshot['source'];
  adjustments: EconomicAggregate | null;
  canonical: EconomicAggregate;
  target: EconomicAggregate;
  counts: {
    uniquePhysicalRows: number | null;
    inputOccurrences: number | null;
    created: number;
    matched: number;
    excluded: number;
    identicalFileCopies: number;
  };
  deltas: { sourceToCanonical: MetricDelta[] | null; canonicalToTarget: MetricDelta[] };
  sideEffects: Record<string, number>;
};

export type RollbackPlan = {
  operation: 'ROLLBACK';
  completedRollback?: { planHash: string; codeRevision: string };
  batchId: string;
  kind: 'STOCK' | 'SALES';
  status: import('@prisma/client').TooltifyImportStatus;
  manifestHash: string;
  importPlanHash: string;
  importRevision: string;
  codeRevision: string;
  dbIdentity: string;
  receiptHash: string;
  targets: {
    itemId: string;
    targetId: string;
    expectedFingerprint: string;
    currentFingerprint: string | null;
  }[];
  references: Record<string, number>;
  blockers: string[];
  planHash: string;
};

export type RollbackReceipt = Pick<
  RollbackPlan,
  'operation' | 'batchId' | 'planHash' | 'importPlanHash' | 'codeRevision' | 'dbIdentity'
> & {
  status: 'ROLLED_BACK';
  products: number;
  prices: number;
  importedSales: number;
  reversedItems: number;
};
