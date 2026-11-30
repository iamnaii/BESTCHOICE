import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

/**
 * เจ้าของสั่ง 28 พ.ย. 2569 "เปลี่ยนเป็นมือ 2 ทั้งร้าน" แล้ว 30 พ.ย. 2569 "ให้ใช้ มือ 2 ทั้งหมด":
 * ข้อความทุกจุดของหน้าร้าน รวมส่วนที่ Google อ่าน (ชื่อหน้า · คำอธิบายหน้า · ข้อมูลร้าน · llms.txt) ใช้ "มือ 2"
 * "มือสอง" เหลือได้ที่เดียวคือที่อยู่หน้า /iphone-มือสอง-ลพบุรี (Google เก็บหน้านี้ไว้แล้ว และลิงก์ถูกส่งในแชทแล้ว
 * — เปลี่ยนที่อยู่ต้องให้เจ้าของตัดสินพร้อมทางพาลิงก์เก่าไปหน้าใหม่)
 */
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APP = resolve(SRC, '..');

/** ไฟล์ข้อความนอก src ที่ลูกค้า / Google / AI อ่าน */
const PUBLIC_TEXT_FILES = [
  'index.html',
  'public/llms.txt',
  'public/site.webmanifest',
  'public/stock/index.html',
];

const URL_PATH = 'iphone-มือสอง-ลพบุรี';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) return [];
    return [full];
  });
}

/** ตัดคอมเมนต์ออกโดยคงจำนวนบรรทัดเดิม — คอมเมนต์ไม่ใช่ข้อความที่ลูกค้าเห็น */
function withoutComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ''))
    .replace(/(^|\s)\/\/.*$/gm, '$1');
}

function leftoversIn(name: string, text: string): string[] {
  return text
    .split('\n')
    .flatMap((line, i) =>
      line.split(URL_PATH).join('').includes('มือสอง')
        ? [`${name}:${i + 1} ${line.trim().slice(0, 90)}`]
        : [],
    );
}

it('ข้อความทุกจุดของหน้าร้านใช้ "มือ 2" — "มือสอง" เหลือเฉพาะที่อยู่หน้า /iphone-มือสอง-ลพบุรี', () => {
  const leftovers: string[] = [];
  for (const file of sourceFiles(SRC)) {
    // เทียบด้วย / ทุกระบบ — บน Windows relative() คืนค่าเป็น backslash
    const name = relative(SRC, file).split(sep).join('/');
    leftovers.push(...leftoversIn(name, withoutComments(readFileSync(file, 'utf8'))));
  }
  for (const name of PUBLIC_TEXT_FILES) {
    const html = readFileSync(join(APP, name), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    leftovers.push(...leftoversIn(name, html));
  }
  expect(leftovers).toEqual([]);
});
