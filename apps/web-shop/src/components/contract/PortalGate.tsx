import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ErrorState } from '@/components/states/ErrorState';
import { shopAccountKeys, useShopAccountSession } from '@/hooks/useShopAccount';
import { setPortalSessionExpiredHandler } from '@/lib/portal-api';
import { portalCopy } from '@/lib/portal-copy';
import { isUnauthorized } from '@/lib/portal-errors';
import { readTrackingId } from '@/lib/portal-route-state';
import { hadPortalSession, readPendingPay, stashReturnRef } from '@/lib/portal-storage';
import { PortalLoadingPage, PortalPage } from './PortalPage';

export const VERIFY_PATH = '/contract/verify';

/** state ของหน้า `/contract/verify` (ไม่มีข้อมูลลูกค้าใน URL — ส่งผ่าน router state) */
export interface VerifyRouteState {
  reason?: 'expired';
}

function RedirectToVerify({ keepRef }: { keepRef: string | null }) {
  useEffect(() => {
    if (keepRef) stashReturnRef(keepRef);
  }, [keepRef]);
  const state: VerifyRouteState | null = hadPortalSession() ? { reason: 'expired' } : null;
  return <Navigate to={VERIFY_PATH} replace state={state} />;
}

/**
 * ด่าน session ของทุกหน้าใต้ `/contract` ยกเว้นหน้ายืนยัน:
 * - `GET session` 401 = ไปหน้ายืนยัน (เคยยืนยันบนเครื่องนี้ = "ยืนยันตัวตนอีกครั้ง") · เก็บ `?ref=` ของการชำระไว้แสดงผลหลังยืนยัน
 * - 401 ของคำขออื่นระหว่างใช้งาน (หมดอายุ · ออกจากระบบทุกเครื่อง · เจ้าหน้าที่ยกเลิก · เปลี่ยนเบอร์) = เหมือนกัน
 * - ไม่แตะล็อกอิน LINE ของหน้าร้าน
 */
export function PortalGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const session = useShopAccountSession();

  useEffect(() => {
    setPortalSessionExpiredHandler(() => {
      // review m3 — 401 ระหว่างรอผลชำระ: เก็บเลขติดตามไว้ หน้ายืนยัน (`takeReturnRef`) พากลับหน้าผลชำระหลังยืนยัน
      // `readPendingPay` ใช้เฉพาะบน /contract/pay — หน้าอื่นอาจมีรายการค้างของการชำระเก่า (ไม่ล้างเมื่อไม่สำเร็จ) ห้ามพาไปหน้านั้น
      const trackingId =
        readTrackingId(location.state) ??
        (location.pathname === '/contract/pay' ? (readPendingPay()?.trackingId ?? null) : null);
      if (trackingId) stashReturnRef(trackingId);
      queryClient.removeQueries({ queryKey: shopAccountKeys.all });
      const state: VerifyRouteState = { reason: 'expired' };
      navigate(VERIFY_PATH, { replace: true, state });
    });
    return () => setPortalSessionExpiredHandler(null);
  }, [navigate, queryClient, location.pathname, location.state]);

  if (session.isPending) return <PortalLoadingPage />;
  if (session.isError) {
    if (isUnauthorized(session.error)) {
      return <RedirectToVerify keepRef={new URLSearchParams(location.search).get('ref')} />;
    }
    return (
      <PortalPage title={portalCopy.titles.home}>
        <ErrorState onRetry={() => void session.refetch()} />
      </PortalPage>
    );
  }
  return <>{children}</>;
}

/** lazy route ของหน้าสัญญา */
export function PortalSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PortalLoadingPage />}>{children}</Suspense>;
}
