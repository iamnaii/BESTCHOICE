import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import TradeInPage from './TradeInPage';
import StockTransfersPage from './StockTransfersPage';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'fixture', role: 'OWNER' } }),
}));
vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(async (url: string) => {
      if (url === '/trade-ins/selected-trade')
        return {
          data: {
            id: 'selected-trade',
            status: 'COMPLETED',
            flow: 'BUYBACK',
            voucherNumber: 'EXP-SELECTED',
            deviceBrand: 'Apple',
            deviceModel: 'iPhone 15',
            createdAt: '2026-12-01T02:00:00Z',
          },
        };
      if (url === '/products/transfers/selected-transfer')
        return {
          data: {
            id: 'selected-transfer',
            status: 'CONFIRMED',
            batchNumber: 'TRF-SELECTED',
            fromBranch: { name: 'ต้นทาง' },
            toBranch: { name: 'ปลายทาง' },
            createdAt: '2026-12-01T02:00:00Z',
            product: {
              id: 'unit',
              name: 'iPad Wi-Fi',
              brand: 'Apple',
              model: 'iPad Wi-Fi',
              photos: [],
              serialNumber: 'TEST-SERIAL',
            },
          },
        };
      if (url === '/trade-ins') return { data: { data: [], total: 0, page: 1, limit: 50 } };
      return { data: [] };
    }),
  },
  getErrorMessage: () => 'เกิดข้อผิดพลาด',
}));

function open(path: string, page: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={client}>{page}</QueryClientProvider>
    </MemoryRouter>,
  );
}

it('opens the accepted device document even when absent from the first trade-in list page', async () => {
  open('/trade-in?zone=shop&tradeInId=selected-trade', <TradeInPage />);
  expect(await screen.findByText('EXP-SELECTED')).toBeVisible();
});

it('opens the requested confirmed transfer by id and lets the owner close the slip', async () => {
  open(
    '/stock/transfers?zone=shop&view=history&transferId=selected-transfer',
    <StockTransfersPage />,
  );
  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByText('TRF-SELECTED')).toBeVisible();
  expect(within(dialog).getByText('Apple iPad Wi-Fi')).toBeVisible();
  await userEvent.click(within(dialog).getByText('ปิด', { selector: 'button' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
