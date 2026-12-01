import { useQuery } from '@tanstack/react-query';
import {
  afterSalesStageTone,
  type AfterSalesStageTone,
  type LiffAfterSalesResponse,
  type LiffAfterSalesStep,
} from '@installment/shared';
import { Check } from '@/lib/icons';
import { liffApi } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/utils/formatters';

// ชนิดย้ายไป packages/shared (CRM ก้อน 3 — หน้าร้านใช้ร่วม) · คง export เดิมให้ไฟล์ที่ import จากที่นี่
export type {
  LiffAfterSalesCase,
  LiffAfterSalesResponse,
  LiffAfterSalesStep,
} from '@installment/shared';

// ตาม frontend.md: ชิปสีต้องมีข้อความเสมอ (ห้ามสื่อความหมายด้วยสีอย่างเดียว) และใช้ token เท่านั้น
const STAGE_CHIP_CLASS: Record<AfterSalesStageTone, string> = {
  warning: 'bg-warning/10 text-warning-strong',
  primary: 'bg-primary/10 text-primary',
  neutral: 'bg-muted text-muted-foreground',
};

function stageChipClass(label: string): string {
  return STAGE_CHIP_CLASS[afterSalesStageTone(label)];
}

function StageChip({ label }: { label: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium leading-snug ${stageChipClass(label)}`}
    >
      {label}
    </span>
  );
}

function StepList({ steps }: { steps: LiffAfterSalesStep[] }) {
  return (
    <ol aria-label="ขั้นตอน" className="space-y-2">
      {steps.map((step, i) => (
        <li
          key={i}
          className="flex items-start gap-2.5"
          aria-current={step.state === 'now' ? 'step' : undefined}
        >
          {step.state === 'done' ? (
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
              <Check className="size-3.5" aria-hidden="true" />
            </span>
          ) : (
            <span
              className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold ${
                step.state === 'now'
                  ? 'bg-warning text-warning-foreground'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {i + 1}
            </span>
          )}
          <span className="text-sm leading-snug">
            <span className={step.state === 'idle' ? 'text-muted-foreground' : 'text-foreground'}>
              {step.title}
            </span>
            {step.state === 'now' && step.hint && (
              <span className="block text-xs text-muted-foreground leading-snug">{step.hint}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** ส่วน "เคสของฉัน" ในหน้า /liff/warranty — วางเหนือ "ประกันของฉัน" เฉพาะเมื่อผูกบัญชีแล้ว
 * (ผู้เรียกเป็นคนตัดสิน `data?.linked` — คอมโพเนนต์นี้ซ่อนตัวเองเมื่อ error/ไม่มีเคส) */
export default function MyAfterSalesCases({ lineId }: { lineId: string }) {
  const { data, isLoading, error } = useQuery<LiffAfterSalesResponse>({
    queryKey: ['liff-after-sales-cases', lineId],
    queryFn: async () => {
      const { data } = await liffApi.get('/line-oa/liff/my-after-sales-cases');
      return data;
    },
    enabled: !!lineId,
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-6 w-28 rounded" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
    );
  }

  // error หรือยังไม่ผูกบัญชี หรือไม่มีเคส → ไม่แสดงส่วนนี้เลย (หน้าประกันยังเป็นหลัก;
  // 401 ถูก liffApi interceptor จัดการเองอยู่แล้ว)
  if (error || !data?.linked || data.cases.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      <h2 className="px-1 text-lg font-bold text-foreground leading-snug">เคสของฉัน</h2>
      {data.cases.map((c) => (
        <Card key={c.caseNumber}>
          <CardContent className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="font-semibold text-foreground leading-snug">{c.caseNumber}</div>
              <StageChip label={c.stageLabel} />
            </div>

            <div className="text-sm text-muted-foreground leading-snug">
              {c.deviceName} · {c.branchName}
            </div>

            <div className="border-t border-border pt-3">
              <StepList steps={c.steps} />
            </div>

            <div className="text-xs text-muted-foreground leading-snug">
              อัปเดตล่าสุด {formatDateTime(c.updatedAt)} · ค่าใช้จ่าย: {c.costLine}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
