import { useSearchParams } from 'react-router';
import { isStockInventoryScope } from '@installment/shared';
import { MinimumCalculator } from './StockPage/components/MinimumCalculator';
import { Plus, Pencil as InlinePencilIcon, Trash2 as InlineTrash2Icon } from '@/lib/icons';
import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
import { Combobox } from '@/components/ui/combobox';
import { useId as useUiFieldId, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import api, { getErrorMessage } from '@/lib/api';
import QueryBoundary from '@/components/QueryBoundary';
import { useAuth } from '@/contexts/AuthContext';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { getStatusBadgeProps, stockAlertStatusMap } from '@/lib/status-badges';
import { categoryLabels } from '@/lib/constants';
import { brands, getModels, getModelInfo } from '@/data/productCatalog';
import { formatDateShort } from '@/utils/formatters';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface ReorderPoint {
  id: string;
  brand: string;
  model: string;
  storage: string | null;
  category: string;
  branchId: string;
  minQuantity: number;
  reorderQuantity: number;
  isActive: boolean;
  branch: { id: string; name: string };
  currentStock: number;
  isLow: boolean;
}

interface StockAlert {
  id: string;
  brand: string;
  model: string;
  storage: string | null;
  category: string;
  branchId: string;
  currentStock: number;
  minQuantity: number;
  reorderQuantity: number;
  status: string;
  poId: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

interface LowStockDashboard {
  configuredCount?:number;
  totalLowStock: number;
  items: {
    reorderPointId: string;
    brand: string;
    model: string;
    storage: string | null;
    category: string;
    branch: { id: string; name: string };
    currentStock: number;
    minQuantity: number;
    reorderQuantity: number;
    hasActiveAlert: boolean;
  }[];
}

interface Branch {
  id: string;
  name: string;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function StockAlertsPage() {
  const uiFieldId = useUiFieldId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isManager = user?.role === 'OWNER' || user?.role === 'BRANCH_MANAGER';

  const [params] = useSearchParams();
  const scope = params.get('inventoryScope');
  const inventoryScope = isStockInventoryScope(scope) ? scope : undefined;
  const defaultCategory = inventoryScope==='accessories' ? 'ACCESSORY' : 'PHONE_NEW';
  const [activeTab, setActiveTab] = useState<'dashboard' | 'reorder-points' | 'alerts'>(params.get('tab')==='reorder-points'?'reorder-points':'dashboard');
  const [filterBranch, setFilterBranch] = useState(params.get('branchId')??'');
  const [filterStatus, setFilterStatus] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingPoint, setEditingPoint] = useState<ReorderPoint | null>(null);
  const [form, setForm] = useState({
    brand: '',
    model: '',
    storage: '',
    category: defaultCategory,
    branchId: filterBranch,
    minQuantity: '1',
    reorderQuantity: '5',
  });
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; message: string; action: () => void }>({ open: false, message: '', action: () => {} });
  // รุ่น was guarded by the browser's `required` popup only; the Combobox needs an explicit check.
  const [modelError, setModelError] = useState('');

  const [accessorySearch,setAccessorySearch]=useState('');
  const {data:accessoryProducts}=useQuery({
    queryKey:['reorder-accessory-options',form.branchId,accessorySearch],
    enabled:showCreateModal && form.category==='ACCESSORY' && !!form.branchId,
    queryFn:async()=>{const result=await api.get('/products',{params:{branchId:form.branchId,inventoryScope:'accessories',search:accessorySearch,limit:50}});return (result.data.data??result.data.products??[]) as {id:string;brand:string;model:string;name:string}[];}
  });

  // ---- Queries ----

  const { data: branches } = useQuery<Branch[]>({
    queryKey: ['branches'],
    queryFn: async () => {
      const { data } = await api.get('/branches');
      return data;
    },
  });

  const { data: dashboard, isError:dashboardError,refetch:retryDashboard } = useQuery<LowStockDashboard>({
    queryKey: ['low-stock-dashboard','alerts-page',filterBranch,inventoryScope],
    queryFn: async () => {
      const { data } = await api.get('/reorder-points/low-stock',{params:{branchId:filterBranch||undefined,inventoryScope}});
      // API returns { totalLowStock, data: [...] } — map to { items: [...] }
      const items=[...(data.data??data.items??[])];
      const limit=data.limit??50;
      for(let page=2;(page-1)*limit<data.total;page++) items.push(...(await api.get('/reorder-points/low-stock',{params:{branchId:filterBranch||undefined,inventoryScope,limit,page}})).data.data);
      return { ...data,items };
    },
  });

  const { data: reorderPoints, isLoading: loadingRP, isError: rpError, error: rpErrorObj, refetch: rpRefetch } = useQuery<ReorderPoint[]>({
    queryKey: ['reorder-points', filterBranch, inventoryScope],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (inventoryScope) params.inventoryScope = inventoryScope;
      if (filterBranch) params.branchId = filterBranch;
      const {data}=await api.get('/reorder-points',{params:{...params,limit:100}});
      if(Array.isArray(data)) return data;
      const rows=[...data.data];
      for(let page=2;(page-1)*100<data.total;page++) rows.push(...(await api.get('/reorder-points',{params:{...params,page,limit:100}})).data.data);
      return rows;
    },
  });

  const { data: alertsData, isLoading: loadingAlerts } = useQuery<{
    data: StockAlert[];
    total: number;
  }>({
    queryKey: ['stock-alerts', filterBranch, filterStatus, inventoryScope],
    queryFn: async () => {
      const params: Record<string, string> = { limit: '100' };
      if (inventoryScope) params.inventoryScope = inventoryScope;
      if (filterBranch) params.branchId = filterBranch;
      if (filterStatus) params.status = filterStatus;
      const { data } = await api.get('/reorder-points/alerts', { params });
      return data;
    },
  });

  // ---- Mutations ----

  const createMutation = useMutation({
    mutationFn: async (data: typeof form) => {
      return api.post('/reorder-points', {
        brand: data.brand,
        model: data.model,
        storage: data.storage || undefined,
        category: data.category,
        branchId: data.branchId,
        minQuantity: parseInt(data.minQuantity),
        reorderQuantity: parseInt(data.reorderQuantity),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reorder-points'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock-dashboard'] });
      toast.success("สร้าง จุดสั่งซื้อซ้ำ สำเร็จ");
      setShowCreateModal(false);
      resetForm();
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { minQuantity?: number; reorderQuantity?: number; isActive?: boolean } }) => {
      return api.patch(`/reorder-points/${id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reorder-points'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock-dashboard'] });
      toast.success('อัปเดตสำเร็จ');
      setEditingPoint(null);
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/reorder-points/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reorder-points'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock-dashboard'] });
      toast.success("ลบ จุดสั่งซื้อซ้ำ สำเร็จ");
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const checkStockMutation = useMutation({
    mutationFn: async () => api.post('/reorder-points/check-stock'),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['stock-alerts'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock-dashboard'] });
      const d = res.data;
      toast.success(`ตรวจสอบแล้ว: พบ ${d.alertsCreated} รายการต่ำกว่าเกณฑ์`);
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const resolveMutation = useMutation({
    mutationFn: async (alertId: string) => api.post(`/reorder-points/alerts/${alertId}/resolve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock-alerts'] });
      queryClient.invalidateQueries({ queryKey: ['low-stock-dashboard'] });
      toast.success('แก้ไขแจ้งเตือนสำเร็จ');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const resetForm = () => {
    setForm({ brand: '', model: '', storage: '', category: defaultCategory, branchId: filterBranch, minQuantity: '1', reorderQuantity: '5' });
    setModelError('');
  };

  // ---- Table Columns ----

  const rpColumns = [
    {
      key: 'product',
      label: 'สินค้า',
      render: (r: ReorderPoint) => (
        <div>
          <div className="font-medium text-foreground">{r.brand} {r.model}</div>
          <div className="text-xs text-muted-foreground">
            {r.storage && <span>{r.storage} | </span>}
            {categoryLabels[r.category] || r.category}
          </div>
        </div>
      ),
    },
    {
      key: 'branch',
      label: 'สาขา',
      render: (r: ReorderPoint) => <span className="text-sm">{r.branch.name}</span>,
    },
    {
      key: 'stock',
      label: 'สต็อกปัจจุบัน',
      render: (r: ReorderPoint) => (
        <span className={`text-sm font-bold ${r.isLow ? 'text-destructive' : 'text-success'}`}>
          {r.currentStock}
        </span>
      ),
    },
    {
      key: 'minQuantity',
      label: 'ขั้นต่ำ',
      render: (r: ReorderPoint) => <span className="text-sm">{r.minQuantity}</span>,
    },
    {
      key: 'reorderQuantity',
      label: 'สั่งซื้อ',
      render: (r: ReorderPoint) => <span className="text-sm">{r.reorderQuantity}</span>,
    },
    {
      key: 'status',
      label: 'สถานะ',
      render: (r: ReorderPoint) => (
        <div className="flex items-center gap-2">
          {r.isLow ? (
            <Badge variant="destructive" appearance="light">ต่ำกว่าเกณฑ์</Badge>
          ) : (
            <Badge variant="success" appearance="light">ปกติ</Badge>
          )}
          {!r.isActive && (
            <Badge variant="secondary">ปิดใช้งาน</Badge>
          )}
        </div>
      ),
    },
    ...(isManager
      ? [{
          key: 'actions',
          label: '',
          render: (r: ReorderPoint) => (
            <div className="flex items-center gap-2">
              <button data-ui-control="button" data-ui-icon="true"
                onClick={() => {
                  setEditingPoint(r);
                  setForm({
                    brand: r.brand,
                    model: r.model,
                    storage: r.storage || '',
                    category: r.category,
                    branchId: r.branchId,
                    minQuantity: r.minQuantity.toString(),
                    reorderQuantity: r.reorderQuantity.toString(),
                  });
                }}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/50 hover:text-primary"
                title="แก้ไข"
                aria-label="แก้ไข"
              >
                <InlinePencilIcon className="w-4 h-4" aria-hidden="true" />
              </button>
              <button data-ui-control="button"
                onClick={() => updateMutation.mutate({ id: r.id, data: { isActive: !r.isActive } })}
                className={`min-h-11 min-w-11 rounded-lg px-2 text-xs ${r.isActive ? 'text-muted-foreground hover:text-destructive' : 'text-muted-foreground hover:text-success'}`}
                title={r.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
              >
                {r.isActive ? 'ปิด' : 'เปิด'}
              </button>
              {user?.role === 'OWNER' && (
                <button data-ui-control="button" data-ui-icon="true"
                  onClick={() => setConfirmDialog({ open: true, message: "ลบ จุดสั่งซื้อซ้ำ นี้?", action: () => deleteMutation.mutate(r.id) })}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/50 hover:text-destructive"
                  title="ลบ"
                >
                  <InlineTrash2Icon className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          ),
        }]
      : []),
  ];

  const alertColumns = [
    {
      key: 'product',
      label: 'สินค้า',
      render: (a: StockAlert) => (
        <div>
          <div className="font-medium text-foreground">{a.brand} {a.model}</div>
          <div className="text-xs text-muted-foreground">
            {a.storage && <span>{a.storage} | </span>}
            {categoryLabels[a.category] || a.category}
          </div>
        </div>
      ),
    },
    {
      key: 'stock',
      label: 'สต็อก / ขั้นต่ำ',
      render: (a: StockAlert) => (
        <span className="text-sm">
          <span className="font-bold text-destructive">{a.currentStock}</span>
          <span className="text-muted-foreground"> / {a.minQuantity}</span>
        </span>
      ),
    },
    {
      key: 'reorderQuantity',
      label: 'ควรสั่ง',
      render: (a: StockAlert) => <span className="text-sm font-medium">{a.reorderQuantity}</span>,
    },
    {
      key: 'status',
      label: 'สถานะ',
      render: (a: StockAlert) => {
        const cfg = getStatusBadgeProps(a.status, stockAlertStatusMap);
        return <Badge variant={cfg.variant} appearance={cfg.appearance}>{cfg.label}</Badge>;
      },
    },
    {
      key: 'createdAt',
      label: 'วันที่แจ้ง',
      render: (a: StockAlert) => (
        <span className="text-xs text-muted-foreground">
          {formatDateShort(a.createdAt)}
        </span>
      ),
    },
    ...(isManager
      ? [{
          key: 'action',
          label: '',
          render: (a: StockAlert) =>
            a.status === 'ACTIVE' ? (
              <button
                onClick={() => resolveMutation.mutate(a.id)}
                className="min-h-11 min-w-11 px-2 text-xs text-primary hover:text-primary/90 font-medium"
              >
                แก้ไขแล้ว
              </button>
            ) : null,
        }]
      : []),
  ];

  const alerts = alertsData?.data || [];
  const activeAlerts = alerts.filter((a) => a.status === 'ACTIVE').length;

  return (
    <div>
      <PageHeader
        title="แจ้งเตือนสต็อก"
        subtitle={`${dashboard?.totalLowStock || 0} รายการต่ำกว่าเกณฑ์ | ${activeAlerts} แจ้งเตือนรอดำเนินการ`}
        action={
          isManager ? (
            <div className="flex flex-wrap gap-2">
              {user?.role === 'OWNER' && (
                <button data-ui-control="button"
                  onClick={() => checkStockMutation.mutate()}
                  disabled={checkStockMutation.isPending}
                  className="min-h-11 px-4 py-2 border border-input rounded-lg text-sm font-medium hover:bg-muted/50 disabled:opacity-50"
                >
                  {checkStockMutation.isPending ? 'กำลังตรวจ...' : 'ตรวจสอบสต็อก'}
                </button>
              )}
              <button data-ui-control="button"
                onClick={() => { resetForm(); setShowCreateModal(true); }}
                className="min-h-11 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90"
              >
                <Plus className="inline size-4 align-text-bottom" aria-hidden="true" />{' '}จุดสั่งซื้อซ้ำ
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1 mb-6 bg-muted rounded-xl p-1 w-fit max-w-full">
        {(['dashboard', 'reorder-points', 'alerts'] as const).map((tab) => {
          const labels = { dashboard: 'ภาพรวม', 'reorder-points': 'Reorder Points', alerts: 'แจ้งเตือน' };
          return (
            <button data-ui-control="button"
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`min-h-11 px-4 py-2 text-sm rounded-lg font-medium transition-colors ${
                activeTab === tab ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {labels[tab]}
              {tab === 'alerts' && activeAlerts > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-xs font-semibold bg-destructive/10 text-destructive">{activeAlerts}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Branch filter */}
      <div className="flex flex-wrap gap-3 mb-4">
        <NativeSelect wrapperClassName="w-full sm:w-64" aria-label="สาขา"
          value={filterBranch}
          onChange={(e) => setFilterBranch(e.target.value)}
        >
          <option value="">ทุกสาขา</option>
          {branches?.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </NativeSelect>
        {activeTab === 'alerts' && (
          <NativeSelect wrapperClassName="w-full sm:w-64" aria-label="สถานะ"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">ทุกสถานะ</option>
            <option value="ACTIVE">ต้องดำเนินการ</option>
            <option value="PO_CREATED">สร้าง PO แล้ว</option>
            <option value="RESOLVED">แก้ไขแล้ว</option>
          </NativeSelect>
        )}
      </div>

      {/* Dashboard Tab */}
      {activeTab === 'dashboard' && !dashboard && (dashboardError ? <div role="alert">โหลดจุดสั่งซื้อไม่ได้ <button onClick={()=>void retryDashboard()}>ลองใหม่</button></div> : <p>กำลังโหลดจุดสั่งซื้อ…</p>)}
      {activeTab === 'dashboard' && dashboard && (
        <div className="flex flex-col gap-5 lg:gap-7.5">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-border/50 bg-card p-5 shadow-sm relative overflow-hidden hover:shadow-card-hover transition-all">
              <div className="absolute left-0 top-0 bottom-0 w-1 rounded-r-full bg-destructive" />
              <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">สินค้าต่ำกว่าเกณฑ์</div>
              <div className="text-2xl font-bold text-destructive tabular-nums">{dashboard?.totalLowStock || 0}</div>
            </div>
            <div className="rounded-xl border border-border/50 bg-card p-5 shadow-sm relative overflow-hidden hover:shadow-card-hover transition-all">
              <div className="absolute left-0 top-0 bottom-0 w-1 rounded-r-full bg-warning" />
              <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">แจ้งเตือนรอดำเนินการ</div>
              <div className="text-2xl font-bold text-warning-strong tabular-nums">{activeAlerts}</div>
            </div>
            <div className="rounded-xl border border-border/50 bg-card p-5 shadow-sm relative overflow-hidden hover:shadow-card-hover transition-all">
              <div className="absolute left-0 top-0 bottom-0 w-1 rounded-r-full bg-primary" />
              <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">จุดสั่งซื้อซ้ำ ทั้งหมด</div>
              <div className="text-2xl font-bold text-primary tabular-nums">{dashboard.configuredCount??'—'}</div>
            </div>
            <div className="rounded-xl border border-border/50 bg-card p-5 shadow-sm relative overflow-hidden hover:shadow-card-hover transition-all">
              <div className="absolute left-0 top-0 bottom-0 w-1 rounded-r-full bg-success" />
              <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">สินค้าปกติ</div>
              <div className="text-2xl font-bold text-success tabular-nums">
                {dashboard.configuredCount==null?'—':dashboard.configuredCount-dashboard.totalLowStock}
              </div>
            </div>
          </div>

          {/* Low Stock Items */}
          {dashboard && dashboard.items.length > 0 && (
            <div className="rounded-xl border border-border/50 bg-card p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-foreground mb-3">สินค้าที่ต้องสั่งซื้อเพิ่ม</h2>
              <div className="space-y-2">
                {dashboard.items.map((item) => {
                  const ratio = item.minQuantity > 0 ? (item.currentStock / item.minQuantity) * 100 : 0;
                  return (
                    <div key={item.reorderPointId} className="flex items-center gap-4 py-2 border-b border-border last:border-0">
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-foreground text-sm">{item.brand} {item.model} {item.storage || ''}</div>
                        <div className="text-xs text-muted-foreground">{item.branch.name} | {categoryLabels[item.category] || item.category}</div>
                      </div>
                      <div className="w-32">
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-destructive font-medium">{item.currentStock}</span>
                          <span className="text-muted-foreground">/ {item.minQuantity}</span>
                        </div>
                        <div className="bg-muted rounded-full h-2 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${ratio > 50 ? 'bg-warning' : 'bg-destructive'}`}
                            style={{ width: `${Math.min(ratio, 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="text-sm text-foreground">
                        ควรสั่ง <span className="font-bold text-primary">{item.reorderQuantity}</span>
                      </div>
                      {item.hasActiveAlert && (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-destructive/10 text-destructive dark:bg-destructive/15">แจ้งเตือนแล้ว</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {dashboard && dashboard.items.length === 0 && (
            <div className="rounded-xl border border-border/50 bg-card p-8 shadow-sm text-center text-muted-foreground">
              {dashboard.configuredCount?'สต็อกทุกรายการที่ตั้งเกณฑ์สูงกว่าขั้นต่ำ':'ยังไม่ได้ตั้งขั้นต่ำในหมวดนี้'}
            </div>
          )}
        </div>
      )}

      {/* Reorder Points Tab */}
      {activeTab === 'reorder-points' && (
        <QueryBoundary isLoading={loadingRP && !reorderPoints} isError={rpError} error={rpErrorObj} onRetry={rpRefetch} errorTitle="ไม่สามารถโหลด Reorder Points ได้">
          <Card>
            <CardContent className="p-0">
              <DataTable embedded columns={rpColumns} data={reorderPoints || []} isLoading={loadingRP} emptyMessage="ยังไม่มี จุดสั่งซื้อซ้ำ" />
            </CardContent>
          </Card>
        </QueryBoundary>
      )}

      {/* Alerts Tab */}
      {activeTab === 'alerts' && (
        <Card>
          <CardContent className="p-0">
            <DataTable embedded columns={alertColumns} data={alerts} isLoading={loadingAlerts} emptyMessage="ไม่มีแจ้งเตือน" />
          </CardContent>
        </Card>
      )}

      {/* Create / Edit Reorder Point Modal */}
      <Modal
        isOpen={showCreateModal || !!editingPoint}
        onClose={() => { setShowCreateModal(false); setEditingPoint(null); resetForm(); }}
        title={editingPoint ? "แก้ไข จุดสั่งซื้อซ้ำ" : "สร้าง จุดสั่งซื้อซ้ำ ใหม่"}
        size="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editingPoint) {
              updateMutation.mutate({
                id: editingPoint.id,
                data: {
                  minQuantity: parseInt(form.minQuantity),
                  reorderQuantity: parseInt(form.reorderQuantity),
                },
              });
            } else {
              if (!form.model) {
                setModelError('กรุณาเลือกรุ่น');
                return;
              }
              createMutation.mutate(form);
            }
          }}
          className="space-y-4"
        >
          {!editingPoint && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${uiFieldId}-1`} className="block text-sm font-medium text-foreground mb-3">ประเภท</label>
                  <NativeSelect id={`${uiFieldId}-1`}
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value, brand: '', model: '', storage: '' })}
                  >
                    {Object.entries(categoryLabels).filter(([key]) => !inventoryScope || inventoryScope==='all' || (inventoryScope==='accessories')===(key==='ACCESSORY')).map(([key, val]) => (
                      <option key={key} value={key}>{val}</option>
                    ))}
                  </NativeSelect>
                </div>
                <div>
                  <label htmlFor={`${uiFieldId}-2`} className="block text-sm font-medium text-foreground mb-3">แบรนด์</label>
                  {form.category==='ACCESSORY'?<input id={`${uiFieldId}-2`} className="w-full rounded border p-2" placeholder="แบรนด์ตามรายการในคลัง" value={form.brand} onChange={e=>setForm({...form,brand:e.target.value})}/>:<NativeSelect id={`${uiFieldId}-2`}
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value, model: '', storage: '' })}
                    required
                  >
                    <option value="">-- เลือกแบรนด์ --</option>
                    {brands.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </NativeSelect>}
                </div>
              </div>
              {form.category==='ACCESSORY' && <div><label className="block text-sm">ค้นหาอุปกรณ์ในสาขา<input className="block w-full rounded border p-2" value={accessorySearch} onChange={e=>setAccessorySearch(e.target.value)}/></label><NativeSelect aria-label="เลือกอุปกรณ์จากคลัง" value="" onChange={e=>{const row=accessoryProducts?.find(x=>x.id===e.target.value);if(row)setForm({...form,brand:row.brand,model:row.model,storage:''});}}><option value="">{form.branchId?'เลือกอุปกรณ์จากคลัง':'เลือกสาขาก่อน'}</option>{Array.from(new Map(accessoryProducts?.map(x=>[JSON.stringify([x.brand,x.model]),x])).values()).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</NativeSelect><p className="text-xs text-muted-foreground">เกณฑ์นี้รวมสินค้าที่มีแบรนด์และรุ่นเดียวกันในสาขา</p></div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${uiFieldId}-3`} className="block text-sm font-medium text-foreground mb-3">รุ่น</label>
                  {form.category==='ACCESSORY'?<input id={`${uiFieldId}-3`} className="w-full rounded border p-2" placeholder="ชื่อรุ่นตามรายการในคลัง" required value={form.model} onChange={e=>{setModelError('');setForm({...form,model:e.target.value});}}/>:<Combobox
                    id={`${uiFieldId}-3`}
                    value={form.model}
                    onChange={(modelName) => {
                      setModelError('');
                      // A native select fired no change for the same option — keep the storage.
                      if (modelName === form.model) return;

                      setForm({ ...form, model: modelName, storage: '' });
                    }}
                    options={form.brand ? getModels(form.brand, form.category).map((m) => ({ value: m.name, label: m.name })) : []}
                    placeholder="-- เลือกรุ่น --"
                    required
                    invalid={!!modelError}
                    aria-describedby={modelError ? `${uiFieldId}-3-error` : undefined}
                    disabled={!form.brand}
                  />}
                  {modelError && (
                    <p id={`${uiFieldId}-3-error`} role="alert" className="mt-1 text-xs leading-snug text-destructive">
                      {modelError}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor={`${uiFieldId}-4`} className="block text-sm font-medium text-foreground mb-3">ความจุ (ไม่บังคับ)</label>
                  <NativeSelect id={`${uiFieldId}-4`}
                    value={form.storage}
                    onChange={(e) => setForm({ ...form, storage: e.target.value })}
                    disabled={!form.model}
                  >
                    <option value="">ทุกความจุ</option>
                    {form.brand && form.model && (getModelInfo(form.brand, form.model)?.storage || []).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
              <div>
                <label htmlFor={`${uiFieldId}-5`} className="block text-sm font-medium text-foreground mb-3">สาขา</label>
                <NativeSelect id={`${uiFieldId}-5`}
                  value={form.branchId}
                  onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                  required
                >
                  <option value="">เลือกสาขา</option>
                  {branches?.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </NativeSelect>
              </div>
            </>
          )}
          <MinimumCalculator onApply={n=>setForm(previous=>({...previous,minQuantity:String(n)}))} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${uiFieldId}-6`} className="block text-sm font-medium text-foreground mb-3">จำนวนขั้นต่ำ (แจ้งเตือนเมื่อเหลือเท่านี้)</label>
              <NumberInput unstyled id={`${uiFieldId}-6`}
                min="1"
                value={form.minQuantity}
                onChange={(e) => setForm({ ...form, minQuantity: e.target.value })}
                className="w-full px-3 py-2 border border-input rounded-lg focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-[3px] focus-visible:ring-offset-background outline-hidden"
                required
              />
            </div>
            <div>
              <label htmlFor={`${uiFieldId}-7`} className="block text-sm font-medium text-foreground mb-3">จำนวนที่ควรสั่งซื้อ</label>
              <NumberInput unstyled id={`${uiFieldId}-7`}
                min="1"
                value={form.reorderQuantity}
                onChange={(e) => setForm({ ...form, reorderQuantity: e.target.value })}
                className="w-full px-3 py-2 border border-input rounded-lg focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-[3px] focus-visible:ring-offset-background outline-hidden"
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => { setShowCreateModal(false); setEditingPoint(null); resetForm(); }}
              className="min-h-11 px-4 py-2 text-sm text-muted-foreground"
            >
              ยกเลิก
            </button>
            <button data-ui-control="button"
              type="submit"
              disabled={createMutation.isPending || updateMutation.isPending}
              className="min-h-11 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50"
            >
              {(createMutation.isPending || updateMutation.isPending) ? 'กำลังบันทึก...' : 'บันทึก'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={confirmDialog.open} onOpenChange={(open) => setConfirmDialog(prev => ({ ...prev, open }))} description={confirmDialog.message} variant="destructive" onConfirm={confirmDialog.action} />
    </div>
  );
}
