import { Module } from '@nestjs/common';
import { OwnerHomeController } from './owner-home.controller';
import { OwnerIntakeService } from './owner-intake.service';
import { OwnerMoneyService } from './owner-money.service';
import { OwnerShopService } from './owner-shop.service';

@Module({
  exports: [OwnerIntakeService],
  controllers: [OwnerHomeController],
  providers: [OwnerIntakeService, OwnerMoneyService, OwnerShopService],
})
export class OwnerHomeModule {}
