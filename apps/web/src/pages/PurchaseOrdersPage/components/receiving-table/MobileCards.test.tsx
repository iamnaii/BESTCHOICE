// ตรวจรับบนมือถือ — การ์ดละเครื่อง (แบบ ก ที่เจ้าของเลือก 3/12)
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReceivingUnitForm } from '../../types';
import { defaultChecklist, defectReasonOptions } from '../../constants';
import { emptyAnglePhotos } from '@/constants/photo-angles';
import { ReceivingTable } from './ReceivingTable';
import { ReceivingGapBar } from './ReceivingGapBar';

vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => true }));
// ราคากลาง: ไม่พบรุ่น (ราคาที่ PO ใส่มาคงไว้)
vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: null })) },
}));

const seed = (over: Partial<ReceivingUnitForm>): ReceivingUnitForm => ({
  poItemId: 'line-1',
  label: 'Apple iPhone 17 Pro Deep Blue 256GB #1',
  category: 'PHONE_NEW',
  brand: 'Apple',
  model: 'iPhone 17 Pro',
  color: 'Deep Blue',
  storage: '256GB',
  accessoryType: '',
  accessoryBrand: '',
  imeiSerial: '',
  serialNumber: '',
  status: '',
  rejectReason: '',
  defectReason: '',
  failedItems: [],
  batteryHealth: '',
  warrantyExpired: false,
  warrantyExpireDate: '',
  hasBox: true,
  checklist: defaultChecklist.map((c) => ({ ...c, passed: true, note: '' })),
  sellingPrice: '45900',
  installmentPrice: '49900',
  financePrice: '',
  photos: [],
  anglePhotos: emptyAnglePhotos(),
  costPrice: '42900',
  ...over,
});
const usedPhone: Partial<ReceivingUnitForm> = {
  poItemId: 'line-2',
  label: 'Apple iPhone 15 Black 128GB #1',
  category: 'PHONE_USED',
  model: 'iPhone 15',
  color: 'Black',
  storage: '128GB',
  warrantyExpired: null,
  sellingPrice: '17900',
  installmentPrice: '19900',
  costPrice: '14500',
};
const accessory = (n: number): Partial<ReceivingUnitForm> => ({
  poItemId: 'line-3',
  label: `เคส Spigen สำหรับ iPhone 17 Pro #${n}`,
  category: 'ACCESSORY',
  accessoryType: 'เคส',
  accessoryBrand: 'Spigen',
  model: 'iPhone 17 Pro',
  color: '',
  storage: '',
  status: 'PASS',
  sellingPrice: '',
  installmentPrice: '',
  costPrice: '350',
});
const initialUnits = (): ReceivingUnitForm[] => [
  seed({}),
  seed({ label: 'Apple iPhone 17 Pro Deep Blue 256GB #2' }),
  seed(usedPhone),
  seed(accessory(1)),
  seed(accessory(2)),
];

function Harness({ units: start = initialUnits() }: { units?: ReceivingUnitForm[] }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [units, setUnits] = useState<ReceivingUnitForm[]>(start);
  return (
    <QueryClientProvider client={client}>
      <ReceivingTable units={units} setUnits={setUnits} />
    </QueryClientProvider>
  );
}

const enter = (el: HTMLElement) => fireEvent.keyDown(el, { key: 'Enter' });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const card = (idx: number) => document.querySelector(`[data-row="${idx}"]`) as HTMLElement;
const settleTemplates = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const scanButtons = () => screen.getAllByRole('button', { name: /แตะเพื่อสแกน IMEI/ });

describe('ตรวจรับบนมือถือ — การ์ดละเครื่อง (แบบ ก)', () => {
  it('จอแคบเป็นการ์ดจัดกลุ่มตามรายการสั่ง ไม่ใช่ตาราง · ไม่มีปุ่มลัดคีย์บอร์ด', () => {
    render(<Harness />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: 'ปุ่มลัด' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'iPhone 17 Pro · 256GB' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'iPhone 15 · 128GB' })).toBeInTheDocument();
    // เครื่องที่ยังไม่สแกน 3 การ์ด — ปุ่มใหญ่ "แตะเพื่อสแกน IMEI"
    expect(scanButtons()).toHaveLength(3);
    // อุปกรณ์: รับเป็นจำนวน ไม่ต้องสแกน
    expect(screen.getByRole('group', { name: 'จำนวนที่รับได้' })).toHaveTextContent('2');
    expect(screen.getByText('· จากที่สั่ง 2')).toBeInTheDocument();
  });

  it('สแกน IMEI → Enter → ซีเรียล → Enter = ผ่านเอง การ์ดย่อ แล้วไปเครื่องถัดไป', () => {
    render(<Harness />);
    fireEvent.click(scanButtons()[0]);
    const imei = screen.getByLabelText('IMEI เครื่องที่ 1');
    expect(document.activeElement).toBe(imei);
    expect(imei).toHaveAttribute('inputmode', 'numeric');
    type(imei, '356000000090601');
    enter(imei);
    const serial = screen.getByLabelText('ซีเรียลเครื่องที่ 1');
    expect(document.activeElement).toBe(serial);
    type(serial, 'qasn0906a');
    enter(serial);

    // ผ่านเองแล้ว — การ์ดยังกางรอ ไทย/นอก (บังคับทีละเครื่อง เจ้าของ 4/12)
    const origin = within(
      screen.getByRole('group', { name: 'เครื่องที่ 1 เครื่องไทย หรือ เครื่องนอก' }),
    );
    expect(document.activeElement).toBe(origin.getByRole('button', { name: 'เครื่องไทย' }));
    expect(within(card(0)).getByText('ต้องเลือกก่อนบันทึก')).toBeInTheDocument();
    fireEvent.click(origin.getByRole('button', { name: 'เครื่องไทย' }));

    const first = within(card(0));
    expect(first.getByRole('button', { name: /^เครื่องที่ 1/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(first.getByText('เครื่องไทย')).toBeInTheDocument();
    expect(first.getByText('ผ่าน')).toBeInTheDocument();
    expect(first.getByText('QASN0906A')).toBeInTheDocument();
    expect(first.getByText('45,900')).toBeInTheDocument();
    expect(first.queryByLabelText('IMEI เครื่องที่ 1')).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('IMEI เครื่องที่ 2'));
  });

  it('แตะหัวการ์ดเพื่อกาง/ย่อ · การ์ดที่ครบแล้วกางมาเห็น IMEI เป็นกล่องอ่าน + ปุ่ม "แก้"', () => {
    const units = initialUnits();
    units[0] = {
      ...units[0],
      imeiSerial: '356000000090601',
      serialNumber: 'QASN0906A',
      status: 'PASS',
    };
    render(<Harness units={units} />);
    const head = within(card(0)).getByRole('button', { name: /^เครื่องที่ 1/ });
    expect(head).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(head);
    const open = within(card(0)).getByRole('button', { name: /^เครื่องที่ 1/ });
    expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(within(card(0)).queryByLabelText('IMEI เครื่องที่ 1')).toBeNull();
    expect(
      within(card(0)).getByRole('button', { name: 'แก้ IMEI และซีเรียลเครื่องที่ 1' }),
    ).toBeInTheDocument();
    expect(within(card(0)).getByLabelText('ราคาเงินสด เครื่องที่ 1')).toHaveValue('45,900');

    fireEvent.click(
      within(card(0)).getByRole('button', { name: 'แก้ IMEI และซีเรียลเครื่องที่ 1' }),
    );
    expect(document.activeElement).toBe(screen.getByLabelText('IMEI เครื่องที่ 1'));

    fireEvent.click(within(card(0)).getByRole('button', { name: /^เครื่องที่ 1/ }));
    expect(within(card(0)).getByRole('button', { name: /^เครื่องที่ 1/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('ไม่ผ่าน = เลือกข้อที่ไม่ผ่าน (หลายข้อได้) · ไม่ต้องกรอกแบต ประกัน ราคา', () => {
    render(<Harness />);
    fireEvent.click(scanButtons()[0]);
    const imei = screen.getByLabelText('IMEI เครื่องที่ 1');
    type(imei, '356000000090777');
    enter(imei);
    type(screen.getByLabelText('ซีเรียลเครื่องที่ 1'), 'QASN0906C');
    fireEvent.click(
      within(screen.getByRole('group', { name: 'ผลตรวจเครื่องที่ 1' })).getByRole('button', {
        name: 'ไม่ผ่าน',
      }),
    );
    expect(screen.getByText('อะไรไม่ผ่าน')).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่ได้เลือก/)).toBeInTheDocument();
    expect(screen.getByText(/ไม่ผ่าน = ไม่เข้าคลัง/)).toBeInTheDocument();
    expect(within(card(0)).queryByLabelText('ราคาเงินสด เครื่องที่ 1')).toBeNull();

    const chip = screen.getByRole('button', { name: 'จอแตก / มีรอย' });
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/เลือกแล้ว 1/)).toBeInTheDocument();

    // ย่อแล้วเห็นข้อที่ไม่ผ่าน + "ไม่เข้าคลัง"
    fireEvent.click(within(card(0)).getByRole('button', { name: /^เครื่องที่ 1/ }));
    expect(within(card(0)).getByText('จอแตก / มีรอย')).toBeInTheDocument();
    expect(within(card(0)).getByText('ไม่เข้าคลัง')).toBeInTheDocument();
  });

  it('มือสอง: แบต % + ประกันศูนย์ แล้วการ์ดย่อแสดงแบต ประกัน และ 3 ราคา', async () => {
    render(<Harness />);
    fireEvent.click(scanButtons()[2]);
    const imei = screen.getByLabelText('IMEI เครื่องที่ 3');
    type(imei, '356000000090603');
    enter(imei);
    const serial = screen.getByLabelText('ซีเรียลเครื่องที่ 3');
    type(serial, 'QASN0906C');
    enter(serial);

    const battery = screen.getByLabelText('แบตเตอรี่ % เครื่องที่ 3');
    expect(document.activeElement).toBe(battery);
    type(battery, '88');
    enter(battery);
    const origin = within(
      screen.getByRole('group', { name: 'เครื่องที่ 3 เครื่องไทย หรือ เครื่องนอก' }),
    );
    expect(document.activeElement).toBe(origin.getByRole('button', { name: 'เครื่องไทย' }));
    fireEvent.click(origin.getByRole('button', { name: 'เครื่องนอก' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'ประกันศูนย์เครื่องที่ 3' })).getByRole('button', {
        name: 'หมดแล้ว',
      }),
    );
    await settleTemplates();

    const used = within(card(2));
    expect(used.getByRole('button', { name: /^เครื่องที่ 3/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(used.getByText('เครื่องนอก')).toBeInTheDocument();
    expect(used.getByText('88%')).toBeInTheDocument();
    expect(used.getByText('หมดแล้ว')).toBeInTheDocument();
    expect(used.getByText('17,900')).toBeInTheDocument();
    expect(used.getByText('19,900')).toBeInTheDocument();
  });

  it('อุปกรณ์: ปุ่ม − + นับจำนวนที่รับได้ · ขาดต้องบอกสาเหตุ', () => {
    render(<Harness />);
    const price = screen.getByLabelText('ราคาเงินสดต่อชิ้น');
    act(() => price.focus());
    for (const v of ['5', '59', '590']) {
      type(price, v);
      expect(document.activeElement).toBe(price);
    }
    expect(screen.getByRole('button', { name: 'เพิ่มจำนวนที่รับได้' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'ลดจำนวนที่รับได้' }));
    expect(screen.getByRole('group', { name: 'จำนวนที่รับได้' })).toHaveTextContent('1');
    expect(screen.getByText('ขาด 1 ชิ้น')).toBeInTheDocument();

    const reason = screen.getByLabelText(/สาเหตุที่ขาด/);
    expect(reason).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(reason, { target: { value: defectReasonOptions[0].value } });
    expect(screen.getByLabelText(/สาเหตุที่ขาด/)).toHaveAttribute('aria-invalid', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'ลดจำนวนที่รับได้' }));
    // รับ 0 ชิ้น = ไม่ต้องใส่ราคา
    expect(screen.queryByLabelText('ราคาเงินสดต่อชิ้น')).toBeNull();
    expect(screen.getByRole('button', { name: 'ลดจำนวนที่รับได้' })).toBeDisabled();
  });
});

describe('ReceivingGapBar compact (แถบล่างบนมือถือ)', () => {
  it('บอกจำนวนที่ยังไม่ครบ + ลิงก์ "ไป…" รายการแรก', () => {
    const onGo = vi.fn();
    const gaps = [
      { idx: 2, field: 'battery' as const, text: 'เครื่องที่ 3 แบต %', target: 'เครื่องที่ 3' },
      { idx: 3, field: 'cash' as const, text: 'เคส Spigen ราคา', target: 'เคส Spigen' },
    ];
    render(<ReceivingGapBar gaps={gaps} onGo={onGo} compact />);
    expect(screen.getByTestId('receiving-gaps')).toHaveTextContent('ยังไม่ครบ 2');
    fireEvent.click(screen.getByRole('button', { name: 'ไปที่ เครื่องที่ 3 แบต %' }));
    expect(onGo).toHaveBeenCalledWith(gaps[0]);
  });
});
