import type { LiffContractJourney } from '@installment/shared';

export type JourneyStepState = 'done' | 'current' | 'upcoming';

export interface JourneyStep {
  key: 'CREDIT_CHECK' | 'CREDIT_APPROVED' | 'INSTALLING' | 'FINISHED';
  label: string;
  state: JourneyStepState;
  caption: string;
}

/** แถบ "สถานะของคุณ" (CRM ก้อน 2 · แบบหน้าจอที่เจ้าของอนุมัติ 29 พ.ย.) — สัญญาเก่าไม่มีใบอนุมัติเริ่มที่ "กำลังผ่อน" */
export function journeySteps(j: LiffContractJourney, fmt: (iso: string) => string): JourneyStep[] {
  const steps: JourneyStep[] = [];
  if (j.credit) {
    steps.push({ key: 'CREDIT_CHECK', label: 'เช็คเครดิต', state: 'done', caption: fmt(j.credit.checkedAt) });
    steps.push({ key: 'CREDIT_APPROVED', label: 'เครดิตผ่าน', state: 'done', caption: fmt(j.credit.approvedAt) });
  }
  if (j.finishKind) {
    steps.push({ key: 'INSTALLING', label: 'กำลังผ่อน', state: 'done', caption: fmt(j.startedAt) });
    steps.push({
      key: 'FINISHED',
      label: j.finishKind === 'EARLY_PAYOFF' ? 'ปิดยอดแล้ว' : 'ผ่อนหมด',
      state: 'done',
      caption: j.finishedAt ? fmt(j.finishedAt) : '',
    });
  } else {
    steps.push({ key: 'INSTALLING', label: 'กำลังผ่อน', state: 'current', caption: 'ตอนนี้' });
    steps.push({ key: 'FINISHED', label: 'ผ่อนหมด', state: 'upcoming', caption: `อีก ${j.remainingInstallments} งวด` });
  }
  return steps;
}

/** จุดที่เส้นสีเขียวไปถึง — จุดปัจจุบัน หรือจุดสุดท้ายเมื่อผ่านหมดแล้ว */
export function journeyProgressIndex(steps: JourneyStep[]): number {
  const current = steps.findIndex((s) => s.state === 'current');
  return current >= 0 ? current : steps.length - 1;
}

export function journeyFootnote(
  j: LiffContractJourney,
  totalMonths: number,
  fmt: (iso: string) => string,
): string | null {
  if (j.finishKind === 'COMPLETED') return `ผ่อนครบ ${totalMonths} งวดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ`;
  if (j.finishKind === 'EARLY_PAYOFF') return 'ปิดยอดก่อนกำหนดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ';
  if (j.scheduledEndDate) return `ชำระตรงตามกำหนด จะผ่อนหมดวันที่ ${fmt(j.scheduledEndDate)}`;
  return null;
}
