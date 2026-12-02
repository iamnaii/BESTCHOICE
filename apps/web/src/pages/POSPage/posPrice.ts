import {
  CASH_LABEL,
  FINANCE_LABEL,
  INSTALLMENT_LABEL,
  getGfinSalePrice,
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
 * CASH → cash price. EXTERNAL_FINANCE → `getGfinSalePrice` (the same base the stock and product
 * detail pages quote GFIN with): finance price, else BESTCHOICE instalment price.
 * Non-positive values yield `amount: null`.
 */
export function resolvePosPrice(product: ProductForDisplay, saleType: PosSaleType): PosPrice {
  if (saleType === 'CASH') {
    return {
      amount: normalizePositive(getPositiveDisplayPrices(product).cash),
      label: CASH_LABEL,
    };
  }
  const amount = getGfinSalePrice(product);
  if (amount === null) return { amount: null, label: FINANCE_LABEL };
  return {
    amount,
    label: normalizePositive(product.financePrice) !== null ? FINANCE_LABEL : INSTALLMENT_LABEL,
  };
}

export const MISSING_PRICE_MESSAGE: Record<PosSaleType, string> = {
  CASH: 'ยังไม่ได้ตั้งราคาเงินสด กรุณาตรวจราคาสินค้าก่อนบันทึก',
  EXTERNAL_FINANCE: 'ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก',
};
