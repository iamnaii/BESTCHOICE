import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { expect, it, vi } from 'vitest';
import OrdersPage from './OrdersPage';
import { AuthContext } from '@/contexts/AuthContext';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get } }));
vi.mock('../lib/api', () => ({ api: { get } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('../components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

function LoginMarker() {
  const loc = useLocation();
  return <p>login:{loc.search}</p>;
}

it('ไม่มีลูกค้า (ออกจากระบบอัตโนมัติหลัง 401) = พาไปหน้าเข้าสู่ระบบพร้อม returnTo และไม่เรียก API', () => {
  const auth = { customer: null, token: null, setAuth: vi.fn(), logout: vi.fn(), hydrating: false };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={['/orders']}>
          <Routes>
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/login" element={<LoginMarker />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  expect(screen.getByText('login:?returnTo=%2Forders')).toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
});
