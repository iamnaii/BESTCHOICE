import { describe, expect, it } from 'vitest';
import * as shared from './index';

/** CRM ก้อน 3 — สูตรที่หน้า LINE การเงินและหน้า "สัญญาของฉัน" ของหน้าร้านใช้ร่วมกัน ต้อง export จาก index */
describe('สูตรหน้าลูกค้าใน packages/shared', () => {
  it.each([
    'journeySteps',
    'journeyProgressIndex',
    'journeyFootnote',
    'bkkDayIndex',
    'warrantyTimeline',
    'earlyPayoffDiscountCopy',
    'payAmountLabel',
    'payAllocationLineLabel',
    'afterSalesStageTone',
    'afterSalesOutcomeLabel',
    'customerReceiptLabel',
    'earlyPayoffAmounts',
  ])('%s', (name) => {
    expect(typeof (shared as Record<string, unknown>)[name]).toBe('function');
  });

  it('FINANCE_BRANCH_PHONE · CUSTOMER_RECEIPT_TYPE_LABELS', () => {
    expect(shared.FINANCE_BRANCH_PHONE.display).toBe('063-134-6356');
    expect(shared.CUSTOMER_RECEIPT_TYPE_LABELS.INSTALLMENT).toBe('ค่างวด');
  });
});
