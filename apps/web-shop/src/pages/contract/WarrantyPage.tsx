import { AfterSalesCaseCard } from '@/components/contract/AfterSalesCaseCard';
import { DeviceWarrantyCard } from '@/components/contract/DeviceWarrantyCard';
import { DeviceHelp } from '@/components/contract/PortalLinks';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import { useShopAfterSalesCases, useShopContracts } from '@/hooks/useShopAccount';
import { portalCopy } from '@/lib/portal-copy';

const w = portalCopy.warranty;

/** กระดาน 11 — เคสของฉัน (เฉพาะเมื่อมีเคส) + ประกันของฉัน · เรื่องเครื่อง = เบอร์หน้าร้าน */
export default function WarrantyPage() {
  const contracts = useShopContracts();
  const cases = useShopAfterSalesCases();

  if (contracts.isPending) {
    return (
      <PortalPage title={portalCopy.titles.warranty} back heading={portalCopy.titles.warranty}>
        <PortalLoading />
      </PortalPage>
    );
  }
  if (contracts.isError) {
    return (
      <PortalPage title={portalCopy.titles.warranty} back heading={portalCopy.titles.warranty}>
        <ErrorState onRetry={() => void contracts.refetch()} />
      </PortalPage>
    );
  }

  const data = contracts.data;
  const contractDevices = data.contracts.filter((c) => c.warranty !== null);
  const caseList = cases.data?.cases ?? [];
  const hasDevices = contractDevices.length > 0 || data.purchases.length > 0;

  return (
    <PortalPage title={portalCopy.titles.warranty} back heading={portalCopy.titles.warranty}>
      {caseList.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-head text-lg font-bold text-primary">{w.casesTitle}</h2>
          {caseList.map((item) => (
            <AfterSalesCaseCard key={item.caseNumber} item={item} />
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-head text-lg font-bold text-primary">{w.devicesTitle}</h2>
        {!hasDevices && <p className="text-sm text-muted-foreground">{w.noDevices}</p>}
        {contractDevices.map((c) =>
          c.warranty ? (
            <DeviceWarrantyCard
              key={c.id}
              device={c.warranty}
              source={{ kind: 'contract', contractNumber: c.contractNumber }}
              variant="compact"
            />
          ) : null,
        )}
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
            variant="compact"
          />
        ))}
      </section>

      <DeviceHelp />
    </PortalPage>
  );
}
