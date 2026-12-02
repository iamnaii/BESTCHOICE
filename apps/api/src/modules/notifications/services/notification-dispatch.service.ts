import { BadRequestException, InternalServerErrorException, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  FINANCE_LINE_RECIPIENT_SELECT,
  financeLineRecipient,
} from '../../line-oa/services/otp-verified-customer';
import { SendNotificationDto } from '../dto/create-notification.dto';
import type { LineChannelKey } from '../dto/create-notification.dto';
import { NotificationChannel, Prisma } from '@prisma/client';
import { FlexMessagePayload } from '../../line-oa/flex-messages/base-template';
import { ComplianceService } from '../compliance.service';
import { NotificationCategory } from '../notification-category.enum';
import { NotificationTemplateService } from '../notification-template.service';
import {
  LEGACY_LINK_GRACE_BLOCK_REASON,
  LEGACY_LINK_GRACE_EXEMPT,
  isRelatedRecordInLegacyLinkGrace,
  recordLegacyLinkGraceSkip,
} from '../legacy-link-grace';
import { readBoolFlag } from '../../../utils/config.util';
import * as Sentry from '@sentry/nestjs';
import { recordNoticeLog } from '../notice-log';
import { ensurePdpaConsentOrLogSkip } from '../pdpa-consent-gate';
import {
  type NotSentFields,
  describeSendOutcome,
  notSentFields,
  notSentOutcome,
} from '../send-outcome';
import { SHOP_DELIVERY_SUBJECT, shopCardEventFromRelatedId } from '../../staff-notify/shop-group-routing';
import { NotificationTransportService } from './notification-transport.service';

/**
 * ใครเป็นคนสั่งส่ง — Task 30 รอบ 2 ข้อ 2: ช่วงผ่อนผัน 7 วันหลังผูก LINE ของสัญญานำเข้า (`legacy-link-grace.ts`) ระงับเฉพาะข้อความทวง
 * ที่**ระบบส่งเอง** · `manual: true` = พนักงานกดส่งเอง (คิวทวงถาม · ส่งซ้ำ DunningAction · endpoint ส่งของหน้า /notifications) —
 * ผู้เรียกต้องระบุตรง ๆ (ค่าเริ่มต้น = ระบบส่งเอง ⇒ ผู้ส่งอัตโนมัติตัวใหม่ที่ลืมระบุถูกระงับไว้ก่อน)
 */
export interface DispatchOptions {
  lineFlex?: FlexMessagePayload;
  manual?: boolean;
  /** ข้อความแจ้งล็อก/ปลดล็อกเครื่อง — ไม่ถูกระงับช่วงผ่อนผัน (`LEGACY_LINK_GRACE_EXEMPT` · รอบ 3 M5) */
  legacyGraceExempt?: boolean;
}

/** แม่แบบข้อความขั้นทวงของรอบ 08:05 (`dunningStageTemplateEvent` → `dunning.<ขั้น>`) — ชุดที่ทาง Flex ต้องผ่านด่านความยินยอม (Task 34 รอบเก็บ) */
const DUNNING_STAGE_TEMPLATE_PREFIX = 'dunning.';

/**
 * Notification dispatch hub — owns `send()` (the IN_APP kill-switch gate, the
 * P2 compliance gate, the retry loop + SMS fallback), `sendFromTemplate`,
 * `sendBulk`, the persistent retry-queue (`markForRetry` / `processRetryQueue`),
 * and the placeholder substitution helpers.
 *
 * Plain class (not @Injectable) — constructed internally by NotificationsService.
 */
export class NotificationDispatchService {
  private readonly logger = new Logger(NotificationDispatchService.name);

  constructor(
    private transport: NotificationTransportService,
    private prisma: PrismaService,
    private compliance: ComplianceService,
    private templateService: NotificationTemplateService,
  ) {}

  /**
   * Send a notification via LINE, SMS, or IN_APP with retry support
   *
   * **D1.3.1.4 — IN_APP channel gate:** when SystemConfig key
   * `in_app_notifications_enabled` is `'false'`, IN_APP calls silently
   * resolve with `{ id: '', status: 'SKIPPED', blockReason: 'IN_APP_DISABLED' }`
   * — NO exception, NO DB write. Cron jobs + transactional flows that
   * blindly `await notifications.send(...)` will continue without
   * disruption. LINE/SMS are unaffected.
   */
  async send(
    dto: SendNotificationDto,
    opts: DispatchOptions = {},
  ): Promise<{ id: string; status: string; errorMsg?: string; blockReason?: string }> {
    // CRITICAL: IN_APP gate MUST remain at top of send() — before LINE/SMS channel
    // validators, before compliance gating, before any DB writes. Refactoring this
    // lower silently regresses the master toggle: cron jobs calling send({channel:'IN_APP'})
    // would burn a NotificationLog row even when the gate is OFF.
    // See PR #949 (D1.3.1.4) for context.
    //
    // D1.3.1.4 — IN_APP kill switch. Default ON (silent pass-through when
    // key missing/malformed). We read SystemConfig directly here to keep
    // NotificationsService independent of SettingsModule (avoids a wide DI
    // expansion just to read one boolean). Same pattern as PR #884.
    if (dto.channel === 'IN_APP') {
      const inAppEnabled = await readBoolFlag(this.prisma, 'in_app_notifications_enabled', true);
      if (!inAppEnabled) {
        return { id: '', status: 'SKIPPED', blockReason: 'IN_APP_DISABLED' };
      }
    }

    // LINE channel requires explicit channelKey — backward-compat default
    // ('line-finance') was removed in Phase 7 once all callers were updated.
    // DTO validator enforces this at the HTTP boundary; this guard catches
    // direct service-to-service calls that bypass the validator.
    if (dto.channel === 'LINE' && !dto.channelKey) {
      throw new BadRequestException(
        'channelKey จำเป็นสำหรับ LINE notification (line-shop, line-finance, line-staff)',
      );
    }
    const channelKey = dto.channelKey as LineChannelKey;

    // Task 30 — ข้อความทวงที่ระบบส่งเองทาง LINE ของสัญญานำเข้าในช่วงผ่อนผันหลังผูก LINE: ระงับถาวร (ไม่เลื่อน ไม่ส่ง SMS แทน) ก่อนด่าน
    // compliance · พนักงานกดส่งเอง (`manual`) / ส่งทดสอบ (`bypassCompliance`) ไม่ถูกระงับ
    if (
      !opts.manual &&
      !opts.legacyGraceExempt &&
      !dto.bypassCompliance &&
      dto.channel === 'LINE' &&
      dto.category === NotificationCategory.DUNNING &&
      (await isRelatedRecordInLegacyLinkGrace(this.prisma, dto.relatedId))
    ) {
      const id = await recordLegacyLinkGraceSkip(this.prisma, {
        recipient: dto.recipient,
        subject: dto.subject ?? null,
        message: dto.message,
        relatedId: dto.relatedId ?? null,
        customerId: dto.customerId ?? null,
        channelKey: dto.channelKey ?? null,
      });
      return { id, status: 'BLOCKED', blockReason: LEGACY_LINK_GRACE_BLOCK_REASON };
    }

    // ===== P2 Compliance gate =====
    // Only enforce when category provided AND channel is LINE/SMS
    // (IN_APP doesn't go to customer — staff-only context).
    if (dto.category && (dto.channel === 'LINE' || dto.channel === 'SMS')) {
      const result = await this.compliance.canSend({
        channel: dto.channel as NotificationChannel,
        customerId: dto.customerId,
        contractId: dto.relatedId,
        category: dto.category,
        bypassCompliance: dto.bypassCompliance,
      });

      if (!result.allowed) {
        // OUTSIDE_HOURS → DELAYED (will retry); other reasons → BLOCKED (final)
        const blockedStatus = result.reason === 'OUTSIDE_HOURS' ? 'DELAYED' : 'BLOCKED';
        const log = await this.prisma.notificationLog.create({
          data: {
            channel: dto.channel as NotificationChannel,
            channelKey: dto.channelKey ?? null,
            recipient: dto.recipient,
            subject: dto.subject,
            message: dto.message,
            ...(opts.lineFlex && blockedStatus === 'DELAYED' ? { retryFlexJson: opts.lineFlex as unknown as Prisma.InputJsonValue } : {}),
            status: blockedStatus,
            relatedId: dto.relatedId,
            customerId: dto.customerId ?? null,
            category: dto.category ?? null,
            blockReason: result.reason ?? null,
            errorMsg: blockedStatus === 'BLOCKED' ? `Compliance block: ${result.reason}` : null,
            sentAt: null,
            externalId: null,
            nextRetryAt: result.retryAfter ?? null,
          },
        });
        return { id: log.id, status: blockedStatus, blockReason: result.reason };
      }
    }
    // ===== End compliance gate =====

    // Ensure DUNNING messages carry the [BESTCHOICE FINANCE] identification
    // prefix per พ.ร.บ.การทวงถามหนี้ มาตรา 8. Auto-prepends + Sentry-warns
    // when the upstream template forgot. Also scan for forbidden content
    // (threats/insults/profanity) per มาตรา 11 — Sentry-warns only, does
    // NOT block delivery (manual review pattern).
    let messageToSend = dto.message;
    if (dto.category === NotificationCategory.DUNNING) {
      messageToSend = this.compliance.ensureIdentificationPrefix(dto.message, dto.category);
      // Derive dunning stage from subject (e.g. "Dunning: LEGAL_ACTION") so
      // the legal-threat pattern is only allowed when staff is sending an
      // actual LEGAL_ACTION-stage message.
      const stageMatch = dto.subject?.match(/Dunning:\s*(\w+)/);
      const dunningStage = stageMatch?.[1];
      this.compliance.scanForbiddenContent(messageToSend, dunningStage);
    }

    let status = 'PENDING';
    let errorMsg: string | null = null;
    let sentAt: Date | null = null;
    let externalId: string | null = null;
    let retryCount = 0;
    // Preview pushes to the owner's linked account are single attempts. Each deliberate
    // button press is independent and must not create duplicates after an ambiguous timeout.
    const shopSample = dto.noRetry && channelKey === 'line-staff' && !!shopCardEventFromRelatedId(dto.relatedId ?? null);
    const maxRetries = shopSample ? 0 : 2;

    const attemptSend = async (): Promise<void> => {
      if (dto.channel === 'LINE') {
        if (opts.lineFlex) await this.transport.sendLineFlexMessage(dto.recipient, opts.lineFlex, channelKey);
        else await this.transport.sendLine(dto.recipient, messageToSend, channelKey);
      } else if (dto.channel === 'SMS') {
        const messageId = await this.transport.sendSms(dto.recipient, messageToSend);
        if (messageId) externalId = messageId;
      }
      // IN_APP requires no external call
    };

    while (retryCount <= maxRetries) {
      try {
        await attemptSend();
        status = 'SENT';
        sentAt = new Date();
        break;
      } catch (err) {
        retryCount++;
        errorMsg = err instanceof Error ? err.message : 'Unknown error';

        // Skip retries for non-retryable errors
        const nonRetryable =
          errorMsg.includes('not configured') ||
          errorMsg.includes('credentials invalid') ||
          errorMsg.includes('number invalid') ||
          errorMsg.includes('Invalid phone number');

        if (!nonRetryable && retryCount <= maxRetries) {
          this.logger.warn(`Notification retry ${retryCount}/${maxRetries}: ${errorMsg}`);
          await new Promise((resolve) => setTimeout(resolve, 1000 * retryCount));
        } else {
          status = 'FAILED';
          this.logger.error(`Notification failed after ${maxRetries} retries: ${errorMsg}`);

          // Fallback: if LINE failed, try SMS
          if (dto.channel === 'LINE' && dto.fallbackPhone) {
            this.logger.log(`Attempting SMS fallback for failed LINE notification`);
            try {
              const fallbackMsgId = await this.transport.sendSms(dto.fallbackPhone, messageToSend);
              if (fallbackMsgId) externalId = fallbackMsgId;
              status = 'SENT';
              sentAt = new Date();
              errorMsg = `LINE failed, sent via SMS fallback`;
            } catch (fallbackErr) {
              this.logger.error(
                `SMS fallback also failed: ${fallbackErr instanceof Error ? fallbackErr.message : 'Unknown'}`,
              );
            }
          }
        }
      }
    }

    const log = await this.prisma.notificationLog.create({
      data: {
        channel: dto.channel as NotificationChannel,
        channelKey: dto.channelKey ?? null,
        recipient: dto.recipient,
        subject: dto.subject,
        // Persist the prefixed message so audit trail matches what was
        // actually delivered to the customer.
        message: messageToSend,
        ...(opts.lineFlex && status === 'FAILED' && !dto.noRetry ? { retryFlexJson: opts.lineFlex as unknown as Prisma.InputJsonValue } : {}),
        status,
        relatedId: dto.relatedId,
        customerId: dto.customerId ?? null,
        category: dto.category ?? null,
        blockReason: null,
        errorMsg,
        sentAt,
        externalId,
      },
    });

    // If failed, schedule for persistent retry queue — unless the caller
    // flagged the message as time-sensitive (e.g. OTP: the code expires in
    // 10 min, so retrying later is useless and spammy).
    if (status === 'FAILED' && dto.channel !== 'IN_APP' && !dto.noRetry) {
      await this.markForRetry(log.id, 0);
    }

    return { id: log.id, status, errorMsg: errorMsg ?? undefined };
  }

  /**
   * Replace ${placeholders} in a string with data values.
   * Matches NotificationTemplateService syntax (${var}). Unknown vars are
   * left in their original ${var} form so reviewers spot them in logs.
   */
  private replacePlaceholders(text: string, data: Record<string, string>): string {
    return text.replace(/\$\{([^}]+)\}/g, (_match, varName: string) => {
      const trimmed = varName.trim();
      return data[trimmed] ?? `\${${trimmed}}`;
    });
  }

  /**
   * Replace ${placeholders} in a JSON object recursively
   */
  private replacePlaceholdersInJson(obj: unknown, data: Record<string, string>): unknown {
    if (typeof obj === 'string') {
      return this.replacePlaceholders(obj, data);
    }
    if (Array.isArray(obj)) {
      return obj.map((item) => this.replacePlaceholdersInJson(item, data));
    }
    if (obj && typeof obj === 'object') {
      const result: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(obj)) {
        result[key] = this.replacePlaceholdersInJson(value, data);
      }
      return result;
    }
    return obj;
  }

  /**
   * Send notification from a NotificationTemplate keyed by eventType.
   *
   * Phase 7 (P3): looks up via NotificationTemplateService (DB-backed
   * NotificationTemplate model). Hard-fails with Sentry if template missing
   * (was: NotFoundException with no Sentry signal). Inactive templates
   * return BLOCKED with TEMPLATE_INACTIVE reason and Sentry warn.
   *
   * Template carries channel/channelKey/category — caller no longer offloads.
   */
  async sendFromTemplate(
    eventType: string,
    data: Record<string, string>,
    recipient: string,
    options: {
      relatedId?: string;
      customerId?: string;
      bypassCompliance?: boolean;
      fallbackPhone?: string;
      /** พนักงานกดส่งเอง — ดู `DispatchOptions` */
      manual?: boolean;
    } = {},
  ): Promise<{ id: string | null; status: string; blockReason?: string }> {
    const tpl = await this.templateService.findByEventType(eventType);

    if (!tpl) {
      Sentry.captureMessage(`Notification template missing: ${eventType}`, {
        level: 'error',
        tags: { module: 'notifications', eventType },
        fingerprint: ['template-missing', eventType],
      });
      throw new InternalServerErrorException(`Notification template not found: ${eventType}`);
    }

    if (!tpl.isActive) {
      this.logger.warn(`Template ${eventType} is inactive — send blocked`);
      Sentry.captureMessage(`Notification template inactive: ${eventType}`, {
        level: 'warning',
        tags: { module: 'notifications', eventType },
        fingerprint: ['template-inactive', eventType],
      });
      return { id: null, status: 'BLOCKED', blockReason: 'TEMPLATE_INACTIVE' };
    }

    const message = this.replacePlaceholders(tpl.messageTemplate, data);

    // Task 30 — template หมวดทวงทาง LINE ที่ระบบส่งเองของสัญญานำเข้าในช่วงผ่อนผันหลังผูก LINE: ระงับก่อนทาง Flex (ทาง Flex ไม่ผ่าน
    // `send`) · พนักงานกดส่งเอง (`manual`) / `bypassCompliance` ส่งตามเดิม — กติกาเดียวกับ `send`
    if (
      !options.manual &&
      !options.bypassCompliance &&
      !LEGACY_LINK_GRACE_EXEMPT.templates.has(eventType) &&
      tpl.channel === 'LINE' &&
      tpl.category === NotificationCategory.DUNNING &&
      (await isRelatedRecordInLegacyLinkGrace(this.prisma, options.relatedId))
    ) {
      const id = await recordLegacyLinkGraceSkip(this.prisma, {
        recipient,
        subject: tpl.subject ?? tpl.name,
        message,
        relatedId: options.relatedId ?? null,
        customerId: options.customerId ?? null,
        channelKey: tpl.channelKey ?? null,
      });
      return { id, status: 'BLOCKED', blockReason: LEGACY_LINK_GRACE_BLOCK_REASON };
    }

    const viaFlex =
      tpl.format === 'flex' && !!tpl.flexTemplate && tpl.channel === 'LINE' && !!tpl.channelKey;

    // Task 34 รอบเก็บ (ผู้คุมงานข้อ 4) — ทาง Flex ไม่ผ่าน `canSend` ⇒ แม่แบบขั้นทวง `dunning.*` (A4 รอบ 08:05 + พนักงานกดส่ง send-from-template /
    // bulk) ใช้ด่านความยินยอมตัวเดียวกับ A1/A2/A6/บอท: ไม่มี = ไม่ส่ง · แถว IN_APP SKIPPED · คืน BLOCKED NO_CONSENT (รูปเดียวกับที่ `send()` คืน —
    // A4 นับเป็น suppressed) · **ส่งด้วยมือก็ถาม** (ตรงกับทางข้อความที่ `canSend` ถามทุกการส่ง — ข้อยกเว้นส่งด้วยมือของเจ้าของ #18 คือช่วงผ่อนผันเท่านั้น
    // ไม่ใช่ PDPA) · `bypassCompliance` (ส่งทดสอบ) ข้ามเหมือน `canSend` · ทางข้อความผ่าน `canSend` อยู่แล้ว ·
    // **แจ้งล็อก `mdm.lock_notice` ไม่อยู่ในชุดนี้โดยตั้งใจ** (คำสั่งเจ้าของ: ห้ามเปลี่ยนเรื่อง MDM)
    if (
      viaFlex &&
      eventType.startsWith(DUNNING_STAGE_TEMPLATE_PREFIX) &&
      !options.bypassCompliance &&
      options.customerId &&
      !(await ensurePdpaConsentOrLogSkip(this.prisma, {
        customerId: options.customerId,
        relatedId: options.relatedId ?? options.customerId,
        subject: tpl.subject ?? tpl.name,
      }))
    ) {
      return { id: null, status: 'BLOCKED', blockReason: 'NO_CONSENT' };
    }

    // For Flex templates with channel=LINE, render JSON and send via lineOaService (เงื่อนไขเดียวกับ `viaFlex`)
    if (tpl.format === 'flex' && tpl.flexTemplate && tpl.channel === 'LINE' && tpl.channelKey) {
      // Task 30 รอบ 4 m3 — try ครอบเฉพาะการสร้าง Flex + push · สำเนาลงห้องแชทและแถว log ทำหลังส่งถึงแล้ว (ลงไม่ได้ต้องไม่ตกไปทางข้อความ
      // ⇒ ไม่ส่งข้อความที่สอง — แบบเดียวกับ A1/A2 รอบ 3 M3)
      let resolvedFlex: FlexMessagePayload | null = null;
      try {
        const flexJson = JSON.parse(tpl.flexTemplate);
        const flex = this.replacePlaceholdersInJson(flexJson, data) as FlexMessagePayload;
        await this.transport.sendLineFlexMessage(recipient, flex, tpl.channelKey as LineChannelKey);
        resolvedFlex = flex;
      } catch (err) {
        this.logger.warn(
          `Flex template send failed for ${eventType}, falling back to text: ${err instanceof Error ? err.message : err}`,
        );
        // Fall through to text send below
      }

      if (resolvedFlex) {
        // Mirror to staff inbox: create a ChatMessage so the staff sees what
        // the customer received. Best-effort — failures here must not break
        // the notification send.
        if (options.customerId) {
          try {
            const channel = tpl.channelKey === 'line-shop' ? 'LINE_SHOP' : 'LINE_FINANCE';
            // ห้องของผู้รับจริง (`recipient` = LINE ที่ push ถึง) ไม่ใช่ "ห้องล่าสุดของลูกค้า" — ห้องของ LINE ที่ลูกค้ายกเลิกแล้วยังถือ customerId
            // เดิม (M-8) ⇒ สำเนาจะลงห้องนั้นและพนักงานตอบถึงผู้ถือ LINE เก่า (Task 24 fix round 2 m-2)
            const room = await this.prisma.chatRoom.findFirst({
              where: {
                lineUserId: recipient,
                channel: channel as 'LINE_SHOP' | 'LINE_FINANCE',
                deletedAt: null,
              },
            });
            if (room) {
              await this.prisma.chatMessage.create({
                data: {
                  roomId: room.id,
                  role: 'STAFF',
                  type: 'TEMPLATE',
                  text: message,
                  flexJson: resolvedFlex as object,
                  deliveredAt: new Date(),
                },
              });
            }
          } catch (mirrorErr) {
            this.logger.warn(
              `Failed to mirror Flex to ChatMessage for ${eventType}: ${
                mirrorErr instanceof Error ? mirrorErr.message : mirrorErr
              }`,
            );
          }
        }

        const id = await recordNoticeLog(
          this.prisma,
          {
            channel: 'LINE',
            channelKey: tpl.channelKey,
            recipient,
            subject: tpl.subject ?? tpl.name,
            message: `Flex: ${message}`,
            status: 'SENT',
            relatedId: options.relatedId ?? null,
            customerId: options.customerId ?? null,
            category: tpl.category,
            blockReason: null,
            sentAt: new Date(),
          },
          this.logger,
        );
        return { id, status: 'SENT' };
      }
    }

    // Text path (default)
    return this.send(
      {
        channel: tpl.channel,
        channelKey: tpl.channelKey as LineChannelKey | undefined,
        recipient,
        subject: tpl.subject ?? tpl.name,
        message,
        relatedId: options.relatedId,
        customerId: options.customerId,
        category: tpl.category,
        bypassCompliance: options.bypassCompliance,
        fallbackPhone: options.fallbackPhone,
      },
      // แม่แบบที่ยกเว้นช่วงผ่อนผัน (แจ้งล็อก — รอบ 3 M5) ยกเว้นต่อในทางข้อความด้วย (รอบ 4 — เดิม `send()` ถามช่วงผ่อนผันใหม่แล้วระงับ)
      {
        manual: options.manual,
        legacyGraceExempt: LEGACY_LINK_GRACE_EXEMPT.templates.has(eventType),
      },
    );
  }

  /**
   * Bulk send notifications to multiple contracts.
   * @param eventType — NotificationTemplate.eventType (e.g. 'dunning.line.text.t-3').
   *   Template carries channel/channelKey/category — no longer caller-passed.
   */
  async sendBulk(eventType: string, contractIds: string[], opts: DispatchOptions = {}) {
    // ไม่ได้ส่ง = ผลรายสัญญามีเหตุผลภาษาไทย (`send-outcome.ts` — Task 34 รอบเก็บ: หน้าจอที่ส่งด้วยมือต้องบอกเหตุผลได้)
    const results: ({ contractId: string; status: string } & NotSentFields)[] = [];

    // Batch load all contracts to avoid N+1 queries
    const contracts = await this.prisma.contract.findMany({
      where: { id: { in: contractIds }, deletedAt: null },
      include: {
        customer: {
          select: { id: true, name: true, phone: true, ...FINANCE_LINE_RECIPIENT_SELECT },
        },
      },
    });
    const contractMap = new Map(contracts.map((c) => [c.id, c]));

    for (const contractId of contractIds) {
      const contract = contractMap.get(contractId);
      if (!contract) continue;

      const customer = contract.customer;
      const data: Record<string, string> = {
        customer_name: customer.name,
        contract_number: contract.contractNumber,
      };

      // LINE = แถว OTP ของลูกค้า (Task 22 I-1 ง) — คอลัมน์ line_id_finance ที่ค้างไม่ใช่ปลายทาง
      const recipient = financeLineRecipient(customer) || customer.phone;
      if (!recipient) {
        results.push({
          contractId,
          status: 'SKIPPED',
          ...notSentFields(notSentOutcome('NO_RECIPIENT')),
        });
        continue;
      }

      const result = await this.sendFromTemplate(eventType, data, recipient, {
        relatedId: contractId,
        customerId: customer.id,
        manual: opts.manual,
      });
      results.push({
        contractId,
        status: result.status,
        ...notSentFields(describeSendOutcome(result)),
      });
    }

    return { total: contractIds.length, results };
  }

  private updateRetryLog(
    id: string,
    data: Prisma.NotificationLogUpdateManyMutationInput,
    cancelAware = false,
  ) {
    if (cancelAware) {
      return this.prisma.notificationLog.updateMany({
        where: { id, deletedAt: null, status: { not: 'CANCELLED' } },
        data,
      });
    }
    return this.prisma.notificationLog.update({ where: { id }, data });
  }

  /**
   * Mark failed notification for retry with exponential backoff.
   * Max 5 retries: 5m, 15m, 45m, 2h, 6h
   */
  private async markForRetry(logId: string, retryCount: number, cancelAware = false) {
    const maxRetries = 5;
    if (retryCount >= maxRetries) {
      this.logger.warn(
        `Notification ${logId} exceeded max retries (${maxRetries}), marking as permanently failed`,
      );
      await this.updateRetryLog(logId, { status: 'FAILED' }, cancelAware);
      return;
    }

    // Exponential backoff: 5min * 3^retryCount
    const backoffMs = 5 * 60 * 1000 * Math.pow(3, retryCount);
    const nextRetryAt = new Date(Date.now() + backoffMs);

    await this.updateRetryLog(
      logId,
      {
        status: 'RETRY_PENDING',
        retryCount: retryCount + 1,
        nextRetryAt,
      },
      cancelAware,
    );
  }

  /**
   * Process the retry queue: find RETRY_PENDING notifications whose
   * nextRetryAt has passed, and attempt to resend them.
   * Called by the scheduler cron job.
   */
  async processRetryQueue(): Promise<{ retried: number; succeeded: number; failed: number }> {
    const now = new Date();

    // Force-fail orphaned RETRY_PENDING without nextRetryAt
    await this.prisma.notificationLog.updateMany({
      where: { status: 'RETRY_PENDING', nextRetryAt: null },
      data: { status: 'FAILED', errorMsg: 'Orphaned retry record — no nextRetryAt set' },
    });

    // Expire both legacy queue states before the 24-hour selection window drops them.
    // Shop snapshots track the first LINE request separately from time spent waiting for quota.
    const retryWindowCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await this.prisma.notificationLog.updateMany({
      where: { status: { in: ['DELAYED', 'RETRY_PENDING'] }, createdAt: { lt: retryWindowCutoff },
        OR: [{ subject: null }, { subject: { not: SHOP_DELIVERY_SUBJECT } }] },
      data: {
        status: 'FAILED',
        errorMsg: 'retry window expired (>24h)',
        nextRetryAt: null,
      },
    });

    const pendingRetries = await this.prisma.notificationLog.findMany({
      where: {
        status: { in: ['RETRY_PENDING', 'DELAYED'] },
        nextRetryAt: { lte: now },
        createdAt: { gte: retryWindowCutoff },
        OR: [{ subject: null }, { subject: { not: SHOP_DELIVERY_SUBJECT } }],
      },
      orderBy: { nextRetryAt: 'asc' },
      take: 50, // Process max 50 per batch to avoid blocking
    });

    let succeeded = 0;
    let failed = 0;

    for (const notification of pendingRetries) {
      // Before shop snapshots existed, a failed push had no persisted LINE retry key or
      // recipient identity. Replaying an ambiguous request could duplicate or disclose an IMEI.
      if (notification.channelKey === 'line-staff' && shopCardEventFromRelatedId(notification.relatedId)) {
        await this.prisma.notificationLog.updateMany({
          where: { id: notification.id, status: { in: ['RETRY_PENDING', 'DELAYED'] } },
          data: { status: 'FAILED', nextRetryAt: null, errorMsg: 'รายการเดิมไม่มีหลักฐานสิทธิ์ผู้รับและรหัสส่งซ้ำ' },
        });
        failed++;
        continue;
      }
      const cancelAware = notification.subject === 'CONTRACT_DOCUMENTS_READY' || !!notification.retryFlexJson;
      // Re-check compliance for DELAYED items (was blocked due to time window).
      // If still outside hours, re-schedule; if now blocked for a different
      // reason (e.g. consent revoked), mark BLOCKED and stop retrying.
      if (notification.status === 'DELAYED' && notification.category) {
        const result = await this.compliance.canSend({
          channel: notification.channel,
          customerId: notification.customerId ?? undefined,
          contractId: notification.relatedId ?? undefined,
          category: notification.category as NotificationCategory,
        });
        if (!result.allowed) {
          if (result.reason === 'OUTSIDE_HOURS') {
            await this.updateRetryLog(
              notification.id,
              {
                nextRetryAt: result.retryAfter ?? new Date(Date.now() + 60 * 60 * 1000),
              },
              cancelAware,
            );
          } else {
            await this.updateRetryLog(
              notification.id,
              {
                status: 'BLOCKED',
                blockReason: result.reason ?? null,
                errorMsg: `Compliance block on retry: ${result.reason}`,
              },
              cancelAware,
            );
          }
          continue;
        }
      }

      try {
        if (cancelAware) {
          // Atomic five-minute lease: cancellation or another worker wins by
          // changing status/updatedAt. Expired leases re-enter this same queue.
          const claimed = await this.prisma.notificationLog.updateMany({
            where: {
              id: notification.id,
              deletedAt: null,
              updatedAt: notification.updatedAt,
              status: { in: ['RETRY_PENDING', 'DELAYED'] },
              nextRetryAt: { lte: now },
            },
            data: { nextRetryAt: new Date(Date.now() + 5 * 60 * 1000) },
          });
          if (!claimed.count) continue;
        }
        if (notification.channel === 'LINE') {
          // Use the original channelKey persisted on the log so retries hit
          // the same OA the message was meant for. Falls back to line-finance
          // for legacy logs created before channel_key was added.
          const channelKey = (notification.channelKey as LineChannelKey) ?? 'line-finance';
          if (notification.retryFlexJson) {
            await this.transport.sendLineFlexMessage(notification.recipient, notification.retryFlexJson as unknown as FlexMessagePayload, channelKey);
          } else {
            await this.transport.sendLine(notification.recipient, notification.message, channelKey);
          }
        } else if (notification.channel === 'SMS') {
          await this.transport.sendSms(notification.recipient, notification.message);
        }
        // Mark as sent
        await this.updateRetryLog(
          notification.id,
          { status: 'SENT', sentAt: now, errorMsg: null },
          cancelAware,
        );
        succeeded++;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        this.logger.warn(
          `Retry failed for notification ${notification.id} (attempt ${notification.retryCount}): ${errorMsg}`,
        );

        await this.updateRetryLog(notification.id, { errorMsg }, cancelAware);

        // Schedule next retry or mark as permanently failed
        await this.markForRetry(notification.id, notification.retryCount, cancelAware);
        failed++;
      }
    }

    if (pendingRetries.length > 0) {
      this.logger.log(
        `Retry queue processed: ${succeeded} succeeded, ${failed} failed out of ${pendingRetries.length}`,
      );
    }

    return { retried: pendingRetries.length, succeeded, failed };
  }
}
