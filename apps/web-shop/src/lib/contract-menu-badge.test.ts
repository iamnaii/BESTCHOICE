import { describe, expect, it } from 'vitest';
import { CONTRACT_MENU_BADGE_HIDDEN_FROM, showContractMenuBadge } from './contract-menu-badge';

/** คำตัดสินเจ้าของ 30 พ.ย. 2026 — ป้าย "ใหม่" ของเมนู "สัญญาของฉัน" แสดงถึงสิ้นวัน 31 ม.ค. 2570 เวลาไทย */
describe('ป้าย "ใหม่" ของเมนู "สัญญาของฉัน"', () => {
  it('ขอบ = 00:00 น. 1 ก.พ. 2570 เวลาไทย (= 31 ม.ค. 2027 17:00 UTC)', () => {
    expect(new Date(CONTRACT_MENU_BADGE_HIDDEN_FROM).toISOString()).toBe(
      '2027-01-31T17:00:00.000Z',
    );
  });

  it('แสดงถึงเสี้ยววินาทีสุดท้ายของ 31 ม.ค. 2570 เวลาไทย', () => {
    expect(showContractMenuBadge(new Date('2026-12-01T10:00:00+07:00'))).toBe(true);
    expect(showContractMenuBadge(new Date('2027-01-31T23:59:59.999+07:00'))).toBe(true);
    expect(showContractMenuBadge(new Date('2027-01-31T16:59:59.999Z'))).toBe(true);
  });

  it('ซ่อนตั้งแต่ 00:00 น. 1 ก.พ. 2570 เวลาไทย', () => {
    expect(showContractMenuBadge(new Date('2027-02-01T00:00:00+07:00'))).toBe(false);
    expect(showContractMenuBadge(new Date('2027-01-31T17:00:00Z'))).toBe(false);
    expect(showContractMenuBadge(new Date('2027-06-01T09:00:00+07:00'))).toBe(false);
  });
});
