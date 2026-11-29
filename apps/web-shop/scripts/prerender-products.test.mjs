// node --test apps/web-shop/scripts/prerender-products.test.mjs
// (รันใน .github/workflows/shop-refresh.yml — vitest ของหน้าร้านไม่ได้รันใน CI)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canonicalMatches,
  createSpacer,
  listModelPageSlugs,
  unexpectedlyMissingProducts,
} from './prerender-products.mjs';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';

test('เก็บครบทุกเครื่อง ⇒ ไม่มีเครื่องขาด (ไม่ต้องตรวจรายการซ้ำ)', () => {
  assert.deepEqual(unexpectedlyMissingProducts([A, B], [B, A], undefined), []);
});

test('เครื่องที่ขายออกระหว่าง build ไม่นับ — หน้าเป็น "ไม่พบสินค้า" โดยถูกต้อง', () => {
  // A ถูกขายไประหว่างดึงรายการกับเก็บหน้า ⇒ รายการรอบสองไม่มี A แล้ว
  assert.deepEqual(unexpectedlyMissingProducts([A, B], [B], [B]), []);
});

test('เครื่องที่ยังขายอยู่แต่เก็บหน้าไม่ได้ ⇒ นับเป็นเครื่องขาด', () => {
  assert.deepEqual(unexpectedlyMissingProducts([A, B, C], [B], [A, B, C]), [A, C]);
});

test('ตรวจรายการรอบสองไม่ได้ (null) ⇒ ทุกเครื่องที่ขาดนับเป็นเครื่องขาด (fail closed)', () => {
  assert.deepEqual(unexpectedlyMissingProducts([A, B], [B], null), [A]);
});

test('เครื่องที่เพิ่งเข้ามาในรายการรอบสองไม่นับ — ไม่ได้อยู่ในชุดที่ตั้งใจเก็บ', () => {
  assert.deepEqual(unexpectedlyMissingProducts([A], [A], [A, C]), []);
});

// นาฬิกาปลอม — sleep ปลุกที่ (เวลาตอนเรียก + ms) ไม่รอจริง · จดเวลาปลุกไว้ใน wakes
// (หลายตัวหลับพร้อมกันไม่บวกเวลาซ้อน — เดินนาฬิกาไปแค่เวลาปลุกที่ไกลสุด)
function fakeClock() {
  let t = 0;
  const wakes = [];
  return {
    wakes,
    now: () => t,
    sleep: async (ms) => {
      const wakeAt = t + ms;
      wakes.push(wakeAt);
      await Promise.resolve();
      t = Math.max(t, wakeAt);
    },
    advance: (ms) => {
      t += ms;
    },
  };
}

test('createSpacer: คำขอที่มาพร้อมกันถูกเว้นระยะห่างกันอย่างน้อย intervalMs', async () => {
  const clock = fakeClock();
  const acquire = createSpacer(1250, clock);
  await Promise.all([0, 1, 2, 3].map(() => acquire()));
  // ตัวแรกได้คิวทันที (ไม่หลับ) · อีกสามตัวหลับจนถึงคิวของตัวเอง
  assert.deepEqual(clock.wakes, [1250, 2500, 3750]);
});

test('createSpacer: ว่างนานแล้วไม่ต้องรอ — ไม่สะสมเครดิตให้ยิงรวดเดียว', async () => {
  const clock = fakeClock();
  const acquire = createSpacer(1250, clock);
  await acquire();
  clock.advance(60_000);
  const before = clock.now();
  await acquire();
  assert.equal(clock.now(), before, 'ไม่ควรรอเมื่อห่างจากคิวก่อนเกิน intervalMs แล้ว');
  // คิวถัดไปทันทีต้องรอเต็มช่วง (ไม่ได้เครดิตจากช่วงที่ว่าง)
  await acquire();
  assert.equal(clock.now(), before + 1250);
});

test('createSpacer: หน้าต่าง 60 วินาทีใด ๆ มีคำขอไม่เกิน 49 ครั้ง (เพดาน API 60/นาที)', async () => {
  const clock = fakeClock();
  const acquire = createSpacer(1250, clock);
  const sent = [];
  for (let i = 0; i < 200; i += 1) {
    await acquire();
    sent.push(clock.now());
  }
  for (const start of sent) {
    const inWindow = sent.filter((s) => s >= start && s < start + 60_000).length;
    assert.ok(inWindow <= 49, `หน้าต่างเริ่ม ${start} มี ${inWindow} คำขอ`);
  }
});

test('canonicalMatches: หน้าทั่วไปและหน้ารุ่นต้องชี้ตัวเอง', () => {
  assert.equal(canonicalMatches('/about', 'https://www.bestchoicephone.com/about', 'page'), true);
  const thai = '/ผ่อนไอโฟนลพบุรี';
  assert.equal(
    canonicalMatches(thai, `https://www.bestchoicephone.com${encodeURI(thai)}`, 'page'),
    true,
  );
  assert.equal(
    canonicalMatches(
      '/products/iphone-15',
      'https://www.bestchoicephone.com/products/iphone-15',
      'model',
    ),
    true,
  );
  assert.equal(
    canonicalMatches(
      '/products/iphone-15',
      'https://www.bestchoicephone.com/products/iphone-15-pro',
      'model',
    ),
    false,
  );
});

test('canonicalMatches: หน้าเครื่องชี้ตัวเอง (API รุ่นเก่า) หรือชี้หน้ารุ่นได้ — นอกนั้นไม่ได้', () => {
  const route = `/products/${A}`;
  assert.equal(canonicalMatches(route, `https://www.bestchoicephone.com${route}`, 'unit'), true);
  assert.equal(
    canonicalMatches(route, 'https://www.bestchoicephone.com/products/iphone-15', 'unit'),
    true,
  );
  assert.equal(
    canonicalMatches(route, `https://www.bestchoicephone.com/products/${B}`, 'unit'),
    false,
  );
  assert.equal(canonicalMatches(route, 'https://www.bestchoicephone.com/products', 'unit'), false);
  assert.equal(canonicalMatches(route, 'https://evil.example/products/iphone-15', 'unit'), false);
});

test('listModelPageSlugs: แกะ { success, data } · กรองรูปแบบ · ไม่ซ้ำ · ไม่รับ UUID', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: [
            { slug: 'iphone-15' },
            { slug: 'iphone-15' },
            { slug: 'iPhone 15' },
            { slug: A },
            { slug: '../x' },
            { slug: 'iphone-16-pro' },
            {},
          ],
        }),
        { status: 200 },
      ),
  );
  assert.deepEqual(await listModelPageSlugs('https://api.example'), ['iphone-15', 'iphone-16-pro']);
});

test('listModelPageSlugs: API ตอบไม่ได้ = throw', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 404 }));
  await assert.rejects(listModelPageSlugs('https://api.example'), /model-pages.*404/);
});
