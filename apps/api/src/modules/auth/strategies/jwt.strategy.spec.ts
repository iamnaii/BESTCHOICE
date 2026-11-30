import { AccessSnapshotService } from '../../employee-access/access-snapshot.service';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy, JwtPayload, SHOP_LOGIN_EXPIRED_MESSAGE } from './jwt.strategy';
import { VERIFIED_FINANCE_LINK_WHERE } from '../../line-oa/services/otp-verified-customer';
import { PrismaService } from '../../../prisma/prisma.service';

describe('JwtStrategy.validate — entity fields (SP7.1)', () => {
  let strategy: JwtStrategy;
  let snapshots: { forUser: jest.Mock };
  let prismaMock: {
    user: { findUnique: jest.Mock };
    customerLineLink: { findFirst: jest.Mock };
  };

  beforeEach(async () => {
    snapshots = { forUser: jest.fn().mockImplementation(async userId => ({ userId, managed: false, isOwner: false, revision: 0, grants: [] })) };
    prismaMock = {
      user: { findUnique: jest.fn() },
      customerLineLink: { findFirst: jest.fn() },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        { provide: AccessSnapshotService, useValue: snapshots },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('test-secret') },
        },
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    strategy = module.get(JwtStrategy);
  });

  it('revokes a disabled account on the next request without a cache grace period', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({ id: 'u', role: 'OWNER', isActive: true, accessibleCompanies: [], primaryCompany: null }).mockResolvedValueOnce({ id: 'u', isActive: false });
    await strategy.validate({ sub: 'u', role: 'OWNER' });
    await expect(strategy.validate({ sub: 'u', role: 'OWNER' })).rejects.toThrow();
  });
  it('refreshes permissions and role on every request without role spoofing', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'u', role: 'SALES', isActive: true, accessibleCompanies: ['SHOP'], primaryCompany: 'SHOP' });
    snapshots.forUser.mockResolvedValueOnce({ userId: 'u', managed: true, isOwner: false, revision: 1, grants: [{ company: 'FINANCE', permissions: ['payments.read'], scope: 'COMPANY', branchIds: [] }] }).mockResolvedValueOnce({ userId: 'u', managed: true, isOwner: false, revision: 2, grants: [] });
    const first = await strategy.validate({ sub: 'u', role: 'OWNER' }) as any;
    expect(first.role).toBe('SALES');
    expect(first.accessibleCompanies).toEqual(['FINANCE']);
    const second = await strategy.validate({ sub: 'u', role: 'OWNER' }) as any;
    expect(second.access.revision).toBe(2);
    expect(second.accessibleCompanies).toEqual([]);
    expect(prismaMock.user.findUnique).toHaveBeenCalledTimes(2);
  });

  it('returns user with accessibleCompanies + primaryCompany from DB', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'owner@test.com',
      name: 'Owner',
      role: 'OWNER',
      branchId: null,
      isActive: true,
      accessibleCompanies: ['SHOP', 'FINANCE'],
      primaryCompany: 'SHOP',
    });

    const payload: JwtPayload = { sub: 'user-1', role: 'OWNER' };
    const user = (await strategy.validate(payload)) as Record<string, unknown>;

    expect(user['accessibleCompanies']).toEqual(['SHOP', 'FINANCE']);
    expect(user['primaryCompany']).toBe('SHOP');
  });

  it('returns SALES user with single-entity access', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-2',
      email: 'sales@test.com',
      name: 'Sales',
      role: 'SALES',
      branchId: 'b1',
      isActive: true,
      accessibleCompanies: ['SHOP'],
      primaryCompany: 'SHOP',
    });

    const payload: JwtPayload = { sub: 'user-2', role: 'SALES' };
    const user = (await strategy.validate(payload)) as Record<string, unknown>;

    expect(user['accessibleCompanies']).toEqual(['SHOP']);
  });

  /**
   * 2026-09-08: คอลัมน์ accessible_companies เป็น String[] @default([]) ที่ไม่เคยมีใครเขียน
   * ⇒ ทุกแถวบน prod เป็น array ว่าง แล้วฝั่งเว็บ/guard ตีความว่า "ไม่มีสิทธิ์บริษัทใดเลย"
   * จนล็อกทุกคนออกจากระบบ กติกาใหม่คือ array ว่าง = "ยังไม่ตั้งค่า" → ใช้ค่า default ของ role
   * และต้องเกิดที่นี่จุดเดียว เพื่อให้ผู้อ่าน req.user ทุกตัวได้ค่าที่ไม่มีวันว่าง
   */
  describe('company access fallback', () => {
    const dbUser = (over: Record<string, unknown>) => ({
      id: 'user-x',
      email: 'x@test.com',
      name: 'X',
      branchId: null,
      isActive: true,
      primaryCompany: null,
      ...over,
    });

    it('เติมค่า default ของ role ให้แถวที่ยังไม่ backfill (SALES + array ว่าง)', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
        dbUser({ role: 'SALES', accessibleCompanies: [] }),
      );

      const user = (await strategy.validate({ sub: 'user-x', role: 'SALES' })) as Record<
        string,
        unknown
      >;

      expect(user['accessibleCompanies']).toEqual(['SHOP']);
      expect(user['primaryCompany']).toBe('SHOP');
    });

    it('FINANCE_MANAGER + array ว่าง ได้ทั้งสองบริษัท และ primary = FINANCE', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
        dbUser({ role: 'FINANCE_MANAGER', accessibleCompanies: [] }),
      );

      const user = (await strategy.validate({ sub: 'user-x', role: 'FINANCE_MANAGER' })) as Record<
        string,
        unknown
      >;

      expect(user['accessibleCompanies']).toEqual(['SHOP', 'FINANCE']);
      expect(user['primaryCompany']).toBe('FINANCE');
    });

    // กัน regress: e2e เชิงลบพึ่งพฤติกรรมนี้ (OWNER ที่ถูกจำกัดเป็น FINANCE ต้องไม่ได้ SHOP คืน)
    it('ไม่ widen ค่าที่ตั้งไว้แล้ว — OWNER ที่มีแค่ FINANCE ยังคงเป็น FINANCE เท่านั้น', async () => {
      prismaMock.user.findUnique.mockResolvedValue(
        dbUser({ role: 'OWNER', accessibleCompanies: ['FINANCE'] }),
      );

      const user = (await strategy.validate({ sub: 'user-x', role: 'OWNER' })) as Record<
        string,
        unknown
      >;

      expect(user['accessibleCompanies']).toEqual(['FINANCE']);
      expect(user['primaryCompany']).toBe('FINANCE');
    });

    // token ฝั่งลูกค้าไม่มีฟิลด์ companies เลย — ถ้าเผลอใส่เข้าไป interceptor/guard
    // จะตีความ customer เป็นพนักงาน
    it('token aud=shop ต้องไม่มี accessibleCompanies ติดออกไปเลย', async () => {
      prismaMock.customerLineLink.findFirst.mockResolvedValue({ customer: { id: 'cust-1', name: 'ลูกค้า' } });

      const result = await strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop', lnk: 'link-1', lna: 1000 });

      expect(result).not.toHaveProperty('accessibleCompanies');
      expect(result).not.toHaveProperty('primaryCompany');
      expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('token หน้าร้าน (aud=shop) — CRM ก้อน 3 · PR ก ข้อ 2', () => {
    it('ตรวจแถวผูกด้วย lnk + sub + VERIFIED_FINANCE_LINK_WHERE และคืนลูกค้าจากแถว', async () => {
      prismaMock.customerLineLink.findFirst.mockResolvedValue({ customer: { id: 'cust-1', name: 'ลูกค้า' } });

      const result = await strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop', lnk: 'link-1', lna: 1000 });

      expect(prismaMock.customerLineLink.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'link-1',
          customerId: 'cust-1',
          linkedAt: new Date(1000),
          ...VERIFIED_FINANCE_LINK_WHERE,
        },
        select: { customer: { select: { id: true, name: true } } },
      });
      expect(result).toEqual({ sub: 'cust-1', id: 'cust-1', name: 'ลูกค้า', role: 'CUSTOMER', aud: 'shop' });
    });

    it('token ไม่มี lnk (ออกก่อน PR ก) = 401 โดยไม่ค้น DB', async () => {
      await expect(strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop' })).rejects.toThrow(
        new UnauthorizedException(SHOP_LOGIN_EXPIRED_MESSAGE),
      );
      expect(prismaMock.customerLineLink.findFirst).not.toHaveBeenCalled();
    });

    it('token มี lnk แต่ไม่มี lna = 401 โดยไม่ค้น DB', async () => {
      await expect(
        strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop', lnk: 'link-1' }),
      ).rejects.toThrow(new UnauthorizedException(SHOP_LOGIN_EXPIRED_MESSAGE));
      expect(prismaMock.customerLineLink.findFirst).not.toHaveBeenCalled();
    });

    it('ไม่พบแถวที่ยังผูก (ยกเลิกผูก/ลบ/ลูกค้าถูกลบ/lnk ของคนอื่น) = 401', async () => {
      prismaMock.customerLineLink.findFirst.mockResolvedValue(null);

      await expect(
        strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop', lnk: 'link-1', lna: 1000 }),
      ).rejects.toThrow(new UnauthorizedException(SHOP_LOGIN_EXPIRED_MESSAGE));
    });
  });
});
