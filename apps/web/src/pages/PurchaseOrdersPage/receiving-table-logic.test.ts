import { describe, it, expect } from 'vitest';
import { emptyAnglePhotos } from '@/constants/photo-angles';
import type { ReceivingUnitForm } from './types';
import { defaultChecklist, failChips } from './constants';
import {
  applyFailedItems,
  defectFromFailedItems,
  failedItemLabels,
  rejectReasonText,
  setUnitStatus,
  toggleFailedItem,
} from './receiving-flow.util';
import {
  reconcileTemplates,
  templateLookupQuery,
  uniqueLookupQueries,
  unitEditedKeys,
} from './receiving-price.util';
import { buildReceivingItemData } from './receiving-item';

// ตรวจรับเป็นตาราง (เจ้าของ 3/12): ผ่าน = ไม่ต้องติ๊ก · ไม่ผ่าน = เลือกข้อที่ไม่ผ่าน · 3 ราคาขึ้นเองตามราคากลาง

const usedPhone = (over: Partial<ReceivingUnitForm> = {}): ReceivingUnitForm => ({
  poItemId: 'line-1',
  label: 'Apple iPhone 15 Black 128GB #1',
  category: 'PHONE_USED',
  brand: 'Apple',
  model: 'iPhone 15',
  color: 'Black',
  storage: '128GB',
  deviceOrigin: 'THAI',
  imeiSerial: '356000000090601',
  serialNumber: 'QASN0906A',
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
  costPrice: '14500',
  ...over,
});

const failedChecklistItems = (u: ReceivingUnitForm) =>
  u.checklist.filter((c) => !c.passed).map((c) => c.item);

describe('failChips', () => {
  it('every chip that maps to a checklist item names one that exists', () => {
    const items = new Set(defaultChecklist.map((c) => c.item));
    for (const chip of failChips)
      if (chip.checklistItem) expect(items.has(chip.checklistItem)).toBe(true);
  });

  it('keys are unique', () => {
    expect(new Set(failChips.map((c) => c.key)).size).toBe(failChips.length);
  });
});

describe('picking the items that failed', () => {
  it('the most serious defect wins as the main reason', () => {
    expect(defectFromFailedItems([])).toBe('');
    expect(defectFromFailedItems(['BODY'])).toBe('COSMETIC');
    expect(defectFromFailedItems(['BODY', 'SCREEN'])).toBe('SCREEN');
    expect(defectFromFailedItems(['SCREEN', 'IMEI_BLOCKED', 'DOA'])).toBe('DOA');
    expect(defectFromFailedItems(['CAMERA'])).toBe('OTHER');
  });

  it('marks the mapped checklist items failed and keeps chip order regardless of click order', () => {
    const u = applyFailedItems(usedPhone({ status: 'REJECT' }), [
      'CAMERA',
      'SCREEN',
      'WRONG_MODEL',
    ]);
    expect(u.failedItems).toEqual(['SCREEN', 'CAMERA', 'WRONG_MODEL']);
    expect(u.defectReason).toBe('WRONG_MODEL');
    expect(failedChecklistItems(u)).toEqual(['สภาพหน้าจอ', 'กล้องหน้า/หลัง']);
  });

  it('toggling a chip off puts its checklist item back to passed', () => {
    let u = toggleFailedItem(usedPhone({ status: 'REJECT' }), 'SCREEN');
    u = toggleFailedItem(u, 'CHARGING');
    expect(u.defectReason).toBe('SCREEN');
    u = toggleFailedItem(u, 'SCREEN');
    expect(u.failedItems).toEqual(['CHARGING']);
    expect(u.defectReason).toBe('BATTERY');
    expect(failedChecklistItems(u)).toEqual(['ชาร์จเข้า']);
  });

  it('switching to ผ่าน clears every failed item, the reason and the typed detail', () => {
    const rejected = {
      ...applyFailedItems(usedPhone({ status: 'REJECT' }), ['SCREEN', 'OTHER']),
      rejectReason: 'ฝาหลังบวม',
    };
    const passed = setUnitStatus(rejected, 'PASS');
    expect(passed).toMatchObject({
      status: 'PASS',
      failedItems: [],
      defectReason: '',
      rejectReason: '',
    });
    expect(failedChecklistItems(passed)).toEqual([]);
  });

  it('switching to ไม่ผ่าน keeps what was already picked', () => {
    const u = applyFailedItems(usedPhone({ status: 'REJECT' }), ['SCREEN']);
    expect(setUnitStatus({ ...u, status: '' }, 'REJECT').failedItems).toEqual(['SCREEN']);
  });

  it('an accessory has no checklist: ผ่าน just clears the reason', () => {
    const acc = usedPhone({
      category: 'ACCESSORY',
      checklist: [],
      status: 'REJECT',
      defectReason: 'OTHER',
      rejectReason: 'ขาด 2 ชิ้น',
    });
    expect(setUnitStatus(acc, 'PASS')).toMatchObject({
      status: 'PASS',
      defectReason: '',
      rejectReason: '',
    });
  });

  it('the reason sent to the system lists the items then the detail', () => {
    const u = {
      ...applyFailedItems(usedPhone({ status: 'REJECT' }), ['SCREEN', 'OTHER']),
      rejectReason: ' ฝาหลังบวม ',
    };
    expect(failedItemLabels(u)).toEqual(['จอแตก / มีรอย', 'อื่น ๆ']);
    expect(rejectReasonText(u)).toBe('จอแตก / มีรอย · อื่น ๆ · ฝาหลังบวม');
    expect(rejectReasonText(applyFailedItems(usedPhone({ status: 'REJECT' }), ['DOA']))).toBe(
      'เปิดไม่ติด (DOA)',
    );
  });
});

describe('buildReceivingItemData — table rules', () => {
  it('a passed used phone sends all 13 checklist items as passed with the three prices', () => {
    const out = buildReceivingItemData(
      usedPhone({
        status: 'PASS',
        batteryHealth: '88',
        warrantyExpired: true,
        sellingPrice: '17900',
        installmentPrice: '19900',
        financePrice: '21900',
      }),
    );
    expect(out.checklistResults).toHaveLength(13);
    expect(out.checklistResults?.every((c) => c.passed)).toBe(true);
    expect(out).toMatchObject({
      sellingPrice: 17900,
      installmentPrice: 19900,
      financePrice: 21900,
      warrantyExpired: true,
    });
    expect(out.warrantyExpireDate).toBeUndefined();
    expect(out).not.toHaveProperty('shopWarrantyDays');
    expect(out).not.toHaveProperty('warrantyTerms');
  });

  it('GFIN is optional: empty or zero is left out (the server fills it from the price template)', () => {
    const base = usedPhone({
      status: 'PASS',
      batteryHealth: '88',
      warrantyExpired: true,
      sellingPrice: '17900',
      installmentPrice: '19900',
    });
    expect(buildReceivingItemData(base).financePrice).toBeUndefined();
    expect(buildReceivingItemData({ ...base, financePrice: '0' }).financePrice).toBeUndefined();
  });

  it('a rejected phone sends the composed reason, the main defect and which checklist items failed, never prices', () => {
    const u = {
      ...applyFailedItems(
        usedPhone({ status: 'REJECT', sellingPrice: '17900', financePrice: '21900' }),
        ['SCREEN', 'CAMERA'],
      ),
      rejectReason: 'มีรอยร้าว',
    };
    const out = buildReceivingItemData(u);
    expect(out).toMatchObject({
      status: 'REJECT',
      defectReason: 'SCREEN',
      rejectReason: 'จอแตก / มีรอย · กล้องเสีย · มีรอยร้าว',
    });
    expect(out.checklistResults?.filter((c) => !c.passed).map((c) => c.item)).toEqual([
      'สภาพหน้าจอ',
      'กล้องหน้า/หลัง',
    ]);
    expect(out.sellingPrice).toBeUndefined();
    expect(out.financePrice).toBeUndefined();
    expect(out.batteryHealth).toBeUndefined();
  });

  it('a used phone that still has warranty sends the date, an unanswered one never says "expired"', () => {
    const passed = usedPhone({
      status: 'PASS',
      batteryHealth: '90',
      warrantyExpired: false,
      warrantyExpireDate: '2027-03-12',
      sellingPrice: '1',
      installmentPrice: '1',
    });
    expect(buildReceivingItemData(passed)).toMatchObject({
      warrantyExpired: false,
      warrantyExpireDate: '2027-03-12',
    });
    expect(buildReceivingItemData({ ...passed, warrantyExpired: null }).warrantyExpired).toBe(
      false,
    );
  });
});

const TEMPLATE = { cash: '17900', bc: '19900', finance: '21900' };
const OTHER_TEMPLATE = { cash: '15900', bc: '17900', finance: '' };

describe('templateLookupQuery', () => {
  it('uses the same key as the add-device page', () => {
    const q = templateLookupQuery(usedPhone({ warrantyExpired: true }));
    expect(Object.fromEntries(new URLSearchParams(q!))).toEqual({
      brand: 'Apple',
      model: 'iPhone 15',
      category: 'PHONE_USED',
      deviceOrigin: 'THAI',
      storage: '128GB',
      hasWarranty: 'false',
    });
    expect(
      new URLSearchParams(templateLookupQuery(usedPhone({ warrantyExpired: false }))!).get(
        'hasWarranty',
      ),
    ).toBe('true');
  });

  it('waits for the used-phone warranty answer, skips accessories and units with no model', () => {
    expect(templateLookupQuery(usedPhone())).toBeNull();
    expect(
      templateLookupQuery(usedPhone({ category: 'ACCESSORY', warrantyExpired: true })),
    ).toBeNull();
    expect(templateLookupQuery(usedPhone({ model: '', warrantyExpired: true }))).toBeNull();
  });

  it('a new phone has no warranty part and an unset origin is UNSPECIFIED', () => {
    const params = new URLSearchParams(
      templateLookupQuery(usedPhone({ category: 'PHONE_NEW', deviceOrigin: '' }))!,
    );
    expect(params.get('hasWarranty')).toBeNull();
    expect(params.get('deviceOrigin')).toBe('UNSPECIFIED');
  });

  it('asks once per key', () => {
    const a = usedPhone({ warrantyExpired: true });
    expect(uniqueLookupQueries([a, { ...a }, usedPhone()])).toEqual([templateLookupQuery(a)]);
  });
});

describe('reconcileTemplates', () => {
  const ready = usedPhone({ warrantyExpired: true });
  const key = templateLookupQuery(ready)!;

  it('fills every unit on the same key and remembers which template it used', () => {
    const [a, b] = reconcileTemplates([ready, { ...ready }], new Map([[key, TEMPLATE]]));
    for (const u of [a, b]) {
      expect(u).toMatchObject({
        sellingPrice: '17900',
        installmentPrice: '19900',
        financePrice: '21900',
        templateKey: key,
      });
      expect(u.templatePrices).toEqual(TEMPLATE);
    }
  });

  it('returns the same array when nothing changes (no effect loop)', () => {
    const units = reconcileTemplates([ready], new Map([[key, TEMPLATE]]));
    expect(reconcileTemplates(units, new Map([[key, TEMPLATE]]))).toBe(units);
    const waiting = [usedPhone()];
    expect(reconcileTemplates(waiting, new Map())).toBe(waiting);
  });

  it('keeps a price the user edited when the template changes, moves the untouched ones', () => {
    const [filled] = reconcileTemplates([ready], new Map([[key, TEMPLATE]]));
    const edited = { ...filled, sellingPrice: '16500' };
    expect(unitEditedKeys(edited)).toEqual(['cash']);
    const moved = { ...edited, deviceOrigin: 'IMPORTED' };
    const movedKey = templateLookupQuery(moved)!;
    const [out] = reconcileTemplates(
      [moved],
      new Map([
        [key, TEMPLATE],
        [movedKey, OTHER_TEMPLATE],
      ]),
    );
    expect(out).toMatchObject({
      sellingPrice: '16500',
      installmentPrice: '17900',
      financePrice: '',
      templateKey: movedKey,
    });
  });

  it('clears the old automatic prices while the new key is still loading', () => {
    const [filled] = reconcileTemplates([ready], new Map([[key, TEMPLATE]]));
    const [out] = reconcileTemplates(
      [{ ...filled, warrantyExpired: false }],
      new Map([[key, TEMPLATE]]),
    );
    expect(out).toMatchObject({
      sellingPrice: '',
      installmentPrice: '',
      financePrice: '',
      templatePrices: null,
    });
  });

  it('no template found leaves the fields for the user to type', () => {
    const [out] = reconcileTemplates([ready], new Map([[key, null]]));
    expect(out).toMatchObject({ sellingPrice: '', templatePrices: null, templateKey: key });
  });

  it('a unit that loses its key (warranty answer cleared) drops the automatic prices only', () => {
    const [filled] = reconcileTemplates([ready], new Map([[key, TEMPLATE]]));
    const [out] = reconcileTemplates(
      [{ ...filled, installmentPrice: '20500', warrantyExpired: null }],
      new Map(),
    );
    expect(out).toMatchObject({
      sellingPrice: '',
      installmentPrice: '20500',
      financePrice: '',
      templatePrices: null,
      templateKey: null,
    });
  });
});
