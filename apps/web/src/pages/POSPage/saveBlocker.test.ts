import { describe, expect, it } from 'vitest';
import { MISSING_PRICE_MESSAGE } from './posPrice';
import { resolveSaveBlocker, type SaveBlockerInput } from './saveBlocker';

const ok: SaveBlockerInput = {
  hasProduct: true,
  hasCustomer: true,
  saleType: 'CASH',
  priceAmount: 9000,
  discount: 0,
  netAmount: 9000,
  creditReady: true,
  financeCompany: '',
  isGfin: false,
  gfinReady: false,
  tenderReady: true,
  tenderLabel: 'รับครบแล้ว',
};
const fin = { ...ok, saleType: 'EXTERNAL_FINANCE' as const };

describe('resolveSaveBlocker', () => {
  it('null when everything ready', () => {
    expect(resolveSaveBlocker(ok)).toBeNull();
  });
  it('product first, then customer', () => {
    expect(resolveSaveBlocker({ ...ok, hasProduct: false, hasCustomer: false })).toBe(
      'ยังไม่ได้เลือกสินค้า',
    );
    expect(resolveSaveBlocker({ ...ok, hasCustomer: false })).toBe('ยังไม่ได้เลือกลูกค้า');
  });
  it('missing price', () => {
    expect(resolveSaveBlocker({ ...ok, priceAmount: null })).toBe(MISSING_PRICE_MESSAGE.CASH);
    expect(resolveSaveBlocker({ ...fin, priceAmount: null })).toBe(
      MISSING_PRICE_MESSAGE.EXTERNAL_FINANCE,
    );
  });
  it('discount reaching the price blocks before anything after the price (GFIN would only say "calculating")', () => {
    expect(resolveSaveBlocker({ ...ok, netAmount: 0 })).toBe('ส่วนลดต้องน้อยกว่าราคาขาย');
    expect(resolveSaveBlocker({ ...ok, netAmount: -100, creditReady: false })).toBe(
      'ส่วนลดต้องน้อยกว่าราคาขาย',
    );
    expect(resolveSaveBlocker({ ...fin, financeCompany: 'GFIN', isGfin: true, netAmount: 0 })).toBe(
      'ส่วนลดต้องน้อยกว่าราคาขาย',
    );
    // A missing price still wins (its net is 0 too).
    expect(resolveSaveBlocker({ ...ok, priceAmount: null, netAmount: 0 })).toBe(
      MISSING_PRICE_MESSAGE.CASH,
    );
  });
  it('negative discount blocks right after the price check, before the net check', () => {
    expect(resolveSaveBlocker({ ...ok, discount: -500, netAmount: 9500 })).toBe(
      'ส่วนลดต้องไม่ติดลบ',
    );
    expect(resolveSaveBlocker({ ...fin, financeCompany: 'GFIN', isGfin: true, discount: -1 })).toBe(
      'ส่วนลดต้องไม่ติดลบ',
    );
    // A missing price still wins.
    expect(resolveSaveBlocker({ ...ok, priceAmount: null, discount: -500 })).toBe(
      MISSING_PRICE_MESSAGE.CASH,
    );
  });
  it('trade-in credit applies to CASH only', () => {
    expect(resolveSaveBlocker({ ...ok, creditReady: false })).toBe(
      'กรุณาตรวจเครดิตเทิร์นและยอดชำระเพิ่มก่อน',
    );
    expect(
      resolveSaveBlocker({ ...fin, creditReady: false, financeCompany: 'บริษัททดสอบ' }),
    ).toBeNull();
  });
  it('finance company required for external finance (trimmed)', () => {
    expect(resolveSaveBlocker(fin)).toBe('ยังไม่ได้เลือกบริษัทไฟแนนซ์');
    expect(resolveSaveBlocker({ ...fin, financeCompany: '  ' })).toBe(
      'ยังไม่ได้เลือกบริษัทไฟแนนซ์',
    );
  });
  it('GFIN: not ready then error', () => {
    const g = { ...fin, financeCompany: 'GFIN', isGfin: true };
    expect(resolveSaveBlocker(g)).toBe('กำลังคำนวณยอด GFIN…');
    expect(resolveSaveBlocker({ ...g, gfinError: 'ระบบคำนวณไม่ได้' })).toBe('ระบบคำนวณไม่ได้');
  });
  it('GFIN: an emptied baht down says so instead of "calculating"', () => {
    const g = { ...fin, financeCompany: 'GFIN', isGfin: true, gfinDownEmpty: true };
    expect(resolveSaveBlocker(g)).toBe('ยังไม่ได้ใส่เงินดาวน์');
    // Not GFIN → the GFIN down field is not on screen, nothing to say about it.
    expect(resolveSaveBlocker({ ...g, isGfin: false, financeCompany: 'บริษัททดสอบ' })).toBeNull();
  });
  it('tender last', () => {
    expect(
      resolveSaveBlocker({
        ...fin,
        financeCompany: 'GFIN',
        isGfin: true,
        gfinReady: true,
        tenderReady: false,
        tenderLabel: 'ยังขาดเลขอ้างอิง',
      }),
    ).toBe('ช่องรับเงินยังไม่ครบ — ยังขาดเลขอ้างอิง');
  });
});
