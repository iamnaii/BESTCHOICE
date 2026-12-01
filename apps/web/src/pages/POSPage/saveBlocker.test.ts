import { describe, expect, it } from 'vitest';
import { MISSING_PRICE_MESSAGE } from './posPrice';
import { resolveSaveBlocker, type SaveBlockerInput } from './saveBlocker';

const ok: SaveBlockerInput = {
  hasProduct: true,
  hasCustomer: true,
  saleType: 'CASH',
  priceAmount: 9000,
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
  it('trade-in credit applies to CASH only', () => {
    expect(resolveSaveBlocker({ ...ok, creditReady: false })).toBe(
      'กรุณาตรวจเครดิตเทิร์นและยอดชำระเพิ่มก่อน',
    );
    expect(resolveSaveBlocker({ ...fin, creditReady: false, financeCompany: 'บริษัททดสอบ' })).toBeNull();
  });
  it('finance company required for external finance (trimmed)', () => {
    expect(resolveSaveBlocker(fin)).toBe('ยังไม่ได้เลือกบริษัทไฟแนนซ์');
    expect(resolveSaveBlocker({ ...fin, financeCompany: '  ' })).toBe('ยังไม่ได้เลือกบริษัทไฟแนนซ์');
  });
  it('GFIN: not ready then error', () => {
    const g = { ...fin, financeCompany: 'GFIN', isGfin: true };
    expect(resolveSaveBlocker(g)).toBe('กำลังคำนวณยอด GFIN…');
    expect(resolveSaveBlocker({ ...g, gfinError: 'ระบบคำนวณไม่ได้' })).toBe('ระบบคำนวณไม่ได้');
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
