import { Controller, Get, Param, Query, NotFoundException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ShopCatalogService } from './shop-catalog.service';
import { InstallmentPreviewService, toStorefrontPreview } from './installment-preview.service';
import { ListProductsDto } from './dto/list-products.dto';
import { InstallmentPreviewDto } from './dto/installment-preview.dto';
import { ShopBotDefenseGuard } from '../shop-bot-defense/shop-bot-defense.guard';

@Controller('shop')
@UseGuards(ShopBotDefenseGuard)
export class ShopCatalogController {
  constructor(
    private catalogService: ShopCatalogService,
    private previewSvc: InstallmentPreviewService,
  ) {}

  @Get('products')
  async list(@Query() query: ListProductsDto) {
    const result = await this.catalogService.listGroupedByModel(query);
    return {
      ...result,
      data: result.data.map((g) => ({
        ...g,
        stock: this.catalogService.stockLabelFor(g),
      })),
    };
  }

  @Get('models')
  async models() {
    return this.catalogService.listAvailableModels();
  }

  // หน้ารุ่นถาวร /products/<slug> (ผลตรวจ SEO ข้อ 9) — รายชื่อใช้กับ prerender + sitemap
  @Get('model-pages')
  async modelPages() {
    return this.catalogService.listModelPages();
  }

  @Get('model-pages/:slug')
  async modelPage(@Param('slug') slug: string) {
    const page = await this.catalogService.getModelPage(slug);
    if (!page) throw new NotFoundException('ไม่พบรุ่นนี้');
    return {
      ...page,
      items: page.items.map((g) => ({ ...g, stock: this.catalogService.stockLabelFor(g) })),
    };
  }

  @Get('products/:id/related')
  async related(@Param('id') id: string) {
    const groups = await this.catalogService.listRelated(id);
    return groups.map((g) => ({ ...g, stock: this.catalogService.stockLabelFor(g) }));
  }

  @Get('products/:id')
  async detail(@Param('id') id: string) {
    const product = await this.catalogService.getProductDetail(id);
    if (!product) throw new NotFoundException('สินค้านี้ไม่พบ');
    return product;
  }

  @Get('installment-preview')
  @Throttle({ short: { limit: 60, ttl: 60_000 } })
  async getInstallmentPreview(@Query() dto: InstallmentPreviewDto) {
    return toStorefrontPreview(await this.previewSvc.preview(dto));
  }
}
