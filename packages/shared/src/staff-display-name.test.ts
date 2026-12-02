import { describe, expect, it } from 'vitest';
import { staffDisplayName } from './staff-display-name';

describe('staffDisplayName — ชื่อพนักงานบนจอ "ชื่อ นามสกุล (ชื่อเล่น)" (คำตัดสินเจ้าของ 2 ธ.ค. 2569)', () => {
  it('มีชื่อเล่น → ต่อท้ายในวงเล็บ', () => {
    expect(staffDisplayName({ name: 'ปวีณา สุขใจ', nickname: 'แนน' })).toBe('ปวีณา สุขใจ (แนน)');
  });

  it('ไม่มีชื่อเล่น (null / undefined / ไม่มีคีย์) → ชื่ออย่างเดียว', () => {
    expect(staffDisplayName({ name: 'อนุชา แสงทอง', nickname: null })).toBe('อนุชา แสงทอง');
    expect(staffDisplayName({ name: 'อนุชา แสงทอง', nickname: undefined })).toBe('อนุชา แสงทอง');
    expect(staffDisplayName({ name: 'อนุชา แสงทอง' })).toBe('อนุชา แสงทอง');
  });

  it('ชื่อเล่นว่าง / ช่องว่างล้วน → ชื่ออย่างเดียว', () => {
    expect(staffDisplayName({ name: 'จิราพร คำดี', nickname: '' })).toBe('จิราพร คำดี');
    expect(staffDisplayName({ name: 'จิราพร คำดี', nickname: '   ' })).toBe('จิราพร คำดี');
  });

  it('ตัดช่องว่างหัวท้ายทั้งชื่อและชื่อเล่น', () => {
    expect(staffDisplayName({ name: '  ปวีณา สุขใจ ', nickname: ' แนน  ' })).toBe(
      'ปวีณา สุขใจ (แนน)',
    );
  });

  it('ชื่อเล่นซ้ำกับชื่อ → ไม่ต่อวงเล็บซ้ำ', () => {
    expect(staffDisplayName({ name: 'ต้น', nickname: 'ต้น' })).toBe('ต้น');
    expect(staffDisplayName({ name: ' ต้น', nickname: 'ต้น ' })).toBe('ต้น');
  });

  it('ชื่อเล่นซ้ำกับชื่อแบบไม่สนตัวพิมพ์ → ชื่ออย่างเดียว', () => {
    expect(staffDisplayName({ name: 'Tony', nickname: 'TONY' })).toBe('Tony');
    expect(staffDisplayName({ name: ' tony ', nickname: 'Tony' })).toBe('tony');
  });

  it('ชื่อมี "(ชื่อเล่น)" ต่อท้ายอยู่แล้ว (ไม่สนตัวพิมพ์) → ชื่อตามเดิม ไม่ต่อซ้ำ', () => {
    expect(staffDisplayName({ name: 'ปวีณา สุขใจ (แนน)', nickname: 'แนน' })).toBe(
      'ปวีณา สุขใจ (แนน)',
    );
    expect(staffDisplayName({ name: 'Tony Stark (Tony)', nickname: ' tony ' })).toBe(
      'Tony Stark (Tony)',
    );
    // วงเล็บของคำอื่นไม่นับ
    expect(staffDisplayName({ name: 'สมชาย (ลาดพร้าว)', nickname: 'ชาย' })).toBe(
      'สมชาย (ลาดพร้าว) (ชาย)',
    );
  });

  it('ไม่มีชื่อ (ข้อมูลเก่า) แต่มีชื่อเล่น → ชื่อเล่น · ไม่มีทั้งคู่ → สตริงว่าง', () => {
    expect(staffDisplayName({ name: '', nickname: 'แนน' })).toBe('แนน');
    expect(staffDisplayName({ name: null, nickname: null })).toBe('');
    expect(staffDisplayName(null)).toBe('');
    expect(staffDisplayName(undefined)).toBe('');
  });
});
