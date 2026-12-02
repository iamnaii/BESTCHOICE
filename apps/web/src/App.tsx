import { useLocation } from 'react-router';
import { safeLoginReturnPath } from '@/lib/verification-links';
import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router';
import { useAuth } from '@/contexts/AuthContext';
import ProtectedRoute from '@/components/ProtectedRoute';
import MainLayout from '@/components/layout/MainLayout';
import TicketRedirect from '@/pages/after-sales/TicketRedirect';

// Redirect to a non-router URL (used for static HTML pages served from /public).
function ExternalRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return null;
}

function LiffRedirect({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

// Redirect /accounting/periods → /settings/accounting#periods (preserves hash via window.location.replace).
function PeriodsRedirect() {
  useEffect(() => {
    window.location.replace('/settings/accounting#periods');
  }, []);
  return null;
}

// Extracted (not inlined like most other route role lists) so a regression test can assert
// on it directly — B1 Task 12 fix round 1 [I2]: repo has no route-render-test pattern, this
// is the lightest guard against "roles quietly narrowed back down" without rendering the
// whole <App/>. Kept as a plain string[] (not `as const`) to match ProtectedRoute's
// `roles?: string[]` prop type without a readonly-array/mutable-array TS mismatch.
export const PRODUCT_DETAIL_ROLES = ['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES'];

// Lazy-load all pages (separate chunks, loaded on demand)
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const PrivacyPolicyPage = lazy(() => import('@/pages/PrivacyPolicyPage'));
const DataDeletionPage = lazy(() => import('@/pages/DataDeletionPage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'));
const RegisterInvitePage = lazy(() => import('@/pages/RegisterInvitePage'));
const OwnerHomePage = lazy(() => import('@/pages/OwnerHomePage'));
const OwnerIntakePage = lazy(() => import('@/pages/OwnerHomePage/OwnerIntakePage'));
const ShopHomePage = lazy(() => import('@/pages/ShopHomePage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const BranchesPage = lazy(() => import('@/pages/BranchesPage'));
const SupplierDetailPage = lazy(() => import('@/pages/SupplierDetailPage'));
const ProductCreatePage = lazy(() => import('@/pages/ProductCreatePage'));
const ProductDetailPage = lazy(() => import('@/pages/ProductDetailPage'));

const StickerPrintPage = lazy(() => import('@/pages/StickerPrintPage'));
const CustomersPage = lazy(() => import('@/pages/CustomersPage'));
const CreditChecksPage = lazy(() => import('@/pages/CreditChecksPage'));
const CustomerDetailPage = lazy(() => import('@/pages/CustomerDetailPage'));
const ContactsPage = lazy(() => import('@/pages/ContactsPage'));
const ContactDetailPage = lazy(() => import('@/pages/ContactDetailPage'));
const ContractsPage = lazy(() => import('@/pages/ContractsPage'));
const ContractCreatePage = lazy(() => import('@/pages/ContractCreatePage'));
const ContractDetailPage = lazy(() => import('@/pages/ContractDetailPage'));
const ContractSignPage = lazy(() => import('@/pages/ContractSignPage'));
const ContractTemplatesPage = lazy(() => import('@/pages/ContractTemplatesPage'));
const PaymentsPage = lazy(() => import('@/pages/PaymentsPage'));
const RepossessionsPage = lazy(() => import('@/pages/RepossessionsPage'));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const MigrationPage = lazy(() => import('@/pages/MigrationPage'));
const UsersPage = lazy(() => import('@/pages/UsersPage'));
const UserDetailPage = lazy(() => import('@/pages/UsersPage/UserDetailPage'));
const SettingsLayout = lazy(() =>
  import('@/pages/settings/SettingsLayout').then((m) => ({ default: m.SettingsLayout })),
);
const SettingsIndexRedirect = lazy(() =>
  import('@/pages/settings/SettingsIndexRedirect').then((m) => ({ default: m.SettingsIndexRedirect })),
);
const SettingsCategoryRoute = lazy(() =>
  import('@/pages/settings/SettingsCategoryRoute').then((m) => ({ default: m.SettingsCategoryRoute })),
);
const SettingsItemRoute = lazy(() =>
  import('@/pages/settings/SettingsItemRoute').then((m) => ({ default: m.SettingsItemRoute })),
);
// StickersSettingsPage moved to settings-registry (P2b products migration)
// CollectionsSettingsPage moved to settings-registry (P2b comms migration)
const GeneralSettingsPage = lazy(() => import('@/pages/SettingsPage/GeneralSettingsPage'));
const DocumentConfigPage = lazy(() => import('@/pages/DocumentConfigPage'));
// SP5 — SHOP-side additions
// P2-SP4 — การจอง / มัดจำ (SHOP-side reservation)
const StoreAppointmentsPage = lazy(() => import('@/pages/StoreAppointmentsPage'));
const PublicAppointmentPage = lazy(() => import('@/pages/PublicAppointmentPage'));
const BookingsPage = lazy(() => import('@/pages/BookingsPage'));
const AuditLogsPage = lazy(() => import('@/pages/AuditLogsPage'));
const FinancialAuditPage = lazy(() => import('@/pages/FinancialAuditPage'));
const PaymentCsvImportPage = lazy(() => import('@/pages/PaymentCsvImportPage'));
const POSPage = lazy(() => import('@/pages/POSPage'));
const SalesHistoryPage = lazy(() => import('@/pages/SalesHistoryPage'));
const ParcelLabelPage = lazy(() => import('@/pages/ParcelLabelPage'));
const ShopDailyCashPage = lazy(() => import('@/pages/ShopDailyCashPage'));
const ShopPettyCashPage = lazy(() => import('@/pages/ShopPettyCashPage'));
const AfterSalesPage = lazy(() => import('@/pages/AfterSalesPage'));
const AfterSalesNewPage = lazy(() => import('@/pages/AfterSalesNewPage'));
const AfterSalesCasePage = lazy(() => import('@/pages/AfterSalesCasePage'));
const ImportedSalesPage = lazy(() => import('@/pages/ImportedSalesPage'));
// PricingTemplatesPage moved to settings-registry (P2b products migration)
const SuppliersPage = lazy(() => import('@/pages/SuppliersPage'));
const StockOverviewPage = lazy(() => import('@/pages/StockPage/OverviewPage'));
const StockProductsPage = lazy(() => import('@/pages/StockPage/ProductsPage'));
const PurchaseOrdersPage = lazy(() => import('@/pages/PurchaseOrdersPage'));
const QcCenterPage = lazy(() => import('@/pages/QcCenterPage'));
const GoodsReceiptPrintPage = lazy(() => import('@/pages/PurchaseOrdersPage/GoodsReceiptPrintPage'));

const StockTransfersPage = lazy(() => import('@/pages/StockTransfersPage'));
const StockAlertsPage = lazy(() => import('@/pages/StockAlertsPage'));
const StockAdjustmentsPage = lazy(() => import('@/pages/StockAdjustmentsPage'));
const StockCountPage = lazy(() => import('@/pages/StockCountPage'));
const InventoryWorkflowPage = lazy(() => import('@/pages/InventoryWorkflowPage'));
const PriceListPage = lazy(() => import('@/pages/PriceListPage'));
const InspectionPage = lazy(() => import('@/pages/InspectionPage'));
const InspectionDetailPage = lazy(() => import('@/pages/InspectionDetailPage'));
const SystemStatusPage = lazy(() => import('@/pages/SystemStatusPage'));
const DocumentDashboardPage = lazy(() => import('@/pages/DocumentDashboardPage'));
const PDPAPage = lazy(() => import('@/pages/PDPAPage'));
const ReceiptVerifyPage = lazy(() => import('@/pages/ReceiptVerifyPage'));
const CustomerPortalPage = lazy(() => import('@/pages/CustomerPortalPage'));
const CreditNoteViewPage = lazy(() => import('@/pages/CreditNoteViewPage'));
const SaleReceiptViewPage = lazy(() => import('@/pages/SaleReceiptViewPage'));
const ContractVerifyPage = lazy(() => import('@/pages/ContractVerifyPage'));
const LiffPayment = lazy(() => import('@/pages/liff/LiffPayment'));
const KioskPage = lazy(() => import('@/pages/kiosk/KioskPage'));
const AttendancePage = lazy(() => import('@/pages/attendance/AttendancePage'));
const MyTimePage = lazy(() => import('@/pages/attendance/MyTimePage'));
const LiffContract = lazy(() => import('@/pages/liff/LiffContract'));
const LiffHistory = lazy(() => import('@/pages/liff/LiffHistory'));
const LiffProfile = lazy(() => import('@/pages/liff/LiffProfile'));
const LiffEarlyPayoff = lazy(() => import('@/pages/liff/LiffEarlyPayoff'));
const LiffFinanceVerify = lazy(() => import('@/pages/liff/LiffFinanceVerify'));
const LiffBranches = lazy(() => import('@/pages/liff/LiffBranches'));
const LiffReceipts = lazy(() => import('@/pages/liff/LiffReceipts'));
const LiffWarranty = lazy(() => import('@/pages/liff/LiffWarranty'));
const LiffNotificationSettings = lazy(() => import('@/pages/liff/LiffNotificationSettings'));
// LineOaSettingsPage moved to settings-registry (P2b comms migration)
const FinanceReceivablePage = lazy(() => import('@/pages/FinanceReceivablePage'));
const FinancePortfolioPage = lazy(() => import('@/pages/FinancePortfolioPage'));
const ExternalFinanceCompanyDetailPage = lazy(
  () => import('@/pages/ExternalFinanceCompanyDetailPage'),
);
const ExpensesPage = lazy(() => import('@/pages/ExpensesPage'));
const ExpenseDetailPage = lazy(() => import('@/pages/ExpenseDetailPage'));
const APAgingPage = lazy(() => import('@/pages/APAgingPage'));
const PaymentVoucherPage = lazy(() => import('@/pages/PaymentVoucherPage'));
const ExpenseDocumentNewPage = lazy(() => import('@/pages/ExpenseDocumentNewPage'));
const ExpenseFavoritesPage = lazy(() => import('@/pages/ExpenseFavoritesPage'));
const RecurringBillsPage = lazy(() => import('@/pages/RecurringBillsPage'));
const ExpenseDailySummaryPage = lazy(() => import('@/pages/ExpenseDailySummaryPage'));
const ProfitLossPage = lazy(() => import('@/pages/ProfitLossPage'));
// CompanySettingsPage moved to settings-registry (kind:'route') — lazy import removed
// SP3 — split /tax-reports into 3 dedicated pages (VAT / WHT / e-Tax)
// VatReportPage / ETaxInvoicePage ยังไม่มี route (ไฟล์หน้ายังอยู่) — ประกาศ lazy ตอนต่อ route
const WhtReportPage = lazy(() =>
  import('@/pages/WhtReportPage').then((m) => ({ default: m.WhtReportPage })),
);
const CommissionsPage = lazy(() => import('@/pages/CommissionsPage'));
const TradeInPage = lazy(() => import('@/pages/TradeInPage'));
const PromotionsPage = lazy(() => import('@/pages/PromotionsPage'));
const AssetsListPage = lazy(() => import('@/pages/assets/AssetsListPage'));
const AssetEntryPage = lazy(() => import('@/pages/assets/AssetEntryPage'));
const AssetDetailPage = lazy(() => import('@/pages/assets/AssetDetailPage'));
const AssetDisposePage = lazy(() => import('@/pages/assets/AssetDisposePage'));
const AssetSchedulePage = lazy(() => import('@/pages/assets/AssetSchedulePage'));
const AssetAuditPage = lazy(() => import('@/pages/assets/AssetAuditPage'));
const AssetPeriodClosePage = lazy(() => import('@/pages/assets/AssetPeriodClosePage'));
const AssetRegisterPage = lazy(() => import('@/pages/assets/AssetRegisterPage'));
const AssetJournalPage = lazy(() => import('@/pages/assets/AssetJournalPage'));
const AssetSummaryReportPage = lazy(() => import('@/pages/assets/AssetSummaryReportPage'));
const AssetTransfersListPage = lazy(() => import('@/pages/transfers/AssetTransfersListPage'));
const DepreciationPage = lazy(() => import('@/pages/depreciation/DepreciationPage'));
const BankAccountsPage = lazy(() => import('@/pages/BankAccountsPage'));
// D1.1.1.4 — AccountRolesPage moved to settings-registry (kind:'route') — lazy import removed
const TodosPage = lazy(() => import('@/pages/TodosPage'));
const UnifiedInboxPage = lazy(() => import('@/pages/UnifiedInboxPage'));
// ChannelSettingsPage moved to settings-registry (P2b comms migration)
const ChatbotFinanceAnalyticsPage = lazy(() => import('@/pages/ChatbotFinanceAnalyticsPage'));
const ChatbotFinanceSessionsPage = lazy(() => import('@/pages/ChatbotFinanceSessionsPage'));
const ChatbotFinanceKnowledgePage = lazy(() => import('@/pages/ChatbotFinanceKnowledgePage'));
const ChatbotFinanceLearningPage = lazy(() => import('@/pages/ChatbotFinanceLearningPage'));
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'));
const WebhooksPage = lazy(() => import('@/pages/WebhooksPage'));
const ChatAnalyticsPage = lazy(() => import('@/pages/ChatAnalyticsPage'));
const CannedResponseAdminPage = lazy(() => import('@/pages/CannedResponseAdminPage'));
const CollectionDashboardPage = lazy(() => import('@/pages/CollectionDashboardPage'));
const CollectionsPage = lazy(() => import('@/pages/CollectionsPage'));
const LettersPage = lazy(() => import('./pages/LettersPage'));
// DunningSettingsPage moved to settings-registry (P2b comms migration)
// SmsTemplatesPage moved to settings-registry (P2b comms migration)
const MonthlyClosePage = lazy(() => import('@/pages/MonthlyClosePage'));
const YearEndClosingPage = lazy(() => import('@/pages/YearEndClosingPage'));
// P3-SP5 — SHOP-side accounting (Trial Balance + P&L scoped to SHOP chart)
const ShopAccountingPage = lazy(() => import('@/pages/ShopAccountingPage'));
const IntercompanySettlementPage = lazy(() => import('@/pages/IntercompanySettlementPage'));
// SP2 — Accounting Reports Gap
const CashFlowPage = lazy(() =>
  import('@/pages/CashFlowPage').then((m) => ({ default: m.CashFlowPage })),
);
const EquityStatementPage = lazy(() =>
  import('@/pages/EquityStatementPage').then((m) => ({ default: m.EquityStatementPage })),
);
const GeneralLedgerPage = lazy(() =>
  import('@/pages/GeneralLedgerPage').then((m) => ({ default: m.GeneralLedgerPage })),
);
// P4-SP1 — Financial report pages
const BalanceSheetPage = lazy(() => import('@/pages/finance/BalanceSheetPage'));
const TrialBalancePage = lazy(() => import('@/pages/finance/TrialBalancePage'));
const GeneralJournalPage = lazy(() => import('@/pages/finance/GeneralJournalPage'));
const AgingReportPage = lazy(() => import('@/pages/finance/AgingReportPage'));
const BadDebtReportPage = lazy(() => import('@/pages/finance/BadDebtReportPage'));
// P4-SP4 — Contract cancellation approval queue + Inter-co report
const ContractCancellationPage = lazy(() => import('@/pages/finance/ContractCancellationPage'));
const IntercompanyReportPage = lazy(() => import('@/pages/finance/IntercompanyReportPage'));
// P4-SP2 — Tax UI pages (finance-tax endpoints + e-receipt config)
const VatPage = lazy(() => import('@/pages/finance/VatPage'));
const WhtPage = lazy(() => import('@/pages/finance/WhtPage'));
const SsoReportPage = lazy(() => import('@/pages/finance/SsoReportPage'));
const WhtAnnualPage = lazy(() => import('@/pages/finance/WhtAnnualPage'));
const ETaxPage = lazy(() => import('@/pages/finance/ETaxPage'));
const VatAutoJournalPage = lazy(() => import('@/pages/finance/VatAutoJournalPage'));
const EReceiptAutoPage = lazy(() => import('@/pages/finance/EReceiptAutoPage'));
const PeakExportPage = lazy(() => import('@/pages/PeakExportPage'));
// IntegrationHubPage + MdmTestPage moved to settings-registry (kind:'route') — lazy imports removed
const MdmDashboardPage = lazy(() => import('@/pages/MdmDashboardPage'));
const RichMenuPage = lazy(() => import('@/pages/RichMenuPage'));
// LineGreetingPage moved to settings-registry (P2b comms migration)
const UserProfilePage = lazy(() => import('@/pages/UserProfilePage'));
const OtherIncomeListPage = lazy(() => import('@/pages/other-income/OtherIncomeListPage'));
const OtherIncomeEntryPage = lazy(() => import('@/pages/other-income/OtherIncomeEntryPage'));
const OtherIncomeViewPage = lazy(() => import('@/pages/other-income/OtherIncomeViewPage'));
const OtherIncomeDailySheetPage = lazy(() => import('@/pages/other-income/OtherIncomeDailySheetPage'));
const OtherIncomePendingApprovalPage = lazy(
  () => import('@/pages/other-income/OtherIncomePendingApprovalPage'),
);
const OtherIncomeTemplatesPage = lazy(() => import('@/pages/other-income/OtherIncomeTemplatesPage'));
const EquityListPage = lazy(() => import('@/pages/equity/EquityListPage'));
const EquityEntryPage = lazy(() => import('@/pages/equity/EquityEntryPage'));
const EquityViewPage = lazy(() => import('@/pages/equity/EquityViewPage'));
const DividendRegisterPage = lazy(() => import('@/pages/equity/DividendRegisterPage'));
// PeriodClosePage ยังไม่มี route (ไฟล์หน้ายังอยู่) — ประกาศ lazy ตอนต่อ route
const TaxDisallowedSummaryPage = lazy(
  () => import('@/pages/accounting/TaxDisallowedSummaryPage'),
);
// SP1 placeholder shell — wraps ComingSoonPage for routes whose real implementations
// land in SP2-SP6. Named export, so use .then() to map to default for lazy().
const ComingSoonPage = lazy(() =>
  import('@/components/ComingSoonPage').then((m) => ({ default: m.ComingSoonPage })),
);

const PageLoader = () => (
  <div className="flex items-center justify-center py-20">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
  </div>
);

const LegacyVerifyPage = lazy(() => import('./pages/LegacyVerifyPage'));
const ExpenseVerifyNumberPage = lazy(() => import('./pages/ExpenseVerifyNumberPage'));

function App() {
  const loginLocation = useLocation();
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto"></div>
          <p className="mt-3 text-[13px] text-muted-foreground">กำลังตรวจสอบผู้ใช้...</p>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public Routes */}
        <Route
          path="/landing"
          element={<LandingPage />}
        />
        <Route
          path="/login"
          element={isAuthenticated ? <Navigate to={safeLoginReturnPath(loginLocation.state?.from, '/')} replace /> : <LoginPage />}
        />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/privacy/data-deletion" element={<DataDeletionPage />} />
        {/* /terms — static HTML in apps/web/public/terms.html (Meta-readable).
            Route here only handles direct user nav; redirects to static file. */}
        <Route
          path="/terms"
          element={<ExternalRedirect to="/terms.html" />}
        />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/register" element={<RegisterInvitePage />} />

        {/* Public Customer Portal (token-based access, no auth) */}
        <Route path="/customer-access/:token" element={<CustomerPortalPage />} />
        <Route path="/verify/contracts/:id" element={<ContractVerifyPage />} />
        <Route path="/verify/:identifier" element={<LegacyVerifyPage />} />
        {/* Public ใบลดหนี้ (Credit Note) viewer — opened from the CN LINE Flex
            message link (receipts-public.controller.ts, token-based, no auth). */}
        <Route path="/cn/:token" element={<CreditNoteViewPage />} />
        {/* Public ใบเสร็จรับเงินขายสด viewer — opened from the shop LINE Flex / QR on paper /
            copied link (sales-receipt-public.controller.ts, token-based, no auth — ก้อน 4). */}
        <Route path="/r/:token" element={<SaleReceiptViewPage />} />

        {/* LIFF Pages (public, opened from LINE) */}
        <Route path="/visit" element={<PublicAppointmentPage />} />
        <Route path="/pay/:token" element={<LiffPayment />} />
        {/* เครื่องตอกบัตรประจำสาขา — สาธารณะ token-gated ไม่มี session (ลงเวลา ก้อน 10) */}
        <Route path="/kiosk" element={<KioskPage />} />
        {/* Bare /liff and unknown /liff/* → redirect to primary LIFF page.
            Guards against Endpoint URL mis-configs and catch-all "*→/" hijacking
            LIFF traffic into ProtectedRoute. */}
        <Route path="/liff" element={<LiffRedirect to="/liff/contract" />} />
        {/* Shorthand aliases for rich-menu LIFF URIs (https://liff.line.me/<id>/contract).
            LINE rewrites them via liff.state so the landing pathname is the bare sub-path. */}
        <Route path="/contract" element={<LiffRedirect to="/liff/contract" />} />
        <Route path="/history" element={<LiffRedirect to="/liff/history" />} />
        <Route path="/early-payoff" element={<LiffRedirect to="/liff/early-payoff" />} />
        <Route path="/liff/contract" element={<LiffContract />} />
        {/* Task 19: /liff/register (ผูก LINE การเงินด้วยเบอร์อย่างเดียว ไม่มี OTP) ปิดแล้ว — URL เดิมยังถูกชี้มา
            (หน้า LIFF เก่า · ข้อความ OA SHOP · คู่มือ Endpoint) จึงพาไปหน้ายืนยัน OTP โดยคง query + hash
            (callback ของ LINE Login / src= ของแคมเปญ) · API liff/register/lookup|confirm ตอบ 410 */}
        <Route path="/liff/register" element={<LiffRedirect to="/liff/finance-verify" />} />
        <Route path="/liff/history" element={<LiffHistory />} />
        <Route path="/liff/profile" element={<LiffProfile />} />
            <Route path="/liff/early-payoff" element={<LiffEarlyPayoff />} />
        <Route path="/liff/finance-verify" element={<LiffFinanceVerify />} />
        <Route path="/liff/branches" element={<LiffBranches />} />
        <Route path="/liff/receipts" element={<LiffReceipts />} />
        {/* ประกันของฉัน — ลูกค้าเปิดจาก LINE OA ร้าน (ช่อง SHOP) ครอบทั้งขายสด/ไฟแนนซ์นอก/ผ่อน */}
        <Route path="/liff/warranty" element={<LiffWarranty />} />
        <Route path="/liff/notifications" element={<LiffNotificationSettings />} />
        <Route path="/liff/debug" element={<div style={{padding:20,fontFamily:'var(--font-sans)'}}>
          <h2>LIFF Debug</h2>
          <p>pathname: {window.location.pathname}</p>
          <p>search: {window.location.search}</p>
          <p>href: {window.location.href}</p>
          <p>time: {new Date().toISOString()}</p>
        </div>} />
        {/* Unknown /liff/* sub-paths fall back to primary LIFF page (not catch-all "*→/"). */}
        <Route path="/liff/*" element={<LiffRedirect to="/liff/contract" />} />


        {/* Keep old chat bookmarks working without mounting the retired page/layout. */}
        <Route path="/chat" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES']}><Navigate to="/inbox" replace /></ProtectedRoute>} />

        {/* Protected Admin Routes */}
        <Route
          element={
            <ProtectedRoute>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/owner-home" element={<ProtectedRoute roles={['OWNER']}><OwnerHomePage /></ProtectedRoute>} />
          <Route path="/owner-home/intake" element={<ProtectedRoute roles={['OWNER']}><OwnerIntakePage /></ProtectedRoute>} />
          <Route path="/shop/overview" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES', 'FINANCE_MANAGER', 'ACCOUNTANT']}><ShopHomePage /></ProtectedRoute>} />
          <Route
            path="/branches"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <BranchesPage />
              </ProtectedRoute>
            }
          />
          {/* Redirect old unified inventory page */}
          <Route path="/inventory" element={<Navigate to="/stock" replace />} />

          {/* จัดซื้อ (Purchasing) */}
          <Route
            path="/purchase-orders"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <PurchaseOrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/purchase-orders/qc"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <QcCenterPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/purchase-orders/:id/goods-receivings/:receivingId/print"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <GoodsReceiptPrintPage />
              </ProtectedRoute>
            }
          />
          {/* คลังสินค้า (Warehouse) */}
          <Route
            path="/stock"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}>
                <StockOverviewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock/products"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}>
                <StockProductsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/products" element={<Navigate to="/stock/products" replace />} />
          <Route
            path="/stock/transfers"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <StockTransfersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock/alerts"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <StockAlertsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock/adjustments"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <StockAdjustmentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock/count"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <StockCountPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock/workflow"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES']}>
                <InventoryWorkflowPage />
              </ProtectedRoute>
            }
          />
          <Route path="/stock/branch-receiving" element={<Navigate to="/stock/transfers?view=incoming" replace />} />

          {/* ราคาและเรทผ่อน — ทุกตำแหน่งที่ทำงานหน้าร้าน รวมพนักงานขาย (สเปค 2026-11-19 ข้อ 6) */}
          <Route
            path="/prices"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}>
                <PriceListPage />
              </ProtectedRoute>
            }
          />

          {/* ตรวจสอบสินค้า (Inspections) */}
          <Route
            path="/inspections"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES']}>
                <InspectionPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inspections/:id"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES']}>
                <InspectionDetailPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/suppliers"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <SuppliersPage />
              </ProtectedRoute>
            }
          />

          {/* Detail pages with role-based access */}
          <Route
            path="/suppliers/:id"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <SupplierDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/products/create"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <ProductCreatePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/products/:id"
            element={
              <ProtectedRoute roles={PRODUCT_DETAIL_ROLES}>
                <ProductDetailPage />
              </ProtectedRoute>
            }
          />

          <Route path="/stickers" element={<StickerPrintPage />} />
          <Route path="/pos" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES']}><POSPage /></ProtectedRoute>} />
          <Route path="/sales" element={<SalesHistoryPage />} />
          {/* ใบปะหน้าพัสดุจากใบขาย (A6 · 2026-10-22) — role เดียวกับ /sales (API scope สาขาเอง) */}
          <Route path="/sales/:id/parcel-label" element={<ParcelLabelPage />} />
          <Route path="/shop/daily-cash" element={<ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'BRANCH_MANAGER', 'SALES']}><ShopDailyCashPage /></ProtectedRoute>} />
          {/* เงินสดย่อยหน้าร้าน S11-1106 (ข้อ 20.2 · 2026-10-18) — เติม/คืน OWNER+FM · ดู ACCOUNTANT/VIEWER */}
          <Route path="/shop/petty-cash" element={<ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'VIEWER']}><ShopPettyCashPage /></ProtectedRoute>} />
          <Route path="/after-sales" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}><AfterSalesPage /></ProtectedRoute>} />
          <Route path="/after-sales/new" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES']}><AfterSalesNewPage /></ProtectedRoute>} />
          <Route path="/after-sales/:id" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}><AfterSalesCasePage /></ProtectedRoute>} />
          <Route path="/imported-sales" element={<ImportedSalesPage />} />
          <Route path="/todos" element={<TodosPage />} />
          <Route path="/attendance" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}><AttendancePage /></ProtectedRoute>} />
          {/* เวลาทำงานของฉัน (ก้อน 10 D3) — ทุก role อ่านของตัวเอง (API GET /attendance/me) */}
          <Route path="/attendance/me" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}><MyTimePage /></ProtectedRoute>} />
          {/* เส้นทางเดียว (roomId เป็น optional segment) — สองเส้นทางแยกทำให้หน้าถูก mount ใหม่ทุกครั้งที่เปิดห้อง:
              ตัวกรอง/มุมมอง/ฟองส่งไม่สำเร็จหาย และ socket ต่อใหม่ทุกคลิก */}
          <Route path="/inbox/:roomId?" element={<ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES']}><UnifiedInboxPage /></ProtectedRoute>} />
          {/* P2b — channels moved to /settings/comms/channels */}
          <Route path="/settings/channels" element={<Navigate to="/settings/comms/channels" replace />} />
          <Route path="/settings/payment-methods" element={<Navigate to="/settings/finance/payment-methods" replace />} />
          {/* P2b — stickers moved to /settings/products/stickers */}
          <Route path="/settings/stickers" element={<Navigate to="/settings/products/stickers" replace />} />
          {/* P2b — collections moved to /settings/comms/collections */}
          <Route path="/settings/collections" element={<Navigate to="/settings/comms/collections" replace />} />
          <Route path="/settings/general" element={<ProtectedRoute roles={['OWNER']}><GeneralSettingsPage /></ProtectedRoute>} />
          <Route path="/settings/document-config" element={<ProtectedRoute roles={['OWNER']}><DocumentConfigPage /></ProtectedRoute>} />
          <Route path="/chatbot-finance" element={<ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER']}><ChatbotFinanceAnalyticsPage /></ProtectedRoute>} />
          <Route path="/chatbot-finance/sessions" element={<ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}><ChatbotFinanceSessionsPage /></ProtectedRoute>} />
          <Route path="/chatbot-finance/knowledge" element={<ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER']}><ChatbotFinanceKnowledgePage /></ProtectedRoute>} />
          <Route path="/chatbot-finance/learning" element={<ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER']}><ChatbotFinanceLearningPage /></ProtectedRoute>} />
          <Route path="/customers" element={<CustomersPage />} />
          {/* คิวผลตรวจเครดิต — roles ตรงกับ 4 บทบาทที่มีเมนูพาไป (ฝ่ายบัญชีไม่มีเมนู
              จึงไม่ใส่ ไม่งั้นเป็น route ที่เข้าได้แต่หาทางเข้าไม่เจอ และถ้าพิมพ์ URL เองก็โดน
              MainLayout เด้ง). ตัดสินผลได้เฉพาะ OWNER/BM/FM — หน้าซ่อนปุ่มเองตาม role */}
          <Route
            path="/credit-checks"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES']}>
                <CreditChecksPage />
              </ProtectedRoute>
            }
          />
          <Route path="/customers/:id" element={<CustomerDetailPage />} />
          <Route path="/contacts" element={<ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}><ContactsPage /></ProtectedRoute>} />
          <Route path="/contacts/:id" element={<ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}><ContactDetailPage /></ProtectedRoute>} />
          {/* วิซาร์ดรับลูกค้าถูกถอดออก — ทับซ้อนกับโมดัล "เพิ่มลูกค้าใหม่" ใน /customers
              + การตรวจเครดิตที่ /credit-checks. คง redirect ไว้กันลิงก์เก่าตาย */}
          <Route path="/customer-intake" element={<Navigate to="/customers?new=1" replace />} />
          <Route path="/contracts" element={<ContractsPage />} />
          <Route
            path="/contracts/create"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES']}>
                <ContractCreatePage />
              </ProtectedRoute>
            }
          />
          <Route path="/contracts/:id" element={<ContractDetailPage />} />
          <Route path="/contracts/:id/sign" element={<ContractSignPage />} />
          <Route
            path="/contract-templates"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <ContractTemplatesPage />
              </ProtectedRoute>
            }
          />
          <Route path="/payments" element={<PaymentsPage />} />
          <Route
            path="/finance-receivable"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <FinanceReceivablePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance-portfolio"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <FinancePortfolioPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/external-finance-companies/:id"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ExternalFinanceCompanyDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/new"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ExpenseDocumentNewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/favorites"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ExpenseFavoritesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/recurring-bills"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <RecurringBillsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/daily-summary"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ExpenseDailySummaryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/ap-aging"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <APAgingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/:id/voucher"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <PaymentVoucherPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/verify-number/:number"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ExpenseVerifyNumberPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/verify/:id"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ExpenseDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses/:id"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ExpenseDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/expenses"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ExpensesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/commissions"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'SALES']}>
                <CommissionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/payments/import-csv"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <PaymentCsvImportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/document-dashboard"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER']}>
                <DocumentDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pdpa"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <PDPAPage />
              </ProtectedRoute>
            }
          />
          <Route path="/receipts" element={<Navigate to="/payments?tab=receipts" replace />} />
          <Route path="/receipts/verify/:receiptNumber" element={<ReceiptVerifyPage />} />
          {/* /overdue → /collections (Task 18 of 2026-04-25-collections-ui-p1).
              Old route kept as a redirect so external bookmarks/LINE links keep
              working. MigrationBanner on /collections nudges users to update. */}
          <Route path="/overdue" element={<Navigate to="/collections" replace />} />
          <Route path="/overdue/*" element={<Navigate to="/collections" replace />} />
          <Route
            path="/collections"
            element={
              <ProtectedRoute
                roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}
              >
                <CollectionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/letters"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}>
                <LettersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/collection-dashboard"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'BRANCH_MANAGER']}>
                <CollectionDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="/appointments" element={<ProtectedRoute roles={['OWNER','BRANCH_MANAGER','SALES']}><StoreAppointmentsPage /></ProtectedRoute>} />
          {/* SP5 — SHOP-side additions */}
          {/* P2-SP4 — การจอง / มัดจำ */}
          <Route
            path="/bookings"
            element={
              <ProtectedRoute
                roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}
              >
                <BookingsPage />
              </ProtectedRoute>
            }
          />
          {/* หน้าเก่าของ /insurance* + /defect-exchange ถูกถอดออกแล้ว (after-sales hub PR 2, Task 13)
              — เหลือแค่ redirect กันลิงก์เก่าตาย ไม่มี ProtectedRoute ครอบ เพราะปลายทาง /after-sales
              มี ProtectedRoute ของตัวเองอยู่แล้ว */}
          <Route path="/insurance" element={<Navigate to="/after-sales" replace />} />
          <Route path="/insurance/new" element={<Navigate to="/after-sales/new" replace />} />
          <Route
            path="/insurance/warranty-check"
            element={<Navigate to="/after-sales?check=1" replace />}
          />
          <Route
            path="/insurance/exchange-request/new"
            element={<Navigate to="/after-sales/new" replace />}
          />
          <Route
            path="/insurance/exchange-requests"
            element={<Navigate to="/after-sales?tab=AWAITING_APPROVAL" replace />}
          />
          <Route path="/defect-exchange" element={<Navigate to="/after-sales" replace />} />
          {/* /insurance/:id (ลิงก์ใบซ่อมเก่า) → เคสหลังการขายที่ผูกใบซ่อมนั้น — หน้าใบซ่อมเดิมถูกถอดใน
              PR 4 (ใบซ่อมทุกใบมีเคสผูกแล้ว + พ้นกำหนด ≥2 รุ่น deploy ของสเปกข้อ 11) */}
          <Route
            path="/insurance/:id"
            element={
              <ProtectedRoute
                roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES', 'ACCOUNTANT']}
              >
                <TicketRedirect />
              </ProtectedRoute>
            }
          />
          <Route
            path="/repossessions"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <RepossessionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/slip-review" element={<Navigate to="/payments?tab=slip-review" replace />} />
          <Route
            path="/reports"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profit-loss"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ProfitLossPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/users"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <UsersPage />
              </ProtectedRoute>
            }
          />
          <Route path="/users/new" element={<ProtectedRoute roles={['OWNER']}><UserDetailPage /></ProtectedRoute>} />
          <Route path="/users/:id" element={<ProtectedRoute roles={['OWNER']}><UserDetailPage /></ProtectedRoute>} />
          <Route
            path="/settings"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <SettingsIndexRedirect />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/:categoryId"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <SettingsLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<SettingsCategoryRoute />} />
            <Route path=":itemId" element={<SettingsItemRoute />} />
          </Route>
          <Route path="/settings/interest-config" element={<Navigate to="/settings/finance/interest" replace />} />
          {/* P2b — pricing-templates moved to /settings/products/pricing */}
          <Route path="/settings/pricing-templates" element={<Navigate to="/settings/products/pricing" replace />} />
          <Route path="/settings/gfin-rates" element={<Navigate to="/settings/finance/gfin" replace />} />
          <Route
            path="/audit-logs"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <AuditLogsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/financial-audit"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <FinancialAuditPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/monthly-close"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <MonthlyClosePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/year-end-closing"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <YearEndClosingPage />
              </ProtectedRoute>
            }
          />
          {/* ส่วนของผู้ถือหุ้น (Equity) — CRITICAL: /new ก่อน /:id */}
          <Route
            path="/finance/equity"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <EquityListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/equity/new"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <EquityEntryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/equity/:id/edit"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <EquityEntryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/equity/:id"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <EquityViewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/dividend-register"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <DividendRegisterPage />
              </ProtectedRoute>
            }
          />
          {/* P3-SP5 — SHOP-side accounting (Trial Balance + P&L) */}
          <Route
            path="/shop/accounting"
            element={
              <ProtectedRoute
                roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'VIEWER']}
              >
                <ShopAccountingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/accounting/intercompany"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <IntercompanySettlementPage />
              </ProtectedRoute>
            }
          />
          {/* SP2 — Accounting Reports Gap */}
          <Route
            path="/finance/cash-flow"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <CashFlowPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/equity-statement"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <EquityStatementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/general-ledger"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <GeneralLedgerPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/trial-balance"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <TrialBalancePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/system-status"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <SystemStatusPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/migration"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <MigrationPage />
              </ProtectedRoute>
            }
          />
          {/* P2b — line-oa moved to /settings/comms/line-oa */}
          <Route path="/settings/line-oa" element={<Navigate to="/settings/comms/line-oa" replace />} />
          {/* P4-SP2 — Tax UI (finance-tax endpoints replace SP3 placeholders) */}
          <Route
            path="/finance/vat"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <VatPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/wht"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <WhtPage />
              </ProtectedRoute>
            }
          />
          {/* ภ.ง.ด.1 รายพนักงาน + export XLSX — เดิม lazy-import ไว้แต่ไม่เคยต่อ
              route ทำให้กดจาก UI ไม่ได้เลย (payroll-shop-side design §8) */}
          <Route
            path="/finance/wht-report"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <WhtReportPage />
              </ProtectedRoute>
            }
          />
          {/* Payroll round 2 (2026-08-06) — สปส.1-10 + ภ.ง.ด.1ก/50 ทวิ */}
          <Route
            path="/finance/sso-report"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <SsoReportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/wht-annual"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <WhtAnnualPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/e-tax"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ETaxPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/vat-auto-journal"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <VatAutoJournalPage />
              </ProtectedRoute>
            }
          />
          {/* P2b — e-Tax moved to /settings/accounting/e-tax */}
          <Route path="/settings/e-tax-config" element={<Navigate to="/settings/accounting/e-tax" replace />} />
          {/* Backwards-compat: legacy /tax-reports → /finance/vat */}
          <Route path="/tax-reports" element={<Navigate to="/finance/vat" replace />} />
          {/* P2b — companies moved to /settings/company/entities */}
          <Route path="/settings/companies" element={<Navigate to="/settings/company/entities" replace />} />
          {/* P2b — dunning moved to /settings/comms/dunning */}
          <Route path="/settings/dunning" element={<Navigate to="/settings/comms/dunning" replace />} />
          {/* P2b — sms-templates moved to /settings/comms/sms */}
          <Route path="/settings/sms-templates" element={<Navigate to="/settings/comms/sms" replace />} />
          {/* P2b — PEAK sync moved to /settings/accounting/peak-sync */}
          <Route path="/settings/peak-sync" element={<Navigate to="/settings/accounting/peak-sync" replace />} />
          <Route
            path="/finance/peak-export"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <PeakExportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/trade-in"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'SALES']}>
                <TradeInPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/promotions"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <PromotionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetsListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/new"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetEntryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/:id/edit"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetEntryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/transfers"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetTransfersListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/register"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetRegisterPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/journal"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetJournalPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/summary-report"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetSummaryReportPage />
              </ProtectedRoute>
            }
          />
          {/* Asset hub ปิดงวด tab — read-only depreciation-vs-period checklist.
              Roles mirror /expenses/periods/overview (OWNER/FM/ACC — no BM). */}
          <Route
            path="/assets/period-close"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetPeriodClosePage />
              </ProtectedRoute>
            }
          />
          {/* Moved under the asset hub (2026-08-10 tab mockup) so the sidebar
              "สินทรัพย์" item stays highlighted; /depreciation redirects below. */}
          <Route
            path="/assets/depreciation"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <DepreciationPage />
              </ProtectedRoute>
            }
          />
          {/* CRITICAL: /assets/audit must come BEFORE /assets/:id (static-before-dynamic) */}
          {/* Roles intentionally exclude BRANCH_MANAGER — global view spans branches (CROSS_BRANCH_ROLES policy, matches asset.controller.ts @Roles on GET /assets/audit) */}
          <Route
            path="/assets/audit"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetAuditPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/:id"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/:id/dispose"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER']}>
                <AssetDisposePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/:id/schedule"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetSchedulePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/assets/:id/audit"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AssetAuditPage />
              </ProtectedRoute>
            }
          />
          {/* Old standalone path — now a tab inside the asset hub */}
          <Route path="/depreciation" element={<Navigate to="/assets/depreciation" replace />} />
          {/* P2b — Chart of Accounts moved to /settings/accounting/chart */}
          <Route path="/settings/chart-of-accounts" element={<Navigate to="/settings/accounting/chart" replace />} />
          {/* SP6 — Bank/Cash account directory (closes /finance/bank-accounts placeholder). */}
          <Route
            path="/finance/bank-accounts"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <BankAccountsPage />
              </ProtectedRoute>
            }
          />
          {/* D1.1.1.4 — Admin UI for account_role_map (OWNER-only). */}
          {/* P2b — account-roles moved to /settings/access/account-roles */}
          <Route path="/settings/account-roles" element={<Navigate to="/settings/access/account-roles" replace />} />
          <Route
            path="/analytics"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <AnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/webhooks"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <WebhooksPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/chat-analytics"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'SALES']}>
                <ChatAnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/canned-responses"
            element={
              <ProtectedRoute roles={['OWNER', 'BRANCH_MANAGER']}>
                <CannedResponseAdminPage />
              </ProtectedRoute>
            }
          />
          <Route path="/settings/ai-chat" element={<Navigate to="/settings/ai/assistant" replace />} />
          <Route path="/settings/ai-training" element={<Navigate to="/settings/ai/training" replace />} />
          <Route path="/settings/ai-performance" element={<Navigate to="/settings/ai/performance" replace />} />
          <Route path="/settings/ai-admin" element={<Navigate to="/settings/ai/admin" replace />} />
          <Route path="/settings/ai-persona" element={<Navigate to="/settings/ai/persona" replace />} />
          {/* moved out of system into its own 'integrations' category (2026-06-24) */}
          <Route path="/settings/system/integrations" element={<Navigate to="/settings/integrations/hub" replace />} />
          <Route path="/settings/system/mdm" element={<Navigate to="/settings/integrations/mdm" replace />} />
          {/* P2b — mdm-test moved to /settings/integrations/mdm (was /settings/system/mdm) */}
          <Route path="/settings/mdm-test" element={<Navigate to="/settings/integrations/mdm" replace />} />
          <Route
            path="/mdm"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'BRANCH_MANAGER']}>
                <MdmDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/rich-menu"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <RichMenuPage />
              </ProtectedRoute>
            }
          />
          {/* P2b — line-greeting moved to /settings/comms/greeting */}
          <Route path="/settings/line-greeting" element={<Navigate to="/settings/comms/greeting" replace />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute
                roles={['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES']}
              >
                <UserProfilePage />
              </ProtectedRoute>
            }
          />

          {/* รายได้อื่น (Other Income) — CRITICAL: /daily-sheet and /templates BEFORE /:id */}
          <Route
            path="/other-income"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <OtherIncomeListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/other-income/new"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <OtherIncomeEntryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/other-income/daily-sheet"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <OtherIncomeDailySheetPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/other-income/pending-approval"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <OtherIncomePendingApprovalPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/other-income/templates"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <OtherIncomeTemplatesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/other-income/:id"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <OtherIncomeViewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/other-income/:id/edit"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <OtherIncomeEntryPage />
              </ProtectedRoute>
            }
          />
          {/* งวดบัญชี → /settings#periods (Task 7 backward-compat redirect) */}
          <Route
            path="/accounting/periods"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <PeriodsRedirect />
              </ProtectedRoute>
            }
          />
          {/* Phase A.5 — Tax-disallowed expense summary for ภ.ง.ด.50/51 prep */}
          <Route
            path="/accounting/tax-disallowed-summary"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <TaxDisallowedSummaryPage />
              </ProtectedRoute>
            }
          />

          {/* SP1 placeholder routes — to be replaced by SP2-SP6 implementations.
              Role gating mirrors the menu visibility in spec §3 / §6 so that
              users cannot direct-URL-jump into pages they aren't supposed to see. */}
          {/* /insurance, /insurance/new, /insurance/warranty-check, /insurance/exchange-request/new,
              /insurance/exchange-requests, /defect-exchange → redirect to /after-sales* (after-sales
              hub PR 2, Task 13); /insurance/:id redirects to the linked after-sales case (old
              repair-ticket page removed in PR 4) — see SP5 routes above */}
          {/* /finance/vat, /finance/wht, /finance/e-tax — handled by P4-SP2 routes above */}
          {/* /finance/cash-flow — handled by SP2 CashFlowPage route above (line ~763) */}
          {/* /finance/equity-statement — handled by SP2 EquityStatementPage route above (line ~773) */}
          {/* /finance/general-ledger — handled by SP2 GeneralLedgerPage route above (line ~780) */}
          {/* /finance/bank-accounts — handled by SP6 BankAccountsPage route above */}
          <Route
            path="/settings/brands"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <ComingSoonPage
                  feature="จัดการแบรนด์สินค้า"
                  trackingSP="SP5"
                  eta="ภายในไตรมาส 3/2026"
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/backup"
            element={
              <ProtectedRoute roles={['OWNER']}>
                <ComingSoonPage
                  feature="รายงาน Backup"
                  trackingSP="SP6"
                  eta="ภายในไตรมาส 4/2026"
                />
              </ProtectedRoute>
            }
          />
          {/* ── FIN menu CSV-driven placeholders (15 routes) ─────────
              Owner CSV indicated these need to be reachable as menu
              entries even before backend impl. ComingSoonPage handles
              the user landing while SP2/3/4/5/6 ship their UIs. */}
          <Route
            path="/finance/contract-cancellation"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <ContractCancellationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/balance-sheet"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <BalanceSheetPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/aging-report"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <AgingReportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/general-journal"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <GeneralJournalPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/bad-debt-report"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <BadDebtReportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/intercompany-report"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <IntercompanyReportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/e-receipt-auto"
            element={
              <ProtectedRoute roles={['OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT']}>
                <EReceiptAutoPage />
              </ProtectedRoute>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default App;
