import { describe, expect, it } from 'vitest';
import {
  DENIED_TARGETS_BY_STATUS,
  editStatusOptions,
  USED_PHONE_SET_PHOTO_PENDING_HINT,
  USED_PHONE_STOCK_HINT,
  usedPhoneStockHint,
  usedPhoneStockLocked,
} from './editStatusOptions';

const values = (current: string, category: string) =>
  editStatusOptions(current, category).map((o) => o.value);

describe('editStatusOptions — ตัวเลือกสถานะของหน้าแก้ไขสินค้า', () => {
  it('มือสองที่รอถ่ายรูป: ไม่มี "พร้อมขาย" (ต้องผ่านยืนยันรูปครบ) แต่ยังเลือกสถานะอื่นได้', () => {
    const v = values('PHOTO_PENDING', 'PHONE_USED');
    expect(v).not.toContain('IN_STOCK');
    expect(v).toContain('PHOTO_PENDING');
    expect(v).toContain('INSPECTION');
  });

  it('มือสองที่พร้อมขายอยู่แล้ว: "พร้อมขาย" คือค่าปัจจุบัน ยังอยู่', () => {
    expect(values('IN_STOCK', 'PHONE_USED')).toContain('IN_STOCK');
  });

  it('มือถือใหม่ไม่เปลี่ยน: เลือก "พร้อมขาย" ได้', () => {
    expect(values('PHOTO_PENDING', 'PHONE_NEW')).toContain('IN_STOCK');
  });

  it('ซ่อมแล้ว (REFURBISHED) ยังไม่มี "พร้อมขาย" ตามกติกาเดิม (ใช้ปุ่มนำเข้าคลังพร้อมขาย)', () => {
    expect(values('REFURBISHED', 'PHONE_NEW')).not.toContain('IN_STOCK');
  });

  it('สถานะที่ระบบจัดการไม่โผล่ เว้นแต่เป็นค่าปัจจุบัน', () => {
    expect(values('PHOTO_PENDING', 'PHONE_USED')).not.toContain('SOLD_CASH');
    expect(values('SOLD_CASH', 'PHONE_USED')).toContain('SOLD_CASH');
  });

  it('usedPhoneStockLocked เฉพาะมือสองที่ยังไม่พร้อมขาย', () => {
    expect(usedPhoneStockLocked('PHONE_USED', 'PHOTO_PENDING')).toBe(true);
    expect(usedPhoneStockLocked('PHONE_USED', 'IN_STOCK')).toBe(false);
    expect(usedPhoneStockLocked('PHONE_NEW', 'PHOTO_PENDING')).toBe(false);
  });

  describe('F1 — มือสองตั้ง "ซ่อมแล้ว" ด้วยมือไม่ได้ (2026-12-03)', () => {
    it.each(['PHOTO_PENDING', 'DAMAGED', 'INSPECTION'])('มือสอง %s: ไม่มีตัวเลือก ซ่อมแล้ว แต่มี รอถ่ายรูป', (status) => {
      const v = values(status, 'PHONE_USED');
      expect(v).not.toContain('REFURBISHED');
      expect(v).toContain('PHOTO_PENDING');
    });

    it('มือสองที่เป็น ซ่อมแล้ว อยู่แล้ว: ค่าปัจจุบันยังอยู่ · ไม่มี "พร้อมขาย" · กติกา deny เดิมของ REFURBISHED ยังอยู่ (ข้อความชี้ปุ่มนำเข้าคลังมาก่อนข้อความมือสอง)', () => {
      const v = values('REFURBISHED', 'PHONE_USED');
      expect(v).toContain('REFURBISHED');
      expect(v).not.toContain('IN_STOCK');
      expect(DENIED_TARGETS_BY_STATUS.REFURBISHED.targets.has('IN_STOCK')).toBe(true);
      expect(usedPhoneStockLocked('PHONE_USED', 'REFURBISHED')).toBe(true);
    });

    it('มือถือใหม่ DAMAGED: ยังเลือก ซ่อมแล้ว ได้', () => {
      expect(values('DAMAGED', 'PHONE_NEW')).toContain('REFURBISHED');
    });
  });

  describe('F2 — ข้อความใต้ช่องสถานะตรงกับสถานะเดิม', () => {
    it('มือสองรอถ่ายรูป → ข้อความ "ถ่ายที่แท็บ รูปถ่าย"', () => {
      expect(usedPhoneStockHint('PHONE_USED', 'PHOTO_PENDING')).toBe(USED_PHONE_STOCK_HINT);
    });

    it('มือสองสถานะอื่นที่ไม่ใช่พร้อมขาย → ให้เปลี่ยนเป็นรอถ่ายรูปก่อน (ตรงข้อความ API ข)', () => {
      expect(usedPhoneStockHint('PHONE_USED', 'DAMAGED')).toBe(USED_PHONE_SET_PHOTO_PENDING_HINT);
      expect(usedPhoneStockHint('PHONE_USED', 'INSPECTION')).toBe(USED_PHONE_SET_PHOTO_PENDING_HINT);
      expect(USED_PHONE_SET_PHOTO_PENDING_HINT).toBe(
        'มือถือมือสองขึ้นขายได้หลังถ่ายรูปครบ 6 มุมเท่านั้น — เปลี่ยนสถานะเป็น "รอถ่ายรูป" ก่อน แล้วถ่ายที่แท็บ "รูปถ่าย" ของหน้าสินค้า และกด "ยืนยันรูปครบ"',
      );
    });

    it('ไม่ล็อก (พร้อมขายอยู่แล้ว / ไม่ใช่มือสอง) → null', () => {
      expect(usedPhoneStockHint('PHONE_USED', 'IN_STOCK')).toBeNull();
      expect(usedPhoneStockHint('PHONE_NEW', 'PHOTO_PENDING')).toBeNull();
    });
  });
});
