import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';

// role ของผู้ใช้ (vi.mock hoisted — อ้างผ่าน holder เหมือน RBAC component tests อื่นใน repo)
const authState = vi.hoisted(() => ({ role: 'OWNER' as string }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { role: authState.role } }),
}));

import { InstallmentCalculatorCard } from '../InstallmentCalculatorCard';
import { resolveQuotes, type ProductForQuotes } from '../../utils/resolveQuotes';
import { INITIAL_CALC_STATE, type CalcState, type CalcStatePatch } from '../../hooks/useInstallmentCalcState';
import type { GfinTables } from '../../utils/gfinQuote';

// golden config เดียวกับ bcQuote.test.ts (19,900 → 12 งวด/3,000/2,409)
const bcConfig = {
  minDownPct: 0.15,
  commissionPct: 0.1,
  vatPct: 0.07,
  ratePctByMonths: { 5: 0.4, 6: 0.4, 7: 0.5, 8: 0.5, 10: 0.5, 12: 0.5 },
  allowedMonths: [5, 6, 7, 8, 10, 12],
};

// ตาราง GFIN: iPhone 15 128GB มือ 1 = 23,000 + OVER 1,000 · ผ่อนสูงสุด 12 → 12 งวด ดาวน์ 25% = 3,327/เดือน
const gfinTables: GfinTables = {
  mappings: [
    {
      id: 'm15',
      gfinSeries: 'iPhone 15',
      gfinVariant: null,
      storage: '128GB',
      condition: 'HAND_1',
      maxPrice: '23000',
      modelMatchPattern: 'iPhone 15',
      isActive: true,
    },
  ],
  rules: [
    {
      id: 'r15',
      label: 'iPhone 15 มือ 1',
      seriesPattern: 'iPhone 15',
      condition: 'HAND_1',
      allowance: '1000',
      maxMonths: 12,
      isActive: true,
    },
  ],
  factors: [
    { id: 'f10', months: 10, shopCommissionPct: 15, factor: '0.200952', feePerInstallment: '100', isActive: true },
    { id: 'f12', months: 12, shopCommissionPct: 15, factor: '0.179238', feePerInstallment: '100', isActive: true },
    { id: 'f12c5', months: 12, shopCommissionPct: 5, factor: '0.16', feePerInstallment: '100', isActive: true },
  ],
  settings: {
    minDownPct: 25,
    maxDownPct: 80,
    downStepPct: 5,
    contractFee: 100,
    commissionPctByCategory: { PHONE: 15, TABLET: 5 },
  },
};

const iphone15: ProductForQuotes & { id: string; batteryHealth?: number | null } = {
  id: 'p1',
  category: 'PHONE_NEW',
  brand: 'Apple',
  model: 'iPhone 15',
  storage: '128GB',
  cashPrice: '19900',
  installmentPrice: '19900',
  prices: [],
};

function renderCard({
  product = iphone15,
  state = INITIAL_CALC_STATE,
  onChange = vi.fn<(patch: CalcStatePatch) => void>(),
  canEditPrice = true,
  onEditPrice = vi.fn<() => void>(),
  tables: tablesArg = gfinTables as GfinTables | null,
  config = bcConfig as typeof bcConfig | undefined,
  loading = false,
}: {
  product?: typeof iphone15;
  state?: CalcState;
  onChange?: Mock<(patch: CalcStatePatch) => void>;
  canEditPrice?: boolean;
  onEditPrice?: Mock<() => void>;
  /** null = ตาราง GFIN ยังไม่มา (กำลังโหลด / โหลดไม่สำเร็จ) */
  tables?: GfinTables | null;
  config?: typeof bcConfig | undefined;
  loading?: boolean;
} = {}) {
  const tables = tablesArg ?? undefined;
  const quotes = resolveQuotes({ product, state, bcConfig: config, gfinTables: tables });
  render(
    <BrowserRouter>
      <InstallmentCalculatorCard
        product={product}
        state={state}
        quotes={quotes}
        onChange={onChange}
        canEditPrice={canEditPrice}
        onEditPrice={onEditPrice}
        gfinSettings={tables?.settings}
        loading={loading}
      />
    </BrowserRouter>,
  );
  return { onChange, onEditPrice };
}

describe('InstallmentCalculatorCard — การ์ดเดียว สลับ BESTCHOICE | GFIN', () => {
  beforeEach(() => {
    authState.role = 'OWNER';
  });

  it('เริ่มที่ BESTCHOICE: ค่างวด 2,409 · dropdown บอกค่างวดในตัวเลือก · แถวคอม (กางรายละเอียด) · ปุ่มทำสัญญา · บรรทัดเทียบ GFIN 3,327', async () => {
    renderCard();
    expect(screen.getByRole('tab', { name: /BESTCHOICE/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByText(/2,409/).length).toBeGreaterThan(0);
    expect(screen.getByRole('combobox', { name: 'งวด' })).toHaveTextContent('12 งวด · ผ่อนเดือนละ 2,409');
    // รายละเอียดพับเป็นค่าเริ่มต้น — กางแล้วต้องเห็นแถวคอม
    expect(screen.queryByText(/^คอม/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'รายละเอียดการคำนวณ' }));
    expect(screen.getByText(/^คอม/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ใช้ราคานี้ทำสัญญา' })).toBeInTheDocument();
    expect(screen.getByText(/3,327/)).toBeInTheDocument();
  });

  it('แท็บ GFIN + เครื่องมีราคาขาย GFIN → หัวการ์ดบอก "คิดจากราคาขาย GFIN" และโชว์ราคานั้น', () => {
    renderCard({
      product: { ...iphone15, financePrice: '21000' },
      state: { ...INITIAL_CALC_STATE, fin: 'gfin' },
    });
    expect(screen.getByText(/คิดจากราคาขาย GFIN/)).toBeInTheDocument();
    expect(screen.queryByText(/ยังไม่ได้ตั้งราคาขาย GFIN/)).toBeNull();
  });

  it('แท็บ GFIN + เครื่องไม่มีราคาขาย GFIN → ไม่อ้างว่าเป็นราคาขาย GFIN แต่บอกว่าคิดจากราคาผ่อน BESTCHOICE', () => {
    renderCard({ state: { ...INITIAL_CALC_STATE, fin: 'gfin' } });
    expect(screen.queryByText(/คิดจากราคาขาย GFIN/)).toBeNull();
    expect(
      screen.getByText(/คิดจากราคาผ่อน BESTCHOICE \(ยังไม่ได้ตั้งราคาขาย GFIN\)/),
    ).toBeInTheDocument();
  });

  it('คลิกแท็บ GFIN → onChange({ fin: "gfin" })', async () => {
    const { onChange } = renderCard();
    await userEvent.click(screen.getByRole('tab', { name: /GFIN/ }));
    expect(onChange).toHaveBeenCalledWith({ fin: 'gfin' });
  });

  it('ฝั่ง GFIN: ดาวน์ที่แจ้ง GFIN 6,000 → ลูกค้าจ่ายจริง 1,900 · รวมเงินผ่อนต่องวด 3,327 · แผงเฉพาะร้าน (คอม 2,700 · โอนให้ร้าน 20,600) · ไม่มีปุ่มทำสัญญา', () => {
    renderCard({ state: { ...INITIAL_CALC_STATE, fin: 'gfin' } });
    expect(screen.getByRole('tab', { name: /GFIN/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('ดาวน์ที่แจ้ง GFIN (25%)')).toBeInTheDocument();
    expect(screen.getByText('6,000 ฿')).toBeInTheDocument();
    expect(screen.getByText('1,900 ฿')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'ผ่อนชำระ' })).toHaveTextContent('12 งวด · ผ่อนเดือนละ 3,327');
    expect(screen.getByText('2,700.00')).toBeInTheDocument();
    expect(screen.getByText('20,600.00')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ใช้ราคานี้ทำสัญญา' })).toBeNull();
  });

  describe('เครื่องฟรีดาวน์ฝั่ง GFIN — ดาวน์ที่แจ้ง GFIN กับยอดที่ลูกค้าจ่ายตรงหน้าร้าน (คำตัดสินเจ้าของ 2026-12-01)', () => {
    // ราคาส่ง 24,000 · ราคาผ่อน 16,000 → ส่วนลดดาวน์ 8,000 ≥ ดาวน์ขั้นต่ำ 25% = 6,000
    const freeDown = { ...iphone15, cashPrice: '16000', installmentPrice: '16000' };
    const gfinState = (downPct: number | null): CalcState => ({
      ...INITIAL_CALC_STATE,
      fin: 'gfin',
      gfin: { ...INITIAL_CALC_STATE.gfin, downPct },
    });

    it('เลือก 40% → แจ้ง GFIN 9,600 · ลูกค้าจ่าย 3,600 (หักส่วนลดได้ไม่เกินดาวน์ขั้นต่ำ 6,000) · ไม่มีบรรทัดอธิบายหักส่วนต่าง', () => {
      renderCard({ product: freeDown, state: gfinState(40) });
      expect(screen.getByText('ดาวน์ที่แจ้ง GFIN (40%)')).toBeInTheDocument();
      expect(screen.getByText('9,600 ฿')).toBeInTheDocument();
      expect(screen.getByText('3,600 ฿')).toBeInTheDocument();
      expect(screen.queryByText(/หักส่วนต่าง/)).toBeNull();
    });

    it('พิมพ์จำนวนเงินดาวน์ 8,000 → ส่ง % เต็มความละเอียด (ไม่ปัดเป็น 33.33)', async () => {
      const { onChange } = renderCard({ product: freeDown, state: gfinState(null) });
      const amount = screen.getByRole('spinbutton', { name: 'จำนวนเงินดาวน์' });
      await userEvent.tripleClick(amount);
      await userEvent.paste('8000');
      const update = onChange.mock.calls.at(-1)?.[0] as (prev: CalcState) => CalcState;
      const downPct = update(gfinState(null)).gfin.downPct!;
      expect(downPct).not.toBe(33.33);
      expect((downPct / 100) * 24000).toBeCloseTo(8000, 6);
    });

    it('พิมพ์ยอดที่ตรงตัวเลือก % (13,200 = 55%) → ได้ 55 พอดี ไม่เกิดตัวเลือก % ซ้ำ', async () => {
      const { onChange } = renderCard({ product: freeDown, state: gfinState(null) });
      const amount = screen.getByRole('spinbutton', { name: 'จำนวนเงินดาวน์' });
      await userEvent.tripleClick(amount);
      await userEvent.paste('13200');
      const update = onChange.mock.calls.at(-1)?.[0] as (prev: CalcState) => CalcState;
      expect(update(gfinState(null)).gfin.downPct).toBe(55);
    });

    it('ดาวน์ที่พิมพ์ 8,000 → แจ้ง GFIN 8,000 พอดี · ลูกค้าจ่าย 2,000 · ช่อง % โชว์ 33.33 · รายละเอียดบอกส่วนลดที่ใช้ 6,000', async () => {
      renderCard({ product: freeDown, state: gfinState((8000 / 24000) * 100) });
      expect(screen.getByText('8,000 ฿')).toBeInTheDocument();
      expect(screen.getByText('2,000 ฿')).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'ดาวน์ (%)' })).toHaveTextContent('33.33 %');
      await userEvent.click(screen.getByRole('button', { name: 'รายละเอียดการคำนวณ' }));
      expect(screen.getByText('ส่วนลดดาวน์ (ไม่เกินดาวน์ขั้นต่ำ 25%)')).toBeInTheDocument();
      expect(screen.getByText('6,000.00')).toBeInTheDocument();
    });
  });

  it('SALES: ไม่เห็นแถวคอม BESTCHOICE · ช่อง % คอมมิชชั่น · แผงเฉพาะร้านค้า', async () => {
    authState.role = 'SALES';
    const first = renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'รายละเอียดการคำนวณ' }));
    expect(screen.getByText(/^ดอกเบี้ย/)).toBeInTheDocument();
    expect(screen.queryByText(/^คอม/)).toBeNull();
    expect(first.onChange).not.toHaveBeenCalled();
    cleanup();

    renderCard({ state: { ...INITIAL_CALC_STATE, fin: 'gfin' } });
    expect(screen.queryByRole('combobox', { name: '% คอมมิชชั่น' })).toBeNull();
    expect(screen.queryByText('เฉพาะร้านค้า')).toBeNull();
    // แต่ยังเห็นค่างวดที่ถูกต้อง (เรทของคอม 15 ตามหมวด)
    expect(screen.getByRole('combobox', { name: 'ผ่อนชำระ' })).toHaveTextContent('3,327');
  });

  it('รุ่นไม่อยู่ในตารางราคา GFIN → แท็บ GFIN กดไม่ได้ + บอกเหตุผล', () => {
    const samsung = {
      ...iphone15,
      brand: 'Samsung',
      model: 'Galaxy S24',
      storage: '256GB',
      category: 'PHONE_USED',
    };
    renderCard({ product: samsung });
    expect(screen.getByRole('tab', { name: /GFIN/ })).toBeDisabled();
    expect(screen.getByText(/รุ่นนี้ไม่อยู่ในตารางราคาของ GFIN/)).toBeInTheDocument();
  });

  it('มีราคาแต่ยังไม่ตั้งเงื่อนไข GFIN → แท็บ GFIN กดไม่ได้ + บอกให้ตั้งเงื่อนไข', () => {
    renderCard({ tables: { ...gfinTables, rules: [] } });
    expect(screen.getByRole('tab', { name: /GFIN/ })).toBeDisabled();
    expect(screen.getByText('GFIN: รุ่นนี้ยังไม่ได้ตั้งเงื่อนไข — ตั้งใน ตั้งค่า → GFIN')).toBeInTheDocument();
  });

  // final manual check B3 — GFIN ตั้งต้นที่เพดาน OVER (15) ส่วน BESTCHOICE 12 → ห้ามเขียนว่า "งวดเดียวกัน"
  describe('บรรทัดเทียบอีกไฟแนนซ์บอกงวดของตัวเอง', () => {
    const tables15: GfinTables = {
      ...gfinTables,
      rules: [{ ...gfinTables.rules[0], maxMonths: 15 }],
      factors: [
        ...gfinTables.factors,
        { id: 'f15', months: 15, shopCommissionPct: 15, factor: '0.1467', feePerInstallment: '100', isActive: true },
      ],
    };

    it('งวดเท่ากัน (12 กับ 12) → "งวดเดียวกัน"', () => {
      renderCard();
      expect(screen.getByText('· งวดเดียวกัน')).toBeInTheDocument();
    });

    it('แท็บ BESTCHOICE 12 งวด เทียบ GFIN 15 งวด → บอก "15 งวด" ไม่ใช่ "งวดเดียวกัน"', () => {
      renderCard({ tables: tables15 });
      expect(screen.queryByText(/งวดเดียวกัน/)).toBeNull();
      expect(screen.getByText('· 15 งวด')).toBeInTheDocument();
    });

    it('แท็บ GFIN 15 งวด เทียบ BESTCHOICE 12 งวด → บอก "12 งวด"', () => {
      renderCard({ tables: tables15, state: { ...INITIAL_CALC_STATE, fin: 'gfin' } });
      expect(screen.queryByText(/งวดเดียวกัน/)).toBeNull();
      expect(screen.getByText('· 12 งวด')).toBeInTheDocument();
    });
  });

  // final manual check B4 — ตาราง GFIN ยังโหลด / โหลดไม่สำเร็จ ≠ "ไม่มีข้อมูลรุ่นนี้"
  describe('ปุ่ม GFIN ระหว่างโหลดตาราง GFIN', () => {
    it('กำลังโหลด → "กำลังโหลด…" (ไม่ใช่ "ไม่มีข้อมูลรุ่นนี้")', () => {
      renderCard({ tables: null, loading: true });
      const tab = screen.getByRole('tab', { name: /GFIN/ });
      expect(tab).toBeDisabled();
      expect(tab).toHaveTextContent('กำลังโหลด…');
      expect(tab).not.toHaveTextContent('ไม่มีข้อมูลรุ่นนี้');
    });

    it('โหลดไม่สำเร็จ → "โหลดข้อมูล GFIN ไม่สำเร็จ"', () => {
      renderCard({ tables: null, loading: false });
      const tab = screen.getByRole('tab', { name: /GFIN/ });
      expect(tab).toHaveTextContent('โหลดข้อมูล GFIN ไม่สำเร็จ');
      expect(tab).not.toHaveTextContent('ไม่มีข้อมูลรุ่นนี้');
    });

    it('รุ่นที่ GFIN ไม่มีในตาราง (ตารางโหลดแล้ว) → ยังเป็น "ไม่มีข้อมูลรุ่นนี้"', () => {
      renderCard({ product: { ...iphone15, model: 'Galaxy S24', brand: 'Samsung' } });
      expect(screen.getByRole('tab', { name: /GFIN/ })).toHaveTextContent('ไม่มีข้อมูลรุ่นนี้');
    });
  });

  it('ไม่มีราคาผ่อน → กล่องเตือนเดิม + ปุ่มไปแก้ราคาเมื่อ canEditPrice', async () => {
    const { onEditPrice } = renderCard({
      product: { ...iphone15, installmentPrice: null },
    });
    expect(screen.getByText(/ยังไม่ได้กำหนดราคาเงินผ่อน/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ไปแก้ราคา' }));
    expect(onEditPrice).toHaveBeenCalled();
  });

  it('การ์ดราคาส่ง GFIN: เครื่องไทย = ราคาตาราง + OVER เต็ม', () => {
    renderCard({ product: { ...iphone15, deviceOrigin: 'THAI' }, state: { ...INITIAL_CALC_STATE, fin: 'gfin' } });
    expect(screen.getByText('OVER เต็ม')).toBeInTheDocument();
    expect(screen.getByText('ราคามือ 1 ตามตาราง GFIN')).toBeInTheDocument();
    expect(screen.getByText('OVER 1,000 · เครื่องไทย')).toBeInTheDocument();
    expect(screen.getByText('+1,000')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'ผ่อนชำระ' })).toHaveTextContent('3,327');
  });

  it('การ์ดราคาส่ง GFIN: เครื่องนอก = OVER ครึ่งเดียว → ราคาส่ง 23,500 · ค่างวด 3,260', () => {
    renderCard({ product: { ...iphone15, deviceOrigin: 'IMPORTED' }, state: { ...INITIAL_CALC_STATE, fin: 'gfin' } });
    expect(screen.getByText('OVER ครึ่งเดียว')).toBeInTheDocument();
    expect(screen.getByText('OVER 1,000 × 50% · เครื่องนอก')).toBeInTheDocument();
    expect(screen.getByText('+500')).toBeInTheDocument();
    expect(screen.getAllByText('23,500 ฿').length).toBeGreaterThan(0);
    // ceil((23,500 − 5,875) × 0.179238) + 100
    expect(screen.getByRole('combobox', { name: 'ผ่อนชำระ' })).toHaveTextContent('12 งวด · ผ่อนเดือนละ 3,260');
    expect(screen.queryByText(/ยังไม่ระบุเครื่องไทย\/เครื่องนอก/)).toBeNull();
  });

  it('ยังไม่ระบุไทย/นอก → คิดครึ่งเดียวไว้ก่อน พร้อมบอกให้ไปแก้ข้อมูลเครื่อง', () => {
    renderCard({ product: { ...iphone15, deviceOrigin: null }, state: { ...INITIAL_CALC_STATE, fin: 'gfin' } });
    expect(screen.getByText('OVER ครึ่งเดียว')).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่ระบุเครื่องไทย\/เครื่องนอก — คิด OVER ครึ่งเดียวไว้ก่อน/)).toBeInTheDocument();
  });

  it('กติกา OVER ตั้งดาวน์ขั้นต่ำ 30% → การ์ดเริ่มที่ 30% · แจ้ง GFIN 7,200 → ลูกค้าจ่าย 3,100 · 3,112/เดือน', () => {
    const tables30: GfinTables = { ...gfinTables, rules: [{ ...gfinTables.rules[0], minDownPct: 30 }] };
    renderCard({ state: { ...INITIAL_CALC_STATE, fin: 'gfin' }, tables: tables30 });
    expect(screen.getByRole('combobox', { name: 'ดาวน์ (%)' })).toHaveTextContent('30 %');
    expect(screen.getByText('ดาวน์ที่แจ้ง GFIN (30%)')).toBeInTheDocument();
    expect(screen.getByText('7,200 ฿')).toBeInTheDocument();
    expect(screen.getByText('3,100 ฿')).toBeInTheDocument();
    expect(screen.getByText(/เริ่มจากดาวน์ขั้นต่ำของรุ่นนี้ 30%/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'ผ่อนชำระ' })).toHaveTextContent('12 งวด · ผ่อนเดือนละ 3,112');
  });

  it('แบตต่ำกว่า 80% → แถบเตือนเปลี่ยนแบตก่อนขาย (ไม่บล็อกการคำนวณ) · 80% ขึ้นไปไม่เตือน', () => {
    renderCard({ product: { ...iphone15, category: 'PHONE_USED', batteryHealth: 78 } });
    expect(screen.getByText('แบต 78% · เปลี่ยนแบตก่อนขาย')).toBeInTheDocument();
    expect(screen.getAllByText(/2,409/).length).toBeGreaterThan(0);
    cleanup();

    renderCard({ product: { ...iphone15, category: 'PHONE_USED', batteryHealth: 80 } });
    expect(screen.queryByText(/เปลี่ยนแบตก่อนขาย/)).toBeNull();
  });

  it('พิมพ์เงินดาวน์ใหม่ → onChange อัปเดต bc.downAmount', async () => {
    const { onChange } = renderCard();
    const down = screen.getByRole('spinbutton', { name: 'เงินดาวน์ (฿)' });
    await userEvent.clear(down);
    await userEvent.type(down, '5000');
    expect(onChange).toHaveBeenLastCalledWith(expect.any(Function));
  });
  it('ป้ายดาวน์ขั้นต่ำแสดง % ที่ตั้งไว้ (15%) ไม่เพี้ยนตามยอดที่ปัดขึ้น: 4,500 × 15% = 675 → 700', () => {
    renderCard({ product: { ...iphone15, cashPrice: '4500', installmentPrice: '4500' } });
    expect(screen.getByText(/ดาวน์ขั้นต่ำ 15% = 700 ฿/)).toBeInTheDocument();
    expect(screen.queryByText(/ดาวน์ขั้นต่ำ 16%/)).toBeNull();
  });
});
