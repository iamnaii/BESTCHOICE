import { CustomerDocumentsService } from './services/customer-documents.service';
import { Module } from '@nestjs/common';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerQueryService } from './services/customer-query.service';
import { CustomerWriteService } from './services/customer-write.service';
import { CustomerAnalyticsService } from './services/customer-analytics.service';
import { CustomerPurchaseSummaryService } from './services/customer-purchase-summary.service';
import { CustomerChatRoomsService } from './services/customer-chat-rooms.service';
import { CustomerTierService } from './customer-tier.service';
import { SkipTracingService } from './skip-tracing.service';
import { CrmFollowUpCron } from './crm-followup/crm-followup.cron';
import { CustomerPiiModule } from './customer-pii.module';
import { CustomerBlacklistModule } from './customer-blacklist.module';
import { OverdueModule } from '../overdue/overdue.module';
import { ContactsModule } from '../contacts/contacts.module';
import { TestModeModule } from '../test-mode/test-mode.module';
import { CreditCheckModule } from '../credit-check/credit-check.module';
import { ChatProspectsModule } from '../chat-prospects/chat-prospects.module';
import { CustomerJourneyModule } from '../customer-journey/customer-journey.module';

@Module({
  // CreditCheckModule — เดิม pre-check เรียกตัวอ่าน statement ด้วย AI (โมดูลนั้น import แค่
  // IntegrationsModule จึงไม่มี cycle กลับมาหา customers)
  // ChatProspectsModule — export CustomerMergeService สำหรับ POST /customers/:id/absorb-into/:targetId
  // (ไม่ import อะไรกลับมา — ตรวจแล้วไม่มี cycle)
  imports: [OverdueModule, CustomerPiiModule, CustomerBlacklistModule, ContactsModule, TestModeModule, CreditCheckModule, ChatProspectsModule, CustomerJourneyModule],
  controllers: [CustomersController],
  providers: [
    CustomerDocumentsService,
    CustomersService,
    CustomerQueryService,
    CustomerWriteService,
    CustomerAnalyticsService,
    CustomerPurchaseSummaryService,
    CustomerChatRoomsService,
    CustomerTierService,
    SkipTracingService,
    CrmFollowUpCron,
  ],
  exports: [
    CustomersService,
    CustomerTierService,
    SkipTracingService,
    CustomerPiiModule,
  ],
})
export class CustomersModule {}
