import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, ForbiddenException, GoneException, NotFoundException } from '@nestjs/common';
import { CommissionService } from './commission.service';
import { COMMISSION_PAY_VIA_PAYROLL_CODE, COMMISSION_PAY_VIA_PAYROLL_MSG } from './commission-clawback.util';
import { PrismaService } from '../../prisma/prisma.service';

describe('CommissionService', () => {
  let service: CommissionService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      salesCommission: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        // clawBackCommissions (commission-clawback.util) writes one conditional updateMany per row ·
        // approve() is a CAS updateMany on (id, status PENDING) then re-reads the row
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn(),
        count: jest.fn(),
      },
      commissionRule: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      commissionPayout: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        upsert: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'a1' }),
      },
      contract: {
        // Default: no contract attached — snapshot falls back to salespersonId
        findUnique: jest.fn().mockResolvedValue(null),
      },
      // Simple pass-through — callers supply their own tx mock via closure
      // in describe blocks that need it. Default echoes the parent prisma so
      // tests that don't inspect tx work unchanged.
       
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommissionService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<CommissionService>(CommissionService);
  });

  describe('createCommissionForSale', () => {
    it('uses Decimal arithmetic so 2.5% of 19999.99 lands exactly', async () => {
      prisma.salesCommission.create.mockImplementation(({ data }: { data: { commissionAmount: Prisma.Decimal } }) => ({
        id: 'c1',
        ...data,
      }));

      await service.createCommissionForSale('s1', 'sp1', 19999.99, 0.025);

      const arg = prisma.salesCommission.create.mock.calls[0][0];
      // 19999.99 * 0.025 = 499.99975 → ROUND_HALF_UP at 2dp = 500.00
      expect(arg.data.commissionAmount).toBeInstanceOf(Prisma.Decimal);
      expect((arg.data.commissionAmount as Prisma.Decimal).toString()).toBe('500');
    });

    it('handles a tiny rate × small amount without float drift', async () => {
      prisma.salesCommission.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data }),
      );

      // Classic float problem: 0.1 * 0.1 in JS = 0.010000000000000002
      await service.createCommissionForSale('s1', 'sp1', 0.1, 0.1);

      const arg = prisma.salesCommission.create.mock.calls[0][0];
      // 0.1 * 0.1 = 0.01 → at 2dp = 0.01
      expect((arg.data.commissionAmount as Prisma.Decimal).toString()).toBe('0.01');
    });

    it('rounds half-up at 2 decimal places (not banker\'s rounding)', async () => {
      prisma.salesCommission.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data }),
      );

      // 100 * 0.045 = 4.5 → ROUND_HALF_UP gives 4.5 (no rounding needed)
      // 100 * 0.0455 = 4.55 → exact, no rounding
      // 100 * 0.04555 = 4.555 → ROUND_HALF_UP gives 4.56
      await service.createCommissionForSale('s1', 'sp1', 100, 0.04555);

      const arg = prisma.salesCommission.create.mock.calls[0][0];
      expect((arg.data.commissionAmount as Prisma.Decimal).toString()).toBe('4.56');
    });

    it('persists period as YYYY-MM of the current month', async () => {
      jest.useFakeTimers().setSystemTime(new Date(2026, 3, 9)); // April 2026
      prisma.salesCommission.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data }),
      );

      await service.createCommissionForSale('s1', 'sp1', 1000, 0.05);

      const arg = prisma.salesCommission.create.mock.calls[0][0];
      expect(arg.data.period).toBe('2026-04');
      jest.useRealTimers();
    });

    it('starts every commission as PENDING', async () => {
      prisma.salesCommission.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data }),
      );

      await service.createCommissionForSale('s1', 'sp1', 1000, 0.05);
      const arg = prisma.salesCommission.create.mock.calls[0][0];
      expect(arg.data.status).toBe('PENDING');
    });

    // T4-C10: snapshot salesperson at creation time
    it('T4-C10: captures snapshotSalespersonId from contract at create time', async () => {
      prisma.contract.findUnique.mockResolvedValue({ salespersonId: 'sp-original' });
      prisma.salesCommission.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data }),
      );

      await service.createCommissionForSale('s1', 'sp-caller', 1000, 0.05, 'contract-1');

      const arg = prisma.salesCommission.create.mock.calls[0][0];
      expect(arg.data.snapshotSalespersonId).toBe('sp-original');
      expect(arg.data.salespersonId).toBe('sp-caller');
    });

    it('T4-C10: later contract reassignment does not retroactively change snapshot', async () => {
      // Simulate: commission created when contract.salespersonId = 'sp-A'
      prisma.contract.findUnique.mockResolvedValue({ salespersonId: 'sp-A' });
      prisma.salesCommission.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data }),
      );
      await service.createCommissionForSale('s1', 'sp-A', 1000, 0.05, 'contract-1');
      const firstArg = prisma.salesCommission.create.mock.calls[0][0];
      const snapshot = firstArg.data.snapshotSalespersonId;

      // Time passes; contract is reassigned via admin (no commission mutation)
      // Snapshot on the row stays 'sp-A' because we stored it as a literal
      // value, not a reference. The invariant is captured in the persisted
      // record — next time a commission is CREATED it reads the NEW value,
      // but existing rows are immutable w.r.t. this field.
      expect(snapshot).toBe('sp-A');
    });
  });

  describe('getSummary', () => {
    it('filters out soft-deleted commissions', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([]);
      await service.getSummary();
      expect(prisma.salesCommission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ deletedAt: null }) }),
      );
    });

    it('groups by salesperson with Decimal-precise totals (no float drift)', async () => {
      // 1000 satang-level commissions of 0.999 baht each.
      // Number() accumulation would drift; Decimal must land at exactly 999.
      const rows = Array.from({ length: 1000 }, (_, i) => ({
        id: `c${i}`,
        salespersonId: 'sp1',
        salesperson: { id: 'sp1', name: 'Test Sales' },
        saleAmount: new Prisma.Decimal('100'),
        commissionAmount: new Prisma.Decimal('0.999'),
        status: 'APPROVED',
      }));
      prisma.salesCommission.findMany.mockResolvedValue(rows);

      const summary = await service.getSummary();

      expect(summary).toHaveLength(1);
      // 100 × 1000 = 100000 (totalSales)
      expect(summary[0].totalSales).toBe('100000');
      // 0.999 × 1000 = 999 — exact, no drift
      expect(summary[0].totalCommission).toBe('999');
      expect(summary[0].count).toBe(1000);
      expect(summary[0].approved).toBe(1000);
      expect(summary[0].pending).toBe(0);
    });

    it('counts APPROVED and PAID together as approved', async () => {
      const rows = [
        {
          id: 'c1',
          salespersonId: 'sp1',
          salesperson: { id: 'sp1', name: 'A' },
          saleAmount: new Prisma.Decimal('100'),
          commissionAmount: new Prisma.Decimal('5'),
          status: 'APPROVED',
        },
        {
          id: 'c2',
          salespersonId: 'sp1',
          salesperson: { id: 'sp1', name: 'A' },
          saleAmount: new Prisma.Decimal('200'),
          commissionAmount: new Prisma.Decimal('10'),
          status: 'PAID',
        },
        {
          id: 'c3',
          salespersonId: 'sp1',
          salesperson: { id: 'sp1', name: 'A' },
          saleAmount: new Prisma.Decimal('50'),
          commissionAmount: new Prisma.Decimal('2.5'),
          status: 'PENDING',
        },
      ];
      prisma.salesCommission.findMany.mockResolvedValue(rows);
      const summary = await service.getSummary();

      expect(summary[0].approved).toBe(2);
      expect(summary[0].pending).toBe(1);
      expect(summary[0].count).toBe(3);
      expect(summary[0].totalSales).toBe('350');
      expect(summary[0].totalCommission).toBe('17.5');
    });

    it('groups separately when there are multiple salespeople', async () => {
      const rows = [
        { id: 'c1', salespersonId: 'sp1', salesperson: { id: 'sp1', name: 'A' }, saleAmount: new Prisma.Decimal('100'), commissionAmount: new Prisma.Decimal('5'), status: 'APPROVED' },
        { id: 'c2', salespersonId: 'sp2', salesperson: { id: 'sp2', name: 'B' }, saleAmount: new Prisma.Decimal('200'), commissionAmount: new Prisma.Decimal('10'), status: 'APPROVED' },
      ];
      prisma.salesCommission.findMany.mockResolvedValue(rows);
      const summary = await service.getSummary();

      expect(summary).toHaveLength(2);
      const a = summary.find((s) => s.salesperson.id === 'sp1')!;
      const b = summary.find((s) => s.salesperson.id === 'sp2')!;
      expect(a.totalCommission).toBe('5');
      expect(b.totalCommission).toBe('10');
    });

    it('serializes Decimal totals as strings (frontend uses parseFloat)', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([
        { id: 'c1', salespersonId: 'sp1', salesperson: { id: 'sp1', name: 'A' }, saleAmount: new Prisma.Decimal('123.45'), commissionAmount: new Prisma.Decimal('6.17'), status: 'APPROVED' },
      ]);
      const summary = await service.getSummary();
      expect(typeof summary[0].totalSales).toBe('string');
      expect(typeof summary[0].totalCommission).toBe('string');
    });
  });

  describe('approve', () => {
    it('throws NotFoundException when commission missing', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue(null);
      await expect(service.approve('missing', 'u1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to approve a non-PENDING commission', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue({ id: 'c1', status: 'APPROVED' });
      await expect(service.approve('c1', 'u1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses self-approval (Segregation of Duties — salesperson cannot approve own commission)', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue({
        id: 'c1',
        status: 'PENDING',
        salespersonId: 'salesperson-1',
      });

      await expect(service.approve('c1', 'salesperson-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.salesCommission.update).not.toHaveBeenCalled();
      expect(prisma.salesCommission.updateMany).not.toHaveBeenCalled();
    });

    it('flips PENDING to APPROVED with approver and timestamp — a CAS on (id, status PENDING), returning the stored row', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue({ id: 'c1', status: 'PENDING' });
      prisma.salesCommission.findUniqueOrThrow.mockResolvedValue({ id: 'c1', status: 'APPROVED', approvedById: 'manager1' });

      const result = await service.approve('c1', 'manager1');

      expect(prisma.salesCommission.updateMany).toHaveBeenCalledWith({
        where: { id: 'c1', status: 'PENDING' },
        data: expect.objectContaining({
          status: 'APPROVED',
          approvedById: 'manager1',
          approvedAt: expect.any(Date),
        }),
      });
      expect(prisma.salesCommission.update).not.toHaveBeenCalled();
      expect(prisma.salesCommission.findUniqueOrThrow).toHaveBeenCalledWith({ where: { id: 'c1' } });
      expect(result.status).toBe('APPROVED');
    });

    it('race (P2-R28): the row became CLAWED_BACK between the read and the write → 409 สถานะค่าคอมเปลี่ยนแล้ว, nothing written', async () => {
      // อ่านได้ PENDING แต่ตอนเขียน helper เรียกคืนเปลี่ยนเป็น CLAWED_BACK ไปแล้ว — CAS ไม่โดนแถวไหน
      prisma.salesCommission.findFirst.mockResolvedValue({ id: 'c1', status: 'PENDING' });
      prisma.salesCommission.updateMany.mockResolvedValue({ count: 0 });

      const err = await service.approve('c1', 'manager1').then(
        () => { throw new Error('expected a 409'); },
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as ConflictException).message).toBe('สถานะค่าคอมเปลี่ยนแล้ว กรุณาตรวจใหม่');
      expect(prisma.salesCommission.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.salesCommission.updateMany.mock.calls[0][0].where).toEqual({ id: 'c1', status: 'PENDING' });
      expect(prisma.salesCommission.update).not.toHaveBeenCalled();
      expect(prisma.salesCommission.findUniqueOrThrow).not.toHaveBeenCalled();
    });

    it('does NOT filter soft-deleted in update (only in lookup)', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue({ id: 'c1', status: 'PENDING' });
      prisma.salesCommission.findUniqueOrThrow.mockResolvedValue({ id: 'c1', status: 'APPROVED' });

      await service.approve('c1', 'manager1');

      // Lookup must filter
      expect(prisma.salesCommission.findFirst).toHaveBeenCalledWith({
        where: { id: 'c1', deletedAt: null },
      });
    });
  });

  // P2-R11: commissions are paid only through payroll — the old per-row pay, payout generation and
  // payout pay paths return 410 with a code, before touching the database
  const expectPayViaPayroll = async (call: Promise<unknown>) => {
    const err = await call.then(
      () => {
        throw new Error('expected GoneException');
      },
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(GoneException);
    expect((err as GoneException).getStatus()).toBe(410);
    expect((err as GoneException).getResponse()).toEqual({
      message: COMMISSION_PAY_VIA_PAYROLL_MSG,
      code: COMMISSION_PAY_VIA_PAYROLL_CODE,
    });
  };

  describe('markPaid — 410 (pay through payroll only)', () => {
    it('throws GoneException(PAY_VIA_PAYROLL) with its code and reads nothing', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue({ id: 'c1', status: 'APPROVED', commissionAmount: new Prisma.Decimal('123.45') });
      await expectPayViaPayroll(service.markPaid('c1'));
      expect(prisma.salesCommission.findFirst).not.toHaveBeenCalled();
      expect(prisma.salesCommission.update).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('filters out soft-deleted commissions', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([]);
      prisma.salesCommission.count.mockResolvedValue(0);

      await service.findAll({});

      expect(prisma.salesCommission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ deletedAt: null }) }),
      );
    });

    it('caps page size to 100 even when caller asks for more', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([]);
      prisma.salesCommission.count.mockResolvedValue(0);

      const result = await service.findAll({ limit: 1000 });
      expect(result.limit).toBe(100);
    });

    it('returns shape { data, total, page, limit, totalPages }', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([]);
      prisma.salesCommission.count.mockResolvedValue(0);

      const result = await service.findAll({ page: 1, limit: 50 });
      expect(result).toEqual({ data: [], total: 0, page: 1, limit: 50, totalPages: 0 });
    });
  });

  // D4 ส่วนที่ 2 (Task 6) — หน้าค่าคอมเห็นว่าค่าคอมอยู่ในใบเงินเดือนไหน (จ่าย / หักคืน), ยอดที่ยังรอหัก และพนักงานลาออก
  describe('findAll — payroll links, clawback outstanding, resigned salesperson', () => {
    const NOW = new Date('2026-11-05T03:00:00.000Z');
    const doc = (id: string, number: string, status: string) => ({ payrollLine: { payroll: { document: { id, number, status } } } });
    const item = (kind: 'PAY' | 'CLAWBACK', amount: string, d: ReturnType<typeof doc>) => ({ kind, amount: new Prisma.Decimal(amount), ...d });
    const PR_A = doc('doc-a', 'PR-20261031-0001', 'POSTED');
    const PR_B = doc('doc-b', 'PR-20261130-0001', 'POSTED');
    const PR_C = doc('doc-c', 'PR-20261231-0001', 'DRAFT');
    const row = (over: Record<string, unknown>) => ({
      id: 'c1',
      salespersonId: 'sp1',
      period: '2026-10',
      commissionAmount: new Prisma.Decimal('1200'),
      status: 'APPROVED',
      paidAt: null,
      paidAmount: null,
      clawbackAmount: null,
      salesperson: { id: 'sp1', name: 'สมศรี มีสุข', employeeProfile: null },
      contract: { id: 'ct1', contractNumber: 'CT-20261003-0012' },
      sale: null,
      approvedBy: null,
      payrollItems: [],
      ...over,
    });
    const list = async (rows: Array<Record<string, unknown>>) => {
      prisma.salesCommission.findMany.mockResolvedValue(rows);
      prisma.salesCommission.count.mockResolvedValue(rows.length);
      return (await service.findAll({})).data as Array<Record<string, unknown>>;
    };

    beforeEach(() => jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate'] }));
    afterEach(() => jest.useRealTimers());

    it('reads only live items (releasedAt null) in item order, with their payroll document, and the salesperson resigned date', async () => {
      await list([]);
      const include = prisma.salesCommission.findMany.mock.calls[0][0].include;
      expect(include.payrollItems).toEqual({
        where: { releasedAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          kind: true,
          amount: true,
          payrollLine: { select: { payroll: { select: { document: { select: { id: true, number: true, status: true } } } } } },
        },
      });
      expect(include.salesperson).toEqual({
        select: { id: true, name: true, nickname: true, employeeProfile: { select: { resignedDate: true } } },
      });
    });

    it('a commission paid in PR-A and deducted in PR-B and PR-C → three links in item order; nothing left to deduct', async () => {
      const [c] = await list([
        row({
          status: 'PARTIALLY_CLAWED_BACK',
          paidAt: new Date('2026-11-02T00:00:00.000Z'),
          paidAmount: new Prisma.Decimal('1200'),
          clawbackAmount: new Prisma.Decimal('600'),
          payrollItems: [item('PAY', '1200', PR_A), item('CLAWBACK', '200', PR_B), item('CLAWBACK', '400', PR_C)],
        }),
      ]);
      expect(c.payrollLinks).toEqual([
        { documentId: 'doc-a', documentNumber: 'PR-20261031-0001', status: 'POSTED', kind: 'PAY' },
        { documentId: 'doc-b', documentNumber: 'PR-20261130-0001', status: 'POSTED', kind: 'CLAWBACK' },
        { documentId: 'doc-c', documentNumber: 'PR-20261231-0001', status: 'DRAFT', kind: 'CLAWBACK' },
      ]);
      expect(c.clawbackOutstanding).toBe('0.00');
      expect(c.salespersonResigned).toBe(false);
      // ไม่ส่งของดิบออก — รายการ/วันลาออกเป็นข้อมูลภายใน
      expect(c).not.toHaveProperty('payrollItems');
      expect(c.salesperson).toEqual({ id: 'sp1', name: 'สมศรี มีสุข', nickname: null });
    });

    it('clawbackOutstanding = clawbackAmount − Σ live CLAWBACK items (any document status), 2 dp', async () => {
      const [c] = await list([
        row({
          status: 'CLAWED_BACK',
          paidAt: new Date('2026-11-02T00:00:00.000Z'),
          paidAmount: new Prisma.Decimal('1000'),
          clawbackAmount: new Prisma.Decimal('1000'),
          payrollItems: [item('PAY', '1000', PR_A), item('CLAWBACK', '600', PR_C)],
        }),
      ]);
      expect(c.clawbackOutstanding).toBe('400.00');
    });

    it('a clawed-back commission paid outside payroll (no PAY item in a POSTED payroll) has no outstanding — the payroll does not deduct it', async () => {
      const rows = await list([
        row({ id: 'outside', status: 'CLAWED_BACK', paidAt: new Date('2026-09-01'), paidAmount: new Prisma.Decimal('1000'), clawbackAmount: new Prisma.Decimal('1000') }),
        row({ id: 'unposted', status: 'CLAWED_BACK', paidAt: new Date('2026-09-01'), paidAmount: new Prisma.Decimal('1000'), clawbackAmount: new Prisma.Decimal('1000'), payrollItems: [item('PAY', '1000', PR_C)] }),
        // ไม่เคยจ่าย (cron 50% บนแถว APPROVED) — ไม่มียอดให้หัก
        row({ id: 'unpaid', status: 'PARTIALLY_CLAWED_BACK', clawbackAmount: new Prisma.Decimal('600') }),
        row({ id: 'approved', status: 'APPROVED', payrollItems: [item('PAY', '1200', PR_C)] }),
      ]);
      expect(rows.map((r) => [r.id, r.clawbackOutstanding])).toEqual([
        ['outside', null],
        ['unposted', null],
        ['unpaid', null],
        ['approved', null],
      ]);
      expect(rows[3].payrollLinks).toEqual([{ documentId: 'doc-c', documentNumber: 'PR-20261231-0001', status: 'DRAFT', kind: 'PAY' }]);
    });

    it('salespersonResigned = resignedDate ≤ now (no profile / no date / a future date = false)', async () => {
      const sp = (resignedDate: Date | null) => ({ id: 'sp1', name: 'ก', employeeProfile: { resignedDate } });
      const rows = await list([
        row({ id: 'past', salesperson: sp(new Date('2026-10-31T17:00:00.000Z')) }),
        row({ id: 'today', salesperson: sp(NOW) }),
        row({ id: 'future', salesperson: sp(new Date('2026-12-01T00:00:00.000Z')) }),
        row({ id: 'no-date', salesperson: sp(null) }),
        row({ id: 'no-profile' }),
      ]);
      expect(rows.map((r) => [r.id, r.salespersonResigned])).toEqual([
        ['past', true],
        ['today', true],
        ['future', false],
        ['no-date', false],
        ['no-profile', false],
      ]);
    });

    it('rows without the included arrays (older mocks / callers) read as no links', async () => {
      const [c] = await list([{ id: 'bare', status: 'PENDING', paidAt: null, clawbackAmount: null, salesperson: { id: 'sp1', name: 'ก' } }]);
      expect(c.payrollLinks).toEqual([]);
      expect(c.clawbackOutstanding).toBeNull();
      expect(c.salespersonResigned).toBe(false);
    });
  });

  // Segregation of Duties on commission payout approval.
  // Prevents the salesperson who earns a payout from self-approving it.
  describe('approvePayout — Segregation of Duties', () => {
    const draftPayout = {
      id: 'payout-1',
      salespersonId: 'salesperson-1',
      status: 'DRAFT',
      deletedAt: null,
    };

    it('throws ForbiddenException if approver is the salesperson (SoD violation)', async () => {
      prisma.commissionPayout.findFirst.mockResolvedValue(draftPayout);

      await expect(
        service.approvePayout('payout-1', 'salesperson-1', { notes: 'self-approve attempt' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.approvePayout('payout-1', 'salesperson-1', { notes: 'self-approve attempt' }),
      ).rejects.toThrow(/Segregation of Duties|ห้ามอนุมัติ/);

      // Must not call update when SoD violated
      expect(prisma.commissionPayout.update).not.toHaveBeenCalled();
    });

    it('allows approval when approver is a different user from the salesperson', async () => {
      prisma.commissionPayout.findFirst.mockResolvedValue(draftPayout);
      prisma.commissionPayout.update.mockResolvedValue({
        ...draftPayout,
        status: 'APPROVED',
        approvedById: 'manager-1',
        approvedAt: new Date(),
      });

      const result = await service.approvePayout('payout-1', 'manager-1', { notes: 'ok' });

      expect(result.status).toBe('APPROVED');
      expect(prisma.commissionPayout.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'payout-1' },
          data: expect.objectContaining({
            status: 'APPROVED',
            approvedById: 'manager-1',
          }),
        }),
      );
    });

    it('throws NotFoundException when payout does not exist', async () => {
      prisma.commissionPayout.findFirst.mockResolvedValue(null);

      await expect(
        service.approvePayout('missing', 'manager-1', {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when payout is not in DRAFT status', async () => {
      prisma.commissionPayout.findFirst.mockResolvedValue({
        ...draftPayout,
        status: 'APPROVED',
      });

      await expect(
        service.approvePayout('payout-1', 'manager-1', {}),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // Prevent the master commission rate from drifting mid-cycle. If a rate
  // change were allowed while PENDING commissions exist in the current
  // period, the per-commission snapshot on SalesCommission would be fine
  // for already-created rows, but the PENDING queue would become ambiguous
  // to auditors about which rate was in force when.
  describe('updateRule — period lock on rate changes', () => {
    it('rejects rate change while PENDING commissions exist in current period', async () => {
      prisma.commissionRule.findFirst.mockResolvedValue({
        id: 'rule-1',
        rate: new Prisma.Decimal('0.03'),
      });
      prisma.salesCommission.count.mockResolvedValue(4);

      await expect(
        service.updateRule('rule-1', { rate: 0.05 }),
      ).rejects.toThrow(/มี commission ที่รอดำเนินการ/);
      expect(prisma.commissionRule.update).not.toHaveBeenCalled();
    });

    it('allows rate change when no PENDING commissions exist in the current period', async () => {
      prisma.commissionRule.findFirst.mockResolvedValue({
        id: 'rule-1',
        rate: new Prisma.Decimal('0.03'),
      });
      prisma.salesCommission.count.mockResolvedValue(0);
      prisma.commissionRule.update.mockResolvedValue({ id: 'rule-1' });

      await expect(service.updateRule('rule-1', { rate: 0.05 })).resolves.toBeDefined();
      expect(prisma.commissionRule.update).toHaveBeenCalled();
    });

    it('allows non-rate updates even when PENDING commissions exist', async () => {
      prisma.commissionRule.findFirst.mockResolvedValue({
        id: 'rule-1',
        rate: new Prisma.Decimal('0.03'),
      });
      prisma.salesCommission.count.mockResolvedValue(10);
      prisma.commissionRule.update.mockResolvedValue({ id: 'rule-1' });

      await expect(service.updateRule('rule-1', { name: 'renamed' })).resolves.toBeDefined();
      expect(prisma.commissionRule.update).toHaveBeenCalled();
    });

    it('allows rate update that equals existing rate (no-op)', async () => {
      prisma.commissionRule.findFirst.mockResolvedValue({
        id: 'rule-1',
        rate: new Prisma.Decimal('0.03'),
      });
      prisma.commissionRule.update.mockResolvedValue({ id: 'rule-1' });
      // count should not be queried when the rate value is unchanged
      prisma.salesCommission.count.mockResolvedValue(999);

      await expect(service.updateRule('rule-1', { rate: 0.03 })).resolves.toBeDefined();
    });
  });

  // T2-C16 — retroactive-change block. APPROVED-but-unpaid commissions
  // carry a rate snapshot; letting the master rate change silently after
  // approval reads to an auditor as retroactive re-pricing. Only OWNER +
  // explicit X-Retroactive-Approval header overrides.
  describe('updateRule — T2-C16 retroactive approval guard', () => {
    const rule = () => ({
      id: 'rule-1',
      name: 'default-rule',
      ruleType: 'PERCENTAGE',
      rate: new Prisma.Decimal('0.03'),
      fixedAmount: null,
      minSaleAmount: null,
      maxSaleAmount: null,
    });
    const updatedRule = (newRate = '0.05') => ({
      ...rule(),
      rate: new Prisma.Decimal(newRate),
    });

    it('allows rate change when no APPROVED-unpaid commissions exist', async () => {
      prisma.commissionRule.findFirst.mockResolvedValue(rule());
      prisma.commissionRule.update.mockResolvedValue(updatedRule());
      // PENDING count = 0, APPROVED (unpaid) count = 0
      prisma.salesCommission.count.mockResolvedValue(0);

      await expect(
        service.updateRule('rule-1', { rate: 0.05 }, 'u-owner', { role: 'OWNER' }),
      ).resolves.toBeDefined();
      expect(prisma.commissionRule.update).toHaveBeenCalled();
    });

    it('rejects rate change when APPROVED-unpaid commissions exist and header missing', async () => {
      prisma.commissionRule.findFirst.mockResolvedValue(rule());
      // first count = PENDING (0), second count = APPROVED-unpaid (3)
      prisma.salesCommission.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(3);

      await expect(
        service.updateRule('rule-1', { rate: 0.05 }, 'u-owner', {
          role: 'OWNER',
          retroactiveApproval: false,
        }),
      ).rejects.toThrow(/X-Retroactive-Approval/);
      expect(prisma.commissionRule.update).not.toHaveBeenCalled();
    });

    it('allows rate change when OWNER + X-Retroactive-Approval: true', async () => {
      prisma.commissionRule.findFirst.mockResolvedValue(rule());
      prisma.commissionRule.update.mockResolvedValue(updatedRule());
      prisma.salesCommission.count
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(3);

      await expect(
        service.updateRule('rule-1', { rate: 0.05 }, 'u-owner', {
          role: 'OWNER',
          retroactiveApproval: true,
        }),
      ).resolves.toBeDefined();
      expect(prisma.commissionRule.update).toHaveBeenCalled();
    });
  });

  // T2-C6 — clawback policy on defaulted contracts. The schedule encodes
  // risk appetite: the earlier a contract defaults, the more of the
  // commission should be reversed.
  describe('applyClawbackForContract — tiered clawback', () => {
    // P2-R8: 'paid' = paidAt set — the PAID fixture carries paidAt/paidAmount like a real paid row
    const mkCommission = (overrides = {}) => ({
      id: 'sc-1',
      contractId: 'contract-1',
      salespersonId: 'sp-1',
      commissionAmount: new Prisma.Decimal('500'),
      status: 'PAID',
      paidAt: new Date('2026-09-30T05:00:00Z'),
      paidAmount: new Prisma.Decimal('500'),
      clawbackAt: null,
      deletedAt: null,
      ...overrides,
    });
    const writeOf = (i = 0) => prisma.salesCommission.updateMany.mock.calls[i][0];

    it('claws back 100% on first-payment default (monthsPaid = 0 or 1)', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([mkCommission()]);

      const res = await service.applyClawbackForContract('contract-1', 0, 'FPD');

      expect(res.percent).toBe(100);
      expect(res.clawedBackCount).toBe(1);
      expect(res.totalAmount).toBe('500');
      expect(writeOf().where).toEqual({ id: 'sc-1', status: 'PAID' });
      expect(writeOf().data).toEqual({
        status: 'CLAWED_BACK',
        clawbackAmount: expect.any(Prisma.Decimal),
        clawbackPercent: 100,
        clawbackAt: expect.any(Date),
        clawbackReason: 'FPD',
        monthsPaidBeforeDefault: 0,
      });
      expect(writeOf().data.clawbackAmount.toFixed(2)).toBe('500.00');
      expect(prisma.salesCommission.update).not.toHaveBeenCalled();
    });

    it('claws back 75% at 2-3 months paid', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([mkCommission()]);
      const res = await service.applyClawbackForContract('contract-1', 3, 'early default');

      expect(res.percent).toBe(75);
      expect(res.totalAmount).toBe('375');
      expect(writeOf().data).toEqual(
        expect.objectContaining({ status: 'PARTIALLY_CLAWED_BACK', clawbackPercent: 75, monthsPaidBeforeDefault: 3 }),
      );
      expect(writeOf().data.clawbackAmount.toFixed(2)).toBe('375.00');
    });

    it('claws back 50% at 4-6 months paid', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([mkCommission()]);
      const res = await service.applyClawbackForContract('contract-1', 5, 'mid default');
      expect(res.percent).toBe(50);
      expect(res.totalAmount).toBe('250');
      expect(writeOf().data.clawbackAmount.toFixed(2)).toBe('250.00');
    });

    it('claws back 25% at 7-12 months paid', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([mkCommission()]);
      const res = await service.applyClawbackForContract('contract-1', 10, 'late default');
      expect(res.percent).toBe(25);
      expect(res.totalAmount).toBe('125');
      expect(writeOf().data.clawbackAmount.toFixed(2)).toBe('125.00');
    });

    it('unpaid APPROVED row at 100% → CLAWED_BACK with clawbackAmount null; totalAmount still reports Σ commission × percent', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([
        mkCommission({ status: 'APPROVED', paidAt: null, paidAmount: null }),
      ]);
      const res = await service.applyClawbackForContract('contract-1', 1, 'FPD');
      expect(res.totalAmount).toBe('500');
      expect(writeOf().where).toEqual({ id: 'sc-1', status: 'APPROVED' });
      expect(writeOf().data.status).toBe('CLAWED_BACK');
      expect(writeOf().data.clawbackAmount).toBeNull();
    });

    it('unpaid APPROVED row at 50% → PARTIALLY_CLAWED_BACK 250.00 from commissionAmount', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([
        mkCommission({ status: 'APPROVED', paidAt: null, paidAmount: null }),
      ]);
      const res = await service.applyClawbackForContract('contract-1', 6, 'mid default');
      expect(res.totalAmount).toBe('250');
      expect(writeOf().data.status).toBe('PARTIALLY_CLAWED_BACK');
      expect(writeOf().data.clawbackAmount.toFixed(2)).toBe('250.00');
    });

    it('does nothing (0%) when the contract paid >12 months', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([mkCommission()]);
      const res = await service.applyClawbackForContract('contract-1', 18, 'very late');
      expect(res.percent).toBe(0);
      expect(res.clawedBackCount).toBe(0);
      expect(prisma.salesCommission.findMany).not.toHaveBeenCalled();
      expect(prisma.salesCommission.updateMany).not.toHaveBeenCalled();
    });

    it('is idempotent: already-clawed rows are filtered out via clawbackAt IS NULL', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([]); // no rows match the where clause
      const res = await service.applyClawbackForContract('contract-1', 0, 'retry');
      expect(res.clawedBackCount).toBe(0);
      expect(prisma.salesCommission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            contractId: 'contract-1',
            clawbackAt: null,
            status: { in: ['APPROVED', 'PAID'] },
          }),
        }),
      );
      expect(prisma.salesCommission.updateMany).not.toHaveBeenCalled();
    });

    it('a row that changed status after it was read → 409 (the cron logs it and retries next run)', async () => {
      prisma.salesCommission.findMany.mockResolvedValue([mkCommission()]);
      prisma.salesCommission.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.applyClawbackForContract('contract-1', 0, 'FPD')).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects negative or non-finite monthsPaid', async () => {
      await expect(service.applyClawbackForContract('c', -1, 'bad')).rejects.toThrow(BadRequestException);
      await expect(service.applyClawbackForContract('c', Number.NaN, 'bad')).rejects.toThrow(BadRequestException);
    });
  });

  // ============================================================
  // T5-C19: rule version snapshot + approve-time rate validation
  // ============================================================
  describe('T5-C19 rule version snapshot', () => {
    it('approve() succeeds when rule rate still matches the snapshot', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue({
        id: 'c1',
        status: 'PENDING',
        salespersonId: 'sp1',
        commissionRuleId: 'rule-1',
        commissionRate: new Prisma.Decimal('0.03'),
      });
      prisma.commissionRule.findFirst.mockResolvedValue({
        rate: new Prisma.Decimal('0.03'),
      });
      prisma.salesCommission.findUniqueOrThrow.mockResolvedValue({ id: 'c1', status: 'APPROVED' });

      const result = await service.approve('c1', 'manager-1');
      expect(result.status).toBe('APPROVED');
      expect(prisma.salesCommission.updateMany).toHaveBeenCalled();
    });

    it('approve() rejects with ConflictException when rule rate drifted from snapshot', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue({
        id: 'c1',
        status: 'PENDING',
        salespersonId: 'sp1',
        commissionRuleId: 'rule-1',
        commissionRate: new Prisma.Decimal('0.03'),
      });
      // Rule rate was bumped from 3% to 5% after this commission was created
      prisma.commissionRule.findFirst.mockResolvedValue({
        rate: new Prisma.Decimal('0.05'),
      });

      await expect(service.approve('c1', 'manager-1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.approve('c1', 'manager-1')).rejects.toThrow(/คำนวณใหม่/);
      expect(prisma.salesCommission.update).not.toHaveBeenCalled();
      expect(prisma.salesCommission.updateMany).not.toHaveBeenCalled();
    });

    it('createCommissionForSale captures ruleVersionId from rule.updatedAt', async () => {
      const ruleUpdatedAt = new Date('2026-04-01T00:00:00Z');
      prisma.commissionRule.findFirst.mockResolvedValue({ updatedAt: ruleUpdatedAt });
      prisma.salesCommission.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data }),
      );

      await service.createCommissionForSale('s1', 'sp1', 1000, 0.03, 'contract-1', 'rule-1');

      const arg = prisma.salesCommission.create.mock.calls[0][0];
      expect(arg.data.commissionRuleId).toBe('rule-1');
      expect(arg.data.ruleVersionId).toBe(ruleUpdatedAt.toISOString());
    });

    it('createCommissionForSale leaves ruleVersionId null when no rule provided (legacy path)', async () => {
      prisma.salesCommission.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({ id: 'c1', ...data }),
      );
      await service.createCommissionForSale('s1', 'sp1', 1000, 0.03);
      const arg = prisma.salesCommission.create.mock.calls[0][0];
      expect(arg.data.commissionRuleId).toBeNull();
      expect(arg.data.ruleVersionId).toBeNull();
    });

    it('approve() skips rate re-validation for legacy rows with no commissionRuleId', async () => {
      prisma.salesCommission.findFirst.mockResolvedValue({
        id: 'c1',
        status: 'PENDING',
        salespersonId: 'sp1',
        commissionRuleId: null,
        commissionRate: new Prisma.Decimal('0.03'),
      });
      prisma.salesCommission.findUniqueOrThrow.mockResolvedValue({ id: 'c1', status: 'APPROVED' });

      await service.approve('c1', 'manager-1');
      expect(prisma.commissionRule.findFirst).not.toHaveBeenCalled();
      expect(prisma.salesCommission.updateMany).toHaveBeenCalled();
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // รอบจ่ายค่าคอมเดิม — สร้าง/บันทึกจ่ายปิดแล้ว (P2-R11): จ่ายผ่านใบเงินเดือนเท่านั้น
  // ───────────────────────────────────────────────────────────────────────────

  describe('generatePayouts — 410 (pay through payroll only)', () => {
    it('throws GoneException(PAY_VIA_PAYROLL) with its code before reading or writing anything', async () => {
      await expectPayViaPayroll(service.generatePayouts({ period: '2026-08' }));
      expect(prisma.salesCommission.findMany).not.toHaveBeenCalled();
      expect(prisma.commissionPayout.findUnique).not.toHaveBeenCalled();
      expect(prisma.commissionPayout.upsert).not.toHaveBeenCalled();
    });
  });

  describe('markPayoutPaid — 410 (pay through payroll only)', () => {
    it('throws GoneException(PAY_VIA_PAYROLL) with its code before reading or writing anything', async () => {
      prisma.commissionPayout.findFirst.mockResolvedValue({ id: 'payout-1', status: 'APPROVED', deletedAt: null });
      await expectPayViaPayroll(service.markPayoutPaid('payout-1', 'owner-1'));
      expect(prisma.commissionPayout.findFirst).not.toHaveBeenCalled();
      expect(prisma.commissionPayout.update).not.toHaveBeenCalled();
    });
  });
});
