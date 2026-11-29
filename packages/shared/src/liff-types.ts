// ─── LIFF API Response Types ──────────────────────────
// Shared between backend (response shape) and frontend (data consumption).
// Keep in sync with LiffApiService + LiffApiController.

/** Single installment payment within a contract */
export interface LiffPayment {
  installmentNo: number;
  dueDate: string;
  amountDue: number;
  amountPaid: number;
  lateFee: number;
  status: string;
  paidDate: string | null;
  paymentMethod: string | null;
}

/**
 * ประกันของเครื่องหนึ่งเครื่อง (CRM ก้อน 2) — ตัวคำนวณเดียวของ API `line-oa/services/device-warranty-view.ts`
 * ใช้ทั้งหน้าสัญญา (`GET /line-oa/liff/contracts`) และหน้า "ประกันของฉัน" (`GET /line-oa/liff/my-warranties`)
 */
export interface LiffDeviceWarranty {
  /** ชื่อรุ่นที่ลูกค้าอ่านรู้เรื่อง เช่น "Samsung A16 128GB" */
  title: string;
  imeiSerial: string | null;
  purchasedAt: string | null;
  shopWarrantyStartDate: string | null;
  /** ประกันร้าน — null = ไม่มี (เครื่องใหม่ใช้ประกันศูนย์อย่างเดียว) */
  shopWarrantyEndDate: string | null;
  shopWarrantyDays: number | null;
  shopWarrantyDaysLeft: number | null;
  manufacturerWarrantyEndDate: string | null;
  manufacturerWarrantyDaysLeft: number | null;
  /**
   * วันสุดท้ายที่เปลี่ยนเครื่องรุ่นเดิมได้ถ้ามีตำหนิจากการผลิต — วัน 0–6 ตามปฏิทินไทย เฉพาะมือสอง
   * (คำตัดสินเจ้าของ 29 พ.ย. 2026 · ฝั่งพนักงานใช้กติกาของตัวเอง) · null = เครื่องนี้ไม่มีสิทธิ์เปลี่ยน
   */
  exchangeUntil: string | null;
  /** วันที่เหลือรวมวันนี้ (1–7) · null = ไม่มีสิทธิ์ หรือพ้นช่วงแล้ว */
  exchangeDaysLeft: number | null;
  status: 'IN_SHOP_WARRANTY' | 'IN_MANUFACTURER' | 'EXPIRED';
}

/** วันที่ของแถบ "สถานะของคุณ" (CRM ก้อน 2) — ไม่มีคะแนน/วงเงิน/เหตุผลของเครดิต */
export interface LiffContractJourney {
  /** null = สัญญาไม่มีใบอนุมัติเครดิตผูก (สัญญาเก่า/ยกมา) — แถบเริ่มที่ "กำลังผ่อน" */
  credit: { checkedAt: string; approvedAt: string } | null;
  /** วันรับเครื่อง (ไม่มี = วันสร้างสัญญา) */
  startedAt: string;
  /** วันชำระงวดสุดท้าย — มีเมื่อ `finishKind` ไม่ว่าง */
  finishedAt: string | null;
  finishKind: 'COMPLETED' | 'EARLY_PAYOFF' | null;
  remainingInstallments: number;
  /** วันครบกำหนดงวดสุดท้ายตามตาราง */
  scheduledEndDate: string | null;
}

/** เครื่องที่ซื้อสด / ผ่านไฟแนนซ์ภายนอก (ใบขายที่ไม่ผูกสัญญาผ่อน) */
export interface LiffPurchase {
  saleId: string;
  saleType: 'CASH' | 'EXTERNAL_FINANCE';
  purchasedAt: string;
  device: LiffDeviceWarranty;
}

/** Contract summary returned by GET /line-oa/liff/contracts */
export interface LiffContract {
  id: string;
  contractNumber: string;
  status: string;
  dunningStage: string;
  daysOverdue: number;
  product: string;
  sellingPrice: number;
  downPayment: number;
  monthlyPayment: number;
  totalMonths: number;
  paidInstallments: number;
  totalOutstanding: number;
  createdAt: string;
  payments: LiffPayment[];
  journey: LiffContractJourney;
  /** null = สัญญาไม่มีสินค้า */
  warranty: LiffDeviceWarranty | null;
}

/** Top-level response for GET /line-oa/liff/contracts */
export interface LiffContractResponse {
  customer: { name: string };
  contracts: LiffContract[];
  purchases: LiffPurchase[];
  /** ข้อความเงื่อนไขประกันร้าน (ค่าเดียวกับใบเสร็จขายสด) แตกเป็นบรรทัด */
  warrantyTerms: string[];
}

/** Single payment in history list */
export interface LiffHistoryPayment {
  contractNumber: string;
  installmentNo: number;
  amountPaid: number;
  paidDate: string | null;
  paymentMethod: string | null;
  lateFee: number;
  /** Receipt ID if an issued, non-voided receipt exists for this payment —
   * used by the LIFF history UI to surface an inline PDF download link.
   * Null when no receipt has been generated yet. */
  receiptId: string | null;
}

/** Response for GET /line-oa/liff/history */
export interface LiffHistoryResponse {
  customer: { name: string };
  payments: LiffHistoryPayment[];
}

/** Response for GET /line-oa/liff/profile */
export interface LiffProfileResponse {
  name: string;
  phone: string;
  lineDisplayName: string;
  contractCount: number;
  totalPoints: number;
}

/** Response for GET /line-oa/liff/early-payoff-quote */
export interface LiffEarlyPayoffQuote {
  remainingMonths: number;
  /** งวดที่ถึงกำหนดแล้ว (ค้างชำระ) — ไม่ได้ส่วนลด (ฝ่ายบัญชี 18.1 · 2026-10-18) · API เก่าไม่ส่ง */
  dueMonths?: number;
  /** % ส่วนลดที่ใช้คิด (ค่าตั้งของร้าน) — ข้อความบนจอใช้ค่านี้ ไม่เขียน 50% ตายตัว · API เก่าไม่ส่ง */
  discountPct?: number;
  remainingPrincipal: number;
  remainingInterest: number;
  discount: number;
  partiallyPaidCredit: number;
  unpaidLateFees: number;
  totalPayoff: number;
  contractNumber: string;
  customerName: string;
}

/** `PaymentLink.purpose` (Prisma enum `PaymentLinkPurpose`) — Task 39 */
export type LiffPaymentLinkPurpose = 'INSTALLMENT' | 'PAYOFF' | 'AMOUNT';

/**
 * Task 42 — หัวยอดของหน้า `/pay/:token` (server ตัดสินจาก `purpose` + กฎทวงที่สร้างลิงก์ — หน้าเว็บไม่เดาจากยอด):
 * `DUE` "ยอดที่ต้องชำระ" (ลิงก์งวด · ลิงก์ยอดอื่น · แถวเก่า) · `PAYOFF` "ยอดปิดสัญญา" (เฉพาะ purpose PAYOFF) ·
 * `OUTSTANDING` "ยอดค้างชำระ" (ลิงก์แจ้งล็อก) · `PROMISE` "ยอดนัดชำระ" (ลิงก์ยอดนัด)
 */
export type LiffPayAmountKind = 'DUE' | 'PAYOFF' | 'OUTSTANDING' | 'PROMISE';

/**
 * Task 42 — แถว "นำไปชำระ (งวดเก่าก่อน)" ของหน้า `/pay/:token` = สิ่งที่ webhook PaySolutions จะกระจายเงินของลิงก์นี้ ณ ตอนเปิดหน้า
 * (ฟังก์ชันเดียวกับที่ webhook ใช้ — `paysolutions/pay-allocation.ts`):
 * `INSTALLMENT` ค่างวดของงวดที่ยังไม่เคยจ่าย · `INSTALLMENT_REMAINING` ค่างวดที่เหลือของงวดที่จ่ายมาบางส่วน · `LATE_FEE` ค่าปรับ ·
 * `PARTIAL` เงินไม่พอปิดงวด — ยอดที่ลงงวดนั้น · `LEFT_AFTER` ยอดที่งวดนั้นยังค้างหลังชำระ ·
 * `SURPLUS` เงินที่เกินทุกงวดค้าง (webhook พักเป็นเงินรับล่วงหน้า)
 */
export type LiffPayAllocationLine =
  | {
      kind: 'INSTALLMENT' | 'INSTALLMENT_REMAINING' | 'LATE_FEE' | 'PARTIAL' | 'LEFT_AFTER';
      installmentNo: number;
      amount: number;
    }
  | { kind: 'SURPLUS'; amount: number };

/** Payment link data resolved by GET /line-oa/pay/:token */
export interface LiffPaymentLinkData {
  valid: boolean;
  token: string;
  amount: number;
  status: string;
  expiresAt: string;
  /**
   * Task 39 — เงินของลิงก์จ่ายอะไร: `INSTALLMENT` (ยอดคงค้างของงวด `payment`) ⇒ หน้าเว็บส่งเลขงวด · `PAYOFF` (ยอดปิดสัญญา) /
   * `AMOUNT` (ยอดค้างรวมแจ้งล็อก · ยอดนัด) ⇒ ส่ง token แล้ว server ใช้ยอดของลิงก์ · `null` = แถวเก่า/ไม่ใช่ลิงก์ของสัญญา ·
   * `payment` ของลิงก์ที่ไม่ใช่ `INSTALLMENT` = งวดค้างแรก (แสดงเท่านั้น)
   */
  purpose: LiffPaymentLinkPurpose | null;
  /** Task 42 — หัวยอด (server ตัดสิน) */
  amountKind: LiffPayAmountKind;
  /** Task 42 — วันนัดชำระของลิงก์ยอดนัด (ISO) · อื่น ๆ = null */
  promiseDate: string | null;
  /** Task 42 — แถว "นำไปชำระ (งวดเก่าก่อน)" ของลิงก์ `AMOUNT` · อื่น ๆ = null */
  allocation: LiffPayAllocationLine[] | null;
  contract: {
    id: string;
    contractNumber: string;
    customer: { name: string };
  };
  payment: {
    installmentNo: number;
    amountDue: number;
    lateFee: number;
    dueDate: string;
  } | null;
  promptPay?: {
    qrDataUrl: string | null;
    accountName: string;
    maskedId: string;
  };
}

/** Response for POST /line-oa/liff/create-payment-link or early-payoff */
export interface LiffPaymentLinkResult {
  url: string;
  token: string;
  totalPayoff?: number;
}
