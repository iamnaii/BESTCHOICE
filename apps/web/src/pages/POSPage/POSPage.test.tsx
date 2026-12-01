import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import type { Product, Customer } from './types';
import { formLabelClass } from '@/components/ui/form-styles';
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
const priceInput = () => screen.getByLabelText(/ราคาขาย/);
const selectProduct = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'เลือกเครื่องทดสอบ' }));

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

describe('POS price selection', () => {
  it.each([
    { scenario: 'canonical GFIN price overrides a stale price button', financePrice: '15000', buttonPrice: '16000', base: 15000, down: '900' },
    { scenario: 'canonical GFIN price works without a price button', financePrice: '15000', buttonPrice: null, base: 15000, down: '900' },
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
    await userEvent.selectOptions(screen.getByLabelText(/บริษัทไฟแนนซ์/), 'GFIN');
    await waitFor(() => expect(priceInput()).toHaveValue(base.toLocaleString('en-US')));
    await waitFor(() => expect(screen.getByLabelText('เงินดาวน์ที่ลูกค้าจ่ายจริง')).toHaveValue(down));
    expect(screen.getAllByText('16,201.25 ฿')).toHaveLength(2);
    if (financePrice) {
      const financeButton = screen.getByRole('button', { name: /ราคาผ่อนไฟแนนซ์/ });
      expect(financeButton).toHaveTextContent('15,000');
      await userEvent.click(screen.getByRole('button', { name: /ราคาเงินสด \(ค่าเริ่มต้น\)/ }));
      await userEvent.click(financeButton);
      await waitFor(() => expect(priceInput()).toHaveValue('15,000'));
      await waitFor(() => expect(screen.getByLabelText('เงินดาวน์ที่ลูกค้าจ่ายจริง')).toHaveValue('900'));
    } else {
      expect(screen.queryByRole('button', { name: /ราคาผ่อนไฟแนนซ์/ })).not.toBeInTheDocument();
    }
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
    await userEvent.selectOptions(screen.getByLabelText(/บริษัทไฟแนนซ์/), 'GFIN');
    await waitFor(() => expect(priceInput()).toHaveValue('19,400'));
    await waitFor(() => expect(screen.getAllByText('22,238.75 ฿').length).toBe(2));
    expect(screen.getByLabelText('เงินดาวน์ที่ลูกค้าจ่ายจริง')).toHaveAttribute('readonly');
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการขาย' }));
    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันบันทึกการขาย' }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/sales', expect.objectContaining({ sellingPrice: 19400, downPayment: 0, financeAmount: 19400, gfinDownPct: 25, gfinExpectedTransfer: 22238.75 })));
  });
  it('preserves selected customer/product on handoff after disclosing non-transferable conditions', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    await userEvent.click(screen.getByRole('button', { name: /ไปสร้างสัญญาผ่อนชำระ/ }));
    expect(screen.getByText(/ราคา ส่วนลด เครดิตเทิร์น/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'กลับมาแก้ไข' }));
    expect(priceInput()).toHaveValue('9,000');
    await userEvent.click(screen.getByRole('button', { name: /ไปสร้างสัญญาผ่อนชำระ/ }));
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
    expect(priceInput()).toHaveValue('9,000');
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

  it('reselects the default price on an intentional sale-type change', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ไฟแนนซ์นอก/ }));
    expect(priceInput()).toHaveValue('10,000');
    await userEvent.click(screen.getByRole('button', { name: 'เงินสด' }));
    expect(priceInput()).toHaveValue('9,000');
  });

  it('prefers the cash column without highlighting a mismatched price row', async () => {
    Object.assign(mocks.product, { cashPrice: '8500', installmentPrice: '10000' });
    renderPOS();
    await selectProduct();
    expect(priceInput()).toHaveValue('8,500');
    expect(screen.getByRole('button', { name: /ราคาเงินสด/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: /ราคาผ่อน BESTCHOICE/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('does not highlight a loan row just because it has the same amount as cash', async () => {
    mocks.product.prices[0].amount = '9000';
    renderPOS();
    await selectProduct();
    expect(screen.getByRole('button', { name: /ราคาเงินสด/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /ราคาผ่อน BESTCHOICE/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('shows a missing cash price and prevents submitting a zero-price sale', async () => {
    mocks.product.prices = mocks.product.prices.slice(0, 1);
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    expect(priceInput()).toHaveValue('0');
    expect(screen.getByText(/ยังไม่ได้ตั้งราคาเงินสด/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'บันทึกการขาย' })).toBeDisabled();
  });

  it('keeps an explicitly selected price when the customer changes', async () => {
    renderPOS();
    await selectProduct();
    await userEvent.click(screen.getByRole('button', { name: /ราคาผ่อน BESTCHOICE/ }));
    expect(priceInput()).toHaveValue('10,000');
    await userEvent.click(screen.getByRole('button', { name: 'เลือกลูกค้าทดสอบ' }));
    expect(priceInput()).toHaveValue('10,000');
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
    const discount = screen.getAllByRole('spinbutton')[1];
    await userEvent.clear(discount);
    await userEvent.type(discount, '100');
    mocks.product = {
      ...mocks.product,
      id: 'p2',
      cashPrice: '8000',
      prices: [{ id: 'p2-cash', label: 'ราคาเงินสด', amount: '8000', isDefault: true }],
    };
    await selectProduct();
    expect(priceInput()).toHaveValue('8,000');
    expect(discount).toHaveValue('100');
    expect(screen.getByRole('button', { name: /ราคาเงินสด/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('keeps the discount chips 6px below the discount field (FormItem has no stacked gap)', async () => {
    renderPOS();
    await selectProduct();
    const chips = screen.getByRole('button', { name: '5%' }).parentElement;
    expect(chips).toHaveClass('flex', 'gap-1', 'mt-1.5');
    expect(chips).not.toHaveClass('mt-1');
  });

  it('one label size in the "ราคาและรับเงิน" card: price picker, FormLabels and TenderInput labels are all style A (spec §9)', async () => {
    renderPOS();
    await selectProduct();
    const card = screen.getByText('3. ราคาและรับเงิน').closest('[data-slot="card"]') as HTMLElement;
    expect(within(card).getByLabelText('วิธีรับเงิน')).toBeInTheDocument(); // TenderInput is in this card
    const labels = [...card.querySelectorAll('label')];
    expect(labels.map((l) => l.textContent?.trim())).toEqual(
      expect.arrayContaining(['เลือกราคาขาย (จากระบบ) *', 'ส่วนลด', 'วิธีรับเงิน', 'จำนวนเงิน', 'ลูกค้ายื่นเงินมา']),
    );
    for (const label of labels) {
      expect(label, label.textContent ?? '').toHaveClass(...formLabelClass.split(' '));
      expect(label, label.textContent ?? '').not.toHaveClass('text-xs');
    }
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
