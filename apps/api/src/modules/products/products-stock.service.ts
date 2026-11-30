import type { StockSalesActor } from './services/stock-sales-analytics.service';
import type { StockInventoryScope } from '@installment/shared';
import { domainAccessClient } from '../employee-access/access-execution-context';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TransferProductDto, BulkTransferDto } from './dto/transfer-product.dto';
import { StockTransferService } from './services/stock-transfer.service';
import { StockOverviewService } from './services/stock-overview.service';
import { StockReservationService } from './services/stock-reservation.service';

@Injectable()
export class ProductsStockService {
  private get prisma(): PrismaService { return domainAccessClient(this.basePrisma); }
  private readonly transfer_: StockTransferService;
  private readonly overview: StockOverviewService;
  private readonly reservation: StockReservationService;

  constructor(private readonly basePrisma: PrismaService) {
    this.transfer_ = new StockTransferService(basePrisma);
    this.overview = new StockOverviewService(basePrisma);
    this.reservation = new StockReservationService(basePrisma);
  }

  // === Stock Transfer ===

  transfer(productId: string, dto: TransferProductDto, userId: string) {
    return this.transfer_.transfer(productId, dto, userId);
  }

  bulkTransfer(dto: BulkTransferDto, userId: string) {
    return this.transfer_.bulkTransfer(dto, userId);
  }

  getPendingTransfers(branchId?: string, inventoryScope: StockInventoryScope = 'all') {
    return this.transfer_.getPendingTransfers(branchId, inventoryScope);
  }

  getTransferHistory(filters: {
    branchId?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    return this.transfer_.getTransferHistory(filters);
  }

  getTransferById(transferId: string, user?: { role: string; branchId: string | null }) {
    return this.transfer_.getTransferById(transferId, user);
  }

  dispatchTransfer(transferId: string, userId: string, trackingNote?: string) {
    return this.transfer_.dispatchTransfer(transferId, userId, trackingNote);
  }

  confirmTransfer(transferId: string, userId: string) {
    return this.transfer_.confirmTransfer(transferId, userId);
  }

  rejectTransfer(transferId: string, userId: string, reason?: string) {
    return this.transfer_.rejectTransfer(transferId, userId, reason);
  }

  getInTransitTransfers(branchId?: string) {
    return this.transfer_.getInTransitTransfers(branchId);
  }

  // === Stock Overview ===

  getStock(filters: {
    authorizedBranch?:string;
    inventoryScope?: StockInventoryScope;
    search?: string;
    branchId?: string;
    status?: string;
    category?: string;
    brand?: string;
    page?: number;
    limit?: number;
  }) {
    return this.overview.getStock(filters);
  }

  getStockDashboard(branchId?: string, inventoryScope: StockInventoryScope = 'all', actor?: StockSalesActor) {
    return this.overview.getStockDashboard(branchId, inventoryScope, actor);
  }

  getWarrantyExpiring(daysAhead: number = 30, branchId?: string, inventoryScope: StockInventoryScope = 'all') {
    return this.overview.getWarrantyExpiring(daysAhead, branchId, inventoryScope);
  }

  getSupplierPerformance() {
    return this.overview.getSupplierPerformance();
  }

  // === Stock Reservation ===

  reserve(productId: string, _reason?: string) {
    return this.reservation.reserve(productId, _reason);
  }

  unreserve(productId: string) {
    return this.reservation.unreserve(productId);
  }
}
