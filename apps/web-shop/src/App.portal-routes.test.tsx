import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { sessionView } from '@/test/portal-fixtures';
import App from './App';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({
  api: { get, post },
  setAccessToken: vi.fn(),
  setUnauthorizedHandler: vi.fn(),
}));
vi.mock('./lib/tracking', () => ({ trackPageView: vi.fn() }));
vi.mock('./components/ScrollToTop', () => ({ ScrollToTop: () => null }));
vi.mock('./pages/NotFoundPage', () => ({ default: () => <p>ไม่พบหน้า</p> }));
vi.mock('./components/consent/ConsentUi', () => ({ default: () => null }));

const PAGES = {
  VerifyPage: 'หน้า:verify',
  ContractHomePage: 'หน้า:home',
  PayPage: 'หน้า:pay',
  EarlyPayoffPage: 'หน้า:payoff',
  HistoryPage: 'หน้า:history',
  ReceiptsPage: 'หน้า:receipts',
  WarrantyPage: 'หน้า:warranty',
  ProfilePage: 'หน้า:profile',
} as const;
vi.mock('./pages/contract/VerifyPage', () => ({ default: () => <p>หน้า:verify</p> }));
vi.mock('./pages/contract/ContractHomePage', () => ({ default: () => <p>หน้า:home</p> }));
vi.mock('./pages/contract/PayPage', () => ({ default: () => <p>หน้า:pay</p> }));
vi.mock('./pages/contract/EarlyPayoffPage', () => ({ default: () => <p>หน้า:payoff</p> }));
vi.mock('./pages/contract/HistoryPage', () => ({ default: () => <p>หน้า:history</p> }));
vi.mock('./pages/contract/ReceiptsPage', () => ({ default: () => <p>หน้า:receipts</p> }));
vi.mock('./pages/contract/WarrantyPage', () => ({ default: () => <p>หน้า:warranty</p> }));
vi.mock('./pages/contract/ProfilePage', () => ({ default: () => <p>หน้า:profile</p> }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  get.mockReset();
});

describe('เส้นทางหน้า "สัญญาของฉัน" (CRM ก้อน 3)', () => {
  it.each([
    ['/contract', PAGES.ContractHomePage],
    ['/contract/pay', PAGES.PayPage],
    ['/contract/early-payoff', PAGES.EarlyPayoffPage],
    ['/contract/history', PAGES.HistoryPage],
    ['/contract/receipts', PAGES.ReceiptsPage],
    ['/contract/warranty', PAGES.WarrantyPage],
    ['/contract/profile', PAGES.ProfilePage],
  ])('%s ผ่านด่าน session แล้วแสดงหน้า', async (url, marker) => {
    get.mockImplementation(async (path: string) => {
      if (path === '/api/shop/account/session') return { data: sessionView };
      throw httpError(404);
    });
    renderAt(url);
    expect(await screen.findByText(marker)).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/api/shop/account/session');
  });

  it('/contract/verify ไม่ผ่านด่าน session (หน้ายืนยันถาม session เอง — เทสใน VerifyPage.test)', async () => {
    renderAt('/contract/verify');
    expect(await screen.findByText(PAGES.VerifyPage)).toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith('/api/shop/account/session');
  });

  it('ไม่มี session = ไปหน้ายืนยัน', async () => {
    get.mockImplementation(async (path: string) => {
      if (path === '/api/shop/account/session') throw httpError(401);
      throw httpError(404);
    });
    renderAt('/contract/history');
    expect(await screen.findByText(PAGES.VerifyPage)).toBeInTheDocument();
  });

  it('path อื่นใต้ /contract = ไม่พบหน้า', async () => {
    renderAt('/contract/nope');
    expect(await screen.findByText('ไม่พบหน้า')).toBeInTheDocument();
  });
});
