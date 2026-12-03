import { toBangkokDateString } from '@/lib/date';
import { useEffect, useMemo, useRef, useState } from 'react';
import { UseMutationResult } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, ClipboardCheck, FileText, Info, Package, type AppIcon } from '@/lib/icons';
import PageHeader from '@/components/ui/PageHeader';
import { useIsMobile } from '@/hooks/useIsMobile';
import type { ContactPickResult } from '@/components/contacts/ContactCombobox';
import type {
  ItemForm,
  PoFormState,
  PurchaseMode,
  ReceivingUnitForm,
  SupplierOption,
} from '../types';
import type { AccessorySku, CatalogEntry, PhoneMode } from '../po-catalog.util';
import { allItemsComplete } from '../po-catalog.util';
import type { PoTotals } from '../poTotals';
import type { CreatePoWizardApi } from '../hooks/useCreatePoWizard';
import type { DirectReceiveInput } from '../hooks/usePurchaseOrdersData';
import {
  buildDirectReceivePayload,
  directReceivePaymentErrors,
  lineToUnits,
  reseedUnits,
} from '../direct-receive.util';
import { receivingBlockers } from '../receiving-flow.util';
import { receivingUnitsEdited } from '../receiving-price.util';
import {
  duplicatePartners,
  footerTally,
  receivingGaps,
  type ReceivingGap,
} from '../receiving-table.util';
import { StepSupplier } from './wizard/StepSupplier';
import { StepItems } from './wizard/StepItems';
import { StepSummary } from './wizard/StepSummary';
import { WizardStepper, type WizardStep } from './wizard/WizardStepper';
import { ReceivingTable, type ReceivingTableHandle } from './receiving-table/ReceivingTable';
import { ReceivingGapBar } from './receiving-table/ReceivingGapBar';
import { useSupplierDocCheck } from './SupplierDocSection';
import {
  defaultSupplierDoc,
  hasSupplierDocErrors,
  supplierDocErrors,
  type SupplierDocForm,
} from '../supplier-doc.util';

export interface PurchasePageProps {
  isOpen: boolean;
  onClose: () => void;
  /** asked before throwing away typed inspection results — the page routes it through its ConfirmDialog */
  confirmClose?: (message: string, proceed: () => void) => void;
  form: PoFormState;
  setForm: React.Dispatch<React.SetStateAction<PoFormState>>;
  items: ItemForm[];
  removeItem: (idx: number) => void;
  duplicateItem: (idx: number) => void;
  updateItem: (idx: number, field: string, value: string) => void;
  toggleModel: (idx: number, modelName: string) => void;
  addCatalogItem: (entry: CatalogEntry, phoneMode: PhoneMode) => void;
  addAccessoryItem: (accessoryType: string) => void;
  addExistingAccessoryItem: (sku: AccessorySku) => void;
  searchAccessorySkus: (search: string) => Promise<AccessorySku[]>;
  suppliers: SupplierOption[];
  suppliersLoading: boolean;
  suppliersError: boolean;
  selectedSupplier: SupplierOption | undefined;
  onSupplierSelect: (result: ContactPickResult) => Promise<void> | void;
  supplierHasVat: boolean;
  subtotal: number;
  createMutation: UseMutationResult<unknown, unknown, Record<string, unknown>, unknown>;
  /** PO mode submit (usePOForm) — validates, then POST /purchase-orders */
  handleCreate: (e: React.FormEvent) => void;
  attachmentUrl: string;
  setAttachmentUrl: (value: string) => void;
  formAttachments: string[];
  setFormAttachments: React.Dispatch<React.SetStateAction<string[]>>;
  wizard: CreatePoWizardApi;
  totals: PoTotals;
  /** receive mode submit — POST /purchase-orders/direct-receive with the inspected units */
  directReceiveMutation: UseMutationResult<unknown, unknown, DirectReceiveInput, unknown>;
}

const STEP_ICONS: Record<string, AppIcon> = {
  'ผู้ขาย + รายการ': Package,
  ตรวจรับ: ClipboardCheck,
  'สรุป + จ่ายเงิน': FileText,
};
const RECEIVE_LABELS = {
  title: 'รายการที่รับเข้า',
  hint: 'ค้นหารุ่นแล้วกดเพิ่ม — สภาพ / ความจุ / สี / จำนวน / ราคาทุน เลือกในตาราง · อุปกรณ์เสริมค้นจากสินค้าเดิมหรือสร้างรายการใหม่',
  price: 'ราคาทุน/ชิ้น',
  total: 'รวมทุน',
  footerTotal: 'ต้นทุนรวม',
  footerBeforeVat: 'ต้นทุนก่อน VAT',
  footerWithVat: 'ต้นทุนรวม VAT',
};
const PO_LABELS = { title: 'รายการที่สั่งซื้อ' };

const inputClass =
  'w-full px-3 py-2 border border-input rounded-lg text-sm focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-[3px] focus-visible:ring-offset-background outline-hidden';
const primaryBtn =
  'inline-flex min-h-10 items-center px-5 text-sm bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 font-semibold transition-colors shadow-sm whitespace-nowrap outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30';
const outlineBtn =
  'inline-flex min-h-10 items-center px-5 text-sm border border-input bg-card rounded-lg hover:bg-accent transition-colors whitespace-nowrap outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30';

const todayIso = () => toBangkokDateString();

/** ถามก่อนออกเมื่อมีผลตรวจรับที่กรอกไว้ (ผลตรวจไม่ถูกเก็บในร่าง — ร่างเก็บแค่ผู้ขาย + รายการ) */
export const LEAVE_PURCHASE_MESSAGE =
  'ออกจากหน้าซื้อสินค้า? ผลตรวจรับที่กรอกไว้จะหาย — ผู้ขายและรายการยังเก็บเป็นร่างไว้ 24 ชั่วโมง';

/**
 * ซื้อสินค้า — หน้าเต็ม (แทนหน้าต่างลอยเดิม · แบบรอบ 8 ที่เจ้าของรับ 3/12) แสดงแทนรายการใบสั่งซื้อที่ /purchase-orders?purchase=new
 * สั่งซื้อ (PO): ผู้ขาย + รายการ → สรุป + จ่ายเงิน · รับเข้าตรง: ผู้ขาย + รายการ → ตรวจรับ (ตารางเดียวทุกเครื่อง) → สรุป + จ่ายเงิน
 * แถบปุ่มล่างติดขอบจอ (เหนือแถบเมนูมือถือ) · ตรวจรับ: แถบล่างบอกช่องที่ยังขาด กดแล้วไปที่ช่องนั้น
 */
export function PurchasePage(props: PurchasePageProps) {
  const isMobile = useIsMobile();
  const {
    isOpen,
    onClose,
    confirmClose,
    form,
    setForm,
    items,
    removeItem,
    duplicateItem,
    updateItem,
    toggleModel,
    addCatalogItem,
    addAccessoryItem,
    addExistingAccessoryItem,
    searchAccessorySkus,
    suppliersLoading,
    suppliersError,
    selectedSupplier,
    onSupplierSelect,
    supplierHasVat,
    subtotal,
    createMutation,
    handleCreate,
    attachmentUrl,
    setAttachmentUrl,
    formAttachments,
    setFormAttachments,
    wizard,
    totals,
    directReceiveMutation,
  } = props;
  const tableRef = useRef<ReceivingTableHandle>(null);
  const [units, setUnits] = useState<ReceivingUnitForm[]>([]);
  // เครื่องตอนเพิ่งแตกจากรายการ (ยังไม่กรอกอะไร) — ต่างจากนี้ = มีผลตรวจที่ออกจากหน้าแล้วจะหาย
  const baselineRef = useRef<ReceivingUnitForm[] | null>(null);
  // ข3 — เอกสารจากผู้จัดจำหน่ายของรับเข้าตรง: ค่าเริ่มต้นตามสถานะ VAT ของผู้ขายที่เลือก (ผูกกับผู้ขาย — เปลี่ยนผู้ขาย = เริ่มใหม่)
  const [supplierDocState, setSupplierDocState] = useState<{
    supplierId: string;
    doc: SupplierDocForm;
  } | null>(null);
  const [showDocErrors, setShowDocErrors] = useState(false);
  const supplierDoc =
    supplierDocState && supplierDocState.supplierId === form.supplierId
      ? supplierDocState.doc
      : defaultSupplierDoc(supplierHasVat);
  const setSupplierDoc = (doc: SupplierDocForm) =>
    setSupplierDocState({ supplierId: form.supplierId, doc });
  const docCheck = useSupplierDocCheck(
    wizard.mode === 'receive' ? form.supplierId || undefined : undefined,
    supplierDoc,
  );
  // เปิดใหม่ = เริ่มเอกสาร + ผลตรวจใหม่ (ไม่ให้เลขที่/วันที่ของรอบก่อนติดไปลงบัญชีรอบนี้)
  useEffect(() => {
    if (!isOpen) return;
    setSupplierDocState(null);
    setShowDocErrors(false);
    setUnits([]);
    baselineRef.current = null;
  }, [isOpen]);

  const duplicates = useMemo(() => duplicatePartners(units), [units]);
  const gaps = useMemo(() => receivingGaps(units, duplicates), [units, duplicates]);
  const unitsDirty = useMemo(
    () => units.length > 0 && receivingUnitsEdited(units, baselineRef.current),
    [units],
  );

  // ปิดแท็บ / รีเฟรช ระหว่างตรวจรับ — ให้เบราว์เซอร์ถามก่อน (ผลตรวจไม่อยู่ในร่าง)
  useEffect(() => {
    if (!isOpen || !unitsDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isOpen, unitsDirty]);

  if (!isOpen) return null;

  const {
    step,
    mode,
    setMode,
    steps,
    isInspect,
    isLast,
    goToStep,
    next,
    back,
    canNext,
    expectedDateError,
  } = wizard;
  const receive = mode === 'receive';
  const pieces = items.reduce((n, i) => n + (Number(i.quantity) || 0), 0);
  const complete = allItemsComplete(items);
  const stepper: WizardStep[] = steps.map((label) => ({
    label,
    icon: STEP_ICONS[label] ?? Package,
  }));

  const requestClose = () => {
    if (unitsDirty && confirmClose) confirmClose(LEAVE_PURCHASE_MESSAGE, onClose);
    else onClose();
  };

  const onModeChange = (m: PurchaseMode) => {
    if (m === mode) return;
    setMode(m);
    setUnits([]);
    baselineRef.current = null;
    // goods in hand are booked today — the PO dates do not apply
    if (m === 'receive') setForm({ ...form, orderDate: todayIso(), expectedDate: '' });
  };

  // ---- step 0: lock reasons + primary label ----
  const firstHint = !selectedSupplier
    ? form.supplierId
      ? 'ไม่พบผู้จัดจำหน่ายที่บันทึกไว้ในร่าง — กรุณาเลือกผู้ขายใหม่'
      : 'เลือกผู้ขายก่อน'
    : expectedDateError
      ? expectedDateError
      : items.length === 0
        ? 'เพิ่มอย่างน้อย 1 รายการ'
        : !complete
          ? receive
            ? 'กรอกจำนวนและราคาทุนให้ครบทุกรายการ'
            : 'กรอกจำนวนและราคาให้ครบทุกรายการ'
          : receive
            ? 'ขั้นถัดไปตรวจรับทุกเครื่องในตารางเดียว: IMEI · ซีเรียล · ผลตรวจ · ราคาขาย'
            : 'ขั้นถัดไป ส่วนลด/VAT · จ่ายเงิน · หมายเหตุ แล้วสร้าง PO';
  const firstLabel = receive
    ? pieces > 0
      ? `ถัดไป: ตรวจรับ ${pieces} ชิ้น`
      : 'ถัดไป: ตรวจรับ'
    : 'ถัดไป: สรุป + จ่ายเงิน';

  const goFromFirst = () => {
    if (!canNext) return;
    if (receive) {
      // กลับมาแก้รายการแล้วกดถัดไปอีกครั้ง — เครื่องที่ตรวจแล้วคงผลเดิม (reseedUnits)
      const fresh = items.flatMap(lineToUnits);
      baselineRef.current = fresh;
      setUnits((prev) => reseedUnits(fresh, prev));
    }
    next();
  };

  // ---- receive: ตรวจรับ ----
  const goToGap = (gap: ReceivingGap) => tableRef.current?.focusUnit(gap.idx, gap.field);

  /** ตรวจรับ → สรุป: ทุกแถวต้องครบ (แถบ "ยังขาด" ชุดเดียวกับหน้ารับตาม PO) แล้วค่อยตรวจกติกาเดิมอีกชั้น */
  const goSummary = () => {
    const first = gaps[0];
    if (first) {
      toast.error(
        gaps.length > 1
          ? `ยังกรอกไม่ครบ ${gaps.length} แถว — ${first.text}`
          : `ยังกรอกไม่ครบ — ${first.text}`,
      );
      goToGap(first);
      return;
    }
    const blocker = receivingBlockers(units)[0];
    if (blocker) {
      toast.error(`เครื่องที่ ${blocker.idx + 1}: ${blocker.message}`);
      tableRef.current?.focusUnit(blocker.idx);
      return;
    }
    // the summary's payment block starts from the supplier's default method (a draft may lack it)
    if (!form.paymentMethod) {
      const defaultPm =
        selectedSupplier?.paymentMethods.find((pm) => pm.isDefault) ??
        selectedSupplier?.paymentMethods[0];
      if (defaultPm) setForm({ ...form, paymentMethod: defaultPm.paymentMethod });
    }
    next();
  };

  const submitReceive = () => {
    const docErrors = supplierDocErrors(supplierDoc, form.notes);
    if (hasSupplierDocErrors(docErrors)) {
      setShowDocErrors(true);
      toast.error(docErrors.notes ?? 'กรุณากรอกเอกสารจากผู้จัดจำหน่ายให้ครบ');
      return;
    }
    // ก้อน 2: จ่ายทันที = โอนธนาคาร + สลิป (กติกาเดียวกับ API)
    const payErr = directReceivePaymentErrors(form, formAttachments, totals.netAmount);
    if (payErr) {
      toast.error(payErr);
      return;
    }
    directReceiveMutation.mutate(
      buildDirectReceivePayload({
        form,
        units,
        attachments: formAttachments,
        today: todayIso(),
        supplierDoc,
      }),
    );
  };

  const passed = units.filter((u) => u.status === 'PASS').length;
  const rejected = units.length - passed;
  const pending = createMutation.isPending || directReceiveMutation.isPending;

  const title = isInspect
    ? 'ซื้อสินค้า — ตรวจรับ'
    : isLast
      ? 'ซื้อสินค้า — สรุป + จ่ายเงิน'
      : 'ซื้อสินค้า';
  const subtitle =
    step === 0
      ? receive
        ? 'รับเข้าตรง — ของอยู่ในมือแล้ว ตรวจรับแล้วเข้าคลังวันนี้'
        : 'สั่งซื้อ (PO) — สั่งก่อน ของมาแล้วรับตามใบสั่งซื้อ'
      : [selectedSupplier?.name, receive ? `${units.length} ชิ้น` : `${pieces} ชิ้น`]
          .filter(Boolean)
          .join(' · ');

  const panel = isInspect ? (
    <ReceivingTable ref={tableRef} units={units} setUnits={setUnits} />
  ) : isLast ? (
    <div className="w-full max-w-4xl">
      <StepSummary
        form={form}
        setForm={setForm}
        items={items}
        selectedSupplier={selectedSupplier}
        supplierHasVat={supplierHasVat}
        totals={totals}
        dueDatePreview={wizard.dueDatePreview}
        attachmentUrl={attachmentUrl}
        setAttachmentUrl={setAttachmentUrl}
        formAttachments={formAttachments}
        setFormAttachments={setFormAttachments}
        onEditItems={() => goToStep(0)}
        receive={receive ? { passed, rejected } : undefined}
        supplierDoc={
          receive
            ? {
                doc: supplierDoc,
                setDoc: setSupplierDoc,
                check: docCheck,
                errors: showDocErrors ? supplierDocErrors(supplierDoc, form.notes) : {},
              }
            : undefined
        }
      />
    </div>
  ) : (
    <div className="space-y-5">
      <StepSupplier
        form={form}
        setForm={setForm}
        mode={mode}
        onModeChange={onModeChange}
        suppliersLoading={suppliersLoading}
        suppliersError={suppliersError}
        selectedSupplier={selectedSupplier}
        onSupplierSelect={onSupplierSelect}
        supplierHasVat={supplierHasVat}
        creditTermDays={wizard.creditTermDays}
        dueDatePreview={wizard.dueDatePreview}
        expectedDateError={expectedDateError}
        inputClass={inputClass}
      />
      <StepItems
        items={items}
        updateItem={updateItem}
        toggleModel={toggleModel}
        removeItem={removeItem}
        duplicateItem={duplicateItem}
        addCatalogItem={addCatalogItem}
        addAccessoryItem={addAccessoryItem}
        addExistingAccessoryItem={addExistingAccessoryItem}
        searchAccessorySkus={searchAccessorySkus}
        subtotal={subtotal}
        supplierHasVat={selectedSupplier ? supplierHasVat : null}
        labels={receive ? RECEIVE_LABELS : PO_LABELS}
      />
    </div>
  );

  // ซ้ายของแถบล่าง: ขั้นแรก = เหตุที่ยังไปต่อไม่ได้ · ตรวจรับ = ช่องที่ยังขาด / ครบแล้ว
  const footerLeft =
    step === 0 ? (
      <span className="hidden items-center gap-1.5 text-[13px] leading-snug text-muted-foreground sm:inline-flex">
        <Info className="size-4 shrink-0" aria-hidden="true" />
        {firstHint}
      </span>
    ) : isInspect ? (
      gaps.length > 0 ? (
        <ReceivingGapBar gaps={gaps} onGo={goToGap} compact={isMobile} />
      ) : (
        <span className="inline-flex items-center gap-1.5 text-sm font-medium leading-snug text-success">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          ตรวจครบทุกชิ้นแล้ว
        </span>
      )
    ) : null;

  const footer = (
    // data-sticky-bottom: ตารางตรวจรับเลื่อนช่องที่โฟกัสให้พ้นแถบนี้ (ReceivingTable clearStickyBottom)
    <div
      data-sticky-bottom
      className="sticky bottom-[calc(64px+env(safe-area-inset-bottom,0px))] z-20 -mx-4 mt-6 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-xs lg:bottom-0 lg:-mx-7 lg:px-7"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">{footerLeft}</div>
        {/* มือถือ: ปุ่มรอง 1 ส่วน · ปุ่มหลัก 2 ส่วน สูง 48 (แบบ ก ที่เจ้าของเลือก 3/12) */}
        <div
          className={
            isMobile
              ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2.5 [&>button]:min-h-12 [&>button]:justify-center [&>button]:px-3'
              : 'flex items-center justify-end gap-3'
          }
        >
          {isInspect && (
            <span
              className="hidden text-[13px] leading-snug whitespace-nowrap text-muted-foreground md:inline"
              data-testid="receiving-tally"
            >
              {footerTally(units)}
            </span>
          )}
          <button
            data-ui-control="button"
            type="button"
            onClick={() => (step === 0 ? requestClose() : back())}
            className={outlineBtn}
          >
            {step === 0 ? 'ยกเลิก' : 'ย้อนกลับ'}
          </button>
          {step === 0 && (
            <button
              data-ui-control="button"
              key="first"
              type="button"
              onClick={goFromFirst}
              disabled={!canNext}
              className={primaryBtn}
            >
              {firstLabel}
            </button>
          )}
          {isInspect && (
            <button
              data-ui-control="button"
              key="inspect"
              type="button"
              onClick={goSummary}
              className={primaryBtn}
            >
              ถัดไป: สรุป + จ่ายเงิน
            </button>
          )}
          {isLast && !receive && (
            <button
              data-ui-control="button"
              key="create"
              type="button"
              onClick={handleCreate}
              disabled={pending}
              className={primaryBtn}
            >
              {createMutation.isPending ? 'กำลังสร้าง...' : 'สร้าง PO'}
            </button>
          )}
          {isLast && receive && (
            <button
              data-ui-control="button"
              key="receive"
              type="button"
              onClick={submitReceive}
              disabled={pending}
              className={primaryBtn}
            >
              {directReceiveMutation.isPending
                ? 'กำลังรับเข้า…'
                : `ยืนยันรับเข้าตรง ${units.length} ชิ้น`}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  // The form never submits itself (no submit button; Enter in an input is swallowed) — the
  // footer buttons call their handlers directly.
  return (
    <form
      aria-label="ซื้อสินค้า"
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault();
      }}
      className="flex min-w-0 flex-col"
    >
      <PageHeader title={title} subtitle={subtitle} onBack={requestClose} className="mb-4" />
      <div className="mb-5 w-full max-w-2xl">
        <WizardStepper steps={stepper} current={step} onStepClick={goToStep} />
      </div>
      <div className="min-w-0">{panel}</div>
      {footer}
    </form>
  );
}
