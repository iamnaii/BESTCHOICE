import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { Mock } from 'vitest';

/**
 * ตัวช่วยเทสหน้า "สัญญาของฉัน" — ทุกไฟล์เทสหน้าต้อง mock `ShopLayout` เอง (vi.mock ต้องอยู่ในไฟล์เทส):
 *   vi.mock('@/components/layout/ShopLayout', () => ({
 *     default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
 *   }));
 */
export function LocationProbe() {
  const location = useLocation();
  return (
    <output aria-label="ที่อยู่ปัจจุบัน">
      {location.pathname}
      {location.search}|{JSON.stringify(location.state ?? null)}
    </output>
  );
}

export function testQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

interface RenderPortalOptions {
  entry?: string | { pathname: string; search?: string; state?: unknown };
  /** path ของ Route ที่ render `ui` (ค่าเริ่มต้น = pathname ของ entry) */
  route?: string;
  client?: QueryClient;
}

export function renderPortal(ui: ReactElement, opts: RenderPortalOptions = {}) {
  const entry = opts.entry ?? '/contract';
  const pathname = typeof entry === 'string' ? entry.split('?')[0] : entry.pathname;
  const client = opts.client ?? testQueryClient();
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path={opts.route ?? pathname} element={ui} />
          <Route path="*" element={null} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

/** ตั้งคำตอบของ `api.get` ตาม path ใต้ `/api/shop/account/` · ค่า Error = โยน · path ที่ไม่ได้เตรียม = โยน */
export function routeGet(get: Mock, routes: Record<string, unknown>): void {
  get.mockImplementation(async (url: string) => {
    const path = url.replace('/api/shop/account/', '');
    if (!(path in routes)) throw new Error(`ไม่ได้เตรียมคำตอบของ GET ${url}`);
    const value = routes[path];
    if (value instanceof Error) throw value;
    return { data: value };
  });
}

/** เหมือน `routeGet` สำหรับ `api.post` — ค่าเป็นฟังก์ชัน = เรียกด้วย body (ตอบต่างกันตามครั้ง/ค่า) */
export function routePost(post: Mock, routes: Record<string, unknown>): void {
  post.mockImplementation(async (url: string, body: unknown) => {
    const path = url.replace('/api/shop/account/', '');
    if (!(path in routes)) throw new Error(`ไม่ได้เตรียมคำตอบของ POST ${url}`);
    const entry = routes[path];
    const value = typeof entry === 'function' ? (entry as (b: unknown) => unknown)(body) : entry;
    if (value instanceof Error) throw value;
    return { data: value };
  });
}
