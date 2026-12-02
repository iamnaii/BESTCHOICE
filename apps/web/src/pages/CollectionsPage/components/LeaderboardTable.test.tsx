import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import LeaderboardTable from './LeaderboardTable';

vi.mock('../hooks/useLeaderboard', () => ({
  useLeaderboard: () => ({
    data: [
      { collectorId: 'u1', name: 'ผู้ทวง ทดสอบ', nickname: 'ต้น', assignedCount: 5, promiseKeptPercent: 80, avgDaysToFirstContact: 1, recoveryThisMonth: 9000 },
      { collectorId: 'u2', name: 'ผู้ทวง ไม่มีชื่อเล่น', nickname: null, assignedCount: 3, promiseKeptPercent: 50, avgDaysToFirstContact: 2, recoveryThisMonth: 4000 },
    ],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

describe('LeaderboardTable — ชื่อผู้ติดตามหนี้ "ชื่อ นามสกุล (ชื่อเล่น)"', () => {
  it('แสดงชื่อเล่นในวงเล็บ · ไม่มีชื่อเล่น = ชื่ออย่างเดียว', () => {
    render(<LeaderboardTable />);
    expect(screen.getByRole('cell', { name: 'ผู้ทวง ทดสอบ (ต้น)' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'ผู้ทวง ไม่มีชื่อเล่น' })).toBeInTheDocument();
  });
});
