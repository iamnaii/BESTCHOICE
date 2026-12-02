import { describe, expect, it } from 'vitest';
import { COLOR_THAI_NAMES, colorDisplayName } from './color-display-name';
import { productCatalog } from './product-catalog';

describe('colorDisplayName — ชื่อสีอังกฤษ + ไทยในวงเล็บ (คำตัดสินเจ้าของ 2 ธ.ค. 2569)', () => {
  it('ชื่อสีอังกฤษที่รู้จัก → "ชื่ออังกฤษ (ชื่อไทย)"', () => {
    expect(colorDisplayName('Sierra Blue')).toBe('Sierra Blue (สีฟ้า)');
    expect(colorDisplayName('Black')).toBe('Black (สีดำ)');
    expect(colorDisplayName('(PRODUCT)RED')).toBe('(PRODUCT)RED (สีแดง)');
    expect(colorDisplayName('Desert Titanium')).toBe('Desert Titanium (สีไทเทเนียมทะเลทราย)');
  });

  it('ไม่สนตัวพิมพ์และช่องว่างหัวท้าย/ซ้อน · แสดงค่าที่เก็บ (ตัดช่องว่างหัวท้าย)', () => {
    expect(colorDisplayName('  sierra BLUE ')).toBe('sierra BLUE (สีฟ้า)');
    expect(colorDisplayName('space  gray')).toBe('space  gray (สีเทา)');
    expect(colorDisplayName('(product)red')).toBe('(product)red (สีแดง)');
  });

  it('ชื่อพ้อง: Space Grey / Gray / Grey → สีเทา · Orange → สีส้ม', () => {
    expect(colorDisplayName('Space Grey')).toBe('Space Grey (สีเทา)');
    expect(colorDisplayName('Gray')).toBe('Gray (สีเทา)');
    expect(colorDisplayName('grey')).toBe('grey (สีเทา)');
    expect(colorDisplayName('Orange')).toBe('Orange (สีส้ม)');
  });

  it('ค่าที่มีภาษาไทยอยู่แล้ว → แสดงตามเดิม ไม่ต่อวงเล็บ', () => {
    expect(colorDisplayName('สีดำ')).toBe('สีดำ');
    expect(colorDisplayName('สีทองอ่อน')).toBe('สีทองอ่อน');
    expect(colorDisplayName('Black (สีดำ)')).toBe('Black (สีดำ)');
    expect(colorDisplayName(' สีน้ำเงิน ')).toBe('สีน้ำเงิน');
  });

  it('ชื่ออังกฤษที่ไม่รู้จัก → แสดงตามเดิม ไม่มีวงเล็บ', () => {
    expect(colorDisplayName('Hyper Neon')).toBe('Hyper Neon');
  });

  it('ว่าง / ช่องว่างล้วน / null / undefined → null (ไม่แสดง)', () => {
    expect(colorDisplayName('')).toBeNull();
    expect(colorDisplayName('   ')).toBeNull();
    expect(colorDisplayName(null)).toBeNull();
    expect(colorDisplayName(undefined)).toBeNull();
  });

  it('ทุกสีในแคตตาล็อกรุ่น (product-catalog) มีชื่อไทย', () => {
    const missing = productCatalog
      .flatMap((brand) => brand.models.flatMap((model) => model.colors))
      .filter((color) => colorDisplayName(color) === color);
    expect(missing).toEqual([]);
  });

  it('ตารางชื่อไทยเป็นภาษาไทยทุกค่า · คีย์ไม่ซ้ำเมื่อไม่สนตัวพิมพ์', () => {
    const keys = Object.keys(COLOR_THAI_NAMES).map((key) => key.trim().toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
    for (const thai of Object.values(COLOR_THAI_NAMES)) expect(thai).toMatch(/^สี[฀-๿]+$/);
  });
});
