import { Test } from '@nestjs/testing';
import { ShopAuthSocialService } from './shop-auth-social.service';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { VERIFIED_FINANCE_LINK_WHERE } from '../line-oa/services/otp-verified-customer';

const LINKED_AT = new Date('2026-11-30T03:00:00.000Z');

describe('ShopAuthSocialService', () => {
  let service: ShopAuthSocialService;
  let prisma: any;
  let jwt: any;

  beforeEach(async () => {
    prisma = {
      customer: { findFirst: jest.fn() },
      customerLineLink: { findFirst: jest.fn() },
    };
    jwt = { signAsync: jest.fn().mockResolvedValue('mock-jwt') };
    const module = await Test.createTestingModule({
      providers: [
        ShopAuthSocialService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    service = module.get(ShopAuthSocialService);
  });

  describe('handleLineLogin', () => {
    it('ค้นแถวผูกด้วยเกณฑ์ VERIFIED_FINANCE_LINK_WHERE และใส่ lnk ใน token', async () => {
      prisma.customerLineLink.findFirst.mockResolvedValue({
        id: 'link-1',
        customerId: 'c1',
        linkedAt: LINKED_AT,
      });
      prisma.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Existing' });

      const result = await service.handleLineLogin({ lineUserId: 'U-line-1', displayName: 'Beam' });

      expect(prisma.customerLineLink.findFirst).toHaveBeenCalledWith({
        where: { lineUserId: 'U-line-1', ...VERIFIED_FINANCE_LINK_WHERE },
        select: { id: true, customerId: true, linkedAt: true },
      });
      expect(jwt.signAsync).toHaveBeenCalledWith(
        { sub: 'c1', role: 'CUSTOMER', lnk: 'link-1', lna: LINKED_AT.getTime() },
        { expiresIn: '7d', audience: 'shop' },
      );
      expect(result.customer!.id).toBe('c1');
      expect(result.token).toBe('mock-jwt');
    });

    it('returns the display-safe profile (phone/lineId/loyaltyBalance) for the session', async () => {
      prisma.customerLineLink.findFirst.mockResolvedValue({
        id: 'link-1',
        customerId: 'c1',
        linkedAt: LINKED_AT,
      });
      prisma.customer.findFirst.mockResolvedValue({
        id: 'c1',
        name: 'Existing',
        phone: '0812345678',
        loyaltyBalance: 500,
      });

      const result = await service.handleLineLogin({ lineUserId: 'U-line-1', displayName: 'Beam' });

      expect(result.customer).toEqual({
        id: 'c1',
        name: 'Existing',
        phone: '0812345678',
        lineId: 'U-line-1',
        loyaltyBalance: 500,
      });
    });

    it('ไม่มีแถวที่ยังผูก = ไม่ออก token', async () => {
      prisma.customerLineLink.findFirst.mockResolvedValue(null);

      const result = await service.handleLineLogin({
        lineUserId: 'U-line-new',
        displayName: 'New',
      });

      expect(result).toEqual({ customer: null, token: null, requiresPhoneBinding: true });
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it('ลูกค้าของแถวถูกลบ = ไม่ออก token', async () => {
      prisma.customerLineLink.findFirst.mockResolvedValue({
        id: 'link-1',
        customerId: 'c1',
        linkedAt: LINKED_AT,
      });
      prisma.customer.findFirst.mockResolvedValue(null);

      const result = await service.handleLineLogin({ lineUserId: 'U-line-1', displayName: 'Beam' });

      expect(result).toEqual({ customer: null, token: null, requiresPhoneBinding: true });
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });
  });
});
