import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button, Card, CardBody } from '@/components';
import { PortalPage } from '@/components/contract/PortalPage';
import { PORTAL_INLINE_LINK } from '@/components/contract/PortalLinks';
import { useLogout, useShopProfile } from '@/hooks/useShopAccount';
import { SearchX } from '@/lib/icons';
import { portalCopy } from '@/lib/portal-copy';
import { serverMessage } from '@/lib/portal-errors';
import { isValidPhoneInput, maskThaiPhone, normalizePhoneInput } from '@/lib/portal-format';

/** กระดาน 6 — ยืนยันเบอร์ผ่านแต่ไม่มีสัญญาและเครื่องที่ซื้อ */
export function ContractEmptyView() {
  const e = portalCopy.empty;
  const navigate = useNavigate();
  const profile = useShopProfile();
  const logout = useLogout();
  const rawPhone = profile.data?.phone ?? '';
  // ซ่อนกลางทุกหน้า (คำตัดสินเจ้าของ 30 พ.ย. — mockup กระดาน 6 แสดงเต็ม)
  const phone = isValidPhoneInput(normalizePhoneInput(rawPhone)) ? maskThaiPhone(rawPhone) : null;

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
              onClick={() =>
                logout.mutate('this-device', {
                  onSuccess: () => navigate('/contract/verify', { replace: true }),
                  onError: (err) => toast.error(serverMessage(err)),
                })
              }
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
