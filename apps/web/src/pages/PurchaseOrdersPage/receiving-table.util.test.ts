import { describe, expect, it } from 'vitest';
import { emptyAnglePhotos } from '@/constants/photo-angles';
import type { ReceivingUnitForm } from './types';
import { defaultChecklist } from './constants';
import {
  accessoryGroupState,
  buildGroups,
  duplicatePartners,
  filterTabs,
  footerTally,
  imeiGroups,
  matchesFilter,
  missingFields,
  nextTodoIndex,
  receivingGaps,
  receivingTotals,
  rowState,
  warrantyMonthsLeft,
} from './receiving-table.util';

const unit = (over: Partial<ReceivingUnitForm> = {}): ReceivingUnitForm => ({
  poItemId: 'line-new',
  label: 'Apple iPhone 18 Pro Max #1',
  category: 'PHONE_NEW',
  brand: 'Apple',
  model: 'iPhone 18 Pro Max',
  color: 'Black',
  storage: '256GB',
  imeiSerial: '',
  serialNumber: '',
  status: '',
  rejectReason: '',
  defectReason: '',
  failedItems: [],
  batteryHealth: '',
  warrantyExpired: null,
  warrantyExpireDate: '',
  hasBox: true,
  checklist: defaultChecklist.map((c) => ({ ...c, passed: true, note: '' })),
  sellingPrice: '',
  installmentPrice: '',
  financePrice: '',
  photos: [],
  anglePhotos: emptyAnglePhotos(),
  costPrice: '41234.56',
  ...over,
});

const done = (over: Partial<ReceivingUnitForm> = {}) =>
  unit({
    imeiSerial: '356789104472031',
    serialNumber: 'F2LXK9QW7P',
    status: 'PASS',
    deviceOrigin: 'THAI',
    sellingPrice: '52900',
    installmentPrice: '58900',
    ...over,
  });

const accessory = (over: Partial<ReceivingUnitForm> = {}) =>
  unit({
    poItemId: 'line-acc',
    category: 'ACCESSORY',
    accessoryType: 'ฟิล์มกระจก',
    model: 'iPhone 15 Pro',
    status: 'PASS',
    sellingPrice: '290',
    ...over,
  });

describe('rowState', () => {
  it('a phone with nothing scanned is todo', () => {
    expect(rowState(unit())).toBe('todo');
  });

  it('scanned but no result yet is issue (not todo)', () => {
    expect(rowState(unit({ imeiSerial: '356789104472031' }))).toBe('issue');
  });

  it('pass with every field filled is done', () => {
    expect(rowState(done())).toBe('done');
  });

  it('a duplicate IMEI keeps an otherwise complete row in issue', () => {
    expect(rowState(done(), true)).toBe('issue');
  });

  it('reject with the failed items picked is reject; without them it is issue', () => {
    expect(rowState(done({ status: 'REJECT', failedItems: ['SCREEN'] }))).toBe('reject');
    expect(rowState(done({ status: 'REJECT', failedItems: [] }))).toBe('issue');
  });

  it('a used phone needs battery, warranty and the warranty date before it is done', () => {
    const used = done({ category: 'PHONE_USED' });
    expect(rowState(used)).toBe('issue');
    expect(rowState({ ...used, batteryHealth: '89', warrantyExpired: true })).toBe('done');
    expect(rowState({ ...used, batteryHealth: '89', warrantyExpired: false })).toBe('issue');
    expect(
      rowState({
        ...used,
        batteryHealth: '89',
        warrantyExpired: false,
        warrantyExpireDate: '2027-03-14',
      }),
    ).toBe('done');
  });

  it('an accessory is never todo', () => {
    expect(rowState(accessory())).toBe('done');
    expect(rowState(accessory({ sellingPrice: '' }))).toBe('issue');
  });
});

describe('accessoryGroupState', () => {
  it('a short count needs a reason for the missing pieces', () => {
    const units = [accessory(), accessory({ status: 'REJECT' })];
    expect(accessoryGroupState(units, [0, 1])).toBe('issue');
    units[1] = accessory({ status: 'REJECT', defectReason: 'BOX_MISSING' });
    expect(accessoryGroupState(units, [0, 1])).toBe('done');
  });

  it('every piece rejected is reject', () => {
    const units = [accessory({ status: 'REJECT', defectReason: 'OTHER' })];
    expect(accessoryGroupState(units, [0])).toBe('reject');
  });
});

describe('buildGroups', () => {
  it('groups by order line in order of first appearance, with the kind of each line', () => {
    const units = [
      unit(),
      unit({
        poItemId: 'line-used',
        category: 'PHONE_USED',
        model: 'iPhone 15 Pro',
        color: 'Blue Titanium',
      }),
      unit(),
      accessory(),
    ];
    const groups = buildGroups(units);
    expect(groups.map((g) => [g.kind, g.indices])).toEqual([
      ['new', [0, 2]],
      ['used', [1]],
      ['accessory', [3]],
    ]);
    expect(groups[0].title).toContain('iPhone 18 Pro Max · 256GB · Black');
  });
});

describe('duplicatePartners', () => {
  it('points each duplicate at its partner and ignores rejected units', () => {
    const units = [
      done(),
      done({ serialNumber: 'X2' }),
      done({ imeiSerial: '353912110845203' }),
      done({ status: 'REJECT', failedItems: ['SCREEN'] }),
    ];
    const dup = duplicatePartners(units);
    expect([...dup.entries()]).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it('matches case-insensitively and ignores blank IMEIs', () => {
    const dup = duplicatePartners([
      unit({ imeiSerial: 'abc' }),
      unit({ imeiSerial: ' ABC ' }),
      unit(),
      unit(),
    ]);
    expect(dup.get(1)).toBe(0);
    expect(dup.has(2)).toBe(false);
  });
});

describe('imeiGroups', () => {
  it('splits 15 digits 2-6-6-1', () => {
    expect(imeiGroups('356789104472031')).toEqual(['35', '678910', '447203', '1']);
  });

  it('anything else is null', () => {
    expect(imeiGroups('35678910447203')).toBeNull();
    expect(imeiGroups('F2LXK9QW7P')).toBeNull();
  });
});

describe('warrantyMonthsLeft', () => {
  it('counts whole months, rounding down', () => {
    expect(warrantyMonthsLeft('2027-03-14', '2026-12-03')).toBe(3);
    expect(warrantyMonthsLeft('2027-03-02', '2026-12-03')).toBe(2);
    expect(warrantyMonthsLeft('2026-12-20', '2026-12-03')).toBe(0);
  });

  it('past or malformed dates are null', () => {
    expect(warrantyMonthsLeft('2026-11-30', '2026-12-03')).toBeNull();
    expect(warrantyMonthsLeft('', '2026-12-03')).toBeNull();
  });
});

describe('matchesFilter', () => {
  it('ยังไม่ครบ shows todo and issue; ไม่ผ่าน shows reject', () => {
    expect(matchesFilter('todo', 'issue')).toBe(true);
    expect(matchesFilter('issue', 'issue')).toBe(true);
    expect(matchesFilter('done', 'issue')).toBe(false);
    expect(matchesFilter('reject', 'reject')).toBe(true);
    expect(matchesFilter('done', 'all')).toBe(true);
  });
});

describe('filterTabs', () => {
  const labels = (units: ReceivingUnitForm[], dups = new Map<number, number>()) =>
    filterTabs(buildGroups(units), units, dups).map((t) => t.label);

  it('counts phones only when the list has no accessories', () => {
    const units = [unit(), done(), done({ status: 'REJECT', failedItems: ['SCREEN'] })];
    expect(labels(units)).toEqual(['ทั้งหมด 3 เครื่อง', 'ยังไม่ครบ 1', 'ไม่ผ่าน 1']);
  });

  // เจ้าของเจอบนจอจริง 3/12: "ทั้งหมด 3 เครื่อง" แต่ "ยังไม่ครบ 4" — ตัวนับย่อยนับแถวกลุ่มอุปกรณ์ด้วย ตัวรวมไม่นับ
  it('counts every table row the same way once accessories are in the list', () => {
    const units = [unit(), unit(), unit(), accessory({ status: 'REJECT' })];
    expect(labels(units)).toEqual(['ทั้งหมด 4 รายการ', 'ยังไม่ครบ 4', 'ไม่ผ่าน 0']);
  });

  it('never shows a sub-count bigger than the total', () => {
    const units = [
      unit(),
      done({ status: 'REJECT', failedItems: ['SCREEN'] }),
      accessory(),
      accessory({ poItemId: 'line-acc-2', accessoryType: 'เคส', status: 'REJECT', defectReason: 'OTHER' }),
    ];
    const tabs = filterTabs(buildGroups(units), units, new Map());
    const n = (label: string) => Number(label.match(/\d+/)![0]);
    expect(tabs.map((t) => t.value)).toEqual(['all', 'issue', 'reject']);
    expect(n(tabs[0].label)).toBe(4);
    expect(n(tabs[1].label) + n(tabs[2].label)).toBeLessThanOrEqual(n(tabs[0].label));
    expect(tabs[2].label).toBe('ไม่ผ่าน 2');
  });

  it('a duplicate IMEI counts as ยังไม่ครบ', () => {
    const units = [done(), done()];
    expect(labels(units, duplicatePartners(units))).toEqual([
      'ทั้งหมด 2 เครื่อง',
      'ยังไม่ครบ 2',
      'ไม่ผ่าน 0',
    ]);
  });
});

describe('nextTodoIndex', () => {
  it('finds the next unscanned phone, wrapping around', () => {
    const units = [unit(), done(), unit(), accessory()];
    expect(nextTodoIndex(units, 0)).toBe(2);
    expect(nextTodoIndex(units, 2)).toBe(0);
    expect(nextTodoIndex([done(), accessory()], 0)).toBeNull();
  });
});

describe('receivingTotals', () => {
  it('passed used phones wait for photos, the rest go on sale', () => {
    const units = [
      done(),
      done({
        imeiSerial: '353912110845203',
        category: 'PHONE_USED',
        batteryHealth: '89',
        warrantyExpired: true,
      }),
      done({ imeiSerial: '353912110845211', status: 'REJECT', failedItems: ['SCREEN'] }),
      unit(),
      accessory(),
    ];
    expect(receivingTotals(units, new Map())).toEqual({
      readyForSale: 2,
      pendingPhotos: 1,
      rejected: 1,
      incomplete: 1,
      passed: 3,
    });
  });
});

describe('missingFields', () => {
  it('an unscanned phone is one gap: ยังไม่สแกน on the IMEI cell', () => {
    expect(missingFields(unit())).toEqual([{ field: 'imei', label: 'ยังไม่สแกน' }]);
  });

  it('a duplicate IMEI points at the IMEI cell', () => {
    expect(missingFields(done(), true)).toEqual([{ field: 'imei', label: 'IMEI ซ้ำ' }]);
  });

  it('a used phone without a warranty answer stops there (prices follow the warranty)', () => {
    const used = done({ category: 'PHONE_USED', sellingPrice: '', installmentPrice: '' });
    expect(missingFields(used).map((m) => m.label)).toEqual(['แบต %', 'ประกันศูนย์']);
    expect(
      missingFields({ ...used, batteryHealth: '89', warrantyExpired: false }).map((m) => m.label),
    ).toEqual(['วันหมดประกัน', 'ราคาเงินสด', 'ราคาผ่อน']);
  });

  it('every passed phone must pick เครื่องไทย/เครื่องนอก — between แบต % and ประกันศูนย์ (owner 4/12)', () => {
    expect(missingFields(done({ deviceOrigin: '' }))).toEqual([
      { field: 'origin', label: 'ไทย/นอก' },
    ]);
    expect(missingFields(done({ deviceOrigin: undefined })).map((m) => m.field)).toEqual([
      'origin',
    ]);
    expect(missingFields(done({ deviceOrigin: 'IMPORTED' }))).toEqual([]);
    const used = done({ category: 'PHONE_USED', deviceOrigin: '' });
    expect(missingFields(used).map((m) => m.field)).toEqual(['battery', 'origin', 'warranty']);
    expect(rowState(done({ deviceOrigin: '' }))).toBe('issue');
    // ไม่ผ่าน = ไม่เข้าคลัง ไม่ต้องเลือก
    expect(
      missingFields(done({ deviceOrigin: '', status: 'REJECT', failedItems: ['SCREEN'] })),
    ).toEqual([]);
  });

  it('a reject needs the failed items, then the detail for อื่น ๆ — never prices', () => {
    expect(missingFields(done({ status: 'REJECT', sellingPrice: '' }))).toEqual([
      { field: 'failed', label: 'ข้อที่ไม่ผ่าน' },
    ]);
    expect(missingFields(done({ status: 'REJECT', failedItems: ['OTHER'] }))).toEqual([
      { field: 'detail', label: 'รายละเอียด' },
    ]);
    expect(missingFields(done({ status: 'REJECT', failedItems: ['SCREEN'] }))).toEqual([]);
  });

  it('agrees with rowState: no gaps exactly when the row is done or reject', () => {
    const rows = [
      done(),
      done({ status: 'REJECT', failedItems: ['SCREEN'] }),
      done({ sellingPrice: '' }),
      unit({ serialNumber: 'X' }),
    ];
    rows.forEach((u) => {
      const st = rowState(u);
      expect(missingFields(u).length === 0).toBe(st === 'done' || st === 'reject');
    });
  });
});

describe('receivingGaps', () => {
  it('lists each incomplete row once, in order, with an accessory group as one entry', () => {
    const units = [
      done(),
      done(),
      unit({
        poItemId: 'line-used',
        category: 'PHONE_USED',
        imeiSerial: '353912110845229',
        serialNumber: 'G6',
        status: 'PASS',
      }),
      unit(),
      accessory({ sellingPrice: '' }),
      accessory({ sellingPrice: '' }),
    ];
    const gaps = receivingGaps(
      units,
      new Map([
        [0, 1],
        [1, 0],
      ]),
    );
    expect(gaps.map((g) => g.text)).toEqual([
      'เครื่องที่ 1 IMEI ซ้ำ',
      'เครื่องที่ 2 IMEI ซ้ำ',
      'เครื่องที่ 3 แบต % · ไทย/นอก · ประกันศูนย์',
      'เครื่องที่ 4 ยังไม่สแกน',
      'ฟิล์มกระจก ราคา',
    ]);
    expect(gaps[4]).toMatchObject({ idx: 4, field: 'cash' });
    expect(gaps.map((g) => g.target)).toEqual([
      'เครื่องที่ 1',
      'เครื่องที่ 2',
      'เครื่องที่ 3',
      'เครื่องที่ 4',
      'ฟิล์มกระจก',
    ]);
  });
});

describe('footerTally', () => {
  it('counts phones by result and accessories as received/ordered', () => {
    const units = [
      unit({ status: 'PASS' }),
      unit({ status: 'PASS' }),
      unit({ status: 'REJECT' }),
      unit({ status: '' }),
      unit({ category: 'ACCESSORY', poItemId: 'acc', status: 'PASS' }),
      unit({ category: 'ACCESSORY', poItemId: 'acc', status: 'REJECT' }),
    ];
    expect(footerTally(units)).toBe('ผ่าน 2 · ไม่ผ่าน 1 · อุปกรณ์ 1/2');
  });

  it('leaves the accessory part out when the list has none', () => {
    expect(footerTally([unit({ status: 'PASS' })])).toBe('ผ่าน 1 · ไม่ผ่าน 0');
  });
});
