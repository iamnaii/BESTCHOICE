/** หนึ่งรุ่นจาก GET /api/shop/models — `newCount` / `usedCount` ไม่มีใน API รุ่นเก่า */
export interface ModelOption {
  model: string;
  count: number;
  newCount?: number;
  usedCount?: number;
}

type Condition = 'NEW' | 'USED' | undefined;

/** จำนวนเครื่องของรุ่นในประเภทที่เลือก · API รุ่นเก่าไม่มีจำนวนแยก → ใช้ยอดรวม */
function countIn(option: ModelOption, condition: Condition): number {
  if (condition === 'NEW') return option.newCount ?? option.count;
  if (condition === 'USED') return option.usedCount ?? option.count;
  return option.count;
}

/**
 * ตัวเลือกของดรอปดาวน์ "รุ่น": เฉพาะรุ่นที่มีของในประเภทที่เลือก (มือ 1 / มือ 2 — เจ้าของ 2026-11-30)
 * ตัวเลขนับตามประเภทนั้น · ลำดับตาม API (รุ่นใหม่ → เก่า) · รุ่นที่เลือกอยู่ยังอยู่แม้ไม่มีของ
 * (ดรอปดาวน์ต้องแสดงค่าที่เลือกได้ — ปกติ `clearModelWithoutStock` ล้างไปก่อนแล้ว)
 * รุ่นที่เลือกแต่ไม่อยู่ในรายชื่อเลย (หมดทั้งร้าน) → ต่อท้ายเป็น `X (0)` แทนการตกเป็น "ทุกรุ่น"
 */
export function modelOptionsFor(
  models: ModelOption[],
  condition: Condition,
  selected?: string,
): Array<{ model: string; count: number }> {
  const options = models
    .map((m) => ({ model: m.model, count: countIn(m, condition) }))
    .filter((m) => m.count > 0 || m.model === selected);
  if (selected && !models.some((m) => m.model === selected)) {
    options.push({ model: selected, count: 0 });
  }
  return options;
}

/**
 * เปลี่ยนประเภทเครื่องแล้วรุ่นที่เลือกไม่มีของในประเภทใหม่ → ล้างรุ่น (ไม่งั้นได้หน้าว่าง)
 * ไม่ได้เปลี่ยนประเภท / ไม่ได้เลือกรุ่น / ยังไม่รู้รายชื่อรุ่น → คืนค่าเดิม
 */
export function clearModelWithoutStock<T extends { condition?: 'NEW' | 'USED'; model?: string }>(
  next: T,
  previous: { condition?: 'NEW' | 'USED'; model?: string },
  models: ModelOption[] | undefined,
): T {
  if (!models || !next.model || next.condition === previous.condition) return next;
  const option = models.find((m) => m.model === next.model);
  if (option && countIn(option, next.condition) > 0) return next;
  return { ...next, model: undefined };
}
