import { ForbiddenException } from '@nestjs/common';

const mockCurrentPartyQuery = jest.fn();
jest.mock('../../employee-access/access-party-query-plan', () => ({
  ...jest.requireActual('../../employee-access/access-party-query-plan'),
  currentPartyQuery: () => mockCurrentPartyQuery(),
}));

import { CustomerAnalyticsService } from './customer-analytics.service';

describe('CustomerAnalyticsService.getCreditFunnel', () => {
  const prisma = {
    creditCheck: { groupBy: jest.fn().mockResolvedValue([]) },
    creditApproval: { findMany: jest.fn() },
    contract: { findMany: jest.fn() },
    customer: { findMany: jest.fn() },
    chatRoom: { findMany: jest.fn() },
  };
  const service = new CustomerAnalyticsService(prisma as never, {} as never);

  it('ระบบสิทธิ์รายคน = ปฏิเสธ ไม่อ่านอะไร', async () => {
    mockCurrentPartyQuery.mockReturnValue({});
    await expect(service.getCreditFunnel('30d')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.creditCheck.groupBy).not.toHaveBeenCalled();
  });

  it('ไม่มีระบบสิทธิ์รายคน = คำนวณ', async () => {
    mockCurrentPartyQuery.mockReturnValue(undefined);
    const result = await service.getCreditFunnel('90d', new Date('2026-11-29T03:00:00.000Z'));
    expect(result.period).toBe('90d');
    expect(result.total.checked).toBe(0);
  });
});
