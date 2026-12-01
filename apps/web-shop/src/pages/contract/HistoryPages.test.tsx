import type { ReactNode } from 'react';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RECEIPT_ID,
  contractsResponse,
  historyResponse,
  receiptRows,
} from '@/test/portal-fixtures';
import { renderPortal, routeGet } from '@/test/portal-test-utils';
import HistoryPage from './HistoryPage';
import ReceiptsPage from './ReceiptsPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

afterEach(() => {
  get.mockReset();
});

describe('ประวัติชำระเงิน (กระดาน 10)', () => {
  it('แถวตาม mockup + สรุป + แท็บ', async () => {
    routeGet(get, { history: historyResponse(), contracts: contractsResponse() });
    renderPortal(<HistoryPage />, { entry: '/contract/history' });
    // รอให้ข้อมูลมาก่อน (h1 ขึ้นทันทีจาก PortalPage) — สรุปต้องรอทั้งประวัติและสัญญา
    await screen.findByText('ชำระแล้ว 4 จาก 12 งวด · รวม 6,113.32 บาท');
    expect(screen.getByRole('heading', { level: 1, name: 'ประวัติชำระเงิน' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'เลือกหน้า' });
    expect(within(nav).getByRole('link', { name: 'ประวัติชำระเงิน' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'ใบเสร็จของฉัน' })).toHaveAttribute(
      'href',
      '/contract/receipts',
    );
    for (const text of [
      'งวดที่ 4',
      '14 พ.ย. 2569 · QR พร้อมเพย์',
      '16 ต.ค. 2569 · เงินสดที่สาขา',
      '1,565.83',
      'รวมค่าปรับ 50.00',
      '13 ส.ค. 2569 · โอนเงิน',
      'ชำระแล้ว 4 จาก 12 งวด · รวม 6,113.32 บาท',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'สัญญาของฉัน' })).toHaveAttribute('href', '/contract');
  });

  it('ยังไม่มีประวัติ', async () => {
    routeGet(get, {
      history: { customer: { name: 'สมหญิง ใจดี' }, payments: [] },
      contracts: contractsResponse(),
    });
    renderPortal(<HistoryPage />, { entry: '/contract/history' });
    expect(await screen.findByText('ยังไม่มีประวัติชำระ')).toBeInTheDocument();
  });

  it('หลายสัญญา = หัวข้อแยกตามสัญญา', async () => {
    const history = historyResponse();
    history.payments.push({
      ...history.payments[0],
      contractNumber: 'BCP2611-00001',
      installmentNo: 1,
    });
    routeGet(get, { history, contracts: contractsResponse() });
    renderPortal(<HistoryPage />, { entry: '/contract/history' });
    expect(
      await screen.findByRole('heading', { level: 2, name: 'สัญญา BCP2610-00123' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'สัญญา BCP2611-00001' }),
    ).toBeInTheDocument();
  });
});

describe('ใบเสร็จของฉัน (กระดาน 10 แท็บที่สอง)', () => {
  it('เลขใบ ป้าย ยอด + ลิงก์ PDF แท็บใหม่ · ใบที่ยังไม่มีไฟล์บอกเป็นข้อความ', async () => {
    routeGet(get, { receipts: receiptRows() });
    renderPortal(<ReceiptsPage />, { entry: '/contract/receipts' });
    await screen.findByText('RT-202611-00184');
    expect(screen.getByRole('heading', { level: 1, name: 'ใบเสร็จของฉัน' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'เลือกหน้า' })).getByRole('link', {
        name: 'ใบเสร็จของฉัน',
      }),
    ).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('ค่างวด งวดที่ 4 · 1,515.83 บาท')).toBeInTheDocument();
    const pdf = screen.getByRole('link', { name: 'เปิดใบเสร็จ RT-202611-00184 (PDF) ในแท็บใหม่' });
    expect(pdf).toHaveAttribute('href', `/api/shop/account/receipts/${RECEIPT_ID}/download`);
    expect(pdf).toHaveAttribute('target', '_blank');
    expect(pdf).toHaveTextContent('PDF');
    expect(screen.getByText('ค่างวด งวดที่ 3 · 1,565.83 บาท')).toBeInTheDocument();
    expect(screen.getByText('ยังไม่มีไฟล์')).toBeInTheDocument();
    expect(
      screen.getByText('กด PDF แล้วใบเสร็จเปิดในแท็บใหม่ บันทึกหรือส่งต่อได้จากแท็บนั้น'),
    ).toBeInTheDocument();
  });

  it('ยังไม่มีใบเสร็จ', async () => {
    routeGet(get, { receipts: [] });
    renderPortal(<ReceiptsPage />, { entry: '/contract/receipts' });
    expect(await screen.findByText('ยังไม่มีใบเสร็จ')).toBeInTheDocument();
  });
});
