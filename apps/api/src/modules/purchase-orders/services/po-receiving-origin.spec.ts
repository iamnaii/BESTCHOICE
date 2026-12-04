import { BadRequestException } from '@nestjs/common';
import { assertDeviceOriginChosen } from './po-receiving.service';

/** ไทย/นอก บังคับทีละเครื่องตอนรับของ (คำตัดสินเจ้าของ 2026-12-04 "เลือกเครื่องใครเครื่องมัน") */
describe('assertDeviceOriginChosen — ไทย/นอก ต้องเลือกทุกเครื่องที่ตรวจผ่าน', () => {
  const poItems = [
    { id: 'phone', category: 'PHONE_NEW', brand: 'Apple', model: 'iPhone 16' },
    { id: 'used', category: 'PHONE_USED', brand: 'Apple', model: 'iPhone 15 Pro' },
    { id: 'tablet', category: 'TABLET', brand: 'Apple', model: 'iPad Air' },
    { id: 'acc', category: 'ACCESSORY', brand: null, model: null },
    { id: 'legacy', category: null, brand: 'Samsung', model: 'S24' },
  ];

  it('มือถือใหม่ที่ตรวจผ่านแต่ไม่เลือก → 400 บอกรุ่น + IMEI และชี้ช่อง "ไทย / นอก"', () => {
    expect(() =>
      assertDeviceOriginChosen([{ poItemId: 'phone', status: 'PASS', imeiSerial: ' 3567 ' }], poItems),
    ).toThrow(
      new BadRequestException(
        'Apple iPhone 16 IMEI 3567 ยังไม่ได้เลือกเครื่องไทย หรือ เครื่องนอก — เลือกในช่อง "ไทย / นอก" ของตารางตรวจรับ แล้วบันทึกอีกครั้ง',
      ),
    );
  });

  it('มือสอง / แท็บเล็ต / รายการเก่าที่ไม่มีหมวด (= มือถือใหม่) ก็ต้องเลือก · ไม่มี IMEI ใช้ S/N', () => {
    expect(() => assertDeviceOriginChosen([{ poItemId: 'used', status: 'PASS', deviceOrigin: null }], poItems)).toThrow(
      /iPhone 15 Pro ยังไม่ได้เลือก/,
    );
    expect(() =>
      assertDeviceOriginChosen([{ poItemId: 'tablet', status: 'PASS', serialNumber: 'SN9' }], poItems),
    ).toThrow(/iPad Air S\/N SN9 ยังไม่ได้เลือก/);
    expect(() => assertDeviceOriginChosen([{ poItemId: 'legacy', status: 'PASS' }], poItems)).toThrow(/Samsung S24/);
  });

  it('เลือกแล้ว (ไทยหรือนอก) · ตรวจไม่ผ่าน · อุปกรณ์เสริม → ผ่าน', () => {
    expect(() =>
      assertDeviceOriginChosen(
        [
          { poItemId: 'phone', status: 'PASS', deviceOrigin: 'THAI' },
          { poItemId: 'used', status: 'PASS', deviceOrigin: 'IMPORTED' },
          { poItemId: 'phone', status: 'REJECT' },
          { poItemId: 'acc', status: 'PASS' },
        ],
        poItems,
      ),
    ).not.toThrow();
  });

  it('รายการที่ไม่อยู่ในใบสั่งซื้อ ปล่อยให้ด่านเดิมของการรับของตัดสิน (ไม่ตอบข้อความไทย/นอกผิดที่)', () => {
    expect(() => assertDeviceOriginChosen([{ poItemId: 'ghost', status: 'PASS' }], poItems)).not.toThrow();
  });
});
