import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { ProductSelectStep } from './ProductSelectStep';
import type { Product } from '../types';

const mobile = vi.hoisted(() => ({ value: false }));
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => mobile.value }));

function phone(id: string, overrides: Partial<Product> = {}): Product {
  return {
    id,
    name: `Apple ${id}`,
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    category: 'PHONE_USED',
    status: 'IN_STOCK',
    storage: '128GB',
    color: 'Black',
    imeiSerial: `35678900000${id.padStart(4, '0')}`,
    batteryHealth: 88,
    deviceOrigin: 'THAI',
    shopWarrantyDays: 60,
    branchId: 'b1',
    branch: { id: 'b1', name: 'สาขาลพบุรี' },
    installmentPrice: '12900',
    cashPrice: '11500',
    prices: [],
    ...overrides,
  };
}

const stock = [
  phone('0417', { color: 'Pink', batteryHealth: 86 }),
  phone('5523', { model: 'iPhone 16 Pro Max', storage: '256GB', batteryHealth: 91, installmentPrice: '32900', cashPrice: '29900' }),
  phone('7001', { category: 'PHONE_NEW', batteryHealth: null, color: 'สีดำ' }),
];

function Harness(props: { products?: Product[]; onNext?: () => void; loading?: boolean; error?: boolean; onRetry?: () => void; initialSelected?: Product | null }) {
  const [search, setSearch] = useState('');
  const [origin, setOrigin] = useState('');
  const [selected, setSelected] = useState<Product | null>(props.initialSelected ?? null);
  return (
    <ProductSelectStep
      products={props.products ?? stock}
      productSearch={search}
      setProductSearch={setSearch}
      deviceOrigin={origin}
      setDeviceOrigin={setOrigin}
      selectedProduct={selected}
      setSelectedProduct={setSelected}
      onNext={props.onNext ?? vi.fn()}
      loading={props.loading}
      error={props.error}
      onRetry={props.onRetry}
    />
  );
}

const nextButton = () => screen.getByRole('button', { name: /ถัดไป: เลือกลูกค้า/ });
const radios = () => within(screen.getByRole('radiogroup', { name: 'เครื่องพร้อมขาย' })).getAllByRole('radio');

beforeEach(() => {
  mobile.value = false;
});

describe('ProductSelectStep — แบบ ก ตารางเดียว', () => {
  it('เรียงรุ่นใหม่ก่อน · มือ 1 ก่อนมือ 2 ในรุ่นเดียวกัน · หัวกลุ่มบอกจำนวนเครื่อง', () => {
    render(<Harness />);
    expect(radios().map((radio) => radio.getAttribute('aria-label'))).toEqual([
      expect.stringContaining('iPhone 16 Pro Max 256GB'),
      expect.stringContaining('มือ 1'),
      expect.stringContaining('สีชมพู'),
    ]);
    expect(screen.getAllByText('1 เครื่อง')).toHaveLength(3);
    // สีสองบรรทัด: ชื่ออังกฤษ / (ชื่อไทย) — ไม่ตัดกลางวงเล็บ
    expect(screen.getByText('Pink')).toBeVisible();
    expect(screen.getByText('(สีชมพู)')).toBeVisible();
  });

  it('ยังไม่เลือก = ปุ่มถัดไปกดไม่ได้ · เลือกแถวแล้วแถบล่างโชว์เครื่องและราคาผ่อน · กดถัดไปได้', () => {
    const onNext = vi.fn();
    render(<Harness onNext={onNext} />);
    expect(nextButton()).toBeDisabled();
    expect(screen.getByText('ยังไม่ได้เลือกเครื่อง')).toBeVisible();

    fireEvent.click(radios()[0]);
    expect(radios()[0]).toBeChecked();
    expect(screen.getByText('iPhone 16 Pro Max 256GB · Black (สีดำ)')).toBeVisible();
    expect(screen.getByText(/มือ 2 · แบต 91% · เครื่องไทย · IMEI •• 5523/)).toBeVisible();
    expect(screen.getByText('฿32,900')).toBeVisible();
    // แถวที่เลือกขยาย: IMEI เต็ม + สาขา (ชื่อขึ้นต้น "สาขา" อยู่แล้ว ไม่เติมป้ายซ้ำ)
    expect(screen.getByText('356789000005523')).toBeVisible();
    expect(screen.getByText('สาขาลพบุรี').parentElement).toHaveTextContent(/^สาขาลพบุรี$/);

    fireEvent.click(nextButton());
    expect(onNext).toHaveBeenCalledOnce();
  });

  it('ชิปสภาพกรองรายการและบอกจำนวน · แท็บเล็ตไม่ขึ้นเมื่อไม่มี', () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'ทั้งหมด 3' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /แท็บเล็ต/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'มือ 1 1' }));
    expect(radios()).toHaveLength(1);
    expect(radios()[0]).toHaveAttribute('aria-label', expect.stringContaining('มือ 1'));
  });

  it('ค้นด้วยชื่อสีไทยและ IMEI 4 ตัวท้าย · ไม่พบ = ปุ่มล้างคำค้นและตัวกรอง', () => {
    render(<Harness />);
    const search = screen.getByLabelText('ค้นหาเครื่อง');
    fireEvent.change(search, { target: { value: 'ชมพู' } });
    expect(radios()).toHaveLength(1);
    fireEvent.change(search, { target: { value: '5523' } });
    expect(radios()[0]).toHaveAttribute('aria-label', expect.stringContaining('iPhone 16 Pro Max'));
    fireEvent.change(search, { target: { value: 'galaxy' } });
    expect(screen.getByText('ไม่พบเครื่องพร้อมขายที่ตรงกับ “galaxy”')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'ล้างคำค้นและตัวกรอง' }));
    expect(search).toHaveValue('');
    expect(radios()).toHaveLength(3);
  });

  it('ดับเบิลคลิกแถว = เลือกแล้วไปขั้นถัดไป', () => {
    const onNext = vi.fn();
    render(<Harness onNext={onNext} />);
    fireEvent.doubleClick(radios()[1].closest('label')!);
    expect(radios()[1]).toBeChecked();
    expect(onNext).toHaveBeenCalledOnce();
  });

  it('กำลังโหลด = โครงตาราง · โหลดล้ม = กล่องแจ้ง + ลองใหม่', () => {
    const { rerender } = render(<Harness loading />);
    expect(screen.getByRole('status')).toHaveTextContent('กำลังโหลดเครื่องพร้อมขาย');
    const onRetry = vi.fn();
    rerender(<Harness error onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('โหลดรายการเครื่องไม่สำเร็จ');
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('ไม่มีราคาผ่อน = แถบล่างบอกว่าใช้ราคาเงินสด', () => {
    render(<Harness products={[phone('9001', { installmentPrice: null })]} />);
    fireEvent.click(radios()[0]);
    expect(screen.getByText('ราคาเงินสด')).toBeVisible();
    expect(screen.getByText('฿11,500')).toBeVisible();
  });

  it('จอมือถือ: รายการ 2 บรรทัด หัวกลุ่มบอกรุ่น จำนวน และสภาพ', () => {
    mobile.value = true;
    render(<Harness />);
    expect(screen.getByText('iPhone 16 Pro Max 256GB')).toBeVisible();
    expect(screen.getAllByText('1 เครื่อง · มือ 2')).toHaveLength(2);
    expect(screen.getAllByText('สด 11,500')).toHaveLength(2);
    // แบตอยู่บรรทัดสอง — ชื่อสียาวดันหลุดไม่ได้
    expect(screen.getByText(/^แบต 86% · เครื่องไทย · ประกันร้าน 60 วัน · ••0417$/)).toBeVisible();
    expect(radios()).toHaveLength(3);
  });
});
