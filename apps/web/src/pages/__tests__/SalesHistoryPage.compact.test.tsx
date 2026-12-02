import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { ReactNode } from 'react';
import SalesHistoryPage from '../SalesHistoryPage';

/**
 * หน้ารายการขาย แบบ ข (เจ้าของเคาะ 2 ธ.ค. 2569) — แถวกระชับ:
 * สินค้า = รุ่น · ความจุ · สี + IMEI (ไม่มีเงื่อนไขประกันในตาราง) · คอลัมน์ "ผู้ขาย" แทน "สาขา"
 * (ชื่อ นามสกุล (ชื่อเล่น) + สาขา) · ต้นทุน = เครื่อง + แถม ตัวเลขเดียวพร้อมบรรทัดแยก · ไม่มีปุ่มในแถว
 */

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), loading: vi.fn() },
}));
const exportToExcel = vi.fn();
vi.mock('@/utils/excel.util', () => ({ exportToExcel: (...a: unknown[]) => exportToExcel(...a) }));
vi.mock('@/components/PdfPreview', () => ({ __esModule: true, default: () => null }));

const apiGet = vi.fn();
vi.mock('@/lib/api', () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => apiGet(...args), post: vi.fn() },
  getErrorMessage: () => 'เกิดข้อผิดพลาด',
}));
let mockRole = 'OWNER';
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'me', role: mockRole, branchId: 'b1' },
    isLoading: false,
    isAuthenticated: true,
  }),
}));

const TERMS = '1. ระยะเวลารับประกัน 30 วัน นับแต่วันที่ซื้อ\n2. ระยะเวลาซ่อม 3-7 วันทำการ';

const baseRow = {
  id: 's1',
  saleNumber: 'SL-TEST-0001',
  saleType: 'EXTERNAL_FINANCE',
  sellingPrice: '16000',
  discount: '0',
  netAmount: '16000',
  earnedAmount: '16000',
  paymentMethod: 'CASH',
  amountReceived: null,
  downPaymentAmount: null,
  financeCompany: 'GFIN',
  financeRefNumber: null,
  financeAmount: '16000',
  notes: null,
  createdAt: '2026-12-02T13:23:00Z',
  deletedAt: null,
  voidReason: null,
  voidedBy: null,
  costPriceSnapshot: '13500',
  giftCostSnapshot: '55',
  profit: '2445',
  pendingTransfer: '16000',
  productDisclosure: { deviceOrigin: 'THAI', shopWarrantyDays: 30, warrantyTerms: TERMS },
  customer: { id: 'c1', name: 'ลูกค้า ทดสอบ', phone: '0810000000' },
  product: {
    id: 'p1',
    name: 'Apple iPhone 13 Pro Max 256GB',
    brand: 'Apple',
    model: 'iPhone 13 Pro Max',
    storage: '256GB',
    color: 'สีน้ำเงิน',
    imeiSerial: '356000000000001',
    serialNumber: null,
  },
  branch: { id: 'b1', name: 'สาขาทดสอบ' },
  salesperson: { id: 'u1', name: 'พนักงาน ทดสอบ', nickname: 'ทด' },
  contract: null,
};

function mockSales(rows: Array<Record<string, unknown>>) {
  apiGet.mockImplementation(async (url: unknown) => {
    if (typeof url !== 'string') return { data: [] };
    if (url.startsWith('/sales/export?'))
      return { data: { data: rows, total: rows.length, asOf: '2026-12-02T13:30:00.000Z' } };
    if (url.startsWith('/sales?')) {
      return {
        data: {
          data: rows,
          total: rows.length,
          page: 1,
          limit: 20,
          totalPages: 1,
          summary: {
            totalAmount: 16000,
            totalDiscount: 0,
            totalProfit: 2445,
            cashCount: 0,
            cashAmount: 0,
            installmentCount: 0,
            installmentAmount: 0,
            financeCount: 1,
            financeAmount: 16000,
          },
        },
      };
    }
    const detail = rows.find((row) => url === `/sales/${row.id}`);
    if (detail) return { data: detail };
    return { data: [] };
  });
}

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

function renderPage(role: string, rows: Array<Record<string, unknown>> = [baseRow]) {
  mockRole = role;
  mockSales(rows);
  return render(<SalesHistoryPage />, { wrapper });
}

const headers = () =>
  Array.from(screen.getByTestId('data-table').querySelectorAll('thead th')).map((th) =>
    th.textContent?.trim(),
  );

async function rowOf(saleNumber: string) {
  const link = await screen.findByText(saleNumber);
  return link.closest('tr') as HTMLElement;
}

beforeEach(() => {
  apiGet.mockReset();
  exportToExcel.mockReset();
  exportToExcel.mockResolvedValue(undefined);
});

describe('SalesHistoryPage แบบ ข — คอลัมน์', () => {
  it('OWNER: ใบขาย · สินค้า · ลูกค้า · ประเภท · ยอดขาย · ต้นทุน · กำไร · รอไฟแนนซ์โอน · ผู้ขาย — ไม่มี สาขา/ปุ่ม', async () => {
    renderPage('OWNER');
    await rowOf('SL-TEST-0001');
    expect(headers()).toEqual([
      'ใบขาย',
      'สินค้า',
      'ลูกค้า',
      'ประเภท',
      'ยอดขาย',
      'ต้นทุน',
      'กำไร',
      'รอไฟแนนซ์โอน',
      'ผู้ขาย',
    ]);
  });

  it.each(['BRANCH_MANAGER', 'SALES'])(
    '%s: ใบขาย · สินค้า · ลูกค้า · ประเภท · ยอดขาย · ผู้ขาย',
    async (role) => {
      renderPage(role);
      await rowOf('SL-TEST-0001');
      expect(headers()).toEqual(['ใบขาย', 'สินค้า', 'ลูกค้า', 'ประเภท', 'ยอดขาย', 'ผู้ขาย']);
    },
  );

  it('OWNER: ความกว้างคอลัมน์ตามแบบ (รวม 1104px — เผื่อกล่อง 1120px ที่จอ 1440)', async () => {
    renderPage('OWNER');
    await rowOf('SL-TEST-0001');
    const widths = Array.from(
      screen.getByTestId('data-table').querySelectorAll('colgroup col'),
    ).map((col) => (col as HTMLElement).style.width);
    expect(widths).toEqual([
      '112px',
      '200px',
      '140px',
      '80px',
      '100px',
      '132px',
      '92px',
      '112px',
      '136px',
    ]);
  });

  it('ใบขาย: เลขที่ + วันที่เวลาในช่องเดียว', async () => {
    renderPage('OWNER');
    const row = await rowOf('SL-TEST-0001');
    const firstCell = row.querySelector('td') as HTMLElement;
    expect(within(firstCell).getByText('SL-TEST-0001')).toBeInTheDocument();
    expect(firstCell.textContent).toMatch(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
  });
});

describe('SalesHistoryPage แบบ ข — ช่องสินค้า', () => {
  it('รุ่น · ความจุ · สี + IMEI · ไม่มียี่ห้อ ไทย/นอก ประกัน หรือเงื่อนไขประกันในตาราง', async () => {
    renderPage('OWNER');
    const row = await rowOf('SL-TEST-0001');
    expect(within(row).getByText('iPhone 13 Pro Max')).toBeInTheDocument();
    expect(within(row).getByText('· 256GB · สีน้ำเงิน')).toBeInTheDocument();
    expect(within(row).getByText('356000000000001')).toBeInTheDocument();
    expect(row.textContent).not.toContain('Apple');
    expect(row.textContent).not.toContain('เครื่องไทย');
    expect(row.textContent).not.toContain('ประกันร้าน');
    expect(row.textContent).not.toContain('ระยะเวลารับประกัน');
  });

  it('ไม่มีความจุ/สี → แสดงเฉพาะส่วนที่มี ไม่ใส่ "—"', async () => {
    renderPage('OWNER', [
      { ...baseRow, product: { ...baseRow.product, storage: null, color: 'สีดำ' } },
    ]);
    const row = await rowOf('SL-TEST-0001');
    expect(within(row).getByText('· สีดำ')).toBeInTheDocument();
    expect((row.querySelectorAll('td')[1] as HTMLElement).textContent).not.toContain('—');
  });

  it('สีอังกฤษ (ชื่อการตลาด) → ต่อชื่อไทยในวงเล็บ · ชื่อที่ไม่รู้จักแสดงตามเดิม', async () => {
    renderPage('OWNER', [
      { ...baseRow, product: { ...baseRow.product, color: 'Sierra Blue' } },
      {
        ...baseRow,
        id: 's2',
        saleNumber: 'SL-TEST-0002',
        product: { ...baseRow.product, color: 'Hyper Neon' },
      },
    ]);
    const known = await rowOf('SL-TEST-0001');
    expect(within(known).getByText('· 256GB · Sierra Blue (สีฟ้า)')).toBeInTheDocument();
    const unknown = await rowOf('SL-TEST-0002');
    expect(within(unknown).getByText('· 256GB · Hyper Neon')).toBeInTheDocument();
  });

  it('แผงรายละเอียด: บรรทัดสินค้าใช้ชื่อสีแบบเดียวกัน · เงื่อนไขประกันพับไว้', async () => {
    renderPage('OWNER', [{ ...baseRow, product: { ...baseRow.product, color: 'Sierra Blue' } }]);
    await userEvent.click(await screen.findByRole('link', { name: 'SL-TEST-0001' }));
    const sheet = await screen.findByRole('dialog', { name: 'รายละเอียดใบขาย' });
    expect(await within(sheet).findByText('· 256GB · Sierra Blue (สีฟ้า)')).toBeInTheDocument();
    expect(within(sheet).getByText('iPhone 13 Pro Max')).toBeInTheDocument();
    const terms = sheet.querySelector('details');
    expect(terms).not.toBeNull();
    expect(terms).not.toHaveAttribute('open');
    expect(terms?.querySelector('summary')?.textContent).toBe('เงื่อนไขประกันร้าน');
    expect(within(sheet).getByText('ผู้ขาย: พนักงาน ทดสอบ (ทด)')).toBeInTheDocument();
  });

  it('แผงรายละเอียด: ลำดับตามแบบ — รุ่น · ความจุ · สี → ไทย/นอก · ประกัน → IMEI → กล่องเงื่อนไข', async () => {
    renderPage('OWNER');
    await userEvent.click(await screen.findByRole('link', { name: 'SL-TEST-0001' }));
    const sheet = await screen.findByRole('dialog', { name: 'รายละเอียดใบขาย' });
    const model = await within(sheet).findByText('iPhone 13 Pro Max');
    const headline = within(sheet).getByText('เครื่องไทย').parentElement as HTMLElement;
    const imei = within(sheet).getByText('356000000000001');
    const terms = sheet.querySelector('details') as HTMLElement;
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(model, headline)).toBe(true);
    expect(follows(headline, imei)).toBe(true);
    expect(follows(imei, terms)).toBe(true);
    expect(sheet.querySelectorAll('details')).toHaveLength(1);
  });

  it('ไม่มีทั้งความจุและสี → รุ่นอย่างเดียว ไม่มีจุดคั่น', async () => {
    renderPage('OWNER', [
      { ...baseRow, product: { ...baseRow.product, storage: null, color: '' } },
    ]);
    const row = await rowOf('SL-TEST-0001');
    const productCell = row.querySelectorAll('td')[1] as HTMLElement;
    expect(productCell.textContent).toBe('iPhone 13 Pro Max356000000000001');
  });

  it('ไม่มีรุ่น → ใช้ชื่อสินค้า', async () => {
    renderPage('OWNER', [
      { ...baseRow, product: { ...baseRow.product, model: '', storage: null, color: null } },
    ]);
    const row = await rowOf('SL-TEST-0001');
    expect(within(row).getByText('Apple iPhone 13 Pro Max 256GB')).toBeInTheDocument();
  });

  it('บิล Tooltify (ไม่มีความจุ/สี) → ชื่อสินค้าในรุ่น + บาร์โค้ด', async () => {
    renderPage('OWNER', [
      {
        ...baseRow,
        id: 'history-1',
        reportSource: 'TOOLTIFY',
        saleNumber: 'TT-0001',
        productDisclosure: undefined,
        salesperson: { name: 'พนักงานเดิม' },
        branch: { name: 'ร้านเดิม' },
        product: {
          name: 'iPhone 12 64GB',
          brand: '',
          model: 'iPhone 12 64GB',
          imeiSerial: '8850000000001',
        },
      },
    ]);
    const row = await rowOf('TT-0001');
    expect(within(row).getByText('iPhone 12 64GB')).toBeInTheDocument();
    expect(within(row).getByText('8850000000001')).toBeInTheDocument();
    expect(within(row).getByText('พนักงานเดิม')).toBeInTheDocument();
    expect(within(row).getByText('ร้านเดิม')).toBeInTheDocument();
  });
});

describe('SalesHistoryPage แบบ ข — ผู้ขาย', () => {
  it('ชื่อ นามสกุล (ชื่อเล่น) + สาขาบรรทัดล่าง', async () => {
    renderPage('BRANCH_MANAGER');
    const row = await rowOf('SL-TEST-0001');
    expect(within(row).getByText('พนักงาน ทดสอบ (ทด)')).toBeInTheDocument();
    expect(within(row).getByText('สาขาทดสอบ')).toBeInTheDocument();
  });

  it('ไม่มีชื่อเล่น → ชื่ออย่างเดียว', async () => {
    renderPage('OWNER', [
      { ...baseRow, salesperson: { id: 'u1', name: 'พนักงาน ทดสอบ', nickname: null } },
    ]);
    const row = await rowOf('SL-TEST-0001');
    expect(within(row).getByText('พนักงาน ทดสอบ')).toBeInTheDocument();
  });

  it('ผู้ยกเลิกในแถวใช้รูปแบบเดียวกัน', async () => {
    renderPage('OWNER', [
      {
        ...baseRow,
        deletedAt: '2026-12-02T14:00:00Z',
        voidReason: 'คีย์ผิดรุ่นเครื่อง',
        voidedBy: { id: 'u9', name: 'ผู้จัดการ ทดสอบ', nickname: 'จัด' },
      },
    ]);
    const row = await rowOf('SL-TEST-0001');
    expect(row.textContent).toContain('โดย ผู้จัดการ ทดสอบ (จัด)');
  });

  it('Excel: คอลัมน์พนักงานใช้ชื่อ (ชื่อเล่น)', async () => {
    renderPage('OWNER');
    await rowOf('SL-TEST-0001');
    await userEvent.click(screen.getByRole('button', { name: /ส่งออก Excel/ }));
    await waitFor(() => expect(exportToExcel).toHaveBeenCalled());
    const arg = exportToExcel.mock.calls[0][0];
    expect(arg.data[0].salesperson).toBe('พนักงาน ทดสอบ (ทด)');
  });
});

describe('SalesHistoryPage แบบ ข — ต้นทุน (OWNER)', () => {
  const costCell = (row: HTMLElement) => row.querySelectorAll('td')[5] as HTMLElement;

  it('มีของแถม (> 0) → ตัวเลขเดียว เครื่อง + แถม พร้อมบรรทัดแยกตัวเล็ก 12px', async () => {
    renderPage('OWNER');
    const row = await rowOf('SL-TEST-0001');
    expect(within(row).getByText('13,555 ฿')).toBeInTheDocument();
    const subLine = within(row).getByText('เครื่อง 13,500 + แถม 55');
    expect(subLine).toHaveClass('text-xs');
    expect(subLine).not.toHaveClass('text-2xs');
  });

  it('ไม่มีของแถม (0) → ตัวเลขเครื่องอย่างเดียว ไม่มีบรรทัดแยก', async () => {
    renderPage('OWNER', [{ ...baseRow, giftCostSnapshot: '0' }]);
    const row = await rowOf('SL-TEST-0001');
    expect(costCell(row).textContent).toBe('13,500 ฿');
  });

  it('มีของแถมแต่ไม่ได้บันทึกต้นทุน (null) → ตัวเลขเครื่อง + "เครื่อง X · ยังไม่รวมของแถม"', async () => {
    renderPage('OWNER', [{ ...baseRow, giftCostSnapshot: null, profit: null }]);
    const row = await rowOf('SL-TEST-0001');
    expect(within(row).getByText('13,500 ฿')).toBeInTheDocument();
    const subLine = within(row).getByText('เครื่อง 13,500 · ยังไม่รวมของแถม');
    expect(subLine).toHaveClass('text-xs', 'text-muted-foreground');
  });

  it('ไม่มีต้นทุน ณ วันขาย → "—" ไม่มีบรรทัดแยก', async () => {
    renderPage('OWNER', [{ ...baseRow, costPriceSnapshot: null, profit: null }]);
    const row = await rowOf('SL-TEST-0001');
    expect(costCell(row).textContent).toBe('—');
  });
});
