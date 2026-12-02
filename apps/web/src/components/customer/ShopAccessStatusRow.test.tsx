import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import api, { getErrorMessage } from '@/lib/api';
import {
  ShopAccessStatusRow,
  formatShopLastSeen,
  type ShopAccountStatus,
} from './ShopAccessStatusRow';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const TWO: ShopAccountStatus = { activeSessions: 2, lastSeenAt: '2026-11-30T07:20:00.000Z' };

function renderRow(shopAccount: ShopAccountStatus | null | undefined, canRevoke = true) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ShopAccessStatusRow customerId="c1" shopAccount={shopAccount} canRevoke={canRevoke} />
    </QueryClientProvider>,
  );
}

const row = () => screen.getByRole('group', { name: 'เข้าระบบหน้าร้าน' });
const revokeButton = () =>
  within(row()).getByRole('button', { name: 'ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง' });

describe('formatShopLastSeen', () => {
  it('วันเดือนปี พ.ศ. + เวลาไทย (กระดาน 15)', () => {
    expect(formatShopLastSeen('2026-11-30T07:20:00.000Z')).toBe('30 พ.ย. 2569 14:20');
    expect(formatShopLastSeen('2026-12-31T17:05:00.000Z')).toBe('1 ม.ค. 2570 00:05');
    expect(formatShopLastSeen('ไม่ใช่วันที่')).toBe('-');
  });
});

/** CRM ก้อน 3 กระดาน 15 — แถว "เข้าระบบหน้าร้าน" ในฟอร์มลูกค้า */
describe('ShopAccessStatusRow', () => {
  beforeEach(() => {
    vi.mocked(api.post)
      .mockReset()
      .mockResolvedValue({ data: { id: 'c1', revokedCount: 2 } });
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it('มีเครื่อง + มีสิทธิ์ → จำนวน · ใช้ล่าสุด · ปุ่มยกเลิกทุกเครื่อง · ไม่มีป้าย "ใหม่"', () => {
    renderRow(TWO);
    expect(within(row()).getByText('ใช้อยู่ 2 เครื่อง')).toBeInTheDocument();
    expect(row()).toHaveTextContent('ใช้ล่าสุด 30 พ.ย. 2569 14:20 · ยืนยันด้วยเบอร์ในระบบ');
    expect(revokeButton()).toHaveAttribute('aria-haspopup', 'dialog');
    // คำตัดสินเจ้าของ 30 พ.ย. — แถวในฟอร์มพนักงานไม่มีป้าย "ใหม่" (mockup กระดาน 15 มี)
    expect(screen.queryByText('ใหม่')).not.toBeInTheDocument();
  });

  it('ยังไม่มีเวลาใช้ล่าสุด → บอกแค่วิธียืนยัน', () => {
    renderRow({ activeSessions: 1, lastSeenAt: null });
    expect(within(row()).getByText('ยืนยันด้วยเบอร์ในระบบ')).toBeInTheDocument();
    expect(row()).not.toHaveTextContent('ใช้ล่าสุด');
  });

  it('ไม่มีสิทธิ์ → เห็นจำนวนอย่างเดียว ไม่มีปุ่ม', () => {
    renderRow(TWO, false);
    expect(within(row()).getByText('ใช้อยู่ 2 เครื่อง')).toBeInTheDocument();
    expect(within(row()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('ไม่มีเครื่อง → ข้อความว่าง ไม่มีปุ่มแม้มีสิทธิ์', () => {
    renderRow({ activeSessions: 0, lastSeenAt: '2026-11-30T07:20:00.000Z' });
    expect(within(row()).getByText('ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่')).toBeInTheDocument();
    expect(within(row()).queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([undefined, null])('ไม่รู้สถานะ (%s — API รุ่นเก่า/โหลดไม่ได้) → ไม่แสดงแถว', (value) => {
    renderRow(value);
    expect(screen.queryByText('เข้าระบบหน้าร้าน')).not.toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it('กดปุ่ม → ยืนยันก่อน · "ไม่ใช่ตอนนี้" ไม่เรียก API · ยืนยัน → ยกเลิก + toast + แถวเป็นไม่มีเครื่อง', async () => {
    const user = userEvent.setup();
    renderRow(TWO);

    await user.click(revokeButton());
    const dialog = await screen.findByRole('dialog', {
      name: 'ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง?',
    });
    expect(dialog).toHaveTextContent(
      'ลูกค้าต้องยืนยันเบอร์ด้วยรหัส SMS ใหม่ก่อนดูสัญญาในหน้าร้าน · LINE น้องเบสไม่กระทบ',
    );
    await user.click(within(dialog).getByRole('button', { name: 'ไม่ใช่ตอนนี้' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.post).not.toHaveBeenCalled();

    await user.click(revokeButton());
    const again = await screen.findByRole('dialog');
    await user.click(within(again).getByRole('button', { name: 'ยกเลิกทุกเครื่อง' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith('/customers/c1/shop-account-sessions/revoke');
    expect(toast.success).toHaveBeenCalledWith('ยกเลิกแล้ว 2 เครื่อง');
    expect(within(row()).getByText('ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่')).toBeInTheDocument();
  });

  it('server ยกเลิกได้ 0 เครื่อง (มีคนยกเลิกไปก่อน) → แจ้งว่าไม่มีเครื่องอยู่', async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValue({ data: { id: 'c1', revokedCount: 0 } });
    renderRow(TWO);
    await user.click(revokeButton());
    await user.click(await screen.findByRole('button', { name: 'ยกเลิกทุกเครื่อง' }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่'),
    );
  });

  it('ผิดพลาด → toast ข้อความจาก API · หน้าต่างค้างไว้ให้ลองใหม่ · จำนวนเดิม', async () => {
    const user = userEvent.setup();
    const err = { response: { status: 403, data: { message: 'Forbidden resource' } } };
    vi.mocked(api.post).mockRejectedValue(err);
    renderRow(TWO);
    await user.click(revokeButton());
    await user.click(await screen.findByRole('button', { name: 'ยกเลิกทุกเครื่อง' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(getErrorMessage(err)));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // ระหว่างหน้าต่างเปิด Radix ซ่อนส่วนอื่นจาก role query (aria-hidden) ⇒ ตรวจด้วยข้อความ
    expect(screen.getByText('ใช้อยู่ 2 เครื่อง')).toBeInTheDocument();
  });
});
