import { thaiDateShort, timeHHMM } from '@/pages/ShopHomePage/format';
import {
  resolveCompanyAccess,
  type Company,
  type OwnerHomeProfit,
  type OwnerHomeResponse,
  type OwnerPeriod,
  type OwnerProfitWindow,
  type OwnerSection,
  staffDisplayName,
} from '@installment/shared';
import { useAuth } from '@/contexts/AuthContext';
import { useLayout } from '@/components/layout/LayoutContext';
import { toBangkokDateString } from '@/lib/date';
import { getWorkZoneHref } from '@/config/menu';

export function useOwnerScope() {
  const { user } = useAuth();
  const { workZone } = useLayout();
  const companies =
    user?.role === 'OWNER'
      ? resolveCompanyAccess(user.role, user.accessibleCompanies, user.primaryCompany).accessible
      : [];
  return {
    companies,
    workZone,
    queryKey: [
      'owner-home',
      user?.id,
      user?.role,
      user?.branchId,
      companies.slice().sort().join(','),
      workZone,
    ],
  };
}

export function ready<T>(section: OwnerSection<T> | undefined): T | undefined {
  return section?.status === 'ready' ? section.data : undefined;
}

export function amount(value: number) {
  return value.toLocaleString('th-TH', { maximumFractionDigits: 2 }) + ' บาท';
}

export function salesHref(asOf: string, branchId?: string, missingCost = false) {
  const date = toBangkokDateString(new Date(asOf));
  const params = new URLSearchParams({
    startDate: date,
    endDate: date,
    asOf,
    ownerShopSales: 'true',
  });
  if (branchId) params.set('branchId', branchId);
  if (missingCost) params.set('missingCost', 'true');
  return getWorkZoneHref('/sales?' + params, 'shop');
}

export function ownerPeriodLabel(period: { start: string; end: string }, timed: boolean) {
  const first = thaiDateShort(period.start);
  const last = thaiDateShort(period.end);
  const days = first === last ? first : first + ' – ' + last;
  return timed ? days + ' ถึง ' + timeHHMM(period.end) + ' น.' : days;
}

export type ProfitFigure = Pick<OwnerProfitWindow, 'status' | 'amount'>;

export function currentProfit(
  report: OwnerHomeProfit | undefined,
  companies: Company[],
): ProfitFigure {
  const current = report?.current;
  if (companies.length === 2)
    return current?.consolidated ?? { amount: null, status: 'unavailable' };
  const net = current?.perCompany[companies[0]];
  return { amount: net ?? null, status: net == null ? 'unavailable' : 'ready' };
}

export function profitText(period?: ProfitFigure) {
  if (period?.status === 'ready' && period.amount != null) return amount(period.amount);
  return period?.status === 'review'
    ? 'รอตรวจยอดระหว่าง SHOP กับ FINANCE'
    : 'ข้อมูลกำไรยังไม่พร้อม';
}

const periodOptions: { key: OwnerPeriod; label: string }[] = [
  { key: 'today', label: 'วันนี้' },
  { key: 'monthToDate', label: 'เดือนนี้ถึงวันนี้' },
  { key: 'previousToDate', label: 'ช่วงเดียวกันเดือนก่อน' },
  { key: 'previousMonth', label: 'เดือนที่แล้วเต็มเดือน' },
];

export function visibleOwnerPeriods(fullPrior: boolean) {
  return periodOptions.filter(({ key }) => key !== 'previousToDate' || !fullPrior);
}

// Tooltify history before the 1 Dec 2026 cutover (owner decision 2 Dec 2026 to include it).
// Owner-approved wording (2 Dec 2026).
export const LEGACY_LABEL = 'ข้อมูลจากระบบเก่า';
export const LEGACY_FOOTNOTE =
  'ช่วงก่อน 1 ธ.ค. 2569 ใช้ยอดขาย กำไร และเครื่องรับเข้าจากระบบเก่า (Tooltify) — กำไรของระบบเก่าคือราคาขายลบต้นทุนตามที่ระบบเก่าบันทึก ไม่ใช่กำไรตามบัญชี';
export const LEGACY_RECEIVED_NOTE = ' · ช่วงก่อน 1 ธ.ค. 2569 นับจากประวัติรับเข้าของระบบเก่า';

export type LegacyHistory = NonNullable<OwnerHomeResponse['legacyHistory']>;

/**
 * Old-system devices sold in marked periods that are not in the sold count yet (no verified
 * branch). Shows the previous full month when it has any, otherwise the largest marked period.
 */
export function unattributedDeviceCount(legacy?: LegacyHistory) {
  const counts = legacy?.unattributedDevices ?? {};
  const marked = legacy?.periods ?? [];
  if (marked.includes('previousMonth') && (counts.previousMonth ?? 0) > 0)
    return counts.previousMonth!;
  return Math.max(0, ...marked.map((period) => counts[period] ?? 0));
}
/**
 * The API names old-system salespeople `tooltify:<name>` (copied name, no nickname). Staff in this
 * system show "ชื่อ นามสกุล (ชื่อเล่น)" (owner decision 2 Dec 2026).
 */
export function employeeLabel(employee: { id: string; name: string; nickname?: string | null }) {
  const name = staffDisplayName(employee);
  return employee.id.startsWith('tooltify:') ? name + ' · ระบบเก่า' : name;
}
