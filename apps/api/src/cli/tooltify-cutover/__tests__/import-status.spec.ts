import { importedProductStatus, importedStatusMatches } from '../import-status';

describe('importedProductStatus', () => {
  it.each([
    // คำตัดสิน "พักไว้" ของมือถือ/แท็บเล็ต → รอถ่ายรูป (QC_PENDING เลิกใช้แล้ว — ไม่มีคิว ไม่มีทางออก)
    ['PHONE_NEW', 'QC_PENDING', 'PHOTO_PENDING'],
    ['PHONE_USED', 'QC_PENDING', 'PHOTO_PENDING'],
    ['TABLET', 'QC_PENDING', 'PHOTO_PENDING'],
    // มือสองขึ้นขายได้หลังรูปครบ 6 มุมเท่านั้น (คำตัดสินเจ้าของ 2026-12-03)
    ['PHONE_USED', 'IN_STOCK', 'PHOTO_PENDING'],
    // เครื่องใหม่/แท็บเล็ตพร้อมขายเหมือนเดิม
    ['PHONE_NEW', 'IN_STOCK', 'IN_STOCK'],
    ['TABLET', 'IN_STOCK', 'IN_STOCK'],
    // อุปกรณ์เสริมไม่มีขั้นถ่ายรูป — คงคำตัดสินเดิม
    ['ACCESSORY', 'IN_STOCK', 'IN_STOCK'],
    ['ACCESSORY', 'QC_PENDING', 'QC_PENDING'],
  ] as const)('%s + %s → %s', (category, desired, expected) => {
    expect(importedProductStatus(category, desired)).toBe(expected);
  });
});

describe('importedStatusMatches', () => {
  it('accepts the status the current importer writes', () => {
    expect(importedStatusMatches('PHOTO_PENDING', 'PHONE_USED', 'IN_STOCK')).toBe(true);
    expect(importedStatusMatches('PHOTO_PENDING', 'TABLET', 'QC_PENDING')).toBe(true);
  });

  it('accepts the status an earlier batch wrote (= the decision itself)', () => {
    expect(importedStatusMatches('IN_STOCK', 'PHONE_USED', 'IN_STOCK')).toBe(true);
    expect(importedStatusMatches('QC_PENDING', 'TABLET', 'QC_PENDING')).toBe(true);
  });

  it('rejects any other status and a missing decision', () => {
    expect(importedStatusMatches('SOLD_CASH', 'PHONE_USED', 'IN_STOCK')).toBe(false);
    expect(importedStatusMatches('PHOTO_PENDING', 'PHONE_NEW', 'IN_STOCK')).toBe(false);
    expect(importedStatusMatches('PHOTO_PENDING', 'ACCESSORY', 'QC_PENDING')).toBe(false);
    expect(importedStatusMatches('IN_STOCK', 'PHONE_USED', null)).toBe(false);
  });
});
