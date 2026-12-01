/**
 * CRM ก้อน 3 — ชนิดคำตอบของ `/api/shop/account/*` ที่ `@installment/shared` ไม่มี
 * (สัญญาของ API: หัวข้อ "Assumed API contract" ในแผน `2026-11-30-crm-shop-portal-web-pr-b2.md`)
 * ชนิดที่ใช้ร่วมกับหน้า LINE (`LiffContractResponse` ฯลฯ) import จาก `@installment/shared` โดยตรง
 */
export interface ShopAccountSessionView {
  verified: true;
  customerName: string;
  /** ISO — remember = ยืนยัน + 30 วัน · ไม่ remember = ยืนยัน + 12 ชั่วโมง */
  expiresAt: string;
  remember: boolean;
}

/** `POST otp/request` — เหมือนกันทุกเบอร์ (เบอร์มี/ไม่มี/ถึงเพดาน) */
export interface ShopOtpRequestResult {
  maskedPhone: string;
  expiresInSeconds: number;
}

export interface ShopLogoutAllResult {
  success: true;
  revokedCount: number;
}

/** `GET receipts` (แกน `CustomerPortalService.getReceipts` — ชุดเดียวกับหน้า LINE) */
export interface CustomerReceiptRow {
  id: string;
  receiptNumber: string;
  receiptType: string;
  amount: number;
  paidDate: string;
  paymentMethod: string | null;
  installmentNo: number | null;
  contractNumber: string;
  /** มีไฟล์ PDF ให้เปิดที่ `receipts/:id/download` */
  hasFile: boolean;
}

export type ShopPayPurpose = 'INSTALLMENT' | 'PAYOFF';

/** ไม่ส่งเลขงวด — ค่างวด = งวดค้างเลขน้อยสุด (server เลือก) · ปิดยอด = ยอดของ server */
export interface ShopAccountPayRequest {
  contractId: string;
  purpose: ShopPayPurpose;
  /** ยอดบนจอ — server ใช้เทียบเท่านั้น (ต่างเกิน 0.01 = 400 ให้โหลดยอดใหม่) */
  expectedAmount: number;
}

export interface ShopAccountPayResult {
  /** หน้าชำระของ PaySolutions (QR อยู่ที่นั่น) */
  paymentUrl: string;
  /** id แถวติดตาม — return URL = `/contract?ref=<trackingId>` */
  trackingId: string;
  amount: number;
}

/** `GET pay/:trackingId/status` (`PaymentStatusResult` ของ API) */
export interface ShopPayStatus {
  paymentId: string;
  status: 'PENDING' | 'PAID' | 'FAILED';
  gatewayRef?: string;
  gatewayStatus?: string;
  amount: number;
  paidAt?: string;
}
