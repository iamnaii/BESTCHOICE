import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import api from '@/lib/api';
import { GoodsReceivingModal } from './GoodsReceivingModal';
import type { PurchaseOrder, ReceivingUnitForm } from '../types';
import { defaultChecklist, defectReasonOptions } from '../constants';
import { receivingUnitsEdited } from '../receiving-price.util';
import { emptyAnglePhotos } from '@/constants/photo-angles';
import { formatDateShort } from '@/utils/formatters';
import { defaultSupplierDoc, type SupplierDocForm } from '../supplier-doc.util';

vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }));
// ช่องวันที่จริง (วว/ดด/ปปปป พ.ศ.) อ่านอย่างเดียว + ปฏิทิน — แทนด้วย <input> ที่รับ ISO ตรง ๆ (ส่ง id/aria-* ต่อให้หาด้วยป้ายได้)
vi.mock('@/components/ui/ThaiDateInput', () => ({
  default: ({
    value,
    onChange,
    className: _className,
    ...rest
  }: {
    value: string;
    onChange: (e: { target: { value: string } }) => void;
    className?: string;
    [key: string]: unknown;
  }) => <input {...rest} value={value} onChange={(e) => onChange({ target: { value: e.target.value } })} />,
}));
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));
// ราคากลาง: ไม่พบรุ่น (ราคาที่ PO ใส่มาคงไว้) · ตัวตรวจเลขซ้ำ/งวดปิดของช่องเอกสาร (ข3): ไม่ซ้ำ งวดเปิด
vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn((url: string) =>
      Promise.resolve({
        data: url.startsWith('/pricing-templates/lookup')
          ? null
          : { duplicates: [], periodClosed: false },
      }),
    ),
  },
}));

const po = {
  id: 'po-1',
  poNumber: 'PO-2026-09-006',
  supplier: {
    id: 's1',
    name: 'บริษัท ไอเดียโมบาย จำกัด',
    contactName: null,
    phone: '',
    hasVat: false,
  },
  items: [],
} as unknown as PurchaseOrder;

// the same shape openReceiveModal seeds: phones undecided, accessories counted as received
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
/** ทุกชิ้นกรอกครบแล้ว — เหลือแค่เอกสารจากผู้จัดจำหน่าย */
const completedUnits = (): ReceivingUnitForm[] => [
  seed({
    imeiSerial: '356000000090601',
    serialNumber: 'QASN0906A',
    status: 'PASS',
    deviceOrigin: 'THAI',
  }),
  seed({
    label: 'Apple iPhone 17 Pro Deep Blue 256GB #2',
    imeiSerial: '356000000090602',
    serialNumber: 'QASN0906B',
    status: 'PASS',
    deviceOrigin: 'THAI',
  }),
  seed({
    ...usedPhone,
    imeiSerial: '356000000090603',
    serialNumber: 'QASN0906C',
    status: 'PASS',
    deviceOrigin: 'IMPORTED',
    batteryHealth: '88',
    warrantyExpired: true,
  }),
  seed({ ...accessory(1), sellingPrice: '590' }),
  seed({ ...accessory(2), sellingPrice: '590' }),
];

function Harness(props: Parameters<typeof HarnessInner>[0]) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <HarnessInner {...props} />
    </QueryClientProvider>
  );
}

function HarnessInner({
  onClose = vi.fn(),
  confirmClose,
  handle = vi.fn(),
  units: start = initialUnits(),
}: {
  onClose?: () => void;
  confirmClose?: (proceed: () => void) => void;
  handle?: () => void;
  units?: ReceivingUnitForm[];
}) {
  const [units, setUnits] = useState<ReceivingUnitForm[]>(start);
  const [notes, setNotes] = useState('');
  const [doc, setDoc] = useState<SupplierDocForm>(defaultSupplierDoc(false));
  return (
    <GoodsReceivingModal
      isOpen
      onClose={onClose}
      selectedPO={po}
      receivingUnits={units}
      setReceivingUnits={setUnits}
      receivingNotes={notes}
      setReceivingNotes={setNotes}
      receivingSupplierDoc={doc}
      setReceivingSupplierDoc={setDoc}
      goodsReceivingMutation={{ isPending: false } as never}
      handleGoodsReceiving={handle}
      confirmClose={confirmClose}
    />
  );
}

const enter = (el: HTMLElement) => fireEvent.keyDown(el, { key: 'Enter' });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const row = (idx: number) => document.querySelector(`[data-row="${idx}"]`) as HTMLElement;
const gaps = () => screen.getByTestId('receiving-gaps');
/** ให้คำค้นราคากลางตอบกลับก่อน (ระบบเติม/จำกุญแจหลังเปิดหน้า) */
const settleTemplates = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

beforeEach(() => {
  vi.mocked(toast.error).mockClear();
  vi.mocked(api.get).mockClear();
});

describe('GoodsReceivingModal — ตรวจรับเป็นตารางเดียว', () => {
  it('เปิดเป็นหน้ารับสินค้าของ PO พร้อมตารางทุกชิ้น และแถบบอกว่ายังขาดอะไร', () => {
    render(<Harness />);
    expect(screen.getByRole('dialog', { name: 'รับสินค้า' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'รับสินค้า' })).toBeInTheDocument();
    expect(screen.getByText('PO-2026-09-006')).toBeInTheDocument();
    expect(screen.getByText('บริษัท ไอเดียโมบาย จำกัด · 5 ชิ้น')).toBeInTheDocument();
    for (const name of ['IMEI *', 'ซีเรียล *', 'ผลตรวจ *', 'เงินสด *', 'ผ่อน BESTCHOICE *']) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
    }
    // เครื่องที่ยังไม่สแกน 3 แถว + อุปกรณ์ยังไม่มีราคา
    expect(screen.getAllByRole('button', { name: 'ยังไม่สแกน' })).toHaveLength(3);
    expect(gaps()).toHaveTextContent('เครื่องที่ 1 ยังไม่สแกน');
    expect(gaps()).toHaveTextContent('+1');
    expect(screen.getByTestId('receiving-tally')).toHaveTextContent(
      'ผ่าน 0 · ไม่ผ่าน 0 · อุปกรณ์ 2/2',
    );
    expect(screen.getByRole('button', { name: 'ยืนยันรับสินค้า 5 ชิ้น' })).toBeEnabled();
    expect(screen.getByTestId('receiving-po-section')).toBeInTheDocument();
  });

  it('สแกน IMEI → Enter → ซีเรียล → Enter = ผ่านเอง แล้วไปเครื่องถัดไป', () => {
    render(<Harness />);
    fireEvent.click(screen.getAllByRole('button', { name: 'ยังไม่สแกน' })[0]);
    const imei = screen.getByLabelText('IMEI เครื่องที่ 1');
    expect(document.activeElement).toBe(imei);
    type(imei, '356000000090601');
    enter(imei);
    const serial = screen.getByLabelText('ซีเรียลเครื่องที่ 1');
    expect(document.activeElement).toBe(serial);
    type(serial, 'QASN0906A');
    enter(serial);

    // ผ่านเองแล้ว — ต่อด้วย ไทย/นอก (บังคับทีละเครื่อง เจ้าของ 4/12) ก่อนไปเครื่องถัดไป
    const origin = within(
      screen.getByRole('group', { name: 'เครื่องที่ 1 เครื่องไทย หรือ เครื่องนอก' }),
    );
    expect(document.activeElement).toBe(origin.getByRole('button', { name: 'ไทย' }));
    expect(gaps()).toHaveTextContent('เครื่องที่ 1 ไทย/นอก');
    expect(within(row(0)).getByText('ต้องเลือก')).toBeInTheDocument();
    fireEvent.click(origin.getByRole('button', { name: 'ไทย' }));

    const first = within(row(0));
    expect(first.getByRole('button', { name: 'เครื่องไทย · กดเพื่อเปลี่ยน' })).toBeInTheDocument();
    expect(first.getByRole('button', { name: 'แก้ IMEI 356000000090601' })).toBeInTheDocument();
    expect(first.getByRole('button', { name: 'แก้ซีเรียล QASN0906A' })).toBeInTheDocument();
    expect(first.getByRole('button', { name: 'ผ่าน · กดเพื่อเปลี่ยน' })).toBeInTheDocument();
    expect(
      first.getByRole('button', { name: 'ราคาเงินสด 45,900 บาท · กดเพื่อแก้' }),
    ).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByLabelText('IMEI เครื่องที่ 2'));
    expect(screen.getByTestId('receiving-tally')).toHaveTextContent('ผ่าน 1 · ไม่ผ่าน 0');
    expect(gaps()).not.toHaveTextContent('เครื่องที่ 1');
  });

  it('ช่องที่เปิดเพราะยังขาดไม่หายกลางการพิมพ์ (เครื่องสแกนส่งทีละตัวอักษร)', () => {
    render(<Harness />);
    fireEvent.click(screen.getAllByRole('button', { name: 'ยังไม่สแกน' })[0]);
    const imei = screen.getByLabelText('IMEI เครื่องที่ 1');
    type(imei, '356000000090601');
    enter(imei);
    const serial = screen.getByLabelText('ซีเรียลเครื่องที่ 1');
    let typed = '';
    for (const ch of 'QASN0906A') {
      typed += ch;
      type(serial, typed);
      // ช่องเดิมยังอยู่และยังโฟกัส — เดิมกลายเป็นตัวหนังสือทันทีที่พิมพ์ตัวแรก Enter จึงหายไปไหนไม่รู้
      expect(serial).toBeInTheDocument();
      expect(document.activeElement).toBe(serial);
    }
    enter(serial);
    expect(
      within(row(0)).getByRole('button', { name: 'ผ่าน · กดเพื่อเปลี่ยน' }),
    ).toBeInTheDocument();
  });

  it('ไม่ผ่าน = เลือกข้อที่ไม่ผ่าน (ไม่ต้องติ๊กข้อที่ผ่าน)', () => {
    render(<Harness />);
    fireEvent.click(screen.getAllByRole('button', { name: 'ยังไม่สแกน' })[0]);
    type(screen.getByLabelText('IMEI เครื่องที่ 1'), '356000000090777');
    type(screen.getByLabelText('ซีเรียลเครื่องที่ 1'), 'QASN0906C');
    fireEvent.click(
      within(screen.getByRole('group', { name: 'ผลตรวจเครื่องที่ 1' })).getByRole('button', {
        name: 'ไม่ผ่าน',
      }),
    );
    expect(screen.getByText('อะไรไม่ผ่าน')).toBeInTheDocument();
    expect(gaps()).toHaveTextContent('เครื่องที่ 1 ข้อที่ไม่ผ่าน');

    const chip = screen.getByRole('button', { name: 'จอแตก / มีรอย' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(gaps()).not.toHaveTextContent('เครื่องที่ 1');
    expect(screen.getByTestId('receiving-tally')).toHaveTextContent('ผ่าน 0 · ไม่ผ่าน 1');
  });

  it('มือสองต้องกรอกแบต % และประกันศูนย์ ก่อนนับว่าครบ', async () => {
    render(<Harness />);
    fireEvent.click(screen.getAllByRole('button', { name: 'ยังไม่สแกน' })[2]);
    const imei = screen.getByLabelText('IMEI เครื่องที่ 3');
    type(imei, '356000000090603');
    enter(imei);
    const serial = screen.getByLabelText('ซีเรียลเครื่องที่ 3');
    type(serial, 'QASN0906C');
    enter(serial);
    expect(gaps()).toHaveTextContent('เครื่องที่ 3 แบต % · ไทย/นอก · ประกันศูนย์');

    const battery = screen.getByLabelText('แบตเตอรี่ % เครื่องที่ 3');
    expect(document.activeElement).toBe(battery);
    type(battery, '88');
    enter(battery);
    expect(gaps()).toHaveTextContent('เครื่องที่ 3 ไทย/นอก · ประกันศูนย์');

    const origin = within(
      screen.getByRole('group', { name: 'เครื่องที่ 3 เครื่องไทย หรือ เครื่องนอก' }),
    );
    expect(document.activeElement).toBe(origin.getByRole('button', { name: 'ไทย' }));
    fireEvent.click(origin.getByRole('button', { name: 'นอก' }));
    expect(gaps()).toHaveTextContent('เครื่องที่ 3 ประกันศูนย์');
    expect(gaps()).not.toHaveTextContent('เครื่องที่ 3 ไทย/นอก');

    fireEvent.click(
      within(screen.getByRole('group', { name: 'ประกันศูนย์เครื่องที่ 3' })).getByRole('button', {
        name: 'หมดแล้ว',
      }),
    );
    await settleTemplates();
    expect(gaps()).not.toHaveTextContent('เครื่องที่ 3');
    // ราคากลางไม่พบรุ่น — ราคาที่ใบสั่งซื้อใส่มาคงไว้
    expect(
      within(row(2)).getByRole('button', { name: 'ราคาเงินสด 17,900 บาท · กดเพื่อแก้' }),
    ).toBeInTheDocument();
  });

  it('อุปกรณ์เสริม: นับจำนวนที่รับได้ ใส่ราคาต่อชิ้น และของขาดต้องบอกสาเหตุ', () => {
    // เครื่องครบแล้ว เหลือแต่อุปกรณ์ที่ยังไม่มีราคา (แถบ "ยังขาด" โชว์ 3 รายการแรก)
    const units = completedUnits().map((u) =>
      u.category === 'ACCESSORY' ? { ...u, sellingPrice: '' } : u,
    );
    render(<Harness units={units} />);
    expect(screen.getByRole('button', { name: /^เคส Spigen ราคา$/ })).toBeInTheDocument();

    // แถวยังไม่ถูกเลือก แต่ช่องราคาเปิดอยู่เพราะยังขาด — พิมพ์ทีละตัวแล้วช่องต้องไม่ปิดกลางทาง
    const price = screen.getByLabelText('ราคาเงินสดต่อชิ้น');
    act(() => price.focus());
    for (const v of ['5', '59', '590']) {
      type(price, v);
      expect(price).toBeInTheDocument();
      expect(document.activeElement).toBe(price);
    }
    expect(screen.queryByRole('button', { name: /^เคส Spigen/ })).toBeNull();

    // ตัวเพิ่ม/ลดจำนวนอยู่ในแถวที่เลือกเท่านั้น — กดลูกศรเพื่อเลือกแถว
    fireEvent.click(screen.getByRole('button', { name: 'แก้จำนวนที่รับได้' }));
    fireEvent.click(screen.getByRole('button', { name: 'ลดจำนวนที่รับได้' }));
    expect(screen.getByTestId('receiving-tally')).toHaveTextContent('อุปกรณ์ 1/2');
    expect(screen.getByRole('button', { name: /^เคส Spigen สาเหตุที่ขาด$/ })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/สาเหตุที่ขาด/), {
      target: { value: defectReasonOptions[0].value },
    });
    expect(screen.queryByRole('button', { name: /^เคส Spigen/ })).toBeNull();
  });

  it('กดยืนยันตอนยังกรอกไม่ครบ = บอกแถวแรกที่ขาด ไม่ส่ง', () => {
    const handle = vi.fn();
    render(<Harness handle={handle} />);
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันรับสินค้า 5 ชิ้น' }));
    expect(toast.error).toHaveBeenCalledWith('ยังกรอกไม่ครบ 4 แถว — เครื่องที่ 1 ยังไม่สแกน');
    expect(handle).not.toHaveBeenCalled();
  });

  it('ครบทุกชิ้นแล้ว: ต้องกรอกเอกสารจากผู้จัดจำหน่ายก่อน แล้วจึงส่ง', () => {
    const handle = vi.fn();
    render(<Harness handle={handle} units={completedUnits()} />);
    expect(screen.getByText('ตรวจครบทุกชิ้นแล้ว')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'ใบส่งของ / ใบแจ้งหนี้' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันรับสินค้า 5 ชิ้น' }));
    expect(handle).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
    expect(screen.getByText('กรุณากรอกเลขที่เอกสาร')).toBeInTheDocument();
    expect(screen.getByText('กรุณาเลือกวันที่ในเอกสาร')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('เลขที่เอกสาร'), { target: { value: 'DN-0906' } });
    fireEvent.change(screen.getByLabelText('วันที่ในเอกสาร'), {
      target: { value: '2026-09-28' },
    });
    expect(
      screen.getByText(`${formatDateShort(new Date(2026, 8, 28))} (ตามเอกสาร)`),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันรับสินค้า 5 ชิ้น' }));
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('ปิดหน้า: ยังไม่ได้กรอกอะไร = ปิดเลย แม้ราคากลางเพิ่งตอบกลับ · กรอกแล้ว = ถามก่อน', async () => {
    const onClose = vi.fn();
    const confirmClose = vi.fn();
    render(<Harness onClose={onClose} confirmClose={confirmClose} />);
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith(expect.stringMatching(/^\/pricing-templates\/lookup/)),
    );
    await settleTemplates();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: 'ยังไม่สแกน' })[0]);
    type(screen.getByLabelText('IMEI เครื่องที่ 1'), '3560');
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'ปิด' }));
    fireEvent.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    expect(confirmClose).toHaveBeenCalledTimes(3);
    expect(confirmClose).toHaveBeenLastCalledWith(onClose);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('receivingUnitsEdited', () => {
  it('เทียบกับตอนเปิดหน้า — ราคาที่ระบบเติมเองไม่นับ ส่วนที่คนแก้นับทุกอย่าง', () => {
    const baseline = initialUnits();
    expect(receivingUnitsEdited(initialUnits(), baseline)).toBe(false);
    expect(receivingUnitsEdited(initialUnits(), null)).toBe(false);

    // ราคากลางตอบกลับ: จำกุญแจ + เติมช่องที่ว่าง (GFIN) — ยังไม่มีใครแก้อะไร
    const templated = initialUnits().map((u) =>
      u.category === 'PHONE_NEW'
        ? {
            ...u,
            financePrice: '52900',
            templatePrices: { cash: '45900', bc: '49900', finance: '52900' },
            templateKey: 'brand=Apple',
          }
        : u,
    );
    expect(receivingUnitsEdited(templated, baseline)).toBe(false);

    const priced = initialUnits();
    priced[3] = { ...priced[3], sellingPrice: '590' };
    expect(receivingUnitsEdited(priced, baseline)).toBe(true);
    const typedOver = templated.slice();
    typedOver[0] = { ...typedOver[0], sellingPrice: '44900' };
    expect(receivingUnitsEdited(typedOver, baseline)).toBe(true);
    const decided = initialUnits();
    decided[0] = { ...decided[0], status: 'PASS' };
    expect(receivingUnitsEdited(decided, baseline)).toBe(true);
    expect(receivingUnitsEdited(initialUnits().slice(1), baseline)).toBe(true);
  });
});
