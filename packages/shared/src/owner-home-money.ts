export type OwnerMoneyCompany = 'SHOP' | 'FINANCE';

export interface OwnerReceiptRow {
  id: string;
  contractId: string;
  number: string;
  paidAt: string;
  branchName: string;
  amount: number;
  beforeVat: number | null;
  vat: number | null;
  lateFee: number | null;
  rounding: number | null;
  advance: number | null;
}

export interface OwnerHomeFinance {
  receipts: {
    status: 'ready' | 'review' | 'unavailable';
    amount: number | null;
    rows: OwnerReceiptRow[];
  };
  portfolio: {
    overdue: number;
    dueToday: number;
    outstanding: number;
    aging: { label: string; count: number; amount: number }[];
    branches: { branchId: string; branchName: string; overdue: number }[];
  } | null;
}

export interface OwnerProfitMonth {
  month: string;
  partial: boolean;
  perCompany: Partial<Record<OwnerMoneyCompany, number>>;
  shopGross?: number;
  consolidated?: {
    status: 'ready' | 'review' | 'unavailable';
    amount: number | null;
    count: number | null;
    eliminated: number | null;
    issues: string[];
  };
}

export interface OwnerHomeProfit {
  current: OwnerProfitMonth;
  trend: OwnerProfitMonth[];
}

export interface OwnerHomeBanks {
  rows: {
    company: OwnerMoneyCompany | 'UNATTRIBUTED';
    accountCode: string;
    name: string;
    balance: number;
  }[];
}
