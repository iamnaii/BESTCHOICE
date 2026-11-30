import { Module, forwardRef } from '@nestjs/common';
import { ChatbotFinanceModule } from '../chatbot-finance/chatbot-finance.module';
import { ShopAccountOtpController } from './shop-account-otp.controller';
import { ShopAccountController } from './shop-account.controller';
import { ShopAccountSessionService } from './shop-account-session.service';
import { ShopAccountSessionGuard } from './shop-account-session.guard';

/**
 * CRM ก้อน 3 — `/api/shop/account/*` (สเปก 2026-11-30 ส่วนที่ 1 + 3) · PrismaModule / AuditModule / ShopBotDefenseModule /
 * StaffNotifyModule เป็น @Global · forwardRef เพราะ ChatbotFinanceModule อยู่ในวงจรเดียวกับ LineOaModule
 */
@Module({
  imports: [forwardRef(() => ChatbotFinanceModule)],
  controllers: [ShopAccountOtpController, ShopAccountController],
  providers: [ShopAccountSessionService, ShopAccountSessionGuard],
})
export class ShopAccountModule {}
