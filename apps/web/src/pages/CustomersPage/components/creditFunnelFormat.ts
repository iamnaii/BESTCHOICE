import type { CreditFunnelPeriod } from '@installment/shared';

/** ป้ายตัวเลือก "ช่วงเวลา" ตามแบบที่เจ้าของอนุมัติ */
export const CREDIT_FUNNEL_PERIOD_LABELS: Record<CreditFunnelPeriod, string> = {
  '30d': '30 วันล่าสุด',
  '90d': '90 วันล่าสุด',
  year: 'ปีนี้',
};

export function formatFunnelPercent(part: number, whole: number): string {
  if (whole <= 0) return '—';
  return `${Math.round((part * 100) / whole)}%`;
}

export function formatFunnelDays(days: number | null): string {
  return days == null ? '—' : `${days.toFixed(1)} วัน`;
}
