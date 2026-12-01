import type { ReactNode } from 'react';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { afterSalesResponse, contractsResponse, purchase } from '@/test/portal-fixtures';
import { renderPortal, routeGet } from '@/test/portal-test-utils';
import WarrantyPage from './WarrantyPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

afterEach(() => {
  get.mockReset();
});

function renderWarranty() {
  return renderPortal(<WarrantyPage />, { entry: '/contract/warranty' });
}

describe('หน้า /contract/warranty (กระดาน 11)', () => {
  it('เคสของฉัน: ชื่อเครื่อง·ชนิดเคส · เลขเคส · ขั้น · ขั้นปัจจุบันมีคำอธิบาย', async () => {
    routeGet(get, {
      contracts: contractsResponse({ purchases: [purchase()] }),
      'after-sales-cases': afterSalesResponse(),
    });
    renderWarranty();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ประกันและเคสของฉัน' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'เคสของฉัน' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'iPhone 15 128GB · ส่งซ่อม' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('เคส AS-20261128-0003 · อัปเดตล่าสุด 29 พ.ย. 2569'),
    ).toBeInTheDocument();
    const steps = screen.getByRole('list', { name: 'ขั้นตอน' });
    const items = within(steps).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[1]).toHaveTextContent('ส่งศูนย์บริการ 29 พ.ย. 69');
    expect(
      screen.getByText('สาขาลพบุรี · ค่าใช้จ่าย: ไม่มีค่าใช้จ่าย (อยู่ในประกัน)'),
    ).toBeInTheDocument();
  });

  it('ประกันของฉัน: เครื่องผ่อน (ประกันศูนย์) + เครื่องซื้อสด (ประกันร้าน) แบบย่อ', async () => {
    routeGet(get, {
      contracts: contractsResponse({ purchases: [purchase()] }),
      'after-sales-cases': { linked: true, cases: [] },
    });
    renderWarranty();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'ประกันของฉัน' }),
    ).toBeInTheDocument();
    for (const text of [
      'ผ่อนกับเรา (BCP2610-00123)',
      'ประกันศูนย์ ถึง 9 ส.ค. 2570',
      'ซื้อเงินสด 26 พ.ย. 2569',
      'ประกันร้าน 90 วัน ถึง 23 ก.พ. 2570',
      '7 วันแรกเปลี่ยนเครื่องได้ หลังจากนั้นซ่อม',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.queryByRole('heading', { name: 'เคสของฉัน' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '095-567-8887' })).toHaveAttribute(
      'href',
      'tel:+66955678887',
    );
  });

  it('โหลดเคสไม่ได้ = ไม่แสดงส่วนเคส (ประกันยังแสดง)', async () => {
    routeGet(get, {
      contracts: contractsResponse(),
      'after-sales-cases': httpError(503),
    });
    renderWarranty();
    expect(await screen.findByText('ผ่อนกับเรา (BCP2610-00123)')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'เคสของฉัน' })).not.toBeInTheDocument();
  });

  it('ไม่มีเครื่องเลย', async () => {
    routeGet(get, {
      contracts: contractsResponse({ contracts: [], purchases: [] }),
      'after-sales-cases': { linked: true, cases: [] },
    });
    renderWarranty();
    expect(await screen.findByText('ยังไม่มีเครื่องที่ซื้อกับเรา')).toBeInTheDocument();
  });
});
