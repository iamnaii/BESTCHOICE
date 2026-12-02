import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect } from '@playwright/test';

export async function checkWorkCompany(page, origin, output, width) {
  const mobile = width < 1024;
  const company = () => page.evaluate(() => localStorage.getItem('bc-entity-scope'));
  const openMenu = async () => {
    if (mobile) await page.getByRole('button', { name: 'เปิดเมนู', exact: true }).click();
    else if (await page.getByRole('button', { name: 'ขยายเมนู', exact: true }).count()) {
      await page.getByRole('button', { name: 'ขยายเมนู', exact: true }).click();
    }
  };
  const tab = zone => page.getByRole('tab', { name: zone === 'shop' ? 'งานหน้าร้าน (SHOP)' : 'งานการเงิน (FINANCE)', exact: true });
  const dashboard = () => page.getByRole('heading', { name: 'ภาพรวมเจ้าของ', exact: true });
  const portfolio = () => page.getByRole('heading', { name: 'พอร์ตสัญญา BESTCHOICE FINANCE', exact: true });
  const readCompany = async response => {
    assert.equal(response.status(), 200);
    return new URL(response.url()).searchParams.get('company');
  };
  const shopResponse = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/owner-home'));
  await page.goto(new URL('/?zone=shop&company=finance', origin).href, { waitUntil: 'domcontentloaded' });
  const summary = await shopResponse;
  assert.equal(await readCompany(summary), 'shop');
  const data = await summary.json();
  assert.deepEqual(data.companies, ['SHOP', 'FINANCE']);
  for (const key of ['shop', 'finance', 'financeWork', 'intake', 'profit']) assert.equal(data[key].status, 'ready', key);
  for (const section of Object.values(data.shop.data)) assert.equal(section.status, 'ready');
  assert.ok(data.intake.data.counts.phones >= 1 && data.intake.data.counts.tablets >= 1);
  assert.equal(data.profit.data.trend.length, 1);
  const devices = page.getByRole('region', { name: 'ยอดขาย รับเข้า และกำไรสุทธิ' });
  assert.equal(data.devices.sold.data.today, data.shop.data.sales.data.units);
  assert.equal(data.devices.received.data.today, data.intake.data.counts.total);
  const comparison = data.profit.data.comparison;
  for (const [period, label] of [['today', 'วันนี้'], ['monthToDate', 'เดือนนี้ถึงวันนี้'], ['previousMonth', 'เดือนที่แล้วเต็มเดือน']]) {
    const cells = devices.getByRole('row', { name: new RegExp('^' + label) }).getByRole('cell');
    const missingHistory = data.legacyHistory?.unavailable.includes(period);
    for (const [index, source] of ['sold', 'received'].entries()) {
      const count = data.devices[source].data[period];
      if (missingHistory && source === 'sold') {
        assert.equal(count, null);
        await expect(cells.nth(index)).toContainText('โหลดไม่ได้');
      } else {
        await expect(cells.nth(index)).toContainText(count.toLocaleString('th-TH') + ' เครื่อง');
      }
    }
    if (missingHistory) {
      assert.equal(comparison[period].status, 'unavailable');
      await expect(cells.nth(2)).toContainText('ข้อมูลกำไรยังไม่พร้อม');
      continue;
    }
    assert.equal(comparison[period].status, 'ready');
    await expect(cells.nth(2)).toContainText(comparison[period].amount.toLocaleString('th-TH') + ' บาท');
  }
  assert.equal(comparison.monthToDate.end, data.asOf);
  await expect(page.getByRole('tab', { name: 'กำไร (บาท)' })).toHaveCount(0);
  assert.ok(!('banks' in data));
  const bankLink = page.getByRole('button', { name: 'ยอดธนาคารตามบัญชี' });
  const bankResponse = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/owner-home/banks'));
  await bankLink.click();
  const bank = await bankResponse;
  assert.equal(new URL(bank.url()).searchParams.get('asOf'), data.asOf);
  assert.equal((await bank.json()).status, 'ready');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const intake = page.getByRole('region', { name: 'รายการรับเข้า' });
  await expect(intake.getByRole('heading', { name: 'มือถือและแท็บเล็ตที่รับเข้าวันนี้' })).toBeVisible();
  await page.screenshot({ path: join(output, `owner-home-${width}.png`), fullPage: true });
  await intake.getByRole('link', { name: 'ดูทั้งหมด' }).click();
  await expect(page.getByRole('heading', { name: 'รายการรับมือถือและแท็บเล็ต' })).toBeVisible();
  const matching = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.pathname.endsWith('/owner-home/intake') && url.searchParams.get('category') === 'TABLET';
  });
  await page.getByLabel('ประเภทเครื่อง').selectOption('TABLET');
  const tablets = await (await matching).json();
  assert.ok(tablets.rows.length > 0 && tablets.rows.every(row => row.category === 'TABLET'));
  await expect(intake.getByText('iPad (Wi-Fi)', { exact: false }).first()).toBeVisible();
  const receipt = tablets.rows.find(row => row.model === 'iPad (Wi-Fi)');
  await intake.getByRole('link', { name: receipt.documentNumber, exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'ใบรับของ', exact: true })).toBeVisible();
  await expect(page.getByText(receipt.documentNumber, { exact: true }).first()).toBeVisible();
  await page.goto(new URL('/?zone=shop', origin).href);
  await expect(dashboard()).toBeVisible();
  await expect.poll(company).toBe('SHOP');
  await expect(page.getByRole('button', { name: /บริษัทที่แสดงข้อมูล:/ })).toHaveCount(0);
  await openMenu();
  await expect(tab('shop')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tablist', { name: 'หมวดงาน' })).toHaveCount(1);
  const finResponse = page.waitForResponse(r => r.url().includes('/reports/finance-portfolio'));
  await tab('fin').click();
  assert.equal(await readCompany(await finResponse), 'finance');
  await expect(portfolio()).toBeVisible();
  await expect.poll(company).toBe('FINANCE');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(portfolio()).toBeVisible();
  await expect.poll(company).toBe('FINANCE');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await expect(dashboard()).toBeVisible();
  await expect.poll(company).toBe('SHOP');
  await page.goForward({ waitUntil: 'domcontentloaded' });
  await expect(portfolio()).toBeVisible();
  await expect.poll(company).toBe('FINANCE');
  // Settings remembers the work company of each visit, including browser history.
  await page.goto(new URL('/settings/brands?zone=fin', origin).href);
  await expect(page.getByRole('heading', { name: 'จัดการแบรนด์สินค้า' })).toBeVisible();
  await expect.poll(company).toBe('FINANCE');
  await page.goto(new URL('/?zone=shop', origin).href);
  await expect(dashboard()).toBeVisible();
  await expect.poll(company).toBe('SHOP');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'จัดการแบรนด์สินค้า' })).toBeVisible();
  await expect.poll(company).toBe('FINANCE');
  if (mobile) await page.getByTestId('exit-settings-bottomnav').click();
  else await page.getByTestId('exit-settings').click();
  await expect(portfolio()).toBeVisible();
  await openMenu();
  await expect(tab('fin')).toHaveAttribute('aria-selected', 'true');
  await tab('shop').click();
  await expect(dashboard()).toBeVisible();
  await expect.poll(company).toBe('SHOP');
  await openMenu();
  await expect(tab('shop')).toHaveAttribute('aria-selected', 'true');
  await page.screenshot({ path: join(output, `work-company-${width}.png`) });
  if (mobile) await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'กล่องข้อความ', exact: true })).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow');
}
