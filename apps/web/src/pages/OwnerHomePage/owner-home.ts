import { resolveCompanyAccess, type OwnerSection } from '@installment/shared';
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
  const params = new URLSearchParams({ startDate: date, endDate: date, asOf, ownerShopSales: 'true' });
  if (branchId) params.set('branchId', branchId);
  if (missingCost) params.set('missingCost', 'true');
  return getWorkZoneHref('/sales?' + params, 'shop');
}
