import { describe, expect, it } from 'vitest';
import { FINANCE_BRANCH_PHONE } from './customer-portal-contact';

describe('เบอร์สาขาเรื่องค่างวด/รหัส/ชำระ/ปิดยอด (คำตัดสินเจ้าของ 30 พ.ย. 2026)', () => {
  it('063-134-6356 ทั้งข้อความและลิงก์โทร', () => {
    expect(FINANCE_BRANCH_PHONE).toEqual({ display: '063-134-6356', href: 'tel:0631346356' });
  });
});
