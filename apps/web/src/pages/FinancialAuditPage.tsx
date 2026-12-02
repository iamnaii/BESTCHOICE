import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { staffDisplayName } from '@installment/shared';
import api from '@/lib/api';
import PageHeader from '@/components/ui/PageHeader';
import DataTable from '@/components/ui/DataTable';
import QueryBoundary from '@/components/QueryBoundary';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { getStatusBadgeProps, auditActionMap } from '@/lib/status-badges';
import { formatDateShort } from '@/utils/formatters';

interface AuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  createdAt: string;
  user: { id: string; name: string; nickname?: string | null; email: string; role: string };
}


export default function FinancialAuditPage() {
  const [contractId, setContractId] = useState('');
  const [searchInput, setSearchInput] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery<{ data: AuditEntry[]; total: number }>({
    queryKey: ['financial-audit', contractId],
    queryFn: async () => {
      if (!contractId) return { data: [], total: 0 };
      const { data } = await api.get(`/audit/financial/${contractId}`);
      return data;
    },
    enabled: !!contractId,
  });

  const handleSearch = () => {
    setContractId(searchInput.trim());
  };

  const columns = [
    {
      key: 'createdAt',
      label: 'วันที่',
      render: (e: AuditEntry) => (
        <div className="text-xs">
          <div>{formatDateShort(e.createdAt)}</div>
          <div className="text-muted-foreground">{new Date(e.createdAt).toLocaleTimeString('th-TH')}</div>
        </div>
      ),
    },
    {
      key: 'action',
      label: 'เหตุการณ์',
      render: (e: AuditEntry) => {
        const cfg = getStatusBadgeProps(e.action, auditActionMap);
        return <Badge variant={cfg.variant} appearance={cfg.appearance} size="sm">{cfg.label}</Badge>;
      },
    },
    {
      key: 'user',
      label: 'ผู้ดำเนินการ',
      render: (e: AuditEntry) => (
        <div className="text-xs">
          <div className="font-medium leading-snug">{staffDisplayName(e.user)}</div>
          <div className="text-muted-foreground">{e.user.role}</div>
        </div>
      ),
    },
    {
      key: 'details',
      label: 'รายละเอียด',
      render: (e: AuditEntry) => {
        const val = e.newValue;
        if (!val) return '-';
        const amount = val.amount as number | undefined;
        const installmentNo = val.installmentNo as number | undefined;
        return (
          <div className="text-xs max-w-[300px]">
            {amount !== undefined && <span className="font-medium">{amount.toLocaleString()} ฿</span>}
            {installmentNo !== undefined && <span className="text-muted-foreground ml-1">งวด {installmentNo}</span>}
            {val.reason ? <div className="text-muted-foreground truncate">{String(val.reason)}</div> : null}
            {val.from && val.to ? <div className="text-muted-foreground">{String(val.from)} → {String(val.to)}</div> : null}
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="ประวัติการตรวจสอบการเงิน"
        subtitle="ประวัติธุรกรรมการเงินของสัญญา"
      />

      <Card className="rounded-xl border border-border/50 bg-card shadow-sm mb-6">
        <CardContent className="p-5">
          <div className="flex gap-3">
            <input aria-label="ค้นหาด้วย รหัสสัญญา"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="ค้นหาด้วย รหัสสัญญา..."
              className="flex-1 h-10 px-3.5 border border-input rounded-lg text-sm outline-hidden bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/30"
            />
            <button data-ui-control="button"
              onClick={handleSearch}
              className="px-4 py-2 bg-primary text-primary-foreground text-sm font-medium rounded-lg hover:bg-primary/90"
            >
              ค้นหา
            </button>
          </div>
        </CardContent>
      </Card>

      {contractId && (
        <Card className="rounded-xl border border-border/50 bg-card shadow-sm mb-4">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div className="text-sm text-muted-foreground">
                สัญญา: <span className="font-mono text-foreground">{contractId}</span>
              </div>
              <div className="text-sm text-muted-foreground">
                {data?.total || 0} รายการ
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <QueryBoundary
        isLoading={isLoading && !data}
        isError={isError}
        error={error}
        onRetry={refetch}
        errorTitle="ไม่สามารถโหลดบันทึกการเงินได้"
      >
        {data?.data && data.data.length > 0 ? (
          <DataTable columns={columns} data={data.data} emptyMessage="ไม่พบรายการ" />
        ) : contractId ? (
          <div className="text-center py-12 text-muted-foreground text-sm">ไม่พบรายการธุรกรรมสำหรับสัญญานี้</div>
        ) : (
          <div className="text-center py-12 text-muted-foreground text-sm">กรอก รหัสสัญญา เพื่อดูประวัติธุรกรรมการเงิน</div>
        )}
      </QueryBoundary>
    </div>
  );
}
