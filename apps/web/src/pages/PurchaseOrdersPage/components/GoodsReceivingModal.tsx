import { useEffect, useMemo, useRef, useState } from 'react';
import { UseMutationResult } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, X } from '@/lib/icons';
import { useIsMobile } from '@/hooks/useIsMobile';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { PurchaseOrder, ReceivingUnitForm } from '../types';
import { duplicatePartners, footerTally, receivingGaps, type ReceivingGap } from '../receiving-table.util';
import { receivingUnitsEdited } from '../receiving-price.util';
import { hasSupplierDocErrors, supplierDocErrors, type SupplierDocForm } from '../supplier-doc.util';
import { ReceivingTable, type ReceivingTableHandle } from './receiving-table/ReceivingTable';
import { ReceivingPoSection } from './receiving-table/ReceivingPoSection';
import { ReceivingGapBar } from './receiving-table/ReceivingGapBar';

export interface GoodsReceivingModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedPO: PurchaseOrder | null;
  receivingUnits: ReceivingUnitForm[];
  setReceivingUnits: React.Dispatch<React.SetStateAction<ReceivingUnitForm[]>>;
  receivingNotes: string;
  setReceivingNotes: (value: string) => void;
  /** ข3 — เอกสารจากผู้จัดจำหน่าย (ตั้งค่าเริ่มต้นตอนเปิดหน้ารับสินค้า) */
  receivingSupplierDoc: SupplierDocForm;
  setReceivingSupplierDoc: (doc: SupplierDocForm) => void;
  goodsReceivingMutation: UseMutationResult<
    unknown,
    unknown,
    { poId: string; items: ReceivingUnitForm[]; notes: string; supplierDoc: SupplierDocForm },
    unknown
  >;
  /** ยืนยันรับสินค้า — validates through the shared blockers, then posts */
  handleGoodsReceiving: (e?: React.FormEvent) => void;
  /** asked before discarding typed data — the page routes it through its ConfirmDialog */
  confirmClose?: (proceed: () => void) => void;
}

/**
 * รับสินค้าตาม PO — ทุกเครื่องในตารางเดียว (แบบรอบ 8 ที่เจ้าของรับ 3/12) ใต้ตารางคือเอกสารผู้ขาย + หมายเหตุ + กล่องปลายทาง
 * แถบล่างบอกช่องที่ยังขาด (กดแล้วไปที่ช่องนั้น) · ยืนยัน = ตรวจช่องที่ขาด → เอกสารผู้ขาย → ส่ง
 */
export function GoodsReceivingModal(props: GoodsReceivingModalProps) {
  const {
    isOpen,
    onClose,
    selectedPO,
    receivingUnits,
    setReceivingUnits,
    receivingNotes,
    setReceivingNotes,
    receivingSupplierDoc,
    setReceivingSupplierDoc,
    goodsReceivingMutation,
    handleGoodsReceiving,
    confirmClose,
  } = props;
  const isMobile = useIsMobile();
  const overlayRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<ReceivingTableHandle>(null);
  const docRef = useRef<HTMLDivElement>(null);
  // เอกสารผู้ขายขึ้นแดงหลังกดยืนยันครั้งแรกเท่านั้น
  const [showDocErrors, setShowDocErrors] = useState(false);
  // the units as seeded when the modal opened — the dirty check compares against this
  const baselineRef = useRef<ReceivingUnitForm[] | null>(null);
  if (isOpen && baselineRef.current === null) baselineRef.current = receivingUnits;
  useEffect(() => {
    if (!isOpen) {
      baselineRef.current = null;
      setShowDocErrors(false);
    }
  }, [isOpen]);

  const duplicates = useMemo(() => duplicatePartners(receivingUnits), [receivingUnits]);
  const gaps = useMemo(() => receivingGaps(receivingUnits, duplicates), [receivingUnits, duplicates]);

  const requestClose = () => {
    if (confirmClose && receivingUnitsEdited(receivingUnits, baselineRef.current)) confirmClose(onClose);
    else onClose();
  };

  // Esc closes the topmost dialog only (a confirm dialog / the unit drawer on top keeps this one open)
  useEffect(() => {
    if (!isOpen || isMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== overlayRef.current) return;
      e.preventDefault();
      requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, isMobile, receivingUnits, confirmClose, onClose]);

  if (!isOpen || !selectedPO) return null;

  const total = receivingUnits.length;
  const goToGap = (gap: ReceivingGap) => tableRef.current?.focusUnit(gap.idx, gap.field);

  const confirm = () => {
    const first = gaps[0];
    if (first) {
      toast.error(gaps.length > 1 ? `ยังกรอกไม่ครบ ${gaps.length} แถว — ${first.text}` : `ยังกรอกไม่ครบ — ${first.text}`);
      goToGap(first);
      return;
    }
    const docErrors = supplierDocErrors(receivingSupplierDoc, receivingNotes);
    if (hasSupplierDocErrors(docErrors)) {
      setShowDocErrors(true);
      toast.error(docErrors.notes ?? 'กรุณากรอกเอกสารจากผู้จัดจำหน่ายให้ครบ');
      docRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    handleGoodsReceiving();
  };

  const body = (
    <>
      <ReceivingTable ref={tableRef} units={receivingUnits} setUnits={setReceivingUnits} />
      <div ref={docRef} className="scroll-mt-4">
        <ReceivingPoSection
          units={receivingUnits}
          duplicates={duplicates}
          doc={receivingSupplierDoc}
          setDoc={setReceivingSupplierDoc}
          supplierHasVat={selectedPO.supplier.hasVat}
          supplierId={selectedPO.supplier.id}
          notes={receivingNotes}
          setNotes={setReceivingNotes}
          showErrors={showDocErrors}
        />
      </div>
    </>
  );

  const pending = goodsReceivingMutation.isPending;
  const footer = (
    <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:px-6">
      <div className="min-w-0 flex-1">
        {gaps.length > 0 ? (
          <ReceivingGapBar gaps={gaps} onGo={goToGap} compact={isMobile} />
        ) : (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium leading-snug text-success">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            ตรวจครบทุกชิ้นแล้ว
          </span>
        )}
      </div>
      <div
        className={
          isMobile
            ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2.5 [&>button]:min-h-12 [&>button]:justify-center'
            : 'flex items-center justify-end gap-3'
        }
      >
        <span className="hidden text-[13px] leading-snug whitespace-nowrap text-muted-foreground md:inline" data-testid="receiving-tally">
          {footerTally(receivingUnits)}
        </span>
        <button
          type="button"
          onClick={requestClose}
          className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-4 text-sm font-medium transition-colors hover:bg-accent outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          ยกเลิก
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={pending}
          className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 outline-hidden focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          {pending ? 'กำลังบันทึก…' : `ยืนยันรับสินค้า ${total} ชิ้น`}
        </button>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer
        open={isOpen}
        onOpenChange={(o) => {
          if (!o) requestClose();
        }}
      >
        <DrawerContent className="h-[92dvh]">
          <DrawerHeader className="text-left">
            <DrawerTitle className="leading-snug">
              รับสินค้า <span className="font-mono text-sm text-muted-foreground">{selectedPO.poNumber}</span>
            </DrawerTitle>
            <div className="text-[13px] text-muted-foreground">
              {selectedPO.supplier.name} · {total} ชิ้น
            </div>
          </DrawerHeader>
          <div className="flex-1 overflow-y-auto px-4 pb-4">{body}</div>
          {footer}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="รับสินค้า"
    >
      <div className="flex w-full max-w-[1400px] flex-col overflow-hidden rounded-[14px] bg-background shadow-2xl">
        <div className="flex shrink-0 items-start gap-3 border-b border-border px-6 pt-[18px] pb-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-lg font-semibold leading-snug">รับสินค้า</h2>
              <span className="font-mono text-[13px] font-semibold text-muted-foreground">{selectedPO.poNumber}</span>
            </div>
            <div className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
              {selectedPO.supplier.name} · {total} ชิ้น
            </div>
          </div>
          <button data-ui-control="button" data-ui-icon="true"
            type="button"
            onClick={requestClose}
            aria-label="ปิด"
            title="ปิด (Esc)"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-[18px]" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">{body}</div>
        {footer}
      </div>
    </div>
  );
}
