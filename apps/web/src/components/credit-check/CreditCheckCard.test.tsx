import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import CreditCheckCard, { type CreditCheckItem } from './CreditCheckCard';

it('shows the chat source and actual affordable amount without a legacy analyze action', () => {
  const cc: CreditCheckItem = {
    id: 'c',
    status: 'PENDING',
    bankName: null,
    statementFiles: [],
    statementMonths: 0,
    aiScore: null,
    aiSummary: null,
    aiRecommendation: null,
    aiAnalysis: {
      source: 'chat-statement',
      roomId: 'room',
      affordablePayment: 2500,
      dateRange: 'มกราคม',
    },
    reviewNotes: null,
    checkedBy: null,
    contract: null,
    createdAt: '2026-09-07T00:00:00Z',
  };
  const onOverride = vi.fn();
  const view = render(
    <CreditCheckCard
      cc={cc}
      canOverride
      isAnalyzing={false}
      onAnalyze={vi.fn()}
      onOverride={onOverride}
    />,
  );
  expect(screen.getByRole('link', { name: 'เปิดแชทต้นทาง' })).toHaveAttribute(
    'href',
    '/inbox/room',
  );
  expect(screen.getByText(/ผ่อนไหวเดือนละ.*2,500/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'AI วิเคราะห์' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'ปรับแก้สถานะ' }));
  expect(onOverride).toHaveBeenCalledWith('c');
  view.rerender(
    <CreditCheckCard
      cc={cc}
      canOverride={false}
      isAnalyzing={false}
      onAnalyze={vi.fn()}
      onOverride={onOverride}
    />,
  );
  expect(screen.queryByRole('button', { name: 'ปรับแก้สถานะ' })).toBeNull();
});

it('ผู้ตรวจสอบและผู้อนุมัติค่างวดแสดง "ชื่อ นามสกุล (ชื่อเล่น)"', () => {
  const cc: CreditCheckItem = {
    id: 'c2',
    status: 'APPROVED',
    bankName: null,
    statementFiles: [],
    statementMonths: 0,
    aiScore: null,
    aiSummary: null,
    aiRecommendation: null,
    aiAnalysis: null,
    reviewNotes: null,
    checkedBy: { id: 'u1', name: 'ผู้ตรวจ ทดสอบ', nickname: 'บี' },
    contract: null,
    createdAt: '2026-09-07T00:00:00Z',
    approvals: [
      {
        id: 'a1',
        verifiedMonthlyIncome: 20000,
        livingExpenses: 8000,
        externalMonthlyDebt: 0,
        salaryPayDay: 25,
        evidenceNotes: '',
        approvedMonthlyPayment: 3000,
        internalMonthlyDebt: 0,
        maximumMonthlyPayment: 4000,
        remainingIncome: 12000,
        policyVersion: 'v1',
        usedByContractId: null,
        supersededAt: null,
        createdAt: '2026-09-07T00:00:00Z',
        approvedBy: { id: 'u2', name: 'ผู้อนุมัติ ทดสอบ', nickname: 'ซี' },
      },
    ],
  };
  render(
    <CreditCheckCard cc={cc} canOverride={false} isAnalyzing={false} onAnalyze={vi.fn()} onOverride={vi.fn()} />,
  );
  expect(screen.getByText('ผู้ตรวจ ทดสอบ (บี)')).toBeInTheDocument();
  expect(screen.getByText(/ผู้อนุมัติ ผู้อนุมัติ ทดสอบ \(ซี\)/)).toBeInTheDocument();
});
