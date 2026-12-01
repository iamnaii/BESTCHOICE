import { afterEach, describe, expect, it } from 'vitest';
import {
  clearPendingPay,
  clearPortalStorage,
  clearPortalVerified,
  hadPortalSession,
  isTrackingId,
  markPortalVerified,
  readPendingPay,
  savePendingPay,
  stashReturnRef,
  takeReturnRef,
} from './portal-storage';

const TRACKING = '7d0f3a4e-1c2b-4f5a-9e8d-0a1b2c3d4e5f';

describe('storage ของหน้าสัญญา (ไม่มีชื่อ เบอร์ หรือยอดเงิน)', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('ธงว่าเครื่องนี้เคยยืนยัน — ใช้เลือกข้อความ "ยืนยันตัวตนอีกครั้ง"', () => {
    expect(hadPortalSession()).toBe(false);
    markPortalVerified();
    expect(hadPortalSession()).toBe(true);
    clearPortalVerified();
    expect(hadPortalSession()).toBe(false);
  });

  it('การชำระที่ค้าง (แท็บนี้) — อ่านคืนได้ · ข้อมูลเพี้ยน = null', () => {
    savePendingPay({
      trackingId: TRACKING,
      purpose: 'INSTALLMENT',
      contractId: 'c1',
      installmentNo: 5,
    });
    expect(readPendingPay()).toEqual({
      trackingId: TRACKING,
      purpose: 'INSTALLMENT',
      contractId: 'c1',
      installmentNo: 5,
    });
    expect(JSON.stringify(sessionStorage)).not.toMatch(/1,515|081|สมหญิง/);
    clearPendingPay();
    expect(readPendingPay()).toBeNull();
    sessionStorage.setItem('bc.portal.pendingPay', '{"trackingId":"x"}');
    expect(readPendingPay()).toBeNull();
  });

  it('ref ที่กลับจาก PaySolutions — เก็บเฉพาะ UUID · อ่านแล้วลบ', () => {
    stashReturnRef('not-a-uuid');
    expect(takeReturnRef()).toBeNull();
    stashReturnRef(TRACKING);
    expect(takeReturnRef()).toBe(TRACKING);
    expect(takeReturnRef()).toBeNull();
    expect(isTrackingId(TRACKING)).toBe(true);
    expect(isTrackingId('PS2611301452')).toBe(false);
  });

  it('ล้างทั้งหมดตอนออกจากระบบ', () => {
    markPortalVerified();
    savePendingPay({
      trackingId: TRACKING,
      purpose: 'PAYOFF',
      contractId: 'c1',
      installmentNo: null,
    });
    stashReturnRef(TRACKING);
    clearPortalStorage();
    expect(hadPortalSession()).toBe(false);
    expect(readPendingPay()).toBeNull();
    expect(takeReturnRef()).toBeNull();
  });
});
