import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { SaleType } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../prisma/prisma.service';
import { shopSaleCard, shopSaleVoidedCard } from '../line-oa/flex-messages/shop-group.flex';
import type { ShopSaleSnapshot } from './shop-sale-event';
import { StaffNotifyService } from './staff-notify.service';
import { staffDisplayName } from '@installment/shared';

const methods: Record<SaleType, string> = { CASH: 'ขายสด', INSTALLMENT: 'ผ่อนร้าน', EXTERNAL_FINANCE: 'ไฟแนนซ์นอก' };

@Injectable()
export class SaleCompletedNotifier {
  private readonly logger = new Logger(SaleCompletedNotifier.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly staffNotify?: StaffNotifyService,
  ) {}

  async notify(saleId: string): Promise<void> {
    if (!this.staffNotify) return;
    try {
      // Keep the pre-existing sale.completed alert independent from SHOP routing and recovery.
      const sale = await this.prisma.sale.findUnique({ where: { id: saleId }, select: {
        id: true, deletedAt: true, saleNumber: true, branchId: true, netAmount: true,
        branch: { select: { name: true } }, salesperson: { select: { name: true, nickname: true } },
        product: { select: { brand: true, model: true, storage: true } },
      } });
      if (!sale || sale.deletedAt) return;
      const product = [sale.product.brand, sale.product.model, sale.product.storage].filter(Boolean).join(' ') || 'สินค้า';
      const amount = Number(sale.netAmount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      await this.staffNotify.notify('sale.completed', {
        title: `ขายสดสำเร็จ ${sale.saleNumber}`,
        lines: [`สาขา ${sale.branch.name}`, `${product} · ${amount} บาท`, `โดย ${staffDisplayName(sale.salesperson)}`],
        link: '/sales', branchId: sale.branchId, dedupeKey: sale.id,
      });
      await this.deliverSale(saleId);
    } catch (error) {
      this.report(error);
    }
  }

  async notifyInstallment(contractId: string): Promise<void> {
    try {
      const sale = await this.prisma.sale.findUnique({ where: { contractId }, select: { id: true } });
      if (sale) await this.deliverSale(sale.id);
    } catch (error) {
      this.report(error);
    }
  }

  private async deliverSale(saleId: string) {
    const event = await this.prisma.shopSaleEvent.findUnique({
      where: { saleId_kind: { saleId, kind: 'SALE' } }, select: { id: true },
    });
    if (event) await this.deliver(event.id);
  }

  @Cron('*/10 * * * * *', { waitForCompletion: true })
  async processPending(): Promise<void> {
    if (!this.staffNotify) return;
    const events = await this.prisma.shopSaleEvent.findMany({ where: {
      deletedAt: null, status: 'PENDING', nextAttemptAt: { lte: new Date() },
    }, orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }], take: 50, select: { id: true } });
    for (const event of events) {
      try { await this.deliver(event.id); }
      catch (error) { this.report(error); }
    }
  }

  private async deliver(id: string) {
    if (!this.staffNotify) return;
    const event = await this.prisma.shopSaleEvent.findUnique({ where: { id } });
    const now = new Date();
    if (!event || event.deletedAt || event.status !== 'PENDING' || event.nextAttemptAt > now) return;
    const lease = new Date(now.getTime() + 5 * 60_000);
    const owned = await this.prisma.shopSaleEvent.updateMany({
      where: { id, status: 'PENDING', deletedAt: null, nextAttemptAt: { lte: now } }, data: { nextAttemptAt: lease },
    });
    if (!owned.count) return;

    const snapshot = event.snapshot as unknown as ShopSaleSnapshot;
    const args = [snapshot.branch, methods[snapshot.method], snapshot.receipt, snapshot.devices, event.amount.toNumber()] as const;
    const isSale = event.kind === 'SALE';
    const card = isSale ? shopSaleCard(...args, snapshot.seller, snapshot.details) : shopSaleVoidedCard(...args, snapshot.actor,
      event.occurredAt, snapshot.soldAt ? new Date(snapshot.soldAt) : null, snapshot.method === 'INSTALLMENT');
    const result = await this.staffNotify.notify(isSale ? 'shop.sale' : 'shop.sale_voided', {
      ...card, branchId: event.branchId, dedupeKey: event.saleId,
    });
    const accounted = result.sent + result.deduped + (result.queued ?? 0) + (result.closed ?? 0);
    const handedOff = !result.skipped && result.recipients > 0 && accounted === result.recipients;
    const detail = result.skipped ?? (handedOff ? null : result.quotaSkipped ? 'quota' : 'delivery_failed');
    await this.prisma.shopSaleEvent.updateMany({ where: { id, status: 'PENDING', nextAttemptAt: lease }, data: {
      status: result.skipped === 'disabled' ? 'SKIPPED' : handedOff ? 'DONE' : 'PENDING',
      detail, nextAttemptAt: new Date(Date.now() + 60_000),
    } });
  }

  private report(error: unknown) {
    Sentry.captureException(error, { tags: { subsystem: 'staff-notify', event: 'shop.sale' } });
    this.logger.warn(`ส่งแจ้งเหตุการณ์ขายหน้าร้านไม่ได้: ${String(error)}`);
  }
}
