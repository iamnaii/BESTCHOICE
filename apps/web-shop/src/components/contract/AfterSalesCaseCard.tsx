import {
  afterSalesOutcomeLabel,
  afterSalesStageTone,
  type AfterSalesStageTone,
  type LiffAfterSalesCase,
} from '@installment/shared';
import { Badge, Card, CardBody } from '@/components';
import { Check } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { portalCopy } from '@/lib/portal-copy';
import { formatThaiDate } from '@/lib/portal-format';

const STAGE_BADGE: Record<AfterSalesStageTone, 'warning' | 'primary' | 'default'> = {
  warning: 'warning',
  primary: 'primary',
  neutral: 'default',
};

/** การ์ดเคสหลังการขาย (ข้อมูลชุดเดียวกับหน้า LINE — ตัวสร้างของ API `liff-after-sales.service.ts`) */
export function AfterSalesCaseCard({ item }: { item: LiffAfterSalesCase }) {
  const w = portalCopy.warranty;
  return (
    <Card variant="plain">
      <CardBody className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="font-head text-base font-bold text-primary">
              {w.caseTitle(item.deviceName, afterSalesOutcomeLabel(item.outcome))}
            </h3>
            <p className="text-xs text-muted-foreground">
              {w.caseSub(item.caseNumber, formatThaiDate(item.updatedAt))}
            </p>
          </div>
          <Badge variant={STAGE_BADGE[afterSalesStageTone(item.stageLabel)]} size="md">
            {item.stageLabel}
          </Badge>
        </div>
        <ol aria-label={w.stepsLabel} className="space-y-2 border-t border-border pt-3">
          {item.steps.map((step, index) => (
            <li
              key={`${index}-${step.title}`}
              aria-current={step.state === 'now' ? 'step' : undefined}
              className="flex items-start gap-2.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  step.state === 'done' && 'bg-brand-green-dark text-white',
                  step.state === 'now' && 'bg-primary text-primary-foreground',
                  step.state === 'idle' && 'bg-muted text-muted-foreground',
                )}
              >
                {step.state === 'done' ? <Check className="size-3.5" /> : index + 1}
              </span>
              <span className="text-sm">
                <span
                  className={step.state === 'idle' ? 'text-muted-foreground' : 'text-foreground'}
                >
                  {step.title}
                </span>
                {step.state === 'now' && step.hint && (
                  <span className="block text-xs text-muted-foreground">{step.hint}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">
          {w.caseMeta(item.branchName, item.costLine)}
        </p>
      </CardBody>
    </Card>
  );
}
