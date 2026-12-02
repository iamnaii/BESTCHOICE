import { describe, expect, it } from 'vitest';
import { PORTAL_PHONES, portalCopy } from './portal-copy';

describe('ข้อความหน้าสัญญา (mockup 30 พ.ย. — คำตัดสินเจ้าของ)', () => {
  it('สองเบอร์: การเงิน 063-134-6356 · หน้าร้าน 095-567-8887', () => {
    expect(PORTAL_PHONES.finance).toEqual({ display: '063-134-6356', href: 'tel:0631346356' });
    expect(PORTAL_PHONES.shop).toEqual({ display: '095-567-8887', href: 'tel:+66955678887' });
  });

  it('ข้อความตามตัวอักษรของ mockup', () => {
    expect(portalCopy.verify.remember).toBe('จำเครื่องนี้ 30 วัน');
    expect(portalCopy.verify.sendNote).toBe(
      'รหัสใช้ได้ 5 นาที · ขอรหัสทางหน้าร้านได้วันละ 3 ครั้ง',
    );
    expect(portalCopy.verify.wrongCode(2)).toBe('รหัสไม่ถูกต้อง · เหลือลองได้อีก 2 ครั้ง');
    expect(portalCopy.home.dueLine('15 ธ.ค. 2569', 'อีก 15 วัน')).toBe(
      'ครบกำหนด 15 ธ.ค. 2569 · อีก 15 วัน',
    );
    expect(portalCopy.pay.title(5, 'BCP2610-00123')).toBe(
      'ชำระค่างวด งวดที่ 5 · สัญญา BCP2610-00123',
    );
    expect(portalCopy.history.summary(4, 12, '6,113.32')).toBe(
      'ชำระแล้ว 4 จาก 12 งวด · รวม 6,113.32 บาท',
    );
    expect(portalCopy.profile.confirmBody).toBe(
      'ทุกเครื่องที่จำไว้ รวมเครื่องนี้ ต้องกรอกเบอร์และรหัสใหม่ก่อนดูสัญญา',
    );
  });

  it('ไม่มีหน้าตั้งค่าการแจ้งเตือน และไม่ชี้ไปหน้าที่ไม่มี', () => {
    expect(JSON.stringify(portalCopy)).not.toMatch(
      /ตั้งค่าการแจ้งเตือน|ทักไลน์แจ้งทีมงานเพื่อผูกบัญชี/,
    );
  });

  it('ไม่สัญญาว่า "ปิดเบราว์เซอร์แล้วออกจากระบบ" (มือถือคืน cookie ได้ · session API 12 ชม. — review m1)', () => {
    expect(JSON.stringify(portalCopy)).not.toMatch(/ปิดเบราว์เซอร์/);
    expect(portalCopy.verify.rememberHint).toBe(
      'ถ้าไม่ติ๊ก ระบบจะออกจากระบบให้ภายใน 12 ชั่วโมง · ใช้เครื่องคนอื่น กด "ออกจากระบบ" ทุกครั้ง',
    );
    expect(portalCopy.profile.notRemembered).toBe('ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง');
  });
});
