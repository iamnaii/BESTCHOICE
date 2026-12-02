import { Module } from '@nestjs/common';
import { OwnerHomeController } from './owner-home.controller';
import { OwnerIntakeService } from './owner-intake.service';
import { OwnerLegacyService } from './owner-legacy.service';
import { OwnerMoneyService } from './owner-money.service';
import { OwnerShopService } from './owner-shop.service';

@Module({
  exports: [OwnerIntakeService],
  controllers: [OwnerHomeController],
  providers: [OwnerIntakeService, OwnerLegacyService, OwnerMoneyService, OwnerShopService],
})
export class OwnerHomeModule {}
