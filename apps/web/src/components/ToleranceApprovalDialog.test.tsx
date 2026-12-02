import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'สมใจ ทดลอง', nickname: 'ใจ', displayName: 'สมใจ ทดลอง (ใจ)', role: 'OWNER' },
  }),
}));

import { ToleranceApprovalDialog } from './ToleranceApprovalDialog';

describe('ToleranceApprovalDialog — ผู้อนุมัติ "ชื่อ นามสกุล (ชื่อเล่น)" (2 ธ.ค. 2569)', () => {
  it('บรรทัด "อนุมัติโดย" ใช้ชื่อบนจอของผู้ใช้ที่ล็อกอิน', () => {
    render(
      <ToleranceApprovalDialog
        open
        onOpenChange={vi.fn()}
        diff={-0.5}
        amountReceived={1515.33}
        outstanding={1515.83}
        onApprove={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText('สมใจ ทดลอง (ใจ)')).toBeInTheDocument();
    // บทบาทคั่นด้วยจุดกลาง ไม่ซ้อนวงเล็บชุดที่สองหลังชื่อเล่น
    const line = screen.getByText('สมใจ ทดลอง (ใจ)').parentElement!;
    expect(line).toHaveTextContent('อนุมัติโดย: สมใจ ทดลอง (ใจ) · OWNER');
  });
});
