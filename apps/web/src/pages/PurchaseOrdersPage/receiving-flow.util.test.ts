import { describe, it, expect } from 'vitest';
import type { ReceivingUnitForm } from './types';
import { emptyAnglePhotos } from '@/constants/photo-angles';
import { receivingBlockers, setGroupReceived, unitHint, unitTitle } from './receiving-flow.util';

const unit = (over: Partial<ReceivingUnitForm> = {}): ReceivingUnitForm => ({
  poItemId: 'line-1',
  label: 'Apple iPhone 17 Pro Deep Blue 256GB #1',
  category: 'PHONE_NEW',
  brand: 'Apple',
  model: 'iPhone 17 Pro',
  color: 'Deep Blue',
  storage: '256GB',
  imeiSerial: '',
  serialNumber: '',
  status: '',
  rejectReason: '',
  defectReason: '',
  failedItems: [],
  batteryHealth: '',
  warrantyExpired: false,
  warrantyExpireDate: '',
  hasBox: true,
  checklist: [],
  sellingPrice: '',
  installmentPrice: '',
  financePrice: '',
  photos: [],
  anglePhotos: emptyAnglePhotos(),
  costPrice: '42900',
  ...over,
});
const done = (over: Partial<ReceivingUnitForm> = {}) =>
  unit({ imeiSerial: '356000000090601', serialNumber: 'QASN0906A', status: 'PASS', deviceOrigin: 'THAI', sellingPrice: '45900', installmentPrice: '49900', ...over });
const accessory = (over: Partial<ReceivingUnitForm> = {}) =>
  unit({ poItemId: 'line-3', label: 'เคส Spigen สำหรับ iPhone 17 Pro #1', category: 'ACCESSORY', accessoryType: 'เคส', accessoryBrand: 'Spigen', model: 'iPhone 17 Pro', status: 'PASS', sellingPrice: '590', ...over });

describe('unitHint — what the next button still waits for, in screen order', () => {
  it('walks IMEI → serial → result → prices on a new phone', () => {
    expect(unitHint(unit())).toBe('กรอก IMEI และซีเรียลให้ครบก่อน');
    expect(unitHint(unit({ imeiSerial: '1' }))).toBe('กรอกหมายเลขซีเรียลก่อน');
    expect(unitHint(unit({ serialNumber: 'S' }))).toBe('กรอก IMEI ก่อน');
    expect(unitHint(unit({ imeiSerial: '1', serialNumber: 'S' }))).toBe('เลือกผลตรวจ ผ่าน หรือ ไม่ผ่าน');
    expect(unitHint(unit({ imeiSerial: '1', serialNumber: 'S', status: 'PASS' }))).toBe('เลือกเครื่องไทย หรือ เครื่องนอก');
    expect(unitHint(unit({ imeiSerial: '1', serialNumber: 'S', status: 'PASS', deviceOrigin: 'THAI' }))).toBe('กรอกราคาเงินสดก่อน');
    expect(unitHint(unit({ imeiSerial: '1', serialNumber: 'S', status: 'PASS', deviceOrigin: 'IMPORTED', sellingPrice: '45900' }))).toBe('กรอกราคาผ่อน BESTCHOICE ก่อน');
    expect(unitHint(done())).toBeNull();
  });

  it('a rejected phone only needs the items that failed (อื่น ๆ also needs a typed detail)', () => {
    const rejected = (over: Partial<ReceivingUnitForm>) => unit({ imeiSerial: '1', serialNumber: 'S', status: 'REJECT', ...over });
    expect(unitHint(rejected({}))).toBe('เลือกข้อที่ไม่ผ่านก่อน');
    // สาเหตุอย่างเดียว (แบบเดิม) ไม่พอ — ต้องเลือกข้อ
    expect(unitHint(rejected({ defectReason: 'SCREEN' }))).toBe('เลือกข้อที่ไม่ผ่านก่อน');
    expect(unitHint(rejected({ failedItems: ['SCREEN'] }))).toBeNull();
    expect(unitHint(rejected({ failedItems: ['OTHER'] }))).toBe('พิมพ์รายละเอียดของข้อ อื่น ๆ');
    expect(unitHint(rejected({ failedItems: ['OTHER'], rejectReason: 'ฝาหลังบวม' }))).toBeNull();
    // ไม่ผ่านไม่ต้องมีราคา
    expect(unitHint(rejected({ failedItems: ['DOA'], sellingPrice: '', installmentPrice: '' }))).toBeNull();
  });

  it('a used phone must carry battery % (0–100) and a warranty answer before its prices', () => {
    const used = (over: Partial<ReceivingUnitForm>) => done({ category: 'PHONE_USED', ...over });
    expect(unitHint(used({}))).toBe('กรอก % แบตเตอรี่ก่อน');
    expect(unitHint(used({ batteryHealth: '120' }))).toBe('% แบตเตอรี่ต้องอยู่ระหว่าง 0 ถึง 100');
    // ไทย/นอก ถามต่อจากแบต ก่อนประกันศูนย์ (เจ้าของ 4/12)
    expect(unitHint(used({ batteryHealth: '89', deviceOrigin: '', warrantyExpired: null }))).toBe('เลือกเครื่องไทย หรือ เครื่องนอก');
    expect(unitHint(used({ batteryHealth: '89', warrantyExpired: null }))).toBe('เลือกประกันศูนย์ ยังมี หรือ หมดแล้ว');
    expect(unitHint(used({ batteryHealth: '89', warrantyExpired: false }))).toBe('กรอกวันหมดประกันศูนย์');
    expect(unitHint(used({ batteryHealth: '89', warrantyExpired: true }))).toBeNull();
    expect(unitHint(used({ batteryHealth: '89', warrantyExpireDate: '2027-03-12', sellingPrice: '' }))).toBe('กรอกราคาเงินสดก่อน');
  });

  it('an accessory sells at one price and never needs IMEI or serial', () => {
    expect(unitHint(accessory({ sellingPrice: '' }))).toBe('กรอกราคาเงินสดก่อน');
    expect(unitHint(accessory())).toBeNull();
    // อุปกรณ์เสริมที่ไม่ได้รับ (รับจริงน้อยกว่าที่สั่ง) เลือกสาเหตุเดียว ไม่มีข้อตรวจ
    expect(unitHint(accessory({ status: 'REJECT' }))).toBe('เลือกสาเหตุที่ไม่ได้รับก่อน');
    expect(unitHint(accessory({ status: 'REJECT', defectReason: 'OTHER' }))).toBeNull();
  });
});

describe('setGroupReceived', () => {
  it('passes the first n pieces of the group and rejects the rest', () => {
    const units = [unit(), accessory(), accessory(), accessory()];
    const next = setGroupReceived(units, [1, 2, 3], 2);
    expect(next.map((u) => u.status)).toEqual(['', 'PASS', 'PASS', 'REJECT']);
    expect(next[0]).toBe(units[0]);
  });
});

describe('receivingBlockers', () => {
  it('lists every incomplete unit and duplicate IMEIs, in unit order', () => {
    const units = [done(), done({ label: '#2' }), unit({ poItemId: 'line-2' })];
    expect(receivingBlockers(units)).toEqual([
      { idx: 0, message: 'IMEI ซ้ำกับเครื่องอื่นในรายการนี้' },
      { idx: 1, message: 'IMEI ซ้ำกับเครื่องอื่นในรายการนี้' },
      { idx: 2, message: 'กรอก IMEI และซีเรียลให้ครบก่อน' },
    ]);
    expect(receivingBlockers([done(), done({ imeiSerial: '356000000090602' })])).toEqual([]);
  });
});

describe('unitTitle', () => {
  it('names a phone by model + brand and an accessory by type + brand with its model', () => {
    expect(unitTitle(unit())).toEqual({ title: 'iPhone 17 Pro', subtitle: 'Apple' });
    expect(unitTitle(accessory())).toEqual({ title: 'เคส Spigen', subtitle: 'อุปกรณ์เสริม · สำหรับรุ่น iPhone 17 Pro' });
    expect(unitTitle(accessory({ accessoryType: 'ชุดชาร์จ', accessoryBrand: 'Apple', model: '20W USB-C' }))).toEqual({ title: 'ชุดชาร์จ Apple', subtitle: 'อุปกรณ์เสริม · 20W USB-C' });
  });

  it('falls back to the wizard row name for an accessory re-ordered from an existing SKU', () => {
    expect(unitTitle(accessory({ poItemId: '', label: 'ฟิล์มกระจก iPhone 16 - iStar #1', accessoryType: 'F1601', accessoryBrand: 'iStar', model: 'ฟิล์มกระจก iPhone 16 - iStar' })))
      .toEqual({ title: 'ฟิล์มกระจก iPhone 16 - iStar', subtitle: 'อุปกรณ์เสริม' });
  });
});

// รูปแนบทีหลังที่ รอถ่ายรูป (เจ้าของ 3/12) — ไม่มีรูปเลยก็ไม่นับเป็นช่องที่ขาด
describe('photos never block', () => {
  it('a passed used phone with no angle shot is complete', () => {
    const used = unit({
      category: 'PHONE_USED',
      imeiSerial: '351',
      serialNumber: 'SN',
      status: 'PASS',
      batteryHealth: '90',
      deviceOrigin: 'IMPORTED',
      warrantyExpired: true,
      sellingPrice: '17900',
      installmentPrice: '19900',
    });
    expect(unitHint(used)).toBeNull();
  });
});
