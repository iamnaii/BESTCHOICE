import { useId, useState } from 'react';
import { Link } from 'react-router';
import { journeyFootnote, type LiffContract, type LiffContractResponse } from '@installment/shared';
import { Badge, Button, Card, CardBody } from '@/components';
import { JourneySteps } from '@/components/contract/JourneySteps';
import { PortalPage } from '@/components/contract/PortalPage';
import { PORTAL_ACTION_LINK, PhoneLink, ProfileLink } from '@/components/contract/PortalLinks';
import { CheckCircle2, ChevronRight, FileText, History, Receipt } from '@/lib/icons';
import { portalUrl } from '@/lib/portal-api';
import {
  canPayInstallment,
  canPayoff,
  contractStatus,
  daysUntilDue,
  daysUntilLabel,
  firstName,
  installmentDue,
  isPayableContract,
  nextInstallment,
  pickInitialContractIndex,
  scheduleWindow,
  warrantyStatusLine,
  type StatusTone,
} from '@/lib/portal-contract';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';
import { formatBaht, formatThaiDate } from '@/lib/portal-format';
import type { ContractRouteState } from '@/lib/portal-route-state';

const c = portalCopy.home;

/** ป้ายสถานะ = ข้อความเสมอ สีเป็นตัวเสริม */
export const STATUS_BADGE_VARIANT: Record<
  StatusTone,
  'primary' | 'warning' | 'success' | 'default'
> = {
  primary: 'primary',
  warning: 'warning',
  success: 'success',
  neutral: 'default',
};

function ContractCard({ contract }: { contract: LiffContract }) {
  const [expanded, setExpanded] = useState(false);
  const scheduleId = useId();
  const status = contractStatus(contract.status);
  const next = nextInstallment(contract);
  const payable = isPayableContract(contract);
  const allRows = [...contract.payments].sort((a, b) => a.installmentNo - b.installmentNo);
  const rows = expanded ? allRows : scheduleWindow(contract);
  const routeState: ContractRouteState = { contractId: contract.id };
  const paidPct =
    contract.totalMonths > 0
      ? Math.min(100, Math.round((contract.paidInstallments / contract.totalMonths) * 100))
      : 0;
  const footnote = contract.journey.finishKind
    ? journeyFootnote(contract.journey, contract.totalMonths, formatThaiDate)
    : null;

  return (
    <>
      <Card variant="plain">
        <CardBody className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-head text-lg font-bold text-primary">{contract.product}</h2>
              <p className="text-sm text-muted-foreground">
                {c.contractSub(contract.contractNumber, contract.totalMonths)}
              </p>
            </div>
            <Badge variant={STATUS_BADGE_VARIANT[status.tone]} size="md">
              {status.label}
            </Badge>
          </div>

          <JourneySteps journey={contract.journey} />

          {payable && next ? (
            <div className="space-y-1 rounded-xl bg-mint-tint p-4">
              <p className="text-sm font-semibold text-foreground">
                {c.nextLabel(next.installmentNo, contract.totalMonths)}
              </p>
              <p className="font-head text-3xl font-bold text-primary">
                {c.amount(formatBaht(installmentDue(next)))}
              </p>
              <p className="text-sm text-foreground">
                {c.dueLine(
                  formatThaiDate(next.dueDate),
                  daysUntilLabel(daysUntilDue(next.dueDate)),
                )}
              </p>
              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-background">
                <div
                  className="h-full rounded-full bg-brand-green"
                  style={{ width: `${paidPct}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {c.paidOf(contract.paidInstallments, contract.totalMonths)}
              </p>
            </div>
          ) : (
            footnote && <p className="text-sm text-foreground">{footnote}</p>
          )}

          {(canPayInstallment(contract) || canPayoff(contract)) && (
            <div className="grid gap-2">
              {canPayInstallment(contract) && (
                <Button asChild size="lg" fullWidth>
                  <Link to="/contract/pay" state={routeState}>
                    {c.payCta}
                  </Link>
                </Button>
              )}
              {canPayoff(contract) && (
                <Button asChild size="lg" variant="outline" fullWidth>
                  <Link to="/contract/early-payoff" state={routeState}>
                    {c.payoffCta}
                  </Link>
                </Button>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      <section aria-labelledby={scheduleId} className="space-y-2">
        <h2 id={scheduleId} className="font-head text-base font-bold text-primary">
          {c.scheduleTitle}
        </h2>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {rows.map((p) => {
            const isNext = payable && next?.installmentNo === p.installmentNo;
            return (
              <li
                key={p.installmentNo}
                className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className={isNext ? 'font-semibold text-foreground' : 'text-foreground'}>
                  {c.scheduleRow(p.installmentNo, formatThaiDate(p.dueDate))}
                </span>
                {p.status === 'PAID' ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-brand-green-dark">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    {c.schedulePaid}
                  </span>
                ) : isNext ? (
                  <span className="font-semibold text-primary">
                    {c.scheduleNext(formatBaht(installmentDue(p)))}
                  </span>
                ) : (
                  <span className="text-muted-foreground">{formatBaht(installmentDue(p))}</span>
                )}
              </li>
            );
          })}
        </ul>
        {allRows.length > 4 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
            className={PORTAL_ACTION_LINK}
          >
            {expanded ? c.showLess : c.showAll(allRows.length)}
          </button>
        )}
      </section>

      {contract.warranty && (
        <Link
          to="/contract/warranty"
          className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3"
        >
          <span>
            <span className="block font-head text-base font-semibold text-primary">
              {c.warrantyTitle}
            </span>
            <span className="block text-sm text-muted-foreground">
              {warrantyStatusLine(contract.warranty)}
            </span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      )}

      <div className="grid gap-1">
        <Link to="/contract/history" className={PORTAL_ACTION_LINK}>
          <History className="size-4" aria-hidden="true" />
          {c.historyLink}
        </Link>
        <Link to="/contract/receipts" className={PORTAL_ACTION_LINK}>
          <Receipt className="size-4" aria-hidden="true" />
          {c.receiptsLink}
        </Link>
        <a
          href={portalUrl(`contracts/${contract.id}/document`)}
          target="_blank"
          rel="noopener noreferrer"
          className={PORTAL_ACTION_LINK}
        >
          <FileText className="size-4" aria-hidden="true" />
          {c.contractPdf}
        </a>
      </div>

      <p className="text-sm text-muted-foreground">
        {c.contactLead} <PhoneLink phone={PORTAL_PHONES.finance} />
      </p>
    </>
  );
}

/** กระดาน 4 — สัญญาของฉัน (ลูกค้าหลายสัญญาเลือกได้ — สัญญาที่ยังผ่อนอยู่ขึ้นก่อน) */
export function ContractOverview({ data }: { data: LiffContractResponse }) {
  const [index, setIndex] = useState(() => pickInitialContractIndex(data.contracts));
  const pickerId = useId();
  const contract = data.contracts[Math.min(index, data.contracts.length - 1)];
  return (
    <PortalPage title={portalCopy.titles.home}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-head text-2xl font-bold text-primary">
          {c.greeting(firstName(data.customer.name))}
        </h1>
        <ProfileLink />
      </div>
      {data.contracts.length > 1 && (
        <div className="space-y-1.5">
          <label htmlFor={pickerId} className="text-sm font-medium text-foreground">
            {c.pickContract}
          </label>
          <select
            id={pickerId}
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
            className="h-12 w-full rounded-md border border-border bg-background px-3 text-base leading-snug text-foreground"
          >
            {data.contracts.map((item, i) => (
              <option key={item.id} value={i}>
                {`${item.product} · ${item.contractNumber}`}
              </option>
            ))}
          </select>
        </div>
      )}
      <ContractCard key={contract.id} contract={contract} />
    </PortalPage>
  );
}
