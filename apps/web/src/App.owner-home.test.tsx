import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const auth = vi.hoisted(() => ({ loggedIn: true, role: 'OWNER' }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: auth.loggedIn ? { role: auth.role } : null,
    isAuthenticated: auth.loggedIn,
    isLoading: false,
  }),
}));
vi.mock('@/components/layout/MainLayout', async () => ({
  default: (await import('react-router')).Outlet,
}));
vi.mock('@/pages/LoginPage', async () => {
  const { useLocation } = await import('react-router');
  return { default: () => <p>กลับหลังล็อกอิน {useLocation().state?.from}</p> };
});
vi.mock('@/pages/OwnerHomePage', () => ({ default: () => <h1>ภาพรวมเจ้าของ</h1> }));
vi.mock('@/pages/OwnerHomePage/OwnerIntakePage', () => ({ default: () => <h1>รายการรับเข้า</h1> }));
vi.mock('@/pages/ShopHomePage', () => ({ default: () => <h1>หน้าหลักหน้าร้าน</h1> }));

function visit(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
afterEach(() => {
  auth.loggedIn = true;
  auth.role = 'OWNER';
});

describe('เส้นทางภาพรวมเจ้าของ', () => {
  it.each(['/owner-home?zone=fin', '/owner-home/intake?date=2026-12-01'])(
    'saves %s for login',
    async (path) => {
      auth.loggedIn = false;
      visit(path);
      expect(await screen.findByText('กลับหลังล็อกอิน ' + path)).toBeInTheDocument();
    },
  );
  it.each(['/owner-home', '/owner-home/intake'])(
    'denies a directly-entered %s for a finance manager',
    async (path) => {
      auth.role = 'FINANCE_MANAGER';
      visit(path);
      expect(
        await screen.findByRole('heading', { name: 'ไม่มีสิทธิ์เข้าถึง' }),
      ).toBeInTheDocument();
    },
  );
  it.each(['SALES', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT'])('opens the shop overview for %s', async (role) => {
    auth.role = role;
    visit('/shop/overview?zone=shop');
    expect(await screen.findByRole('heading', { name: 'หน้าหลักหน้าร้าน' })).toBeInTheDocument();
  });

  it.each([
    ['/owner-home?zone=shop', 'ภาพรวมเจ้าของ'],
    ['/owner-home?zone=fin', 'ภาพรวมเจ้าของ'],
    ['/owner-home/intake', 'รายการรับเข้า'],
    ['/shop/overview', 'หน้าหลักหน้าร้าน'],
  ])('opens %s for an authenticated owner', async (path, title) => {
    visit(path);
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
  });
});
