import { AccessSnapshotService } from '../employee-access/access-snapshot.service';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { LoginAuditService } from './login-audit.service';
import { AuditService } from '../audit/audit.service';
import { InviteService } from '../invite/invite.service';

const mockEmailSender = { sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined) };
const mockInviteService = { resend: jest.fn().mockResolvedValue({ id: 'inv-1' }) };

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaService;
  let loginAudit: { record: jest.Mock };
  let audit: { log: jest.Mock };

  const mockUser = {
    id: 'user-1',
    email: 'test@test.com',
    password: '', // will be set in beforeAll
    name: 'Test User',
    role: 'SALES',
    accessibleCompanies: ['SHOP'], primaryCompany: 'SHOP',
    branchId: 'branch-1',
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    deletedAt: null,
    branch: { id: 'branch-1', name: 'สาขาทดสอบ' },
  };

  beforeAll(async () => {
    mockUser.password = await bcrypt.hash('password123', 10);
  });

  beforeEach(async () => {
    mockEmailSender.sendPasswordResetEmail.mockClear();
    mockInviteService.resend.mockClear();
    mockInviteService.resend.mockResolvedValue({ id: 'inv-1' });
    loginAudit = { record: jest.fn().mockResolvedValue(undefined) };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: AccessSnapshotService, useValue: { forUser: jest.fn().mockResolvedValue({ userId: 'user-1', isOwner: false, managed: false, revision: 0, grants: [] }) } },
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: jest.fn(),
              update: jest.fn().mockResolvedValue({}),
            },
            refreshToken: {
              create: jest.fn().mockResolvedValue({ id: 'rt-1', token: 'mock-refresh-token' }),
              findFirst: jest.fn().mockResolvedValue(null),
              findUnique: jest.fn(),
              update: jest.fn().mockResolvedValue({}),
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
              deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
            },
            passwordResetToken: {
              create: jest.fn().mockResolvedValue({ id: 'prt-1' }),
              updateMany: jest.fn().mockResolvedValue({ count: 0 }),
            },
            inviteToken: {
              findFirst: jest.fn().mockResolvedValue(null),
            },
            $transaction: jest.fn().mockImplementation((args) => {
              // Batch transaction: execute all promises in the array
              if (Array.isArray(args)) return Promise.all(args);
              // Interactive transaction: pass mock prisma as tx
              return args({ user: { findUnique: jest.fn() }, refreshToken: { create: jest.fn(), update: jest.fn() } });
            }),
          },
        },
        {
          provide: JwtService,
          useValue: {
            sign: jest.fn().mockReturnValue('mock-access-token'),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              const config: Record<string, string> = {
                JWT_SECRET: 'test-secret',
                JWT_REFRESH_SECRET: 'test-refresh-secret',
                JWT_EXPIRATION: '15m',
                JWT_REFRESH_EXPIRATION: '7d',
              };
              return config[key];
            }),
          },
        },
        {
          provide: EmailService,
          useValue: mockEmailSender,
        },
        {
          provide: LoginAuditService,
          useValue: loginAudit,
        },
        {
          provide: AuditService,
          useValue: audit,
        },
        {
          provide: InviteService,
          useValue: mockInviteService,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it.each(['login', 'refresh'] as const)('hydrates managed access on %s before /auth/me', async mode => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);
    const snapshot = { userId: 'user-1', managed: true, isOwner: false, revision: 9, grants: [{ positionId: 'p', company: 'FINANCE', permissions: ['payments.read'], scope: 'BRANCHES', branchIds: ['shop-origin'] }] };
    (service as any).accessSnapshots.forUser.mockResolvedValue(snapshot);
    (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({ id: 'rt-1', userId: 'user-1', expiresAt: new Date(Date.now() + 60000), isRevoked: false });
    const result = mode === 'login' ? await service.login({ email: mockUser.email, password: 'password123' }) : await service.refreshToken('valid');
    expect(result).toMatchObject({ user: { role: 'SALES', access: snapshot, accessibleCompanies: ['FINANCE'], primaryCompany: 'FINANCE' } });
  });

  describe('ชื่อเล่น (nickname) ในผลล็อกอิน / refresh / /auth/me — หน้าเว็บจัด "ชื่อ นามสกุล (ชื่อเล่น)" เอง', () => {
    const withNickname = () => ({ ...mockUser, nickname: 'เทส' });
    const validRefresh = () =>
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        id: 'rt-1',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
      });

    it('login คืน user.nickname · ไม่มีชื่อเล่น = null', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(withNickname());
      const result = await service.login({ email: mockUser.email, password: 'password123' });
      expect(result).toMatchObject({ user: { name: 'Test User', nickname: 'เทส' } });

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);
      const plain = await service.login({ email: mockUser.email, password: 'password123' });
      expect((plain as { user: { nickname: unknown } }).user.nickname).toBeNull();
    });

    it('refresh คืน user.nickname', async () => {
      validRefresh();
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(withNickname());
      const result = await service.refreshToken('valid');
      expect(result).toMatchObject({ user: { name: 'Test User', nickname: 'เทส' } });
    });

    it('/auth/me (getMe) เลือก nickname และคืนในคำตอบ', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(withNickname());
      const me = await service.getMe('user-1');
      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ select: expect.objectContaining({ name: true, nickname: true }) }),
      );
      expect(me).toMatchObject({ id: 'user-1', name: 'Test User', nickname: 'เทส' });
    });
  });

  describe('login', () => {
    it('should return AUTHENTICATED state with tokens on successful login', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      const result = await service.login({
        email: 'test@test.com',
        password: 'password123',
      });

      expect(result).toMatchObject({ user: { accessibleCompanies: ['SHOP'], primaryCompany: 'SHOP' } });
      expect(result.state).toBe('AUTHENTICATED');
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      if (result.state === 'AUTHENTICATED') {
        expect((result.user as { email: string }).email).toBe('test@test.com');
        expect((result.user as { role: string }).role).toBe('SALES');
      }
      expect(prisma.refreshToken.create).toHaveBeenCalled();
    });

    it('should throw on invalid email', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.login({ email: 'wrong@test.com', password: 'password123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw on invalid password', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      await expect(
        service.login({ email: 'test@test.com', password: 'wrongpassword' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw if user is inactive', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        ...mockUser,
        isActive: false,
      });

      await expect(
        service.login({ email: 'test@test.com', password: 'password123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('atomically increments failedLoginAttempts on wrong password (no lock)', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ ...mockUser, failedLoginAttempts: 2 });
      (prisma.user.update as jest.Mock).mockResolvedValue({ failedLoginAttempts: 3 });

      await expect(
        service.login({ email: 'test@test.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);

      // First update call: atomic increment
      const firstUpdate = (prisma.user.update as jest.Mock).mock.calls[0][0];
      expect(firstUpdate.data.failedLoginAttempts).toEqual({ increment: 1 });
      // Below threshold → only the increment update should happen (no lock update)
      expect((prisma.user.update as jest.Mock).mock.calls.length).toBe(1);
    });

    it('locks account when failedLoginAttempts reaches threshold (5)', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ ...mockUser, failedLoginAttempts: 4 });
      (prisma.user.update as jest.Mock).mockResolvedValue({ failedLoginAttempts: 5 });

      await expect(
        service.login({ email: 'test@test.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);

      const calls = (prisma.user.update as jest.Mock).mock.calls;
      // First call: atomic increment
      expect(calls[0][0].data.failedLoginAttempts).toEqual({ increment: 1 });
      // Second call: set lockedUntil (because increment hit threshold)
      expect(calls[1][0].data.lockedUntil).toBeInstanceOf(Date);
    });

    it('rejects login while account is locked, even with the correct password', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        ...mockUser,
        lockedUntil: new Date(Date.now() + 60_000), // locked for 1 more minute
      });

      await expect(
        service.login({ email: 'test@test.com', password: 'password123' }),
      ).rejects.toThrow(UnauthorizedException);

      // Should NOT have called create on refreshToken (login was blocked)
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('allows login after lock has expired', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        ...mockUser,
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() - 1_000), // expired 1 second ago
      });

      const result = await service.login({ email: 'test@test.com', password: 'password123' });
      expect(result).toHaveProperty('accessToken');
      // Counter and lock should be reset
      const updateCall = (prisma.user.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.failedLoginAttempts).toBe(0);
      expect(updateCall.data.lockedUntil).toBeNull();
    });

    it('resets failedLoginAttempts to 0 on successful login', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ ...mockUser, failedLoginAttempts: 3 });

      await service.login({ email: 'test@test.com', password: 'password123' });

      const updateCall = (prisma.user.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.failedLoginAttempts).toBe(0);
    });

    /**
     * เว็บอ่าน accessibleCompanies จาก response body ของ login ไปเก็บใน AuthContext ตรง ๆ
     * ถ้าปล่อยค่าดิบ (array ว่างของแถวที่ยังไม่ backfill) ออกไป หน้าจอจะกลับไปพึ่ง fallback
     * ฝั่งเว็บอย่างเดียว — เหตุการณ์ 2026-09-08 พิสูจน์แล้วว่าชั้นเดียวไม่พอ
     */
    it.each([
      ['SALES', ['SHOP'], 'SHOP'],
      ['FINANCE_MANAGER', ['SHOP', 'FINANCE'], 'FINANCE'],
    ])(
      'login ของ %s ที่ยังไม่ backfill คืนสิทธิ์บริษัทตามค่า default ของ role',
      async (role, expectedCompanies, expectedPrimary) => {
        (prisma.user.findUnique as jest.Mock).mockResolvedValue({
          ...mockUser,
          role,
          accessibleCompanies: [],
          primaryCompany: null,
        });

        const result = await service.login({ email: 'test@test.com', password: 'password123' });

        expect(result).toMatchObject({
          user: { accessibleCompanies: expectedCompanies, primaryCompany: expectedPrimary },
        });
      },
    );

    // สิทธิ์ที่ตั้งไว้แล้วต้องไม่ถูกขยาย — ไม่งั้นบัญชีที่ถูกจำกัดโดยตั้งใจจะได้สิทธิ์คืนเงียบ ๆ
    it('login ของบัญชีที่ตั้งสิทธิ์ไว้แล้วต้องไม่ถูก widen', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        ...mockUser,
        role: 'OWNER',
        accessibleCompanies: ['FINANCE'],
        primaryCompany: null,
      });

      const result = await service.login({ email: 'test@test.com', password: 'password123' });

      expect(result).toMatchObject({
        user: { accessibleCompanies: ['FINANCE'], primaryCompany: 'FINANCE' },
      });
    });
  });

  describe('refreshToken', () => {
    it('should return new tokens with valid refresh token', async () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 7);
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        id: 'rt-1',
        token: 'valid-refresh-token',
        userId: 'user-1',
        expiresAt: futureDate,
        revokedAt: null,
      });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      const result = await service.refreshToken('valid-refresh-token');
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      // Token rotation now uses atomic $transaction([revoke, create])
      expect((prisma as unknown as { $transaction: jest.Mock }).$transaction).toHaveBeenCalled();
    });

    it('should throw + revoke token family on revoked refresh token (replay นอกช่วงผ่อนผัน)', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        id: 'rt-1',
        token: 'revoked-token',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 86400000),
        isRevoked: true,
        revokedAt: new Date(Date.now() - 60_000),
      });

      await expect(service.refreshToken('revoked-token')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1', isRevoked: false } }),
      );
    });

    it('หลายแท็บ refresh พร้อมกัน: token ที่เพิ่งถูกหมุนไม่กี่วินาที → ออก token ใหม่ ไม่ revoke ครอบครัว', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        id: 'rt-1',
        token: 'just-rotated-token',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 86400000),
        isRevoked: true,
        revokedAt: new Date(Date.now() - 1_500),
      });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      const result = await service.refreshToken('just-rotated-token');
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('should throw on expired refresh token', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        id: 'rt-1',
        token: 'expired-token',
        userId: 'user-1',
        expiresAt: new Date(Date.now() - 86400000),
        revokedAt: null,
      });

      await expect(service.refreshToken('expired-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw on unknown token', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.refreshToken('unknown-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('should revoke all refresh tokens for the user', async () => {
      await service.logout('some-token', 'user-123');
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-123', isRevoked: false },
        data: { isRevoked: true, revokedAt: expect.any(Date) },
      });
    });
  });


  describe('forgotPassword (T7-C2 per-email rate limit)', () => {
    const existingUser = {
      id: 'user-42',
      name: 'User 42',
      email: 'ratelimit@test.com',
      isActive: true,
      deletedAt: null,
    };

    it('sends email for the first 3 requests in the window', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(existingUser);

      for (let i = 0; i < 3; i++) {
        const res = await service.forgotPassword({ email: 'ratelimit@test.com' });
        expect(res).toEqual({ message: expect.any(String) });
      }

      expect(mockEmailSender.sendPasswordResetEmail).toHaveBeenCalledTimes(3);
    });

    it('silently suppresses the 4th request within the window (still 200, no email)', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(existingUser);

      // Burn through the 3 allowed requests
      await service.forgotPassword({ email: 'ratelimit@test.com' });
      await service.forgotPassword({ email: 'ratelimit@test.com' });
      await service.forgotPassword({ email: 'ratelimit@test.com' });
      expect(mockEmailSender.sendPasswordResetEmail).toHaveBeenCalledTimes(3);

      // 4th hit: must still resolve with a generic success message
      // (no exception — enumeration-resistance) but must NOT send email
      const res = await service.forgotPassword({ email: 'ratelimit@test.com' });
      expect(res).toEqual({ message: expect.any(String) });
      expect(mockEmailSender.sendPasswordResetEmail).toHaveBeenCalledTimes(3);

      // Must NOT create a DB token either — saves writes on abusive input
      expect(prisma.passwordResetToken.create).toHaveBeenCalledTimes(3);
    });

    it('treats email as case-insensitive for the rate limit', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(existingUser);

      await service.forgotPassword({ email: 'Case@Test.Com' });
      await service.forgotPassword({ email: 'case@test.com' });
      await service.forgotPassword({ email: 'CASE@TEST.COM' });

      // 4th should be suppressed regardless of casing
      await service.forgotPassword({ email: 'case@test.com' });
      expect(mockEmailSender.sendPasswordResetEmail).toHaveBeenCalledTimes(3);
    });
  });

  /**
   * Prod 2026-08-24: two staff were invited, then pressed "ลืมรหัสผ่าน" six times
   * over three minutes. Every call returned 201 with the generic message and sent
   * NOTHING — an invite creates only an `InviteToken`, so there is no `User` row to
   * reset a password on until they finish `/register`. Dead end with no signal.
   *
   * The fix keeps the enumeration-resistant contract intact (same message, same
   * status, same rate limit) and simply routes the request to the thing that CAN
   * help that email: a fresh invite mail.
   */
  describe('forgotPassword — pending-invite fallback', () => {
    const pendingInvite = { id: 'inv-9', invitedBy: 'owner-1' };

    it('resends the invite when the email has no account but a live invite', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.inviteToken.findFirst as jest.Mock).mockResolvedValue(pendingInvite);

      const res = await service.forgotPassword({ email: 'invited@test.com' });

      expect(mockInviteService.resend).toHaveBeenCalledWith('inv-9', 'owner-1');
      expect(res).toEqual({ message: expect.any(String) });
      // No account ⇒ no reset token and no reset mail, same as before
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
      expect(mockEmailSender.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('only considers unused, unexpired, single-channel invites', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.inviteToken.findFirst as jest.Mock).mockResolvedValue(pendingInvite);

      await service.forgotPassword({ email: 'invited@test.com' });

      expect(prisma.inviteToken.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            email: 'invited@test.com',
            usedAt: null,
            expiresAt: { gt: expect.any(Date) },
            // T7-C6: `InviteService.resend` ไม่ส่ง `phone` ต่อ ⇒ ใบใหม่จะไม่มี otpHash และ
            // `register` เลิกบังคับ OTP. เส้นทางที่ไม่ต้องล็อกอินนี้ต้องถอดช่องทางที่สอง
            // ของใครไม่ได้ — คำเชิญที่ผูก OTP ไว้ต้องให้ OWNER กด "ส่งซ้ำ" เองเท่านั้น
            otpHash: null,
          }),
        }),
      );
    });

    // มีแถว User ที่ยังไม่ถูกลบ (แค่ปิดใช้งาน) + มีคำเชิญค้าง = กับดัก: `resend` ฆ่าคำเชิญเดิม
    // ก่อน แล้ว `create` โยน Conflict ('อีเมลนี้มีบัญชีอยู่แล้ว') ⇒ คำเชิญที่ใช้ได้หายไปเฉย ๆ
    // โดยไม่มีใบใหม่ และ error ถูกกลืน ⇒ ต้องไม่แตะเส้นทางคำเชิญเลยในกรณีนี้
    it('ไม่แตะคำเชิญเมื่อมีแถวผู้ใช้อยู่จริงแต่ถูกปิดใช้งาน', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-8',
        name: 'ปิดใช้งานอยู่',
        email: 'inactive@test.com',
        isActive: false,
        deletedAt: null,
      });

      const res = await service.forgotPassword({ email: 'inactive@test.com' });

      expect(res).toEqual({ message: expect.any(String) });
      expect(prisma.inviteToken.findFirst).not.toHaveBeenCalled();
      expect(mockInviteService.resend).not.toHaveBeenCalled();
      expect(mockEmailSender.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    // หัวใจของทั้งฟีเจอร์: สี่กรณีต้องแยกจากกันไม่ได้จากภายนอก การเผลอทำให้ขาคำเชิญ
    // ตอบข้อความที่ "ช่วยเหลือกว่า" = เปิด account-enumeration oracle บน endpoint สาธารณะ
    it('ทุกกรณีคืนข้อความเดียวกันเป๊ะ (กัน account enumeration)', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-9',
        name: 'มีบัญชีจริง',
        email: 'real@test.com',
        isActive: true,
        deletedAt: null,
      });
      const withAccount = await service.forgotPassword({ email: 'real@test.com' });

      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.inviteToken.findFirst as jest.Mock).mockResolvedValue(pendingInvite);
      const withInvite = await service.forgotPassword({ email: 'invited@test.com' });

      (prisma.inviteToken.findFirst as jest.Mock).mockResolvedValue(null);
      const withNothing = await service.forgotPassword({ email: 'nobody@test.com' });

      // กรณีที่สี่: โดน rate limit (ครั้งที่ 4 ของอีเมลเดิมภายในชั่วโมงเดียวกัน)
      await service.forgotPassword({ email: 'nobody@test.com' });
      await service.forgotPassword({ email: 'nobody@test.com' });
      const rateLimited = await service.forgotPassword({ email: 'nobody@test.com' });

      expect(withInvite.message).toBe(withAccount.message);
      expect(withNothing.message).toBe(withAccount.message);
      expect(rateLimited.message).toBe(withAccount.message);
    });

    it('stays silent when the email has neither an account nor an invite', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.inviteToken.findFirst as jest.Mock).mockResolvedValue(null);

      const res = await service.forgotPassword({ email: 'nobody@test.com' });

      expect(res).toEqual({ message: expect.any(String) });
      expect(mockInviteService.resend).not.toHaveBeenCalled();
    });

    it('does NOT look for invites when a real account exists', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-7',
        name: 'Real User',
        email: 'real@test.com',
        isActive: true,
        deletedAt: null,
      });

      await service.forgotPassword({ email: 'real@test.com' });

      expect(mockEmailSender.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
      expect(mockInviteService.resend).not.toHaveBeenCalled();
    });

    it('อีเมลลืมรหัสทักด้วย "ชื่อ นามสกุล (ชื่อเล่น)" (เจ้าของ 3 ธ.ค. 2569)', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-8',
        name: 'สมมติ ทดสอบ',
        nickname: 'มด',
        email: 'nick@test.com',
        isActive: true,
        deletedAt: null,
      });

      await service.forgotPassword({ email: 'nick@test.com' });

      expect(mockEmailSender.sendPasswordResetEmail).toHaveBeenCalledWith(
        'nick@test.com',
        expect.any(String),
        'สมมติ ทดสอบ (มด)',
      );
    });

    // The endpoint must never leak a failure — a 500 here would itself be an
    // enumeration oracle ("this email blew up ⇒ it has a pending invite").
    it('swallows a resend failure and still returns the generic message', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.inviteToken.findFirst as jest.Mock).mockResolvedValue(pendingInvite);
      mockInviteService.resend.mockRejectedValue(new Error('SMTP down'));

      const errorLog = jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
      try {
        await expect(service.forgotPassword({ email: 'invited@test.com' })).resolves.toEqual({
          message: expect.any(String),
        });
        expect(errorLog).toHaveBeenCalledTimes(1);
        expect(errorLog).toHaveBeenCalledWith(expect.stringMatching(
          /^Failed to resend pending invite on forgot-password \(email hash: [a-f0-9]{12}\): Error: SMTP down$/,
        ));
        expect(errorLog.mock.calls[0][0]).not.toContain('invited@test.com');
      } finally {
        errorLog.mockRestore();
      }
    });
  });
});
