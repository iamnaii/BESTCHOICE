import { currentActor, previewActors, previewLogin } from './preview-login';
import { ProductEditTracker } from '../../src/modules/staff-notify/shop-product-edit-event';
import { ProductsOnlineListingService } from '../../src/modules/products/products-online-listing.service';
import { UpdateOnlineListingDto, PromoteListingPhotoDto } from '../../src/modules/products/dto/online-listing.dto';
import { ShopCatalogService } from '../../src/modules/shop-catalog/shop-catalog.service';
import { ShopProductPhotoController } from '../../src/modules/shop-catalog/shop-product-photo.controller';
import { ListProductsDto } from '../../src/modules/shop-catalog/dto/list-products.dto';
import { UseGuards, UseInterceptors } from '@nestjs/common';
import { EmployeeAccessController } from '../../src/modules/employee-access/employee-access.controller';
import { EmployeeAccessService } from '../../src/modules/employee-access/employee-access.service';
import { EmployeeAccessConsoleService } from '../../src/modules/employee-access/employee-access-console.service';
import { createPreviewEmployeeAccess, seedPreviewEmployeeAccess } from './preview-employee-access';
import { ContractEvidenceCaptureInterceptor, registerContractEvidenceCapture } from '../../src/modules/contracts/services/contract-evidence-capture-context';
import { ImportedSalesService } from '../../src/modules/imported-sales/imported-sales.service';
import { QueryImportedSalesDto } from '../../src/modules/imported-sales/dto/query-imported-sales.dto';
import { ChatDispatchService } from '../../src/modules/chat-engine/services/chat-dispatch.service';
import { OwnerCutoffQuery, OwnerHomeController, OwnerIntakeQuery } from '../../src/modules/owner-home/owner-home.controller';
import { OwnerShopService } from '../../src/modules/owner-home/owner-shop.service';
import { OwnerMoneyService } from '../../src/modules/owner-home/owner-money.service';
import { NotificationStatsService } from '../../src/modules/notifications/services/notification-stats.service';
import { ShopGroupReports } from '../../src/modules/staff-notify/shop-group-reports.service';
import { StaffNotifyController } from '../../src/modules/staff-notify/staff-notify.controller';
import { StaffNotifyService } from '../../src/modules/staff-notify/staff-notify.service';
import { StaffNotifyRulesService } from '../../src/modules/staff-notify/staff-notify-rules.service';
import { StaffLineConfigService } from '../../src/modules/staff-notify/staff-line-config.service';
import { StaffLineLinkService } from '../../src/modules/staff-notify/staff-line-link.service';
import { OwnerIntakeService } from '../../src/modules/owner-home/owner-intake.service';
import { seedOwnerIntake } from './preview-owner-intake';
import { previewShopHome } from './preview-shop-home';
import { ChatDispatchController } from '../../src/modules/staff-chat/chat-dispatch.controller';
import { GeneratedDocumentsService } from '../../src/modules/contracts/services/generated-documents.service';
import { AccessGeneratedDocumentsBoundaries } from '../../src/modules/employee-access/access-generated-documents-boundaries';
import { AccessContractFilesBoundaries } from '../../src/modules/employee-access/access-contract-files-boundaries';
import { AccessPartySourceService } from '../../src/modules/employee-access/access-party-source.service';
import { AccessProcurementSourceService } from '../../src/modules/employee-access/access-procurement-source.service';
import { AccessDocumentTemplateBoundaries } from '../../src/modules/employee-access/access-document-template-boundaries';
import { AccessResourceService } from '../../src/modules/employee-access/access-resource.service';
import { AccessSnapshotService } from '../../src/modules/employee-access/access-snapshot.service';
import { CustomerBlacklistService } from '../../src/modules/customers/customer-blacklist.service';
import { CustomerPiiService } from '../../src/modules/customers/customer-pii.service';
import { AppointmentConfirmationService } from '../../src/modules/store-appointments/appointment-confirmation.service';
import { StoreAppointmentsController } from '../../src/modules/store-appointments/store-appointments.controller';
import { AppointmentLinksController, AppointmentPublicController } from '../../src/modules/store-appointments/appointment-links.controller';
import { StoreAppointmentsService } from '../../src/modules/store-appointments/store-appointments.service';
import { AppointmentScheduleService } from '../../src/modules/store-appointments/appointment-schedule.service';
import { AppointmentLinksService } from '../../src/modules/store-appointments/appointment-links.service';
import { seedAppointmentPreview } from './preview-appointments-fixture';
import { FacebookCommentRefreshService } from '../../src/modules/staff-chat/services/facebook-comment-refresh.service';
import { FacebookCommentIngestService } from '../../src/modules/chat-adapters/facebook-comment-ingest.service';
import { ChatLibraryController } from '../../src/modules/staff-chat/chat-library.controller';
import { ChatLibraryService } from '../../src/modules/staff-chat/services/chat-library.service';
import { ChatLibraryDeliveryService } from '../../src/modules/staff-chat/services/chat-library-delivery.service';
import { MessageRouterService } from '../../src/modules/chat-engine/services/message-router.service';
import { previewChatLibrary } from './preview-chat-library';
import { previewChatAnalytics } from './preview-chat-analytics';
import { ChatAnalyticsController } from '../../src/modules/chat-analytics/chat-analytics.controller';
import { ChatAnalyticsV2Service } from '../../src/modules/chat-analytics/chat-analytics-v2.service';
import { ChatSalesAttributionService } from '../../src/modules/chat-analytics/chat-sales-attribution.service';
import { ChatServiceRequestController } from '../../src/modules/staff-chat/chat-service-request.controller';
import { ChatServiceRequestService } from '../../src/modules/staff-chat/services/chat-service-request.service';
import { ChatServiceCaseLinkService } from '../../src/modules/after-sales/services/chat-service-case-link.service';
import { AfterSalesController } from '../../src/modules/after-sales/after-sales.controller';
import { previewAfterSales } from './preview-after-sales';
import { previewFacebookComments } from './preview-facebook-comments';
import { FacebookCommentsController } from '../../src/modules/staff-chat/facebook-comments.controller';
import { FacebookCommentClient } from '../../src/modules/chat-adapters/facebook-comment-client';
import { FacebookCommentReplyService } from '../../src/modules/chat-adapters/facebook-comment-reply.service';
import { FacebookCommentWorkService } from '../../src/modules/staff-chat/services/facebook-comment-work.service';
import { ChatHandoffController } from '../../src/modules/staff-chat/chat-handoff.controller';
import { ChatHandoffService } from '../../src/modules/staff-chat/services/chat-handoff.service';
import { RoomNotesController } from '../../src/modules/staff-chat/room-notes.controller';
import { NoteMentionService } from '../../src/modules/staff-chat/services/note-mention.service';
import { StaffMessageService } from '../../src/modules/staff-chat/services/staff-message.service';
import { ChatSalesDispositionService } from '../../src/modules/customer-journey/chat-sales-disposition.service';
import { TodosController } from '../../src/modules/todos/todos.controller';
import { TodosService } from '../../src/modules/todos/todos.service';
import { ChatFollowUpController } from '../../src/modules/staff-chat/chat-follow-up.controller';
import { ChatFollowUpService } from '../../src/modules/staff-chat/services/chat-follow-up.service';
import { ChatSalesContextController } from '../../src/modules/staff-chat/chat-sales-context.controller';
import { ChatSalesContextService } from '../../src/modules/staff-chat/services/chat-sales-context.service';
import { ChatWorkController } from '../../src/modules/staff-chat/chat-work.controller';
import { ChatWorkQueryService } from '../../src/modules/staff-chat/services/chat-work-query.service';
import { ChatWorkSettingsController } from '../../src/modules/staff-chat/chat-work-settings.controller';
import { ChatWorkSettingsService } from '../../src/modules/staff-chat/services/chat-work-settings.service';
import { StaffInboxController } from '../../src/modules/staff-chat/staff-inbox.controller';
import { StaffInboxService } from '../../src/modules/staff-chat/services/staff-inbox.service';
import { ChatWorkAccessService } from '../../src/modules/staff-chat/services/chat-work-access.service';
import { SessionQueryDto } from '../../src/modules/chat-engine/dto/session-query.dto';
import { ChatChannel } from '@prisma/client';
import { ResponseCycleService } from '../../src/modules/chat-engine/services/response-cycle.service';
import { seedChatWork, previewWorkController } from './preview-chat-work-fixture';
import { chromium } from 'playwright';
import { SettingsService } from '../../src/modules/settings/settings.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { DocumentsService } from '../../src/modules/contracts/documents.service';
import { DocumentsController } from '../../src/modules/contracts/documents.controller';
import { ContractSignaturesAccessService } from '../../src/modules/contracts/services/contract-signatures-access.service';
import { AccessSignaturesBoundaries } from '../../src/modules/employee-access/access-signatures-boundaries';
import { ContractDocumentsService } from '../../src/modules/contracts/contract-documents.service';
import { ContractDocumentsController } from '../../src/modules/contracts/contract-documents.controller';
import { ContractFileAccessGuard } from '../../src/modules/contracts/contract-file-access.guard';
import { seedPreviewDocuments } from './preview-documents-fixture';
import { SettingsFlagsService } from '../../src/modules/settings/services/settings-flags.service';
import { previewBookings, previewPos, seedPreviewExternalFinanceSale, seedPreviewSales, seedPreviewGfinPos } from './preview-sales-fixture';
import { previewGfinSale } from '../../src/modules/sales/services/gfin-sale-quote';
import { GfinSaleQuoteDto } from '../../src/modules/sales/dto/gfin-sale-quote.dto';
import { CreateSaleDto } from '../../src/modules/sales/dto/sale.dto';
import { SalesQueryService } from '../../src/modules/sales/services/sales-query.service';
import { SalesListQueryDto } from '../../src/modules/sales/dto/sales-list-query.dto';
import { ContractsListQueryDto } from '../../src/modules/contracts/dto/contracts-list-query.dto';
import { ContractQuoteDto } from '../../src/modules/contracts/dto/contract-quote.dto';
import { ContractQuoteService } from '../../src/modules/contracts/services/contract-quote.service';
import { seedTradeInAppraisal, seedTradeInShop, tradeInProviders } from './trade-in-fixture';
import { TradeInController } from '../../src/modules/trade-in/trade-in.controller';
import { ContactsController } from '../../src/modules/contacts/contacts.controller';
import { ProductPhotosController } from '../../src/modules/quality-control/product-photos.controller';
import { ProductPhotosService } from '../../src/modules/quality-control/product-photos.service';
import { BranchReceivingController } from '../../src/modules/inventory/branch-receiving.controller';
import { BranchReceivingService } from '../../src/modules/inventory/branch-receiving.service';
import { SuppliersController } from '../../src/modules/suppliers/suppliers.controller';
import { SuppliersService } from '../../src/modules/suppliers/suppliers.service';
import { ContactResolverService } from '../../src/modules/contacts/contact-resolver.service';
import { ReorderPointsController } from '../../src/modules/inventory/reorder-points.controller';
import { ReorderPointsService } from '../../src/modules/inventory/reorder-points.service';
import { ProductsStockService } from '../../src/modules/products/products-stock.service';
import { StockScopeQueryDto } from '../../src/modules/products/dto/stock-scope-query.dto';
import { ProductsService } from '../../src/modules/products/products.service';
import { decorateReceivingForRole } from '../../src/modules/journal/input-vat/input-vat-visibility.util';
import { CompanyService } from '../../src/modules/company/company.service';
import { PoQueryService } from '../../src/modules/purchase-orders/services/po-query.service';
import { CreateProductDto } from '../../src/modules/products/dto/create-product.dto';
import { UpdateProductDto } from '../../src/modules/products/dto/update-product.dto';
import { InterestConfigService } from '../../src/modules/interest-config/interest-config.service';
import { PromotionsService } from '../../src/modules/promotions/promotions.service';
import { GfinConfigService } from '../../src/modules/gfin-config/gfin-config.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { randomUUID } from 'node:crypto';
import { json, type Response } from 'express';
import { ContractLifecycleService } from '../../src/modules/contracts/services/contract-lifecycle.service';
import { ContractQueryService } from '../../src/modules/contracts/services/contract-query.service';
import { CreateContractDto } from '../../src/modules/contracts/dto/contract.dto';
import { loadInstallmentConfig } from '../../src/utils/config.util';
/** Isolated manual preview. Never imported by AppModule or deployed with API source. */
import 'reflect-metadata';
import { BadRequestException, ForbiddenException, Logger, Body, Controller, Get, Param, Patch, Post, Query, Res, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { isIsolatedPreview } from './preview-database';
import { PDFDocument } from 'pdf-lib';
import { parse } from 'dotenv';
import { PrismaService } from '../../src/prisma/prisma.service';
import { maskNationalId } from '../../src/utils/pii.util';
import { RoomCreditService } from '../../src/modules/credit-check/services/room-credit.service';
import { RoomCreditController } from '../../src/modules/staff-chat/room-credit.controller';
import { OcrController } from '../../src/modules/ocr/ocr.controller';
import { OcrService } from '../../src/modules/ocr/ocr.service';
import { StorageService } from '../../src/modules/storage/storage.service';
import { JwtAuthGuard } from '../../src/modules/auth/guards/jwt-auth.guard';
import { BranchGuard } from '../../src/modules/auth/guards/branch.guard';
import { RoomManagerService } from '../../src/modules/chat-engine/services/room-manager.service';
import { CreditCheckService } from '../../src/modules/credit-check/credit-check.service';
import { JourneyEntryWriter } from '../../src/modules/customer-journey/journey-entry-writer.service';
import {
  CustomerCreditCheckController,
  GlobalCreditCheckController,
} from '../../src/modules/credit-check/credit-check.controller';
import { IntegrationConfigService } from '../../src/modules/integrations/integration-config.service';
import { AiUsageService } from '../../src/modules/ai-usage/ai-usage.service';
import { AiProviderService } from '../../src/modules/ai-usage/ai-provider.service';
import { AiTextService } from '../../src/modules/ai-usage/ai-text.service';
import { RoomAssistanceController } from '../../src/modules/staff-chat/room-assistance.controller';
import { PrepareOfferService } from '../../src/modules/staff-chat/services/prepare-offer.service';
import { RoomAiAccessService } from '../../src/modules/staff-chat/services/room-ai-access.service';
import { SearchProductsTool } from '../../src/modules/sales-bot/tools/search-products.tool';
import { CalculateInstallmentTool } from '../../src/modules/sales-bot/tools/calculate-installment.tool';
import { ReceivablesReportService } from '../../src/modules/reports/services/receivables-report.service';
import { seedPreviewStock } from './preview-stock-fixture';
import { seedPreviewPortfolio } from './preview-portfolio-fixture';
import { CustomerQueryService } from '../../src/modules/customers/services/customer-query.service';
import { CustomerPurchaseSummaryService } from '../../src/modules/customers/services/customer-purchase-summary.service';
import { CustomerChatRoomsService } from '../../src/modules/customers/services/customer-chat-rooms.service';
import { CustomersListQueryDto } from '../../src/modules/customers/dto/customers-list-query.dto';
import { CustomerTierService } from '../../src/modules/customers/customer-tier.service';
import { DashboardOverviewService } from '../../src/modules/dashboard/services/dashboard-overview.service';
import { DashboardCollectionsService } from '../../src/modules/dashboard/services/dashboard-collections.service';
import { DashboardOpsService } from '../../src/modules/dashboard/services/dashboard-ops.service';
import { OverdueQueriesService } from '../../src/modules/overdue/services/overdue-queries.service';
import { PromiseService } from '../../src/modules/overdue/promise.service';
import { CustomerAnalyticsService } from '../../src/modules/customers/services/customer-analytics.service';
import { CustomerJourneyService } from '../../src/modules/customer-journey/customer-journey.service';
import { JourneySummaryService } from '../../src/modules/customer-journey/journey-summary.service';
import { JourneyStateService } from '../../src/modules/customer-journey/journey-state.service';
import { JourneyListQueryDto } from '../../src/modules/customer-journey/dto/journey-list-query.dto';
import { RevenueReportService } from '../../src/modules/reports/services/revenue-report.service';
import { TransactionalReportService } from '../../src/modules/accounting/transactional-report.service';
import { CompanyResolverService } from '../../src/modules/journal/company-resolver.service';
import { CompanyService } from '../../src/modules/company/company.service';

const root = process.env.CREDIT_PREVIEW_ROOT!;
// The preview must never see an application database — rules in ./preview-database.
if (!isIsolatedPreview(root)) throw new Error('Isolated preview database required');
const realOcr = process.env.CREDIT_REAL_OCR === '1';
const realStorage = process.env.CREDIT_REAL_STORAGE === '1';
// Load only the requested provider configuration, never an application DATABASE_URL.
if (realOcr || realStorage) {
  const envFile = join(process.env.CREDIT_REPO_ROOT!, 'apps/api/.env');
  const local = existsSync(envFile) ? parse(readFileSync(envFile)) : {};
  for (const key of ['ANTHROPIC_API_KEY', 'GCS_BUCKET', 'GOOGLE_CLOUD_PROJECT']) {
    if (!process.env[key] && local[key]) process.env[key] = local[key];
  }
}
if (realOcr && !process.env.ANTHROPIC_API_KEY)
  throw new Error('ตั้ง ANTHROPIC_API_KEY ใน apps/api/.env ก่อนเปิด CREDIT_REAL_OCR=1');
if (realStorage && !process.env.GCS_BUCKET)
  throw new Error('ตั้ง GCS_BUCKET ก่อนเปิด CREDIT_REAL_STORAGE=1');

const db = new PrismaService();
const config = new ConfigService({});
const integrations = new IntegrationConfigService(db, config);
const usage = new AiUsageService(db, config);
const credits = new CreditCheckService(db, integrations, new AiProviderService(usage));
const contractQuery = new ContractQueryService(db);
const receivables = new ReceivablesReportService(db);
const salesQuery = new SalesQueryService(db);
const posSales = previewPos(db);
const bookingQuery = previewBookings(db);
const customerQuery = new CustomerQueryService(db, new CustomerTierService(db),
  new CustomerPurchaseSummaryService(db), new CustomerChatRoomsService(db));
// Real dashboard reads against the same synthetic database; only the cache facade is omitted.
const dashboardOverview = new DashboardOverviewService(db);
const dashboardCollections = new DashboardCollectionsService(db);
const dashboardOps = new DashboardOpsService(db);
const overdueQuery = new OverdueQueriesService(db, new PromiseService(db));
const customerAnalytics = new CustomerAnalyticsService(db, customerQuery);
// แท็บการเดินทาง + แถบขั้น — service ตัวจริงกับฐาน preview (summary ใช้ recompute ตัวจริงเมื่อยังไม่มีแคช)
const customerJourney = new CustomerJourneyService(db, new JourneySummaryService(db, new JourneyStateService(db)));
const revenueReports = new RevenueReportService(db);
const transactionalReports = new TransactionalReportService(db, new CompanyResolverService(db));
const companies = new CompanyService(db);
const shopHome = previewShopHome(db);
const previewNotificationStats = new NotificationStatsService(db, { checkSmsCredit: async () => ({ configured: false }) } as never);
const ownerHome = new OwnerHomeController(new OwnerShopService(db), new OwnerMoneyService(db), new OwnerIntakeService(db));
process.env.SHOP_BASE_URL = `http://localhost:${process.env.CREDIT_PREVIEW_PORT || 5187}`;
const productEdits = new ProductEditTracker();
const products = new ProductsService(db, productEdits);
const stockOverview = new ProductsStockService(db);
const importedSales = new ImportedSalesService(db);
const poQuery = new PoQueryService(db);
const companyInfo = new CompanyService(db);
const interestConfigs = new InterestConfigService(db);
const promotions = new PromotionsService(db);
const gfin = new GfinConfigService(db, new AuditService(db));
const lifecycle = new ContractLifecycleService(db, contractQuery,
  { execute: async () => ({}) } as never, { execute: async () => ({}) } as never,
  { resolveBranchCashAccount: async () => 'S11-1101', resolveInflowCashAccount: async () => 'S11-1101' } as never,
  new CustomerBlacklistService(db, new CustomerPiiService(db)));
const dispatch = new ChatDispatchService(db, new ChatWorkAccessService(db));
const manager = Object.assign(Object.create(RoomManagerService.prototype), {
  prisma: db,
  storageService: { configured: false },
  responseCycles: new ResponseCycleService(db),
  dispatch,
  logger: new Logger(RoomManagerService.name),
}) as RoomManagerService;
const sampleResult = {
  accountName: 'บัญชีตัวอย่าง — ผล AI จำลอง',
  bankName: 'ธนาคารตัวอย่าง',
  monthlyIncome: 20000,
  monthlyExpense: 12000,
  affordablePayment: 6000,
  totalIncome: 60000,
  totalExpense: 36000,
  balance: 8000,
  averageBalance: 9500,
  statementMonths: 3,
  dateRange: 'มกราคม–มีนาคม 2569',
  incomeConsistency: 'stable',
  positiveFactors: ['ตัวอย่าง: มีเงินเข้าต่อเนื่อง'],
  riskFactors: ['ข้อมูลจำลองสำหรับตรวจหน้าจอเท่านั้น'],
  confidence: 0.9,
};
const ocr = realOcr
  ? new OcrService(integrations, new AiProviderService(usage))
  : {
      analyzeBankStatement: async () => {
        await new Promise((done) => setTimeout(done, 1800));
        return sampleResult;
      },
    };
function localFile(key: string) {
  const target = resolve(root, 'storage', key);
  if (!target.startsWith(`${resolve(root, 'storage')}${sep}`))
    throw new Error('Invalid local storage key');
  return target;
}
const storage = realStorage
  ? new StorageService(config)
  : {
      configured: true,
      async getSignedDownloadUrl() { return 'https://synthetic-library.invalid/private-file'; },
      async upload(key: string, bytes: Buffer) {
        const file = localFile(key);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, bytes);
        return key;
      },
      async getStream(key: string) {
        return createReadStream(localFile(key));
      },
      async delete(key: string) {
        await unlink(localFile(key)).catch((error) => {
          if (error.code !== 'ENOENT') throw error;
        });
      },
    };
let info: Record<string, unknown>;
let pdf: Buffer;

async function fixture(name: string) {
  const customer = await db.customer.create({
    data: { name: `ลูกค้าทดสอบ ${name}`, phone: '0000000000' },
  });
  const room = await db.chatRoom.create({
    data: { displayName: name, channel: 'FACEBOOK', assignedToId: currentActor().id },
  });
  await db.chatMessage.create({
    data: {
      roomId: room.id,
      role: 'CUSTOMER',
      type: 'FILE',
      text: 'statement-demo.pdf',
      mediaUrl: 'staff-chat/demo.pdf',
      mediaType: 'application/pdf',
    },
  });
  await db.chatMessage.create({ data: { roomId: room.id, role: 'CUSTOMER', type: 'TEXT', text: 'สนใจ iPhone 15 งบราคาเงินสดไม่เกิน 15000 บาท' } });
  const branch = await db.branch.findFirst({ where: { name: 'LOCAL PREVIEW BRANCH' } }) ||
    await db.branch.create({ data: { name: 'LOCAL PREVIEW BRANCH' } });
  const product = await db.product.create({ data: { name: 'โทรศัพท์ตัวอย่าง Local', brand: 'Apple', model: 'iPhone 15',
    category: 'PHONE_NEW', costPrice: 5000, installmentPrice: 10000, cashPrice: 10000,
    branchId: branch.id, imeiSerial: randomUUID(), status: 'IN_STOCK' } });
  return { roomId: room.id, customerId: customer.id, customerName: customer.name, productId: product.id, branchId: branch.id };
}

@Controller()
class PreviewController {
  @Post('preview/employee-access-fixture') accessFixture() {
    return createPreviewEmployeeAccess(db);
  }
  @Get('reports/finance-portfolio') portfolio(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return receivables.getFinancePortfolio(
      status, Math.max(1, parseInt(page || '', 10) || 1),
      Math.max(1, Math.min(parseInt(limit || '', 10) || 50, 100)), startDate, endDate,
    );
  }
  @Get('branches') branches() {
    return db.branch.findMany({ where: { deletedAt: null } });
  }
  // 🔴 ตัวกรอง "ผู้ดูแล" ของหน้า /customers เติมรายชื่อจาก endpoint นี้ — เดิม preview
  // ตอบ 501 ⇒ ตัวเลือกว่างเปล่าและเจ้าของทดสอบตัวกรองนั้นไม่ได้เลย
  @Get('users') users() {
    return db.user.findMany({ select: { id: true, name: true }, take: 200 });
  }
  @Get('companies') companies() { return companies.findAll(); }
  @Get('companies/public') publicCompanyInfo() { return companyInfo.findPublic(); }
  @Get('notifications/logs/stats') notificationStats() { return previewNotificationStats.getLogStats(); }
  @Get('notifications/compliance/stats') complianceStats() { return previewNotificationStats.getComplianceStats(); }
  @Get('notifications/logs') notificationLogs(@Query('channel') channel?: string, @Query('status') status?: string) {
    return previewNotificationStats.findLogs({ channel, status });
  }
  @Get('owner-home') ownerHomeSummary() { return ownerHome.summary(currentActor()); }
  @Get('owner-home/banks') ownerHomeBanks(@Query() query: OwnerCutoffQuery) { return ownerHome.banks(currentActor(), query); }
  @Get('owner-home/profit') ownerHomeProfit(@Query() query: OwnerCutoffQuery) { return ownerHome.profit(currentActor(), query); }
  @Get('owner-home/intake') ownerHomeIntake(@Query() query: OwnerIntakeQuery) { return ownerHome.intake(currentActor(), query); }
  @Get('shop-home') shopHome(@Query('branchId') branchId?: string) { return shopHome.get(currentActor(), branchId); }
  @Get('dashboard/kpis') dashboardKpis() { return dashboardOverview.computeKPIs(); }
  @Get('dashboard/monthly-trend') dashboardTrend() { return dashboardOverview.getMonthlyTrend(); }
  @Get('dashboard/status-distribution') dashboardStatuses() { return dashboardOverview.getStatusDistribution(); }
  @Get('dashboard/branch-comparison') dashboardBranches() { return dashboardOverview.getBranchComparison(); }
  @Get('dashboard/monthly-revenue') dashboardRevenue() { return dashboardOverview.getMonthlyRevenue(); }
  @Get('dashboard/top-overdue') dashboardOverdue() { return dashboardCollections.getTopOverdue(); }
  @Get('dashboard/aging-summary') dashboardAging() { return dashboardCollections.getAgingSummary(); }
  @Get('dashboard/watch-list') dashboardWatchList() { return dashboardCollections.computeWatchList(); }
  @Get('dashboard/alerts') dashboardAlerts() { return dashboardOps.computeAlerts(); }
  @Get('dashboard/staff-performance') dashboardStaff() { return dashboardOps.getStaffPerformance(); }
  @Get('overdue/pipeline') dashboardPipeline() { return overdueQuery.getCollectionPipelineStats('OWNER'); }
  @Get('customers/upsell-candidates') customerUpsell(@Query('limit') limit = '5') {
    return customerAnalytics.getUpsellCandidates(undefined, Math.max(1, Math.min(parseInt(limit, 10) || 5, 50)));
  }
  @Get('reports/entity-profit') entityProfit(@Query('startDate') startDate: string, @Query('endDate') endDate: string) {
    return revenueReports.getEntityProfitReport(startDate, endDate);
  }
  @Get('reports/comparative-pl') comparativePL(@Query('year') year: string, @Query('month') month: string) {
    return transactionalReports.getComparativePL(Number(year), Number(month), undefined, undefined, true);
  }
  @Get('products') products(@Query() query: Record<string, string>) {
    return products.findAll({ ...query, groupAccessories: query.groupAccessories === 'true', page: Number(query.page) || 1, limit: Number(query.limit) || 50 });
  }
  @Get('products/stock') stock(@Query('branchId') branchId: string, @Query() scope: StockScopeQueryDto) {
    return stockOverview.getStock({branchId,inventoryScope:scope.inventoryScope});
  }
  @Get('products/stock/dashboard') stockDashboard(@Query('branchId') branchId: string, @Query() scope: StockScopeQueryDto) {
    return stockOverview.getStockDashboard(branchId,scope.inventoryScope,currentActor());
  }
  @Get('products/warranty/expiring') stockWarranty(@Query('branchId') branchId: string, @Query() scope: StockScopeQueryDto) {
    return stockOverview.getWarrantyExpiring(30,branchId,scope.inventoryScope);
  }
  @Get('products/transfers/pending') stockPending(@Query('branchId') branchId: string, @Query() scope: StockScopeQueryDto) {
    return stockOverview.getPendingTransfers(branchId,scope.inventoryScope);
  }
  @Post('products') createProduct(@Body() dto: CreateProductDto) { return products.create(dto); }
  @Get('products/:id') product(@Param('id') id: string) { return products.findOneDetail(id); }
  @Patch('products/:id') updateProduct(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return products.update(id, dto, currentActor().id);
  }
  @Patch('products/:id/online-listing') onlineListing(@Param('id') id: string, @Body() dto: UpdateOnlineListingDto) {
    return new ProductsOnlineListingService(db, storage as StorageService, productEdits).updateOnlineListing(id, dto, currentActor().id);
  }
  @Post('products/:id/online-listing/photos') promoteListingPhoto(@Param('id') id: string, @Body() dto: PromoteListingPhotoDto) {
    return new ProductsOnlineListingService(db, storage as StorageService, productEdits).promotePhoto(id, dto, currentActor().id);
  }
  @Get('shop/products') async catalog(@Query() query: ListProductsDto) {
    const service = new ShopCatalogService(db);
    const result = await service.listGroupedByModel(query);
    return { ...result, data: result.data.map(p => ({ ...p, stock: service.stockLabelFor(p) })) };
  }
  @Get('shop/products/:id') shopProduct(@Param('id') id: string) { return new ShopCatalogService(db).getProductDetail(id); }
  @Get('shop/products/:id/photos/:angle') shopPhoto(@Param('id') id: string, @Param('angle') angle: string, @Res() res: Response) {
    return new ShopProductPhotoController(db).photo(id, angle, res);
  }
  @Get('products/:id/readiness') readiness(@Param('id') id: string) { return products.getReadiness(id); }
  @Get('purchase-orders') purchaseOrders(@Query() query: Record<string, string>) {
    return poQuery.findAll({ status: query.status, supplierId: query.supplierId, page: Number(query.page) || 1, limit: Number(query.limit) || 50 });
  }
  @Get('purchase-orders/:poId/goods-receivings/:id')
  async receivingDocument(@Param('poId') poId: string, @Param('id') id: string) {
    if (!currentActor().accessibleCompanies.includes('SHOP') || !['OWNER','ACCOUNTANT','BRANCH_MANAGER','FINANCE_MANAGER'].includes(currentActor().role)) {
      throw new ForbiddenException();
    }
    return decorateReceivingForRole(await poQuery.getGoodsReceivingById(poId, id), currentActor().role);
  }
  @Get('purchase-orders/summary') purchaseSummary() { return poQuery.getSummary(); }
  @Get('purchase-orders/qc-pending') qcPending(@Query() query: Record<string, string>) {
    return poQuery.getQCPending({ branchId: query.branchId, poId: query.poId,
      page: Number(query.page) || 1, limit: Number(query.limit) || 50 });
  }
  @Get('promotions/active') promotions() { return promotions.findActivePromotions(); }
  @Get('interest-configs/resolved') resolvedInterest(@Query('category') category: string) { return interestConfigs.resolveConfig(category); }
  // ProductDetailPage (useGfinTables) reads settings alongside the three tables since 49a40a1a1.
  @Get('gfin-config/settings') gfinSettings() { return gfin.getSettings(); }
  @Get('gfin-config/max-prices') maxPrices() { return gfin.listMaxPrices(); }
  @Get('gfin-config/overprice-rules') overprice() { return gfin.listOverpriceRules(); }
  @Get('gfin-config/rate-factors') rateFactors() { return gfin.listRateFactors(); }
  @Get('settings/ui-flags') uiFlags() { return new SettingsFlagsService(db).getUiFlags(); }
  // 🔴 ส่ง DTO ทั้งก้อนต่อ — เวอร์ชันเดิมแกะพารามิเตอร์รายตัว ตัวกรองใหม่จึงหายเงียบ ๆ
  // และเจ้าของจะทดสอบบน preview แล้วเห็น "พฤติกรรมเดิม" โดยไม่มีอะไรฟ้อง
  @Get('customers/export') customersExport(@Query() query: CustomersListQueryDto) {
    return customerQuery.exportRows(query);
  }
  @Get('imported-sales/summary') importedSalesSummary(@Query() query: QueryImportedSalesDto) { return importedSales.summary(query); }
  @Get('imported-sales') importedSalesList(@Query() query: QueryImportedSalesDto) { return importedSales.list(query); }
  @Get('sales/export') salesExport(@Query() query: SalesListQueryDto) { return salesQuery.exportRows(query, currentActor()); }
  @Get('sales/salespersons') salespersons() { return salesQuery.getSalespersons(currentActor()); }
  @Get('sales/top-products') topProducts() { return salesQuery.getTopSellingProducts(currentActor()); }
  @Get('sales') sales(@Query() query: SalesListQueryDto) { return salesQuery.findAll(query, currentActor()); }
  @Post('sales') createPosSale(@Body() dto: CreateSaleDto) { return posSales.create(dto, currentActor().id, currentActor().role); }
  @Post('sales/gfin-quote') gfinQuote(@Body() dto: GfinSaleQuoteDto) { return previewGfinSale(db, dto, currentActor()); }
  @Get('external-finance/companies') financeCompanies() { return db.externalFinanceCompany.findMany({ where: { isActive: true } }); }
  @Get('sales/config') config() { return loadInstallmentConfig(db); }
  @Get('sales/:id') sale(@Param('id') id: string) { return salesQuery.findOne(id, currentActor()); }
  @Get('bookings') bookings(@Query() query: Record<string, string>) {
    return bookingQuery.findAll({ ...query, page: Math.max(1, Number(query.page) || 1), limit: Math.min(200, Math.max(1, Number(query.limit) || 50)) }, currentActor());
  }
  @Get('bookings/:id') booking(@Param('id') id: string) { return bookingQuery.findOne(id, currentActor()); }
  @Get('contracts/export') contractsExport(@Query() query: ContractsListQueryDto) { return contractQuery.exportRows(query, currentActor()); }
  @Get('contracts') contracts(@Query() query: ContractsListQueryDto) { return contractQuery.findAll(query, currentActor()); }
  @Get('customers') customers(@Query() query: CustomersListQueryDto) {
    return customerQuery.findAll({
      ...query,
      page: Math.max(1, Number(query.page) || 1),
      limit: Math.max(1, Math.min(Number(query.limit) || 50, 100)),
    });
  }
  @Get('interest-configs/by-category/:category') interest(@Param('category') category: string) {
    return db.interestConfig.findFirst({ where: { productCategories: { has: category as never }, isActive: true } });
  }
  @Post('contracts/quote') quoteContract(@Body() dto: ContractQuoteDto) { return new ContractQuoteService(db).resolve(dto, currentActor()); }
  @Post('contracts') @UseGuards(JwtAuthGuard) @UseInterceptors(ContractEvidenceCaptureInterceptor) createContract(@Body() dto: CreateContractDto) { return lifecycle.create(dto, currentActor().id, currentActor().role); }
  @Get('contracts/:id') contract(@Param('id') id: string) { return contractQuery.findOne(id); }
  @Get('preview/info') info() {
    return info;
  }
  @Post('preview/fixture') fixture() {
    return fixture(`ทดสอบเบราว์เซอร์ ${Date.now()}`);
  }
  @Post('preview/message-search-fixture') async messageSearchFixture() {
    const key = `ค้นย้อนหลัง-${randomUUID().slice(0, 8)}`;
    const room = await db.chatRoom.create({ data: {
      channel: 'LINE_SHOP', displayName: 'ห้องตรวจค้นข้อความย้อนหลัง', assignedToId: currentActor().id,
      lastMessageAt: new Date(), waitingSince: new Date(), lastCustomerAt: new Date(),
    } });
    const start = Date.now() - 180 * 60_000;
    const target = await db.chatMessage.create({ data: {
      roomId: room.id, role: 'CUSTOMER', type: 'TEXT',
      text: `รายละเอียดรุ่นที่คุยกันก่อนหน้านี้ ${key} ขอสีดำค่ะ`, createdAt: new Date(start),
    } });
    await db.chatMessage.createMany({ data: Array.from({ length: 150 }, (_, i) => ({
      roomId: room.id, role: 'CUSTOMER' as const, type: 'TEXT' as const,
      text: `บทสนทนาต่อมา ${i + 1}`, createdAt: new Date(start + (i + 1) * 60_000),
    })) });
    return { roomId: room.id, messageId: target.id, key, text: target.text };
  }
  @Get('staff-chat/rooms') async rooms(@Query('company') company = 'SHOP', @Query() query: SessionQueryDto) {
    // Search exercises the real production predicate and permission checks on synthetic data.
    if (query.search) return manager.listRooms({
      company: company.toUpperCase() === 'FINANCE' ? 'FINANCE' : 'SHOP', search: query.search,
      waiting: query.waiting, expired: query.expired, openOnly: query.openOnly,
      assignedToId: query.assignedToId, unassignedOnly: query.unassignedOnly,
      channels: query.channels?.split(',') as ChatChannel[] | undefined,
      page: query.page, limit: query.limit,
    }, currentActor());
    const data = await db.chatRoom.findMany({
      where: { deletedAt: null, channel: company.toUpperCase() === 'FINANCE' ? 'LINE_FINANCE' : { not: 'LINE_FINANCE' } },
      include: { customer: true, assignedTo: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return { data, total: data.length, page: 1, totalPages: 1 };
  }
  @Get('staff-chat/rooms/counts') counts(@Query('company') company = 'SHOP', @Query('tab') tab?: string) {
    return manager.getRoomBadgeCounts(currentActor().id, {
      company: company.toUpperCase() === 'FINANCE' ? 'FINANCE' : 'SHOP',
      tab: tab === 'mine' || tab === 'waiting' ? tab : 'all',
    });
  }
  @Get('staff-chat/ai/settings') settings() {
    return {};
  }
  @Get('staff-chat/rooms/:id') async room(@Param('id') id: string) {
    return {
      ...(await db.chatRoom.findUnique({
        where: { id },
        include: { customer: true, assignedTo: { select: { id: true, name: true } } },
      })),
      tags: [],
      notes: [],
    };
  }
  @Get('staff-chat/rooms/:id/messages/search') async searchRoomMessages(@Param('id') roomId: string, @Query('q') q: string, @Query('page') page = '1', @Query('company') company?: string) {
    return manager.searchRoomMessages(roomId, { q: q.trim(), page: Math.max(1, Number(page) || 1), limit: 20 }, currentActor(), company?.toUpperCase() === 'FINANCE' ? 'FINANCE' : 'SHOP');
  }
  @Get('staff-chat/rooms/:id/messages') async messages(@Param('id') roomId: string, @Query('around') around?: string, @Query('company') company?: string) {
    const messages = around
      ? await manager.getMessageContext(roomId, around, currentActor(), company?.toUpperCase() === 'FINANCE' ? 'FINANCE' : 'SHOP')
      : await manager.getRecentMessages(roomId, 100);
    return messages.map(message => ({...message, mediaUrl: message.mediaUrl?.startsWith('staff-chat/library/') ? `/api/admin/preview/library/media/${message.id}` : message.mediaUrl}));
  }
  @Patch('staff-chat/rooms/:id/customer') link(
    @Param('id') id: string,
    @Body('customerId') customerId: string,
  ) {
    return manager.linkCustomer(id, customerId, currentActor());
  }
  @Get('customers/search') searchCustomers(@Query('q') q = '') {
    return customerQuery.search(q);
  }
  // ต้องตรงกับ CustomersController จริง (customers.controller.ts):
  //   GET customers/:id        → findOne + ปิดบังเลขบัตรให้ SALES (อินบ็อกซ์/สร้างสัญญา/OCR ใช้)
  //   GET customers/:id/detail → findDetail + ปิดบังเลขบัตรให้ SALES (หน้ารายละเอียดลูกค้าใช้)
  // เดิม endpoint นี้คืน raw customer row + contracts/sales ว่างเปล่า ทำให้หน้ารายละเอียดลูกค้าพังบน preview (R9)
  @Get('customers/:id/blacklist') customerBlacklist(@Param('id') id: string) {
    return new CustomerBlacklistService(db, new CustomerPiiService(db)).evaluate(id);
  }
  @Get('customers/:id/detail') async customerDetail(@Param('id') id: string) {
    return maskForActor(await customerQuery.findDetail(id));
  }
  // ต้องตรงกับ CustomerJourneyController จริง: ส่ง DTO ทั้งก้อน + ผู้ใช้/บทบาทของ preview
  // service กรองกลุ่มตามบทบาทเอง (resolveJourneyGroups/roleSeesGroup อ่าน JOURNEY_HIDDEN_GROUPS) เหมือน controller จริง
  @Get('customers/:id/journey') customerJourneyList(@Param('id') id: string, @Query() query: JourneyListQueryDto) {
    return customerJourney.list(id, query, { id: currentActor().id, role: currentActor().role });
  }
  @Get('customers/:id/journey/summary') customerJourneySummary(@Param('id') id: string) {
    return customerJourney.summary(id, { id: currentActor().id, role: currentActor().role });
  }
  @Get('customers/:id') async customer(@Param('id') id: string) {
    return maskForActor(await customerQuery.findOne(id));
  }
}

function maskForActor<T extends { nationalId?: string | null }>(customer: T): T {
  if (currentActor().role !== 'SALES') return customer;
  return { ...customer, nationalId: customer.nationalId ? maskNationalId(customer.nationalId) : customer.nationalId };
}

registerContractEvidenceCapture(PreviewController.prototype.createContract);

async function main() {
  await db.$connect();
  const tradeIn = await seedTradeInShop(db, 'LOCAL PREVIEW BRANCH');
  await seedTradeInAppraisal(db);
  await seedPreviewStock(db, tradeIn.user.id);
  const previewStaffLine = 'U' + '1'.repeat(32);
  const user = await db.user.upsert({
    where: { email: 'preview@test.invalid' },
    update: { lineStaffUserId: previewStaffLine },
    create: {
      email: 'preview@test.invalid',
      lineStaffUserId: previewStaffLine,
      password: 'unused',
      name: 'ผู้ทดสอบ Local',
      role: 'OWNER',
    },
  });
  const actor = { id: user.id, role: 'OWNER', accessibleCompanies: ['SHOP', 'FINANCE'] };
  previewActors.owner = actor;
  const receiver = await db.user.upsert({ where: { email: 'preview-handoff@test.invalid' }, update: { isActive: true, deletedAt: null, role: 'FINANCE_MANAGER', accessibleCompanies: ['SHOP'] }, create: { email: 'preview-handoff@test.invalid', password: 'unused', name: 'ผู้รับงานจำลอง', role: 'FINANCE_MANAGER', accessibleCompanies: ['SHOP'] } });
  previewActors.receiver = { id: receiver.id, role: 'FINANCE_MANAGER', accessibleCompanies: ['SHOP'] };
  if (!(await db.interestConfig.count({ where: { productCategories: { has: 'PHONE_NEW' }, isActive: true } }))) {
    await db.interestConfig.create({ data: { name: 'LOCAL PREVIEW PLAN', productCategories: ['PHONE_NEW'],
      interestRate: 0.10, minDownPaymentPct: 0.20, storeCommissionPct: 0, vatPct: 0,
      minInstallmentMonths: 6, maxInstallmentMonths: 12, isActive: true } });
  }
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  [
    'SYNTHETIC BANK STATEMENT - LOCAL TEST ONLY',
    'Account: TEST ACCOUNT / Bank: TEST BANK',
    'Period: January 1 - March 31, 2026',
    'January: salary income 20000, expenses 12000',
    'February: salary income 20000, expenses 12000',
    'March: salary income 20000, expenses 12000',
    'Total deposits 60000; total withdrawals 36000',
    'Opening balance 0; closing balance 24000',
  ].forEach((line, index) => page.drawText(line, { x: 35, y: 780 - index * 30, size: 13 }));
  pdf = Buffer.from(await doc.save());
  // Synthetic source message always stays local, including when real storage is selected.
  await mkdir(dirname(localFile('staff-chat/demo.pdf')), { recursive: true });
  await writeFile(localFile('staff-chat/demo.pdf'), pdf);
  const storageForPreview = realStorage
    ? {
        configured: true,
        getSignedDownloadUrl: realStorage ? (storage as StorageService).getSignedDownloadUrl.bind(storage) : undefined,
        upload: storage.upload.bind(storage),
        delete: storage.delete.bind(storage),
        getStream: (key: string) =>
          key === 'staff-chat/demo.pdf'
            ? Promise.resolve(createReadStream(localFile(key)))
            : storage.getStream(key),
      }
    : storage;
  let room = await db.chatRoom.findFirst({
    where: { displayName: { startsWith: 'ห้องลองแนบไฟล์' } },
  });
  if (!room) {
    const created = await fixture('ห้องลองแนบไฟล์ · AI จำลอง');
    room = await db.chatRoom.findUniqueOrThrow({ where: { id: created.roomId } });
  }
  let resultRoom = await db.chatRoom.findFirst({
    where: { displayName: { startsWith: 'ห้องตัวอย่างผลวิเคราะห์' } },
  });
  if (!resultRoom) {
    const created = await fixture('ห้องตัวอย่างผลวิเคราะห์ · AI จำลอง');
    resultRoom = await db.chatRoom.update({
      where: { id: created.roomId },
      data: { customerId: created.customerId },
    });
  }
  await seedPreviewPortfolio(db, actor.id);
  await seedPreviewEmployeeAccess(db);
  await seedOwnerIntake(db, actor.id);
  const shopBranch = await db.branch.findFirstOrThrow({ where: { name: 'LOCAL PREVIEW BRANCH', deletedAt: null } });
  const staff = await db.user.upsert({
    where: { email: 'preview-branch-manager@test.invalid' },
    update: { branchId: shopBranch.id },
    create: { email: 'preview-branch-manager@test.invalid', name: 'ผู้จัดการสาขาจำลอง', password: 'unused', role: 'BRANCH_MANAGER', branchId: shopBranch.id, accessibleCompanies: ['SHOP'] },
  });
  previewActors.branchManager = { id: staff.id, role: staff.role, branchId: staff.branchId, accessibleCompanies: staff.accessibleCompanies };
  for (const [key, role] of [['sales', 'SALES'], ['accountant', 'ACCOUNTANT'], ['financeManager', 'FINANCE_MANAGER']] as const) {
    const email = 'preview-' + key.toLowerCase() + '@test.invalid';
    const fields = { role, branchId: shopBranch.id, accessibleCompanies: role === 'SALES' ? ['SHOP'] : ['SHOP', 'FINANCE'] };
    const employee = await db.user.upsert({ where: { email }, update: fields, create: { ...fields, email, password: 'unused', name: 'LOCAL ' + role } });
    previewActors[key] = { ...fields, id: employee.id };
  }
  const salesFixture = await seedPreviewSales(db, actor);
  await seedPreviewExternalFinanceSale(db, actor.id);
  await seedPreviewGfinPos(db);
  await db.systemConfig.upsert({where:{key:'chat_analytics_v2_enabled'},create:{key:'chat_analytics_v2_enabled',value:'true'},update:{value:'true',deletedAt:null}});
  const chatWorkRooms = await seedChatWork(db, manager, actor.id);
  const facebookComments = await previewFacebookComments(db, actor.id);
  await db.systemConfig.upsert({where:{key:'chat_cloud_library_enabled'},create:{key:'chat_cloud_library_enabled',value:'true'},update:{value:'true',deletedAt:null}});
  await db.cannedResponse.upsert({where:{shortcut:'/preview-thanks'},create:{shortcut:'/preview-thanks',title:'ขอบคุณ (ตัวอย่าง)',content:'ขอบคุณที่สนใจ BESTCHOICE ครับ'},update:{}});
  const appointmentFixture = await seedAppointmentPreview(db, actor.id);
  const library = previewChatLibrary(db, manager, storageForPreview as StorageService, () => currentActor().id);
  Object.assign(library.router, { dispatch });
  const afterSales = previewAfterSales(db, storageForPreview as StorageService, () => currentActor());
  const staffRules = new StaffNotifyRulesService(db, new AuditService(db));
  const staffLine = new StaffLineConfigService({
    getValue: async (_integration: string, key: string) => {
      if (key === 'channelToken') return 'local-preview';
      if (key === 'notifyTargets') return 'C' + '2'.repeat(32);
      return null;
    },
  } as never);
  const simulatePersonalPush = (recipient: string) => {
    if (recipient !== previewStaffLine) throw new Error('Local preview only delivers samples to the synthetic owner');
    return { status: 'SENT' };
  };
  class PreviewStaffNotify extends StaffNotifyService {
    override async sendSample(...args: Parameters<StaffNotifyService['sendSample']>) {
      const result = await super.sendSample(...args);
      return { ...result, simulated: true };
    }
  }
  const staffNotify = new PreviewStaffNotify(db, staffRules, staffLine,
    { send: async (dto: { recipient: string }) => simulatePersonalPush(dto.recipient) } as never,
    { sendFlexMessage: async (recipient: string) => simulatePersonalPush(recipient) } as never);

  const module = await Test.createTestingModule({
    controllers: [StaffNotifyController, ChatDispatchController, StoreAppointmentsController, AppointmentLinksController, AppointmentPublicController, ChatLibraryController, library.controller, previewChatAnalytics(db,manager,()=>currentActor().id,previewActors.receiver.id), ChatAnalyticsController,
      ChatServiceRequestController, AfterSalesController, afterSales.controller,
      FacebookCommentsController, facebookComments.controller,
      ChatHandoffController, RoomNotesController, TodosController, ChatFollowUpController, ChatSalesContextController, ChatWorkController, ChatWorkSettingsController, StaffInboxController, previewWorkController(db, manager, () => currentActor().id),
      TradeInController, ContactsController, ProductPhotosController, ReorderPointsController, BranchReceivingController, SuppliersController,
      ContractDocumentsController, DocumentsController,
      RoomCreditController,
      RoomAssistanceController,
      OcrController,
      CustomerCreditCheckController,
      GlobalCreditCheckController,
      PreviewController, EmployeeAccessController,
    ],
    providers: [
      { provide: StaffNotifyService, useValue: staffNotify },
      { provide: ShopGroupReports, useValue: new ShopGroupReports(db, new OwnerIntakeService(db), staffNotify, staffRules) },
      { provide: StaffNotifyRulesService, useValue: staffRules },
      { provide: StaffLineConfigService, useValue: staffLine },
      { provide: StaffLineLinkService, useValue: {} },
      { provide: ChatDispatchService, useValue: dispatch }, GeneratedDocumentsService, AccessGeneratedDocumentsBoundaries, ContractSignaturesAccessService, AccessSignaturesBoundaries, AppointmentConfirmationService, StoreAppointmentsService, AppointmentScheduleService, AppointmentLinksService, ChatLibraryService, ChatLibraryDeliveryService, { provide: MessageRouterService, useValue: library.router }, ChatAnalyticsV2Service, ChatSalesAttributionService,
      ChatServiceRequestService, ChatServiceCaseLinkService, ...afterSales.providers,
      FacebookCommentRefreshService, { provide: FacebookCommentIngestService, useValue: facebookComments.ingest }, FacebookCommentWorkService, FacebookCommentReplyService, { provide: FacebookCommentClient, useValue: facebookComments.client },
      ChatHandoffService, NoteMentionService, { provide: StaffMessageService, useValue: Object.assign(Object.create(StaffMessageService.prototype), { prisma: db }) }, ChatSalesDispositionService, TodosService, ChatFollowUpService, ChatSalesContextService, JourneySummaryService, JourneyStateService, ChatWorkQueryService, ChatWorkSettingsService, StaffInboxService, ChatWorkAccessService,
      ...tradeInProviders(db, storageForPreview as StorageService),
      BranchReceivingService, ReorderPointsService, { provide: SuppliersService, useValue: new SuppliersService(db, new ContactResolverService(db)) },
      ProductPhotosService, ProductEditTracker, DocumentsService, ContractDocumentsService, ContractFileAccessGuard,
      AccessContractFilesBoundaries, AccessPartySourceService, AccessProcurementSourceService, AccessDocumentTemplateBoundaries, AccessResourceService, AccessSnapshotService,
      EmployeeAccessService, EmployeeAccessConsoleService,
      { provide: SettingsService, useValue: { findAll: () => db.systemConfig.findMany() } },
      { provide: NotificationsService, useValue: { send: () => { throw new Error('Document preview cannot send notifications'); } } },
      RoomCreditService,
      PrepareOfferService, RoomAiAccessService, SearchProductsTool, CalculateInstallmentTool,
      { provide: AiTextService, useValue: { isAvailable: true, generate: async () => JSON.stringify({
        summary: 'ตัวอย่าง AI จำลอง: สนใจ iPhone 15 งบเงินสด 15,000 บาท', searchQuery: 'iPhone 15', maxPriceThb: 15000,
      }) } },
      { provide: PrismaService, useValue: db },
      { provide: StorageService, useValue: storageForPreview },
      { provide: OcrService, useValue: ocr },
      { provide: CreditCheckService, useValue: credits },
      { provide: JourneyEntryWriter, useValue: { recordAfterCommit: async () => undefined, recordInTx: async () => undefined } },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate: (context: { switchToHttp(): { getRequest(): { user: unknown } } }) => {
        context.switchToHttp().getRequest().user = currentActor();
        return true;
      },
    })
    .overrideGuard(BranchGuard)
    .useValue({ canActivate: () => true })
    .compile();
  process.env.PUPPETEER_EXECUTABLE_PATH ||= chromium.executablePath();
  const documentsFixture = await seedPreviewDocuments(db, module.get(DocumentsService), actor.id);
  const app = module.createNestApplication({ logger: false });
  app.use(json({ limit: '20mb' }));
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.use((req, res, next) => {
    req.url = req.url.replace(/^\/api\/admin(?=\/|$)/, '/api');
    next();
  });
  app.use(previewLogin(realOcr));
  app.use((req, res, next) => {
    const path = req.path;
    // Explicit app-shell fixtures. Unsupported endpoints must not masquerade as empty data.
    if (req.method === 'GET') {
      const shellData = {
        '/api/settings/test-mode': { enabled: false },
        '/api/overdue/collections-flag': { enabled: false },
        '/api/staff-chat/appointments/due': [],
        '/api/staff-chat/staff/online': [],
        '/api/staff-chat/unread-count': { unread: 0 },
        // ป้าย "ตัดสินค้า" บนเมนูข้าง (ก้อน 3 #1677) — preview ไม่มีคำขอตัดสินค้า จึงตอบ 0 แทน 501 ที่ทำให้ด่าน browser errors ล้ม
        '/api/stock-adjustments/pending-count': { total: 0 },
      };
      if (Object.prototype.hasOwnProperty.call(shellData, path)) return res.json(shellData[path]);
    }
    if (path.endsWith('/suggest'))
      return res.json({ suggestions: [], detectedProducts: [], processingTimeMs: 0 });
    if (path.endsWith('/chat-summary'))
      return res.json({
        activeContracts: [],
        recentPayments: [],
        callLogs: [],
        totalOutstanding: '0',
      });
    if (path.endsWith('/risk-flag')) return res.json({ riskLevel: 'LOW', overdueContracts: [] });
    if (path.endsWith('/tier'))
      return res.json({
        tier: 'NEW',
        reasons: [],
        history: {
          totalContracts: 0,
          closedContracts: 0,
          activeContracts: 0,
          onTimePaymentPct: 0,
          onTimePayments: 0,
          latePayments: 0,
          maxOverdueDays: 0,
          currentOutstanding: 0,
          hasBadDebt: false,
          hasRepossession: false,
        },
      });
    if (path.endsWith('/points'))
      return res.json({ balance: 0, lifetimeEarned: 0, lifetimeRedeemed: 0, referralCount: 0 });
    if (path.startsWith('/api/loyalty/referral-stats/'))
      return res.json({
        totalReferrals: 0,
        referralsWithContract: 0,
        totalPointsFromReferrals: 0,
        referrals: [],
      });
    if (
      path === '/api/audit/logs' ||
      /^\/api\/loyalty\/[^/]+\/history$/.test(path)
    )
      return res.json({ data: [], total: 0 });
    if (
      (req.method === 'GET' && [
        '/api/reorder-points', '/api/reorder-points/low-stock', '/api/reorder-points/alerts',
        '/api/branch-receiving', '/api/branch-receiving/pending-deliveries',
        '/api/suppliers', '/api/purchase-orders', '/api/purchase-orders/summary',
      ].includes(path)) ||
      (req.method === 'GET' && /^\/api\/purchase-orders\/[^/]+\/goods-receivings\/[^/]+$/.test(path)) ||
      path.startsWith('/api/shop/products') ||
      (req.method === 'GET' && ['/api/imported-sales', '/api/imported-sales/summary'].includes(path)) ||
      /^\/api\/employee-access(?:\/|$)/.test(path) ||
      /^\/api\/(store-appointments|store-appointment-links|store-appointments-public)(\/|$)/.test(path) ||
      /^\/api\/(todos|trade-ins|contacts|promotions|gfin-config|documents|preview|auth\/me|credit-checks|ocr\/bank-statement|products|contracts|interest-configs|sales|bookings)/.test(path) || path.startsWith('/api/chat-analytics/v2/') || path.startsWith('/api/staff-chat/facebook-comments') || path.startsWith('/api/staff-chat/service-requests/') || path.startsWith('/api/after-sales') || path === '/api/customers' || path === '/api/users' ||
      /^\/api\/customers\/(search|[^/]+(?:\/credit-check.*|\/blacklist|\/detail|\/journey(?:\/summary)?)?)$/.test(path) ||
      (path === '/api/staff-chat/canned-responses' || /^\/api\/staff-chat\/rooms\/[^/]+\/canned-responses\/[^/]+\/preview$/.test(path)) ||
      /^\/api\/staff-chat\/library\//.test(path) ||
      /^\/api\/staff-chat\/rooms(?:\/(counts|[^/]+(?:\/(messages(?:\/search)?|read|notes(?:\/[^/]+(?:\/pin)?)?|products|cross-channel|sales-disposition|eligible-staff|handoffs|follow-ups|service-requests|service-intake-options|finance-applications|sales-context(?:\/credit\/[^/]+)?|customer|prepare-offer|credit-check.*))?))?$/.test(
        path,
      ) ||
      /^\/api\/staff-chat\/(handoffs\/[^/]+|follow-ups\/[^/]+|dispatch(?:\/(?:readiness|heartbeat))?|work|work-settings|work-notifications(?:\/[^/]+\/read)?|work-targets\/[^/]+\/[^/]+)$/.test(path) ||
      path === '/api/staff-chat/ai/settings' || path === '/api/companies/public' || (req.method === 'GET' && ['/api/notifications/logs', '/api/notifications/logs/stats', '/api/notifications/compliance/stats'].includes(path)) ||
      (path === '/api/staff-notify/rules' && ['GET', 'PUT'].includes(req.method)) || (path === '/api/staff-notify/test' && req.method === 'POST') || path === '/api/owner-home' || path === '/api/owner-home/intake' || path === '/api/owner-home/banks' || path === '/api/owner-home/profit' || path === '/api/shop-home' || path === '/api/reports/finance-portfolio' ||
      path === '/api/external-finance/companies' || path === '/api/settings/ui-flags' || path === '/api/branches' || path === '/api/companies' || path === '/api/overdue/pipeline' || path === '/api/purchase-orders/qc-pending' ||
      /^\/api\/dashboard\/(kpis|monthly-trend|status-distribution|branch-comparison|monthly-revenue|top-overdue|aging-summary|watch-list|alerts|staff-performance)$/.test(path) ||
      /^\/api\/reports\/(entity-profit|comparative-pl)$/.test(path)
    )
      return next();
    return res.status(501).json({ message: 'เมนูนี้ยังไม่รองรับใน local preview', code: 'LOCAL_PREVIEW_UNSUPPORTED' });
  });
  await app.listen(0, '127.0.0.1');
  const credit = app.get(RoomCreditService);
  if (!realOcr && !(await db.roomCreditAnalysis.count({ where: { roomId: resultRoom.id } }))) {
    const file = await credit.upload(
      resultRoom.id,
      { buffer: pdf, mimetype: 'application/pdf' } as Express.Multer.File,
      actor,
    );
    await credit.analyze(resultRoom.id, [file.id], actor);
  }
  const apiOrigin = await app.getUrl();
  const vite = spawn(
    process.execPath,
    [join(process.env.CREDIT_REPO_ROOT!, 'tools/preview-chat-credit-vite.mjs')],
    {
      env: { ...process.env, CREDIT_API_ORIGIN: apiOrigin },
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    },
  );
  const appointmentMessages = module.get(AppointmentConfirmationService);
  const confirmationTimer = setInterval(() => void appointmentMessages.flush(), 1000);
  let stopping = false;
  const stop = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    clearInterval(confirmationTimer);
    if (vite.pid && vite.exitCode === null && vite.signalCode === null) {
      const exited = new Promise<void>(resolve => vite.once('exit', () => resolve()));
      vite.kill('SIGTERM');
      await exited;
    }
    await app.close();
    await db.$disconnect();
    await unlink(join(root, 'runtime.json')).catch(() => {});
    process.exit(code);
  };
  process.once('SIGTERM', () => void stop());
  process.once('SIGINT', () => void stop());
  vite.once('error', error => { console.error(error.message); void stop(1); });
  vite.once('exit', () => { if (!stopping) void stop(1); });
  await new Promise<void>(ready => {
    const timeout = setTimeout(() => { console.error('Preview Vite startup timed out'); void stop(1); }, 30000);
    vite.once('message', () => { clearTimeout(timeout); ready(); });
  });
  info = {
    appointmentFixture,
    chatWorkRooms,
    previewActors,
    isolated: true,
    repoRoot: process.env.CREDIT_REPO_ROOT,
    runId: process.env.CREDIT_LOCAL_RUN_ID ?? null,
    sourceFingerprint: process.env.CREDIT_SOURCE_FINGERPRINT ?? null,
    sourceRevision: process.env.CREDIT_SOURCE_REVISION ?? null,
    startedAt: new Date().toISOString(),
    ocr: realOcr ? 'real' : 'mock',
    storage: realStorage ? 'gcs' : 'local-files',
    roomUrl: `http://localhost:${process.env.CREDIT_PREVIEW_PORT || 5187}/inbox/${room.id}`,
    resultUrl: `http://localhost:${process.env.CREDIT_PREVIEW_PORT || 5187}/inbox/${resultRoom.id}`,
    saleUrl: `http://localhost:${process.env.CREDIT_PREVIEW_PORT || 5187}/sales?saleId=${salesFixture.saleId}`,
    documentUrl: `http://localhost:${process.env.CREDIT_PREVIEW_PORT || 5187}/contracts/${documentsFixture.contractId}`,
    bookingUrl: `http://localhost:${process.env.CREDIT_PREVIEW_PORT || 5187}/bookings?bookingId=${salesFixture.bookingId}`,
    queueUrl: `http://localhost:${process.env.CREDIT_PREVIEW_PORT || 5187}/credit-checks`,
    apiOrigin,
    apiPid: process.pid,
    vitePid: vite.pid,
  };
  writeFileSync(join(root, 'runtime.json'), JSON.stringify(info, null, 2));
  console.log(JSON.stringify(info));
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Preview failed');
  process.exit(1);
});
