import { Navigate, useLocation } from 'react-router';
import { ErrorState } from '@/components/states/ErrorState';
import { PortalLoadingPage, PortalPage } from '@/components/contract/PortalPage';
import { useShopContracts } from '@/hooks/useShopAccount';
import { portalCopy } from '@/lib/portal-copy';
import type { PayRouteState } from '@/lib/portal-route-state';
import { isTrackingId } from '@/lib/portal-storage';
import { ContractEmptyView } from './home/ContractEmptyView';
import { ContractOverview } from './home/ContractOverview';
import { MyDevicesView } from './home/MyDevicesView';

function ContractHome() {
  const contracts = useShopContracts();
  if (contracts.isPending) return <PortalLoadingPage />;
  if (contracts.isError) {
    return (
      <PortalPage title={portalCopy.titles.home}>
        <ErrorState onRetry={() => void contracts.refetch()} />
      </PortalPage>
    );
  }
  const data = contracts.data;
  if (data.contracts.length > 0) return <ContractOverview data={data} />;
  if (data.purchases.length > 0) return <MyDevicesView data={data} />;
  return <ContractEmptyView />;
}

/**
 * `/contract` — PaySolutions พาลูกค้ากลับมาที่ `/contract?ref=<id แถวติดตาม>` (return URL ของ API) ⇒ ส่งต่อหน้าผลชำระ
 * ทาง router state แล้วเอา ref ออกจาก URL (ไม่ค้างในประวัติ/ไม่ถูกแชร์ต่อ)
 */
export default function ContractHomePage() {
  const location = useLocation();
  const ref = new URLSearchParams(location.search).get('ref');
  if (isTrackingId(ref)) {
    const state: PayRouteState = { trackingId: ref };
    return <Navigate to="/contract/pay" replace state={state} />;
  }
  return <ContractHome />;
}
