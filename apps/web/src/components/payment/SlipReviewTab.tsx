import { Minus, Plus, ChevronLeft as InlineChevronLeftIcon } from '@/lib/icons';
import { NumberInput } from '@/components/ui/NumberInput';
import { NativeSelect } from '@/components/ui/native-select';
import { useId as useUiFieldId, useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api, { getErrorMessage } from '@/lib/api';
import Modal from '@/components/ui/Modal';
import { Card, CardContent } from '@/components/ui/card';
import { useDebounce } from '@/hooks/useDebounce';
import { exportToExcel } from '@/utils/excel.util';
import { formatDateTime, formatDateShort } from '@/utils/formatters';
import { toast } from 'sonner';
import ThaiDateInput from '@/components/ui/ThaiDateInput';
import { formControlClass } from '@/components/ui/form-styles';
import { staffDisplayName } from '@installment/shared';

interface PaymentEvidence {
  id: string;
  contractId: string;
  lineUserId: string | null;
  imageUrl: string;
  amount: number | null;
  status: string;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  contract: {
    contractNumber: string;
    customer: { name: string; phone: string };
  };
  reviewedBy: { name: string; nickname?: string | null } | null;
}

interface SuggestedMatch {
  paymentId: string;
  installmentNo: number;
  dueDate: string;
  amountDue: number;
  status: string;
  score: number;
  isOverdue: boolean;
  daysOverdue: number;
}

const statusLabels: Record<string, string> = {
  PENDING_REVIEW: 'รอตรวจ',
  APPROVED: 'อนุมัติ',
  REJECTED: 'ปฏิเสธ',
};

export default function SlipReviewTab() {
  const uiFieldId = useUiFieldId();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('PENDING_REVIEW');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 400);

  const [selectedEvidence, setSelectedEvidence] = useState<PaymentEvidence | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [approveAmount, setApproveAmount] = useState('');
  const [approveMethod, setApproveMethod] = useState('BANK_TRANSFER');

  const [selectedInstallmentNo, setSelectedInstallmentNo] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [rotation, setRotation] = useState(0);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBatchRejectModal, setShowBatchRejectModal] = useState(false);
  const [batchRejectNote, setBatchRejectNote] = useState('');

  useEffect(() => {
    setZoomLevel(1);
    setRotation(0);
  }, [selectedEvidence]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [statusFilter, debouncedSearch, dateFrom, dateTo]);

  const { data: stats } = useQuery({
    queryKey: ['payment-evidences-stats'],
    queryFn: async () => {
      const res = await api.get('/line-oa/evidence/stats');
      return res.data;
    },
  });

  const { data: evidences = [], isLoading } = useQuery({
    queryKey: ['payment-evidences', statusFilter, debouncedSearch, dateFrom, dateTo],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set('status', statusFilter);
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await api.get(`/line-oa/evidence?${params}`);
      return res.data as PaymentEvidence[];
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['payment-evidences'] });
    queryClient.invalidateQueries({ queryKey: ['payment-evidences-stats'] });
  };

  const { data: suggestedMatches } = useQuery({
    queryKey: ['suggested-matches', selectedEvidence?.id],
    queryFn: async () => {
      const res = await api.get(`/line-oa/evidence/${selectedEvidence!.id}/suggested-matches`);
      return res.data as { evidenceId: string; slipAmount: number | null; suggestions: SuggestedMatch[] };
    },
    enabled: !!selectedEvidence && selectedEvidence.status === 'PENDING_REVIEW',
  });

  const approveMutation = useMutation({
    mutationFn: async (evidenceId: string) => {
      return api.post(`/line-oa/evidence/${evidenceId}/approve`, {
        amount: Number(approveAmount),
        paymentMethod: approveMethod,
        installmentNo: selectedInstallmentNo,
        reviewNote,
      });
    },
    onSuccess: () => {
      toast.success('อนุมัติสลิปเรียบร้อย');
      invalidateAll();
      setSelectedEvidence(null);
      setReviewNote('');
      setApproveAmount('');
      setSelectedInstallmentNo(1);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const rejectMutation = useMutation({
    mutationFn: async (evidenceId: string) => {
      return api.post(`/line-oa/evidence/${evidenceId}/reject`, { reviewNote });
    },
    onSuccess: () => {
      toast.success('ปฏิเสธสลิปเรียบร้อย');
      invalidateAll();
      setSelectedEvidence(null);
      setReviewNote('');
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const batchApproveMutation = useMutation({
    mutationFn: async () => {
      return api.post('/line-oa/evidence/batch-approve', {
        ids: Array.from(selectedIds),
        paymentMethod: 'BANK_TRANSFER',
      });
    },
    onSuccess: (res) => {
      toast.success(`อนุมัติสำเร็จ ${res.data.count} รายการ`);
      setSelectedIds(new Set());
      invalidateAll();
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const batchRejectMutation = useMutation({
    mutationFn: async () => {
      return api.post('/line-oa/evidence/batch-reject', {
        ids: Array.from(selectedIds),
        reviewNote: batchRejectNote || undefined,
      });
    },
    onSuccess: (res) => {
      toast.success(`ปฏิเสธสำเร็จ ${res.data.count} รายการ`);
      setSelectedIds(new Set());
      setShowBatchRejectModal(false);
      setBatchRejectNote('');
      invalidateAll();
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === evidences.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(evidences.map((ev) => ev.id)));
    }
  };

  const exportExcel = async () => {
    try {
      toast.loading('กำลังสร้างไฟล์ Excel...', { id: 'excel-export' });
      const params = new URLSearchParams();
      params.set('status', statusFilter);
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      params.set('limit', '10000');
      const { data } = await api.get(`/line-oa/evidence?${params}`);

      const now = new Date();
      await exportToExcel({
        columns: [
          { header: 'เลขสัญญา', key: 'contractNumber', width: 18 },
          { header: 'ชื่อลูกค้า', key: 'customerName', width: 25 },
          { header: 'จำนวนเงิน', key: 'amount', width: 14 },
          { header: 'สถานะ', key: 'status', width: 12 },
          { header: 'ผู้ตรวจ', key: 'reviewer', width: 20 },
          { header: 'วันที่ส่ง', key: 'createdAt', width: 18 },
          { header: 'วันที่ตรวจ', key: 'reviewedAt', width: 18 },
          { header: 'หมายเหตุ', key: 'note', width: 30 },
        ],
        data: data.map((ev: PaymentEvidence) => ({
          contractNumber: ev.contract.contractNumber,
          customerName: ev.contract.customer.name,
          amount: ev.amount ? Number(ev.amount) : '-',
          status: statusLabels[ev.status] || ev.status,
          reviewer: staffDisplayName(ev.reviewedBy) || '-',
          createdAt: formatDateTime(ev.createdAt),
          reviewedAt: ev.reviewedAt ? formatDateTime(ev.reviewedAt) : '-',
          note: ev.reviewNote || '-',
        })),
        sheetName: 'สลิปชำระเงิน',
        filename: `สลิปชำระเงิน_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.xlsx`,
      });
      toast.success(`ดาวน์โหลดสำเร็จ (${data.length} รายการ)`, { id: 'excel-export' });
    } catch {
      toast.error('ไม่สามารถสร้างไฟล์ Excel ได้', { id: 'excel-export' });
    }
  };

  const statusBadge = (status: string) => {
    const styles: Record<string, string> = {
      PENDING_REVIEW: 'bg-warning/10 text-warning-strong dark:bg-warning/15',
      APPROVED: 'bg-success/10 text-success dark:bg-success/15',
      REJECTED: 'bg-destructive/10 text-destructive dark:bg-destructive/15',
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${styles[status] || 'bg-muted'}`}>
        {statusLabels[status] || status}
      </span>
    );
  };

  return (
    <div>
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <Card className="border-l-[3px] border-l-warning hover:shadow-card-hover transition-all">
          <CardContent className="pt-4">
            <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">รอตรวจ</div>
            <div className="text-2xl font-bold text-warning-strong">{stats?.pendingCount ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="border-l-[3px] border-l-success hover:shadow-card-hover transition-all">
          <CardContent className="pt-4">
            <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">อนุมัติวันนี้</div>
            <div className="text-2xl font-bold text-success">{stats?.approvedToday ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="border-l-[3px] border-l-destructive hover:shadow-card-hover transition-all">
          <CardContent className="pt-4">
            <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ปฏิเสธวันนี้</div>
            <div className="text-2xl font-bold text-destructive">{stats?.rejectedToday ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="border-l-[3px] border-l-success hover:shadow-card-hover transition-all">
          <CardContent className="pt-4">
            <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ยอดรวมอนุมัติวันนี้</div>
            <div className="text-2xl font-bold text-success">
              {Number(stats?.approvedAmountToday || 0).toLocaleString()} ฿
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Status Filter + Export */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div role="group" aria-label="สถานะสลิป" className="flex min-h-11 max-w-full flex-wrap gap-1 rounded-lg bg-muted">
          {['PENDING_REVIEW', 'APPROVED', 'REJECTED'].map((status) => (
            <button data-ui-control="button"
              key={status}
              type="button"
              aria-pressed={statusFilter === status}
              onClick={() => setStatusFilter(status)}
              className={`min-h-11 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                statusFilter === status
                  ? 'bg-card text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {{ PENDING_REVIEW: 'รอตรวจ', APPROVED: 'อนุมัติแล้ว', REJECTED: 'ปฏิเสธแล้ว' }[status]}
            </button>
          ))}
        </div>
        <button data-ui-control="button"
          onClick={exportExcel}
          className="px-4 py-2 border border-input rounded-lg text-sm font-medium hover:bg-muted"
        >
          ส่งออก Excel
        </button>
      </div>

      {/* Search/Filter Bar */}
      <div className="bg-card rounded-xl border border-border/50 shadow-sm p-4 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input aria-label="ค้นหาชื่อลูกค้า / เลขสัญญา"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ค้นหาชื่อลูกค้า / เลขสัญญา..."
            className="px-3 py-2 border border-input rounded-lg text-sm md:col-span-2"
          />
          <ThaiDateInput aria-label="วันที่เริ่ม"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-2 border border-input rounded-lg text-sm"
          />
          <ThaiDateInput aria-label="วันที่สิ้นสุด"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-2 border border-input rounded-lg text-sm"
          />
        </div>
      </div>

      {/* Select All (only for PENDING_REVIEW) */}
      {statusFilter === 'PENDING_REVIEW' && evidences.length > 0 && (
        <div className="flex items-center gap-2 mb-4">
          <input
            type="checkbox"
            checked={selectedIds.size === evidences.length && evidences.length > 0}
            onChange={toggleSelectAll}
            className="w-4 h-4"
          />
          <span className="text-sm text-muted-foreground">
            เลือกทั้งหมด ({evidences.length})
          </span>
        </div>
      )}

      {/* Evidence List */}
      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">กำลังโหลด...</div>
      ) : evidences.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">ไม่มีสลิปที่ต้องตรวจสอบ</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {evidences.map((ev) => (
            <div
              key={ev.id}
              className="relative bg-card rounded-xl shadow-card border p-4 cursor-pointer hover:shadow-md transition-shadow"
              onClick={() => {
                setSelectedEvidence(ev);
                setApproveAmount(ev.amount?.toString() || '');
                setSelectedInstallmentNo(1);
              }}
            >
              {statusFilter === 'PENDING_REVIEW' && (
                <input
                  type="checkbox"
                  checked={selectedIds.has(ev.id)}
                  onChange={(e) => {
                    e.stopPropagation();
                    toggleSelection(ev.id);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute top-3 right-3 w-5 h-5 z-10"
                />
              )}

              <div className="flex justify-between items-start mb-3 pr-6">
                <div>
                  <p className="font-medium">{ev.contract.customer.name}</p>
                  <p className="text-sm text-muted-foreground">{ev.contract.contractNumber}</p>
                </div>
                {statusBadge(ev.status)}
              </div>

              <img
                src={ev.imageUrl}
                alt="สลิป"
                className="w-full h-40 object-cover rounded-lg bg-muted mb-3"
              />

              <div className="flex justify-between text-sm text-muted-foreground">
                <span>{formatDateTime(ev.createdAt)}</span>
                {ev.amount && (
                  <span className="font-medium text-success">
                    {Number(ev.amount).toLocaleString()} บาท
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Batch Action Bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-card border-t p-4 flex items-center justify-between z-50 shadow-lg">
          <span className="text-sm font-medium">{selectedIds.size} รายการที่เลือก</span>
          <div className="flex gap-3">
            <button data-ui-control="button"
              onClick={() => batchApproveMutation.mutate()}
              disabled={batchApproveMutation.isPending}
              className="px-4 py-2 bg-success text-success-foreground rounded-lg text-sm font-medium hover:bg-success/90 disabled:bg-muted"
            >
              {batchApproveMutation.isPending ? 'กำลังอนุมัติ...' : 'อนุมัติทั้งหมด'}
            </button>
            <button data-ui-control="button"
              onClick={() => setShowBatchRejectModal(true)}
              disabled={batchRejectMutation.isPending}
              className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg text-sm font-medium hover:bg-destructive/90 disabled:bg-muted"
            >
              ปฏิเสธทั้งหมด
            </button>
          </div>
        </div>
      )}

      {/* Batch Reject Note Modal */}
      {showBatchRejectModal && (
        <Modal
          isOpen={true}
          onClose={() => {
            setShowBatchRejectModal(false);
            setBatchRejectNote('');
          }}
          title="ปฏิเสธสลิปที่เลือก"
          size="sm"
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              จะปฏิเสธ {selectedIds.size} รายการ
            </p>
            <textarea
              value={batchRejectNote}
              onChange={(e) => setBatchRejectNote(e.target.value)}
              className="w-full border rounded-lg px-3 py-2"
              rows={3}
              placeholder="เหตุผลในการปฏิเสธ (ถ้ามี)"
            />
            <div className="flex gap-3">
              <button data-ui-control="button"
                onClick={() => batchRejectMutation.mutate()}
                disabled={batchRejectMutation.isPending}
                className="flex-1 bg-destructive text-destructive-foreground py-2 px-4 rounded-lg font-medium hover:bg-destructive/90 disabled:bg-muted"
              >
                {batchRejectMutation.isPending ? 'กำลังปฏิเสธ...' : 'ยืนยันปฏิเสธ'}
              </button>
              <button data-ui-control="button"
                onClick={() => {
                  setShowBatchRejectModal(false);
                  setBatchRejectNote('');
                }}
                className="flex-1 bg-muted py-2 px-4 rounded-lg font-medium"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Review Modal */}
      {selectedEvidence && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-8 pb-8"
          role="dialog"
          aria-modal="true"
          aria-label={`ตรวจสอบสลิป - ${selectedEvidence.contract.customer.name}`}
        >
          <div className="w-full max-w-5xl bg-background rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-4rem)]">
            <div className="sticky top-0 z-10 bg-background/95 backdrop-blur-xs border-b px-6 py-4 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedEvidence(null);
                  setReviewNote('');
                  setApproveAmount('');
                  setSelectedInstallmentNo(1);
                }}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                <InlineChevronLeftIcon width="16" height="16" aria-hidden="true" />
                กลับ
              </button>
              <h2 className="text-lg font-semibold text-foreground">ตรวจสอบสลิป - {selectedEvidence.contract.customer.name}</h2>
              <div className="w-16" />
            </div>
            <div className="flex-1 overflow-y-auto flex flex-col">
              <div className="p-6 flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Slip Image with Zoom/Rotate */}
            <div className="space-y-2">
              <div className="flex justify-center gap-2 p-2 border rounded-lg bg-muted/50">
                <button data-ui-control="button"
                  aria-label="ย่อรูปสลิป"
                  onClick={() => setZoomLevel((z) => Math.max(0.5, z - 0.25))}
                  className="px-2 py-1 text-sm border rounded hover:bg-muted"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <button data-ui-control="button"
                  onClick={() => { setZoomLevel(1); setRotation(0); }}
                  className="px-2 py-1 text-sm border rounded hover:bg-muted"
                >
                  รีเซ็ต
                </button>
                <button data-ui-control="button"
                  aria-label="ขยายรูปสลิป"
                  onClick={() => setZoomLevel((z) => Math.min(3, z + 0.25))}
                  className="px-2 py-1 text-sm border rounded hover:bg-muted"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
                <button data-ui-control="button"
                  onClick={() => setRotation((r) => r + 90)}
                  className="px-2 py-1 text-sm border rounded hover:bg-muted"
                >
                  หมุน 90°
                </button>
              </div>
              <div
                className="overflow-hidden rounded-lg border bg-muted flex items-center justify-center min-h-[300px]"
                onWheel={(e) => {
                  e.preventDefault();
                  setZoomLevel((z) => Math.min(3, Math.max(0.5, z + (e.deltaY > 0 ? -0.1 : 0.1))));
                }}
              >
                <img
                  src={selectedEvidence.imageUrl}
                  alt="สลิปชำระเงิน"
                  className="max-w-full transition-transform duration-200"
                  style={{ transform: `scale(${zoomLevel}) rotate(${rotation}deg)` }}
                />
              </div>
            </div>

            {/* Details & Actions */}
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-medium text-muted-foreground">ข้อมูลสัญญา</h3>
                <p className="font-medium">{selectedEvidence.contract.contractNumber}</p>
                <p className="text-sm text-muted-foreground">{selectedEvidence.contract.customer.name}</p>
                <p className="text-sm text-muted-foreground">{selectedEvidence.contract.customer.phone}</p>
              </div>

              <div>
                <h3 className="text-sm font-medium text-muted-foreground">เวลาส่ง</h3>
                <p>{formatDateTime(selectedEvidence.createdAt)}</p>
              </div>

              {selectedEvidence.status === 'PENDING_REVIEW' && (
                <>
                  {/* Suggested Matches */}
                  {suggestedMatches && suggestedMatches.suggestions.length > 0 && (
                    <div>
                      <h3 className="text-sm font-medium text-foreground mb-2 flex items-center gap-1">
                        <span className="inline-block w-2 h-2 rounded-full bg-primary"></span>
                        คำแนะนำอัตโนมัติ
                      </h3>
                      <div className="space-y-1.5">
                        {suggestedMatches.suggestions.map((match) => {
                          const isSelected = selectedInstallmentNo === match.installmentNo;
                          const pct = Math.round(match.score * 100);
                          return (
                            <button
                              key={match.paymentId}
                              onClick={() => {
                                setSelectedInstallmentNo(match.installmentNo);
                                if (!approveAmount) setApproveAmount(String(match.amountDue));
                              }}
                              className={`w-full text-left p-2.5 rounded-lg border text-sm transition-colors ${
                                isSelected
                                  ? 'border-primary bg-primary/5 text-foreground'
                                  : 'border-border hover:border-primary/50 hover:bg-muted/50'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-medium">งวดที่ {match.installmentNo}</span>
                                <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                                  pct >= 85 ? 'bg-success/10 text-success' :
                                  pct >= 60 ? 'bg-warning/10 text-warning-strong' :
                                  'bg-muted text-muted-foreground'
                                }`}>
                                  {pct}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between mt-0.5 text-xs text-muted-foreground">
                                <span>ครบกำหนด {formatDateShort(match.dueDate)}</span>
                                <span className={match.isOverdue ? 'text-destructive font-medium' : ''}>
                                  {match.amountDue.toLocaleString()} ฿
                                  {match.isOverdue && ` (เกิน ${match.daysOverdue} วัน)`}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor={`${uiFieldId}-1`} className="block text-sm font-medium text-foreground mb-1">
                      งวดที่
                    </label>
                    <NumberInput unstyled id={`${uiFieldId}-1`}
                      min="1"
                      value={selectedInstallmentNo}
                      onChange={(e) => setSelectedInstallmentNo(Number(e.target.value))}
                      className={formControlClass}
                    />
                  </div>

                  <div>
                    <label htmlFor={`${uiFieldId}-2`} className="block text-sm font-medium text-foreground mb-1">
                      จำนวนเงิน (บาท)
                    </label>
                    <NumberInput unstyled id={`${uiFieldId}-2`}
                      value={approveAmount}
                      onChange={(e) => setApproveAmount(e.target.value)}
                      className={formControlClass}
                      placeholder="จำนวนเงินในสลิป"
                    />
                  </div>

                  <div>
                    <label htmlFor={`${uiFieldId}-3`} className="block text-sm font-medium text-foreground mb-1">
                      ช่องทาง
                    </label>
                    <NativeSelect wrapperClassName="max-w-full w-full" id={`${uiFieldId}-3`}
                      value={approveMethod}
                      onChange={(e) => setApproveMethod(e.target.value)}
                    >
                      <option value="BANK_TRANSFER">โอนเงิน</option>
                      <option value="QR_EWALLET">QR/E-Wallet</option>
                    </NativeSelect>
                  </div>

                  <div>
                    <label htmlFor={`${uiFieldId}-4`} className="block text-sm font-medium text-foreground mb-1">
                      หมายเหตุ
                    </label>
                    <textarea id={`${uiFieldId}-4`}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      className="w-full border rounded-lg px-3 py-2"
                      rows={2}
                      placeholder="หมายเหตุ (ถ้ามี)"
                    />
                  </div>

                </>
              )}

              {selectedEvidence.status !== 'PENDING_REVIEW' && (
                <div>
                  <p className="text-sm text-muted-foreground">
                    ตรวจสอบโดย: {staffDisplayName(selectedEvidence.reviewedBy) || '-'}
                  </p>
                  {selectedEvidence.reviewNote && (
                    <p className="text-sm text-muted-foreground mt-1">
                      หมายเหตุ: {selectedEvidence.reviewNote}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
              </div>
              <div className="sticky bottom-0 bg-background/95 backdrop-blur-xs border-t px-6 py-4 flex justify-end gap-3 shrink-0">
                <button data-ui-control="button"
                  type="button"
                  onClick={() => {
                    setSelectedEvidence(null);
                    setReviewNote('');
                    setApproveAmount('');
                    setSelectedInstallmentNo(1);
                  }}
                  className="px-6 py-2.5 text-sm border border-input rounded-lg hover:bg-muted transition-colors"
                >
                  ยกเลิก
                </button>
                {selectedEvidence.status === 'PENDING_REVIEW' && (
                  <>
                    <button data-ui-control="button"
                      type="button"
                      onClick={() => rejectMutation.mutate(selectedEvidence.id)}
                      disabled={rejectMutation.isPending}
                      className="px-6 py-2.5 text-sm bg-destructive text-destructive-foreground rounded-lg hover:bg-destructive/90 disabled:opacity-50 font-semibold transition-colors shadow-sm"
                    >
                      {rejectMutation.isPending ? 'กำลังบันทึก...' : 'ปฏิเสธ'}
                    </button>
                    <button data-ui-control="button"
                      type="button"
                      onClick={() => approveMutation.mutate(selectedEvidence.id)}
                      // (Audit finding P0) `Number("")` is 0; without the
                      // explicit > 0 check the button could enable on an empty
                      // input that the user then cleared, approving a ฿0 slip.
                      disabled={
                        !approveAmount ||
                        Number(approveAmount) <= 0 ||
                        approveMutation.isPending
                      }
                      className="px-6 py-2.5 text-sm bg-success text-success-foreground rounded-lg hover:bg-success/90 disabled:opacity-50 font-semibold transition-colors shadow-sm"
                    >
                      {approveMutation.isPending ? 'กำลังบันทึก...' : 'อนุมัติ'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
