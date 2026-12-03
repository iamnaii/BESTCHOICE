import { test, expect } from '@playwright/test';
import { loginAsRole } from './helpers/auth';
import { gotoWithRetry } from './helpers/navigation';

/**
 * Advanced Operations E2E Tests (P2 Priority)
 *
 * Covers: Inspections (old-link redirect), Exchange, Repossession, Reports Export,
 * and Phase 6 pages (Trade-In, Promotions, Tax Reports, Commissions).
 *
 * Note: Basic smoke tests for /exchange, /repossessions already
 * exist in page-smoke.spec.ts. Role access for /exchange, /repossessions,
 * /financial-audit already exists in role-access.spec.ts. Reports are covered
 * in reports-notifications.spec.ts. This file adds content assertions and
 * covers Phase 6 pages that have no test coverage.
 */

test.describe('Advanced Operations', () => {
  // ─── Inspection (หน้าเก่าถูกถอด 2026-12-03 — เหลือ redirect ไป /stock) ─────
  test('old /inspections link redirects to the stock page', async ({ page }) => {
    await loginAsRole(page, 'BRANCH_MANAGER');
    await gotoWithRetry(page, '/inspections');
    await page.waitForURL(/\/stock(\?|$)/, { timeout: 15000 });
    expect(new URL(page.url()).pathname).toBe('/stock');
  });

  // ─── Repossession ─────────────────────────────────────────────────
  test('OWNER can access repossessions page', async ({ page }) => {
    await loginAsRole(page, 'OWNER');
    await gotoWithRetry(page, '/repossessions');
    await page.waitForTimeout(2000);
    const pageContent = await page.textContent('body');
    expect(pageContent).toMatch(/ยึดคืน|repossess/i);
  });

  // ─── Reports ──────────────────────────────────────────────────────
  test('OWNER can access reports page', async ({ page }) => {
    await loginAsRole(page, 'OWNER');
    await gotoWithRetry(page, '/reports');
    await page.waitForTimeout(2000);
    const pageContent = await page.textContent('body');
    expect(pageContent).toMatch(/รายงาน|report/i);
  });

  test('ACCOUNTANT can access financial audit', async ({ page }) => {
    await loginAsRole(page, 'ACCOUNTANT');
    await gotoWithRetry(page, '/financial-audit');
    await page.waitForTimeout(2000);
    expect(page.url()).toContain('/financial-audit');
  });

  // ─── Phase 6 Pages ────────────────────────────────────────────────
  test('OWNER can access trade-in page', async ({ page }) => {
    await loginAsRole(page, 'OWNER');
    await gotoWithRetry(page, '/trade-in');
    await page.waitForTimeout(2000);
    expect(page.url()).toContain('/trade-in');
  });

  test('OWNER can access promotions page', async ({ page }) => {
    await loginAsRole(page, 'OWNER');
    await gotoWithRetry(page, '/promotions');
    await page.waitForTimeout(2000);
    expect(page.url()).toContain('/promotions');
  });

  // SP3 แยก /tax-reports เป็น 3 หน้า (VAT / WHT / e-Tax) — path เดิมเหลือเป็น
  // <Navigate to="/finance/vat" replace /> (App.tsx) จึงยืนยันที่ปลายทางจริง
  test('OWNER can access VAT report page', async ({ page }) => {
    await loginAsRole(page, 'OWNER');
    await gotoWithRetry(page, '/finance/vat');
    await page.waitForTimeout(2000);
    expect(page.url()).toContain('/finance/vat');
  });

  test('OWNER can access commissions page', async ({ page }) => {
    await loginAsRole(page, 'OWNER');
    await gotoWithRetry(page, '/commissions');
    await page.waitForTimeout(2000);
    expect(page.url()).toContain('/commissions');
  });

  test('SALES can access their commissions', async ({ page }) => {
    await loginAsRole(page, 'SALES');
    await gotoWithRetry(page, '/commissions');
    await page.waitForTimeout(2000);
    expect(page.url()).toContain('/commissions');
  });
});
