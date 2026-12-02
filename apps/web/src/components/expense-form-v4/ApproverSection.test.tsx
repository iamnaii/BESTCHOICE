import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApproverSection } from '@/components/expense-form-v4/ApproverSection';

// AuthContext คำนวณ displayName = staffDisplayName({ name, nickname }) ให้แล้ว — หน้าจออ่าน displayName
let currentUser: { name: string; nickname?: string | null; displayName: string } | null;
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: currentUser }) }));
beforeEach(() => { currentUser = { name: 'ผู้บันทึกจริง', displayName: 'ผู้บันทึกจริง' }; });

describe('ApproverSection', () => {
  it('shows the current recorder and explains authenticated approval without a nominee input', () => {
    render(<ApproverSection />);
    expect(screen.getByText('ผู้บันทึกจริง')).toBeInTheDocument();
    expect(screen.getByText('ระบบบันทึกชื่อจากผู้มีสิทธิ์ที่กดอนุมัติจริง')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
  // ชื่อพนักงาน = "ชื่อ นามสกุล (ชื่อเล่น)" (คำตัดสินเจ้าของ 2 ธ.ค. 2569)
  it('shows the recorder as "ชื่อ นามสกุล (ชื่อเล่น)" when the user has a nickname', () => {
    currentUser = { name: 'ทดลอง ใจดี', nickname: 'ต้น', displayName: 'ทดลอง ใจดี (ต้น)' };
    render(<ApproverSection />);
    expect(screen.getByText('ทดลอง ใจดี (ต้น)')).toBeInTheDocument();
    expect(screen.queryByText('ทดลอง ใจดี')).not.toBeInTheDocument(); // ไม่ใช่ชื่อดิบ
  });
  it('does not invent a recorder when there is no authenticated user', () => {
    currentUser = null; render(<ApproverSection />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
