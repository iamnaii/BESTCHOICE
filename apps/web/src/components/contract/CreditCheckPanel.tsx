import { NativeSelect } from '@/components/ui/native-select';
import { useId as useUiFieldId, useState, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api, { getErrorMessage } from '@/lib/api';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { staffDisplayName } from '@installment/shared';
import CreditAffordabilityForm, { type CreditApprovalPayload } from '@/components/credit-check/CreditAffordabilityForm';
import { formControlClass } from '@/components/ui/form-styles';
import { cn } from '@/lib/utils';

interface CreditCheckData {
  id: string;
  status: string;
  bankName: string | null;
  statementFiles: string[];
  statementMonths: number;
  aiScore: number | null;
  aiSummary: string | null;
  aiRecommendation: string | null;
  aiAnalysis: { monthlyIncome?: number; monthlyPayment?: number; affordabilityRatio?: number; [key: string]: unknown } | null;
  reviewNotes: string | null;
  checkedBy: { id: string; name: string; nickname?: string | null } | null;
  checkedAt: string | null;
  customer: { id: string; name: string; salary: string | null; occupation: string | null };
}

const statusLabels: Record<string, { label: string; className: string }> = {
  PENDING: { label: 'รอวิเคราะห์', className: 'bg-muted text-foreground' },
  APPROVED: { label: 'ผ่าน', className: 'bg-success/10 text-success' },
  REJECTED: { label: 'ไม่ผ่าน', className: 'bg-destructive/10 text-destructive' },
  MANUAL_REVIEW: { label: 'ต้องตรวจเพิ่ม', className: 'bg-warning/10 text-warning-strong' },
};

export default function CreditCheckPanel({ contractId }: { contractId: string }) {
  const uiFieldId = useUiFieldId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [bankName, setBankName] = useState('');
  const [overrideStatus, setOverrideStatus] = useState('');
  const [overrideNotes, setOverrideNotes] = useState('');
  const [affordability, setAffordability] = useState<CreditApprovalPayload | null>(null);

  const { data: creditCheck } = useQuery<CreditCheckData | null>({
    queryKey: ['credit-check', contractId],
    queryFn: async () => {
      const { data } = await api.get(`/contracts/${contractId}/credit-check`);
      return data;
    },
  });

  // The statement file list also feeds the documents-tab "Statement" card via
  // the DocumentUpload component, which keeps its own queries
  // (['contract-credit-check-statement'] / ['customer-credit-check-latest-statement'])
  // and is read by ContractCreatePage as ['customer-latest-credit'].
  // Invalidate all of them after any credit-check mutation so every consumer
  // refetches without needing a page refresh. The parent contract row carries
  // the stepper state (`contractDocuments.length`) so refresh it too.
  const customerId = creditCheck?.customer.id;
  const refetchCreditCheckEverywhere = () => {
    queryClient.invalidateQueries({ queryKey: ['credit-check', contractId] });
    queryClient.invalidateQueries({ queryKey: ['contract-credit-check-statement', contractId] });
    queryClient.invalidateQueries({ queryKey: ['contract', contractId] });
    if (customerId) {
      queryClient.invalidateQueries({ queryKey: ['customer-latest-credit', customerId] });
      queryClient.invalidateQueries({
        queryKey: ['customer-credit-check-latest-statement', customerId],
      });
    }
  };

  const uploadMutation = useMutation({
    mutationFn: async (files: FileList) => {
      const fileUrls: string[] = [];
      for (const file of Array.from(files)) {
        const reader = new FileReader();
        const url = await new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
          reader.readAsDataURL(file);
        });
        fileUrls.push(url);
      }

      const { data } = await api.post(`/contracts/${contractId}/credit-check`, {
        bankName: bankName || undefined,
        statementFiles: fileUrls,
        statementMonths: 3,
      });
      return data;
    },
    onSuccess: () => {
      toast.success("อัปโหลด รายการเดินบัญชี สำเร็จ");
      refetchCreditCheckEverywhere();
      if (fileInputRef.current) fileInputRef.current.value = '';
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err));
    },
  });

  const analyzeMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post(`/contracts/${contractId}/credit-check/analyze`);
      return data;
    },
    onSuccess: () => {
      toast.success('วิเคราะห์เครดิตเสร็จสิ้น');
      refetchCreditCheckEverywhere();
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err));
    },
  });

  const overrideMutation = useMutation({
    mutationFn: async () => {
      if (overrideStatus === 'APPROVED' && !affordability) throw new Error('กรุณายืนยันยอดผ่อนก่อนอนุมัติ');
      const { data } = await api.post(`/contracts/${contractId}/credit-check/override`, {
        status: overrideStatus,
        overrideReason: overrideNotes,
        ...(overrideStatus === 'APPROVED' ? { affordability } : {}),
      });
      return data;
    },
    onSuccess: () => {
      toast.success('อัปเดตสถานะเครดิตเช็คแล้ว');
      refetchCreditCheckEverywhere();
      setOverrideStatus('');
      setOverrideNotes('');
      setAffordability(null);
      queryClient.invalidateQueries({ queryKey: ['credit-checks'] });
      queryClient.invalidateQueries({ queryKey: ['customer-credit-checks'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err));
    },
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    uploadMutation.mutate(files);
  };

  const getScoreColor = (score: number) => {
    if (score >= 70) return 'text-success';
    if (score >= 50) return 'text-warning-strong';
    return 'text-destructive';
  };

  const getScoreBg = (score: number) => {
    if (score >= 70) return 'bg-success';
    if (score >= 50) return 'bg-warning';
    return 'bg-destructive';
  };

  const canOverride = user && ['OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER'].includes(user.role);

  return (
    <div className="space-y-4">
      {/* Upload Statement */}
      {!creditCheck && (
        <div className="bg-card rounded-lg border p-4 space-y-3">
          <h3 className="text-sm font-semibold text-foreground">ตรวจสอบเครดิตลูกค้า</h3>
          <p className="text-xs text-muted-foreground">อัปโหลด รายการเดินบัญชี ธนาคารย้อนหลัง 3 เดือน เพื่อให้ AI วิเคราะห์ความสามารถในการผ่อนชำระ</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${uiFieldId}-1`} className="block text-xs text-muted-foreground mb-1">ธนาคาร</label>
              <input id={`${uiFieldId}-1`}
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="เช่น กสิกร, กรุงไทย..."
                className="w-full px-3 py-2 border border-input rounded-lg text-sm"
              />
            </div>
            <div>
              <label htmlFor={`${uiFieldId}-2`} className="block text-xs text-muted-foreground mb-1">รายการเดินบัญชี (ภาพ/PDF, 3 เดือน)</label>
              <input id={`${uiFieldId}-2`}
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf"
                multiple
                onChange={handleFileUpload}
                disabled={uploadMutation.isPending}
                className="w-full text-sm text-muted-foreground file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-primary/5 file:text-primary hover:file:bg-primary/10"
              />
            </div>
          </div>
          {uploadMutation.isPending && (
            <div className="flex items-center gap-2 text-sm text-primary">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary" />
              กำลังอัปโหลด...
            </div>
          )}
        </div>
      )}

      {/* Credit Check Result */}
      {creditCheck && (
        <div className="bg-card rounded-lg border p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">ผลตรวจสอบเครดิต</h3>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusLabels[creditCheck.status]?.className || 'bg-muted'}`}>
              {statusLabels[creditCheck.status]?.label || creditCheck.status}
            </span>
          </div>

          {/* Bank info */}
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            {creditCheck.bankName && <span>ธนาคาร: {creditCheck.bankName}</span>}
            <span>รายการเดินบัญชี: {creditCheck.statementFiles.length} ไฟล์</span>
          </div>

          {/* Analyze button */}
          {creditCheck.status === 'PENDING' && (
            <button data-ui-control="button"
              onClick={() => analyzeMutation.mutate()}
              disabled={analyzeMutation.isPending}
              className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50"
            >
              {analyzeMutation.isPending ? 'กำลังวิเคราะห์...' : 'AI วิเคราะห์เครดิต'}
            </button>
          )}

          {/* AI Result */}
          {creditCheck.aiScore !== null && (
            <div className="space-y-3">
              {/* Score */}
              <div className="flex items-center gap-4">
                <div className={`text-3xl font-bold ${getScoreColor(creditCheck.aiScore)}`}>
                  {creditCheck.aiScore}
                </div>
                <div className="flex-1">
                  <div className="text-xs text-muted-foreground mb-1">คะแนนเครดิต (0-100)</div>
                  <div className="w-full bg-muted rounded-full h-2.5">
                    <div
                      className={`h-2.5 rounded-full ${getScoreBg(creditCheck.aiScore)}`}
                      style={{ width: `${creditCheck.aiScore}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Summary */}
              {creditCheck.aiSummary && (
                <div className="bg-muted rounded-lg p-3">
                  <div className="text-xs text-muted-foreground mb-1">สรุปผลวิเคราะห์</div>
                  <div className="text-sm text-foreground">{creditCheck.aiSummary}</div>
                </div>
              )}

              {/* Recommendation */}
              {creditCheck.aiRecommendation && (
                <div className={`rounded-lg p-3 ${
                  creditCheck.aiScore >= 70 ? 'bg-success/10' : creditCheck.aiScore >= 50 ? 'bg-warning/10' : 'bg-destructive/10'
                }`}>
                  <div className="text-xs text-muted-foreground mb-1">คำแนะนำ</div>
                  <div className="text-sm font-medium">{creditCheck.aiRecommendation}</div>
                </div>
              )}

              {/* Analysis details */}
              {creditCheck.aiAnalysis && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {(creditCheck.aiAnalysis.monthlyIncome ?? 0) > 0 && (
                    <div className="bg-muted rounded-lg p-2">
                      <div className="text-xs text-muted-foreground">รายได้/เดือน</div>
                      <div className="text-sm font-medium">{creditCheck.aiAnalysis.monthlyIncome?.toLocaleString()} ฿</div>
                    </div>
                  )}
                  {(creditCheck.aiAnalysis.monthlyPayment ?? 0) > 0 && (
                    <div className="bg-muted rounded-lg p-2">
                      <div className="text-xs text-muted-foreground">ค่างวด/เดือน</div>
                      <div className="text-sm font-medium">{creditCheck.aiAnalysis.monthlyPayment?.toLocaleString()} ฿</div>
                    </div>
                  )}
                  {creditCheck.aiAnalysis.affordabilityRatio != null && !isNaN(creditCheck.aiAnalysis.affordabilityRatio) && (
                    <div className="bg-muted rounded-lg p-2">
                      <div className="text-xs text-muted-foreground">สัดส่วนค่างวด/รายได้</div>
                      <div className="text-sm font-medium">{(creditCheck.aiAnalysis.affordabilityRatio * 100).toFixed(0)}%</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Manual review notes */}
          {creditCheck.checkedBy && (
            <div className="bg-primary/5 rounded-lg p-3">
              <div className="text-xs text-primary">ตรวจสอบโดย: {staffDisplayName(creditCheck.checkedBy)}</div>
              {creditCheck.reviewNotes && <div className="text-sm text-primary mt-1">{creditCheck.reviewNotes}</div>}
            </div>
          )}

          {/* Override controls for managers */}
          {canOverride && (
            <div className="border-t pt-3 space-y-2">
              <div className="text-xs text-muted-foreground font-medium">แก้ไขแทนค่าเดิม ผลตรวจสอบ (สำหรับผู้จัดการ)</div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <NativeSelect wrapperClassName="w-full sm:w-44 sm:shrink-0"
                  aria-label="ผลพิจารณาเครดิต"
                  value={overrideStatus}
                  onChange={(e) => { setAffordability(null); setOverrideStatus(e.target.value); }}
                >
                  <option value="">เลือกสถานะ...</option>
                  <option value="APPROVED">อนุมัติ</option>
                  <option value="REJECTED">ปฏิเสธ</option>
                  <option value="MANUAL_REVIEW">ตรวจเพิ่มเติม</option>
                </NativeSelect>
                <input
                  type="text"
                  value={overrideNotes}
                  onChange={(e) => setOverrideNotes(e.target.value)}
                  placeholder="เหตุผลการพิจารณา อย่างน้อย 20 ตัวอักษร"
                  aria-label="เหตุผลการพิจารณา"
                  className={cn(formControlClass, 'min-w-0 flex-1')}
                />
                <button data-ui-control="button"
                  onClick={() => overrideMutation.mutate()}
                  disabled={!overrideStatus || overrideNotes.trim().length < 20 || overrideMutation.isPending || (overrideStatus === 'APPROVED' && !affordability)}
                  className="px-4 py-1.5 text-sm bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50"
                >
                  บันทึก
                </button>
              </div>
              {overrideStatus === 'APPROVED' && <CreditAffordabilityForm creditCheckId={creditCheck.id} onChange={setAffordability} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
