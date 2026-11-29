import { BadRequestException } from '@nestjs/common';
import { buildQueryService, enrichmentMocks } from './__tests__/mock-customer-db';

const DAY = 86_400_000;
const AS_OF = new Date('2026-11-28T03:00:00.000Z');
const daysAgo = (n: number) => new Date(AS_OF.getTime() - n * DAY);

/** ผู้สมัครขั้นเครดิต: a ผ่าน 5 วัน · b ผ่าน 1 วัน · c รอตรวจ */
const CANDIDATES = [
  { id: 'chk-a', customerId: 'a', status: 'APPROVED', createdAt: daysAgo(9), approvals: [{ createdAt: daysAgo(5) }] },
  { id: 'chk-b', customerId: 'b', status: 'APPROVED', createdAt: daysAgo(2), approvals: [{ createdAt: daysAgo(1) }] },
  { id: 'chk-c', customerId: 'c', status: 'MANUAL_REVIEW', createdAt: daysAgo(3), approvals: [] },
];

function prospectRow(id: string) {
  return {
    id, name: `ผู้สนใจ ${id}`, nickname: null, nationalId: null, phone: null,
    createdAt: new Date('2026-01-01T00:00:00Z'), creditChecks: [], creditCheckStatus: 'NONE',
    acquisitionSource: null, referredById: null, tags: [],
  };
}

function fixture() {
  const customerFindMany = jest.fn(async (args: { take?: number; where?: unknown }) =>
    // คำค้นผู้สมัครของการเรียงในหน่วยความจำไม่มี take · คำค้นหน้ามี take = limit
    args.take === undefined
      ? [{ id: 'b', _count: { contracts: 0 }, creditChecks: [] }, { id: 'a', _count: { contracts: 0 }, creditChecks: [] }]
      : [prospectRow('b'), prospectRow('a')],
  );
  const count = jest.fn().mockResolvedValue(2);
  const creditCheckFindMany = jest.fn(async (args: { distinct?: string[] }) =>
    args.distinct ? CANDIDATES.map(({ id }) => ({ id })) : CANDIDATES,
  );
  const db = {
    ...enrichmentMocks(),
    customer: { findMany: customerFindMany, count },
    creditCheck: { findMany: creditCheckFindMany },
  };
  const tier = { getCustomerTiers: jest.fn(async () => new Map()) };
  return { service: buildQueryService(db, tier), customerFindMany, count, creditCheckFindMany };
}

/** where ของ count ทุกครั้งเป็นสตริง — หา predicate ของการ์ดใบไหนได้ง่าย */
const countWheres = (count: jest.Mock) => count.mock.calls.map(([args]) => JSON.stringify(args.where));

describe('ขั้นเครดิตบนแท็บผู้สนใจ', () => {
  it('การ์ดนับจากชุดเลขลูกค้าของแต่ละขั้น · ค้างเกิน = ผ่านมาแล้วไม่น้อยกว่า 3 วัน', async () => {
    const { service, count } = fixture();
    const result = await service.findAll({ view: 'prospects' }, undefined, AS_OF);
    const wheres = countWheres(count);
    expect(wheres.some((w) => w.includes('{"id":{"in":["c"]}}'))).toBe(true);
    expect(wheres.some((w) => w.includes('{"id":{"in":["a","b"]}}'))).toBe(true);
    expect(wheres.some((w) => w.includes('{"id":{"in":["a"]}}'))).toBe(true);
    expect(result.summary).toMatchObject({ creditApprovedOverdueDays: 3 });
    expect(Object.keys(result.summary)).toEqual([
      'total', 'contacted7d', 'checkingCredit', 'creditApproved', 'silent30d',
      'creditApprovedOverdue', 'creditApprovedOverdueDays',
    ]);
  });

  it('credit=APPROVED_WAITING กรองด้วยชุดเลขเดียวกับการ์ด และเรียงค้างนานก่อน', async () => {
    const { service, customerFindMany } = fixture();
    const result = await service.findAll({ view: 'prospects', credit: 'APPROVED_WAITING' }, undefined, AS_OF);
    const where = customerFindMany.mock.calls[0][0].where;
    expect(JSON.stringify(where)).toContain('{"id":{"in":["a","b"]}}');
    // a ผ่านมา 5 วัน มาก่อน b ที่ผ่านมา 1 วัน แม้ฐานข้อมูลคืน b ก่อน
    expect(result.data.map((row: { id: string }) => row.id)).toEqual(['a', 'b']);
    expect(result.data[0]).toMatchObject({
      creditStage: 'APPROVED_WAITING',
      creditStageSince: daysAgo(5).toISOString(),
    });
  });

  it('ส่ง sortBy มาเอง = ไม่เรียงตามวันค้าง', async () => {
    const { service } = fixture();
    const result = await service.findAll(
      { view: 'prospects', credit: 'APPROVED_WAITING', sortBy: 'name', sortOrder: 'asc' },
      undefined,
      AS_OF,
    );
    expect(result.data.map((row: { id: string }) => row.id)).toEqual(['b', 'a']);
  });

  it('แท็บลูกค้ามองข้าม credit และไม่อ่านใบตรวจเครดิต', async () => {
    const { service, customerFindMany, creditCheckFindMany } = fixture();
    await service.findAll({ view: 'customers', credit: 'CHECKING' }, undefined, AS_OF);
    expect(JSON.stringify(customerFindMany.mock.calls[0][0].where)).not.toContain('"id":{"in"');
    expect(creditCheckFindMany).not.toHaveBeenCalled();
  });

  it('ค่า credit ที่ไม่รู้จัก = 400 ภาษาไทย (findAll ถูกเรียกตรงจาก preview/e2e ด้วย)', async () => {
    const { service } = fixture();
    await expect(service.findAll({ view: 'prospects', credit: 'PASSED' }, undefined, AS_OF)).rejects.toThrow(
      BadRequestException,
    );
  });
});
