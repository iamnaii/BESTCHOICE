// @vitest-environment node
// (ภายใต้ jsdom import.meta.url ไม่ใช่ file: URL — อ่านไฟล์นอก src ไม่ได้)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

interface HeaderRule {
  source: string;
  headers: Array<{ key: string; value: string }>;
}

describe('หน้า "สัญญาของฉัน" ไม่ขึ้น search / sitemap / prerender (CRM ก้อน 3)', () => {
  it('sitemap.xml · llms.txt ไม่มี /contract', () => {
    expect(read('../../public/sitemap.xml')).not.toMatch(/bestchoicephone\.com\/contract/);
    expect(read('../../public/llms.txt')).not.toMatch(/\/contract/);
  });

  it('prerender ไม่มี /contract', () => {
    expect(read('../../scripts/prerender.mjs')).not.toMatch(/['"]\/contract/);
  });

  it('Firebase ส่ง X-Robots-Tag noindex + Referrer-Policy ให้ /contract และทุกหน้าย่อย', () => {
    const firebase = JSON.parse(read('../../../../firebase.json')) as {
      hosting: Array<{ target: string; headers: HeaderRule[] }>;
    };
    const shop = firebase.hosting.find((h) => h.target === 'shop');
    for (const source of ['/contract', '/contract/**']) {
      const rule = shop?.headers.find((h) => h.source === source);
      expect(rule?.headers, source).toContainEqual({
        key: 'X-Robots-Tag',
        value: 'noindex, nofollow',
      });
      expect(rule?.headers, source).toContainEqual({
        key: 'Referrer-Policy',
        value: 'strict-origin',
      });
    }
  });

  it('robots.txt ไม่บล็อก /contract (ไม่งั้น Google อ่าน noindex ไม่ได้)', () => {
    expect(read('../../public/robots.txt')).not.toMatch(/Disallow:\s*\/contract/);
  });
});
