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
  ])('%s', (name) => {
    expect(typeof (shared as Record<string, unknown>)[name]).toBe('function');
  });
});
