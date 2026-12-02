import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import EditCustomerDialog from '../components/EditCustomerDialog';
import { detail } from './fixtures';
import type { CustomerDetail } from '../types';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function renderDialog(over: Partial<CustomerDetail> = {}, canUnlinkFinanceLine = true) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <EditCustomerDialog
        customer={detail(over)}
        open
        onClose={vi.fn()}
        canUnlinkFinanceLine={canUnlinkFinanceLine}
      />
    </QueryClientProvider>,
  );
}

/** CRM ก้อน 3 กระดาน 15 — หน้าลูกค้า › แก้ไข */
describe('EditCustomerDialog — เข้าระบบหน้าร้าน', () => {
  it('มี shopAccount → แถวต่อจาก LINE น้องเบส · OWNER/BM มีปุ่มยกเลิก', () => {
    renderDialog({
      financeLine: { verified: false, linkedAt: null },
      shopAccount: { activeSessions: 1, lastSeenAt: null },
    });
    const shop = screen.getByRole('group', { name: 'เข้าระบบหน้าร้าน' });
    expect(within(shop).getByText('ใช้อยู่ 1 เครื่อง')).toBeInTheDocument();
    expect(
      within(shop).getByRole('button', { name: 'ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง' }),
    ).toBeInTheDocument();
    const finance = screen.getByRole('group', { name: 'LINE น้องเบส (การเงิน)' });
    expect(finance.compareDocumentPosition(shop) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ไม่มีสิทธิ์ → จำนวนอย่างเดียว', () => {
    renderDialog({ shopAccount: { activeSessions: 1, lastSeenAt: null } }, false);
    const shop = screen.getByRole('group', { name: 'เข้าระบบหน้าร้าน' });
    expect(within(shop).queryByRole('button')).not.toBeInTheDocument();
  });

  it('API ก่อน ข-1 (ไม่มี shopAccount) → ไม่มีแถว', () => {
    renderDialog();
    expect(screen.queryByRole('group', { name: 'เข้าระบบหน้าร้าน' })).not.toBeInTheDocument();
  });
});
