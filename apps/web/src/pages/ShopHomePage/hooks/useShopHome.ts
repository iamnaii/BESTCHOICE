import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import { useUiFlags } from '@/hooks/useUiFlags';
import type { ShopHomeResponse } from '../types';

/** ข้อมูลหน้าหลักหน้าร้านทั้งหน้าจาก endpoint เดียว — staleTime ตั้งโดย OWNER เหมือน ManagementDashboard */
export function useShopHome() {
  const { user } = useAuth();
  const { cacheTtlDashboard } = useUiFlags();
  return useQuery<ShopHomeResponse>({
    queryKey: ['shop-home', user?.id, user?.role, user?.branchId, user?.accessibleCompanies],
    queryFn: async () => (await api.get('/shop-home')).data,
    staleTime: cacheTtlDashboard * 1000,
  });
}
