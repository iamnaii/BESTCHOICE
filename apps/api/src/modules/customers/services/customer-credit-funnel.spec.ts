import {
  buildCreditFunnel,
  creditFunnelSince,
  loadCreditFunnelEntries,
  summarizeCreditFunnel,
  type CreditFunnelEntry,
} from './customer-credit-funnel';

const DAY = 86_400_000;
// 29 พ.ย. 2026 10:00 น. เวลาไทย
const AS_OF = new Date('2026-11-29T03:00:00.000Z');
const at = (iso: string) => new Date(iso);

function entry(partial: Partial<CreditFunnelEntry> & { checkedAt: Date }): CreditFunnelEntry {
  return {
    customerId: partial.customerId ?? `c-${Math.random()}`,
    source: partial.source ?? 'WALK_IN',
    checkedAt: partial.checkedAt,
    approvedAt: partial.approvedAt ?? null,
    contractedAt: partial.contractedAt ?? null,
  };
}

describe('creditFunnelSince — วันเริ่มของช่วง (ปฏิทินไทย)', () => {
  it('30 วันล่าสุด = 00:00 น. ของ 29 วันก่อนวันนี้', () => {
    // 31 ต.ค. 2026 00:00 น. เวลาไทย = 30 ต.ค. 17:00 UTC
    expect(creditFunnelSince('30d', AS_OF).toISOString()).toBe('2026-10-30T17:00:00.000Z');
  });
  it('90 วันล่าสุด = 00:00 น. ของ 89 วันก่อนวันนี้', () => {
    // 1 ก.ย. 2026 00:00 น. เวลาไทย
    expect(creditFunnelSince('90d', AS_OF).toISOString()).toBe('2026-08-31T17:00:00.000Z');
  });
  it('ปีนี้ = 1 ม.ค. ของปีตามเวลาไทย', () => {
    expect(creditFunnelSince('year', AS_OF).toISOString()).toBe('2025-12-31T17:00:00.000Z');
    // 1 ม.ค. 2027 00:30 น. เวลาไทย ยังเป็นปี 2026 ตาม UTC แต่ต้องได้ปี 2027
    expect(creditFunnelSince('year', at('2026-12-31T17:30:00.000Z')).toISOString()).toBe(
      '2026-12-31T17:00:00.000Z',
    );
  });
});

describe('summarizeCreditFunnel', () => {
  it('ว่าง = ศูนย์และ null', () => {
    expect(summarizeCreditFunnel([])).toEqual({
      checked: 0,
      approved: 0,
      contracted: 0,
      avgDaysCheckToApproved: null,
      avgDaysApprovedToContract: null,
      avgDaysCheckToContract: null,
    });
  });

  it('นับเป็นชั้น และเฉลี่ยวันจากคนในชั้นนั้นเท่านั้น ปัดทศนิยม 1 ตำแหน่ง', () => {
    const c = at('2026-11-01T03:00:00.000Z');
    const result = summarizeCreditFunnel([
      // ผ่านใน 1 วัน ทำสัญญาอีก 2 วัน
      entry({ checkedAt: c, approvedAt: new Date(c.getTime() + DAY), contractedAt: new Date(c.getTime() + 3 * DAY) }),
      // ผ่านใน 2 วัน ยังไม่ทำสัญญา
      entry({ checkedAt: c, approvedAt: new Date(c.getTime() + 2 * DAY) }),
      // ผ่านใน 1.25 วัน ทำสัญญาอีก 0.5 วัน
      entry({ checkedAt: c, approvedAt: new Date(c.getTime() + 1.25 * DAY), contractedAt: new Date(c.getTime() + 1.75 * DAY) }),
      // ยังไม่ผ่าน
      entry({ checkedAt: c }),
    ]);
    expect(result).toEqual({
      checked: 4,
      approved: 3,
      contracted: 2,
      // (1 + 2 + 1.25) / 3 = 1.4166… → 1.4
      avgDaysCheckToApproved: 1.4,
      // (2 + 0.5) / 2 = 1.25 → 1.3
      avgDaysApprovedToContract: 1.3,
      // (3 + 1.75) / 2 = 2.375 → 2.4
      avgDaysCheckToContract: 2.4,
    });
  });
});

describe('buildCreditFunnel', () => {
  it('แยกตามที่มา เรียงตามจำนวนเช็คมากไปน้อย เท่ากันใช้ลำดับ PROSPECT_SOURCES', () => {
    const c = at('2026-11-20T03:00:00.000Z');
    const since = creditFunnelSince('30d', AS_OF);
    const result = buildCreditFunnel(
      [
        entry({ source: 'LINE', checkedAt: c }),
        entry({ source: 'FACEBOOK', checkedAt: c }),
        entry({ source: 'WALK_IN', checkedAt: c }),
        entry({ source: 'WALK_IN', checkedAt: c }),
      ],
      '30d',
      since,
      AS_OF,
    );
    expect(result.period).toBe('30d');
    expect(result.since).toBe(since.toISOString());
    expect(result.asOf).toBe(AS_OF.toISOString());
    expect(result.total.checked).toBe(4);
    // PROSPECT_SOURCES = BOT, FACEBOOK, LINE, TIKTOK, WEB, REFERRAL, WALK_IN
    expect(result.bySource.map((r) => [r.source, r.checked])).toEqual([
      ['WALK_IN', 2],
      ['FACEBOOK', 1],
      ['LINE', 1],
    ]);
  });
});

describe('loadCreditFunnelEntries', () => {
  const SINCE = creditFunnelSince('30d', AS_OF);

  function mockDb(data: {
    firsts: Array<{ customerId: string; min: Date }>;
    approvals?: Array<{ customerId: string; createdAt: Date }>;
    contracts?: Array<{ customerId: string; createdAt: Date }>;
    customers?: Array<{ id: string; acquisitionSource: string | null; referredById: string | null }>;
    rooms?: Array<{ customerId: string; channel: string }>;
  }) {
    return {
      creditCheck: {
        groupBy: jest.fn().mockResolvedValue(
          data.firsts.map((f) => ({ customerId: f.customerId, _min: { createdAt: f.min } })),
        ),
      },
      creditApproval: { findMany: jest.fn().mockResolvedValue(data.approvals ?? []) },
      contract: { findMany: jest.fn().mockResolvedValue(data.contracts ?? []) },
      customer: { findMany: jest.fn().mockResolvedValue(data.customers ?? []) },
      chatRoom: { findMany: jest.fn().mockResolvedValue(data.rooms ?? []) },
    };
  }

  it('ไม่มีกลุ่ม = ไม่อ่านตารางอื่น', async () => {
    const db = mockDb({ firsts: [] });
    expect(await loadCreditFunnelEntries(db as never, SINCE, AS_OF)).toEqual([]);
    expect(db.creditApproval.findMany).not.toHaveBeenCalled();
    expect(db.customer.findMany).not.toHaveBeenCalled();
  });

  it('กลุ่ม = ใบ FULL ใบแรก (ไม่ถูกลบ) ของลูกค้าที่ไม่ถูกลบ อยู่ในช่วง', async () => {
    const db = mockDb({ firsts: [] });
    await loadCreditFunnelEntries(db as never, SINCE, AS_OF);
    expect(db.creditCheck.groupBy).toHaveBeenCalledWith({
      by: ['customerId'],
      where: { deletedAt: null, checkType: 'FULL', customer: { deletedAt: null } },
      _min: { createdAt: true },
      having: { createdAt: { _min: { gte: SINCE, lte: AS_OF } } },
    });
  });

  it('ผลอนุมัติก่อนเช็คครั้งแรกไม่นับ · สัญญาก่อนผลอนุมัติไม่นับ · ร่าง/ยกเลิกถูกกรองที่ where', async () => {
    const checkedAt = at('2026-11-10T03:00:00.000Z');
    const db = mockDb({
      firsts: [{ customerId: 'a', min: checkedAt }],
      approvals: [
        { customerId: 'a', createdAt: at('2026-11-01T03:00:00.000Z') },
        { customerId: 'a', createdAt: at('2026-11-12T03:00:00.000Z') },
      ],
      contracts: [
        { customerId: 'a', createdAt: at('2026-11-11T03:00:00.000Z') },
        { customerId: 'a', createdAt: at('2026-11-14T03:00:00.000Z') },
      ],
      customers: [{ id: 'a', acquisitionSource: null, referredById: null }],
    });
    const [row] = await loadCreditFunnelEntries(db as never, SINCE, AS_OF);
    expect(row).toEqual({
      customerId: 'a',
      source: 'WALK_IN',
      checkedAt,
      approvedAt: at('2026-11-12T03:00:00.000Z'),
      contractedAt: at('2026-11-14T03:00:00.000Z'),
    });
    expect(db.creditApproval.findMany.mock.calls[0][0].where).toEqual({
      customerId: { in: ['a'] },
      deletedAt: null,
    });
    expect(db.contract.findMany.mock.calls[0][0].where).toEqual({
      customerId: { in: ['a'] },
      deletedAt: null,
      status: { notIn: ['DRAFT', 'CANCELED'] },
    });
  });

  it('ไม่มีผลอนุมัติ = ไม่นับสัญญา (ช่วงต้องผ่านตามลำดับ)', async () => {
    const checkedAt = at('2026-11-10T03:00:00.000Z');
    const db = mockDb({
      firsts: [{ customerId: 'a', min: checkedAt }],
      contracts: [{ customerId: 'a', createdAt: at('2026-11-14T03:00:00.000Z') }],
      customers: [{ id: 'a', acquisitionSource: null, referredById: null }],
    });
    const [row] = await loadCreditFunnelEntries(db as never, SINCE, AS_OF);
    expect(row.approvedAt).toBeNull();
    expect(row.contractedAt).toBeNull();
  });

  it('ที่มาใช้ห้องแชทแรกในลำดับ lastMessageAt desc, id asc (ห้องที่ไม่ถูกลบ)', async () => {
    const db = mockDb({
      firsts: [{ customerId: 'a', min: at('2026-11-10T03:00:00.000Z') }],
      customers: [{ id: 'a', acquisitionSource: null, referredById: 'r1' }],
      rooms: [
        { customerId: 'a', channel: 'LINE_SHOP' },
        { customerId: 'a', channel: 'FACEBOOK' },
      ],
    });
    const [row] = await loadCreditFunnelEntries(db as never, SINCE, AS_OF);
    expect(row.source).toBe('LINE');
    expect(db.chatRoom.findMany).toHaveBeenCalledWith({
      where: { customerId: { in: ['a'] }, deletedAt: null },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
      select: { customerId: true, channel: true },
    });
  });

  it('ลูกค้าที่หาไม่เจอ (ถูกลบระหว่างทาง) ถูกข้าม', async () => {
    const db = mockDb({ firsts: [{ customerId: 'gone', min: at('2026-11-10T03:00:00.000Z') }] });
    expect(await loadCreditFunnelEntries(db as never, SINCE, AS_OF)).toEqual([]);
  });
});
