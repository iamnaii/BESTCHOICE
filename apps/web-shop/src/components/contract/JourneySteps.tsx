import { journeyProgressIndex, journeySteps, type LiffContractJourney } from '@installment/shared';
import { Check } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { portalCopy } from '@/lib/portal-copy';
import { formatThaiDate } from '@/lib/portal-format';

/** แถบสถานะของสัญญา (สูตรเดียวกับหน้า LINE — packages/shared) · สถานะอ่านได้จากข้อความ ไม่ใช่สีอย่างเดียว */
export function JourneySteps({ journey }: { journey: LiffContractJourney }) {
  const steps = journeySteps(journey, formatThaiDate);
  const progress = journeyProgressIndex(steps);
  return (
    <ol
      aria-label={portalCopy.home.journeyLabel}
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
    >
      {steps.map((step, index) => (
        <li
          key={step.key}
          aria-current={step.state === 'current' ? 'step' : undefined}
          className="flex flex-col items-center gap-1 text-center"
        >
          <span
            aria-hidden="true"
            className={cn(
              'h-1 w-full rounded-full',
              index <= progress ? 'bg-brand-green' : 'bg-border',
            )}
          />
          <span
            aria-hidden="true"
            className={cn(
              'flex size-7 items-center justify-center rounded-full font-head text-xs font-bold',
              step.state === 'done' && 'bg-brand-green-dark text-white',
              step.state === 'current' && 'bg-primary text-primary-foreground',
              step.state === 'upcoming' && 'bg-muted text-muted-foreground',
            )}
          >
            {step.state === 'done' ? <Check className="size-4" /> : index + 1}
          </span>
          {step.state === 'done' ? (
            <>
              <span className="sr-only">{portalCopy.home.stepDone(step.label)}</span>
              <span aria-hidden="true" className="text-xs font-semibold text-foreground">
                {step.label}
              </span>
            </>
          ) : (
            <span
              className={cn(
                'text-xs font-semibold',
                step.state === 'current' ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              {step.label}
            </span>
          )}
          {step.caption && <span className="text-xs text-muted-foreground">{step.caption}</span>}
        </li>
      ))}
    </ol>
  );
}
