import { CalendarDays, Check, ShieldCheck } from '@/lib/icons';
import type { LiffContractJourney } from '@installment/shared';
import { formatDateMedium } from '@/utils/formatters';
import { journeyFootnote, journeyProgressIndex, journeySteps } from './contract-journey';

interface Props {
  journey: LiffContractJourney;
  totalMonths: number;
}

/** การ์ด "สถานะของคุณ" (CRM ก้อน 2) — ไม่มีคะแนน/วงเงิน/เหตุผลของเครดิต (คำตัดสินเจ้าของข้อ 2) */
export default function LiffJourneyCard({ journey, totalMonths }: Props) {
  const steps = journeySteps(journey, formatDateMedium);
  const n = steps.length;
  const reached = journeyProgressIndex(steps);
  const footnote = journeyFootnote(journey, totalMonths, formatDateMedium);
  const FootIcon = journey.finishKind ? ShieldCheck : CalendarDays;

  return (
    <section
      aria-labelledby="liff-journey-title"
      className="rounded-[22px] border border-border/50 bg-card px-3.5 pb-3.5 pt-4 shadow-sm space-y-3.5"
    >
      <h2 id="liff-journey-title" className="mx-1.5 text-sm font-semibold leading-snug text-foreground">
        สถานะของคุณ
      </h2>
      <div className="relative">
        <div
          aria-hidden="true"
          className="absolute top-[13px] h-0.5 bg-border"
          style={{ left: `${50 / n}%`, right: `${50 / n}%` }}
        />
        <div
          aria-hidden="true"
          className="absolute top-[13px] h-0.5 bg-primary"
          style={{ left: `${50 / n}%`, width: `${(reached / n) * 100}%` }}
        />
        <ol role="list" className="relative grid gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {steps.map((s, i) => {
            const isMarked = i === reached;
            return (
              <li
                key={s.key}
                aria-current={isMarked ? 'step' : undefined}
                className="flex flex-col items-center gap-1 text-center"
              >
                {s.state === 'done' ? (
                  <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Check className="size-[15px]" strokeWidth={3} aria-hidden="true" />
                  </span>
                ) : s.state === 'current' ? (
                  <span className="grid size-7 place-items-center rounded-full border-[3px] border-primary bg-card">
                    <span className="size-2.5 rounded-full bg-primary" />
                  </span>
                ) : (
                  <span className="size-7 rounded-full border-2 border-muted-foreground bg-card" />
                )}
                <span
                  className={`text-xs leading-snug ${
                    isMarked ? 'font-bold text-primary' : s.state === 'upcoming' ? 'font-semibold text-muted-foreground' : 'font-semibold text-foreground'
                  }`}
                >
                  {s.label}
                </span>
                {s.caption && (
                  <span className={`text-[11.5px] leading-snug ${isMarked ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>
                    {s.caption}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      {footnote && (
        <p className="mx-1.5 flex items-center gap-2 border-t border-border/60 pt-3 text-[13px] leading-snug text-muted-foreground">
          <FootIcon className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
          <span>{footnote}</span>
        </p>
      )}
    </section>
  );
}
