/**
 * หน้ารายละเอียดสินค้าที่ขายอยู่ — snapshot ต่อเครื่อง + sitemap.xml (เจ้าของ 2026-11-27 ส่วน B6)
 *
 * ทำไม: /products/:id ไม่เคย prerender ⇒ HTML แรกเป็น shell เปล่า (title/meta ของหน้าแรก)
 * ลิงก์ที่แชร์ในไลน์/เฟซบุ๊ก และ crawler ที่ไม่รัน JS จึงเห็นชื่อร้านแทนชื่อรุ่น
 *
 * กติกา:
 * - รายการเครื่องมาจาก GET /api/shop/products (ชุดเดียวกับการ์ดหน้ารวม) ณ ตอน deploy —
 *   เครื่องที่ขายออกหลัง deploy ยังมีไฟล์ค้างจนรอบถัดไป แต่แอปเรนเดอร์ใหม่จาก API สดทุกครั้ง
 *   (main.tsx ใช้ createRoot ไม่ใช่ hydrate) จึงเห็นสถานะจริงเสมอ
 * - หน้าสินค้าเป็น best effort: ดึงรายการ/เก็บหน้าไม่สำเร็จ = เตือนแล้วข้าม ห้ามทำ deploy แดง
 *   (หน้า marketing 14 หน้ายังมีด่านเดิมครบ) — **ยกเว้นโหมดเข้ม** PRERENDER_STRICT=1 ของรอบ build
 *   ตั้งเวลา (.github/workflows/shop-refresh.yml) ซึ่งล้มเมื่อข้อมูลไม่ครบ (ดู unexpectedlyMissingProducts)
 * - sitemap.xml ใน dist = ไฟล์ public เดิม + URL ของเครื่องที่ snapshot สำเร็จเท่านั้น
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** เพดานกันรายการบวมจน deploy ช้า — วันนี้มีราว 30–40 เครื่อง */
export const MAX_PRODUCT_ROUTES = 300;
const PAGE_LIMIT = 100;
const ORIGIN = 'https://www.bestchoicephone.com';
/** slug หน้ารุ่น — กติกาเดียวกับ API (model-page.util.ts) และเว็บ (src/types/model-page.ts) */
const MODEL_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** เพดานรายชื่อหน้ารุ่น — วันนี้ 19 รุ่น */
export const MAX_MODEL_ROUTES = 200;

/** หน้ารุ่นทุกหน้า (ผลตรวจ SEO ข้อ 9) — รุ่นที่เคยขึ้นเว็บ รวมรุ่นที่ขายหมด · เรียงรุ่นใหม่ก่อน */
export async function listModelPageSlugs(apiBase) {
  const res = await fetch(`${apiBase}/api/shop/model-pages`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`GET /api/shop/model-pages → ${res.status}`);
  const body = await res.json();
  // API ห่อด้วย { success, data } — เผื่อรุ่นที่ไม่ห่อด้วย
  const payload = body && typeof body === 'object' && 'success' in body ? body.data : body;
  const rows = Array.isArray(payload) ? payload : [];
  const slugs = [];
  for (const row of rows) {
    const slug = row?.slug;
    if (
      typeof slug === 'string' &&
      slug.length <= 60 &&
      MODEL_SLUG.test(slug) &&
      !UUID.test(slug)
    ) {
      if (!slugs.includes(slug)) slugs.push(slug);
    }
  }
  return slugs.slice(0, MAX_MODEL_ROUTES);
}

/**
 * canonical ที่ยอมรับของ snapshot — หน้าทั่วไป/หน้ารุ่นต้องชี้ตัวเอง · หน้าเครื่อง (`unit`) ชี้ตัวเอง
 * (API รุ่นเก่าที่ยังไม่ส่ง modelSlug) หรือชี้หน้ารุ่นได้ (ข้อ 9)
 * canonical จาก usePageMeta percent-encode อักษรไทยแล้ว — เทียบกับ route ที่ encode ให้ตรงกัน
 */
export function canonicalMatches(route, canonical, kind) {
  if (canonical === `${ORIGIN}${encodeURI(route)}`) return true;
  if (kind !== 'unit') return false;
  const m = /^https:\/\/www\.bestchoicephone\.com\/products\/([^/?#]+)$/.exec(canonical);
  return !!m && MODEL_SLUG.test(m[1]) && !UUID.test(m[1]);
}

/** id ของการ์ดหน้ารวม (ตัวเดียวกับลิงก์ `/products/:id` บนการ์ด) เรียงเข้าใหม่ก่อน */
export async function listInStockProductIds(apiBase) {
  const ids = [];
  for (let page = 1; ids.length < MAX_PRODUCT_ROUTES; page += 1) {
    const res = await fetch(
      `${apiBase}/api/shop/products?sort=newest&limit=${PAGE_LIMIT}&page=${page}`,
      { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000) },
    );
    if (!res.ok) throw new Error(`GET /api/shop/products page ${page} → ${res.status}`);
    const body = await res.json();
    // API ห่อด้วย { success, data } — เผื่อรุ่นที่ไม่ห่อด้วย
    const payload = body && typeof body === 'object' && 'success' in body ? body.data : body;
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    for (const row of rows) {
      if (typeof row?.id === 'string' && UUID.test(row.id) && !ids.includes(row.id)) {
        ids.push(row.id);
      }
    }
    const total = Number(payload?.total ?? 0);
    if (rows.length === 0 || page * PAGE_LIMIT >= total) break;
  }
  return ids.slice(0, MAX_PRODUCT_ROUTES);
}

/**
 * โหมดเข้ม (PRERENDER_STRICT=1 — รอบ build ตั้งเวลาใน .github/workflows/shop-refresh.yml):
 * เครื่องที่ตั้งใจเก็บ (listedIds) แต่ไม่มีหน้า (capturedIds) และ**ยังขายอยู่** ในรายการรอบสอง (stillListedIds)
 * - เครื่องที่ขายออกระหว่าง build หายจากรายการรอบสอง ⇒ ไม่นับ (หน้าเป็น "ไม่พบสินค้า" โดยถูกต้อง
 *   ถ้านับ รอบ 15:00 น. จะล้มบ่อยเพราะมีคนซื้อระหว่างที่ build)
 * - stillListedIds = null (ดึงรายการรอบสองไม่ได้) ⇒ ทุกเครื่องที่ขาดนับหมด (fail closed)
 * - เก็บครบ ⇒ ไม่ต้องดึงรายการรอบสอง ส่ง undefined ได้
 */
export function unexpectedlyMissingProducts(listedIds, capturedIds, stillListedIds) {
  const captured = new Set(capturedIds);
  const still = stillListedIds ? new Set(stillListedIds) : null;
  return listedIds.filter((id) => !captured.has(id) && (still === null || still.has(id)));
}

/**
 * ตัวเว้นระยะคำขอ: acquire() คืนเมื่อถึงคิว — คิวห่างกันอย่างน้อย intervalMs เสมอ (ไม่ใช่โควตาต่อนาที)
 *
 * ทำไมต้องเว้นระยะ ไม่ใช่นับโควตา: โควตา N ต่อนาทีปล่อยให้ยิงรวดเดียว N คำขอแล้วคำขอถัดไปรอเกือบเต็มนาที —
 * นานกว่า timeout ของ page.goto (45 วิ) หน้านั้นก็พังอยู่ดี. เว้นระยะ = รอทีละช่วงสั้น ๆ ตามคิว
 * และหน้าต่าง W ใด ๆ มีคำขอไม่เกิน floor(W / intervalMs) + 1 ไม่ว่าเซิร์ฟเวอร์นับแบบหน้าต่างเลื่อนหรือหน้าต่างตายตัว
 * ว่างนานแล้วไม่สะสมเครดิต (คิวถัดไปนับจาก max(ตอนนี้, คิวก่อน + intervalMs))
 */
export function createSpacer(
  intervalMs,
  { now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {},
) {
  let nextSlot = 0;
  return async function acquire() {
    const t = now();
    const slot = Math.max(t, nextSlot);
    nextSlot = slot + intervalMs;
    if (slot > t) await sleep(slot - t);
  };
}

/** รูปสินค้าบนโดเมนจริง — ตอบด้วย PNG 1×1 ให้ <img> ขึ้นสถานะโหลดแล้ว โดย src ใน HTML ยังเป็น URL จริง */
export function isProductPhotoRequest(url, apiBase) {
  return (
    url.origin === new URL(apiBase).origin &&
    /^\/api\/shop\/products\/[^/]+\/photos\//.test(url.pathname)
  );
}
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

/**
 * แทรก <url> ของหน้าสินค้าก่อน </urlset> — static 14 หน้าคงเดิมทุกตัวอักษร
 * ตั้งแต่ข้อ 9 ผู้เรียกส่ง slug ของหน้ารุ่น (หน้าเครื่องไม่เข้า sitemap แล้ว — canonical ชี้หน้ารุ่น)
 */
export function sitemapWithProducts(staticXml, ids, isoDate) {
  if (ids.length === 0) return staticXml;
  const eol = staticXml.includes('\r\n') ? '\r\n' : '\n';
  const entries = ids
    .map((id) =>
      [
        '  <url>',
        `    <loc>https://www.bestchoicephone.com/products/${id}</loc>`,
        `    <lastmod>${isoDate}</lastmod>`,
        '    <changefreq>daily</changefreq>',
        '    <priority>0.7</priority>',
        '  </url>',
      ].join(eol),
    )
    .join(eol);
  const close = staticXml.lastIndexOf('</urlset>');
  if (close < 0) throw new Error('sitemap.xml ไม่มี </urlset>');
  return `${staticXml.slice(0, close)}${entries}${eol}${staticXml.slice(close)}`;
}
