import assert from 'node:assert/strict';
import { join } from 'node:path';
import { expect } from '@playwright/test';

async function checkSalePeriod(page, devices) {
  const picker = page.getByRole('combobox', { name: 'เดือนของยอดขาย' });
  const history = devices.salesAnalytics.monthly.find(month => month.key !== devices.salesAnalytics.month);
  assert.ok(history, 'There must be a completed month available to inspect');
  await picker.selectOption(history.key);
  const source = page.getByRole('button', { name: /ดูที่มาของยอด/ });
  await source.click();
  const total = page.getByRole('dialog').getByText('รวม', { exact: true }).locator('..');
  await expect(total).toContainText(`${history.count.toLocaleString()} เครื่อง`);
  await page.keyboard.press('Escape');
  const currentBar = page.getByRole('button', {
    name: new RegExp(new Date(devices.salesAnalytics.asOf).toLocaleDateString('th-TH', {
      month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok',
    }) + ' รับเข้า'),
  });
  await currentBar.click();
  await expect(picker).toHaveValue(devices.salesAnalytics.month);
}

async function checkAgeDetails(page, devices, width) {
  const bucket = devices.stockAging.find(bucket => bucket.min === 91);
  assert.ok(bucket.items.length, 'The stock fixture must include an aged device');
  assert.equal(bucket.items.reduce((total, item) => total + item.quantity, 0), bucket.count);
  const trigger = page.getByRole('button', { name: /^ดูสินค้าอายุ เกิน 90 วัน/ });
  const product = bucket.items[0];
  if (width >= 1000) {
    await trigger.hover();
    await expect(page.getByText(product.name, { exact: true })).toBeVisible();
    await trigger.focus();
    await page.keyboard.press('Enter');
  } else {
    // Local-check shares a desktop Chromium context. Enable touch for the actual tap.
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await trigger.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const box = await trigger.boundingBox();
      assert.ok(box);
      const location = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [location] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await cdp.detach();
    }
  }
  const dialog = page.getByRole('dialog', { name: /สินค้าอายุ เกิน 90 วัน/ });
  const item = dialog.getByRole('listitem').filter({ hasText: product.name });
  await expect(item).toContainText(`${product.quantity.toLocaleString()} เครื่อง`);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}

async function checkOrderPlanner(page, origin) {
  const endpoint = new URL('/api/admin/reorder-points/low-stock', origin);
  endpoint.searchParams.set('inventoryScope', 'devices');
  const response = await page.request.get(endpoint.href);
  assert.equal(response.status(), 200);
  const { data } = await response.json();
  const branchA = data.find(row => row.incoming?.some(po => po.poNumber === 'TEST-STOCK-PO-A'));
  const branchB = data.find(row => row.branch.name === '[ทดสอบระบบ] สาขาอุปกรณ์' && row.model === 'iPhone 16');
  assert.ok(branchA && branchB);
  assert.notEqual(branchA.branch.id, branchB.branch.id);
  assert.equal(branchA.model, branchB.model);
  const region = page.getByRole('region', { name: 'รุ่นถึงจุดสั่งซื้อ' });
  const row = region.getByRole('listitem').filter({ hasText: branchA.branch.name }).filter({ hasText: branchA.model });
  await row.getByRole('button', { name: /ค้างรับ.*6/ }).click();
  const inbound = page.getByRole('dialog', { name: 'ใบสั่งซื้อค้างรับ' });
  await expect(inbound).toContainText('TEST-STOCK-PO-A');
  await expect(inbound).toContainText('TEST-STOCK-PO-B');
  await expect(inbound).toContainText('TEST-STOCK-PO-C');
  await page.keyboard.press('Escape');

  endpoint.searchParams.set('branchId', branchA.branch.id);
  const warehouse = await page.request.get(endpoint.href);
  assert.equal(warehouse.status(), 200);
  const warehouseRule = (await warehouse.json()).data.find(rule => rule.reorderPointId === branchA.reorderPointId);
  assert.deepEqual(warehouseRule.incoming, branchA.incoming, 'Filtering to the physical warehouse keeps every authorized order still going there');

  endpoint.searchParams.set('branchId', branchB.branch.id);
  const scoped = await page.request.get(endpoint.href);
  assert.equal(scoped.status(), 200);
  const scopedRows = (await scoped.json()).data;
  assert.ok(scopedRows.length);
  assert.ok(scopedRows.every(item => item.branch.id === branchB.branch.id));
  assert.deepEqual(scopedRows.find(item => item.reorderPointId === branchB.reorderPointId).incoming, []);
  endpoint.searchParams.set('inventoryScope', 'accessories');
  const accessories = await page.request.get(endpoint.href);
  assert.equal(accessories.status(), 200);
  const scopedAccessories = (await accessories.json()).data;
  assert.ok(scopedAccessories.length);
  assert.ok(scopedAccessories.every(item => item.branch.id === branchB.branch.id && item.category === 'ACCESSORY'));

  const rowB = region.getByRole('listitem').filter({ hasText: branchB.branch.name }).filter({ hasText: branchB.model });
  await region.getByText('กำหนดวันที่ต้องพร้อมขาย', { exact: true }).click();
  const expectedDate = new Date(branchA.incoming[0].expectedDate);
  const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' });
  const needBy = new Date(Math.max(Date.now(), expectedDate.getTime()) + 10 * 86_400_000);
  await region.getByLabel('วันที่ต้องการสินค้า').fill(dateFormatter.format(needBy));
  await region.getByRole('spinbutton', { name: /ตรวจรับ/ }).fill('1');
  const overdue = dateFormatter.format(expectedDate) < dateFormatter.format(new Date());
  await expect(row).toContainText(overdue ? 'ติดตามวันเข้า / วันพร้อมขาย' : 'ติดตามการส่ง');
  assert.ok(branchB.currentStock + branchB.orderedToWarehouse.reduce((sum, po) => sum + po.remaining, 0) <= branchB.minQuantity);
  await expect(rowB).toContainText('ของที่สั่งยังไม่พอ');
  await expect(rowB).toContainText('สั่งเข้าคลังกลาง 1 หน่วย');
  await region.getByRole('button', { name: /^ติดตามของ/ }).click();
  await expect(row).toBeVisible();
  await expect(rowB).toHaveCount(0);
  if (dateFormatter.format(expectedDate) > dateFormatter.format(new Date())) {
    await region.getByLabel('วันที่ต้องการสินค้า').fill(dateFormatter.format(new Date()));
    await expect(row).toHaveCount(0);
    await region.getByRole('button', { name: /^พิจารณาสั่ง/ }).click();
    await expect(row).toContainText('ของอาจมาไม่ทัน');
    await expect(rowB).toBeVisible();
  }
  await region.getByRole('button', { name: /^ถึงขั้นต่ำ/ }).click();
  const branchPicker = page.getByRole('combobox', { name: 'สาขา', exact: true });
  await branchPicker.selectOption(branchB.branch.id);
  await expect(page).toHaveURL(new RegExp('branchId=' + branchB.branch.id));
  await expect(rowB.getByRole('button', { name: /ค้างรับ.*0/ })).toBeVisible();
  await expect(row).toHaveCount(0);
  await region.getByRole('button', { name: 'ตั้งจุดสั่งซื้อ' }).click();
  await expect(page).toHaveURL(/stock\/alerts/);
  await expect(page).toHaveURL(new RegExp('branchId=' + branchB.branch.id));
  await page.getByRole('button', { name: 'แก้ไข', exact: true }).click();
  const ruleEditor = page.getByRole('dialog');
  await ruleEditor.getByText('ช่วยคำนวณจำนวนขั้นต่ำ', { exact: true }).click();
  await ruleEditor.getByLabel('จำนวนที่ขาย / จ่าย').fill('15');
  await ruleEditor.getByLabel('จำนวนวันที่นับยอด').fill('10');
  await ruleEditor.getByLabel('จำนวนวันตั้งแต่สั่งจนพร้อมขาย').fill('3');
  await ruleEditor.getByLabel('จำนวนเผื่อ').fill('1');
  await ruleEditor.getByRole('button', { name: 'ใช้ขั้นต่ำ 6' }).click();
  await expect(ruleEditor.getByLabel('จำนวนขั้นต่ำ (แจ้งเตือนเมื่อเหลือเท่านี้)')).toHaveValue('6');
  await ruleEditor.getByRole('button', { name: 'ยกเลิก' }).click();
  await page.goBack();

  const transferResponse = page.waitForResponse(res => new URL(res.url()).pathname.endsWith('/branch-receiving/pending-deliveries'));
  await page.getByRole('button', { name: /รอตรวจรับของโอน/ }).click();
  const received = await transferResponse;
  assert.equal(received.status(), 200);
  assert.equal(new URL(received.url()).searchParams.get('branchId'), branchB.branch.id);
  assert.equal(new URL(received.url()).searchParams.get('inventoryScope'), 'devices');
  await expect(page.getByText('TEST-STOCK-TRANSFER', { exact: true })).toBeVisible();
  await page.goBack();
  await branchPicker.selectOption('');
  await expect(row).toBeVisible();

  await row.getByRole('button', { name: 'เพิ่มลงร่าง' }).click();
  const draft = page.getByRole('dialog', { name: 'ใบสั่งซื้อร่าง' });
  const quantity = draft.getByRole('spinbutton', { name: /จำนวนสั่ง/ });
  await expect(quantity).toHaveValue(String(branchA.reorderQuantity));
  await quantity.fill('7');
  await quantity.press('Tab');
  const branch = draft.getByLabel('สาขาของใบสั่งซื้อ');
  await branch.selectOption(branchB.branch.id);
  await expect(draft.getByText('ร่างยังว่าง')).toBeVisible();
  await branch.selectOption(branchA.branch.id);
  await expect(quantity).toHaveValue('7');
  await draft.getByRole('button', { name: /เพิ่มสินค้าเอง \/ เปิดใบสั่งซื้อ/ }).click();
  const wizard = page.getByRole('dialog', { name: 'ซื้อสินค้า', exact: true });
  await expect(wizard.getByText(branchA.model, { exact: true })).toBeVisible();
  await expect(wizard.getByText('ไม่พบรุ่นในแคตตาล็อก', { exact: false })).toHaveCount(0);
  await expect(wizard.getByText(/รวม 1 รายการ · 7 ชิ้น/)).toBeVisible();
  await expect(page).toHaveURL(new RegExp('stockDraftBranch=' + branchA.branch.id));
  await page.goBack();
  await region.getByRole('button', { name: /ใบสั่งซื้อร่าง/ }).click();
  await branch.selectOption(branchA.branch.id);
  await expect(quantity).toHaveValue('7');
  await draft.getByRole('button', { name: 'นำออก' }).click();
  await expect(draft.getByText('ร่างยังว่าง')).toBeVisible();
  await page.keyboard.press('Escape');
}

/** Real same-checkout read endpoints, synthetic disposable database only. */
export async function checkStockOverview(page, origin, output, width) {
  const originalViewport = page.viewportSize();
  width = width === 390 ? 375 : width;
  await page.setViewportSize({ ...originalViewport, width });
  const stockWrites = [];
  const observe = (request) => {
    if (
      /\/api\/(?:admin\/)?(?:products|reorder-points|branch-receiving|purchase-orders|imported-sales|sales)(?:[/?]|$)/.test(request.url()) &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())
    )
      stockWrites.push(request.url());
  };
  page.on('request', observe);
  const dashboard = (scope) =>
    page.waitForResponse(
      (r) =>
        r.url().includes('/products/stock/dashboard?') &&
        new URL(r.url()).searchParams.get('inventoryScope') === scope,
    );
  const history=await page.request.get(new URL('/api/admin/imported-sales/summary',origin).href);
  assert.equal(history.status(),200,'Imported-history link needs a real preview read endpoint');
  assert.ok((await history.json()).totals.count>=3);
  const first = dashboard('devices');
  await page.goto(new URL('/stock?zone=shop', origin).href, { waitUntil: 'domcontentloaded' });
  const response = await first;
  assert.equal(response.status(), 200);
  const devices = await response.json();
  assert.ok(
    devices.salesAnalytics.current.importedCount >= 2,
    'Synthetic imported same-IMEI occurrences must both count',
  );
  await expect(page.getByRole('radio', { name: 'เครื่อง', exact: true })).toBeChecked();
  await expect(page.getByText('เครื่องพร้อมขาย', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'รวม Tooltify · ดูที่มาของยอด' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText('ประวัติ Tooltify', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await checkSalePeriod(page, devices);
  await checkAgeDetails(page, devices, width);
  await checkOrderPlanner(page, origin);
  const next = dashboard('accessories');
  await page.getByRole('radio', { name: 'เครื่อง', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'อุปกรณ์เสริม', exact: true })).toBeFocused();
  await page.keyboard.press('Space');
  const accessories = await (await next).json();
  assert.ok(accessories.salesAnalytics.current.giftCount >= 1);
  await expect(page.getByText('อุปกรณ์เสริมพร้อมจ่าย', { exact: true })).toBeVisible();
  const last = dashboard('all');
  await page.getByRole('radio', { name: 'ทั้งหมด', exact: true }).click();
  const all = await (await last).json();
  assert.equal(
    all.stockTurnover.currentStock,
    devices.stockTurnover.currentStock + accessories.stockTurnover.currentStock,
  );
  await expect(page.getByRole('radio', { name: 'ทั้งหมด', exact: true })).toBeChecked();
  await expect(page.getByRole('article').getByText('พร้อมขาย', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('radio', { name: 'อุปกรณ์เสริม', exact: true })).toBeChecked();
  await page.goForward();
  await expect(page.getByRole('radio', { name: 'ทั้งหมด', exact: true })).toBeChecked();
  const reload = dashboard('all');
  await page.reload();
  await reload;
  await expect(page.getByRole('radio', { name: 'ทั้งหมด', exact: true })).toBeChecked();

  const size = await page.evaluate(() => ({
    viewport: innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  assert.ok(size.content <= size.viewport + 1, 'Stock overview must not overflow');
  await page.screenshot({ path: join(output, `stock-overview-${width}.png`), fullPage: true });
  for (const [label, expected, status, aging] of [
    [/รอตรวจรับ \/ ตรวจสอบราคา/, all.actionRequired.qcPending, 'QC_PENDING', null],
    [/ค้างสต๊อกเกิน 90 วัน/, all.actionRequired.agingOver90, 'IN_STOCK', 'over90'],
  ]) {
    const listResponse = page.waitForResponse(
      (r) =>
        r.url().includes('/products?') && new URL(r.url()).searchParams.get('status') === status,
    );
    await page.getByRole('button', { name: label }).click();
    const list = await (await listResponse).json();
    assert.equal(list.totalUnits, expected);
    await expect(page).toHaveURL(aging ? /aging=over90/ : /view=all/);
    await page.goBack();
    await expect(page.getByRole('radio', { name: 'ทั้งหมด', exact: true })).toBeChecked();
  }
  const failedWarranty = [];
  await page.route('**/products/warranty/expiring?**', (route) => {
    failedWarranty.push(route.request().url());
    return route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Synthetic subsection outage' }),
    });
  });
  await page.reload();
  await expect(page.getByText('โหลดข้อมูลประกันไม่สำเร็จ หรือไม่มีสิทธิ์ดู')).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByRole('article').getByText('พร้อมขาย', { exact: true })).toBeVisible();
  await page.unroute('**/products/warranty/expiring?**');
  await page.getByRole('button', { name: 'ลองใหม่เฉพาะข้อมูลประกัน' }).click();
  await expect(page.getByText('โหลดข้อมูลประกันไม่สำเร็จ หรือไม่มีสิทธิ์ดู')).toHaveCount(0);
  await page.locator('#main').getByRole('button', { name: 'รายการสินค้า', exact: true }).click();
  await expect(page).toHaveURL(/inventoryScope=all/);
  await expect(page).toHaveURL(/view=ready/);
  await expect(page.getByRole('radio', { name: 'ทั้งหมด', exact: true })).toBeChecked();
  assert.deepEqual(stockWrites, [], 'Dashboard browsing and local drafts must not write stock, orders or sales history');
  page.off('request', observe);
  await page.setViewportSize(originalViewport);
  return failedWarranty;
}
