import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { ShopAccountRevokeReason } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { VerificationService } from '../chatbot-finance/services/verification.service';
import { logCustomerAudit } from './shop-account-audit';
import {
  SHOP_ACCOUNT_LAST_SEEN_THROTTLE_MS,
  SHOP_ACCOUNT_PENDING_TTL_MS,
  SHOP_ACCOUNT_REMEMBER_TTL_MS,
  SHOP_ACCOUNT_SESSION_TTL_MS,
  hashSessionToken,
  newSessionToken,
  revokeShopAccountSessions,
  sessionPhoneHash,
  type ShopAccountPrincipal,
  type ShopAccountRequestMeta,
} from './shop-account-session.util';

export const SHOP_OTP_REQUEST_AGAIN_MESSAGE = 'กรุณาขอ OTP ใหม่';
/** แถว PENDING ที่หมดอายุเกินเท่านี้ถูกลบจริง (one-time token — schema `ShopAccountSession`) */
export const SHOP_PENDING_RETENTION_MS = 24 * 60 * 60 * 1000;

/**
 * CRM ก้อน 3 — session ของลูกค้าหน้าร้าน (สเปก 2026-11-30 ส่วนที่ 1):
 * - `otp/request` ใช้แถว PENDING ของ cookie ถ้ายังใช้ได้ (ต่ออายุ 10 นาที) ไม่งั้นสร้างใหม่ด้วย token ใหม่ · cookie เดิมเป็น ACTIVE = ยกเลิกแถวนั้นก่อน (review m4)
 * - `otp/verify` ผ่าน = ปิดแถว PENDING (`deletedAt`) + ลบแถว OTP + สร้างแถว ACTIVE ด้วย token ใหม่ ในธุรกรรมเดียว (token ชั่วคราวใช้ซ้ำไม่ได้)
 * - ทุกคำขอ (`resolveActive`): ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ · ยังไม่หมดอายุ · ลูกค้ายังอยู่ · hash ของ**เบอร์ข้อความปัจจุบัน**ของลูกค้า =
 *   phoneHash ของ session (แก้เบอร์ทางใดก็ตาม ทุก session ของเบอร์เดิมหลุดเอง — ไม่ต้องตามใส่โค้ดทุกทางที่แก้เบอร์)
 */
@Injectable()
export class ShopAccountSessionService {
  private readonly logger = new Logger(ShopAccountSessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: VerificationService,
    private readonly audit: AuditService,
  ) {}

  async ensurePendingSession(
    rawToken: string | null,
    meta: ShopAccountRequestMeta,
    now: Date = new Date(),
  ): Promise<{ id: string; token: string }> {
    const expiresAt = new Date(now.getTime() + SHOP_ACCOUNT_PENDING_TTL_MS);
    if (rawToken) {
      const row = await this.findPendingSession(rawToken, now);
      if (row) {
        // compare-and-set: verify อาจกินแถวนี้ไปแล้วระหว่าง find กับ update — ไม่ใช่ 1 แถว = ตกไปสร้างใหม่ (ไม่ส่ง SMS ให้ session ที่ยืนยันไม่ได้)
        const extended = await this.prisma.shopAccountSession.updateMany({
          where: { id: row.id, status: 'PENDING', deletedAt: null },
          data: { expiresAt },
        });
        if (extended.count === 1) return { id: row.id, token: rawToken };
      }
      await this.revokeReplacedActive(rawToken, now);
    }
    const token = newSessionToken();
    const row = await this.prisma.shopAccountSession.create({
      data: {
        tokenHash: hashSessionToken(token),
        status: 'PENDING',
        expiresAt,
        ipHash: meta.ipHash,
        userAgent: meta.userAgent,
      },
      select: { id: true },
    });
    return { id: row.id, token };
  }

  /**
   * review m4 — `otp/request` ทับ cookie ด้วย token PENDING ใหม่ ⇒ แถว ACTIVE ของ cookie เดิมบนเครื่องนี้ไม่มีใครถือ token แล้ว แต่ยังใช้ได้ถึง 30 วัน
   * (ถึงได้ด้วย "ออกทุกเครื่อง" เท่านั้น) · ทางที่เล็กที่สุด: ยกเลิกแถวนั้น (`LOGOUT`) + audit `SHOP_ACCOUNT_LOGOUT` `{ via: 'REVERIFY' }` ·
   * ไม่เลือกทาง "เก็บ cookie ACTIVE ไว้จนยืนยันใหม่สำเร็จ" เพราะต้องมี cookie ตัวที่สอง · ผลข้างเคียงที่ยอมรับ: ขอรหัสแล้วไม่กรอก = เครื่องนี้ออกจากระบบ
   * (หน้าร้านแสดงฟอร์มขอรหัสเฉพาะเมื่อ `GET session` ได้ 401 อยู่แล้ว) · แถว ACTIVE ของเครื่องอื่น (cookie คนละตัว) ไม่แตะ
   */
  private async revokeReplacedActive(rawToken: string, now: Date): Promise<void> {
    const active = await this.prisma.shopAccountSession.findFirst({
      where: {
        tokenHash: hashSessionToken(rawToken),
        status: 'ACTIVE',
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: now },
      },
      select: { id: true, customerId: true },
    });
    if (!active?.customerId) return;
    const count = await revokeShopAccountSessions(
      this.prisma,
      { id: active.id },
      'LOGOUT',
      null,
      now,
    );
    if (count > 0) {
      await logCustomerAudit(this.prisma, this.audit, {
        action: 'SHOP_ACCOUNT_LOGOUT',
        entity: 'shop_account_session',
        entityId: active.id,
        customerId: active.customerId,
        extra: { via: 'REVERIFY' },
      });
    }
  }

  findPendingSession(rawToken: string, now: Date = new Date()): Promise<{ id: string } | null> {
    return this.prisma.shopAccountSession.findFirst({
      where: {
        tokenHash: hashSessionToken(rawToken),
        status: 'PENDING',
        deletedAt: null,
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
  }

  async verify(
    rawToken: string | null,
    otp: string,
    remember: boolean,
    meta: ShopAccountRequestMeta,
  ): Promise<{ token: string; principal: ShopAccountPrincipal }> {
    const pending = rawToken ? await this.findPendingSession(rawToken) : null;
    if (!pending) throw new BadRequestException(SHOP_OTP_REQUEST_AGAIN_MESSAGE);

    const verified = await this.verification.verifyShopOtp({ pendingSessionId: pending.id, otp });
    const phoneHash = sessionPhoneHash(verified.customerPhone);
    if (!phoneHash) throw new BadRequestException(SHOP_OTP_REQUEST_AGAIN_MESSAGE);

    const token = newSessionToken();
    const verifiedAt = new Date();
    const expiresAt = new Date(
      verifiedAt.getTime() +
        (remember ? SHOP_ACCOUNT_REMEMBER_TTL_MS : SHOP_ACCOUNT_SESSION_TTL_MS),
    );
    const session = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.shopAccountSession.updateMany({
        where: { id: pending.id, status: 'PENDING', deletedAt: null },
        data: { deletedAt: verifiedAt },
      });
      if (consumed.count !== 1) throw new BadRequestException(SHOP_OTP_REQUEST_AGAIN_MESSAGE);
      await tx.chatbotOtpRequest.deleteMany({ where: { id: verified.otpRowId } });
      return tx.shopAccountSession.create({
        data: {
          tokenHash: hashSessionToken(token),
          status: 'ACTIVE',
          customerId: verified.customerId,
          phoneHash,
          remember,
          expiresAt,
          verifiedAt,
          lastSeenAt: verifiedAt,
          ipHash: meta.ipHash,
          userAgent: meta.userAgent,
        },
        select: { id: true },
      });
    });

    await logCustomerAudit(this.prisma, this.audit, {
      action: 'SHOP_ACCOUNT_VERIFIED',
      entity: 'shop_account_session',
      entityId: session.id,
      customerId: verified.customerId,
      extra: { remember },
    });
    return {
      token,
      principal: {
        sessionId: session.id,
        customerId: verified.customerId,
        customerName: verified.customerName,
        expiresAt,
        remember,
      },
    };
  }

  async resolveActive(
    rawToken: string | null,
    now: Date = new Date(),
  ): Promise<ShopAccountPrincipal | null> {
    if (!rawToken) return null;
    const session = await this.prisma.shopAccountSession.findFirst({
      where: {
        tokenHash: hashSessionToken(rawToken),
        status: 'ACTIVE',
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: now },
      },
      select: {
        id: true,
        customerId: true,
        phoneHash: true,
        remember: true,
        expiresAt: true,
        lastSeenAt: true,
      },
    });
    if (!session?.customerId || !session.phoneHash) return null;

    // review m3 / M3 — ไม่ใช่แค่ "ไม่ผ่าน" แต่ยกเลิกถาวร: เปลี่ยนเบอร์กลับ / กู้ลูกค้าจากถังขยะ ต้องไม่ทำให้ session เดิมฟื้น ·
    // และตัวนับ "เครื่องที่ใช้อยู่" ของพนักงาน (Task 10) เชื่อ `revokedAt: null` ได้
    const customer = await this.prisma.customer.findUnique({
      where: { id: session.customerId },
      select: { name: true, phone: true, deletedAt: true },
    });
    const revokeReason: ShopAccountRevokeReason | null =
      !customer || customer.deletedAt
        ? 'CUSTOMER_DELETED'
        : sessionPhoneHash(customer.phone) !== session.phoneHash
          ? 'PHONE_CHANGED'
          : null;
    // `!customer` ซ้ำกับเงื่อนไขของ revokeReason โดยตั้งใจ — ให้ TS รู้ว่า customer ไม่ว่างหลังบล็อกนี้
    if (!customer || revokeReason) {
      const reason = revokeReason ?? 'CUSTOMER_DELETED';
      const count = await revokeShopAccountSessions(
        this.prisma,
        { id: session.id },
        reason,
        null,
        now,
      );
      if (count > 0) {
        // updateMany คำสั่งเดียว (commit แล้ว) → audit หลัง commit · คำขอพร้อมกันได้ count 0 = ไม่เขียนซ้ำ
        await logCustomerAudit(this.prisma, this.audit, {
          action: 'SHOP_ACCOUNT_SESSION_REVOKED',
          entity: 'shop_account_session',
          entityId: session.id,
          customerId: session.customerId,
          actor: 'SYSTEM',
          extra: { reason },
        });
      }
      return null;
    }

    const staleBefore = new Date(now.getTime() - SHOP_ACCOUNT_LAST_SEEN_THROTTLE_MS);
    if (!session.lastSeenAt || session.lastSeenAt <= staleBefore) {
      await this.prisma.shopAccountSession.updateMany({
        where: {
          id: session.id,
          OR: [{ lastSeenAt: null }, { lastSeenAt: { lte: staleBefore } }],
        },
        data: { lastSeenAt: now },
      });
    }
    return {
      sessionId: session.id,
      customerId: session.customerId,
      customerName: customer.name,
      expiresAt: session.expiresAt,
      remember: session.remember,
    };
  }

  async logout(principal: ShopAccountPrincipal): Promise<void> {
    const count = await revokeShopAccountSessions(
      this.prisma,
      { id: principal.sessionId },
      'LOGOUT',
      null,
    );
    if (count > 0) {
      await logCustomerAudit(this.prisma, this.audit, {
        action: 'SHOP_ACCOUNT_LOGOUT',
        entity: 'shop_account_session',
        entityId: principal.sessionId,
        customerId: principal.customerId,
      });
    }
  }

  async logoutAll(principal: ShopAccountPrincipal): Promise<number> {
    const count = await revokeShopAccountSessions(
      this.prisma,
      { customerId: principal.customerId },
      'LOGOUT_ALL',
      null,
    );
    await logCustomerAudit(this.prisma, this.audit, {
      action: 'SHOP_ACCOUNT_LOGOUT_ALL',
      entity: 'customer',
      entityId: principal.customerId,
      customerId: principal.customerId,
      extra: { revokedCount: count },
    });
    return count;
  }

  /** แถว PENDING ที่หมดอายุเกิน 1 วัน (token ใช้ครั้งเดียว) ลบจริง · แถว ACTIVE เก็บเป็นประวัติ · แถว OTP `shop:*` ล้างโดย cron ของ VerificationService */
  @Cron(CronExpression.EVERY_HOUR)
  async cleanupExpiredPending(now: Date = new Date()): Promise<number> {
    try {
      const { count } = await this.prisma.shopAccountSession.deleteMany({
        where: {
          status: 'PENDING',
          expiresAt: { lt: new Date(now.getTime() - SHOP_PENDING_RETENTION_MS) },
        },
      });
      if (count > 0)
        this.logger.debug(`[shop-account] cleaned ${count} expired pending session(s)`);
      return count;
    } catch (error) {
      this.logger.error(
        `[shop-account] pending cleanup failed: ${error instanceof Error ? error.message : error}`,
      );
      Sentry.captureException(error, {
        tags: { kind: 'cron-job', cron: 'shop-account-pending-cleanup' },
      });
      return 0;
    }
  }
}
