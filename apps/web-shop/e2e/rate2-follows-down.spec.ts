import { test, expect } from '@playwright/test';

const ID = '22222222-2222-4222-8222-222222222222';

/** การ์ดตามเงินดาวน์ที่หน้ารวมส่ง — ตัวเลขเดียวกับที่ preview ด้านล่างตอบ (parity จริงปักที่เทสต์ API) */
function cardFor(down: string | null) {
  const base = {
    id: ID,
    kind: 'UNIT',
    brand: 'Apple',
    model: 'iPhone 16 Pro',
    storage: '256GB',
    deviceOrigin: 'THAI',
    condition: 'USED',
    conditionGrade: 'A',
    images: [],
    minPrice: 25900,
    stockCount: 1,
    installmentMonths: 12,
    stock: { display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' },
  };
  if (down === '10000') {
    return {
      ...base,
      downAmount: 10000,
      monthlyPaymentFrom: 1600,
      rate2: { down: 10000, monthly: 1450, months: 15 },
    };
  }
  if (down === '2000') {
    return {
      ...base,
      downAmount: 4200,
      downAtMinimum: true,
      monthlyPaymentFrom: 2100,
      rate2: { down: 2000, monthly: 1800, months: 15 },
    };
  }
  return {
    ...base,
    downAmount: 4200,
    monthlyPaymentFrom: 2100,
    rate2: { down: 0, monthly: 1950, months: 15 },
  };
}

let previews: URLSearchParams[];

test.beforeEach(async ({ page }) => {
  previews = [];
  // All API requests are fixtures; these tests never write to a live shop.
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    let data: unknown = {};
    if (url.pathname === '/api/shop/models') data = [];
    if (url.pathname === '/api/shop/products') {
      data = {
        data: [cardFor(url.searchParams.get('downAmount'))],
        total: 1,
        page: 1,
        limit: 24,
        minDownPct: 15,
        monthsOptions: [12],
        freeDownCount: 0,
        overBudgetCount: 0,
        nextDownFrom: null,
      };
    }
    if (url.pathname.endsWith('/related')) data = [];
    if (url.pathname === `/api/shop/products/${ID}`) {
      data = {
        ...cardFor(null),
        category: 'PHONE_USED',
        gallery: [],
        gallery360: [],
        cashPrice: 25900,
        installmentPrice: 27900,
        tiers: {
          A: {
            minPrice: 25900,
            maxPrice: 25900,
            units: [
              {
                id: ID,
                deviceOrigin: 'THAI',
                conditionGrade: 'A',
                cashPrice: 25900,
                installmentPrice: 27900,
                gallery: [],
                gallery360: [],
              },
            ],
          },
        },
      };
    }
    if (url.pathname === '/api/shop/installment-preview') {
      previews.push(url.searchParams);
      const baht = url.searchParams.get('customDownAmount');
      if (url.searchParams.get('provider') === 'BC') {
        const down = baht == null ? 4200 : Number(baht);
        data =
          down < 4200
            ? {
                available: true,
                provider: 'BC',
                monthlyPayment: 2100,
                downAmount: 4200,
                months: 12,
                minDownPct: 15,
                allowedMonths: [12],
                atMinimum: true,
              }
            : {
                available: true,
                provider: 'BC',
                monthlyPayment: down === 10000 ? 1600 : 2100,
                downAmount: down,
                months: 12,
                minDownPct: 15,
                allowedMonths: [12],
              };
      } else {
        const down = baht == null ? 0 : Math.ceil(Number(baht) / 100) * 100;
        data = {
          available: true,
          provider: 'GFIN',
          monthlyPayment: down === 10000 ? 1450 : down === 2000 ? 1800 : 1950,
          downAmount: down,
          months: 15,
          allowedMonths: [15],
          defaultMonths: 15,
          minDownAmount: 0,
        };
      }
    }
    await route.fulfill({ json: data });
  });
});

test('down 10,000 → card shows both rates at 10,000 → detail opens both rates at 10,000', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/products?down=10000');
  const card = page.locator('article').first();
  await expect(card.getByText('เรท 1', { exact: true })).toBeVisible();
  await expect(card.getByText('เรท 2', { exact: true })).toBeVisible();
  await expect(card.getByText('฿10,000')).toHaveCount(2);
  await expect(card).toContainText('฿1,600');
  await expect(card).toContainText('฿1,450');

  await card.locator('a[href*="down=10000"]').first().click();
  await expect(page).toHaveURL(/down=10000/);
  await expect(page.getByText('ดาวน์ ฿10,000 · 12 งวด')).toBeVisible();
  await expect(page.getByText('ดาวน์ ฿10,000 · 15 งวด')).toBeVisible();
  await expect(page.getByText('฿1,450', { exact: false }).first()).toBeVisible();
  const gfin = previews.filter((p) => p.get('provider') === 'GFIN');
  expect(gfin.some((p) => p.get('customDownAmount') === '10000')).toBe(true);
});

test('down 2,000 → rate 1 at its minimum with label · rate 2 at 2,000 · detail keeps 2,000 in the box', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/products?down=2000');
  const card = page.locator('article').first();
  await expect(card.locator('[data-plan="rate1"]')).toContainText('ดาวน์ขั้นต่ำ');
  await expect(card.locator('[data-plan="rate1"]')).toContainText('฿4,200');
  await expect(card.locator('[data-plan="rate2"]')).toContainText('฿2,000');

  await card.locator('a[href*="down=2000"]').first().click();
  await expect(page.getByText('ดาวน์ขั้นต่ำ ฿4,200 · 12 งวด')).toBeVisible();
  await expect(page.getByText('ดาวน์ ฿2,000 · 15 งวด')).toBeVisible();
  await expect(
    page.getByText('ขั้นต่ำ เรท 1 ฿4,200 · เรท 2 ไม่ต้องวางดาวน์', { exact: false }),
  ).toBeVisible();
  await page.waitForTimeout(1500); // เลยเวลาปรับขึ้นเองของช่อง (~0.9 วินาที)
  await expect(page.getByLabel('เงินดาวน์ เป็นบาท')).toHaveValue('2000');
});
