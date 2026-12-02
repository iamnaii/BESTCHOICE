import { ProductEditTracker } from '../staff-notify/shop-product-edit-event';
import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { ProductsPricingService } from './products-pricing.service';
import { ProductsStockService } from './products-stock.service';
import { ProductsOnlineListingService } from './products-online-listing.service';
import { WarrantyService } from './warranty.service';
import { ProductScanService } from './services/product-scan.service';

@Module({
  controllers: [ProductsController],
  providers: [
    ProductEditTracker,
    ProductsService,
    ProductsPricingService,
    ProductsStockService,
    ProductsOnlineListingService,
    WarrantyService,
    ProductScanService,
  ],
  exports: [
    ProductEditTracker,
    ProductsService,
    ProductsPricingService,
    ProductsStockService,
    ProductsOnlineListingService,
    WarrantyService,
    ProductScanService,
  ],
})
export class ProductsModule {}
