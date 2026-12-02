import { useState } from 'react';
import type { LiffDeviceWarranty } from '@installment/shared';
import { Badge, Button, Card, CardBody } from '@/components';
import { FileText, ShieldCheck, ShieldOff } from '@/lib/icons';
import { portalUrl } from '@/lib/portal-api';
import { portalCopy } from '@/lib/portal-copy';
import { formatThaiDate } from '@/lib/portal-format';
import { WarrantyTermsDialog } from './WarrantyTermsDialog';
import { WarrantyTimelineBar } from './WarrantyTimelineBar';

export type DeviceSource =
  | { kind: 'contract'; contractNumber: string }
  | {
      kind: 'purchase';
      saleId: string;
      saleType: 'CASH' | 'EXTERNAL_FINANCE';
      purchasedAt: string;
    };

const STATUS_BADGE = {
  IN_SHOP_WARRANTY: 'success',
  IN_MANUFACTURER: 'primary',
  EXPIRED: 'default',
} as const;

function sourceLine(source: DeviceSource): string {
  const c = portalCopy.devices;
  if (source.kind === 'contract') return c.installedWithUs(source.contractNumber);
  const date = formatThaiDate(source.purchasedAt);
  return source.saleType === 'CASH' ? c.boughtCash(date) : c.boughtFinance(date);
}

/** การ์ดเครื่อง — `full` = หน้า "เครื่องของฉัน" (กระดาน 5) · `compact` = หน้า "ประกันของฉัน" (กระดาน 11) */
export function DeviceWarrantyCard({
  device,
  source,
  variant,
  terms = [],
  now,
}: {
  device: LiffDeviceWarranty;
  source: DeviceSource;
  variant: 'full' | 'compact';
  terms?: string[];
  now?: Date;
}) {
  const [termsOpen, setTermsOpen] = useState(false);
  const c = portalCopy.devices;
  const inShop = device.status === 'IN_SHOP_WARRANTY' && !!device.shopWarrantyEndDate;
  const inManufacturer =
    device.status === 'IN_MANUFACTURER' && !!device.manufacturerWarrantyEndDate;
  const StatusIcon = device.status === 'EXPIRED' ? ShieldOff : ShieldCheck;
  const exchangeOpen = !!device.exchangeUntil && device.exchangeDaysLeft !== null;

  return (
    <Card variant="plain">
      <CardBody className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="font-head text-base font-bold text-primary">{device.title}</h3>
            <p className="text-sm text-muted-foreground">{sourceLine(source)}</p>
          </div>
          <Badge variant={STATUS_BADGE[device.status]} size="md">
            <StatusIcon className="size-3.5" aria-hidden="true" />
            {c.statusChip[device.status]}
          </Badge>
        </div>

        {variant === 'full' && inShop && device.shopWarrantyEndDate && (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold text-foreground">
                {c.shopWarrantyDays(device.shopWarrantyDays ?? 0)}
              </span>
              <span className="text-muted-foreground">
                {c.until(formatThaiDate(device.shopWarrantyEndDate))}
              </span>
            </div>
            <WarrantyTimelineBar device={device} now={now} />
            {exchangeOpen && device.exchangeUntil && (
              <p className="rounded-xl bg-mint-tint px-3 py-2 text-sm text-foreground">
                {c.exchangeNote(formatThaiDate(device.exchangeUntil))}
              </p>
            )}
          </div>
        )}

        {variant === 'compact' && inShop && device.shopWarrantyEndDate && (
          <div className="space-y-0.5 text-sm">
            <p className="text-foreground">
              {c.shopWarrantyCompact(
                device.shopWarrantyDays ?? 0,
                formatThaiDate(device.shopWarrantyEndDate),
              )}
            </p>
            {device.exchangeUntil && <p className="text-muted-foreground">{c.timelineCompact}</p>}
          </div>
        )}

        {inManufacturer && device.manufacturerWarrantyEndDate && (
          <p className="text-sm text-foreground">
            {c.manufacturerCompact(formatThaiDate(device.manufacturerWarrantyEndDate))}
          </p>
        )}

        {variant === 'full' && (source.kind === 'purchase' || terms.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {source.kind === 'purchase' && (
              <Button asChild variant="outline" size="md">
                <a
                  href={portalUrl(`sales/${source.saleId}/receipt`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText className="size-4" aria-hidden="true" />
                  {c.receipt}
                </a>
              </Button>
            )}
            {terms.length > 0 && (
              <Button type="button" variant="outline" size="md" onClick={() => setTermsOpen(true)}>
                {c.terms}
              </Button>
            )}
          </div>
        )}
      </CardBody>
      {terms.length > 0 && (
        <WarrantyTermsDialog open={termsOpen} onOpenChange={setTermsOpen} terms={terms} />
      )}
    </Card>
  );
}
