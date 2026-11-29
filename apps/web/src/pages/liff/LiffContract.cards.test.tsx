import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LiffContractResponse, LiffDeviceWarranty } from '@installment/shared';
import { liffApi } from '@/lib/api';
import LiffContract from './LiffContract';

vi.mock('@/hooks/useLiffInit', () => ({
  useLiffInit: () => ({ lineId: 'U-test', loading: false, error: null }),
}));
vi.mock('@/lib/api', () => ({
  liffApi: { get: vi.fn(), post: vi.fn() },
  getErrorMessage: (e: unknown) => String(e),
}));

const device: LiffDeviceWarranty = {
  title: 'Apple iPhone 13 128GB',
  imeiSerial: '356789104523781',
  purchasedAt: '2026-11-27T05:00:00.000Z',
  shopWarrantyStartDate: '2026-11-27T05:00:00.000Z',
  shopWarrantyEndDate: '2027-01-26T05:00:00.000Z',
  shopWarrantyDays: 60,
  shopWarrantyDaysLeft: 58,
  manufacturerWarrantyEndDate: null,
  manufacturerWarrantyDaysLeft: null,
  exchangeUntil: null,
  exchangeDaysLeft: null,
  status: 'IN_SHOP_WARRANTY',
};

const contract = {
  id: 'con1',
  contractNumber: 'CT-6911-00042',
  status: 'ACTIVE',
  dunningStage: 'NONE',
  daysOverdue: 0,
  product: 'Apple iPhone 13',
  sellingPrice: 18000,
  downPayment: 0,
  monthlyPayment: 1515.83,
  totalMonths: 12,
  paidInstallments: 0,
  totalOutstanding: 18189.96,
  createdAt: '2026-11-25T05:00:00.000Z',
  payments: [
    { installmentNo: 1, dueDate: '2026-12-27T05:00:00.000Z', amountDue: 1515.83, amountPaid: 0, lateFee: 0, status: 'PENDING', paidDate: null, paymentMethod: null },
  ],
  journey: {
    credit: { checkedAt: '2026-11-25T05:00:00.000Z', approvedAt: '2026-11-26T05:00:00.000Z' },
    startedAt: '2026-11-27T05:00:00.000Z',
    finishedAt: null,
    finishKind: null,
    remainingInstallments: 12,
    scheduledEndDate: '2027-11-27T05:00:00.000Z',
  },
  warranty: device,
} as const;

function mockApi(data: Partial<LiffContractResponse>) {
  vi.mocked(liffApi.get).mockImplementation(async (url: string) => {
    if (String(url).startsWith('/line-oa/liff/consent')) return { data: { consent: true, consentAt: null } };
    return { data: { customer: { name: 'สมชาย' }, contracts: [], purchases: [], warrantyTerms: ['ข้อ 1'], ...data } };
  });
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <LiffContract />
    </QueryClientProvider>,
  );
}

describe('LiffContract — การ์ด CRM ก้อน 2', () => {
  beforeEach(() => vi.mocked(liffApi.get).mockReset());

  it('ผ่อนอยู่: การ์ดสถานะอยู่หลังหัวข้อ เกี่ยวกับสัญญา · การ์ดประกันอยู่ก่อน ตารางชำระเงิน', async () => {
    mockApi({ contracts: [contract as never] });
    renderPage();
    const journey = await screen.findByRole('region', { name: 'สถานะของคุณ' });
    const warranty = screen.getByRole('region', { name: device.title });
    const about = screen.getByText('เกี่ยวกับสัญญา');
    const schedule = screen.getByText('ตารางชำระเงิน');
    const order = (a: Node, b: Node) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(order(about, journey)).toBeTruthy();
    expect(order(journey, warranty)).toBeTruthy();
    expect(order(warranty, schedule)).toBeTruthy();
  });

  it('มีทั้งสัญญาและเครื่องซื้อสด ⇒ ส่วน เครื่องอื่นที่ซื้อกับร้าน ท้ายหน้า', async () => {
    mockApi({
      contracts: [contract as never],
      purchases: [{ saleId: 's1', saleType: 'CASH', purchasedAt: '2026-11-15T05:00:00.000Z', device: { ...device, title: 'Samsung A55 256GB', imeiSerial: 'X2' } }],
    });
    renderPage();
    const section = await screen.findByRole('region', { name: 'เครื่องอื่นที่ซื้อกับร้าน' });
    expect(within(section).getByRole('link', { name: /ดูใบเสร็จ/ })).toBeInTheDocument();
  });

  it('ไม่มีสัญญาแต่มีเครื่องซื้อสด ⇒ หน้า เครื่องของฉัน แทน ไม่มีสัญญา', async () => {
    mockApi({
      purchases: [{ saleId: 's1', saleType: 'CASH', purchasedAt: '2026-11-15T05:00:00.000Z', device }],
    });
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'เครื่องของฉัน' })).toBeInTheDocument();
    expect(screen.queryByText('ไม่มีสัญญา')).not.toBeInTheDocument();
    expect(screen.getByText(/เครื่องที่ซื้อกับร้าน 1 เครื่อง/)).toBeInTheDocument();
  });

  it('ไม่มีทั้งสัญญาและเครื่อง ⇒ ไม่มีสัญญา (เดิม) · API เก่าที่ไม่ส่ง purchases ก็เหมือนกัน', async () => {
    vi.mocked(liffApi.get).mockImplementation(async (url: string) =>
      String(url).startsWith('/line-oa/liff/consent')
        ? { data: { consent: true, consentAt: null } }
        : { data: { customer: { name: 'สมชาย' }, contracts: [] } },
    );
    renderPage();
    expect(await screen.findByText('ไม่มีสัญญา')).toBeInTheDocument();
  });

  it('API เก่าที่ไม่ส่ง journey/warranty ⇒ ไม่แสดงการ์ดใหม่ หน้าไม่พัง', async () => {
    const { journey: _j, warranty: _w, ...oldContract } = contract;
    mockApi({ contracts: [oldContract as never] });
    renderPage();
    expect(await screen.findByText('เกี่ยวกับสัญญา')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'สถานะของคุณ' })).not.toBeInTheDocument();
  });
});
