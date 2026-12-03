// สิ่งที่ทุกแถวของตารางตรวจรับใช้ร่วมกัน — ตัวตารางเป็นเจ้าของ state (แถวที่เปิด · ช่องที่กำลังแก้) แถวแค่เรียก
import type { ReceivingUnitForm } from '../../types';
import type { CellField } from '../../receiving-table.util';
import type { ReceivingTemplatesState } from '../../hooks/useReceivingTemplates';

export interface ReceivingTableNav {
  activeIdx: number | null;
  /** ช่องที่ผู้ใช้กดเข้าไปแก้ (ช่องที่ยังขาดเปิดเป็นช่องกรอกเองอยู่แล้ว ไม่ต้องอยู่ในนี้) */
  editField: { idx: number; field: CellField } | null;
  /** เปิดแถว (กดที่แถว) */
  activate: (idx: number) => void;
  /** เปิดช่องให้แก้ + โฟกัส */
  edit: (idx: number, field: CellField) => void;
  /**
   * ช่องกรอกได้โฟกัส (สแกน / กด / Enter พามา) — จับไว้เป็นช่องที่กำลังแก้ ไม่งั้นช่องที่เปิดเพราะ "ยังขาด"
   * จะกลับเป็นตัวหนังสือทันทีที่พิมพ์ตัวแรก (ไม่ขาดแล้ว) แล้วโฟกัสหลุด — ตัวที่เหลือของเครื่องสแกนหาย
   */
  hold: (idx: number, field: CellField) => void;
  /** Esc — ปิดช่องที่กำลังแก้ */
  stopEdit: () => void;
  /** ย่อการ์ดที่เปิดอยู่ (มือถือ แตะหัวการ์ดซ้ำ) */
  collapse: () => void;
  update: (idx: number, fn: (u: ReceivingUnitForm) => ReceivingUnitForm) => void;
  /** แก้หลายเครื่องพร้อมกัน (กลุ่มอุปกรณ์ · ตั้งทั้งกลุ่ม) */
  updateUnits: (fn: (units: ReceivingUnitForm[]) => ReceivingUnitForm[]) => void;
  /** หลัง Enter / เลือกค่าในช่อง `from` — บันทึกเครื่องเป็น `next` แล้วไปช่องที่ยังขาดถัดไป */
  advance: (idx: number, next: ReceivingUnitForm, from: CellField) => void;
  openDrawer: (idx: number) => void;
  templates: ReceivingTemplatesState;
}

/** `data-cell` ที่ตารางใช้ย้ายโฟกัส */
export const cellKey = (idx: number, field: CellField) => `${idx}:${field}`;

/**
 * ช่องกรอกในแถวได้โฟกัส → `nav.hold` ช่องนั้น (ใส่ที่ `onFocusCapture` ของแถว) · เฉพาะ input/textarea/select —
 * ปุ่มเลือก (ผลตรวจ · ประกันศูนย์) ไม่ต้องจับ เพราะเลือกแล้วไปช่องถัดไปเอง
 */
export function holdFocusedCell(nav: ReceivingTableNav, idx: number) {
  return (e: React.FocusEvent) => {
    const target = e.target as HTMLElement;
    const typed =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;
    if (!typed) return;
    const key = target.closest('[data-cell]')?.getAttribute('data-cell');
    const prefix = `${idx}:`;
    if (!key?.startsWith(prefix)) return;
    nav.hold(idx, key.slice(prefix.length) as CellField);
  };
}

const blank = (s: string | undefined) => !s || s.trim() === '';

/** ราคาแสดงในตาราง: 52900 → "52,900" · ทศนิยมแสดงเมื่อมี */
export function formatPrice(v: string): string {
  const n = Number(v);
  if (blank(v) || !Number.isFinite(n)) return '';
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** ทุนต่อชิ้นบนหัวกลุ่ม: 41234.56 → "41,234.56" */
export function formatCost(v: string): string {
  const n = Number(v);
  if (blank(v) || !Number.isFinite(n)) return '-';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Enter ในช่องกรอก: กันฟอร์มรอบนอกกลืน Enter แล้วเรียก `go` */
export function onEnter(go: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    go();
  };
}
