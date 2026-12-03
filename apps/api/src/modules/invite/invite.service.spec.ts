import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { InviteService } from './invite.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { ConfigService } from '@nestjs/config';

describe('InviteService.register — T7-C6 OTP guard', () => {
  let service: InviteService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  const rawToken = 'a'.repeat(64);
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const inviteRow = (overrides: Record<string, unknown> = {}) => ({
    id: 'inv-1',
    token: tokenHash,
    email: 'new@test.com',
    role: 'SALES',
    branchId: null,
    invitedBy: 'u-admin',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    usedAt: null,
    otpHash: null,
    otpExpiresAt: null,
    otpAttempts: 0,
    phone: null,
    ...overrides,
  });

  beforeEach(async () => {
    prisma = {
      inviteToken: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    const mod: TestingModule = await Test.createTestingModule({
      providers: [
        InviteService,
        { provide: PrismaService, useValue: prisma },
        { provide: EmailService, useValue: { sendInviteEmail: jest.fn() } },
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();
    service = mod.get(InviteService);
  });

  it('no-OTP invite still works (backward compat)', async () => {
    prisma.inviteToken.findUnique.mockResolvedValue(inviteRow());
    const result = await service.register({
      token: rawToken,
      password: 'password123',
      name: 'New Staff',
    });
    expect(result.message).toContain('ลงทะเบียนสำเร็จ');
  });

  it('OTP invite without otp in dto → BadRequest', async () => {
    prisma.inviteToken.findUnique.mockResolvedValue(
      inviteRow({
        otpHash: await bcrypt.hash('123456', 10),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        phone: '0891234567',
      }),
    );
    await expect(
      service.register({
        token: rawToken,
        password: 'password123',
        name: 'New Staff',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('OTP invite with wrong otp → increments attempts + BadRequest', async () => {
    prisma.inviteToken.findUnique.mockResolvedValue(
      inviteRow({
        otpHash: await bcrypt.hash('123456', 10),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        otpAttempts: 0,
      }),
    );
    await expect(
      service.register({
        token: rawToken,
        password: 'password123',
        name: 'New Staff',
        otp: '000000',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.inviteToken.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ otpAttempts: 1 }),
      }),
    );
  });

  it('OTP invite with correct otp → registers', async () => {
    const otp = '654321';
    prisma.inviteToken.findUnique.mockResolvedValue(
      inviteRow({
        otpHash: await bcrypt.hash(otp, 10),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      }),
    );
    const result = await service.register({
      token: rawToken,
      password: 'password123',
      name: 'New Staff',
      otp,
    });
    expect(result.message).toContain('ลงทะเบียนสำเร็จ');
  });

  it('OTP invite with expired OTP → BadRequest', async () => {
    prisma.inviteToken.findUnique.mockResolvedValue(
      inviteRow({
        otpHash: await bcrypt.hash('123456', 10),
        otpExpiresAt: new Date(Date.now() - 60 * 1000), // expired 1 min ago
      }),
    );
    await expect(
      service.register({
        token: rawToken,
        password: 'password123',
        name: 'New Staff',
        otp: '123456',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  // invite คือทางเดียวที่สร้าง VIEWER ได้ (create-invite.dto ใช้ @IsEnum(UserRole) ครบ 6 ค่า
  // ส่วน create-user.dto ใช้ @IsIn แค่ 5) ถ้าไม่ derive สิทธิ์บริษัทตรงนี้ VIEWER จะเกิดมา
  // พร้อม accessibleCompanies ว่าง ซึ่งคือต้นเหตุของเหตุการณ์ 2026-09-08
  it('register() ด้วย invite role VIEWER → เขียน accessibleCompanies/primaryCompany ตาม role', async () => {
    prisma.inviteToken.findUnique.mockResolvedValue(inviteRow({ role: 'VIEWER' }));

    await service.register({
      token: rawToken,
      password: 'password123',
      name: 'New Viewer',
    });

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          role: 'VIEWER',
          accessibleCompanies: ['SHOP', 'FINANCE'],
          primaryCompany: 'FINANCE',
        }),
      }),
    );
  });

  it('register() ด้วย invite role SALES → ได้สิทธิ์ SHOP อย่างเดียว', async () => {
    prisma.inviteToken.findUnique.mockResolvedValue(inviteRow({ role: 'SALES' }));

    await service.register({
      token: rawToken,
      password: 'password123',
      name: 'New Staff',
    });

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accessibleCompanies: ['SHOP'],
          primaryCompany: 'SHOP',
        }),
      }),
    );
  });

  it('OTP invite after 3 failed attempts → BadRequest (burned)', async () => {
    prisma.inviteToken.findUnique.mockResolvedValue(
      inviteRow({
        otpHash: await bcrypt.hash('123456', 10),
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        otpAttempts: 3,
      }),
    );
    await expect(
      service.register({
        token: rawToken,
        password: 'password123',
        name: 'New Staff',
        otp: '123456',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('InviteService.create — ชื่อผู้เชิญในอีเมล (เจ้าของ 3 ธ.ค. 2569)', () => {
  const setup = async (inviter: { name: string; nickname: string | null } | null) => {
    const sendInviteEmail = jest.fn();
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(null) // อีเมลผู้ถูกเชิญยังไม่มีบัญชี
          .mockResolvedValueOnce(inviter), // ผู้เชิญ
      },
      inviteToken: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'inv-1', email: 'new@test.com', role: 'SALES', expiresAt: new Date() }),
      },
    };
    const mod: TestingModule = await Test.createTestingModule({
      providers: [
        InviteService,
        { provide: PrismaService, useValue: prisma },
        { provide: EmailService, useValue: { sendInviteEmail } },
        { provide: ConfigService, useValue: { get: jest.fn((_k: string, d: string) => d) } },
      ],
    }).compile();
    await mod.get(InviteService).create({ email: 'new@test.com', role: 'SALES' } as never, 'u-admin');
    return sendInviteEmail.mock.calls[0][2];
  };

  it('ผู้เชิญมีชื่อเล่น = "ชื่อ นามสกุล (ชื่อเล่น)"', async () => {
    expect(await setup({ name: 'สมมติ ทดสอบ', nickname: 'มด' })).toBe('สมมติ ทดสอบ (มด)');
  });
  it('ไม่มีชื่อเล่น = ชื่อเดิม · ไม่พบผู้เชิญ = ผู้ดูแลระบบ', async () => {
    expect(await setup({ name: 'สมมติ ทดสอบ', nickname: null })).toBe('สมมติ ทดสอบ');
    expect(await setup(null)).toBe('ผู้ดูแลระบบ');
  });
});
