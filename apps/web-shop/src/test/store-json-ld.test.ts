// @vitest-environment node
// (ภายใต้ jsdom import.meta.url ไม่ใช่ file: URL — อ่านไฟล์นอก src/ ไม่ได้)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { shopInfo } from '@/lib/copy';
import { BASE_DESCRIPTION, BASE_TITLE } from '@/hooks/usePageMeta';

/**
 * JSON-LD ของร้านใน index.html เป็นข้อความตายตัว (อยู่ใน HTML ทุกหน้า ทั้งหน้า prerender และ spa-shell)
 * แต่ข้อเท็จจริงของร้านมีแหล่งเดียวคือ shopInfo ใน copy.ts — เทสต์นี้กันสองที่เดินแยกกัน
 * (Google / AI ไม่เชื่อว่าเป็นธุรกิจเดียวกันเมื่อ ชื่อ ที่อยู่ เบอร์ ไม่ตรงกัน)
 */
const indexHtml = readFileSync(fileURLToPath(new URL('../../index.html', import.meta.url)), 'utf8');
const store = JSON.parse(
  /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(indexHtml)![1],
) as Record<string, unknown>;

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const [, opens, closes] = /(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})/.exec(shopInfo.hours)!;

describe('JSON-LD ร้านใน index.html ตรงกับ shopInfo (copy.ts)', () => {
  it('ที่อยู่ เบอร์ และช่องทางติดต่อ', () => {
    const address = store.address as Record<string, string>;
    expect(shopInfo.address.startsWith(address.streetAddress)).toBe(true);
    expect(shopInfo.address).toContain(address.postalCode);
    expect(store.telephone).toBe(shopInfo.phoneHref.replace('tel:', ''));
    expect(store.sameAs).toEqual(
      expect.arrayContaining([shopInfo.lineUrl, shopInfo.facebookPageUrl]),
    );
  });

  // ผลตรวจ SEO 27 พ.ย. 2569 ข้อ 11
  // ร่างข้อความหน้าร้าน 28 พ.ย. หมวด 2 + 7 + 8 (เจ้าของอนุมัติ 30 พ.ย.)
  it('ชื่อร้าน ผู้ดำเนินการ เลขทะเบียน และพิกัด', () => {
    expect(store.name).toBe(shopInfo.name);
    expect(store.legalName).toBe(shopInfo.legalName);
    expect(store.taxID).toBe(shopInfo.registrationNumber);
    expect(store.geo).toEqual({ '@type': 'GeoCoordinates', ...shopInfo.geo });
    expect(store.sameAs).toEqual(expect.arrayContaining([shopInfo.tiktokUrl]));
  });

  it('หัวแท็บ คำอธิบาย และชื่อเว็บตอนแชร์ใน index.html ตรงกับค่าตั้งต้นของ usePageMeta', () => {
    const attr = (selector: string) =>
      new RegExp(`<meta ${selector} content="([^"]*)"`).exec(indexHtml)?.[1];
    expect(/<title>([^<]*)<\/title>/.exec(indexHtml)?.[1]).toBe(BASE_TITLE);
    expect(attr('property="og:title"')).toBe(BASE_TITLE);
    expect(attr('property="og:site_name"')).toBe(shopInfo.name);
    expect(/name="description"\s+content="([^"]*)"/.exec(indexHtml)?.[1]).toBe(BASE_DESCRIPTION);
  });

  it('มี @id ถาวรของร้าน', () => {
    expect(store['@id']).toBe('https://www.bestchoicephone.com/#store');
  });

  it('hasMap = ลิงก์ Google Maps ของร้าน (place_id เดียวกับปุ่มนำทาง)', () => {
    expect(store.hasMap).toBe(shopInfo.mapsUrl);
  });

  it('เวลาเปิด-ปิดทั้งสองรูปแบบ = เวลาใน shopInfo.hours (เปิดทุกวัน)', () => {
    expect(shopInfo.hours).toContain('ทุกวัน');
    expect(store.openingHours).toBe(`Mo-Su ${opens}-${closes}`);
    expect(store.openingHoursSpecification).toEqual([
      { '@type': 'OpeningHoursSpecification', dayOfWeek: WEEK, opens, closes },
    ]);
  });
});
