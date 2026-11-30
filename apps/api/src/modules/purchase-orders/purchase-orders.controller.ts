import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PurchaseOrdersService } from './purchase-orders.service';
import { CreatePODto, UpdatePODto, GoodsReceivingDto, UpdatePaymentDto, RejectPODto, OrderPODto, ApprovePODto, DirectReceiveDto, RejectQCDto, ReceivingDocCheckQueryDto, CancelPODto, ClosePOShortDto, RecordTaxInvoiceDto } from './dto/create-po.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BranchGuard } from '../auth/guards/branch.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RecordSupplierPaymentDto, SupplierLedgerQueryDto, VoidSupplierPaymentDto } from './dto/supplier-payment.dto';
import { TaxInvoicePhotoInterceptor } from './tax-invoice-photo.interceptor';
import { GoodsReceivingTaxInvoiceService } from './services/goods-receiving-tax-invoice.service';

@ApiTags('Purchase Orders')
@ApiBearerAuth('JWT')
@Controller('purchase-orders')
@UseGuards(JwtAuthGuard, RolesGuard, BranchGuard)
export class PurchaseOrdersController {
  constructor(
    private purchaseOrdersService: PurchaseOrdersService,
    private taxInvoices: GoodsReceivingTaxInvoiceService,
  ) {}

  @Get()
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  findAll(
    @Query('status') status?: string,
    @Query('supplierId') supplierId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.purchaseOrdersService.findAll({
      status,
      supplierId,
      page: page ? parseInt(page) : undefined,
      limit: limit ? parseInt(limit) : undefined,
    });
  }

  @Get('accounts-payable')
  @Roles('OWNER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  accountsPayable(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? parseInt(page, 10) : undefined;
    const parsedLimit = limit ? Math.min(parseInt(limit, 10), 200) : undefined;
    return this.purchaseOrdersService.getAccountsPayable(
      parsedPage && !isNaN(parsedPage) ? parsedPage : undefined,
      parsedLimit && !isNaN(parsedLimit) ? parsedLimit : undefined,
    );
  }

  @Get('summary')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  getSummary() {
    return this.purchaseOrdersService.getSummary();
  }

  // === คิว "รอถ่ายรูป" (มือสองที่รูป 6 มุมยังไม่ครบ) ===
  // Static routes MUST be before :id parametric routes
  // 2026-09-07: POST qc-confirm ถูกถอด — ขั้น QC_PENDING ยกเลิก เครื่องขึ้นขายผ่านการ
  // ยืนยันรูป 6 มุม (`POST /products/:id/photos/complete`) หรือครบตั้งแต่ตอนรับสินค้า

  @Get('qc-pending')
  @Roles('OWNER', 'BRANCH_MANAGER')
  getQCPending(
    @Query('branchId') branchId?: string,
    @Query('poId') poId?: string,
    @Query('includePhotoPending') includePhotoPending?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.purchaseOrdersService.getQCPending({
      branchId,
      poId,
      includePhotoPending: includePhotoPending === 'true',
      page: page ? parseInt(page) : undefined,
      limit: limit ? parseInt(limit) : undefined,
    });
  }

  /** ข3 — ตัวตรวจก่อนกดยืนยันรับของ: เลขที่เอกสารซ้ำของผู้จัดจำหน่ายรายนี้ + งวดของวันที่ในเอกสารปิดแล้วหรือยัง (เตือน ไม่บล็อก) */
  @Get('receiving-doc-check')
  // ACCOUNTANT ด้วย — dialog ใบกำกับที่มาทีหลัง (Q1: OWNER/BM/ACCOUNTANT บันทึกได้) ใช้ตัวตรวจเลขซ้ำตัวเดียวกัน (อ่านอย่างเดียว · เตือน ไม่บล็อก)
  @Roles('OWNER', 'BRANCH_MANAGER', 'ACCOUNTANT')
  checkReceivingDoc(@Query() query: ReceivingDocCheckQueryDto) {
    return this.purchaseOrdersService.checkReceivingDoc(query);
  }

  @Post('qc-reject')
  @Roles('OWNER', 'BRANCH_MANAGER')
  rejectQC(@Body() dto: RejectQCDto, @CurrentUser() user: { id: string }) {
    return this.purchaseOrdersService.rejectQC(dto.productIds, dto.reason, user.id);
  }

  @Post('direct-receive')
  @Roles('OWNER', 'BRANCH_MANAGER')
  directReceive(
    @Body() dto: DirectReceiveDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.purchaseOrdersService.directReceive(dto, user.id);
  }

  // ก้อน 2 (2026-10-05) — เจ้าหนี้รายผู้จัดจำหน่ายจากสมุดบัญชี (บัญชีย่อยตามผู้ติดต่อ) · ต้องอยู่ก่อนเส้นทาง :id
  @Get('payables/ledger')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  getSupplierLedger(@Query() query: SupplierLedgerQueryDto) {
    return this.purchaseOrdersService.getSupplierLedger(query?.month);
  }

  @Get('payables/ledger/:supplierId')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  getSupplierLedgerMovements(@Param('supplierId') supplierId: string, @Query() query: SupplierLedgerQueryDto) {
    return this.purchaseOrdersService.getSupplierLedgerMovements(supplierId, query?.month);
  }

  // === Parametric :id routes ===

  @Get(':id')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  findOne(@Param('id') id: string, @CurrentUser() user: { role: string }) {
    return this.purchaseOrdersService.findOne(id, user.role);
  }

  @Get(':id/goods-receivings')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  getGoodsReceivings(
    @Param('id') id: string,
    @Query('status') status?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @CurrentUser() user?: { role: string },
  ) {
    return this.purchaseOrdersService.getGoodsReceivings(id, {
      status,
      startDate,
      endDate,
      page: page ? parseInt(page) : undefined,
      limit: limit ? parseInt(limit) : undefined,
    }, user?.role);
  }

  @Get(':id/goods-receivings/summary')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  getReceivingSummary(
    @Param('id') id: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.purchaseOrdersService.getReceivingSummary(id, { startDate, endDate });
  }

  @Get(':id/goods-receivings/:receivingId')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  getGoodsReceivingById(
    @Param('id') id: string,
    @Param('receivingId') receivingId: string,
    @CurrentUser() user: { role: string },
  ) {
    return this.purchaseOrdersService.getGoodsReceivingById(id, receivingId, user.role);
  }

  /** ก้อน 5 (Q1) — ใบกำกับภาษีที่มาหลังรับของ → เคลมภาษีซื้อย้อนให้สัญญาที่รอ */
  @Post(':id/goods-receivings/:receivingId/tax-invoice')
  @Roles('OWNER', 'BRANCH_MANAGER', 'ACCOUNTANT')
  @UseInterceptors(TaxInvoicePhotoInterceptor)
  recordTaxInvoice(
    @Param('id') id: string,
    @Param('receivingId') receivingId: string,
    @Body() dto: RecordTaxInvoiceDto,
    @UploadedFile() photo: Express.Multer.File | undefined,
    @CurrentUser() user: { id: string; role: string },
  ) {
    return this.taxInvoices.record(id, receivingId, dto, photo, { id: user.id, role: user.role });
  }

  @Post()
  @Roles('OWNER', 'BRANCH_MANAGER')
  create(
    @Body() dto: CreatePODto,
    @CurrentUser() user: { id: string; role: string },
    @Query('company') company?:string,
  ) {
    // OWNER-created POs skip the self-approval ceremony (ORDERED at once); BM POs stay DRAFT
    return company?.toLowerCase()==='shop'
      ? this.purchaseOrdersService.create(dto,user.id,user.role,true)
      : this.purchaseOrdersService.create(dto,user.id,user.role);
  }

  @Patch(':id')
  @Roles('OWNER', 'BRANCH_MANAGER')
  update(@Param('id') id: string, @Body() dto: UpdatePODto) {
    return this.purchaseOrdersService.update(id, dto);
  }

  @Post(':id/approve')
  @Roles('OWNER')
  approve(
    @Param('id') id: string,
    @Body() dto: ApprovePODto,
    @CurrentUser() user: { id: string },
  ) {
    return this.purchaseOrdersService.approve(id, user.id, dto);
  }

  @Post(':id/order')
  @Roles('OWNER', 'BRANCH_MANAGER')
  order(
    @Param('id') id: string,
    @Body() dto: OrderPODto,
    @CurrentUser() user: { id: string },
  ) {
    return this.purchaseOrdersService.order(id, user.id, dto);
  }

  @Post(':id/reject')
  @Roles('OWNER')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectPODto,
    @CurrentUser() user: { id: string },
  ) {
    return this.purchaseOrdersService.reject(id, user.id, dto.reason);
  }

  @Post(':id/cancel')
  @Roles('OWNER', 'BRANCH_MANAGER')
  cancel(@Param('id') id: string, @Body() dto: CancelPODto, @CurrentUser() user: { id: string }) {
    return this.purchaseOrdersService.cancel(id, user.id, dto?.depositOutcome ? { ...dto, depositOutcome: dto.depositOutcome } : undefined);
  }

  /** ปิดใบ รับไม่ครบ (คำตัดสินเจ้าของ 2026-10-11) — OWNER/BM · ใบ "รับบางส่วน" เท่านั้น · มัดจำค้างต้องระบุผลเหมือนยกเลิก */
  @Post(':id/close-short')
  @Roles('OWNER', 'BRANCH_MANAGER')
  closeShort(@Param('id') id: string, @Body() dto: ClosePOShortDto, @CurrentUser() user: { id: string }) {
    const { reason, depositReason, ...deposit } = dto;
    return this.purchaseOrdersService.closeShort(id, user.id, {
      reason,
      deposit: deposit.depositOutcome
        ? { ...deposit, depositOutcome: deposit.depositOutcome, reason: depositReason?.trim() || reason }
        : undefined,
    });
  }

  /** ก้อน 2: เส้นทางเขียนยอดจ่ายตรงถูกปิด — service ตอบ 410 ชี้ไป POST :id/payments */
  @Patch(':id/payment')
  @Roles('OWNER', 'BRANCH_MANAGER')
  updatePayment(@Param('id') id: string, @Body() dto: UpdatePaymentDto) {
    return this.purchaseOrdersService.updatePayment(id, dto);
  }

  // ก้อน 2 (คำตัดสินเจ้าของ 2026-10-05) — จ่ายเงินผู้จัดจำหน่าย: บันทึก = OWNER + BM · ยกเลิกรายการ = OWNER · อ่านได้ถึงบัญชี
  @Get(':id/payments')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT')
  listSupplierPayments(@Param('id') id: string) {
    return this.purchaseOrdersService.listSupplierPayments(id);
  }

  @Post(':id/payments')
  @Roles('OWNER', 'BRANCH_MANAGER')
  recordSupplierPayment(@Param('id') id: string, @Body() dto: RecordSupplierPaymentDto, @CurrentUser() user: { id: string }) {
    return this.purchaseOrdersService.recordSupplierPayment(id, dto, user.id);
  }

  @Post(':id/payments/:paymentId/void')
  @Roles('OWNER')
  voidSupplierPayment(
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Body() dto: VoidSupplierPaymentDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.purchaseOrdersService.voidSupplierPayment(id, paymentId, user.id, dto.reason);
  }

  @Post(':id/goods-receiving')
  @Roles('OWNER', 'BRANCH_MANAGER')
  goodsReceiving(
    @Param('id') id: string,
    @Body() dto: GoodsReceivingDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.purchaseOrdersService.goodsReceiving(id, dto, user.id);
  }
}
