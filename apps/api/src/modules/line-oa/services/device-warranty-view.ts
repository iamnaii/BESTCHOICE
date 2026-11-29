import type { Prisma } from '@prisma/client';
import { CUSTOMER_BOUGHT_SALE_TYPES } from '@installment/shared';
import type { LiffDeviceWarranty, LiffPurchase } from '@installment/shared';
import { detectWarrantyStatus } from '../../repair-tickets/utils/detect-warranty-status';
import { saleSoldAt } from '../../repair-tickets/utils/sale-sold-at';
import { addBkkDays, bangkokDayDiff, bangkokStartOfDay } from '../../../utils/date.util';

/**
 * ประกันของเครื่องที่ลูกค้าเห็นใน LINE (CRM ก้อน 2) — ตัวคำนวณเดียว ใช้ทั้งหน้าสัญญา (`LiffApiService.findCustomerContractsFull`)
 * และหน้า "ประกันของฉัน" (`LiffWarrantyService`) ⇒ สองหน้าแสดงตรงกัน · สถานะมาจาก `detectWarrantyStatus` ตัวเดียวกับหน้าร้าน
 */

/**
 * วันสุดท้ายของช่วงเปลี่ยนเครื่องที่ลูกค้าเห็น = วันที่ 6 นับจากวันรับเครื่อง (วันรับเครื่อง = วันที่ 0 · ปฏิทินไทย)
 * คำตัดสินเจ้าของ 29 พ.ย. 2026 — ตรงกับปุ่มเปลี่ยนเครื่องขายสด (`after-sales/utils/cash-exchange-window.ts`) ·
 * **ฝั่งพนักงานไม่เปลี่ยน** (สัญญาผ่อนยังเปลี่ยนได้ถึงวันที่ 7 ตามเวลา · ป้ายใบซ่อมนับ 0–7) — ลูกค้าเห็นวันที่ไม่เกินที่ร้านทำได้
 */
export const CUSTOMER_EXCHANGE_LAST_DAY = 6;

export const WARRANTY_PRODUCT_SELECT = {
  brand: true,
  model: true,
  storage: true,
  imeiSerial: true,
  warrantyExpireDate: true,
  category: true,
} satisfies Prisma.ProductSelect;

/** เครื่องที่แสดงในหน้าลูกค้า (คำตัดสินเจ้าของ 29 พ.ย.: มือถือ/แท็บเล็ตเท่านั้น — อุปกรณ์เสริมไม่ขึ้นทั้งหน้าสัญญาและ "ประกันของฉัน") */
export const WARRANTY_DEVICE_CATEGORIES = ['PHONE_NEW', 'PHONE_USED', 'TABLET'] as const;

/** ใบขายที่ลูกค้าซื้อเอง (ขายสด / ไฟแนนซ์นอก) — ใบขายของสัญญาผ่อนมี `contractId` และอยู่ที่สัญญาแล้ว · ใบยกเลิก = `deletedAt` */
export const PURCHASE_SALE_WHERE = {
  contractId: null,
  deletedAt: null,
  saleType: { in: [...CUSTOMER_BOUGHT_SALE_TYPES] },
  product: { category: { in: [...WARRANTY_DEVICE_CATEGORIES] } },
} satisfies Prisma.SaleWhereInput;

export const PURCHASE_SALE_SELECT = {
  id: true,
  saleType: true,
  createdAt: true,
  shopWarrantyStartDate: true,
  shopWarrantyEndDate: true,
  product: { select: WARRANTY_PRODUCT_SELECT },
} satisfies Prisma.SaleSelect;

export interface WarrantyProduct {
  brand: string | null;
  model: string | null;
  storage: string | null;
  imeiSerial: string | null;
  warrantyExpireDate: Date | null;
  category?: string | null;
}

export type WarrantySource =
  | { sale: { createdAt: Date; shopWarrantyStartDate: Date | null; shopWarrantyEndDate: Date | null } }
  | {
      contract: {
        createdAt: Date;
        deviceReceivedAt: Date | null;
        shopWarrantyStartDate: Date | null;
        shopWarrantyEndDate: Date | null;
      };
    };

export interface PurchaseSaleRow {
  id: string;
  saleType: string;
  createdAt: Date;
  shopWarrantyStartDate: Date | null;
  shopWarrantyEndDate: Date | null;
  product: WarrantyProduct | null;
}

/** วันที่เหลือแบบปัดขึ้นเป็นวัน — หมดแล้ว = null (สูตรเดิมของหน้า "ประกันของฉัน") */
function daysLeft(end: Date | null | undefined, now: Date): number | null {
  if (!end) return null;
  const diff = Math.ceil((end.getTime() - now.getTime()) / 86_400_000);
  return diff > 0 ? diff : null;
}

/** ช่วงเปลี่ยนเครื่องของลูกค้า — มือสองเท่านั้น · `daysLeft` รวมวันนี้ · พ้นช่วง = null แต่ `until` ยังมี (แถบเวลาแสดงว่าผ่านแล้ว) */
export function exchangeWindow(
  category: string | null | undefined,
  anchor: Date | null,
  now: Date,
): { until: Date; daysLeft: number | null } | null {
  if (category !== 'PHONE_USED' || !anchor) return null;
  const until = addBkkDays(bangkokStartOfDay(anchor), CUSTOMER_EXCHANGE_LAST_DAY);
  const day = bangkokDayDiff(anchor, now);
  const inWindow = day >= 0 && day <= CUSTOMER_EXCHANGE_LAST_DAY;
  return { until, daysLeft: inWindow ? CUSTOMER_EXCHANGE_LAST_DAY + 1 - day : null };
}

export function toDeviceWarranty(
  product: WarrantyProduct | null,
  source: WarrantySource,
  now: Date = new Date(),
): LiffDeviceWarranty | null {
  if (!product) return null;

  const isSale = 'sale' in source;
  const shopEnd = isSale ? source.sale.shopWarrantyEndDate : source.contract.shopWarrantyEndDate;
  const shopStart = isSale
    ? source.sale.shopWarrantyStartDate
    : (source.contract.shopWarrantyStartDate ?? source.contract.deviceReceivedAt);
  const purchasedAt = isSale
    ? source.sale.createdAt
    : (source.contract.deviceReceivedAt ?? source.contract.createdAt);
  // จุดเริ่ม 7 วัน: สัญญา = วันรับเครื่อง ถ้ามี ไม่งั้นวันเริ่มประกันร้าน — คำตัดสินเจ้าของ 29 พ.ย. · ใบขาย = วันขาย
  const anchor = isSale
    ? saleSoldAt(source.sale)
    : (source.contract.deviceReceivedAt ?? source.contract.shopWarrantyStartDate);

  // ตัวตัดสินเดียวกับหน้าร้าน/ใบซ่อม — ใบขายส่งเฉพาะวันหมดประกันร้าน (พฤติกรรมเดิมของหน้า "ประกันของฉัน")
  const raw = detectWarrantyStatus(
    isSale
      ? { sale: { shopWarrantyEndDate: shopEnd }, product }
      : {
          contract: { deviceReceivedAt: source.contract.deviceReceivedAt, shopWarrantyEndDate: shopEnd },
          product,
        },
  );
  const manufacturerActive = !!product.warrantyExpireDate && product.warrantyExpireDate > now;
  const status: LiffDeviceWarranty['status'] =
    raw === 'IN_SHOP_WARRANTY' || (raw === 'IN_7DAY_DEFECT' && shopEnd)
      ? 'IN_SHOP_WARRANTY'
      : raw === 'IN_MANUFACTURER' || (raw === 'IN_7DAY_DEFECT' && manufacturerActive)
        ? 'IN_MANUFACTURER'
        : 'EXPIRED';

  const window = exchangeWindow(product.category, anchor, now);

  return {
    title: [product.brand, product.model, product.storage].filter(Boolean).join(' '),
    imeiSerial: product.imeiSerial,
    purchasedAt: purchasedAt?.toISOString() ?? null,
    shopWarrantyStartDate: shopStart?.toISOString() ?? null,
    shopWarrantyEndDate: shopEnd?.toISOString() ?? null,
    shopWarrantyDays: shopStart && shopEnd ? bangkokDayDiff(shopStart, shopEnd) : null,
    shopWarrantyDaysLeft: daysLeft(shopEnd, now),
    manufacturerWarrantyEndDate: product.warrantyExpireDate?.toISOString() ?? null,
    manufacturerWarrantyDaysLeft: daysLeft(product.warrantyExpireDate, now),
    exchangeUntil: window ? window.until.toISOString() : null,
    exchangeDaysLeft: window?.daysLeft ?? null,
    status,
  };
}

export function toPurchases(sales: PurchaseSaleRow[], now: Date = new Date()): LiffPurchase[] {
  const rows: LiffPurchase[] = [];
  for (const s of sales) {
    const device = toDeviceWarranty(s.product, { sale: s }, now);
    if (!device) continue;
    rows.push({
      saleId: s.id,
      saleType: s.saleType === 'EXTERNAL_FINANCE' ? 'EXTERNAL_FINANCE' : 'CASH',
      purchasedAt: s.createdAt.toISOString(),
      device,
    });
  }
  return rows;
}
