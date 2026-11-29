import { describe, expect, it } from 'vitest';
import { isInQueue, isOverdue, isUndecided, queueCards, waitedDays, waitLabel } from './credit-queue';

const NOW = new Date('2026-12-01T02:25:00.000Z');
const DAY = 86_400_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe('credit-queue', () => {
  it('waitedDays นับช่วง 24 ชั่วโมงเต็ม ปัดลง และไม่ติดลบ', () => {
    expect(waitedDays(ago(3 * DAY), NOW)).toBe(3);
    expect(waitedDays(ago(3 * DAY - 1), NOW)).toBe(2);
    expect(waitedDays(ago(-DAY), NOW)).toBe(0);
  });

  it('waitLabel', () => {
    expect(waitLabel(0)).toBe('วันนี้');
    expect(waitLabel(4)).toBe('4 วัน');
  });

  it('isOverdue ใช้ขอบเดียวกับตัวนับฝั่ง API (createdAt <= now − days)', () => {
    expect(isOverdue(ago(2 * DAY), NOW, 2)).toBe(true);
    expect(isOverdue(ago(2 * DAY - 1), NOW, 2)).toBe(false);
  });

  it('isUndecided = รอผลวิเคราะห์ · รอผู้จัดการตรวจ · รอยืนยันยอดผ่อน', () => {
    expect(isUndecided({ status: 'PENDING' })).toBe(true);
    expect(isUndecided({ status: 'MANUAL_REVIEW' })).toBe(true);
    expect(isUndecided({ status: 'APPROVED', awaitingConfirm: true })).toBe(true);
    expect(isUndecided({ status: 'APPROVED' })).toBe(false);
    expect(isUndecided({ status: 'REJECTED' })).toBe(false);
  });

  it('isInQueue = ใบที่ตัวนับ "รอเกิน" ฝั่ง API นับ (ไม่รวมรอผลวิเคราะห์)', () => {
    expect(isInQueue({ status: 'MANUAL_REVIEW' })).toBe(true);
    expect(isInQueue({ status: 'APPROVED', awaitingConfirm: true })).toBe(true);
    expect(isInQueue({ status: 'PENDING' })).toBe(false);
    expect(isInQueue({ status: 'APPROVED' })).toBe(false);
  });

  it('queueCards ย้ายกลุ่มรอยืนยันจากการ์ด "ผ่าน" ไป "รอตรวจ" และรับ API รุ่นเก่าได้', () => {
    expect(queueCards({ pendingCount: 4, approvedCount: 10, awaitingConfirmCount: 3 })).toEqual({
      waiting: 7,
      approved: 7,
    });
    expect(queueCards({ pendingCount: 4, approvedCount: 10 })).toEqual({ waiting: 4, approved: 10 });
  });

  it('queueCards ไม่ให้การ์ด "ผ่าน" ติดลบ', () => {
    expect(queueCards({ pendingCount: 0, approvedCount: 2, awaitingConfirmCount: 3 }).approved).toBe(0);
  });
});
