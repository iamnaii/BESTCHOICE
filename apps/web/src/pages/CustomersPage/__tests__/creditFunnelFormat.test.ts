import { describe, expect, it } from 'vitest';
import {
  CREDIT_FUNNEL_PERIOD_LABELS,
  formatFunnelDays,
  formatFunnelPercent,
} from '../components/creditFunnelFormat';

describe('creditFunnelFormat', () => {
  it('ป้ายช่วงเวลาตามแบบ', () => {
    expect(CREDIT_FUNNEL_PERIOD_LABELS).toEqual({
      '30d': '30 วันล่าสุด',
      '90d': '90 วันล่าสุด',
      year: 'ปีนี้',
    });
  });
  it('เปอร์เซ็นต์ปัดเป็นจำนวนเต็ม · ตัวหาร 0 = ขีด', () => {
    expect(formatFunnelPercent(66, 120)).toBe('55%');
    expect(formatFunnelPercent(47, 66)).toBe('71%');
    expect(formatFunnelPercent(1, 6)).toBe('17%');
    expect(formatFunnelPercent(0, 5)).toBe('0%');
    expect(formatFunnelPercent(0, 0)).toBe('—');
  });
  it('วันทศนิยม 1 ตำแหน่ง · null = ขีด', () => {
    expect(formatFunnelDays(1.6)).toBe('1.6 วัน');
    expect(formatFunnelDays(6)).toBe('6.0 วัน');
    expect(formatFunnelDays(null)).toBe('—');
  });
});
