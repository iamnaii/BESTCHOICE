import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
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
