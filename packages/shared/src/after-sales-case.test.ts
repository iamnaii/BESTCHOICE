import { describe, expect, it } from 'vitest';
import { afterSalesOutcomeLabel, afterSalesStageTone } from './after-sales-case';

describe('เคสหลังการขายที่ลูกค้าเห็น', () => {
  it('โทนป้ายขั้น: รอทำ = warning · รอลูกค้ามา = primary · อื่น = neutral', () => {
    for (const label of ['กำลังซ่อม', 'รอผู้จัดการยืนยัน', 'รออนุมัติ', 'รับเรื่องแล้ว']) {
      expect(afterSalesStageTone(label)).toBe('warning');
    }
    expect(afterSalesStageTone('รอรับเครื่อง')).toBe('primary');
    expect(afterSalesStageTone('รอทำสัญญาใหม่')).toBe('primary');
    expect(afterSalesStageTone('ปิดเคส')).toBe('neutral');
    expect(afterSalesStageTone('ป้ายที่ไม่รู้จัก')).toBe('neutral');
  });

  it('ชื่อชนิดเคส', () => {
    expect(afterSalesOutcomeLabel('REPAIR')).toBe('ส่งซ่อม');
    expect(afterSalesOutcomeLabel('SAME_MODEL_EXCHANGE')).toBe('เปลี่ยนเครื่อง');
    expect(afterSalesOutcomeLabel('CASH_SAME_MODEL_EXCHANGE')).toBe('เปลี่ยนเครื่อง');
    expect(afterSalesOutcomeLabel('PRICED_EXCHANGE')).toBe('เปลี่ยนรุ่น');
    expect(afterSalesOutcomeLabel(null)).toBeNull();
  });
});
