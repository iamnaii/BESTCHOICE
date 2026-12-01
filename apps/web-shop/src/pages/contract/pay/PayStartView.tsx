import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, Card, CardBody } from '@/components';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import { useCreatePay, useShopContracts } from '@/hooks/useShopAccount';
import { QrCode } from '@/lib/icons';
import { portalRuntime } from '@/lib/portal-api';
import {
  canPayInstallment,
  installmentDue,
  nextInstallment,
  pickInitialContractIndex,
} from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';
import { classifyPayError, type PayError } from '@/lib/portal-errors';
import { formatBaht } from '@/lib/portal-format';
import type { PayRouteState } from '@/lib/portal-route-state';
import { savePendingPay } from '@/lib/portal-storage';
import { PayLimitNotice } from './PayLimitNotice';

const p = portalCopy.pay;

/** กระดาน 7 (ส่วนก่อนสแกน) — ยอดงวดค้างเก่าสุด + ปุ่มไปหน้า QR ของ PaySolutions */
export function PayStartView({ contractId }: { contractId: string | null }) {
  const navigate = useNavigate();
  const contracts = useShopContracts();
  const createPay = useCreatePay();
  const [error, setError] = useState<PayError | null>(null);
  const [leaving, setLeaving] = useState(false);
  const submitting = useRef(false);

  if (contracts.isPending) {
    return (
      <PortalPage title={portalCopy.titles.pay} back>
        <PortalLoading />
      </PortalPage>
    );
  }
  if (contracts.isError) {
    return (
      <PortalPage title={portalCopy.titles.pay} back>
        <ErrorState onRetry={() => void contracts.refetch()} />
      </PortalPage>
    );
  }

  const list = contracts.data.contracts;
  const contract =
    list.find((c) => c.id === contractId) ?? list[pickInitialContractIndex(list)] ?? null;
  const next = contract ? nextInstallment(contract) : null;

  if (!contract || !next || !canPayInstallment(contract)) {
    return (
      <PortalPage title={portalCopy.titles.pay} back>
        <p className="text-sm text-foreground">{p.nothingDue}</p>
      </PortalPage>
    );
  }

  const amount = installmentDue(next);

  function startPayment() {
    if (!contract || !next || createPay.isPending || leaving || submitting.current) return;
    submitting.current = true;
    setError(null);
    createPay.mutate(
      { contractId: contract.id, purpose: 'INSTALLMENT', expectedAmount: amount },
      {
        onSuccess: (result) => {
          setLeaving(true);
          savePendingPay({
            trackingId: result.trackingId,
            purpose: 'INSTALLMENT',
            contractId: contract.id,
            installmentNo: next.installmentNo,
          });
          const state: PayRouteState = { trackingId: result.trackingId };
          navigate('/contract/pay', { replace: true, state });
          portalRuntime.assign(result.paymentUrl);
        },
        onError: (err) => {
          submitting.current = false;
          setError(classifyPayError(err));
        },
      },
    );
  }

  return (
    <PortalPage title={portalCopy.titles.pay} back>
      <Card variant="plain">
        <CardBody className="space-y-4 text-center">
          <h1 className="font-head text-lg font-bold text-primary">
            {p.title(next.installmentNo, contract.contractNumber)}
          </h1>
          <p className="font-head text-3xl font-bold text-primary">
            {p.amount(formatBaht(amount))}
          </p>
          <p className="text-sm text-muted-foreground">{p.scanHint}</p>
          {error?.kind === 'message' && (
            <div role="alert" className="space-y-2 rounded-xl bg-muted p-3 text-sm text-foreground">
              <p>{error.message}</p>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => {
                  setError(null);
                  void contracts.refetch();
                }}
              >
                {p.retry}
              </Button>
            </div>
          )}
          {error?.kind !== 'limit' && (
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={createPay.isPending || leaving}
              disabled={createPay.isPending || leaving}
              onClick={startPayment}
            >
              <QrCode className="size-5" aria-hidden="true" />
              {leaving ? p.opening : p.openCta}
            </Button>
          )}
          <p className="text-xs text-muted-foreground">{p.qrValidity}</p>
        </CardBody>
      </Card>
      {error?.kind === 'limit' && <PayLimitNotice message={error.message} />}
      <p className="text-sm text-muted-foreground">{p.autoNote}</p>
    </PortalPage>
  );
}
