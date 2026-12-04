import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { GfinSaleCalculation } from '@installment/shared';
import MoneySummary, { type MoneySummaryProps } from './MoneySummary';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const base: MoneySummaryProps = {
  saleType: 'CASH',
  price: { amount: 9000, label: 'ราคาเงินสด' },
  discount: 500,
  netAmount: 8500,
  cashDue: 8500,
  blocker: null,
  isSubmitting: false,
  onSubmit: () => undefined,
  onReset: () => undefined,
};

/** Default: the down adds up exactly (actual = formula − discount, no rounding to the hundred). */
const calc = (applied: string, over: Partial<GfinSaleCalculation> = {}): GfinSaleCalculation =>
  ({
    version: 2,
    mappingId: 'm',
    ruleId: 'r',
    deviceOrigin: null,
    saleNetAmount: '10000',
    downPct: 15,
    shopCommissionPct: 5,
    gfinSubmitPrice: '9000',
    downDiscount: applied,
    downDiscountApplied: applied,
    downAmountByFormula: '1500',
    downAmountActual: String(1500 - Number(applied)),
    financedAmount: '8500',
    shopCommissionAmount: '425',
    contractFee: '300',
    grossTransferToShop: '8075',
    netTransferToShop: '7775',
    ...over,
  }) as GfinSaleCalculation;
/** The value cell printed next to a summary row label. */
const valueOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
const follows = (a: string, b: string) =>
  screen.getByText(a).compareDocumentPosition(screen.getByText(b)) &
  Node.DOCUMENT_POSITION_FOLLOWING;

const gfin = (over: Partial<NonNullable<MoneySummaryProps['finance']>>): MoneySummaryProps => ({
  ...base,
  saleType: 'EXTERNAL_FINANCE',
  finance: { isGfin: true, gfinQuotable: true, downPayment: 1500, transferAmount: 7775, ...over },
});

describe('MoneySummary', () => {
  it('เงินสด: แสดงเฉพาะตัวเลข', () => {
    render(<MoneySummary {...base} />);
    expect(screen.getByText('สรุปเงิน')).toBeTruthy();
    expect(screen.getByText('ราคาเงินสด')).toBeTruthy();
    expect(screen.getByText('9,000 ฿')).toBeTruthy();
    expect(screen.getByText('ส่วนลด')).toBeTruthy();
    expect(screen.getByText('-500 ฿')).toBeTruthy();
    expect(screen.getByText('ยอดสุทธิ')).toBeTruthy();
    expect(screen.getByText('8,500 ฿')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'บันทึกการขาย' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    for (const t of ['สรุปรายการ', 'สินค้าหลัก', 'ลูกค้า', 'ของแถม', 'สรุปไฟแนนซ์']) {
      expect(screen.queryByText(t)).toBeNull();
    }
  });

  it('ส่วนลด 0 ไม่มีแถวส่วนลด', () => {
    render(<MoneySummary {...base} discount={0} />);
    expect(screen.queryByText('ส่วนลด')).toBeNull();
  });

  it('ไม่มีราคา: ขีด + ปุ่มปิด + blocker', () => {
    render(
      <MoneySummary
        {...base}
        price={{ amount: null, label: 'ราคาเงินสด' }}
        blocker="ยังไม่มีราคาเงินสด"
      />,
    );
    expect(screen.getByText('—')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'บันทึกการขาย' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('ยังบันทึกไม่ได้: ยังไม่มีราคาเงินสด');
    // The warning icon is decorative — the text says it all.
    expect(screen.getByRole('status').querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('ไม่มีราคา (ไฟแนนซ์บริษัทอื่น มีเงินดาวน์) → แค่แถวราคา "—" กับ blocker · ไม่มียอดสุทธิ ยอดโอน หรือยอดติดลบ', () => {
    const { container } = render(
      <MoneySummary
        {...gfin({ isGfin: false, downPayment: 3000, transferAmount: null })}
        price={{ amount: null, label: 'ราคาผ่อนไฟแนนซ์' }}
        discount={0}
        netAmount={0}
        blocker="ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก"
      />,
    );
    expect(screen.getByText('ราคาผ่อนไฟแนนซ์')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    for (const t of ['ยอดสุทธิ', 'ยอดที่ไฟแนนซ์ต้องโอน', 'เงินดาวน์', 'ส่วนลด']) {
      expect(screen.queryByText(t)).toBeNull();
    }
    expect(container.textContent).not.toMatch(/-[\d,]+ ฿/);
    expect(container.textContent).not.toContain('3,000');
    expect(screen.getByRole('status').textContent).toContain(
      'ยังบันทึกไม่ได้: ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก',
    );
  });

  it('ไม่มีราคา (GFIN) → ไม่มีส่วน GFIN', () => {
    render(
      <MoneySummary
        {...gfin({ gfinCalculation: calc('0') })}
        price={{ amount: null, label: 'ราคาผ่อนไฟแนนซ์' }}
        blocker="ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก"
      />,
    );
    for (const t of [
      'ลูกค้าจ่ายที่ร้านวันนี้',
      'GFIN โอนให้ร้าน',
      'ยอดโอนสุทธิจาก GFIN',
      'ยอดสุทธิ',
    ]) {
      expect(screen.queryByText(t)).toBeNull();
    }
  });

  it('ไม่มีราคา (เงินสด มีส่วนลดและเครดิตเทิร์น) → ไม่มียอดสุทธิ ส่วนลด หรือแถวเทิร์น', () => {
    const { container } = render(
      <MoneySummary
        {...base}
        price={{ amount: null, label: 'ราคาเงินสด' }}
        netAmount={-800}
        cashDue={-2800}
        tradeInCredit={{
          id: 't',
          voucherNumber: null,
          deviceLabel: 'x',
          baseAmount: '2000',
          bonusAmount: '300',
          totalAmount: '2300',
        }}
        blocker="ยังไม่ได้ตั้งราคาเงินสด กรุณาตรวจราคาสินค้าก่อนบันทึก"
      />,
    );
    for (const t of [
      'ยอดสุทธิ',
      'ส่วนลด',
      'โบนัสเทิร์น',
      'ชำระด้วยมูลค่าเครื่องเทิร์น',
      'ยอดชำระเพิ่ม',
    ]) {
      expect(screen.queryByText(t)).toBeNull();
    }
    expect(container.textContent).not.toMatch(/-[\d,]+ ฿/);
    expect(screen.getByRole('status').textContent).toContain(
      'ยังบันทึกไม่ได้: ยังไม่ได้ตั้งราคาเงินสด',
    );
  });

  it('เครดิตเทิร์น', () => {
    render(
      <MoneySummary
        {...base}
        cashDue={6200}
        tradeInCredit={{
          id: 't',
          voucherNumber: null,
          deviceLabel: 'x',
          baseAmount: '2000',
          bonusAmount: '300',
          totalAmount: '2300',
        }}
      />,
    );
    const bonus = screen.getByText('โบนัสเทิร์น');
    const net = screen.getByText('ยอดสุทธิ');
    expect(bonus.compareDocumentPosition(net) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('-300 ฿')).toBeTruthy();
    expect(screen.getByText('ชำระด้วยมูลค่าเครื่องเทิร์น')).toBeTruthy();
    expect(screen.getByText('-2,000 ฿')).toBeTruthy();
    expect(screen.getByText('ยอดชำระเพิ่ม')).toBeTruthy();
    expect(screen.getByText('6,200 ฿')).toBeTruthy();
  });

  // แบบ ก (4/12/2569): ดาวน์เกินขั้นต่ำ → คง % ขั้นต่ำ ลดราคาที่กรอก GFIN (ตัวเลขสมมติ)
  // ใบราคา 20,900 · กรอก 16,000 (ส่วนลด 4,900) · ดาวน์ 25% = 4,000 · ยอดจัด 12,000
  // คอม 15% 1,800 · ยอดโอน 13,800 − 100 = 13,700 · ลูกค้าวาง 6,000 → ร้านได้รวม 19,700
  const toolMethod = () =>
    calc('0', {
      downPct: 25,
      shopCommissionPct: 15,
      gfinSubmitPrice: '22900.00',
      gfinListPrice: '20900.00',
      gfinPriceIn: '16000.00',
      gfinOver: '0.00',
      gfinListDiscount: '4900.00',
      downAmountByFormula: '4000.00',
      downAmountActual: '6000.00',
      financedAmount: '12000.00',
      shopCommissionAmount: '1800.00',
      contractFee: '100.00',
      grossTransferToShop: '13800.00',
      netTransferToShop: '13700.00',
    });

  afterEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
  });

  it('GFIN: ลูกค้าจ่ายที่ร้าน = เงินดาวน์ที่ต้องรับ · กล่อง "กรอกในระบบ GFIN ตามนี้" บอกราคาที่กรอก ดาวน์ % วางดาวน์ ยอดจัด', () => {
    render(<MoneySummary {...gfin({ gfinCalculation: toolMethod() })} />);
    expect(screen.getByText('ลูกค้าจ่ายที่ร้านวันนี้')).toBeTruthy();
    expect(valueOf('เงินดาวน์ที่ต้องรับ')).toBe('6,000 ฿');

    const box = screen.getByRole('region', { name: 'กรอกในระบบ GFIN ตามนี้' });
    const inBox = within(box);
    expect(inBox.getByText('ราคาสินค้า (ยอดหลังส่วนลด)')).toBeTruthy();
    expect(inBox.getByText('16,000 ฿')).toBeTruthy();
    expect(inBox.getByText('ใบราคา 20,900 · Over 0 · ส่วนลด 4,900')).toBeTruthy();
    expect(valueOf('ดาวน์ %')).toBe('25% (ขั้นต่ำ)');
    expect(inBox.getByText('วางดาวน์ (ดาวน์จริงในระบบ GFIN)')).toBeTruthy();
    expect(inBox.getByText('4,000 ฿')).toBeTruthy();
    expect(valueOf('ยอดจัดสินเชื่อที่ GFIN ต้องขึ้น')).toBe('12,000 ฿');
    expect(inBox.getByRole('button', { name: 'คัดลอกราคาสินค้า 16,000' })).toBeTruthy();
    expect(inBox.getByRole('button', { name: 'คัดลอกวางดาวน์ 4,000' })).toBeTruthy();

    expect(follows('เงินดาวน์ที่ต้องรับ', 'กรอกในระบบ GFIN ตามนี้')).toBeTruthy();
    expect(follows('ยอดจัดสินเชื่อที่ GFIN ต้องขึ้น', 'GFIN โอนให้ร้าน')).toBeTruthy();
    expect(valueOf('ยอดจัด GFIN')).toBe('12,000 ฿');
    expect(valueOf('ค่าคอมร้าน 15%')).toBe('1,800 ฿');
    expect(valueOf('หักค่าทำสัญญา')).toBe('100 ฿');
    expect(valueOf('ยอดโอนสุทธิจาก GFIN')).toBe('13,700 ฿');
    expect(valueOf('ร้านได้รวม (ดาวน์ + ยอดโอน)')).toBe('19,700 ฿');
    expect(follows('ยอดโอนสุทธิจาก GFIN', 'ร้านได้รวม (ดาวน์ + ยอดโอน)')).toBeTruthy();

    // แถวแบบเดิม (ดาวน์ตามสัญญา / ส่วนลดดาวน์ / ปัดหลักร้อย / ราคาส่ง) ไม่มีแล้ว
    for (const t of ['ราคาส่ง GFIN', 'ส่วนลดดาวน์ที่ใช้', 'ปัดขึ้นหลักร้อย']) {
      expect(screen.queryByText(t)).toBeNull();
    }
    expect(screen.queryByText(/ดาวน์ตามสัญญา/)).toBeNull();
  });

  it('GFIN: "คัดลอก" คัดลอกตัวเลขล้วน (ไม่มีจุลภาค) แล้วขึ้น "คัดลอกแล้ว"', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<MoneySummary {...gfin({ gfinCalculation: toolMethod() })} />);

    fireEvent.click(screen.getByRole('button', { name: 'คัดลอกราคาสินค้า 16,000' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('คัดลอกแล้ว'));
    expect(writeText).toHaveBeenLastCalledWith('16000');

    fireEvent.click(screen.getByRole('button', { name: 'คัดลอกวางดาวน์ 4,000' }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('4000'));
  });

  it('GFIN: คัดลอกไม่ได้ → ขึ้น "คัดลอกไม่สำเร็จ"', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<MoneySummary {...gfin({ gfinCalculation: toolMethod() })} />);

    fireEvent.click(screen.getByRole('button', { name: 'คัดลอกวางดาวน์ 4,000' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('คัดลอกไม่สำเร็จ'));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('GFIN: ผลคำนวณที่ไม่มีราคาที่กรอก → แสดงราคาส่ง และไม่มีบรรทัดใบราคา', () => {
    render(<MoneySummary {...gfin({ gfinCalculation: calc('0') })} />);
    const box = within(screen.getByRole('region', { name: 'กรอกในระบบ GFIN ตามนี้' }));
    expect(box.getByText('9,000 ฿')).toBeTruthy();
    expect(box.queryByText(/ใบราคา/)).toBeNull();
    expect(valueOf('ดาวน์ %')).toBe('15% (ขั้นต่ำ)');
  });

  it('GFIN กำลังคำนวณ: ข้อความขึ้นครั้งเดียว (ไม่ซ้ำในบรรทัด "ยังบันทึกไม่ได้") · ปุ่มยังกดไม่ได้', () => {
    const { container } = render(<MoneySummary {...gfin({})} blocker="กำลังคำนวณยอด GFIN…" />);
    expect(screen.getByText('กำลังคำนวณยอด GFIN…')).toBeTruthy();
    expect(container.textContent?.split('กำลังคำนวณยอด GFIN…')).toHaveLength(2);
    expect(screen.queryByText(/ยังบันทึกไม่ได้/)).toBeNull();
    expect(
      (screen.getByRole('button', { name: 'บันทึกการขาย' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('GFIN กำลังคำนวณ แต่ติดเรื่องอื่นก่อน → บรรทัด "ยังบันทึกไม่ได้" ยังบอกเรื่องนั้น', () => {
    render(<MoneySummary {...gfin({})} blocker="ยังไม่ได้เลือกลูกค้า" />);
    expect(screen.getByText('กำลังคำนวณยอด GFIN…')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      'ยังบันทึกไม่ได้: ยังไม่ได้เลือกลูกค้า',
    );
  });

  it('GFIN error: ข้อความขึ้นครั้งเดียว · "ลองใหม่" ยังเรียก onGfinRetry · ปุ่มยังกดไม่ได้', () => {
    const retry = vi.fn();
    const { container } = render(
      <MoneySummary
        {...gfin({ gfinError: 'คำนวณไม่ได้', onGfinRetry: retry })}
        blocker="คำนวณไม่ได้"
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('คำนวณไม่ได้');
    expect(screen.getByRole('alert').querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(container.textContent?.split('คำนวณไม่ได้')).toHaveLength(2);
    expect(screen.queryByText(/ยังบันทึกไม่ได้/)).toBeNull();
    expect(
      (screen.getByRole('button', { name: 'บันทึกการขาย' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(retry).toHaveBeenCalled();
  });

  it('GFIN ยังคำนวณไม่ได้ (ไม่มีเครื่อง / ส่วนลดเต็มราคา) → ไม่มีส่วน GFIN · บรรทัด "ยังบันทึกไม่ได้" บอกเหตุผล', () => {
    render(
      <MoneySummary
        {...gfin({ gfinQuotable: false })}
        netAmount={0}
        blocker="ส่วนลดต้องน้อยกว่าราคาขาย"
      />,
    );
    for (const t of [
      'กำลังคำนวณยอด GFIN…',
      'ลูกค้าจ่ายที่ร้านวันนี้',
      'GFIN โอนให้ร้าน',
      'ยอดโอนสุทธิจาก GFIN',
    ]) {
      expect(screen.queryByText(t)).toBeNull();
    }
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain(
      'ยังบันทึกไม่ได้: ส่วนลดต้องน้อยกว่าราคาขาย',
    );
  });

  it('GFIN error ที่ยังคำนวณไม่ได้ → ไม่แสดงข้อความ error ค้าง', () => {
    render(
      <MoneySummary
        {...gfin({ gfinQuotable: false, gfinError: 'คำนวณไม่ได้' })}
        blocker="ยังไม่ได้เลือกสินค้า"
      />,
    );
    expect(screen.queryByText('คำนวณไม่ได้')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain(
      'ยังบันทึกไม่ได้: ยังไม่ได้เลือกสินค้า',
    );
  });

  it('ไฟแนนซ์บริษัทอื่น', () => {
    render(<MoneySummary {...gfin({ isGfin: false, downPayment: 1000, transferAmount: 7500 })} />);
    expect(screen.getByText('เงินดาวน์')).toBeTruthy();
    expect(screen.getByText('ยอดที่ไฟแนนซ์ต้องโอน')).toBeTruthy();
    expect(screen.queryByText('GFIN โอนให้ร้าน')).toBeNull();
  });

  it('กำลังบันทึก', () => {
    render(<MoneySummary {...base} isSubmitting />);
    const b = screen.getByRole('button', { name: /กำลังบันทึก/ }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
  });
});
