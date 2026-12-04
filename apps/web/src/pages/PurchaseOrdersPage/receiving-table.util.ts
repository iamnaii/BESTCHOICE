// ตรวจรับเป็นตาราง (เจ้าของ 3/12 · แบบรอบ 8): ตัวช่วยล้วนของตาราง — สถานะแถว · กลุ่มตามรายการสั่ง ·
// IMEI ซ้ำ · การแบ่งกลุ่มเลข IMEI · เดือนประกันที่เหลือ · ตัวกรอง ไม่มี React ในไฟล์นี้
import { colorDisplayName } from '@installment/shared';
import type { ReceivingUnitForm } from './types';
import { failChips } from './constants';
import {
  hasDeviceOrigin,
  isAccessoryUnit,
  isUsedUnit,
  unitGroupKey,
  unitHint,
  unitTitle,
} from './receiving-flow.util';

/** todo = ยังไม่สแกน · done = ครบ · issue = ยังไม่ครบ / ซ้ำ · reject = ไม่ผ่าน (กรอกครบแล้ว) */
export type RowState = 'todo' | 'done' | 'issue' | 'reject';

const blank = (s: string | undefined) => !s || s.trim() === '';

/** สถานะของเครื่องหนึ่งแถว — อุปกรณ์เสริมไม่มี "ยังไม่สแกน" (รับเป็นจำนวน) */
export function rowState(u: ReceivingUnitForm, isDuplicate = false): RowState {
  if (!isAccessoryUnit(u) && u.status === '' && blank(u.imeiSerial) && blank(u.serialNumber))
    return 'todo';
  const hint = unitHint(u);
  if (u.status === 'REJECT' && !hint) return 'reject';
  if (u.status === 'PASS' && !hint && !isDuplicate) return 'done';
  return 'issue';
}

/** สถานะรวมของกลุ่มอุปกรณ์เสริม (หนึ่งแถวต่อกลุ่ม) */
export function accessoryGroupState(units: ReceivingUnitForm[], indices: number[]): RowState {
  if (indices.some((i) => unitHint(units[i]))) return 'issue';
  return indices.every((i) => units[i].status === 'REJECT') ? 'reject' : 'done';
}

export type GroupKind = 'new' | 'used' | 'accessory';

export interface ReceivingGroup {
  key: string;
  kind: GroupKind;
  /** ลำดับเครื่องในรายการ (เรียงตามลำดับเดิม) */
  indices: number[];
  /** "iPhone 15 Pro · 256GB · Blue Titanium (สีน้ำเงินไทเทเนียม)" / ชื่ออุปกรณ์ */
  title: string;
}

export const groupKindOf = (u: ReceivingUnitForm): GroupKind =>
  isAccessoryUnit(u) ? 'accessory' : isUsedUnit(u) ? 'used' : 'new';

export function groupTitle(u: ReceivingUnitForm): string {
  if (isAccessoryUnit(u)) return unitTitle(u).title;
  const parts = [u.model, u.storage, (u.color ? colorDisplayName(u.color) : '') ?? ''].filter(
    (s) => !blank(s),
  );
  return parts.length > 0 ? parts.join(' · ') : unitTitle(u).title;
}

/** กลุ่มละหนึ่งรายการสั่ง (หรือหนึ่งแถวในขั้นรายการ) เรียงตามลำดับที่เจอครั้งแรก */
export function buildGroups(units: ReceivingUnitForm[]): ReceivingGroup[] {
  const byKey = new Map<string, ReceivingGroup>();
  const out: ReceivingGroup[] = [];
  units.forEach((u, idx) => {
    const key = unitGroupKey(u);
    let g = byKey.get(key);
    if (!g) {
      g = { key, kind: groupKindOf(u), indices: [], title: groupTitle(u) };
      byKey.set(key, g);
      out.push(g);
    }
    g.indices.push(idx);
  });
  return out;
}

const imeiKey = (s: string) => s.trim().toLowerCase();

/**
 * IMEI ซ้ำในรายการนี้ — แผนที่ ลำดับเครื่อง → เครื่องแรกที่ใช้ IMEI เดียวกัน ("ซ้ำกับเครื่องที่ N")
 * นับเฉพาะเครื่องที่ยังไม่ "ไม่ผ่าน" (เครื่องไม่ผ่านไม่เข้าคลัง) · เครื่องแรกของคู่ชี้ไปเครื่องถัดไป
 */
export function duplicatePartners(units: ReceivingUnitForm[]): Map<number, number> {
  const seen = new Map<string, number[]>();
  units.forEach((u, idx) => {
    if (isAccessoryUnit(u) || u.status === 'REJECT') return;
    const key = imeiKey(u.imeiSerial);
    if (!key) return;
    seen.set(key, [...(seen.get(key) ?? []), idx]);
  });
  const out = new Map<number, number>();
  for (const list of seen.values()) {
    if (list.length < 2) continue;
    list.forEach((idx, i) => out.set(idx, i === 0 ? list[1] : list[0]));
  }
  return out;
}

/** IMEI 15 หลักแบ่ง 2-6-6-1 (รหัสรุ่น 8 หลักแรก · เลขเครื่อง 6 หลัก · เลขตรวจ) — ไม่ใช่ 15 หลัก = null */
export function imeiGroups(imei: string): [string, string, string, string] | null {
  const s = imei.trim();
  if (!/^\d{15}$/.test(s)) return null;
  return [s.slice(0, 2), s.slice(2, 8), s.slice(8, 14), s.slice(14)];
}

/**
 * เดือนประกันศูนย์ที่เหลือ (ปัดลง) นับจาก `today` ถึงวันหมด 'YYYY-MM-DD' — หมดแล้ว/วันที่ผิด = null
 * "เหลือประมาณ N เดือน" · น้อยกว่าเดือน = 0
 */
export function warrantyMonthsLeft(expireDate: string, today: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/;
  const a = m.exec(today);
  const b = m.exec(expireDate.trim());
  if (!a || !b) return null;
  const [ty, tm, td] = [Number(a[1]), Number(a[2]), Number(a[3])];
  const [ey, em, ed] = [Number(b[1]), Number(b[2]), Number(b[3])];
  if (ey * 10000 + em * 100 + ed < ty * 10000 + tm * 100 + td) return null;
  let months = (ey - ty) * 12 + (em - tm);
  if (ed < td) months -= 1;
  return Math.max(0, months);
}

export type RowFilter = 'all' | 'issue' | 'reject';

/** ตัวกรองแถว: ยังไม่ครบ = ยังไม่สแกน + ยังไม่ครบ */
export function matchesFilter(state: RowState, filter: RowFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'reject') return state === 'reject';
  return state === 'issue' || state === 'todo';
}

/**
 * แท็บตัวกรองเหนือตาราง — ทั้งสามตัวนับ "แถวในตาราง" ชุดเดียวกัน (มือถือ = แถวละเครื่อง · อุปกรณ์เสริม = แถวละรายการสั่ง)
 * ⇒ ยังไม่ครบ + ไม่ผ่าน ไม่มีวันเกินทั้งหมด (เจ้าของเจอ 3/12: "ทั้งหมด 3 เครื่อง" แต่ "ยังไม่ครบ 4")
 * · ไม่มีอุปกรณ์ = นับเป็น "เครื่อง" · มีอุปกรณ์ = นับเป็น "รายการ"
 */
export function filterTabs(
  groups: ReceivingGroup[],
  units: ReceivingUnitForm[],
  duplicates: Pick<ReadonlyMap<number, unknown>, 'has'>,
): { value: RowFilter; label: string }[] {
  let phones = 0;
  let accessoryRows = 0;
  let issue = 0;
  let reject = 0;
  const tally = (state: RowState) => {
    if (matchesFilter(state, 'issue')) issue += 1;
    else if (matchesFilter(state, 'reject')) reject += 1;
  };
  groups.forEach((g) => {
    if (g.kind === 'accessory') {
      accessoryRows += 1;
      tally(accessoryGroupState(units, g.indices));
      return;
    }
    g.indices.forEach((i) => {
      phones += 1;
      tally(rowState(units[i], duplicates.has(i)));
    });
  });
  const all =
    accessoryRows > 0 ? `ทั้งหมด ${phones + accessoryRows} รายการ` : `ทั้งหมด ${phones} เครื่อง`;
  return [
    { value: 'all', label: all },
    { value: 'issue', label: `ยังไม่ครบ ${issue}` },
    { value: 'reject', label: `ไม่ผ่าน ${reject}` },
  ];
}

/** เครื่องที่ยังไม่สแกนถัดจาก `after` (วนกลับต้นรายการ) — ไม่มี = null */
export function nextTodoIndex(units: ReceivingUnitForm[], after: number): number | null {
  const n = units.length;
  for (let step = 1; step <= n; step++) {
    const i = (after + step) % n;
    if (rowState(units[i]) === 'todo') return i;
  }
  return null;
}

/** ปลายทางของเครื่องที่ผ่าน: มือสองเข้าคิว "รอถ่ายรูป" (รูปแนบทีหลัง) · ที่เหลือเข้าคลังพร้อมขาย */
export function receivingTotals(
  units: ReceivingUnitForm[],
  duplicates: ReadonlyMap<number, number>,
) {
  let readyForSale = 0;
  let pendingPhotos = 0;
  let rejected = 0;
  let incomplete = 0;
  units.forEach((u, idx) => {
    const st = rowState(u, duplicates.has(idx));
    if (st === 'reject') rejected += 1;
    else if (st !== 'done') incomplete += 1;
    else if (isUsedUnit(u)) pendingPhotos += 1;
    else readyForSale += 1;
  });
  return {
    readyForSale,
    pendingPhotos,
    rejected,
    incomplete,
    passed: readyForSale + pendingPhotos,
  };
}

/** ช่องของแถวในตาราง — ใช้ทั้งโฟกัส (`data-cell="idx:field"`) และรายการ "ยังขาด" */
export type CellField =
  | 'imei'
  | 'serial'
  | 'status'
  | 'failed'
  | 'detail'
  | 'battery'
  | 'origin'
  | 'warranty'
  | 'warrantyDate'
  | 'cash'
  | 'bc'
  | 'finance'
  | 'count'
  | 'reason';

export interface MissingField {
  field: CellField;
  /** คำสั้นในแถบ "ยังขาด" เช่น "แบต %" */
  label: string;
}

const blankPrice = (s: string) => !(Number(s) > 0);
const needsDetail = (u: ReceivingUnitForm) =>
  failChips.some((c) => c.needsDetail && u.failedItems.includes(c.key));

/**
 * ช่องที่ยังขาดของเครื่องหนึ่งแถว เรียงตามลำดับช่องในตาราง (ช่องแรก = ที่โฟกัสเมื่อกดลิงก์ "ยังขาด")
 * อุปกรณ์เสริมใช้ `accessoryMissingFields` แทน · มือสองที่ยังไม่เลือกประกันศูนย์ไม่นับราคา (ราคากลางขึ้นตามประกัน)
 */
export function missingFields(u: ReceivingUnitForm, isDuplicate = false): MissingField[] {
  if (rowState(u, isDuplicate) === 'todo') return [{ field: 'imei', label: 'ยังไม่สแกน' }];
  const out: MissingField[] = [];
  if (blank(u.imeiSerial)) out.push({ field: 'imei', label: 'IMEI' });
  else if (isDuplicate) out.push({ field: 'imei', label: 'IMEI ซ้ำ' });
  if (blank(u.serialNumber)) out.push({ field: 'serial', label: 'ซีเรียล' });
  if (u.status === '') {
    out.push({ field: 'status', label: 'ผลตรวจ' });
    return out;
  }
  if (u.status === 'REJECT') {
    if (u.failedItems.length === 0) out.push({ field: 'failed', label: 'ข้อที่ไม่ผ่าน' });
    else if (needsDetail(u) && blank(u.rejectReason))
      out.push({ field: 'detail', label: 'รายละเอียด' });
    return out;
  }
  const used = isUsedUnit(u);
  if (used) {
    const battery = Number(u.batteryHealth);
    if (blank(u.batteryHealth) || !Number.isFinite(battery) || battery < 0 || battery > 100)
      out.push({ field: 'battery', label: 'แบต %' });
  }
  // ไทย/นอก ทีละเครื่อง (เจ้าของ 4/12) — คอลัมน์อยู่ระหว่างแบต % กับประกันศูนย์
  if (!hasDeviceOrigin(u)) out.push({ field: 'origin', label: 'ไทย/นอก' });
  if (used) {
    if (u.warrantyExpired === null) {
      out.push({ field: 'warranty', label: 'ประกันศูนย์' });
      return out;
    }
    if (!u.warrantyExpired && blank(u.warrantyExpireDate))
      out.push({ field: 'warrantyDate', label: 'วันหมดประกัน' });
  }
  if (blankPrice(u.sellingPrice)) out.push({ field: 'cash', label: 'ราคาเงินสด' });
  if (blankPrice(u.installmentPrice)) out.push({ field: 'bc', label: 'ราคาผ่อน' });
  return out;
}

/** ช่องที่ยังขาดของกลุ่มอุปกรณ์เสริม (หนึ่งแถวต่อกลุ่ม) */
export function accessoryMissingFields(
  units: ReceivingUnitForm[],
  indices: number[],
): MissingField[] {
  const out: MissingField[] = [];
  const pieces = indices.map((i) => units[i]);
  if (pieces.some((u) => u.status === 'REJECT' && !u.defectReason))
    out.push({ field: 'reason', label: 'สาเหตุที่ขาด' });
  if (pieces.some((u) => u.status === 'PASS' && blankPrice(u.sellingPrice)))
    out.push({ field: 'cash', label: 'ราคา' });
  return out;
}

export interface ReceivingGap {
  /** เครื่องที่โฟกัสเมื่อกด (อุปกรณ์ = ชิ้นแรกของกลุ่ม) */
  idx: number;
  field: CellField;
  /** "เครื่องที่ 5 แบต % · ประกันศูนย์" / "ฟิล์มกระจก ราคา" */
  text: string;
  /** ชื่อปลายทางสั้น ๆ สำหรับลิงก์ "ไป…" บนมือถือ: "เครื่องที่ 5" / "ฟิล์มกระจก" */
  target: string;
}

/** รายการ "ยังขาด" ของทั้งตาราง เรียงตามลำดับเครื่อง — หนึ่งรายการต่อแถวที่ยังไม่ครบ */
export function receivingGaps(
  units: ReceivingUnitForm[],
  duplicates: ReadonlyMap<number, number>,
): ReceivingGap[] {
  const out: ReceivingGap[] = [];
  for (const g of buildGroups(units)) {
    if (g.kind === 'accessory') {
      const missing = accessoryMissingFields(units, g.indices);
      if (missing.length > 0)
        out.push({
          idx: g.indices[0],
          field: missing[0].field,
          text: `${g.title} ${missing.map((m) => m.label).join(' · ')}`,
          target: g.title,
        });
      continue;
    }
    for (const idx of g.indices) {
      const missing = missingFields(units[idx], duplicates.has(idx));
      if (missing.length > 0)
        out.push({
          idx,
          field: missing[0].field,
          text: `เครื่องที่ ${idx + 1} ${missing.map((m) => m.label).join(' · ')}`,
          target: `เครื่องที่ ${idx + 1}`,
        });
    }
  }
  return out.sort((a, b) => a.idx - b.idx);
}

/**
 * ข้อความนับในแถบปุ่มล่าง: "ผ่าน 8 · ไม่ผ่าน 1 · อุปกรณ์ 9/10" — นับเฉพาะเครื่องที่เลือกผลแล้ว ·
 * อุปกรณ์ = รับจริง/ที่สั่ง · ไม่มีอุปกรณ์ในรายการ = ไม่มีท่อนท้าย
 */
export function footerTally(units: ReceivingUnitForm[]): string {
  let passed = 0;
  let rejected = 0;
  let accReceived = 0;
  let accOrdered = 0;
  for (const u of units) {
    if (isAccessoryUnit(u)) {
      accOrdered += 1;
      if (u.status === 'PASS') accReceived += 1;
    } else if (u.status === 'PASS') passed += 1;
    else if (u.status === 'REJECT') rejected += 1;
  }
  const parts = [`ผ่าน ${passed}`, `ไม่ผ่าน ${rejected}`];
  if (accOrdered > 0) parts.push(`อุปกรณ์ ${accReceived}/${accOrdered}`);
  return parts.join(' · ');
}
