import type { SupplierDocType } from './supplier-doc.util';
import type { AnglePhotos } from '@/constants/photo-angles';

export interface POItem {
  id: string;
  brand: string;
  model: string;
  color: string | null;
  storage: string | null;
  category: string | null;
  quantity: number;
  unitPrice: string;
  receivedQty: number;
  accessoryType: string | null;
  accessoryBrand: string | null;
  receivingItems?: {
    id: string;
    status: 'PASS' | 'REJECT';
    product: { id: string; status: string } | null;
  }[];
}

export interface GoodsReceivingItem {
  id: string;
  imeiSerial: string | null;
  serialNumber: string | null;
  photos: string[];
  status: 'PASS' | 'REJECT';
  rejectReason: string | null;
  product: { id: string; name: string; imeiSerial: string | null; status: string } | null;
  /** ก้อน 5 — ภาษีซื้อของหน่วย (2dp) · null = ไม่มีสิทธิ์เห็น (Q5) / รับก่อนก้อน 5 */
  receivedVat?: string | null;
}

export interface GoodsReceivingRecord {
  id: string;
  grNumber: string;
  createdAt: string;
  notes: string | null;
  /** ข3 — เอกสารจากผู้จัดจำหน่าย (null = ใบรับของก่อนมีช่องนี้) */
  supplierDocType?: SupplierDocType | null;
  supplierDocNumber?: string | null;
  supplierDocDate?: string | null;
  receivedBy: { id: string; name: string; nickname?: string | null };
  items: GoodsReceivingItem[];
  /** ก้อน 5 — ใบกำกับภาษีของใบรับของ: RECEIVING = เอกสารเดิมเป็นใบกำกับ · LATER = บันทึกภายหลัง · null = ยังไม่มี */
  taxInvoice?: { number: string; date: string; source: 'RECEIVING' | 'LATER' } | null;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  orderDate: string;
  expectedDate: string | null;
  orderedAt: string | null;
  /** Row creation time (Prisma default) — the history's "สร้าง" timestamp. */
  createdAt?: string;
  dueDate: string | null;
  status: string;
  subtotal: string;
  vatAmount: string;
  totalAmount: string;
  discount: string;
  discountAfterVat: string;
  netAmount: string;
  paymentStatus: string;
  paymentMethod: string | null;
  paidAmount: string;
  paymentNotes: string | null;
  attachments: string[];
  notes: string | null;
  /** บัญชีผู้รับเงินของผู้จัดจำหน่ายที่บันทึกไว้ตอนออกใบ (T5-C18) — หน้าจ่ายเงินแสดงให้เห็นว่าโอนเข้าไหน */
  bankNameSnapshot?: string | null;
  bankAccountSnapshot?: string | null;
  supplier: { id: string; name: string; contactName: string | null; phone: string; hasVat: boolean };
  createdBy: { id: string; name: string; nickname?: string | null };
  approvedBy: { id: string; name: string; nickname?: string | null } | null;
  /** ปิดใบ รับไม่ครบ (CLOSED_SHORT — 2026-10-11): ใคร/เมื่อไร/ทำไม — null/ไม่มี = ไม่เคยปิดแบบนี้ */
  closedAt?: string | null;
  closedBy?: { id: string; name: string; nickname?: string | null } | null;
  closeReason?: string | null;
  items: POItem[];
  _count: { products: number };
}

export interface PODetail extends PurchaseOrder {
  goodsReceivings: GoodsReceivingRecord[];
}

export interface ItemForm {
  brand: string;
  category: string;
  model: string;
  color: string;
  storage: string;
  quantity: string;
  unitPrice: string;
  accessoryType: string;
  accessoryBrand: string;
  /** Row re-ordered from an existing accessory SKU (display only — not sent to the API). */
  sourceName?: string;
  sourceCode?: string | null;
  sourceInStock?: number;
}

export type DefectReasonValue =
  | 'SCREEN' | 'BATTERY' | 'IMEI_BLOCKED' | 'BOX_MISSING'
  | 'WRONG_MODEL' | 'DOA' | 'COSMETIC' | 'OTHER';

/** ผลตรวจของหนึ่งชิ้น — '' = ยังไม่ได้เลือก (จอรับทีละเครื่องบังคับกด ผ่าน/ไม่ผ่าน เอง, 2026-09-07) */
export type ReceivingStatus = 'PASS' | 'REJECT' | '';

/** ราคาขาย 3 ช่องของเครื่อง (ชุดเดียวกับการ์ดราคาหน้าเพิ่มเครื่อง): เงินสด · ผ่อน BESTCHOICE · ผ่อน GFIN */
export interface ReceivingPriceFields {
  cash: string;
  bc: string;
  finance: string;
}

export interface ReceivingUnitForm {
  /** เครื่องไทย / เครื่องนอก ('' = ยังไม่ระบุ) — ใช้ค้นราคากลาง (ตั้งทั้งกลุ่มได้) */
  deviceOrigin?: string;
  poItemId: string;
  label: string;
  category: string;
  imeiSerial: string;
  serialNumber: string;
  status: ReceivingStatus;
  /** รายละเอียดที่พิมพ์เอง (ไม่ผ่าน) — ตอนส่งต่อท้ายชื่อข้อที่ไม่ผ่าน (`rejectReasonText`) */
  rejectReason: string;
  /** สาเหตุหลัก — มือถือ/แท็บเล็ตคิดจากข้อที่ไม่ผ่าน (`applyFailedItems`) · อุปกรณ์เสริมเลือกเอง */
  defectReason: DefectReasonValue | '';
  /** ข้อที่ไม่ผ่าน (key ของ `failChips`) — ผ่าน = ว่าง ไม่ต้องติ๊กอะไร (คำสั่งเจ้าของ 3/12) */
  failedItems: string[];
  batteryHealth: string;
  /** ประกันศูนย์ (มือสอง): null = ยังไม่เลือก · false = ยังมี · true = หมดแล้ว */
  warrantyExpired: boolean | null;
  warrantyExpireDate: string;
  hasBox: boolean;
  checklist: { item: string; category: string; passed: boolean; note: string }[];
  /** ราคาเงินสด (ราคาเต็มจำนวน) → Product.cashPrice — the field keeps its old name */
  sellingPrice: string;
  /** ราคาผ่อน BESTCHOICE → Product.installmentPrice (phones only; accessories sell at one price) */
  installmentPrice: string;
  /** ราคาผ่อน GFIN → Product.financePrice · ไม่บังคับ — ว่าง = ระบบเติมจากราคากลางตอนรับ */
  financePrice: string;
  /**
   * ราคากลางชุดที่เติมลงเครื่องนี้ล่าสุด — ช่องที่ยังเท่าชุดนี้ = อัตโนมัติ (เปลี่ยนตามราคากลางได้)
   * ช่องที่แก้เอง = คงไว้ + มีดินสอ "ราคากลาง X" · null/ไม่มี = ยังไม่ได้เติม / ไม่พบ
   */
  templatePrices?: ReceivingPriceFields | null;
  /** กุญแจค้นราคากลาง (`templateLookupQuery`) ของ `templatePrices` — ไม่ตรงกุญแจปัจจุบัน = ต้องค้นใหม่ */
  templateKey?: string | null;
  /** รูปหลักฐานอิสระ (ตำหนิ/ความเสียหาย) → Product.photos + ใบรับของ */
  photos: string[];
  /** รูปสินค้า 6 มุม (มือสอง) → ProductPhoto — ครบ 6 + มีราคา = เข้าคลังพร้อมขายทันที */
  anglePhotos: AnglePhotos;
  /** ราคาทุน/ชิ้น — sent on direct receive; on a PO receive it is the PO line's unitPrice, shown only */
  costPrice: string;
  // Direct-receive-only product attrs (PO-based seeds leave these undefined —
  // the PO unit derives its name from the PO line; direct-receive seeds set them).
  // Required by buildDirectReceiveItem (Task 2 Step 6) + lineToUnits (Task 4 Step 2).
  brand?: string;
  model?: string;
  color?: string;
  storage?: string;
  accessoryType?: string;
  accessoryBrand?: string;
}


/**
 * Body of POST /purchase-orders/:id/approve (ApprovePODto) — approve = order, and the owner
 * may record the payment made on the spot in the same request (2026-09-06).
 */
/** ก้อน 2 (2026-10-05): อนุมัติไม่รับยอดจ่ายอีก — จ่ายผ่านปุ่มบันทึกการจ่ายหลังอนุมัติ */
export interface ApprovePOPayload {
  id: string;
  expectedDate?: string;
}

/** ซื้อสินค้า — one wizard, two ways in: order first (PO) or goods already in hand (direct receive). */
export type PurchaseMode = 'po' | 'receive';

/** The purchase wizard's form (owned by usePOForm) — shared by every step panel. */
export interface PoFormState {
  supplierId: string;
  orderDate: string;
  expectedDate: string;
  notes: string;
  discount: string;
  discountAfterVat: string;
  paymentStatus: string;
  paymentMethod: string;
  paidAmount: string;
  paymentNotes: string;
}

export interface SupplierPaymentMethodOption {
  paymentMethod: string;
  bankName?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  creditTermDays?: number;
  isDefault: boolean;
}

/** One entry of the suppliers list the page loads for the wizard. */
export interface SupplierOption {
  id: string;
  name: string;
  contactName: string | null;
  hasVat: boolean;
  paymentMethods: SupplierPaymentMethodOption[];
}

// ───────────── ก้อน 2 (2026-10-05) — จ่ายเงินผู้จัดจำหน่าย: รูปเดียวกับ API `GET /purchase-orders/:id/payments` ─────────────

export type SupplierPaymentKind = 'DEPOSIT' | 'SETTLEMENT' | 'DEPOSIT_APPLIED' | 'DEPOSIT_REFUND' | 'DEPOSIT_FORFEIT';

export interface SupplierPaymentSummary {
  netAmount: string;
  /** เพดานจ่ายทั้งใบ — = netAmount ปกติ · ใบปิดรับไม่ครบ = มูลค่าของที่รับจริงตามบัญชี (ไม่มี = API รุ่นก่อน ใช้ netAmount) */
  paymentCap?: string;
  /** มัดจำ + ชำระ − มัดจำที่ได้คืน (ไม่นับรายการที่ยกเลิก) */
  paidTotal: string;
  /** เพดานที่ยังจ่ายได้ = paymentCap − paidTotal */
  remainingOnPo: string;
  payableOutstanding: string;
  payableByAccount: Record<string, string>;
  depositOutstanding: string;
  hasBookedPayable: boolean;
  status: string;
}

export interface SupplierPayment {
  id: string;
  kind: SupplierPaymentKind;
  amount: string;
  paidAt: string;
  postedAt: string;
  bankAccountCode: string | null;
  reference: string | null;
  slipUrl: string | null;
  note: string | null;
  receivingId: string | null;
  journalEntryId: string | null;
  journalEntryNo: string | null;
  createdBy: { id: string; name: string; nickname?: string | null } | null;
  createdAt: string;
  voidedAt: string | null;
  voidedBy: { id: string; name: string; nickname?: string | null } | null;
  voidReason: string | null;
  reversalJournalEntryId: string | null;
  reversalJournalEntryNo: string | null;
}

export interface PoPaymentsResponse {
  summary: SupplierPaymentSummary;
  payments: SupplierPayment[];
  /** ยอดจ่ายที่กรอกไว้ก่อนมีเมนูนี้ (ไม่ได้ลงบัญชี) — แสดงเป็นป้ายเท่านั้น */
  legacyPaidAmount: string;
}

export interface RecordSupplierPaymentPayload {
  paidAt: string;
  amount: number;
  /** บัญชีที่จ่าย — ธนาคาร (S11-1202 / S11-1201) ต้องมีสลิป · เงินสดย่อย S11-1106 ไม่บังคับสลิป แต่จ่ายได้ไม่เกินยอดในบัญชี */
  paymentAccountCode: string;
  /** สลิป — บังคับเมื่อจ่ายจากบัญชีธนาคาร */
  slipUrl?: string;
  reference?: string;
  note?: string;
  /** uuid ต่อการเปิดหน้าต่าง — กดซ้ำ/เน็ตส่งซ้ำ API ตอบรายการเดิม */
  requestId?: string;
}

export interface CancelPOPayload {
  depositOutcome?: 'REFUNDED' | 'FORFEITED';
  refundedAt?: string;
  refundAmount?: number;
  slipUrl?: string;
  reason?: string;
}

/** ปิดใบ รับไม่ครบ — `POST /purchase-orders/:id/close-short` (เหตุผลบังคับ · มัดจำค้างส่งผลแบบเดียวกับยกเลิก) */
export interface ClosePOShortPayload {
  reason: string;
  depositOutcome?: 'REFUNDED' | 'FORFEITED';
  refundedAt?: string;
  refundAmount?: number;
  slipUrl?: string;
  depositReason?: string;
}

// ───────────── เจ้าหนี้รายผู้จัดจำหน่ายจากสมุดบัญชี — `GET /purchase-orders/payables/ledger` ─────────────

export interface SupplierLedgerOpenPo {
  id: string;
  poNumber: string;
  netAmount: string;
  /** เพดานจ่าย — = netAmount ปกติ · ใบปิดรับไม่ครบ = ของที่รับจริง (ไม่มี = API รุ่นก่อน) */
  paymentCap?: string;
  paidAmount: string;
  remaining: string;
  dueDate: string | null;
  status: string;
  paymentStatus: string;
}

export interface SupplierLedgerRow {
  supplier: { id: string; name: string; hasVat: boolean };
  opening: string;
  receipts: string;
  payments: string;
  closing: string;
  payableByAccount: Record<string, string>;
  depositsOutstanding: string;
  openPoCount: number;
  nextDue: string | null;
  dueState: 'OVERDUE' | 'DUE_SOON' | 'OK' | 'NONE';
  openPos: SupplierLedgerOpenPo[];
}

export interface SupplierLedgerResponse {
  month: string;
  periodStart: string;
  periodEnd: string;
  totals: { closing: string; depositsOutstanding: string; dueWithin7Days: string; overdue: string; supplierCount: number; openPoCount: number };
  suppliers: SupplierLedgerRow[];
}

export interface SupplierLedgerMovementRow {
  journalEntryId: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  kind: string;
  poNumber: string | null;
  grNumber: string | null;
  paymentId: string | null;
  payableIncrease: string;
  payableDecrease: string;
  depositChange: string;
  running: string;
}

export interface SupplierLedgerMovements {
  supplier: { id: string; name: string; hasVat: boolean };
  month: string;
  opening: string;
  closing: string;
  rows: SupplierLedgerMovementRow[];
}
