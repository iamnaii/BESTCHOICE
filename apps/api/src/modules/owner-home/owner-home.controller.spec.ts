import {
  CallHandler,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { Observable } from 'rxjs';
import request from 'supertest';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  domainAccessExecution,
  type DomainAccessExecution,
} from '../employee-access/access-execution-context';
import { AccessPolicyService } from '../employee-access/access-policy';
import { TOOLTIFY_CUTOVER_AT } from '../imported-sales/tooltify-cutover';
import { OwnerHomeController } from './owner-home.controller';
import { OwnerIntakeService } from './owner-intake.service';
import { OwnerLegacyService } from './owner-legacy.service';
import type { LegacyHistory } from './owner-legacy-history';
import { OwnerMoneyService } from './owner-money.service';
import { OwnerShopService } from './owner-shop.service';

const none = () => ({
  units: 0,
  unattributedDevices: 0,
  sales: new Prisma.Decimal(0),
  profit: new Prisma.Decimal(0),
  employees: [],
});
const novemberHistory: LegacyHistory = {
  today: none(),
  monthToDate: none(),
  previousToDate: none(),
  previousMonth: {
    units: 3,
    unattributedDevices: 0,
    sales: new Prisma.Decimal(39800),
    profit: new Prisma.Decimal(2550),
    employees: [{ id: 'tooltify:สมชาย', name: 'สมชาย', amount: 39800, units: 3 }],
  },
};
// Simulates a managed request that runs inside an employee-access domain execution.
const domainContext = {
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest();
    const company = req.headers['test-domain'];
    if (!company) return next.handle();
    const store = {
      snapshot: {
        userId: 'user',
        managed: true,
        isOwner: req.headers['test-domain-owner'] === 'yes',
        grants: [],
      },
      scope: {
        userId: 'user',
        permission: 'owner-overview.read',
        company,
        tuples: [{ userId: 'user', scope: 'COMPANY', branchIds: [] }],
      },
      client: {},
      scopeReads: false,
    } as unknown as DomainAccessExecution;
    return new Observable((subscriber) =>
      domainAccessExecution.run(store, () => next.handle().subscribe(subscriber)),
    );
  },
};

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
  const legacy = {
    periods: jest.fn(async (): Promise<LegacyHistory | null> => null),
    monthlyProfit: jest.fn(async () => new Map<string, Prisma.Decimal>()),
  };
  const policy = new AccessPolicyService(new Reflector());

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [OwnerHomeController],
      providers: [
        { provide: OwnerIntakeService, useValue: units },
        { provide: OwnerShopService, useValue: shop },
        { provide: OwnerMoneyService, useValue: money },
        { provide: OwnerLegacyService, useValue: legacy },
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
    app.useGlobalInterceptors(domainContext);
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
  // Only Date is faked: whether a window is before the cutover depends on "now".
  const at = (iso: string) => {
    jest.useFakeTimers({
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
      now: new Date(iso),
    });
  };
  afterEach(() => jest.useRealTimers());

  it('includes Tooltify history for an OWNER on the legacy access path', async () => {
    at('2026-12-02T10:00:00+07:00');
    shop.soldDevices.mockResolvedValueOnce({
      today: 0,
      monthToDate: 0,
      previousToDate: 0,
      previousMonth: 0,
    } as never);
    legacy.periods.mockResolvedValueOnce(novemberHistory);
    const month = { month: '2026-12', partial: true, perCompany: { SHOP: 1, FINANCE: 2 } };
    money.profit.mockResolvedValueOnce({ current: month, trend: [month] } as never);
    const res = await request(app.getHttpServer())
      .get('/owner-home')
      .set('test-role', 'OWNER')
      .expect(200);
    expect(units.receivedDevices).toHaveBeenCalledWith(expect.any(Object), TOOLTIFY_CUTOVER_AT);
    expect(legacy.periods).toHaveBeenCalledWith(expect.any(Object), TOOLTIFY_CUTOVER_AT);
    // Today's intake list on the overview is after the cutover: no history read.
    expect(units.read).toHaveBeenCalledWith(expect.any(Date));
    expect(res.body.devices.sold.data.previousMonth).toBe(3);
    expect(res.body.legacyHistory).toEqual({ periods: ['previousMonth'] });
    await request(app.getHttpServer())
      .get('/owner-home/profit')
      .set('test-role', 'OWNER')
      .expect(200);
    expect(legacy.monthlyProfit).toHaveBeenCalledWith(expect.any(Array), TOOLTIFY_CUTOVER_AT);
    await request(app.getHttpServer())
      .get('/owner-home/intake?date=2026-11-20')
      .set('test-role', 'OWNER')
      .expect(200);
    expect(units.read).toHaveBeenLastCalledWith(
      expect.any(Date),
      expect.objectContaining({ date: '2026-11-20' }),
      undefined,
      TOOLTIFY_CUTOVER_AT,
    );
  });
  it('withholds only the pre-cutover periods when the Tooltify sales read fails', async () => {
    at('2026-12-02T10:00:00+07:00');
    shop.soldDevices.mockResolvedValueOnce({
      today: 1,
      monthToDate: 2,
      previousToDate: 0,
      previousMonth: 0,
    } as never);
    legacy.periods.mockRejectedValueOnce(new Error('read failed'));
    const month = { month: '2026-12', partial: true, perCompany: { SHOP: 1, FINANCE: 2 } };
    money.profit.mockResolvedValueOnce({ current: month, trend: [month] } as never);
    const res = await request(app.getHttpServer())
      .get('/owner-home')
      .set('test-role', 'OWNER')
      .expect(200);
    expect(res.body.devices.sold.data).toEqual({
      today: 1,
      monthToDate: 2,
      previousToDate: null,
      previousMonth: null,
    });
    expect(res.body.legacyHistory).toEqual({
      periods: [],
      unavailable: ['previousToDate', 'previousMonth'],
    });
  });
  it('skips every history read once all windows start after the cutover', async () => {
    at('2027-06-15T10:00:00+07:00');
    await request(app.getHttpServer()).get('/owner-home').set('test-role', 'OWNER').expect(200);
    await request(app.getHttpServer())
      .get('/owner-home/profit')
      .set('test-role', 'OWNER')
      .expect(200);
    expect(legacy.periods).not.toHaveBeenCalled();
    expect(legacy.monthlyProfit).not.toHaveBeenCalled();
    expect(units.receivedDevices).toHaveBeenCalledWith(expect.any(Object), undefined);
    // Six trend months from January 2027 still include pre-cutover months.
    at('2027-01-15T10:00:00+07:00');
    await request(app.getHttpServer()).get('/owner-home').set('test-role', 'OWNER').expect(200);
    expect(legacy.periods).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .get('/owner-home/profit')
      .set('test-role', 'OWNER')
      .expect(200);
    expect(legacy.monthlyProfit).toHaveBeenCalledTimes(1);
  });
  it('excludes Tooltify history in a managed context without imported-sales.read', async () => {
    at('2026-12-02T10:00:00+07:00');
    for (const [company, owner] of [
      ['SHOP', 'no'],
      ['FINANCE', 'yes'],
    ]) {
      const res = await request(app.getHttpServer())
        .get('/owner-home')
        .set('test-role', 'OWNER')
        .set('test-domain', company)
        .set('test-domain-owner', owner)
        .expect(200);
      expect(res.body).not.toHaveProperty('legacyHistory');
      await request(app.getHttpServer())
        .get('/owner-home/profit')
        .set('test-role', 'OWNER')
        .set('test-domain', company)
        .set('test-domain-owner', owner)
        .expect(200);
    }
    expect(legacy.periods).not.toHaveBeenCalled();
    expect(legacy.monthlyProfit).not.toHaveBeenCalled();
    expect(units.receivedDevices).toHaveBeenCalledWith(expect.any(Object), undefined);
    expect(units.receivedDevices).not.toHaveBeenCalledWith(expect.any(Object), TOOLTIFY_CUTOVER_AT);
  });
  it('includes Tooltify history in a managed owner context with SHOP history access', async () => {
    at('2026-12-02T10:00:00+07:00');
    await request(app.getHttpServer())
      .get('/owner-home')
      .set('test-role', 'OWNER')
      .set('test-domain', 'SHOP')
      .set('test-domain-owner', 'yes')
      .expect(200);
    expect(legacy.periods).toHaveBeenCalledTimes(1);
    expect(units.receivedDevices).toHaveBeenCalledWith(expect.any(Object), TOOLTIFY_CUTOVER_AT);
  });
  it('never reads Tooltify history for a FINANCE-only owner', async () => {
    at('2026-12-02T10:00:00+07:00');
    await request(app.getHttpServer())
      .get('/owner-home/profit')
      .set('test-role', 'OWNER')
      .set('test-companies', 'FINANCE')
      .expect(200);
    expect(legacy.monthlyProfit).not.toHaveBeenCalled();
  });
});
