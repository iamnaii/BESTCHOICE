jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import * as Sentry from '@sentry/nestjs';
import { logCustomerAudit } from '../shop-account-audit';

describe('logCustomerAudit', () => {
  it('เขียนในนามผู้ใช้ระบบ (เก่าสุดก่อน) + actor CUSTOMER + customerId', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue({ id: 'sys-1' }) } };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    await logCustomerAudit(prisma as never, audit as never, {
      action: 'SHOP_ACCOUNT_VERIFIED',
      entity: 'shop_account_session',
      entityId: 's-1',
      customerId: 'c-1',
      extra: { remember: true },
    });
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { isSystemUser: true, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    expect(audit.log).toHaveBeenCalledWith({
      userId: 'sys-1',
      action: 'SHOP_ACCOUNT_VERIFIED',
      entity: 'shop_account_session',
      entityId: 's-1',
      newValue: { remember: true, actor: 'CUSTOMER', customerId: 'c-1' },
    });
  });

  it('actor SYSTEM (guard ยกเลิกเองเมื่อเบอร์เปลี่ยน/ลูกค้าถูกลบ) · extra เขียนทับ actor/customerId ไม่ได้', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue({ id: 'sys-1' }) } };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    await logCustomerAudit(prisma as never, audit as never, {
      action: 'SHOP_ACCOUNT_SESSION_REVOKED',
      entity: 'shop_account_session',
      entityId: 's-1',
      customerId: 'c-1',
      actor: 'SYSTEM',
      extra: { reason: 'PHONE_CHANGED', actor: 'CUSTOMER', customerId: 'x' },
    });
    expect(audit.log).toHaveBeenCalledWith({
      userId: 'sys-1',
      action: 'SHOP_ACCOUNT_SESSION_REVOKED',
      entity: 'shop_account_session',
      entityId: 's-1',
      newValue: { reason: 'PHONE_CHANGED', actor: 'SYSTEM', customerId: 'c-1' },
    });
  });

  it('ไม่มีผู้ใช้ระบบ = Sentry warning ไม่ throw ไม่เขียน', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue(null) } };
    const audit = { log: jest.fn() };
    await expect(
      logCustomerAudit(prisma as never, audit as never, {
        action: 'SHOP_ACCOUNT_LOGOUT',
        entity: 'shop_account_session',
        entityId: 's-1',
        customerId: 'c-1',
      }),
    ).resolves.toBeUndefined();
    expect(audit.log).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).toHaveBeenCalled();
  });

  it('ฐานข้อมูลล้ม = Sentry ไม่ throw (คำขอของลูกค้าสำเร็จไปแล้ว)', async () => {
    const prisma = { user: { findFirst: jest.fn().mockRejectedValue(new Error('db')) } };
    await expect(
      logCustomerAudit(prisma as never, { log: jest.fn() } as never, {
        action: 'SHOP_ACCOUNT_LOGOUT_ALL',
        entity: 'customer',
        entityId: 'c-1',
        customerId: 'c-1',
      }),
    ).resolves.toBeUndefined();
    expect(Sentry.captureException).toHaveBeenCalled();
  });
});
