import { useLocation } from 'react-router';
import { readContractId, readTrackingId } from '@/lib/portal-route-state';
import { PayResultView } from './pay/PayResultView';
import { PayStartView } from './pay/PayStartView';

/** `/contract/pay` — state `{ trackingId }` = ผลการชำระ · `{ contractId }` = เริ่มชำระค่างวด (ไม่มีข้อมูลใน URL) */
export default function PayPage() {
  const location = useLocation();
  const trackingId = readTrackingId(location.state);
  if (trackingId) return <PayResultView key={trackingId} trackingId={trackingId} />;
  return <PayStartView contractId={readContractId(location.state)} />;
}
