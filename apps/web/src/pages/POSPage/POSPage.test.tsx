import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import type { Product, Customer } from './types';
import { formLabelClass } from '@/components/ui/form-styles';
import { pickComboOption } from '@/test/combobox';
import POSPage from './index';
import { quoteGfinSale } from '@installment/shared';
import { useStockInstallments } from '@/pages/StockPage/hooks/useStockInstallments';
import { StockInstallmentPlan } from '@/pages/StockPage/components/StockProductCells';
import type { StockProduct } from '@/pages/StockPage/types';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), product: {} as Product }));
vi.mock('@/lib/api', () => ({
  default: { get: mocks.get, post: mocks.post },
  getErrorMessage: (error: Error) => error.message,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'SALES' } }),
}));
vi.mock('@/components/trade-in/TradeInCreditPicker', () => ({
  default: ({ bare }: { bare?: boolean }) => (
    <p>ตัวเลือกเครดิตเทิร์น{bare ? ' (ไม่มีกรอบ)' : ''}</p>
  ),
}));
// Search transport is isolated; the real POS handler, form, price buttons,
// calculation, summary and POST payload are exercised together.
vi.mock('./components/ProductSearch', () => ({
  default: ({
    onSelectProduct,
    showBranch,
  }: {
    onSelectProduct: (product: Product) => void;
    showBranch: boolean;
  }) => (
    <>
      <button onClick={() => onSelectProduct(mocks.product)}>เลือกเครื่องทดสอบ</button>
      <output aria-label="แสดงชื่อสาขา">{String(showBranch)}</output>
    </>
  ),
}));
vi.mock('./components/CustomerSearch', () => ({
  default: ({
    onSelectCustomer,
    children,
  }: {
    onSelectCustomer: (customer: Customer) => void;
    children?: ReactNode;
  }) => (
    <>
      <button
        onClick={() =>
          onSelectCustomer({
            id: 'c1',
            name: 'ลูกค้าทดสอบ',
            phone: '0800000000',
            nationalId: '',
            _count: { contracts: 0 },
          })
        }
      >
        เลือกลูกค้าทดสอบ
      </button>
      {children}
    </>
  ),
}));
vi.mock('@/components/bundle/BundleSearch', () => ({
  default: ({
    onAddBundle,
    bundleProducts,
    title,
    compactSelected,
  }: {
    onAddBundle: (product: Product) => void;
    bundleProducts: Product[];
    title?: string;
    compactSelected?: boolean;
  }) => (
    <section aria-label={title}>
      <button
        onClick={() =>
          onAddBundle({
            ...mocks.product,
            id: 'acc1',
            name: 'เคสทดสอบ',
            category: 'ACCESSORY',
            imeiSerial: null,
          })
        }
      >
        เพิ่มของแถมทดสอบ
      </button>
      {bundleProducts.length > 0 && <span>ของแถม ({bundleProducts.length} รายการ)</span>}
      {compactSelected && <span>แถวของแถมแบบย่อ</span>}
    </section>
  ),
}));

function Location() {
  const location = useLocation();
  return (
    <output aria-label="current location">
      {location.pathname}
      {location.search}
    </output>
  );
}
function StockQuotePreview() {
  const product: StockProduct = {
    ...mocks.product,
    status: 'IN_STOCK',
    color: null,
    supplier: null,
    storage: mocks.product.storage ?? null,
    cashPrice: mocks.product.cashPrice?.toString() ?? null,
    installmentPrice: mocks.product.installmentPrice?.toString() ?? null,
    financePrice: mocks.product.financePrice?.toString() ?? null,
  };
  const { gfinInstallments } = useStockInstallments([product]);
  return (
    <section aria-label="เรทจากสต๊อก">
      <StockInstallmentPlan plan={gfinInstallments.get(mocks.product.id)} />
    </section>
  );
}
function renderPOS(includeStock = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <POSPage />
        {includeStock && <StockQuotePreview />}
        <Location />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}
const selectProduct = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'เลือกเครื่องทดสอบ' }));
const selectCustomer = async () =>
  userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
const summary = () => within(document.getElementById('pos-summary') as HTMLElement);
const saveButton = () => screen.getByRole('button', { name: 'บันทึกการขาย' });
/** The value printed next to a summary row label. */
const summaryValue = (label: string) => summary().getByText(label).nextElementSibling?.textContent;
/** The "กรอกในระบบ GFIN ตามนี้" box of the summary. */
const gfinBox = () => within(summary().getByRole('region', { name: 'กรอกในระบบ GFIN ตามนี้' }));
const GFIN_DOWN_LABEL = 'เงินดาวน์ที่ลูกค้าวาง (บาท)';
const gfinDown = () => screen.getByLabelText(GFIN_DOWN_LABEL);
/** Finance companies served by GET /external-finance/companies; other GETs keep the default mock. */
function serveCompanies(companies: { id: string; name: string; isActive: boolean }[]) {
  const fallback = mocks.get.getMockImplementation()!;
  mocks.get.mockImplementation(async (path: string) =>
    path === '/external-finance/companies' ? { data: companies } : fallback(path),
  );
}
/** A GFIN quote at the minimum 25% down that echoes the baht asked for (2,500 when none is asked). */
function gfinQuote(body: { netAmount: number; downAmount?: number }) {
  return {
    calculation: {
      version: 2,
      mappingId: 'm',
      ruleId: 'r',
      deviceOrigin: null,
      saleNetAmount: String(body.netAmount),
      downPct: 25,
      shopCommissionPct: 15,
      gfinSubmitPrice: String(body.netAmount),
      gfinPriceIn: String(body.netAmount),
      downDiscount: '0',
      downDiscountApplied: '0',
      downAmountByFormula: '2500',
      downAmountActual: String(body.downAmount ?? 2500),
      financedAmount: '7500',
      shopCommissionAmount: '1125',
      contractFee: '100',
      grossTransferToShop: '8625',
      netTransferToShop: '8525',
    },
    downAmountRange: { min: 2500, max: 8000 },
  };
}
const saleResponse = {
  data: { id: 's1', saleNumber: 'TEST-SALE-1', saleType: 'EXTERNAL_FINANCE', netAmount: '10000' },
};
const postedSales = () => mocks.post.mock.calls.filter(([path]) => path === '/sales');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.product = {
    id: 'p1',
    name: 'เครื่องทดสอบ',
    brand: 'TEST',
    model: 'TEST',
    imeiSerial: 'TEST-IMEI',
    category: 'PHONE_NEW',
    costPrice: '6000',
    branchId: 'b1',
    branch: { id: 'b1', name: 'สาขาทดสอบ' },
    prices: [
      { id: 'loan', label: 'ราคาผ่อน BESTCHOICE', amount: '10000', isDefault: false },
      { id: 'cash', label: 'ราคาเงินสด', amount: '9000', isDefault: true },
    ],
  };
  mocks.get.mockImplementation(async (path: string) => ({
    data:
      path === '/sales/config'
        ? {
            interestRate: 0.01,
            minDownPaymentPct: 0.15,
            minInstallmentMonths: 6,
            maxInstallmentMonths: 12,
          }
        : [],
  }));
  mocks.post.mockResolvedValue({
    data: { id: 's1', saleNumber: 'TEST-SALE-1', saleType: 'CASH', netAmount: '9000' },
  });
});

describe('POS price follows the sale type', () => {
  it.each([
    {
      scenario: 'canonical GFIN price overrides a stale price row',
      financePrice: '15000',
      buttonPrice: '16000',
      base: 15000,
      down: '900',
    },
    {
      scenario: 'canonical GFIN price works without a price row',
      financePrice: '15000',
      buttonPrice: null,
      base: 15000,
      down: '900',
    },
    {
      scenario: 'missing GFIN column uses the same BC fallback as stock',
      financePrice: null,
      buttonPrice: '15000',
      base: 16000,
      down: '1,900',
    },
  ])(
    '$scenario: POS collects the customer down shown in stock',
    async ({ financePrice, buttonPrice, base, down }) => {
      Object.assign(mocks.product, {
        brand: 'Apple',
        model: 'iPhone 15',
        storage: '128GB',
        category: 'PHONE_USED',
        deviceOrigin: 'THAI',
        cashPrice: '18900',
        installmentPrice: '16000',
        financePrice,
        prices: [
          { id: 'cash', label: 'ราคาเงินสด', amount: '18900', isDefault: true },
          { id: 'loan', label: 'ราคาผ่อน BESTCHOICE', amount: '16000', isDefault: false },
          ...(buttonPrice
            ? [{ id: 'gfin', label: 'ราคาผ่อนไฟแนนซ์', amount: buttonPrice, isDefault: false }]
            : []),
        ],
      });
      const tables = {
        mappings: [
          {
            id: 'm',
            gfinSeries: 'iPhone 15',
            gfinVariant: null,
            storage: '128GB',
            condition: 'HAND_2' as const,
            maxPrice: '16900',
            modelMatchPattern: 'iPhone 15',
            isActive: true,
          },
        ],
        rules: [
          {
            id: 'r',
            label: '15',
            seriesPattern: 'iPhone 15',
            condition: 'HAND_2' as const,
            allowance: '2000',
            maxMonths: 12,
            minDownPct: 25,
            isActive: true,
          },
        ],
        factors: [
          {
            months: 12,
            shopCommissionPct: 15,
            factor: '.17',
            feePerInstallment: '100',
            isActive: true,
          },
        ],
        settings: {
          minDownPct: 25,
          maxDownPct: 80,
          downStepPct: 5,
          contractFee: 100,
          commissionPctByCategory: { PHONE: 15, TABLET: 5 },
        },
      };
      const responses: Record<string, unknown> = {
        '/external-finance/companies': [{ id: 'gfin', name: 'GFIN', isActive: true }],
        '/gfin-config/max-prices': tables.mappings,
        '/gfin-config/overprice-rules': tables.rules,
        '/gfin-config/rate-factors': tables.factors,
        '/gfin-config/settings': tables.settings,
      };
      mocks.get.mockImplementation(async (path: string) => ({
        data: path.startsWith('/interest-configs/')
          ? {
              minDownPct: 0.15,
              commissionPct: 0.1,
              vatPct: 0.07,
              ratePctByMonths: { 12: 0.5 },
              allowedMonths: [12],
            }
          : (responses[path] ?? []),
      }));
      mocks.post.mockImplementation(
        async (path: string, body: { netAmount: number; downPct?: number }) => {
          if (path !== '/sales/gfin-quote') throw new Error(`Unexpected write ${path}`);
          return { data: quoteGfinSale(tables, mocks.product, body.netAmount, body.downPct) };
        },
      );
      renderPOS(true);
      await waitFor(() =>
        expect(screen.getByRole('region', { name: 'เรทจากสต๊อก' })).toHaveTextContent(down),
      );
      await selectProduct();
      await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
      // GFIN is chosen for the salesperson, and the price comes from the sale type — nothing to pick.
      expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('GFIN');
      await waitFor(() =>
        expect(mocks.post).toHaveBeenCalledWith(
          '/sales/gfin-quote',
          expect.objectContaining({ netAmount: base }),
        ),
      );
      await waitFor(() => expect(summary().getByText(`${down} ฿`)).toBeVisible());
      expect(summary().getByText('16,202 ฿')).toBeVisible();
      expect(screen.queryByRole('button', { name: /ราคาผ่อนไฟแนนซ์/ })).not.toBeInTheDocument();
    },
  );
  /** iPhone 15 Pro (THAI) at 19,400 quoted with the real GFIN calculator; quotes echo the requested down. */
  function serveRealGfin() {
    Object.assign(mocks.product, {
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      storage: '256GB',
      category: 'PHONE_USED',
      deviceOrigin: 'THAI',
      financePrice: '19400',
      prices: [
        { id: 'cash', label: 'ราคาเงินสด', amount: '24900', isDefault: true },
        { id: 'loan', label: 'ราคาผ่อน BESTCHOICE', amount: '21200', isDefault: false },
        { id: 'gfin', label: 'ราคาผ่อนไฟแนนซ์', amount: '19400', isDefault: false },
      ],
    });
    const responses: Record<string, unknown> = {
      '/external-finance/companies': [{ id: 'gfin', name: 'GFIN', isActive: true }],
      '/gfin-config/max-prices': [
        {
          id: 'm',
          gfinSeries: 'iPhone 15 Pro',
          storage: '256GB',
          condition: 'HAND_2',
          maxPrice: '23900',
          modelMatchPattern: 'iPhone 15 Pro',
          isActive: true,
        },
      ],
      '/gfin-config/overprice-rules': [
        {
          id: 'r',
          seriesPattern: 'iPhone 15 Pro',
          condition: 'HAND_2',
          allowance: '2000',
          maxMonths: 12,
          minDownPct: 25,
          isActive: true,
        },
      ],
      '/gfin-config/rate-factors': [
        {
          months: 12,
          shopCommissionPct: 15,
          factor: '.17',
          feePerInstallment: '100',
          isActive: true,
        },
      ],
      '/gfin-config/settings': {
        minDownPct: 25,
        maxDownPct: 80,
        downStepPct: 5,
        contractFee: 100,
        commissionPctByCategory: { PHONE: 15, TABLET: 5 },
      },
    };
    mocks.get.mockImplementation(async (path: string) => ({ data: responses[path] ?? [] }));
    mocks.post.mockImplementation(
      async (path: string, body: { downPct?: number; downAmount?: number }) => {
        if (path !== '/sales/gfin-quote')
          return {
            data: {
              id: 's1',
              saleNumber: 'TEST-SALE-1',
              saleType: 'EXTERNAL_FINANCE',
              netAmount: '19400',
            },
          };
        const result = quoteGfinSale(
          {
            mappings: responses['/gfin-config/max-prices'],
            rules: responses['/gfin-config/overprice-rules'],
            factors: responses['/gfin-config/rate-factors'],
            settings: responses['/gfin-config/settings'],
          } as never,
          mocks.product,
          19400,
          body.downAmount != null ? { amount: body.downAmount } : body.downPct,
        );
        // Same shape as the API: an unavailable quote is a 400 with the reason as its message.
        if (!result.available)
          throw Object.assign(new Error(result.reason), {
            isAxiosError: true,
            response: { status: 400, data: { message: result.reason } },
          });
        return { data: result };
      },
    );
  }
  it('GFIN uses the finance price and posts the exact calculated transfer, never the base price', async () => {
    serveRealGfin();
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('GFIN');
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales/gfin-quote',
        expect.objectContaining({ netAmount: 19400 }),
      ),
    );
    await waitFor(() => expect(summaryValue('ยอดโอนสุทธิจาก GFIN')).toBe('22,239 ฿'));
    expect(screen.queryByLabelText('เงินดาวน์ที่ลูกค้าจ่ายจริง')).not.toBeInTheDocument();
    // Nothing typed = GFIN's minimum down (0 here — the down discount covers it).
    expect(gfinDown()).toHaveValue('0');
    expect(screen.getByRole('button', { name: 'ขั้นต่ำ 0' })).toHaveAttribute('aria-pressed', 'true');
    expect(gfinBox().getByText('25,900 ฿')).toBeVisible();
    expect(summaryValue('ดาวน์ %')).toBe('25% (ขั้นต่ำ)');
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการขาย' }));
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales',
        expect.objectContaining({
          sellingPrice: 19400,
          downPayment: 0,
          financeAmount: 19400,
          gfinDownPct: 25,
          gfinExpectedTransfer: 22239.0,
        }),
      ),
    );
  });
  // ใบราคา 23,900 + OVER 2,000 = 25,900 · ดาวน์ขั้นต่ำ 25% · ราคาขาย 19,400 → ลูกค้าวางขั้นต่ำ 0
  // ดาวน์เพิ่ม = คง 25% แล้วลดราคาที่กรอก GFIN ปัดขึ้นหลัก 500 (เครื่องมือพนักงาน · แบบ ก 4/12/2569)
  it('GFIN ใส่เงินดาวน์เป็นบาท → คง % ขั้นต่ำ ลดราคาที่กรอก GFIN และบันทึกด้วยเงินที่วาง (แบบ ก 4/12/2569)', async () => {
    serveRealGfin();
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    const amount = gfinDown();
    await waitFor(() => expect(amount).toHaveValue('0'));
    expect(screen.queryByLabelText('ดาวน์ตามสัญญา GFIN')).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'ดาวน์ขั้นต่ำ 0 · ใส่มากกว่านี้ ระบบลดราคาสินค้าที่กรอกใน GFIN ให้ (ปัดขึ้นหลัก 500) ' +
          'โดยคง % ดาวน์ขั้นต่ำไว้ — เหมือนเครื่องมือพนักงาน · ใส่ได้ไม่เกิน 14,200 บาท',
      ),
    ).toBeVisible();

    await userEvent.clear(amount);
    await userEvent.type(amount, '4250');
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales/gfin-quote',
        expect.objectContaining({ netAmount: 19400, downAmount: 4250 }),
      ),
    );
    expect(mocks.post).not.toHaveBeenCalledWith(
      '/sales/gfin-quote',
      expect.objectContaining({ downAmount: 4 }),
    );
    // 19,425 − 4,300 = 15,125 ÷ 75% = 20,166.67 → 20,500 · ยอดจัด 15,375 · ยอดโอน 17,582
    await waitFor(() => expect(summaryValue('ยอดโอนสุทธิจาก GFIN')).toBe('17,582 ฿'));
    expect(screen.getByText('คิดเป็น 4,300 บาท (ปัดขึ้นหลักร้อย)')).toBeVisible();
    expect(gfinBox().getByText('20,500 ฿')).toBeVisible();
    expect(summaryValue('ดาวน์ %')).toBe('25% (ขั้นต่ำ)');
    expect(summaryValue('ยอดจัดสินเชื่อที่ GFIN ต้องขึ้น')).toBe('15,375 ฿');

    await userEvent.clear(amount);
    await userEvent.type(amount, '14300');
    await waitFor(() =>
      expect(amount).toHaveAccessibleDescription(
        'เงินดาวน์ใส่ได้ 0 – 14,200 บาท (ดาวน์ 25%–80% ตามเงื่อนไข GFIN)',
      ),
    );
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(saveButton()).toBeDisabled();

    await userEvent.clear(amount);
    expect(await summary().findByText('ยังบันทึกไม่ได้: ยังไม่ได้ใส่เงินดาวน์')).toBeVisible();
    expect(saveButton()).toBeDisabled();

    await userEvent.type(amount, '5000');
    // 19,425 − 5,000 = 14,425 ÷ 75% → 19,500 · วางดาวน์ 4,875 · ยอดจัด 14,625 · ยอดโอน 16,719
    await waitFor(() => expect(summaryValue('ยอดโอนสุทธิจาก GFIN')).toBe('16,719 ฿'));
    expect(gfinBox().getByText('4,875 ฿')).toBeVisible();
    expect(summaryValue('ร้านได้รวม (ดาวน์ + ยอดโอน)')).toBe('21,719 ฿');
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการขาย' }));
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales',
        expect.objectContaining({
          downPayment: 5000,
          financeAmount: 14400,
          gfinDownAmount: 5000,
          gfinExpectedTransfer: 16719,
        }),
      ),
    );
    const sent = mocks.post.mock.calls.find(([path]) => path === '/sales')?.[1] as Record<
      string,
      unknown
    >;
    expect(sent).not.toHaveProperty('gfinDownPct');
  });
  it('GFIN ชิปเติมเร็ว: +1,000 / +2,000 / +5,000 บวกจากยอดในช่อง · เกินเพดานกดไม่ได้ · "ขั้นต่ำ" กลับไปดาวน์ขั้นต่ำ', async () => {
    serveRealGfin();
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    const amount = gfinDown();
    await waitFor(() => expect(amount).toHaveValue('0'));
    const minimum = screen.getByRole('button', { name: 'ขั้นต่ำ 0' });
    const add = (baht: string) =>
      screen.getByRole('button', { name: `เพิ่มเงินดาวน์ ${baht} บาท` });

    await userEvent.click(add('5,000'));
    expect(amount).toHaveValue('5,000');
    expect(minimum).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() =>
      expect(mocks.post).toHaveBeenLastCalledWith(
        '/sales/gfin-quote',
        expect.objectContaining({ downAmount: 5000 }),
      ),
    );
    await waitFor(() => expect(summaryValue('ยอดโอนสุทธิจาก GFIN')).toBe('16,719 ฿'));

    await userEvent.click(add('2,000'));
    expect(amount).toHaveValue('7,000');

    // 10,000 + 5,000 เกินเพดาน 14,200 → ปุ่ม +5,000 กดไม่ได้ · +2,000 ยังได้
    await userEvent.clear(amount);
    await userEvent.type(amount, '10000');
    expect(add('5,000')).toBeDisabled();
    expect(add('2,000')).toBeEnabled();

    await userEvent.click(minimum);
    expect(minimum).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(amount).toHaveValue('0'));
    await waitFor(() => expect(summaryValue('ยอดโอนสุทธิจาก GFIN')).toBe('22,239 ฿'));
  });
  it('GFIN โหมดบาท ระบบขัดข้อง (5xx) → ไม่ทำเครื่องหมายช่องบาทว่าผิด และมีปุ่มลองใหม่', async () => {
    serveRealGfin();
    const realQuote = mocks.post.getMockImplementation()!;
    let failNext = true;
    mocks.post.mockImplementation(async (path: string, body: { downAmount?: number }) => {
      if (path === '/sales/gfin-quote' && body.downAmount === 5000 && failNext) {
        failNext = false;
        throw Object.assign(new Error('Internal server error'), {
          isAxiosError: true,
          response: { status: 500, data: { message: 'Internal server error' } },
        });
      }
      return realQuote(path, body);
    });
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    const amount = gfinDown();
    await waitFor(() => expect(amount).toHaveValue('0'));
    await userEvent.clear(amount);
    await userEvent.type(amount, '5000');
    const retry = await summary().findByRole('button', { name: 'ลองใหม่' });
    // A server failure is not the salesperson's amount — the field stays valid.
    expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/ใส่ได้ไม่เกิน 14,200 บาท$/)).toBeVisible();
    await userEvent.click(retry);
    await waitFor(() => expect(summaryValue('ยอดโอนสุทธิจาก GFIN')).toBe('16,719 ฿'));
    // Retrying keeps the typed baht (does not fall back to the minimum).
    expect(amount).toHaveValue('5,000');
  });
  it('preserves selected customer/product on handoff after disclosing non-transferable conditions', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(
      screen.getByRole('button', { name: /ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา/ }),
    );
    expect(screen.getByText(/ราคา ส่วนลด เครดิตเทิร์น/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'กลับมาแก้ไข' }));
    await userEvent.click(
      screen.getByRole('button', { name: /ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา/ }),
    );
    expect(screen.getByText(/ราคาใน POS 9,000 บาท/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'ไปสร้างสัญญาด้วยข้อมูลนี้' }));
    expect(screen.getByLabelText('current location')).toHaveTextContent(
      '/contracts/create?customerId=c1&productId=p1',
    );
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('พาของแถมที่เลือกไว้ไปหน้าสัญญาด้วย (เดิมแจ้งว่า "ของแถมจะไม่ถูกย้าย")', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มของแถมทดสอบ' }));
    await userEvent.click(
      screen.getByRole('button', { name: /ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา/ }),
    );
    expect(screen.getByText(/ของแถม 1 รายการจะถูกพาไปหน้าสัญญาด้วย/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'ไปสร้างสัญญาด้วยข้อมูลนี้' }));
    expect(screen.getByLabelText('current location')).toHaveTextContent(
      '/contracts/create?customerId=c1&productId=p1&bundleProductIds=acc1',
    );
  });

  it('ปุ่มประเภทการขายเขียนว่า "ไฟแนนซ์นอก" · ทางไปสัญญาผ่อน BESTCHOICE อยู่ในแถวเดียวกัน ไม่มีกล่องท้ายหน้า', async () => {
    renderPOS();
    await userEvent.click(await screen.findByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByText('GFIN และบริษัทไฟแนนซ์ภายนอก')).toBeVisible();
    expect(screen.queryByRole('button', { name: /ผ่อนไฟแนนซ์/ })).not.toBeInTheDocument();
    const typeRow = screen.getByLabelText('ประเภทการขาย');
    const handoff = within(typeRow).getByRole('button', {
      name: 'ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา',
    });
    expect(handoff).toHaveClass('ml-auto', 'min-h-11');
    expect(
      screen.queryByText(/ระบบตัดสต๊อกและออกใบขายให้เองเมื่อเปิดใช้สัญญา/),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ไปสร้างสัญญาผ่อนชำระ/ })).not.toBeInTheDocument();
    await userEvent.click(handoff);
    expect(screen.getByRole('dialog', { name: 'ไปสร้างสัญญาผ่อนชำระ' })).toBeVisible();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('initializes CASH from the cash price and submits that exact amount', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มของแถมทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการขาย' }));
    expect(mocks.post).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveTextContent('เคสทดสอบ');
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales',
        expect.objectContaining({
          saleType: 'CASH',
          sellingPrice: 9000,
          amountReceived: 9000,
          productId: 'p1',
          customerId: 'c1',
          bundleProductIds: ['acc1'],
        }),
      ),
    );
  });

  it('CASH: the cash price is used without any price field or price button', async () => {
    renderPOS();
    await selectProduct();
    await selectCustomer();
    expect(screen.queryByLabelText(/^ราคาขาย/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ราคาเงินสด/ })).not.toBeInTheDocument();
    await userEvent.click(saveButton());
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales',
        expect.objectContaining({ saleType: 'CASH', sellingPrice: 9000 }),
      ),
    );
  });

  it('ไฟแนนซ์นอก selects the active GFIN company by itself and quotes the finance price', async () => {
    serveCompanies([{ id: 'f1', name: 'GFIN', isActive: true }]);
    mocks.post.mockImplementation(
      async (path: string, body: { netAmount: number; downAmount?: number }) =>
        path === '/sales/gfin-quote' ? { data: gfinQuote(body) } : saleResponse,
    );
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('GFIN');
    // No finance column → the BESTCHOICE instalment price (10,000), never the cash price.
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales/gfin-quote',
        expect.objectContaining({ netAmount: 10000 }),
      ),
    );
    await waitFor(() => expect(gfinDown()).toHaveValue('2,500'));
    expect(screen.getByRole('button', { name: 'ขั้นต่ำ 2,500' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText(/^ดาวน์ขั้นต่ำ 2,500 · /)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มเงินดาวน์ 1,000 บาท' }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales/gfin-quote',
        expect.objectContaining({ netAmount: 10000, downAmount: 3500 }),
      ),
    );
    await waitFor(() => expect(summaryValue('เงินดาวน์ที่ต้องรับ')).toBe('3,500 ฿'));
    expect(gfinDown()).toHaveValue('3,500');
  });

  it('no active GFIN company: the company stays empty and the sale cannot be saved (Review Focus 3)', async () => {
    serveCompanies([
      { id: 'f1', name: 'GFIN', isActive: false },
      { id: 'f2', name: 'ไฟแนนซ์ทดสอบ', isActive: true },
    ]);
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('');
    expect(saveButton()).toBeDisabled();
    expect(summary().getByText('ยังบันทึกไม่ได้: ยังไม่ได้เลือกบริษัทไฟแนนซ์')).toBeVisible();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('another finance company: the down payment is typed by hand and the price matches GFIN', async () => {
    serveCompanies([
      { id: 'f1', name: 'GFIN', isActive: true },
      { id: 'f2', name: 'ไฟแนนซ์ทดสอบ', isActive: true },
    ]);
    mocks.post.mockImplementation(
      async (path: string, body: { netAmount: number; downAmount?: number }) =>
        path === '/sales/gfin-quote' ? { data: gfinQuote(body) } : saleResponse,
    );
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    await userEvent.selectOptions(screen.getByLabelText('บริษัทไฟแนนซ์ *'), 'ไฟแนนซ์ทดสอบ');
    expect(screen.queryByLabelText('ดาวน์ตามสัญญา GFIN')).not.toBeInTheDocument();
    const down = screen.getByLabelText('เงินดาวน์');
    expect(down).not.toHaveAttribute('readonly');
    await userEvent.clear(down);
    await userEvent.type(down, '1000');
    await userEvent.click(saveButton());
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales',
        expect.objectContaining({
          saleType: 'EXTERNAL_FINANCE',
          financeCompany: 'ไฟแนนซ์ทดสอบ',
          sellingPrice: 10000,
          downPayment: 1000,
          financeAmount: 9000,
        }),
      ),
    );
  });

  it('more than 7 active finance companies use the searchable Combobox', async () => {
    serveCompanies([
      { id: 'f1', name: 'GFIN', isActive: true },
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `o${i}`,
        name: `ไฟแนนซ์ทดสอบ ${i + 1}`,
        isActive: true,
      })),
    ]);
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    const trigger = screen.getByRole('combobox', { name: 'บริษัทไฟแนนซ์ *' });
    expect(trigger).toHaveAttribute('data-slot', 'combobox-trigger');
    expect(trigger).toHaveTextContent('GFIN');
    await pickComboOption(userEvent.setup(), 'บริษัทไฟแนนซ์ *', 'ไฟแนนซ์ทดสอบ 3');
    expect(screen.getByRole('combobox', { name: 'บริษัทไฟแนนซ์ *' })).toHaveTextContent(
      'ไฟแนนซ์ทดสอบ 3',
    );
    expect(screen.getByLabelText('เงินดาวน์')).toBeInTheDocument();
  });

  it('a device with neither a finance nor an instalment price cannot be sold on finance (Review Focus 4)', async () => {
    serveCompanies([{ id: 'f1', name: 'GFIN', isActive: true }]);
    mocks.product.prices = mocks.product.prices.filter((p) => p.id === 'cash');
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('GFIN');
    expect(saveButton()).toBeDisabled();
    expect(
      summary().getByText(
        'ยังบันทึกไม่ได้: ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก',
      ),
    ).toBeVisible();
    await userEvent.click(saveButton());
    expect(postedSales()).toHaveLength(0);
    // No silent fallback to the cash price: nothing is quoted either.
    expect(mocks.post).not.toHaveBeenCalledWith('/sales/gfin-quote', expect.anything());
  });

  it('no finance price + another company + a typed down: no transfer amount, no negative number', async () => {
    serveCompanies([
      { id: 'f1', name: 'GFIN', isActive: true },
      { id: 'f2', name: 'ไฟแนนซ์ทดสอบ', isActive: true },
    ]);
    mocks.product.prices = mocks.product.prices.filter((p) => p.id === 'cash');
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    await userEvent.selectOptions(screen.getByLabelText('บริษัทไฟแนนซ์ *'), 'ไฟแนนซ์ทดสอบ');
    const down = screen.getByLabelText('เงินดาวน์');
    await userEvent.clear(down);
    await userEvent.type(down, '3000');
    expect(screen.queryByText('ยอดที่ไฟแนนซ์ต้องโอน')).not.toBeInTheDocument();
    expect(summary().queryByText('ยอดสุทธิ')).not.toBeInTheDocument();
    expect(document.getElementById('pos-summary')).not.toHaveTextContent(/-[\d,]+ ฿/);
    expect(
      summary().getByText(
        'ยังบันทึกไม่ได้: ยังไม่ได้ตั้งราคาผ่อนไฟแนนซ์ กรุณาตรวจราคาสินค้าก่อนบันทึก',
      ),
    ).toBeVisible();
  });

  it('keeps a typed discount across a sale-type switch while the price follows the type', async () => {
    renderPOS();
    await selectProduct();
    const discount = screen.getByLabelText('ส่วนลด');
    await userEvent.clear(discount);
    await userEvent.type(discount, '500');
    expect(summary().getByText('9,000 ฿')).toBeVisible();
    expect(summary().getByText('8,500 ฿')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByLabelText('ส่วนลด')).toHaveValue('500');
    expect(summary().getByText('10,000 ฿')).toBeVisible();
    expect(summary().queryByText('9,000 ฿')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'เงินสด' }));
    expect(screen.getByLabelText('ส่วนลด')).toHaveValue('500');
    expect(summary().getByText('9,000 ฿')).toBeVisible();
    expect(summary().getByText('8,500 ฿')).toBeVisible();
  });

  it('shows a missing cash price and prevents submitting a zero-price sale', async () => {
    mocks.product.prices = mocks.product.prices.slice(0, 1);
    renderPOS();
    await selectProduct();
    await selectCustomer();
    expect(saveButton()).toBeDisabled();
    expect(
      summary().getByText('ยังบันทึกไม่ได้: ยังไม่ได้ตั้งราคาเงินสด กรุณาตรวจราคาสินค้าก่อนบันทึก'),
    ).toBeVisible();
    await userEvent.click(saveButton());
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('clears incompatible gifts when switching model within the same branch', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มของแถมทดสอบ' }));
    expect(screen.getByText('ของแถม (1 รายการ)')).toBeVisible();
    mocks.product = { ...mocks.product, id: 'p2', model: 'OTHER-MODEL' };
    await selectProduct();
    expect(screen.queryByText('ของแถม (1 รายการ)')).not.toBeInTheDocument();
  });

  it('uses the newly selected device cash price while preserving the existing discount', async () => {
    renderPOS();
    await selectProduct();
    const discount = screen.getByLabelText('ส่วนลด');
    await userEvent.clear(discount);
    await userEvent.type(discount, '100');
    mocks.product = {
      ...mocks.product,
      id: 'p2',
      cashPrice: '8000',
      prices: [{ id: 'p2-cash', label: 'ราคาเงินสด', amount: '8000', isDefault: true }],
    };
    await selectProduct();
    expect(screen.getByLabelText('ส่วนลด')).toHaveValue('100');
    expect(summary().getByText('7,900 ฿')).toBeVisible();
    await selectCustomer();
    await userEvent.click(saveButton());
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales',
        expect.objectContaining({ productId: 'p2', sellingPrice: 8000, discount: 100 }),
      ),
    );
  });

  it('discount % chips are 44px touch targets on the discount row', async () => {
    renderPOS();
    await selectProduct();
    for (const name of ['0%', '5%', '10%']) {
      expect(screen.getByRole('button', { name })).toHaveClass('min-h-11', 'min-w-[52px]');
    }
    await userEvent.click(screen.getByRole('button', { name: '10%' }));
    expect(screen.getByLabelText('ส่วนลด')).toHaveValue('900');
    expect(screen.getByRole('button', { name: '10%' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('one label size in the "ส่วนลดและรับเงิน" card: FormLabels, finance fields and TenderInput labels are all style A (spec §9)', async () => {
    serveCompanies([{ id: 'f1', name: 'GFIN', isActive: true }]);
    mocks.post.mockImplementation(
      async (path: string, body: { netAmount: number; downAmount?: number }) =>
        path === '/sales/gfin-quote' ? { data: gfinQuote(body) } : saleResponse,
    );
    renderPOS();
    await selectProduct();
    const card = screen
      .getByText('4. ส่วนลดและรับเงิน')
      .closest('[data-slot="card"]') as HTMLElement;
    const expectStyleA = (expected: string[]) => {
      const labels = [...card.querySelectorAll('label')];
      expect(labels.map((l) => l.textContent?.trim())).toEqual(expect.arrayContaining(expected));
      for (const label of labels) {
        expect(label, label.textContent ?? '').toHaveClass(...formLabelClass.split(' '));
        expect(label, label.textContent ?? '').not.toHaveClass('text-xs');
      }
    };
    expect(within(card).getByLabelText('วิธีรับเงิน')).toBeInTheDocument(); // TenderInput is in this card
    expectStyleA(['ส่วนลด', 'วิธีรับเงิน', 'จำนวนเงิน', 'ลูกค้ายื่นเงินมา']);
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    await waitFor(() => expect(within(card).getByLabelText(GFIN_DOWN_LABEL)).toHaveValue('2,500'));
    expectStyleA(['ส่วนลด', 'บริษัทไฟแนนซ์ *', 'เลขที่สัญญา', GFIN_DOWN_LABEL]);
  });
});

describe('POSPage — กล่องหลังขายสำเร็จ (ก้อน 4)', () => {
  it('shows the sale-done dialog with receipt actions instead of a toast, and ขายต่อ clears it', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการขาย' }));
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/sales', expect.anything()));
    const done = await screen.findByText('ขายสำเร็จ · TEST-SALE-1');
    expect(done).toBeVisible();
    expect(screen.getByRole('button', { name: 'พิมพ์ใบเสร็จ' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'ส่ง LINE' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'ขายต่อ' }));
    await waitFor(() =>
      expect(screen.queryByText('ขายสำเร็จ · TEST-SALE-1')).not.toBeInTheDocument(),
    );
  });
});

describe('POSPage — each fact once (spec 4.1 · 4.5 · 4.7 · 4.8)', () => {
  /** Lets the branch query resolve (or fail) and re-render before reading the prop. */
  const settle = () => act(() => new Promise((r) => setTimeout(r, 50)));
  /** GET /branches served with these rows; other GETs keep the default mock. */
  function serveBranches(branches: { id: string; name: string; isActive: boolean }[]) {
    const fallback = mocks.get.getMockImplementation()!;
    mocks.get.mockImplementation(async (path: string) =>
      path === '/branches' ? { data: branches } : fallback(path),
    );
  }

  it('the page heading is "ขายสินค้า" without "POS -"', async () => {
    renderPOS();
    expect(await screen.findByRole('heading', { level: 1, name: 'ขายสินค้า' })).toBeVisible();
    expect(screen.queryByText(/POS -/)).not.toBeInTheDocument();
  });

  it('ไฟแนนซ์นอก before choosing a device: no endless GFIN "calculating", the blocker says why', async () => {
    serveCompanies([{ id: 'f1', name: 'GFIN', isActive: true }]);
    renderPOS();
    await userEvent.click(await screen.findByRole('button', { name: /ไฟแนนซ์นอก/ }));
    await waitFor(() => expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('GFIN'));
    expect(screen.queryByText(/กำลังคำนวณยอด GFIN/)).not.toBeInTheDocument();
    expect(summary().queryByText('GFIN โอนให้ร้าน')).not.toBeInTheDocument();
    expect(summary().getByText('ยังบันทึกไม่ได้: ยังไม่ได้เลือกสินค้า')).toBeVisible();
    expect(mocks.post).not.toHaveBeenCalledWith('/sales/gfin-quote', expect.anything());
  });

  it('nothing chosen → the summary says what is missing first', async () => {
    renderPOS();
    expect(await summary().findByText('ยังบันทึกไม่ได้: ยังไม่ได้เลือกสินค้า')).toBeVisible();
    expect(saveButton()).toBeDisabled();
  });

  it('the summary is money only: no device, customer or gift names', async () => {
    Object.assign(mocks.product, { model: 'iPhone 15', storage: '128GB', color: 'Black' });
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มของแถมทดสอบ' }));
    const card = document.getElementById('pos-summary') as HTMLElement;
    expect(summary().getByText('สรุปเงิน')).toBeVisible();
    expect(summary().getByText('ราคาเงินสด')).toBeVisible();
    for (const text of [
      'เครื่องทดสอบ',
      'iPhone 15',
      'TEST-IMEI',
      'ลูกค้าทดสอบ',
      'เคสทดสอบ',
      'สรุปรายการ',
    ]) {
      expect(card, text).not.toHaveTextContent(text);
    }
  });

  it('freebies card is "2. ของแถม (ไม่บังคับ)" with compact selected rows', async () => {
    renderPOS();
    const bundle = await screen.findByRole('region', { name: '2. ของแถม (ไม่บังคับ)' });
    expect(within(bundle).getByText('แถวของแถมแบบย่อ')).toBeInTheDocument();
  });

  it('the trade-in credit picker sits inside the customer card (bare), cash sales only', async () => {
    renderPOS();
    await selectProduct();
    const customer = document.getElementById('pos-customer') as HTMLElement;
    expect(within(customer).getByText('ตัวเลือกเครดิตเทิร์น (ไม่มีกรอบ)')).toBeInTheDocument();
    expect(screen.getAllByText(/ตัวเลือกเครดิตเทิร์น/)).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.queryByText(/ตัวเลือกเครดิตเทิร์น/)).not.toBeInTheDocument();
  });

  it('the review dialog shows the device line, its code and the origin/warranty headline', async () => {
    Object.assign(mocks.product, {
      model: 'iPhone 15',
      storage: '128GB',
      color: 'Black',
      deviceOrigin: 'THAI',
      effectiveShopWarrantyDays: 60,
      warrantyTerms: 'เงื่อนไขประกันทดสอบ',
    });
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(saveButton());
    const dialog = screen.getByRole('dialog', { name: 'ตรวจรายการก่อนบันทึก' });
    expect(within(dialog).getByText('iPhone 15 · 128GB · Black (สีดำ)')).toBeVisible();
    expect(within(dialog).getByText('IMEI: TEST-IMEI')).toBeVisible();
    expect(within(dialog).getByText('เครื่องไทย · ประกันร้าน 60 วัน')).toBeVisible();
    expect(dialog).not.toHaveTextContent('เงื่อนไขประกันทดสอบ');
    expect(dialog).not.toHaveTextContent('สาขาทดสอบ');
  });

  it('more than one active branch → ProductSearch shows branches and the review line ends with the branch', async () => {
    serveBranches([
      { id: 'b1', name: 'สาขาทดสอบ', isActive: true },
      { id: 'b2', name: 'สาขาทดสอบ 2', isActive: true },
    ]);
    renderPOS();
    await waitFor(() => expect(screen.getByLabelText('แสดงชื่อสาขา')).toHaveTextContent('true'));
    await selectProduct();
    await selectCustomer();
    await userEvent.click(saveButton());
    const dialog = screen.getByRole('dialog', { name: 'ตรวจรายการก่อนบันทึก' });
    expect(within(dialog).getByText('IMEI: TEST-IMEI · สาขาทดสอบ')).toBeVisible();
  });

  it('one active branch (others closed) → no branch name', async () => {
    serveBranches([
      { id: 'b1', name: 'สาขาทดสอบ', isActive: true },
      { id: 'b2', name: 'สาขาปิดทดสอบ', isActive: false },
    ]);
    renderPOS();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/branches'));
    await settle();
    expect(screen.getByLabelText('แสดงชื่อสาขา')).toHaveTextContent('false');
  });

  it('the review dialog shows the parts-history line when it is set', async () => {
    Object.assign(mocks.product, {
      deviceOrigin: 'THAI',
      effectiveShopWarrantyDays: 60,
      partsHistory: 'BATTERY_NON_GENUINE',
      partsHistoryNote: 'เปลี่ยนแบตทดสอบ',
    });
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(saveButton());
    const dialog = screen.getByRole('dialog', { name: 'ตรวจรายการก่อนบันทึก' });
    expect(
      within(dialog).getByText(
        'ประวัติอะไหล่: เปลี่ยนแบตใหม่ (ไม่ใช่แบตแท้ Apple) · เปลี่ยนแบตทดสอบ',
      ),
    ).toBeVisible();
    expect(
      within(dialog)
        .getByText('เครื่องไทย · ประกันร้าน 60 วัน')
        .compareDocumentPosition(within(dialog).getByText(/^ประวัติอะไหล่:/)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('the review dialog has no parts-history line when it is not set', async () => {
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(saveButton());
    const dialog = screen.getByRole('dialog', { name: 'ตรวจรายการก่อนบันทึก' });
    expect(dialog).not.toHaveTextContent('ประวัติอะไหล่');
  });

  it('branch list fails to load → no branch name', async () => {
    const fallback = mocks.get.getMockImplementation()!;
    mocks.get.mockImplementation(async (path: string) => {
      if (path === '/branches') throw new Error('โหลดสาขาไม่สำเร็จ');
      return fallback(path);
    });
    renderPOS();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/branches'));
    await settle();
    expect(screen.getByLabelText('แสดงชื่อสาขา')).toHaveTextContent('false');
  });
});

describe('POSPage — final review fixes', () => {
  const mobileBar = () => screen.getByLabelText('ยอดขายและขั้นตอนถัดไป');

  it('GFIN → another company: the GFIN down does not carry into "เงินดาวน์" (0 unless typed)', async () => {
    serveCompanies([
      { id: 'f1', name: 'GFIN', isActive: true },
      { id: 'f2', name: 'ไฟแนนซ์ทดสอบ', isActive: true },
    ]);
    mocks.post.mockImplementation(
      async (path: string, body: { netAmount: number; downAmount?: number }) =>
        path === '/sales/gfin-quote' ? { data: gfinQuote(body) } : saleResponse,
    );
    renderPOS();
    await selectProduct();
    await selectCustomer();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    // The GFIN quote put a non-zero down (2,500) into the form.
    await waitFor(() => expect(summaryValue('เงินดาวน์ที่ต้องรับ')).toBe('2,500 ฿'));
    await userEvent.selectOptions(screen.getByLabelText('บริษัทไฟแนนซ์ *'), 'ไฟแนนซ์ทดสอบ');
    expect(screen.getByLabelText('เงินดาวน์')).toHaveValue('0');
    expect(summary().getByText('10,000 ฿', { selector: '.text-2xl' })).toBeVisible();
    await userEvent.click(saveButton());
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(
        '/sales',
        expect.objectContaining({
          financeCompany: 'ไฟแนนซ์ทดสอบ',
          downPayment: 0,
          financeAmount: 10000,
        }),
      ),
    );
  });

  it('a failed save refreshes the freebie lists (quick picks and bundle search)', async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    try {
      mocks.post.mockRejectedValue(new Error('ของแถมชิ้นนี้ขายไปแล้ว'));
      renderPOS();
      await selectProduct();
      await selectCustomer();
      await userEvent.click(saveButton());
      await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
      await waitFor(() => expect(postedSales()).toHaveLength(1));
      await waitFor(() =>
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ['bundle-quick-picks'] }),
      );
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['bundle-products'] });
    } finally {
      invalidate.mockRestore();
    }
  });

  it('mobile bar: no price for the sale type → "—", never "0 ฿" or a negative', async () => {
    mocks.product.prices = mocks.product.prices.slice(0, 1); // no cash price
    renderPOS();
    await selectProduct();
    const discount = screen.getByLabelText('ส่วนลด');
    await userEvent.clear(discount);
    await userEvent.type(discount, '500');
    expect(within(mobileBar()).getByText('—')).toBeInTheDocument();
    expect(mobileBar()).not.toHaveTextContent('฿');
  });

  it('mobile bar: with a price it shows the net amount', async () => {
    renderPOS();
    await selectProduct();
    expect(within(mobileBar()).getByText('9,000 ฿')).toBeInTheDocument();
  });

  it('a negative discount blocks saving with its own reason', async () => {
    renderPOS();
    await selectProduct();
    await selectCustomer();
    const discount = screen.getByLabelText('ส่วนลด');
    await userEvent.clear(discount);
    await userEvent.type(discount, '-500');
    expect(summary().getByText('ยังบันทึกไม่ได้: ส่วนลดต้องไม่ติดลบ')).toBeVisible();
    expect(saveButton()).toBeDisabled();
  });

  it('finance company / contract / GFIN-down grid is one column on a phone, two from sm', async () => {
    serveCompanies([{ id: 'f1', name: 'GFIN', isActive: true }]);
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    const grid = screen.getByLabelText('บริษัทไฟแนนซ์ *').closest('.grid') as HTMLElement;
    expect(grid).toHaveClass('grid-cols-1', 'sm:grid-cols-2');
    const down = within(grid).getByLabelText(GFIN_DOWN_LABEL);
    // The baht field + its quick chips take the full row from sm up.
    const cell = Array.from(grid.children).find((child) => child.contains(down));
    expect(cell).toHaveClass('sm:col-span-2');
  });
});
