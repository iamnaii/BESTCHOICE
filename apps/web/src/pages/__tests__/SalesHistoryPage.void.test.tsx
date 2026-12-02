import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { ReactNode } from 'react';
import SalesHistoryPage from '../SalesHistoryPage';

/**
 * Task 6 (void-sale) — ปุ่ม "ยกเลิกใบขาย" + สวิตช์ "แสดงใบที่ยกเลิกแล้ว" บนหน้าประวัติการขาย.
 * ปักว่า: (1) ปุ่มเห็นเฉพาะ OWNER/BRANCH_MANAGER และเฉพาะใบ CASH/EXTERNAL_FINANCE
 * ที่ยังไม่ถูกยกเลิก (2) ไดอะล็อกบังคับเหตุผล ≥10 ตัวอักษร ตรงกับ DTO ฝั่ง API
 * (3) สวิตช์ส่ง includeVoided=true (4) แถวที่ยกเลิกแสดงป้าย+เหตุผล+คนกด
 * (5) ข้อความ error จาก server แสดงตรง ๆ ใน toast
 *
 * แบบ ข (เจ้าของเคาะ 2 ธ.ค. 2569): ปุ่มย้ายจากแถวไปท้ายแผง "รายละเอียดใบขาย" — กติกาเดิม (`voidGate`)
 * ⇒ ทุกเคสเปิดแผงก่อน · ยกเลิกสำเร็จแล้วแผงยังเปิดอยู่และแสดงสถานะยกเลิก
 */

const toastSuccess = vi.fn();
const toastError = vi.fn();
const toastInfo = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    success: (...a: unknown[]) => toastSuccess(...a),
    error: (...a: unknown[]) => toastError(...a),
    info: (...a: unknown[]) => toastInfo(...a),
    loading: vi.fn(),
  },
}));

const exportToExcel = vi.fn();
vi.mock('@/utils/excel.util', () => ({
  exportToExcel: (...a: unknown[]) => exportToExcel(...a),
}));

const apiGet = vi.fn();
const apiPost = vi.fn();
vi.mock('@/lib/api', () => ({
  __esModule: true,
  default: {
    get: (...args: unknown[]) => apiGet(...args),
    post: (...args: unknown[]) => apiPost(...args),
  },
  getErrorMessage: (err: unknown) => {
    const e = err as { response?: { data?: { message?: string } } };
    return e?.response?.data?.message ?? 'เกิดข้อผิดพลาด';
  },
}));

let mockRole = 'OWNER';
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'me', role: mockRole, branchId: 'b1' },
    isLoading: false,
    isAuthenticated: true,
  }),
}));

const saleRow = {
  id: 's1',
  saleNumber: 'SA-0001',
  saleType: 'CASH',
  sellingPrice: '10000',
  discount: '0',
  netAmount: '10000',
  paymentMethod: 'CASH',
  amountReceived: '10000',
  downPaymentAmount: null,
  financeCompany: null,
  financeRefNumber: null,
  financeAmount: null,
  notes: null,
  createdAt: '2026-08-20T03:00:00Z',
  deletedAt: null,
  voidReason: null,
  voidedBy: null,
  customer: { id: 'c1', name: 'ลูกค้า ก', phone: '0800000000' },
  product: { id: 'p1', name: 'iPhone', brand: 'Apple', model: '15', imeiSerial: '3591', serialNumber: null },
  branch: { id: 'b1', name: 'ลาดพร้าว' },
  salesperson: { id: 'u1', name: 'พนักงาน ข' },
  contract: null,
};

function mockSales(rows: Array<Record<string, unknown>>) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.startsWith('/sales/export?')) return { data: { data: rows, total: rows.length, asOf: '2026-09-11T03:00:00.000Z' } };
    // แผงรายละเอียดใบขาย (GET /sales/:id) — อ่านจากชุดเดียวกับรายการ (ยกเลิกแล้วแก้ในที่ ⇒ refetch เห็นสถานะใหม่)
    const detail = rows.find((row) => url === `/sales/${row.id}`);
    if (detail) return { data: detail };
    if (url.startsWith('/sales?')) {
      return {
        data: {
          data: rows,
          total: rows.length,
          page: 1,
          limit: 20,
          totalPages: 1,
          summary: {
            totalAmount: 10000, totalDiscount: 0, totalProfit: 0,
            cashCount: 1, cashAmount: 10000, installmentCount: 0, installmentAmount: 0,
            financeCount: 0, financeAmount: 0,
          },
        },
      };
    }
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

function renderWithRole(role: string, rows: Array<Record<string, unknown>> = [saleRow]) {
  mockRole = role;
  mockSales(rows);
  return render(<SalesHistoryPage />, { wrapper });
}

beforeEach(() => {
  apiGet.mockReset();
  apiPost.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
  toastInfo.mockReset();
  exportToExcel.mockReset();
  exportToExcel.mockResolvedValue(undefined);
});

describe('SalesHistoryPage — Excel export กับใบที่ยกเลิก', () => {
  const voidedRow = {
    ...saleRow, id: 's2', saleNumber: 'SA-0002',
    deletedAt: '2026-08-22T03:00:00Z', voidReason: 'คีย์ผิดรุ่นเครื่อง', voidedBy: { id: 'u9', name: 'สมชาย', nickname: 'ชาย' },
  };

  it('ปิดสวิตช์ → ไฟล์ไม่มีคอลัมน์สถานะใบ', async () => {
    renderWithRole('OWNER');
    await screen.findByText(/SA-0001/);
    await userEvent.click(screen.getByRole('button', { name: /ส่งออก Excel/ }));
    await waitFor(() => expect(exportToExcel).toHaveBeenCalled());
    expect(apiGet).toHaveBeenCalledWith(expect.stringContaining('/sales/export?'), expect.objectContaining({ timeout: 65_000 }));
    const headers = exportToExcel.mock.calls[0][0].columns.map((c: { header: string }) => c.header);
    expect(headers).not.toContain('สถานะใบ');
  });

  it('เปิดสวิตช์ → มีคอลัมน์สถานะใบ/ยกเลิกเมื่อ/เหตุผลยกเลิก และแถวยกเลิกได้ค่า "ยกเลิกแล้ว"', async () => {
    renderWithRole('OWNER', [saleRow, voidedRow]);
    await screen.findByText(/SA-0001/);
    await userEvent.click(screen.getByLabelText(/แสดงใบที่ยกเลิกแล้ว/));
    await userEvent.click(screen.getByRole('button', { name: /ส่งออก Excel/ }));
    await waitFor(() => expect(exportToExcel).toHaveBeenCalled());
    const arg = exportToExcel.mock.calls[0][0];
    const headers = arg.columns.map((c: { header: string }) => c.header);
    expect(headers).toEqual(expect.arrayContaining(['สถานะใบ', 'ยกเลิกเมื่อ', 'เหตุผลยกเลิก', 'ผู้ยกเลิก']));
    const active = arg.data.find((r: { saleNumber: string }) => r.saleNumber === 'SA-0001');
    const voided = arg.data.find((r: { saleNumber: string }) => r.saleNumber === 'SA-0002');
    expect(active.voidStatus).toBe('ใช้อยู่');
    expect(voided.voidStatus).toBe('ยกเลิกแล้ว');
    expect(voided.voidReason).toBe('คีย์ผิดรุ่นเครื่อง');
    expect(voided.voidedBy).toBe('สมชาย (ชาย)');
    expect(voided.voidedAt).not.toBe('-');
  });
});

describe('SalesHistoryPage — ยกเลิกใบขาย (ท้ายแผงรายละเอียดใบขาย)', () => {
  /** เปิดแผงด้วยลิงก์เลขที่ใบขาย แล้วคืนตัวแผง */
  async function openSheet(saleNumber = 'SA-0001') {
    await userEvent.click(await screen.findByRole('link', { name: saleNumber }));
    return screen.findByRole('dialog', { name: 'รายละเอียดใบขาย' });
  }

  /** ยิง POST แล้วแก้แถวในที่ — refetch ของแผง/รายการเห็นใบที่ยกเลิกแล้ว */
  function voidOnPost(rows: Array<Record<string, unknown>>, result: Record<string, unknown> = {}) {
    apiPost.mockImplementation(async (url: string, body: { reason: string }) => {
      const index = rows.findIndex((row) => url === `/sales/${row.id}/void`);
      rows[index] = {
        ...rows[index],
        deletedAt: '2026-08-22T03:00:00Z',
        voidReason: body.reason,
        voidedBy: { id: 'me', name: 'เจ้าของ ทดสอบ', nickname: 'บอส' },
      };
      return {
        data: {
          saleNumber: rows[index].saleNumber,
          restoredProductIds: ['p1'],
          reversalEntryNumbers: ['JE-1'],
          ...result,
        },
      };
    });
  }

  async function confirmVoid(reason = 'คีย์ผิดรุ่นเครื่อง') {
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('button', { name: /ยกเลิกใบขาย/ }));
    await userEvent.type(screen.getByRole('textbox', { name: /เหตุผล/ }), reason);
    await userEvent.click(screen.getByRole('button', { name: /ยืนยันยกเลิก/ }));
    return sheet;
  }

  it('ตารางไม่มีปุ่มในแถวแล้ว · ปุ่มอยู่ท้ายแผงรายละเอียด (BRANCH_MANAGER)', async () => {
    renderWithRole('BRANCH_MANAGER');
    await screen.findByRole('link', { name: 'SA-0001' });
    expect(screen.queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument();
    const sheet = await openSheet();
    expect(within(sheet).getByRole('button', { name: /ยกเลิกใบขาย/ })).toBeInTheDocument();
  });

  it('SALES ไม่เห็นปุ่มในแผง', async () => {
    renderWithRole('SALES');
    const sheet = await openSheet();
    await within(sheet).findByText(/ผู้ขาย:/);
    expect(within(sheet).queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument();
  });

  it('ใบ INSTALLMENT ไม่มีปุ่ม — แผงบอกให้ยกเลิกผ่านสัญญา', async () => {
    renderWithRole('OWNER', [
      {
        ...saleRow,
        saleType: 'INSTALLMENT',
        contract: {
          id: 'ct1',
          contractNumber: 'CT-1',
          status: 'ACTIVE',
          monthlyPayment: '1000',
          totalMonths: 10,
        },
      },
    ]);
    const sheet = await openSheet();
    const text = await within(sheet).findByText('ยกเลิกผ่านสัญญา');
    expect(text).toHaveAttribute('title', expect.stringContaining('ยกเลิกสัญญา'));
    // คำอธิบายต้องเห็นบนจอ (title อย่างเดียวแตะบนมือถือไม่ได้)
    expect(
      within(sheet).getByText('ใบขายผ่อนร้านยกเลิกผ่านหน้าสัญญา (ยกเลิกสัญญา) ไม่ใช่ที่นี่'),
    ).toBeVisible();
    expect(within(sheet).queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument();
  });

  it('ด่านอ่านจากข้อมูลของแผง (GET /sales/:id) ไม่ใช่แถวในรายการ — แถว CASH แต่แผงเป็นผ่อนร้าน', async () => {
    renderWithRole('OWNER');
    const listOnly = apiGet.getMockImplementation()!;
    apiGet.mockImplementation(async (url: string) =>
      url === '/sales/s1'
        ? {
            data: {
              ...saleRow,
              saleType: 'INSTALLMENT',
              contract: {
                id: 'ct1',
                contractNumber: 'CT-1',
                status: 'ACTIVE',
                monthlyPayment: '1000',
                totalMonths: 10,
              },
            },
          }
        : listOnly(url),
    );
    const sheet = await openSheet();
    expect(await within(sheet).findByText('ยกเลิกผ่านสัญญา')).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument();
  });

  it('ใบที่เปลี่ยนเครื่องแล้ว → ข้อความแทนปุ่ม', async () => {
    renderWithRole('OWNER', [
      {
        ...saleRow,
        exchangeCase: {
          id: 'x1',
          caseNumber: 'EX-0001',
          approvedAt: '2026-08-21T03:00:00Z',
          deviceImei: '3590',
        },
      },
    ]);
    const sheet = await openSheet();
    expect(await within(sheet).findByText('เปลี่ยนเครื่องแล้ว · EX-0001')).toBeInTheDocument();
    expect(
      within(sheet).getByText(
        'ใบขายที่เปลี่ยนรุ่นเดิมแล้วยกเลิกไม่ได้ — ให้ฝ่ายบัญชีแก้รายการถ้าจำเป็น',
      ),
    ).toBeVisible();
    expect(within(sheet).queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument();
  });

  it('ไดอะล็อกบังคับเหตุผลอย่างน้อย 10 ตัวอักษร', async () => {
    renderWithRole('OWNER');
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('button', { name: /ยกเลิกใบขาย/ }));
    const confirm = screen.getByRole('button', { name: /ยืนยันยกเลิก/ });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: /เหตุผล/ }), 'คีย์ผิด');
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: /เหตุผล/ }), 'รุ่นเครื่อง');
    expect(confirm).toBeEnabled();
  });

  it('ปิดไดอะล็อก (ยกเลิก) → กลับมาที่แผงเดิม แผงยังเปิด โฟกัสกลับที่ปุ่ม', async () => {
    renderWithRole('OWNER');
    const sheet = await openSheet();
    const voidButton = within(sheet).getByRole('button', { name: /ยกเลิกใบขาย/ });
    await userEvent.click(voidButton);
    expect(screen.getByRole('dialog', { name: /ยกเลิกใบขาย SA-0001/ })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /ยกเลิกใบขาย SA-0001/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('dialog', { name: 'รายละเอียดใบขาย' })).toBeInTheDocument();
    await waitFor(() => expect(voidButton).toHaveFocus());
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('ยืนยัน → POST /sales/:id/void พร้อมเหตุผล + toast · แผงยังเปิดและแสดงสถานะยกเลิก', async () => {
    const rows = [{ ...saleRow }];
    voidOnPost(rows);
    renderWithRole('OWNER', rows);
    const sheet = await confirmVoid();
    await waitFor(() =>
      expect(apiPost).toHaveBeenCalledWith('/sales/s1/void', { reason: 'คีย์ผิดรุ่นเครื่อง' }),
    );
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(expect.stringContaining('SA-0001')),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /ยกเลิกใบขาย SA-0001/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('dialog', { name: 'รายละเอียดใบขาย' })).toBe(sheet);
    expect(await within(sheet).findByText(/โดย เจ้าของ ทดสอบ \(บอส\)/)).toBeInTheDocument();
    expect(within(sheet).getByText('ยกเลิกแล้ว')).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument();
    // ปุ่มหายไปแล้ว ⇒ โฟกัสกลับที่หัวแผง (เลขที่ใบขาย) ไม่หลุดไป body
    await waitFor(() => expect(within(sheet).getByText('SA-0001').parentElement).toHaveFocus());
    // เป้าโฟกัสต้องมีวงโฟกัสที่เห็นได้ (ไม่ใช่ outline-none เฉย ๆ)
    const focused = within(sheet).getByText('SA-0001').parentElement as HTMLElement;
    expect(focused).toHaveClass('focus:ring-2');
    expect(focused.className).not.toMatch(/outline-none/);
  });

  it('ยกเลิกสำเร็จแล้วระหว่างรอแผงโหลดใหม่ → ปุ่มยกเลิกกดซ้ำไม่ได้', async () => {
    const rows = [{ ...saleRow }];
    voidOnPost(rows);
    renderWithRole('OWNER', rows);
    let release!: () => void;
    const refetchGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const base = apiGet.getMockImplementation()!;
    apiGet.mockImplementation(async (url: string) => {
      if (url === '/sales/s1' && apiPost.mock.calls.length > 0) await refetchGate;
      return base(url);
    });
    const sheet = await confirmVoid();
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /ยกเลิกใบขาย SA-0001/ })).not.toBeInTheDocument(),
    );
    // ข้อมูลเดิม (ยังไม่ยกเลิก) ค้างอยู่ระหว่างโหลด — ปุ่มต้องกดไม่ได้
    expect(within(sheet).getByRole('button', { name: /ยกเลิกใบขาย/ })).toBeDisabled();
    release();
    await waitFor(() =>
      expect(within(sheet).queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument(),
    );
    expect(apiPost).toHaveBeenCalledTimes(1);
  });

  it('เปิดแผงจากลิงก์ ?saleId= ของใบที่ไม่อยู่ในหน้ารายการปัจจุบัน → ยกเลิกได้', async () => {
    mockRole = 'OWNER';
    const other = { ...saleRow, id: 's9', saleNumber: 'SA-0009' };
    const rows = [{ ...saleRow }];
    mockSales(rows);
    const listOnly = apiGet.getMockImplementation()!;
    apiGet.mockImplementation(async (url: string) =>
      url === '/sales/s9' ? { data: other } : listOnly(url),
    );
    apiPost.mockImplementation(async (url: string, body: { reason: string }) => {
      Object.assign(other, {
        deletedAt: '2026-08-22T03:00:00Z',
        voidReason: body.reason,
        voidedBy: { id: 'me', name: 'เจ้าของ ทดสอบ' },
      });
      return {
        data: { saleNumber: 'SA-0009', restoredProductIds: ['p1'], reversalEntryNumbers: [] },
      };
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/sales?saleId=s9']}>
          <SalesHistoryPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const sheet = await screen.findByRole('dialog', { name: 'รายละเอียดใบขาย' });
    await within(sheet).findByText('SA-0009');
    expect(screen.queryByRole('link', { name: 'SA-0009' })).not.toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('button', { name: /ยกเลิกใบขาย/ }));
    await userEvent.type(screen.getByRole('textbox', { name: /เหตุผล/ }), 'คีย์ผิดรุ่นเครื่อง');
    await userEvent.click(screen.getByRole('button', { name: /ยืนยันยกเลิก/ }));
    await waitFor(() =>
      expect(apiPost).toHaveBeenCalledWith('/sales/s9/void', { reason: 'คีย์ผิดรุ่นเครื่อง' }),
    );
    expect(await within(sheet).findByText(/เหตุผล: คีย์ผิดรุ่นเครื่อง/)).toBeInTheDocument();
  });

  // Payroll D4 ส่วนที่ 2 (Task 6, กระดาน 6C) — ค่าคอมที่จ่ายแล้วในเงินเดือนไม่บล็อกการยกเลิกอีกต่อไป: ระบบหักคืนงวดถัดไปเอง
  const VOID_NOTE =
    'ถ้าค่าคอมของใบนี้จ่ายไปแล้วในเงินเดือน ระบบจะหักคืนจากค่าคอมในใบเงินเดือนงวดถัดไป หักได้ไม่เกินค่าคอมงวดนั้น ส่วนที่เหลือยกไปงวดต่อไป · ถ้าพนักงานลาออกแล้ว เจ้าของตัดสินที่หน้าค่าคอม';

  it('the dialog says a commission already paid through payroll is deducted next period, and no longer points at a payout button', async () => {
    renderWithRole('OWNER');
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole('button', { name: /ยกเลิกใบขาย/ }));
    expect(screen.getByText(VOID_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(/สร้างรอบใหม่/)).not.toBeInTheDocument();
    expect(screen.queryByText(/กดสร้าง/)).not.toBeInTheDocument();
  });

  it('a void that claws back a paid commission adds a toast with the amount; 0.00 adds none', async () => {
    const rows = [{ ...saleRow }];
    voidOnPost(rows, { paidCommissionClawback: '800.00' });
    renderWithRole('OWNER', rows);
    await confirmVoid();
    await waitFor(() =>
      expect(toastInfo).toHaveBeenCalledWith(
        'ค่าคอม 800.00 บาทที่จ่ายแล้วจะหักคืนจากค่าคอมในเงินเดือนงวดถัดไป (ส่วนที่เกินค่าคอมงวดนั้นยกไปงวดต่อไป)',
      ),
    );
    expect(toastSuccess).toHaveBeenCalledWith(expect.stringContaining('SA-0001'));
  });

  it('paidCommissionClawback 0.00 → only the usual success toast', async () => {
    const rows = [{ ...saleRow }];
    voidOnPost(rows, { paidCommissionClawback: '0.00' });
    renderWithRole('OWNER', rows);
    await confirmVoid();
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(toastInfo).not.toHaveBeenCalled();
  });

  it('server ปฏิเสธ → แสดงข้อความจาก server ตรง ๆ · ไดอะล็อกยังเปิดให้แก้', async () => {
    apiPost.mockRejectedValue({
      response: {
        status: 400,
        data: { message: 'ใบขายนี้ข้ามงวดบัญชีที่ปิดแล้ว — ให้ OWNER เปิดงวดก่อน' },
      },
    });
    renderWithRole('OWNER');
    await confirmVoid();
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'ใบขายนี้ข้ามงวดบัญชีที่ปิดแล้ว — ให้ OWNER เปิดงวดก่อน',
      ),
    );
    expect(screen.getByRole('dialog', { name: /ยกเลิกใบขาย SA-0001/ })).toBeInTheDocument();
  });

  it('สวิตช์ "แสดงใบที่ยกเลิกแล้ว" ส่ง includeVoided=true + ป้ายเตือนยอดสรุป', async () => {
    renderWithRole('OWNER');
    await screen.findByText(/SA-0001/);
    expect(apiGet).not.toHaveBeenCalledWith(expect.stringContaining('includeVoided=true'));
    await userEvent.click(screen.getByLabelText(/แสดงใบที่ยกเลิกแล้ว/));
    await waitFor(() =>
      expect(apiGet).toHaveBeenCalledWith(expect.stringContaining('includeVoided=true')),
    );
    expect(await screen.findByText(/ยอดสรุปนับเฉพาะใบขายที่สำเร็จ/)).toBeInTheDocument();
  });

  it('ใบที่ยกเลิกแสดงป้ายพร้อมเหตุผลและคนกด และไม่มีปุ่มยกเลิกซ้ำ (ทั้งแถวและแผง)', async () => {
    renderWithRole('OWNER', [
      {
        ...saleRow,
        deletedAt: '2026-08-22T03:00:00Z',
        voidReason: 'คีย์ผิดรุ่นเครื่อง',
        voidedBy: { id: 'u9', name: 'สมชาย' },
      },
    ]);
    // exact match — กันชนกับป้ายสวิตช์ "แสดงใบที่ยกเลิกแล้ว"
    expect(await screen.findByText('ยกเลิกแล้ว')).toBeInTheDocument();
    expect(screen.getByText(/คีย์ผิดรุ่นเครื่อง/)).toBeInTheDocument();
    expect(screen.getByText(/สมชาย/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument();
    const sheet = await openSheet();
    await within(sheet).findByText(/เหตุผล: คีย์ผิดรุ่นเครื่อง/);
    expect(within(sheet).queryByRole('button', { name: /ยกเลิกใบขาย/ })).not.toBeInTheDocument();
  });
});
