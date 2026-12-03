import { Test, TestingModule } from '@nestjs/testing';
import { LoginAuditService } from './login-audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { StaffNotifyService } from '../staff-notify/staff-notify.service';

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(),
}));

describe('LoginAuditService.record', () => {
  let service: LoginAuditService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let staffNotify: any;

  beforeEach(async () => {
    prisma = {
      loginAuditLog: { create: jest.fn().mockResolvedValue({ id: 'la-1' }) },
      knownDevice: {
        findUnique: jest.fn().mockResolvedValue(null), // default: new device
        upsert: jest.fn().mockResolvedValue({ id: 'kd-1', loginCount: 1 }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          email: 'test@example.com',
          name: 'Test User',
          role: 'SALES',
        }),
      },
      // D1.4.3.6 — login_log_enabled toggle. Default: SystemConfig row
      // absent → toggle reads as enabled (existing behaviour preserved).
      systemConfig: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    staffNotify = { notify: jest.fn().mockResolvedValue({ sent: 1 }) };

    const mod: TestingModule = await Test.createTestingModule({
      providers: [
        LoginAuditService,
        { provide: PrismaService, useValue: prisma },
        { provide: StaffNotifyService, useValue: staffNotify },
      ],
    }).compile();
    service = mod.get(LoginAuditService);
  });

  it('persists success entry', async () => {
    prisma.knownDevice.findUnique.mockResolvedValue({ id: 'kd-existing' }); // known device
    await service.record({
      userId: 'u-1',
      emailTried: 'test@example.com',
      success: true,
      ipAddress: '1.2.3.4',
    });
    const data = prisma.loginAuditLog.create.mock.calls[0][0].data;
    expect(data.userId).toBe('u-1');
    expect(data.success).toBe(true);
    expect(data.failureKind).toBeNull();
  });

  it('persists failure entry with kind', async () => {
    await service.record({
      emailTried: 'attacker@example.com',
      success: false,
      failureKind: 'wrong_password',
      ipAddress: '9.9.9.9',
    });
    const data = prisma.loginAuditLog.create.mock.calls[0][0].data;
    expect(data.success).toBe(false);
    expect(data.failureKind).toBe('wrong_password');
    expect(data.userId).toBeNull();
  });

  it('truncates long userAgent to 500 chars', async () => {
    prisma.knownDevice.findUnique.mockResolvedValue({ id: 'kd-existing' }); // known device
    await service.record({
      emailTried: 'x@x',
      success: true,
      userId: 'u-1',
      userAgent: 'x'.repeat(2000),
    });
    expect(prisma.loginAuditLog.create.mock.calls[0][0].data.userAgent.length).toBe(500);
  });

  it('swallows DB failure (never blocks login)', async () => {
    prisma.loginAuditLog.create.mockRejectedValue(new Error('db down'));
    await expect(
      service.record({ emailTried: 'x@x', success: true }),
    ).resolves.toBeUndefined();
  });

  // ─── New device fingerprinting tests ─────────────────────────────────────────

  it('new device: marks isNewDevice=true, creates KnownDevice, triggers LINE alert', async () => {

    // knownDevice.findUnique returns null → new device
    prisma.knownDevice.findUnique.mockResolvedValue(null);

    await service.record({
      userId: 'u-new',
      emailTried: 'new@example.com',
      success: true,
      ipAddress: '10.0.0.1',
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/124.0.0.0',
      acceptLanguage: 'th-TH',
    });

    // Should have upserted a KnownDevice
    expect(prisma.knownDevice.upsert).toHaveBeenCalledTimes(1);

    // The audit log should record isNewDevice = true
    const logData = prisma.loginAuditLog.create.mock.calls[0][0].data;
    expect(logData.isNewDevice).toBe(true);

    // Wait for fire-and-forget to settle
    await new Promise((r) => setImmediate(r));

    // แจ้งผ่านท่อกลาง (ก้อน 7 A16) — เหตุการณ์ auth.new_device_login ถึง OWNER
    expect(staffNotify.notify).toHaveBeenCalledTimes(1);
    const [event, payload] = staffNotify.notify.mock.calls[0];
    expect(event).toBe('auth.new_device_login');
    expect(payload.title).toContain('อุปกรณ์ใหม่');
    // message is built from the mocked user (test@example.com / Test User)
    expect(payload.lines.join('\n')).toContain('test@example.com');
    expect(payload.lines[payload.lines.length - 1]).toContain('หากไม่ใช่คุณ');
  });

  it('แจ้งอุปกรณ์ใหม่บอกชื่อผู้ใช้แบบ "ชื่อ นามสกุล (ชื่อเล่น)" (เจ้าของ 3 ธ.ค. 2569)', async () => {
    prisma.user.findUnique.mockResolvedValue({ email: 'test@example.com', name: 'Test User', nickname: 'เทส', role: 'SALES' });
    await service.record({ userId: 'u-new', emailTried: 'test@example.com', success: true, ipAddress: '10.0.0.1' });
    await new Promise((r) => setImmediate(r));
    const [, payload] = staffNotify.notify.mock.calls[0];
    expect(payload.lines[0]).toBe('ผู้ใช้: Test User (เทส) (test@example.com)');
  });

  it('repeat device: marks isNewDevice=false, increments loginCount, no LINE alert', async () => {
    // findUnique returns existing record → repeat device
    prisma.knownDevice.findUnique.mockResolvedValue({ id: 'kd-existing' });

    await service.record({
      userId: 'u-repeat',
      emailTried: 'repeat@example.com',
      success: true,
      ipAddress: '10.0.0.2',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/124',
    });

    // KnownDevice upsert still called (to increment loginCount)
    expect(prisma.knownDevice.upsert).toHaveBeenCalledTimes(1);
    const upsertCall = prisma.knownDevice.upsert.mock.calls[0][0];
    expect(upsertCall.update.loginCount).toEqual({ increment: 1 });

    const logData = prisma.loginAuditLog.create.mock.calls[0][0].data;
    expect(logData.isNewDevice).toBe(false);

    // No LINE alert for repeat device
    await new Promise((r) => setImmediate(r));
    expect(staffNotify.notify).not.toHaveBeenCalled();
  });

  it('failed login: does NOT create KnownDevice (security)', async () => {
    await service.record({
      userId: 'u-attacker',
      emailTried: 'victim@example.com',
      success: false,
      failureKind: 'wrong_password',
      ipAddress: '5.5.5.5',
    });

    // knownDevice should not be touched on failed login
    expect(prisma.knownDevice.findUnique).not.toHaveBeenCalled();
    expect(prisma.knownDevice.upsert).not.toHaveBeenCalled();

    // LINE alert should not be sent
    await new Promise((r) => setImmediate(r));
    expect(staffNotify.notify).not.toHaveBeenCalled();
  });

  // D1.4.3.6 — login_log_enabled SystemConfig toggle
  describe('D1.4.3.6 login_log_enabled toggle', () => {
    it('skips LoginAuditLog INSERT when login_log_enabled=false', async () => {
      prisma.systemConfig.findFirst.mockImplementation((args: { where: { key: string } }) =>
        Promise.resolve(
          args.where.key === 'login_log_enabled' ? { value: 'false' } : null,
        ),
      );
      // Use existing-device path so KnownDevice upsert doesn't trigger LINE alert
      prisma.knownDevice.findUnique.mockResolvedValue({ id: 'kd-existing' });

      await service.record({
        userId: 'u-1',
        emailTried: 'test@example.com',
        success: true,
        ipAddress: '1.2.3.4',
      });

      expect(prisma.loginAuditLog.create).not.toHaveBeenCalled();
    });

    it('still tracks KnownDevice + sends LINE alert when login_log disabled (security-independent)', async () => {
      prisma.systemConfig.findFirst.mockImplementation((args: { where: { key: string } }) =>
        Promise.resolve(
          args.where.key === 'login_log_enabled' ? { value: 'false' } : null,
        ),
      );
      prisma.knownDevice.findUnique.mockResolvedValue(null); // new device

      await service.record({
        userId: 'u-2',
        emailTried: 'new@example.com',
        success: true,
        ipAddress: '2.2.2.2',
      });

      // Audit row skipped, but security alerting still ran
      expect(prisma.loginAuditLog.create).not.toHaveBeenCalled();
      expect(prisma.knownDevice.upsert).toHaveBeenCalledTimes(1);
      await new Promise((r) => setImmediate(r));
      expect(staffNotify.notify).toHaveBeenCalledTimes(1);

    });

    it('writes LoginAuditLog when login_log_enabled=true (explicit)', async () => {
      prisma.systemConfig.findFirst.mockImplementation((args: { where: { key: string } }) =>
        Promise.resolve(
          args.where.key === 'login_log_enabled' ? { value: 'true' } : null,
        ),
      );
      prisma.knownDevice.findUnique.mockResolvedValue({ id: 'kd-existing' });

      await service.record({
        userId: 'u-3',
        emailTried: 'test@example.com',
        success: true,
        ipAddress: '3.3.3.3',
      });

      expect(prisma.loginAuditLog.create).toHaveBeenCalledTimes(1);
    });

    it('defaults to enabled when SystemConfig row absent (existing behaviour preserved)', async () => {
      // systemConfig.findFirst already returns null in beforeEach
      prisma.knownDevice.findUnique.mockResolvedValue({ id: 'kd-existing' });

      await service.record({
        userId: 'u-4',
        emailTried: 'test@example.com',
        success: true,
        ipAddress: '4.4.4.4',
      });

      expect(prisma.loginAuditLog.create).toHaveBeenCalledTimes(1);
    });
  });
});
