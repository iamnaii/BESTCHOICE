import { BadGatewayException, BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ShopCardDelivery } from './shop-card-delivery';
import { previousProductEditKey, isShopCardEvent, shopCardEventFromRelatedId, validShopGroupTargets } from './shop-group-routing';
import * as Sentry from '@sentry/nestjs';
import { NotificationCategory, type Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { LineOaService } from '../line-oa/line-oa.service';
import type { FlexMessagePayload } from '../line-oa/flex-messages/base-template';
import { bangkokDateString, bangkokMidnight } from '../../utils/date.util';
import { StaffLineConfigService } from './staff-line-config.service';
import { StaffNotifyRulesService } from './staff-notify-rules.service';
import { catalogItem, type StaffEventKey, type StaffEventPayload, type StaffNotifyRule } from './staff-event-catalog';
import { staffDisplayName } from '@installment/shared';

export const STAFF_LINE_CHANNEL_KEY = 'line-staff' as const;
const BRANCH_ROLES = new Set(['BRANCH_MANAGER', 'SALES']);
const WARN_INTERVAL_MS = 24 * 3600_000;

export interface StaffRecipient {
  /** null = กลุ่ม LINE จาก Integration Hub */
  userId: string | null;
  lineId: string;
  name: string;
  phone: string | null;
}

export interface StaffNotifyResult {
  skipped?: 'disabled' | 'not_configured' | 'no_recipients';
  recipients: number;
  sent: number;
  deduped: number;
  failed: number;
  quotaSkipped: number;
  queued?: number;
  closed?: number;
}

const EMPTY = (): StaffNotifyResult => ({ recipients: 0, sent: 0, deduped: 0, failed: 0, quotaSkipped: 0 });

/** โดเมนแอปพนักงาน — FRONTEND_URL เป็นรายการ CORS คั่น comma ใช้ค่าแรก (สเปก §13.5) */
export function staffAppBaseUrl(): string {
  const first = (process.env.FRONTEND_URL ?? '').split(',')[0]?.trim() ?? '';
  return first.replace(/\/+$/, '');
}

export function formatStaffMessage(p: Pick<StaffEventPayload, 'title' | 'lines' | 'link'>): string {
  const parts = [`📣 BESTCHOICE · ${p.title}`, ...p.lines.filter((l) => l && l.trim().length > 0)];
  const base = staffAppBaseUrl();
  if (p.link) parts.push(`🔗 ${base}${p.link.startsWith('/') || !base ? p.link : `/${p.link}`}`);
  return parts.join('\n');
}

/** ต้นเดือนตามปฏิทินไทย (เที่ยงคืนไทยของวันที่ 1) — ใช้นับโควต้ารายเดือน */
export function bkkMonthStart(now: Date): { start: Date; monthKey: string } {
  const [y, m] = bangkokDateString(now).split('-').map(Number);
  return { start: bangkokMidnight(y, m - 1, 1), monthKey: `${y}-${String(m).padStart(2, '0')}` };
}

/**
 * ท่อเดียวสำหรับแจ้งพนักงานทาง LINE (Staff OA) — สเปก §4
 * ผู้รับตามกติกา (บทบาท/สาขา/ผู้รับเพิ่ม/กลุ่ม) → ตัดซ้ำด้วย NotificationLog → โควต้ารายเดือน → ส่ง (text ผ่าน NotificationsService · Flex ผ่าน LineOaService)
 * ไม่ throw ออกไปหาผู้เรียกเด็ดขาด — งานหลัก (ขาย/อนุมัติ/cron) ต้องไม่ล้มเพราะการแจ้งเตือน
 */
@Injectable()
export class StaffNotifyService {
  private readonly logger = new Logger(StaffNotifyService.name);
  private lastNotConfiguredWarnAt = 0;
  private lastQuotaWarnAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: StaffNotifyRulesService,
    private readonly lineConfig: StaffLineConfigService,
    private readonly notifications: NotificationsService,
    private readonly lineOa: LineOaService,
  ) {
    this.shopCards = new ShopCardDelivery(this.prisma, {
      monthlyCap: () => this.rules.getMonthlyCap(),
      configured: tx => this.lineConfig.isConfigured(tx),
      recipients: async (event, branchId, tx) => {
        const rule = (await this.rules.getEffectiveRules(tx))[event];
        if (!rule.enabled) return [];
        return this.resolveRecipients(event, { title: '', lines: [], branchId }, rule, tx);
      },
      push: (to, card, retryKey, tx) => this.notifications.transport.sendLineFlexMessage(to, card, STAFF_LINE_CHANNEL_KEY, retryKey, tx),
    });
  }

  private readonly shopCards: ShopCardDelivery;

  @Cron('* * * * *', { timeZone: 'Asia/Bangkok' })
  async processShopRetries() {
    await this.shopCards.processDue();
  }

  async notify(event: StaffEventKey, payload: StaffEventPayload, now: Date = new Date()): Promise<StaffNotifyResult> {
    const result = EMPTY();
    try {
      const rule = await this.rules.getRule(event);
      if (!rule.enabled) return { ...result, skipped: 'disabled' };
      if (isShopCardEvent(event) && payload.flex && payload.dedupeKey) {
        const recipients = await this.resolveRecipients(event, payload, rule);
        return await this.shopCards.send(event, payload, formatStaffMessage(payload), recipients, now);
      }
      if (!(await this.lineConfig.isConfigured())) {
        this.warnThrottled('notConfigured', now, `[staff-notify] ข้าม ${event} — ไลน์พนักงานยังไม่ได้ตั้งค่า channelToken (Integration Hub › ไลน์พนักงาน)`);
        return { ...result, skipped: 'not_configured' };
      }
      const recipients = await this.resolveRecipients(event, payload, rule);
      result.recipients = recipients.length;
      if (recipients.length === 0) return { ...result, skipped: 'no_recipients' };

      const item = catalogItem(event);
      const relatedId = payload.dedupeKey ? `staff:${event}:${payload.dedupeKey}` : `staff:${event}`;
      const windowMs = item.dedupeWindowHours * 3600_000;
      const { used, cap } = await this.usage(now);
      let budget = Math.max(0, cap - used);

      for (const r of recipients) {
        try {
          if (payload.dedupeKey && windowMs > 0 && (await this.alreadySent(r.lineId, relatedId, new Date(now.getTime() - windowMs)))) {
            result.deduped++;
            continue;
          }
          if (budget <= 0) {
            result.quotaSkipped++;
            continue;
          }
          await this.deliver(r, payload, relatedId, now);
          budget--;
          result.sent++;
        } catch (err) {
          result.failed++;
          Sentry.captureException(err, { tags: { subsystem: 'staff-notify', event }, extra: { recipient: r.lineId } });
          this.logger.error(`[staff-notify] ${event} → ${r.name} ล้ม: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (result.quotaSkipped > 0) {
        this.warnThrottled('quota', now, `[staff-notify] โควต้าข้อความเดือนนี้เต็ม (${used}/${cap}) — ข้าม ${result.quotaSkipped} ผู้รับของ ${event}`);
      }
      return result;
    } catch (err) {
      Sentry.captureException(err, { tags: { subsystem: 'staff-notify', event } });
      this.logger.error(`[staff-notify] ${event} ล้มทั้งรอบ: ${err instanceof Error ? err.message : String(err)}`);
      return { ...result, failed: result.failed + 1 };
    }
  }

  /** ผู้รับ = ผู้ใช้ที่ active ไม่ถูกลบ ไม่ใช่ผู้ใช้ระบบ ผูก LINE แล้ว ตามบทบาท (+ ผู้รับเพิ่ม) · กรองสาขาเมื่อกติกา branchScoped · + กลุ่ม LINE */
  async resolveRecipients(event: StaffEventKey, payload: StaffEventPayload, rule: StaffNotifyRule, tx?: Prisma.TransactionClient): Promise<StaffRecipient[]> {
    if (event === 'shop.sale') {
      if (!rule.includeGroup) return [];
      return validShopGroupTargets(await this.lineConfig.groupTargets(tx))
        .map(lineId => ({ userId: null, lineId, name: 'กลุ่ม LINE', phone: null }));
    }
    if (event === 'shop.product_edited') {
      const groups = validShopGroupTargets(await this.lineConfig.groupTargets(tx));
      const predecessor = previousProductEditKey(payload.dedupeKey);
      const delivered = predecessor ? await (tx ?? this.prisma).notificationLog.findMany({
        where: { relatedId: 'staff:' + event + ':' + predecessor, channelKey: 'line-staff', status: 'SENT', deletedAt: null },
        select: { recipient: true },
      }) : null;
      return groups.filter(id => !delivered || delivered.some(row => row.recipient === id))
        .map(lineId => ({ userId: null, lineId, name: 'กลุ่ม LINE', phone: null }));
    }
    const extra = (payload.extraRecipientUserIds ?? []).filter(Boolean);
    const base = { isActive: true, deletedAt: null, isSystemUser: false, lineStaffUserId: { not: null } };
    const where = extra.length > 0 ? { ...base, OR: [{ role: { in: rule.roles } }, { id: { in: extra } }] } : { ...base, role: { in: rule.roles } };
    const users = (await (tx ?? this.prisma).user.findMany({
      where: where as never,
      select: { id: true, name: true, nickname: true, role: true, branchId: true, lineStaffUserId: true, phone: true },
    })) as Array<{ id: string; name: string; nickname: string | null; role: string; branchId: string | null; lineStaffUserId: string | null; phone: string | null }>;
    const out = new Map<string, StaffRecipient>();
    for (const u of users) {
      if (!u.lineStaffUserId) continue;
      const viaRole = (rule.roles as string[]).includes(u.role);
      const viaExtra = extra.includes(u.id);
      if (viaRole && rule.branchScoped && payload.branchId && BRANCH_ROLES.has(u.role) && u.branchId !== payload.branchId && !viaExtra) continue;
      if (!viaRole && !viaExtra) continue;
      if (!out.has(u.lineStaffUserId)) out.set(u.lineStaffUserId, { userId: u.id, lineId: u.lineStaffUserId, name: staffDisplayName(u), phone: u.phone });
    }
    if (rule.includeGroup) {
      const targets = await this.lineConfig.groupTargets(tx);
      for (const lineId of isShopCardEvent(event) ? validShopGroupTargets(targets) : targets) {
        if (!out.has(lineId)) out.set(lineId, { userId: null, lineId, name: 'กลุ่ม LINE', phone: null });
      }
    }
    return [...out.values()];
  }

  /** พนักงานที่กติกาเปิดอยู่ชี้ถึง (ตามบทบาท) แต่ยังไม่ผูก LINE — ให้หน้าตั้งค่าโชว์รายชื่อ */
  async listUnlinkedUsers(rules: Record<string, StaffNotifyRule>): Promise<Array<{ id: string; name: string; nickname: string | null; role: string; branchName: string | null }>> {
    const roles = [...new Set(Object.values(rules).filter((r) => r.enabled).flatMap((r) => r.roles))];
    if (roles.length === 0) return [];
    const users = (await this.prisma.user.findMany({
      where: { isActive: true, deletedAt: null, isSystemUser: false, lineStaffUserId: null, role: { in: roles as never } },
      select: { id: true, name: true, nickname: true, role: true, branch: { select: { name: true } } },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    })) as Array<{ id: string; name: string; nickname: string | null; role: string; branch: { name: string | null } | null }>;
    return users.map((u) => ({ id: u.id, name: u.name, nickname: u.nickname, role: u.role, branchName: u.branch?.name ?? null }));
  }

  /** ข้อความที่ใช้ไปเดือนนี้ (นับ SENT ต่อผู้รับ) เทียบเพดาน */
  async usage(now: Date = new Date()): Promise<{ used: number; cap: number; monthKey: string }> {
    const { start, monthKey } = bkkMonthStart(now);
    const [used, cap] = await Promise.all([
      this.prisma.notificationLog.count({ where: { channelKey: STAFF_LINE_CHANNEL_KEY, status: 'SENT', OR: [{ sentAt: { gte: start } }, { sentAt: null, createdAt: { gte: start } }] } }),
      this.rules.getMonthlyCap(),
    ]);
    return { used, cap, monthKey };
  }

  /** ข้อความทดสอบถึงผู้ใช้คนหนึ่ง (หน้าผู้ใช้ › "ส่งข้อความทดสอบ") */
  async testToUser(userId: string, byName: string, now: Date = new Date()): Promise<{ ok: true }> {
    const u = await this.loadLinkedUser(userId);
    if (!(await this.lineConfig.isConfigured())) throw new ConflictException('ไลน์พนักงานยังไม่ได้ตั้งค่า — ไปที่ Integration Hub › ไลน์พนักงาน');
    const when = now.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    const res = await this.notifications.send({
      channel: 'LINE',
      channelKey: STAFF_LINE_CHANNEL_KEY,
      recipient: u.lineStaffUserId,
      message: `🔧 ทดสอบการเชื่อมต่อ LINE พนักงาน\nถ้าได้รับข้อความนี้ แปลว่า LINE ของ "${u.name}" ผูกถูกคนแล้ว\nส่งโดย ${byName} · ${when}`,
      relatedId: `staff:test:${userId}`,
      category: NotificationCategory.STAFF,
      noRetry: true,
    });
    // NotificationsService ไม่ throw เมื่อ LINE ล้ม (คืน FAILED + เข้าคิว retry) — ปุ่มทดสอบต้องบอกความจริง (รีวิว I2)
    if (res && res.status !== 'SENT') throw new BadGatewayException(`ส่งไม่สำเร็จ (${res.status}${res.errorMsg ? `: ${res.errorMsg}` : ''}) — ตรวจ token ของไลน์พนักงาน และว่า "${u.name}" ยังเป็นเพื่อนกับ OA อยู่`);
    return { ok: true };
  }

  /** ส่งข้อความตัวอย่างของเหตุการณ์ถึงผู้ใช้คนเดียว (ปุ่ม "ส่งทดสอบถึงฉัน") — ไม่ดูกติกา/ตัดซ้ำ */
  async sendSample(event: StaffEventKey, toUserId: string, now: Date = new Date()): Promise<StaffNotifyResult> {
    const item = catalogItem(event);
    const u = await this.loadLinkedUser(toUserId);
    if (!(await this.lineConfig.isConfigured())) throw new ConflictException('ไลน์พนักงานยังไม่ได้ตั้งค่า — ไปที่ Integration Hub › ไลน์พนักงาน');
    const result = { ...EMPTY(), recipients: 1 };
    try {
      await this.deliver({ userId: u.id, lineId: u.lineStaffUserId, name: u.name, phone: null }, { ...item.sample, smsFallback: false }, `staff:${event}:sample`, now, { noRetry: true });
      result.sent = 1;
    } catch (err) {
      result.failed = 1;
      Sentry.captureException(err, { tags: { subsystem: 'staff-notify', event: `${event}:sample` } });
    }
    return result;
  }

  private async loadLinkedUser(userId: string): Promise<{ id: string; name: string; lineStaffUserId: string }> {
    const u = (await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, nickname: true, lineStaffUserId: true, isActive: true, deletedAt: true } })) as
      | { id: string; name: string; nickname: string | null; lineStaffUserId: string | null; isActive: boolean; deletedAt: Date | null }
      | null;
    if (!u || u.deletedAt) throw new BadRequestException('ไม่พบผู้ใช้');
    // name ที่คืน = ชื่อบนจอ "ชื่อ นามสกุล (ชื่อเล่น)" — ใช้ในข้อความทดสอบ/ข้อความ error เท่านั้น
    if (!u.lineStaffUserId) throw new BadRequestException(`"${staffDisplayName(u)}" ยังไม่ได้ผูก LINE — สร้างรหัสผูก LINE ที่หน้าผู้ใช้ก่อน`);
    return { id: u.id, name: staffDisplayName(u), lineStaffUserId: u.lineStaffUserId };
  }

  private async alreadySent(lineId: string, relatedId: string, since: Date): Promise<boolean> {
    const hit = await this.prisma.notificationLog.findFirst({
      where: { channelKey: STAFF_LINE_CHANNEL_KEY, recipient: lineId, relatedId, status: shopCardEventFromRelatedId(relatedId)
        ? { in: ['SENT', 'RETRY_PENDING'] } : 'SENT', createdAt: { gte: since } },
      select: { id: true },
    });
    return !!hit;
  }

  private async deliver(r: StaffRecipient, payload: StaffEventPayload, relatedId: string, now: Date, opts: { noRetry?: boolean } = {}): Promise<void> {
    // SHOP alerts retain the normal dispatch queue, including retries with the original card.
    const isShopCard = !!shopCardEventFromRelatedId(relatedId);
    if (payload.flex && !isShopCard) {
      const flex = { type: 'flex', altText: payload.flex.altText, contents: payload.flex.contents } as unknown as FlexMessagePayload;
      try {
        await this.lineOa.sendFlexMessage(r.lineId, flex, STAFF_LINE_CHANNEL_KEY);
        await this.prisma.notificationLog.create({
          data: { channel: 'LINE', channelKey: STAFF_LINE_CHANNEL_KEY, recipient: r.lineId, message: payload.flex.altText, status: 'SENT', relatedId, category: 'STAFF', sentAt: now },
        });
      } catch (err) {
        await this.prisma.notificationLog.create({
          data: { channel: 'LINE', channelKey: STAFF_LINE_CHANNEL_KEY, recipient: r.lineId, message: payload.flex.altText, status: 'FAILED', relatedId, category: 'STAFF', errorMsg: err instanceof Error ? err.message : String(err) },
        }).catch(() => undefined);
        throw err;
      }
      return;
    }
    const dto = {
      channel: 'LINE' as const,
      channelKey: STAFF_LINE_CHANNEL_KEY,
      recipient: r.lineId,
      message: formatStaffMessage(payload),
      relatedId,
      category: NotificationCategory.STAFF,
      ...(payload.smsFallback && r.phone ? { fallbackPhone: r.phone } : {}),
      ...(opts.noRetry ? { noRetry: true } : {}),
    };
    const res = payload.flex
      ? await this.notifications.send(dto, { lineFlex: { type: 'flex', altText: payload.flex.altText, contents: payload.flex.contents as FlexMessagePayload['contents'] } })
      : await this.notifications.send(dto);
    // NotificationsService คืน FAILED แทนการ throw — นับเป็นล้ม ไม่ใช่ส่งแล้ว (รีวิว I2)
    if (res && res.status !== 'SENT') throw new Error(`ส่งไม่สำเร็จ (${res.status}${res.errorMsg ? `: ${res.errorMsg}` : ''})`);
  }

  private warnThrottled(kind: 'notConfigured' | 'quota', now: Date, message: string) {
    const last = kind === 'notConfigured' ? this.lastNotConfiguredWarnAt : this.lastQuotaWarnAt;
    if (now.getTime() - last < WARN_INTERVAL_MS) return;
    if (kind === 'notConfigured') this.lastNotConfiguredWarnAt = now.getTime();
    else this.lastQuotaWarnAt = now.getTime();
    this.logger.warn(message);
    if (kind === 'quota') Sentry.captureMessage(message, { level: 'warning' });
  }
}
