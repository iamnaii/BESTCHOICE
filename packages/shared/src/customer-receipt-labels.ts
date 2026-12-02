/**
 * ป้ายประเภทใบเสร็จที่ลูกค้าเห็น — หน้า "ใบเสร็จของฉัน" ใน LINE (`apps/web/src/lib/receipt-labels.ts`) และหน้าร้าน
 * (ใบค่างวดที่ระบบออกใช้ประเภท INSTALLMENT · PAYMENT = ใบรุ่นเก่า)
 */
export const CUSTOMER_RECEIPT_TYPE_LABELS: Readonly<Record<string, string>> = {
  INSTALLMENT: 'ค่างวด',
  PAYMENT: 'ค่างวด',
  DOWN_PAYMENT: 'เงินดาวน์',
  EARLY_PAYOFF: 'ปิดยอด',
  CREDIT_NOTE: 'ใบลดหนี้',
  RESCHEDULE_FEE: 'ปรับดิว',
  ADVANCE_SURPLUS: 'เงินรับล่วงหน้า',
};

/** "ค่างวด งวดที่ 4" — ป้ายที่ไม่รู้จัก = "ใบเสร็จ" (ไม่โชว์รหัสดิบ) */
export function customerReceiptLabel(r: {
  receiptType: string;
  installmentNo: number | null;
}): string {
  const label = CUSTOMER_RECEIPT_TYPE_LABELS[r.receiptType] ?? 'ใบเสร็จ';
  return r.installmentNo ? `${label} งวดที่ ${r.installmentNo}` : label;
}
