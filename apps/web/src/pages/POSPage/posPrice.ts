import {
  CASH_LABEL,
  FINANCE_LABEL,
  INSTALLMENT_LABEL,
  getPositiveDisplayPrices,
  normalizePositive,
  type ProductForDisplay,
} from '@/utils/getDisplayPrices';

export type PosSaleType = 'CASH' | 'EXTERNAL_FINANCE';

export interface PosPrice {
  amount: number | null;
  label: string;
}

/**
 * POS selling price follows the sale type — no fallback across types.
 * CASH → cash price. EXTERNAL_FINANCE → finance price, else BESTCHOICE instalment price.
 * Non-positive values yield `amount: null`.
 */
export function resolvePosPrice(product: ProductForDisplay, saleType: PosSaleType): PosPrice {
  const prices = getPositiveDisplayPrices(product);
  if (saleType === 'CASH') {
    return { amount: normalizePositive(prices.cash), label: CASH_LABEL };
  }
  const finance = normalizePositive(product.financePrice);
  if (finance !== null) return { amount: finance, label: FINANCE_LABEL };
  const installment = normalizePositive(prices.installment);
  if (installment !== null) return { amount: installment, label: INSTALLMENT_LABEL };
  return { amount: null, label: FINANCE_LABEL };
}

export const MISSING_PRICE_MESSAGE: Record<PosSaleType, string> = {
  CASH: 'ยังไม่ได้ตั้งราคาเงินสด กรุณาตรวจราคาสินค้าก่อนบันทึก',
  EXTERNAL_FINANCE: 'ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก',
};
