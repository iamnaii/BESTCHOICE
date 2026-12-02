import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '@/contexts/AuthContext';
import { shopInfo } from '@/lib/copy';
import ShopHeader from '@/components/layout/ShopHeader';
import LoginPage, { LINE_LOGIN_STATE_KEY } from '@/pages/auth/LoginPage';
import LineCallbackPage from '@/pages/auth/LineCallbackPage';
import AccountPage from '@/pages/account/AccountPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

type Auth = React.ContextType<typeof AuthContext>;
const noCustomer: Auth = {
  customer: null,
  token: null,
  setAuth: vi.fn(),
  logout: vi.fn(),
  hydrating: false,
};
const withCustomer: Auth = {
  ...noCustomer,
  customer: { id: 'c', name: 'ลูกค้า', phone: null, lineId: null, loyaltyBalance: 0 },
};

function renderWith(ui: ReactNode, url: string, auth: Auth = noCustomer) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="*" element={ui} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

/**
 * `Link reloadDocument` ไม่ preventDefault — เบราว์เซอร์โหลดหน้าใหม่ทั้งหน้า
 * listener ที่ document ทำงานหลัง handler ของแอป (React/router อยู่ที่ root) จึงเห็นว่าแอปยกเลิก click หรือไม่
 * แล้วค่อย preventDefault เอง เพื่อไม่ให้ jsdom ลองนำทางจริงแล้วพิมพ์ "Not implemented: navigation"
 */
function loadsFullPage(link: HTMLElement): boolean {
  let appCancelled = true;
  const probe = (event: Event) => {
    appCancelled = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener('click', probe, { once: true });
  fireEvent.click(link);
  document.removeEventListener('click', probe);
  return !appCancelled;
}

afterEach(() => {
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe('ทางเข้าหน้า "สัญญาของฉัน" (กระดาน 13)', () => {
  it('เมนูหลัก: "สัญญาของฉัน" + ป้าย "ใหม่" (ข้อความ ไม่ใช่ไอคอน) · โหลดหน้าใหม่ทั้งหน้า', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T10:00:00+07:00'));
    renderWith(<ShopHeader />, '/');
    const link = screen.getByRole('link', { name: 'สัญญาของฉัน ใหม่' });
    expect(link).toHaveAttribute('href', '/contract');
    expect(link.querySelector('svg, img')).toBeNull();
    expect(loadsFullPage(link)).toBe(true);
  });

  it('ตั้งแต่ 1 ก.พ. 2570 เวลาไทย เมนูไม่มีป้าย "ใหม่" (คำตัดสินเจ้าของ 30 พ.ย.)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-02-01T00:00:00+07:00'));
    renderWith(<ShopHeader />, '/');
    const link = screen.getByRole('link', { name: 'สัญญาของฉัน' });
    expect(link).toHaveAttribute('href', '/contract');
    expect(screen.queryByText('ใหม่')).not.toBeInTheDocument();
  });

  it('/login: "หรือ" + ปุ่มดูสัญญาด้วยเบอร์โทร + คำอธิบาย', async () => {
    get.mockResolvedValue({
      data: {
        lineLoginEnabled: true,
        lineLoginChannelId: '1',
        lineLoginRedirectUri: 'https://x.test/cb',
      },
    });
    renderWith(<LoginPage />, '/login');
    const link = await screen.findByRole('link', { name: 'ดูสัญญาด้วยเบอร์โทร' });
    // ไป /contract ไม่ใช่ /contract/verify — คนที่จำเครื่องไว้เห็นสัญญาเลย ไม่มีใครขอรหัสใหม่ทับ session (review M2)
    expect(link).toHaveAttribute('href', '/contract');
    expect(screen.getByText('หรือ')).toBeInTheDocument();
    expect(screen.getByText('ไม่ต้องใช้ LINE · ยืนยันด้วยรหัสทาง SMS')).toBeInTheDocument();
    expect(loadsFullPage(link)).toBe(true);
  });

  it('/account: ปุ่ม "สัญญาและค่างวด" + "ยืนยันด้วยเบอร์โทรครั้งแรก"', () => {
    renderWith(<AccountPage />, '/account', withCustomer);
    const link = screen.getByRole('link', { name: /สัญญาและค่างวด/ });
    expect(link).toHaveAttribute('href', '/contract');
    expect(link).toHaveTextContent('ยืนยันด้วยเบอร์โทรครั้งแรก');
    expect(loadsFullPage(link)).toBe(true);
  });
});

describe('ล็อกอิน LINE ไม่พบบัญชี (กระดาน 14 · คำตัดสินเจ้าของ ②)', () => {
  it('ให้ยืนยันเองในแชท LINE น้องเบส + ปุ่มดูสัญญาด้วยเบอร์โทร · ไม่ชี้ไป LINE ร้าน', async () => {
    sessionStorage.setItem(LINE_LOGIN_STATE_KEY, 'xyz');
    post.mockResolvedValue({ data: { customer: null, token: null, requiresPhoneBinding: true } });
    renderWith(<LineCallbackPage />, '/auth/line-callback?code=abc&state=xyz');
    expect(
      await screen.findByRole('heading', { name: 'ยังไม่พบบัญชีลูกค้าที่ผูกกับ LINE นี้' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'LINE นี้ยังไม่ได้ยืนยันตัวตนกับร้าน ยืนยันได้ในแชท LINE น้องเบส ส่งข้อความใดก็ได้ แล้วกด "เริ่มยืนยันตัวตน" จากนั้นกลับมาเข้าสู่ระบบอีกครั้ง',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('อยากดูสัญญาหรือค่างวดตอนนี้?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ดูสัญญาด้วยเบอร์โทร' })).toHaveAttribute(
      'href',
      '/contract',
    );
    expect(screen.getByRole('link', { name: 'กลับไปหน้าเข้าสู่ระบบ' })).toHaveAttribute(
      'href',
      '/login',
    );
    for (const link of screen.getAllByRole('link')) {
      expect(link).not.toHaveAttribute('href', shopInfo.lineUrl);
    }
    expect(screen.queryByText(/ทักไลน์แจ้งทีมงาน/)).not.toBeInTheDocument();
  });
});
