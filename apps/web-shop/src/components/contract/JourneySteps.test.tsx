import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { contract } from '@/test/portal-fixtures';
import { JourneySteps } from './JourneySteps';

describe('JourneySteps (กระดาน 4)', () => {
  it('ขั้นที่เสร็จแล้วอ่านว่า "(เสร็จแล้ว)" · ขั้นปัจจุบันมี aria-current · ขั้นถัดไปบอกงวดที่เหลือ', () => {
    render(<JourneySteps journey={contract().journey} />);
    const list = screen.getByRole('list', { name: 'สถานะของสัญญา' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(screen.getByText('เช็คเครดิต (เสร็จแล้ว)')).toBeInTheDocument();
    expect(screen.getByText('เครดิตผ่าน (เสร็จแล้ว)')).toBeInTheDocument();
    expect(items[2]).toHaveAttribute('aria-current', 'step');
    expect(items[2]).toHaveTextContent('กำลังผ่อน');
    expect(items[3]).toHaveTextContent('ผ่อนหมด');
    expect(items[3]).toHaveTextContent('อีก 8 งวด');
  });

  it('สัญญาเก่าไม่มีใบเครดิต = เริ่มที่ "กำลังผ่อน"', () => {
    render(<JourneySteps journey={{ ...contract().journey, credit: null }} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
