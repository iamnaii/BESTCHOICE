import { test, expect } from '@playwright/test';

const stock = ['THAI', 'IMPORTED', null].map((deviceOrigin, i) => ({
  id: `phone-${i}`, kind: 'UNIT', brand: 'Apple', model: 'iPhone 15', storage: '128GB',
  deviceOrigin, condition: 'USED', conditionGrade: 'A', images: [], minPrice: 15000,
  stockCount: 1, monthlyPaymentFrom: null, stock: { display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' },
}));

test.beforeEach(async ({ page }) => {
  // All API requests are fixtures; these tests never write to a live shop.
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    let data: unknown = {};
    if (url.pathname === '/api/shop/models') {
      data = [
        { model: 'iPhone 17 Pro', count: 1, newCount: 1, usedCount: 0 },
        { model: 'iPhone 15', count: 3, newCount: 0, usedCount: 3 },
      ];
    }
    if (url.pathname === '/api/shop/products') {
      const origin = url.searchParams.get('deviceOrigin');
      const rows = stock.filter((p) => !origin || p.deviceOrigin === origin);
      data = { data: rows, total: rows.length, page: 1, limit: 24, minDownPct: null, monthsOptions: [] };
    }
    if (url.pathname.endsWith('/related')) data = [];
    if (url.pathname === '/api/shop/products/11111111-1111-4111-8111-111111111111') {
      data = {
        ...stock[1], category: 'PHONE_USED', gallery: [], gallery360: [], cashPrice: 15000,
        installmentPrice: null,
        tiers: { A: { minPrice: 15000, maxPrice: 15000, units: [{
          id: '11111111-1111-4111-8111-111111111111', deviceOrigin: 'IMPORTED', conditionGrade: 'A', cashPrice: 15000,
          installmentPrice: null, gallery: [], gallery360: [],
          shopWarrantyDays: 60, warrantyTerms: 'รับประกันโดยร้าน\nไม่รวมความเสียหายจากน้ำ',
        }, {
          id: 'phone-other', deviceOrigin: 'IMPORTED', conditionGrade: 'B', cashPrice: 14000,
          installmentPrice: null, gallery: [], gallery360: [], shopWarrantyDays: 0,
          warrantyTerms: 'ไม่มีความคุ้มครองเพิ่มเติม',
        }, {
          id: 'phone-unknown', deviceOrigin: 'IMPORTED', conditionGrade: 'C', cashPrice: 13000,
          installmentPrice: null, gallery: [], gallery360: [],
        }] } },
      };
    }
    await route.fulfill({ json: data });
  });
});

test('old shared link with deviceOrigin still filters · chip clears it · no Thai/imported buttons', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/products?mode=cash&deviceOrigin=IMPORTED');
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.locator('article')).toContainText('เครื่องนอก');
  await expect(page.getByRole('group', { name: 'เครื่องไทย / เครื่องนอก' })).toHaveCount(0);
  await page.getByRole('button', { name: 'ล้างตัวกรองเครื่องนอก', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(3);
  await expect(page.locator('article').filter({ hasText: 'ยังไม่ระบุไทย/นอก' })).toHaveCount(1);
  await expect(page).not.toHaveURL(/deviceOrigin/);
  await page.goto('/products/11111111-1111-4111-8111-111111111111');
  await expect(page.getByText('เครื่องนอก', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'รายละเอียดเครื่อง', exact: true })).toBeVisible();
});

test('mobile filter dialog has no Thai/imported buttons · clear-all keeps search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/products?condition=USED&model=iPhone+15&search=iPhone&mode=cash&deviceOrigin=IMPORTED');
  await page.getByRole('button', { name: 'ตัวกรอง', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('group', { name: 'เครื่องไทย / เครื่องนอก' })).toHaveCount(0);
  await expect(page.locator('article')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'ล้างตัวกรองทั้งหมด' }).click();
  await expect(page).not.toHaveURL(/deviceOrigin/);
  await expect(page).toHaveURL(/search=iPhone/);
  await expect(page.locator('article')).toHaveCount(3);
});

test('model list follows มือ 1 / มือ 2 and a model without stock in the new type is dropped', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/products?mode=cash&model=iPhone+17+Pro');
  const model = page.locator('#filter-model');
  await expect(model.locator('option')).toHaveText(['ทุกรุ่น', 'iPhone 17 Pro (1)', 'iPhone 15 (3)']);
  await page.getByRole('button', { name: /มือ.2/ }).click();
  await expect(page).toHaveURL(/condition=USED/);
  await expect(page).not.toHaveURL(/model=/);
  await expect(model.locator('option')).toHaveText(['ทุกรุ่น', 'iPhone 15 (3)']);
});

test('invalid origin in a URL does not send an unsupported filter to the API', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/shop/products') requests.push(request.url());
  });
  await page.goto('/products?deviceOrigin=invalid');
  await expect(page.locator('article')).toHaveCount(3);
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every((url) => !new URL(url).searchParams.has('deviceOrigin'))).toBe(true);
});

test('warranty follows the selected device and distinguishes none from unverified', async ({ page }) => {
  await page.goto('/products/11111111-1111-4111-8111-111111111111');
  const warranty = page.getByRole('region', { name: 'ประกันเครื่องนี้' });
  await expect(warranty).toContainText('ประกันร้าน 60 วัน');
  await expect(warranty).toContainText('ไม่รวมความเสียหายจากน้ำ');
  await page.getByRole('button', { name: /เกรด B/ }).click();
  await expect(warranty).toContainText('ไม่มีประกันร้าน');
  await expect(warranty).toContainText('ไม่มีความคุ้มครองเพิ่มเติม');
  await expect(warranty).not.toContainText('60 วัน');
  await page.getByRole('button', { name: /เกรด C/ }).click();
  await expect(warranty).toContainText('ระยะเวลาประกันร้าน: สอบถามร้าน');
  await expect(warranty).not.toContainText('ไม่มีประกันร้าน');
  await expect(warranty).not.toContainText('ไม่มีความคุ้มครองเพิ่มเติม');
});
