import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  DeviceDisclosureSummary,
  WarrantyTermsDetails,
  deviceDisclosureHeadline,
} from './DeviceDisclosureSummary';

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

  it('hideTerms (แผงใบขาย): ไม่แสดงเงื่อนไขในสรุป — บรรทัดไทย/นอก · ประกัน + อะไหล่ยังอยู่', () => {
    const { container } = render(
      <DeviceDisclosureSummary
        product={{ ...product, partsHistory: 'ORIGINAL' as const }}
        hideTerms
      />,
    );
    expect(container.querySelector('details')).toBeNull();
    expect(screen.queryByText(/ข้อแรก/)).toBeNull();
    expect(container.firstElementChild?.firstElementChild?.textContent).toBe(
      deviceDisclosureHeadline(product),
    );
    expect(container.firstElementChild?.children).toHaveLength(2);
  });
});

describe('WarrantyTermsDetails — กล่องเงื่อนไขประกันร้านแบบพับ', () => {
  it('<details> "เงื่อนไขประกันร้าน" ปิดไว้ก่อน · แตะง่ายบนมือถือ (min-h-11) · จอใหญ่ min-h-9', () => {
    const { container } = render(<WarrantyTermsDetails terms={'1. ข้อแรก\n2. ข้อสอง'} />);
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    const summary = details?.querySelector('summary');
    expect(summary?.textContent).toBe('เงื่อนไขประกันร้าน');
    expect(summary).toHaveClass('min-h-11', 'sm:min-h-9');
    expect(details?.textContent).toContain('ข้อแรก');
  });

  it('ไม่มีเงื่อนไข → ไม่มีกล่องพับเปล่า', () => {
    const { container } = render(<WarrantyTermsDetails terms={null} />);
    expect(container.querySelector('details')).toBeNull();
    const { container: blank } = render(<WarrantyTermsDetails terms="  " />);
    expect(blank.querySelector('details')).toBeNull();
  });
});
