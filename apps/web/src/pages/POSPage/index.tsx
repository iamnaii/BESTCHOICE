import { invalidateSalesQueries } from '@/lib/invalidate-sales-queries';
import { contractReturnUrl } from '@/lib/contract-return';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useState, useMemo, useEffect, useRef } from 'react';
import Decimal from 'decimal.js';
import {
  isAccessoryCompatible,
  isGfinCompany,
  partsHistoryText,
  type GfinDownAmountRange,
  type GfinSaleCalculation,
  type AvailableTradeInCredit,
} from '@installment/shared';
import TradeInCreditPicker from '@/components/trade-in/TradeInCreditPicker';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useDebounce } from '@/hooks/useDebounce';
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
import { externalFinanceApi, externalFinanceKeys } from '@/lib/api/external-finance';
import type { Product, Customer } from './types';
import SaleDoneDialog, { type DoneSale } from './components/SaleDoneDialog';
import { CASH_LABEL, FINANCE_LABEL } from '@/utils/getDisplayPrices';
import { resolvePosPrice, type PosPrice, type PosSaleType } from './posPrice';
import { resolveSaveBlocker } from './saveBlocker';
import { formatDeviceCode, formatDeviceTitle } from './deviceLine';
import { deviceDisclosureHeadline } from '@/components/product/DeviceDisclosureSummary';

import ProductSearch from './components/ProductSearch';
import BundleSearch from '@/components/bundle/BundleSearch';
import { useTenders } from '@/components/tender/TenderInput';
import CustomerSearch from './components/CustomerSearch';
import SaleDetailsForm from './components/SaleDetailsForm';
import MoneySummary from './components/MoneySummary';

// Only show CASH and EXTERNAL_FINANCE in POS (INSTALLMENT requires formal contract via /contracts/create)
const posSaleTypes = Object.entries(saleTypeConfig).filter(([type]) => type !== 'INSTALLMENT') as [
  PosSaleType,
  (typeof saleTypeConfig)[SaleType],
][];

/** Price row label of a sale type before a device is chosen (same labels `resolvePosPrice` returns). */
const NO_DEVICE_PRICE_LABEL: Record<PosSaleType, string> = {
  CASH: CASH_LABEL,
  EXTERNAL_FINANCE: FINANCE_LABEL,
};

export default function POSPage() {
  useDocumentTitle('ขายสินค้า');
  useAuth(); // ensure user is authenticated
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Sale type (kept as separate state — drives conditional UI sections)
  const [saleType, setSaleType] = useState<PosSaleType>('CASH');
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

  // ราคามาจากประเภทการขายเท่านั้น — ไม่มีการเลือก และไม่ถอยไปใช้ราคาของประเภทอื่น (spec 4.2)
  const price: PosPrice = useMemo(
    () =>
      selectedProduct
        ? resolvePosPrice(selectedProduct, saleType)
        : { amount: null, label: NO_DEVICE_PRICE_LABEL[saleType] },
    [selectedProduct, saleType],
  );
  // The form's sellingPrice mirrors `price` for the schema and the POST (no price = 0: the save
  // blocker keeps the button off, so nothing is posted).
  useEffect(() => {
    saleForm.setValue('sellingPrice', price.amount ?? 0, { shouldValidate: price.amount !== null });
  }, [selectedProduct?.id, saleType, price.amount]);

  // Read the price from `price`, not the form: the form catches up one render later, and in that
  // render a type switch would otherwise quote GFIN with the other type's price.
  const sellingPrice = String(price.amount ?? 0);
  const discount = String(saleForm.watch('discount') || 0);
  const downPayment = String(saleForm.watch('downPayment') || 0);
  const financeCompany = saleForm.watch('financeCompany') ?? '';
  const isGfin = saleType === 'EXTERNAL_FINANCE' && isGfinCompany(financeCompany);

  // GFIN down: a % from the list, or the baht the customer places (owner 4/12/2569, แบบ ก).
  // gfinDownTyped null = the % decides; a string = the salesperson typed baht ('' once emptied).
  const [gfinDownPct, setGfinDownPct] = useState<number | undefined>();
  const [gfinDownTyped, setGfinDownTyped] = useState<string | null>(null);
  // % list and baht range of the last good quote — kept while typing and after a refused amount,
  // so the salesperson can still pick a % to get out of it.
  const [gfinDownMeta, setGfinDownMeta] = useState<{
    options: number[];
    range?: GfinDownAmountRange;
  }>();
  // Another device, or moving in/out of GFIN → back to GFIN's default down %.
  useEffect(() => {
    setGfinDownPct(undefined);
    setGfinDownTyped(null);
    setGfinDownMeta(undefined);
  }, [isGfin, selectedProduct?.id]);
  // Quote the typed baht once the salesperson pauses, not on every key.
  const gfinDownDebounced = useDebounce(gfinDownTyped, 400);
  const gfinDownEmpty = isGfin && gfinDownTyped === '';
  // Baht typed but not quoted yet (still typing, or emptied) — whatever was quoted before is not it.
  const gfinDownPending =
    gfinDownTyped !== null && (gfinDownTyped === '' || gfinDownTyped !== gfinDownDebounced);
  // Company switched away from GFIN: GFIN's computed down must not become the other company's
  // "เงินดาวน์" — start from 0 and let the salesperson type it.
  const wasGfinRef = useRef(isGfin);
  useEffect(() => {
    if (wasGfinRef.current && !isGfin && saleType === 'EXTERNAL_FINANCE') {
      saleForm.setValue('downPayment', 0, { shouldValidate: true });
    }
    wasGfinRef.current = isGfin;
  }, [isGfin]);

  // กด "ไฟแนนซ์นอก" → เลือกบริษัท GFIN ที่เปิดใช้ให้เอง (เปลี่ยนได้) · ไม่มี GFIN = ปล่อยว่าง (spec 4.6)
  const financeCompaniesQuery = useQuery({
    queryKey: externalFinanceKeys.companies,
    queryFn: externalFinanceApi.listCompanies,
    staleTime: 5 * 60 * 1000,
  });
  const activeGfinCompany = financeCompaniesQuery.data?.find(
    (c) => c.isActive && isGfinCompany(c.name),
  )?.name;
  // The button was pressed before the company list arrived — finish the preselect when it does.
  const gfinPreselectPendingRef = useRef(false);
  const preselectGfin = () => {
    if (!financeCompaniesQuery.data) {
      gfinPreselectPendingRef.current = true;
      return;
    }
    if (activeGfinCompany) {
      saleForm.setValue('financeCompany', activeGfinCompany, { shouldValidate: true });
    }
  };
  useEffect(() => {
    if (!gfinPreselectPendingRef.current || !financeCompaniesQuery.data) return;
    gfinPreselectPendingRef.current = false;
    if (
      saleType === 'EXTERNAL_FINANCE' &&
      !saleForm.getValues('financeCompany') &&
      activeGfinCompany
    ) {
      saleForm.setValue('financeCompany', activeGfinCompany, { shouldValidate: true });
    }
  }, [financeCompaniesQuery.data]);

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
  // GFIN can be quoted only with a device, a price for the sale type and a positive net — the summary
  // hides the GFIN part otherwise.
  const gfinQuotable = !!selectedProduct && price.amount !== null && netAmount > 0;
  const gfinQuery = useQuery({
    queryKey: [
      'sales',
      'gfin-quote',
      selectedProduct?.id,
      selectedProduct?.branchId,
      netAmount,
      gfinDownTyped === null ? { pct: gfinDownPct } : { amount: gfinDownDebounced },
    ],
    queryFn: () =>
      api
        .post<{
          calculation: GfinSaleCalculation;
          downOptions: number[];
          downAmountRange?: GfinDownAmountRange;
        }>('/sales/gfin-quote', {
          productId: selectedProduct!.id,
          branchId: selectedProduct!.branchId,
          netAmount,
          ...(gfinDownTyped === null
            ? { downPct: gfinDownPct }
            : { downAmount: Number(gfinDownDebounced) }),
        })
        .then((r) => r.data),
    enabled:
      isGfin &&
      gfinQuotable &&
      (gfinDownTyped === null || (gfinDownDebounced !== null && gfinDownDebounced !== '')),
    retry: false,
  });
  useEffect(() => {
    if (gfinQuery.data)
      setGfinDownMeta({
        options: gfinQuery.data.downOptions,
        range: gfinQuery.data.downAmountRange,
      });
  }, [gfinQuery.data]);
  const gfinCalculation =
    isGfin && !gfinDownPending && !gfinQuery.isFetching && !gfinQuery.isError
      ? gfinQuery.data?.calculation
      : undefined;
  const gfinError =
    isGfin && !gfinDownPending && gfinQuery.isError ? getErrorMessage(gfinQuery.error) : undefined;
  // 400 = the quote refused these inputs (fix the baht / pick a %). Network or 5xx is not the
  // salesperson's amount — it gets a retry and leaves the baht field valid.
  const gfinRefused =
    (gfinQuery.error as { response?: { status?: number } } | null)?.response?.status === 400;
  useEffect(() => {
    if (gfinCalculation)
      saleForm.setValue('downPayment', Number(gfinCalculation.downAmountActual), {
        shouldValidate: true,
      });
  }, [gfinCalculation?.downAmountActual]);
  const creditReady = !tradeInCreditId || (tradeInCredit?.id === tradeInCreditId && cashDue >= 0);

  // ช่องรับเงิน: ขายสด = ยอดชำระเพิ่มหลังหักเครื่องเทิร์น · ไฟแนนซ์นอก = เงินดาวน์ (จ่ายผสมได้ โอน/QR บังคับเลขอ้างอิง)
  const tenderDue = saleType === 'CASH' ? Math.max(0, cashDue) : parseFloat(downPayment) || 0;
  const tenders = useTenders(tenderDue);
  tendersResetRef.current = tenders.reset;

  const transferAmount = useMemo(() => {
    // No price for this sale type = nothing to transfer (net − down would only show a negative).
    if (price.amount === null) return null;
    if (isGfin) return gfinCalculation ? Number(gfinCalculation.netTransferToShop) : null;
    const down = parseFloat(downPayment) || 0;
    return new Decimal(netAmount).minus(down).toNumber();
  }, [price.amount, isGfin, gfinCalculation, netAmount, downPayment]);

  // ชื่อสาขาต่อท้ายบรรทัดรหัสเฉพาะเมื่อมีสาขาที่เปิดใช้มากกว่า 1 (spec 4.9) · โหลดไม่สำเร็จ = ไม่แสดง
  const branchesQuery = useQuery<{ id: string; isActive?: boolean }[]>({
    queryKey: ['branches'],
    queryFn: () => api.get('/branches').then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });
  const showBranch =
    !branchesQuery.isError &&
    Array.isArray(branchesQuery.data) &&
    branchesQuery.data.filter((b) => b.isActive).length > 1;

  // Exclude IDs for bundle search (already-selected products)
  const excludeIds = useMemo(() => {
    const ids = bundleProducts.map((p) => p.id);
    if (selectedProduct) ids.push(selectedProduct.id);
    return ids;
  }, [bundleProducts, selectedProduct]);

  // The price follows the device + sale type (effect above), so selecting only swaps the device.
  const handleSelectProduct = (product: Product) => {
    setBundleProducts((prev) =>
      prev.filter(
        (gift) => gift.branchId === product.branchId && isAccessoryCompatible(gift, product),
      ),
    );
    setBundleSearch('');
    setSelectedProduct(product);
    setProductSearch('');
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
          if (!gfinCalculation || !new Decimal(gfinCalculation.downAmountActual).eq(down))
            throw new Error('กรุณารอคำนวณยอด GFIN และตรวจเงินดาวน์ก่อนบันทึก');
          // Baht typed → the server quotes that baht again; otherwise the % on screen.
          if (gfinDownTyped === null) payload.gfinDownPct = gfinCalculation.downPct;
          else payload.gfinDownAmount = Number(gfinCalculation.downAmountActual);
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
      // A freebie may have been sold elsewhere — refresh both freebie lists so the oldest-first pick
      // does not hand back the same unit.
      void queryClient.invalidateQueries({ queryKey: ['bundle-quick-picks'] });
      void queryClient.invalidateQueries({ queryKey: ['bundle-products'] });
      toast.error(getErrorMessage(err));
    },
  });

  const resetForm = () => {
    setSaleType('CASH');
    setSelectedProduct(null);
    setSelectedCustomer(null);
    setBundleProducts([]);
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

  // GFIN is ready only when the shown quote is current and its down is the one in the form.
  const gfinReady =
    !!gfinCalculation &&
    !gfinError &&
    new Decimal(gfinCalculation.downAmountActual).eq(Number(downPayment));
  const blocker = resolveSaveBlocker({
    hasProduct: !!selectedProduct,
    hasCustomer: !!selectedCustomer,
    saleType,
    priceAmount: price.amount,
    discount: parseFloat(discount) || 0,
    netAmount,
    creditReady,
    financeCompany,
    isGfin,
    gfinReady,
    gfinError,
    gfinDownEmpty,
    tenderReady: tenders.status.ready,
    tenderLabel: tenders.status.label,
  });
  const canSubmit = blocker === null;
  const reviewSale = async () => {
    if (!canSubmit || createSaleMutation.isPending) return;
    if (await saleForm.trigger()) setReviewOpen(true);
  };
  const reviewCode = selectedProduct
    ? formatDeviceCode(selectedProduct, showBranch ? selectedProduct.branch?.name : undefined)
    : null;
  const goTo = (id: string) => {
    const element = document.getElementById(id);
    element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    element?.focus({ preventScroll: true });
  };

  return (
    <div className="pb-24 lg:pb-0">
      <PageHeader
        title="ขายสินค้า"
        subtitle="เลือกสินค้า · เลือกลูกค้า · รับเงิน"
        className="py-3 mb-4"
      />
      <CashCloseReminderBanner />

      <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="ประเภทการขาย">
        {posSaleTypes.map(([type, config]) => (
          <button
            data-ui-control="button"
            key={type}
            type="button"
            aria-pressed={saleType === type}
            onClick={() => {
              if (type === saleType) return;
              setSaleType(type);
              saleForm.setValue('saleType', type);
              if (type === 'EXTERNAL_FINANCE') preselectGfin();
            }}
            className={`min-h-11 rounded-lg border px-4 text-sm font-semibold leading-snug focus-visible:outline-2 focus-visible:outline-ring ${saleType === type ? 'border-primary bg-primary/10 text-primary' : 'border-input bg-card text-muted-foreground hover:bg-muted'}`}
          >
            {config.label}
          </button>
        ))}
        <span className="text-xs text-muted-foreground leading-snug">
          {saleType === 'CASH' ? 'รับเงินสด / โอน / QR หรือจ่ายผสม' : 'GFIN และบริษัทไฟแนนซ์ภายนอก'}
        </span>
        {/* ผ่อนในเครือไม่บันทึกที่นี่ — ทางไปหน้าสัญญาอยู่แถวเดียวกับประเภทการขาย (spec 4.1) */}
        <button
          data-ui-control="button"
          type="button"
          onClick={() => setHandoffOpen(true)}
          className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium leading-snug text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          ผ่อนกับ BESTCHOICE ทำที่หน้าสัญญา <ArrowRight className="size-4" aria-hidden />
        </button>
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
              showBranch={showBranch}
            />
          </section>

          {/* Bundle / Freebie Products */}
          <BundleSearch
            title="2. ของแถม (ไม่บังคับ)"
            compactSelected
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
            >
              {/* เครดิตเทิร์นเป็นของลูกค้า — อยู่ใต้ลูกค้าที่เลือก เฉพาะขายเงินสด (spec 4.5) */}
              {saleType === 'CASH' && (
                <TradeInCreditPicker
                  bare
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
            </CustomerSearch>
          </section>

          {/* Sale Details */}
          <SaleDetailsForm
            saleForm={saleForm}
            saleType={saleType}
            priceAmount={price.amount}
            isGfin={isGfin}
            gfinDown={{
              typed: gfinDownTyped,
              pct: gfinDownPct,
              calculation: gfinCalculation,
              options: gfinDownMeta?.options ?? [],
              range: gfinDownMeta?.range,
              error: gfinDownTyped !== null && gfinRefused ? gfinError : undefined,
              onPctChange: (pct) => {
                setGfinDownTyped(null);
                setGfinDownPct(pct);
              },
              onAmountChange: setGfinDownTyped,
            }}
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
          <MoneySummary
            saleType={saleType}
            price={price}
            discount={parseFloat(discount) || 0}
            netAmount={netAmount}
            tradeInCredit={tradeInCredit}
            cashDue={cashDue}
            finance={
              saleType === 'EXTERNAL_FINANCE'
                ? {
                    isGfin,
                    // An emptied baht down cannot be quoted — the blocker says so, no "calculating".
                    gfinQuotable: gfinQuotable && !gfinDownEmpty,
                    downPayment: parseFloat(downPayment) || 0,
                    transferAmount,
                    gfinCalculation,
                    gfinError,
                    // A refused baht is fixed in the baht field, not by trying again — a failed
                    // request (network/5xx) retries with the same baht.
                    onGfinRetry:
                      gfinDownTyped === null
                        ? () => {
                            setGfinDownPct(undefined);
                            void gfinQuery.refetch();
                          }
                        : gfinRefused
                          ? undefined
                          : () => void gfinQuery.refetch(),
                  }
                : undefined
            }
            blocker={blocker}
            isSubmitting={createSaleMutation.isPending}
            onSubmit={() => void reviewSale()}
            onReset={resetForm}
          />
        </div>
      </div>
      {createPortal(
        <div
          className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-3 border-t border-border bg-background px-5 py-3 shadow-lg lg:hidden"
          aria-label="ยอดขายและขั้นตอนถัดไป"
        >
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground leading-snug">ยอดสุทธิ</p>
            <p className="font-bold text-primary tabular-nums">
              {price.amount === null ? '—' : `${netAmount.toLocaleString()} ฿`}
            </p>
          </div>
          <button
            data-ui-control="button"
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
          {selectedProduct && (
            <div>
              <p className="font-semibold">{formatDeviceTitle(selectedProduct)}</p>
              {reviewCode && (
                <p className="text-xs text-muted-foreground tabular-nums">{reviewCode}</p>
              )}
              <p className="text-xs text-muted-foreground">
                {deviceDisclosureHeadline(selectedProduct)}
              </p>
              {selectedProduct.partsHistory && (
                <p className="text-xs text-foreground">
                  {partsHistoryText(selectedProduct.partsHistory, selectedProduct.partsHistoryNote)}
                </p>
              )}
            </div>
          )}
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
