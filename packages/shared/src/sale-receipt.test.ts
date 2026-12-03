import { describe, expect, it } from 'vitest';
import {
  alignWarrantyTermsDays,
  DEFAULT_RECEIPT_WARRANTY_TERMS,
  formatDefaultWarrantyTerms,
  resolveListingWarrantyTerms,
  splitWarrantyTerms,
} from './sale-receipt';

describe('shop warranty terms', () => {
  it('uses approved listing terms only for a covered device and preserves per-device terms', () => {
    expect(resolveListingWarrantyTerms(null, 30)).toBe(formatDefaultWarrantyTerms(DEFAULT_RECEIPT_WARRANTY_TERMS, 30));
    expect(resolveListingWarrantyTerms('  ', 60)).toContain('รับประกัน 60 วัน');
    expect(resolveListingWarrantyTerms(null, 0)).toBeUndefined();
    expect(resolveListingWarrantyTerms(null, null)).toBeUndefined();
    expect(resolveListingWarrantyTerms('ประกันศูนย์', 0)).toBe('ประกันศูนย์');
    expect(resolveListingWarrantyTerms(null, 60, 'เงื่อนไขมาตรฐานที่ร้านตั้งเอง')).toBe('เงื่อนไขมาตรฐานที่ร้านตั้งเอง');
  });
  it('renders six approved clauses with the selected duration and separate seven-day cover', () => {
    const terms = formatDefaultWarrantyTerms(DEFAULT_RECEIPT_WARRANTY_TERMS, 60);
    expect(terms.split('\n')).toHaveLength(6);
    expect(terms).toContain('1. ระยะเวลารับประกัน 60 วัน นับแต่วันที่ซื้อ');
    expect(terms).toContain('Face ID/Touch ID');
    expect(terms).toContain('รับประกัน 7 วัน เฉพาะความบกพร่องจากโรงงาน');
    expect(terms).toContain('เปลี่ยนเครื่องให้ภายใน 7 วันแรก');
    expect(terms).toContain('การรูท/เจลเบรก');
    expect(terms).toContain('6. ระยะเวลาซ่อม 3–7 วันทำการ');
    expect(formatDefaultWarrantyTerms(DEFAULT_RECEIPT_WARRANTY_TERMS, 30)).toContain(
      'รับประกัน 30 วัน',
    );
  });

  it('preserves custom terms and never inserts an invalid duration', () => {
    expect(formatDefaultWarrantyTerms('ประกันศูนย์ตามเอกสารแนบ', 60)).toBe(
      'ประกันศูนย์ตามเอกสารแนบ',
    );
    for (const days of [0, -1, NaN, 1.5]) {
      expect(formatDefaultWarrantyTerms(DEFAULT_RECEIPT_WARRANTY_TERMS, days)).toBe(
        DEFAULT_RECEIPT_WARRANTY_TERMS,
      );
    }
  });
});

describe('alignWarrantyTermsDays (ข้อ 1 ตามวันประกันของเครื่อง · เจ้าของ 3 ธ.ค. 2569)', () => {
  const stale = formatDefaultWarrantyTerms(DEFAULT_RECEIPT_WARRANTY_TERMS, 30);

  it('ข้อความที่เขียน 30 วันไว้ แต่เครื่องประกัน 60 วัน → ข้อ 1 เป็น 60 วัน ข้ออื่นเหมือนเดิม', () => {
    const aligned = alignWarrantyTermsDays(stale, 60);
    expect(aligned.split('\n')[0]).toBe('1. ระยะเวลารับประกัน 60 วัน นับแต่วันที่ซื้อ');
    expect(aligned.split('\n').slice(1)).toEqual(stale.split('\n').slice(1));
    expect(aligned).toContain('3. แบตเตอรี่ อุปกรณ์เสริม และหน้าจอ รับประกัน 7 วัน');
    expect(aligned).toContain('4. การเปลี่ยนเครื่อง เปลี่ยนเครื่องให้ภายใน 7 วันแรก');
  });

  it('ข้อความมาตรฐานที่ยังไม่เติมวัน → ใส่วันของเครื่อง · ตรงกันอยู่แล้ว = เหมือนเดิม', () => {
    expect(alignWarrantyTermsDays(DEFAULT_RECEIPT_WARRANTY_TERMS, 90)).toBe(
      formatDefaultWarrantyTerms(DEFAULT_RECEIPT_WARRANTY_TERMS, 90),
    );
    expect(alignWarrantyTermsDays(stale, 30)).toBe(stale);
  });

  it('ไม่รู้วัน / ไม่มีประกันร้าน / ข้อความที่ร้านเขียนเอง → คืนข้อความเดิม', () => {
    for (const days of [null, undefined, 0, -1, 1.5, NaN]) {
      expect(alignWarrantyTermsDays(stale, days)).toBe(stale);
    }
    expect(alignWarrantyTermsDays('ประกันศูนย์ 1 ปี · ระยะเวลารับประกัน 30 วัน', 60)).toBe(
      'ประกันศูนย์ 1 ปี · ระยะเวลารับประกัน 30 วัน',
    );
  });

  it('resolveListingWarrantyTerms: เงื่อนไขรายเครื่องที่ค้างวันเก่าก็แสดงข้อ 1 ตามวันของเครื่อง', () => {
    expect(resolveListingWarrantyTerms(stale, 60)).toContain('1. ระยะเวลารับประกัน 60 วัน');
    expect(resolveListingWarrantyTerms(stale, 0)).toBe(stale);
  });
});

describe('splitWarrantyTerms (CRM ก้อน 2 — หน้าต่างเงื่อนไขใน LINE)', () => {
  it('ข้อความมาตรฐาน 6 ข้อ (เจ้าของเลือก 29 พ.ย.) แตกเป็นข้อละบรรทัด', () => {
    const lines = splitWarrantyTerms(DEFAULT_RECEIPT_WARRANTY_TERMS);
    expect(lines).toHaveLength(6);
    expect(lines[0]).toMatch(/^1\. ระยะเวลารับประกัน/);
    expect(lines[3]).toContain('เปลี่ยนเครื่องให้ภายใน 7 วันแรก');
    expect(lines[5]).toBe('6. ระยะเวลาซ่อม 3–7 วันทำการ');
  });

  it('ค่าที่ตั้งทับ: ขึ้นบรรทัดใหม่หรือ "·" คั่นได้ · ไม่มีตัวคั่น = บรรทัดเดียว · ตัดช่องว่างและบรรทัดว่างทิ้ง', () => {
    expect(splitWarrantyTerms('  ประกันร้าน 30 วัน  ')).toEqual(['ประกันร้าน 30 วัน']);
    expect(splitWarrantyTerms('ก\r\n\nข')).toEqual(['ก', 'ข']);
    expect(splitWarrantyTerms('ก ·· ข · ')).toEqual(['ก', 'ข']);
    expect(splitWarrantyTerms('')).toEqual([]);
  });
});
