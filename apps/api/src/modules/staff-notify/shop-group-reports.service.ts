import { PRODUCT_EDIT_AWAITING_MERGE, previousProductEditKey, withoutMergeState } from './shop-group-routing';
import { shopIntakeCard, shopDailyCard } from '../line-oa/flex-messages/shop-group.flex';
import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma, type SaleType } from '@prisma/client';
import type { OwnerIntakeRow } from '@installment/shared';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../prisma/prisma.service';
import { addBkkDays, bangkokDateString, bangkokStartOfDay } from '../../utils/date.util';
import { OwnerIntakeService } from '../owner-home/owner-intake.service';
import { deviceInSale } from '../owner-home/owner-shop.service';
import { completedSaleSql } from '../sales/services/completed-sale-policy';
import type { StaffEventPayload } from './staff-event-catalog';
import { StaffNotifyService } from './staff-notify.service';
import { StaffNotifyRulesService } from './staff-notify-rules.service';
import { staffDisplayName } from '@installment/shared';

const MINUTE = 60_000;
const intakeSource = { SUPPLIER: 'รับจากผู้จัดจำหน่าย', TRADE_IN: 'รับซื้อ / เทิร์น', DIRECT_STOCK: 'เพิ่มเข้าสต๊อกโดยตรง', TRANSFER: 'รับโอน' };
const saleLabels: Record<SaleType, string> = { CASH: 'ขายสด', INSTALLMENT: 'ผ่อนร้าน', EXTERNAL_FINANCE: 'ไฟแนนซ์นอก' };
type SalesTotal = { branchId: string; type: SaleType; bills: bigint; units: bigint; undated: bigint; amount: Prisma.Decimal };

@Injectable()
export class ShopGroupReports {
  constructor(
    private readonly db: PrismaService,
    private readonly intake: OwnerIntakeService,
    private readonly staff: StaffNotifyService,
    private readonly rules: StaffNotifyRulesService,
  ) {}

  @Cron('* * * * *', { timeZone: 'Asia/Bangkok' })
  async tick(now = new Date()) {
    const rules = await this.rules.getEffectiveRules();
    if (rules['shop.intake'].enabled) {
      await this.withCursor('shop.intake', 'shop_intake_line_cursor', async (tx, previous, enabledSince) => {
        // Read across the previous five minutes for receipts committed after a poll started.
        const from = new Date(Math.max(previous?.getTime() ?? enabledSince?.getTime() ?? now.getTime() - MINUTE, enabledSince?.getTime() ?? 0));
        const until = new Date(Math.min(now.getTime(), from.getTime() + 15 * MINUTE));
        if (until <= from) return;
        const branches = await this.branches();
        const { rows } = await this.intake.shopNotificationRows({ gte: new Date(Math.max(from.getTime() - 5 * MINUTE, enabledSince?.getTime() ?? 0)), lte: until }, branches.map(b => b.id));
        await this.stageIntake(tx, rows, now);
        return until.toISOString();
      });
    }
    if (rules['shop.daily'].enabled && now.getTime() - bangkokStartOfDay(now).getTime() >= 5 * MINUTE) {
      await this.withCursor('shop.daily', 'shop_daily_line_cursor', async (tx, previous, enabledSince) => {
        const yesterday = addBkkDays(bangkokStartOfDay(now), -1);
        // A summary becomes eligible at 00:05 Bangkok on the following day.
        const earliest = enabledSince && bangkokStartOfDay(new Date(enabledSince.getTime() - 5 * MINUTE - 1));
        const next = previous ? addBkkDays(previous, 1) : earliest ?? yesterday;
        const day = earliest && earliest > next ? earliest : next;
        if (day > yesterday) return;
        await this.stageDaily(tx, day, now);
        return day.toISOString();
      });
    }
    await this.deliverPending(now);
  }

  private branches() {
    return this.db.branch.findMany({
      where: { deletedAt: null, company: { companyCode: 'SHOP', isActive: true, deletedAt: null } },
      select: { id: true, name: true, isActive: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  private async withCursor(event: 'shop.intake' | 'shop.daily', key: string, run: (tx: Prisma.TransactionClient, previous?: Date, enabledSince?: Date) => Promise<string | undefined>) {
    try {
      await this.db.$transaction(async tx => {
        const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${key})) AS locked`;
        if (!lock.locked || !(await this.rules.getEffectiveRules(tx))[event].enabled) return;
        const previous = await tx.systemConfig.findUnique({ where: { key }, select: { value: true } });
        const enabled = await tx.systemConfig.findUnique({ where: { key: key + '_enabled_since' }, select: { value: true } });
        const value = await run(tx, previous ? new Date(previous.value) : undefined, enabled ? new Date(enabled.value) : undefined);
        if (value) await tx.systemConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
      }, { timeout: 120_000 });
    } catch (error) {
      Sentry.captureException(error, { tags: { subsystem: 'staff-notify', job: key } });
    }
  }

  private async stageIntake(tx: Prisma.TransactionClient, rows: OwnerIntakeRow[], now: Date) {
    const batches = new Map<string, OwnerIntakeRow[]>();
    for (const row of rows) {
      // The source row ID starts with source:documentId (or source:productId for direct stock).
      const key = row.id.split(':').slice(0, 2).join(':') + ':' + row.receivedAt + ':' + row.branchId;
      const batch = batches.get(key) ?? [];
      batch.push(row);
      batches.set(key, batch);
    }
    if (!rows.length) return;
    const products = await tx.product.findMany({
      where: { id: { in: rows.map(row => row.productId) } }, select: { id: true, imeiSerial: true },
    });
    const productImeis = new Map(products.map(product => [product.id, product.imeiSerial]));
    for (const [key, batch] of batches) {
      const [first] = batch;
      const receiptImeis = new Map<string, string>();
      let receiver: string | undefined;
      const documentId = first.id.split(':')[1];
      if (first.source === 'SUPPLIER') {
        const receipt = await tx.goodsReceiving.findUnique({ where: { id: documentId }, select: {
          receivedBy: { select: { name: true, nickname: true } },
          items: { where: { deletedAt: null, status: 'PASS' }, select: { productId: true, imeiSerial: true } },
        } });
        for (const item of receipt?.items ?? []) {
          if (item.productId && item.imeiSerial?.trim()) receiptImeis.set(item.productId, item.imeiSerial.trim());
        }
        if (receipt) receiver = `ผู้รับเข้า ${staffDisplayName(receipt.receivedBy)}`;
      } else if (first.source === 'TRADE_IN') {
        const trade = await tx.tradeIn.findUnique({ where: { id: documentId }, select: { imei: true, idCardVerifiedBy: { select: { name: true, nickname: true } } } });
        if (trade?.imei?.trim()) receiptImeis.set(first.productId, trade.imei.trim());
        if (trade?.idCardVerifiedBy) receiver = `ผู้รับซื้อ ${staffDisplayName(trade.idCardVerifiedBy)}`;
      }
      // Fixed ordering makes page keys repeatable across overlapping polling windows.
      const devices = batch.sort((a, b) => a.productId.localeCompare(b.productId)).map(row => ({
        model: [row.brand, row.model].filter(Boolean).join(' '),
        color: row.color, storage: row.storage,
        unitCost: row.unitCost, imei: receiptImeis.get(row.productId) ?? productImeis.get(row.productId),
      }));
      const batchTotal = { count: devices.length, cost: devices.every(d => d.unitCost != null)
        ? devices.reduce((sum, d) => sum + Math.round(d.unitCost * 100), 0) / 100 : null };
      const pageSize = 8;
      for (let start = 0; start < devices.length; start += pageSize) {
        const page = Math.floor(start / pageSize) + 1;
        const source = intakeSource[first.source] + (devices.length > pageSize ? ` · ชุด ${page}/${Math.ceil(devices.length / pageSize)}` : '');
        const payload = { ...shopIntakeCard(first.branchName, source, devices.slice(start, start + pageSize), receiver, first.supplierName, batchTotal),
          branchId: first.branchId, dedupeKey: start ? key + ':page:' + page : key };
        await this.stage(tx, 'shop.intake', payload, first.documentNumber, now);
      }
    }
  }

  private async stageDaily(tx: Prisma.TransactionClient, start: Date, now: Date) {
    const end = addBkkDays(start, 1);
    const branches = await this.branches();
    const [received, sales, voids] = await Promise.all([
      this.intake.shopNotificationRows({ gte: start, lte: new Date(end.getTime() - 1) }, branches.map(b => b.id)),
      tx.$queryRaw<SalesTotal[]>`
        WITH legacy_activations AS (
          SELECT metadata->>'contractId' AS contract_id, MIN(posted_at) AS activated_at
          FROM journal_entries
          WHERE status = 'POSTED' AND deleted_at IS NULL AND posted_at IS NOT NULL
            AND (metadata->>'tag' = '1A' OR metadata->>'flow' = 'exchange-new-contract-1a')
          GROUP BY metadata->>'contractId'
        ), completed AS (
          SELECT s.*, COALESCE(e.amount, s.net_amount + s.shop_sale_adjustment) AS shop_amount,
            COALESCE(e.occurred_at, CASE WHEN s.sale_type = 'INSTALLMENT' THEN a.activated_at ELSE s.created_at END) AS sold_at
          FROM sales s LEFT JOIN contracts k ON k.id = s.contract_id
          LEFT JOIN shop_sale_events e ON e.sale_id = s.id AND e.kind = 'SALE' AND e.deleted_at IS NULL
          LEFT JOIN legacy_activations a ON e.id IS NULL AND s.sale_type = 'INSTALLMENT' AND a.contract_id = s.contract_id
          WHERE (s.deleted_at IS NULL OR s.deleted_at >= ${end.toISOString()}::timestamp)
            AND (e.id IS NOT NULL OR a.activated_at IS NOT NULL OR ${completedSaleSql})
        )
        SELECT s.branch_id AS "branchId", s.sale_type AS type, COUNT(s.sold_at) AS bills, COUNT(*) FILTER (WHERE s.sold_at IS NULL) AS undated,
          SUM((SELECT count(*) FROM products p WHERE ${deviceInSale})) FILTER (WHERE s.sold_at IS NOT NULL)::bigint AS units,
          SUM(s.shop_amount) FILTER (WHERE s.sold_at IS NOT NULL) AS amount
        FROM completed s
        WHERE s.sold_at >= ${start.toISOString()}::timestamp AND s.sold_at < ${end.toISOString()}::timestamp
          OR (s.sold_at IS NULL AND s.created_at >= ${start.toISOString()}::timestamp AND s.created_at < ${end.toISOString()}::timestamp)
        GROUP BY s.branch_id, s.sale_type`,
      tx.shopSaleEvent.groupBy({ by: ['branchId'], where: { kind: 'VOID', deletedAt: null, occurredAt: { gte: start, lt: end } },
        _count: true, _sum: { amount: true } }),
    ]);
    const date = bangkokDateString(start);
    for (const branch of branches) {
      const rows = sales.filter(sale => sale.branchId === branch.id);
      const receivedCount = received.rows.filter(row => row.branchId === branch.id).length;
      const voided = voids.find(row => row.branchId === branch.id);
      if (!branch.isActive && !rows.length && !receivedCount && !voided) continue;
      const units = rows.reduce((sum, row) => sum + Number(row.units), 0);
      const breakdown = Object.entries(saleLabels).map(([type, label]) => {
        const row = rows.find(item => item.type === type);
        return { label, bills: Number(row?.bills ?? 0), amount: Number(row?.amount ?? 0) };
      });
      const payload = {
        ...shopDailyCard(branch.name, date, receivedCount, units, breakdown, received.incomplete,
          { bills: voided?._count ?? 0, amount: Number(voided?._sum.amount ?? 0) }, rows.reduce((sum, row) => sum + Number(row.undated), 0)),
        branchId: branch.id, dedupeKey: `${branch.id}:${date}`,
      };
      await this.stage(tx, 'shop.daily', payload, date, now);
    }
  }

  private async stage(tx: Prisma.TransactionClient, event: 'shop.intake' | 'shop.daily',
    payload: StaffEventPayload & { dedupeKey: string; branchId: string }, reference: string, now: Date) {
    await tx.shopReportJob.createMany({
      data: [{ event, eventKey: payload.dedupeKey, branchId: payload.branchId, reference,
        nextAttemptAt: now, payload: payload as unknown as Prisma.InputJsonValue }],
      skipDuplicates: true,
    });
  }

  private async deliverPending(now: Date) {
    const pending = await this.db.shopReportJob.findMany({
      where: { deletedAt: null, status: 'PENDING', nextAttemptAt: { lte: now } },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }], take: 50,
    });
    for (const job of pending) {
      const lease = new Date(now.getTime() + 5 * MINUTE);
      // Claiming a waiting product-edit page closes it to further merging (the tracker locks
      // waiting pages FOR UPDATE and re-checks `detail`, so the two cannot interleave).
      const merging = job.detail === PRODUCT_EDIT_AWAITING_MERGE;
      const claim = await this.db.shopReportJob.updateMany({
        where: { id: job.id, status: 'PENDING', nextAttemptAt: job.nextAttemptAt, ...(merging ? { detail: job.detail } : {}) },
        data: { nextAttemptAt: lease, ...(merging ? { detail: null } : {}) },
      });
      if (!claim.count) continue;
      const precedingKey = job.event === 'shop.product_edited' && previousProductEditKey(job.eventKey);
      const pageState = precedingKey ? await this.previousEditPageState(job.branchId, precedingKey) : 'ready';
      if (pageState !== 'ready') {
        // Move the blocked page out of the due batch so unrelated edits can proceed.
        await this.db.shopReportJob.updateMany({ where: { id: job.id, status: 'PENDING', nextAttemptAt: lease },
          data: pageState === 'wait' ? { nextAttemptAt: new Date(now.getTime() + MINUTE) }
            : { status: 'SKIPPED', detail: 'previous_page_undelivered' } });
        continue;
      }
      const result = await this.staff.notify(job.event as 'shop.daily' | 'shop.intake' | 'shop.product_edited', withoutMergeState(job.payload as object) as StaffEventPayload);
      const handedOff = result.recipients > 0 && result.sent + result.deduped + (result.queued ?? 0) + (result.closed ?? 0) === result.recipients;
      const detail = result.skipped ?? (handedOff ? null : result.quotaSkipped ? 'quota' : 'delivery_failed');
      const status = detail === 'disabled' ? 'SKIPPED' : detail ? 'PENDING' : 'DONE';
      await this.db.shopReportJob.updateMany({ where: { id: job.id, status: 'PENDING', nextAttemptAt: lease },
        data: { status, detail, nextAttemptAt: new Date(now.getTime() + MINUTE) } });
    }
  }

  private async previousEditPageState(branchId: string, eventKey: string) {
    const event = 'shop.product_edited';
    const previous = await this.db.shopReportJob.findUnique({
      where: { event_eventKey_branchId: { event, eventKey, branchId } }, select: { status: true },
    });
    if (previous?.status === 'PENDING') return 'wait';
    if (previous?.status !== 'DONE') return 'stop';
    const logs = await this.db.notificationLog.findMany({ where: {
      channelKey: 'line-staff', relatedId: 'staff:' + event + ':' + eventKey, deletedAt: null,
    }, select: { status: true } });
    if (logs.some(log => ['RETRY_PENDING', 'DELAYED', 'SHOP_QUOTA_PENDING'].includes(log.status))) return 'wait';
    return logs.some(log => log.status === 'SENT') ? 'ready' : 'stop';
  }

  async deliveryIssues() {
    return this.db.$queryRaw<Array<{ event: string; reference: string; branchId: string; branchName: string; reason: string }>>`
      WITH jobs AS (
        SELECT event, reference, branch_id, event_key, detail, status, updated_at FROM shop_report_jobs WHERE deleted_at IS NULL
        UNION ALL
        SELECT CASE kind WHEN 'SALE' THEN 'shop.sale' ELSE 'shop.sale_voided' END, snapshot->>'receipt',
          branch_id, sale_id, detail, status, updated_at FROM shop_sale_events WHERE deleted_at IS NULL
      ), issues AS (
        SELECT event, reference, branch_id, detail AS reason, updated_at FROM jobs WHERE status <> 'DONE' AND detail IS NOT NULL AND detail NOT IN ('disabled', ${PRODUCT_EDIT_AWAITING_MERGE})
        UNION ALL
        SELECT j.event, j.reference, j.branch_id,
          CASE WHEN n.block_reason = 'NOT_CONFIGURED' AND n.status = 'DELAYED' THEN 'not_configured'
            WHEN n.status = 'SHOP_QUOTA_PENDING' THEN 'quota' WHEN n.status = 'FAILED' THEN 'failed'
            WHEN n.status = 'CANCELLED' THEN 'cancelled' ELSE 'retry_pending' END, n.updated_at
        FROM jobs j JOIN notification_logs n ON n.related_id = 'staff:' || j.event || ':' || j.event_key
        WHERE n.channel_key = 'line-staff' AND n.deleted_at IS NULL
          AND n.status IN ('RETRY_PENDING', 'DELAYED', 'SHOP_QUOTA_PENDING', 'FAILED', 'CANCELLED')
      )
      SELECT i.event, i.reference, i.branch_id AS "branchId", COALESCE(b.name, i.branch_id) AS "branchName", i.reason
      FROM issues i LEFT JOIN branches b ON b.id = i.branch_id
      GROUP BY i.event, i.reference, i.branch_id, b.name, i.reason ORDER BY MAX(i.updated_at) DESC LIMIT 20`;
  }
}
