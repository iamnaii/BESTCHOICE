import { staffDisplayName } from '@installment/shared';
import { Injectable, Logger, Optional } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../prisma/prisma.service';
import { StaffNotifyService } from '../staff-notify/staff-notify.service';
import {
  computeDeviceFingerprint,
  computeIpPrefix,
  humanReadableDeviceLabel,
} from '../../utils/device-fingerprint.util';

export type LoginFailureKind =
  | 'wrong_password'
  | 'user_not_found'
  | 'account_locked'
  | 'account_disabled'
  | 'other';

export interface LoginAuditInput {
  userId?: string | null;
  emailTried: string;
  success: boolean;
  failureKind?: LoginFailureKind;
  ipAddress?: string;
  userAgent?: string;
  acceptLanguage?: string;
}

/**
 * Fire-and-forget audit writer for auth attempts. Must never block the login
 * path, must never throw. If the table is gone or the DB is wedged, we still
 * want the user to be able to sign in (or not) on the path they're on.
 *
 * **D1.4.3.6 (2026-05-17):** the LoginAuditLog write is gated on
 * SystemConfig key `login_log_enabled` (default `'true'`). When `'false'`,
 * the audit-row INSERT is skipped — known-device tracking + new-device
 * LINE alerts still run because those drive security alerts independent
 * of audit retention. Failed-login attempt counting on `User` and account
 * lockout (v3 hardening) live in `AuthService` and are **unaffected** by
 * this toggle.
 */
@Injectable()
export class LoginAuditService {
  private readonly logger = new Logger(LoginAuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly staffNotify?: StaffNotifyService,
  ) {}

  /**
   * D1.4.3.6 — read SystemConfig toggle `login_log_enabled`. Default
   * `true`. On DB read failure, fall through to enabled (fail-safe — we
   * don't want a transient DB hiccup to silently turn off the security
   * audit trail).
   */
  private async isLoginLogEnabled(): Promise<boolean> {
    try {
      const row = await this.prisma.systemConfig.findFirst({
        where: { key: 'login_log_enabled', deletedAt: null },
        select: { value: true },
      });
      if (row?.value) {
        const v = row.value.trim().toLowerCase();
        if (v === 'false' || v === '0') return false;
      }
    } catch {
      // Fall through — default-on protects the audit trail.
    }
    return true;
  }

  async record(entry: LoginAuditInput): Promise<void> {
    try {
      const ipPrefix = computeIpPrefix(entry.ipAddress);
      const fingerprint = computeDeviceFingerprint({
        userAgent: entry.userAgent,
        ipPrefix,
        acceptLanguage: entry.acceptLanguage,
      });

      let isNewDevice = false;

      // Only upsert known device on successful logins
      if (entry.success && entry.userId) {
        const existing = await this.prisma.knownDevice.findUnique({
          where: { userId_fingerprint: { userId: entry.userId, fingerprint } },
          select: { id: true },
        });

        isNewDevice = !existing;

        await this.prisma.knownDevice.upsert({
          where: { userId_fingerprint: { userId: entry.userId, fingerprint } },
          create: {
            userId: entry.userId,
            fingerprint,
            deviceLabel: humanReadableDeviceLabel(entry.userAgent),
            ipAddress: entry.ipAddress ?? null,
            loginCount: 1,
          },
          update: {
            loginCount: { increment: 1 },
            ipAddress: entry.ipAddress ?? null,
            lastSeenAt: new Date(),
          },
        });

        if (isNewDevice) {
          void this.notifyNewDeviceLogin({
            userId: entry.userId,
            ipPrefix,
            userAgent: entry.userAgent,
          });
        }
      }

      // D1.4.3.6 — skip the audit-row INSERT when login_log disabled. Known-
      // device tracking + new-device LINE alerts above already ran since
      // they drive security notifications independent of audit retention.
      // Failed-attempt counting + account-lockout in AuthService are
      // unaffected by this toggle.
      if (!(await this.isLoginLogEnabled())) {
        return;
      }

      await this.prisma.loginAuditLog.create({
        data: {
          userId: entry.userId ?? null,
          emailTried: entry.emailTried.slice(0, 320),
          success: entry.success,
          failureKind: entry.failureKind ?? null,
          ipAddress: entry.ipAddress ?? null,
          userAgent: entry.userAgent ? entry.userAgent.slice(0, 500) : null,
          deviceFingerprint: fingerprint,
          isNewDevice,
        },
      });
    } catch (err) {
      this.logger.error(
        `Failed to persist login audit: ${err instanceof Error ? err.message : err}`,
      );
      Sentry.captureException(err, { tags: { module: 'auth', action: 'login_audit' } });
    }
  }

  /**
   * Fire-and-forget LINE alert for new device logins.
   * All errors are caught — audit failure must never block the login path.
   */
  private async notifyNewDeviceLogin(params: {
    userId: string;
    ipPrefix: string;
    userAgent?: string;
  }): Promise<void> {
    try {
      if (!this.staffNotify) {
        this.logger.warn('StaffNotifyService unavailable — skipping new-device LINE alert');
        return;
      }
      const user = await this.prisma.user.findUnique({
        where: { id: params.userId },
        select: { email: true, name: true, nickname: true, role: true },
      });
      if (!user) return;
      const now = new Date();
      const bangkokTime = new Intl.DateTimeFormat('th-TH', {
        timeZone: 'Asia/Bangkok',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(now);
      const deviceLabel = humanReadableDeviceLabel(params.userAgent);
      // ก้อน 7 A16 — ผ่านท่อกลาง (เหตุการณ์ auth.new_device_login ถึง OWNER · ไม่ตัดซ้ำ)
      await this.staffNotify.notify('auth.new_device_login', {
        title: 'พบการเข้าสู่ระบบจากอุปกรณ์ใหม่',
        lines: [
          `ผู้ใช้: ${staffDisplayName(user)} (${user.email})`,
          `บทบาท: ${user.role}`,
          `อุปกรณ์: ${deviceLabel}`,
          `IP prefix: ${params.ipPrefix}`,
          `เวลา: ${bangkokTime} (เวลาไทย)`,
          'หากไม่ใช่คุณ กรุณาติดต่อผู้ดูแลระบบทันที',
        ],
      });
    } catch (err) {
      this.logger.error(
        `Failed to send new-device LINE alert: ${err instanceof Error ? err.message : err}`,
      );
    }
  }
}
