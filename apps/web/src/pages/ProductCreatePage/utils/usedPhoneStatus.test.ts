import { describe, expect, it } from 'vitest';
import {
  CREATED_MESSAGE,
  CREATED_PHOTO_PENDING_MESSAGE,
  createdMessage,
  createStatusPayload,
  isUsedPhone,
} from './usedPhoneStatus';

describe('usedPhoneStatus — มือสองให้ระบบเลือกสถานะจากรูป 6 มุม (2026-12-03)', () => {
  it('isUsedPhone เฉพาะ PHONE_USED', () => {
    expect(isUsedPhone('PHONE_USED')).toBe(true);
    expect(isUsedPhone('PHONE_NEW')).toBe(false);
    expect(isUsedPhone('TABLET')).toBe(false);
  });

  it('มือสองไม่ส่งสถานะ · หมวดอื่นส่งค่าที่เลือก', () => {
    expect(createStatusPayload('PHONE_USED', 'IN_STOCK')).toEqual({});
    expect(createStatusPayload('PHONE_NEW', 'IN_STOCK')).toEqual({ status: 'IN_STOCK' });
    expect(createStatusPayload('TABLET', 'INSPECTION')).toEqual({ status: 'INSPECTION' });
    expect(createStatusPayload('ACCESSORY', 'IN_STOCK')).toEqual({ status: 'IN_STOCK' });
  });

  it('ข้อความหลังบันทึกตามสถานะที่ระบบตอบกลับ', () => {
    expect(createdMessage('PHOTO_PENDING')).toBe(CREATED_PHOTO_PENDING_MESSAGE);
    expect(createdMessage('IN_STOCK')).toBe(CREATED_MESSAGE);
    expect(createdMessage(undefined)).toBe(CREATED_MESSAGE);
    expect(CREATED_MESSAGE).toBe('เพิ่มสินค้าสำเร็จ');
  });
});
