import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from '@/lib/icons';
import {
  CREDIT_FUNNEL_DEFAULT_PERIOD,
  CREDIT_FUNNEL_PERIODS,
  type CreditFunnelCounts,
  type CreditFunnelPeriod,
  type CreditFunnelResponse,
} from '@installment/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import api from '@/lib/api';
import {
  CREDIT_FUNNEL_PERIOD_LABELS,
  formatFunnelDays,
  formatFunnelPercent,
} from './creditFunnelFormat';
import { SOURCE_LABELS } from './sourceLabels';

/**
 * "อัตราผ่านแต่ละช่วง" แท็บผู้สนใจ (CRM ก้อน 1B-2 · แบบ artifact 4z19khVVWrQ6j1DLHWpheR จุด 3)
 * แยกตามที่มาอย่างเดียว และไม่มีการกดดูรายชื่อ (คำตัดสินเจ้าของ 2026-11-29)
 *
 * ซ่อนทั้งส่วนเมื่อ API ตอบ 403 (พนักงานในระบบสิทธิ์รายคน — route ยังไม่มีขอบเขตรายคน)
 * หรือ 404 (เว็บขึ้นก่อน API)
 */

const HIDDEN_STATUSES = new Set([403, 404]);
// retry ของส่วนนี้แทนนโยบายกลาง ซึ่งไม่ลองซ้ำ 401/429 — ต้องคงไว้
const NO_RETRY_STATUSES = new Set([401, 403, 404, 429]);

function httpStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status;
}

function Stage({
  label,
  count,
  note,
  testId,
}: {
  label: string;
  count: number;
  note: ReactNode;
  testId: string;
}) {
  return (
    <div data-testid={testId} className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-muted/40 p-4">
      <div className="text-sm font-medium leading-snug text-muted-foreground">{label}</div>
      <div className="text-2xl font-semibold leading-snug text-foreground">
        {count.toLocaleString()} <span className="text-sm font-normal text-muted-foreground">ราย</span>
      </div>
      <div className="text-xs leading-snug text-muted-foreground">{note}</div>
    </div>
  );
}

function StageArrow() {
  return (
    <div aria-hidden="true" className="hidden items-center justify-center text-muted-foreground sm:flex">
      <ArrowRight className="size-5" />
    </div>
  );
}

function RowCells({ row }: { row: CreditFunnelCounts }) {
  return (
    <>
      <TableCell className="text-right tabular-nums">{row.checked.toLocaleString()}</TableCell>
      <TableCell className="text-right tabular-nums">
        {row.approved.toLocaleString()}{' '}
        <span className="text-muted-foreground">· {formatFunnelPercent(row.approved, row.checked)}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {row.contracted.toLocaleString()}{' '}
        <span className="text-muted-foreground">· {formatFunnelPercent(row.contracted, row.approved)}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatFunnelPercent(row.contracted, row.checked)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatFunnelDays(row.avgDaysCheckToContract)}
      </TableCell>
    </>
  );
}

function FunnelBody({ data }: { data: CreditFunnelResponse }) {
  const t = data.total;
  if (t.checked === 0) {
    return (
      <p className="text-sm leading-snug text-muted-foreground">
        ยังไม่มีลูกค้าเช็คเครดิตครั้งแรกในช่วงนี้
      </p>
    );
  }
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
        <Stage
          testId="funnel-stage-checked"
          label="เช็คเครดิต"
          count={t.checked}
          note="ส่งสเตทเม้นแล้ว อย่างน้อยหนึ่งใบ"
        />
        <StageArrow />
        <Stage
          testId="funnel-stage-approved"
          label="เครดิตผ่าน (ยืนยันยอดผ่อนแล้ว)"
          count={t.approved}
          note={
            <>
              <b className="text-foreground">{formatFunnelPercent(t.approved, t.checked)}</b> ของที่เช็ค
              · เฉลี่ย <b className="text-foreground">{formatFunnelDays(t.avgDaysCheckToApproved)}</b>{' '}
              จากเช็คถึงผ่าน
            </>
          }
        />
        <StageArrow />
        <Stage
          testId="funnel-stage-contracted"
          label="ทำสัญญาแล้ว"
          count={t.contracted}
          note={
            <>
              <b className="text-foreground">{formatFunnelPercent(t.contracted, t.approved)}</b> ของที่ผ่าน
              · <b className="text-foreground">{formatFunnelPercent(t.contracted, t.checked)}</b> ของที่เช็ค
              · เฉลี่ย <b className="text-foreground">{formatFunnelDays(t.avgDaysApprovedToContract)}</b>{' '}
              จากผ่านถึงสัญญา
            </>
          }
        />
      </div>

      <Table>
        <TableCaption className="sr-only">อัตราผ่านแยกตามที่มา</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">ที่มา</TableHead>
            <TableHead scope="col" className="text-right">เช็คเครดิต</TableHead>
            <TableHead scope="col" className="text-right">เครดิตผ่าน</TableHead>
            <TableHead scope="col" className="text-right">ทำสัญญา</TableHead>
            <TableHead scope="col" className="text-right">เช็คถึงสัญญา</TableHead>
            <TableHead scope="col" className="text-right">วันเฉลี่ย เช็คถึงสัญญา</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.bySource.map((row) => (
            <TableRow key={row.source}>
              <TableCell scope="row" className="leading-snug">
                {SOURCE_LABELS[row.source] ?? row.source}
              </TableCell>
              <RowCells row={row} />
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell scope="row" className="font-semibold">รวม</TableCell>
            <RowCells row={t} />
          </TableRow>
        </TableFooter>
      </Table>

      <p className="text-xs leading-snug text-muted-foreground">
        เปอร์เซ็นต์ในช่อง "เครดิตผ่าน" เทียบกับที่เช็ค · ในช่อง "ทำสัญญา" เทียบกับที่ผ่าน
      </p>
    </>
  );
}

export default function CreditFunnelPanel() {
  const [period, setPeriod] = useState<CreditFunnelPeriod>(CREDIT_FUNNEL_DEFAULT_PERIOD);
  const query = useQuery<CreditFunnelResponse>({
    // คีย์แยกจาก ['customers', …] — ตัวแก้แคชรายการลูกค้าแบบ optimistic ต้องไม่แตะก้อนนี้
    queryKey: ['customer-credit-funnel', period],
    queryFn: async () => (await api.get('/customers/credit-funnel', { params: { period } })).data,
    retry: (count, error) => !NO_RETRY_STATUSES.has(httpStatus(error) ?? 0) && count < 1,
  });

  if (query.isError && HIDDEN_STATUSES.has(httpStatus(query.error) ?? 0)) return null;

  return (
    <Card role="region" aria-labelledby="credit-funnel-title">
      <CardContent className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id="credit-funnel-title" className="text-base font-semibold leading-snug text-foreground">
              อัตราผ่านแต่ละช่วง
            </h2>
            <p className="text-sm leading-snug text-muted-foreground">
              ลูกค้าที่เช็คเครดิตครั้งแรกในช่วงที่เลือก ไล่ต่อถึงวันนี้ · ทุกช่องทาง
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="credit-funnel-period" className="text-xs leading-snug text-muted-foreground">
              ช่วงเวลา
            </label>
            <NativeSelect
              id="credit-funnel-period"
              wrapperClassName="w-40"
              value={period}
              onChange={(e) => setPeriod(e.target.value as CreditFunnelPeriod)}
            >
              {CREDIT_FUNNEL_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {CREDIT_FUNNEL_PERIOD_LABELS[p]}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        {query.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : query.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm leading-snug">
            <span>โหลดอัตราผ่านไม่สำเร็จ</span>
            <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
              ลองใหม่
            </Button>
          </div>
        ) : (
          <FunnelBody data={query.data} />
        )}
      </CardContent>
    </Card>
  );
}
