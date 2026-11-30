import { describe, expect, it } from 'vitest';
import { clearModelWithoutStock, modelOptionsFor, type ModelOption } from './model-options';

const MODELS: ModelOption[] = [
  { model: 'iPhone 17 Pro', count: 2, newCount: 2, usedCount: 0 },
  { model: 'iPhone 16', count: 4, newCount: 1, usedCount: 3 },
  { model: 'iPhone 15', count: 9, newCount: 0, usedCount: 9 },
];

describe('modelOptionsFor', () => {
  it('รุ่นที่เลือกไม่อยู่ในรายชื่อเลย (หมดสต็อกทุกประเภท) → ต่อท้ายเป็น 0 ไม่ซ้ำ', () => {
    expect(modelOptionsFor(MODELS, undefined, 'iPhone 12').at(-1)).toEqual({
      model: 'iPhone 12',
      count: 0,
    });
    const present = modelOptionsFor(MODELS, 'NEW', 'iPhone 15');
    expect(present.filter((m) => m.model === 'iPhone 15')).toHaveLength(1);
    expect(modelOptionsFor(MODELS, undefined)).toHaveLength(3);
  });

  it('ไม่เลือกประเภท → ทุกรุ่น ตัวเลขรวม ลำดับตาม API', () => {
    expect(modelOptionsFor(MODELS, undefined)).toEqual([
      { model: 'iPhone 17 Pro', count: 2 },
      { model: 'iPhone 16', count: 4 },
      { model: 'iPhone 15', count: 9 },
    ]);
  });

  it('มือ 1 → เฉพาะรุ่นที่มีมือ 1 · ตัวเลขนับมือ 1', () => {
    expect(modelOptionsFor(MODELS, 'NEW')).toEqual([
      { model: 'iPhone 17 Pro', count: 2 },
      { model: 'iPhone 16', count: 1 },
    ]);
  });

  it('มือ 2 → เฉพาะรุ่นที่มีมือ 2 · ตัวเลขนับมือ 2', () => {
    expect(modelOptionsFor(MODELS, 'USED')).toEqual([
      { model: 'iPhone 16', count: 3 },
      { model: 'iPhone 15', count: 9 },
    ]);
  });

  it('รุ่นที่เลือกอยู่ยังอยู่ในรายการแม้ไม่มีของในประเภทนั้น (ดรอปดาวน์ต้องแสดงค่าที่เลือก)', () => {
    expect(modelOptionsFor(MODELS, 'USED', 'iPhone 17 Pro')).toEqual([
      { model: 'iPhone 17 Pro', count: 0 },
      { model: 'iPhone 16', count: 3 },
      { model: 'iPhone 15', count: 9 },
    ]);
  });

  it('API รุ่นเก่า (ไม่มี newCount / usedCount) → ใช้ count ไม่ตัดรุ่น', () => {
    const legacy: ModelOption[] = [{ model: 'iPhone 15', count: 3 }];
    expect(modelOptionsFor(legacy, 'NEW')).toEqual([{ model: 'iPhone 15', count: 3 }]);
  });
});

describe('clearModelWithoutStock', () => {
  it('เปลี่ยนเป็นมือ 2 แล้วรุ่นที่เลือกไม่มีมือ 2 → ล้างรุ่น', () => {
    const next = clearModelWithoutStock(
      { condition: 'USED' as const, model: 'iPhone 17 Pro', search: 'x' },
      { condition: undefined, model: 'iPhone 17 Pro' },
      MODELS,
    );
    expect(next).toEqual({ condition: 'USED', model: undefined, search: 'x' });
  });

  it('รุ่นยังมีของในประเภทใหม่ → คงรุ่น (คืน object เดิม)', () => {
    const requested = { condition: 'NEW' as const, model: 'iPhone 16' };
    expect(
      clearModelWithoutStock(requested, { condition: 'USED', model: 'iPhone 16' }, MODELS),
    ).toBe(requested);
  });

  it('ไม่ได้เปลี่ยนประเภท / ไม่มีรุ่น / ยังไม่รู้รายชื่อรุ่น → ไม่แตะ', () => {
    const sameCondition = { condition: 'USED' as const, model: 'iPhone 17 Pro' };
    expect(clearModelWithoutStock(sameCondition, { condition: 'USED' }, MODELS)).toBe(
      sameCondition,
    );
    const noModel = { condition: 'USED' as const };
    expect(clearModelWithoutStock(noModel, { condition: 'NEW' }, MODELS)).toBe(noModel);
    const unknown = { condition: 'USED' as const, model: 'iPhone 17 Pro' };
    expect(clearModelWithoutStock(unknown, { condition: 'NEW' }, undefined)).toBe(unknown);
  });

  it('รุ่นที่ไม่อยู่ในรายชื่อเลย (หมดทุกประเภท) + เปลี่ยนประเภท → ล้างรุ่น', () => {
    const next = clearModelWithoutStock(
      { condition: 'NEW' as const, model: 'iPhone 12' },
      { condition: undefined },
      MODELS,
    );
    expect(next.model).toBeUndefined();
  });

  it('API รุ่นเก่า → ไม่ล้าง (ไม่รู้จำนวนแยกประเภท)', () => {
    const requested = { condition: 'USED' as const, model: 'iPhone 15' };
    expect(
      clearModelWithoutStock(requested, { condition: 'NEW' }, [{ model: 'iPhone 15', count: 3 }]),
    ).toBe(requested);
  });
});
