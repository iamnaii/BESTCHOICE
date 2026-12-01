import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  CONTRACT_NUMBER,
  NOW,
  SALE_ID,
  contractsResponse,
  deviceWarranty,
  shopWarrantyDevice,
} from '@/test/portal-fixtures';
import { DeviceWarrantyCard } from './DeviceWarrantyCard';

const purchaseSource = {
  kind: 'purchase' as const,
  saleId: SALE_ID,
  saleType: 'CASH' as const,
  purchasedAt: '2026-11-26T05:00:00Z',
};

describe('DeviceWarrantyCard', () => {
  it('แบบเต็ม (กระดาน 5): ประกันร้าน + แถบเวลา + ข้อความเปลี่ยนเครื่อง + ใบเสร็จ + เงื่อนไข', async () => {
    const user = userEvent.setup();
    render(
      <DeviceWarrantyCard
        device={shopWarrantyDevice()}
        source={purchaseSource}
        variant="full"
        terms={contractsResponse().warrantyTerms}
        now={NOW}
      />,
    );
    for (const text of [
      'iPhone 13 128GB',
      'ซื้อเงินสด 26 พ.ย. 2569',
      'อยู่ในประกันร้าน',
      'ประกันร้าน 90 วัน',
      'ถึง 23 ก.พ. 2570',
      '7 วันแรก เปลี่ยนเครื่องได้',
      'หลังจากนั้น ซ่อม',
      'วันนี้',
      'ถ้าพบตำหนิ เปลี่ยนเครื่องได้ถึง 2 ธ.ค. 2569 · นำเครื่องและกล่องมาที่สาขาที่ซื้อ',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(
      screen.getByRole('img', {
        name: 'ประกันร้าน: 7 วันแรกเปลี่ยนเครื่องได้ถึง 2 ธ.ค. 2569 หลังจากนั้นซ่อม',
      }),
    ).toBeInTheDocument();
    const receipt = screen.getByRole('link', { name: 'ใบเสร็จ' });
    expect(receipt).toHaveAttribute('href', `/api/shop/account/sales/${SALE_ID}/receipt`);
    expect(receipt).toHaveAttribute('target', '_blank');
    await user.click(screen.getByRole('button', { name: 'เงื่อนไขประกัน' }));
    expect(await screen.findByRole('dialog', { name: 'เงื่อนไขประกัน' })).toBeInTheDocument();
    expect(screen.getByText('รับประกันเครื่อง 90 วันนับจากวันซื้อ')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ปิด' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('แบบย่อ (กระดาน 11): สัญญาผ่อน · ประกันศูนย์ · ไม่มีปุ่มใบเสร็จ', () => {
    render(
      <DeviceWarrantyCard
        device={deviceWarranty()}
        source={{ kind: 'contract', contractNumber: CONTRACT_NUMBER }}
        variant="compact"
        now={NOW}
      />,
    );
    expect(screen.getByText('ผ่อนกับเรา (BCP2610-00123)')).toBeInTheDocument();
    expect(screen.getByText('อยู่ในประกันศูนย์')).toBeInTheDocument();
    expect(screen.getByText('ประกันศูนย์ ถึง 9 ส.ค. 2570')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('แบบย่อ ประกันร้าน = บรรทัดเดียว + กติกา 7 วัน (ไม่มีแถบ)', () => {
    render(
      <DeviceWarrantyCard
        device={shopWarrantyDevice()}
        source={purchaseSource}
        variant="compact"
        now={NOW}
      />,
    );
    expect(screen.getByText('ประกันร้าน 90 วัน ถึง 23 ก.พ. 2570')).toBeInTheDocument();
    expect(screen.getByText('7 วันแรกเปลี่ยนเครื่องได้ หลังจากนั้นซ่อม')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('หมดประกัน = ป้ายข้อความ ไม่มีแถบ · พ้นช่วงเปลี่ยนเครื่อง = ไม่มีข้อความเปลี่ยนเครื่อง', () => {
    const { unmount } = render(
      <DeviceWarrantyCard
        device={deviceWarranty({ title: 'Samsung Galaxy A55', status: 'EXPIRED' })}
        source={{ ...purchaseSource, purchasedAt: '2026-01-03T05:00:00Z' }}
        variant="full"
        now={NOW}
      />,
    );
    expect(screen.getByText('หมดประกันแล้ว')).toBeInTheDocument();
    expect(screen.getByText('ซื้อเงินสด 3 ม.ค. 2569')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    unmount();
    render(
      <DeviceWarrantyCard
        device={shopWarrantyDevice({ exchangeDaysLeft: null })}
        source={purchaseSource}
        variant="full"
        now={NOW}
      />,
    );
    expect(screen.queryByText(/ถ้าพบตำหนิ/)).not.toBeInTheDocument();
  });
});
