import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AccessPolicyService } from '../employee-access/access-policy';
import { OwnerHomeController } from './owner-home.controller';
import { OwnerIntakeService } from './owner-intake.service';
import { OwnerMoneyService } from './owner-money.service';
import { OwnerShopService } from './owner-shop.service';

describe('Owner overview HTTP permissions', () => {
  let app: INestApplication;
  const units = {
    receivedDevices: jest.fn(async () => ({})),
    read: jest.fn(async () => ({ rows: [] })),
  };
  const shop = {
    soldDevices: jest.fn(async () => ({})),
    read: jest.fn(async () => ({})),
    financeWork: jest.fn(async () => ({})),
  };
  const money = {
    profit: jest.fn(async () => ({})),
    banks: jest.fn(async () => ({})),
    finance: jest.fn(async () => ({})),
  };
  const policy = new AccessPolicyService(new Reflector());

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [OwnerHomeController],
      providers: [
        { provide: OwnerIntakeService, useValue: units },
        { provide: OwnerShopService, useValue: shop },
        { provide: OwnerMoneyService, useValue: money },
        { provide: PrismaService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        async canActivate(ctx: ExecutionContext) {
          const req = ctx.switchToHttp().getRequest();
          if (!req.headers['test-role']) throw new UnauthorizedException();
          const role = req.headers['test-role'];
          req.user = {
            id: 'user',
            role,
            accessibleCompanies: (req.headers['test-companies'] || 'SHOP,FINANCE').split(','),
            access: {
              userId: 'user',
              managed: req.headers['test-managed'] === 'yes',
              isOwner: role === 'OWNER',
              grants: [],
            },
          };
          await policy.authorize(ctx);
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => jest.clearAllMocks());

  it.each(['/owner-home', '/owner-home/intake', '/owner-home/banks', '/owner-home/profit'])(
    'requires login for %s',
    async (path) => {
      await request(app.getHttpServer()).get(path).expect(401);
    },
  );
  it.each(['SALES', 'BRANCH_MANAGER', 'ACCOUNTANT', 'FINANCE_MANAGER', 'VIEWER'])(
    'rejects %s for both access systems and every owner endpoint',
    async (role) => {
      for (const mode of ['yes', 'no']) {
        for (const path of [
          '/owner-home',
          '/owner-home/intake',
          '/owner-home/banks',
          '/owner-home/profit',
        ]) {
          await request(app.getHttpServer())
            .get(path)
            .set('test-role', role)
            .set('test-managed', mode)
            .expect(403);
        }
      }
      expect(units.read).not.toHaveBeenCalled();
      expect(money.profit).not.toHaveBeenCalled();
    },
  );
  it.each(['yes', 'no'])('allows owners with both companies, managed=%s', async (mode) => {
    const res = await request(app.getHttpServer())
      .get('/owner-home?company=shop')
      .set('test-role', 'OWNER')
      .set('test-managed', mode)
      .expect(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.body.companies).toEqual(['SHOP', 'FINANCE']);
    expect(res.body.devices.sold.status).toBe('ready');
    expect(res.body.devices.received.status).toBe('ready');
    expect(units.read).toHaveBeenCalledTimes(1);
    expect(money.finance).toHaveBeenCalledTimes(1);
  });
  it('omits FINANCE data before calling its readers for a SHOP-only owner', async () => {
    const res = await request(app.getHttpServer())
      .get('/owner-home?company=finance')
      .set('test-role', 'OWNER')
      .set('test-companies', 'SHOP')
      .expect(200);
    expect(res.body).not.toHaveProperty('finance');
    expect(res.body).not.toHaveProperty('financeWork');
    expect(money.finance).not.toHaveBeenCalled();
    expect(shop.financeWork).not.toHaveBeenCalled();
    expect(money.profit).toHaveBeenCalledWith(expect.any(Date), ['SHOP'], 1);
  });
  it('omits SHOP data and denies intake to a FINANCE-only owner', async () => {
    const get = (path: string) =>
      request(app.getHttpServer())
        .get(path)
        .set('test-role', 'OWNER')
        .set('test-companies', 'FINANCE');
    const res = await get('/owner-home').expect(200);
    expect(res.body).not.toHaveProperty('shop');
    expect(res.body).not.toHaveProperty('intake');
    expect(res.body).not.toHaveProperty('devices');
    expect(units.receivedDevices).not.toHaveBeenCalled();
    expect(shop.soldDevices).not.toHaveBeenCalled();
    await get('/owner-home/intake?company=shop').expect(403);
    expect(units.read).not.toHaveBeenCalled();
    expect(shop.read).not.toHaveBeenCalled();
    expect(money.banks).not.toHaveBeenCalled();
    await get('/owner-home/banks').expect(200);
    expect(money.banks).toHaveBeenCalledWith(expect.any(Date), ['FINANCE']);
  });
  it('preserves other sections on a source failure and rejects invalid paging', async () => {
    money.banks.mockRejectedValueOnce(new Error('read failed'));
    const get = (path: string) => request(app.getHttpServer()).get(path).set('test-role', 'OWNER');
    const res = await get('/owner-home').expect(200);
    expect(res.body).not.toHaveProperty('banks');
    expect((await get('/owner-home/banks').expect(200)).body).toEqual({ status: 'unavailable' });
    await get('/owner-home/profit?asOf=2026-10-31T16:59:59.000Z').expect(200);
    expect(money.profit).toHaveBeenCalledWith(
      new Date('2026-10-31T16:59:59.000Z'),
      ['SHOP', 'FINANCE'],
      6,
    );
    expect(res.body.intake.status).toBe('ready');
    await get('/owner-home/intake?limit=10000').expect(400);
  });
});
