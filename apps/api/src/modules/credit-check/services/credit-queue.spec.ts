import {
  awaitingConfirmWhere,
  loadAwaitingConfirmIds,
  needsDecisionWhere,
  overdueCutoff,
  type CreditQueueDb,
} from './credit-queue';

function mockDb(candidates: Array<{ id: string; customerId: string }>, latest: Array<{ id: string }>) {
  const findMany = jest.fn().mockResolvedValueOnce(candidates).mockResolvedValueOnce(latest);
  return { db: { creditCheck: { findMany } } as unknown as CreditQueueDb, findMany };
}

describe('credit-queue', () => {
  it('overdueCutoff ถอยเป็นช่วง 24 ชั่วโมงเต็ม', () => {
    const now = new Date('2026-12-01T02:25:00.000Z');
    expect(overdueCutoff(now, 2).toISOString()).toBe('2026-11-29T02:25:00.000Z');
  });

  it('คิว = MANUAL_REVIEW หรือใบในชุดรอยืนยันยอดผ่อน (เช็คผ่าน+ไม่ผูกสัญญาซ้ำ กันใบที่เปลี่ยนระหว่างนับ)', () => {
    const awaiting = { id: { in: ['a', 'b'] }, status: 'APPROVED', contractId: null };
    expect(awaitingConfirmWhere(['a', 'b'])).toEqual(awaiting);
    expect(needsDecisionWhere(['a', 'b'])).toEqual({ OR: [{ status: 'MANUAL_REVIEW' }, awaiting] });
  });

  it('ชุดรอยืนยันว่าง: คิวเหลือ MANUAL_REVIEW อย่างเดียว (in [] ไม่ตรงแถวใด)', () => {
    expect(needsDecisionWhere([])).toEqual({
      OR: [{ status: 'MANUAL_REVIEW' }, { id: { in: [] }, status: 'APPROVED', contractId: null }],
    });
  });

  describe('loadAwaitingConfirmIds', () => {
    it('ไม่มีผู้สมัคร: ไม่ค้นครั้งที่สอง', async () => {
      const { db, findMany } = mockDb([], []);

      await expect(loadAwaitingConfirmIds(db)).resolves.toEqual([]);
      expect(findMany).toHaveBeenCalledTimes(1);
    });

    it('ผู้สมัครที่ไม่ใช่ใบ FULL ล่าสุดของลูกค้าถูกตัดออก', async () => {
      const { db, findMany } = mockDb(
        [
          { id: 'old', customerId: 'cust-1' },
          { id: 'only', customerId: 'cust-2' },
        ],
        [{ id: 'newer-of-cust-1' }, { id: 'only' }],
      );

      await expect(loadAwaitingConfirmIds(db)).resolves.toEqual(['only']);
      // ใบล่าสุดหาจากใบ FULL ทุกสถานะของลูกค้าชุดนี้ เรียงแบบเดียวกับ readContext
      expect(findMany.mock.calls[1][0]).toEqual({
        where: { customerId: { in: ['cust-1', 'cust-2'] }, checkType: 'FULL', deletedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        distinct: ['customerId'],
        select: { id: true },
      });
    });

    it('ผู้สมัคร = ใบ FULL ผ่าน ไม่ผูกสัญญา ไม่มีผลอนุมัติที่ใช้ได้ ของลูกค้าที่ยังติดตามได้', async () => {
      const { db, findMany } = mockDb([], []);

      await loadAwaitingConfirmIds(db);

      expect(findMany.mock.calls[0][0].where).toEqual({
        deletedAt: null,
        status: 'APPROVED',
        checkType: 'FULL',
        contractId: null,
        approvals: { none: { usedByContractId: null, supersededAt: null, deletedAt: null } },
        customer: {
          deletedAt: null,
          OR: [{ journeyState: { is: null } }, { journeyState: { is: { lostAt: null } } }],
        },
      });
    });
  });
});
