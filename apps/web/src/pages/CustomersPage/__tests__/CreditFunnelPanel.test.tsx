import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreditFunnelResponse } from '@installment/shared';
import CreditFunnelPanel from '../components/CreditFunnelPanel';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ default: { get: mocks.get } }));

const counts = (
  checked: number,
  approved: number,
  contracted: number,
  a: number | null,
  b: number | null,
  c: number | null,
) => ({
  checked,
  approved,
  contracted,
  avgDaysCheckToApproved: a,
  avgDaysApprovedToContract: b,
  avgDaysCheckToContract: c,
});

const FUNNEL: CreditFunnelResponse = {
  period: '30d',
  since: '2026-10-30T17:00:00.000Z',
  asOf: '2026-11-29T03:00:00.000Z',
  total: counts(120, 66, 47, 1.6, 2.3, 3.9),
  bySource: [
    { source: 'FACEBOOK', ...counts(52, 28, 21, 1.8, 2.8, 4.6) },
    { source: 'REFERRAL', ...counts(6, 3, 1, 2, 4, 6) },
  ],
};

function show() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } })}>
      <CreditFunnelPanel />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.get.mockReset();
});

describe('CreditFunnelPanel', () => {
  it('ช่วง 3 ขั้นและตารางตามแบบ', async () => {
    mocks.get.mockResolvedValue({ data: FUNNEL });
    show();
    const region = await screen.findByRole('region', { name: 'อัตราผ่านแต่ละช่วง' });
    expect(mocks.get).toHaveBeenCalledWith('/customers/credit-funnel', { params: { period: '30d' } });
    expect(within(region).getByText('ลูกค้าที่เช็คเครดิตครั้งแรกในช่วงที่เลือก ไล่ต่อถึงวันนี้ · ทุกช่องทาง')).toBeInTheDocument();
    expect(await within(region).findByText('ส่งสเตทเม้นแล้ว อย่างน้อยหนึ่งใบ')).toBeInTheDocument();
    expect(within(region).getByText('เครดิตผ่าน (ยืนยันยอดผ่อนแล้ว)')).toBeInTheDocument();
    expect(within(region).getByText('ทำสัญญาแล้ว')).toBeInTheDocument();
    // 66/120 = 55% · 47/66 = 71% · 47/120 = 39%
    expect(within(region).getByTestId('funnel-stage-approved')).toHaveTextContent('55% ของที่เช็ค · เฉลี่ย 1.6 วัน จากเช็คถึงผ่าน');
    expect(within(region).getByTestId('funnel-stage-contracted')).toHaveTextContent('71% ของที่ผ่าน · 39% ของที่เช็ค · เฉลี่ย 2.3 วัน จากผ่านถึงสัญญา');

    const table = within(region).getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('แชท Facebook');
    expect(rows[1]).toHaveTextContent('28 · 54%');
    expect(rows[1]).toHaveTextContent('4.6 วัน');
    expect(rows[2]).toHaveTextContent('คนแนะนำ');
    expect(rows.at(-1)).toHaveTextContent('รวม');
    expect(rows.at(-1)).toHaveTextContent('3.9 วัน');

    expect(within(region).getByText('เปอร์เซ็นต์ในช่อง "เครดิตผ่าน" เทียบกับที่เช็ค · ในช่อง "ทำสัญญา" เทียบกับที่ผ่าน')).toBeInTheDocument();
    expect(region).not.toHaveTextContent('กดชื่อที่มา');
    expect(within(region).queryByRole('button', { name: 'สาขา' })).not.toBeInTheDocument();
  });

  it('เปลี่ยนช่วงเวลา = โหลดใหม่ด้วย period ใหม่', async () => {
    mocks.get.mockResolvedValue({ data: FUNNEL });
    show();
    const select = await screen.findByLabelText('ช่วงเวลา');
    await userEvent.selectOptions(select, 'year');
    await waitFor(() =>
      expect(mocks.get).toHaveBeenCalledWith('/customers/credit-funnel', { params: { period: 'year' } }),
    );
  });

  it('ยังไม่มีคนในช่วง = ข้อความแทนตาราง', async () => {
    mocks.get.mockResolvedValue({ data: { ...FUNNEL, total: counts(0, 0, 0, null, null, null), bySource: [] } });
    show();
    expect(await screen.findByText('ยังไม่มีลูกค้าเช็คเครดิตครั้งแรกในช่วงนี้')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it.each([403, 404])('API ตอบ %i = ซ่อนทั้งส่วน', async (status) => {
    mocks.get.mockRejectedValue({ response: { status } });
    const { container } = show();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('error อื่น = ข้อความ + ปุ่มลองใหม่', async () => {
    // ส่วนนี้ลองซ้ำเองหนึ่งครั้งก่อนขึ้นข้อความ
    mocks.get.mockRejectedValue({ response: { status: 500 } });
    show();
    const retry = await screen.findByRole('button', { name: 'ลองใหม่' });
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('alert')).toHaveTextContent('โหลดอัตราผ่านไม่สำเร็จ');
    mocks.get.mockResolvedValue({ data: FUNNEL });
    await userEvent.click(retry);
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('API ตอบ 429 = ไม่ลองซ้ำ ขึ้นข้อความ error', async () => {
    mocks.get.mockRejectedValue({ response: { status: 429 } });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดอัตราผ่านไม่สำเร็จ');
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });
});
