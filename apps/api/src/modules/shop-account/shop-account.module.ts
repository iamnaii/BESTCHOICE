import { Module, forwardRef } from '@nestjs/common';
import { ChatbotFinanceModule } from '../chatbot-finance/chatbot-finance.module';
import { ContractsModule } from '../contracts/contracts.module';
import { LineOaModule } from '../line-oa/line-oa.module';
import { PaySolutionsModule } from '../paysolutions/paysolutions.module';
import { SalesModule } from '../sales/sales.module';
import { ShopAccountOtpController } from './shop-account-otp.controller';
import { ShopAccountController } from './shop-account.controller';
import { ShopAccountPaymentController } from './shop-account-payment.controller';
import { ShopAccountPaymentService } from './shop-account-payment.service';
import { ShopAccountSessionService } from './shop-account-session.service';
import { ShopAccountSessionGuard } from './shop-account-session.guard';

/**
 * CRM ก้อน 3 — `/api/shop/account/*` (สเปก 2026-11-30 ส่วนที่ 1 + 3) · PrismaModule / AuditModule / ShopBotDefenseModule /
 * StaffNotifyModule เป็น @Global · forwardRef เพราะ LineOaModule ↔ ContractsModule ↔ ChatbotFinanceModule ↔ PaySolutionsModule วนกัน ·
 * SalesModule ไม่มีทางวนกลับมาที่โมดูลนี้ — ใช้ forwardRef ให้สม่ำเสมอเท่านั้น (ไม่ใช่เพราะวน)
 */
@Module({
  imports: [
    forwardRef(() => ChatbotFinanceModule),
    forwardRef(() => LineOaModule),
    forwardRef(() => ContractsModule),
    forwardRef(() => PaySolutionsModule),
    forwardRef(() => SalesModule),
  ],
  controllers: [ShopAccountOtpController, ShopAccountController, ShopAccountPaymentController],
  providers: [ShopAccountSessionService, ShopAccountSessionGuard, ShopAccountPaymentService],
})
export class ShopAccountModule {}
