import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components';
import { PhoneLink } from '@/components/contract/PortalLinks';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import {
  useLogout,
  useShopAccountSession,
  useShopProfile,
  type LogoutScope,
} from '@/hooks/useShopAccount';
import { LogOut } from '@/lib/icons';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';
import { serverMessage } from '@/lib/portal-errors';
import { formatThaiDate, maskThaiPhone } from '@/lib/portal-format';

const f = portalCopy.profile;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 px-4 py-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold text-foreground">{value}</dd>
    </div>
  );
}

/** กระดาน 12 — ไม่มีตั้งค่าการแจ้งเตือน (คำตัดสินเจ้าของ) · แก้ชื่อ/เบอร์ = ติดต่อสาขา */
export default function ProfilePage() {
  const navigate = useNavigate();
  const profile = useShopProfile();
  const session = useShopAccountSession();
  const logout = useLogout();
  const [confirmOpen, setConfirmOpen] = useState(false);
  // กันกดซ้ำแบบทันที — isPending ยังไม่อัปเดตระหว่างสองคลิกในรอบเรนเดอร์เดียว
  const inFlight = useRef(false);

  function runLogout(scope: LogoutScope) {
    if (inFlight.current || logout.isPending) return;
    inFlight.current = true;
    logout.mutate(scope, {
      onSuccess: () => {
        setConfirmOpen(false);
        navigate('/contract/verify', { replace: true });
      },
      onError: (err) => toast.error(serverMessage(err)),
      onSettled: () => {
        inFlight.current = false;
      },
    });
  }

  if (profile.isPending) {
    return (
      <PortalPage title={f.title} back heading={f.title}>
        <PortalLoading />
      </PortalPage>
    );
  }
  if (profile.isError) {
    return (
      <PortalPage title={f.title} back heading={f.title}>
        <ErrorState onRetry={() => void profile.refetch()} />
      </PortalPage>
    );
  }

  const deviceValue = session.data
    ? session.data.remember
      ? f.rememberedUntil(formatThaiDate(session.data.expiresAt))
      : f.notRemembered
    : null;

  return (
    <PortalPage title={f.title} back heading={f.title}>
      <dl className="divide-y divide-border rounded-2xl border border-border bg-card">
        <Row label={f.nameRow} value={profile.data.name} />
        <Row label={f.phoneRow} value={maskThaiPhone(profile.data.phone)} />
        {deviceValue && <Row label={f.deviceRow} value={deviceValue} />}
      </dl>
      <p className="text-sm text-muted-foreground">
        {f.editLead} <PhoneLink phone={PORTAL_PHONES.finance} />
      </p>

      <div className="grid gap-3">
        <Button
          type="button"
          variant="outline"
          size="lg"
          fullWidth
          disabled={logout.isPending}
          loading={logout.isPending && !confirmOpen}
          onClick={() => runLogout('this-device')}
        >
          <LogOut className="size-5" aria-hidden="true" />
          {f.logout}
        </Button>
        <div className="space-y-1">
          <Button
            type="button"
            variant="outline"
            size="lg"
            fullWidth
            className="text-destructive"
            disabled={logout.isPending}
            onClick={() => setConfirmOpen(true)}
          >
            {f.logoutAll}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{f.logoutAllHint}</p>
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{f.confirmTitle}</DialogTitle>
            <DialogDescription>{f.confirmBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={logout.isPending}
              loading={logout.isPending}
              onClick={() => runLogout('all-devices')}
            >
              {f.confirmCta}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => setConfirmOpen(false)}>
              {f.cancel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PortalPage>
  );
}
