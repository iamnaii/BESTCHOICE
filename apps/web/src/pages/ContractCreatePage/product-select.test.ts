import { describe, expect, it } from 'vitest';
import type { Product } from './types';
import {
  compareContractProducts,
  contractPrice,
  imeiTail,
  matchesCondition,
  matchesProductQuery,
  productGroupKey,
  storageInGb,
} from './product-select';

function phone(id: string, overrides: Partial<Product> = {}): Product {
  return {
    id,
    name: `Apple ${id}`,
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    category: 'PHONE_USED',
    status: 'IN_STOCK',
    storage: '128GB',
    color: 'Black',
    imeiSerial: `35000000000${id.padStart(4, '0')}`,
    batteryHealth: 90,
    branchId: 'b1',
    branch: { id: 'b1', name: 'สาขาลพบุรี' },
    prices: [],
    ...overrides,
  };
}

const order = (products: Product[]) => [...products].sort(compareContractProducts).map((p) => p.id);

describe('compareContractProducts — เรียงใหม่ไปเก่า (คำตัดสินเจ้าของ 4/12/2569)', () => {
  it('รุ่นใหม่ก่อนรุ่นเก่า ตามลำดับแคตตาล็อก (Pro Max ก่อน Pro ในรุ่นเดียวกัน)', () => {
    expect(
      order([
        phone('13', { model: 'iPhone 13' }),
        phone('16p', { model: 'iPhone 16 Pro' }),
        phone('15pm', { model: 'iPhone 15 Pro Max' }),
        phone('16pm', { model: 'iPhone 16 Pro Max' }),
      ]),
    ).toEqual(['16pm', '16p', '15pm', '13']);
  });

  it('รุ่นเดียวกัน: ความจุน้อยไปมาก (1TB หลัง 512GB) · มือ 1 ก่อนมือ 2 · แบตมากไปน้อย', () => {
    expect(
      order([
        phone('1tb', { storage: '1TB' }),
        phone('256', { storage: '256GB' }),
        phone('used-80', { batteryHealth: 80 }),
        phone('new', { category: 'PHONE_NEW', batteryHealth: null }),
        phone('used-95', { batteryHealth: 95 }),
        phone('512', { storage: '512GB' }),
      ]),
    ).toEqual(['new', 'used-95', 'used-80', '256', '512', '1tb']);
  });

  it('รุ่นนอกแคตตาล็อกต่อท้าย · เลขรุ่นมากก่อน', () => {
    expect(
      order([
        phone('x8', { brand: 'Xphone', model: 'X8' }),
        phone('13', { model: 'iPhone 13' }),
        phone('x10', { brand: 'Xphone', model: 'X10' }),
      ]),
    ).toEqual(['13', 'x10', 'x8']);
  });
});

describe('ตัวช่วยอื่น', () => {
  it('storageInGb อ่าน GB/TB · อ่านไม่ได้ = null', () => {
    expect(storageInGb('128GB')).toBe(128);
    expect(storageInGb('1 TB')).toBe(1024);
    expect(storageInGb(null)).toBeNull();
    expect(storageInGb('ไม่ทราบ')).toBeNull();
  });

  it('productGroupKey แยกตามรุ่น ความจุ และสภาพ', () => {
    expect(productGroupKey(phone('a'))).toBe(productGroupKey(phone('b', { color: 'Pink' })));
    expect(productGroupKey(phone('a'))).not.toBe(productGroupKey(phone('c', { storage: '256GB' })));
    expect(productGroupKey(phone('a'))).not.toBe(productGroupKey(phone('d', { category: 'PHONE_NEW' })));
  });

  it('matchesCondition แยก มือ 1 / มือ 2 / แท็บเล็ต', () => {
    expect(matchesCondition(phone('a'), 'USED')).toBe(true);
    expect(matchesCondition(phone('a'), 'NEW')).toBe(false);
    expect(matchesCondition(phone('t', { category: 'TABLET' }), 'TABLET')).toBe(true);
    expect(matchesCondition(phone('a'), 'ALL')).toBe(true);
  });

  it('imeiTail = 4 ตัวท้าย', () => {
    expect(imeiTail('350000000000417')).toBe('0417');
    expect(imeiTail('  ')).toBeNull();
  });
});

describe('matchesProductQuery — ค้นในเครื่องที่โหลดมาแล้ว', () => {
  const pink = phone('p', { model: 'iPhone 15 Pro Max', color: 'Pink', imeiSerial: '356789000000417' });

  it('ทุกคำต้องเจอ ไม่สนตัวพิมพ์', () => {
    expect(matchesProductQuery(pink, '15 pro max')).toBe(true);
    expect(matchesProductQuery(pink, '15 pro mini')).toBe(false);
  });

  it('ชื่อสีภาษาไทยของสีอังกฤษ · IMEI 4 ตัวท้าย · สภาพ · สาขา', () => {
    expect(matchesProductQuery(pink, 'ชมพู')).toBe(true);
    expect(matchesProductQuery(pink, '0417')).toBe(true);
    expect(matchesProductQuery(pink, 'มือ 2')).toBe(true);
    expect(matchesProductQuery(pink, 'ลพบุรี')).toBe(true);
  });

  it('คำค้นว่าง = ผ่านทุกเครื่อง', () => {
    expect(matchesProductQuery(pink, '   ')).toBe(true);
  });
});

describe('contractPrice — ตรงกับราคาที่ใช้คิดสัญญา', () => {
  it('มีราคาผ่อน = ใช้ราคาผ่อน', () => {
    expect(contractPrice(phone('a', { installmentPrice: '12900', cashPrice: '11500' }))).toEqual({
      amount: 12900,
      isInstallment: true,
    });
  });

  it('ราคาผ่อน 0 = ถอยไปราคาเงินสด', () => {
    expect(contractPrice(phone('a', { installmentPrice: '0', cashPrice: '11500' }))).toEqual({
      amount: 11500,
      isInstallment: false,
    });
  });

  it('ไม่มีราคาเลย = null', () => {
    expect(contractPrice(phone('a'))).toEqual({ amount: null, isInstallment: false });
  });
});
