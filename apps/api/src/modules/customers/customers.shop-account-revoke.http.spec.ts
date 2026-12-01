import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerBlacklistService } from './customer-blacklist.service';
import { CustomerTierService } from './customer-tier.service';
import { SkipTracingService } from './skip-tracing.service';
import { CustomerInsightsService } from '../overdue/customer-insights.service';
import { CustomerMergeService } from '../chat-prospects/customer-merge.service';
import { PiiAuditService } from '../pii/pii-audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BranchGuard } from '../auth/guards/branch.guard';
import { AccessPolicyService } from '../employee-access/access-policy';
import { ACCESS_POLICIES } from '../employee-access/access-policy.registry';
import { PARTY_WRITE_ROUTES } from '../employee-access/access-party-boundaries';

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';

/**
 * CRM ก้อน 3 — `POST /customers/:id/shop-account-sessions/revoke` (ปุ่ม "ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง" — หน้าจอมาใน PR ข-2):
 * สิทธิ์เท่าทางยกเลิกผูก LINE ของพนักงาน (OWNER/BRANCH_MANAGER ไม่จำกัดสาขา) · ลงทะเบียนใน access manifest + PARTY_WRITE_ROUTES
 */
describe('POST /customers/:id/shop-account-sessions/revoke (HTTP)', () => {
  let app: INestApplication;
  let actor = { id: 'u-1', role: 'OWNER' };
  const revoke = jest.fn();

  beforeAll(async () => {
    const policies = new AccessPolicyService(new Reflector());
    const module = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [
        { provide: PrismaService, useValue: {} },
        RolesGuard,
        BranchGuard,
        { provide: CustomersService, useValue: { revokeShopAccountSessionsByStaff: revoke } },
        { provide: PiiAuditService, useValue: {} },
        { provide: CustomerTierService, useValue: {} },
        { provide: SkipTracingService, useValue: {} },
        { provide: CustomerInsightsService, useValue: {} },
        { provide: CustomerMergeService, useValue: {} },
        { provide: CustomerBlacklistService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: async (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            ...actor,
            access: { userId: actor.id, managed: false },
          };
          await policies.authorize(context);
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.listen(0, '127.0.0.1');
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    revoke.mockReset().mockResolvedValue({ id: CUSTOMER_ID, revokedCount: 2 });
  });

  it('จัดประเภทเป็นงานพนักงาน customers.update ต่อแถว + อยู่ใน PARTY_WRITE_ROUTES', () => {
    expect(ACCESS_POLICIES['CustomersController.revokeShopAccountSessions']).toMatchObject({
      classification: 'staff',
      permission: 'customers.update',
      resolution: 'record',
      transport: "Post(':id/shop-account-sessions/revoke')",
    });
    expect(PARTY_WRITE_ROUTES).toContain('CustomersController.revokeShopAccountSessions');
  });

  it.each(['OWNER', 'BRANCH_MANAGER'])('%s → 201 · ส่ง id + ผู้กดให้ service', async (role) => {
    actor = { id: `u-${role}`, role };
    const res = await request(app.getHttpServer())
      .post(`/customers/${CUSTOMER_ID}/shop-account-sessions/revoke`)
      .expect(201);
    expect(res.body).toEqual({ id: CUSTOMER_ID, revokedCount: 2 });
    expect(revoke).toHaveBeenCalledWith(CUSTOMER_ID, { id: `u-${role}` });
  });

  it.each(['SALES', 'FINANCE_MANAGER', 'ACCOUNTANT'])('%s → 403 ไม่ถึง service', async (role) => {
    actor = { id: `u-${role}`, role };
    await request(app.getHttpServer())
      .post(`/customers/${CUSTOMER_ID}/shop-account-sessions/revoke`)
      .expect(403);
    expect(revoke).not.toHaveBeenCalled();
  });
});
