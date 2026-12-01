import { Link } from 'react-router';
import type { LiffContractResponse } from '@installment/shared';
import { DeviceWarrantyCard } from '@/components/contract/DeviceWarrantyCard';
import { PortalPage } from '@/components/contract/PortalPage';
import { DeviceHelp, PORTAL_INLINE_LINK, ProfileLink } from '@/components/contract/PortalLinks';
import { firstName } from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';

/** กระดาน 5 — ลูกค้าซื้อเงินสด/ไฟแนนซ์นอก ไม่มีสัญญาผ่อนกับเรา */
export function MyDevicesView({ data }: { data: LiffContractResponse }) {
  const d = portalCopy.devices;
  return (
    <PortalPage title={d.title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h1 className="font-head text-2xl font-bold text-primary">{d.title}</h1>
          <p className="text-sm text-muted-foreground">
            {portalCopy.home.greeting(firstName(data.customer.name))}
          </p>
        </div>
        <ProfileLink />
      </div>
      <div className="space-y-3">
        {data.purchases.map((p) => (
          <DeviceWarrantyCard
            key={p.saleId}
            device={p.device}
            source={{
              kind: 'purchase',
              saleId: p.saleId,
              saleType: p.saleType,
              purchasedAt: p.purchasedAt,
            }}
            variant="full"
            terms={data.warrantyTerms}
          />
        ))}
      </div>
      <DeviceHelp />
      <p className="text-sm text-muted-foreground">
        {d.upsellLead}{' '}
        <Link to="/how-it-works" className={PORTAL_INLINE_LINK}>
          {d.upsellCta}
        </Link>
      </p>
    </PortalPage>
  );
}
