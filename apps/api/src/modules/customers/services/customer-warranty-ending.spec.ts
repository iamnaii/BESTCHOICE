import { scopePartyCustomerWhere } from '../../employee-access/access-party-query-plan';
import {
  loadShopWarrantyEnding,
  shopWarrantyEndingRange,
  shopWarrantyEndingWhere,
} from './customer-warranty-ending';

// 28 พ.ย. 2569 10:00 น. เวลาไทย
const AS_OF = new Date('2026-11-28T03:00:00.000Z');

describe('shopWarrantyEndingRange', () => {
  it('00:00 น. วันนี้ (ไทย) ถึงก่อน 00:00 น. ของอีก 15 วัน ⇒ เหลือ 0–14 วัน', () => {
    expect(shopWarrantyEndingRange(AS_OF, 14)).toEqual({
      gte: new Date('2026-11-27T17:00:00.000Z'),
      lt: new Date('2026-12-12T17:00:00.000Z'),
    });
  });

  it('เกณฑ์ตั้งได้ (SystemConfig) — 30 วัน ⇒ ถึงก่อน 00:00 น. ของอีก 31 วัน', () => {
    expect(shopWarrantyEndingRange(AS_OF, 30)).toEqual({
      gte: new Date('2026-11-27T17:00:00.000Z'),
      lt: new Date('2026-12-28T17:00:00.000Z'),
    });
  });
});

describe('loadShopWarrantyEnding', () => {
  function db(contracts: unknown[], sales: unknown[]) {
    return {
      contract: { findMany: jest.fn().mockResolvedValue(contracts) },
      sale: { findMany: jest.fn().mockResolvedValue(sales) },
    };
  }

  it('ไม่มีลูกค้า = ไม่ยิงคำค้น', async () => {
    const client = db([], []);
    expect(await loadShopWarrantyEnding(client as never, [], AS_OF, 14)).toEqual(new Map());
    expect(client.contract.findMany).not.toHaveBeenCalled();
  });

  it('เลือกวันหมดที่ใกล้ที่สุดข้ามสัญญาและใบขาย · นับวันที่เหลือตามปฏิทินไทย', async () => {
    const client = db(
      [
        { customerId: 'a', shopWarrantyEndDate: new Date('2026-12-08T05:00:00.000Z') },
        { customerId: 'b', shopWarrantyEndDate: new Date('2026-12-06T05:00:00.000Z') },
      ],
      [
        { customerId: 'a', shopWarrantyEndDate: new Date('2026-11-30T05:00:00.000Z') },
        { customerId: null, shopWarrantyEndDate: new Date('2026-11-29T05:00:00.000Z') },
      ],
    );
    const result = await loadShopWarrantyEnding(client as never, ['a', 'b'], AS_OF, 14);
    expect(result).toEqual(
      new Map([
        ['a', { endDate: new Date('2026-11-30T05:00:00.000Z'), daysLeft: 2 }],
        ['b', { endDate: new Date('2026-12-06T05:00:00.000Z'), daysLeft: 8 }],
      ]),
    );
    const contractWhere = client.contract.findMany.mock.calls[0][0].where;
    expect(contractWhere).toMatchObject({
      customerId: { in: ['a', 'b'] },
      deletedAt: null,
      shopWarrantyEndDate: shopWarrantyEndingRange(AS_OF, 14),
    });
    expect(contractWhere.status.in).toEqual(['ACTIVE', 'OVERDUE', 'DEFAULT', 'COMPLETED', 'EARLY_PAYOFF']);
  });

  it('ระบบสิทธิ์รายคน: อ่านเฉพาะสัญญา/ใบขายในขอบเขต', async () => {
    const client = db([], []);
    const plan = { purchaseContract: { scope: 'contract' }, sale: { scope: 'sale' } };
    await loadShopWarrantyEnding(client as never, ['a'], AS_OF, 14, plan as never);
    expect(client.contract.findMany.mock.calls[0][0].where.AND).toEqual(plan.purchaseContract);
    expect(client.sale.findMany.mock.calls[0][0].where.AND).toEqual(plan.sale);
  });
});

describe('shopWarrantyEndingWhere', () => {
  it('ผ่านตัวกรองของระบบสิทธิ์รายคนได้ (ฟิลด์ shopWarrantyEndDate อยู่ในรายการที่อนุญาต)', async () => {
    const plan = { purchaseContract: { p: 1 }, sale: { s: 1 } };
    await expect(
      scopePartyCustomerWhere(plan as never, shopWarrantyEndingWhere(AS_OF, 14)),
    ).resolves.toBeDefined();
  });
});
