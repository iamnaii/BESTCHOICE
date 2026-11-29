import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { LiffDeviceWarranty } from '@installment/shared';
import LiffWarrantyCard from './LiffWarrantyCard';

vi.mock('@/lib/liff-download', () => ({
  liffDownloadPath: (kind: string, id: string) => `/dl/${kind}/${id}`,
  onLiffDownloadClick: () => vi.fn(),
}));

const base: LiffDeviceWarranty = {
  title: 'Apple iPhone 13 128GB',
  imeiSerial: '356789104523781',
  purchasedAt: '2026-11-27T05:00:00.000Z',
  shopWarrantyStartDate: '2026-11-27T05:00:00.000Z',
  shopWarrantyEndDate: '2027-01-26T05:00:00.000Z',
  shopWarrantyDays: 60,
  shopWarrantyDaysLeft: 58,
  manufacturerWarrantyEndDate: null,
  manufacturerWarrantyDaysLeft: null,
  exchangeUntil: '2026-12-02T17:00:00.000Z',
  exchangeDaysLeft: 5,
  status: 'IN_SHOP_WARRANTY',
};
const TERMS = ['ตำหนิจากการผลิตภายใน 7 วัน', 'ไม่รวมตก น้ำเข้า จอแตก'];

describe('LiffWarrantyCard', () => {
  it('ช่วง 7 วันแรก: ป้าย + กล่องช่วงเปลี่ยนเครื่อง + IMEI ไม่ให้แปล + แถบเวลา', () => {
    render(<LiffWarrantyCard device={base} terms={TERMS} />);
    const card = screen.getByRole('region', { name: base.title });
    expect(within(card).getByText('อยู่ในประกันร้าน')).toBeInTheDocument();
    expect(within(card).getByText('ช่วงเปลี่ยนเครื่อง เหลืออีก 5 วัน')).toBeInTheDocument();
    expect(within(card).getByText(/IMEI 356789104523781/)).toHaveAttribute('translate', 'no');
    expect(within(card).getByRole('img', { name: /ประกันร้าน 60 วัน/ })).toBeInTheDocument();
    expect(within(card).getByText('ประกันร้าน 60 วัน')).toBeInTheDocument();
    expect(within(card).getByText('เหลือ 58 วัน')).toBeInTheDocument();
  });

  it('กดดูเงื่อนไข ⇒ หน้าต่างแสดงทุกบรรทัด', () => {
    render(<LiffWarrantyCard device={base} terms={TERMS} />);
    fireEvent.click(screen.getByRole('button', { name: 'ดูเงื่อนไขประกัน' }));
    const dialog = screen.getByRole('dialog', { name: 'เงื่อนไขประกันร้าน' });
    for (const line of TERMS) expect(within(dialog).getByText(line)).toBeInTheDocument();
  });

  it('พ้น 7 วัน ⇒ ไม่มีกล่องช่วงเปลี่ยนเครื่อง', () => {
    render(<LiffWarrantyCard device={{ ...base, exchangeDaysLeft: null }} terms={TERMS} />);
    expect(screen.queryByText(/ช่วงเปลี่ยนเครื่อง เหลืออีก/)).not.toBeInTheDocument();
  });

  it('เครื่องใหม่ซื้อผ่านไฟแนนซ์นอก ⇒ ไม่มีปุ่มเงื่อนไขประกันร้าน · มีหมายเหตุค่างวด · มีปุ่มดูใบเสร็จ', () => {
    const fresh: LiffDeviceWarranty = {
      ...base,
      shopWarrantyStartDate: null,
      shopWarrantyEndDate: null,
      shopWarrantyDays: null,
      shopWarrantyDaysLeft: null,
      manufacturerWarrantyEndDate: '2027-09-01T05:00:00.000Z',
      manufacturerWarrantyDaysLeft: 276,
      exchangeUntil: null,
      exchangeDaysLeft: null,
      status: 'IN_MANUFACTURER',
    };
    render(<LiffWarrantyCard device={fresh} terms={TERMS} purchase={{ saleId: 's1', saleType: 'EXTERNAL_FINANCE' }} />);
    expect(screen.getByText('อยู่ในประกันศูนย์')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ดูเงื่อนไขประกัน' })).not.toBeInTheDocument();
    expect(screen.getByText(/ค่างวดของเครื่องนี้ชำระกับบริษัทไฟแนนซ์/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ดูใบเสร็จ/ })).toHaveAttribute('href', '/dl/sale-receipt/s1');
  });

  it('หมดประกันแล้ว ⇒ ป้ายหมดประกัน ไม่มีแถบเวลา', () => {
    render(
      <LiffWarrantyCard
        device={{ ...base, status: 'EXPIRED', shopWarrantyDaysLeft: null, exchangeDaysLeft: null }}
        terms={TERMS}
      />,
    );
    expect(screen.getByText('หมดประกันแล้ว')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /ประกันร้าน 60 วัน/ })).not.toBeInTheDocument();
  });
});
