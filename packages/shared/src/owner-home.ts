import type { Company } from './company-access';
import type { OwnerHomeIntake } from './owner-home-intake';
import type { OwnerHomeFinance, OwnerHomeProfit } from './owner-home-money';

export type OwnerSection<T> = { status: 'ready'; data: T } | { status: 'unavailable' };
export interface OwnerWorkItem {
  label: string;
  count: number;
  amount: number | null;
  href: string;
  branchNames?: string[];
  documents?: { label: string; href: string }[];
}
export interface OwnerBranchSales {
  id: string;
  name: string;
  sales: number;
  units: number;
  profit: number | null;
  known: number;
  bills: number;
}
export interface OwnerEmployeeSales {
  id: string;
  /** ชื่อดิบ (บัญชีระบบขึ้นต้น "บัญชีระบบ · ") — จัดชื่อบนจอด้วย staffDisplayName({ name, nickname }) */
  name: string;
  /** ชื่อเล่นของพนักงานในระบบ · แถวประวัติ Tooltify (ชื่อคัดลอกจากไฟล์นำเข้า) ไม่มีช่องนี้ */
  nickname?: string | null;
  amount: number;
  units: number;
}

export interface OwnerHomeShop {
  sales: OwnerSection<{
    amount: number;
    units: number;
    employees: OwnerEmployeeSales[];
    employeesByPeriod: Record<OwnerPeriod, OwnerEmployeeSales[]>;
  }>;
  branches: OwnerSection<OwnerBranchSales[]>;
  cashVariance: OwnerSection<OwnerWorkItem>;
  poApproval: OwnerSection<OwnerWorkItem>;
  stockApproval: OwnerSection<OwnerWorkItem>;
  payables: OwnerSection<{
    amount: number;
    count: number;
    rows: { id: string; number: string; amount: number; dueDate: string }[];
  }>;
}
export type OwnerPeriod = 'today' | 'monthToDate' | 'previousToDate' | 'previousMonth';
export type OwnerDeviceCounts = Record<OwnerPeriod, number | null>;
export interface OwnerDeviceActivity {
  periods: Record<OwnerPeriod, { start: string; end: string }>;
  sold: OwnerSection<OwnerDeviceCounts>;
  received: OwnerSection<OwnerDeviceCounts>;
}
export interface OwnerHomeResponse {
  devices?: OwnerDeviceActivity;
  asOf: string;
  companies: Company[];
  shop?: OwnerSection<OwnerHomeShop>;
  financeWork?: OwnerSection<OwnerWorkItem>;
  finance?: OwnerSection<OwnerHomeFinance>;
  profit: OwnerSection<OwnerHomeProfit>;
  intake?: OwnerSection<OwnerHomeIntake>;
  /** Tooltify (old system) history before the 1 Dec 2026 cutover. */
  legacyHistory?: {
    /** Periods whose figures include Tooltify history. */
    periods: OwnerPeriod[];
    /** Tooltify device lines without a verified branch: in sales and profit, not in sold units. */
    unattributedDevices?: Partial<Record<OwnerPeriod, number>>;
    /** Pre-cutover periods whose Tooltify history could not be read (figures withheld). */
    unavailable?: OwnerPeriod[];
  };
}
