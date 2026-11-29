import { BadRequestException } from '@nestjs/common';
import { buildQueryService, enrichmentMocks } from './__tests__/mock-customer-db';
import {
  CRM_SHOP_WARRANTY_ENDING_DAYS_KEY,
  shopWarrantyEndingRange,
  shopWarrantyEndingWhere,
} from './customer-warranty-ending';

const AS_OF = new Date('2026-11-28T03:00:00.000Z');

function customerRow(id: string) {
  return {
    id, name: `ลูกค้า ${id}`, nickname: null, nationalId: null, phone: null,
    createdAt: new Date('2026-01-01T00:00:00Z'), contracts: [], _count: { contracts: 1 },
    creditChecks: [], creditCheckStatus: 'NONE', acquisitionSource: null, referredById: null, tags: [],
  };
}

/** `warrantyDays` = ค่า SystemConfig `crm_shop_warranty_ending_days` (undefined = ไม่มีแถว) */
function fixture(warrantyDays?: string) {
  const customerFindMany = jest.fn(async (args: { take?: number; where?: any }) =>
    args.take === undefined
      ? [{ id: 'a', _count: { contracts: 1 }, creditChecks: [] }, { id: 'b', _count: { contracts: 1 }, creditChecks: [] }]
      : [customerRow('a'), customerRow('b')],
  );
  const count = jest.fn().mockResolvedValue(2);
  const mocks = enrichmentMocks();
  // คำค้นประกันใกล้หมดมี shopWarrantyEndDate ใน where · คำค้นอื่นของ purchase summary ไม่มี
  mocks.contract.findMany.mockImplementation(async (args: { where: { shopWarrantyEndDate?: unknown } }) =>
    args.where.shopWarrantyEndDate
      ? [
          { customerId: 'a', shopWarrantyEndDate: new Date('2026-12-06T05:00:00.000Z') },
          { customerId: 'b', shopWarrantyEndDate: new Date('2026-11-30T05:00:00.000Z') },
        ]
      : [],
  );
  const systemConfig = {
    findFirst: jest.fn(async (args: { where: { key: string } }) =>
      warrantyDays !== undefined && args.where.key === CRM_SHOP_WARRANTY_ENDING_DAYS_KEY
        ? { value: warrantyDays }
        : null,
    ),
  };
  const db = { ...mocks, systemConfig, customer: { findMany: customerFindMany, count } };
  const tier = { getCustomerTiers: jest.fn(async (ids: string[]) => new Map(ids.map((id) => [id, { tier: 'NEW' }]))) };
  return { service: buildQueryService(db, tier), customerFindMany, count, mocks, systemConfig };
}

describe('แท็บลูกค้า — ผ่อนหมด และประกันร้านใกล้หมด', () => {
  it('การ์ดผ่อนหมดนับลูกค้าที่มีสัญญาผ่อนครบ/ปิดก่อนกำหนด', async () => {
    const { service, count } = fixture();
    const result = await service.findAll({ view: 'customers' }, undefined, AS_OF);
    const wheres = count.mock.calls.map(([args]) => JSON.stringify(args.where));
    expect(
      wheres.some((w) => w.includes('{"contracts":{"some":{"deletedAt":null,"status":{"in":["COMPLETED","EARLY_PAYOFF"]}}}}')),
    ).toBe(true);
    expect(result.summary).toMatchObject({ closed: 2 });
  });

  it('warranty=SHOP_ENDING ใช้เงื่อนไขเดียวกับตัวช่วย · เรียงหมดใกล้ก่อน · แถวมีวันที่เหลือ', async () => {
    const { service, customerFindMany } = fixture();
    const result = await service.findAll({ view: 'customers', warranty: 'SHOP_ENDING' }, undefined, AS_OF);
    expect(customerFindMany.mock.calls[0][0].where.AND).toContainEqual(shopWarrantyEndingWhere(AS_OF, 14));
    expect(result.data.map((row: { id: string }) => row.id)).toEqual(['b', 'a']);
    expect(result.data[0]).toMatchObject({
      shopWarrantyEnding: { endDate: '2026-11-30T05:00:00.000Z', daysLeft: 2 },
    });
  });

  it('ไม่ใช้ตัวกรอง = ไม่มีช่อง shopWarrantyEnding และไม่ยิงคำค้นประกัน', async () => {
    const { service, mocks } = fixture();
    const result = await service.findAll({ view: 'customers' }, undefined, AS_OF);
    expect(result.data[0]).toMatchObject({ shopWarrantyEnding: null });
    expect(
      mocks.contract.findMany.mock.calls.some(([args]: [{ where: { shopWarrantyEndDate?: unknown } }]) =>
        Boolean(args.where.shopWarrantyEndDate),
      ),
    ).toBe(false);
  });

  it('แท็บผู้สนใจมองข้าม warranty · ค่าที่ไม่รู้จัก = 400', async () => {
    const { service, customerFindMany } = fixture();
    await service.findAll({ view: 'prospects', warranty: 'SHOP_ENDING' }, undefined, AS_OF);
    expect(JSON.stringify(customerFindMany.mock.calls[0][0].where)).not.toContain('shopWarrantyEndDate');
    await expect(
      service.findAll({ view: 'customers', warranty: 'CENTER' }, undefined, AS_OF),
    ).rejects.toThrow(BadRequestException);
  });
});

// final review Important 3 — เกณฑ์วันเป็นค่าตั้งของระบบ (แก้ได้โดยเจ้าของ) แบบเดียวกับการ์ดเครดิต
describe('แท็บลูกค้า — เกณฑ์ "ประกันร้านเหลือไม่เกิน N วัน" จาก SystemConfig', () => {
  const warrantyKeyReads = (systemConfig: { findFirst: jest.Mock }) =>
    systemConfig.findFirst.mock.calls.filter(
      ([args]: [{ where: { key: string } }]) => args.where.key === CRM_SHOP_WARRANTY_ENDING_DAYS_KEY,
    );

  it('ไม่ตั้งค่า → 14 วัน ทั้งใน summary และตัวกรอง', async () => {
    const { service, customerFindMany } = fixture();
    const result = await service.findAll({ view: 'customers', warranty: 'SHOP_ENDING' }, undefined, AS_OF);
    expect(result.summary).toMatchObject({ shopWarrantyEndingDays: 14 });
    expect(customerFindMany.mock.calls[0][0].where.AND).toContainEqual(shopWarrantyEndingWhere(AS_OF, 14));
  });

  it('ตั้ง 30 → 30 วัน ทั้ง summary ตัวกรอง และคำค้นวันหมดของแถว', async () => {
    const { service, customerFindMany, mocks, systemConfig } = fixture('30');
    const result = await service.findAll({ view: 'customers', warranty: 'SHOP_ENDING' }, undefined, AS_OF);
    expect(result.summary).toMatchObject({ shopWarrantyEndingDays: 30 });
    expect(customerFindMany.mock.calls[0][0].where.AND).toContainEqual(shopWarrantyEndingWhere(AS_OF, 30));
    const warrantyReads = mocks.contract.findMany.mock.calls.filter(
      ([args]: [{ where: { shopWarrantyEndDate?: unknown } }]) => Boolean(args.where.shopWarrantyEndDate),
    );
    expect(warrantyReads.length).toBeGreaterThan(0);
    for (const [args] of warrantyReads)
      expect(args.where.shopWarrantyEndDate).toEqual(shopWarrantyEndingRange(AS_OF, 30));
    // อ่านค่าตั้งครั้งเดียวต่อคำขอ
    expect(warrantyKeyReads(systemConfig)).toHaveLength(1);
  });

  it.each(['0', '91', 'abc'])('ค่านอกช่วง/ไม่ใช่ตัวเลข (%s) → 14 วัน', async (value) => {
    const { service, customerFindMany } = fixture(value);
    const result = await service.findAll({ view: 'customers', warranty: 'SHOP_ENDING' }, undefined, AS_OF);
    expect(result.summary).toMatchObject({ shopWarrantyEndingDays: 14 });
    expect(customerFindMany.mock.calls[0][0].where.AND).toContainEqual(shopWarrantyEndingWhere(AS_OF, 14));
  });

  it('แท็บผู้สนใจไม่อ่านค่าตั้งนี้ และ summary ไม่มีช่องนี้', async () => {
    const { service, systemConfig } = fixture('30');
    const result = await service.findAll({ view: 'prospects', warranty: 'SHOP_ENDING' }, undefined, AS_OF);
    expect(warrantyKeyReads(systemConfig)).toHaveLength(0);
    expect(result.summary).not.toHaveProperty('shopWarrantyEndingDays');
  });
});
