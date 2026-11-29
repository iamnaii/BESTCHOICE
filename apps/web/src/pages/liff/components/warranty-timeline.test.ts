import { describe, expect, it } from 'vitest';
import type { LiffDeviceWarranty } from '@installment/shared';
import { bkkDayIndex, warrantyTimeline } from './warranty-timeline';

const NOW = new Date('2026-11-29T05:00:00.000Z'); // 29 พ.ย. 12:00 น. ไทย
const device: LiffDeviceWarranty = {
  title: 'Apple iPhone 13 128GB',
  imeiSerial: '356789104523781',
  purchasedAt: '2026-11-27T03:00:00.000Z',
  shopWarrantyStartDate: '2026-11-27T03:00:00.000Z',
  shopWarrantyEndDate: '2027-01-26T03:00:00.000Z',
  shopWarrantyDays: 60,
  shopWarrantyDaysLeft: 58,
  manufacturerWarrantyEndDate: null,
  manufacturerWarrantyDaysLeft: null,
  exchangeUntil: '2026-12-02T17:00:00.000Z',
  exchangeDaysLeft: 5,
  status: 'IN_SHOP_WARRANTY',
};

describe('bkkDayIndex', () => {
  it('นับวันตามปฏิทินไทย ไม่ขึ้นกับเวลาในวัน', () => {
    expect(bkkDayIndex('2026-11-27T16:30:00.000Z', NOW)).toBe(2); // 27 พ.ย. 23:30 น. ไทย ยังนับเป็นวันที่ 27
    expect(bkkDayIndex('2026-11-27T17:30:00.000Z', NOW)).toBe(1); // 28 พ.ย. 00:30 น. ไทย (UTC ยังเป็น 27) = วันที่ 28
    expect(bkkDayIndex('2026-11-27T03:00:00.000Z', NOW)).toBe(2);
  });
});

describe('warrantyTimeline', () => {
  it('ตัวเลขทองกระดาน Main: ช่วงเปลี่ยนเครื่อง 7/60 · วันนี้ 2/60', () => {
    const t = warrantyTimeline(device, NOW)!;
    expect(t.exchangePct).toBeCloseTo(11.67, 1);
    expect(t.todayPct).toBeCloseTo(3.33, 1);
    expect(t.exchangePassed).toBe(false);
  });

  it('พ้นช่วงเปลี่ยนเครื่องแล้ว ⇒ exchangePassed', () => {
    const t = warrantyTimeline({ ...device, exchangeDaysLeft: null }, new Date('2026-12-11T05:00:00.000Z'))!;
    expect(t.exchangePassed).toBe(true);
    expect(t.todayPct).toBeCloseTo(23.33, 1);
  });

  it('เครื่องไม่มีสิทธิ์เปลี่ยน ⇒ ไม่มีช่วงเปลี่ยน (0%)', () => {
    expect(warrantyTimeline({ ...device, exchangeUntil: null, exchangeDaysLeft: null }, NOW)!.exchangePct).toBe(0);
  });

  it('ประกันร้านหมดแล้ว / ไม่มีประกันร้าน ⇒ ไม่มีแถบ (null)', () => {
    expect(warrantyTimeline({ ...device, status: 'EXPIRED' }, NOW)).toBeNull();
    expect(warrantyTimeline({ ...device, shopWarrantyEndDate: null, status: 'IN_MANUFACTURER' }, NOW)).toBeNull();
    expect(warrantyTimeline({ ...device, shopWarrantyStartDate: null }, NOW)).toBeNull();
  });
});
