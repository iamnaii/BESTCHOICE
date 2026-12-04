import { useMemo, useState, type FocusEvent } from 'react';
import { colorDisplayName } from '@installment/shared';
import { Button } from '@/components/ui/button';
import { formControlClass } from '@/components/ui/form-styles';
import {
  deviceDisclosureHeadline,
  deviceOriginLabel,
  WarrantyTermsDetails,
} from '@/components/product/DeviceDisclosureSummary';
import { DeviceOriginFilter } from '@/components/product/DeviceOriginFilter';
import { useIsMobile } from '@/hooks/useIsMobile';
import { AlertCircle, ArrowRight, RefreshCw, Search, SearchX } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { getPositiveDisplayPrices } from '@/utils/getDisplayPrices';
import { clearStickyBottom } from '@/utils/sticky-bottom';
import type { Product } from '../types';
import {
  compareContractProducts,
  conditionLabel,
  contractPrice,
  formatBaht,
  imeiTail,
  matchesCondition,
  matchesProductQuery,
  productGroupKey,
  type ConditionFilter,
} from '../product-select';

export interface ProductSelectStepProps {
  deviceOrigin: string;
  setDeviceOrigin: (value: string) => void;
  products: Product[];
  productSearch: string;
  setProductSearch: (v: string) => void;
  selectedProduct: Product | null;
  setSelectedProduct: (p: Product) => void;
  onNext: () => void;
  /** โหลดรายการเครื่องครั้งแรก — โครงตารางแทนรายการ */
  loading?: boolean;
  /** โหลดไม่สำเร็จ — กล่องแจ้ง + ปุ่มลองใหม่ */
  error?: boolean;
  onRetry?: () => void;
}

/**
 * คอลัมน์ตาราง (จอกว้าง) — ต้องตรงกันทั้งหัวตารางและทุกแถว
 * จอ 1280 มีเมนูซ้าย 292px ⇒ ตารางกว้างจริงราว 900px — สีกับสภาพจึงเป็นสองบรรทัดที่ตั้งใจ
 * (สีอังกฤษ/ชื่อไทย · สภาพ/ไทย-นอก+ประกันร้าน) แทนการปล่อยข้อความตัดกลางคำ
 */
const TABLE_GRID =
  'grid grid-cols-[44px_minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1.7fr)_minmax(0,0.7fr)_minmax(0,0.85fr)_minmax(0,0.8fr)] gap-3';

const TABLE_HEADERS: { label: string; align?: 'right' }[] = [
  { label: '' },
  { label: 'รุ่น' },
  { label: 'สี' },
  { label: 'สภาพ · ไทย/นอก · ประกันร้าน' },
  { label: 'IMEI' },
  { label: 'ราคาผ่อน', align: 'right' },
  { label: 'เงินสด', align: 'right' },
];

const CONDITION_CHIPS: { value: ConditionFilter; label: string }[] = [
  { value: 'ALL', label: 'ทั้งหมด' },
  { value: 'USED', label: 'มือ 2' },
  { value: 'NEW', label: 'มือ 1' },
  { value: 'TABLET', label: 'แท็บเล็ต' },
];

/** "iPhone 15 Pro 128GB" · ของที่กู้จากร่างรุ่นเก่าไม่มีความจุ → ใช้ชื่อสินค้า */
function productTitle(product: Product): string {
  return [product.model, product.storage].filter(Boolean).join(' ') || product.name;
}

function colorText(product: Product): string {
  return product.color ? colorDisplayName(product.color) || product.color : '—';
}

/** "Desert Titanium (สีไทเทเนียมทะเลทราย)" → สองบรรทัด · ไม่มีชื่อไทย = บรรทัดเดียว */
function colorLines(product: Product): { primary: string; thai: string | null } {
  const text = colorText(product);
  const match = /^(.+?) (\(.+\))$/.exec(text);
  return match ? { primary: match[1], thai: match[2] } : { primary: text, thai: null };
}

function batteryText(product: Product): string | null {
  return product.category === 'PHONE_USED' && product.batteryHealth != null
    ? `แบต ${product.batteryHealth}%`
    : null;
}

function conditionText(product: Product): string {
  return [conditionLabel(product.category), batteryText(product)].filter(Boolean).join(' · ');
}

function radioLabel(product: Product): string {
  const { amount, isInstallment } = contractPrice(product);
  const tail = imeiTail(product.imeiSerial);
  return [
    productTitle(product),
    product.color ? colorText(product) : null,
    conditionText(product),
    tail ? `IMEI ลงท้าย ${tail}` : null,
    amount != null
      ? `${isInstallment ? 'ราคาผ่อน' : 'ราคาเงินสด'} ${formatBaht(amount)} บาท`
      : null,
  ]
    .filter(Boolean)
    .join(' ');
}

function keepFocusedRowVisible(event: FocusEvent<HTMLInputElement>) {
  clearStickyBottom(event.currentTarget.closest('label') ?? event.currentTarget);
}

interface Row {
  product: Product;
  groupStart: boolean;
  groupSize: number;
}

/**
 * ขั้นที่ 1 ของสร้างสัญญาผ่อน — แบบ ก ตารางเดียว (เจ้าของเลือก 4/12/2569)
 * เรียงรุ่นใหม่ไปเก่า → ความจุน้อยไปมาก → มือ 1 ก่อนมือ 2 → แบตมากไปน้อย · ค้นในเครื่องที่โหลดมาแล้ว (สีไทย/IMEI 4 ตัวท้ายได้)
 * อุปกรณ์เสริมไม่อยู่ในขั้นนี้ — เลือกเป็นของแถมในขั้นที่ 3 · ปุ่มไปต่ออยู่ในแถบล่างที่ติดจอ
 */
export function ProductSelectStep({
  deviceOrigin,
  setDeviceOrigin,
  products,
  productSearch,
  setProductSearch,
  selectedProduct,
  setSelectedProduct,
  onNext,
  loading = false,
  error = false,
  onRetry,
}: ProductSelectStepProps) {
  const isMobile = useIsMobile();
  const [condition, setCondition] = useState<ConditionFilter>('ALL');

  // ร่างที่กู้คืน: เครื่องที่เลือกไว้อาจไม่อยู่ในรายการ (ขายไป/ย้ายสาขา) — ยังต้องเห็นและเลือกต่อได้
  const visibleProducts = useMemo(
    () =>
      selectedProduct && !products.some((product) => product.id === selectedProduct.id)
        ? [selectedProduct, ...products]
        : products,
    [products, selectedProduct],
  );

  const searched = useMemo(
    () => visibleProducts.filter((product) => matchesProductQuery(product, productSearch)),
    [visibleProducts, productSearch],
  );

  const counts = useMemo(() => {
    const result: Record<ConditionFilter, number> = {
      ALL: searched.length,
      USED: 0,
      NEW: 0,
      TABLET: 0,
    };
    searched.forEach((product) => {
      (['USED', 'NEW', 'TABLET'] as const).forEach((filter) => {
        if (matchesCondition(product, filter)) result[filter] += 1;
      });
    });
    return result;
  }, [searched]);

  const rows = useMemo<Row[]>(() => {
    const sorted = searched
      .filter((product) => matchesCondition(product, condition))
      .sort(compareContractProducts);
    const sizes = new Map<string, number>();
    sorted.forEach((product) => {
      const key = productGroupKey(product);
      sizes.set(key, (sizes.get(key) ?? 0) + 1);
    });
    return sorted.map((product, index) => {
      const key = productGroupKey(product);
      return {
        product,
        groupStart: index === 0 || productGroupKey(sorted[index - 1]) !== key,
        groupSize: sizes.get(key) ?? 1,
      };
    });
  }, [searched, condition]);

  const query = productSearch.trim();
  const hasFilters = query !== '' || condition !== 'ALL' || deviceOrigin !== '';
  const chips = CONDITION_CHIPS.filter(
    (chip) => chip.value !== 'TABLET' || counts.TABLET > 0 || condition === 'TABLET',
  );

  const clearFilters = () => {
    setProductSearch('');
    setCondition('ALL');
    setDeviceOrigin('');
  };

  const select = (product: Product) => setSelectedProduct(product);
  const selectAndNext = (product: Product) => {
    setSelectedProduct(product);
    onNext();
  };

  const toolbar = (
    <div className="space-y-3">
      <div className={cn('flex gap-3', isMobile ? 'flex-col' : 'items-center')}>
        <label htmlFor="contract-product-search" className="sr-only">
          ค้นหาเครื่อง
        </label>
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="contract-product-search"
            type="search"
            autoComplete="off"
            placeholder="ค้นหารุ่น สี หรือ IMEI เช่น 15 pro max, ชมพู, 0417"
            value={productSearch}
            onChange={(event) => setProductSearch(event.target.value)}
            className={cn(formControlClass, 'h-11 pl-9 text-base lg:text-sm')}
          />
        </div>
        {!isMobile && (
          <DeviceOriginFilter
            id="contract-product-origin"
            value={deviceOrigin}
            onChange={setDeviceOrigin}
            wrapperClassName="mb-0 w-auto shrink-0"
            className="h-11"
          />
        )}
      </div>
      <div
        className={cn(
          'flex gap-3',
          isMobile ? 'flex-col' : 'flex-wrap items-center justify-between',
        )}
      >
        {/* มือถือ: ชิปแถวเดียว (เลื่อนข้างได้ถ้าจอแคบมาก) — ไม่ให้ตัดลงสองบรรทัดดันรายการลงไป */}
        <div
          className={cn(
            'relative flex items-center',
            isMobile ? '-mx-4 gap-1.5 overflow-x-auto px-4 pb-0.5' : 'flex-wrap gap-2',
          )}
          role="group"
          aria-label="สภาพเครื่อง"
        >
          {chips.map((chip) => {
            const active = condition === chip.value;
            return (
              <button
                key={chip.value}
                type="button"
                data-ui-control="button"
                aria-pressed={active}
                onClick={() => setCondition(chip.value)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border text-sm font-medium leading-snug transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30',
                  isMobile ? 'min-h-11 px-3' : 'min-h-9 px-3.5',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-foreground hover:bg-accent',
                )}
              >
                {chip.label}
                <span
                  className={cn('tabular-nums', active ? 'opacity-90' : 'text-muted-foreground')}
                >
                  {counts[chip.value]}
                </span>
              </button>
            );
          })}
        </div>
        {isMobile ? (
          <DeviceOriginFilter
            id="contract-product-origin"
            value={deviceOrigin}
            onChange={setDeviceOrigin}
            wrapperClassName="mb-0 w-full"
            className="h-11"
          />
        ) : (
          <p className="text-xs leading-snug text-muted-foreground">
            อุปกรณ์เสริมเลือกเป็นของแถมได้ในขั้นตอนที่ 3
          </p>
        )}
      </div>
    </div>
  );

  const renderBody = () => {
    if (loading) return <LoadingRows isMobile={isMobile} />;
    if (error) {
      return (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-card p-4 sm:flex-row sm:items-center"
        >
          <AlertCircle className="size-5 shrink-0 text-destructive" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm leading-snug">
            <p className="font-medium text-foreground">โหลดรายการเครื่องไม่สำเร็จ</p>
            <p className="text-muted-foreground">ตรวจอินเทอร์เน็ตแล้วกดลองใหม่</p>
          </div>
          {onRetry && (
            <Button type="button" variant="outline" size="lg" onClick={onRetry}>
              <RefreshCw aria-hidden="true" />
              ลองใหม่
            </Button>
          )}
        </div>
      );
    }
    if (rows.length === 0) {
      return (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center">
          <SearchX className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium leading-snug text-foreground">
            {query
              ? `ไม่พบเครื่องพร้อมขายที่ตรงกับ “${query}”`
              : hasFilters
                ? 'ไม่พบเครื่องพร้อมขายตามตัวกรองนี้'
                : 'ยังไม่มีเครื่องพร้อมขาย'}
          </p>
          <p className="max-w-md text-xs leading-snug text-muted-foreground">
            {hasFilters ? 'ลองพิมพ์แค่รุ่น เช่น 15 pro หรือ IMEI 4 ตัวท้าย · ' : ''}
            เครื่องที่ขายแล้วหรือจองอยู่จะไม่ขึ้นในหน้านี้
          </p>
          {hasFilters && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="mt-2"
              onClick={clearFilters}
            >
              ล้างคำค้นและตัวกรอง
            </Button>
          )}
        </div>
      );
    }
    return isMobile ? (
      <MobileList
        rows={rows}
        selectedId={selectedProduct?.id}
        onSelect={select}
        onOpen={selectAndNext}
      />
    ) : (
      <DesktopTable
        rows={rows}
        selectedId={selectedProduct?.id}
        onSelect={select}
        onOpen={selectAndNext}
      />
    );
  };

  return (
    <div>
      {toolbar}
      <div className="mt-4">{renderBody()}</div>
      <SelectionBar product={selectedProduct} isMobile={isMobile} onNext={onNext} />
    </div>
  );
}

interface ListProps {
  rows: Row[];
  selectedId?: string;
  onSelect: (product: Product) => void;
  onOpen: (product: Product) => void;
}

function DesktopTable({ rows, selectedId, onSelect, onOpen }: ListProps) {
  return (
    // relative: กันลูกที่ position:absolute ยึด body แล้วดันหน้ากว้างเกิน (บทเรียน sr-only ในกล่องเลื่อน)
    <div className="relative overflow-x-auto rounded-lg border border-border bg-card">
      <div className="min-w-[860px]">
        <div
          aria-hidden="true"
          className={cn(
            TABLE_GRID,
            'border-b border-border bg-muted/60 px-4 py-2.5 text-xs font-medium leading-snug text-muted-foreground',
          )}
        >
          {TABLE_HEADERS.map((header, index) => (
            <span key={index} className={header.align === 'right' ? 'text-right' : undefined}>
              {header.label}
            </span>
          ))}
        </div>
        <div role="radiogroup" aria-label="เครื่องพร้อมขาย">
          {rows.map(({ product, groupStart, groupSize }, index) => {
            const selected = product.id === selectedId;
            const { installment, cash } = getPositiveDisplayPrices(product);
            const tail = imeiTail(product.imeiSerial);
            return (
              <div
                key={product.id}
                className={cn(
                  groupStart && index > 0 && 'border-t border-border',
                  selected && 'bg-primary/10',
                )}
              >
                <label
                  data-product-row
                  className={cn(
                    TABLE_GRID,
                    'min-h-[46px] cursor-pointer items-center px-4 py-1.5 text-sm leading-snug',
                    !selected && 'hover:bg-muted/60',
                  )}
                  onDoubleClick={() => onOpen(product)}
                >
                  <input
                    type="radio"
                    name="contract-product"
                    checked={selected}
                    onChange={() => onSelect(product)}
                    onFocus={keepFocusedRowVisible}
                    aria-label={radioLabel(product)}
                    className="size-[18px] cursor-pointer justify-self-center accent-primary"
                  />
                  <span className="min-w-0">
                    {groupStart && (
                      <>
                        <span className="block font-semibold text-foreground">
                          {productTitle(product)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {groupSize} เครื่อง
                        </span>
                      </>
                    )}
                  </span>
                  <ColorCell product={product} />
                  <span className="min-w-0">
                    <span className="block text-foreground">{conditionText(product)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {deviceDisclosureHeadline(product)}
                    </span>
                  </span>
                  <span className="whitespace-nowrap tabular-nums text-muted-foreground">
                    {tail ? `•• ${tail}` : '—'}
                  </span>
                  <span className="text-right font-semibold tabular-nums text-primary">
                    {formatBaht(installment)}
                  </span>
                  <span className="text-right tabular-nums text-muted-foreground">
                    {formatBaht(cash)}
                  </span>
                </label>
                {selected && <SelectedDetails product={product} className="pb-3 pl-[72px] pr-4" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ColorCell({ product }: { product: Product }) {
  const { primary, thai } = colorLines(product);
  return (
    <span className="min-w-0 break-words">
      <span className="block text-foreground">{primary}</span>
      {thai && <span className="block text-xs text-muted-foreground">{thai}</span>}
    </span>
  );
}

function MobileList({ rows, selectedId, onSelect, onOpen }: ListProps) {
  return (
    <div
      role="radiogroup"
      aria-label="เครื่องพร้อมขาย"
      className="relative overflow-hidden rounded-lg border border-border bg-card"
    >
      {rows.map(({ product, groupStart, groupSize }, index) => {
        const selected = product.id === selectedId;
        const { installment, cash } = getPositiveDisplayPrices(product);
        const tail = imeiTail(product.imeiSerial);
        const battery = batteryText(product);
        const colors = colorLines(product);
        return (
          <div key={product.id}>
            {groupStart && (
              <div
                className={cn(
                  'flex items-baseline justify-between gap-3 bg-muted px-4 py-2 text-sm leading-snug',
                  index > 0 && 'border-t border-border',
                )}
              >
                <span className="min-w-0 font-semibold text-foreground">
                  {productTitle(product)}
                </span>
                <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                  {groupSize} เครื่อง · {conditionLabel(product.category)}
                </span>
              </div>
            )}
            <div
              className={cn(
                !groupStart && 'border-t border-border/60',
                selected && 'bg-primary/10',
              )}
            >
              <label
                data-product-row
                className="flex min-h-[60px] cursor-pointer items-center gap-3 px-4 py-2.5"
                onDoubleClick={() => onOpen(product)}
              >
                <input
                  type="radio"
                  name="contract-product"
                  checked={selected}
                  onChange={() => onSelect(product)}
                  onFocus={keepFocusedRowVisible}
                  aria-label={radioLabel(product)}
                  className="size-5 shrink-0 accent-primary"
                />
                {/* ไม่ตัดท้าย: ชื่อสียาวเคยดันเปอร์เซ็นต์แบตหลุดจอ — แบตย้ายมาบรรทัดสอง ทั้งสองบรรทัดขึ้นบรรทัดใหม่ได้ */}
                <span className="min-w-0 flex-1 break-words">
                  <span className="block text-sm leading-snug">
                    <span className="font-semibold text-foreground">{colors.primary}</span>
                    {colors.thai && <span className="text-muted-foreground"> {colors.thai}</span>}
                  </span>
                  <span className="block text-xs leading-snug text-muted-foreground">
                    {[battery, deviceDisclosureHeadline(product), tail ? `••${tail}` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular-nums leading-snug text-primary">
                    {formatBaht(installment)}
                  </span>
                  <span className="block text-xs tabular-nums leading-snug text-muted-foreground">
                    สด {formatBaht(cash)}
                  </span>
                </span>
              </label>
              {selected && <SelectedDetails product={product} className="px-4 pb-3 pl-12" />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** ขยายใต้แถวที่เลือก — IMEI เต็ม · สาขา · เงื่อนไขประกันร้าน (พับไว้) */
function SelectedDetails({ product, className }: { product: Product; className?: string }) {
  const days =
    product.effectiveShopWarrantyDays !== undefined
      ? product.effectiveShopWarrantyDays
      : product.shopWarrantyDays;
  return (
    <div className={cn('space-y-2 text-xs leading-snug text-muted-foreground', className)}>
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        {product.imeiSerial && (
          <span>
            IMEI <span className="tabular-nums text-foreground">{product.imeiSerial}</span>
          </span>
        )}
        {product.branch?.name && (
          <span>
            {/* ชื่อสาขาส่วนใหญ่ขึ้นต้นด้วย "สาขา" อยู่แล้ว — ไม่ต้องเติมป้ายซ้ำ */}
            {!product.branch.name.startsWith('สาขา') && 'สาขา '}
            <span className="text-foreground">{product.branch.name}</span>
          </span>
        )}
      </p>
      <WarrantyTermsDetails terms={product.warrantyTerms} days={days} />
    </div>
  );
}

function SelectionBar({
  product,
  isMobile,
  onNext,
}: {
  product: Product | null;
  isMobile: boolean;
  onNext: () => void;
}) {
  const price = product ? contractPrice(product) : null;
  const tail = product ? imeiTail(product.imeiSerial) : null;
  const title = product
    ? [productTitle(product), product.color ? colorText(product) : null].filter(Boolean).join(' · ')
    : 'ยังไม่ได้เลือกเครื่อง';
  const sub = product
    ? [
        conditionText(product),
        deviceOriginLabel(product.deviceOrigin),
        tail ? `IMEI •• ${tail}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'กดแถวในตารางเพื่อเลือก 1 เครื่อง';
  const priceLabel = price?.isInstallment === false ? 'ราคาเงินสด' : 'ราคาผ่อน';

  const nextButton = (
    <Button
      type="button"
      variant="primary"
      size="lg"
      disabled={!product}
      onClick={onNext}
      className={cn(isMobile && 'min-h-12 w-full justify-center')}
    >
      ถัดไป: เลือกลูกค้า
      <ArrowRight aria-hidden="true" />
    </Button>
  );

  return (
    // data-sticky-bottom: แถวที่โฟกัสด้วยคีย์บอร์ดถูกเลื่อนให้พ้นแถบนี้ (clearStickyBottom)
    <div
      data-sticky-bottom
      className="sticky bottom-[calc(64px+env(safe-area-inset-bottom,0px))] z-20 -mx-4 mt-6 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-xs lg:bottom-0 lg:-mx-7 lg:px-7"
    >
      <div className={cn('flex gap-3', isMobile ? 'flex-col' : 'items-center')}>
        <div aria-live="polite" className="flex min-w-0 flex-1 items-center gap-4">
          <div className="min-w-0 flex-1 leading-snug">
            {!isMobile && <p className="text-xs text-muted-foreground">เครื่องที่เลือก</p>}
            <p
              className={cn(
                'font-semibold',
                isMobile ? 'line-clamp-2' : 'truncate',
                product ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {title}
            </p>
            <p
              className={cn(
                'text-xs text-muted-foreground',
                isMobile ? 'line-clamp-2' : 'truncate',
              )}
            >
              {sub}
            </p>
          </div>
          {price?.amount != null && (
            <div className="shrink-0 text-right leading-snug">
              <p className="text-xs text-muted-foreground">{priceLabel}</p>
              <p className="text-lg font-semibold tabular-nums text-primary">
                ฿{formatBaht(price.amount)}
              </p>
            </div>
          )}
        </div>
        {nextButton}
      </div>
    </div>
  );
}

function LoadingRows({ isMobile }: { isMobile: boolean }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="relative overflow-hidden rounded-lg border border-border bg-card"
    >
      <span className="sr-only">กำลังโหลดเครื่องพร้อมขาย…</span>
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className={cn(
            'flex items-center gap-3 px-4 motion-safe:animate-pulse',
            isMobile ? 'min-h-[60px]' : 'min-h-[46px]',
            index > 0 && 'border-t border-border/60',
          )}
        >
          <span className="size-[18px] shrink-0 rounded-full bg-muted" />
          <span className="h-3 w-1/4 rounded bg-muted" />
          <span className="h-3 flex-1 rounded bg-muted" />
          <span className="h-3 w-16 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
