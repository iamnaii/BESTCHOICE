import { AccessPolicyInterceptor } from './modules/employee-access/access-policy.interceptor';
import { EmployeeAccessModule } from './modules/employee-access/employee-access.module';
import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { scheduleModuleOptions } from './common/cron/cron-enabled';
import { CronLifecycleService } from './common/cron/cron-lifecycle.service';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { clientIp } from './utils/client-ip.util';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { resolve } from 'path';
import { AppController } from './app.controller';
import { PrismaModule } from './prisma/prisma.module';
import { PiiModule } from './modules/pii/pii.module';
import { AuthModule } from './modules/auth/auth.module';
import { BranchesModule } from './modules/branches/branches.module';
// Supplier Management (Phase 2 step-by-step modules)
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { ProductsModule } from './modules/products/products.module';
import { QualityControlModule } from './modules/quality-control/quality-control.module';
import { StickersModule } from './modules/stickers/stickers.module';
import { CustomersModule } from './modules/customers/customers.module';
import { TestModeModule } from './modules/test-mode/test-mode.module';
import { ContractsModule } from './modules/contracts/contracts.module';
import { PaymentsModule } from './modules/payments/payments.module';
// MASTER-only modules
import { OverdueModule } from './modules/overdue/overdue.module';
import { LegalCaseModule } from './modules/legal-case/legal-case.module';
import { LateFeeWaiverModule } from './modules/late-fee-waiver/late-fee-waiver.module';
import { CustomerTagsModule } from './modules/customer-tags/customer-tags.module';
import { SmsTemplatesModule } from './modules/sms-templates/sms-templates.module';
import { FilterPresetsModule } from './modules/filter-presets/filter-presets.module';
import { DefectExchangeModule } from './modules/defect-exchange/defect-exchange.module';
import { ContractExchangeModule } from './modules/contract-exchange/contract-exchange.module';
import { RepairTicketsModule } from './modules/repair-tickets/repair-tickets.module';
import { AfterSalesModule } from './modules/after-sales/after-sales.module';
import { RepossessionsModule } from './modules/repossessions/repossessions.module';
import { DeviceReturnsModule } from './modules/device-returns/device-returns.module';
import { PurchaseOrdersModule } from './modules/purchase-orders/purchase-orders.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { StaffNotifyModule } from './modules/staff-notify/staff-notify.module';
import { NotificationQueueModule } from './modules/notifications/notification-queue.module';
import { SchedulerModule } from './modules/notifications/scheduler.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { OwnerHomeModule } from './modules/owner-home/owner-home.module';
import { ShopHomeModule } from './modules/shop-home/shop-home.module';
import { ReportsModule } from './modules/reports/reports.module';
import { MigrationModule } from './modules/migration/migration.module';
import { AuditModule } from './modules/audit/audit.module';
import { WebhookSecurityModule } from './modules/webhook-security/webhook-security.module';
import { AiUsageModule } from './modules/ai-usage/ai-usage.module';
import { RefundsModule } from './modules/refunds/refunds.module';
import { ReceivableReconModule } from './modules/receivable-recon/receivable-recon.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { UsersModule } from './modules/users/users.module';
import { SettingsModule } from './modules/settings/settings.module';
import { ReverseReasonsModule } from './modules/reverse-reasons/reverse-reasons.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { SalesModule } from './modules/sales/sales.module';
import { InterestConfigModule } from './modules/interest-config/interest-config.module';
import { PricingTemplatesModule } from './modules/pricing-templates/pricing-templates.module';
import { CreditCheckModule } from './modules/credit-check/credit-check.module';
import { OcrModule } from './modules/ocr/ocr.module';
import { PDPAModule } from './modules/pdpa/pdpa.module';
import { ReceiptsModule } from './modules/receipts/receipts.module';
import { CustomerAccessModule } from './modules/customer-access/customer-access.module';
import { LineOaModule } from './modules/line-oa/line-oa.module';
import { KycModule } from './modules/kyc/kyc.module';
import { StorageModule } from './modules/storage/storage.module';
import { EmailModule } from './modules/email/email.module';
import { InviteModule } from './modules/invite/invite.module';
import { PaySolutionsModule } from './modules/paysolutions/paysolutions.module';
import { FinanceReceivableModule } from './modules/finance-receivable/finance-receivable.module';
import { FinanceCompanyContactsModule } from './modules/finance-company-contacts/finance-company-contacts.module';
import { FinanceReceivableContactLogsModule } from './modules/finance-receivable-contact-logs/finance-receivable-contact-logs.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { OtherIncomeModule } from './modules/other-income/other-income.module';
import { EquityModule } from './modules/equity/equity.module';
import { StoreAppointmentsModule } from './modules/store-appointments/store-appointments.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { ShopTendersModule } from './modules/shop-tenders/shop-tenders.module';
import { ShopPettyCashModule } from './modules/shop-petty-cash/shop-petty-cash.module';
import { ExpenseDocumentsModule } from './modules/expense-documents/expense-documents.module';
import { PaymentMethodConfigModule } from './modules/payment-method-config/payment-method-config.module';
import { CompanyModule } from './modules/company/company.module';
import { InterCompanyModule } from './modules/inter-company/inter-company.module';
import { IntercompanyModule } from './modules/intercompany/intercompany.module';
import { IntercoSettlementModule } from './modules/interco-settlement/interco-settlement.module';
import { JournalModule } from './modules/journal/journal.module';
import { ChartOfAccountsModule } from './modules/chart-of-accounts/chart-of-accounts.module';
import { BankAccountsModule } from './modules/bank-accounts/bank-accounts.module';
import { TaxModule } from './modules/tax/tax.module';
import { ETaxModule } from './modules/e-tax/e-tax.module';
import { ETaxXmlModule } from './modules/e-tax-xml/e-tax-xml.module';
import { CommissionModule } from './modules/commission/commission.module';
import { TradeInModule } from './modules/trade-in/trade-in.module';
import { PromotionsModule } from './modules/promotions/promotions.module';
import { WarrantyModule } from './modules/warranty/warranty.module';
import { AssetModule } from './modules/asset/asset.module';
import { DepreciationModule } from './modules/depreciation/depreciation.module';
import { TodosModule } from './modules/todos/todos.module';
import { ChatbotFinanceModule } from './modules/chatbot-finance/chatbot-finance.module';
import { ChatEngineModule } from './modules/chat-engine/chat-engine.module';
import { ChatAdaptersModule } from './modules/chat-adapters/chat-adapters.module';
import { FacebookDomainModule } from './modules/facebook-domain/facebook-domain.module';
import { FacebookAppReviewModule } from './modules/facebook-app-review/facebook-app-review.module';
import { StaffChatModule } from './modules/staff-chat/staff-chat.module';
import { ChatAnalyticsModule } from './modules/chat-analytics/chat-analytics.module';
import { ChatHistoryExtractorModule } from './modules/chat-history-extractor/chat-history-extractor.module';
import { SalesBotModule } from './modules/sales-bot/sales-bot.module';
import { ChatAiDraftModule } from './modules/chat-ai-draft/chat-ai-draft.module';
import { AiSettingsModule } from './modules/ai-settings/ai-settings.module';
import { CsatModule } from './modules/csat/csat.module';
import { HealthModule } from './modules/health/health.module';
import { PeakModule } from './modules/peak/peak.module';
import { MdmModule } from './modules/mdm/mdm.module';
import { YeastarModule } from './modules/yeastar/yeastar.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { TrashModule } from './modules/trash/trash.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { SearchModule } from './modules/search/search.module';
import { LoyaltyModule } from './modules/loyalty/loyalty.module';
import { ShopTrackingModule } from './modules/shop-tracking/shop-tracking.module';
import { ShopBotDefenseModule } from './modules/shop-bot-defense/shop-bot-defense.module';
import { ShopCatalogModule } from './modules/shop-catalog/shop-catalog.module';
import { ShopAuthSocialModule } from './modules/shop-auth-social/shop-auth-social.module';
import { ShopLineChatModule } from './modules/shop-line-chat/shop-line-chat.module';
import { ShopOrdersModule } from './modules/shop-orders/shop-orders.module';
import { ShopMeModule } from './modules/shop-me/shop-me.module';
import { ShopAccountModule } from './modules/shop-account/shop-account.module';
import { ShopCsModule } from './modules/shop-cs/shop-cs.module';
import { ShopBuybackModule } from './modules/shop-buyback/shop-buyback.module';
import { ShopPublicConfigModule } from './modules/shop-public-config/shop-public-config.module';
import { DataAuditModule } from './modules/data-audit/data-audit.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { ReportingModule } from './modules/reporting/reporting.module';
import { CollectionsSessionModule } from './modules/collections-session/collections-session.module';
// P3-SP2 — Off-site backup replication (GCS cross-region sync)
import { BackupModule } from './modules/backup/backup.module';
// SP7.4 — External Finance Companies + Commission (SHOP-side GFIN/Krungsri)
import { ExternalFinanceModule } from './modules/external-finance/external-finance.module';
// ยื่น GFIN — แพ็กเช็คจากห้องแชท (spec 2026-09-24)
import { ExternalFinanceApplicationModule } from './modules/external-finance-application/external-finance-application.module';
import { ContactsModule } from './modules/contacts/contacts.module';
// Employee Master (PR-A) — EmployeeProfile (1:1 User) + CRUD + PII-safe pickable
import { EmployeesModule } from './modules/employees/employees.module';
// P4-SP2 — Finance Tax (VAT/WHT monthly aggregation + auto-journal history)
import { FinanceTaxModule } from './modules/finance-tax/finance-tax.module';
// Task 18 — GFIN admin config (max prices, overprice rules, rate factors)
import { GfinConfigModule } from './modules/gfin-config/gfin-config.module';
import { ImportedSalesModule } from './modules/imported-sales/imported-sales.module';
import { CustomerJourneyModule } from './modules/customer-journey/customer-journey.module';
import { AuditInterceptor } from './modules/audit/audit.interceptor';
import { SecurityMiddleware } from './modules/audit/security.middleware';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { EntityScopeInterceptor } from './interceptors/entity-scope.interceptor';
// SP7.10 — Maintenance-mode toggle for cutover window (MAINTENANCE_MODE=true blocks writes)
import { MaintenanceModeMiddleware } from './middleware/maintenance-mode.middleware';
// D1.1.3.1 — One-shot startup warning for VAT_RATE/vat_pct orphan keys.
import { VatRateBootstrapService } from './utils/vat-rate-bootstrap.service';
import { CsrfGuard } from './guards/csrf.guard';
import { JwtAudienceGuard } from './modules/auth/guards/jwt-audience.guard';
import { AppCacheModule } from './cache/cache.module';

@Module({
  imports: [
    EmployeeAccessModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(__dirname, '..', '..', '..', '..', '.env'), // monorepo root (from dist/src/)
        resolve(__dirname, '..', '..', '..', '.env'), // monorepo root (from dist/)
        resolve(__dirname, '..', '..', '.env'), // apps/api/.env (from dist/src/)
        resolve(__dirname, '..', '.env'), // apps/api/.env (from dist/)
        '.env',
      ],
    }),
    // CRON_ENABLED=false → ไม่ลงทะเบียน @Cron/@Interval/@Timeout เลย (ใช้กับ bestchoice-api
    // หลังแยก bestchoice-worker). forRootAsync ให้ factory อ่าน env หลัง ConfigModule โหลด .env แล้ว
    ScheduleModule.forRootAsync({ useFactory: () => scheduleModuleOptions() }),
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'short',
          ttl: 1000,
          limit: 200, // Allow 200 req/sec per IP (supports 20+ concurrent employees on same network)
        },
      ],
      /**
       * ตัวนับ default ของ @nestjs/throttler คือ `req.ip` ซึ่งบน Cloud Run ไม่ได้
       * ตั้ง trust proxy จะเป็น IP ของ proxy Google — ค่าเดียวกันสำหรับทุกคน
       * ⇒ เพดาน @Throttle ทุกเส้นทางกลายเป็น "ทั้งเว็บรวมกัน" ไม่ใช่ต่อคน
       * (วัดจริง 2026-08-30: request ผ่าน Firebase rewrite เห็น remoteIp = 66.249.x)
       * คนยิงรัวคนเดียวจึงล็อกลูกค้าคนอื่นออกได้หมด — ผูกกับ clientIp() แทน
       */
      getTracker: (req) => clientIp(req as Parameters<typeof clientIp>[0]),
    }),
    AppCacheModule,
    StorageModule,
    PrismaModule,
    PiiModule,
    AuthModule,
    BranchesModule,
    // Supplier Management (Phase 2 step-by-step modules)
    SuppliersModule,
    ProductsModule,
    QualityControlModule,
    StickersModule,
    CustomersModule,
    TestModeModule,
    ContractsModule,
    InterestConfigModule,
    PricingTemplatesModule,
    CreditCheckModule,
    OcrModule,
    SalesModule,
    PaymentsModule,
    // MASTER: Operations
    OverdueModule,
    LegalCaseModule,
    LateFeeWaiverModule,
    CustomerTagsModule,
    SmsTemplatesModule,
    FilterPresetsModule,
    DefectExchangeModule,
    // SP2 — Same-price contract exchange
    ContractExchangeModule,
    // SP5 Phase 2 — Insurance / Repair Ticket
    RepairTicketsModule,
    AfterSalesModule,
    RepossessionsModule,
    DeviceReturnsModule,
    PurchaseOrdersModule,
    InventoryModule,
    CollectionsSessionModule,
    // MASTER: Communication
    NotificationsModule,
    StaffNotifyModule,
    NotificationQueueModule.register(),
    SchedulerModule,
    // MASTER: Intelligence
    DashboardModule,
    OwnerHomeModule,
    ShopHomeModule, // หน้าหลักหน้าร้าน — นอก /dashboard เพราะ SALES ใช้ได้
    ReportsModule,
    // MASTER: Polish
    MigrationModule,
    AuditModule,
    WebhookSecurityModule,
    AiUsageModule,
    RefundsModule,
    ReceivableReconModule,
    MetricsModule,
    // Legal Compliance & PDPA
    PDPAModule,
    KycModule,
    ReceiptsModule,
    CustomerAccessModule,
    // LINE OA Integration
    LineOaModule,
    // Email
    EmailModule,
    // Invite
    InviteModule,
    // Payment Gateway
    PaySolutionsModule,
    // Finance Receivable
    FinanceReceivableModule,
    // Finance Company Contacts
    FinanceCompanyContactsModule,
    // Finance Receivable Contact Logs
    FinanceReceivableContactLogsModule,
    // Expense Management
    AccountingModule,
    // Other Income (รายได้อื่น — FINANCE only)
    OtherIncomeModule,
    // Equity (ทุน/ปันผล — FINANCE only)
    EquityModule,
    // P2-SP4 — การจอง / มัดจำ (SHOP-side reservation + deposit)
    BookingsModule,
    StoreAppointmentsModule,
    ShopTendersModule,
    ShopPettyCashModule,
    // Expense Documents (เอกสารค่าใช้จ่าย — accrual workflow)
    ExpenseDocumentsModule,
    // Payment method ↔ Cash account mapping (cashier wizard filter)
    PaymentMethodConfigModule,
    // Company Info (multi-entity foundation)
    CompanyModule,
    // Inter-Company (SHOP ↔ FINANCE)
    InterCompanyModule,
    // Inter-company settlement (Phase A.3 W-5 — pays Due-to-SHOP; POST /settle retired 2026-07-30, see below)
    IntercompanyModule,
    // เมนู "จ่ายให้หน้าร้าน (INTER-CO)" — รอบจ่าย batch (2026-07-30), replaces
    // the retired IntercompanyModule.settle + ShopFinanceSettlementModule paths
    IntercoSettlementModule,
    // Journal Entries (double-entry accounting)
    JournalModule,
    ChartOfAccountsModule,
    // SP6 — Bank/Cash account directory (mirrors CoA 11-1101..1203)
    BankAccountsModule,
    // Tax Reports (ภ.พ.30, ภ.ง.ด.1/3/53)
    TaxModule,
    // e-Tax Invoice (Phase 1: list + PDF + CSV)
    ETaxModule,
    // P2-SP5 — e-Tax XML submission to สรรพากร (scaffolding, cert pluggable)
    ETaxXmlModule,
    // Sales Commission
    CommissionModule,
    // Trade-In & Promotions
    TradeInModule,
    PromotionsModule,
    // Warranty
    WarrantyModule,
    // Fixed Asset & Depreciation
    AssetModule,
    DepreciationModule,
    // Todos / Task management
    TodosModule,
    // Chatbot Finance — น้องเบส (LINE OA "ชำระค่างวด BESTCHOICE")
    ChatbotFinanceModule,
    // Unified Chat Engine — foundation for multi-channel chat system
    ChatEngineModule,
    // Chat Channel Adapters (LINE Finance/Shop, Facebook, TikTok, Web)
    ChatAdaptersModule,
    // Facebook Domain — IDomainHandler for Facebook Messenger business logic
    FacebookDomainModule,
    // Facebook App Review — OWNER-only endpoints to exercise Graph API permissions
    FacebookAppReviewModule,
    // Staff Chat — WebSocket gateway + REST controller for unified inbox
    StaffChatModule,
    // Chat Analytics — response time, resolution rate, channel volume
    ChatAnalyticsModule,
    // Chat History Extractor — pull past LINE/FB conversations → AiTrainingPair (OWNER only)
    ChatHistoryExtractorModule,
    // Sales Bot — Claude Sonnet tool-use loop (search products, calculate installment, promotions, handoff)
    SalesBotModule,
    // Chat AI Draft — take-over/release-to-AI controls for staff inboxes (legacy draft pipeline retired WS1 2026-07)
    ChatAiDraftModule,
    // AI Settings — per-bot mode (OFF/HYBRID/FULL) + confidence thresholds (singleton row)
    AiSettingsModule,
    // CSAT — customer satisfaction survey after chat resolution
    CsatModule,
    // Ads Attribution — campaign tracking + ROI
    // CRM Pipeline — lead tracking + customer scoring
    // Broadcast — mass messaging to customers across chat channels
    // Health check — liveness probe for Cloud Run / load balancers
    HealthModule,
    // External integrations (scaffold — activate when credentials are available)
    PeakModule,
    MdmModule,
    // Yeastar PBX — CDR logging, click-to-call, extension management
    YeastarModule,
    // Integrations — manage external service credentials (OWNER only)
    IntegrationsModule,
    // Loyalty Program (สะสมแต้ม + referral)
    LoyaltyModule,
    // Online Shop — visitor analytics
    ShopTrackingModule,
    // Online Shop — bot defense + rate limiting
    ShopBotDefenseModule,
    // Online Shop — 15-min product reservation for online buyers
    // Online Shop — read-only product catalog (grouped listing + detail)
    ShopCatalogModule,
    // Online Shop — LINE + Facebook OAuth login + phone binding
    ShopAuthSocialModule,
    // Online Shop — contact form → LINE OA staff notification
    ShopLineChatModule,
    // Online Shop — static shipping rate table (Phase 2)
    // Online Shop — session-based cart from active reservations (Phase 2)
    // Online Shop — checkout (validate promo/loyalty, place order) (Phase 2)
    // Online Shop — OnlineOrder CRUD + OnlineOrderSaleAdapter (Phase 2)
    ShopOrdersModule,
    // Online Shop — customer address book (/api/shop/me/addresses) (Phase 2)
    ShopMeModule,
    ShopAccountModule,
    // Online Shop — customer service (cancel + refund request) (Phase 3)
    ShopCsModule,
    // Online Shop — product reviews (verified purchase + moderation) (Phase 3)
    // Online Shop — customer online buyback (pure cash-out flow) (Phase 3)
    ShopBuybackModule,
    // Online Shop — installment application (customer submit + admin review) (Phase 3)
    // Online Shop — ออมดาวน์ (saving plan) + reminder cron (Phase 3)
    // Online Shop — public runtime config (GA4 / FB Pixel IDs) (Phase 3 follow-up)
    ShopPublicConfigModule,
    // MASTER: Management
    UsersModule,
    SettingsModule,
    // InternalControlActionBar — admin-managed reverse-reason dropdown
    ReverseReasonsModule,
    WebhooksModule,
    TrashModule,
    AttendanceModule,
    AnalyticsModule,
    SearchModule,
    // Data Audit — automated DB health checks (OWNER only)
    DataAuditModule,
    // Reporting — weekly PDF analytics report + compliance dashboard (P3 D1+D2)
    ReportingModule,
    // P3-SP2 — Off-site backup replication (GCS cross-region sync, daily 03:30 BKK)
    BackupModule,
    // SP7.4 — External Finance Companies + Commission (SHOP-side GFIN/Krungsri)
    ExternalFinanceModule,
    // ยื่น GFIN — แพ็กเช็คจากห้องแชท (spec 2026-09-24)
    ExternalFinanceApplicationModule,
    ContactsModule,
    // Employee Master (PR-A) — EmployeeProfile (1:1 User) + CRUD + PII-safe pickable
    EmployeesModule,
    // P4-SP2 — Finance Tax (VAT/WHT monthly aggregation + auto-journal history)
    FinanceTaxModule,
    // Task 18 — GFIN admin config (max prices, overprice rules, rate factors)
    GfinConfigModule,
    // Tooltify import flow — read-only imported sales stats (Excel import)
    ImportedSalesModule,
    // การเดินทางของลูกค้า (Plan 2 2026-09-15) — ตัวเขียนบันทึก SYSTEM · แคชขั้น · GET /customers/:id/journey
    CustomerJourneyModule,
  ],
  controllers: [AppController],
  providers: [
    CronLifecycleService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
    // JwtAudienceGuard runs globally after per-controller JwtAuthGuard sets req.user.
    // When req.user is not yet set (public/unauthenticated paths), the guard defers
    // and lets JwtAuthGuard handle the 401 response.
    {
      provide: APP_GUARD,
      useClass: JwtAudienceGuard,
    },
    // ลำดับสำคัญ: AuditInterceptor ต้องมา **ก่อน** EntityScopeInterceptor
    // Nest เรียก interceptors[0].intercept() ก่อน แล้วจึงถึงตัวถัดไปผ่าน handler.handle()
    // (node_modules/@nestjs/core/interceptors/interceptors-consumer.js:16-24) ⇒ ตัวแรกคือชั้นนอกสุด
    // ถ้า EntityScopeInterceptor อยู่นอกสุด ForbiddenException ของมันจะ throw แบบ synchronous
    // ก่อน AuditInterceptor.intercept() จะได้รัน → tap({error}) ไม่เคยถูกต่อ → 403 ทุกครั้งไม่ทิ้ง
    // แถวใน audit_logs เลย ซึ่งคือลายเซ็นเงียบแบบเดียวกับ outage 2026-09-08 ที่ถูกจับได้เพราะ
    // audit_logs ว่าง วางไว้ชั้นนอกแบบนี้ error จึงไหลออกมาเป็น observable error ให้ audit บันทึก
    // (AuditInterceptor ไม่ได้อ่าน req.entityScope เลย — ผู้อ่าน entityScope ทั้งหมดคือ
    // tax.controller.ts:57,73,217 ซึ่งเป็น controller จึงอยู่ชั้นในกว่า interceptor ทั้งสองตัวอยู่แล้ว)
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
    // SP7.1 — entity scope ต้องเป็น interceptor ไม่ใช่ APP_GUARD: Nest ประกอบ guard chain เป็น
    // [...global, ...class, ...method] และ JwtAuthGuard ในบ้านนี้เป็น per-controller → global guard
    // จะเห็น req.user เป็น undefined ตลอด (JwtAudienceGuard ด้านบนติดกับดักนี้อยู่แล้ว)
    {
      provide: APP_INTERCEPTOR,
      useClass: AccessPolicyInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: EntityScopeInterceptor,
    },
    // D1.1.3.1 — VAT_RATE orphan-key bootstrap warning. No exports, no
    // controllers — just a one-shot OnModuleInit that warns when both the
    // canonical VAT_RATE and a legacy vat_pct/vat_rate row coexist.
    VatRateBootstrapService,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // NOTE: AdminPrefixMiddleware is applied at Express level in main.ts
    // (not here) because forRoutes('*') doesn't reliably run before the
    // NestJS routing layer rejects unknown /api/admin/* paths with 404.
    // SP7.10 — MaintenanceModeMiddleware runs FIRST to gate writes during cutover.
    // Activate: MAINTENANCE_MODE=true env + Cloud Run redeploy.
    consumer.apply(MaintenanceModeMiddleware).forRoutes('*');
    // RequestIdMiddleware must run before SecurityMiddleware so Sentry scope is tagged first.
    consumer.apply(RequestIdMiddleware).forRoutes('*');
    consumer.apply(SecurityMiddleware).forRoutes('*');
    // SP7.1/SP7.8 — EntityScopeMiddleware + SentryEntityTagMiddleware ถูกลบทิ้ง: middleware รัน
    // *ก่อน* guard ทุกตัว จึงเห็น req.user เป็น undefined แล้ว next() ทุก request มาตลอด (คอมเมนต์
    // เดิมตรงนี้เขียนว่า "runs after JwtAuthGuard" ซึ่งไม่จริง) ตรรกะทั้งสองย้ายไปอยู่ใน
    // EntityScopeInterceptor แล้ว
  }
}
