import { useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { earlyPayoffAmounts, earlyPayoffDiscountCopy } from '@installment/shared';
import { Badge, Button, Card, CardBody } from '@/components';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { useCreatePay, useEarlyPayoffQuote, useShopContracts } from '@/hooks/useShopAccount';
import { Info, QrCode } from '@/lib/icons';
import { portalRuntime } from '@/lib/portal-api';
import { pickInitialContractIndex } from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';
import { classifyPayError, serverMessage, type PayError } from '@/lib/portal-errors';
import { formatBaht } from '@/lib/portal-format';
import { readContractId, type PayRouteState } from '@/lib/portal-route-state';
import { savePendingPay } from '@/lib/portal-storage';
import { PayLimitNotice } from './pay/PayLimitNotice';

const o = portalCopy.payoff;

function Row({
  label,
  value,
  strong,
  note,
}: {
  label: string;
  value: string;
  strong?: boolean;
  note?: string | null;
}) {
  return (
    <div className="space-y-0.5 px-4 py-2.5">
      <div className="flex justify-between gap-3">
        <dt className={strong ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
          {label}
        </dt>
        <dd
          className={strong ? 'font-head font-bold text-primary' : 'font-semibold text-foreground'}
        >
          {value}
        </dd>
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-xl bg-muted p-3 text-sm text-foreground">
      {children}
    </div>
  );
}

/** กระดาน 9 — ยอดปิดของ server (สูตรร่วมกับหน้า LINE ใน packages/shared) · ปุ่มเดียวไปหน้า QR ปิดยอดของ PaySolutions */
export default function EarlyPayoffPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const contracts = useShopContracts();
  const stateContractId = readContractId(location.state);
  const list = contracts.data?.contracts ?? [];
  const contractId =
    stateContractId ?? (list.length > 0 ? list[pickInitialContractIndex(list)].id : null);
  const quote = useEarlyPayoffQuote(contracts.isSuccess ? contractId : null);
  const createPay = useCreatePay();
  const [error, setError] = useState<PayError | null>(null);
  const [leaving, setLeaving] = useState(false);
  const submitting = useRef(false);

  if (contracts.isPending || (contractId && quote.isPending)) {
    return (
      <PortalPage title={portalCopy.titles.payoff} back>
        <PortalLoading />
      </PortalPage>
    );
  }
  if (contracts.isError || quote.isError || !quote.data) {
    const err = contracts.error ?? quote.error;
    return (
      <PortalPage title={portalCopy.titles.payoff} back>
        <Notice>{err ? serverMessage(err) : portalCopy.pay.nothingDue}</Notice>
      </PortalPage>
    );
  }

  const q = quote.data;
  const copy = earlyPayoffDiscountCopy({
    discount: q.discount,
    discountPct: q.discountPct,
    dueMonths: q.dueMonths,
  });
  const amounts = earlyPayoffAmounts(q);

  function startPayoff() {
    if (!contractId || createPay.isPending || leaving || submitting.current) return;
    submitting.current = true;
    setError(null);
    createPay.mutate(
      { contractId, purpose: 'PAYOFF', expectedAmount: q.totalPayoff },
      {
        onSuccess: (result) => {
          setLeaving(true);
          savePendingPay({
            trackingId: result.trackingId,
            purpose: 'PAYOFF',
            contractId,
            installmentNo: null,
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
    <PortalPage title={portalCopy.titles.payoff} back>
      <Card variant="plain">
        <CardBody className="space-y-3 text-center">
          <Badge variant="promo" size="lg">
            {copy.badge}
          </Badge>
          <h1 className="font-head text-base font-semibold text-foreground">{copy.sectionLabel}</h1>
          <p className="font-head text-3xl font-bold text-primary">
            {o.baht(formatBaht(q.totalPayoff))}
          </p>
          {amounts.savings > 0 && (
            <p className="text-sm text-brand-green-dark">
              {o.savings(formatBaht(amounts.savings), formatBaht(amounts.fullWithFees))}
            </p>
          )}
          {error?.kind === 'message' && (
            <Notice>
              <p>{error.message}</p>
              <Button
                type="button"
                variant="outline"
                size="md"
                className="mt-2"
                onClick={() => {
                  setError(null);
                  void quote.refetch();
                }}
              >
                {portalCopy.pay.retry}
              </Button>
            </Notice>
          )}
          {error?.kind !== 'limit' && (
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={createPay.isPending || leaving}
              disabled={createPay.isPending || leaving}
              onClick={startPayoff}
            >
              <QrCode className="size-5" aria-hidden="true" />
              {leaving ? portalCopy.pay.opening : o.cta}
            </Button>
          )}
        </CardBody>
      </Card>
      {error?.kind === 'limit' && <PayLimitNotice message={error.message} />}

      <section className="space-y-2">
        <h2 className="font-head text-base font-bold text-primary">{o.detailsTitle}</h2>
        <dl className="divide-y divide-border rounded-2xl border border-border bg-card text-sm">
          <Row label={o.remainingRow} value={o.remainingValue(q.remainingMonths)} />
          <Row label={o.baseRow} value={o.baht(formatBaht(amounts.baseBeforeDiscount))} />
          <Row label={copy.rowLabel} value={o.minusBaht(formatBaht(q.discount))} note={copy.note} />
          {q.partiallyPaidCredit > 0 && (
            <Row label={o.creditRow} value={o.minusBaht(formatBaht(q.partiallyPaidCredit))} />
          )}
          <Row label={o.lateFeeRow} value={o.baht(formatBaht(q.unpaidLateFees))} />
          <Row label={o.totalRow} value={o.baht(formatBaht(q.totalPayoff))} strong />
        </dl>
      </section>

      <p className="flex items-start gap-2 rounded-xl bg-mint-tint p-3 text-sm text-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-brand-green-dark" aria-hidden="true" />
        <span>{copy.infoNote}</span>
      </p>
      <p className="text-xs text-muted-foreground">{o.footnote}</p>
    </PortalPage>
  );
}
