import { ItemForm, DefectReasonValue } from './types';

export const statusLabels: Record<string, string> = {
  PENDING: 'รอดำเนินการ',
  DRAFT: 'รออนุมัติ',
  APPROVED: 'อนุมัติแล้ว',
  ORDERED: 'สั่งซื้อแล้ว',
  PARTIALLY_RECEIVED: 'รับบางส่วน',
  FULLY_RECEIVED: 'รับครบแล้ว',
  CANCELLED: 'ยกเลิก',
  CLOSED_SHORT: 'ปิดใบ รับไม่ครบ',
};

export const statusColors: Record<string, string> = {
  PENDING: 'bg-muted text-foreground',
  DRAFT: 'bg-warning/10 text-warning-strong dark:bg-warning/15',
  APPROVED: 'bg-primary-100 text-primary-700',
  ORDERED: 'bg-info/10 text-info dark:bg-info/15',
  PARTIALLY_RECEIVED: 'bg-warning/10 text-warning-strong dark:bg-warning/15',
  FULLY_RECEIVED: 'bg-success/10 text-success dark:bg-success/15',
  CANCELLED: 'bg-destructive/10 text-destructive dark:bg-destructive/15',
  CLOSED_SHORT: 'bg-muted text-foreground',
};

export const paymentStatusLabels: Record<string, string> = {
  UNPAID: 'ยังไม่จ่าย',
  DEPOSIT_PAID: 'จ่ายมัดจำ',
  PARTIALLY_PAID: 'จ่ายบางส่วน',
  FULLY_PAID: 'จ่ายครบแล้ว',
};

export const paymentMethodLabels: Record<string, string> = {
  CASH: 'เงินสด',
  BANK_TRANSFER: 'โอนธนาคาร',
  CHECK: 'เช็ค',
  CREDIT: 'เครดิต',
};

export const paymentStatusColors: Record<string, string> = {
  UNPAID: 'bg-destructive/10 text-destructive dark:bg-destructive/15',
  DEPOSIT_PAID: 'bg-warning/10 text-warning-strong dark:bg-warning/15',
  PARTIALLY_PAID: 'bg-primary-100 text-primary-700',
  FULLY_PAID: 'bg-success/10 text-success dark:bg-success/15',
};

export const accessoryTypes = [
  { value: 'ฟิล์ม', label: 'ฟิล์ม' },
  { value: 'ชุดชาร์จ', label: 'ชุดชาร์จ' },
  { value: 'หูฟัง', label: 'หูฟัง' },
  { value: 'เคส', label: 'เคส' },
  { value: 'อื่นๆ', label: 'อื่นๆ' },
];

export const chargerConnectorTypes = [
  { value: 'Lightning', label: 'Lightning' },
  { value: 'Type-C', label: 'Type-C' },
];

export const defaultChecklist = [
  { item: 'สภาพตัวเครื่อง', category: 'ภายนอก' },
  { item: 'สภาพหน้าจอ', category: 'ภายนอก' },
  { item: 'ปุ่มกด (Power/Volume)', category: 'ภายนอก' },
  { item: 'ช่องชาร์จ', category: 'ภายนอก' },
  { item: 'หน้าจอสัมผัส', category: 'การทำงาน' },
  { item: 'ลำโพง/ไมค์', category: 'การทำงาน' },
  { item: 'กล้องหน้า/หลัง', category: 'การทำงาน' },
  { item: 'Wi-Fi / Bluetooth', category: 'การทำงาน' },
  { item: 'Face ID / สแกนนิ้ว', category: 'การทำงาน' },
  { item: 'ชาร์จเข้า', category: 'แบตเตอรี่' },
  { item: 'รีเซ็ตเครื่องแล้ว', category: 'ซอฟต์แวร์' },
  { item: 'ปลดล็อค iCloud/Google', category: 'ซอฟต์แวร์' },
  { item: 'IMEI ไม่ถูก block', category: 'ซอฟต์แวร์' },
];

export const checklistCategories = [...new Set(defaultChecklist.map((c) => c.category))];

export const emptyItem: ItemForm = { brand: '', category: '', model: '', color: '', storage: '', quantity: '1', unitPrice: '', accessoryType: '', accessoryBrand: '' };

export const defectReasonOptions: { value: DefectReasonValue; label: string }[] = [
  { value: 'SCREEN', label: 'จอเสีย/จอแตก' },
  { value: 'BATTERY', label: 'แบตเตอรี่เสีย' },
  { value: 'IMEI_BLOCKED', label: 'IMEI ถูกบล็อก' },
  { value: 'BOX_MISSING', label: 'ไม่มีกล่อง/อุปกรณ์' },
  { value: 'WRONG_MODEL', label: 'ผิดรุ่น/ผิดสเปก' },
  { value: 'DOA', label: 'เปิดไม่ติด (DOA)' },
  { value: 'COSMETIC', label: 'ตำหนิภายนอก' },
  { value: 'OTHER', label: 'อื่นๆ' },
];

/**
 * ข้อที่ไม่ผ่าน (ตรวจรับเป็นตาราง — เจ้าของ 3/12): ผ่าน = ไม่ต้องติ๊กอะไร · ไม่ผ่าน = เลือกข้อที่ไม่ผ่าน
 * `checklistItem` = ข้อใน `defaultChecklist` ที่ถูกบันทึกเป็นไม่ผ่าน · `defect` = สาเหตุหลักที่ส่งเข้าระบบ
 */
export interface FailChip {
  key: string;
  label: string;
  group: string;
  checklistItem?: string;
  defect: DefectReasonValue;
  /** เลือกข้อนี้แล้วต้องพิมพ์รายละเอียด */
  needsDetail?: boolean;
}

export const failChips: FailChip[] = [
  { key: 'BODY', label: 'ตัวเครื่องมีตำหนิ', group: 'ภายนอก', checklistItem: 'สภาพตัวเครื่อง', defect: 'COSMETIC' },
  { key: 'SCREEN', label: 'จอแตก / มีรอย', group: 'ภายนอก', checklistItem: 'สภาพหน้าจอ', defect: 'SCREEN' },
  { key: 'BUTTONS', label: 'ปุ่มกดเสีย', group: 'ภายนอก', checklistItem: 'ปุ่มกด (Power/Volume)', defect: 'OTHER' },
  { key: 'PORT', label: 'ช่องชาร์จเสีย', group: 'ภายนอก', checklistItem: 'ช่องชาร์จ', defect: 'OTHER' },
  { key: 'TOUCH', label: 'ทัชสกรีนเสีย', group: 'การทำงาน', checklistItem: 'หน้าจอสัมผัส', defect: 'SCREEN' },
  { key: 'AUDIO', label: 'ลำโพง / ไมค์เสีย', group: 'การทำงาน', checklistItem: 'ลำโพง/ไมค์', defect: 'OTHER' },
  { key: 'CAMERA', label: 'กล้องเสีย', group: 'การทำงาน', checklistItem: 'กล้องหน้า/หลัง', defect: 'OTHER' },
  { key: 'WIRELESS', label: 'Wi-Fi / Bluetooth เสีย', group: 'การทำงาน', checklistItem: 'Wi-Fi / Bluetooth', defect: 'OTHER' },
  { key: 'BIOMETRIC', label: 'Face ID / สแกนนิ้วเสีย', group: 'การทำงาน', checklistItem: 'Face ID / สแกนนิ้ว', defect: 'OTHER' },
  { key: 'CHARGING', label: 'ชาร์จไม่เข้า', group: 'แบต · ซอฟต์แวร์', checklistItem: 'ชาร์จเข้า', defect: 'BATTERY' },
  { key: 'NOT_RESET', label: 'ยังไม่รีเซ็ตเครื่อง', group: 'แบต · ซอฟต์แวร์', checklistItem: 'รีเซ็ตเครื่องแล้ว', defect: 'OTHER' },
  { key: 'LOCKED', label: 'ติด iCloud / Google', group: 'แบต · ซอฟต์แวร์', checklistItem: 'ปลดล็อค iCloud/Google', defect: 'OTHER' },
  { key: 'IMEI_BLOCKED', label: 'IMEI ติด block', group: 'แบต · ซอฟต์แวร์', checklistItem: 'IMEI ไม่ถูก block', defect: 'IMEI_BLOCKED' },
  { key: 'WRONG_MODEL', label: 'ผิดรุ่น / ผิดสเปก', group: 'อื่น ๆ', defect: 'WRONG_MODEL' },
  { key: 'DOA', label: 'เปิดไม่ติด (DOA)', group: 'อื่น ๆ', defect: 'DOA' },
  { key: 'BOX_MISSING', label: 'ไม่มีกล่อง / อุปกรณ์', group: 'อื่น ๆ', defect: 'BOX_MISSING' },
  { key: 'OTHER', label: 'อื่น ๆ (พิมพ์ในรายละเอียด)', group: 'อื่น ๆ', defect: 'OTHER', needsDetail: true },
];

export const failChipGroups = [...new Set(failChips.map((c) => c.group))];

/** สาเหตุหลักเมื่อไม่ผ่านหลายข้อ — ร้ายแรงสุดก่อน */
export const defectPriority: DefectReasonValue[] = [
  'DOA', 'IMEI_BLOCKED', 'WRONG_MODEL', 'SCREEN', 'BATTERY', 'COSMETIC', 'BOX_MISSING', 'OTHER',
];
