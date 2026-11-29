import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { it, expect, vi, beforeEach } from 'vitest';
const auth = vi.hoisted(() => ({ role: 'OWNER' }));
const row = {
  checkType: 'FULL',
  id: 'c',
  status: 'MANUAL_REVIEW',
  aiScore: null,
  aiSummary: 'อ่านแล้ว',
  createdAt: '2026-09-07T00:00:00Z',
  customer: { id: 'customer', name: 'ลูกค้าทดสอบ' },
  aiAnalysis: {
    source: 'chat-statement',
    roomId: 'room',
    totalIncome: 30000,
    totalExpense: 10000,
    dateRange: 'มกราคม',
  },
};
let rows: unknown[] = [row];
const baseSummary = { totalCount: 1, pendingCount: 1, approvedCount: 0, rejectedCount: 0, avgScore: 0 };
let summary: Record<string, unknown> = baseSummary;
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { role: auth.role } }) }));
vi.mock('@/lib/api', () => ({
  default: {
    post: vi.fn(),
    get: vi.fn(async () => ({
      data: {
        data: rows,
        total: 1,
        page: 1,
        totalPages: 1,
        summary,
      },
    })),
  },
  getErrorMessage: () => 'error',
}));
import CreditChecksPage from './CreditChecksPage';
import api from '@/lib/api';
beforeEach(() => {
  rows = [row];
  summary = baseSummary;
  auth.role = 'OWNER';
  vi.mocked(api.post).mockReset();
  vi.mocked(api.get).mockClear();
});
function showQueue() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><CreditChecksPage /></MemoryRouter></QueryClientProvider>);
}

it('requires confirmed financial figures when approving from the queue', async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><CreditChecksPage /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'อนุมัติ' }));
  expect(screen.getByLabelText(/รายได้ประจำที่ยืนยัน/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/เหตุผล/), { target: { value: 'มีหลักฐานและต้องยืนยันตัวเลขก่อนอนุมัติให้ลูกค้า' } });
  expect(screen.getByRole('button', { name: 'ยืนยัน' })).toBeDisabled();
});

it('shows chat statement figures and opens the source room from the existing manager queue', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <CreditChecksPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('link', { name: 'เปิดแชทต้นทาง' })).toHaveAttribute(
    'href',
    '/inbox/room',
  );
  expect(screen.getByText(/เงินเหลือช่วง มกราคม.*20,000/)).toBeInTheDocument();
});


it.each([
  ['REJECTED', 'FULL', 'OWNER', 'ไม่อนุมัติ'],
  ['REJECTED', 'FULL', 'BRANCH_MANAGER', 'อนุมัติ'],
  ['APPROVED', 'PRE', 'OWNER', 'ทบทวนยอดอนุมัติ'],
])('does not offer an impossible %s/%s transition to %s: %s', async (status, checkType, role, button) => {
  rows = [{ ...row, status, checkType }]; auth.role = role;
  showQueue();
  await screen.findByText('ลูกค้าทดสอบ');
  expect(screen.queryByRole('button', { name: button })).not.toBeInTheDocument();
});

it.each([
  [null, null, 'สำหรับสัญญาใหม่หนึ่งฉบับ'],
  ['contract', null, 'นำไปใช้กับสัญญาแล้ว'],
  [null, '2026-09-08', 'ผลนี้ถูกแทนที่แล้ว'],
])('shows the actual approved amount and usage (%s / %s)', async (usedByContractId, supersededAt, label) => {
  rows = [{ ...row, status: 'APPROVED', approvals: [{ id: 'approval', approvedMonthlyPayment: '1500', salaryPayDay: 31, usedByContractId, supersededAt }] }];
  showQueue();
  expect(await screen.findByText(/อนุมัติค่างวดไม่เกิน 1,500 บาท/)).toBeInTheDocument();
  expect(screen.getByText('ชำระทุกสิ้นเดือน')).toBeInTheDocument();
  expect(screen.getByText(label)).toBeInTheDocument();
});

it('does not claim the queue is cleared while the "รอตรวจ" card still counts rows awaiting analysis', async () => {
  rows = [];
  showQueue();
  expect(await screen.findByText(/อีก 1 รายการยังรอผลวิเคราะห์/)).toBeInTheDocument();
  expect(screen.queryByText(/เคลียร์หมดแล้ว/)).not.toBeInTheDocument();
});

it('opens evidence in the credit tab and keeps the decision reason within the DTO limit', async () => {
  showQueue();
  fireEvent.click(await screen.findByRole('button', { name: 'อนุมัติ' }));
  expect(screen.getByRole('link', { name: 'เปิดหลักฐานและประวัติเครดิต' })).toHaveAttribute('href', '/customers/customer?tab=credit');
  expect(screen.getByLabelText(/เหตุผล/)).toHaveAttribute('maxLength', '2000');
});

it('keeps the submitted decision fixed and the dialog open while saving', async () => {
  let resolvePost!: (value: unknown) => void;
  vi.mocked(api.post).mockReturnValue(new Promise(resolve => { resolvePost = resolve; }) as never);
  showQueue();
  fireEvent.click(await screen.findByRole('button', { name: 'ไม่อนุมัติ' }));
  const reason = '  ตรวจเอกสารและยืนยันว่าไม่สามารถอนุมัติยอดในรอบนี้ได้  ';
  fireEvent.change(screen.getByLabelText(/เหตุผล/), { target: { value: reason } });
  fireEvent.click(screen.getByRole('button', { name: 'ยืนยัน' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/customers/customer/credit-check/c/override',
    expect.objectContaining({ overrideReason: reason.trim(), status: 'REJECTED' })));
  expect(screen.getByRole('button', { name: 'ยกเลิก' })).toBeDisabled();
  expect(screen.getByLabelText(/เหตุผล/)).toBeDisabled();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  await act(async () => resolvePost({ data: {} }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});


it('distinguishes a debounced empty search from an empty review queue and restores the queue copy when cleared', async () => {
  rows = [];
  showQueue();
  expect(await screen.findByText(/อีก 1 รายการยังรอผลวิเคราะห์/)).toBeInTheDocument();
  const search = screen.getByRole('textbox', { name: 'ค้นหารายการตรวจเครดิต' });
  fireEvent.change(search, { target: { value: 'ไม่มีลูกค้าชื่อนี้' } });
  expect(await screen.findByText('ไม่พบรายการที่ตรงกับ “ไม่มีลูกค้าชื่อนี้”')).toBeInTheDocument();
  expect(screen.queryByText(/เคลียร์หมดแล้ว|อีก 1 รายการยังรอผลวิเคราะห์/)).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: '' } });
  expect(await screen.findByText(/อีก 1 รายการยังรอผลวิเคราะห์/)).toBeInTheDocument();
});

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000 - 60_000).toISOString();

it('เปิดมาที่คิวงาน (NEEDS_DECISION) ไม่ใช่ MANUAL_REVIEW', async () => {
  showQueue();
  await screen.findByText('ลูกค้าทดสอบ');
  expect(api.get).toHaveBeenCalledWith(
    '/credit-checks',
    expect.objectContaining({ params: expect.objectContaining({ status: 'NEEDS_DECISION' }) }),
  );
});

it('บอกว่ารอมากี่วัน และติดป้ายเมื่อเกินเกณฑ์จาก API', async () => {
  rows = [{ ...row, createdAt: daysAgo(3) }];
  summary = { ...baseSummary, overdueCount: 1, overdueDays: 2 };
  showQueue();
  expect(await screen.findByText('3 วัน')).toBeInTheDocument();
  expect(screen.getByText('เกิน 2 วัน')).toBeInTheDocument();
  expect(screen.getByText('รอเกิน 2 วัน 1 ราย')).toBeInTheDocument();
});

it('ไม่ติดป้ายเมื่อยังไม่ถึงเกณฑ์', async () => {
  rows = [{ ...row, createdAt: daysAgo(1) }];
  summary = { ...baseSummary, overdueDays: 2 };
  showQueue();
  expect(await screen.findByText('1 วัน')).toBeInTheDocument();
  expect(screen.queryByText('เกิน 2 วัน')).not.toBeInTheDocument();
});

it('ใบที่ AI ให้ผ่านแต่ยังไม่มีผลอนุมัติ: ป้ายบอกว่าทำสัญญาไม่ได้ และปุ่มยืนยันยอดผ่อนเปิดฟอร์มยอดผ่อน', async () => {
  rows = [{ ...row, status: 'APPROVED', awaitingConfirm: true, approvals: [] }];
  showQueue();
  expect(await screen.findByText('AI ให้ผ่าน · รอยืนยันยอดผ่อน')).toBeInTheDocument();
  expect(screen.getByText('ยังทำสัญญาไม่ได้จนกว่าจะยืนยันยอดผ่อน')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ยืนยันยอดผ่อน' }));
  expect(screen.getByLabelText(/รายได้ประจำที่ยืนยัน/)).toBeInTheDocument();
});

it('ใบที่ผลอนุมัติเดิมใช้ไม่ได้แล้ว: ป้ายรอยืนยันยอดผ่อนใหม่', async () => {
  rows = [{
    ...row,
    status: 'APPROVED',
    awaitingConfirm: true,
    approvals: [{ id: 'old', approvedMonthlyPayment: '1500', salaryPayDay: 31, usedByContractId: 'deleted-draft', supersededAt: null }],
  }];
  showQueue();
  expect(await screen.findByText('รอยืนยันยอดผ่อนใหม่')).toBeInTheDocument();
  expect(screen.getByText('ผลอนุมัติเดิมใช้ไม่ได้แล้ว — ยังทำสัญญาไม่ได้จนกว่าจะยืนยันยอดผ่อนใหม่')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'ยืนยันยอดผ่อน' })).toBeInTheDocument();
});

it('การ์ดย้ายกลุ่มรอยืนยันจาก "ผ่าน" ไป "รอตรวจ"', async () => {
  summary = { ...baseSummary, pendingCount: 4, approvedCount: 10, awaitingConfirmCount: 3 };
  showQueue();
  await screen.findByText('ลูกค้าทดสอบ');
  expect(screen.getByText('รอตรวจ').parentElement).toHaveTextContent('7');
  expect(screen.getByText('ผ่าน', { selector: 'div' }).parentElement).toHaveTextContent('7');
});

it('ใบรอผลวิเคราะห์บอกวันที่รอ แต่ไม่ติดป้ายเกินเกณฑ์ (ตัวนับบนการ์ดไม่นับกลุ่มนี้)', async () => {
  rows = [{ ...row, status: 'PENDING', createdAt: daysAgo(5) }];
  summary = { ...baseSummary, overdueDays: 2 };
  showQueue();
  expect(await screen.findByText('5 วัน')).toBeInTheDocument();
  expect(screen.queryByText('เกิน 2 วัน')).not.toBeInTheDocument();
});

it('ใบรอยืนยันยอดผ่อนใหม่ไม่แสดงยอดอนุมัติเดิมที่ใช้ไม่ได้แล้ว', async () => {
  rows = [{
    ...row,
    status: 'APPROVED',
    awaitingConfirm: true,
    approvals: [{ id: 'old', approvedMonthlyPayment: '1500', salaryPayDay: 31, usedByContractId: 'deleted-draft', supersededAt: null }],
  }];
  showQueue();
  await screen.findByText('รอยืนยันยอดผ่อนใหม่');
  expect(screen.queryByText(/อนุมัติค่างวดไม่เกิน/)).not.toBeInTheDocument();
});

it('หัวคอลัมน์เป็น "รอมาแล้ว" ในคิวงาน', async () => {
  showQueue();
  await screen.findByText('ลูกค้าทดสอบ');
  expect(screen.getByText('รอมาแล้ว')).toBeInTheDocument();
  expect(screen.queryByText('วันที่ตรวจ')).not.toBeInTheDocument();
});
