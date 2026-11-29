import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ModelPage from './ModelPage';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const BASE = 'https://www.bestchoicephone.com';

const card = (over: Record<string, unknown>) => ({
  kind: 'UNIT',
  brand: 'Apple',
  model: 'iPhone 15',
  storage: '128GB',
  condition: 'USED',
  minPrice: 18900,
  stockCount: 1,
  monthlyPaymentFrom: null,
  images: [],
  tags: [],
  stock: { display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' },
  ...over,
});

const page = {
  slug: 'iphone-15',
  brand: 'Apple',
  model: 'iPhone 15',
  everNew: true,
  everUsed: true,
  items: [
    card({
      id: 'n1',
      kind: 'GROUP',
      condition: 'NEW',
      minPrice: 25900,
      images: ['/api/shop/products/n1/photos/front?v=1'],
    }),
    card({ id: 'u1' }),
    card({ id: 'u2', storage: '256GB', minPrice: 21900 }),
  ],
  summary: { count: 3, newFrom: 25900, usedFrom: 18900 },
  related: [{ slug: 'iphone-15-plus', model: 'iPhone 15 Plus' }],
};

function respond(data: unknown) {
  get.mockImplementation((url: string) =>
    url === '/api/shop/model-pages/iphone-15'
      ? Promise.resolve({ data })
      : Promise.reject({ response: { status: 404 } }),
  );
}

function open(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/products/:id" element={<ModelPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function jsonLd(container: HTMLElement): Array<Record<string, unknown>> {
  return Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map(
    (s) => JSON.parse(s.innerHTML) as Record<string, unknown>,
  );
}

const cardIds = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[data-product-card]')).map((e) =>
    e.getAttribute('data-product-card'),
  );

beforeEach(() => {
  get.mockReset();
  const meta = document.createElement('meta');
  meta.setAttribute('name', 'description');
  document.head.appendChild(meta);
});

afterEach(() => {
  document.head
    .querySelectorAll('meta[name="description"], meta[name="robots"], link[rel="canonical"]')
    .forEach((el) => el.remove());
});

it('มีของ: หัวข้อ บรรทัดสรุป การ์ด และ meta ตามที่อนุมัติ', async () => {
  respond(page);
  const { container } = open('/products/iphone-15');
  expect(await screen.findByRole('heading', { level: 1, name: 'iPhone 15' })).toBeTruthy();
  expect(
    screen.getByText('พร้อมขาย 3 เครื่อง · มือ 1 เริ่ม ฿25,900 · มือ 2 เริ่ม ฿18,900'),
  ).toBeTruthy();
  expect(cardIds(container)).toEqual(['n1', 'u1', 'u2']);
  await waitFor(() =>
    expect(document.title).toBe('iPhone 15 มือ 1 และมือสอง ผ่อนได้ | BESTCHOICE ลพบุรี'),
  );
  expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
    'iPhone 15 พร้อมขาย 3 เครื่อง มือ 1 เริ่ม 25,900 บาท มือสองเริ่ม 18,900 บาท ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
  );
  expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
    `${BASE}/products/iphone-15`,
  );
  const product = jsonLd(container).find((j) => j['@type'] === 'Product');
  expect(product?.offers).toMatchObject({
    '@type': 'AggregateOffer',
    lowPrice: '18900',
    highPrice: '25900',
    offerCount: 3,
  });
  expect(jsonLd(container).some((j) => j['@type'] === 'BreadcrumbList')).toBe(true);
  expect(screen.queryByText('รุ่นใกล้เคียงที่มีตอนนี้')).toBeNull();
});

it('การ์ดแบบหน้ารวมสินค้า: ดาวน์ + ค่างวด ไม่โชว์ราคาเงินสด (เจ้าของ 29 พ.ย.)', async () => {
  respond({
    ...page,
    items: [
      card({
        id: 'n1',
        kind: 'GROUP',
        condition: 'NEW',
        minPrice: 25900,
        monthlyPaymentFrom: 3137,
        downAmount: 3900,
        installmentMonths: 12,
      }),
    ],
    summary: { count: 1, newFrom: 25900, usedFrom: null },
  });
  const { container } = open('/products/iphone-15');
  await screen.findByRole('heading', { level: 1, name: 'iPhone 15' });
  const el = container.querySelector('[data-product-card="n1"]') as HTMLElement;
  expect(within(el).getByText(/× 12 งวด/)).toBeTruthy();
  expect(within(el).queryByText('ราคาเงินสด')).toBeNull();
  expect(within(el).queryByText(/25,900/)).toBeNull();
});

it('ปุ่มกรองมือ 1 / มือ 2 / ความจุ · "ทั้งหมด" ล้างตัวกรอง', async () => {
  respond(page);
  const { container } = open('/products/iphone-15');
  fireEvent.click(await screen.findByRole('button', { name: 'มือ 2 · 2' }));
  expect(cardIds(container)).toEqual(['u1', 'u2']);
  fireEvent.click(screen.getByRole('button', { name: '256GB' }));
  expect(cardIds(container)).toEqual(['u2']);
  fireEvent.click(screen.getByRole('button', { name: 'ทั้งหมด 3' }));
  expect(cardIds(container)).toEqual(['n1', 'u1', 'u2']);
  expect(screen.getByRole('button', { name: 'มือ 1 · 1' })).toBeTruthy();
});

it('ความจุตามกลุ่มมือ 1 / มือ 2 · เปลี่ยนกลุ่มแล้วไม่ค้างตารางว่าง', async () => {
  respond(page);
  const { container } = open('/products/iphone-15');
  fireEvent.click(await screen.findByRole('button', { name: 'ทั้งหมด 3' }));
  // ทั้งหมด: มี 2 ความจุ
  fireEvent.click(screen.getByRole('button', { name: '256GB' }));
  expect(cardIds(container)).toEqual(['u2']);
  // มือ 1 มีความจุเดียว: ปุ่มความจุถูกซ่อน และความจุที่เลือกไว้ถูกล้าง
  fireEvent.click(screen.getByRole('button', { name: 'มือ 1 · 1' }));
  expect(screen.queryByRole('button', { name: '128GB' })).toBeNull();
  expect(screen.queryByRole('button', { name: '256GB' })).toBeNull();
  expect(cardIds(container)).toEqual(['n1']);
  // มือ 2: มีทั้งสองความจุ
  fireEvent.click(screen.getByRole('button', { name: 'มือ 2 · 2' }));
  expect(screen.getByRole('button', { name: '128GB' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '256GB' })).toBeTruthy();
  expect(cardIds(container)).toEqual(['u1', 'u2']);
});

it('ความจุเดียว ไม่มีปุ่มความจุ', async () => {
  respond({
    ...page,
    items: page.items.slice(0, 2),
    summary: { count: 2, newFrom: 25900, usedFrom: 18900 },
  });
  open('/products/iphone-15');
  await screen.findByRole('button', { name: 'ทั้งหมด 2' });
  expect(screen.queryByRole('button', { name: '128GB' })).toBeNull();
});

it('ขายหมด: กล่องทักไลน์ + รุ่นใกล้เคียง + ไม่มี offers', async () => {
  respond({ ...page, items: [], summary: { count: 0, newFrom: null, usedFrom: null } });
  const { container } = open('/products/iphone-15');
  expect(
    await screen.findByText(
      'ตอนนี้ iPhone 15 หมด ทักไลน์ไว้ได้ เครื่องเข้าเมื่อไรเจ้าหน้าที่แจ้งให้',
    ),
  ).toBeTruthy();
  const line = screen.getByRole('link', { name: 'ทักไลน์' });
  expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain(
    'อยากได้รุ่นนี้ครับ/ค่ะ: iPhone 15',
  );
  expect(screen.getByText('รุ่นใกล้เคียงที่มีตอนนี้')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'iPhone 15 Plus' }).getAttribute('href')).toBe(
    '/products/iphone-15-plus',
  );
  expect(jsonLd(container).find((j) => j['@type'] === 'Product')).not.toHaveProperty('offers');
  await waitFor(() =>
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      'iPhone 15 ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
    ),
  );
});

it('ไม่พบรุ่น (API 404) = หน้า "ไม่พบหน้านี้" + noindex', async () => {
  get.mockRejectedValue({ response: { status: 404 } });
  open('/products/iphone-99');
  expect(await screen.findByRole('heading', { level: 1, name: 'ไม่พบหน้านี้' })).toBeTruthy();
  expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
});

it('ที่อยู่ผิดรูปแบบ = หน้า "ไม่พบหน้านี้" โดยไม่เรียก API', () => {
  open('/products/iPhone_15');
  expect(screen.getByRole('heading', { level: 1, name: 'ไม่พบหน้านี้' })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
});
