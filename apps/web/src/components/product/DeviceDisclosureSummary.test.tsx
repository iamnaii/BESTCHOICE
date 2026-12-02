import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DeviceDisclosureSummary, deviceDisclosureHeadline } from './DeviceDisclosureSummary';

describe('deviceDisclosureHeadline', () => {
  it('origin + shop warranty days (effective days win)', () => {
    expect(deviceDisclosureHeadline({ deviceOrigin: 'THAI', effectiveShopWarrantyDays: 60 })).toBe(
      'เครื่องไทย · ประกันร้าน 60 วัน',
    );
  });

  it('unknown origin + zero shop warranty', () => {
    expect(deviceDisclosureHeadline({ deviceOrigin: null, shopWarrantyDays: 0 })).toBe(
      'ยังไม่ระบุไทย/นอก · ไม่มีประกันร้าน',
    );
  });

  it('imported + no warranty info at all = shop terms', () => {
    expect(deviceDisclosureHeadline({ deviceOrigin: 'IMPORTED' })).toBe(
      'เครื่องนอก · ประกันตามเงื่อนไขร้าน',
    );
  });

  it.each([
    { deviceOrigin: 'THAI' as const, effectiveShopWarrantyDays: 60 },
    { deviceOrigin: null, shopWarrantyDays: 0 },
    { deviceOrigin: 'IMPORTED' as const, effectiveShopWarrantyDays: null, shopWarrantyDays: 30 },
  ])('the component first line equals the headline (%o)', (product) => {
    const { container } = render(
      <DeviceDisclosureSummary product={{ ...product, warrantyTerms: 'เงื่อนไขทดสอบ' }} />,
    );
    const firstLine = container.firstElementChild?.firstElementChild;
    expect(firstLine?.textContent).toBe(deviceDisclosureHeadline(product));
  });
});

describe('DeviceDisclosureSummary — เงื่อนไขประกันร้าน', () => {
  const product = {
    deviceOrigin: 'THAI' as const,
    shopWarrantyDays: 30,
    warrantyTerms: '1. ข้อแรก\n2. ข้อสอง',
  };

  it('ค่าเริ่มต้น (หน้าสินค้า / สร้างสัญญา): เงื่อนไขเป็นย่อหน้าเปิดอยู่ ไม่มีกล่องพับ', () => {
    const { container } = render(<DeviceDisclosureSummary product={product} />);
    expect(container.querySelector('details')).toBeNull();
    expect(screen.getByText(/ข้อแรก/)).toBeVisible();
  });

  it('termsCollapsible: เงื่อนไขอยู่ใน <details> "เงื่อนไขประกันร้าน" ที่ปิดไว้ก่อน', () => {
    const { container } = render(<DeviceDisclosureSummary product={product} termsCollapsible />);
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(details?.querySelector('summary')?.textContent).toBe('เงื่อนไขประกันร้าน');
    expect(details?.textContent).toContain('ข้อแรก');
    // บรรทัดแรก (ไทย/นอก · ประกัน) ยังอยู่นอกกล่องพับ
    expect(container.firstElementChild?.firstElementChild?.textContent).toBe(
      deviceDisclosureHeadline(product),
    );
  });

  it('termsCollapsible แต่ไม่มีเงื่อนไข → ไม่มีกล่องพับเปล่า', () => {
    const { container } = render(
      <DeviceDisclosureSummary product={{ ...product, warrantyTerms: null }} termsCollapsible />,
    );
    expect(container.querySelector('details')).toBeNull();
  });
});
