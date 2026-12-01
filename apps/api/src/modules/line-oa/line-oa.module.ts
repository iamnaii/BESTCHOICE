import { Module, forwardRef } from '@nestjs/common';
import { LineOaController } from './line-oa.controller';
import { LineOaChatbotController } from './line-oa-chatbot.controller';
import { LineOaPaymentController } from './line-oa-payment.controller';
import { LineOaCampaignController } from './line-oa-campaign.controller';
import { LiffApiController } from './liff-api.controller';
import { LiffDownloadController } from './liff-download.controller';
import { LiffWarrantyController } from './liff-warranty.controller';
import { LineLinkInviteController } from './link-invite.controller';
import { LiffWarrantyService } from './liff-warranty.service';
import { LiffAfterSalesService } from './liff-after-sales.service';
import { LineLoginController } from './line-login.controller';
import { BroadcastController } from './broadcast.controller';
import { LineOaService } from './line-oa.service';
import { LiffApiService } from './liff-api.service';
import { CustomerPortalService } from './services/customer-portal.service';
import { LiffDownloadTicketService } from './services/liff-download-ticket.service';
import { LineWebhookGuard } from './line-webhook.guard';
import { LiffTokenGuard } from './guards/liff-token.guard';
import { PromptPayQrService } from './promptpay/promptpay-qr.service';
import { PaymentLinkService } from './payment-links/payment-link.service';
import { PaymentEvidenceService } from './services/payment-evidence.service';
import { RichMenuService } from './rich-menu/rich-menu.service';
import { RichMenuRendererService } from './rich-menu/rich-menu-renderer.service';
import { ChatbotService } from './chatbot.service';
import { QuickReplyService } from './quick-reply.service';
import { ShopDomainHandler } from './shop-domain.handler';
import { FlexTemplatesService } from './flex-templates.service';
import { BroadcastService } from './broadcast.service';
import { ContractsModule } from '../contracts/contracts.module';
import { PDPAModule } from '../pdpa/pdpa.module';
import { ChatbotFinanceModule } from '../chatbot-finance/chatbot-finance.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { ChatEngineModule } from '../chat-engine/chat-engine.module';
import { StaffChatModule } from '../staff-chat/staff-chat.module';
import { ChatProspectsModule } from '../chat-prospects/chat-prospects.module';
import { CustomerJourneyModule } from '../customer-journey/customer-journey.module';

@Module({
  imports: [
    forwardRef(() => ContractsModule),
    PDPAModule,
    forwardRef(() => ChatbotFinanceModule),
    IntegrationsModule,
    forwardRef(() => ChatEngineModule),
    // Phase 5 — Quick Reply postback routing (LineOaChatbotController
    // injects QuickReplyPostbackRouterService). StaffChatModule already
    // depends transitively on LineOaModule via ChatEngineModule, so we
    // wrap with forwardRef to break the cycle.
    forwardRef(() => StaffChatModule),
    // ผู้สนใจอัตโนมัติจากแชท (Task 10) — LineOaService inject
    // CustomerMergeService เพื่อดูด placeholder ตอน LINE ถูกผูกกับลูกค้าจริง
    // (ChatProspectsModule import แค่ CustomerJourneyModule ที่ไม่ import อะไรกลับมาหา line-oa — ไม่มีวงจร ไม่ต้อง forwardRef)
    ChatProspectsModule,
    // การเดินทางของลูกค้า — LineOaService บันทึก LINE_LINKED
    // (CustomerJourneyModule ไม่ import โมดูลแชทหรือ LINE กลับมา จึงไม่มีวงจร)
    CustomerJourneyModule,
  ],
  controllers: [
    LineOaController,
    LineOaChatbotController,
    LineOaPaymentController,
    LineOaCampaignController,
    LiffApiController,
    LiffDownloadController,
    LiffWarrantyController,
    LineLinkInviteController,
    LineLoginController,
    BroadcastController,
  ],
  providers: [
    LineOaService,
    LiffApiService,
    CustomerPortalService,
    LiffDownloadTicketService,
    LiffWarrantyService,
    LiffAfterSalesService,
    LineWebhookGuard,
    LiffTokenGuard,
    PromptPayQrService,
    PaymentLinkService,
    PaymentEvidenceService,
    RichMenuService,
    RichMenuRendererService,
    ChatbotService,
    QuickReplyService,
    ShopDomainHandler,
    FlexTemplatesService,
    BroadcastService,
  ],
  exports: [
    LineOaService,
    LiffApiService,
    CustomerPortalService,
    LiffWarrantyService,
    LiffAfterSalesService,
    PromptPayQrService,
    PaymentLinkService,
    RichMenuService,
    ShopDomainHandler,
    FlexTemplatesService,
    QuickReplyService,
  ],
})
export class LineOaModule {}
