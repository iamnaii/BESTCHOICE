// ตัวช่วยของการตรวจรับ (ไม่มี React) — ตารางตรวจรับ (`receiving-table/`) และตัวตรวจก่อนส่ง
// (`receivingBlockers`) ใช้ชุดเดียวกัน: ผลตรวจ · ข้อที่ไม่ผ่าน · สิ่งที่ยังขาดของแต่ละชิ้น · ชื่อแถว
import type { DefectReasonValue, ReceivingUnitForm } from './types';
import { computeDuplicateIndices } from './components/useReceivingDuplicates';
import { defectPriority, failChips } from './constants';

export const isAccessoryUnit = (u: Pick<ReceivingUnitForm, 'category'>) => u.category === 'ACCESSORY';
export const isUsedUnit = (u: Pick<ReceivingUnitForm, 'category'>) => u.category === 'PHONE_USED';
/** เลือกเครื่องไทย/เครื่องนอกแล้ว (ค่าอื่น/ว่าง = ยังไม่เลือก) */
export const hasDeviceOrigin = (u: Pick<ReceivingUnitForm, 'deviceOrigin'>) =>
  u.deviceOrigin === 'THAI' || u.deviceOrigin === 'IMPORTED';
/** ป้ายไทย/นอกของเครื่อง: THAI → เครื่องไทย · IMPORTED → เครื่องนอก · อื่น ๆ → ยังไม่เลือก */
export const originLabel = (deviceOrigin: string | undefined) =>
  deviceOrigin === 'THAI' ? 'เครื่องไทย' : deviceOrigin === 'IMPORTED' ? 'เครื่องนอก' : 'ยังไม่เลือกไทย/นอก';

export function conditionLabel(u: Pick<ReceivingUnitForm, 'category'>): string {
  if (u.category === 'PHONE_NEW') return 'ใหม่';
  if (u.category === 'PHONE_USED') return 'มือสอง';
  return isAccessoryUnit(u) ? 'อุปกรณ์เสริม' : '-';
}

/** Units of one PO line (or one wizard row) share a key — accessories are counted per key. */
export function unitGroupKey(u: ReceivingUnitForm): string {
  if (u.poItemId) return u.poItemId;
  return ['line', u.category, u.brand, u.model, u.color, u.storage, u.accessoryType, u.accessoryBrand]
    .map((s) => s ?? '')
    .join('|');
}

const positive = (v: string) => v.trim() !== '' && Number(v) > 0;

/** สาเหตุหลักจากข้อที่ไม่ผ่าน (ร้ายแรงสุดก่อน) · ไม่มีข้อ = '' */
export function defectFromFailedItems(keys: string[]): DefectReasonValue | '' {
  const defects = new Set(failChips.filter((c) => keys.includes(c.key)).map((c) => c.defect));
  return defectPriority.find((d) => defects.has(d)) ?? '';
}

/**
 * เลือกข้อที่ไม่ผ่านของเครื่อง: เก็บ key · สาเหตุหลัก · เช็กลิสต์ 13 ข้อ (ข้อที่เลือก = ไม่ผ่าน ที่เหลือ = ผ่าน)
 * ลำดับ key ตาม `failChips` เสมอ ไม่ขึ้นกับลำดับที่กด
 */
export function applyFailedItems(u: ReceivingUnitForm, keys: string[]): ReceivingUnitForm {
  const ordered = failChips.filter((c) => keys.includes(c.key));
  const failedChecklist = new Set(ordered.map((c) => c.checklistItem).filter(Boolean));
  return {
    ...u,
    failedItems: ordered.map((c) => c.key),
    defectReason: defectFromFailedItems(keys),
    checklist: u.checklist.map((c) => ({ ...c, passed: !failedChecklist.has(c.item) })),
  };
}

/** กดข้อที่ไม่ผ่าน (เลือก ↔ เอาออก) */
export function toggleFailedItem(u: ReceivingUnitForm, key: string): ReceivingUnitForm {
  const keys = u.failedItems.includes(key) ? u.failedItems.filter((k) => k !== key) : [...u.failedItems, key];
  return applyFailedItems(u, keys);
}

/** ผลตรวจของเครื่อง: ผ่าน = ล้างข้อที่ไม่ผ่านทิ้ง (ผ่านไม่ต้องติ๊กอะไร) · กลับเป็นยังไม่ตรวจ = ล้างเหมือนกัน */
export function setUnitStatus(u: ReceivingUnitForm, status: ReceivingUnitForm['status']): ReceivingUnitForm {
  if (status === 'REJECT') return { ...u, status };
  if (isAccessoryUnit(u)) return { ...u, status, defectReason: '', rejectReason: '' };
  return { ...applyFailedItems(u, []), status, rejectReason: '' };
}

const needsDetail = (u: ReceivingUnitForm) =>
  failChips.some((c) => c.needsDetail && u.failedItems.includes(c.key));

/** ชื่อข้อที่ไม่ผ่าน (ตัดวงเล็บช่วยกรอกออก) */
export function failedItemLabels(u: Pick<ReceivingUnitForm, 'failedItems'>): string[] {
  return failChips
    .filter((c) => u.failedItems.includes(c.key))
    .map((c) => c.label.replace(/\s*\(พิมพ์ในรายละเอียด\)$/, ''));
}

/**
 * เหตุไม่ผ่านที่ส่งเข้าระบบ / พิมพ์ในใบรับของ: "จอแตก / มีรอย · กล้องเสีย · <รายละเอียด>"
 * อุปกรณ์เสริมไม่มีข้อตรวจ — เหลือแค่รายละเอียด
 */
export function rejectReasonText(u: ReceivingUnitForm): string {
  const detail = u.rejectReason.trim();
  const labels = isAccessoryUnit(u) ? [] : failedItemLabels(u);
  return [...labels, detail].filter(Boolean).join(' · ');
}

/** The first thing still missing on a unit, worded as the next-button hint; null = complete. */
export function unitHint(u: ReceivingUnitForm): string | null {
  const accessory = isAccessoryUnit(u);
  if (!accessory) {
    const imei = u.imeiSerial.trim() !== '';
    const serial = u.serialNumber.trim() !== '';
    if (!imei && !serial) return 'กรอก IMEI และซีเรียลให้ครบก่อน';
    if (!imei) return 'กรอก IMEI ก่อน';
    if (!serial) return 'กรอกหมายเลขซีเรียลก่อน';
  }
  if (u.status === '') return 'เลือกผลตรวจ ผ่าน หรือ ไม่ผ่าน';
  if (u.status === 'REJECT') {
    if (accessory) return u.defectReason ? null : 'เลือกสาเหตุที่ไม่ได้รับก่อน';
    if (u.failedItems.length === 0) return 'เลือกข้อที่ไม่ผ่านก่อน';
    if (needsDetail(u) && u.rejectReason.trim() === '') return 'พิมพ์รายละเอียดของข้อ อื่น ๆ';
    return null;
  }
  const used = isUsedUnit(u);
  if (used) {
    if (u.batteryHealth.trim() === '') return 'กรอก % แบตเตอรี่ก่อน';
    const battery = Number(u.batteryHealth);
    if (!Number.isFinite(battery) || battery < 0 || battery > 100) return '% แบตเตอรี่ต้องอยู่ระหว่าง 0 ถึง 100';
  }
  // ไทย/นอก ทีละเครื่อง (เจ้าของ 4/12 "เลือกเครื่องใครเครื่องมัน") — ว่าง = ผ่อน GFIN คิดเป็นเครื่องนอก
  if (!accessory && !hasDeviceOrigin(u)) return 'เลือกเครื่องไทย หรือ เครื่องนอก';
  if (used) {
    if (u.warrantyExpired === null) return 'เลือกประกันศูนย์ ยังมี หรือ หมดแล้ว';
    if (!u.warrantyExpired && u.warrantyExpireDate.trim() === '') return 'กรอกวันหมดประกันศูนย์';
  }
  if (!positive(u.sellingPrice)) return 'กรอกราคาเงินสดก่อน';
  if (!accessory && !positive(u.installmentPrice)) return 'กรอกราคาผ่อน BESTCHOICE ก่อน';
  return null;
}

/** Accessory group: the first `received` pieces pass, the rest fail with the group's reason. */
export function setGroupReceived(units: ReceivingUnitForm[], indices: number[], received: number): ReceivingUnitForm[] {
  const n = Math.max(0, Math.min(indices.length, received));
  const next = [...units];
  indices.forEach((idx, i) => {
    next[idx] = { ...next[idx], status: i < n ? 'PASS' : 'REJECT' };
  });
  return next;
}

/** One field on every unit of a group (accessories share price and reject reason). */
export function setGroupField<K extends keyof ReceivingUnitForm>(
  units: ReceivingUnitForm[],
  indices: number[],
  field: K,
  value: ReceivingUnitForm[K],
): ReceivingUnitForm[] {
  const next = [...units];
  indices.forEach((idx) => {
    next[idx] = { ...next[idx], [field]: value };
  });
  return next;
}

export interface ReceivingBlocker {
  idx: number;
  message: string;
}

/** Everything that still blocks the confirm, in unit order; empty = ready to send. */
export function receivingBlockers(units: ReceivingUnitForm[]): ReceivingBlocker[] {
  const out: ReceivingBlocker[] = [];
  units.forEach((u, idx) => {
    const hint = unitHint(u);
    if (hint) out.push({ idx, message: hint });
  });
  computeDuplicateIndices(units).forEach((idx) => out.push({ idx, message: 'IMEI ซ้ำกับเครื่องอื่นในรายการนี้' }));
  return out.sort((a, b) => a.idx - b.idx);
}

const looksLikeCode = (s: string) => s !== '' && /^[A-Za-z0-9-]+$/.test(s);

/** Title + subtitle of a unit's row, from the PO line / wizard row it came from. */
export function unitTitle(u: ReceivingUnitForm): { title: string; subtitle: string } {
  const base = u.label.replace(/ #\d+$/, '');
  if (isAccessoryUnit(u)) {
    const type = u.accessoryType ?? '';
    const typed = [type, u.accessoryBrand].filter(Boolean).join(' ');
    const fromSku = looksLikeCode(type);
    const title = typed && !fromSku ? typed : base;
    const forModel = u.model && !fromSku ? (type === 'ชุดชาร์จ' ? u.model : `สำหรับรุ่น ${u.model}`) : '';
    return { title, subtitle: ['อุปกรณ์เสริม', forModel].filter(Boolean).join(' · ') };
  }
  return { title: u.model || base, subtitle: u.brand ?? '' };
}
