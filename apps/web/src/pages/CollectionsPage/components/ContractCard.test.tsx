import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ContractCard from './ContractCard';
import type { ContractRow } from '../types';

// formatDateShort calls Intl under the hood — mock it so JSDOM doesn't vary
vi.mock('@/utils/formatters', () => ({
  formatDateShort: (d: Date) => d.toISOString().split('T')[0],
  formatNumber: (n: number) => n.toLocaleString(),
}));

// CallButton uses useMutation — mock to avoid QueryClientProvider requirement
vi.mock('@/components/CallButton', () => ({
  CallButton: ({ phone }: { phone?: string }) => (
    <button data-testid="call-button">{phone ?? 'โทร'}</button>
  ),
}));

const base: ContractRow = {
  id: 'ctr-1',
  contractNumber: 'BC-2026-0001',
  status: 'OVERDUE',
  dunningStage: 'NOTICE',
  customer: {
    id: 'cus-1',
    name: 'สมชาย ใจดี',
    phone: '0812345678',
    lineIdFinance: null,
    lineIdShop: null,
    hasVerifiedLine: false,
  },
  branch: { id: 'br-1', name: 'สาขาลาดพร้าว' },
  assignedTo: null,
  outstanding: 5500,
  daysOverdue: 12,
  lastCallResult: null,
  lastCallAt: null,
  noAnswerCount: 0,
  settlementDate: null,
  settlementAmount: null,
  needsSkipTracing: false,
  deviceLocked: false,
  lastContactedAt: null,
  brokenPromiseCount: 0,
  mdmState: 'NONE',
  relatedContractsCount: 0,
  lastChannel: null,
  letterCount: 0,
  slipReviewPending: false,
};

describe('<ContractCard />', () => {
  // Task 24 RR-M2 — ปุ่ม "ส่ง LINE" เปิดตามแถว OTP ที่ยังผูก (hasVerifiedLine — เกณฑ์เดียวกับผู้ส่ง) ไม่ใช่ค่า LINE ID ในคอลัมน์
  it('ปุ่มส่ง LINE ปิดเมื่อลูกค้ายังไม่ยืนยัน OTP แม้มีค่า LINE ID ในระบบ', () => {
    const c: ContractRow = {
      ...base,
      customer: { ...base.customer, lineIdFinance: 'U-typed', hasVerifiedLine: false },
    };
    render(<ContractCard contract={c} onLogContact={vi.fn()} onSendLine={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'ส่ง LINE' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute(
      'title',
      'ลูกค้ายังไม่ได้ยืนยัน LINE การเงินด้วย OTP — ส่ง LINE ไม่ได้',
    );
  });

  it('ปุ่มส่ง LINE เปิดเมื่อยืนยัน OTP แล้ว แม้คอลัมน์ LINE ID ว่าง', () => {
    const onSendLine = vi.fn();
    const c: ContractRow = {
      ...base,
      customer: { ...base.customer, lineIdFinance: null, hasVerifiedLine: true },
    };
    render(<ContractCard contract={c} onLogContact={vi.fn()} onSendLine={onSendLine} />);
    const btn = screen.getByRole('button', { name: 'ส่ง LINE' });
    expect(btn).toBeEnabled();
    btn.click();
    expect(onSendLine).toHaveBeenCalledWith(c);
  });

  it('renders the contract number', () => {
    render(<ContractCard contract={base} onLogContact={vi.fn()} />);
    expect(screen.getByText('BC-2026-0001')).toBeInTheDocument();
  });

  it('renders the days-overdue hero number', () => {
    render(<ContractCard contract={base} onLogContact={vi.fn()} />);
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('shows "ยังไม่มอบหมาย" when assignedTo is null', () => {
    render(<ContractCard contract={base} onLogContact={vi.fn()} />);
    expect(screen.getByText('ยังไม่มอบหมาย')).toBeInTheDocument();
  });

  it('shows assignee name when assignedTo is set', () => {
    const c: ContractRow = { ...base, assignedTo: { id: 'u1', name: 'นางสาวแนน', nickname: 'แนน' } };
    render(<ContractCard contract={c} onLogContact={vi.fn()} />);
    expect(screen.getByText('นางสาวแนน (แนน)')).toBeInTheDocument();
  });

  it('ชื่อผู้ดูแลยาวถูกตัดก่อน (min-w-0 truncate + title) · เบอร์โทรไม่หด (shrink-0 ไม่ truncate)', () => {
    const c: ContractRow = {
      ...base,
      assignedTo: { id: 'u1', name: 'ปวีณารัตน์ สุขสวัสดิ์วงศ์ใหญ่', nickname: 'แนน' },
    };
    render(<ContractCard contract={c} onLogContact={vi.fn()} />);
    const name = screen.getByText('ปวีณารัตน์ สุขสวัสดิ์วงศ์ใหญ่ (แนน)');
    expect(name).toHaveClass('min-w-0', 'truncate');
    expect(name.closest('[title]')).toHaveAttribute('title', 'ปวีณารัตน์ สุขสวัสดิ์วงศ์ใหญ่ (แนน)');
    expect(name.closest('[title]')).not.toHaveClass('shrink-0');
    const phone = screen.getByText('0812345678', { selector: 'span' });
    expect(phone).toHaveClass('shrink-0');
    expect(phone).not.toHaveClass('truncate');
  });

  it('shows "ล็อคเครื่อง" chip when deviceLocked is true', () => {
    const c: ContractRow = { ...base, deviceLocked: true };
    render(<ContractCard contract={c} onLogContact={vi.fn()} />);
    expect(screen.getByText('ล็อคเครื่องอยู่')).toBeInTheDocument();
  });

  it('does not show "ล็อคเครื่อง" chip when deviceLocked is false', () => {
    render(<ContractCard contract={base} onLogContact={vi.fn()} />);
    expect(screen.queryByText('ล็อคเครื่องอยู่')).not.toBeInTheDocument();
  });

  it('renders snooze badge when snoozedUntil is in the future', () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const c: ContractRow = { ...base, snoozedUntil: future };
    render(<ContractCard contract={c} onLogContact={vi.fn()} />);
    expect(screen.getByText(/^ถึง/)).toBeInTheDocument();
  });

  it('omits snooze badge when snoozedUntil is null', () => {
    render(<ContractCard contract={base} onLogContact={vi.fn()} />);
    expect(screen.queryByText(/^ถึง/)).not.toBeInTheDocument();
  });

  it('renders trending-up arrow when trendingArrow=UP', () => {
    const c: ContractRow = { ...base, trendingArrow: 'UP' };
    render(<ContractCard contract={c} onLogContact={vi.fn()} />);
    expect(screen.getByTestId('trending-up')).toBeInTheDocument();
    expect(screen.queryByTestId('trending-down')).not.toBeInTheDocument();
  });

  it('renders trending-down arrow when trendingArrow=DOWN', () => {
    const c: ContractRow = { ...base, trendingArrow: 'DOWN' };
    render(<ContractCard contract={c} onLogContact={vi.fn()} />);
    expect(screen.getByTestId('trending-down')).toBeInTheDocument();
  });

  it('renders no arrow when trendingArrow is null (no historical data)', () => {
    render(<ContractCard contract={base} onLogContact={vi.fn()} />);
    expect(screen.queryByTestId('trending-up')).not.toBeInTheDocument();
    expect(screen.queryByTestId('trending-down')).not.toBeInTheDocument();
  });
});
