import { describe, expect, it } from 'vitest';
import { formatDeviceCode, formatDeviceTitle } from './deviceLine';

describe('formatDeviceTitle', () => {
  it('joins model, storage, color', () => {
    expect(formatDeviceTitle({ model: 'iPhone 15', storage: '128GB', color: 'Black' })).toBe(
      'iPhone 15 · 128GB · Black (สีดำ)',
    );
  });
  it('skips null / empty parts', () => {
    expect(formatDeviceTitle({ model: 'iPhone 15', storage: null, color: '' })).toBe('iPhone 15');
  });
  it('skips whitespace-only parts', () => {
    expect(formatDeviceTitle({ model: 'iPhone 15', storage: ' ', color: 'Pink' })).toBe(
      'iPhone 15 · Pink (สีชมพู)',
    );
  });
  it('สีอังกฤษในตาราง → "Sierra Blue (สีฟ้า)" · สีไทยแสดงตามเดิม · ไม่อยู่ในตาราง แสดงตามเดิม', () => {
    expect(formatDeviceTitle({ model: 'iPhone 13 Pro', color: 'Sierra Blue' })).toBe(
      'iPhone 13 Pro · Sierra Blue (สีฟ้า)',
    );
    expect(formatDeviceTitle({ model: 'iPhone 13', color: 'สีดำ' })).toBe('iPhone 13 · สีดำ');
    expect(formatDeviceTitle({ model: 'iPhone 13', color: 'Mystic Foo' })).toBe('iPhone 13 · Mystic Foo');
  });
  it('returns remaining parts when model is blank', () => {
    expect(formatDeviceTitle({ model: ' ', storage: '128GB', color: null })).toBe('128GB');
  });
});

describe('formatDeviceCode', () => {
  it('uses IMEI', () => {
    expect(formatDeviceCode({ imeiSerial: '356789104523871' })).toBe('IMEI: 356789104523871');
  });
  it('falls back to legacy code', () => {
    expect(formatDeviceCode({ imeiSerial: null, legacyProductCode: 'G-0012' })).toBe(
      'รหัส: G-0012',
    );
  });
  it('IMEI wins over legacy code', () => {
    expect(formatDeviceCode({ imeiSerial: '1', legacyProductCode: 'G-1' })).toBe('IMEI: 1');
  });
  it('returns null with nothing', () => {
    expect(formatDeviceCode({ imeiSerial: null })).toBeNull();
  });
  it('appends branch', () => {
    expect(formatDeviceCode({ imeiSerial: '356789104523871' }, 'สาขาทดสอบ')).toBe(
      'IMEI: 356789104523871 · สาขาทดสอบ',
    );
  });
  it('branch only when no code', () => {
    expect(formatDeviceCode({ imeiSerial: null }, 'สาขาทดสอบ')).toBe('สาขาทดสอบ');
  });
  it('ignores blank branch', () => {
    expect(formatDeviceCode({ imeiSerial: null }, '  ')).toBeNull();
  });
});
