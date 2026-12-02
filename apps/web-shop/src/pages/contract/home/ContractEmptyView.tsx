import { useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button, Card, CardBody } from '@/components';
import { PortalPage } from '@/components/contract/PortalPage';
import { PORTAL_INLINE_LINK } from '@/components/contract/PortalLinks';
import { useLogout, useShopProfile } from '@/hooks/useShopAccount';
import { SearchX } from '@/lib/icons';
import { portalCopy } from '@/lib/portal-copy';
import { serverMessage } from '@/lib/portal-errors';
import { maskThaiPhone } from '@/lib/portal-format';

/** กระดาน 6 — ยืนยันเบอร์ผ่านแต่ไม่มีสัญญาและเครื่องที่ซื้อ */
export function ContractEmptyView() {
  const e = portalCopy.empty;
  const navigate = useNavigate();
  const profile = useShopProfile();
  const logout = useLogout();
  const leaving = useRef(false); // กันกดซ้ำแบบทันที (isPending อัปเดตหลัง render)
  // ซ่อนกลางทุกหน้า (คำตัดสินเจ้าของ 30 พ.ย. — mockup กระดาน 6 แสดงเต็ม) · "-" = ไม่มีเบอร์ที่แสดงได้
  const masked = maskThaiPhone(profile.data?.phone ?? '');
  const phone = masked === '-' ? null : masked;

  return (
    <PortalPage title={portalCopy.titles.home}>
      <Card variant="plain">
        <CardBody className="space-y-4 text-center">
          <SearchX className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
          <h1 className="font-head text-xl font-bold text-primary">{e.title}</h1>
          {phone && <p className="text-sm text-muted-foreground">{e.body(phone)}</p>}
          <div className="grid gap-2">
            <Button asChild size="lg" fullWidth>
              <Link to="/contact">{e.contactCta}</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              fullWidth
              loading={logout.isPending}
              disabled={logout.isPending}
              onClick={() => {
                if (leaving.current) return;
                leaving.current = true;
                logout.mutate('this-device', {
                  onSuccess: () => navigate('/contract/verify', { replace: true }),
                  onError: (err) => toast.error(serverMessage(err)),
                  onSettled: () => {
                    leaving.current = false;
                  },
                });
              }}
            >
              {e.logoutRetry}
            </Button>
          </div>
        </CardBody>
      </Card>
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{e.notBoughtLead}</span> {e.notBoughtBody}{' '}
        <Link to="/how-it-works" className={PORTAL_INLINE_LINK}>
          {e.notBoughtCta}
        </Link>
      </p>
    </PortalPage>
  );
}
