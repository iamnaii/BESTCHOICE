import { useState } from 'react';
import { colorDisplayName } from '@installment/shared';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import api, { getErrorMessage } from '@/lib/api';
import { PurchaseOrder, PODetail, ReceivingUnitForm, ApprovePOPayload, PoPaymentsResponse, RecordSupplierPaymentPayload, SupplierPayment, CancelPOPayload, ClosePOShortPayload, SupplierLedgerMovements, SupplierLedgerResponse } from '../types';
import { defaultChecklist } from '../constants';
import { buildReceivingItemData } from '../receiving-item';
import { receivingBlockers } from '../receiving-flow.util';
import { PurchasingSummary } from '../summaryStrip';
import { buildReceiveResultMessage } from '../receiveResultMessage';
import { defaultSupplierDoc, supplierDocPayload, type SupplierDocForm, type SupplierDocType } from '../supplier-doc.util';
import { emptyAnglePhotos } from '@/constants/photo-angles';

export function buildDirectReceiveItem(i: ReceivingUnitForm) {
  return {
    ...buildReceivingItemData(i),
    category: i.category || undefined,
    brand: i.brand || undefined,
    model: i.model || undefined,
    color: i.color || undefined,
    storage: i.storage || undefined,
    accessoryType: i.accessoryType || undefined,
    accessoryBrand: i.accessoryBrand || undefined,
    quantity: 1,
    unitPrice: Number(i.costPrice),
  };
}

/** Body of POST /purchase-orders/direct-receive as the modal assembles it (money fields from step 3). */
export interface DirectReceiveInput {
  supplierId: string;
  orderDate: string;
  notes?: string;
  items: ReceivingUnitForm[];
  discount?: number;
  discountAfterVat?: number;
  paymentStatus?: string;
  paymentMethod?: string;
  paidAmount?: number;
  paymentNotes?: string;
  attachments?: string[];
  /** ข3 — เอกสารจากผู้จัดจำหน่าย (`supplierDocPayload`) */
  supplierDocType: SupplierDocType;
  supplierDocNumber?: string;
  supplierDocDate?: string;
}

export function usePurchaseOrdersData(options?: { onCreateSuccess?: () => void; initialStatus?: string }) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState(options?.initialStatus ?? '');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [detailReturnFocusKey, setDetailReturnFocusKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'list' | 'payable'>('list');
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    message: string;
    action: () => void;
  }>({ open: false, message: '', action: () => {} });
  // ก้อน 2 (2026-10-05): หน้าต่างบันทึกการจ่ายใหม่ + รายการที่กำลังจะยกเลิก
  const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<SupplierPayment | null>(null);
  /** ใบที่กำลังจะยกเลิก — กล่องถามผลมัดจำ (กระดาน 4) */
  const [cancelTarget, setCancelTarget] = useState<PurchaseOrder | null>(null);
  /** ใบที่กำลังจะปิดใบ รับไม่ครบ (2026-10-11) — กล่องเหตุผล + ผลมัดจำ */
  const [closeShortTarget, setCloseShortTarget] = useState<PurchaseOrder | null>(null);
  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null);
  const [poDetail, setPODetail] = useState<PODetail | null>(null);
  const [receivingUnits, setReceivingUnits] = useState<ReceivingUnitForm[]>([]);
  const [receivingNotes, setReceivingNotes] = useState('');
  const [receivingSupplierDoc, setReceivingSupplierDoc] = useState<SupplierDocForm>(() => defaultSupplierDoc(false));

  const {
    data: suppliersRes,
    isLoading: suppliersLoading,
    isError: suppliersError,
  } = useQuery<{
    data: {
      id: string;
      name: string;
      contactName: string | null;
      hasVat: boolean;
      paymentMethods: {
        paymentMethod: string;
        bankName?: string;
        bankAccountName?: string;
        bankAccountNumber?: string;
        creditTermDays?: number;
        isDefault: boolean;
      }[];
    }[];
  }>({
    queryKey: ['suppliers-for-po'],
    queryFn: async () => (await api.get('/suppliers?limit=200&isActive=true')).data,
    retry: 2,
  });
  const suppliers = suppliersRes?.data || [];

  const { data: summaryRes } = useQuery<{ data?: PurchasingSummary } | PurchasingSummary>({
    queryKey: ['purchase-orders-summary'],
    queryFn: async () => (await api.get('/purchase-orders/summary')).data,
    // Stale-while-refresh so the strip stays snappy; counts are compute-on-read and cheap.
    staleTime: 30_000,
    retry: 1,
  });
  // Backend returns the bare object; tolerate a { data } envelope defensively.
  const summary: PurchasingSummary | undefined = summaryRes
    ? 'pendingApproval' in summaryRes
      ? summaryRes
      : (summaryRes as { data?: PurchasingSummary }).data
    : undefined;

  const { data: pos = [], isLoading } = useQuery<PurchaseOrder[]>({
    queryKey: ['purchase-orders', statusFilter],
    queryFn: async () => {
      const params = statusFilter ? `?status=${statusFilter}` : '';
      const res = await api.get(`/purchase-orders${params}`);
      return Array.isArray(res.data) ? res.data : (res.data?.data ?? []);
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => api.post('/purchase-orders', data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
      // The OWNER's own PO is ordered at once (no self-approval); a branch manager's waits.
      toast.success(
        res?.data?.status === 'ORDERED'
          ? 'สร้างใบสั่งซื้อและสั่งซื้อแล้ว (สถานะ: สั่งซื้อแล้ว)'
          : 'สร้างใบสั่งซื้อสำเร็จ (สถานะ: รออนุมัติ)',
      );
      setIsCreateModalOpen(false);
      options?.onCreateSuccess?.();
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  // Approve = order (+ the payment made on the spot) — one request, one toast.
  const approveMutation = useMutation({
    mutationFn: async ({ id, ...body }: ApprovePOPayload) => api.post(`/purchase-orders/${id}/approve`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
      queryClient.invalidateQueries({ queryKey: ['accounts-payable'] });
      toast.success('อนุมัติและสั่งซื้อ PO สำเร็จ');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const orderMutation = useMutation({
    mutationFn: async (id: string) => api.post(`/purchase-orders/${id}/order`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
      toast.success('สั่งซื้อ PO สำเร็จ (สถานะ: สั่งซื้อแล้ว)');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const rejectPOMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      api.post(`/purchase-orders/${id}/reject`, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
      toast.success('ปฏิเสธ PO สำเร็จ');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  // ก้อน 2: ใบที่มีมัดจำค้างต้องส่งผล (ได้คืน/ไม่ได้คืน) — API ลงบัญชีปิดมัดจำใน tx เดียวกับยกเลิก
  const cancelMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload?: CancelPOPayload }) =>
      api.post(`/purchase-orders/${id}/cancel`, payload ?? {}),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
      queryClient.invalidateQueries({ queryKey: ['accounts-payable'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-ledger'] });
      queryClient.invalidateQueries({ queryKey: ['po-payments', vars.id] });
      const body = (res?.data?.data ?? res?.data ?? {}) as { depositClosed?: { depositOutstanding?: string } | null };
      toast.success(
        body.depositClosed
          ? `ยกเลิก PO สำเร็จ · ปิดมัดจำ ${Number(body.depositClosed.depositOutstanding ?? 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาทลงบัญชีแล้ว`
          : 'ยกเลิก PO สำเร็จ',
      );
      setCancelTarget(null);
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  // ปิดใบ รับไม่ครบ (2026-10-11): เหตุผลบังคับ · มัดจำค้างปิดใน tx เดียวกันแบบยกเลิก · ใบหลุดจากการ์ดรับบางส่วน/เลยกำหนดเอง
  const closeShortMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: ClosePOShortPayload }) =>
      api.post(`/purchase-orders/${id}/close-short`, payload),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
      queryClient.invalidateQueries({ queryKey: ['accounts-payable'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-ledger'] });
      queryClient.invalidateQueries({ queryKey: ['po-payments', vars.id] });
      queryClient.invalidateQueries({ queryKey: ['todos'] });
      const body = (res?.data?.data ?? res?.data ?? {}) as { unreceivedQty?: number; depositClosed?: { depositOutstanding?: string } | null };
      const parts = [`ปิดใบ รับไม่ครบ สำเร็จ${typeof body.unreceivedQty === 'number' ? ` · ไม่รับอีก ${body.unreceivedQty} ชิ้น` : ''}`];
      if (body.depositClosed) {
        parts.push(`ปิดมัดจำ ${Number(body.depositClosed.depositOutstanding ?? 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาทลงบัญชีแล้ว`);
      }
      toast.success(parts.join(' · '));
      setCloseShortTarget(null);
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const goodsReceivingMutation = useMutation({
    mutationFn: async ({
      poId,
      items,
      notes,
      supplierDoc,
    }: {
      poId: string;
      items: ReceivingUnitForm[];
      notes: string;
      supplierDoc: SupplierDocForm;
    }) =>
      api.post(`/purchase-orders/${poId}/goods-receiving`, {
        items: items.map((i) => ({
          poItemId: i.poItemId,
          ...buildReceivingItemData(i),
        })),
        notes: notes || undefined,
        ...supplierDocPayload(supplierDoc),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
      toast.success(buildReceiveResultMessage(res.data));
      setIsReceiveModalOpen(false);
      setIsDetailModalOpen(false);
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const directReceiveMutation = useMutation({
    mutationFn: async ({
      supplierId,
      orderDate,
      notes,
      items,
      ...money
    }: DirectReceiveInput) =>
      api.post('/purchase-orders/direct-receive', {
        supplierId,
        orderDate,
        notes: notes || undefined,
        items: items.map(buildDirectReceiveItem),
        // step 3 สรุป + จ่ายเงิน (2026-09-06) — same money math as a normal PO on the API
        discount: money.discount,
        discountAfterVat: money.discountAfterVat,
        paymentStatus: money.paymentStatus,
        paymentMethod: money.paymentMethod,
        paidAmount: money.paidAmount,
        paymentNotes: money.paymentNotes,
        attachments: money.attachments,
        supplierDocType: money.supplierDocType,
        supplierDocNumber: money.supplierDocNumber,
        supplierDocDate: money.supplierDocDate,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
      queryClient.invalidateQueries({ queryKey: ['accounts-payable'] });
      toast.success(buildReceiveResultMessage(res.data));
      // the receive mode lives in the same ซื้อสินค้า wizard as a PO — close + reset it the same way
      setIsCreateModalOpen(false);
      options?.onCreateSuccess?.();
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  // ก้อน 2: ทุกการจ่ายผ่าน POST :id/payments (ลงบัญชีทันที) — เส้นทาง PATCH :id/payment เดิมถูกปิด (410)
  const refreshSelectedDetail = (poId: string) => {
    api
      .get(`/purchase-orders/${poId}`)
      .then(({ data }) => {
        setPODetail(data);
        setSelectedPO(data);
      })
      .catch(() => {
        /* detail will refresh on next open */
      });
  };
  const invalidateAfterPayment = (poId: string) => {
    queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    queryClient.invalidateQueries({ queryKey: ['purchase-orders-summary'] });
      queryClient.invalidateQueries({queryKey:['low-stock-dashboard']});
    queryClient.invalidateQueries({ queryKey: ['accounts-payable'] });
    queryClient.invalidateQueries({ queryKey: ['supplier-ledger'] });
    queryClient.invalidateQueries({ queryKey: ['po-payments', poId] });
  };

  const recordPaymentMutation = useMutation({
    mutationFn: async ({ poId, payload }: { poId: string; payload: RecordSupplierPaymentPayload }) =>
      api.post(`/purchase-orders/${poId}/payments`, payload),
    onSuccess: (res, vars) => {
      invalidateAfterPayment(vars.poId);
      const body = (res?.data?.data ?? res?.data ?? {}) as { payments?: { kind: string; amount: string }[]; periodClosed?: boolean };
      const kinds = (body.payments ?? []).map((p) => (p.kind === 'DEPOSIT' ? 'มัดจำ' : 'ชำระค่าสินค้า') + ` ${Number(p.amount).toLocaleString('th-TH', { minimumFractionDigits: 2 })}`).join(' + ');
      toast.success(
        `บันทึกการจ่ายและลงบัญชีแล้ว${kinds ? ` · ${kinds}` : ''}` +
          (body.periodClosed ? ' · งวดของวันโอนปิดแล้ว ลงวันที่วันนี้แทนและแจ้งฝ่ายบัญชี' : ''),
      );
      setIsPaymentDialogOpen(false);
      refreshSelectedDetail(vars.poId);
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const voidPaymentMutation = useMutation({
    mutationFn: async ({ poId, paymentId, reason }: { poId: string; paymentId: string; reason: string }) =>
      api.post(`/purchase-orders/${poId}/payments/${paymentId}/void`, { reason }),
    onSuccess: (_res, vars) => {
      invalidateAfterPayment(vars.poId);
      toast.success('ยกเลิกรายการจ่ายและกลับรายการบัญชีแล้ว');
      setVoidTarget(null);
      refreshSelectedDetail(vars.poId);
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const setStatusFilterAndResetOverdue = (value: string) => {
    setStatusFilter(value);
    setOverdueOnly(false);
  };

  const openDetailModal = async (po: PurchaseOrder) => {
    // Table cell renderers can remount on this state update; retain the logical opener.
    const active = document.activeElement;
    setDetailReturnFocusKey(active instanceof HTMLElement ? active.dataset.poDetailTrigger ?? null : null);
    setSelectedPO(po);
    setPODetail(null);
    setIsDetailModalOpen(true);
    try {
      const { data } = await api.get(`/purchase-orders/${po.id}`);
      setPODetail(data);
      setSelectedPO(data);
    } catch {
      setPODetail(null);
    }
  };

  const openReceiveModal = async (po: PurchaseOrder) => {
    setSelectedPO(po);
    setReceivingNotes('');
    // ข3 ข้อ 4: จด VAT = ใบกำกับภาษี · ไม่จด = ใบส่งของ / ใบแจ้งหนี้ (เปลี่ยนได้)
    setReceivingSupplierDoc(defaultSupplierDoc(po.supplier.hasVat));

    // Fetch all pricing templates and match on client side — both selling prices (2026-09-07)
    const pricingCache = new Map<string, { cash: string; installment: string }>();
    try {
      const { data: templates } = await api.get('/pricing-templates');
      if (Array.isArray(templates)) {
        for (const t of templates) {
          const key = `${(t.brand || '').toLowerCase()}|${(t.model || '').toLowerCase()}|${(t.storage || '').toLowerCase()}|${(t.category || '').toUpperCase()}`;
          const cash = Number(t.cashPrice) > 0 ? String(Number(t.cashPrice)) : '';
          const installment = Number(t.installmentBestchoicePrice) > 0 ? String(Number(t.installmentBestchoicePrice)) : '';
          if (cash || installment) pricingCache.set(key, { cash, installment });
        }
      }
    } catch {
      /* failed to fetch pricing templates */
    }

    const units: ReceivingUnitForm[] = [];
    for (const item of po.items) {
      const remaining = item.quantity - item.receivedQty;
      const isAccessory = item.category === 'ACCESSORY';
      const isCharger = isAccessory && item.accessoryType === 'ชุดชาร์จ';
      const nameParts = isAccessory
        ? isCharger
          ? [item.accessoryType, item.accessoryBrand, item.model].filter(Boolean)
          : [
              item.accessoryType,
              item.accessoryBrand,
              item.model ? `สำหรับ ${item.model}` : '',
            ].filter(Boolean)
        : [item.brand, item.model, colorDisplayName(item.color), item.storage].filter(Boolean);

      // Try to find matching pricing template (with storage, then without)
      let defaults = { cash: '', installment: '' };
      if (!isAccessory && item.brand && item.model) {
        const category = (item.category || 'PHONE_NEW').toUpperCase();
        const key = `${item.brand.toLowerCase()}|${item.model.toLowerCase()}|${(item.storage || '').toLowerCase()}|${category}`;
        // Fallback: try without storage
        const keyNoStorage = `${item.brand.toLowerCase()}|${item.model.toLowerCase()}||${category}`;
        defaults = pricingCache.get(key) ?? (item.storage ? pricingCache.get(keyNoStorage) : undefined) ?? defaults;
      }

      for (let i = 0; i < remaining; i++) {
        units.push({
          poItemId: item.id,
          label: `${nameParts.join(' ')} #${item.receivedQty + i + 1}`,
          category: item.category || '',
          // the device screen repeats the ordering facts (สภาพ · ความจุ · สี · ราคาสั่งซื้อ)
          brand: item.brand || '',
          model: item.model || '',
          color: item.color || '',
          storage: item.storage || '',
          accessoryType: item.accessoryType || '',
          accessoryBrand: item.accessoryBrand || '',
          imeiSerial: '',
          serialNumber: '',
          // phones wait for an explicit ผ่าน/ไม่ผ่าน; an accessory line is counted, so it starts received
          status: isAccessory ? 'PASS' : '',
          rejectReason: '',
          defectReason: '',
          batteryHealth: '',
          warrantyExpired: false,
          warrantyExpireDate: '',
          hasBox: true,
          checklist: defaultChecklist.map((c) => ({ ...c, passed: true, note: '' })),
          sellingPrice: defaults.cash,
          installmentPrice: defaults.installment,
          photos: [],
          anglePhotos: emptyAnglePhotos(),
          costPrice: Number(item.unitPrice) > 0 ? String(Number(item.unitPrice)) : '',
        });
      }
    }
    setReceivingUnits(units);
    setIsReceiveModalOpen(true);
  };

  const openPaymentModal = (po: PurchaseOrder) => {
    setSelectedPO(po);
    setIsPaymentDialogOpen(true);
  };
  const openCancelDialog = (po: PurchaseOrder) => {
    setSelectedPO(po);
    setCancelTarget(po);
  };
  const openCloseShortDialog = (po: PurchaseOrder) => {
    setSelectedPO(po);
    setCloseShortTarget(po);
  };

  const updateReceivingUnit = (idx: number, field: string, value: string) => {
    const newUnits = [...receivingUnits];
    const boolFields = ['hasBox', 'warrantyExpired'];
    const parsed = boolFields.includes(field) ? value === 'true' : value;
    newUnits[idx] = { ...newUnits[idx], [field]: parsed };
    setReceivingUnits(newUnits);
  };

  const updateChecklist = (
    unitIdx: number,
    checkIdx: number,
    field: 'passed' | 'note',
    value: boolean | string,
  ) => {
    const newUnits = [...receivingUnits];
    const newChecklist = [...newUnits[unitIdx].checklist];
    newChecklist[checkIdx] = { ...newChecklist[checkIdx], [field]: value };
    newUnits[unitIdx] = { ...newUnits[unitIdx], checklist: newChecklist };
    setReceivingUnits(newUnits);
  };

  /** ยืนยันรับสินค้า — the summary's confirm button (no form submit any more, 2026-09-07). */
  const handleGoodsReceiving = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedPO) return;

    if (receivingUnits.length === 0) {
      toast.error('ไม่มีรายการที่รอรับสินค้า');
      return;
    }

    // the same rules the device screens enforce, re-checked here in case a row was edited from the summary
    const blocker = receivingBlockers(receivingUnits)[0];
    if (blocker) {
      toast.error(`ชิ้นที่ ${blocker.idx + 1}: ${blocker.message}`);
      return;
    }

    goodsReceivingMutation.mutate({
      poId: selectedPO.id,
      items: receivingUnits,
      notes: receivingNotes,
      supplierDoc: receivingSupplierDoc,
    });
  };

  return {
    // Queries
    suppliers,
    suppliersLoading,
    suppliersError,
    pos,
    isLoading,
    summary,
    // Mutations
    createMutation,
    approveMutation,
    orderMutation,
    rejectPOMutation,
    cancelMutation,
    closeShortMutation,
    goodsReceivingMutation,
    directReceiveMutation,
    recordPaymentMutation,
    voidPaymentMutation,
    // State
    statusFilter,
    setStatusFilter,
    overdueOnly,
    setOverdueOnly,
    setStatusFilterAndResetOverdue,
    activeTab,
    setActiveTab,
    isCreateModalOpen,
    setIsCreateModalOpen,
    isDetailModalOpen,
    detailReturnFocusKey,
    setIsDetailModalOpen,
    isReceiveModalOpen,
    setIsReceiveModalOpen,
    isPaymentDialogOpen,
    setIsPaymentDialogOpen,
    voidTarget,
    setVoidTarget,
    cancelTarget,
    setCancelTarget,
    closeShortTarget,
    setCloseShortTarget,
    confirmDialog,
    setConfirmDialog,
    selectedPO,
    setSelectedPO,
    poDetail,
    setPODetail,
    receivingUnits,
    setReceivingUnits,
    receivingNotes,
    setReceivingNotes,
    receivingSupplierDoc,
    setReceivingSupplierDoc,
    // Actions
    openDetailModal,
    openReceiveModal,
    openPaymentModal,
    openCancelDialog,
    openCloseShortDialog,
    updateReceivingUnit,
    updateChecklist,
    handleGoodsReceiving,
  };
}

/** รายการจ่ายเงิน + ฐานะจากสมุดบัญชีของใบสั่งซื้อ (`GET /purchase-orders/:id/payments`) — หน้ารายละเอียดและหน้าต่างจ่ายเงินใช้ร่วมกัน */
export function usePoPayments(poId: string | null, enabled = true) {
  return useQuery<PoPaymentsResponse>({
    queryKey: ['po-payments', poId],
    queryFn: async () => {
      const res = await api.get(`/purchase-orders/${poId}/payments`);
      return (res.data?.summary ? res.data : res.data?.data) as PoPaymentsResponse;
    },
    enabled: !!poId && enabled,
    staleTime: 5_000,
  });
}

/** เจ้าหนี้รายผู้จัดจำหน่ายจากสมุดบัญชี (`GET /purchase-orders/payables/ledger?month=YYYY-MM`) — แท็บยอดค้างชำระ */
export function useSupplierLedger(month: string, enabled = true) {
  return useQuery<SupplierLedgerResponse>({
    queryKey: ['supplier-ledger', month],
    queryFn: async () => {
      const res = await api.get(`/purchase-orders/payables/ledger`, { params: { month } });
      return (res.data?.suppliers ? res.data : res.data?.data) as SupplierLedgerResponse;
    },
    enabled,
    staleTime: 10_000,
  });
}

/** รายการเคลื่อนไหวของผู้จัดจำหน่ายรายเดียวในเดือน */
export function useSupplierLedgerMovements(supplierId: string | null, month: string) {
  return useQuery<SupplierLedgerMovements>({
    queryKey: ['supplier-ledger', month, supplierId],
    queryFn: async () => {
      const res = await api.get(`/purchase-orders/payables/ledger/${supplierId}`, { params: { month } });
      return (res.data?.rows ? res.data : res.data?.data) as SupplierLedgerMovements;
    },
    enabled: !!supplierId,
    staleTime: 10_000,
  });
}
