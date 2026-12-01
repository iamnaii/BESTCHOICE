import { describe, expect, it } from 'vitest';
import { CUSTOMER_RECEIPT_TYPE_LABELS, customerReceiptLabel } from './customer-receipt-labels';

describe('ป้ายใบเสร็จที่ลูกค้าเห็น (LINE + หน้าร้าน)', () => {
  it('ชุดเดียวกับหน้า "ใบเสร็จของฉัน" ใน LINE', () => {
    expect(CUSTOMER_RECEIPT_TYPE_LABELS).toEqual({
      INSTALLMENT: 'ค่างวด',
      PAYMENT: 'ค่างวด',
      DOWN_PAYMENT: 'เงินดาวน์',
      EARLY_PAYOFF: 'ปิดยอด',
      CREDIT_NOTE: 'ใบลดหนี้',
      RESCHEDULE_FEE: 'ปรับดิว',
      ADVANCE_SURPLUS: 'เงินรับล่วงหน้า',
    });
  });

  it('ใบผูกงวด = "ค่างวด งวดที่ 4" (mockup History) · ไม่ผูกงวด = ป้ายอย่างเดียว · ไม่รู้จัก = "ใบเสร็จ"', () => {
    expect(customerReceiptLabel({ receiptType: 'INSTALLMENT', installmentNo: 4 })).toBe(
      'ค่างวด งวดที่ 4',
    );
    expect(customerReceiptLabel({ receiptType: 'EARLY_PAYOFF', installmentNo: null })).toBe(
      'ปิดยอด',
    );
    expect(customerReceiptLabel({ receiptType: 'SOMETHING_NEW', installmentNo: null })).toBe(
      'ใบเสร็จ',
    );
  });
});
