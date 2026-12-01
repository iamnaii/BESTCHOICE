import { LiffAfterSalesService } from './liff-after-sales.service';
import { LEGACY_SHOP_LINE_ID_CUTOFF } from './services/otp-verified-customer';
import { thaiShortYearDate } from '../after-sales/utils/after-sales-line-copy.util';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildTicket(overrides: Record<string, any> = {}) {
  return {
    status: 'OPEN',
    deletedAt: null,
    returnedToCustomerAt: null,
    payer: 'SHOP',
    estimatedCost: null,
    actualCost: null,
    sentToRepairAt: null,
    repairedAt: null,
    ...overrides,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildCase(overrides: Record<string, any> = {}) {
  return {
    id: 'as-1',
    caseNumber: 'AS-20260920-0001',
    outcome: 'REPAIR',
    stage: 'RECEIVED',
    cancelledAt: null,
    closedAt: null,
    replacementContractId: null,
    receivedAt: new Date('2026-09-20T00:00:00.000Z'),
    approvedAt: null,
    updatedAt: new Date('2026-09-20T01:00:00.000Z'),
    deviceBrand: 'Apple',
    deviceModel: 'iPhone 13',
    // "poison" fields — ต้องไม่มีทางหลุดไปที่ response (test (c))
    deviceImei: '111111111111111',
    receivedBy: { id: 'u-1', name: 'พนักงาน A' },
    lineIdShop: 'U_line1',
    branch: { name: 'สาขาลาดพร้าว' },
    repairTicket: null,
    exchangeRequest: null,
    ...overrides,
  };
}

describe('LiffAfterSalesService', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  let service: LiffAfterSalesService;

  beforeEach(() => {
    prisma = {
      customer: { findFirst: jest.fn() },
      customerLineLink: { findFirst: jest.fn().mockResolvedValue(null) },
      afterSalesCase: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    service = new LiffAfterSalesService(prisma);
  });

  it('CRM ก้อน 3: getCasesForCustomer ใช้รหัสลูกค้าที่ส่งมาตรง — ไม่ค้นแถว LINE', async () => {
    const res = await service.getCasesForCustomer('c-shop');
    expect(res).toEqual({ linked: true, cases: [] });
    expect(prisma.customerLineLink.findFirst).not.toHaveBeenCalled();
    expect(prisma.afterSalesCase.findMany.mock.calls[0][0].where.customerId).toBe('c-shop');
  });

  it.each([null, 'SHOP', 'SUPPLIER_CLAIM'])(
    'does not expose retained %s estimate through customer LIFF',
    async (estimatedCostPayer) => {
      prisma.customer.findFirst.mockResolvedValue({ id: 'customer-1' });
      prisma.afterSalesCase.findMany.mockResolvedValue([
        buildCase({
          repairTicket: buildTicket({
            payer: 'CUSTOMER',
            estimatedCostPayer,
            estimatedCost: { toString: () => '9347.25' },
          }),
        }),
      ]);
      const result = await service.getMyCases('U_line1');
      expect(JSON.stringify(result)).not.toContain('9,347.25');
      expect(result.cases[0].costLine).toBe('แจ้งราคาก่อนซ่อม');
    },
  );

  // ─── (a) ───────────────────────────────────────────────

  it('(a) returns {linked:false, cases:[]} when no customer matches lineIdShop', async () => {
    prisma.customer.findFirst.mockResolvedValue(null);

    const result = await service.getMyCases('U_unknown');

    expect(result).toEqual({ linked: false, cases: [] });
    expect(prisma.afterSalesCase.findMany).not.toHaveBeenCalled();
  });

  it('(a) Task 22: ตัวตน = แถว OTP (FINANCE) ของ LINE เดียวกันก่อน — ไม่ค้น lineIdShop', async () => {
    prisma.customerLineLink.findFirst.mockResolvedValue({ customerId: 'customer-otp' });

    const result = await service.getMyCases('U_verified');

    expect(result.linked).toBe(true);
    expect(prisma.customerLineLink.findFirst.mock.calls[0][0].where).toMatchObject({
      lineUserId: 'U_verified',
      channel: 'FINANCE',
      unlinkedAt: null,
    });
    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
    expect(prisma.afterSalesCase.findMany.mock.calls[0][0].where.customerId).toBe('customer-otp');
  });

  it('(a) Task 22: ยังไม่ยืนยัน OTP → สำรองด้วย lineIdShop เฉพาะแถวที่แก้ล่าสุดก่อน Task 20', async () => {
    prisma.customer.findFirst.mockResolvedValue(null);

    await service.getMyCases('U_unknown');

    expect(prisma.customer.findFirst).toHaveBeenCalledWith({
      where: {
        lineIdShop: 'U_unknown',
        deletedAt: null,
        updatedAt: { lt: LEGACY_SHOP_LINE_ID_CUTOFF },
      },
      select: { id: true },
    });
  });

  // ─── (b) ───────────────────────────────────────────────

  it('(b) returns 1 case with correct 14-day/take-10 query shape, current step "now", costLine per payer', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    const row = buildCase({
      caseNumber: 'AS-20260920-0002',
      outcome: 'REPAIR',
      stage: 'IN_REPAIR',
      receivedAt: new Date('2026-09-20T00:00:00.000Z'),
      repairTicket: buildTicket({
        status: 'IN_PROGRESS',
        payer: 'CUSTOMER',
        estimatedCostPayer: 'CUSTOMER',
        estimatedCost: { toString: () => '500.00' },
        sentToRepairAt: new Date('2026-09-21T00:00:00.000Z'),
      }),
    });
    prisma.afterSalesCase.findMany.mockResolvedValue([row]);

    const result = await service.getMyCases('U_line1');

    expect(result.linked).toBe(true);
    expect(result.cases).toHaveLength(1);
    const c = result.cases[0];
    expect(c.stageLabel).toBe('กำลังซ่อม');
    expect(c.steps[1].state).toBe('now');
    expect(c.steps[0].state).toBe('done');
    expect(c.steps[2].state).toBe('idle');
    expect(c.steps[3].state).toBe('idle');
    expect(c.costLine).toBe('ค่าซ่อมประมาณ 500 บาท');

    const call = prisma.afterSalesCase.findMany.mock.calls[0][0];
    expect(call.where.customerId).toBe('cust-1');
    expect(call.select.repairTicket.select.estimatedCostPayer).toBe(true);
    expect(call.where.deletedAt).toBeNull();
    expect(call.where.OR[0]).toEqual({ stage: { notIn: ['CLOSED', 'CANCELLED'] } });
    expect(call.where.OR[1].closedAt.gte).toBeInstanceOf(Date);
    const cutoffMs = call.where.OR[1].closedAt.gte.getTime();
    const expectedCutoffMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
    expect(Math.abs(cutoffMs - expectedCutoffMs)).toBeLessThan(5000);
    // final fix M-3 — เคสที่ยกเลิกโชว์ 14 วันเหมือนเคสที่ปิด (cutoff ตัวเดียวกัน)
    expect(call.where.OR).toHaveLength(3);
    expect(call.where.OR[2]).toEqual({ cancelledAt: { gte: call.where.OR[1].closedAt.gte } });
    expect(call.orderBy).toEqual({ receivedAt: 'desc' });
    expect(call.take).toBe(10);
  });

  it('(b) costLine "ชำระที่สาขา" when actualCost is set (payer CUSTOMER)', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        stage: 'READY_FOR_PICKUP',
        repairTicket: buildTicket({
          status: 'READY_FOR_PICKUP',
          payer: 'CUSTOMER',
          actualCost: { toString: () => '1500' },
          repairedAt: new Date('2026-09-22T00:00:00.000Z'),
        }),
      }),
    ]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].costLine).toBe('ค่าซ่อม 1,500 บาท ชำระที่สาขา');
  });

  // final fix M-9 — เศษสตางค์ไม่ถูกปัด (เดิม 1,500.50 → "1,501")
  it('M-9: costLine keeps satang — actualCost 1500.5 → "ค่าซ่อม 1,500.5 บาท ชำระที่สาขา"', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        stage: 'READY_FOR_PICKUP',
        repairTicket: buildTicket({
          status: 'READY_FOR_PICKUP',
          payer: 'CUSTOMER',
          actualCost: { toString: () => '1500.5' },
          repairedAt: new Date('2026-09-22T00:00:00.000Z'),
        }),
      }),
    ]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].costLine).toBe('ค่าซ่อม 1,500.5 บาท ชำระที่สาขา');
  });

  it('(b) costLine "ไม่มี (ในประกันร้าน)" when payer is SHOP', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({ repairTicket: buildTicket({ payer: 'SHOP' }) }),
    ]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].costLine).toBe('ไม่มี (ในประกันร้าน)');
  });

  it('(b) costLine "ไม่มี (เปลี่ยนเครื่องตามประกัน)" for exchange outcomes (no repair ticket)', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({ outcome: 'SAME_MODEL_EXCHANGE', stage: 'AWAITING_APPROVAL', repairTicket: null }),
    ]);

    const result = await service.getMyCases('U_line1');

    const c = result.cases[0];
    expect(c.costLine).toBe('ไม่มี (เปลี่ยนเครื่องตามประกัน)');
    expect(c.stageLabel).toBe('รอผู้จัดการยืนยัน');
    expect(c.steps.map((s) => s.title)).toEqual([
      'รับเรื่องแล้ว',
      'รอผู้จัดการยืนยัน',
      'รอรับเครื่องใหม่',
      'ปิดเคส',
    ]);
  });

  // final fix I-4 — ถ้อยคำเรื่องเงินต้องไม่ขัดกับข้อความ LINE ของเคสเดียวกัน
  it('I-4: PRICED_EXCHANGE → costLine "ตามราคาที่ตกลง ชำระตอนทำสัญญาใหม่ที่สาขา" (ไม่ใช่ "ไม่มี")', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({ outcome: 'PRICED_EXCHANGE', stage: 'AWAITING_APPROVAL', repairTicket: null }),
    ]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].costLine).toBe('ตามราคาที่ตกลง ชำระตอนทำสัญญาใหม่ที่สาขา');
  });

  it.each(['SAME_MODEL_EXCHANGE', 'CASH_SAME_MODEL_EXCHANGE'])(
    'I-4: %s ไม่มีใบซ่อม → costLine "ไม่มี (เปลี่ยนเครื่องตามประกัน)" (คงเดิม)',
    async (outcome) => {
      prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
      prisma.afterSalesCase.findMany.mockResolvedValue([
        buildCase({ outcome, stage: 'AWAITING_APPROVAL', repairTicket: null }),
      ]);

      const result = await service.getMyCases('U_line1');

      expect(result.cases[0].costLine).toBe('ไม่มี (เปลี่ยนเครื่องตามประกัน)');
    },
  );

  it('I-4: payer CUSTOMER ไม่มีทั้งค่าซ่อมจริงและค่าซ่อมประมาณ → costLine "แจ้งราคาก่อนซ่อม" (ไม่ใช่ "ไม่มี (ในประกันร้าน)")', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        repairTicket: buildTicket({ payer: 'CUSTOMER', estimatedCost: null, actualCost: null }),
      }),
    ]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].costLine).toBe('แจ้งราคาก่อนซ่อม');
  });

  // final re-review N-1 — เคสยกเลิกโผล่ 14 วัน (M-3) ต้องไม่บอกลูกค้าว่ายังมีค่าใช้จ่ายค้าง
  it.each([
    ['PRICED_EXCHANGE', null],
    ['REPAIR', 'CUSTOMER'],
  ] as const)('N-1: %s ที่ยกเลิกแล้ว → costLine "ไม่มี (ยกเลิกแล้ว)"', async (outcome, payer) => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        outcome,
        stage: 'CANCELLED',
        cancelledAt: new Date(),
        repairTicket: payer
          ? buildTicket({ payer, estimatedCost: { toString: () => '900.00' }, actualCost: null })
          : null,
      }),
    ]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].stageLabel).toBe('ยกเลิก');
    expect(result.cases[0].costLine).toBe('ไม่มี (ยกเลิกแล้ว)');
  });

  it('(b) PRICED_EXCHANGE uses its own step titles + stageLabel', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({ outcome: 'PRICED_EXCHANGE', stage: 'AWAITING_APPROVAL', repairTicket: null }),
    ]);

    const result = await service.getMyCases('U_line1');

    const c = result.cases[0];
    expect(c.stageLabel).toBe('รออนุมัติ');
    expect(c.steps.map((s) => s.title)).toEqual([
      'รับเรื่องแล้ว',
      'รออนุมัติ',
      'ทำสัญญาใหม่',
      'ปิดเคส',
    ]);
    expect(c.steps[1].state).toBe('now');
  });

  // final fix M-2 — PRICED ที่อนุมัติแล้ว (READY_FOR_PICKUP) ขั้นปัจจุบันคือ "ทำสัญญาใหม่" ⇒ ป้ายต้องไม่ใช่
  // "รอรับเครื่อง" (ขัดกับขั้น — คลาสเดียวกับ PF-8)
  it('M-2: PRICED_EXCHANGE READY_FOR_PICKUP → stageLabel "รอทำสัญญาใหม่" (ขั้นปัจจุบัน "ทำสัญญาใหม่")', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        outcome: 'PRICED_EXCHANGE',
        stage: 'READY_FOR_PICKUP',
        approvedAt: new Date('2026-09-22T00:00:00.000Z'),
        repairTicket: null,
        exchangeRequest: {
          status: 'APPROVED',
          mode: 'PRICED',
          memoAppliedAt: null,
          rejectionReason: null,
          cancelReason: null,
          newContract: { status: 'DRAFT' },
        },
      }),
    ]);

    const result = await service.getMyCases('U_line1');

    const c = result.cases[0];
    expect(c.stageLabel).toBe('รอทำสัญญาใหม่');
    expect(c.steps[2]).toEqual(expect.objectContaining({ title: 'ทำสัญญาใหม่', state: 'now' }));
  });

  it('(b) CANCELLED case: stageLabel ยกเลิก, step 0 done, rest idle, no "now"', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({ stage: 'CANCELLED', cancelledAt: new Date('2026-09-21T00:00:00.000Z') }),
    ]);

    const result = await service.getMyCases('U_line1');

    const c = result.cases[0];
    expect(c.stageLabel).toBe('ยกเลิก');
    expect(c.steps.map((s) => s.state)).toEqual(['done', 'idle', 'idle', 'idle']);
    expect(c.steps.every((s) => s.state !== 'now')).toBe(true);
  });

  it('(b) regression: plain REPAIR/IN_REPAIR (ticket not REPLACED) still yields the REPAIR step list', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        outcome: 'REPAIR',
        stage: 'IN_REPAIR',
        repairTicket: buildTicket({ status: 'IN_PROGRESS' }),
      }),
    ]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].steps.map((s) => s.title)).toEqual([
      'รับเรื่องแล้ว',
      'กำลังซ่อม',
      'รอรับเครื่อง',
      'ปิดเคส',
    ]);
  });

  // ─── PF-8 (fix round 1, Important) — REPAIR outcome whose repair ticket was REPLACED must
  // follow the exchange step list/position, matching the signal deriveStage() itself uses ───

  it('PF-8 (i): REPAIR + ticket REPLACED, reconciled AWAITING_APPROVAL → exchange step list, no "กำลังซ่อม"', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        outcome: 'REPAIR',
        stage: 'AWAITING_APPROVAL',
        replacementContractId: null,
        repairTicket: buildTicket({ status: 'REPLACED' }),
      }),
    ]);

    const result = await service.getMyCases('U_line1');
    const c = result.cases[0];

    expect(c.stageLabel).toBe('รอผู้จัดการยืนยัน');
    expect(c.steps.map((s) => s.title)).toEqual([
      'รับเรื่องแล้ว',
      'รอผู้จัดการยืนยัน',
      'รอรับเครื่องใหม่',
      'ปิดเคส',
    ]);
    expect(c.steps[1].state).toBe('now');
    expect(c.steps.some((s) => s.title === 'กำลังซ่อม')).toBe(false);
  });

  it('PF-8 (ii): REPAIR + ticket REPLACED, READY_FOR_PICKUP (new contract set) → "รอรับเครื่องใหม่" is now, stageLabel รอรับเครื่อง', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        outcome: 'REPAIR',
        stage: 'READY_FOR_PICKUP',
        replacementContractId: 'contract-xyz',
        repairTicket: buildTicket({ status: 'REPLACED' }),
      }),
    ]);

    const result = await service.getMyCases('U_line1');
    const c = result.cases[0];

    expect(c.stageLabel).toBe('รอรับเครื่อง');
    expect(c.steps[2].title).toBe('รอรับเครื่องใหม่');
    expect(c.steps[2].state).toBe('now');
  });

  // ─── Minor (fix round 1) — CLOSED hint falls back to updatedAt, not stageSince()'s receivedAt
  // default, when closedAt is null (legacy rows that never had closedAt written) ───

  it('Minor: CLOSED case with closedAt=null uses updatedAt for the "now" step hint', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    const updatedAt = new Date('2026-09-15T03:00:00.000Z');
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({
        outcome: 'REPAIR',
        stage: 'CLOSED',
        closedAt: null,
        updatedAt,
        repairTicket: buildTicket({ status: 'CLOSED', returnedToCustomerAt: null }),
      }),
    ]);

    const result = await service.getMyCases('U_line1');
    const c = result.cases[0];

    expect(c.steps[3].state).toBe('now');
    expect(c.steps[3].hint).toBe(`ปิดเคส ${thaiShortYearDate(updatedAt)}`);
  });

  it('(b) deviceName falls back to "เครื่องของคุณ" when brand/model are both null', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([
      buildCase({ deviceBrand: null, deviceModel: null }),
    ]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].deviceName).toBe('เครื่องของคุณ');
  });

  // ─── (c) ───────────────────────────────────────────────

  it('(c) response never carries id/deviceImei/receivedBy/lineIdShop keys or values', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    prisma.afterSalesCase.findMany.mockResolvedValue([buildCase()]);

    const result = await service.getMyCases('U_line1');
    const json = JSON.stringify(result);

    expect(json).not.toMatch(/"id"\s*:/);
    expect(json).not.toMatch(/deviceImei/);
    expect(json).not.toMatch(/receivedBy/);
    expect(json).not.toMatch(/lineIdShop/);
    expect(json).not.toContain('111111111111111'); // ค่าจริงของ deviceImei
    expect(json).not.toContain('พนักงาน A'); // ค่าจริงของ receivedBy.name
    expect(json).not.toContain('U_line1'); // ค่าจริงของ lineIdShop — คนละความหมายกับ arg ที่ส่งเข้ามา
  });

  // ─── (d) ───────────────────────────────────────────────

  it('(d) reconciles a stale stored stage (repair ticket already CLOSED) before mapping to "ปิดเคส"', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    const row = buildCase({
      id: 'as-stale',
      caseNumber: 'AS-20260901-0007',
      outcome: 'REPAIR',
      stage: 'IN_REPAIR', // ค้าง — proxy นอกเส้นทางปกติปิดใบซ่อมไปแล้วโดยไม่อัปเดตแถวนี้
      repairTicket: buildTicket({
        status: 'CLOSED',
        returnedToCustomerAt: new Date('2026-09-10T00:00:00.000Z'),
        payer: 'SHOP',
      }),
    });
    prisma.afterSalesCase.findMany.mockResolvedValue([row]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases).toHaveLength(1);
    expect(result.cases[0].stageLabel).toBe('ปิดเคส');
    expect(prisma.afterSalesCase.updateMany).toHaveBeenCalledWith({
      where: { id: 'as-stale', stage: 'IN_REPAIR' },
      data: expect.objectContaining({ stage: 'CLOSED' }),
    });
  });

  it('(d) also reconciles a stale READY_FOR_PICKUP → CLOSED case correctly', async () => {
    prisma.customer.findFirst.mockResolvedValue({ id: 'cust-1' });
    const row = buildCase({
      id: 'as-stale-2',
      outcome: 'REPAIR',
      stage: 'READY_FOR_PICKUP',
      repairTicket: buildTicket({
        status: 'CLOSED',
        returnedToCustomerAt: new Date('2026-09-11T00:00:00.000Z'),
        payer: 'CUSTOMER',
        actualCost: { toString: () => '800' },
      }),
    });
    prisma.afterSalesCase.findMany.mockResolvedValue([row]);

    const result = await service.getMyCases('U_line1');

    expect(result.cases[0].stageLabel).toBe('ปิดเคส');
    expect(result.cases[0].steps[3].state).toBe('now');
    expect(prisma.afterSalesCase.updateMany).toHaveBeenCalledWith({
      where: { id: 'as-stale-2', stage: 'READY_FOR_PICKUP' },
      data: expect.objectContaining({ stage: 'CLOSED' }),
    });
  });
});
