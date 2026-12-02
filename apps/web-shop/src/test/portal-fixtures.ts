import type {
  LiffAfterSalesResponse,
  LiffContract,
  LiffContractResponse,
  LiffDeviceWarranty,
  LiffEarlyPayoffQuote,
  LiffHistoryResponse,
  LiffPayment,
  LiffProfileResponse,
  LiffPurchase,
} from '@installment/shared';
import type { CustomerReceiptRow, ShopAccountSessionView } from '@/types/shop-account';

export const CONTRACT_ID = '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b';
export const CONTRACT_NUMBER = 'BCP2610-00123';
export const TRACKING_ID = '7d0f3a4e-1c2b-4f5a-9e8d-0a1b2c3d4e5f';
export const SALE_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
export const RECEIPT_ID = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';
/** 30 พ.ย. 2569 10:00 เวลาไทย */
export const NOW = new Date('2026-11-30T03:00:00Z');

function dueIso(no: number): string {
  return new Date(Date.UTC(2026, 7 + no - 1, 15)).toISOString();
}

export function payment(no: number, overrides: Partial<LiffPayment> = {}): LiffPayment {
  return {
    installmentNo: no,
    dueDate: dueIso(no),
    amountDue: 1515.83,
    amountPaid: 0,
    lateFee: 0,
    status: 'PENDING',
    paidDate: null,
    paymentMethod: null,
    ...overrides,
  };
}

export function paidPayment(no: number, overrides: Partial<LiffPayment> = {}): LiffPayment {
  return payment(no, {
    amountPaid: 1515.83,
    status: 'PAID',
    paidDate: dueIso(no),
    paymentMethod: 'QR_EWALLET',
    ...overrides,
  });
}

/** เครื่องใหม่ อยู่ในประกันศูนย์ถึง 9 ส.ค. 2570 */
export function deviceWarranty(overrides: Partial<LiffDeviceWarranty> = {}): LiffDeviceWarranty {
  return {
    title: 'iPhone 15 128GB',
    imeiSerial: null,
    purchasedAt: '2026-08-02T03:00:00Z',
    shopWarrantyStartDate: null,
    shopWarrantyEndDate: null,
    shopWarrantyDays: null,
    shopWarrantyDaysLeft: null,
    manufacturerWarrantyEndDate: '2027-08-09T00:00:00Z',
    manufacturerWarrantyDaysLeft: 252,
    exchangeUntil: null,
    exchangeDaysLeft: null,
    status: 'IN_MANUFACTURER',
    ...overrides,
  };
}

/** มือ 2 ซื้อ 26 พ.ย. 2569 · ประกันร้าน 90 วันถึง 23 ก.พ. 2570 · เปลี่ยนได้ถึง 2 ธ.ค. 2569 */
export function shopWarrantyDevice(
  overrides: Partial<LiffDeviceWarranty> = {},
): LiffDeviceWarranty {
  return deviceWarranty({
    title: 'iPhone 13 128GB',
    purchasedAt: '2026-11-26T05:00:00Z',
    shopWarrantyStartDate: '2026-11-26T05:00:00Z',
    shopWarrantyEndDate: '2027-02-23T05:00:00Z',
    shopWarrantyDays: 90,
    shopWarrantyDaysLeft: 86,
    manufacturerWarrantyEndDate: null,
    manufacturerWarrantyDaysLeft: null,
    exchangeUntil: '2026-12-02T05:00:00Z',
    exchangeDaysLeft: 3,
    status: 'IN_SHOP_WARRANTY',
    ...overrides,
  });
}

export function contract(overrides: Partial<LiffContract> = {}, paidThrough = 4): LiffContract {
  const payments = Array.from({ length: 12 }, (_, i) =>
    i + 1 <= paidThrough ? paidPayment(i + 1) : payment(i + 1),
  );
  return {
    id: CONTRACT_ID,
    contractNumber: CONTRACT_NUMBER,
    status: 'ACTIVE',
    dunningStage: 'NONE',
    daysOverdue: 0,
    product: 'iPhone 15 128GB',
    sellingPrice: 25000,
    downPayment: 7000,
    monthlyPayment: 1515.83,
    totalMonths: 12,
    paidInstallments: paidThrough,
    totalOutstanding: 1515.83 * (12 - paidThrough),
    createdAt: '2026-08-01T03:00:00Z',
    payments,
    journey: {
      credit: { checkedAt: '2026-08-01T03:00:00Z', approvedAt: '2026-08-01T05:00:00Z' },
      startedAt: '2026-08-02T03:00:00Z',
      finishedAt: null,
      finishKind: null,
      remainingInstallments: 12 - paidThrough,
      scheduledEndDate: dueIso(12),
    },
    warranty: deviceWarranty(),
    ...overrides,
  };
}

export function purchase(overrides: Partial<LiffPurchase> = {}): LiffPurchase {
  return {
    saleId: SALE_ID,
    saleType: 'CASH',
    purchasedAt: '2026-11-26T05:00:00Z',
    device: shopWarrantyDevice(),
    ...overrides,
  };
}

export function contractsResponse(
  overrides: Partial<LiffContractResponse> = {},
): LiffContractResponse {
  return {
    customer: { name: 'สมหญิง ใจดี' },
    contracts: [contract()],
    purchases: [],
    warrantyTerms: [
      'รับประกันเครื่อง 90 วันนับจากวันซื้อ',
      'พบตำหนิจากการผลิตภายใน 7 วัน เปลี่ยนเครื่องรุ่นเดิมได้',
    ],
    ...overrides,
  };
}

export const sessionView: ShopAccountSessionView = {
  verified: true,
  customerName: 'สมหญิง ใจดี',
  expiresAt: '2026-12-30T03:00:00Z',
  remember: true,
};

export const profileView: LiffProfileResponse = {
  name: 'สมหญิง ใจดี',
  phone: '081-XXX-5678',
  lineDisplayName: '',
  contractCount: 1,
  totalPoints: 0,
};

export function historyResponse(): LiffHistoryResponse {
  const row = (
    no: number,
    paidDate: string,
    method: string,
    amountPaid = 1515.83,
    lateFee = 0,
  ) => ({
    contractNumber: CONTRACT_NUMBER,
    installmentNo: no,
    amountPaid,
    paidDate,
    paymentMethod: method,
    lateFee,
    receiptId: null,
  });
  return {
    customer: { name: 'สมหญิง ใจดี' },
    payments: [
      row(4, '2026-11-14T04:00:00Z', 'QR_EWALLET'),
      row(3, '2026-10-16T04:00:00Z', 'CASH', 1565.83, 50),
      row(2, '2026-09-15T04:00:00Z', 'QR_EWALLET'),
      row(1, '2026-08-13T04:00:00Z', 'BANK_TRANSFER'),
    ],
  };
}

export function receiptRows(): CustomerReceiptRow[] {
  return [
    {
      id: RECEIPT_ID,
      receiptNumber: 'RT-202611-00184',
      receiptType: 'INSTALLMENT',
      amount: 1515.83,
      paidDate: '2026-11-14T04:00:00Z',
      paymentMethod: 'QR_EWALLET',
      installmentNo: 4,
      contractNumber: CONTRACT_NUMBER,
      hasFile: true,
    },
    {
      id: 'c3d4e5f6-a7b8-4c9d-8e0f-2a3b4c5d6e7f',
      receiptNumber: 'RT-202610-00121',
      receiptType: 'INSTALLMENT',
      amount: 1565.83,
      paidDate: '2026-10-16T04:00:00Z',
      paymentMethod: 'CASH',
      installmentNo: 3,
      contractNumber: CONTRACT_NUMBER,
      hasFile: false,
    },
  ];
}

/** mockup EarlyPayoff: ยอดปิด 10,126.65 · ส่วนลด 50% 1,999.99 · งวดคงเหลือ 8 */
export const payoffQuote: LiffEarlyPayoffQuote = {
  remainingMonths: 8,
  dueMonths: 0,
  discountPct: 50,
  remainingPrincipal: 8126.66,
  remainingInterest: 3999.98,
  discount: 1999.99,
  partiallyPaidCredit: 0,
  unpaidLateFees: 0,
  totalPayoff: 10126.65,
  contractNumber: CONTRACT_NUMBER,
  customerName: 'สมหญิง ใจดี',
};

export function afterSalesResponse(): LiffAfterSalesResponse {
  return {
    linked: true,
    cases: [
      {
        caseNumber: 'AS-20261128-0003',
        outcome: 'REPAIR',
        stageLabel: 'กำลังซ่อม',
        deviceName: 'iPhone 15 128GB',
        branchName: 'สาขาลพบุรี',
        steps: [
          { title: 'รับเรื่องแล้ว', state: 'done', hint: null },
          { title: 'กำลังซ่อม', state: 'now', hint: 'ส่งศูนย์บริการ 29 พ.ย. 69' },
          { title: 'รอรับเครื่อง', state: 'idle', hint: null },
          { title: 'ปิดเคส', state: 'idle', hint: null },
        ],
        updatedAt: '2026-11-29T04:00:00Z',
        costLine: 'ไม่มีค่าใช้จ่าย (อยู่ในประกัน)',
      },
    ],
  };
}
