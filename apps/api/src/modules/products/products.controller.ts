import { StockScopeQueryDto } from './dto/stock-scope-query.dto';
import { currentDomainAccess } from '../employee-access/access-execution-context';
import {
  Controller,
  ForbiddenException,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth , ApiOperation} from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { ProductsPricingService } from './products-pricing.service';
import { ProductsStockService } from './products-stock.service';
import { ProductsOnlineListingService } from './products-online-listing.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import {
  UpdateOnlineListingDto,
  PromoteListingPhotoDto,
  BulkOnlineVisibilityDto,
} from './dto/online-listing.dto';
import { CreateProductPriceDto, UpdateProductPriceDto } from './dto/product-price.dto';
import { TransferProductDto, DispatchTransferDto, BulkTransferDto } from './dto/transfer-product.dto';
import { ReserveProductDto } from './dto/reserve-product.dto';
import { ReturnToStockDto } from './dto/return-to-stock.dto';
import { RejectTransferDto } from './dto/reject-transfer.dto';
import { StockListPaginationDto } from './dto/stock-list-pagination.dto';
import { ScanProductDto } from './dto/scan-product.dto';
import { ProductScanService } from './services/product-scan.service';
import { hasCrossBranchAccess, inventoryReadBranch } from '../auth/branch-access.util';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BranchGuard } from '../auth/guards/branch.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  canSeeCost,
  omitCostPrice,
  redactStockSummary,
  redactStockDashboard,
} from './cost-visibility.util';

@ApiTags('Products')
@ApiBearerAuth('JWT')
@Controller('products')
@UseGuards(JwtAuthGuard, RolesGuard, BranchGuard)
export class ProductsController {
  constructor(
    private productsService: ProductsService,
    private productsPricingService: ProductsPricingService,
    private productsStockService: ProductsStockService,
    private onlineListing: ProductsOnlineListingService,
    private productScan: ProductScanService,
  ) {}

  @Get()
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  async findAll(
    @Query() pagination: StockListPaginationDto,
    @CurrentUser() user: { role: string; branchId?: string | null },
    @Query('search') search?: string,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string | string[],
    @Query('category') category?: string,
    @Query('brand') brand?: string,
    @Query('supplierId') supplierId?: string,
    @Query('model') model?: string,
    @Query('storage') storage?: string,
    @Query('deviceOrigin') deviceOrigin?: string,
    @Query('compatibleWithProductId') compatibleWithProductId?: string,
  ) {
    const stockView = !!pagination.inventoryScope || !!pagination.aging || pagination.groupAccessories === 'true' || !!pagination.accessoryGroupId || !!pagination.sortBy;
    if (!currentDomainAccess() && (stockView || compatibleWithProductId) && !hasCrossBranchAccess(user)) {
      if (!user.branchId) throw new ForbiddenException('บัญชีนี้ยังไม่มีสาขาที่รับผิดชอบ');
      branchId = user.branchId;
    }
    if (pagination.sortBy === 'costPrice' && !canSeeCost(user.role)) {
      throw new ForbiddenException('ไม่มีสิทธิ์เรียงข้อมูลราคาทุน');
    }
    const result = await this.productsService.findAll({
      inventoryScope: pagination.inventoryScope,
      aging: pagination.aging,
      sortBy: pagination.sortBy,
      sortDirection: pagination.sortDirection,
      groupAccessories: pagination.groupAccessories === 'true',
      accessoryGroupId: pagination.accessoryGroupId,
      search, branchId, status, category, brand, supplierId, model, storage,
      deviceOrigin,
      compatibleWithProductId,
      groupCompatible: pagination.groupCompatible === 'true',
      page: pagination.page,
      limit: pagination.limit,
    });
    if (canSeeCost(user.role)) return result;
    return { ...result, data: result.data.map((product) => {
      const row = omitCostPrice(product);
      if ('stockGroup' in row && row.stockGroup) {
        return { ...row, stockGroup: { ...row.stockGroup, costPriceMax: null } };
      }
      return row;
    }) };
  }

  @Get('stock')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  async getStock(
    @Query() pagination: StockListPaginationDto,
    @CurrentUser() user: { role: string; branchId?: string | null },
    @Query('search') search?: string,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('brand') brand?: string,
  ) {
    branchId=inventoryReadBranch(branchId,user,!!currentDomainAccess());
    const result = await this.productsStockService.getStock({
      search, branchId, status, category, brand,
      authorizedBranch:currentDomainAccess() || hasCrossBranchAccess(user) ? undefined : branchId,
      inventoryScope: pagination.inventoryScope,
      page: pagination.page,
      limit: pagination.limit,
    });
    if (canSeeCost(user.role)) return result;
    return {
      ...result,
      products: result.products.map(omitCostPrice),
      summary: redactStockSummary(result.summary),
    };
  }

  @Get('stock/dashboard')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  async getStockDashboard(
    @CurrentUser() user: { role: string; id?: string; branchId?: string | null; access?: {managed:boolean} },
    @Query('branchId') branchId?: string,
    @Query() scope: StockScopeQueryDto = {},
  ) {
    branchId=inventoryReadBranch(branchId,user,!!currentDomainAccess());
    const result = await this.productsStockService.getStockDashboard(branchId, scope.inventoryScope, user);
    if (canSeeCost(user.role)) return result;
    return redactStockDashboard(result);
  }

  @Get('brands')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  getBrands() {
    return this.productsService.getBrands();
  }

  /** PO wizard: re-order an existing accessory by name or old product code. */
  @Get('accessory-skus')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  async findAccessorySkus(
    @CurrentUser() user: { role: string },
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    const rows = await this.productsService.findAccessorySkus(search ?? '', Math.min(Number(limit) || 20, 50));
    // last cost is a cost figure — same visibility rule as costPrice on the list endpoints
    return { data: canSeeCost(user.role) ? rows : rows.map((r) => ({ ...r, lastCost: null })) };
  }

  @Get('warranty/expiring')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  getWarrantyExpiring(
    @Query('days') days?: string,
    @Query('branchId') branchId?: string,
    @Query() scope: StockScopeQueryDto = {},
    @CurrentUser() actor?: {role:string;branchId?:string|null},
  ) {
    branchId=inventoryReadBranch(branchId,actor,!!currentDomainAccess());
    return this.productsStockService.getWarrantyExpiring(
      days ? parseInt(days) : 30,
      branchId,
      scope.inventoryScope,
    );
  }

  @Get('supplier-performance')
  @Roles('OWNER', 'BRANCH_MANAGER')
  getSupplierPerformance() {
    return this.productsStockService.getSupplierPerformance();
  }

  // Static transfer routes MUST be before transfers/:transferId

  @Get('transfers/pending')
  @Roles('OWNER', 'BRANCH_MANAGER')
  getPendingTransfers(@Query('branchId') branchId?: string, @Query() scope: StockScopeQueryDto = {}, @CurrentUser() actor?: {role:string;branchId?:string|null}) {
    branchId=inventoryReadBranch(branchId,actor,!!currentDomainAccess());
    return this.productsStockService.getPendingTransfers(branchId, scope.inventoryScope);
  }

  @Get('transfers/in-transit')
  @Roles('OWNER', 'BRANCH_MANAGER')
  getInTransitTransfers(@Query('branchId') branchId?: string) {
    return this.productsStockService.getInTransitTransfers(branchId);
  }

  @Get('transfers/history')
  @Roles('OWNER', 'BRANCH_MANAGER')
  getTransferHistory(
    @Query() pagination: PaginationDto,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.productsStockService.getTransferHistory({
      branchId, status, startDate, endDate,
      page: pagination.page,
      limit: pagination.limit,
    });
  }

  @Get('transfers/:transferId')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  async getTransferById(
    @Param('transferId') transferId: string,
    @CurrentUser() user: { role: string; branchId: string | null },
  ) {
    const transfer = await this.productsStockService.getTransferById(transferId, user);
    if (canSeeCost(user.role)) return transfer;
    return { ...transfer, product: omitCostPrice(transfer.product) };
  }

  /**
   * ยิง QR / IMEI ที่หน้าขาย (A4 · 2026-10-22) — ค้นค่าเท่ากัน (IMEI / รหัสเดิม / id) แล้วบอกว่าขายได้ไหม เพราะอะไร
   * ต้องอยู่ก่อน `@Get(':id')` ไม่งั้น "scan" ถูกอ่านเป็น id · `product` เป็นแถวเต็มรูปเดียวกับ findAll จึงตัด costPrice ให้ SALES
   */
  @Get('scan')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  @ApiOperation({ summary: 'ยิง QR/IMEI หน้าขาย — ค้นค่าเท่ากันและเหตุผลที่ขายไม่ได้' })
  async scan(
    @Query() dto: ScanProductDto,
    @CurrentUser() user: { role: string; branchId?: string | null },
  ) {
    const outcome = await this.productScan.scan(dto.code, user);
    if (canSeeCost(user.role) || !outcome.product) return outcome;
    return { ...outcome, product: omitCostPrice(outcome.product) };
  }

  @Get(':id/workflow')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  getWorkflowStatus(@Param('id') id: string) {
    return this.productsService.getWorkflowStatus(id);
  }

  @Get(':id/readiness')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  @ApiOperation({ summary: 'เช็คว่าสินค้าข้อมูลครบพอขึ้นเว็บหรือยัง (checklist รายข้อ)' })
  getReadiness(@Param('id') id: string) {
    return this.productsService.getReadiness(id);
  }

  @Get(':id')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  async findOne(@Param('id') id: string, @CurrentUser() user: { role: string }) {
    const product = await this.productsService.findOneDetail(id);
    return canSeeCost(user.role) ? product : omitCostPrice(product);
  }

  @Post()
  @Roles('OWNER', 'BRANCH_MANAGER')
  create(@Body() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Patch(':id')
  @Roles('OWNER', 'BRANCH_MANAGER')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: { id: string },
  ) {
    // userId ส่งเข้าไปเพื่อให้ด่านปลายทาง IN_STOCK เขียน AuditLog ได้ (fix round 1)
    return this.productsService.update(id, dto, user.id);
  }

  /**
   * ประกาศไว้ก่อน route ที่ขึ้นต้นด้วย ':id' — ไม่งั้น Nest จะจับ 'online-listing'
   * เป็นค่า id แล้ววิ่งเข้า handler ผิดตัว
   */
  @Post('online-listing/bulk-visibility')
  @Roles('OWNER', 'BRANCH_MANAGER')
  bulkOnlineVisibility(
    @Body() dto: BulkOnlineVisibilityDto,
    // branchId ต้องมาด้วย — ผจก.สาขาแตะได้เฉพาะสาขาตัวเอง
    @CurrentUser() user: { id?: string; role?: string; branchId?: string | null },
  ) {
    return this.onlineListing.bulkSetVisibility(dto, user);
  }

  @Patch(':id/online-listing')
  @Roles('OWNER', 'BRANCH_MANAGER')
  updateOnlineListing(@Param('id') id: string, @Body() dto: UpdateOnlineListingDto, @CurrentUser() user?: { id: string }) {
    return this.onlineListing.updateOnlineListing(id, dto, user?.id);
  }

  @Post(':id/online-listing/photos')
  @Roles('OWNER', 'BRANCH_MANAGER')
  promoteListingPhoto(@Param('id') id: string, @Body() dto: PromoteListingPhotoDto, @CurrentUser() user?: { id: string }) {
    return this.onlineListing.promotePhoto(id, dto, user?.id);
  }

  /**
   * นำเครื่องมือสองที่รับคืน (ยึดเครื่อง/เปลี่ยนเครื่อง) กลับเข้าคลังพร้อมขาย
   * REFURBISHED → IN_STOCK — คำตัดสินเจ้าของ 2026-08-21 ให้หน้าร้านกดยืนยันเอง
   * (POS ยังขายเฉพาะ IN_STOCK) จึงเปิดถึง BRANCH_MANAGER เหมือน PATCH /products/:id
   */
  @Post(':id/return-to-stock')
  @Roles('OWNER', 'BRANCH_MANAGER')
  @ApiOperation({ summary: 'นำเครื่องมือสองที่รับคืนกลับเข้าคลังพร้อมขาย (REFURBISHED → IN_STOCK)' })
  returnToStock(
    @Param('id') id: string,
    @Body() dto: ReturnToStockDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.productsService.returnToStock(id, user.id, dto);
  }

  @Delete(':id')
  @Roles('OWNER')
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }

  // === Price Endpoints ===

  @Post(':id/prices')
  @Roles('OWNER', 'BRANCH_MANAGER')
  addPrice(@Param('id') id: string, @Body() dto: CreateProductPriceDto, @CurrentUser() user?: { id: string }) {
    return this.productsPricingService.addPrice(id, dto, user?.id);
  }

  @Patch(':id/prices/:priceId')
  @Roles('OWNER', 'BRANCH_MANAGER')
  updatePrice(
    @Param('id') id: string,
    @Param('priceId') priceId: string,
    @Body() dto: UpdateProductPriceDto,
    @CurrentUser() user?: { id: string },
  ) {
    return this.productsPricingService.updatePrice(id, priceId, dto, user?.id);
  }

  @Delete(':id/prices/:priceId')
  @Roles('OWNER', 'BRANCH_MANAGER')
  removePrice(@Param('id') id: string, @Param('priceId') priceId: string, @CurrentUser() user?: { id: string }) {
    return this.productsPricingService.removePrice(id, priceId, user?.id);
  }

  // === Reservation Endpoints ===

  @Post(':id/reserve')
  @Roles('OWNER', 'BRANCH_MANAGER', 'SALES')
  async reserve(
    @Param('id') id: string,
    @Body() dto: ReserveProductDto,
    @CurrentUser() user: { role: string },
  ) {
    const product = await this.productsStockService.reserve(id, dto.reason);
    return canSeeCost(user.role) ? product : omitCostPrice(product);
  }

  @Post(':id/unreserve')
  @Roles('OWNER', 'BRANCH_MANAGER', 'SALES')
  async unreserve(@Param('id') id: string, @CurrentUser() user: { role: string }) {
    const product = await this.productsStockService.unreserve(id);
    return canSeeCost(user.role) ? product : omitCostPrice(product);
  }

  // === Transfer Endpoints ===

  @Post('bulk-transfer')
  @Roles('OWNER', 'BRANCH_MANAGER')
  bulkTransfer(
    @Body() dto: BulkTransferDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.productsStockService.bulkTransfer(dto, user.id);
  }

  @Post(':id/transfer')
  @Roles('OWNER', 'BRANCH_MANAGER')
  transfer(
    @Param('id') id: string,
    @Body() dto: TransferProductDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.productsStockService.transfer(id, dto, user.id);
  }

  @Post('transfers/:transferId/dispatch')
  @Roles('OWNER', 'BRANCH_MANAGER')
  dispatchTransfer(
    @Param('transferId') transferId: string,
    @Body() dto: DispatchTransferDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.productsStockService.dispatchTransfer(transferId, user.id, dto.trackingNote);
  }

  @Post('transfers/:transferId/confirm')
  @Roles('OWNER', 'BRANCH_MANAGER')
  confirmTransfer(
    @Param('transferId') transferId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.productsStockService.confirmTransfer(transferId, user.id);
  }

  @Post('transfers/:transferId/reject')
  @Roles('OWNER', 'BRANCH_MANAGER')
  rejectTransfer(
    @Param('transferId') transferId: string,
    @CurrentUser() user: { id: string },
    @Body() dto: RejectTransferDto,
  ) {
    return this.productsStockService.rejectTransfer(transferId, user.id, dto.reason);
  }

}
