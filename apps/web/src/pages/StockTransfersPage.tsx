import { ChevronRight as InlineChevronRightIcon } from '@/lib/icons';
import { Button } from '@/components/ui/button';
import { colorDisplayName, isStockInventoryScope, staffDisplayName } from '@installment/shared';
import { inventoryScopeLabels } from './StockPage/components/InventoryScopeFilter';
import ScreenTable from '@/components/ui/ScreenTable';
import { NativeSelect } from '@/components/ui/native-select';
import { formLabelClass } from '@/components/ui/form-styles';
import { useId as useUiFieldId, useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import clsx from 'clsx';
import api, { getErrorMessage } from '@/lib/api';
import { formatDateShort, formatDateTime } from '@/utils/formatters';
import PageHeader from '@/components/ui/PageHeader';
import Modal from '@/components/ui/Modal';
import { Badge } from '@/components/ui/badge';
import { exportToExcel } from '@/utils/excel.util';
import { Download } from '@/lib/icons';
import QueryBoundary from '@/components/QueryBoundary';
import { getStatusBadgeProps, transferStatusMap } from '@/lib/status-badges';

interface TransferProduct {
  id: string;
  name: string;
  brand: string;
  model: string;
  imeiSerial: string | null;
  serialNumber: string | null;
  color: string | null;
  storage: string | null;
  photos: string[];
  status: string;
}

interface StockTransfer {
  id: string;
  batchNumber: string | null;
  productId: string;
  fromBranch: { id: string; name: string };
  toBranch: { id: string; name: string };
  status: string;
  notes: string | null;
  trackingNote: string | null;
  confirmedBy: { id: string; name: string; nickname?: string | null } | null;
  confirmedAt: string | null;
  dispatchedBy: { id: string; name: string; nickname?: string | null } | null;
  dispatchedAt: string | null;
  expectedDeliveryDate: string | null;
  createdAt: string;
  product: TransferProduct;
}

type TabKey = 'outgoing' | 'incoming' | 'history';

const tabs: { key: TabKey; label: string }[] = [
  { key: 'outgoing', label: 'โอนออก' },
  { key: 'incoming', label: 'รอรับเข้า' },
  { key: 'history', label: 'ประวัติ' },
];

export default function StockTransfersPage() {
  const uiFieldId = useUiFieldId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('view') as TabKey) || 'outgoing';
  const statusFilter = searchParams.get('status') ?? 'PENDING';
  const setStatusFilter = (value: string) => setSearchParams(previous => {
    const next = new URLSearchParams(previous); next.set('status', value);
    next.delete('inventoryScope'); next.delete('branchId'); return next;
  });
  const rawScope = searchParams.get('inventoryScope');
  const pendingScope = ((activeTab === 'outgoing' && statusFilter === 'PENDING') || activeTab === 'incoming') && isStockInventoryScope(rawScope) ? rawScope : undefined;
  const pendingBranch = pendingScope ? searchParams.get('branchId') ?? undefined : undefined;
  const clearOverviewFilter = () => setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('inventoryScope'); next.delete('branchId'); return next; });

  // --- Branch receiving state ---
  const [localBranch, setLocalBranch] = useState('');
  const selectedBranch = activeTab==='incoming' && pendingBranch ? pendingBranch : localBranch;
  const setSelectedBranch=(branch:string)=>{
    setLocalBranch(branch);
    if(activeTab==='incoming' && pendingScope) setSearchParams(prev=>{const next=new URLSearchParams(prev);if(branch) next.set('branchId',branch);else next.delete('branchId');return next;});
  };
  const [isBatchReceiveModalOpen, setIsBatchReceiveModalOpen] = useState(false);
  const [receivingBatch, setReceivingBatch] = useState<StockTransfer[]>([]);
  const [itemStatuses, setItemStatuses] = useState<Record<string, { status: 'PASS' | 'REJECT'; imei: string; conditionNotes: string; rejectReason: string }>>({});
  const [batchReceiveNotes, setBatchReceiveNotes] = useState('');
  const [batchSubmitting, setBatchSubmitting] = useState(false);

  // --- Transfer slip modal state (outgoing only) ---
  const [isSlipModalOpen, setIsSlipModalOpen] = useState(false);
  const [localSlipItems, setSlipBatchItems] = useState<StockTransfer[]>([]);
  const linkedId = searchParams.get('transferId');
  const linkedSlip = useQuery<StockTransfer>({
    queryKey: ['stock-transfer-document', linkedId],
    queryFn: async () => (await api.get(`/products/transfers/${encodeURIComponent(linkedId!)}`)).data,
    enabled: !!linkedId,
  });
  const slipBatchItems = linkedId ? (linkedSlip.data ? [linkedSlip.data] : []) : localSlipItems;
  const closeSlip = () => {
    setIsSlipModalOpen(false);
    if (linkedId) setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('transferId');
      return next;
    }, { replace: true });
  };

  // --- Ship/dispatch modal state ---
  const [showShipModal, setShowShipModal] = useState(false);
  const [shippingNote, setShippingNote] = useState('');
  const [pendingShipBatch, setPendingShipBatch] = useState<StockTransfer[]>([]);

  const goToTab = (key: TabKey) => setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('view', key); ['inventoryScope', 'branchId', 'status'].forEach(k => next.delete(k)); return next; });

  // ============ OUTGOING TAB QUERIES ============
  const { data: transfers = [], isLoading: loadingTransfers, isError: transfersError, error: transfersErrorObj, refetch: transfersRefetch } = useQuery<StockTransfer[]>({
    queryKey: ['stock-transfers', statusFilter, pendingScope, pendingBranch],
    queryFn: async () => {
      if (statusFilter === 'PENDING') {
        return (await api.get('/products/transfers/pending', { params: { ...(pendingScope ? { inventoryScope: pendingScope } : {}), ...(pendingBranch ? { branchId: pendingBranch } : {}) } })).data;
      }
      if (statusFilter === 'IN_TRANSIT') {
        return (await api.get('/products/transfers/in-transit')).data;
      }
      const params = statusFilter ? `?status=${statusFilter}` : '';
      const res = await api.get(`/products/transfers/history${params}`);
      return res.data?.data || res.data;
    },
    enabled: activeTab === 'outgoing',
  });

  const dispatchMutation = useMutation({
    mutationFn: async ({ transferId, trackingNote }: { transferId: string; trackingNote?: string }) =>
      api.post(`/products/transfers/${transferId}/dispatch`, { trackingNote }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock-transfers'] });
      toast.success('จัดส่งสินค้าเรียบร้อย');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const rejectMutation = useMutation({
    mutationFn: async ({ transferId, reason }: { transferId: string; reason?: string }) =>
      api.post(`/products/transfers/${transferId}/reject`, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock-transfers'] });
      toast.success('ปฏิเสธการโอนสำเร็จ');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  // ============ INCOMING TAB QUERIES ============
  const { data: branches } = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get('/branches').then((r) => r.data),
    enabled: activeTab === 'incoming' || activeTab === 'history' || !!pendingBranch,
  });

  const { data: pendingDeliveries, isLoading: loadingPending } = useQuery({
    queryKey: ['branch-receiving-pending', selectedBranch, pendingScope],
    queryFn: () => api.get('/branch-receiving/pending-deliveries', { params: { branchId: selectedBranch, ...(pendingScope?{inventoryScope:pendingScope}:{}) } }).then((r) => r.data),
    enabled: activeTab === 'incoming' && !!selectedBranch,
  });

  // No single receiveMutation needed — batch submit handles it

  // ============ HISTORY TAB QUERIES ============
  const { data: receivingHistory } = useQuery({
    queryKey: ['branch-receiving-history', selectedBranch],
    queryFn: () => api.get('/branch-receiving', { params: { branchId: selectedBranch || undefined } }).then((r) => r.data),
    enabled: activeTab === 'history',
  });

  // ============ HELPERS ============
  const openSlipModal = (items: StockTransfer[]) => {
    setSlipBatchItems(items);
    setIsSlipModalOpen(true);
  };

  const openBatchReceiveModal = (items: StockTransfer[]) => {
    setIsSlipModalOpen(false);
    setReceivingBatch(items);
    const initial: typeof itemStatuses = {};
    for (const t of items) {
      initial[t.id] = { status: 'PASS', imei: '', conditionNotes: '', rejectReason: '' };
    }
    setItemStatuses(initial);
    setBatchReceiveNotes('');
    setIsBatchReceiveModalOpen(true);
  };

  const updateItemStatus = (transferId: string, field: string, value: string) => {
    setItemStatuses((prev) => ({
      ...prev,
      [transferId]: { ...prev[transferId], [field]: value },
    }));
  };

  const handleBatchReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Validate: rejected items must have reason
    for (const t of receivingBatch) {
      const s = itemStatuses[t.id];
      if (s.status === 'REJECT' && !s.rejectReason) {
        toast.error(`กรุณาระบุเหตุผลที่ไม่ผ่านสำหรับ ${t.product.brand} ${t.product.model}`);
        return;
      }
    }
    setBatchSubmitting(true);
    let passCount = 0;
    let rejectCount = 0;
    let errorCount = 0;
    for (const t of receivingBatch) {
      const s = itemStatuses[t.id];
      try {
        await api.post('/branch-receiving', {
          transferId: t.id,
          items: [{
            productId: t.product.id,
            imeiSerial: s.imei || undefined,
            status: s.status,
            conditionNotes: s.conditionNotes || undefined,
            rejectReason: s.status === 'REJECT' ? s.rejectReason : undefined,
          }],
          notes: batchReceiveNotes || undefined,
        });
        if (s.status === 'PASS') passCount++;
        else rejectCount++;
      } catch (err) {
        errorCount++;
        toast.error(`${t.product.brand} ${t.product.model}: ${getErrorMessage(err)}`);
      }
    }
    setBatchSubmitting(false);
    queryClient.invalidateQueries({ queryKey: ['branch-receiving'] });
    queryClient.invalidateQueries({ queryKey: ['branch-receiving-pending'] });
    queryClient.invalidateQueries({ queryKey: ['branch-receiving-history'] });
    queryClient.invalidateQueries({ queryKey: ['stock-transfers'] });
    if (errorCount === 0) {
      if (rejectCount === 0) {
        toast.success(`รับสินค้าทั้งหมด ${passCount} รายการสำเร็จ`);
      } else {
        toast.success(`รับ ${passCount} ปฏิเสธ ${rejectCount} รายการ`);
      }
      setIsBatchReceiveModalOpen(false);
    }
  };

  const pendingList: StockTransfer[] = pendingDeliveries || [];
  const historyList = receivingHistory?.data || [];

  // ============ INCOMING: GROUP BY BATCH ============
  const [expandedIncoming, setExpandedIncoming] = useState<Set<string>>(new Set());

  const toggleIncoming = (batchKey: string) => {
    setExpandedIncoming((prev) => {
      const next = new Set(prev);
      if (next.has(batchKey)) next.delete(batchKey);
      else next.add(batchKey);
      return next;
    });
  };

  const incomingBatchGroups = useMemo(() => {
    const map = new Map<string, StockTransfer[]>();
    for (const t of pendingList) {
      const key = t.batchNumber || `_single_${t.id}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return Array.from(map.entries()).map(([batchKey, items]) => ({
      batchKey,
      batchNumber: items[0].batchNumber,
      items,
      fromBranch: items[0].fromBranch,
      toBranch: items[0].toBranch,
      dispatchedAt: items[0].dispatchedAt,
      trackingNote: items[0].trackingNote,
    }));
  }, [pendingList]);

  // ============ OUTGOING: GROUP BY BATCH ============
  const [expandedBatches, setExpandedBatches] = useState<Set<string>>(new Set());

  const toggleBatch = (batchKey: string) => {
    setExpandedBatches((prev) => {
      const next = new Set(prev);
      if (next.has(batchKey)) next.delete(batchKey);
      else next.add(batchKey);
      return next;
    });
  };

  interface BatchGroup {
    batchKey: string;
    batchNumber: string | null;
    items: StockTransfer[];
    fromBranch: { id: string; name: string };
    toBranch: { id: string; name: string };
    status: string;
    createdAt: string;
    dispatchedAt: string | null;
    dispatchedBy: { id: string; name: string; nickname?: string | null } | null;
    confirmedBy: { id: string; name: string; nickname?: string | null } | null;
    confirmedAt: string | null;
    notes: string | null;
    trackingNote: string | null;
  }

  const batchGroups: BatchGroup[] = useMemo(() => {
    const map = new Map<string, StockTransfer[]>();
    for (const t of transfers) {
      const key = t.batchNumber || `_single_${t.id}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return Array.from(map.entries()).map(([batchKey, items]) => {
      const first = items[0];
      return {
        batchKey,
        batchNumber: first.batchNumber,
        items,
        fromBranch: first.fromBranch,
        toBranch: first.toBranch,
        status: first.status,
        createdAt: first.createdAt,
        dispatchedAt: first.dispatchedAt,
        dispatchedBy: first.dispatchedBy,
        confirmedBy: first.confirmedBy,
        confirmedAt: first.confirmedAt,
        notes: first.notes,
        trackingNote: first.trackingNote,
      };
    });
  }, [transfers]);

  return (
    <div>
      <PageHeader
        title="จัดการโอนสินค้าระหว่างสาขา"
        subtitle="โอนออก ตรวจรับเข้า และดูประวัติทั้งหมด"
        action={
          transfers.length > 0 && (
            <button data-ui-control="button"
              onClick={async () => {
                try {
                  await exportToExcel({
                    columns: [
                      { header: 'เลขที่โอน', key: 'batchNumber', width: 15 },
                      { header: 'สาขาต้นทาง', key: 'fromBranch', width: 20 },
                      { header: 'สาขาปลายทาง', key: 'toBranch', width: 20 },
                      { header: 'สถานะ', key: 'status', width: 15 },
                      { header: 'จำนวนสินค้า', key: 'productCount', width: 15 },
                      { header: 'วันที่', key: 'createdAt', width: 15 },
                    ],
                    data: batchGroups.map((bg) => ({
                      batchNumber: bg.batchNumber || '-',
                      fromBranch: bg.fromBranch.name,
                      toBranch: bg.toBranch.name,
                      status: getStatusBadgeProps(bg.status, transferStatusMap).label,
                      productCount: bg.items.length,
                      createdAt: formatDateShort(bg.createdAt),
                    })),
                    sheetName: 'โอนสินค้า',
                    filename: `stock_transfers_${new Date().toISOString().slice(0, 10)}.xlsx`,
                  });
                  toast.success('ส่งออก Excel สำเร็จ');
                } catch {
                  toast.error('ไม่สามารถส่งออก Excel ได้');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-input rounded-lg hover:bg-muted transition-colors"
            >
              <Download className="size-4" />
              ส่งออก Excel
            </button>
          )
        }
      />

      {/* Tab Bar */}
      <div className="mb-5 border-b border-border/60">
        <nav className="-mb-px flex gap-1">
          {tabs.map((tab) => (
            <button data-ui-control="button"
              key={tab.key}
              onClick={() => goToTab(tab.key)}
              className={clsx(
                'whitespace-nowrap px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
                activeTab === tab.key
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-input',
              )}
            >
              {tab.label}
              {tab.key === 'incoming' && pendingList.length > 0 && (
                <Badge variant="warning" appearance="light" size="xs" shape="circle" className="ml-1.5">
                  {pendingList.length}
                </Badge>
              )}
            </button>
          ))}
        </nav>
      </div>

      {pendingScope && <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-border p-3 text-sm"><span>จากภาพรวม: {inventoryScopeLabels[pendingScope]} · {pendingBranch ? `ปลายทาง ${branches?.find((b: {id:string;name:string})=>b.id===pendingBranch)?.name ?? pendingBranch}` : 'ทุกสาขาที่มีสิทธิ์'}</span><Button variant="outline" onClick={clearOverviewFilter}>ล้างตัวกรองจากภาพรวม</Button></div>}
      {/* ============ TAB: โอนออก ============ */}
      {activeTab === 'outgoing' && (
        <div>
          <div className="mb-4">
            <NativeSelect wrapperClassName="w-full sm:w-56" aria-label="สถานะ"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="PENDING">รอจัดส่ง</option>
              <option value="IN_TRANSIT">ระหว่างโอนสินค้า</option>
              <option value="CONFIRMED">รับแล้ว</option>
              <option value="REJECTED">ปฏิเสธ</option>
              <option value="">ทั้งหมด</option>
            </NativeSelect>
          </div>

          <QueryBoundary
            isLoading={loadingTransfers && transfers.length === 0}
            isError={transfersError}
            error={transfersErrorObj}
            onRetry={transfersRefetch}
            errorTitle="ไม่สามารถโหลดการโอนสินค้าได้"
          >
          {batchGroups.length === 0 ? (
            <div className="rounded-xl border border-border/50 bg-card p-8 shadow-sm text-center text-muted-foreground">
              {statusFilter === 'PENDING' ? 'ไม่มีรายการรอจัดส่ง'
                : statusFilter === 'IN_TRANSIT' ? 'ไม่มีรายการระหว่างโอนสินค้า'
                : 'ไม่พบรายการโอน'}
            </div>
          ) : (
            <div className="space-y-2">
              {batchGroups.map((batch) => {
                const isExpanded = expandedBatches.has(batch.batchKey);
                const batchCfg = getStatusBadgeProps(batch.status, transferStatusMap);
                return (
                  <div key={batch.batchKey} className="rounded-xl border border-border/50 bg-card overflow-hidden shadow-sm hover:shadow-card-hover transition-shadow">
                    {/* Batch Header — role=button (not <button>) so the inner action
                        buttons are valid HTML (no button-in-button nesting). */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleBatch(batch.batchKey)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleBatch(batch.batchKey);
                        }
                      }}
                      className="w-full px-4 py-3 flex items-center gap-4 hover:bg-muted/50 transition-colors text-left cursor-pointer"
                    >
                      <InlineChevronRightIcon className={`w-4 h-4 text-muted-foreground transition-transform shrink-0 ${isExpanded ? 'rotate-90' : ''}`} aria-hidden="true" />
                      <div className="flex-1 min-w-0 flex items-center gap-3 flex-wrap">
                        <span className="font-mono text-sm font-semibold text-primary">
                          {batch.batchNumber || '-'}
                        </span>
                        <Badge variant={batchCfg.variant} appearance={batchCfg.appearance} size="sm">{batchCfg.label}</Badge>
                        <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                          {batch.items.length} รายการ
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground shrink-0">
                        <span>{batch.fromBranch.name} → {batch.toBranch.name}</span>
                        <span>{formatDateShort(batch.createdAt)}</span>
                      </div>
                      <div className="flex gap-2 shrink-0" role="presentation" onClick={(e) => e.stopPropagation()}>
                        {batch.status === 'PENDING' && (
                          <button data-ui-control="button"
                            onClick={() => {
                              setPendingShipBatch(batch.items);
                              setShippingNote('');
                              setShowShipModal(true);
                            }}
                            disabled={dispatchMutation.isPending}
                            className="px-3 py-1 bg-primary text-primary-foreground rounded text-xs font-medium hover:bg-primary/90 disabled:opacity-50"
                          >
                            จัดส่งทั้งใบ
                          </button>
                        )}
                        {batch.status === 'IN_TRANSIT' && (
                          <button data-ui-control="button"
                            onClick={() => openSlipModal(batch.items)}
                            className="px-3 py-1 bg-primary text-primary-foreground rounded text-xs font-medium hover:bg-primary/90"
                          >
                            ใบโอนสินค้า
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Expanded Product List */}
                    {isExpanded && (
                      <div className="border-t border-border">
                        <ScreenTable className="w-full text-sm">
                          <thead>
                            <tr className="bg-muted/40">
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground w-8">#</th>
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground">สินค้า</th>
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground">IMEI / S/N</th>
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground">สี / ความจุ</th>
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground">สถานะ</th>
                              <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground">หมายเหตุ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {batch.items.map((t, idx) => {
                              const itemCfg = getStatusBadgeProps(t.status, transferStatusMap);
                              return (
                                <tr key={t.id} className="hover:bg-muted/50">
                                  <td className="px-4 py-2 text-xs text-muted-foreground">{idx + 1}</td>
                                  <td className="px-4 py-2">
                                    <button
                                      onClick={() => navigate(`/products/${t.product.id}`)}
                                      className="text-left hover:underline"
                                    >
                                      <span className="text-primary font-medium">
                                        {t.product.brand} {t.product.model}
                                      </span>
                                    </button>
                                  </td>
                                  <td className="px-4 py-2 font-mono text-xs text-muted-foreground">
                                    {t.product.imeiSerial || t.product.serialNumber || '-'}
                                  </td>
                                  <td className="px-4 py-2 text-xs text-muted-foreground">
                                    {[colorDisplayName(t.product.color), t.product.storage].filter(Boolean).join(' / ') || '-'}
                                  </td>
                                  <td className="px-4 py-2">
                                    <Badge variant={itemCfg.variant} appearance={itemCfg.appearance} size="sm">{itemCfg.label}</Badge>
                                  </td>
                                  <td className="px-4 py-2 text-xs text-muted-foreground">
                                    {t.trackingNote || t.notes || '-'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </ScreenTable>
                        {/* Batch footer info */}
                        <div className="px-4 py-2 bg-muted text-xs text-muted-foreground flex gap-4 flex-wrap">
                          {batch.dispatchedBy && <span>จัดส่งโดย: {staffDisplayName(batch.dispatchedBy)}</span>}
                          {batch.dispatchedAt && <span>วันจัดส่ง: {formatDateTime(batch.dispatchedAt)}</span>}
                          {batch.confirmedBy && <span>ยืนยันโดย: {staffDisplayName(batch.confirmedBy)}</span>}
                          {batch.confirmedAt && <span>วันยืนยัน: {formatDateTime(batch.confirmedAt)}</span>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </QueryBoundary>
        </div>
      )}

      {/* ============ TAB: รอรับเข้า ============ */}
      {activeTab === 'incoming' && (
        <div>
          <div className="mb-4">
            <NativeSelect wrapperClassName="w-full sm:w-56" aria-label="สาขา"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
            >
              <option value="">เลือกสาขา</option>
              {(branches || []).map((b: { id: string; name: string }) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </NativeSelect>
          </div>

          {!selectedBranch ? (
            <div className="text-center py-10 text-muted-foreground">กรุณาเลือกสาขาเพื่อดูรายการรอรับ</div>
          ) : loadingPending ? (
            <div className="text-center py-4 text-muted-foreground">กำลังโหลด...</div>
          ) : incomingBatchGroups.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground text-sm">ไม่มีสินค้ารอรับเข้าสาขานี้</div>
          ) : (
            <div className="space-y-2">
              {incomingBatchGroups.map((batch) => {
                const isExpanded = expandedIncoming.has(batch.batchKey);
                return (
                  <div key={batch.batchKey} className="rounded-lg border border-warning/20 overflow-hidden">
                    {/* Batch Header — role=button (not <button>) so the inner ตรวจรับ
                        action button is valid HTML (no button-in-button nesting). */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleIncoming(batch.batchKey)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleIncoming(batch.batchKey);
                        }
                      }}
                      className="w-full px-4 py-3 flex items-center gap-4 hover:bg-warning/5 dark:bg-warning/10 transition-colors text-left cursor-pointer"
                    >
                      <InlineChevronRightIcon className={`w-4 h-4 text-muted-foreground transition-transform shrink-0 ${isExpanded ? 'rotate-90' : ''}`} aria-hidden="true" />
                      <div className="flex-1 min-w-0 flex items-center gap-3 flex-wrap">
                        <span className="font-mono text-sm font-semibold text-primary">
                          {batch.batchNumber || '-'}
                        </span>
                        <Badge variant="warning" appearance="light" size="sm">รอตรวจรับ</Badge>
                        <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                          {batch.items.length} รายการ
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground shrink-0">
                        <span>จาก: {batch.fromBranch.name}</span>
                        {batch.dispatchedAt && <span>ส่ง: {formatDateShort(batch.dispatchedAt)}</span>}
                      </div>
                      <div className="shrink-0" role="presentation" onClick={(e) => e.stopPropagation()}>
                        <button data-ui-control="button"
                          onClick={() => openBatchReceiveModal(batch.items)}
                          className="px-3 py-1.5 bg-primary text-primary-foreground rounded text-xs font-medium hover:bg-primary/90"
                        >
                          ตรวจรับทั้งใบ
                        </button>
                      </div>
                    </div>

                    {/* Expanded Product List */}
                    {isExpanded && (
                      <div className="border-t border-warning/10">
                        <ScreenTable className="w-full text-sm">
                          <thead>
                            <tr className="bg-warning/5 dark:bg-warning/10">
                              <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground w-8">#</th>
                              <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">สินค้า</th>
                              <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">IMEI / S/N</th>
                              <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">สี / ความจุ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-warning/10">
                            {batch.items.map((t, idx) => (
                              <tr key={t.id} className="hover:bg-warning/5 dark:bg-warning/10">
                                <td className="px-4 py-2 text-xs text-muted-foreground">{idx + 1}</td>
                                <td className="px-4 py-2">
                                  <span className="font-medium text-foreground">
                                    {t.product.brand} {t.product.model}
                                  </span>
                                </td>
                                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">
                                  {t.product.imeiSerial || t.product.serialNumber || '-'}
                                </td>
                                <td className="px-4 py-2 text-xs text-muted-foreground">
                                  {[colorDisplayName(t.product.color), t.product.storage].filter(Boolean).join(' / ') || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </ScreenTable>
                        {batch.trackingNote && (
                          <div className="px-4 py-2 bg-warning/5 dark:bg-warning/10 text-xs text-primary">
                            หมายเหตุจัดส่ง: {batch.trackingNote}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============ TAB: ประวัติ ============ */}
      {activeTab === 'history' && (
        <div>
          <div className="mb-4">
            <NativeSelect wrapperClassName="w-full sm:w-56" aria-label="สาขา"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
            >
              <option value="">ทุกสาขา</option>
              {(branches || []).map((b: { id: string; name: string }) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </NativeSelect>
          </div>

          {historyList.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground text-sm">ยังไม่มีประวัติการรับ</div>
          ) : (
            <div className="rounded-xl border border-border/60 overflow-hidden shadow-card">
              <ScreenTable className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">สินค้า</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">จาก</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">ผู้รับ</th>
                    <th className="text-center px-4 py-3 font-medium text-muted-foreground">สถานะ</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">วันที่</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {historyList.map((r: { id: string; status: string; createdAt: string; transfer?: { product?: { name: string; imeiSerial?: string }; fromBranch?: { name: string } }; receivedBy?: { name: string; nickname?: string | null } }) => (
                    <tr key={r.id} className="hover:bg-muted/50">
                      <td className="px-4 py-3">
                        <div className="font-medium">{r.transfer?.product?.name || '-'}</div>
                        <div className="text-xs text-muted-foreground font-mono">{r.transfer?.product?.imeiSerial || ''}</div>
                      </td>
                      <td className="px-4 py-3">{r.transfer?.fromBranch?.name || '-'}</td>
                      <td className="px-4 py-3">{staffDisplayName(r.receivedBy) || '-'}</td>
                      <td className="px-4 py-3 text-center">
                        <Badge variant={r.status === 'COMPLETED' ? 'success' : 'destructive'} appearance="light" size="sm">
                          {r.status === 'COMPLETED' ? 'ผ่าน' : 'ไม่ผ่าน'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDateShort(r.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </ScreenTable>
            </div>
          )}
        </div>
      )}

      {/* ============ TRANSFER SLIP MODAL (outgoing) ============ */}
      <Modal isOpen={isSlipModalOpen || !!linkedId} onClose={closeSlip} title="ใบโอนสินค้า" size="lg">
        {linkedId && <QueryBoundary isLoading={linkedSlip.isLoading} isError={linkedSlip.isError}
          error={linkedSlip.error} onRetry={() => void linkedSlip.refetch()} errorTitle="โหลดใบโอนไม่สำเร็จ">{null}</QueryBoundary>}
        {slipBatchItems.length > 0 && (() => {
          const first = slipBatchItems[0];
          return (
            <div className="space-y-5">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-dashed border-input pb-4">
                <div>
                  <h3 className="text-lg font-bold text-foreground">ใบโอนสินค้า</h3>
                  <p className="text-sm text-muted-foreground font-mono mt-0.5">{first.batchNumber || first.id}</p>
                </div>
                <span className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm font-medium">
                  {slipBatchItems.length} รายการ
                </span>
              </div>

              {/* Branch Info */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-warning/5 dark:bg-warning/10 rounded-lg p-3">
                  <div className="text-xs text-warning-strong font-medium mb-1">ต้นทาง</div>
                  <div className="font-semibold text-foreground">{first.fromBranch.name}</div>
                </div>
                <div className="bg-success/5 dark:bg-success/10 rounded-lg p-3">
                  <div className="text-xs text-success font-medium mb-1">ปลายทาง</div>
                  <div className="font-semibold text-foreground">{first.toBranch.name}</div>
                </div>
              </div>

              {/* Product List */}
              <div className="bg-muted rounded-lg p-4">
                <div className="text-xs text-muted-foreground font-medium mb-3">รายการสินค้า ({slipBatchItems.length})</div>
                <div className="space-y-3">
                  {slipBatchItems.map((t, idx) => (
                    <div key={t.id} className="flex items-start gap-3">
                      <span className="text-xs text-muted-foreground mt-1 w-5">{idx + 1}.</span>
                      {t.product.photos?.[0] && (
                        <img src={t.product.photos[0]} alt={t.product.brand ? `${t.product.brand} ${t.product.model}` : 'รูปสินค้า'} className="w-12 h-12 object-cover rounded-lg border" />
                      )}
                      <div className="flex-1">
                        <div className="font-semibold text-foreground text-sm">{t.product.brand} {t.product.model}</div>
                        <div className="text-xs text-muted-foreground space-y-0.5">
                          {t.product.color && <span>สี: {colorDisplayName(t.product.color)} </span>}
                          {t.product.storage && <span>ความจุ: {t.product.storage}</span>}
                          {t.product.imeiSerial && <div className="font-mono">IMEI: {t.product.imeiSerial}</div>}
                          {t.product.serialNumber && <div className="font-mono">S/N: {t.product.serialNumber}</div>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Transfer Info */}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">วันที่สร้างใบโอน:</span>
                  <span className="ml-2 font-medium">{formatDateShort(first.createdAt)}</span>
                </div>
                {first.dispatchedAt && (
                  <div>
                    <span className="text-muted-foreground">วันที่จัดส่ง:</span>
                    <span className="ml-2 font-medium">{formatDateShort(first.dispatchedAt)}</span>
                  </div>
                )}
                {first.dispatchedBy && (
                  <div>
                    <span className="text-muted-foreground">จัดส่งโดย:</span>
                    <span className="ml-2 font-medium">{staffDisplayName(first.dispatchedBy)}</span>
                  </div>
                )}
              </div>

              {/* Notes */}
              {(first.notes || first.trackingNote) && (
                <div className="bg-primary/5 dark:bg-primary/10 rounded-xl p-3">
                  {first.notes && <div className="text-sm text-foreground">หมายเหตุ: {first.notes}</div>}
                  {first.trackingNote && <div className="text-sm text-primary">หมายเหตุจัดส่ง: {first.trackingNote}</div>}
                </div>
              )}

              <div className="border-t border-border pt-4">
                <button data-ui-control="button"
                  onClick={closeSlip}
                  className="w-full py-2.5 bg-muted text-foreground rounded-lg font-medium hover:bg-muted transition-colors"
                >
                  ปิด
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ============ BATCH RECEIVE MODAL ============ */}
      <Modal
        isOpen={isBatchReceiveModalOpen}
        onClose={() => !batchSubmitting && setIsBatchReceiveModalOpen(false)}
        title={`ตรวจรับสินค้า${receivingBatch[0]?.batchNumber ? ` - ${receivingBatch[0].batchNumber}` : ''}`}
        size="lg"
      >
        {receivingBatch.length > 0 && (
          <form onSubmit={handleBatchReceiveSubmit} className="space-y-4">
            {/* Batch info */}
            <div className="bg-muted rounded-lg p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">จาก: <span className="font-medium text-foreground">{receivingBatch[0].fromBranch.name}</span></span>
                <span className="text-muted-foreground">ไป: <span className="font-medium text-foreground">{receivingBatch[0].toBranch.name}</span></span>
              </div>
              <div className="text-xs text-muted-foreground mt-1">{receivingBatch.length} รายการ</div>
            </div>

            {/* Per-item QC */}
            <div className="space-y-3 max-h-[50vh] overflow-y-auto">
              {receivingBatch.map((t, idx) => {
                const s = itemStatuses[t.id];
                if (!s) return null;
                return (
                  <div key={t.id} className={`border rounded-lg p-3 ${s.status === 'REJECT' ? 'border-destructive/20 bg-destructive/5 dark:bg-destructive/10' : 'border-border'}`}>
                    {/* Item header */}
                    <div className="flex items-start gap-3 mb-2">
                      <span className="text-xs text-muted-foreground mt-0.5 w-5 shrink-0">{idx + 1}.</span>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm">{t.product.brand} {t.product.model}</div>
                        <div className="text-xs text-muted-foreground">
                          {t.product.imeiSerial && <span className="font-mono">IMEI: {t.product.imeiSerial} </span>}
                          {t.product.color && <span>สี: {colorDisplayName(t.product.color)} </span>}
                          {t.product.storage && <span>{t.product.storage}</span>}
                        </div>
                      </div>
                      {/* PASS/REJECT toggle */}
                      <div className="flex gap-1 shrink-0">
                        <button data-ui-control="button"
                          type="button"
                          onClick={() => updateItemStatus(t.id, 'status', 'PASS')}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                            s.status === 'PASS' ? 'bg-success text-success-foreground' : 'bg-muted text-muted-foreground hover:bg-success/20'
                          }`}
                        >
                          ผ่าน
                        </button>
                        <button data-ui-control="button"
                          type="button"
                          onClick={() => updateItemStatus(t.id, 'status', 'REJECT')}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                            s.status === 'REJECT' ? 'bg-destructive text-destructive-foreground' : 'bg-muted text-muted-foreground hover:bg-destructive/20'
                          }`}
                        >
                          ไม่ผ่าน
                        </button>
                      </div>
                    </div>

                    {/* IMEI scan if product has IMEI */}
                    {t.product.imeiSerial && (
                      <div className="ml-8 mb-2">
                        <input
                          type="text"
                          value={s.imei}
                          onChange={(e) => updateItemStatus(t.id, 'imei', e.target.value)}
                          placeholder="สแกน IMEI ยืนยัน"
                          className="w-full px-2 py-1 border border-input rounded text-xs font-mono"
                        />
                        {s.imei && s.imei === t.product.imeiSerial && (
                          <span className="text-xs text-success">IMEI ตรงกัน</span>
                        )}
                        {s.imei && s.imei !== t.product.imeiSerial && (
                          <span className="text-xs text-destructive">IMEI ไม่ตรง!</span>
                        )}
                      </div>
                    )}

                    {/* Condition notes */}
                    <div className="ml-8">
                      <input
                        type="text"
                        value={s.conditionNotes}
                        onChange={(e) => updateItemStatus(t.id, 'conditionNotes', e.target.value)}
                        placeholder="หมายเหตุสภาพ"
                        className="w-full px-2 py-1 border border-border rounded text-xs"
                      />
                    </div>

                    {/* Reject reason */}
                    {s.status === 'REJECT' && (
                      <div className="ml-8 mt-1">
                        <input
                          type="text"
                          value={s.rejectReason}
                          onChange={(e) => updateItemStatus(t.id, 'rejectReason', e.target.value)}
                          placeholder="เหตุผลที่ไม่ผ่าน *"
                          className="w-full px-2 py-1 border border-destructive/30 rounded text-xs"
                          required
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Batch notes */}
            <div>
              <label htmlFor={`${uiFieldId}-1`} className={formLabelClass}>หมายเหตุรวม</label>
              <textarea id={`${uiFieldId}-1`}
                value={batchReceiveNotes}
                onChange={(e) => setBatchReceiveNotes(e.target.value)}
                className="w-full px-3 py-2 border border-input rounded-lg text-sm"
                rows={2}
                placeholder="หมายเหตุสำหรับใบโอนนี้"
              />
            </div>

            {/* Summary & Submit */}
            <div className="border-t border-border pt-3">
              <div className="flex items-center justify-between mb-3 text-sm">
                <span className="text-muted-foreground">
                  ผ่าน: <span className="text-success font-medium">{Object.values(itemStatuses).filter((s) => s.status === 'PASS').length}</span>
                  {' / '}
                  ไม่ผ่าน: <span className="text-destructive font-medium">{Object.values(itemStatuses).filter((s) => s.status === 'REJECT').length}</span>
                </span>
              </div>
              <button data-ui-control="button"
                type="submit"
                disabled={batchSubmitting}
                className="w-full py-2.5 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50"
              >
                {batchSubmitting ? 'กำลังบันทึก...' : `ยืนยันตรวจรับ ${receivingBatch.length} รายการ`}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ============ SHIP (DISPATCH) MODAL ============ */}
      <Modal
        isOpen={showShipModal}
        onClose={() => !dispatchMutation.isPending && setShowShipModal(false)}
        title="จัดส่งทั้งใบ"
        size="sm"
      >
        <div className="space-y-4">
          <div>
            <label htmlFor={`${uiFieldId}-2`} className={formLabelClass}>หมายเหตุการจัดส่ง (ถ้ามี)</label>
            <textarea id={`${uiFieldId}-2`}
              value={shippingNote}
              onChange={(e) => setShippingNote(e.target.value)}
              className="w-full px-3 py-2 border border-input rounded-lg text-sm"
              rows={3}
              placeholder="เช่น เลขพัสดุ, ชื่อขนส่ง..."
            />
          </div>
          <div className="flex gap-2 justify-end">
            <button data-ui-control="button"
              type="button"
              onClick={() => setShowShipModal(false)}
              disabled={dispatchMutation.isPending}
              className="px-4 py-2 text-sm border border-input rounded-lg hover:bg-muted disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button data-ui-control="button"
              type="button"
              onClick={() => {
                pendingShipBatch.forEach((item) => {
                  dispatchMutation.mutate({ transferId: item.id, trackingNote: shippingNote || undefined });
                });
                setShowShipModal(false);
              }}
              disabled={dispatchMutation.isPending}
              className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50"
            >
              {dispatchMutation.isPending ? 'กำลังส่ง...' : 'ยืนยันจัดส่ง'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
