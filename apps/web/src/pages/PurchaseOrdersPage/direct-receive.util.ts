import type { ItemForm, PoFormState, ReceivingUnitForm } from './types';
import { defaultChecklist } from './constants';
import { itemLabel } from './po-catalog.util';
import type { DirectReceiveInput } from './hooks/usePurchaseOrdersData';
import { paidAmountError, isPaidStatus, type PaymentFields } from './components/wizard/PaymentSection';
import { emptyAnglePhotos } from '@/constants/photo-angles';
import { supplierDocPayload, type SupplierDocForm } from './supplier-doc.util';

/** One table row → `quantity` units for the ตรวจรับ step (label = the same name the wizard shows). */
export function lineToUnits(item: ItemForm): ReceivingUnitForm[] {
  const qty = Math.max(1, Math.floor(Number(item.quantity)) || 1);
  const label = itemLabel(item) || 'สินค้า';
  return Array.from({ length: qty }, (_, i) => ({
    poItemId: '',
    label: `${label} #${i + 1}`,
    category: item.category,
    brand: item.brand,
    model: item.model,
    color: item.color,
    storage: item.storage,
    accessoryType: item.accessoryType,
    accessoryBrand: item.accessoryBrand,
    imeiSerial: '',
    serialNumber: '',
    // phones wait for an explicit ผ่าน/ไม่ผ่าน; an accessory line is counted, so it starts received
    status: item.category === 'ACCESSORY' ? 'PASS' : '',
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
    costPrice: item.unitPrice,
  }));
}

/** สินค้าตัวเดียวกัน = ประเภท ยี่ห้อ รุ่น สี ความจุ (อุปกรณ์: ชนิด + ยี่ห้อ) — ไม่นับราคาทุนและจำนวน */
function unitIdentity(u: ReceivingUnitForm): string {
  return [u.category, u.brand, u.model, u.color, u.storage, u.accessoryType, u.accessoryBrand]
    .map((v) => v ?? '')
    .join('|');
}

/**
 * กลับไปแก้รายการแล้วกดถัดไปอีกครั้ง — ผลตรวจที่กรอกไว้ต้องไม่หาย:
 * เครื่องใหม่แต่ละเครื่องหยิบผลตรวจของเครื่องเดิมที่เป็นสินค้าตัวเดียวกันตามลำดับ (ชื่อ + ราคาทุนใช้ของรายการล่าสุด)
 * จำนวนลด = ตัดเครื่องท้ายของสินค้านั้นออก · จำนวนเพิ่ม / สินค้าใหม่ = เครื่องเปล่า
 */
export function reseedUnits(fresh: ReceivingUnitForm[], previous: ReceivingUnitForm[]): ReceivingUnitForm[] {
  if (previous.length === 0) return fresh;
  const pool = new Map<string, ReceivingUnitForm[]>();
  for (const u of previous) {
    const key = unitIdentity(u);
    pool.set(key, [...(pool.get(key) ?? []), u]);
  }
  return fresh.map((seed) => {
    const kept = pool.get(unitIdentity(seed))?.shift();
    return kept ? { ...kept, label: seed.label, costPrice: seed.costPrice } : seed;
  });
}

/**
 * Body of POST /purchase-orders/direct-receive from the wizard's form (discount / payment / notes
 * keyed in on the สรุป + จ่ายเงิน step) plus the inspected units. Payment fields travel only when
 * something was paid — on credit the API keeps UNPAID.
 */
export function buildDirectReceivePayload({
  form,
  units,
  attachments,
  today,
  supplierDoc,
}: {
  form: PoFormState;
  units: ReceivingUnitForm[];
  attachments: string[];
  today: string;
  supplierDoc: SupplierDocForm;
}): DirectReceiveInput {
  const paid = isPaidStatus(form.paymentStatus);
  return {
    supplierId: form.supplierId,
    orderDate: today,
    notes: form.notes,
    items: units,
    ...supplierDocPayload(supplierDoc),
    discount: form.discount ? Number(form.discount) : undefined,
    discountAfterVat: form.discountAfterVat ? Number(form.discountAfterVat) : undefined,
    ...(paid
      ? {
          paymentStatus: form.paymentStatus,
          paymentMethod: form.paymentMethod || undefined,
          paidAmount: Number(form.paidAmount),
          paymentNotes: form.paymentNotes || undefined,
          attachments: attachments.length > 0 ? attachments : undefined,
        }
      : {}),
  };
}

/**
 * ก้อน 2 (2026-10-05): จ่ายทันทีตอนรับเข้าตรง = โอนธนาคารเท่านั้น + สลิปบังคับ (กติกาเดียวกับ API `directReceive`) —
 * คืนข้อความแรกที่ผิด หรือ null เมื่อผ่าน / ยังไม่จ่าย
 */
export function directReceivePaymentErrors(form: PaymentFields, attachments: string[], netAmount: number): string | null {
  if (!isPaidStatus(form.paymentStatus)) return null;
  const amountError = paidAmountError(form, netAmount);
  if (amountError) return amountError;
  if (form.paymentMethod && ['CASH', 'CHECK', 'CHEQUE'].includes(form.paymentMethod.toUpperCase())) {
    return 'รับเข้าตรงจ่ายทันทีรับเฉพาะโอนธนาคาร — จ่ายเงินสดย่อยให้บันทึกทีหลังที่ปุ่ม "บันทึกการจ่าย" ในใบสั่งซื้อ (ไม่มีเช็ค)';
  }
  if (!attachments.some((a) => a.trim())) return 'กรุณาแนบสลิปโอนเงิน';
  return null;
}
