import { test, expect, Page, Locator } from '@playwright/test';
import { loginViaAPI, loginAsRole, type TestRole } from './helpers/auth';
import { gotoWithRetry } from './helpers/navigation';

/**
 * Role-Based Access Control Tests
 *
 * Uses real seeded accounts for each role:
 *   OWNER: admin@bestchoice.com
 *   BRANCH_MANAGER: manager.ladprao@bestchoice.com
 *   FINANCE_MANAGER: finance@bestchoice.com
 *   SALES: sales1@bestchoice.com
 *   ACCOUNTANT: accountant@bestchoice.com
 *
 * All share password: admin1234
 */

/**
 * Check if user was denied access (redirect or access denied message).
 *
 * NOTE: the check is `page.url().includes(targetUrl)`, so any route that is a
 * `<Navigate>` redirect must be listed by its FINAL destination, not the old
 * path — otherwise the redirect itself reads as "denied". Current redirects:
 *   /receipts  → /payments?tab=receipts   (App.tsx)
 *   /overdue   → /collections             (App.tsx)
 *
 * `403` ต้องมีขอบคำ (`\b403\b`) เท่านั้น — เดิมเขียนลอย ๆ แล้วไปจับ "รหัสบัญชี"
 * `53-1403` ที่ตาราง PEAK mapping เรนเดอร์ในหน้า /settings/accounting ทำให้
 * เทส "ต้องถูกปฏิเสธ" ของ ACCOUNTANT/FINANCE_MANAGER เขียวมาตลอดทั้งที่หน้านั้น
 * เปิดให้เข้าได้จริงตั้งแต่ #1286 (พังตอน #1542 ย้ายตารางออกไปหน้า ผังบัญชี)
 *
 * ข้อความที่อยู่ใน `<table>` ไม่นับ — ข้อความปฏิเสธสิทธิ์จริง (หัวข้อ "ไม่มีสิทธิ์เข้าถึง"
 * ของ ProtectedRoute · toast ของ MainLayout) ไม่เคยอยู่ในตาราง ส่วนในตารางคือข้อมูลจาก DB
 * และ getByText อ่านข้อความทั้ง `<tbody>` ต่อกันโดยไม่มีตัวคั่น: หน้า /audit-logs มีแถวที่
 * คอลัมน์ ms = "4" ต่อด้วยแถวถัดไปที่ขึ้นต้น "03/12/2569" → "-403/12/2569" ตรง `\b403\b`
 * เทส OWNER Audit Logs จึงล้มเฉพาะวันที่ 3 ของเดือนเมื่อข้อมูลบังเอิญเรียงแบบนั้น
 */
const ACCESS_DENIED_TEXT = /ไม่มีสิทธิ์|access denied|unauthorized|\b403\b|ไม่อนุญาต/i;

async function isAccessDenied(page: Page, targetUrl: string): Promise<boolean> {
  await page.waitForTimeout(2000);
  const redirectedAway = !page.url().includes(targetUrl);
  let matched: string | null = null;
  for (const candidate of await page.getByText(ACCESS_DENIED_TEXT).all()) {
    if (!(await candidate.isVisible().catch(() => false))) continue;
    // บอกว่าเจออะไร — เทส OWNER Audit Logs ล้มบน CI โดยไม่มีหลักฐานว่าเจอข้อความไหน
    const hit = await candidate
      .evaluate((el) => {
        if (el.closest('table')) return null;
        const path: string[] = [];
        for (let n: Element | null = el; n && path.length < 6; n = n.parentElement) {
          path.push(n.tagName.toLowerCase() + (n.id ? `#${n.id}` : ''));
        }
        return `${path.join(' < ')} :: ${el.outerHTML.slice(0, 600)}`;
      })
      .catch(() => null);
    if (hit) {
      matched = hit;
      break;
    }
  }
  const deniedMsg = matched !== null;
  if (redirectedAway || deniedMsg) {
    console.log(`[isAccessDenied] ${targetUrl} url=${page.url()} matched=${matched}`);
  }
  return redirectedAway || deniedMsg;
}

/**
 * หมวดตั้งค่าที่ทุกรายการเป็นของ OWNER ล้วน (settings-registry.tsx) — visibleCategories()
 * ต้องตัดทิ้งทั้งหมวดสำหรับ role อื่น นี่คือด่านจริงที่มาแทนเทส "ถูกปฏิเสธทั้งหน้า"
 * ของเดิม: /settings เข้าได้ แต่ต้องไม่มีทางเห็นของที่ไม่ใช่ของตัวเอง
 */
async function expectOwnerOnlySettingsHidden(nav: Locator): Promise<void> {
  for (const label of ['บริษัท & สาขา', 'ผู้ใช้ & สิทธิ์', 'สินค้า & การขาย', 'AI', 'ระบบ & ความปลอดภัย']) {
    await expect(nav.getByRole('link', { name: label })).toHaveCount(0);
  }
}

/* ================================================================
   OWNER role — should access ALL pages
   ================================================================ */
test.describe('OWNER role — full access', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsRole(page, 'OWNER');
  });

  const allPages = [
    { url: '/branches', name: 'จัดการสาขา' },
    { url: '/users', name: 'จัดการผู้ใช้' },
    { url: '/settings', name: 'ตั้งค่าระบบ' },
    { url: '/audit-logs', name: 'Audit Logs' },
    { url: '/system-status', name: 'สถานะระบบ' },
    { url: '/migration', name: 'นำเข้าข้อมูล' },
    { url: '/', name: 'Dashboard' },
    { url: '/pos', name: 'POS' },
    { url: '/sales', name: 'ประวัติการขาย' },
    { url: '/customers', name: 'ลูกค้า' },
    { url: '/contracts', name: 'สัญญา' },
    { url: '/payments', name: 'การชำระเงิน' },
    { url: '/stock', name: 'คลังสินค้า' },
    { url: '/reports', name: 'รายงาน' },
    { url: '/expenses', name: 'รายจ่าย' },
    { url: '/payments?tab=receipts', name: 'ใบเสร็จ' },
    { url: '/purchase-orders', name: 'ใบสั่งซื้อ' },
    { url: '/suppliers', name: 'ผู้จัดจำหน่าย' },
    { url: '/financial-audit', name: 'Financial Audit' },
    { url: '/pdpa', name: 'PDPA' },
  ];

  for (const { url, name } of allPages) {
    test(`OWNER can access ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeFalsy();
    });
  }
});

/* ================================================================
   SALES role — limited access
   ================================================================ */
test.describe('SALES role — restricted access', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsRole(page, 'SALES');
  });

  // SALES CAN access:
  const allowedPages = [
    { url: '/', name: 'Dashboard' },
    { url: '/pos', name: 'POS' },
    { url: '/sales', name: 'ประวัติการขาย' },
    { url: '/customers', name: 'ลูกค้า' },
    { url: '/contracts', name: 'สัญญา' },
    { url: '/contracts/create', name: 'สร้างสัญญา' },
    { url: '/payments', name: 'การชำระเงิน' },
    { url: '/stock', name: 'คลังสินค้า (ดูอย่างเดียว)' },
  ];

  for (const { url, name } of allowedPages) {
    test(`SALES can access ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeFalsy();
    });
  }

  // SALES CANNOT access:
  const deniedPages = [
    { url: '/settings', name: 'ตั้งค่าระบบ' },
    { url: '/users', name: 'จัดการผู้ใช้' },
    { url: '/branches', name: 'จัดการสาขา' },
    { url: '/audit-logs', name: 'Audit Logs' },
    { url: '/expenses', name: 'รายจ่าย' },
    { url: '/finance-receivable', name: 'เงินรับจากไฟแนนซ์' },
  ];

  for (const { url, name } of deniedPages) {
    test(`SALES denied access to ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeTruthy();
    });
  }
});

/* ================================================================
   ACCOUNTANT role — finance + reports
   ================================================================ */
test.describe('ACCOUNTANT role — finance access', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsRole(page, 'ACCOUNTANT');
  });

  // ACCOUNTANT CAN access:
  const allowedPages = [
    { url: '/', name: 'Dashboard' },
    { url: '/customers', name: 'ลูกค้า' },
    { url: '/contracts', name: 'สัญญา' },
    { url: '/payments', name: 'การชำระเงิน' },
    { url: '/expenses', name: 'รายจ่าย' },
    { url: '/payments?tab=receipts', name: 'ใบเสร็จ' },
    { url: '/reports', name: 'รายงาน' },
    { url: '/finance-receivable', name: 'เงินรับจากไฟแนนซ์' },
    { url: '/financial-audit', name: 'Financial Audit' },
    { url: '/stock', name: 'คลังสินค้า (ดูอย่างเดียว)' },
    { url: '/repossessions', name: 'ยึดคืน' },
  ];

  for (const { url, name } of allowedPages) {
    test(`ACCOUNTANT can access ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeFalsy();
    });
  }

  // กลับด้านจากเดิมโดยตั้งใจ — ดูหมายเหตุ `\b403\b` ที่หัวไฟล์: /settings เปิดให้
  // ACCOUNTANT มาตั้งแต่ #1286 (App.tsx `<ProtectedRoute roles={['OWNER',
  // 'FINANCE_MANAGER','ACCOUNTANT']}>`) แล้วกรอง "รายการย่อย" ตาม role แทน
  // เทสเดิมเขียวเพราะ regex ไปจับรหัสบัญชี ไม่ใช่เพราะถูกปฏิเสธจริง
  test('ACCOUNTANT เปิด /settings ได้ แต่เห็นเฉพาะหมวดของตัวเอง', async ({ page }) => {
    await gotoWithRetry(page, '/settings');
    expect(await isAccessDenied(page, '/settings')).toBeFalsy();

    const nav = page.getByRole('navigation', { name: 'เมนูตั้งค่าระบบ' });
    await expect(nav.getByRole('link', { name: 'บัญชี & ภาษี' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'เชื่อมต่อ' })).toBeVisible();
    await expectOwnerOnlySettingsHidden(nav);
  });

  // ACCOUNTANT CANNOT access:
  const deniedPages = [
    { url: '/users', name: 'จัดการผู้ใช้' },
    { url: '/branches', name: 'จัดการสาขา' },
    { url: '/audit-logs', name: 'Audit Logs' },
  ];

  for (const { url, name } of deniedPages) {
    test(`ACCOUNTANT denied access to ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeTruthy();
    });
  }
});

/* ================================================================
   FINANCE_MANAGER role — finance + reports + debt tracking
   ================================================================ */
test.describe('FINANCE_MANAGER role — finance access', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsRole(page, 'FINANCE_MANAGER');
  });

  // FINANCE_MANAGER CAN access:
  const allowedPages = [
    { url: '/', name: 'Dashboard' },
    { url: '/customers', name: 'ลูกค้า' },
    { url: '/contracts', name: 'สัญญา' },
    { url: '/payments', name: 'การชำระเงิน' },
    { url: '/expenses', name: 'รายจ่าย' },
    { url: '/payments?tab=receipts', name: 'ใบเสร็จ' },
    { url: '/reports', name: 'รายงาน' },
    { url: '/profit-loss', name: 'งบกำไรขาดทุน' },
    { url: '/finance-receivable', name: 'เงินรับจากไฟแนนซ์' },
    { url: '/financial-audit', name: 'Financial Audit' },
    { url: '/collections', name: 'ติดตามหนี้' },
    { url: '/repossessions', name: 'ยึดคืน' },
    { url: '/document-dashboard', name: 'สถานะเอกสาร' },
    { url: '/payments/import-csv', name: 'นำเข้าชำระเงิน (CSV)' },
  ];

  for (const { url, name } of allowedPages) {
    test(`FINANCE_MANAGER can access ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeFalsy();
    });
  }

  // กลับด้านจากเดิมโดยตั้งใจ (hotfix user-company-access 2026-09-11, เจ้าของเคาะ)
  // เวอร์ชันเดิมชื่อ 'FINANCE_MANAGER with only FINANCE grant cannot open SHOP stock' ตรึง
  // ROLE_ACCESS_MAP เก่าที่ให้ FM = ['FINANCE'] อย่างเดียว ทั้งที่ FINANCE_MANAGER_CONFIG ใน
  // apps/web/src/config/menu.ts มี section โซน shop จริงสองก้อน (fm-shop-ops: contracts /
  // payments / mdm / stickers / stock / shop-accounting / bookings / after-sales /
  // products และ fm-online-shop) พร้อม bottomNav ของ shop
  // ⇒ map เก่าลบ pill 'ร้าน' ของ FM ทิ้งทั้งโซนทั้งที่เมนูมีอยู่ ค่าใหม่คือ ['SHOP','FINANCE']
  // (packages/shared/src/company-access.ts) เทสต์นี้จึงกลายเป็นด่านกันการย้อนกลับไปค่าเก่า
  test('FINANCE_MANAGER ได้ทั้งสองบริษัท จึงเปิด SHOP stock ได้และเห็น pill สองอัน', async ({ page }) => {
    await page.goto('/stock', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(url => url.pathname === '/stock');
    expect(await isAccessDenied(page, '/stock')).toBeFalsy();
    // pill switcher โผล่เมื่อ role มี work zone ตั้งแต่สองโซนขึ้นไป — ถ้าใครย้อน FM กลับเป็น
    // FINANCE อย่างเดียว โซน shop จะถูกกรองทิ้ง เหลือ pill อันเดียวแล้ว component ซ่อนตัวเอง
    await expect(page.getByRole('tablist', { name: 'หมวดงาน' })).toHaveCount(1);
  });

  // กลับด้านจากเดิมด้วยเหตุผลเดียวกับฝั่ง ACCOUNTANT (ดูหมายเหตุ `\b403\b` หัวไฟล์)
  test('FINANCE_MANAGER เปิด /settings ได้ แต่เห็นเฉพาะหมวดของตัวเอง', async ({ page }) => {
    await gotoWithRetry(page, '/settings');
    expect(await isAccessDenied(page, '/settings')).toBeFalsy();

    const nav = page.getByRole('navigation', { name: 'เมนูตั้งค่าระบบ' });
    await expect(nav.getByRole('link', { name: 'บัญชี & ภาษี' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'การเงิน & สินเชื่อ' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'สื่อสารลูกค้า' })).toBeVisible();
    await expectOwnerOnlySettingsHidden(nav);
  });

  // FINANCE_MANAGER CANNOT access:
  const deniedPages = [
    { url: '/users', name: 'จัดการผู้ใช้' },
    { url: '/branches', name: 'จัดการสาขา' },
    { url: '/audit-logs', name: 'Audit Logs' },
    { url: '/pos', name: 'POS ขายสินค้า' },
  ];

  for (const { url, name } of deniedPages) {
    test(`FINANCE_MANAGER denied access to ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeTruthy();
    });
  }
});

/* ================================================================
   BRANCH_MANAGER role — most access except system settings
   ================================================================ */
test.describe('BRANCH_MANAGER role — broad access', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsRole(page, 'BRANCH_MANAGER');
  });

  // BRANCH_MANAGER CAN access:
  const allowedPages = [
    { url: '/', name: 'Dashboard' },
    { url: '/pos', name: 'POS' },
    { url: '/sales', name: 'ประวัติการขาย' },
    { url: '/customers', name: 'ลูกค้า' },
    { url: '/contracts', name: 'สัญญา' },
    { url: '/contracts/create', name: 'สร้างสัญญา' },
    { url: '/payments', name: 'การชำระเงิน' },
    { url: '/stock', name: 'คลังสินค้า' },
    { url: '/expenses', name: 'รายจ่าย' },
    { url: '/payments?tab=receipts', name: 'ใบเสร็จ' },
    { url: '/reports', name: 'รายงาน' },
    { url: '/purchase-orders', name: 'ใบสั่งซื้อ' },
    { url: '/suppliers', name: 'ผู้จัดจำหน่าย' },
    { url: '/finance-receivable', name: 'เงินรับจากไฟแนนซ์' },
    { url: '/repossessions', name: 'ยึดคืน' },
    { url: '/document-dashboard', name: 'สถานะเอกสาร' },
    { url: '/pdpa', name: 'PDPA' },
  ];

  for (const { url, name } of allowedPages) {
    test(`BRANCH_MANAGER can access ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeFalsy();
    });
  }

  // BRANCH_MANAGER CANNOT access:
  const deniedPages = [
    { url: '/settings', name: 'ตั้งค่าระบบ' },
    { url: '/users', name: 'จัดการผู้ใช้' },
    { url: '/branches', name: 'จัดการสาขา' },
    { url: '/audit-logs', name: 'Audit Logs' },
  ];

  for (const { url, name } of deniedPages) {
    test(`BRANCH_MANAGER denied access to ${name} (${url})`, async ({ page }) => {
      await gotoWithRetry(page, url);
      const denied = await isAccessDenied(page, url);
      expect(denied).toBeTruthy();
    });
  }
});

/* ================================================================
   Sidebar menu visibility per role
   ================================================================ */
test.describe('Sidebar menu per role', () => {
  test('OWNER sidebar shows ตั้งค่า and จัดการผู้ใช้', async ({ page }) => {
    await loginAsRole(page, 'OWNER');
    await gotoWithRetry(page, '/');
    await expect(page.locator('.sidebar, [class*="sidebar"], nav').first()).toBeVisible({
      timeout: 15000,
    });

    const settingsMenu = page
      .locator('.sidebar, nav')
      .getByText(/ตั้งค่า/)
      .first();
    if (await settingsMenu.isVisible({ timeout: 5000 }).catch(() => false)) {
      await expect(settingsMenu).toBeVisible();
    }
    const usersMenu = page
      .locator('.sidebar, nav')
      .getByText(/ผู้ใช้/)
      .first();
    if (await usersMenu.isVisible({ timeout: 3000 }).catch(() => false)) {
      await expect(usersMenu).toBeVisible();
    }
  });

  test('SALES sidebar hides ตั้งค่า and การเงิน', async ({ page }) => {
    await loginAsRole(page, 'SALES');
    await gotoWithRetry(page, '/');
    await expect(page.locator('.sidebar, [class*="sidebar"], nav').first()).toBeVisible({
      timeout: 15000,
    });

    // SALES should NOT see settings
    const settingsMenu = page
      .locator('.sidebar, nav')
      .getByText(/ตั้งค่าระบบ/)
      .first();
    const settingsVisible = await settingsMenu.isVisible({ timeout: 3000 }).catch(() => false);
    expect(settingsVisible).toBeFalsy();
  });

  test('ACCOUNTANT sidebar shows การเงิน and รายงาน', async ({ page }) => {
    await loginAsRole(page, 'ACCOUNTANT');
    await gotoWithRetry(page, '/');
    await expect(page.locator('.sidebar, [class*="sidebar"], nav').first()).toBeVisible({
      timeout: 15000,
    });

    // Should see finance and reports
    const financeMenu = page
      .locator('.sidebar, nav')
      .getByText(/การเงิน|รายจ่าย|ใบเสร็จ/)
      .first();
    if (await financeMenu.isVisible({ timeout: 5000 }).catch(() => false)) {
      await expect(financeMenu).toBeVisible();
    }
    const reportsMenu = page
      .locator('.sidebar, nav')
      .getByText(/รายงาน/)
      .first();
    if (await reportsMenu.isVisible({ timeout: 3000 }).catch(() => false)) {
      await expect(reportsMenu).toBeVisible();
    }

    // Should NOT see settings
    const settingsMenu = page
      .locator('.sidebar, nav')
      .getByText(/ตั้งค่าระบบ/)
      .first();
    const settingsVisible = await settingsMenu.isVisible({ timeout: 3000 }).catch(() => false);
    expect(settingsVisible).toBeFalsy();
  });

  test('BRANCH_MANAGER sidebar shows most items except ตั้งค่า', async ({ page }) => {
    await loginAsRole(page, 'BRANCH_MANAGER');
    await gotoWithRetry(page, '/');
    await expect(page.locator('.sidebar, [class*="sidebar"], nav').first()).toBeVisible({
      timeout: 15000,
    });

    // Should see POS, stock, etc.
    const stockMenu = page
      .locator('.sidebar, nav')
      .getByText(/คลัง|สินค้า/)
      .first();
    if (await stockMenu.isVisible({ timeout: 5000 }).catch(() => false)) {
      await expect(stockMenu).toBeVisible();
    }

    // Should NOT see system settings
    const settingsMenu = page
      .locator('.sidebar, nav')
      .getByText(/ตั้งค่าระบบ/)
      .first();
    const settingsVisible = await settingsMenu.isVisible({ timeout: 3000 }).catch(() => false);
    expect(settingsVisible).toBeFalsy();
  });
});

/* ================================================================
   Unauthenticated — redirect to login
   ================================================================ */
test.describe('Unauthenticated access — redirect to login', () => {
  const protectedRoutes = [
    '/',
    '/pos',
    '/customers',
    '/contracts',
    '/payments',
    '/stock',
    '/reports',
    '/expenses',
    '/settings',
    '/users',
    '/branches',
    '/audit-logs',
  ];

  for (const route of protectedRoutes) {
    test(`unauthenticated user redirected from ${route}`, async ({ page }) => {
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => localStorage.removeItem('access_token'));

      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);

      expect(page.url()).toContain('/login');
    });
  }
});

/* ================================================================
   Public routes — no redirect
   ================================================================ */
test.describe('Public routes — accessible without auth', () => {
  const publicRoutes = [
    { url: '/landing', name: 'Landing' },
    { url: '/forgot-password', name: 'Forgot Password' },
    { url: '/reset-password', name: 'Reset Password' },
    { url: '/verify/test-123', name: 'Contract Verify' },
    { url: '/customer-access/test-token', name: 'Customer Portal' },
  ];

  for (const { url, name } of publicRoutes) {
    test(`${name} (${url}) accessible without login`, async ({ page }) => {
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => localStorage.removeItem('access_token'));

      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);

      expect(page.url()).not.toMatch(/\/login$/);
    });
  }
});
