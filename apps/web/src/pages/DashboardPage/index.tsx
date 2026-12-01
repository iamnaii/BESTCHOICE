import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router';
import { useAuth } from '@/contexts/AuthContext';
import { useLayout } from '@/components/layout/LayoutContext';
import { DashboardSkeleton } from '@/components/ui/page-skeletons';

const StaffHome = lazy(() => import('./components/StaffHome'));
const ManagementDashboard = lazy(() => import('./ManagementDashboard'));
const OwnerHomePage = lazy(() => import('@/pages/OwnerHomePage'));
const ShopHomePage = lazy(() => import('@/pages/ShopHomePage'));

/**
 * หน้า `/` เลือกตามโซนที่สวิตช์เมนูอยู่ (workZone ไม่ใช่ currentZone — กดเฟืองตั้งค่าแล้วกลับมา
 * ยังได้หน้าเดิมที่ทำงานอยู่): โซนหน้าร้าน → ภาพรวมเจ้าของ หรือหน้าหลักหน้าร้านตามบทบาท; โซนการเงิน → ของเดิม
 */
export default function DashboardPage() {
  const { user } = useAuth();
  const { workZone } = useLayout();
  const [params] = useSearchParams();
  if (!user) return <DashboardSkeleton />;
  const requestedZone = params.get('zone');
  const ownerLanding = user.role === 'OWNER' && (workZone === 'shop' || requestedZone === 'shop' || (!requestedZone && user.accessibleCompanies?.length === 1));
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      {ownerLanding ? (
        <OwnerHomePage />
      ) : workZone === 'shop' ? (
        <ShopHomePage />
      ) : user.role === 'SALES' ? (
        <StaffHome />
      ) : (
        <ManagementDashboard />
      )}
    </Suspense>
  );
}
