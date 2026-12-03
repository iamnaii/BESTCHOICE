import { staffDisplayName } from '@installment/shared';
import { accessCompanies } from '../employee-access/access-context';
import { AccessSnapshotService } from '../employee-access/access-snapshot.service';
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { EmailService } from '../email/email.service';
import { LoginAuditService, LoginFailureKind } from './login-audit.service';
import { AuditService } from '../audit/audit.service';
import { InviteService } from '../invite/invite.service';

// Account lockout configuration. Tunable via env if needed later.
const LOCKOUT_THRESHOLD = 5; // failures before lock
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

// Password reset per-email rate limit (T7-C2).
// Prevents an attacker from spamming 1000s of reset emails to a target inbox
// and also reduces email-enumeration signal via bounce timing.
// Kept lightweight (in-memory Map) because:
//   - throttler is per-IP, not per-email
//   - DB-backed counter = extra write on a public endpoint
// Process-local is acceptable: attacker would still hit the per-IP throttle
// on the controller, and bypassing both would need many IPs AND many replicas.
const PASSWORD_RESET_MAX_PER_WINDOW = 3;
const PASSWORD_RESET_WINDOW_MS = 60 * 60 * 1000; // 1 hour

export interface AuthMeta {
  ipAddress?: string;
  userAgent?: string;
  acceptLanguage?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  /**
   * Per-email password reset request timestamps (T7-C2).
   * Map<lowercased email, number[] of request timestamps in ms>.
   * Cleaned up lazily inside `isPasswordResetRateLimited`.
   */
  private readonly passwordResetAttempts = new Map<string, number[]>();

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private emailService: EmailService,
    private loginAudit: LoginAuditService,
    private audit: AuditService,
    private inviteService: InviteService,
    private accessSnapshots: AccessSnapshotService,
  ) {}

  /**
   * T7-C2: Returns true if this email has exceeded the allowed number of
   * password reset requests within the rolling window.
   *
   * Side-effect: records the new timestamp when under the limit. This means
   * a single call both checks and increments — callers should invoke it
   * exactly once per forgotPassword request.
   *
   * Intentionally silent (no exception). Caller returns the generic
   * "if this email exists…" message to preserve enumeration resistance —
   * an attacker must not be able to distinguish "rate-limited" from
   * "email not on file" via response shape or status code.
   */
  private isPasswordResetRateLimited(email: string): boolean {
    const key = email.toLowerCase();
    const now = Date.now();
    const cutoff = now - PASSWORD_RESET_WINDOW_MS;
    const existing = this.passwordResetAttempts.get(key) ?? [];
    const recent = existing.filter((t) => t > cutoff);

    if (recent.length >= PASSWORD_RESET_MAX_PER_WINDOW) {
      // Keep the trimmed list so stale entries don't grow unbounded.
      this.passwordResetAttempts.set(key, recent);
      return true;
    }

    recent.push(now);
    this.passwordResetAttempts.set(key, recent);
    return false;
  }

  private async auditLogin(
    emailTried: string,
    success: boolean,
    meta: AuthMeta | undefined,
    userId?: string | null,
    failureKind?: LoginFailureKind,
  ): Promise<void> {
    void this.loginAudit.record({
      emailTried,
      success,
      userId,
      failureKind,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      acceptLanguage: meta?.acceptLanguage,
    });
  }

  /**
   * Hash a raw refresh token using SHA-256 for secure DB storage.
   * SHA-256 is appropriate here because refresh tokens are high-entropy
   * random strings (64 bytes), so brute-force is infeasible.
   */
  private hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  async login(loginDto: LoginDto, meta?: AuthMeta): Promise<{
    state: 'AUTHENTICATED';
    accessToken: string;
    refreshToken: string;
    user: object;
  }> {
    const user = await this.prisma.user.findUnique({
      where: { email: loginDto.email },
      include: { branch: true },
    });

    if (!user) {
      await this.auditLogin(loginDto.email, false, meta, null, 'user_not_found');
      throw new UnauthorizedException('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    }
    if (user.deletedAt || !user.isActive) {
      await this.auditLogin(loginDto.email, false, meta, user.id, 'account_disabled');
      throw new UnauthorizedException('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    }

    // Reject if currently locked. Use a generic message so attackers can't
    // distinguish "wrong password" from "locked" — both surface the same error.
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      this.logger.warn(`Login attempt on locked account ${user.id}`);
      await this.auditLogin(loginDto.email, false, meta, user.id, 'account_locked');
      throw new UnauthorizedException(
        'บัญชีถูกล็อคชั่วคราว กรุณาลองใหม่ในอีกสักครู่',
      );
    }

    const isPasswordValid = await bcrypt.compare(loginDto.password, user.password);
    if (!isPasswordValid) {
      // Atomic increment to avoid the read-modify-write race where two
      // concurrent wrong-password requests both observe the same
      // failedLoginAttempts and write the same value, allowing a few
      // attempts to slip past the lockout threshold. (Audit finding P1.)
      const updated = await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
        select: { failedLoginAttempts: true },
      });
      if (updated.failedLoginAttempts >= LOCKOUT_THRESHOLD) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { lockedUntil: new Date(Date.now() + LOCKOUT_DURATION_MS) },
        });
        this.logger.warn(
          `Account ${user.id} locked after ${updated.failedLoginAttempts} failed attempts`,
        );
      }
      await this.auditLogin(loginDto.email, false, meta, user.id, 'wrong_password');
      throw new UnauthorizedException('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    }

    // Successful credential check → reset counters + stamp lastLoginAt.
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    // 2FA was removed (owner decision — feature unused). Login issues a full
    // session immediately after the password check above.
    // Fully authenticated
    await this.auditLogin(loginDto.email, true, meta, user.id);

    // สิทธิ์บริษัทที่ส่งออกจาก login ต้องเป็นค่าที่ resolve แล้ว ไม่ใช่ค่าดิบจากแถว User —
    // เว็บอ่าน accessibleCompanies จาก response body ของ login/me ไปเก็บใน AuthContext
    // ถ้าปล่อยค่าว่างออกไป หน้าจอต้องพึ่ง fallback ฝั่งเว็บอย่างเดียว (จุดเดียวพัง = ล็อกทั้งระบบ)
    const snapshot = await this.accessSnapshots.forUser(user.id);
    const companyAccess = accessCompanies(snapshot, user.role, user.accessibleCompanies, user.primaryCompany);

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      branchId: user.branchId,
      // Audience claim: distinguishes admin-app JWTs from shop/customer JWTs (C3).
      // JwtAudienceGuard enforces this at endpoint level via @RequireAudience('admin').
      aud: 'admin',
      scope: 'admin:full',
      // SP7.1 — dual-entity authorization
      ...companyAccess,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('JWT_SECRET')!,
      expiresIn: this.configService.get<string>('JWT_EXPIRATION', '15m') as JwtSignOptions['expiresIn'],
    });

    const refreshToken = await this.createRefreshToken(user.id);

    return {
      state: 'AUTHENTICATED',
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        // ชื่อเล่น — หน้าเว็บจัดชื่อบนจอด้วย staffDisplayName (2 ธ.ค. 2569) · ไม่อยู่ใน token
        nickname: user.nickname ?? null,
        role: user.role,
        branchId: user.branchId,
        branchName: user.branch?.name || null,
        ...companyAccess,
        // InternalControlActionBar — per-user reverse override (CUSTOM mode).
        // Without this, a freshly-logged-in user keeps canReverseOverride
        // undefined until the next /auth/me, hiding the reverse button.
        access: snapshot,
        canReverseOverride: snapshot.managed ? null : user.canReverseOverride ?? null,
        defaultCashAccountCode: user.defaultCashAccountCode ?? null,
        yeastarExtension: user.yeastarExtension ?? null,
      },
    };
  }

  /** ช่วงผ่อนผันให้ refresh token ที่เพิ่งถูกหมุนถูกใช้ซ้ำได้ (หลายแท็บ refresh พร้อมกัน) */
  private static readonly REFRESH_REUSE_GRACE_MS = 10_000;

  async refreshToken(token: string) {
    const tokenHash = this.hashToken(token);

    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token: tokenHash },
    });

    // Token not found in DB — could be a legacy JWT token, try fallback
    if (!storedToken) {
      return this.refreshTokenJwt(token);
    }

    // Replay attack detection: token was already revoked
    if (storedToken.isRevoked) {
      // refresh token อยู่ใน httpOnly cookie ที่ทุกแท็บใช้ร่วมกัน — เปิดหลายแท็บแล้ว access token
      // หมดอายุพร้อมกัน ⇒ หลาย request ยิง /auth/refresh ด้วย token เดิมภายในเสี้ยววินาที
      // แท็บแรกหมุน token สำเร็จ แท็บถัดมาเจอ token ที่เพิ่งถูก revoke ⇒ เดิมถูกนับเป็น replay
      // แล้ว revoke ทั้งครอบครัว = ผู้ใช้ถูกบังคับออกจากระบบวันละ 10-40 ครั้ง (prod 2026-08-23)
      // ภายในช่วงผ่อนผันสั้น ๆ ถือเป็น concurrent refresh: ออก token ใหม่ให้ ไม่ revoke ครอบครัว
      const revokedAgoMs = storedToken.revokedAt
        ? Date.now() - storedToken.revokedAt.getTime()
        : Number.POSITIVE_INFINITY;
      if (revokedAgoMs > AuthService.REFRESH_REUSE_GRACE_MS) {
        this.logger.warn(
          `Replay attack detected for user ${storedToken.userId} — revoking all tokens`,
        );
        // Revoke ALL tokens for this user (token family invalidation)
        await this.revokeAllUserTokens(storedToken.userId);
        throw new UnauthorizedException('ตรวจพบการใช้งาน token ซ้ำ กรุณาเข้าสู่ระบบใหม่');
      }
      this.logger.debug(
        `Concurrent refresh for user ${storedToken.userId} (${revokedAgoMs}ms after rotation) — issuing new pair`,
      );
    }

    // Token expired
    if (storedToken.expiresAt < new Date()) {
      // Mark as revoked for audit trail
      await this.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { isRevoked: true, revokedAt: new Date() },
      });
      throw new UnauthorizedException('โทเค็นหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: storedToken.userId },
    });

    if (!user || user.deletedAt || !user.isActive) {
      throw new UnauthorizedException('ผู้ใช้งานไม่ถูกต้อง');
    }

    const snapshot = await this.accessSnapshots.forUser(user.id);
    const companyAccess = accessCompanies(snapshot, user.role, user.accessibleCompanies, user.primaryCompany);

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      branchId: user.branchId,
      aud: 'admin',
      scope: 'admin:full',
      // SP7.1 — dual-entity authorization (ค่าที่ resolve แล้ว ดูเหตุผลที่ login)
      ...companyAccess,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: this.configService.get<string>('JWT_SECRET')!,
      expiresIn: this.configService.get<string>('JWT_EXPIRATION', '15m') as JwtSignOptions['expiresIn'],
    });

    // Rotation: revoke old + create new ATOMICALLY in a transaction
    // Prevents user lockout if crash occurs between revoke and create
    const newRawToken = crypto.randomBytes(64).toString('hex');
    const newTokenHash = this.hashToken(newRawToken);
    const expiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRATION', '7d');
    const expiresAt = new Date();
    const days = parseInt(expiresIn) || 7;
    expiresAt.setDate(expiresAt.getDate() + days);

    await this.prisma.$transaction([
      this.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { isRevoked: true, revokedAt: new Date() },
      }),
      this.prisma.refreshToken.create({
        data: { token: newTokenHash, userId: user.id, expiresAt },
      }),
    ]);

    return { accessToken, refreshToken: newRawToken, user: { id: user.id, email: user.email, name: user.name, nickname: user.nickname ?? null, role: user.role, branchId: user.branchId, ...companyAccess, access: snapshot } };
  }

  async logout(refreshToken: string, userId: string) {
    // Revoke ALL refresh tokens for this user to ensure complete session termination
    await this.revokeAllUserTokens(userId);

    this.logger.log(`All refresh tokens revoked for user ${userId} on logout`);
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        nickname: true,
        role: true,
        branchId: true,
        deletedAt: true,
        preferences: true,
        accessibleCompanies: true,
        primaryCompany: true,
        defaultCashAccountCode: true,
        yeastarExtension: true,
        // InternalControlActionBar — per-user reverse-permission override.
        // Null = use role-based default. Consumed by the shared bar to gate
        // the "↺ ยกเลิก/กลับรายการ" button.
        canReverseOverride: true,
        branch: { select: { id: true, name: true } },
      },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('ไม่พบผู้ใช้งาน');
    }

    // /auth/me คือแหล่งที่ AuthContext ใช้เติมสิทธิ์ตอนรีเฟรชหน้า — ต้องคืนค่าที่ resolve แล้ว
    // ให้ตรงกับ login ไม่งั้นผู้ใช้เดิมจะได้ค่าต่างกันแล้วแต่ว่าเพิ่งล็อกอินหรือรีเฟรชหน้า
    const snapshot = await this.accessSnapshots.forUser(userId);
    return { ...user, ...accessCompanies(snapshot, user.role, user.accessibleCompanies, user.primaryCompany), canReverseOverride: snapshot.managed ? null : user.canReverseOverride, access: snapshot };
  }

  /**
   * Merge incoming preference patch into User.preferences (Json field).
   * Used by the frontend (Collections view toggle, etc.) to persist
   * per-user UI choices. Existing keys are preserved; only the keys
   * present in `prefs` are overwritten.
   */
  async updatePreferences(userId: string, prefs: Record<string, unknown>) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('ไม่พบผู้ใช้');
    const current = (user.preferences as Record<string, unknown> | null) ?? {};
    const merged = { ...current, ...prefs };
    return this.prisma.user.update({
      where: { id: userId },
      data: { preferences: merged as Prisma.InputJsonValue },
      select: { id: true, preferences: true },
    });
  }

  /**
   * Request a password reset token.
   * Always returns success to prevent email enumeration.
   */
  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    // Always return success to prevent email enumeration attacks
    const successMessage = 'หากอีเมลนี้มีอยู่ในระบบ คุณจะได้รับลิงก์รีเซ็ตรหัสผ่าน';

    // T7-C2: Per-email rate limit (max 3 / hour). Silently suppress email send
    // when exceeded — still return the generic success message so an attacker
    // can't distinguish "rate-limited" from "no such account" via response.
    if (this.isPasswordResetRateLimited(dto.email)) {
      this.logger.warn(
        `Password reset rate limit hit for email (hashed): ${this.hashToken(dto.email.toLowerCase()).slice(0, 12)}`,
      );
      return { message: successMessage };
    }

    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, name: true, nickname: true, email: true, isActive: true, deletedAt: true },
    });

    if (!user || user.deletedAt || !user.isActive) {
      // ไม่มีบัญชี แต่ "อาจ" มีคำเชิญค้างอยู่ — เชิญแล้วยังไม่ลงทะเบียน = ยังไม่มีแถว User
      // ให้รีเซ็ต ⇒ ส่งอีเมลเชิญใบใหม่แทน (ดู resendPendingInviteIfAny)
      //
      // เงื่อนไขแคบกว่า if ข้างนอกโดยตั้งใจ: กรณี "มีแถว User ที่ยังไม่ถูกลบ แต่ปิดใช้งานอยู่"
      // ต้องไม่เข้าเส้นนี้ เพราะ `InviteService.resend` **ฆ่าคำเชิญเดิมก่อน** แล้วค่อยเรียก
      // `create` ซึ่งจะโยน ConflictException('อีเมลนี้มีบัญชีอยู่แล้ว') ทันที ⇒ คำเชิญที่ยัง
      // ใช้ได้ถูกทำลายทิ้งโดยไม่มีใบใหม่มาแทน และ error ถูกกลืน = ไม่มีใครรู้
      if (!user || user.deletedAt) {
        await this.resendPendingInviteIfAny(dto.email);
      }
      return { message: successMessage };
    }

    // Invalidate any existing unused reset tokens for this user
    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    // Create a new reset token (valid for 15 minutes)
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 15);

    // Store ONLY the hashed token in DB — raw token is sent via email
    await this.prisma.passwordResetToken.create({
      data: { token: tokenHash, userId: user.id, expiresAt },
    });

    // Send password reset email (falls back to console.log if SMTP not configured)
    // "สวัสดีคุณ ชื่อ นามสกุล (ชื่อเล่น)" — คำตัดสินเจ้าของ 3 ธ.ค. 2569
    await this.emailService.sendPasswordResetEmail(user.email, rawToken, staffDisplayName(user));

    this.logger.log(`Password reset token generated for user ${user.id}`);

    return { message: successMessage };
  }

  /**
   * "ลืมรหัสผ่าน" ของอีเมลที่ถูกเชิญแต่ยังไม่ลงทะเบียน → ส่งอีเมลเชิญใบใหม่แทน.
   *
   * เชิญพนักงาน = สร้างแค่ `InviteToken` ยังไม่มีแถว `User` (User เกิดตอน
   * `/invite/register`) ⇒ forgotPassword เดิม return เงียบ ๆ เพราะไม่มีบัญชีให้รีเซ็ต
   * ผู้ใช้จึงเห็นข้อความ "ถ้ามีอีเมลนี้จะได้รับลิงก์" แล้วรอเก้อ (prod 2026-08-24:
   * กด 6 ครั้งใน 3 นาที ไม่มีอะไรถูกส่งเลย).
   *
   * ข้อสัญญาเดิมยังอยู่ครบ: response/status/rate-limit เหมือนเดิมทุกกรณี — คนนอก
   * ยังแยกไม่ได้ว่าอีเมลนั้นมีบัญชี มีคำเชิญ หรือไม่มีอะไรเลย.
   *
   * หมายเหตุ: `resend` ออก token ใหม่และ **ฆ่าลิงก์เดิมทิ้ง** (เก็บแต่ hash จึงส่ง
   * ลิงก์เดิมซ้ำไม่ได้) — ยอมรับได้ เพราะคนที่มากดตรงนี้คือคนที่ใช้ลิงก์เดิมไม่ได้อยู่แล้ว
   * และทุกครั้งที่หมุน token ระบบส่งอีเมลใบใหม่ตามไปเสมอ ⇒ ในกล่องจดหมายมีลิงก์ที่ใช้ได้เสมอ.
   *
   * ข้อจำกัดที่รู้ตัว: endpoint นี้ไม่ต้องล็อกอิน ⇒ ใครที่รู้อีเมลของคนที่ถูกเชิญก็หมุน
   * token ของเขาได้ (จำกัดด้วย rate limit 3 ครั้ง/ชม./อีเมล ที่ตรวจไปแล้วก่อนถึงจุดนี้).
   * ผลเสียจำกัดอยู่แค่ลิงก์เดิมใช้ไม่ได้ + อีเมลใบใหม่ถูกส่งหาเจ้าตัว — ไม่ได้เปิดทางให้ใคร
   * เข้าถึงคำเชิญ เพราะ token ไปที่กล่องจดหมายของผู้ถูกเชิญเท่านั้น.
   *
   * ห้าม throw: 500 ที่นี่จะกลายเป็น enumeration oracle เสียเอง ("อีเมลนี้พังแปลว่ามีคำเชิญ").
   */
  private async resendPendingInviteIfAny(email: string): Promise<void> {
    try {
      const invite = await this.prisma.inviteToken.findFirst({
        where: {
          email,
          usedAt: null,
          expiresAt: { gt: new Date() },
          // T7-C6: คำเชิญที่ผูก OTP ทาง SMS เป็นคำเชิญ "สองช่องทาง" — `InviteService.resend`
          // สร้างใบใหม่โดย **ไม่ส่ง `phone` ต่อ** ⇒ ใบใหม่จะไม่มี `otpHash` และ `register`
          // จะเลิกบังคับ OTP ทันที. ถ้าปล่อยให้เส้นทางที่ไม่ต้องล็อกอินนี้ทำได้ = ใครก็ได้ที่
          // รู้อีเมลสามารถถอดช่องทางที่สองทิ้งได้ ซึ่งเป็นสิ่งเดียวที่ T7-C6 มีไว้กัน
          // (กล่องจดหมายถูกยึด). ปล่อยให้ OWNER กด "ส่งซ้ำ" เองเท่านั้น
          otpHash: null,
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, invitedBy: true },
      });

      if (!invite) return;

      await this.inviteService.resend(invite.id, invite.invitedBy);
      this.logger.log(`Forgot-password hit a pending invite — invite re-sent (${invite.id})`);
    } catch (err) {
      // ไม่ log อีเมลดิบ (PII) — ระบุด้วย hash สั้น ๆ พอให้ตามรอยใน log ได้
      this.logger.error(
        `Failed to resend pending invite on forgot-password (email hash: ${this.hashToken(
          email.toLowerCase(),
        ).slice(0, 12)}): ${err}`,
      );
    }
  }

  /**
   * Reset password using a valid token.
   * The incoming raw token is hashed before DB lookup (DB stores only hashes).
   */
  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const tokenHash = this.hashToken(dto.token);
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { token: tokenHash },
      include: { user: { select: { id: true, isActive: true } } },
    });

    if (!resetToken || resetToken.usedAt || resetToken.expiresAt < new Date()) {
      throw new BadRequestException('ลิงก์รีเซ็ตรหัสผ่านไม่ถูกต้องหรือหมดอายุ');
    }

    if (!resetToken.user || !resetToken.user.isActive) {
      throw new BadRequestException('ผู้ใช้งานไม่ถูกต้อง');
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);

    await this.prisma.$transaction([
      // Update password
      this.prisma.user.update({
        where: { id: resetToken.userId },
        data: { password: hashedPassword },
      }),
      // Mark token as used
      this.prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { usedAt: new Date() },
      }),
      // Revoke all refresh tokens for security
      this.prisma.refreshToken.updateMany({
        where: { userId: resetToken.userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date() },
      }),
    ]);

    this.logger.log(`Password reset completed for user ${resetToken.userId}`);
    return { message: 'รีเซ็ตรหัสผ่านสำเร็จ กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่' };
  }

  /**
   * Revoke all active refresh tokens for a user.
   * Used for: logout, replay attack detection, password reset.
   */
  async revokeAllUserTokens(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date() },
    });
  }

  /**
   * Clean up expired and revoked tokens.
   * Called by the scheduled cron job.
   */
  async cleanupExpiredTokens(): Promise<number> {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const result = await this.prisma.refreshToken.deleteMany({
      where: {
        OR: [
          // Expired tokens
          { expiresAt: { lt: new Date() } },
          // Revoked tokens older than 7 days (keep recent for audit trail)
          {
            isRevoked: true,
            updatedAt: { lt: sevenDaysAgo },
          },
        ],
      },
    });

    return result.count;
  }

  private async createRefreshToken(userId: string): Promise<string> {
    const rawToken = crypto.randomBytes(64).toString('hex');
    const tokenHash = this.hashToken(rawToken);

    const expiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRATION', '7d');
    const expiresAt = new Date();
    const days = parseInt(expiresIn) || 7;
    expiresAt.setDate(expiresAt.getDate() + days);

    await this.prisma.refreshToken.create({
      data: {
        token: tokenHash,
        userId,
        expiresAt,
      },
    });

    // Return the RAW token to the client (only time it's available in plaintext)
    return rawToken;
  }

  /**
   * Fallback: JWT-based refresh token for backward compatibility.
   * This handles tokens issued before the DB-based system was deployed.
   */
  private async refreshTokenJwt(token: string) {
    try {
      const payload = this.jwtService.verify(token, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      });

      if (!user || user.deletedAt || !user.isActive) {
        throw new UnauthorizedException('ผู้ใช้งานไม่ถูกต้อง');
      }

      const snapshot = await this.accessSnapshots.forUser(user.id);
      const companyAccess = accessCompanies(snapshot, user.role, user.accessibleCompanies, user.primaryCompany);

      const newPayload = {
        sub: user.id,
        email: user.email,
        role: user.role,
        branchId: user.branchId,
        aud: 'admin',
        scope: 'admin:full',
        // SP7.1 — dual-entity authorization (ค่าที่ resolve แล้ว ดูเหตุผลที่ login)
        ...companyAccess,
      };

      const accessToken = this.jwtService.sign(newPayload, {
        secret: this.configService.get<string>('JWT_SECRET')!,
        expiresIn: this.configService.get<string>('JWT_EXPIRATION', '15m') as JwtSignOptions['expiresIn'],
      });

      // Migrate to DB-based token on next refresh
      const newRefreshToken = await this.createRefreshToken(user.id);

      return { accessToken, refreshToken: newRefreshToken, user: { id: user.id, email: user.email, name: user.name, nickname: user.nickname ?? null, role: user.role, branchId: user.branchId, ...companyAccess, access: snapshot } };
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('โทเค็นไม่ถูกต้องหรือหมดอายุ');
    }
  }
}
