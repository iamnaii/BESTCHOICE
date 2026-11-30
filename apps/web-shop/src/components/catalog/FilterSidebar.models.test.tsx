import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FilterSidebar, type CatalogFilters, type ModelOption } from './FilterSidebar';

const MODELS: ModelOption[] = [
  { model: 'iPhone 17 Pro', count: 2, newCount: 2, usedCount: 0 },
  { model: 'iPhone 16', count: 4, newCount: 1, usedCount: 3 },
];

function options(filters: CatalogFilters) {
  render(<FilterSidebar filters={filters} onChange={vi.fn()} models={MODELS} />);
  const select = screen.getByLabelText('รุ่น');
  return within(select)
    .getAllByRole('option')
    .map((o) => o.textContent);
}

describe('ดรอปดาวน์รุ่นตามประเภทเครื่อง (เจ้าของ 2026-11-30)', () => {
  it('ไม่เลือกประเภท → ทุกรุ่น ตัวเลขรวม', () => {
    expect(options({})).toEqual(['ทุกรุ่น', 'iPhone 17 Pro (2)', 'iPhone 16 (4)']);
  });

  it('มือ 2 → เฉพาะรุ่นที่มีมือ 2 ตัวเลขนับมือ 2', () => {
    expect(options({ condition: 'USED' })).toEqual(['ทุกรุ่น', 'iPhone 16 (3)']);
  });

  it('รุ่นที่เลือกหมดทั้งร้าน → ดรอปดาวน์ยังแสดงรุ่นนั้น (0) ไม่ตกเป็น "ทุกรุ่น"', () => {
    expect(options({ model: 'iPhone 12' })).toContain('iPhone 12 (0)');
    const select = screen.getByLabelText('รุ่น') as HTMLSelectElement;
    expect(select.value).toBe('iPhone 12');
  });

  it('มือ 1 → ตัวเลขนับมือ 1', () => {
    expect(options({ condition: 'NEW' })).toEqual([
      'ทุกรุ่น',
      'iPhone 17 Pro (2)',
      'iPhone 16 (1)',
    ]);
  });
});

describe('ไม่มีตัวกรองเครื่องไทย / เครื่องนอก (เจ้าของ 2026-11-30 — ร้านขายแต่เครื่องไทย)', () => {
  it('ไม่มีกลุ่มปุ่มและไม่มีคำว่าเครื่องไทย/เครื่องนอกในแถบตัวกรอง', () => {
    render(<FilterSidebar filters={{}} onChange={vi.fn()} models={MODELS} />);
    expect(
      screen.queryByRole('group', { name: 'เครื่องไทย / เครื่องนอก' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('เครื่องไทย')).not.toBeInTheDocument();
    expect(screen.queryByText('เครื่องนอก')).not.toBeInTheDocument();
  });

  it('ลิงก์เก่าที่มี deviceOrigin → ยังนับว่ามีตัวกรอง (ปุ่มล้างขึ้น)', () => {
    render(
      <FilterSidebar filters={{ deviceOrigin: 'IMPORTED' }} onChange={vi.fn()} models={MODELS} />,
    );
    expect(screen.getByRole('button', { name: 'ล้างตัวกรองทั้งหมด' })).toBeInTheDocument();
  });
});
