import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import DashboardStaff from './DashboardStaff';
import type { StaffPerformance } from '../types';

const staffPerf: StaffPerformance = {
  salesMetrics: [
    { salespersonId: 's1', name: 'พนักงาน ทดสอบ', nickname: 'ต้น', branch: 'สาขาทดสอบ', totalContracts: 3, totalSales: 30000, overdueCount: 0, overdueRate: 0 },
    { salespersonId: 's2', name: 'ผู้ขาย ไม่มีชื่อเล่น', nickname: null, branch: 'สาขาทดสอบ', totalContracts: 1, totalSales: 9000, overdueCount: 0, overdueRate: 0 },
  ],
  recentActivity: [],
};

describe('DashboardStaff — ชื่อพนักงาน "ชื่อ นามสกุล (ชื่อเล่น)"', () => {
  it('ตารางยอดขายรายคนแสดงชื่อเล่นในวงเล็บ · ไม่มีชื่อเล่นแสดงชื่ออย่างเดียว', () => {
    render(
      <DashboardStaff
        userRole="OWNER"
        aging={undefined}
        agingError={false}
        refetchAging={() => {}}
        staffPerf={staffPerf}
        staffError={false}
        refetchStaff={() => {}}
      />,
    );
    expect(screen.getByRole('cell', { name: 'พนักงาน ทดสอบ (ต้น)' })).toBeVisible();
    expect(screen.getByRole('cell', { name: 'ผู้ขาย ไม่มีชื่อเล่น' })).toBeVisible();
  });
});
