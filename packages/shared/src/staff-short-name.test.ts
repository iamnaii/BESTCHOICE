import { describe, expect, it } from 'vitest';
import { staffShortName } from './staff-short-name';

describe('staffShortName — ช่องแคบ: "ชื่อต้น (ชื่อเล่น)" (ชื่อเต็มใช้ staffDisplayName ใน title)', () => {
  it('ชื่อ-นามสกุล + ชื่อเล่น → ชื่อต้น (ชื่อเล่น)', () => {
    expect(staffShortName({ name: 'ปวีณา สุขใจ', nickname: 'แนน' })).toBe('ปวีณา (แนน)');
  });

  it('ไม่มีชื่อเล่น / ชื่อเล่นว่าง → ชื่อต้นอย่างเดียว', () => {
    expect(staffShortName({ name: 'อนุชา แสงทอง', nickname: null })).toBe('อนุชา');
    expect(staffShortName({ name: 'อนุชา แสงทอง' })).toBe('อนุชา');
    expect(staffShortName({ name: 'อนุชา แสงทอง', nickname: '  ' })).toBe('อนุชา');
  });

  it('ตัดช่องว่างหัวท้าย · คั่นด้วยช่องว่างกี่ตัวก็ได้', () => {
    expect(staffShortName({ name: '  ปวีณา   สุขใจ ', nickname: ' แนน ' })).toBe('ปวีณา (แนน)');
  });

  it('ชื่อเล่นซ้ำกับชื่อต้น (ไม่สนตัวพิมพ์) → ชื่อต้นอย่างเดียว ไม่ต่อวงเล็บซ้ำ', () => {
    expect(staffShortName({ name: 'ต้น สมใจ', nickname: 'ต้น' })).toBe('ต้น');
    expect(staffShortName({ name: 'Tony Stark', nickname: 'TONY' })).toBe('Tony');
  });

  it('ชื่อคำเดียว → ชื่อนั้น (+ ชื่อเล่น)', () => {
    expect(staffShortName({ name: 'สมชาย', nickname: 'ชาย' })).toBe('สมชาย (ชาย)');
    expect(staffShortName({ name: 'สมชาย' })).toBe('สมชาย');
  });

  it('ชื่อมี "(ชื่อเล่น)" ต่อท้ายอยู่แล้ว → ชื่อต้น (ชื่อเล่น) ครั้งเดียว', () => {
    expect(staffShortName({ name: 'ปวีณา สุขใจ (แนน)', nickname: 'แนน' })).toBe('ปวีณา (แนน)');
  });

  it('ไม่มีชื่อแต่มีชื่อเล่น (ข้อมูลเก่า) → ชื่อเล่น · ไม่มีทั้งคู่ / ไม่มีพนักงาน → สตริงว่าง', () => {
    expect(staffShortName({ name: '', nickname: 'แนน' })).toBe('แนน');
    expect(staffShortName({ name: '  ', nickname: null })).toBe('');
    expect(staffShortName(null)).toBe('');
    expect(staffShortName(undefined)).toBe('');
  });
});
