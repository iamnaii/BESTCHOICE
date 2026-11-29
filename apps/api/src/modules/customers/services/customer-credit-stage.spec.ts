import { CreditCheckStatus } from '@prisma/client';
import { FOLLOWABLE_CUSTOMER } from '../crm-followup/crm-followup.loader';
import {
  classifyCreditStage,
  customerIdsInStage,
  loadCreditStages,
  visibleCreditStages,
  type CreditStageEntry,
} from './customer-credit-stage';

const DAY = 86_400_000;
const NOW = new Date('2026-11-28T03:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

describe('classifyCreditStage', () => {
  it('ใบผ่าน + ผลอนุมัติที่ใช้ได้ = เครดิตผ่าน รอทำสัญญา นับจากวันอนุมัติ', () => {
    expect(
      classifyCreditStage({ status: CreditCheckStatus.APPROVED, createdAt: daysAgo(9) }, daysAgo(4)),
    ).toEqual({ stage: 'APPROVED_WAITING', since: daysAgo(4) });
  });

  it('ใบผ่านแต่ยังไม่มีผลอนุมัติ = กำลังเช็คเครดิต (รอยืนยันยอดผ่อน) นับจากวันส่งใบ', () => {
    expect(
      classifyCreditStage({ status: CreditCheckStatus.APPROVED, createdAt: daysAgo(2) }, null),
    ).toEqual({ stage: 'CHECKING', since: daysAgo(2) });
  });

  it.each([CreditCheckStatus.PENDING, CreditCheckStatus.MANUAL_REVIEW])(
    '%s = กำลังเช็คเครดิต แม้มีผลอนุมัติค้าง (ยืนยันยอดผ่อนได้เฉพาะใบที่ผ่าน)',
    (status) => {
      expect(classifyCreditStage({ status, createdAt: daysAgo(1) }, daysAgo(1))).toEqual({
        stage: 'CHECKING',
        since: daysAgo(1),
      });
    },
  );
});

describe('customerIdsInStage', () => {
  const stages = new Map<string, CreditStageEntry>([
    ['a', { stage: 'APPROVED_WAITING', since: daysAgo(5) }],
    ['b', { stage: 'APPROVED_WAITING', since: daysAgo(1) }],
    ['c', { stage: 'CHECKING', since: daysAgo(9) }],
  ]);

  it('แยกตามขั้น', () => {
    expect(customerIdsInStage(stages, 'APPROVED_WAITING')).toEqual(['a', 'b']);
    expect(customerIdsInStage(stages, 'CHECKING')).toEqual(['c']);
  });

  it('กรองวันเริ่มขั้นไม่เกินเวลาที่กำหนด (รวมขอบ)', () => {
    expect(customerIdsInStage(stages, 'APPROVED_WAITING', daysAgo(5))).toEqual(['a']);
  });
});

describe('loadCreditStages', () => {
  function db(candidates: unknown[], latestIds: string[]) {
    const findMany = jest.fn(async (args: { distinct?: string[]; where?: any }) =>
      args.distinct ? latestIds.map((id) => ({ id })) : candidates,
    );
    return { db: { creditCheck: { findMany } }, findMany };
  }

  it('ไม่มีผู้สมัคร = ไม่ยิงคำค้นใบล่าสุด', async () => {
    const { db: client, findMany } = db([], []);
    expect(await loadCreditStages(client as never)).toEqual(new Map());
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('เก็บเฉพาะใบที่เป็นใบล่าสุดของลูกค้า แล้วจัดขั้น', async () => {
    const { db: client, findMany } = db(
      [
        { id: 'chk-a', customerId: 'a', status: 'APPROVED', createdAt: daysAgo(9), approvals: [{ createdAt: daysAgo(4) }] },
        { id: 'chk-b', customerId: 'b', status: 'MANUAL_REVIEW', createdAt: daysAgo(3), approvals: [] },
        { id: 'chk-old', customerId: 'c', status: 'APPROVED', createdAt: daysAgo(20), approvals: [] },
      ],
      ['chk-a', 'chk-b'],
    );
    const stages = await loadCreditStages(client as never);
    expect(stages).toEqual(
      new Map([
        ['a', { stage: 'APPROVED_WAITING', since: daysAgo(4) }],
        ['b', { stage: 'CHECKING', since: daysAgo(3) }],
      ]),
    );
    // ผู้สมัคร = ใบ FULL ที่ยังไม่จบของลูกค้าที่ติดตามได้
    const where = findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ deletedAt: null, checkType: 'FULL' });
    expect(where.customer).toEqual(FOLLOWABLE_CUSTOMER);
  });

  it('ส่ง customerWhere = จำกัดผู้สมัครด้วยตัวกรองของคำขอ', async () => {
    const { db: client, findMany } = db([], []);
    const given = { id: { in: ['a', 'b'] } };
    await loadCreditStages(client as never, given);
    expect(findMany.mock.calls[0][0].where.customer).toEqual({
      AND: [FOLLOWABLE_CUSTOMER, given],
    });
  });
});

describe('visibleCreditStages (ระบบสิทธิ์รายคน)', () => {
  const stages = new Map<string, CreditStageEntry>([
    ['a', { stage: 'APPROVED_WAITING', since: daysAgo(4) }],
    ['b', { stage: 'CHECKING', since: daysAgo(3) }],
    ['hidden', { stage: 'CHECKING', since: daysAgo(3) }],
  ]);

  function plan(authority: boolean, availability: Record<string, string>) {
    return {
      creditAuthorityComplete: () => authority,
      prepareCredit: jest.fn().mockResolvedValue(undefined),
      creditInfo: jest.fn(async (id: string) => ({ availability: availability[id] })),
      customer: { branchScope: true },
      db: {
        customer: {
          findMany: jest.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }]),
        },
      },
    };
  }

  it('ไม่มีสิทธิ์อ่านสถานะเครดิตครบ = ไม่เห็นขั้นใดเลย', async () => {
    const p = plan(false, {});
    expect(await visibleCreditStages(p as never, stages)).toEqual(new Map());
    expect(p.prepareCredit).not.toHaveBeenCalled();
  });

  it('เห็นเฉพาะลูกค้าในขอบเขตที่อ่านใบตรวจเครดิตได้ครบทุกใบ', async () => {
    const p = plan(true, { a: 'complete', b: 'partial' });
    const visible = await visibleCreditStages(p as never, stages);
    expect([...visible.keys()]).toEqual(['a']);
    // คนนอกขอบเขตไม่ถูกถามทีละคน (creditInfo ของคนที่ไม่เคยเตรียมยิงคำค้นต่อคน)
    expect(p.creditInfo).not.toHaveBeenCalledWith('hidden');
    expect(p.db.customer.findMany).toHaveBeenCalledWith({
      where: { AND: [p.customer, { id: { in: ['a', 'b', 'hidden'] } }] },
      select: { id: true },
    });
  });
});
