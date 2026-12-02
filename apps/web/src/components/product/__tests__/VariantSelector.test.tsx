import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { COLOR_THAI_NAMES } from '@installment/shared';
import { ColorSelector, IPHONE_COLORS } from '../VariantSelector';

// ป้ายตัวเลือกสี = "English (ไทย)" จากตารางกลาง COLOR_THAI_NAMES (คำตัดสินเจ้าของ 2 ธ.ค. 2569)
// · ค่าที่บันทึก (value) ยังเป็นชื่ออังกฤษเดิม
describe('ColorSelector — ป้ายสีจากตารางกลาง', () => {
  it('ทุกสีในตัวเลือกมีชื่อไทยในตารางกลาง และป้าย = "English (ไทย)"', () => {
    for (const c of IPHONE_COLORS) {
      expect(COLOR_THAI_NAMES[c.value], c.value).toBeTruthy();
      expect(c.label).toBe(`${c.value} (${COLOR_THAI_NAMES[c.value]})`);
    }
  });

  it('ปุ่มแสดง "Black (สีดำ)" แต่กดแล้วส่งค่า "Black"', () => {
    const onChange = vi.fn();
    render(<ColorSelector value="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Black (สีดำ)' }));
    expect(onChange).toHaveBeenCalledWith('Black');
    expect(screen.getByRole('button', { name: 'Natural Titanium (สีไทเทเนียม)' })).toBeInTheDocument();
  });

  it('ค่าที่เลือกอยู่ (อังกฤษ) ยังจับคู่ปุ่มได้ — ไม่ขึ้นเป็นสีพิมพ์เอง', () => {
    render(<ColorSelector value="Desert Titanium" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Desert Titanium (สีไทเทเนียมทะเลทราย)' }).className).toContain('border-primary');
    expect(screen.getByPlaceholderText('หรือพิมพ์สีเอง...').className).not.toContain('ring-2');
  });
});
