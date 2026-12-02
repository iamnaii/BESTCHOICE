import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
import { getReportDateRange, toBangkokDateString } from '@/lib/date';
import { useId as useUiFieldId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import api, { getErrorMessage } from '@/lib/api';
import QueryBoundary from '@/components/QueryBoundary';
import { useDebounce } from '@/hooks/useDebounce';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import { Card, CardHeader, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Banknote, Clock, AlertTriangle, CheckCircle2, Ban, Pencil, MoreVertical, Receipt, Percent, Wallet } from '@/lib/icons';
import AnimatedCounter from '@/components/ui/animated-counter';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { formatDateShortThai, formatDateShort } from '@/utils/formatters';
import { staffDisplayName } from '@installment/shared';
import ThaiDateInput from '@/components/ui/ThaiDateInput';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { getStatusBadgeProps, financeReceivableStatusMap, interCompanyStatusMap } from '@/lib/status-badges';
import FinanceReceivableDetailDrawer from './FinanceReceivablePage/FinanceReceivableDetailDrawer';

interface FinanceReceivable {
  id: string; financeCompany: string; financeRefNumber: string | null;
  expectedAmount: string; commissionRate: string | null; commissionAmount: string | null;
  netExpectedAmount: string; receivedAmount: string | null; receivedDate: string | null;
  bankRef: string | null; expectedDate: string; status: string; note: string | null;
  createdAt: string;
  externalFinanceCompanyId: string | null;
  lastContactedAt: string | null;
  lastPromisedDate: string | null;
  contactAttemptCount: number;
  sale: {
    id: string; saleNumber: string; sellingPrice: string; netAmount: string;
    financeAmount: string | null; downPaymentAmount: string | null; createdAt: string;
    customer: { id: string; name: string; phone: string | null };
    product: { id: string; name: string; brand: string | null };
    salesperson: { id: string; name: string; nickname?: string | null };
  };
  branch: { id: string; name: string };
  recordedBy: { id: string; name: string } | null;
}

interface Summary {
  totalPending: number; totalReceived: number; totalOverdue: number; totalDisputed: number;
  pendingAmount: string; receivedAmount: string; overdueAmount: string; disputedAmount: string;
}

const inputClass = 'w-full px-3 py-2 border border-input rounded-lg focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-[3px] focus-visible:ring-offset-background outline-hidden';

interface InterCompanyTransaction {
  id: string;
  principal: string;
  commission: string;
  totalAmount: string;
  status: string;
  createdAt: string;
  sale: {
    id: string;
    saleNumber: string;
    customer: { id: string; name: string };
  };
  branch: { id: string; name: string };
}

interface InterCompanyProfitSummary {
  transactionCount: number;
  shop: { totalRevenue: number; totalCost: number; totalCommission: number; totalProfit: number };
  finance: { totalInterest: number; totalCommissionPaid: number; totalProfit: number };
  combined: { totalVat: number; totalProfit: number };
}


function fmt(n: string | number | null | undefined): string {
  if (n == null) return '-';
  return Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function BestchoiceFinanceTab() {
  const uiFieldId = useUiFieldId();
  const [icPage, setIcPage] = useState(1);
  const [icStatus, setIcStatus] = useState('');

  const { data: profitSummary } = useQuery<InterCompanyProfitSummary>({
    queryKey: ['inter-company-profit-summary'],
    queryFn: async () => (await api.get('/inter-company/profit-summary')).data,
  });

  const { data: icData, isLoading: icLoading, isError: icError, error: icErrorObj, refetch: icRefetch } = useQuery<{ data: InterCompanyTransaction[]; total: number }>({
    queryKey: ['inter-company', icPage, icStatus],
    queryFn: async () => {
      const p = new URLSearchParams({ limit: '20', page: String(icPage) });
      if (icStatus) p.set('status', icStatus);
      return (await api.get(`/inter-company?${p}`)).data;
    },
  });

  const icSummaryCards = [
    { label: 'รายการทั้งหมด', value: profitSummary?.transactionCount || 0, isCount: true, icon: Receipt, color: 'text-primary', iconBg: 'bg-primary/20', stripe: 'bg-primary' },
    { label: 'ยอดเงินต้นรวม', value: profitSummary?.shop?.totalRevenue || 0, isCount: false, icon: Banknote, color: 'text-info', iconBg: 'bg-info/10', stripe: 'bg-info' },
    { label: 'ค่าคอมมิชชันรวม', value: profitSummary?.finance?.totalCommissionPaid || 0, isCount: false, icon: Percent, color: 'text-warning-strong', iconBg: 'bg-warning/10', stripe: 'bg-warning' },
    { label: 'ยอดจ่ายรวม', value: profitSummary?.shop?.totalCost || 0, isCount: false, icon: Wallet, color: 'text-success', iconBg: 'bg-success/20', stripe: 'bg-success' },
  ];

  const icColumns = [
    {
      key: 'customer', label: 'ลูกค้า/สินค้า',
      render: (r: InterCompanyTransaction) => (
        <div className="min-w-0">
          <div className="font-medium truncate">{r.sale.customer.name}</div>
          <div className="text-xs text-muted-foreground">{r.sale.saleNumber}</div>
        </div>
      ),
    },
    { key: 'branch', label: 'สาขา', render: (r: InterCompanyTransaction) => r.branch.name },
    {
      key: 'principal', label: 'เงินต้น',
      render: (r: InterCompanyTransaction) => <div className="text-right font-medium">{fmt(r.principal)} ฿</div>,
    },
    {
      key: 'commission', label: 'ค่าคอม',
      render: (r: InterCompanyTransaction) => <div className="text-right font-medium">{fmt(r.commission)} ฿</div>,
    },
    {
      key: 'totalAmount', label: 'ยอดจ่ายหน้าร้าน',
      render: (r: InterCompanyTransaction) => <div className="text-right font-semibold text-primary">{fmt(r.totalAmount)} ฿</div>,
    },
    {
      key: 'status', label: 'สถานะ',
      render: (r: InterCompanyTransaction) => {
        const cfg = getStatusBadgeProps(r.status, interCompanyStatusMap);
        return <Badge className="admin-status-badge" variant={cfg.variant} appearance={cfg.appearance} size="sm">{cfg.label}</Badge>;
      },
    },
    {
      key: 'createdAt', label: 'วันที่',
      render: (r: InterCompanyTransaction) => formatDateShort(r.createdAt),
    },
  ];

  const icTotalPages = Math.ceil((icData?.total || 0) / 20);

  return (
    <div>
      {/* Summary Cards */}
      <div className="finance-card-grid grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {icSummaryCards.map((card) => (
          <Card key={card.label} className="h-full overflow-hidden hover:shadow-card-hover transition-all">
            <div className="flex h-full">
              <div className={`w-1 shrink-0 ${card.stripe}`} />
              <CardContent className="p-4 flex flex-col justify-between flex-1">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-medium text-muted-foreground">{card.label}</span>
                  <div className={`size-8 rounded-lg flex items-center justify-center shrink-0 ${card.iconBg}`}>
                    <card.icon className={`size-4 ${card.color}`} />
                  </div>
                </div>
                <div>
                  {card.isCount ? (
                    <AnimatedCounter value={card.value} className={`text-2xl font-bold ${card.color}`} />
                  ) : (
                    <div className={`text-2xl font-bold ${card.color}`}>{fmt(card.value)}</div>
                  )}
                  {!card.isCount && <div className="text-2xs text-muted-foreground mt-1">บาท</div>}
                </div>
              </CardContent>
            </div>
          </Card>
        ))}
      </div>

      {/* Status Filter */}
      <div className="flex flex-wrap gap-4 mb-5 bg-card rounded-xl border border-border p-4">
        <div>
          <label htmlFor={`${uiFieldId}-1`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">สถานะ</label>
          <NativeSelect wrapperClassName="max-w-full w-auto sm:min-w-[160px]" id={`${uiFieldId}-1`} value={icStatus} onChange={(e) => { setIcStatus(e.target.value); setIcPage(1); }} className={inputClass}>
            <option value="">ทั้งหมด</option>
            <option value="PENDING">รอดำเนินการ</option>
            <option value="CONFIRMED">ยืนยันแล้ว</option>
            <option value="RECONCILED">กระทบยอดแล้ว</option>
          </NativeSelect>
        </div>
      </div>

      <QueryBoundary
        isLoading={icLoading && !icData}
        isError={icError}
        error={icErrorObj}
        onRetry={icRefetch}
        errorTitle="ไม่สามารถโหลดรายการ Inter-Company ได้"
      >
        <DataTable columns={icColumns} data={icData?.data || []} isLoading={icLoading} emptyMessage="ไม่พบรายการ BESTCHOICE ไฟแนนซ์" />
      </QueryBoundary>

      {/* Pagination */}
      {icTotalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <span className="text-sm text-muted-foreground">หน้า {icPage} / {icTotalPages} (ทั้งหมด {icData?.total} รายการ)</span>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={icPage <= 1} onClick={() => setIcPage(icPage - 1)}>ก่อนหน้า</Button>
            <Button variant="outline" size="sm" disabled={icPage >= icTotalPages} onClick={() => setIcPage(icPage + 1)}>ถัดไป</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function FinanceReceivablePage() {
  const uiFieldId = useUiFieldId();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get('status') || '';
  const companyFilter = searchParams.get('company') || '';
  const branchFilter = searchParams.get('branch') || '';
  const startDate = searchParams.get('startDate') || '';
  const endDate = searchParams.get('endDate') || '';
  const page = parseInt(searchParams.get('page') || '1');
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const debouncedSearch = useDebounce(search, 300);

  const [selectedRecord, setSelectedRecord] = useState<FinanceReceivable | null>(null);
  const [selectedReceivable, setSelectedReceivable] = useState<FinanceReceivable | null>(null);
  const [brokenPromiseOnly, setBrokenPromiseOnly] = useState(false);
  const menuTriggers = useRef(new Map<string, HTMLButtonElement>());
  const restoreMenuFocus = (event: Event) => {
    event.preventDefault();
    // Table cells can remount as the dialog state changes; use the current row trigger.
    if (selectedRecord) menuTriggers.current.get(selectedRecord.id)?.focus();
  };
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDisputeModalOpen, setIsDisputeModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [receiveForm, setReceiveForm] = useState({ receivedAmount: '', receivedDate: toBangkokDateString(), bankRef: '', note: '' });
  const [editForm, setEditForm] = useState({ financeRefNumber: '', commissionRate: '', expectedDate: '', note: '' });
  const [disputeReason, setDisputeReason] = useState('');

  const setFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams);
    if (value) params.set(key, value); else params.delete(key);
    if (key !== 'page') params.delete('page');
    setSearchParams(params, { replace: true });
  };

  const setDateRange = (range: { startDate: string; endDate: string }) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(range)) {
      if (value) params.set(key, value); else params.delete(key);
    }
    params.delete('page');
    setSearchParams(params, { replace: true });
  };

  const quickPresets = [
    { label: 'เดือนนี้', fn: () => setDateRange(getReportDateRange('this_month')) },
    { label: '3 เดือน', fn: () => setDateRange(getReportDateRange('last_three_months')) },
    { label: 'ทั้งหมด', fn: () => setDateRange({ startDate: '', endDate: '' }) },
  ];

  const invalidateAll = () => { queryClient.invalidateQueries({ queryKey: ['finance-receivable'] }); queryClient.invalidateQueries({ queryKey: ['finance-receivable-summary'] }); };

  const { data: branches = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ['branches'], queryFn: async () => (await api.get('/branches')).data });
  const { data: companies = [] } = useQuery<string[]>({ queryKey: ['finance-companies'], queryFn: async () => (await api.get('/finance-receivable/companies')).data });

  const { data: summary, isLoading: summaryLoading, isError: summaryError, error: summaryErrorDetail, refetch: refetchSummary } = useQuery<Summary>({
    queryKey: ['finance-receivable-summary', branchFilter],
    queryFn: async () => { const p = new URLSearchParams(); if (branchFilter) p.set('branchId', branchFilter); return (await api.get(`/finance-receivable/summary?${p}`)).data; },
  });

  const { data: receivables, isLoading, isError, error, refetch } = useQuery<{ data: FinanceReceivable[]; total: number }>({
    queryKey: ['finance-receivable', statusFilter, companyFilter, branchFilter, startDate, endDate, debouncedSearch, page, brokenPromiseOnly],
    queryFn: async () => {
      const p = new URLSearchParams({ limit: '20', page: String(page) });
      if (statusFilter) p.set('status', statusFilter);
      if (companyFilter) p.set('financeCompany', companyFilter);
      if (branchFilter) p.set('branchId', branchFilter);
      if (startDate) p.set('startDate', startDate);
      if (endDate) p.set('endDate', endDate);
      if (debouncedSearch) p.set('search', debouncedSearch);
      if (brokenPromiseOnly) p.set('brokenPromiseOnly', 'true');
      return (await api.get(`/finance-receivable?${p}`)).data;
    },
  });

  const recordReceiveMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: typeof receiveForm }) =>
      api.post(`/finance-receivable/${id}/receive`, { receivedAmount: parseFloat(data.receivedAmount), receivedDate: data.receivedDate, bankRef: data.bankRef || undefined, note: data.note || undefined }),
    onSuccess: () => { invalidateAll(); toast.success('บันทึกรับเงินจากไฟแนนซ์สำเร็จ'); setIsReceiveModalOpen(false); },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => api.patch(`/finance-receivable/${id}`, data),
    onSuccess: () => { invalidateAll(); toast.success('อัปเดตข้อมูลสำเร็จ'); setIsEditModalOpen(false); },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const disputeMutation = useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) => api.patch(`/finance-receivable/${id}`, { status: 'DISPUTED', note }),
    onSuccess: () => { invalidateAll(); toast.success('แจ้งปัญหาสำเร็จ'); setIsDisputeModalOpen(false); setDisputeReason(''); },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const openReceiveModal = (r: FinanceReceivable) => { setSelectedRecord(r); setReceiveForm({ receivedAmount: r.netExpectedAmount, receivedDate: toBangkokDateString(), bankRef: '', note: '' }); setIsReceiveModalOpen(true); };
  const openEditModal = (r: FinanceReceivable) => { setSelectedRecord(r); setEditForm({ financeRefNumber: r.financeRefNumber || '', commissionRate: r.commissionRate ? (Number(r.commissionRate) * 100).toString() : '', expectedDate: r.expectedDate.slice(0, 10), note: r.note || '' }); setIsEditModalOpen(true); };
  const openDisputeModal = (r: FinanceReceivable) => { setSelectedRecord(r); setDisputeReason(''); setIsDisputeModalOpen(true); };
  const openDetailModal = (r: FinanceReceivable) => { setSelectedRecord(r); setIsDetailModalOpen(true); };

  const totalAll = (Number(summary?.pendingAmount || 0) + Number(summary?.receivedAmount || 0) + Number(summary?.overdueAmount || 0));
  const receivedPct = totalAll > 0 ? (Number(summary?.receivedAmount || 0) / totalAll * 100) : 0;

  const summaryCards = [
    { label: 'รอรับเงิน', count: summary?.totalPending || 0, amount: summary?.pendingAmount, icon: Clock, color: 'text-warning-strong', iconBg: 'bg-warning/20', stripe: 'bg-warning' },
    { label: 'ได้รับแล้ว', count: summary?.totalReceived || 0, amount: summary?.receivedAmount, icon: CheckCircle2, color: 'text-success', iconBg: 'bg-success/20', stripe: 'bg-success' },
    { label: 'เกินกำหนด', count: summary?.totalOverdue || 0, amount: summary?.overdueAmount, icon: AlertTriangle, color: 'text-destructive', iconBg: 'bg-destructive/20', stripe: 'bg-destructive' },
    { label: 'มีปัญหา', count: summary?.totalDisputed || 0, amount: summary?.disputedAmount, icon: Ban, color: 'text-destructive', iconBg: 'bg-destructive/20', stripe: 'bg-destructive/60' },
  ];

  const totalPages = Math.ceil((receivables?.total || 0) / 20);

  const columns = [
    {
      key: 'sale', label: 'รายการขาย',
      render: (r: FinanceReceivable) => (
        <button onClick={() => setSelectedReceivable(r)} className="text-left min-w-0 hover:text-primary transition-colors">
          <div className="font-medium truncate">{r.sale.customer.name}</div>
          <div className="text-xs text-muted-foreground">{r.sale.saleNumber} &middot; {r.sale.product.name}</div>
        </button>
      ),
    },
    {
      key: 'financeCompany', label: 'ไฟแนนซ์',
      render: (r: FinanceReceivable) => (<div><div className="font-medium">{r.financeCompany}</div>{r.financeRefNumber && <div className="text-xs text-muted-foreground">อ้างอิง: {r.financeRefNumber}</div>}</div>),
    },
    {
      key: 'lastContactedAt',
      label: 'ติดต่อล่าสุด',
      render: (r: FinanceReceivable) =>
        r.lastContactedAt ? formatDateShortThai(r.lastContactedAt) : '—',
    },
    {
      key: 'lastPromisedDate',
      label: 'นัดล่าสุด',
      render: (r: FinanceReceivable) => {
        if (!r.lastPromisedDate) return '—';
        const overdue = new Date(r.lastPromisedDate) < new Date() && r.status !== 'RECEIVED';
        return (
          <span className={overdue ? 'text-red-600 font-medium' : ''}>
            {formatDateShortThai(r.lastPromisedDate)}
          </span>
        );
      },
    },
    { key: 'branch', label: 'สาขา', render: (r: FinanceReceivable) => r.branch.name },
    {
      key: 'netExpectedAmount', label: 'ยอดสุทธิ',
      render: (r: FinanceReceivable) => (<div className="text-right"><div className="font-medium">{fmt(r.netExpectedAmount)}</div>{r.commissionRate && <div className="text-xs text-muted-foreground">หัก {(Number(r.commissionRate) * 100).toFixed(1)}%</div>}</div>),
    },
    {
      key: 'receivedAmount', label: 'ได้รับ',
      render: (r: FinanceReceivable) => <div className="text-right font-medium">{r.receivedAmount ? <span className="text-success">{fmt(r.receivedAmount)}</span> : '-'}</div>,
    },
    {
      key: 'expectedDate', label: 'กำหนดรับ',
      render: (r: FinanceReceivable) => {
        const d = new Date(r.expectedDate);
        const isOverdue = d < new Date() && r.status !== 'RECEIVED';
        return <span className={isOverdue ? 'text-destructive font-medium' : ''}>{formatDateShortThai(d)}</span>;
      },
    },
    {
      key: 'status', label: 'สถานะ',
      render: (r: FinanceReceivable) => {
        const cfg = getStatusBadgeProps(r.status, financeReceivableStatusMap);
        return (
          <div>
            <Badge className="admin-status-badge" variant={cfg.variant} appearance={cfg.appearance} size="sm">{cfg.label}</Badge>
            {r.note && r.status === 'DISPUTED' && <div className="text-xs text-destructive mt-0.5 truncate max-w-[100px]">{r.note}</div>}
          </div>
        );
      },
    },
    {
      key: 'actions', label: 'จัดการ', align: 'right' as const, cardFullWidth: true,
      render: (r: FinanceReceivable) => {
        if (r.status === 'RECEIVED') return null;
        return (
          <div className="ml-auto flex w-max items-center gap-2">
            <Button type="button" onClick={() => openReceiveModal(r)} className="w-28 shrink-0 px-3">บันทึกรับเงิน</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button ref={(node) => {
                  if (node) menuTriggers.current.set(r.id, node);
                  else menuTriggers.current.delete(r.id);
                }} type="button" variant="ghost" size="icon" title="เพิ่มเติม" aria-label={`เมนู ${r.sale.saleNumber}`}>
                  <MoreVertical className="size-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuItem className="min-h-11" onSelect={() => openEditModal(r)}>
                  <Pencil className="size-4" aria-hidden="true" /> แก้ไข
                </DropdownMenuItem>
                {r.status !== 'DISPUTED' && (
                  <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => openDisputeModal(r)}>
                    <AlertTriangle className="size-4" aria-hidden="true" /> แจ้งปัญหา
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader title="เงินรับจากไฟแนนซ์" subtitle={isError ? 'โหลดรายการไม่สำเร็จ' : isLoading ? 'กำลังโหลดรายการ' : `ทั้งหมด ${receivables?.total ?? 0} รายการ`} />

      <Tabs defaultValue="external" className="mb-6">
        <TabsList variant="line" size="lg" className="mb-6">
          <TabsTrigger value="external">ไฟแนนซ์ภายนอก</TabsTrigger>
          <TabsTrigger value="bestchoice">BESTCHOICE ไฟแนนซ์</TabsTrigger>
        </TabsList>

        <TabsContent value="external">

      {/* Summary Cards — color stripe */}
      <QueryBoundary isLoading={summaryLoading} isError={summaryError} error={summaryErrorDetail} onRetry={refetchSummary} errorTitle="ไม่สามารถโหลดสรุปเงินรับได้">
      <div className="finance-card-grid grid grid-cols-2 lg:grid-cols-4 gap-5 mb-6">
        {summaryCards.map((card) => (
          <Card key={card.label} className="rounded-xl border border-border/50 bg-card shadow-sm h-full overflow-hidden hover:shadow-card-hover transition-all">
            <div className="flex h-full">
              <div className={`w-1 shrink-0 ${card.stripe}`} />
              <CardContent className="p-4 flex flex-col justify-between flex-1">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-medium text-muted-foreground">{card.label}</span>
                  <div className={`size-8 rounded-lg flex items-center justify-center shrink-0 ${card.iconBg}`}>
                    <card.icon className={`size-4 ${card.color}`} />
                  </div>
                </div>
                <div>
                  <AnimatedCounter value={card.count} className={`text-2xl font-bold ${card.color}`} />
                  <div className="text-2xs text-muted-foreground mt-1">{fmt(card.amount)} บาท</div>
                </div>
              </CardContent>
            </div>
          </Card>
        ))}
      </div>

      {/* Progress bar — enhanced */}
      <div className="mb-6 p-4 bg-card rounded-xl border border-border">
        <div className="flex justify-between text-xs text-muted-foreground mb-2">
          <span className="font-medium">ยอดรับแล้ว <span className="text-success">{receivedPct.toFixed(0)}%</span></span>
          <span>{fmt(summary?.receivedAmount)} / {fmt(totalAll)} บาท</span>
        </div>
        <div className="h-3 bg-muted rounded-full overflow-hidden">
          <div className="h-full bg-success rounded-full transition-all duration-700" style={{ width: `${Math.min(receivedPct, 100)}%` }} />
        </div>
      </div>

      {/* Filters — grouped in card */}
      </QueryBoundary>
      <div className="flex flex-wrap gap-4 mb-5 bg-card rounded-xl border border-border p-4">
        <div>
          <label htmlFor={`${uiFieldId}-1`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">สถานะ</label>
          <NativeSelect wrapperClassName="max-w-full w-auto sm:min-w-[130px]" id={`${uiFieldId}-1`} value={statusFilter} onChange={(e) => setFilter('status', e.target.value)} className={inputClass}>
            <option value="">ทั้งหมด</option>
            {Object.entries(financeReceivableStatusMap).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </NativeSelect>
        </div>
        <div>
          <label htmlFor={`${uiFieldId}-2`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ไฟแนนซ์</label>
          <NativeSelect wrapperClassName="max-w-full w-auto sm:min-w-[130px]" id={`${uiFieldId}-2`} value={companyFilter} onChange={(e) => setFilter('company', e.target.value)} className={inputClass}>
            <option value="">ทั้งหมด</option>
            {companies.map((c) => <option key={c} value={c}>{c}</option>)}
          </NativeSelect>
        </div>
        <div>
          <label htmlFor={`${uiFieldId}-3`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">สาขา</label>
          <NativeSelect wrapperClassName="max-w-full w-auto sm:min-w-[130px]" id={`${uiFieldId}-3`} value={branchFilter} onChange={(e) => setFilter('branch', e.target.value)} className={inputClass}>
            <option value="">ทุกสาขา</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </NativeSelect>
        </div>
        <div>
          <label htmlFor={`${uiFieldId}-4`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ตั้งแต่</label>
          <ThaiDateInput id={`${uiFieldId}-4`} value={startDate} onChange={(e) => setFilter('startDate', e.target.value)} className={`${inputClass} w-auto`} />
        </div>
        <div>
          <label htmlFor={`${uiFieldId}-5`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ถึง</label>
          <ThaiDateInput id={`${uiFieldId}-5`} value={endDate} onChange={(e) => setFilter('endDate', e.target.value)} className={`${inputClass} w-auto`} />
        </div>
        <div className="flex items-end gap-1">
          {quickPresets.map((p) => <button data-ui-control="button" key={p.label} onClick={p.fn} className="px-3 py-2 text-xs border border-input rounded-lg hover:bg-muted">{p.label}</button>)}
        </div>
        <div className="flex-1 min-w-[180px]">
          <label htmlFor={`${uiFieldId}-6`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ค้นหา</label>
          <input id={`${uiFieldId}-6`} type="text" placeholder="เลขที่ขาย, ชื่อลูกค้า, Ref..." value={search} onChange={(e) => setSearch(e.target.value)} className={inputClass} />
        </div>
      </div>

      <div className="flex items-center gap-2 mb-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={brokenPromiseOnly}
            onChange={(e) => setBrokenPromiseOnly(e.target.checked)}
          />
          มีนัดเลยกำหนด
        </label>
      </div>

      <QueryBoundary isLoading={isLoading} isError={isError} error={error} onRetry={refetch} errorTitle="ไม่สามารถโหลดรายการเงินรับได้">
        <DataTable columns={columns} data={receivables?.data || []} isLoading={isLoading} emptyMessage="ไม่พบรายการเงินรับจากไฟแนนซ์" />
      </QueryBoundary>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <span className="text-sm text-muted-foreground">หน้า {page} / {totalPages} (ทั้งหมด {receivables?.total} รายการ)</span>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setFilter('page', String(page - 1))}>ก่อนหน้า</Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setFilter('page', String(page + 1))}>ถัดไป</Button>
          </div>
        </div>
      )}

        </TabsContent>

        <TabsContent value="bestchoice">
          <BestchoiceFinanceTab />
        </TabsContent>
      </Tabs>

      {/* Detail Modal */}
      <Modal isOpen={isDetailModalOpen} onClose={() => setIsDetailModalOpen(false)} title="รายละเอียดเงินรับจากไฟแนนซ์">
        {selectedRecord && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs text-muted-foreground">ลูกค้า</div>
                <div className="font-medium">{selectedRecord.sale.customer.name}</div>
                <div className="text-sm text-muted-foreground">{selectedRecord.sale.customer.phone}</div>
              </div>
              <div className="space-y-2">
                <div className="text-xs text-muted-foreground">สินค้า</div>
                <div className="font-medium">{selectedRecord.sale.product.name}</div>
                <div className="text-sm text-muted-foreground">พนักงาน: {staffDisplayName(selectedRecord.sale.salesperson)}</div>
              </div>
            </div>
            <div className="border-t pt-3 space-y-2">
              <div className="flex justify-between"><span className="text-muted-foreground">เลขที่ขาย</span><span className="font-medium">{selectedRecord.sale.saleNumber}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">ไฟแนนซ์</span><span className="font-medium">{selectedRecord.financeCompany}</span></div>
              {selectedRecord.financeRefNumber && <div className="flex justify-between"><span className="text-muted-foreground">อ้างอิง</span><span>{selectedRecord.financeRefNumber}</span></div>}
              <div className="flex justify-between"><span className="text-muted-foreground">ยอดเต็ม</span><span>{fmt(selectedRecord.expectedAmount)}</span></div>
              {Number(selectedRecord.commissionAmount) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">{selectedRecord.commissionRate ? `ค่าธรรมเนียมหัก (${(Number(selectedRecord.commissionRate)*100).toFixed(1)}%)` : 'ค่าธรรมเนียมหัก'}</span><span className="text-destructive">-{fmt(selectedRecord.commissionAmount)}</span></div>}
              <div className="flex justify-between font-semibold"><span>ยอดสุทธิ</span><span>{fmt(selectedRecord.netExpectedAmount)}</span></div>
              {selectedRecord.receivedAmount && <div className="flex justify-between text-success"><span>ได้รับแล้ว</span><span>{fmt(selectedRecord.receivedAmount)}</span></div>}
            </div>
            <div className="border-t pt-3 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">วันที่สร้าง</span><span>{formatDateShort(selectedRecord.createdAt)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">กำหนดรับเงิน</span><span>{formatDateShort(selectedRecord.expectedDate)}</span></div>
              {selectedRecord.receivedDate && <div className="flex justify-between"><span className="text-muted-foreground">วันที่ได้รับ</span><span>{formatDateShort(selectedRecord.receivedDate)}</span></div>}
              {selectedRecord.bankRef && <div className="flex justify-between"><span className="text-muted-foreground">Ref ธนาคาร</span><span>{selectedRecord.bankRef}</span></div>}
              {selectedRecord.note && <div><span className="text-muted-foreground">หมายเหตุ:</span> {selectedRecord.note}</div>}
            </div>
          </div>
        )}
      </Modal>

      {/* Record Receive Modal */}
      <Modal isOpen={isReceiveModalOpen} onClose={() => setIsReceiveModalOpen(false)} title="บันทึกรับเงินจากไฟแนนซ์">
        {selectedRecord && (
          <form onSubmit={(e) => { e.preventDefault(); recordReceiveMutation.mutate({ id: selectedRecord.id, data: receiveForm }); }} className="space-y-4">
            <div className="p-3 bg-muted rounded-lg text-sm space-y-1">
              <div>ลูกค้า: <span className="font-medium">{selectedRecord.sale.customer.name}</span></div>
              <div>ไฟแนนซ์: <span className="font-medium">{selectedRecord.financeCompany}</span></div>
              <div>ยอดสุทธิ: <span className="font-medium text-primary">{fmt(selectedRecord.netExpectedAmount)} บาท</span></div>
            </div>
            <div><label htmlFor={`${uiFieldId}-7`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">จำนวนเงินที่ได้รับ *</label><NumberInput unstyled id={`${uiFieldId}-7`} step="0.01" min="0.01" value={receiveForm.receivedAmount} onChange={(e) => setReceiveForm({ ...receiveForm, receivedAmount: e.target.value })} required className={inputClass} /></div>
            <div><label htmlFor={`${uiFieldId}-8`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">วันที่ได้รับ *</label><ThaiDateInput id={`${uiFieldId}-8`} value={receiveForm.receivedDate} onChange={(e) => setReceiveForm({ ...receiveForm, receivedDate: e.target.value })} required className={inputClass} /></div>
            <div><label htmlFor={`${uiFieldId}-9`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">เลขอ้างอิงธนาคาร</label><input id={`${uiFieldId}-9`} type="text" value={receiveForm.bankRef} onChange={(e) => setReceiveForm({ ...receiveForm, bankRef: e.target.value })} placeholder="เลขอ้างอิงการโอน" className={inputClass} /></div>
            <div><label htmlFor={`${uiFieldId}-10`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">หมายเหตุ</label><textarea id={`${uiFieldId}-10`} value={receiveForm.note} onChange={(e) => setReceiveForm({ ...receiveForm, note: e.target.value })} rows={2} className={inputClass} /></div>
            <div className="flex justify-end gap-3 pt-2">
              <button data-ui-control="button" type="button" onClick={() => setIsReceiveModalOpen(false)} className="px-4 py-2 text-sm text-muted-foreground">ยกเลิก</button>
              <button data-ui-control="button" type="submit" disabled={recordReceiveMutation.isPending} className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50">{recordReceiveMutation.isPending ? 'กำลังบันทึก...' : 'บันทึกรับเงิน'}</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} title="แก้ไขข้อมูล" onCloseAutoFocus={restoreMenuFocus}>
        {selectedRecord && (
          <form onSubmit={(e) => { e.preventDefault(); const d: Record<string, unknown> = {}; if (editForm.financeRefNumber) d.financeRefNumber = editForm.financeRefNumber; if (editForm.commissionRate) d.commissionRate = parseFloat(editForm.commissionRate) / 100; if (editForm.expectedDate) d.expectedDate = editForm.expectedDate; if (editForm.note) d.note = editForm.note; updateMutation.mutate({ id: selectedRecord.id, data: d }); }} className="space-y-4">
            <div><label htmlFor={`${uiFieldId}-11`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">เลข Ref ไฟแนนซ์</label><input id={`${uiFieldId}-11`} type="text" value={editForm.financeRefNumber} onChange={(e) => setEditForm({ ...editForm, financeRefNumber: e.target.value })} className={inputClass} /></div>
            <div><label htmlFor={`${uiFieldId}-12`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ค่าคอมมิชชั่น (%)</label><NumberInput unstyled id={`${uiFieldId}-12`} step="0.1" min="0" max="100" value={editForm.commissionRate} onChange={(e) => setEditForm({ ...editForm, commissionRate: e.target.value })} className={inputClass} /></div>
            <div><label htmlFor={`${uiFieldId}-13`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">กำหนดรับเงิน</label><ThaiDateInput id={`${uiFieldId}-13`} value={editForm.expectedDate} onChange={(e) => setEditForm({ ...editForm, expectedDate: e.target.value })} className={inputClass} /></div>
            <div><label htmlFor={`${uiFieldId}-14`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">หมายเหตุ</label><textarea id={`${uiFieldId}-14`} value={editForm.note} onChange={(e) => setEditForm({ ...editForm, note: e.target.value })} rows={2} className={inputClass} /></div>
            <div className="flex justify-end gap-3 pt-2">
              <button data-ui-control="button" type="button" onClick={() => setIsEditModalOpen(false)} className="px-4 py-2 text-sm text-muted-foreground">ยกเลิก</button>
              <button data-ui-control="button" type="submit" disabled={updateMutation.isPending} className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50">{updateMutation.isPending ? 'กำลังบันทึก...' : 'บันทึก'}</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Dispute Modal */}
      <Modal isOpen={isDisputeModalOpen} onClose={() => setIsDisputeModalOpen(false)} title="แจ้งปัญหา" onCloseAutoFocus={restoreMenuFocus}>
        {selectedRecord && (
          <div className="space-y-4">
            <div className="p-3 bg-muted rounded-lg text-sm">ไฟแนนซ์: <span className="font-medium">{selectedRecord.financeCompany}</span> &middot; ยอด: <span className="font-medium">{fmt(selectedRecord.netExpectedAmount)}</span></div>
            <div><label htmlFor={`${uiFieldId}-15`} className="block text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">เหตุผล *</label><textarea id={`${uiFieldId}-15`} value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} rows={3} placeholder="เช่น ไฟแนนซ์ปฏิเสธ, ยอดไม่ตรง..." className={inputClass} /></div>
            <div className="flex justify-end gap-3">
              <button data-ui-control="button" onClick={() => setIsDisputeModalOpen(false)} className="px-4 py-2 text-sm text-muted-foreground">ยกเลิก</button>
              <button data-ui-control="button" onClick={() => { if (!disputeReason.trim()) { toast.error('กรุณาระบุเหตุผล'); return; } disputeMutation.mutate({ id: selectedRecord.id, note: disputeReason }); }}
                disabled={disputeMutation.isPending} className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg text-sm font-medium hover:bg-destructive/90 disabled:opacity-50">{disputeMutation.isPending ? 'กำลังบันทึก...' : 'ยืนยัน'}</button>
            </div>
          </div>
        )}
      </Modal>

      <FinanceReceivableDetailDrawer
        receivable={selectedReceivable}
        onClose={() => setSelectedReceivable(null)}
      />
    </div>
  );
}
