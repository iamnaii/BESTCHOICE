import { describe, expect, it } from 'vitest';
import {
  formatBaht,
  formatCountdown,
  formatThaiDate,
  formatThaiPhone,
  isValidPhoneInput,
  maskThaiPhone,
  normalizePhoneInput,
} from './portal-format';

describe('จัดรูปแบบหน้าสัญญา', () => {
  it('วันที่ไทย พ.ศ. ตามเวลาไทย (mockup "15 ธ.ค. 2569")', () => {
    expect(formatThaiDate('2026-12-15T00:00:00+07:00')).toBe('15 ธ.ค. 2569');
    // 17:30Z = 00:30 วันถัดไปเวลาไทย
    expect(formatThaiDate('2027-01-14T17:30:00Z')).toBe('15 ม.ค. 2570');
    expect(formatThaiDate(new Date('2026-11-26T05:00:00Z'))).toBe('26 พ.ย. 2569');
  });

  it('เงินบาท 2 ตำแหน่ง', () => {
    expect(formatBaht(1515.83)).toBe('1,515.83');
    expect(formatBaht(0)).toBe('0.00');
    expect(formatBaht(10126.65)).toBe('10,126.65');
  });

  it('เบอร์ที่กรอก → เลข 10 หลัก', () => {
    expect(normalizePhoneInput('081-234-5678')).toBe('0812345678');
    expect(normalizePhoneInput('+66 81 234 5678')).toBe('0812345678');
    expect(normalizePhoneInput(' 08 1234 5678 ')).toBe('0812345678');
    expect(isValidPhoneInput('0812345678')).toBe(true);
    expect(isValidPhoneInput('021234567')).toBe(false);
    expect(isValidPhoneInput('081234567')).toBe(false);
    expect(isValidPhoneInput('12345')).toBe(false);
    expect(isValidPhoneInput('812345678')).toBe(false);
  });

  it('แสดงเบอร์ · ซ่อนกลาง (mockup Profile "081-XXX-5678")', () => {
    expect(formatThaiPhone('0812345678')).toBe('081-234-5678');
    expect(formatThaiPhone('021234567')).toBe('02-123-4567');
    expect(maskThaiPhone('0812345678')).toBe('081-XXX-5678');
    expect(maskThaiPhone('081-234-5678')).toBe('081-XXX-5678');
    expect(maskThaiPhone('081-XXX-5678')).toBe('081-XXX-5678'); // API ซ่อนมาแล้ว (A8) — ซ้ำได้
    expect(maskThaiPhone('-')).toBe('-');
    // fail-closed แบบเดียวกับ API (maskShopPhone): ไม่ใช่มือถือ 10 หลัก = '-' ไม่คืนค่าดิบ
    expect(maskThaiPhone('')).toBe('-');
    expect(maskThaiPhone('0812345678, 0898765432')).toBe('-');
    expect(maskThaiPhone('0812345678 ต่อ 12')).toBe('-');
    expect(maskThaiPhone('08123456789')).toBe('-');
    expect(maskThaiPhone('abc')).toBe('-');
    expect(maskThaiPhone('021234567')).toBe('-'); // เบอร์บ้าน 9 หลัก — หน้านี้ใช้มือถือเท่านั้น
  });

  it('นับถอยหลัง m:ss', () => {
    expect(formatCountdown(42)).toBe('0:42');
    expect(formatCountdown(192)).toBe('3:12');
    expect(formatCountdown(60)).toBe('1:00');
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-5)).toBe('0:00');
  });
});
