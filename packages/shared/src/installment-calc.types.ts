import Decimal from 'decimal.js';

export interface BcConfig {
  minDownPct: Decimal;
  commissionPct: Decimal;
  vatPct: Decimal;
  /** Map of months → total-contract interest pct. e.g. { 12: 0.50 } */
  ratePctByMonths: Map<number, Decimal>;
  allowedMonths: number[];
}

export interface BcCalcInput {
  installmentPrice: Decimal;
  months: number;
  /** Override down payment as percentage. Mutually exclusive with customDownAmount. */
  downPct?: Decimal;
  /** Override down payment as amount. Mutually exclusive with downPct. */
  customDownAmount?: Decimal;
  config: BcConfig;
}

export interface BcCalcOutput {
  sellingPrice: Decimal;
  downPct: Decimal;
  downAmount: Decimal;
  financedAmount: Decimal;
  interestPct: Decimal;
  interestAmount: Decimal;
  commissionPct: Decimal;
  commissionAmount: Decimal;
  subtotal: Decimal;
  vatAmount: Decimal;
  totalWithVat: Decimal;
  monthlyPayment: Decimal;
  financeToShop: Decimal;
  isValid: boolean;
  errors: string[];
}

export type GfinCondition = 'HAND_1' | 'HAND_2';
/** TABLET (iPad) ส่ง GFIN ได้ตั้งแต่ 2026-09-11 — ถือเป็นมือ 1 (HAND_1) เสมอ */
export type ProductCategoryForGfin = 'PHONE_NEW' | 'PHONE_USED' | 'TABLET';

export interface GfinModelMappingRow {
  id: string;
  gfinSeries: string;
  gfinVariant: string | null;
  storage: string;
  condition: GfinCondition;
  maxPrice: Decimal;
  modelMatchPattern: string;
  isActive: boolean;
}

export interface GfinOverpriceRuleRow {
  id: string;
  label: string;
  seriesPattern: string;
  condition: GfinCondition;
  allowance: Decimal;
  /** ผ่อนได้สูงสุด (งวด) ของซีรีส์/สภาพนี้ตามตารางราคา GFIN — null = ไม่จำกัด */
  maxMonths: number | null;
  /** ดาวน์ขั้นต่ำ % ของกลุ่มรุ่นนี้ (เต็มร้อย: 30 = 30%) · null = ใช้ค่าตั้ง gfin.minDownPct */
  minDownPct: number | null;
  isActive: boolean;
}

export interface GfinRateFactorRow {
  months: number;
  /** % คอมมิชชั่นที่ร้านเลือกในหน้า GFIN — เรทต่างกันตามค่านี้ (มือถือ 15 · iPad 5) */
  shopCommissionPct: number;
  factor: Decimal;
  feePerInstallment: Decimal;
  isActive: boolean;
}

export interface ProductForGfin {
  brand: string;
  model: string;
  storage: string;
  category: ProductCategoryForGfin;
}

export interface GfinCalcInput {
  installmentPrice: Decimal;
  product: ProductForGfin;
  months: number;
  /** สัดส่วนดาวน์ที่แจ้ง GFIN (0.25 = 25%) — default 0.25 */
  downPct?: Decimal;
  /**
   * เงินดาวน์ที่ลูกค้าวางเป็นบาท (ชนะ downPct) — ปัดขึ้นหลักร้อย · ดาวน์จริง = ค่านี้ (ปัดแล้ว)
   * - ส่ง `minDownPct` (หน้าขาย/หน้าร้าน): **วิธีเครื่องมือพนักงาน** (เจ้าของเลือกแบบ ก 4/12/2569) — คง % ดาวน์ขั้นต่ำ
   *   แล้วลดราคาสินค้าที่กรอก GFIN: ยอดจัดที่ต้องการ = ยอดจัดขั้นต่ำ − (เงินที่วาง − ดาวน์ขั้นต่ำที่ลูกค้าวาง)
   *   → ราคาที่กรอก = min(ราคาส่ง, ปัดขึ้นหลัก 500(ยอดจัดที่ต้องการ ÷ (1 − % ขั้นต่ำ))) → ยอดจัด/ดาวน์ตามที่ GFIN คิดจริง
   *   (ดาวน์ = ปัดขึ้นบาท(ราคาที่กรอก × % ขั้นต่ำ)) · ไม่เกินดาวน์ขั้นต่ำ = ผลของแผนขั้นต่ำ (`gfinPriceIn`)
   * - ไม่ส่ง `minDownPct`: ดาวน์ตามสูตรที่แจ้ง GFIN = ค่านี้ + ส่วนลดดาวน์ (ผลเดิม)
   * **ไม่ตรวจขั้นต่ำ/เพดาน — ผู้เรียกตรวจเอง**
   */
  customerDownAmount?: Decimal;
  /**
   * ดาวน์ขั้นต่ำของรุ่น (สัดส่วน 0.30 = 30%) — ส่วนลดดาวน์ที่ใช้ = ค่าที่ต่ำกว่าของ ส่วนลดดาวน์ กับ ราคาส่ง × ค่านี้
   * ใช้ทั้งโหมดบาท (`customerDownAmount`) และโหมด `downPct` ⇒ เครื่องฟรีดาวน์: ดาวน์ที่เพิ่มลดยอดจัด 1:1
   * (คำตัดสินเจ้าของ 2026-12-01 · สเปค web-shop-freedown-rate2-1to1) · ไม่ส่ง = ส่วนลดเต็ม (ผลเดิม)
   * ที่ดาวน์ขั้นต่ำพอดี และเครื่องที่ส่วนลดไม่เกินดาวน์ขั้นต่ำ ได้ผลเดิมทุกตัว
   */
  minDownPct?: Decimal;
  /** % คอมมิชชั่นที่ร้านเลือก (15 = 15%) — default = ค่าของ rateFactor; ต้องตรงกับ rateFactor */
  shopCommissionPct?: Decimal;
  /** ค่าทำสัญญาที่ GFIN หักจากยอดโอนให้ร้าน — default 100 */
  contractFee?: Decimal;
  mapping: GfinModelMappingRow;
  overpriceRule: GfinOverpriceRuleRow | null;
  rateFactor: GfinRateFactorRow;
  /**
   * ที่มาเครื่อง — GFIN ให้ OVER เต็มเฉพาะเครื่องไทย เครื่องนอกได้ครึ่งเดียว (เจ้าของยืนยัน 2026-09-26)
   * null = ยังไม่ระบุไทย/นอก → คิดแบบเครื่องนอกไว้ก่อน: ราคาส่งครึ่ง OVER เป็นยอดที่ GFIN รับแน่นอน
   * (เครื่องไทยส่งต่ำกว่าเพดานได้ แต่เครื่องนอกส่ง OVER เต็มไม่ได้) — ค่างวดจึงต่ำกว่าแบบ OVER เต็มเล็กน้อย
   * ไม่ส่งมาเลย (undefined) = OVER เต็มตามพฤติกรรมเดิม สำหรับผู้เรียกที่ไม่รู้ที่มาเครื่อง
   */
  deviceOrigin?: GfinDeviceOrigin | null;
}

export type GfinDeviceOrigin = 'THAI' | 'IMPORTED';

export interface GfinCalcOutput {
  /** OVER ตามกฎในตาราง (ก่อนปรับตามที่มาเครื่อง) */
  allowanceFull: Decimal;
  /** สัดส่วน OVER ที่ใช้จริง — 1 = เต็ม · 0.5 = เครื่องนอก/ยังไม่ระบุ */
  allowanceFactor: Decimal;
  /** OVER ที่บวกเข้าราคาส่งจริง = allowanceFull × allowanceFactor */
  allowanceApplied: Decimal;
  gfinSubmitPrice: Decimal;
  /** ส่วนต่างราคาส่งสูงสุด − ราคาผ่อนที่ต้องการ → เอามาลดดาวน์ให้ลูกค้า (กติกาของร้าน) */
  downDiscount: Decimal;
  /** ส่วนลดดาวน์ที่ใช้จริง = `downDiscount` ไม่เกินดาวน์ตามสูตรของแผนขั้นต่ำเมื่อส่ง `minDownPct` */
  downDiscountApplied: Decimal;
  downPct: Decimal;
  /** ดาวน์ที่แจ้ง GFIN = ราคาที่กรอก GFIN (`gfinPriceIn`) × downPct */
  downAmountByFormula: Decimal;
  /** ใบราคา GFIN (ราคากลางของรุ่น) — ช่อง "ราคาสินค้า" ในฟอร์มขอสินเชื่อ GFIN */
  gfinListPrice: Decimal;
  /** ราคาสินค้าที่กรอก GFIN = ใบราคา + OVER − ส่วนลด · โหมด % = ราคาส่งเต็ม · โหมดบาทดาวน์เพิ่ม = ลดลงตามเครื่องมือพนักงาน */
  gfinPriceIn: Decimal;
  /** OVER ที่กรอก GFIN = max(0, min(OVER ที่ใช้ได้, ราคาที่กรอก − ใบราคา)) */
  gfinOver: Decimal;
  /** ส่วนลดที่กรอก GFIN = max(0, ใบราคา − ราคาที่กรอก) */
  gfinListDiscount: Decimal;
  /**
   * ดาวน์ที่ลูกค้าจ่ายจริง = ปัดขึ้นหลักร้อย(ดาวน์ตามสูตร − `downDiscountApplied`) ไม่ต่ำกว่า 0 (คำตัดสินเจ้าของ 2026-11-19)
   * โหมดบาท = เงินที่วาง (ปัดแล้ว)
   */
  downAmountActual: Decimal;
  /** ยอดจัดสินเชื่อหลังหักเงินดาวน์ */
  financedAmount: Decimal;
  /** รวมเงินผ่อนต่องวด = ceil(ยอดจัด × เรท) + ค่าล็อกเครื่อง (ปัดขึ้นเป็นบาทตาม GFIN) */
  monthlyPayment: Decimal;
  totalPayback: Decimal;
  feePerInstallment: Decimal;
  shopCommissionPct: Decimal;
  /** ค่าคอมมิชชั่นสุทธิ = ยอดจัด × %คอม */
  shopCommissionAmount: Decimal;
  contractFee: Decimal;
  /** ยอดโอนให้ร้านค้าสุทธิ = ยอดจัด + คอม − ค่าทำสัญญา */
  netTransferToShop: Decimal;
  /** ร้านรับรวม = ดาวน์จริงจากลูกค้า + ยอดโอนจาก GFIN */
  shopTotalReceived: Decimal;
  /** ราคาผ่อนที่ต้องการสูงกว่าราคาส่งสูงสุด → ไม่มีส่วนลดดาวน์ และร้านได้น้อยกว่าราคาผ่อน */
  priceAboveSubmit: boolean;
  isValid: boolean;
  errors: string[];
}
