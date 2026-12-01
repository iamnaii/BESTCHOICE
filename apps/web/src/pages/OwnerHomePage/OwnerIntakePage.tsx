import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useSearchParams } from 'react-router';
import type { OwnerHomeIntake } from '@installment/shared';
import api from '@/lib/api';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import QueryBoundary from '@/components/QueryBoundary';
import PageHeader from '@/components/ui/PageHeader';
import { NativeSelect } from '@/components/ui/native-select';
import ThaiDateInput from '@/components/ui/ThaiDateInput';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { ArrowLeft } from '@/lib/icons';
import { toBangkokDateString } from '@/lib/date';
import { IntakeList, categoryLabels, sourceLabels } from './IntakeList';
import { useOwnerScope } from './owner-home';

export default function OwnerIntakePage() {
  useDocumentTitle('รายการรับมือถือและแท็บเล็ต');
  const scope = useOwnerScope();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || toBangkokDateString();
  const asOf = params.get('asOf') || undefined;
  const category = params.get('category') || '';
  const source = params.get('source') || '';
  const branchId = params.get('branchId') || '';
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const limit = Number(params.get('limit')) || 20;
  const filters = {
    date,
    asOf,
    category: category || undefined,
    source: source || undefined,
    branchId: branchId || undefined,
    page,
    limit,
  };
  const allowed = scope.companies.includes('SHOP');
  const query = useQuery({
    queryKey: [...scope.queryKey, 'intake', filters],
    queryFn: async ({ signal }) =>
      (await api.get<OwnerHomeIntake>('/owner-home/intake', { params: filters, signal })).data,
    enabled: allowed,
  });

  if (!allowed) return <Navigate to="/owner-home?zone=fin" replace />;
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    next.set('zone', 'shop');
    next.set('date', date);
    if (key === 'date') next.delete('asOf');
    else if (query.data?.asOf) next.set('asOf', query.data.asOf);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="รายการรับมือถือและแท็บเล็ต"
        breadcrumb={
          <Link
            to="/owner-home?zone=shop"
            className="inline-flex min-h-8 items-center gap-1 text-sm text-primary hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden="true" /> ภาพรวมเจ้าของ
          </Link>
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="grid gap-1.5 text-sm font-medium">
          วันที่รับ
          <ThaiDateInput
            aria-label="วันที่รับ"
            value={date}
            max={toBangkokDateString()}
            onChange={(e) => change('date', e.target.value)}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          ประเภทเครื่อง
          <NativeSelect value={category} onChange={(e) => change('category', e.target.value)}>
            <option value="">ทุกประเภท</option>
            {Object.entries(categoryLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          สาขาที่รับ
          <NativeSelect value={branchId} onChange={(e) => change('branchId', e.target.value)}>
            <option value="">ทุกสาขาที่มีสิทธิ์</option>
            {query.data?.branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          แหล่งรับเข้า
          <NativeSelect value={source} onChange={(e) => change('source', e.target.value)}>
            <option value="">ทุกแหล่งภายนอก</option>
            {Object.entries(sourceLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      <QueryBoundary
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        onRetry={query.refetch}
      >
        {query.data && (
          <>
            <IntakeList
              data={query.data}
              full
              filtered={!!(branchId || category || source)}
              transferView={source === 'TRANSFER'}
              retry={query.refetch}
            />
            {query.data.totalRows > 0 && (
              <PaginationBar
                total={query.data.totalRows}
                size={query.data.limit}
                page={query.data.page}
                onPageChange={(n) => change('page', String(n))}
                onSizeChange={(n) => change('limit', String(n))}
              />
            )}
          </>
        )}
      </QueryBoundary>
    </div>
  );
}
