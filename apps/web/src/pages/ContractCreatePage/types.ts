export interface Product {
  deviceOrigin?: 'THAI' | 'IMPORTED' | null;
  shopWarrantyDays?: number | null;
  effectiveShopWarrantyDays?: number | null;
  warrantyTerms?: string | null;
  id: string;
  name: string;
  brand: string;
  model: string;
  category: string;
  status: string;
  /** ขั้นเลือกสินค้า (แบบ ก) — API ส่งแถว Product เต็มอยู่แล้ว · ของที่กู้จากร่างรุ่นเก่าอาจไม่มี */
  storage?: string | null;
  color?: string | null;
  imeiSerial?: string | null;
  batteryHealth?: number | null;
  wasPreviouslyDamaged?: boolean;
  branchId: string;
  branch: { id: string; name: string };
  /** B0: แหล่งราคาจริง (คอลัมน์) — API ส่งเป็น string เพราะ Prisma.Decimal serialize เป็น string */
  cashPrice?: string | null;
  installmentPrice?: string | null;
  prices: { id: string; label: string; amount: string; isDefault: boolean }[];
}

/** ของแถมของสัญญา (อุปกรณ์เสริม) — รูปขั้นต่ำที่ช่องเลือกของแถมใช้ */
export type ContractBundleProduct = import('@/components/bundle/BundleSearch').BundleProduct & { branchId?: string };

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  chatPlaceholder?: boolean;
  nationalId: string;
  salary: string | null;
  occupation: string | null;
  salaryPayDay: number | null;
  activeContracts?: number;
  overdueContracts?: number;
}

export interface InterestConfig {
  id: string;
  name: string;
  productCategories: string[];
  interestRate: string;
  minDownPaymentPct: string;
  storeCommissionPct: string;
  vatPct: string;
  minInstallmentMonths: number;
  maxInstallmentMonths: number;
  /** งวดที่มีอัตราดอกเบี้ยรายงวด (เรียงน้อยไปมาก) · ว่าง/ไม่มี = ไม่มีตารางรายงวด ใช้ช่วงต่ำสุด–สูงสุด */
  allowedMonths?: number[];
}

export interface CustReferenceData {
  prefix: string;
  firstName: string;
  lastName: string;
  phone: string;
  relationship: string;
}

export interface OcrAddressStructured {
  houseNo: string;
  moo: string;
  village: string;
  soi: string;
  road: string;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
}

export interface OcrResult {
  nationalId: string | null;
  nationalIdValid: boolean;
  prefix: string | null;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  birthDate: string | null;
  address: string | null;
  addressStructured: OcrAddressStructured | null;
  issueDate: string | null;
  expiryDate: string | null;
  confidence: number;
}
