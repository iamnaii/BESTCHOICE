import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
vi.mock('@/components/trade-in/TradeInCreditPicker', () => ({ default: () => null }));
// Search transport is isolated; the real POS handler, form, price buttons,
// calculation, summary and POST payload are exercised together.
vi.mock('./components/ProductSearch', () => ({
  default: ({ onSelectProduct }: { onSelectProduct: (product: Product) => void }) => (
    <button onClick={() => onSelectProduct(mocks.product)}>เลือกเครื่องทดสอบ</button>
  ),
}));
vi.mock('./components/CustomerSearch', () => ({
  default: ({ onSelectCustomer }: { onSelectCustomer: (customer: Customer) => void }) => (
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
  ),
}));
vi.mock('@/components/bundle/BundleSearch', () => ({
  default: ({ onAddBundle }: { onAddBundle: (product: Product) => void }) => (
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
    ...mocks.product, status: 'IN_STOCK', color: null, supplier: null,
    storage: mocks.product.storage ?? null,
    cashPrice: mocks.product.cashPrice?.toString() ?? null,
    installmentPrice: mocks.product.installmentPrice?.toString() ?? null,
    financePrice: mocks.product.financePrice?.toString() ?? null,
  };
  const { gfinInstallments } = useStockInstallments([product]);
  return <section aria-label="เรทจากสต๊อก"><StockInstallmentPlan plan={gfinInstallments.get(mocks.product.id)} /></section>;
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
/** Finance companies served by GET /external-finance/companies; other GETs keep the default mock. */
function serveCompanies(companies: { id: string; name: string; isActive: boolean }[]) {
  const fallback = mocks.get.getMockImplementation()!;
  mocks.get.mockImplementation(async (path: string) =>
    path === '/external-finance/companies' ? { data: companies } : fallback(path),
  );
}
/** A GFIN quote that echoes the requested down % (25 when none is asked). */
function gfinQuote(body: { netAmount: number; downPct?: number }) {
  const downPct = body.downPct ?? 25;
  return {
    calculation: {
      version: 2, mappingId: 'm', ruleId: 'r', deviceOrigin: null,
      saleNetAmount: String(body.netAmount), downPct, shopCommissionPct: 15,
      gfinSubmitPrice: String(body.netAmount), downDiscount: '0', downDiscountApplied: '0',
      downAmountByFormula: '2500', downAmountActual: '2500', financedAmount: '7500',
      shopCommissionAmount: '1125', contractFee: '100', grossTransferToShop: '8625', netTransferToShop: '8525',
    },
    downOptions: [25, 30],
  };
}
const saleResponse = { data: { id: 's1', saleNumber: 'TEST-SALE-1', saleType: 'EXTERNAL_FINANCE', netAmount: '10000' } };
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
  mocks.post.mockResolvedValue({ data: { id: 's1', saleNumber: 'TEST-SALE-1', saleType: 'CASH', netAmount: '9000' } });
});

describe('POS price follows the sale type', () => {
  it.each([
    { scenario: 'canonical GFIN price overrides a stale price row', financePrice: '15000', buttonPrice: '16000', base: 15000, down: '900' },
    { scenario: 'canonical GFIN price works without a price row', financePrice: '15000', buttonPrice: null, base: 15000, down: '900' },
    { scenario: 'missing GFIN column uses the same BC fallback as stock', financePrice: null, buttonPrice: '15000', base: 16000, down: '1,900' },
  ])('$scenario: POS collects the customer down shown in stock', async ({ financePrice, buttonPrice, base, down }) => {
    Object.assign(mocks.product, { brand: 'Apple', model: 'iPhone 15', storage: '128GB', category: 'PHONE_USED', deviceOrigin: 'THAI', cashPrice: '18900', installmentPrice: '16000', financePrice,
      prices: [
        { id: 'cash', label: 'ราคาเงินสด', amount: '18900', isDefault: true },
        { id: 'loan', label: 'ราคาผ่อน BESTCHOICE', amount: '16000', isDefault: false },
        ...(buttonPrice ? [{ id: 'gfin', label: 'ราคาผ่อนไฟแนนซ์', amount: buttonPrice, isDefault: false }] : []),
      ],
    });
    const tables = {
      mappings: [{ id: 'm', gfinSeries: 'iPhone 15', gfinVariant: null, storage: '128GB', condition: 'HAND_2' as const, maxPrice: '16900', modelMatchPattern: 'iPhone 15', isActive: true }],
      rules: [{ id: 'r', label: '15', seriesPattern: 'iPhone 15', condition: 'HAND_2' as const, allowance: '2000', maxMonths: 12, minDownPct: 25, isActive: true }],
      factors: [{ months: 12, shopCommissionPct: 15, factor: '.17', feePerInstallment: '100', isActive: true }],
      settings: { minDownPct: 25, maxDownPct: 80, downStepPct: 5, contractFee: 100, commissionPctByCategory: { PHONE: 15, TABLET: 5 } },
    };
    const responses: Record<string, unknown> = {
      '/external-finance/companies': [{ id: 'gfin', name: 'GFIN', isActive: true }],
      '/gfin-config/max-prices': tables.mappings, '/gfin-config/overprice-rules': tables.rules,
      '/gfin-config/rate-factors': tables.factors, '/gfin-config/settings': tables.settings,
    };
    mocks.get.mockImplementation(async (path: string) => ({ data: path.startsWith('/interest-configs/')
      ? { minDownPct: .15, commissionPct: .1, vatPct: .07, ratePctByMonths: { 12: .5 }, allowedMonths: [12] }
      : responses[path] ?? [] }));
    mocks.post.mockImplementation(async (path: string, body: { netAmount: number; downPct?: number }) => {
      if (path !== '/sales/gfin-quote') throw new Error(`Unexpected write ${path}`);
      return { data: quoteGfinSale(tables, mocks.product, body.netAmount, body.downPct) };
    });
    renderPOS(true);
    await waitFor(() => expect(screen.getByRole('region', { name: 'เรทจากสต๊อก' })).toHaveTextContent(down));
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    // GFIN is chosen for the salesperson, and the price comes from the sale type — nothing to pick.
    expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('GFIN');
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith('/sales/gfin-quote', expect.objectContaining({ netAmount: base })),
    );
    await waitFor(() => expect(summary().getByText(`${down} ฿`)).toBeVisible());
    expect(summary().getByText('16,202 ฿')).toBeVisible();
    expect(screen.queryByRole('button', { name: /ราคาผ่อนไฟแนนซ์/ })).not.toBeInTheDocument();
  });
  it('GFIN uses the finance price and posts the exact calculated transfer, never the base price', async () => {
    Object.assign(mocks.product, { brand: 'Apple', model: 'iPhone 15 Pro', storage: '256GB', category: 'PHONE_USED', deviceOrigin: 'THAI', financePrice: '19400', prices: [
      { id: 'cash', label: 'ราคาเงินสด', amount: '24900', isDefault: true },
      { id: 'loan', label: 'ราคาผ่อน BESTCHOICE', amount: '21200', isDefault: false },
      { id: 'gfin', label: 'ราคาผ่อนไฟแนนซ์', amount: '19400', isDefault: false },
    ] });
    const responses: Record<string, unknown> = {
      '/external-finance/companies': [{ id: 'gfin', name: 'GFIN', isActive: true }],
      '/gfin-config/max-prices': [{ id: 'm', gfinSeries: 'iPhone 15 Pro', storage: '256GB', condition: 'HAND_2', maxPrice: '23900', modelMatchPattern: 'iPhone 15 Pro', isActive: true }],
      '/gfin-config/overprice-rules': [{ id: 'r', seriesPattern: 'iPhone 15 Pro', condition: 'HAND_2', allowance: '2000', maxMonths: 12, minDownPct: 25, isActive: true }],
      '/gfin-config/rate-factors': [{ months: 12, shopCommissionPct: 15, factor: '.17', feePerInstallment: '100', isActive: true }],
      '/gfin-config/settings': { minDownPct: 25, maxDownPct: 80, downStepPct: 5, contractFee: 100, commissionPctByCategory: { PHONE: 15, TABLET: 5 } },
    };
    mocks.get.mockImplementation(async (path: string) => ({ data: responses[path] ?? [] }));
    mocks.post.mockImplementation(async (path: string) => path === '/sales/gfin-quote' ? { data: quoteGfinSale({ mappings: responses['/gfin-config/max-prices'], rules: responses['/gfin-config/overprice-rules'], factors: responses['/gfin-config/rate-factors'], settings: responses['/gfin-config/settings'] } as never, mocks.product, 19400) } : { data: { id: 's1', saleNumber: 'TEST-SALE-1', saleType: 'EXTERNAL_FINANCE', netAmount: '19400' } });
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('GFIN');
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith('/sales/gfin-quote', expect.objectContaining({ netAmount: 19400 })),
    );
    await waitFor(() => expect(summary().getByText('22,239 ฿')).toBeVisible());
    // The system-calculated down is not a form field any more (it lives in the summary).
    expect(screen.queryByLabelText('เงินดาวน์ที่ลูกค้าจ่ายจริง')).not.toBeInTheDocument();
    expect(screen.getByLabelText('ดาวน์ตามสัญญา GFIN')).toHaveValue('25');
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการขาย' }));
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/sales', expect.objectContaining({ sellingPrice: 19400, downPayment: 0, financeAmount: 19400, gfinDownPct: 25, gfinExpectedTransfer: 22239.00 })));
  });
  it('preserves selected customer/product on handoff after disclosing non-transferable conditions', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: /ไปสร้างสัญญาผ่อนชำระ/ }));
    expect(screen.getByText(/ราคา ส่วนลด เครดิตเทิร์น/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'กลับมาแก้ไข' }));
    await userEvent.click(screen.getByRole('button', { name: /ไปสร้างสัญญาผ่อนชำระ/ }));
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
    await userEvent.click(screen.getByRole('button', { name: /ไปสร้างสัญญาผ่อนชำระ/ }));
    expect(screen.getByText(/ของแถม 1 รายการจะถูกพาไปหน้าสัญญาด้วย/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'ไปสร้างสัญญาด้วยข้อมูลนี้' }));
    expect(screen.getByLabelText('current location')).toHaveTextContent(
      '/contracts/create?customerId=c1&productId=p1&bundleProductIds=acc1',
    );
  });

  it('ปุ่มประเภทการขายเขียนว่า "ไฟแนนซ์นอก" และบอกตรง ๆ ว่าผ่อนในเครือไม่ต้องบันทึกที่หน้านี้', async () => {
    renderPOS();
    await userEvent.click(await screen.findByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByText('GFIN และบริษัทไฟแนนซ์ภายนอก')).toBeVisible();
    expect(screen.queryByRole('button', { name: /ผ่อนไฟแนนซ์/ })).not.toBeInTheDocument();
    expect(screen.getByText('ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา')).toBeVisible();
    expect(
      screen.getByText(/ระบบตัดสต๊อกและออกใบขายให้เองเมื่อเปิดใช้สัญญา ไม่ต้องบันทึกที่หน้านี้ซ้ำ/),
    ).toBeVisible();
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
      expect(mocks.post).toHaveBeenCalledWith('/sales', expect.objectContaining({ saleType: 'CASH', sellingPrice: 9000 })),
    );
  });

  it('ไฟแนนซ์นอก selects the active GFIN company by itself and quotes the finance price', async () => {
    serveCompanies([{ id: 'f1', name: 'GFIN', isActive: true }]);
    mocks.post.mockImplementation(async (path: string, body: { netAmount: number; downPct?: number }) =>
      path === '/sales/gfin-quote' ? { data: gfinQuote(body) } : saleResponse,
    );
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(screen.getByLabelText('บริษัทไฟแนนซ์ *')).toHaveValue('GFIN');
    // No finance column → the BESTCHOICE instalment price (10,000), never the cash price.
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith('/sales/gfin-quote', expect.objectContaining({ netAmount: 10000 })),
    );
    await waitFor(() => expect(screen.getByLabelText('ดาวน์ตามสัญญา GFIN')).toHaveValue('25'));
    expect(screen.getByText(/ระบบคิดเงินดาวน์และยอดที่ GFIN โอนให้เอง/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText('ดาวน์ตามสัญญา GFIN'), '30');
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith('/sales/gfin-quote', expect.objectContaining({ netAmount: 10000, downPct: 30 })),
    );
    await waitFor(() => expect(screen.getByLabelText('ดาวน์ตามสัญญา GFIN')).toHaveValue('30'));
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
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('another finance company: the down payment is typed by hand and the price matches GFIN', async () => {
    serveCompanies([
      { id: 'f1', name: 'GFIN', isActive: true },
      { id: 'f2', name: 'ไฟแนนซ์ทดสอบ', isActive: true },
    ]);
    mocks.post.mockImplementation(async (path: string, body: { netAmount: number; downPct?: number }) =>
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
      ...Array.from({ length: 7 }, (_, i) => ({ id: `o${i}`, name: `ไฟแนนซ์ทดสอบ ${i + 1}`, isActive: true })),
    ]);
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    const trigger = screen.getByRole('combobox', { name: 'บริษัทไฟแนนซ์ *' });
    expect(trigger).toHaveAttribute('data-slot', 'combobox-trigger');
    expect(trigger).toHaveTextContent('GFIN');
    await pickComboOption(userEvent.setup(), 'บริษัทไฟแนนซ์ *', 'ไฟแนนซ์ทดสอบ 3');
    expect(screen.getByRole('combobox', { name: 'บริษัทไฟแนนซ์ *' })).toHaveTextContent('ไฟแนนซ์ทดสอบ 3');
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
    await userEvent.click(saveButton());
    expect(postedSales()).toHaveLength(0);
    // No silent fallback to the cash price: nothing is quoted either.
    expect(mocks.post).not.toHaveBeenCalledWith('/sales/gfin-quote', expect.anything());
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
    mocks.post.mockImplementation(async (path: string, body: { netAmount: number; downPct?: number }) =>
      path === '/sales/gfin-quote' ? { data: gfinQuote(body) } : saleResponse,
    );
    renderPOS();
    await selectProduct();
    const card = screen.getByText('4. ส่วนลดและรับเงิน').closest('[data-slot="card"]') as HTMLElement;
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
    await waitFor(() => expect(within(card).getByLabelText('ดาวน์ตามสัญญา GFIN')).toHaveValue('25'));
    expectStyleA(['ส่วนลด', 'บริษัทไฟแนนซ์ *', 'เลขที่สัญญา', 'ดาวน์ตามสัญญา GFIN']);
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
    await waitFor(() => expect(screen.queryByText('ขายสำเร็จ · TEST-SALE-1')).not.toBeInTheDocument());
  });
});
