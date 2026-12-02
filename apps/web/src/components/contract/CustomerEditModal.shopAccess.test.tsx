import { render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '@/lib/api';
import CustomerEditModal from './CustomerEditModal';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const FULL = {
  id: 'c1',
  name: 'สมชาย ใจดี',
  phone: '0812345678',
  references: [],
  financeLine: { verified: true, linkedAt: '2026-10-30T03:00:00.000Z' },
  shopAccount: { activeSessions: 2, lastSeenAt: '2026-11-30T07:20:00.000Z' },
};

function renderModal(canUnlinkFinanceLine = true) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CustomerEditModal
        customerId="c1"
        customerSnapshot={{ name: 'สมชาย ใจดี', phone: '0812345678' }}
        customerBasic={{ name: 'สมชาย ใจดี', phone: '0812345678' }}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        canUnlinkFinanceLine={canUnlinkFinanceLine}
      />
    </QueryClientProvider>,
  );
}

/** CRM ก้อน 3 กระดาน 15 — หน้าสัญญา › แก้ไขข้อมูลลูกค้า */
describe('CustomerEditModal — เข้าระบบหน้าร้าน', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
  });

  it('อ่าน shopAccount จาก GET /customers/:id → จำนวน · ใช้ล่าสุด · ปุ่ม', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: FULL });
    renderModal();
    const shop = await screen.findByRole('group', { name: 'เข้าระบบหน้าร้าน' });
    expect(within(shop).getByText('ใช้อยู่ 2 เครื่อง')).toBeInTheDocument();
    expect(shop).toHaveTextContent('ใช้ล่าสุด 30 พ.ย. 2569 14:20 · ยืนยันด้วยเบอร์ในระบบ');
    expect(
      within(shop).getByRole('button', { name: 'ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง' }),
    ).toBeInTheDocument();
  });

  it('ไม่ส่งสิทธิ์ → ไม่มีปุ่ม', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: FULL });
    renderModal(false);
    const shop = await screen.findByRole('group', { name: 'เข้าระบบหน้าร้าน' });
    expect(within(shop).queryByRole('button')).not.toBeInTheDocument();
  });

  it('โหลดข้อมูลฉบับเต็มไม่ได้ → ไม่มีแถว (ไม่รู้สถานะ = ไม่เดา)', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network'));
    renderModal();
    const save = await screen.findByRole('button', { name: 'บันทึก' });
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(screen.queryByRole('group', { name: 'เข้าระบบหน้าร้าน' })).not.toBeInTheDocument();
  });
});
