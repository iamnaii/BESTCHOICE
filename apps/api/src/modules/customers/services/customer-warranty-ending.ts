import { ContractStatus, Prisma, PrismaClient } from '@prisma/client';
import { CUSTOMER_BOUGHT_SALE_TYPES } from '@installment/shared';
import type { PartyQueryPlan } from '../../employee-access/access-party-query-plan';
import { addBkkDays, bangkokDayDiff, bangkokStartOfDay } from '../../../utils/date.util';

/**
 * ตัวกรอง "ประกันร้านเหลือไม่เกิน N วัน" แท็บลูกค้า (CRM ก้อน 1B) — นิยามที่เดียว
 * ใช้ทั้งเงื่อนไขของรายการ ป้าย "เหลือ N วัน" และการเรียง
 * N = SystemConfig `crm_shop_warranty_ending_days` (เจ้าของแก้ได้ · ไม่มี/ผิดรูป/นอกช่วง =
 * `SHOP_WARRANTY_ENDING_DAYS` 14 ของ `@installment/shared`) — ผู้เรียกอ่านครั้งเดียวต่อคำขอแล้วส่งเข้ามา
 *
 * วันหมด = `shopWarrantyEndDate` บนสัญญา/ใบขาย (เวลาขาย + จำนวนวันประกัน — `shopWarrantyDatesFor`)
 * นับวันที่เหลือตามปฏิทินไทย · ลูกค้าหลายเครื่องใช้วันหมดที่ใกล้ที่สุด (ไม่ใช่ประกันของเครื่องล่าสุด)
 */

export const CRM_SHOP_WARRANTY_ENDING_DAYS_KEY = 'crm_shop_warranty_ending_days';
export const CRM_SHOP_WARRANTY_ENDING_MIN_DAYS = 1;
export const CRM_SHOP_WARRANTY_ENDING_MAX_DAYS = 90;

/** สัญญาที่ลูกค้ายังถือเครื่อง — ยึดคืน/ยกเลิก/ตัดหนี้สูญ ไม่มีประกันให้ตาม */
export const SHOP_WARRANTY_CONTRACT_STATUSES: ContractStatus[] = [
  'ACTIVE',
  'OVERDUE',
  'DEFAULT',
  'COMPLETED',
  'EARLY_PAYOFF',
];

const SALE_TYPES = [...CUSTOMER_BOUGHT_SALE_TYPES];

export type WarrantyEndingDb = Pick<PrismaClient, 'contract' | 'sale'>;

export interface ShopWarrantyEnding {
  endDate: Date;
  daysLeft: number;
}

/** [00:00 น. วันนี้, 00:00 น. ของอีก days + 1 วัน) เวลาไทย ⇒ เหลือ 0–days วัน (14 ⇒ 0–14) */
export function shopWarrantyEndingRange(asOf: Date, days: number): { gte: Date; lt: Date } {
  const start = bangkokStartOfDay(asOf);
  return { gte: start, lt: addBkkDays(start, days + 1) };
}

export function shopWarrantyEndingWhere(asOf: Date, days: number): Prisma.CustomerWhereInput {
  const range = shopWarrantyEndingRange(asOf, days);
  return {
    OR: [
      {
        contracts: {
          some: {
            deletedAt: null,
            status: { in: SHOP_WARRANTY_CONTRACT_STATUSES },
            shopWarrantyEndDate: range,
          },
        },
      },
      {
        sales: {
          some: { deletedAt: null, saleType: { in: SALE_TYPES }, shopWarrantyEndDate: range },
        },
      },
    ],
  };
}

export async function loadShopWarrantyEnding(
  db: WarrantyEndingDb,
  customerIds: readonly string[],
  asOf: Date,
  days: number,
  plan?: PartyQueryPlan,
): Promise<Map<string, ShopWarrantyEnding>> {
  const result = new Map<string, ShopWarrantyEnding>();
  if (!customerIds.length) return result;
  const ids = [...new Set(customerIds)];
  const range = shopWarrantyEndingRange(asOf, days);
  const [contracts, sales] = await Promise.all([
    db.contract.findMany({
      where: {
        customerId: { in: ids },
        deletedAt: null,
        status: { in: SHOP_WARRANTY_CONTRACT_STATUSES },
        shopWarrantyEndDate: range,
        ...(plan ? { AND: plan.purchaseContract } : {}),
      },
      select: { customerId: true, shopWarrantyEndDate: true },
    }),
    db.sale.findMany({
      where: {
        customerId: { in: ids },
        deletedAt: null,
        saleType: { in: SALE_TYPES },
        shopWarrantyEndDate: range,
        ...(plan ? { AND: plan.sale } : {}),
      },
      select: { customerId: true, shopWarrantyEndDate: true },
    }),
  ]);
  for (const row of [...contracts, ...sales] as Array<{
    customerId: string | null;
    shopWarrantyEndDate: Date | null;
  }>) {
    if (!row.customerId || !row.shopWarrantyEndDate) continue;
    const current = result.get(row.customerId);
    if (!current || row.shopWarrantyEndDate < current.endDate) {
      result.set(row.customerId, {
        endDate: row.shopWarrantyEndDate,
        daysLeft: bangkokDayDiff(asOf, row.shopWarrantyEndDate),
      });
    }
  }
  return result;
}
