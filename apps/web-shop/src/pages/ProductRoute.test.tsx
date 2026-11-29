// apps/web-shop/src/pages/ProductRoute.test.tsx
import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import ProductRoute from './ProductRoute';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get } }));
vi.mock('@/hooks/useTrackEvent', () => ({ useTrackEvent: () => vi.fn() }));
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
vi.mock('./ModelPage', () => ({ default: () => <p>model-page</p> }));

const UNIT_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_UNIT = {
  id: 'u-other',
  conditionGrade: 'A',
  deviceOrigin: 'THAI',
  cashPrice: 18000,
  installmentPrice: 20000,
  shopWarrantyDays: 60,
  gallery: [],
  gallery360: [],
};
// เครื่องที่ขอ (UNIT_ID) ไม่อยู่ในรายการพร้อมขายแล้ว = ขายไปแล้ว
const goneDetail = {
  id: UNIT_ID,
  brand: 'Apple',
  model: 'iPhone 15',
  storage: '128GB',
  category: 'PHONE_USED',
  condition: 'USED',
  deviceOrigin: 'THAI',
  gallery: [],
  gallery360: [],
  cashPrice: 18000,
  installmentPrice: 20000,
  modelSlug: 'iphone-15',
  tiers: { A: { minPrice: 18000, maxPrice: 18000, units: [OTHER_UNIT] } },
};

function Where() {
  return <output aria-label="where">{useLocation().pathname}</output>;
}

beforeEach(() => {
  get.mockReset();
  get.mockImplementation((url: string) => {
    if (url === `/api/shop/products/${UNIT_ID}`) return Promise.resolve({ data: goneDetail });
    if (url.startsWith('/api/shop/installment-preview')) {
      return Promise.resolve({ data: { available: false } });
    }
    return new Promise(() => {});
  });
});

it('/products/<uuid> ของเครื่องที่ขายไปแล้ว ผ่าน ProductRoute จบที่หน้ารุ่น /products/<slug>', async () => {
  window.history.pushState({}, '', `/products/${UNIT_ID}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/products/${UNIT_ID}`]}>
        <Routes>
          <Route path="/products/:id" element={<ProductRoute />} />
        </Routes>
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(screen.getByLabelText('where').textContent).toBe('/products/iphone-15'),
  );
  expect(await screen.findByText('model-page')).toBeTruthy();
});
