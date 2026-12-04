import { MISSING_PRICE_MESSAGE, type PosSaleType } from './posPrice';

/** Shown while the GFIN quote for a quotable sale is on its way (summary body and blocker share it). */
export const GFIN_CALCULATING_MESSAGE = 'กำลังคำนวณยอด GFIN…';

export interface SaveBlockerInput {
  hasProduct: boolean;
  hasCustomer: boolean;
  saleType: PosSaleType;
  priceAmount: number | null;
  /** Typed discount (not the trade-in bonus). Negative would raise the price above the list price. */
  discount: number;
  /** Price − typed discount − trade-in bonus. ≤ 0 also stops the GFIN quote, so it must be named here. */
  netAmount: number;
  creditReady: boolean;
  financeCompany: string;
  isGfin: boolean;
  gfinReady: boolean;
  gfinError?: string;
  /** The salesperson switched the GFIN down to baht and emptied it — nothing to quote yet. */
  gfinDownEmpty?: boolean;
  tenderReady: boolean;
  tenderLabel: string;
}

/** First reason the sale cannot be saved yet, or null when it can. */
export function resolveSaveBlocker(input: SaveBlockerInput): string | null {
  if (!input.hasProduct) return 'ยังไม่ได้เลือกสินค้า';
  if (!input.hasCustomer) return 'ยังไม่ได้เลือกลูกค้า';
  if (input.priceAmount === null) return MISSING_PRICE_MESSAGE[input.saleType];
  if (input.discount < 0) return 'ส่วนลดต้องไม่ติดลบ';
  if (input.netAmount <= 0) return 'ส่วนลดต้องน้อยกว่าราคาขาย';
  if (input.saleType === 'CASH' && !input.creditReady) {
    return 'กรุณาตรวจเครดิตเทิร์นและยอดชำระเพิ่มก่อน';
  }
  if (input.saleType === 'EXTERNAL_FINANCE') {
    if (input.financeCompany.trim() === '') return 'ยังไม่ได้เลือกบริษัทไฟแนนซ์';
    if (input.isGfin) {
      if (input.gfinDownEmpty) return 'ยังไม่ได้ใส่เงินดาวน์';
      if (input.gfinError) return input.gfinError;
      if (!input.gfinReady) return GFIN_CALCULATING_MESSAGE;
    }
  }
  if (!input.tenderReady) return `ช่องรับเงินยังไม่ครบ — ${input.tenderLabel}`;
  return null;
}
