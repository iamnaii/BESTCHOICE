import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  OwnerHomeIntake,
  OwnerHomeResponse,
  OwnerSection,
  OwnerWorkItem,
} from '@installment/shared';
import OwnerHomePage from './index';
import OwnerIntakePage from './OwnerIntakePage';
import { getSidebarForRole, resolveZoneForPath } from '@/config/menu';
import type { ReactNode } from 'react';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  companies: ['SHOP', 'FINANCE'],
  zone: 'shop',
  userId: 'owner',
}));
vi.mock('@/lib/api', () => ({ default: { get: mocks.get } }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: mocks.userId,
      role: 'OWNER',
      accessibleCompanies: mocks.companies,
      branchId: null,
    },
  }),
}));
vi.mock('@/components/layout/LayoutContext', () => ({
  useLayout: () => ({ workZone: mocks.zone }),
}));

const asOf = '2026-12-01T17:30:00.000Z'; // 00:30 on 2 December in Bangkok
// Owner-approved wording (2 Dec 2026) — pinned so any change is deliberate.
const LEGACY_FOOTNOTE =
  'ช่วงก่อน 1 ธ.ค. 2569 ใช้ยอดขาย กำไร และเครื่องรับเข้าจากระบบเก่า (Tooltify) — กำไรของระบบเก่าคือราคาขายลบต้นทุนตามที่ระบบเก่าบันทึก ไม่ใช่กำไรตามบัญชี';
const RECEIVED_NOTE =
  'รับเข้านับเครื่องจากผู้จัดจำหน่าย เครื่องรับซื้อหรือเทิร์น และเครื่องที่ลงรับตรงในทะเบียน ส่วนเครื่องโอนระหว่างสาขาดูได้ในรายการรับเข้า';
const RECEIVED_HISTORY = ' · ช่วงก่อน 1 ธ.ค. 2569 นับจากประวัติรับเข้าของระบบเก่า';
const ok = <T,>(data: T): OwnerSection<T> => ({ status: 'ready', data });
const emptyQueue = ok<OwnerWorkItem>({ label: '', count: 0, amount: null, href: '/' });
const intake: OwnerHomeIntake = {
  asOf,
  date: '2026-12-02',
  counts: { total: 6, phones: 4, tablets: 1, unknown: 1 },
  costSummary: {
    totalCost: 600,
    suppliers: [{ key: 'supplier:test', name: 'ร้านทดสอบ', quantity: 6, totalCost: 600 }],
    variants: [
      {
        brand: 'ทดสอบ',
        model: 'โทรศัพท์',
        storage: '128GB',
        color: 'ดำ',
        quantity: 4,
        totalCost: 400,
      },
      {
        brand: 'ทดสอบ',
        model: 'โทรศัพท์',
        storage: '256GB',
        color: 'ฟ้า',
        quantity: 2,
        totalCost: 200,
      },
    ],
  },
  transfers: 1,
  branches: [{ id: 'west', name: 'สาขาตะวันตก' }],
  failedSources: [],
  page: 1,
  limit: 20,
  totalRows: 6,
  rows: Array.from({ length: 6 }, (_, i) => ({
    id: 'intake-' + i,
    productId: 'product-' + i,
    receivedAt: asOf,
    brand: 'ทดสอบ',
    model: 'โทรศัพท์',
    storage: '128GB',
    color: i === 0 ? 'Sierra Blue' : 'ดำ',
    unitCost: 100,
    supplierId: 'test',
    supplierName: 'ร้านทดสอบ',
    identifierSuffix: String(1230 + i),
    category: 'PHONE',
    source: 'SUPPLIER',
    branchId: 'west',
    branchName: 'สาขาตะวันตก',
    documentNumber: 'GR-' + i,
    href: '/purchase-orders/po/goods-receivings/gr-' + i + '/print?zone=shop',
  })),
};
const home: OwnerHomeResponse = {
  asOf,
  companies: ['SHOP', 'FINANCE'],
  devices: {
    periods: {
      today: { start: '2026-12-01T17:00:00Z', end: asOf },
      monthToDate: { start: '2026-11-30T17:00:00Z', end: asOf },
      previousToDate: { start: '2026-10-31T17:00:00Z', end: '2026-11-01T17:30:00Z' },
      previousMonth: { start: '2026-10-31T17:00:00Z', end: '2026-11-30T16:59:59.999Z' },
    },
    sold: ok({ today: 1, monthToDate: 7, previousToDate: 8, previousMonth: 25 }),
    received: ok({ today: 6, monthToDate: 10, previousToDate: 0, previousMonth: 18 }),
  },
  intake: ok(intake),
  shop: ok({
    sales: ok({
      amount: 12000,
      units: 1,
      employees: [{ id: 'staff', name: 'พนักงานทดสอบ', amount: 12000, units: 1 }],
      employeesByPeriod: {
        today: [{ id: 'staff', name: 'พนักงานทดสอบ', nickname: 'ต้น', amount: 12000, units: 1 }],
        monthToDate: [{ id: 'staff', name: 'พนักงานทดสอบ', amount: 84000, units: 7 }],
        previousToDate: [],
        previousMonth: [{ id: 'staff', name: 'พนักงานทดสอบ', amount: 93000, units: 25 }],
      },
    }),
    cashVariance: emptyQueue,
    poApproval: emptyQueue,
    stockApproval: emptyQueue,
    branches: ok([
      { id: 'west', name: 'สาขาตะวันตก', profit: 2500, units: 2, sales: 12000, known: 1, bills: 2 },
    ]),
    payables: ok({
      count: 1,
      amount: 188,
      rows: [{ id: 'po1', number: 'PO-01', dueDate: asOf, amount: 188 }],
    }),
  }),
  financeWork: emptyQueue,
  finance: ok({
    receipts: { amount: null, status: 'review', rows: [] },
    portfolio: { overdue: 1700, dueToday: 500, outstanding: 5000, aging: [], branches: [] },
  }),
  profit: ok({
    current: {
      month: '2026-12',
      partial: true,
      perCompany: { SHOP: 100, FINANCE: 200 },
      consolidated: { amount: null, count: null, eliminated: null, status: 'review', issues: [] },
    },
    trend: [],
  }),
};

function show(content: ReactNode, path = '/owner-home') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } },
  });
  const wrap = (children: ReactNode) => (
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
  const result = render(wrap(content));
  return { ...result, refresh: (next: ReactNode) => result.rerender(wrap(next)) };
}

beforeEach(() => {
  mocks.get.mockReset();
  mocks.companies = ['SHOP', 'FINANCE'];
  mocks.zone = 'shop';
  mocks.userId = 'owner';
});

describe('ภาพรวมเจ้าของ', () => {
  it('opens Bangkok-cutoff sales, lists five intake documents, and keeps partial receipt/profit totals blank', async () => {
    mocks.get.mockResolvedValue({ data: home });
    show(<OwnerHomePage />);
    expect(await screen.findByRole('heading', { name: 'ภาพรวมเจ้าของ' })).toBeInTheDocument();
    expect(screen.getByText('ไม่มีงานค้าง')).toBeInTheDocument();
    expect(screen.getByText('รอตรวจใบเสร็จ')).toBeInTheDocument();
    expect(screen.getByText('รอตรวจยอดระหว่าง SHOP กับ FINANCE')).toBeInTheDocument();
    const staff = within(screen.getByRole('table', { name: 'ยอดขายรายพนักงาน' }));
    const today = within(staff.getByRole('rowgroup', { name: 'วันนี้' }));
    expect(today.getByRole('row', { name: 'พนักงานทดสอบ (ต้น) 1 12,000' })).toBeVisible();
    for (const [period, total] of [
      ['วันนี้', 'รวม 1 12,000'],
      ['เดือนนี้ถึงวันนี้', 'รวม 7 84,000'],
      ['ช่วงเดียวกันเดือนก่อน', 'ไม่มีรายการขาย 0 0'],
      ['เดือนที่แล้วเต็มเดือน', 'รวม 25 93,000'],
    ]) {
      const group = within(staff.getByRole('rowgroup', { name: period }));
      expect(group.getAllByRole('row')[0]).toHaveAccessibleName(expect.stringContaining(total));
    }
    expect(staff.queryByRole('combobox')).not.toBeInTheDocument();
    const sale = new URL(
      screen.getByRole('link', { name: /ยอดขาย SHOP วันนี้/ }).getAttribute('href')!,
      'http://local',
    );
    expect(Object.fromEntries(sale.searchParams)).toEqual({
      zone: 'shop',
      startDate: '2026-12-02',
      endDate: '2026-12-02',
      asOf,
      ownerShopSales: 'true',
    });
    expect(screen.getAllByRole('link', { name: /^GR-/ })).toHaveLength(5);
    expect(screen.queryByText('GR-5')).not.toBeInTheDocument();
    const devices = within(screen.getByRole('table', { name: 'รายการรายเครื่อง' }));
    expect(devices.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'รุ่น',
      'ความจุ',
      'สี',
      'สาขาที่รับ',
      'ผู้จัดจำหน่าย',
      'ต้นทุน',
    ]);
    expect(devices.getAllByRole('rowheader')).toHaveLength(5);
    const device = within(devices.getByRole('link', { name: 'GR-0' }).closest('tr')!);
    expect(device.getByText('ทดสอบ โทรศัพท์')).toBeVisible();
    expect(device.getByText('Sierra Blue (สีฟ้า)')).toBeVisible();
    expect(device.getByText('ร้านทดสอบ')).toBeVisible();
    expect(device.getByText('100 บาท')).toBeVisible();
    const more = new URL(
      screen.getByRole('link', { name: 'ดูทั้งหมด' }).getAttribute('href')!,
      'http://local',
    );
    expect(Object.fromEntries(more.searchParams)).toEqual({
      zone: 'shop',
      date: intake.date,
      asOf,
    });
    fireEvent.click(screen.getByRole('button', { name: 'เปรียบเทียบสาขา' }));
    const drill = within(await screen.findByRole('dialog'));
    expect(drill.getByText(/คิดจาก 1 ใน 2 บิล/)).toBeInTheDocument();
    expect(drill.getByRole('link', { name: /เปิดบิลที่ขาดต้นทุน/ }).getAttribute('href')).toContain(
      'branchId=west&missingCost=true',
    );
  });

  it('shows daily, month-to-date and last full month with the same-cutoff comparison on the owner page', async () => {
    if (home.profit.status !== 'ready') throw new Error('profit fixture');
    const figure = (amount: number, start: string, end: string) => ({
      status: 'ready' as const,
      amount,
      start,
      end,
    });
    mocks.get.mockResolvedValue({
      data: {
        ...home,
        profit: ok({
          ...home.profit.data,
          comparison: {
            today: figure(375, '2026-12-01T17:00:00Z', asOf),
            monthToDate: figure(525, '2026-11-30T17:00:00Z', asOf),
            previousMonth: figure(500, '2026-10-31T17:00:00Z', '2026-11-30T16:59:59.999Z'),
            previousToDate: figure(200, '2026-10-31T17:00:00Z', '2026-11-01T17:30:00Z'),
            changeAmount: 325,
            changePercent: 162.5,
          },
        }),
      },
    });
    show(<OwnerHomePage />);
    const devices = within(
      await screen.findByRole('region', { name: 'ยอดขาย รับเข้า และกำไรสุทธิ' }),
    );
    const cell = (period: RegExp, index: number) =>
      within(devices.getByRole('row', { name: period })).getAllByRole('cell')[index];
    expect(cell(/^วันนี้/, 0)).toHaveTextContent('1 เครื่อง');
    expect(cell(/^วันนี้/, 1)).toHaveTextContent('6 เครื่อง');
    expect(cell(/^วันนี้/, 2)).toHaveTextContent('375 บาท');
    expect(cell(/^เดือนนี้ถึงวันนี้/, 0)).toHaveTextContent('ลด 1 เครื่อง (12.5%)');
    expect(cell(/^เดือนนี้ถึงวันนี้/, 1)).toHaveTextContent('เพิ่ม 10 เครื่อง');
    expect(cell(/^เดือนนี้ถึงวันนี้/, 2)).toHaveTextContent('525 บาท');
    expect(cell(/^เดือนนี้ถึงวันนี้/, 2)).toHaveTextContent('เพิ่ม 325 บาท (162.5%)');
    expect(cell(/^เดือนที่แล้วเต็มเดือน/, 0)).toHaveTextContent('25 เครื่อง');
    expect(cell(/^เดือนที่แล้วเต็มเดือน/, 1)).toHaveTextContent('18 เครื่อง');
    expect(cell(/^เดือนที่แล้วเต็มเดือน/, 2)).toHaveTextContent('500 บาท');
    expect(cell(/^ช่วงเดียวกันเดือนก่อน/, 2)).toHaveTextContent('200 บาท');
    expect(screen.queryByRole('tab', { name: 'กำไร (บาท)' })).not.toBeInTheDocument();
  });

  it('keeps zero sales visible and withholds only the unresolved intake period', async () => {
    const devices = home.devices!;
    mocks.get.mockResolvedValue({
      data: {
        ...home,
        devices: {
          ...devices,
          sold: ok({ today: 0, monthToDate: 0, previousMonth: 14, previousToDate: 2 }),
          received: ok({ today: 3, monthToDate: 3, previousMonth: null, previousToDate: null }),
        },
      },
    });
    show(<OwnerHomePage />);
    const panel = within(
      await screen.findByRole('region', { name: 'ยอดขาย รับเข้า และกำไรสุทธิ' }),
    );
    const today = panel.getByRole('row', { name: /^วันนี้/ });
    expect(within(today).getAllByRole('cell')[0]).toHaveTextContent('0 เครื่อง');
    expect(within(today).getAllByRole('cell')[1]).toHaveTextContent('3 เครื่อง');
    const prior = within(panel.getByRole('row', { name: /^เดือนที่แล้วเต็มเดือน/ })).getAllByRole(
      'cell',
    );
    expect(prior[0]).toHaveTextContent('14 เครื่อง');
    expect(prior[1]).toHaveTextContent('รอตรวจยอด');
  });

  it('fetches the bank detail only on open and retries just that report at the original cutoff', async () => {
    mocks.get
      .mockResolvedValueOnce({ data: home })
      .mockResolvedValueOnce({ data: { status: 'unavailable' } })
      .mockResolvedValueOnce({
        data: ok({
          rows: [
            { company: 'SHOP', accountCode: '11-123', name: 'บัญชีหน้าร้าน', balance: 123.45 },
            { company: 'FINANCE', accountCode: '11-123', name: 'บัญชีไฟแนนซ์', balance: 444 },
            { company: 'UNATTRIBUTED', accountCode: '11-101', name: 'บัญชีรอตรวจ', balance: 20 },
          ],
        }),
      });
    show(<OwnerHomePage />);
    await screen.findByText('รวม 6 เครื่อง');
    const suppliers = screen.getByRole('table', { name: 'ต้นทุนแยกตามผู้จัดจำหน่าย' });
    expect(within(suppliers).getByRole('row', { name: 'ร้านทดสอบ 6 600 บาท' })).toBeVisible();
    expect(screen.getByText('ต้นทุนรวม 600 บาท')).toBeVisible();
    expect(mocks.get).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'ยอดธนาคารตามบัญชี' }));
    const modal = within(await screen.findByRole('dialog'));
    await modal.findByText('โหลดยอดธนาคารตามบัญชีไม่ได้');
    fireEvent.click(modal.getByRole('button', { name: 'ลองใหม่' }));
    expect(await modal.findByText('ยังไม่ระบุฝ่าย')).toBeInTheDocument();
    expect(modal.getByText('ยอดรวม SHOP').parentElement).toHaveTextContent('123.45 บาท');
    expect(mocks.get.mock.calls.slice(1).map(([path]) => path)).toEqual([
      '/owner-home/banks',
      '/owner-home/banks',
    ]);
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/owner-home/banks',
      expect.objectContaining({ params: { asOf }, signal: expect.any(AbortSignal) }),
    );
  });

  it('loads prior profit periods only after opening the profit detail', async () => {
    if (home.profit.status !== 'ready') throw Error('profit fixture');
    const report = {
      ...home.profit.data,
      trend: [{ ...home.profit.data.current, month: '2026-11', partial: false }],
    };
    mocks.get.mockResolvedValueOnce({ data: home }).mockResolvedValueOnce({ data: ok(report) });
    show(<OwnerHomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'ดูรายละเอียดกำไร' }));
    const modal = within(await screen.findByRole('dialog'));
    expect(await modal.findByText(/พฤศจิกายน/)).toBeInTheDocument();
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/owner-home/profit',
      expect.objectContaining({ params: { asOf }, signal: expect.any(AbortSignal) }),
    );
  });

  it('marks Tooltify periods, explains them once per table and tags old-system salespeople', async () => {
    if (home.shop?.status !== 'ready' || home.shop.data.sales.status !== 'ready')
      throw Error('shop fixture');
    const sales = home.shop.data.sales.data;
    mocks.get.mockResolvedValue({
      data: {
        ...home,
        legacyHistory: { periods: ['previousMonth'] },
        shop: ok({
          ...home.shop.data,
          sales: ok({
            ...sales,
            employeesByPeriod: {
              ...sales.employeesByPeriod,
              previousMonth: [
                { id: 'tooltify:สมชาย', name: 'สมชาย', amount: 39800, units: 3 },
                ...sales.employeesByPeriod.previousMonth,
              ],
            },
          }),
        }),
      },
    });
    show(<OwnerHomePage />);
    const comparison = within(
      await screen.findByRole('region', { name: 'ยอดขาย รับเข้า และกำไรสุทธิ' }),
    );
    expect(
      within(comparison.getByRole('row', { name: /^เดือนที่แล้วเต็มเดือน/ })).getByText(
        'ข้อมูลจากระบบเก่า',
      ),
    ).toBeVisible();
    for (const period of [/^วันนี้/, /^เดือนนี้ถึงวันนี้/])
      expect(
        within(comparison.getByRole('row', { name: period })).queryByText('ข้อมูลจากระบบเก่า'),
      ).not.toBeInTheDocument();
    expect(comparison.getAllByText(LEGACY_FOOTNOTE)).toHaveLength(1);
    expect(comparison.getByText(RECEIVED_NOTE + RECEIVED_HISTORY)).toBeVisible();
    expect(comparison.queryByText(/ยังระบุสาขาไม่ได้/)).not.toBeInTheDocument();

    const staff = within(screen.getByRole('region', { name: 'ยอดขายรายพนักงาน' }));
    const prior = within(staff.getByRole('rowgroup', { name: 'เดือนที่แล้วเต็มเดือน' }));
    expect(prior.getByRole('row', { name: 'สมชาย · ระบบเก่า 3 39,800' })).toBeVisible();
    expect(prior.getByRole('row', { name: 'พนักงานทดสอบ 25 93,000' })).toBeVisible();
    expect(prior.getByText('ข้อมูลจากระบบเก่า')).toBeVisible();
    expect(
      within(staff.getByRole('rowgroup', { name: 'วันนี้' })).queryByText('ข้อมูลจากระบบเก่า'),
    ).not.toBeInTheDocument();
    expect(staff.getAllByText(LEGACY_FOOTNOTE)).toHaveLength(1);
  });

  it('shows no old-system label or note when no period uses Tooltify history', async () => {
    mocks.get.mockResolvedValue({ data: home });
    show(<OwnerHomePage />);
    await screen.findByRole('region', { name: 'ยอดขาย รับเข้า และกำไรสุทธิ' });
    expect(screen.queryByText('ข้อมูลจากระบบเก่า')).not.toBeInTheDocument();
    expect(screen.queryByText(LEGACY_FOOTNOTE)).not.toBeInTheDocument();
    expect(screen.queryByText(/ระบบเก่า/)).not.toBeInTheDocument();
    expect(screen.getByText(RECEIVED_NOTE)).toBeVisible();
  });

  it('says how many old-system devices could not be placed in a branch yet', async () => {
    mocks.get.mockResolvedValue({
      data: {
        ...home,
        legacyHistory: {
          periods: ['previousToDate', 'previousMonth'],
          unattributedDevices: { previousToDate: 4, previousMonth: 2 },
        },
      },
    });
    const view = show(<OwnerHomePage />);
    const comparison = within(
      await screen.findByRole('region', { name: 'ยอดขาย รับเข้า และกำไรสุทธิ' }),
    );
    expect(
      comparison.getByText(
        'ประวัติ 2 เครื่องในช่วงนี้ยังระบุสาขาไม่ได้ จึงยังไม่รวมในจำนวนขายได้ (ยอดขายและกำไรรวมแล้ว)',
      ),
    ).toBeVisible();
    view.unmount();
    mocks.get.mockResolvedValue({
      data: {
        ...home,
        legacyHistory: {
          periods: ['previousToDate', 'previousMonth'],
          unattributedDevices: { previousToDate: 4 },
        },
      },
    });
    show(<OwnerHomePage />);
    expect(
      await screen.findByText(
        'ประวัติ 4 เครื่องในช่วงนี้ยังระบุสาขาไม่ได้ จึงยังไม่รวมในจำนวนขายได้ (ยอดขายและกำไรรวมแล้ว)',
      ),
    ).toBeVisible();
  });

  it('shows the pre-cutover periods as not loaded when the old-system read failed', async () => {
    const devices = home.devices!;
    mocks.get.mockResolvedValue({
      data: {
        ...home,
        devices: {
          ...devices,
          sold: ok({ today: 1, monthToDate: 7, previousToDate: null, previousMonth: null }),
        },
        legacyHistory: { periods: [], unavailable: ['previousToDate', 'previousMonth'] },
      },
    });
    show(<OwnerHomePage />);
    const comparison = within(
      await screen.findByRole('region', { name: 'ยอดขาย รับเข้า และกำไรสุทธิ' }),
    );
    const prior = comparison.getByRole('row', { name: /^เดือนที่แล้วเต็มเดือน/ });
    expect(within(prior).getAllByRole('cell')[0]).toHaveTextContent('โหลดไม่ได้');
    expect(
      within(comparison.getByRole('row', { name: /^วันนี้/ })).getAllByRole('cell')[0],
    ).toHaveTextContent('1 เครื่อง');
    expect(comparison.getByRole('button', { name: 'โหลดจำนวนเครื่องอีกครั้ง' })).toBeVisible();
    const staff = within(screen.getByRole('region', { name: 'ยอดขายรายพนักงาน' }));
    expect(
      within(staff.getByRole('rowgroup', { name: 'เดือนที่แล้วเต็มเดือน' })).getByText(
        'โหลดยอดขายช่วงนี้ไม่ได้',
      ),
    ).toBeVisible();
    expect(
      within(staff.getByRole('rowgroup', { name: 'วันนี้' })).getByRole('row', {
        name: 'พนักงานทดสอบ (ต้น) 1 12,000',
      }),
    ).toBeVisible();
  });

  it('adds Tooltify profit inside that month’s total in the profit detail, labelled', async () => {
    if (home.profit.status !== 'ready') throw Error('profit fixture');
    const ledger = {
      ...home.profit.data.current,
      consolidated: { amount: 300, count: 0, eliminated: 0, status: 'ready' as const, issues: [] },
    };
    const report = {
      ...home.profit.data,
      current: ledger,
      trend: [{ ...ledger, month: '2026-11', partial: false, legacyProfit: 2550.5 }, ledger],
    };
    mocks.get.mockResolvedValueOnce({ data: home }).mockResolvedValueOnce({ data: ok(report) });
    show(<OwnerHomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'ดูรายละเอียดกำไร' }));
    const modal = within(await screen.findByRole('dialog'));
    const november = (await modal.findByText(/พฤศจิกายน/)).closest('summary')!;
    expect(november).toHaveTextContent('2,850.5 บาท');
    expect(november).toHaveTextContent('ข้อมูลจากระบบเก่า');
    const december = modal.getByText(/ธันวาคม 2569 · เดือนยังไม่ครบ ·/).closest('summary')!;
    expect(december).toHaveTextContent('300 บาท');
    expect(december).not.toHaveTextContent('ข้อมูลจากระบบเก่า');
    expect(modal.getByText('กำไรจากระบบเก่า (Tooltify)').parentElement).toHaveTextContent(
      '2,550.5 บาท',
    );
    expect(modal.getAllByText(LEGACY_FOOTNOTE)).toHaveLength(1);
  });

  it('lists a Tooltify receipt with only the fields the old system recorded', async () => {
    mocks.get.mockResolvedValue({
      data: {
        ...home,
        intake: ok({
          ...intake,
          totalRows: 1,
          counts: { total: 1, phones: 1, tablets: 0, unknown: 0 },
          rows: [
            {
              id: 'TOOLTIFY_HISTORY:r1',
              productId: '',
              source: 'TOOLTIFY_HISTORY',
              receivedAt: asOf,
              category: 'PHONE',
              brand: '',
              model: 'iPhone 13',
              storage: null,
              color: null,
              unitCost: 9000,
              supplierId: null,
              supplierName: null,
              identifierSuffix: '1234',
              branchId: 'west',
              branchName: 'สาขาตะวันตก',
              documentNumber: '',
              href: '',
            },
          ],
        }),
      },
    });
    show(<OwnerHomePage />);
    const devices = within(await screen.findByRole('table', { name: 'รายการรายเครื่อง' }));
    const row = within(devices.getByRole('rowheader', { name: /iPhone 13/ }).closest('tr')!);
    expect(row.getByText('มือถือ · เลขท้าย 1234')).toBeVisible();
    expect(row.getByText('ประวัติจากระบบเก่า')).toBeVisible();
    expect(row.getByText('—')).toBeVisible();
    expect(row.getByText('9,000 บาท')).toBeVisible();
    expect(row.queryByRole('link')).not.toBeInTheDocument();
  });

  it('opens the branch and business date of the exact cash close, including an earlier day', async () => {
    if (home.shop?.status !== 'ready') throw Error('shop fixture');
    const href = '/shop/daily-cash?zone=shop&branchId=west&date=2026-11-30';
    mocks.get.mockResolvedValue({
      data: {
        ...home,
        shop: ok({
          ...home.shop.data,
          cashVariance: ok({
            label: 'ยอดปิดลิ้นชักขาดเกินรอยืนยัน',
            branchNames: ['สาขาตะวันตก'],
            count: 1,
            amount: 500,
            href: '/shop/daily-cash?zone=shop',
            documents: [{ href, label: 'สาขาตะวันตก · 30 พ.ย.' }],
          }),
        }),
      },
    });
    show(<OwnerHomePage />);
    const queue = await screen.findByRole('button', { name: /ยอดปิดลิ้นชักขาดเกินรอยืนยัน/ });
    expect(queue).toHaveTextContent('สาขาตะวันตก');
    fireEvent.click(queue);
    expect(screen.getByRole('link', { name: 'สาขาตะวันตก · 30 พ.ย.' })).toHaveAttribute(
      'href',
      href,
    );
  });

  it('names unreadable queues and intake sources, preserves other figures and retries', async () => {
    if (home.shop?.status !== 'ready') throw Error('shop fixture');
    mocks.get
      .mockResolvedValueOnce({
        data: {
          ...home,
          shop: ok({ ...home.shop.data, cashVariance: { status: 'unavailable' } }),
          intake: ok({ ...intake, counts: null, failedSources: ['TRADE_IN'] }),
        },
      })
      .mockResolvedValue({ data: home });
    show(<OwnerHomePage />);
    expect(await screen.findByText(/โหลดคิวเงินปิดลิ้นชักขาดเกินไม่ได้/)).toBeInTheDocument();
    expect(screen.queryByText('ไม่มีงานค้าง')).not.toBeInTheDocument();
    expect(screen.getByText(/โหลดแหล่งรับเข้าไม่ได้/)).toHaveTextContent('รับซื้อ / เทิร์น');
    expect(screen.queryByText('รวม 6 เครื่อง')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'GR-0' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'ลองใหม่' })[0]);
    expect(await screen.findByText('ไม่มีงานค้าง')).toBeInTheDocument();
  });

  it('drops the former user’s company data immediately when scope changes', async () => {
    mocks.get
      .mockResolvedValueOnce({ data: home })
      .mockResolvedValue({ data: { ...home, companies: ['FINANCE'] } });
    const view = show(<OwnerHomePage />);
    await screen.findByText('รวม 6 เครื่อง');
    mocks.userId = 'finance-owner';
    mocks.companies = ['FINANCE'];
    mocks.zone = 'fin';
    view.refresh(<OwnerHomePage />);
    expect(screen.queryByText('รวม 6 เครื่อง')).not.toBeInTheDocument();
    expect(await screen.findByText('กำไรสุทธิ FINANCE ตามบัญชี')).toBeInTheDocument();
    expect(screen.queryByText(/SHOP/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /เครื่อง|หน้าร้าน/ })).not.toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it('filters intake by receiving branch, category and source at the same cutoff and resets page', async () => {
    mocks.get.mockResolvedValue({ data: { ...intake, totalRows: 41 } });
    show(
      <OwnerIntakePage />,
      '/owner-home/intake?date=2026-12-02&page=2&asOf=' + encodeURIComponent(asOf),
    );
    await screen.findByText('GR-0');
    fireEvent.change(screen.getByLabelText('สาขาที่รับ'), { target: { value: 'west' } });
    await waitFor(() =>
      expect(mocks.get).toHaveBeenLastCalledWith(
        '/owner-home/intake',
        expect.objectContaining({
          params: expect.objectContaining({ date: intake.date, asOf, branchId: 'west', page: 1 }),
        }),
      ),
    );
    await screen.findByText('GR-0');
    fireEvent.change(screen.getByLabelText('ประเภทเครื่อง'), { target: { value: 'TABLET' } });
    await screen.findByText('GR-0');
    fireEvent.change(screen.getByLabelText('แหล่งรับเข้า'), { target: { value: 'TRANSFER' } });
    await waitFor(() =>
      expect(mocks.get).toHaveBeenLastCalledWith(
        '/owner-home/intake',
        expect.objectContaining({
          params: expect.objectContaining({
            category: 'TABLET',
            source: 'TRANSFER',
            branchId: 'west',
            asOf,
          }),
        }),
      ),
    );
  });

  it('does not request the intake API when visiting its direct link without SHOP', () => {
    mocks.companies = ['FINANCE'];
    show(<OwnerIntakePage />, '/owner-home/intake');
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('keeps the owner menu in either selected company, and intake only in SHOP', () => {
    for (const zone of ['shop', 'fin'] as const) {
      expect(
        getSidebarForRole('OWNER', zone)
          .flatMap((s) => s.items)
          .filter((i) => i.path === '/owner-home'),
      ).toHaveLength(1);
      expect(resolveZoneForPath('OWNER', '/owner-home', zone)).toBe(zone);
      for (const role of ['SALES', 'FINANCE_MANAGER', 'BRANCH_MANAGER', 'ACCOUNTANT', 'VIEWER']) {
        expect(resolveZoneForPath(role, '/owner-home', zone)).toBeNull();
      }
    }
    expect(resolveZoneForPath('OWNER', '/owner-home/intake', 'fin')).toBe('shop');
  });
});
