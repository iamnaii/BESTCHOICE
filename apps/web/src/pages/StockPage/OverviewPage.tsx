import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLatestSearchParams } from '@/hooks/useLatestSearchParams';
import { useStockInventoryScope } from './hooks/useStockInventoryScope';
import { InventoryScopeFilter } from './components/InventoryScopeFilter';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import PageHeader from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/button';
import { Plus, Printer, ListChecks } from '@/lib/icons';
import { BranchSummaryCards } from './components/BranchSummaryCards';
import { ShopStockMetrics, ShopStockMovement } from './components/ShopStockMetrics';
import { StockAgePanel } from './components/StockAgePanel';
import { StockOrderPlanner } from './components/StockOrderPlanner';
import { getRequestCompany } from '@/lib/company-scope';
import { NativeSelect } from '@/components/ui/native-select';
import { StockHeroKpi } from './components/StockHeroKpi';
import { StockActionZone } from './components/StockActionZone';
import { StockDashboardTab } from './components/StockDashboardTab';
import { useStockOverview } from './hooks/useStockOverview';

export default function StockOverviewPage() {
  useDocumentTitle('ภาพรวมคลัง');
  const navigate = useNavigate();
  const [searchParams, updateParams] = useLatestSearchParams();
  const { inventoryScope, setInventoryScope } = useStockInventoryScope('devices', [
    searchParams,
    updateParams,
  ]);
  const filterBranch = searchParams.get('branchId') ?? '';

  const setFilterBranch = useCallback(
    (v: string) => {
      updateParams((next) => {
        if (v) next.set('branchId', v);
        else next.delete('branchId');
      });
    },
    [updateParams],
  );

  const {
    isManager,
    summary,
    totalInStock,
    totalValue,
    dashboard,
    warrantyExpiring,
    summaryQuery,
    dashboardQuery,
    warrantyQuery,
  } = useStockOverview(filterBranch, inventoryScope);

  const handleActionZoneNav = useCallback(
    (filters: { status?: string; aging?: 'over90' } = {}) => {
      const params = new URLSearchParams(searchParams);
      params.set('inventoryScope', inventoryScope);
      params.set('view', filters.aging || !filters.status ? 'ready' : 'all');
      if (filterBranch) params.set('branchId', filterBranch);
      if (filters.status) params.set('status', filters.status);
      else params.delete('status');
      if (filters.aging) params.set('aging', filters.aging);
      else params.delete('aging');
      const qs = params.toString();
      navigate(`/stock/products${qs ? `?${qs}` : ''}`);
    },
    [filterBranch, navigate, searchParams, inventoryScope],
  );

  const zone = searchParams.get('zone');
  const shop = zone ? zone==='shop' : getRequestCompany()!=='FINANCE';
  const unit = inventoryScope === 'devices' ? 'เครื่อง' : 'ชิ้น';
  const [month, setMonth] = useState('');
  const branches = summary
    .map((row) => row.branch)
    .filter((branch) => !branch.name.startsWith('__'));
  const actionZone = (
    <StockActionZone
      compact={shop}
      receivingBranches={branches}
      onReceive={(branch) => {
        const params = new URLSearchParams({
          zone: 'shop',
          view: 'incoming',
          status: 'IN_TRANSIT',
          inventoryScope,
          branchId: branch,
        });
        navigate('/stock/transfers?' + params);
      }}
      warrantyReady={warrantyQuery.isSuccess}
      dashboard={dashboard}
      warrantyExpiring={warrantyExpiring}
      onNavigateToList={handleActionZoneNav}
      onNavigateToTransfers={() => {
        const params = new URLSearchParams(searchParams);
        params.set('inventoryScope', inventoryScope);
        params.set('view', 'outgoing');
        params.set('status', 'PENDING');
        navigate(`/stock/transfers?${params}`);
      }}
    />
  );
  const warrantyStatus = (
    <SectionStatus
      label="ข้อมูลประกัน"
      loading={warrantyQuery.isLoading}
      error={warrantyQuery.isError}
      retry={() => void warrantyQuery.refetch()}
    />
  );

  return (
    <div>
      <PageHeader
        title="ภาพรวมคลัง"
        subtitle="สต๊อกพร้อมขาย เงินทุน และงานที่ต้องจัดการ"
        action={
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" size="md" onClick={() => handleActionZoneNav()}>
              <ListChecks className="size-4" />
              รายการสินค้า
            </Button>
            <Button variant="outline" size="md" onClick={() => navigate('/stickers')}>
              <Printer className="size-4" />
              พิมพ์สติกเกอร์
            </Button>
            {isManager && (
              <Button variant="primary" size="md" onClick={() => navigate('/products/create')}>
                <Plus className="size-4" />
                เพิ่มสินค้า
              </Button>
            )}
          </div>
        }
      />

      <InventoryScopeFilter value={inventoryScope} onValueChange={setInventoryScope} />
      <SectionStatus
        label="ยอดคลังและสาขา"
        loading={summaryQuery.isLoading}
        error={summaryQuery.isError}
        retry={() => void summaryQuery.refetch()}
      />
      <SectionStatus
        label="สถิติคลัง"
        loading={dashboardQuery.isLoading}
        error={dashboardQuery.isError}
        retry={() => void dashboardQuery.refetch()}
      />
      {shop && (summaryQuery.data || dashboard) && (
        <div className="space-y-4">
          {branches.length > 1 ? (
            <label className="flex items-center gap-2 text-sm">
              สาขา{' '}
              <NativeSelect
                className="w-auto"
                value={filterBranch}
                onChange={(event) => setFilterBranch(event.target.value)}
              >
                <option value="">ทุกสาขาที่มีสิทธิ์</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
            </label>
          ) : (
            branches.length === 1 && <p className="text-sm">สาขา {branches[0].name}</p>
          )}
          <ShopStockMetrics
            dashboard={dashboard}
            count={
              summaryQuery.data ? totalInStock : (dashboard?.stockTurnover.currentStock ?? null)
            }
            cost={summaryQuery.data ? totalValue : null}
            scope={inventoryScope}
            month={month}
            setMonth={setMonth}
            onReady={() => handleActionZoneNav()}
          >
            {warrantyStatus}
            {actionZone}
          </ShopStockMetrics>
          {isManager && summaryQuery.isSuccess && (
            <StockOrderPlanner
              key={filterBranch + inventoryScope}
              scope={inventoryScope}
              branches={branches}
              branchId={filterBranch}
            />
          )}
          {dashboard && (
            <>
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <ShopStockMovement
                  dashboard={dashboard}
                  month={month}
                  onMonth={setMonth}
                  unit={unit}
                />
                <StockAgePanel
                  key={filterBranch + inventoryScope}
                  buckets={dashboard.stockAging}
                  showCost={isManager}
                  unit={unit}
                />
              </div>
              <details className="rounded-xl border bg-card p-4">
                <summary className="cursor-pointer font-semibold">รายละเอียดคลัง</summary>
                <div className="my-3 flex flex-wrap gap-4 text-sm">
                  <span>
                    อายุเฉลี่ยของสินค้าพร้อมขาย{' '}
                    {dashboard.stockTurnover.currentStock
                      ? dashboard.stockTurnover.avgDaysInStock + ' วัน'
                      : '—'}
                  </span>
                  {dashboard.marginOverview?.avgMarginPct != null &&
                    dashboard.marginOverview.itemsWithPrice > 0 && (
                      <span>
                        บวกจากต้นทุนตามราคาตั้ง {dashboard.marginOverview.avgMarginPct}% ·{' '}
                        {dashboard.marginOverview.itemsWithPrice} รายการที่มีราคาขายเริ่มต้น · ทุน{' '}
                        {dashboard.marginOverview.totalCost?.toLocaleString()} ฿ / ราคาตั้ง{' '}
                        {dashboard.marginOverview.totalSell?.toLocaleString()} ฿
                      </span>
                    )}
                </div>
                <StockDashboardTab
                  detailsOnly
                  dashboard={dashboard}
                  isManager={isManager}
                  unit={unit}
                />
              </details>
            </>
          )}
        </div>
      )}
      {!shop && (summaryQuery.data || dashboard) && (
        <>
          <StockHeroKpi
            inventoryScope={inventoryScope}
            totalInStock={
              summaryQuery.data ? totalInStock : (dashboard?.stockTurnover.currentStock ?? null)
            }
            totalValue={summaryQuery.data ? totalValue : null}
            dashboard={dashboard}
            isManager={isManager}
          />

          {warrantyStatus}
          {actionZone}
          {summaryQuery.data && (
            <BranchSummaryCards
              unit={inventoryScope === 'devices' ? 'เครื่อง' : 'ชิ้น'}
              summary={summary}
              filterBranch={filterBranch}
              setFilterBranch={setFilterBranch}
            />
          )}

          <StockDashboardTab
            dashboard={dashboard}
            isManager={isManager}
            unit={inventoryScope === 'devices' ? 'เครื่อง' : 'ชิ้น'}
          />
        </>
      )}
    </div>
  );
}

function SectionStatus({
  label,
  loading,
  error,
  retry,
}: {
  label: string;
  loading: boolean;
  error: boolean;
  retry: () => void;
}) {
  if (error)
    return (
      <div role="alert" className="rounded-xl border border-destructive/40 p-4 mb-4">
        <p>โหลด{label}ไม่สำเร็จ หรือไม่มีสิทธิ์ดู</p>
        <Button variant="outline" onClick={retry} className="mt-2">
          ลองใหม่เฉพาะ{label}
        </Button>
      </div>
    );
  if (loading)
    return (
      <p role="status" className="p-4 mb-4 rounded-xl bg-muted">
        กำลังโหลด{label}…
      </p>
    );
  return null;
}
