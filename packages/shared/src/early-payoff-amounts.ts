import Decimal from 'decimal.js';
import type { LiffEarlyPayoffQuote } from './liff-types';

export interface EarlyPayoffAmounts {
  /** "ยอดเต็มก่อนหักส่วนลด" — ฐานเดียวกับ totalPayoff (รวม VAT) จึงลบส่วนลดแล้วเท่ายอดที่ต้องชำระ */
  baseBeforeDiscount: number;
  /** "ประหยัด …" = ส่วนลด + ยอดชำระบางส่วนที่หักให้ */
  savings: number;
  /** "จากยอดเต็ม …" = ยอดเต็ม + ค่าปรับค้าง */
  fullWithFees: number;
}

/**
 * ยอดบนหน้าปิดยอด — สูตรเดิมของหน้า LINE (`LiffEarlyPayoff.tsx`) ย้ายมาให้หน้าร้านใช้ร่วม (CRM ก้อน 3) และคิดด้วย Decimal
 * (หน้าเดิมบวกลบ number ตรง ๆ) — ผลปัด 2 ตำแหน่ง
 */
export function earlyPayoffAmounts(
  q: Pick<
    LiffEarlyPayoffQuote,
    'totalPayoff' | 'discount' | 'unpaidLateFees' | 'partiallyPaidCredit'
  >,
): EarlyPayoffAmounts {
  const total = new Decimal(q.totalPayoff);
  const discount = new Decimal(q.discount);
  const fees = new Decimal(q.unpaidLateFees);
  const credit = new Decimal(q.partiallyPaidCredit);
  const base = total.plus(discount).minus(fees).plus(credit);
  return {
    baseBeforeDiscount: base.toDecimalPlaces(2).toNumber(),
    savings: discount.plus(credit).toDecimalPlaces(2).toNumber(),
    fullWithFees: base.plus(fees).toDecimalPlaces(2).toNumber(),
  };
}
