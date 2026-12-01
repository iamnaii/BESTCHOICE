import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Card, CardBody } from '@/components';
import { PortalPage } from '@/components/contract/PortalPage';
import { usePayStatus, useShopContracts } from '@/hooks/useShopAccount';
import { CheckCircle2, Clock, Loader2, XCircle } from '@/lib/icons';
import { isPayableContract, nextInstallment } from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';
import { serverMessage } from '@/lib/portal-errors';
import { formatBaht, formatThaiDate } from '@/lib/portal-format';
import type { ContractRouteState } from '@/lib/portal-route-state';
import { clearPendingPay, readPendingPay } from '@/lib/portal-storage';

const p = portalCopy.pay;

function ResultCard({ children }: { children: ReactNode }) {
  return (
    <Card variant="plain">
      <CardBody className="space-y-4 text-center">{children}</CardBody>
    </Card>
  );
}

function BackToContract({ primary }: { primary?: boolean }) {
  return (
    <Button asChild size="lg" variant={primary ? 'primary' : 'outline'} fullWidth>
      <Link to="/contract">{p.backToContract}</Link>
    </Button>
  );
}

/** กระดาน 7 (รอผล) + กระดาน 8 (สำเร็จ / ไม่สำเร็จ) · ถามผลจาก `GET pay/:trackingId/status` */
export function PayResultView({ trackingId }: { trackingId: string }) {
  const status = usePayStatus(trackingId);
  const contracts = useShopContracts();
  // อ่านครั้งเดียว — ล้างค่าที่จำไว้หลังสำเร็จแล้ว render ซ้ำต้องไม่ทำให้รายการงวดหาย
  const [pending] = useState(() => readPendingPay());
  const mine = pending?.trackingId === trackingId ? pending : null;
  const paid = status.data?.status === 'PAID';
  const failed = status.data?.status === 'FAILED';

  useEffect(() => {
    if ((paid || failed) && mine) clearPendingPay();
  }, [paid, failed, mine]);

  if (status.isError) {
    // 5xx/เน็ตหลุด = hook ยังถามต่อเอง (กลับเป็นรอผล/ผลจริงเมื่อถามได้) · ปุ่มให้ลูกค้าถามเองได้ทันที (review m4)
    return (
      <PortalPage title={portalCopy.titles.pay}>
        <ResultCard>
          <p role="alert" className="text-sm text-foreground">
            {serverMessage(status.error)}
          </p>
          <div className="grid gap-2">
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={status.isFetching}
              disabled={status.isFetching}
              onClick={() => void status.refetch()}
            >
              {p.checkAgain}
            </Button>
            <BackToContract />
          </div>
        </ResultCard>
      </PortalPage>
    );
  }

  if (paid && status.data) {
    const contract = contracts.data?.contracts.find((c) => c.id === mine?.contractId) ?? null;
    // งวดถัดไปแสดงเฉพาะเมื่อสัญญาถูกโหลดใหม่หลังรู้ว่าชำระแล้ว — ไม่งั้นอาจเป็นงวดที่เพิ่งชำระ
    const contractsFresh = !contracts.isFetching && contracts.dataUpdatedAt > status.dataUpdatedAt;
    const next =
      contractsFresh && contract && isPayableContract(contract) ? nextInstallment(contract) : null;
    const item =
      mine?.purpose === 'PAYOFF'
        ? p.itemPayoff
        : mine?.installmentNo
          ? p.itemInstallment(mine.installmentNo)
          : null;
    return (
      <PortalPage title={portalCopy.titles.pay}>
        <ResultCard>
          <CheckCircle2 className="mx-auto size-12 text-brand-green-dark" aria-hidden="true" />
          <h1 className="font-head text-xl font-bold text-primary">{p.successTitle}</h1>
          <p className="text-sm text-muted-foreground">{p.successBody}</p>
          <dl className="divide-y divide-border rounded-xl border border-border text-left text-sm">
            {item && (
              <div className="flex justify-between gap-3 px-4 py-2.5">
                <dt className="text-muted-foreground">{p.rowItem}</dt>
                <dd className="font-semibold text-foreground">{item}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3 px-4 py-2.5">
              <dt className="text-muted-foreground">{p.rowAmount}</dt>
              <dd className="font-semibold text-foreground">
                {portalCopy.payoff.baht(formatBaht(status.data.amount))}
              </dd>
            </div>
            {next && (
              <div className="flex justify-between gap-3 px-4 py-2.5">
                <dt className="text-muted-foreground">{p.rowNext}</dt>
                <dd className="font-semibold text-foreground">{formatThaiDate(next.dueDate)}</dd>
              </div>
            )}
          </dl>
          <div className="grid gap-2">
            <Button asChild size="lg" fullWidth>
              <Link to="/contract/receipts">{p.viewReceipts}</Link>
            </Button>
            <BackToContract />
          </div>
        </ResultCard>
      </PortalPage>
    );
  }

  if (failed && status.data) {
    const retryState: ContractRouteState = { contractId: mine?.contractId };
    const retryPath = mine?.purpose === 'PAYOFF' ? '/contract/early-payoff' : '/contract/pay';
    return (
      <PortalPage title={portalCopy.titles.pay}>
        <ResultCard>
          <XCircle className="mx-auto size-12 text-destructive" aria-hidden="true" />
          <h1 className="font-head text-xl font-bold text-primary">{p.failTitle}</h1>
          <div className="space-y-1 text-left text-sm text-foreground">
            <p>{p.failCausesLead}</p>
            <ul className="list-disc space-y-1 pl-5">
              {p.failCauses.map((cause) => (
                <li key={cause}>{cause}</li>
              ))}
            </ul>
          </div>
          {status.data.gatewayRef && (
            <p className="text-xs text-muted-foreground">{p.reference(status.data.gatewayRef)}</p>
          )}
          <div className="grid gap-2">
            <Button asChild size="lg" fullWidth>
              <Link to={retryPath} state={retryState}>
                {p.retry}
              </Link>
            </Button>
            <BackToContract />
          </div>
        </ResultCard>
      </PortalPage>
    );
  }

  if (status.pollsExhausted) {
    return (
      <PortalPage title={portalCopy.titles.pay}>
        <ResultCard>
          <Clock className="mx-auto size-12 text-muted-foreground" aria-hidden="true" />
          <h1 className="font-head text-xl font-bold text-primary">{p.timeoutTitle}</h1>
          <p className="text-sm text-muted-foreground">{p.timeoutBody}</p>
          <div className="grid gap-2">
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={status.isFetching}
              disabled={status.isFetching}
              onClick={() => void status.refetch()}
            >
              {p.checkAgain}
            </Button>
            <BackToContract />
          </div>
        </ResultCard>
      </PortalPage>
    );
  }

  return (
    <PortalPage title={portalCopy.titles.pay}>
      <ResultCard>
        <div role="status" className="space-y-2">
          <Loader2 className="mx-auto size-10 animate-spin text-primary" aria-hidden="true" />
          <h1 className="font-head text-lg font-bold text-primary">{p.waitingTitle}</h1>
          <p className="text-sm text-muted-foreground">{p.waitingBody}</p>
        </div>
      </ResultCard>
    </PortalPage>
  );
}
