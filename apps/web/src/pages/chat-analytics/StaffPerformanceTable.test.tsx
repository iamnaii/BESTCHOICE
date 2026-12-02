import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ChatStaffMetrics } from '@installment/shared';
import StaffPerformanceTable from './StaffPerformanceTable';

const metrics = {
  cycles: 3,
  rooms: 3,
  nResponded: 3,
  nAwaiting: 0,
  nResolvedWithoutReply: 0,
  humanMedianMinutes: 4,
  humanP90Minutes: 9,
  humanSamples: 3,
  botMedianMinutes: null,
  botP90Minutes: null,
  botSamples: 0,
  slaBreached: 0,
  slaSamples: 0,
};

describe('StaffPerformanceTable — ชื่อผู้ตอบ "ชื่อ นามสกุล (ชื่อเล่น)"', () => {
  it('แสดงชื่อเล่นในวงเล็บ · ผู้ตอบที่ไม่ทราบตัวคงข้อความเดิม', () => {
    const data: ChatStaffMetrics[] = [
      { ...metrics, staffId: 's1', name: 'พนักงาน ทดสอบ', nickname: 'ต้น' },
      { ...metrics, staffId: null, name: 'ไม่ทราบผู้ตอบ', nickname: null },
    ];
    render(<StaffPerformanceTable data={data} total={2} page={1} onPage={vi.fn()} onStaff={vi.fn()} />);
    expect(screen.getByText('พนักงาน ทดสอบ (ต้น)')).toBeVisible();
    expect(screen.getByText('ไม่ทราบผู้ตอบ')).toBeVisible();
  });
});
