import { Logger } from '@nestjs/common';
import { Prisma, type NotificationLog } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { bangkokDateString, bangkokMidnight } from '../../utils/date.util';
import type { FlexMessagePayload } from '../line-oa/flex-messages/base-template';
import type { StaffRecipient, StaffNotifyResult } from './staff-notify.service';
import type { StaffEventPayload } from './staff-event-catalog';
import { SHOP_DELIVERY_SUBJECT, shopCardEventFromRelatedId, type ShopCardEvent } from './shop-group-routing';

const HOUR = 3_600_000;
const LEASE = 60_000;
const WAITING = ['RETRY_PENDING', 'DELAYED', 'SHOP_QUOTA_PENDING'];
const RETRY_WINDOW = 24 * HOUR;
const PUSH_TIMEOUT = 10_000;
type DeliveryState = 'sent' | 'deduped' | 'queued' | 'closed' | 'quota' | 'retry';
type ShopDeliveryContext = {
  recipients(event: ShopCardEvent, branchId: string | null, tx: Prisma.TransactionClient): Promise<StaffRecipient[]>;
  monthlyCap(): Promise<number>;
  configured(tx: Prisma.TransactionClient): Promise<boolean>;
  push(recipient: string, card: FlexMessagePayload, retryKey: string, tx: Prisma.TransactionClient): Promise<void>;
};

export class ShopCardDelivery {
  private readonly logger = new Logger(ShopCardDelivery.name);

  constructor(private readonly db: PrismaService, private readonly context: ShopDeliveryContext) {}

  async send(event: ShopCardEvent, payload: StaffEventPayload, message: string, recipients: StaffRecipient[], startedAt: Date): Promise<StaffNotifyResult> {
    if (!payload.dedupeKey || !payload.flex) throw new Error('การ์ดหน้าร้านต้องมีรหัสรายการและ Flex');
    const eventKey = payload.dedupeKey;
    const relatedId = `staff:${event}:${eventKey}`;
    const flex = { type: 'flex', ...payload.flex } as FlexMessagePayload;
    const rows = await this.db.$transaction(async tx => {
      await this.lockRules(tx);
      if (!(await this.sourceEnabled(tx, event, eventKey, payload.branchId ?? null, startedAt))) return null;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${relatedId}), 7312)`;
      const where = { channelKey: 'line-staff', category: 'STAFF', relatedId, deletedAt: null };
      const old = await tx.notificationLog.findMany({ where });
      if (old.length || !recipients.length) return old;
      // Resolve again under the rules lock. A group newly added during the first
      // lookup cannot replace a removed one on this in-flight handoff.
      const current = await this.context.recipients(event, payload.branchId ?? null, tx);
      // Keep removed recipients as terminal rows. An empty intersection must not
      // leave the source pending for a later handoff to a replacement group.
      await tx.notificationLog.createMany({ data: recipients.map(r => {
        const approved = current.some(c => c.userId === r.userId && c.lineId === r.lineId);
        return {
          ...where, channel: 'LINE', recipient: r.lineId, shopRecipientUserId: r.userId,
          shopBranchId: payload.branchId, subject: SHOP_DELIVERY_SUBJECT, message,
          status: approved ? 'SHOP_QUOTA_PENDING' : 'CANCELLED',
          blockReason: approved ? null : 'SHOP_RECIPIENT_REVOKED',
          retryFlexJson: flex as unknown as Prisma.InputJsonValue, nextRetryAt: approved ? new Date(0) : null,
        };
      }) });
      return tx.notificationLog.findMany({ where, orderBy: [{ recipient: 'asc' }] });
    });

    const result: StaffNotifyResult = { recipients: rows?.length ?? 0, sent: 0, failed: 0, deduped: 0, quotaSkipped: 0, queued: 0, closed: 0 };
    if (!rows) return { ...result, skipped: 'disabled' };
    if (!rows.length) return { ...result, skipped: 'no_recipients' };
    for (const row of rows) {
      const outcome = await this.attempt(row);
      if (outcome === 'sent' || outcome === 'deduped') result[outcome]++;
      else if (outcome === 'closed') result.closed!++;
      else {
        result.queued!++;
        if (outcome === 'quota') result.quotaSkipped++;
        if (outcome === 'retry') result.failed++;
      }
    }
    return result;
  }

  async processDue() {
    const rows = await this.db.notificationLog.findMany({
      where: { subject: SHOP_DELIVERY_SUBJECT, channelKey: 'line-staff', deletedAt: null,
        status: { in: WAITING }, nextRetryAt: { lte: new Date() } },
      orderBy: [{ nextRetryAt: 'asc' }, { id: 'asc' }], take: 50,
    });
    for (const row of rows) {
      try {
        await this.attempt(row);
      } catch (error) {
        this.logger.error(`ประมวลผลการ์ดหน้าร้าน ${row.id} ไม่สำเร็จ`, error instanceof Error ? error.stack : undefined);
      }
    }
  }

  private lockRules(tx: Prisma.TransactionClient) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('staff_notify_rules'))`;
  }

  private async sourceEnabled(tx: Prisma.TransactionClient, event: ShopCardEvent, key: string, branchId: string | null, fallback: Date) {
    const isSale = event === 'shop.sale' || event === 'shop.sale_voided';
    const source = isSale
      ? await tx.shopSaleEvent.findUnique({ where: { saleId_kind: { saleId: key, kind: event === 'shop.sale' ? 'SALE' : 'VOID' } },
          select: { status: true, deletedAt: true, occurredAt: true } })
      : branchId ? await tx.shopReportJob.findUnique({ where: { event_eventKey_branchId: { event, eventKey: key, branchId } },
          select: { status: true, deletedAt: true, createdAt: true } }) : null;
    if (source && (source.status === 'SKIPPED' || source.deletedAt)) return false;
    const generation = await tx.systemConfig.findFirst({ where: {
      key: event.replace('.', '_') + '_line_cursor_enabled_since', deletedAt: null,
    }, select: { value: true } });
    if (!generation) return true;
    const at = source ? ('occurredAt' in source ? source.occurredAt : source.createdAt) : fallback;
    return at.getTime() >= Date.parse(generation.value);
  }

  private async authorized(row: NotificationLog, event: ShopCardEvent, tx: Prisma.TransactionClient) {
    const key = row.relatedId!.slice(`staff:${event}:`.length);
    if (!(await this.sourceEnabled(tx, event, key, row.shopBranchId, row.createdAt))) return false;
    const recipients = await this.context.recipients(event, row.shopBranchId, tx);
    return recipients.some(r => r.lineId === row.recipient && r.userId === row.shopRecipientUserId);
  }

  private async attempt(row: NotificationLog): Promise<DeliveryState> {
    if (row.status === 'SENT') return 'deduped';
    if (row.subject !== SHOP_DELIVERY_SUBJECT || !WAITING.includes(row.status)) return 'closed';
    const now = new Date();
    if (row.nextRetryAt && row.nextRetryAt > now) return row.blockReason === 'QUOTA_EXCEEDED' ? 'quota' : 'queued';
    const event = shopCardEventFromRelatedId(row.relatedId);
    if (!event || !row.retryFlexJson) throw new Error('การ์ดหน้าร้านไม่มีข้อมูลสำหรับส่ง');
    const cap = await this.context.monthlyCap();
    const leaseUntil = new Date(now.getTime() + LEASE);
    const claim = await this.db.$transaction(async tx => {
      // Serialize capacity reservations only. Network I/O happens after this transaction commits.
      await this.lockRules(tx);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7312, 1)`;
      const where = { id: row.id, updatedAt: row.updatedAt, nextRetryAt: row.nextRetryAt, deletedAt: null, status: { in: WAITING } };
      if (row.shopFirstAttemptAt && now.getTime() - row.shopFirstAttemptAt.getTime() >= RETRY_WINDOW) {
        await tx.notificationLog.updateMany({ where, data: { status: 'FAILED', errorMsg: 'หมดเวลาส่งซ้ำ 24 ชั่วโมง', nextRetryAt: null } });
        return 'closed';
      }
      const eligible = await this.authorized(row, event, tx);
      if (!eligible) {
        await tx.notificationLog.updateMany({ where, data: {
          status: 'CANCELLED', blockReason: 'SHOP_RECIPIENT_REVOKED', nextRetryAt: null,
        } });
        return 'closed';
      }
      if (!(await this.context.configured(tx))) {
        await tx.notificationLog.updateMany({ where, data: {
          status: 'DELAYED', blockReason: 'NOT_CONFIGURED', nextRetryAt: new Date(now.getTime() + 60_000),
        } });
        return 'queued';
      }
      const [y, m] = bangkokDateString(now).split('-').map(Number);
      const start = bangkokMidnight(y, m - 1, 1);
      // Count accepted requests and other pending reservations. A retry keeps its original reservation.
      const used = await tx.notificationLog.count({ where: {
        id: { not: row.id }, channelKey: 'line-staff', deletedAt: null, OR: [
          { status: 'SENT', sentAt: { gte: start } },
          { status: 'SENT', sentAt: null, createdAt: { gte: start } },
          { status: 'RETRY_PENDING', subject: SHOP_DELIVERY_SUBJECT, shopFirstAttemptAt: { gte: start } },
        ],
      } });
      if (used >= cap && (!row.shopFirstAttemptAt || row.shopFirstAttemptAt < start)) {
        await tx.notificationLog.updateMany({ where, data: { status: 'SHOP_QUOTA_PENDING', blockReason: 'QUOTA_EXCEEDED',
          nextRetryAt: new Date(now.getTime() + 60_000) } });
        return 'quota';
      }
      const claimed = await tx.notificationLog.updateMany({ where, data: {
        status: 'RETRY_PENDING', blockReason: null, nextRetryAt: leaseUntil, shopFirstAttemptAt: row.shopFirstAttemptAt ?? now,
      } });
      return claimed.count ? 'claimed' : 'queued';
    });
    if (claim !== 'claimed') return claim;
    try {
      return await this.db.$transaction(async tx => {
        // Lock the sale before the log (the same order as void). A concurrent void will either
        // commit before this push or wait for it; an already voided sale can never be pushed.
        const saleId = row.relatedId!.slice(`staff:${event}:`.length);
        const saleActive = event !== 'shop.sale' || (await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM sales WHERE id = ${saleId} AND deleted_at IS NULL FOR SHARE`).length > 0;
        await this.lockRules(tx);
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM notification_logs WHERE id = ${row.id} AND deleted_at IS NULL
          AND status = 'RETRY_PENDING' AND next_retry_at = ${leaseUntil.toISOString()}::timestamp FOR UPDATE`;
        if (!locked.length) return 'queued';
        const eligible = saleActive && await this.authorized(row, event, tx);
        if (!eligible) {
          await tx.notificationLog.update({ where: { id: row.id }, data: { status: 'CANCELLED',
            blockReason: saleActive ? 'SHOP_RECIPIENT_REVOKED' : 'SHOP_SALE_VOIDED', nextRetryAt: null } });
          return 'closed';
        }
        // A sale lock or a slow database may have held the last attempt until the key
        // was about to expire. Leave room for the transport's full HTTP timeout.
        if (row.shopFirstAttemptAt && Date.now() + PUSH_TIMEOUT >= row.shopFirstAttemptAt.getTime() + RETRY_WINDOW) {
          await tx.notificationLog.update({ where: { id: row.id }, data: {
            status: 'FAILED', errorMsg: 'หมดเวลาส่งซ้ำ 24 ชั่วโมง', nextRetryAt: null,
          } });
          return 'closed';
        }
        await this.context.push(row.recipient, row.retryFlexJson as unknown as FlexMessagePayload, row.id, tx);
        await tx.notificationLog.update({ where: { id: row.id }, data: { status: 'SENT', sentAt: new Date(), nextRetryAt: null, errorMsg: null } });
        return 'sent';
      }, { timeout: 30_000 });
    } catch (error) {
      const delay = Math.min(6 * HOUR, 5 * 60_000 * 3 ** Math.min(row.retryCount, 6));
      const expires = (row.shopFirstAttemptAt ?? now).getTime() + RETRY_WINDOW;
      await this.db.notificationLog.updateMany({ where: { id: row.id, status: 'RETRY_PENDING', nextRetryAt: leaseUntil },
        data: { retryCount: { increment: 1 }, nextRetryAt: new Date(Math.min(expires, Date.now() + delay)),
          errorMsg: error instanceof Error ? error.message : 'ส่ง LINE ไม่สำเร็จ' } });
      return 'retry';
    }
  }
}
