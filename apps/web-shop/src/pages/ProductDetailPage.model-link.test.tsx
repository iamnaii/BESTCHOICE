// apps/web-shop/src/pages/ProductDetailPage.model-link.test.tsx
import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ProductDetailPage from './ProductDetailPage';

const { get, track } = vi.hoisted(() => ({ get: vi.fn(), track: vi.fn() }));
vi.mock('@/hooks/useTrackEvent', () => ({ useTrackEvent: () => track }));
vi.mock('@/lib/api', () => ({ api: { get } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/components/InstallmentCalculatorCard', () => ({
  InstallmentCalculatorCard: () => null,
}));
vi.mock('@/components/catalog/ProductGallery', () => ({ ProductGallery: () => null }));
vi.mock('@/components/catalog/RelatedSection', () => ({ RelatedSection: () => null }));
vi.mock('@/components/catalog/UnitPicker', () => ({ UnitPicker: () => null }));
vi.mock('@/components/catalog/SpecTable', () => ({ SpecTable: () => null }));
vi.mock('@/components/catalog/WarrantyDetails', () => ({ WarrantyDetails: () => null }));

const BASE = 'https://www.bestchoicephone.com';
const unit = {
  id: 'u1',
  conditionGrade: 'A',
  deviceOrigin: 'THAI',
  cashPrice: 18000,
  installmentPrice: 20000,
  batteryHealth: 84,
  shopWarrantyDays: 60,
  gallery: [],
  gallery360: [],
};
const detail = {
  id: 'u1',
  brand: 'Apple',
  model: 'iPhone 15',
  storage: '128GB',
  color: 'ดำ',
  category: 'PHONE_USED',
  condition: 'USED',
  deviceOrigin: 'THAI',
  gallery: [],
  gallery360: [],
  cashPrice: 18000,
  installmentPrice: 20000,
  tiers: { A: { minPrice: 18000, maxPrice: 18000, units: [unit] } },
};

function mockDetail(url: string, product: unknown) {
  get.mockImplementation((requested: string) => {
    if (requested === url) return Promise.resolve({ data: product });
    if (requested?.startsWith('/api/shop/installment-preview')) {
      return Promise.resolve({ data: { available: false } });
    }
    return new Promise(() => {});
  });
}

function Where() {
  return <output aria-label="where">{useLocation().pathname}</output>;
}

function open(url: string) {
  // MemoryRouter ไม่ขยับ window.location แต่ usePageMeta ใช้ pathname จริงของเบราว์เซอร์เป็นค่าตั้งต้น
  window.history.pushState({}, '', url);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/products/:id" element={<ProductDetailPage />} />
        </Routes>
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function jsonLd(container: HTMLElement): Array<Record<string, unknown>> {
  return Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map(
    (s) => JSON.parse(s.innerHTML) as Record<string, unknown>,
  );
}

beforeEach(() => {
  get.mockReset();
  track.mockReset();
});
afterEach(() =>
  document.head.querySelectorAll('link[rel="canonical"]').forEach((el) => el.remove()),
);

it('มี modelSlug: canonical และ url ใน JSON-LD ชี้หน้ารุ่น · ชื่อรุ่นใน breadcrumb เป็นลิงก์', async () => {
  mockDetail('/api/shop/products/u1', { ...detail, modelSlug: 'iphone-15' });
  const { container } = open('/products/u1');
  await waitFor(() =>
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${BASE}/products/iphone-15`,
    ),
  );
  const product = jsonLd(container).find((j) => j['@type'] === 'Product');
  expect((product?.offers as { url: string }).url).toBe(`${BASE}/products/iphone-15`);
  expect(
    screen
      .getByRole('navigation', { name: 'เส้นทาง' })
      .querySelector('a[href="/products/iphone-15"]')?.textContent,
  ).toBe('iPhone 15');
  expect(screen.getByLabelText('where').textContent).toBe('/products/u1');
  expect(track).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'view_product', productId: 'u1' }),
  );
});

it('เครื่องที่ขอขายไปแล้ว (ไม่อยู่ในรายการพร้อมขาย) → พาไปหน้ารุ่น', async () => {
  mockDetail('/api/shop/products/sold', { ...detail, id: 'sold', modelSlug: 'iphone-15' });
  open('/products/sold');
  await waitFor(() =>
    expect(screen.getByLabelText('where').textContent).toBe('/products/iphone-15'),
  );
  expect(track).not.toHaveBeenCalled();
});

it('API รุ่นเก่า (ไม่มี modelSlug) = ทำงานแบบเดิม ไม่พาไปไหน canonical เป็นของหน้าเอง', async () => {
  mockDetail('/api/shop/products/sold', { ...detail, id: 'sold' });
  open('/products/sold');
  await waitFor(() =>
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${BASE}/products/sold`,
    ),
  );
  expect(screen.getByLabelText('where').textContent).toBe('/products/sold');
});
