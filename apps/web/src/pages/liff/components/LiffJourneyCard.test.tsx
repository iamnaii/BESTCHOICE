import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { LiffContractJourney } from '@installment/shared';
import LiffJourneyCard from './LiffJourneyCard';

const journey: LiffContractJourney = {
  credit: { checkedAt: '2026-11-25T05:00:00.000Z', approvedAt: '2026-11-26T05:00:00.000Z' },
  startedAt: '2026-11-27T05:00:00.000Z',
  finishedAt: null,
  finishKind: null,
  remainingInstallments: 12,
  scheduledEndDate: '2027-11-27T05:00:00.000Z',
};

describe('LiffJourneyCard', () => {
  it('หัวข้อ + รายการลำดับ 4 จุด · จุดปัจจุบันมี aria-current="step" · บรรทัดล่างบอกวันผ่อนหมด', () => {
    render(<LiffJourneyCard journey={journey} totalMonths={12} />);
    const card = screen.getByRole('region', { name: 'สถานะของคุณ' });
    const items = within(card).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[2]).toHaveAttribute('aria-current', 'step');
    expect(items[2]).toHaveTextContent('กำลังผ่อน');
    expect(items[2]).toHaveTextContent('ตอนนี้');
    expect(items[3]).toHaveTextContent('อีก 12 งวด');
    expect(card).toHaveTextContent(/ชำระตรงตามกำหนด จะผ่อนหมดวันที่ 27 พ\.ย\. 25(69|70)/);
  });

  it('สัญญาเก่า = 2 จุด', () => {
    render(<LiffJourneyCard journey={{ ...journey, credit: null }} totalMonths={10} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
