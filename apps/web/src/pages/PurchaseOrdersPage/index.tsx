import { branchDraftKey } from './branch-draft';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import PageHeader from '@/components/ui/PageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { exportToExcel } from '@/utils/excel.util';
import { Plus, Download, Camera } from '@/lib/icons';
import { Link, useNavigate, useSearchParams } from 'react-router';
import api, { getErrorMessage } from '@/lib/api';
import { formatDateShort } from '@/utils/formatters';
import { usePurchaseOrdersData, usePoPayments, useSupplierLedger, useSupplierLedgerMovements } from './hooks/usePurchaseOrdersData';
import { todayIso } from './supplier-payment.util';
import { useAuth } from '@/contexts/AuthContext';
import { usePOForm } from './hooks/usePOForm';
import { useCreatePoWizard } from './hooks/useCreatePoWizard';
import { computePoTotals } from './poTotals';
import type { AccessorySku } from './po-catalog.util';
import { statusLabels, paymentStatusLabels } from './constants';
import { POListTab } from './components/POListTab';
import { AccountsPayableTab } from './components/AccountsPayableTab';
import { PurchasePage } from './components/PurchasePage';
import { PODetailModal } from './components/PODetailModal';
import { SupplierPaymentDialog, VoidSupplierPaymentDialog } from './components/SupplierPaymentDialog';
import TaxInvoiceDialog from './components/TaxInvoiceDialog';
import type { GoodsReceivingRecord, PODetail } from './types';
import { CancelPODialog } from './components/CancelPODialog';
import { ClosePOShortDialog } from './components/ClosePOShortDialog';
import { GoodsReceivingModal } from './components/GoodsReceivingModal';
import { PurchasingSummaryStrip } from './components/PurchasingSummaryStrip';
import type { SummaryFilterAction } from './summaryStrip';

export default function PurchaseOrdersPage() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const scope = [user?.id, params.get('stockDraftBranch'), params.get('status'), params.get('poId')];
  return <PurchaseOrdersWorkspace key={JSON.stringify(scope)} />;
}

function PurchaseOrdersWorkspace() {
  const resetFormRef = useRef<() => void>(() => {});
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const wizardClearRef = useRef<() => void>(() => {});
  const onCreateSuccess = useCallback(() => {
    resetFormRef.current();
    wizardClearRef.current();
  }, []);

  const [params, setParams] = useSearchParams();
  const data = usePurchaseOrdersData({ onCreateSuccess, initialStatus: params.get('status') === 'DRAFT' ? 'DRAFT' : '' });
  // ก้อน 2: สิทธิ์ตามคำตัดสินเจ้าของ 2026-10-05 — บันทึกจ่าย = เจ้าของ + ผู้จัดการสาขา · ยกเลิกรายการ = เจ้าของ
  const { user } = useAuth();
  // ก้อน 5 — ใบรับของที่กำลังบันทึก/แก้ใบกำกับภาษี (dialog เปิดเมื่อไม่ null)
  const [taxInvoiceTarget, setTaxInvoiceTarget] = useState<GoodsReceivingRecord | null>(null);
  const canRecordPayments = user?.role === 'OWNER' || user?.role === 'BRANCH_MANAGER';
  const canVoidPayments = user?.role === 'OWNER';
  // คำตัดสินเจ้าของ 2026-10-11: ผจก.การเงิน / ฝ่ายบัญชี เข้าหน้านี้แบบดูอย่างเดียว — สร้าง/สั่งซื้อ/รับสินค้า/ยกเลิก/จ่ายเงิน
  // เป็นของเจ้าของกิจการ + ผู้จัดการสาขา (@Roles('OWNER','BRANCH_MANAGER') ของ API ซึ่งตอบ 403 ให้สอง role นั้นอยู่แล้ว) ·
  // อนุมัติ/ปฏิเสธใบรออนุมัติเป็นของเจ้าของกิจการคนเดียว (@Roles('OWNER')) · บัญชียังบันทึกใบกำกับภาษีได้ตาม Q1 (คุมใน taxInvoiceAction)
  const canManagePO = user?.role === 'OWNER' || user?.role === 'BRANCH_MANAGER';
  const canApprovePO = user?.role === 'OWNER';
  const readOnly = !canManagePO;
  const poPayments = usePoPayments(
    data.selectedPO?.id ?? null,
    data.isDetailModalOpen || data.isPaymentDialogOpen || !!data.cancelTarget || !!data.closeShortTarget,
  );
  // แท็บเจ้าหนี้รายผู้จัดจำหน่าย (กระดาน 5) — ยอดจากสมุดบัญชี เลือกเดือน/ผู้จัดจำหน่ายได้
  const [ledgerMonth, setLedgerMonth] = useState(() => todayIso().slice(0, 7));
  const [ledgerSupplierId, setLedgerSupplierId] = useState<string | null>(null);
  const ledger = useSupplierLedger(ledgerMonth, data.activeTab === 'payable');
  const ledgerMovements = useSupplierLedgerMovements(data.activeTab === 'payable' ? ledgerSupplierId : null, ledgerMonth);
  const openPoFromLedger = async (poId: string) => {
    try {
      const { data: po } = await api.get(`/purchase-orders/${poId}`);
      data.setSelectedPO(po);
      data.setPODetail(po);
      data.setIsDetailModalOpen(true);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const linkedPoId = params.get('poId');
  const linkedPO = useQuery({
    queryKey: ['purchase-orders', 'document', linkedPoId],
    queryFn: async ({ signal }) => (await api.get<PODetail>('/purchase-orders/' + encodeURIComponent(linkedPoId!), { signal })).data,
    enabled: !!linkedPoId,
  });
  const { setSelectedPO, setPODetail, setIsDetailModalOpen } = data;
  useEffect(() => {
    if (linkedPO.data && linkedPoId) {
      setSelectedPO(linkedPO.data);
      setPODetail(linkedPO.data);
      setIsDetailModalOpen(true);
    }
  }, [linkedPoId, linkedPO.data, setSelectedPO, setPODetail, setIsDetailModalOpen]);
  const draftBranch = params.get('zone') === 'shop' && canManagePO ? params.get('stockDraftBranch') : null;
  const openedBranch = useRef('');
  const openCreate = data.setIsCreateModalOpen;
  const hasOpened = useRef(false);
  useEffect(()=>{
    if(data.isCreateModalOpen) hasOpened.current=true;
    else if(hasOpened.current && draftBranch) {
      hasOpened.current=false;
      resetFormRef.current();
      setParams(previous=>{const next=new URLSearchParams(previous);next.delete('stockDraftBranch');return next;},{replace:true});
    }
  },[data.isCreateModalOpen,draftBranch,setParams]);
  useEffect(() => {
    if (draftBranch && draftBranch !== openedBranch.current) { openCreate(true); openedBranch.current = draftBranch; }
    if (!draftBranch) openedBranch.current = '';
  }, [draftBranch, openCreate]);

  // ซื้อสินค้าเป็นหน้าเต็ม (คำสั่งเจ้าของ 3/12) อยู่ที่ ?purchase=new — ปุ่มย้อนกลับของเบราว์เซอร์ปิดหน้าซื้อสินค้า
  // แล้วกลับรายการใบสั่งซื้อ · ลิงก์ตรงเปิดหน้าซื้อสินค้าได้ (เฉพาะคนที่สร้างได้) · สองทิศจับเฉพาะตอนค่าเปลี่ยนจริง ไม่วนกันเอง
  const purchaseParam = params.get('purchase') === 'new';
  const prevPurchaseParam = useRef(false);
  useEffect(() => {
    const was = prevPurchaseParam.current;
    prevPurchaseParam.current = purchaseParam;
    if (was === purchaseParam) return;
    if (purchaseParam && !data.isCreateModalOpen && canManagePO) openCreate(true);
    else if (!purchaseParam && data.isCreateModalOpen) openCreate(false);
  }, [purchaseParam, data.isCreateModalOpen, canManagePO, openCreate]);
  const prevCreateOpen = useRef(data.isCreateModalOpen);
  useEffect(() => {
    const was = prevCreateOpen.current;
    prevCreateOpen.current = data.isCreateModalOpen;
    if (was === data.isCreateModalOpen) return;
    window.scrollTo({ top: 0 });
    // เปิด = เพิ่มประวัติหนึ่งขั้น (ย้อนกลับได้) · ปิดด้วยปุ่ม/บันทึกสำเร็จ = แทนที่ ไม่ทิ้งประวัติหน้าซื้อสินค้าค้าง
    if (data.isCreateModalOpen && !purchaseParam)
      setParams((previous) => {
        const next = new URLSearchParams(previous);
        next.set('purchase', 'new');
        return next;
      });
    else if (!data.isCreateModalOpen && purchaseParam)
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.delete('purchase');
          return next;
        },
        { replace: true },
      );
  }, [data.isCreateModalOpen, purchaseParam, setParams]);
  const poForm = usePOForm({
    accessBranchId: draftBranch ?? undefined,
    createMutation: data.createMutation,
    suppliers: data.suppliers,
  });

  // Keep ref in sync
  resetFormRef.current = poForm.resetForm;

  const wizard = useCreatePoWizard({
    isOpen: data.isCreateModalOpen,
    draftKey: draftBranch && user?.id ? branchDraftKey(user.id,draftBranch) : undefined,
    form: poForm.form,
    setForm: poForm.setForm,
    items: poForm.items,
    setItems: poForm.setItems,
    selectedSupplier: poForm.selectedSupplier,
  });

  const totals = computePoTotals({
    items: poForm.items,
    discount: poForm.form.discount,
    discountAfterVat: poForm.form.discountAfterVat,
    supplierHasVat: poForm.supplierHasVat,
  });

  wizardClearRef.current = wizard.clearDraft;

  // Accessory picker: re-order an existing SKU by name/code (stable identity — the picker
  // debounces on this function, so a new closure every render would refetch every render).
  const searchAccessorySkus = useCallback(async (search: string): Promise<AccessorySku[]> => {
    const res = await api.get('/products/accessory-skus', { params: { search } });
    return (res.data?.data ?? []) as AccessorySku[];
  }, []);

  // Supplier selection handler: invalidate + refetch suppliers-for-po so a newly-created
  // supplier appears in the array, then set supplierId. The selectedSupplier/VAT/payment-method
  // computation in usePOForm keys off form.supplierId against the (refetched) suppliers array
  // so it will resolve correctly on the next render after invalidation completes.
  const onSupplierSelect = useCallback(
    async ({ childId }: { childId: string }) => {
      // Invalidate and await refetch so the refetched suppliers array includes the chosen/newly-created supplier
      await queryClient.invalidateQueries({ queryKey: ['suppliers-for-po'] });
      // After invalidation the query will refetch; grab the updated list from the cache
      const cached = queryClient.getQueryData<{ data: typeof data.suppliers }>([
        'suppliers-for-po',
      ]);
      const updatedSuppliers = cached?.data ?? data.suppliers;
      const sup = updatedSuppliers.find((s) => s.id === childId);
      const defaultPm = sup?.paymentMethods?.find((pm) => pm.isDefault) ?? sup?.paymentMethods?.[0];
      poForm.setForm((f) => ({
        ...f,
        supplierId: childId,
        paymentMethod: defaultPm?.paymentMethod ?? f.paymentMethod,
      }));
    },
    [queryClient, data.suppliers, poForm],
  );

  const onSummaryCardClick = useCallback(
    (action: SummaryFilterAction) => {
      if ('panel' in action) {
        // /purchase-orders/qc เป็น route ของ OWNER/BM เท่านั้น — การ์ดถูกทำให้กดไม่ได้สำหรับ role อื่นอยู่แล้ว (PurchasingSummaryStrip) นี่คือตาข่าย
        if (!canManagePO) return;
        navigate('/purchase-orders/qc'); // รอถ่ายรูป → the photo queue page
        return;
      }
      if (action.tab === 'payable') {
        data.setActiveTab('payable');
        return;
      }
      data.setActiveTab('list');
      data.setStatusFilter(action.status);
      data.setOverdueOnly(action.overdueOnly);
    },
    [canManagePO, data, navigate],
  );

  return (
    <div>
      {data.isCreateModalOpen ? (
        <PurchasePage
          isOpen
          onClose={() => data.setIsCreateModalOpen(false)}
          confirmClose={(message, proceed) => data.setConfirmDialog({ open: true, message, action: proceed })}
          form={poForm.form}
          setForm={poForm.setForm}
          items={poForm.items}
          removeItem={poForm.removeItem}
          duplicateItem={poForm.duplicateItem}
          updateItem={poForm.updateItem}
          toggleModel={poForm.toggleModel}
          addCatalogItem={poForm.addCatalogItem}
          addAccessoryItem={poForm.addAccessoryItem}
          addExistingAccessoryItem={poForm.addExistingAccessoryItem}
          searchAccessorySkus={searchAccessorySkus}
          suppliers={data.suppliers}
          suppliersLoading={data.suppliersLoading}
          suppliersError={data.suppliersError}
          selectedSupplier={poForm.selectedSupplier}
          onSupplierSelect={onSupplierSelect}
          supplierHasVat={poForm.supplierHasVat}
          subtotal={poForm.subtotal}
          createMutation={data.createMutation}
          handleCreate={poForm.handleCreate}
          attachmentUrl={poForm.attachmentUrl}
          setAttachmentUrl={poForm.setAttachmentUrl}
          formAttachments={poForm.formAttachments}
          setFormAttachments={poForm.setFormAttachments}
          wizard={wizard}
          totals={totals}
          directReceiveMutation={data.directReceiveMutation}
        />
      ) : (
        <>
          <PageHeader
            title="ใบสั่งซื้อ (PO)"
            subtitle={readOnly ? 'ดูอย่างเดียว — สร้าง รับสินค้า และจ่ายเงินทำโดยเจ้าของกิจการหรือผู้จัดการสาขา' : 'จัดการการสั่งซื้อสินค้า'}
            action={
              <div className="flex gap-2">
                {/* /purchase-orders/qc เป็น route ของ OWNER/BM เท่านั้น — role ดูอย่างเดียวกดแล้วจะโดนเด้ง "ไม่มีสิทธิ์" */}
                {canManagePO && (data.summary?.waitingQc ?? 0) > 0 && (
                  <Link
                    to="/purchase-orders/qc"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-input rounded-lg hover:bg-muted transition-colors"
                  >
                    <Camera className="size-4" />
                    รอถ่ายรูป {data.summary?.waitingQc}
                  </Link>
                )}
                {data.pos.length > 0 && (
                  <button data-ui-control="button"
                    onClick={async () => {
                      try {
                        await exportToExcel({
                          columns: [
                            { header: 'เลข PO', key: 'poNumber', width: 15 },
                            { header: 'ผู้จัดจำหน่าย', key: 'supplier', width: 20 },
                            { header: 'วันที่สั่ง', key: 'orderDate', width: 15 },
                            { header: 'ยอดรวม', key: 'totalAmount', width: 15 },
                            { header: 'สถานะ', key: 'status', width: 15 },
                            { header: 'สถานะชำระเงิน', key: 'paymentStatus', width: 15 },
                          ],
                          data: data.pos.map((po) => ({
                            poNumber: po.poNumber,
                            supplier: po.supplier.name,
                            orderDate: formatDateShort(po.orderDate),
                            totalAmount: Number(po.netAmount).toLocaleString(),
                            status: statusLabels[po.status] || po.status,
                            paymentStatus: paymentStatusLabels[po.paymentStatus] || po.paymentStatus,
                          })),
                          sheetName: 'ใบสั่งซื้อ',
                          filename: `purchase_orders_${new Date().toISOString().slice(0, 10)}.xlsx`,
                        });
                        toast.success('ส่งออก Excel สำเร็จ');
                      } catch {
                        toast.error('ไม่สามารถส่งออก Excel ได้');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-input rounded-lg hover:bg-muted transition-colors"
                  >
                    <Download className="size-4" />
                    ส่งออก Excel
                  </button>
                )}
                {/* One entry for both ways in (owner 2026-09-06): the wizard asks "ของถึงแล้วหรือยัง" on step 1 */}
                {canManagePO && (
                  <button data-ui-control="button"
                    onClick={() => data.setIsCreateModalOpen(true)}
                    className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
                  >
                    <Plus className="inline size-4 align-text-bottom" aria-hidden="true" />{' '}ซื้อสินค้า
                  </button>
                )}
              </div>
            }
          />

          <PurchasingSummaryStrip summary={data.summary} onCardClick={onSummaryCardClick} readOnly={readOnly} />

          {/* Tabs */}
          <div className="flex max-w-full min-w-0 overflow-x-auto overflow-y-hidden gap-1 mb-5 border-b border-border/60">
            <button data-ui-control="button"
              onClick={() => data.setActiveTab('list')}
              className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:ring-inset focus-visible:ring-offset-0 ${data.activeTab === 'list' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              รายการ PO
            </button>
            <button data-ui-control="button"
              onClick={() => data.setActiveTab('payable')}
              className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:ring-inset focus-visible:ring-offset-0 ${data.activeTab === 'payable' ? 'border-destructive text-destructive' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              ยอดค้างชำระ ( ผู้จัดจำหน่าย )
              {ledger.data && Number(ledger.data.totals.closing) > 0 && (
                <span className="ml-1.5 px-2 py-0.5 rounded-full text-xs font-semibold bg-destructive/10 text-destructive dark:bg-destructive/15">
                  {(Number(ledger.data.totals.closing) || 0).toLocaleString()}
                </span>
              )}
            </button>
          </div>

          {data.activeTab === 'list' ? (
            <POListTab
              statusFilter={data.statusFilter}
              setStatusFilter={data.setStatusFilterAndResetOverdue}
              pos={data.pos}
              isLoading={data.isLoading}
              openDetailModal={data.openDetailModal}
              openReceiveModal={data.openReceiveModal}
              openPaymentModal={data.openPaymentModal}
              approveMutation={data.approveMutation}
              orderMutation={data.orderMutation}
              rejectPOMutation={data.rejectPOMutation}
              cancelMutation={data.cancelMutation}
              onCancelPO={data.openCancelDialog}
              setConfirmDialog={data.setConfirmDialog}
              suppliers={data.suppliers}
              overdueOnly={data.overdueOnly}
              setOverdueOnly={data.setOverdueOnly}
              readOnly={readOnly}
              canApprove={canApprovePO}
            />
      ) : (
            <AccountsPayableTab
              ledger={ledger.data}
              isLoading={ledger.isLoading}
              month={ledgerMonth}
              setMonth={(m) => {
                setLedgerMonth(m);
                setLedgerSupplierId(null);
              }}
              selectedSupplierId={ledgerSupplierId}
              onSelectSupplier={setLedgerSupplierId}
              movements={ledgerMovements.data}
              movementsLoading={ledgerMovements.isLoading}
              onOpenPo={openPoFromLedger}
              readOnly={readOnly}
            />
          )}
        </>
      )}

      {linkedPoId && linkedPO.isError && <div role="alert" className="flex items-center gap-2 py-3 text-sm">
        โหลดใบสั่งซื้อไม่ได้ <button className="min-h-11 text-primary" onClick={() => linkedPO.refetch()}>ลองใหม่</button>
      </div>}
      <PODetailModal
        isOpen={data.isDetailModalOpen}
        returnFocusKey={data.detailReturnFocusKey}
        onClose={() => {
          data.setIsDetailModalOpen(false);
          data.setPODetail(null);
          if (linkedPoId) setParams(previous => {
            const next = new URLSearchParams(previous);
            next.delete('poId');
            return next;
          }, { replace: true });
        }}
        selectedPO={data.selectedPO}
        poDetail={data.poDetail}
        openReceiveModal={data.openReceiveModal}
        openPaymentModal={data.openPaymentModal}
        paymentsData={poPayments.data ?? null}
        canRecordPayments={canRecordPayments}
        canVoidPayments={canVoidPayments}
        onVoidPayment={(po, payment) => {
          data.setSelectedPO(po);
          data.setVoidTarget(payment);
        }}
        onCancel={(po) => data.openCancelDialog(po)}
        onCloseShort={(po) => data.openCloseShortDialog(po)}
        role={user?.role}
        readOnly={readOnly}
        onRecordTaxInvoice={(po, receiving) => {
          data.setSelectedPO(po);
          setTaxInvoiceTarget(receiving);
        }}
      />

      <TaxInvoiceDialog
        open={!!taxInvoiceTarget}
        onClose={() => setTaxInvoiceTarget(null)}
        po={data.selectedPO}
        receiving={taxInvoiceTarget}
        onRecorded={async () => {
          // รีเฟรชใบที่เปิดอยู่ให้เห็นป้าย/ใบกำกับใหม่ แล้วให้ตารางโหลดใหม่
          if (data.selectedPO) {
            const { data: fresh } = await api.get(`/purchase-orders/${data.selectedPO.id}`);
            data.setSelectedPO(fresh);
            data.setPODetail(fresh);
          }
          queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
        }}
      />

      <SupplierPaymentDialog
        open={data.isPaymentDialogOpen}
        po={data.selectedPO}
        summary={poPayments.data?.summary ?? null}
        summaryLoading={poPayments.isLoading}
        pending={data.recordPaymentMutation.isPending}
        onClose={() => data.setIsPaymentDialogOpen(false)}
        onSubmit={(payload) => data.selectedPO && data.recordPaymentMutation.mutate({ poId: data.selectedPO.id, payload })}
      />

      <CancelPODialog
        open={!!data.cancelTarget}
        po={data.cancelTarget}
        summary={poPayments.data?.summary ?? null}
        summaryLoading={poPayments.isLoading}
        pending={data.cancelMutation.isPending}
        onClose={() => data.setCancelTarget(null)}
        onConfirm={(payload) =>
          data.cancelTarget &&
          data.cancelMutation.mutate(
            { id: data.cancelTarget.id, payload },
            {
              onSuccess: () => {
                data.setIsDetailModalOpen(false);
                data.setPODetail(null);
              },
            },
          )
        }
      />

      <ClosePOShortDialog
        open={!!data.closeShortTarget}
        po={data.closeShortTarget}
        summary={poPayments.data?.summary ?? null}
        summaryLoading={poPayments.isLoading}
        pending={data.closeShortMutation.isPending}
        onClose={() => data.setCloseShortTarget(null)}
        onConfirm={(payload) =>
          data.closeShortTarget &&
          data.closeShortMutation.mutate(
            { id: data.closeShortTarget.id, payload },
            {
              onSuccess: () => {
                data.setIsDetailModalOpen(false);
                data.setPODetail(null);
              },
            },
          )
        }
      />

      <VoidSupplierPaymentDialog
        open={!!data.voidTarget}
        payment={data.voidTarget}
        pending={data.voidPaymentMutation.isPending}
        onClose={() => data.setVoidTarget(null)}
        onConfirm={(reason) =>
          data.selectedPO && data.voidTarget && data.voidPaymentMutation.mutate({ poId: data.selectedPO.id, paymentId: data.voidTarget.id, reason })
        }
      />

      <GoodsReceivingModal
        isOpen={data.isReceiveModalOpen}
        onClose={() => {
          data.setIsReceiveModalOpen(false);
          data.setReceivingUnits([]);
          data.setReceivingNotes('');
        }}
        selectedPO={data.selectedPO}
        receivingUnits={data.receivingUnits}
        setReceivingUnits={data.setReceivingUnits}
        receivingNotes={data.receivingNotes}
        setReceivingNotes={data.setReceivingNotes}
        receivingSupplierDoc={data.receivingSupplierDoc}
        setReceivingSupplierDoc={data.setReceivingSupplierDoc}
        goodsReceivingMutation={data.goodsReceivingMutation}
        handleGoodsReceiving={data.handleGoodsReceiving}
        confirmClose={(proceed) =>
          data.setConfirmDialog({
            open: true,
            message: 'ปิดหน้ารับสินค้า? ข้อมูลที่กรอกไว้จะหายทั้งหมด',
            action: proceed,
          })
        }
      />

      <ConfirmDialog
        open={data.confirmDialog.open}
        onOpenChange={(open) => data.setConfirmDialog((prev) => ({ ...prev, open }))}
        description={data.confirmDialog.message}
        onConfirm={data.confirmDialog.action}
      />
    </div>
  );
}
