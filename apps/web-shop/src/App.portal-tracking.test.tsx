import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const mocks = vi.hoisted(() => ({ trackPageView: vi.fn(), sync: vi.fn() }));

vi.mock('./lib/tracking', () => ({ trackPageView: mocks.trackPageView }));
vi.mock('./lib/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/analytics')>()),
  syncAnalyticsForRoute: mocks.sync,
}));
vi.mock('./components/ScrollToTop', () => ({ ScrollToTop: () => null }));
vi.mock('./pages/CatalogPage', () => ({ default: () => null }));
vi.mock('./pages/NotFoundPage', () => ({ default: () => null }));
// เส้นทางสัญญามีจริงแล้ว (task 16) — เทสนี้ตรวจแค่การนับสถิติ ไม่ต้องเรนเดอร์หน้าจริง
vi.mock('./pages/contract/VerifyPage', () => ({ default: () => null }));
vi.mock('@/components/layout/ShopLayout', () => ({ default: () => null }));

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <App />
    </MemoryRouter>,
  );
}

describe('RouteTracker — หน้าสัญญาไม่นับสถิติหน้าร้าน (CRM ก้อน 3)', () => {
  beforeEach(() => {
    mocks.trackPageView.mockReset();
    mocks.sync.mockReset();
    mocks.sync.mockReturnValue(false);
  });

  it('หน้าร้าน = นับสถิติ + sync ตัวติดตาม', () => {
    renderAt('/products');
    expect(mocks.trackPageView).toHaveBeenCalledWith('/products');
    expect(mocks.sync).toHaveBeenCalledWith('/products');
  });

  it('ออกจากหน้าสัญญาแล้ว sync สั่ง reload (คืน true) = ไม่นับ page view ใน document ที่กำลังจะหาย', () => {
    mocks.sync.mockReturnValue(true);
    renderAt('/products');
    expect(mocks.sync).toHaveBeenCalledWith('/products');
    expect(mocks.trackPageView).not.toHaveBeenCalled();
  });

  it('หน้าสัญญา = ไม่นับสถิติ แต่ยัง sync ตัวติดตาม (เพื่อ reload ถ้าโหลดค้าง)', () => {
    renderAt('/contract/verify');
    expect(mocks.trackPageView).not.toHaveBeenCalled();
    expect(mocks.sync).toHaveBeenCalledWith('/contract/verify');
  });
});
