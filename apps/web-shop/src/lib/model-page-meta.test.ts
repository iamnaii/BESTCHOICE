import { describe, expect, it } from 'vitest';
import { buildModelPageDescription, buildModelPageTitle } from './model-page-meta';
import { copy } from './copy';

// ถ้อยคำเจ้าของอนุมัติ 29 พ.ย. 2569 (ร่าง จ1 — artifact AgbMBrUtpYQJJ6R6z1Q6Lp)
const base = {
  model: 'iPhone 15',
  everNew: true,
  everUsed: true,
  count: 6,
  newFrom: 25900,
  usedFrom: 18900,
};

describe('buildModelPageTitle — ใช้สภาพที่รุ่นเคยมี ไม่ขึ้นกับสต๊อกวันนี้', () => {
  it.each([
    [{ everNew: true, everUsed: true }, 'iPhone 15 มือ 1 และมือสอง ผ่อนได้'],
    [{ everNew: false, everUsed: true }, 'iPhone 15 มือสอง ผ่อนได้'],
    [{ everNew: true, everUsed: false }, 'iPhone 15 มือ 1 ผ่อนได้'],
  ])('%o → %s', (flags, title) => {
    expect(buildModelPageTitle({ ...base, ...flags })).toBe(title);
  });

  it('ขายหมดวันนี้ title เท่าเดิม', () => {
    expect(buildModelPageTitle({ ...base, count: 0, newFrom: null, usedFrom: null })).toBe(
      'iPhone 15 มือ 1 และมือสอง ผ่อนได้',
    );
  });
});

describe('buildModelPageDescription', () => {
  it('ข้อความที่อนุมัติ', () => {
    expect(buildModelPageDescription(base)).toBe(
      'iPhone 15 พร้อมขาย 6 เครื่อง มือ 1 เริ่ม 25,900 บาท มือสองเริ่ม 18,900 บาท ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
    );
  });

  it('วันนี้ไม่มีมือ 1 = ตัดช่วงมือ 1', () => {
    expect(buildModelPageDescription({ ...base, count: 5, newFrom: null })).toBe(
      'iPhone 15 พร้อมขาย 5 เครื่อง มือสองเริ่ม 18,900 บาท ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
    );
  });

  it('ขายหมด', () => {
    expect(buildModelPageDescription({ ...base, count: 0, newFrom: null, usedFrom: null })).toBe(
      'iPhone 15 ผ่อนได้บัตรประชาชนใบเดียว ร้าน BESTCHOICE ลพบุรี',
    );
  });
});

describe('copy.modelPage', () => {
  it('บรรทัดสรุปที่อนุมัติ', () => {
    expect(copy.modelPage.summary(6, 25900, 18900)).toBe(
      'พร้อมขาย 6 เครื่อง · มือ 1 เริ่ม ฿25,900 · มือ 2 เริ่ม ฿18,900',
    );
  });

  it('บรรทัดสรุปตัดช่วงที่ไม่มี', () => {
    expect(copy.modelPage.summary(5, null, 18900)).toBe('พร้อมขาย 5 เครื่อง · มือ 2 เริ่ม ฿18,900');
  });

  it('กล่องขายหมดที่อนุมัติ', () => {
    expect(copy.modelPage.soldOut('iPhone 15')).toBe(
      'ตอนนี้ iPhone 15 หมด ทักไลน์ไว้ได้ เครื่องเข้าเมื่อไรเจ้าหน้าที่แจ้งให้',
    );
    expect(copy.modelPage.soldOutCta).toBe('ทักไลน์');
    expect(copy.modelPage.relatedTitle).toBe('รุ่นใกล้เคียงที่มีตอนนี้');
  });
});
