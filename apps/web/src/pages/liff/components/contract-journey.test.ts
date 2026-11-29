import { describe, expect, it } from 'vitest';
import type { LiffContractJourney } from '@installment/shared';
import { journeyFootnote, journeyProgressIndex, journeySteps } from './contract-journey';

const fmt = (iso: string) => iso.slice(0, 10);
const active: LiffContractJourney = {
  credit: { checkedAt: '2026-11-25T05:00:00.000Z', approvedAt: '2026-11-26T05:00:00.000Z' },
  startedAt: '2026-11-27T03:00:00.000Z',
  finishedAt: null,
  finishKind: null,
  remainingInstallments: 12,
  scheduledEndDate: '2027-11-27T05:00:00.000Z',
};

describe('journeySteps', () => {
  it('ผ่อนอยู่ = 4 จุด · สองจุดแรกผ่านแล้วพร้อมวันที่ · กำลังผ่อน = ตอนนี้ · ผ่อนหมด = อีก N งวด', () => {
    const steps = journeySteps(active, fmt);
    expect(steps.map((s) => [s.label, s.state, s.caption])).toEqual([
      ['เช็คเครดิต', 'done', '2026-11-25'],
      ['เครดิตผ่าน', 'done', '2026-11-26'],
      ['กำลังผ่อน', 'current', 'ตอนนี้'],
      ['ผ่อนหมด', 'upcoming', 'อีก 12 งวด'],
    ]);
    expect(journeyProgressIndex(steps)).toBe(2);
  });

  it('สัญญาเก่าไม่มีใบอนุมัติ ⇒ เริ่มที่กำลังผ่อน (2 จุด)', () => {
    const steps = journeySteps({ ...active, credit: null, remainingInstallments: 3 }, fmt);
    expect(steps.map((s) => s.label)).toEqual(['กำลังผ่อน', 'ผ่อนหมด']);
    expect(journeyProgressIndex(steps)).toBe(0);
  });

  it('ผ่อนหมด ⇒ ทุกจุดผ่านแล้ว · จุดสุดท้ายมีวันที่ · ปิดก่อนกำหนดใช้คำว่า ปิดยอดแล้ว', () => {
    const done = { ...active, finishKind: 'COMPLETED' as const, finishedAt: '2027-11-10T05:00:00.000Z', remainingInstallments: 0 };
    const steps = journeySteps(done, fmt);
    expect(steps.every((s) => s.state === 'done')).toBe(true);
    expect(steps[2].caption).toBe('2026-11-27');
    expect(steps[3]).toMatchObject({ label: 'ผ่อนหมด', caption: '2027-11-10' });
    expect(journeyProgressIndex(steps)).toBe(3);
    expect(journeySteps({ ...done, finishKind: 'EARLY_PAYOFF' }, fmt)[3].label).toBe('ปิดยอดแล้ว');
  });
});

describe('journeyFootnote', () => {
  it('ผ่อนอยู่ ⇒ วันผ่อนหมดตามตาราง · ผ่อนหมด ⇒ กรรมสิทธิ์ · ไม่มีงวด ⇒ null', () => {
    expect(journeyFootnote(active, 12, fmt)).toBe('ชำระตรงตามกำหนด จะผ่อนหมดวันที่ 2027-11-27');
    expect(journeyFootnote({ ...active, finishKind: 'COMPLETED' }, 12, fmt)).toBe(
      'ผ่อนครบ 12 งวดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ',
    );
    expect(journeyFootnote({ ...active, finishKind: 'EARLY_PAYOFF' }, 12, fmt)).toBe(
      'ปิดยอดก่อนกำหนดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ',
    );
    expect(journeyFootnote({ ...active, scheduledEndDate: null }, 12, fmt)).toBeNull();
  });
});
