import { colorDisplayName, staffDisplayName } from '@installment/shared';
import ScreenTable from '@/components/ui/ScreenTable';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Coins, History, Package, PackageX, Paperclip, PencilLine, Phone, Printer, Truck, X } from '@/lib/icons';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getStatusBadgeProps, poStatusMap, poPaymentStatusMap } from '@/lib/status-badges';
import { formatDateShort, formatDateMedium, formatDateTime, formatNumber, formatNumberDecimal } from '@/utils/formatters';
import type { PurchaseOrder, PODetail, POItem, PoPaymentsResponse, SupplierPayment, GoodsReceivingRecord } from '../types';
import { PAYMENT_KIND_LABEL, openSlip, supplierPaymentAccount } from '../supplier-payment.util';
import { paymentMethodLabels } from '../constants';
import { canCancel, canCloseShort } from '../po-list.util';
import { supplierDocSummary, formatIsoDate } from '../supplier-doc.util';
import { taxInvoiceAction, taxInvoiceBadge } from '../tax-invoice.util';
import { canSeeInputVat } from '@/lib/input-vat';
import {
  accessoryFor,
  accessoryTitle,
  canReceive,
  dueStatus,
  isAccessory,
  itemCondition,
  paymentProgress,
  poHistory,
  receivingProgress,
  type HistoryTone,
} from '../po-detail.util';

export interface PODetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusKey?: string | null;
  selectedPO: PurchaseOrder | null;
  poDetail: PODetail | null;
  openReceiveModal: (po: PurchaseOrder) => void;
  openPaymentModal: (po: PurchaseOrder) => void;
  /** Footer "ยกเลิก PO" — shown only when given and the PO is still cancellable. */
  onCancel?: (po: PurchaseOrder) => void;
  /** ปิดใบ รับไม่ครบ (2026-10-11) — ไม่ส่ง = ไม่มีปุ่ม (เช่นหน้าดูอย่างเดียว) */
  onCloseShort?: (po: PurchaseOrder) => void;
  /** ก้อน 2: รายการจ่าย + ฐานะจากสมุดบัญชี (`GET :id/payments`) — ไม่มี = ใช้คอลัมน์สรุปบนใบแทน */
  paymentsData?: PoPaymentsResponse | null;
  /** ยกเลิกรายการที่บันทึกผิด (เจ้าของเท่านั้น) */
  onVoidPayment?: (po: PurchaseOrder, payment: SupplierPayment) => void;
  canRecordPayments?: boolean;
  canVoidPayments?: boolean;
  /** ก้อน 5 — role ของผู้ดู (ตัดสินคอลัมน์ภาษีซื้อ + ปุ่มใบกำกับ) */
  role?: string | null;
  /** ก้อน 5 (Q1) — เปิด dialog บันทึก/แก้ใบกำกับภาษีของใบรับของ */
  onRecordTaxInvoice?: (po: PurchaseOrder, receiving: GoodsReceivingRecord) => void;
  /**
   * ดูอย่างเดียว (ผจก.การเงิน / ฝ่ายบัญชี — คำตัดสินเจ้าของ 2026-10-11): ซ่อนปุ่ม รับสินค้า / ยกเลิก PO
   * ซึ่ง API ตอบ 403 ให้สอง role นี้อยู่แล้ว · บันทึกการจ่ายคุมด้วย canRecordPayments · ปุ่มใบกำกับภาษีคุมด้วย role (Q1)
   */
  readOnly?: boolean;
}

/** Whole baht stay whole ("10,700"); satang show two places ("47,165.60"). */
const money = (v: string | number) => {
  const n = Number(v) || 0;
  return Number.isInteger(n) ? formatNumber(n) : formatNumberDecimal(n, 2);
};

const labelCls = 'text-[11px] font-medium uppercase tracking-wider text-muted-foreground';
const cardCls = 'rounded-xl border border-border/50 bg-card p-4 sm:p-5 shadow-sm';
const thCls = 'px-2.5 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground leading-snug';
const tdCls = 'px-2.5 py-3 align-middle';

const TONE_DOT: Record<HistoryTone, string> = {
  info: 'bg-info ring-info/15',
  success: 'bg-success ring-success/15',
  muted: 'bg-muted-foreground ring-muted-foreground/15',
  destructive: 'bg-destructive ring-destructive/15',
};

function CardHeader({ icon, tone, title, sub }: { icon: React.ReactNode; tone: string; title: string; sub?: string }) {
  return (
    <div className="mb-4 flex items-center gap-2.5">
      <div className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', tone)}>{icon}</div>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold leading-snug text-foreground">{title}</h3>
        {sub && <p className="text-xs leading-snug text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

function ProgressBar({ pct, tone }: { pct: number; tone: 'success' | 'warning' }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary" aria-hidden>
      <div className={cn('h-1.5 rounded-full', tone === 'success' ? 'bg-success' : 'bg-warning')} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function PODetailModal({
  isOpen,
  onClose,
  returnFocusKey,
  selectedPO,
  poDetail,
  openReceiveModal,
  openPaymentModal,
  onCancel,
  onCloseShort,
  paymentsData,
  onVoidPayment,
  canRecordPayments = true,
  canVoidPayments = false,
  role,
  onRecordTaxInvoice,
  readOnly = false,
}: PODetailModalProps) {
  const navigate = useNavigate();
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFrame = useRef(0);
  const poId = selectedPO?.id;

  // Keep this legacy overlay compatible with the receive/payment dialogs stacked above it.
  // Capture once per opening, not whenever the parent recreates its onClose callback.
  useEffect(() => {
    if (!isOpen) return;
    cancelAnimationFrame(restoreFrame.current);
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const key = returnFocusKey ?? (poId ? `${poId}:number` : null);
    closeRef.current?.focus();
    return () => {
      // Closing also rerenders table cells. Resolve after that commit, including a
      // desktop-to-mobile switch where the detail icon becomes the PO number button.
      restoreFrame.current = requestAnimationFrame(() => {
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
        const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-po-detail-trigger]'));
        const target = targets.find((el) => el.dataset.poDetailTrigger === key)
          ?? targets.find((el) => el.dataset.poDetailTrigger === `${poId}:number`)
          ?? (trigger?.isConnected && trigger !== document.body ? trigger : null);
        target?.focus();
      });
    };
  }, [isOpen, returnFocusKey, poId]);

  // Esc closes this modal — but only while it is the top-most dialog. The payment / receive
  // modals and the Radix confirm dialog all render after it in the DOM (siblings in index.tsx,
  // portals at the end of body), so a later [role=dialog] means something is open on top.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== overlayRef.current) return;
      if (e.key === 'Tab') {
        const controls = Array.from(overlayRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
        ) ?? []).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = document.activeElement;
        if (!overlayRef.current?.contains(active) || (e.shiftKey ? active === first : active === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
        return;
      }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const po = selectedPO;

  // Per-PO-item QC tally from each item's receiving products (findOne includes
  // items.receivingItems.product.status — see po-query.service.ts:55-62).
  const qcByItem = new Map<string, { qcPending: number; inStock: number }>();
  for (const item of po?.items ?? []) {
    const acc = { qcPending: 0, inStock: 0 };
    for (const ri of item.receivingItems ?? []) {
      if (ri.status !== 'PASS' || !ri.product) continue;
      if (ri.product.status === 'QC_PENDING' || ri.product.status === 'PHOTO_PENDING') acc.qcPending += 1;
      else if (ri.product.status === 'IN_STOCK') acc.inStock += 1;
    }
    if (acc.qcPending > 0 || acc.inStock > 0) qcByItem.set(item.id, acc);
  }

  const goods = po ? receivingProgress(po) : null;
  // ก้อน 2: ยอดจ่ายจากตารางการจ่าย (สมุดบัญชี) เมื่อโหลดมาแล้ว — ก่อนโหลดใช้คอลัมน์สรุปบนใบ (ค่าเดียวกัน service เขียนทับให้)
  const paySummary = paymentsData?.summary ?? null;
  // ปิดใบ รับไม่ครบ: ยอดสุทธิ (net) คงเดิม แต่เพดานจ่าย (cap) = ของที่รับจริงตามบัญชี — ความคืบหน้า/คงค้างคิดจาก cap
  const pay = po
    ? paySummary
      ? (() => {
          const net = Number(paySummary.netAmount) || 0;
          const cap = Number(paySummary.paymentCap ?? paySummary.netAmount) || 0;
          const paid = Number(paySummary.paidTotal) || 0;
          return { paid, net, cap, remaining: Math.max(cap - paid, 0), pct: cap > 0 ? Math.min(Math.round((paid / cap) * 100), 100) : 0 };
        })()
      : (() => {
          const p = paymentProgress(po);
          return { ...p, cap: p.net };
        })()
    : null;
  const due = po ? dueStatus(po.dueDate, po.paymentStatus || 'UNPAID') : null;
  const cancelled = po?.status === 'CANCELLED';
  const closedShort = po?.status === 'CLOSED_SHORT';
  const receivable = !readOnly && !!po && canReceive(po);
  const cancellable = !readOnly && !!po && !!onCancel && canCancel(po);
  const closableShort = !readOnly && !!po && !!onCloseShort && canCloseShort(po);
  const statusCfg = po ? getStatusBadgeProps(po.status, poStatusMap) : null;
  const payCfg = po ? getStatusBadgeProps(po.paymentStatus || 'UNPAID', poPaymentStatusMap) : null;
  const history = po ? poHistory(po, poDetail?.goodsReceivings ?? []) : [];
  const receiveLabel = goods && goods.received > 0 && goods.remaining > 0 ? `รับสินค้าที่เหลือ ${goods.remaining} ชิ้น` : 'รับสินค้า';

  const receivedChip = (item: POItem) => {
    const done = item.receivedQty >= item.quantity;
    const variant = done ? 'success' : item.receivedQty > 0 ? 'warning' : 'secondary';
    const qc = qcByItem.get(item.id);
    return (
      <div className="flex flex-col items-end gap-1">
        <Badge variant={variant} appearance="light" className="tabular-nums">
          {item.receivedQty} / {item.quantity}
        </Badge>
        {qc && qc.qcPending > 0 && (
          <Badge variant="warning" appearance="light" className="text-[10px]">
            รอถ่ายรูป {qc.qcPending}
          </Badge>
        )}
        {qc && qc.inStock > 0 && (
          <Badge variant="success" appearance="light" className="text-[10px]">
            เข้าสต็อก {qc.inStock}
          </Badge>
        )}
      </div>
    );
  };

  return (
    <div ref={overlayRef} className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-2 sm:p-8 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label="รายละเอียดใบสั่งซื้อ">
      <div className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-4rem)] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-background shadow-2xl">
        {/* Sticky header: number + the two states that matter, side by side; ปิด (X / Esc) on the right */}
        <div className="sticky top-0 z-10 flex shrink-0 items-center gap-3 border-b bg-background/95 px-4 sm:px-6 py-4 backdrop-blur-xs">
          {po && statusCfg && payCfg ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <h2 className="min-w-0 max-w-full font-mono text-lg font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{po.poNumber}</h2>
              <Badge variant={statusCfg.variant} appearance={statusCfg.appearance}>{statusCfg.label}</Badge>
              <Badge variant={payCfg.variant} appearance={payCfg.appearance}>{payCfg.label}</Badge>
            </div>
          ) : (
            <div className="flex-1" />
          )}
          <button data-ui-control="button" data-ui-icon="true"
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            title="ปิด (Esc)"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        {po && goods && pay && due && (
          <>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
              {closedShort && (
                <div role="status" className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning-strong">
                  <PackageX className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <div className="min-w-0 leading-snug">
                    <div className="font-semibold">
                      ปิดใบ รับไม่ครบ — รับ {goods.received} / {goods.total} ชิ้น · ไม่รับอีก {goods.remaining} ชิ้น
                    </div>
                    <div className="mt-0.5 text-xs">
                      {po.closeReason && <span>เหตุผล: {po.closeReason} · </span>}
                      {po.closedBy && <span>โดย {staffDisplayName(po.closedBy)} · </span>}
                      {po.closedAt && <span>{formatDateTime(po.closedAt)} · </span>}
                      ของที่มาทีหลังต้องเปิดใบใหม่ · จ่ายได้ไม่เกินมูลค่าของที่รับจริง
                    </div>
                  </div>
                </div>
              )}
              {/* Supplier + the four facts */}
              <section className={cardCls} aria-label="สรุปใบสั่งซื้อ">
                <div className="mb-4 flex flex-col items-start justify-between gap-4 border-b border-border/50 pb-4 sm:flex-row">
                  <div className="min-w-0">
                    <div className={cn(labelCls, 'mb-1')}>ผู้จัดจำหน่าย</div>
                    <div className="text-base font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{po.supplier.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-snug text-muted-foreground">
                      {po.supplier.contactName && <span>{po.supplier.contactName}</span>}
                      {po.supplier.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="size-3.5" aria-hidden />
                          {po.supplier.phone}
                        </span>
                      )}
                      {po.supplier.hasVat ? (
                        <Badge variant="info" appearance="light">VAT 7%</Badge>
                      ) : (
                        <Badge variant="secondary" appearance="light">ไม่มี VAT</Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                    <span className={labelCls}>ยอดสุทธิ</span>
                    <span className="font-mono text-xl font-semibold tabular-nums text-foreground">{money(pay.net)} บาท</span>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                  <div>
                    <dt className={labelCls}>วันที่สั่ง</dt>
                    <dd className="leading-snug text-foreground">{formatDateShort(po.orderDate)}</dd>
                  </div>
                  <div>
                    <dt className={labelCls}>คาดว่าจะได้รับ</dt>
                    <dd className="leading-snug text-foreground">{po.expectedDate ? formatDateShort(po.expectedDate) : '-'}</dd>
                  </div>
                  <div>
                    <dt className={labelCls}>ครบกำหนดชำระ</dt>
                    <dd className={cn('leading-snug', due.overdue ? 'font-semibold text-destructive' : 'text-foreground')}>
                      {po.dueDate ? formatDateMedium(po.dueDate) : '-'}
                      {due.overdue && ' (เลยกำหนด!)'}
                    </dd>
                  </div>
                  <div>
                    <dt className={labelCls}>ผู้สร้าง</dt>
                    <dd className="leading-snug text-foreground">{staffDisplayName(po.createdBy)}</dd>
                  </div>
                </dl>
              </section>

              {/* Two independent tracks: goods and money */}
              <div className="grid gap-5 sm:grid-cols-2">
                <section className={cn(cardCls, 'flex flex-col gap-3')} aria-label="ความคืบหน้าการรับสินค้า">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className={cn('flex size-8 items-center justify-center rounded-lg', goods.remaining === 0 && goods.total > 0 ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning-strong')}>
                        <Truck className="size-4.5" aria-hidden />
                      </div>
                      <span className="text-sm font-semibold text-foreground">รับสินค้า</span>
                    </div>
                    {receivable && (
                      <button data-ui-control="button" type="button" onClick={() => openReceiveModal(po)} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                        รับสินค้า
                      </button>
                    )}
                  </div>
                  <div>
                    <div className={cn(labelCls, 'mb-0.5')}>รับแล้ว</div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-2xl font-semibold tabular-nums text-foreground" data-testid="goods-progress">
                        {goods.received} / {goods.total}
                      </span>
                      <span className="text-sm text-muted-foreground">ชิ้น</span>
                    </div>
                  </div>
                  <ProgressBar pct={goods.pct} tone={goods.remaining === 0 && goods.total > 0 ? 'success' : 'warning'} />
                  <p className="text-xs leading-snug text-muted-foreground">
                    {closedShort
                      ? `ปิดใบแล้ว รับไม่ครบ · ไม่รับอีก ${goods.remaining} ชิ้น`
                      : goods.total > 0 && goods.remaining === 0
                      ? 'รับครบแล้ว'
                      : goods.received === 0
                        ? `ยังไม่ได้รับของ${po.expectedDate ? ` · คาดว่าจะได้รับ ${formatDateShort(po.expectedDate)}` : ''}`
                        : `เหลืออีก ${goods.remaining} ชิ้น${po.expectedDate ? ` · คาดว่าจะได้รับ ${formatDateShort(po.expectedDate)}` : ''}`}
                  </p>
                </section>

                <section className={cn(cardCls, 'flex flex-col gap-3')} aria-label="ความคืบหน้าการจ่ายเงิน">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className={cn('flex size-8 items-center justify-center rounded-lg', pay.pct >= 100 ? 'bg-success/10 text-success' : pay.pct > 0 ? 'bg-warning/10 text-warning-strong' : 'bg-destructive/10 text-destructive')}>
                        <Coins className="size-4.5" aria-hidden />
                      </div>
                      <span className="text-sm font-semibold text-foreground">การจ่ายเงิน</span>
                    </div>
                    {!cancelled && canRecordPayments && (
                      <button data-ui-control="button" type="button" onClick={() => openPaymentModal(po)} className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent">
                        บันทึกการจ่าย
                      </button>
                    )}
                  </div>
                  <div className={cn('grid gap-3', paySummary ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1')}>
                    <div>
                      <div className={cn(labelCls, 'mb-0.5')}>จ่ายแล้ว</div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-2xl font-semibold tabular-nums text-foreground" data-testid="paid-progress">{money(pay.paid)}</span>
                        <span className="text-sm text-muted-foreground">/ {money(pay.cap)} บาท</span>
                      </div>
                      {closedShort && paySummary && (
                        <div className="text-xs leading-snug text-muted-foreground">เพดาน = ของที่รับจริง · ยอดสุทธิใบ {money(pay.net)}</div>
                      )}
                    </div>
                    {paySummary && (
                      <>
                        <div>
                          <div className={cn(labelCls, 'mb-0.5')}>เจ้าหนี้คงเหลือ</div>
                          <div className={cn('font-mono text-lg font-semibold tabular-nums', Number(paySummary.payableOutstanding) > 0 ? 'text-destructive' : 'text-foreground')} data-testid="payable-outstanding">{money(paySummary.payableOutstanding)}</div>
                          <div className="text-xs leading-snug text-muted-foreground">จากรายการรับของในสมุดบัญชี</div>
                        </div>
                        <div>
                          <div className={cn(labelCls, 'mb-0.5')}>มัดจำค้าง</div>
                          <div className={cn('font-mono text-lg font-semibold tabular-nums', Number(paySummary.depositOutstanding) > 0 ? 'text-warning-strong' : 'text-foreground')} data-testid="deposit-outstanding">{money(paySummary.depositOutstanding)}</div>
                          <div className="text-xs leading-snug text-muted-foreground">หักเข้าเจ้าหนี้อัตโนมัติตอนรับของ</div>
                        </div>
                        <div>
                          <div className={cn(labelCls, 'mb-0.5')}>จ่ายได้อีกไม่เกิน</div>
                          <div className="font-mono text-lg font-semibold tabular-nums text-foreground">{money(paySummary.remainingOnPo)}</div>
                          <div className="text-xs leading-snug text-muted-foreground">{closedShort ? 'ของที่รับจริง − จ่ายแล้ว' : 'ยอดสุทธิ − จ่ายแล้ว'}</div>
                        </div>
                      </>
                    )}
                  </div>
                  <ProgressBar pct={pay.pct} tone="success" />
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-snug text-muted-foreground">
                    <Badge variant={payCfg!.variant} appearance={payCfg!.appearance}>{payCfg!.label}</Badge>
                    {pay.remaining > 0 && <span>คงค้าง {money(pay.remaining)} บาท</span>}
                    {po.dueDate && (
                      <span className={cn(due.overdue && 'font-semibold text-destructive')}>
                        · ครบกำหนด {formatDateMedium(po.dueDate)}
                        {due.text && ` (${due.text})`}
                      </span>
                    )}
                    {po.paymentMethod && <span>· {paymentMethodLabels[po.paymentMethod] ?? po.paymentMethod}</span>}
                  </p>
                  {paymentsData && paymentsData.payments.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <ScreenTable className="w-full min-w-160 border-collapse text-sm" aria-label="รายการจ่ายเงิน">
                        <thead className="bg-muted/50">
                          <tr>
                            <th className={thCls}>วันที่</th>
                            <th className={thCls}>รายการ</th>
                            <th className={cn(thCls, 'text-right')}>จำนวน</th>
                            <th className={thCls}>จ่ายจาก</th>
                            <th className={thCls}>สลิป</th>
                            <th className={thCls}>ผู้บันทึก</th>
                            <th className={thCls}>รายการบัญชี</th>
                            <th className={thCls}></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {paymentsData.payments.map((payment) => {
                            const voided = !!payment.voidedAt;
                            const voidable = !voided && (payment.kind === 'DEPOSIT' || payment.kind === 'SETTLEMENT');
                            return (
                              <tr key={payment.id} className={cn(voided && 'text-muted-foreground', payment.kind === 'DEPOSIT_APPLIED' && 'bg-muted/30')} aria-label={`รายการจ่าย ${PAYMENT_KIND_LABEL[payment.kind]} ${money(payment.amount)}`}>
                                <td className={cn(tdCls, 'font-mono text-xs tabular-nums')}>{formatDateShort(payment.paidAt)}</td>
                                <td className={tdCls}>
                                  <div className={cn('font-semibold leading-snug', voided && 'line-through')}>{PAYMENT_KIND_LABEL[payment.kind]}</div>
                                  {(payment.note || payment.reference) && (
                                    <div className="text-xs leading-snug text-muted-foreground">{[payment.reference, payment.note].filter(Boolean).join(' · ')}</div>
                                  )}
                                  {voided && <div className="text-xs leading-snug text-destructive">ยกเลิก: {payment.voidReason}{payment.reversalJournalEntryNo ? ` · กลับรายการ ${payment.reversalJournalEntryNo}` : ''}</div>}
                                </td>
                                <td className={cn(tdCls, 'text-right font-mono tabular-nums', voided && 'line-through')}>{money(payment.amount)}</td>
                                <td className={cn(tdCls, 'text-xs')}>{payment.bankAccountCode ? (supplierPaymentAccount(payment.bankAccountCode)?.label ?? payment.bankAccountCode) : '—'}</td>
                                <td className={tdCls}>{payment.slipUrl ? <button type="button" onClick={() => openSlip(payment.slipUrl!)} className="text-sm text-primary hover:underline">ดูสลิป</button> : <span className="text-muted-foreground">—</span>}</td>
                                <td className={cn(tdCls, 'text-xs')}>{staffDisplayName(payment.createdBy) || (payment.kind === 'DEPOSIT_APPLIED' ? 'ระบบ' : '—')}</td>
                                <td className={cn(tdCls, 'font-mono text-xs')}>{payment.journalEntryNo ?? '—'}</td>
                                <td className={cn(tdCls, 'text-right')}>
                                  {voidable && canVoidPayments && onVoidPayment ? (
                                    <button data-ui-control="button" type="button" onClick={() => onVoidPayment(po, payment)} className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-destructive transition-colors hover:bg-destructive/5">
                                      ยกเลิกรายการ
                                    </button>
                                  ) : voidable ? null : (
                                    <span className="text-xs text-muted-foreground">{voided ? '' : 'ยกเลิกไม่ได้'}</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </ScreenTable>
                    </div>
                  )}
                  {paymentsData && paymentsData.payments.length === 0 && Number(paymentsData.legacyPaidAmount) > 0 && (
                    <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs leading-snug text-warning-strong">
                      ยอดจ่าย {money(paymentsData.legacyPaidAmount)} บาทที่กรอกไว้ก่อนมีเมนูจ่ายเงิน (ก่อน 10/2569) ไม่ได้ลงบัญชี —{' '}
                      {canRecordPayments
                        ? 'บันทึกใหม่ผ่านปุ่ม "บันทึกการจ่าย" ถ้าต้องการให้เข้าสมุดบัญชี'
                        : 'เจ้าของกิจการหรือผู้จัดการสาขาบันทึกใหม่ผ่านปุ่ม "บันทึกการจ่าย" ได้ถ้าต้องการให้เข้าสมุดบัญชี'}
                    </p>
                  )}
                  {paymentsData && (
                    <p className="text-xs leading-snug text-muted-foreground">
                      ช่อง "จ่ายแล้ว" = ผลรวมของรายการจ่ายที่ลงบัญชีแล้ว แก้มือไม่ได้ · รายการที่บันทึกผิดให้ยกเลิกรายการ (เจ้าของ) แล้วบันทึกใหม่
                    </p>
                  )}
                  {po.paymentNotes && !paymentsData && <p className="text-xs leading-snug text-muted-foreground">บันทึกการจ่าย: {po.paymentNotes}</p>}
                </section>
              </div>

              {/* Items — the same columns the purchase wizard shows, plus รับแล้ว */}
              <section className={cardCls} aria-label="รายการสินค้า">
                <CardHeader icon={<Package className="size-4.5" aria-hidden />} tone="bg-warning/10 text-warning-strong" title="รายการสินค้า" sub={`${po.items.length} รายการ · ${goods.total} ชิ้น`} />
                <div className="overflow-x-auto rounded-lg border border-border">
                  <ScreenTable className="w-full min-w-180 table-fixed border-collapse text-sm">
                    <colgroup>
                      <col className="w-8" />
                      <col />
                      <col className="w-18" />
                      <col className="w-21" />
                      <col className="w-26" />
                      <col className="w-16" />
                      <col className="w-23" />
                      <col className="w-25" />
                      <col className="w-23" />
                    </colgroup>
                    <thead className="bg-muted/50">
                      <tr>
                        <th className={thCls}>#</th>
                        <th className={thCls}>รุ่น</th>
                        <th className={thCls}>สภาพ</th>
                        <th className={thCls}>ความจุ</th>
                        <th className={thCls}>สี</th>
                        <th className={cn(thCls, 'text-right')}>จำนวน</th>
                        <th className={cn(thCls, 'text-right')}>ราคา/ชิ้น</th>
                        <th className={cn(thCls, 'text-right')}>รับแล้ว</th>
                        <th className={cn(thCls, 'text-right')}>รวม</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {po.items.map((item, idx) => (
                        <tr key={item.id} className={cn(isAccessory(item) && 'bg-primary/5')} aria-label={`รายการ #${idx + 1}`}>
                          <td className={cn(tdCls, 'text-xs tabular-nums text-muted-foreground')}>{idx + 1}</td>
                          {isAccessory(item) ? (
                            <>
                              <td className={tdCls}>
                                <div className="font-semibold leading-snug text-foreground">{accessoryTitle(item)}</div>
                                <div className="text-xs leading-snug text-primary">อุปกรณ์เสริม</div>
                              </td>
                              <td className={tdCls} colSpan={3}>
                                <span className="text-foreground">{accessoryFor(item) ?? '-'}</span>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className={tdCls}>
                                <div className="truncate font-semibold leading-snug text-foreground">{item.model}</div>
                                <div className="text-xs leading-snug text-muted-foreground">{item.brand}</div>
                              </td>
                              <td className={tdCls}>{itemCondition(item)}</td>
                              <td className={tdCls}>{item.storage || '-'}</td>
                              <td className={tdCls}>{colorDisplayName(item.color) || '-'}</td>
                            </>
                          )}
                          <td className={cn(tdCls, 'text-right tabular-nums')}>{item.quantity}</td>
                          <td className={cn(tdCls, 'text-right font-mono tabular-nums')}>{money(item.unitPrice)}</td>
                          <td className={cn(tdCls, 'text-right')}>{receivedChip(item)}</td>
                          <td className={cn(tdCls, 'text-right font-mono font-semibold tabular-nums')}>{money(item.quantity * Number(item.unitPrice))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </ScreenTable>
                </div>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <span className="pt-0.5 text-sm text-muted-foreground">รวม {po.items.length} รายการ · {goods.total} ชิ้น</span>
                  <div className="w-full space-y-1.5 text-sm sm:w-80">
                    {Number(po.vatAmount) > 0 ? (
                      <>
                        <div className="flex justify-between"><span className="text-muted-foreground">มูลค่าสินค้า (ก่อน VAT 7%)</span><span className="tabular-nums">{money(po.totalAmount)} บาท</span></div>
                        {Number(po.discount) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">ส่วนลด (ก่อน VAT 7%)</span><span className="tabular-nums text-destructive">-{money(po.discount)} บาท</span></div>}
                        <div className="flex justify-between"><span className="text-muted-foreground">VAT 7%</span><span className="tabular-nums">{money(po.vatAmount)} บาท</span></div>
                        {Number(po.discountAfterVat) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">ส่วนลด (หลัง VAT 7%)</span><span className="tabular-nums text-destructive">-{money(po.discountAfterVat)} บาท</span></div>}
                      </>
                    ) : (
                      <>
                        <div className="flex justify-between"><span className="text-muted-foreground">ยอดรวมสินค้า</span><span className="tabular-nums">{money(po.totalAmount)} บาท</span></div>
                        {Number(po.discount) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">ส่วนลด</span><span className="tabular-nums text-destructive">-{money(po.discount)} บาท</span></div>}
                      </>
                    )}
                    <div className="flex justify-between border-t border-border/50 pt-1.5 font-semibold"><span>ยอดสุทธิ</span><span className="font-mono tabular-nums" data-testid="net-amount">{money(pay.net)} บาท</span></div>
                  </div>
                </div>
              </section>

              {/* One line of history: created / ordered / every goods receiving / cancel */}
              <section className={cardCls} aria-label="ประวัติ">
                <CardHeader icon={<History className="size-4.5" aria-hidden />} tone="bg-info/10 text-info" title="ประวัติ" sub="ทุกอย่างที่เกิดกับใบนี้ เรียงล่าสุดขึ้นก่อน" />
                <ol className="flex flex-col">
                  {history.map((ev, i) => {
                    const last = i === history.length - 1;
                    return (
                      <li key={ev.key} className={cn('grid grid-cols-[20px_minmax(0,1fr)] gap-3', !last && 'pb-4')}>
                        <div className="flex flex-col items-center">
                          <span className={cn('mt-1 size-3 shrink-0 rounded-full ring-[3px]', TONE_DOT[ev.tone])} aria-hidden />
                          {!last && <span className="mt-1.5 w-0.5 flex-1 bg-muted" aria-hidden />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-col items-start justify-between gap-1 sm:flex-row sm:items-center sm:gap-3">
                            <span className="min-w-0 text-sm font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{ev.title}</span>
                            <span className="text-xs tabular-nums text-muted-foreground sm:whitespace-nowrap">{ev.at ? formatDateTime(ev.at) : '-'}</span>
                          </div>
                          {(ev.by || ev.detail) && (
                            <div className="text-xs leading-snug text-muted-foreground">
                              {ev.by && `โดย ${ev.by}`}
                              {ev.by && ev.detail && ' · '}
                              {ev.detail}
                            </div>
                          )}
                          {ev.receiving && (
                            <div className="mt-1.5 space-y-1">
                              {supplierDocSummary(ev.receiving) && (
                                <div className="text-xs text-muted-foreground">เอกสารผู้จัดจำหน่าย: {supplierDocSummary(ev.receiving)}</div>
                              )}
                              {(() => {
                                // ก้อน 5 — สถานะใบกำกับภาษีของใบรับของ (ตัดสินด้วย util เดียวกับปุ่ม)
                                const b = taxInvoiceBadge(ev.receiving!, po.supplier.hasVat);
                                return (
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <Badge variant={b.variant} appearance="light">{b.text}</Badge>
                                    {ev.receiving!.taxInvoice?.source === 'LATER' && (
                                      <span className="text-muted-foreground">
                                        ใบกำกับ {ev.receiving!.taxInvoice.number} · ลงวันที่ {formatIsoDate(ev.receiving!.taxInvoice.date)} (บันทึกภายหลัง)
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                              {ev.receiving.items.map((ri) => (
                                <div key={ri.id} className="flex flex-wrap items-center gap-2 text-xs">
                                  <Badge variant={ri.status === 'PASS' ? 'success' : 'destructive'} appearance="light">{ri.status === 'PASS' ? "ผ่าน" : "ไม่ผ่าน"}</Badge>
                                  {ri.imeiSerial && <span className="font-mono text-muted-foreground">IMEI: {ri.imeiSerial}</span>}
                                  {ri.serialNumber && <span className="font-mono text-muted-foreground">SN: {ri.serialNumber}</span>}
                                  {canSeeInputVat(role) && ri.receivedVat != null && (
                                    <span className="font-mono tabular-nums text-muted-foreground">ภาษีซื้อ {formatNumberDecimal(ri.receivedVat, 2)} ฿</span>
                                  )}
                                  {ri.rejectReason && <span className="text-destructive">({ri.rejectReason})</span>}
                                </div>
                              ))}
                              {ev.receiving.notes && <div className="text-xs text-muted-foreground">หมายเหตุ: {ev.receiving.notes}</div>}
                              <button data-ui-control="button"
                                type="button"
                                onClick={() => navigate(`/purchase-orders/${po.id}/goods-receivings/${ev.receiving!.id}/print`)}
                                className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                                aria-label={`พิมพ์ใบรับของ ${ev.receiving.grNumber}`}
                              >
                                <Printer className="size-3.5" aria-hidden />
                                พิมพ์ใบรับของ
                              </button>
                              {(() => {
                                const action = taxInvoiceAction(ev.receiving!, po.supplier.hasVat, role);
                                return action && onRecordTaxInvoice ? (
                                  <button data-ui-control="button"
                                    type="button"
                                    onClick={() => onRecordTaxInvoice(po, ev.receiving!)}
                                    className="mt-1 ml-2 inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                                  >
                                    {action === 'EDIT' ? 'แก้ใบกำกับภาษี' : 'บันทึกใบกำกับภาษี'}
                                  </button>
                                ) : null;
                              })()}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {history.length === 1 && !cancelled && (
                  <p className="mt-3 rounded-lg bg-muted/50 px-3 py-2.5 text-xs leading-snug text-muted-foreground">
                    {readOnly
                      ? 'ถัดไป: เจ้าของกิจการหรือผู้จัดการสาขารับสินค้าเมื่อของมาถึง และบันทึกการจ่ายเมื่อโอนให้ผู้ขาย — จะขึ้นเป็นรายการในนี้เอง'
                      : 'ถัดไป: รับสินค้าเมื่อของมาถึง · บันทึกการจ่ายเมื่อโอนให้ผู้ขาย — จะขึ้นเป็นรายการในนี้เอง'}
                  </p>
                )}
              </section>

              {po.notes && (
                <section className={cardCls} aria-label="หมายเหตุ">
                  <CardHeader icon={<PencilLine className="size-4.5" aria-hidden />} tone="bg-warning/10 text-warning-strong" title="หมายเหตุ" sub="ติดไปกับใบสั่งซื้อ" />
                  <p className="text-sm leading-relaxed text-foreground">{po.notes}</p>
                </section>
              )}

              {po.attachments && po.attachments.length > 0 && (
                <section className={cardCls} aria-label="เอกสารแนบ">
                  <CardHeader icon={<Paperclip className="size-4.5" aria-hidden />} tone="bg-primary/10 text-primary" title="เอกสารแนบ" sub={`${po.attachments.length} ไฟล์`} />
                  <div className="flex flex-wrap gap-2">
                    {po.attachments.map((att, idx) =>
                      att.startsWith('data:image') ? (
                        <a key={idx} href={att} target="_blank" rel="noopener noreferrer">
                          <img src={att} alt={`สลิป ${idx + 1}`} className="size-20 rounded-lg border object-cover transition-opacity hover:opacity-80" />
                        </a>
                      ) : (
                        <a key={idx} href={att} target="_blank" rel="noopener noreferrer" className="block max-w-50 truncate text-xs text-primary hover:underline">
                          {att}
                        </a>
                      ),
                    )}
                  </div>
                </section>
              )}
            </div>

            {(cancellable || closableShort || receivable || (!cancelled && canRecordPayments)) && (
              <div className="sticky bottom-0 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-4 sm:px-6 py-4 backdrop-blur-xs">
                <div className="flex flex-wrap items-center gap-1">
                  {cancellable && (
                    <button data-ui-control="button" type="button" onClick={() => onCancel!(po)} className="min-h-11 rounded-lg px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10">
                      ยกเลิก PO
                    </button>
                  )}
                  {closableShort && (
                    <button data-ui-control="button" type="button" onClick={() => onCloseShort!(po)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-warning-strong transition-colors hover:bg-warning/10">
                      <PackageX className="size-4" aria-hidden />
                      ปิดใบ รับไม่ครบ
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {!cancelled && canRecordPayments && (
                    <button data-ui-control="button" type="button" onClick={() => openPaymentModal(po)} className="min-h-11 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent">
                      บันทึกการจ่าย
                    </button>
                  )}
                  {receivable && (
                    <button data-ui-control="button" type="button" onClick={() => openReceiveModal(po)} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
                      <Truck className="size-4" aria-hidden />
                      {receiveLabel}
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
