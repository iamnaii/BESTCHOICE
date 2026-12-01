import { invalidateSalesQueries } from '@/lib/invalidate-sales-queries';
import { contractReturnUrl } from '@/lib/contract-return';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useState, useMemo, useEffect, useRef } from 'react';
import Decimal from 'decimal.js';
import { isAccessoryCompatible, isGfinCompany, type GfinSaleCalculation, type AvailableTradeInCredit } from '@installment/shared';
import TradeInCreditPicker from '@/components/trade-in/TradeInCreditPicker';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useForm } from 'react-hook-form';
import { standardSchemaResolver } from '@hookform/resolvers/standard-schema';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import api, { getErrorMessage } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { saleTypeConfig, type SaleType } from '@/lib/constants';
import PageHeader from '@/components/ui/PageHeader';
import CashCloseReminderBanner from '@/pages/shop-daily-cash/CashCloseReminderBanner';
import { ArrowRight } from '@/lib/icons';
import { createPortal } from 'react-dom';
import { tenderMethodsLabel } from '@/components/tender/tender-utils';
import { posSaleSchema, type PosSaleFormData } from '@/lib/schemas';
import type { Product, Customer } from './types';
import SaleDoneDialog, { type DoneSale } from './components/SaleDoneDialog';
import {
  CASH_LABEL,
  FINANCE_LABEL,
  INSTALLMENT_LABEL,
  getPositiveDisplayPrices,
  getGfinSalePrice,
  normalizePositive,
} from '@/utils/getDisplayPrices';

import ProductSearch from './components/ProductSearch';
import BundleSearch from '@/components/bundle/BundleSearch';
import { useTenders } from '@/components/tender/TenderInput';
import CustomerSearch from './components/CustomerSearch';
import SaleDetailsForm from './components/SaleDetailsForm';
import SaleSummary from './components/SaleSummary';

// Only show CASH and EXTERNAL_FINANCE in POS (INSTALLMENT requires formal contract via /contracts/create)
const posSaleTypes = Object.entries(saleTypeConfig).filter(([type]) => type !== 'INSTALLMENT') as [
  SaleType,
  (typeof saleTypeConfig)[SaleType],
][];

function defaultPrice(product: Product, saleType: SaleType) {
  const displayed = getPositiveDisplayPrices(product);
  const cash = normalizePositive(displayed.cash);
  const installment = normalizePositive(displayed.installment);
  const useCash = saleType === 'CASH' || installment === null;
  const amount = (useCash ? cash : installment) ?? 0;
  const label = useCash ? CASH_LABEL : INSTALLMENT_LABEL;
  const prefix = useCash ? CASH_LABEL : 'ราคาผ่อน';
  const matchingRows = product.prices.filter((price) => normalizePositive(price.amount) === amount);
  const matching =
    matchingRows.find((price) => price.label === label) ??
    matchingRows.find((price) => price.label.startsWith(prefix) && price.label !== FINANCE_LABEL);
  return { amount, priceId: matching?.id ?? '' };
}

export default function POSPage() {
  useDocumentTitle('ขายสินค้า');
  useAuth(); // ensure user is authenticated
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Sale type (kept as separate state — drives conditional UI sections)
  const [saleType, setSaleType] = useState<SaleType>('CASH');
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  // ก้อน 4: ใบขายที่เพิ่งบันทึก — เปิดกล่องพิมพ์ใบเสร็จ/ส่ง LINE ก่อนเคลียร์ฟอร์ม
  const [doneSale, setDoneSale] = useState<DoneSale | null>(null);

  // Product search state
  const [productSearch, setProductSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Bundle (freebie) products state
  const [bundleSearch, setBundleSearch] = useState('');
  const [bundleProducts, setBundleProducts] = useState<Product[]>([]);

  // Customer search state
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [tradeInCreditId, setTradeInCreditId] = useState('');
  const [tradeInCredit, setTradeInCredit] = useState<AvailableTradeInCredit | null>(null);

  // Price selection UI state (not submitted directly — maps to sellingPrice via form)
  const [selectedPriceId, setSelectedPriceId] = useState('');

  // Sale form — replaces individual useState for sale detail fields
  const saleForm = useForm<PosSaleFormData>({
    resolver: standardSchemaResolver(posSaleSchema),
    defaultValues: {
      saleType: 'CASH',
      sellingPrice: 0,
      discount: 0,
      paymentMethod: 'CASH',
      amountReceived: undefined,
      downPayment: 0,
      financeCompany: '',
      contractNumber: '',
      notes: '',
    },
    mode: 'onChange',
  });

  // ช่องรับเงินถูกประกาศด้านล่าง (ต้องรู้ยอดที่ต้องรับก่อน) — effect ข้างล่างล้างมันผ่าน ref นี้
  const tendersResetRef = useRef<() => void>(() => {});

  // Convenient watched values for derived calculations and summary display
  useEffect(() => {
    setTradeInCreditId('');
    setTradeInCredit(null);
    saleForm.setValue('amountReceived', undefined);
    tendersResetRef.current();
  }, [selectedCustomer?.id, selectedProduct?.id, saleType]);

  const sellingPrice = String(saleForm.watch('sellingPrice') || 0);
  const discount = String(saleForm.watch('discount') || 0);
  const amountReceived = String(saleForm.watch('amountReceived') || '');
  const downPayment = String(saleForm.watch('downPayment') || 0);
  const contractNumber = saleForm.watch('contractNumber') ?? '';
  const financeCompany = saleForm.watch('financeCompany') ?? '';
  const isGfin = saleType === 'EXTERNAL_FINANCE' && isGfinCompany(financeCompany);
  const [gfinDownPct, setGfinDownPct] = useState<number | undefined>();
  useEffect(() => {
    setGfinDownPct(undefined);
    if (isGfin && selectedProduct) {
      const amount = getGfinSalePrice(selectedProduct);
      const label = normalizePositive(selectedProduct.financePrice) !== null ? FINANCE_LABEL : INSTALLMENT_LABEL;
      const price = selectedProduct.prices.find(p => p.label === label && normalizePositive(p.amount) === amount);
      setSelectedPriceId(price?.id ?? '');
      saleForm.setValue('sellingPrice', amount ?? 0);
    }
  }, [isGfin, selectedProduct?.id]);

  // Calculations
  const netAmount = useMemo(() => {
    const price = parseFloat(sellingPrice) || 0;
    const disc = parseFloat(discount) || 0;
    return new Decimal(price)
      .minus(disc)
      .minus(tradeInCredit?.bonusAmount ?? 0)
      .toNumber();
  }, [sellingPrice, discount, tradeInCredit]);
  const cashDue = new Decimal(netAmount).minus(tradeInCredit?.baseAmount ?? 0).toNumber();
  const gfinQuery = useQuery({
    queryKey: ['sales', 'gfin-quote', selectedProduct?.id, selectedProduct?.branchId, netAmount, gfinDownPct],
    queryFn: () => api.post<{ calculation: GfinSaleCalculation; downOptions: number[] }>('/sales/gfin-quote', {
      productId: selectedProduct!.id, branchId: selectedProduct!.branchId, netAmount, downPct: gfinDownPct,
    }).then(r => r.data),
    enabled: isGfin && !!selectedProduct && netAmount > 0,
    retry: false,
  });
  const gfinCalculation = isGfin && !gfinQuery.isFetching && !gfinQuery.isError ? gfinQuery.data?.calculation : undefined;
  const gfinError = isGfin && gfinQuery.isError ? getErrorMessage(gfinQuery.error) : undefined;
  useEffect(() => {
    if (gfinCalculation) saleForm.setValue('downPayment', Number(gfinCalculation.downAmountActual), { shouldValidate: true });
  }, [gfinCalculation?.downAmountActual]);
  const creditReady = !tradeInCreditId || (tradeInCredit?.id === tradeInCreditId && cashDue >= 0);

  // ช่องรับเงิน: ขายสด = ยอดชำระเพิ่มหลังหักเครื่องเทิร์น · ไฟแนนซ์นอก = เงินดาวน์ (จ่ายผสมได้ โอน/QR บังคับเลขอ้างอิง)
  const tenderDue = saleType === 'CASH' ? Math.max(0, cashDue) : parseFloat(downPayment) || 0;
  const tenders = useTenders(tenderDue);
  tendersResetRef.current = tenders.reset;

  const changeAmount = useMemo(() => {
    const received = parseFloat(amountReceived) || 0;
    return new Decimal(received).minus(cashDue).toNumber();
  }, [amountReceived, cashDue]);

  const transferAmount = useMemo(() => {
    if (isGfin) return gfinCalculation ? Number(gfinCalculation.netTransferToShop) : null;
    const down = parseFloat(downPayment) || 0;
    return new Decimal(netAmount).minus(down).toNumber();
  }, [isGfin, gfinCalculation, netAmount, downPayment]);

  // Exclude IDs for bundle search (already-selected products)
  const excludeIds = useMemo(() => {
    const ids = bundleProducts.map((p) => p.id);
    if (selectedProduct) ids.push(selectedProduct.id);
    return ids;
  }, [bundleProducts, selectedProduct]);

  const applyDefaultPrice = (product: Product, type: SaleType) => {
    const price = defaultPrice(product, type);
    setSelectedPriceId(price.priceId);
    saleForm.setValue('sellingPrice', price.amount, { shouldValidate: true });
  };

  // Only intentional product/type selections reset the price, not re-renders
  // or customer changes after the salesperson chose another system price.
  const handleSelectProduct = (product: Product) => {
    // The finance chip mirrors the product column, just like the stock quote.
    // Rebuild it so a stale/missing price row cannot restore a different down payment.
    const financePrice = normalizePositive(product.financePrice);
    const financeRow = product.prices.find(p => p.label === FINANCE_LABEL);
    const prices = product.prices.filter(p => p.label !== FINANCE_LABEL);
    if (financePrice !== null) prices.push({
      id: financeRow?.id ?? `finance-${product.id}`,
      label: FINANCE_LABEL,
      amount: String(financePrice),
      isDefault: financeRow?.isDefault ?? false,
    });
    const pricedProduct = { ...product, prices };
    setBundleProducts((prev) =>
      prev.filter(
        (gift) => gift.branchId === product.branchId && isAccessoryCompatible(gift, product),
      ),
    );
    setBundleSearch('');
    setSelectedProduct(pricedProduct);
    setProductSearch('');
    applyDefaultPrice(pricedProduct, saleType);
  };

  // Handle price selection from product prices
  const handlePriceSelect = (priceId: string) => {
    const price = selectedProduct?.prices.find((p) => p.id === priceId);
    if (price) {
      setSelectedPriceId(priceId);
      saleForm.setValue('sellingPrice', parseFloat(price.amount), { shouldValidate: true });
    }
  };

  // Bundle handlers
  const handleAddBundle = (product: Product) => {
    if (
      !selectedProduct ||
      product.branchId !== selectedProduct.branchId ||
      !isAccessoryCompatible(product, selectedProduct)
    )
      return;
    setBundleProducts((prev) =>
      prev.some((p) => p.id === product.id) ? prev : [...prev, product],
    );
    setBundleSearch('');
  };

  const handleRemoveBundle = (productId: string) => {
    setBundleProducts((prev) => prev.filter((p) => p.id !== productId));
  };

  // Create sale mutation
  const createSaleMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProduct) throw new Error('กรุณาเลือกสินค้า');
      if (!selectedCustomer) throw new Error('กรุณาเลือกลูกค้า');
      if (!creditReady) throw new Error('กรุณาตรวจเครดิตเทิร์นและยอดชำระเพิ่มก่อน');

      const valid = await saleForm.trigger();
      if (!valid) throw new Error('กรุณาตรวจสอบข้อมูลในฟอร์ม');

      const formValues = saleForm.getValues();

      const payload: Record<string, unknown> = {
        saleType,
        tradeInCreditId: saleType === 'CASH' ? tradeInCreditId || undefined : undefined,
        customerId: selectedCustomer.id,
        productId: selectedProduct.id,
        branchId: selectedProduct.branchId,
        sellingPrice: formValues.sellingPrice,
        discount: formValues.discount ?? 0,
        notes: formValues.notes || undefined,
        bundleProductIds: bundleProducts.map((p) => p.id),
      };

      if (!tenders.status.ready) throw new Error(`ช่องรับเงินยังไม่ครบ — ${tenders.status.label}`);
      if (saleType === 'CASH') {
        payload.tenders = tenders.payload;
        payload.paymentMethod = tenders.payload[0]?.method ?? formValues.paymentMethod;
        payload.amountReceived = cashDue;
      } else if (saleType === 'EXTERNAL_FINANCE') {
        const down = formValues.downPayment ?? 0;
        payload.financeCompany = (formValues.financeCompany ?? '').trim();
        payload.contractNumber = formValues.contractNumber || undefined;
        payload.downPayment = down;
        payload.financeAmount = netAmount - down;
        if (isGfin) {
          if (!gfinCalculation || !new Decimal(gfinCalculation.downAmountActual).eq(down)) throw new Error('กรุณารอคำนวณยอด GFIN และตรวจเงินดาวน์ก่อนบันทึก');
          payload.gfinDownPct = gfinCalculation.downPct;
          payload.gfinExpectedTransfer = Number(gfinCalculation.netTransferToShop);
        }
        payload.tenders = tenders.payload;
        payload.paymentMethod = tenders.payload[0]?.method ?? formValues.paymentMethod;
      }

      const { data } = await api.post('/sales', payload);
      return data;
    },
    onSuccess: (data) => {
      void invalidateSalesQueries(queryClient, 'sale-created');
      setReviewOpen(false);
      // ขายสด/ไฟแนนซ์นอก: กล่องหลังขายสำเร็จ (พิมพ์ใบเสร็จ/ส่ง LINE/คัดลอกลิงก์) แทน toast — ฟอร์มเคลียร์เมื่อกด "ขายต่อ"
      if (data?.saleType === 'CASH' || data?.saleType === 'EXTERNAL_FINANCE') {
        setDoneSale(data);
        return;
      }
      const typeLabel = saleTypeConfig[saleType].label;
      toast.success(`ขาย${typeLabel}สำเร็จ - ${data.saleNumber}`);
      resetForm();
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err));
    },
  });

  const resetForm = () => {
    setSaleType('CASH');
    setSelectedProduct(null);
    setSelectedCustomer(null);
    setBundleProducts([]);
    setSelectedPriceId('');
    setProductSearch('');
    setCustomerSearch('');
    setBundleSearch('');
    saleForm.reset({
      saleType: 'CASH',
      sellingPrice: 0,
      discount: 0,
      paymentMethod: 'CASH',
      amountReceived: undefined,
      downPayment: 0,
      financeCompany: '',
      contractNumber: '',
      notes: '',
    });
  };

  const canSubmit =
    !!selectedProduct &&
    !!selectedCustomer &&
    Number(sellingPrice) > 0 &&
    creditReady &&
    (!isGfin || (!!gfinCalculation && !gfinError && new Decimal(gfinCalculation.downAmountActual).eq(Number(downPayment)))) &&
    tenders.status.ready;
  const reviewSale = async () => {
    if (!canSubmit || createSaleMutation.isPending) return;
    if (await saleForm.trigger()) setReviewOpen(true);
  };
  const goTo = (id: string) => {
    const element = document.getElementById(id);
    element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    element?.focus({ preventScroll: true });
  };

  return (
    <div className="pb-24 lg:pb-0">
      <PageHeader
        title="POS - ขายสินค้า"
        subtitle="เลือกสินค้า · เลือกลูกค้า · รับเงิน"
        className="py-3 mb-4"
      />
      <CashCloseReminderBanner />

      <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="ประเภทการขาย">
        {posSaleTypes.map(([type, config]) => (
          <button data-ui-control="button"
            key={type}
            type="button"
            aria-pressed={saleType === type}
            onClick={() => {
              if (type === saleType) return;
              setSaleType(type);
              saleForm.setValue('saleType', type as 'CASH' | 'EXTERNAL_FINANCE');
              if (selectedProduct) applyDefaultPrice(selectedProduct, type);
            }}
            className={`min-h-11 rounded-lg border px-4 text-sm font-semibold leading-snug focus-visible:outline-2 focus-visible:outline-ring ${saleType === type ? 'border-primary bg-primary/10 text-primary' : 'border-input bg-card text-muted-foreground hover:bg-muted'}`}
          >
            {config.label}
          </button>
        ))}
        <span className="text-xs text-muted-foreground leading-snug">
          {saleType === 'CASH' ? 'รับเงินสด / โอน / QR หรือจ่ายผสม' : 'GFIN และบริษัทไฟแนนซ์ภายนอก'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)] xl:grid-cols-[minmax(0,1fr)_380px] gap-4 lg:gap-6">
        <div className="min-w-0 flex flex-col gap-4">
          {/* Product Search + Quick Picks */}
          <section id="pos-product" tabIndex={-1} className="scroll-mt-20 outline-hidden">
            <ProductSearch
              productSearch={productSearch}
              setProductSearch={setProductSearch}
              selectedProduct={selectedProduct}
              onSelectProduct={handleSelectProduct}
              onClearProduct={() => {
                setSelectedProduct(null);
                setBundleProducts([]);
                setBundleSearch('');
              }}
              bundleProductIds={excludeIds}
            />
          </section>

          {/* Bundle / Freebie Products */}
          <BundleSearch
            quickPicks
            device={selectedProduct ?? undefined}
            branchId={selectedProduct?.branchId}
            disabled={!selectedProduct || createSaleMutation.isPending}
            hint="ราคา 0 บาท · ตัดสต๊อกเมื่อบันทึกการขาย"
            bundleSearch={bundleSearch}
            setBundleSearch={setBundleSearch}
            bundleProducts={bundleProducts}
            excludeIds={excludeIds}
            onAddBundle={handleAddBundle}
            onRemoveBundle={handleRemoveBundle}
          />

          {/* Customer Selection */}
          <section id="pos-customer" tabIndex={-1} className="scroll-mt-20 outline-hidden">
            <CustomerSearch
              customerSearch={customerSearch}
              setCustomerSearch={setCustomerSearch}
              selectedCustomer={selectedCustomer}
              onSelectCustomer={setSelectedCustomer}
              onClearCustomer={() => setSelectedCustomer(null)}
            />
          </section>

          {/* Sale Details */}
          {saleType === 'CASH' && (
            <TradeInCreditPicker
              customerId={selectedCustomer?.id}
              branchId={selectedProduct?.branchId}
              productId={selectedProduct?.id}
              value={tradeInCreditId}
              disabled={createSaleMutation.isPending}
              onChange={(id) => {
                setTradeInCreditId(id);
                setTradeInCredit(null);
                saleForm.setValue('amountReceived', undefined);
              }}
              onResolved={setTradeInCredit}
            />
          )}
          <SaleDetailsForm
            saleForm={saleForm}
            saleType={saleType}
            selectedProduct={selectedProduct}
            selectedPriceId={selectedPriceId}
            onPriceSelect={handlePriceSelect}
            netAmount={netAmount}
            cashDue={cashDue}
            transferAmount={transferAmount}
            isGfin={isGfin}
            gfinCalculation={gfinCalculation}
            gfinDownOptions={gfinQuery.data?.downOptions ?? []}
            onGfinDownChange={setGfinDownPct}
            gfinError={gfinError}
            onGfinRetry={() => { setGfinDownPct(undefined); void gfinQuery.refetch(); }}
            sellingPrice={sellingPrice}
            discount={discount}
            tenderDue={tenderDue}
            tenderRows={tenders.rows}
            onTenderChange={tenders.setRows}
          />
        </div>

        {/* Summary stays visible while the desktop form scrolls. */}
        <div
          id="pos-summary"
          tabIndex={-1}
          className="min-w-0 self-start lg:sticky lg:top-20 scroll-mt-20 outline-hidden"
        >
          <SaleSummary
            tradeInCredit={tradeInCredit}
            cashDue={cashDue}
            saleType={saleType}
            selectedProduct={selectedProduct}
            selectedCustomer={selectedCustomer}
            bundleProducts={bundleProducts}
            sellingPrice={sellingPrice}
            discount={new Decimal(discount || 0).plus(tradeInCredit?.bonusAmount ?? 0).toString()}
            netAmount={netAmount}
            amountReceived={amountReceived}
            changeAmount={changeAmount}
            transferAmount={transferAmount}
            downPayment={downPayment}
            financeCompany={financeCompany}
            contractNumber={contractNumber}
            isSubmitting={createSaleMutation.isPending}
            canSubmit={canSubmit}
            onSubmit={() => void reviewSale()}
            onReset={resetForm}
          />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-sm font-medium leading-snug">ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา</p>
          <p className="mt-1 text-xs text-muted-foreground leading-snug">
            ระบบตัดสต๊อกและออกใบขายให้เองเมื่อเปิดใช้สัญญา ไม่ต้องบันทึกที่หน้านี้ซ้ำ
          </p>
        </div>
        <button data-ui-control="button"
          type="button"
          onClick={() => setHandoffOpen(true)}
          className="min-h-11 inline-flex items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm font-medium leading-snug hover:bg-accent"
        >
          ไปสร้างสัญญาผ่อนชำระ <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
      {createPortal(
        <div
          className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-3 border-t border-border bg-background px-5 py-3 shadow-lg lg:hidden"
          aria-label="ยอดขายและขั้นตอนถัดไป"
        >
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground leading-snug">ยอดสุทธิ</p>
            <p className="font-bold text-primary tabular-nums">{netAmount.toLocaleString()} ฿</p>
          </div>
          <button data-ui-control="button"
            type="button"
            onClick={() =>
              goTo(
                !selectedProduct
                  ? 'pos-product'
                  : !selectedCustomer
                    ? 'pos-customer'
                    : 'pos-summary',
              )
            }
            className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground leading-snug"
          >
            {!selectedProduct ? 'เลือกสินค้า' : !selectedCustomer ? 'เลือกลูกค้า' : 'ตรวจรายการ'}
          </button>
        </div>,
        document.body,
      )}
      <ConfirmDialog
        open={reviewOpen}
        onOpenChange={(open) => {
          if (!createSaleMutation.isPending) setReviewOpen(open);
        }}
        title="ตรวจรายการก่อนบันทึก"
        contentClassName="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        description="ตรวจเครื่อง ของแถม และเงินที่รับให้ตรงกับการขายครั้งนี้"
        loading={createSaleMutation.isPending}
        confirmDisabled={!canSubmit}
        closeOnConfirm={false}
        confirmLabel="ยืนยันบันทึกการขาย"
        cancelLabel="กลับมาแก้ไข"
        onConfirm={() => createSaleMutation.mutate()}
      >
        <div className="space-y-3 text-sm leading-snug break-words">
          <p className="font-semibold">
            {selectedProduct?.name}
            <span className="block font-mono text-xs text-muted-foreground">
              IMEI: {selectedProduct?.imeiSerial ?? '—'}
            </span>
          </p>
          <p>ลูกค้า: {selectedCustomer?.name}</p>
          <p>
            ของแถม: {bundleProducts.length ? bundleProducts.map((p) => p.name).join(', ') : 'ไม่มี'}{' '}
            · 0 บาท
          </p>
          <p>
            ยอดสุทธิ: <strong>{netAmount.toLocaleString()} บาท</strong>
          </p>
          <p>
            {saleType === 'CASH' ? 'ยอดที่รับ' : 'เงินดาวน์ที่รับ'}: {tenderDue.toLocaleString()}{' '}
            บาท ·{' '}
            {tenders.payload.length
              ? tenderMethodsLabel(tenders.payload.map((t) => t.method))
              : 'ไม่ต้องรับเงินเพิ่ม'}
          </p>
          {saleType === 'EXTERNAL_FINANCE' && (
            <p>
              {financeCompany} · ยอดค้างรับจากไฟแนนซ์ {transferAmount?.toLocaleString() ?? '—'} บาท
            </p>
          )}
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={handoffOpen}
        onOpenChange={setHandoffOpen}
        title="ไปสร้างสัญญาผ่อนชำระ"
        description="ใช้ลูกค้า เครื่อง และของแถมที่เลือก แล้วคำนวณเงื่อนไขผ่อนในหน้าสัญญาอีกครั้ง"
        confirmLabel="ไปสร้างสัญญาด้วยข้อมูลนี้"
        cancelLabel="กลับมาแก้ไข"
        onConfirm={() => {
          const params = new URLSearchParams();
          if (selectedCustomer) params.set('customerId', selectedCustomer.id);
          if (selectedProduct) params.set('productId', selectedProduct.id);
          // ของแถมไปด้วย — หน้าสัญญาจองให้ตอนสร้าง (ราคา/ส่วนลด/ดาวน์ ยังต้องระบุใหม่ที่นั่น)
          if (bundleProducts.length)
            params.set('bundleProductIds', bundleProducts.map((p) => p.id).join(','));
          navigate(contractReturnUrl(`/contracts/create?${params}`)!);
        }}
      >
        <div className="text-sm space-y-3">
          <p>
            ลูกค้า: {selectedCustomer?.name ?? 'ยังไม่ได้เลือก'}
            <br />
            เครื่อง: {selectedProduct?.name ?? 'ยังไม่ได้เลือก'}
          </p>
          <p>
            ราคาใน POS {Number(sellingPrice).toLocaleString()} บาท · ส่วนลด{' '}
            {Number(discount).toLocaleString()} บาท
          </p>
          {bundleProducts.length > 0 && (
            <p>ของแถม {bundleProducts.length} รายการจะถูกพาไปหน้าสัญญาด้วย</p>
          )}
          <p className="text-muted-foreground">
            ราคา ส่วนลด เครดิตเทิร์น วิธีรับเงิน และดาวน์ใน POS จะไม่ถูกย้าย
            กรุณาตรวจและระบุเงื่อนไขใหม่ในหน้าสัญญา การส่งต่อนี้ยังไม่บันทึกรับเงิน
          </p>
        </div>
      </ConfirmDialog>
      <SaleDoneDialog
        sale={doneSale}
        onClose={() => {
          setDoneSale(null);
          resetForm();
        }}
      />
    </div>
  );
}
