import { buildContractJourney } from './contract-journey';

const pay = (status: string, due: string, paid: string | null = null) => ({
  status,
  dueDate: new Date(due),
  paidDate: paid ? new Date(paid) : null,
});

describe('buildContractJourney', () => {
  const base = {
    status: 'ACTIVE',
    createdAt: new Date('2026-11-25T03:00:00.000Z'),
    deviceReceivedAt: new Date('2026-11-27T03:00:00.000Z'),
    payments: [pay('PENDING', '2026-12-27T05:00:00.000Z'), pay('PENDING', '2027-11-27T05:00:00.000Z')],
    creditApprovals: [
      {
        createdAt: new Date('2026-11-26T05:00:00.000Z'),
        creditCheck: { createdAt: new Date('2026-11-25T05:00:00.000Z') },
      },
    ],
  };

  it('ผ่อนอยู่ มีใบอนุมัติ ⇒ มีวันเช็ค/วันผ่าน · ยังไม่จบ · วันผ่อนหมดตามตาราง = งวดสุดท้าย', () => {
    expect(buildContractJourney(base)).toEqual({
      credit: { checkedAt: '2026-11-25T05:00:00.000Z', approvedAt: '2026-11-26T05:00:00.000Z' },
      startedAt: '2026-11-27T03:00:00.000Z',
      finishedAt: null,
      finishKind: null,
      remainingInstallments: 2,
      scheduledEndDate: '2027-11-27T05:00:00.000Z',
    });
  });

  it('สัญญาเก่าไม่มีใบอนุมัติ ⇒ credit null · ยังไม่รับเครื่อง ⇒ startedAt = วันสร้างสัญญา', () => {
    const j = buildContractJourney({ ...base, creditApprovals: [], deviceReceivedAt: null });
    expect(j.credit).toBeNull();
    expect(j.startedAt).toBe('2026-11-25T03:00:00.000Z');
  });

  it('ผ่อนหมด ⇒ finishedAt = วันชำระล่าสุด · ปิดก่อนกำหนด ⇒ finishKind EARLY_PAYOFF', () => {
    const payments = [
      pay('PAID', '2026-12-27T05:00:00.000Z', '2026-12-20T05:00:00.000Z'),
      pay('PAID', '2027-01-27T05:00:00.000Z', '2027-01-25T05:00:00.000Z'),
    ];
    expect(buildContractJourney({ ...base, status: 'COMPLETED', payments })).toMatchObject({
      finishKind: 'COMPLETED',
      finishedAt: '2027-01-25T05:00:00.000Z',
      remainingInstallments: 0,
    });
    expect(buildContractJourney({ ...base, status: 'EARLY_PAYOFF', payments }).finishKind).toBe(
      'EARLY_PAYOFF',
    );
  });

  it('ไม่มีงวด / ใบอนุมัติไม่ได้ส่งมา ⇒ ไม่ล้ม', () => {
    const j = buildContractJourney({ ...base, payments: [], creditApprovals: undefined });
    expect(j).toMatchObject({ credit: null, scheduledEndDate: null, remainingInstallments: 0 });
  });
});
