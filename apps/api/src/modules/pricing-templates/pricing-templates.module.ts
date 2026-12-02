import { ProductEditTracker } from '../staff-notify/shop-product-edit-event';
import { Module } from '@nestjs/common';
import { PricingTemplatesController } from './pricing-templates.controller';
import { PricingTemplatesService } from './pricing-templates.service';
import { PricingQuoteService } from './pricing-quote.service';

@Module({
  controllers: [PricingTemplatesController],
  providers: [ProductEditTracker, PricingTemplatesService, PricingQuoteService],
  exports: [PricingTemplatesService, PricingQuoteService],
})
export class PricingTemplatesModule {}
