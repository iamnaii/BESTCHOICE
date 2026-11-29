import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { IntegrationConfigService } from '../integrations/integration-config.service';
import { AiUsageService } from '../ai-usage/ai-usage.service';
import { AiProviderService } from '../ai-usage/ai-provider.service';
import { CreditCheckService } from './credit-check.service';
import { awaitingConfirmWhere, needsDecisionWhere } from './services/credit-queue';

/**
 * Characterization (golden) tests for CreditCheckService — Wave 3 backfill
 * (review finding D7). Mock-only: no DB, no `new PrismaClient()`. The service is
 * constructed directly with a jest-mocked PrismaService + a stub
 * IntegrationConfigService, mirroring credit-check.risk-score.spec.ts.
 *
 * Pins the CURRENT behaviour of three already-shipped methods:
 *
 * 1. updateWithAiFields (credit-check.service.ts ~line 711):
 *    - NotFoundException when the credit check is missing OR soft-deleted.
 *    - `!= null` gating: only NON-null/undefined provided fields reach
 *      prisma.creditCheck.update args.data — absent/null fields are omitted.
 *    - salaryPayDay side-effect: when provided ALSO calls
 *      prisma.customer.update({ salaryPayDay }) on creditCheck.customerId;
 *      when NOT provided, customer.update is never called.
 *
 * 2. getAutoScore (credit-check.service.ts ~line 945):
 *    - delegates to calculateRiskScore (stubbed), persists the score onto the
 *      credit check (aiScore / aiSummary `"{score}/100 ({riskLevel})"` /
 *      aiRecommendation / aiAnalysis { autoScore: true, factors }), and RETURNS
 *      the same result object untouched.
 *
 * 3. findAll (credit-check.service.ts ~line 27):
 *    - first loads the "รอยืนยันยอดผ่อน" ids (credit-queue.ts — candidates findMany,
 *      then a `distinct` findMany for each customer's latest FULL check), then
 *      Promise.all([findMany(data), count(total), findMany(summary),
 *      count(awaitingConfirm), count(overdue)]). The mock tells the findMany calls
 *      apart by query shape (skip / select.aiScore / select.customerId / distinct).
 *    - summary counts: pendingCount = PENDING + MANUAL_REVIEW, approvedCount =
 *      APPROVED, rejectedCount = REJECTED.
 *    - avgScore = Math.round(mean of aiScore where aiScore !== null), and null when
 *      there are no scored items.
 *    - pagination: page defaults 1, limit defaults 50 and is clamped to
 *      min(limit, 100); totalPages = Math.ceil(total / limit).
 *
 * Money is Prisma.Decimal in production but the code coerces via Number(...); the
 * mocks pass plain numbers (Number(6000) === 6000) which is faithful.
 */

type CreditCheckMock = {
  findUnique: jest.Mock;
  update: jest.Mock;
  findMany: jest.Mock;
  count: jest.Mock;
};

type CustomerMock = {
  update: jest.Mock;
};

type MockPrisma = {
  creditCheck: CreditCheckMock;
  customer: CustomerMock;
};

const makePrisma = (): MockPrisma => ({
  creditCheck: {
    findUnique: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  customer: {
    update: jest.fn(),
  },
});

const makeService = (prisma: MockPrisma): CreditCheckService =>
  new CreditCheckService(
    prisma as unknown as PrismaService,
    {} as unknown as IntegrationConfigService,
    new AiProviderService({ record: jest.fn() } as unknown as AiUsageService),
  );

describe('CreditCheckService.updateWithAiFields', () => {
  describe('not-found guard', () => {
    it('throws NotFoundException when the credit check is missing', async () => {
      const prisma = makePrisma();
      prisma.creditCheck.findUnique.mockResolvedValue(null);
      await expect(makeService(prisma).updateWithAiFields('nope', {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.creditCheck.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the credit check is soft-deleted', async () => {
      const prisma = makePrisma();
      prisma.creditCheck.findUnique.mockResolvedValue({
        id: 'cc-1',
        deletedAt: new Date(),
        customerId: 'cu-1',
      });
      await expect(
        makeService(prisma).updateWithAiFields('cc-1', { salaryVerified: 5 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.creditCheck.update).not.toHaveBeenCalled();
    });
  });

  describe('!= null field gating', () => {
    it('includes ONLY the non-null provided fields in update args.data', async () => {
      const prisma = makePrisma();
      prisma.creditCheck.findUnique.mockResolvedValue({
        id: 'cc-1',
        deletedAt: null,
        customerId: 'cu-1',
      });
      prisma.creditCheck.update.mockResolvedValue({ id: 'cc-1' });

      await makeService(prisma).updateWithAiFields('cc-1', {
        salaryVerified: 25000,
        statementAvgIncome: 30000,
      });

      const data = prisma.creditCheck.update.mock.calls[0][0].data;
      expect(Object.keys(data).sort()).toEqual(['salaryVerified', 'statementAvgIncome']);
      expect(data.salaryVerified).toBe(25000);
      expect(data.statementAvgIncome).toBe(30000);
      // fields not passed must NOT appear
      expect(data).not.toHaveProperty('employerName');
      expect(data).not.toHaveProperty('salaryPayDay');
      expect(data).not.toHaveProperty('statementBankName');
    });

    it('produces an empty data object when no fields are provided', async () => {
      const prisma = makePrisma();
      prisma.creditCheck.findUnique.mockResolvedValue({
        id: 'cc-1',
        deletedAt: null,
        customerId: 'cu-1',
      });
      prisma.creditCheck.update.mockResolvedValue({ id: 'cc-1' });

      await makeService(prisma).updateWithAiFields('cc-1', {});

      expect(prisma.creditCheck.update.mock.calls[0][0].data).toEqual({});
    });

    it('treats falsy-but-non-null values (0, empty string, empty array) as present', async () => {
      const prisma = makePrisma();
      prisma.creditCheck.findUnique.mockResolvedValue({
        id: 'cc-1',
        deletedAt: null,
        customerId: 'cu-1',
      });
      prisma.creditCheck.update.mockResolvedValue({ id: 'cc-1' });

      await makeService(prisma).updateWithAiFields('cc-1', {
        salaryVerified: 0,
        employerName: '',
        salarySlipFiles: [],
      });

      const data = prisma.creditCheck.update.mock.calls[0][0].data;
      expect(Object.keys(data).sort()).toEqual(['employerName', 'salarySlipFiles', 'salaryVerified']);
      expect(data.salaryVerified).toBe(0);
      expect(data.employerName).toBe('');
      expect(data.salarySlipFiles).toEqual([]);
    });

    it('returns the object produced by prisma.creditCheck.update', async () => {
      const prisma = makePrisma();
      prisma.creditCheck.findUnique.mockResolvedValue({
        id: 'cc-1',
        deletedAt: null,
        customerId: 'cu-1',
      });
      const updated = { id: 'cc-1', salaryVerified: 25000 };
      prisma.creditCheck.update.mockResolvedValue(updated);

      const result = await makeService(prisma).updateWithAiFields('cc-1', {
        salaryVerified: 25000,
      });

      expect(result).toBe(updated);
    });
  });

  describe('salaryPayDay customer side-effect', () => {
    it('also updates customer.salaryPayDay on the customerId when provided', async () => {
      const prisma = makePrisma();
      prisma.creditCheck.findUnique.mockResolvedValue({
        id: 'cc-1',
        deletedAt: null,
        customerId: 'cu-42',
      });
      prisma.creditCheck.update.mockResolvedValue({ id: 'cc-1' });

      await makeService(prisma).updateWithAiFields('cc-1', { salaryPayDay: 25 });

      expect(prisma.customer.update).toHaveBeenCalledTimes(1);
      expect(prisma.customer.update.mock.calls[0][0]).toEqual({
        where: { id: 'cu-42' },
        data: { salaryPayDay: 25 },
      });
      // and it flows into the creditCheck update too
      expect(prisma.creditCheck.update.mock.calls[0][0].data.salaryPayDay).toBe(25);
    });

    it('does NOT touch customer.update when salaryPayDay is omitted', async () => {
      const prisma = makePrisma();
      prisma.creditCheck.findUnique.mockResolvedValue({
        id: 'cc-1',
        deletedAt: null,
        customerId: 'cu-42',
      });
      prisma.creditCheck.update.mockResolvedValue({ id: 'cc-1' });

      await makeService(prisma).updateWithAiFields('cc-1', { salaryVerified: 25000 });

      expect(prisma.customer.update).not.toHaveBeenCalled();
    });
  });
});

describe('CreditCheckService.getAutoScore', () => {
  it('persists the auto score and returns the calculateRiskScore result verbatim', async () => {
    const prisma = makePrisma();
    prisma.creditCheck.update.mockResolvedValue({ id: 'cc-1' });
    const svc = makeService(prisma);

    const riskResult = {
      score: 72,
      riskLevel: 'MEDIUM',
      recommendation: 'ควรพิจารณาเพิ่มเติม',
      factors: [{ name: 'อายุ', weight: 15, score: 100, detail: 'ok' }],
    };
    // getAutoScore + calculateRiskScore both live on the internally-constructed
    // CreditCheckRiskService sub-service (svc.risk); getAutoScore resolves its
    // calculateRiskScore dependency through that same instance.
    const spy = jest
      .spyOn(svc.risk as unknown as { calculateRiskScore: (id: string) => Promise<typeof riskResult> }, 'calculateRiskScore')
      .mockResolvedValue(riskResult);

    const result = await svc.getAutoScore('cc-1');

    expect(spy).toHaveBeenCalledWith('cc-1');
    expect(result).toBe(riskResult);

    const args = prisma.creditCheck.update.mock.calls[0][0];
    expect(args.where).toEqual({ id: 'cc-1' });
    expect(args.data.aiScore).toBe(72);
    expect(args.data.aiSummary).toContain('72/100');
    expect(args.data.aiSummary).toContain('(MEDIUM)');
    expect(args.data.aiRecommendation).toBe('ควรพิจารณาเพิ่มเติม');
    expect(args.data.aiAnalysis).toEqual({
      autoScore: true,
      factors: riskResult.factors,
    });
  });
});

describe('CreditCheckService.findAll', () => {
  type SummaryRow = { status: string; aiScore: number | null };

  type FindManyArgs = {
    where?: Record<string, unknown>;
    skip?: number;
    distinct?: string[];
    select?: Record<string, unknown>;
  };

  const setup = (opts: {
    data?: unknown[];
    total: number;
    summary: SummaryRow[];
    /** ผู้สมัครกลุ่มรอยืนยัน (credit-queue.ts) และใบ FULL ล่าสุดของลูกค้าเหล่านั้น */
    candidates?: Array<{ id: string; customerId: string }>;
    latest?: Array<{ id: string }>;
    awaitingConfirm?: number;
    overdue?: number;
  }): { prisma: MockPrisma; svc: CreditCheckService } => {
    const prisma = makePrisma();
    // findAll ค้น findMany สี่แบบ — แยกจากรูปของคำค้น ไม่พึ่งลำดับการเรียก
    prisma.creditCheck.findMany.mockImplementation(async (args: FindManyArgs) => {
      if (args.distinct) return opts.latest ?? [];
      if (args.select?.customerId) return opts.candidates ?? [];
      if (args.skip !== undefined) return opts.data ?? [];
      return opts.summary;
    });
    // Promise.all order: count(total) -> count(awaitingConfirm) -> count(overdue)
    prisma.creditCheck.count
      .mockResolvedValueOnce(opts.total)
      .mockResolvedValueOnce(opts.awaitingConfirm ?? 0)
      .mockResolvedValueOnce(opts.overdue ?? 0);
    return { prisma, svc: makeService(prisma) };
  };

  const findManyArgs = (prisma: MockPrisma): FindManyArgs[] =>
    prisma.creditCheck.findMany.mock.calls.map((c) => c[0]);
  const listQuery = (prisma: MockPrisma) => findManyArgs(prisma).find((a) => a.skip !== undefined)!;
  const summaryQuery = (prisma: MockPrisma) => findManyArgs(prisma).find((a) => a.select?.aiScore)!;

  it('returns the full response shape with summary subtotals', async () => {
    const dataPage = [{ id: 'cc-1' }, { id: 'cc-2' }];
    const summary: SummaryRow[] = [
      { status: 'PENDING', aiScore: 80 },
      { status: 'MANUAL_REVIEW', aiScore: 51 },
      { status: 'APPROVED', aiScore: null },
      { status: 'REJECTED', aiScore: 40 },
    ];
    const { svc } = setup({ data: dataPage, total: 4, summary });

    const res = await svc.findAll({});

    expect(res.data).toEqual([
      { id: 'cc-1', awaitingConfirm: false },
      { id: 'cc-2', awaitingConfirm: false },
    ]);
    expect(res.total).toBe(4);
    expect(res.page).toBe(1);
    expect(res.limit).toBe(50);
    expect(res.totalPages).toBe(1); // ceil(4/50)
    expect(res.summary).toEqual({
      totalCount: 4,
      pendingCount: 2, // PENDING + MANUAL_REVIEW
      approvedCount: 1,
      rejectedCount: 1,
      avgScore: 57, // mean(80,51,40) = 57 -> round 57
      awaitingConfirmCount: 0,
      overdueCount: 0,
      overdueDays: 2, // ไม่มีค่าตั้ง (mock ไม่มี systemConfig) = ค่าตั้งต้น
    });
  });

  it('avgScore rounds the mean of only scored items (null aiScore excluded)', async () => {
    // scores [80, 51, null] -> mean(80, 51) = 65.5 -> Math.round -> 66
    const summary: SummaryRow[] = [
      { status: 'PENDING', aiScore: 80 },
      { status: 'APPROVED', aiScore: 51 },
      { status: 'REJECTED', aiScore: null },
    ];
    const { svc } = setup({ total: 3, summary });

    const res = await svc.findAll({});

    expect(res.summary.avgScore).toBe(66);
    expect(res.summary.pendingCount).toBe(1);
    expect(res.summary.approvedCount).toBe(1);
    expect(res.summary.rejectedCount).toBe(1);
  });

  it('preserves a measured zero score', async () => {
    const { svc } = setup({ total: 1, summary: [{ status: 'REJECTED', aiScore: 0 }] });
    expect((await svc.findAll({})).summary.avgScore).toBe(0);
  });

  it('avgScore is null when there are no scored items', async () => {
    const summary: SummaryRow[] = [
      { status: 'PENDING', aiScore: null },
      { status: 'APPROVED', aiScore: null },
    ];
    const { svc } = setup({ total: 2, summary });

    const res = await svc.findAll({});

    expect(res.summary.avgScore).toBeNull();
  });

  it('avgScore is null when the summary set is entirely empty', async () => {
    const { svc } = setup({ total: 0, summary: [] });

    const res = await svc.findAll({});

    expect(res.summary).toEqual({
      totalCount: 0,
      pendingCount: 0,
      approvedCount: 0,
      rejectedCount: 0,
      avgScore: null,
      awaitingConfirmCount: 0,
      overdueCount: 0,
      overdueDays: 2,
    });
    expect(res.totalPages).toBe(0); // ceil(0/50)
  });

  it('summary cards ignore the status filter (the queue opens on MANUAL_REVIEW) but keep search', async () => {
    const { prisma, svc } = setup({ total: 0, summary: [] });

    await svc.findAll({ status: 'MANUAL_REVIEW', search: 'สมชาย' });

    const list = listQuery(prisma);
    const cards = summaryQuery(prisma);
    expect(list.where!.status).toBe('MANUAL_REVIEW');
    // Filtering the cards by status zeroes every card except the selected one.
    expect(cards.where!.status).toBeUndefined();
    expect(cards.where!.customer).toEqual(list.where!.customer);
    expect(cards.where!.deletedAt).toBeNull();
    // total drives pagination, so it still follows the list filter
    expect(prisma.creditCheck.count.mock.calls[0][0].where.status).toBe('MANUAL_REVIEW');
  });

  it('clamps a too-large limit to 200 and computes totalPages off the clamp', async () => {
    const { svc } = setup({ total: 250, summary: [] });

    const res = await svc.findAll({ limit: 500 });

    expect(res.limit).toBe(200); // min(500, 200)
    expect(res.page).toBe(1);
    expect(res.totalPages).toBe(2); // ceil(250/200)
  });

  it('honours an explicit page and a within-bounds limit (skip/take wiring)', async () => {
    const { prisma, svc } = setup({ total: 30, summary: [] });

    const res = await svc.findAll({ page: 2, limit: 10 });

    expect(res.page).toBe(2);
    expect(res.limit).toBe(10);
    expect(res.totalPages).toBe(3); // ceil(30/10)

    // the data page query gets skip/take wired from page+limit
    const dataQuery = listQuery(prisma) as FindManyArgs & { take?: number };
    expect(dataQuery.skip).toBe(10); // (2 - 1) * 10
    expect(dataQuery.take).toBe(10);
  });

  it('NEEDS_DECISION: กรองด้วยนิยามคิว เรียงเก่าก่อน และการ์ดยังนับทุกสถานะ', async () => {
    const { prisma, svc } = setup({
      total: 0,
      summary: [],
      candidates: [{ id: 'ai-1', customerId: 'cust-1' }],
      latest: [{ id: 'ai-1' }],
    });

    await svc.findAll({ status: 'NEEDS_DECISION', search: 'สมชาย' });

    const list = listQuery(prisma) as FindManyArgs & { orderBy?: unknown };
    const cards = summaryQuery(prisma);
    expect(list.where!.status).toBeUndefined();
    expect(list.where!.AND).toEqual([needsDecisionWhere(['ai-1'])]);
    expect(list.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
    expect(cards.where!.AND).toBeUndefined();
    expect(cards.where!.customer).toEqual(list.where!.customer);
    expect(prisma.creditCheck.count.mock.calls[0][0].where.AND).toEqual([needsDecisionWhere(['ai-1'])]);
  });

  it('ตัวกรองอื่นเรียงใหม่ก่อนเหมือนเดิม', async () => {
    const { prisma, svc } = setup({ total: 0, summary: [] });

    await svc.findAll({ status: 'MANUAL_REVIEW' });

    expect((listQuery(prisma) as FindManyArgs & { orderBy?: unknown }).orderBy).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('ติดป้าย awaitingConfirm ต่อแถวจากชุดเดียวกับตัวกรอง', async () => {
    const approved = { status: 'APPROVED', contractId: null };
    const { svc } = setup({
      data: [
        { id: 'ai-1', ...approved },
        { id: 'ready', ...approved },
        // อยู่ในชุดเลข แต่ผูกสัญญาไปแล้วระหว่างที่โหลดชุดเลขกับรายการ
        { id: 'ai-2', status: 'APPROVED', contractId: 'contract-1' },
      ],
      total: 3,
      summary: [],
      candidates: [
        { id: 'ai-1', customerId: 'cust-1' },
        { id: 'ai-2', customerId: 'cust-2' },
      ],
      latest: [{ id: 'ai-1' }, { id: 'ai-2' }],
    });

    const res = await svc.findAll({});

    expect(res.data.map((row) => row.awaitingConfirm)).toEqual([true, false, false]);
  });

  it('นับกลุ่มรอยืนยันและรายที่รอเกินเกณฑ์ ด้วยตัวกรองของการ์ด', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T02:25:00.000Z'));
    try {
      const { prisma, svc } = setup({
        total: 0,
        summary: [],
        candidates: [{ id: 'ai-1', customerId: 'cust-1' }],
        latest: [{ id: 'ai-1' }],
        awaitingConfirm: 3,
        overdue: 2,
      });

      const res = await svc.findAll({ search: 'สมชาย' });

      const [, awaitingCall, overdueCall] = prisma.creditCheck.count.mock.calls.map((c) => c[0]);
      const cardsWhere = summaryQuery(prisma).where;
      expect(awaitingCall.where).toEqual({ AND: [cardsWhere, awaitingConfirmWhere(['ai-1'])] });
      expect(overdueCall.where).toEqual({
        AND: [
          cardsWhere,
          needsDecisionWhere(['ai-1']),
          { createdAt: { lte: new Date('2026-11-29T02:25:00.000Z') } },
        ],
      });
      expect(res.summary).toMatchObject({ awaitingConfirmCount: 3, overdueCount: 2, overdueDays: 2 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('เกณฑ์วันมาจาก SystemConfig', async () => {
    const { prisma, svc } = setup({ total: 0, summary: [] });
    (prisma as unknown as { systemConfig: { findFirst: jest.Mock } }).systemConfig = {
      findFirst: jest.fn().mockResolvedValue({ value: '5' }),
    };

    const res = await svc.findAll({});

    expect(res.summary.overdueDays).toBe(5);
  });
});
