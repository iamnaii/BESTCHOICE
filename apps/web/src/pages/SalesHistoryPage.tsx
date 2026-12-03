import { NativeSelect } from '@/components/ui/native-select';
import { Combobox } from '@/components/ui/combobox';
import { BookingSaleReceipt, type BookingSaleReceiptData } from '@/components/sales/BookingSaleReceipt';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { invalidateSalesQueries } from '@/lib/invalidate-sales-queries';
import { computeDefaultTimeRange, formatThaiDateTime, toBangkokDateString, toBangkokExpiryInstant } from '@/lib/date';
import { createExportGuard, ExportError, fetchExportSnapshot, type ExportSnapshot } from '@/lib/fetch-export-pages';
import { useState, useMemo, useEffect, useRef } from 'react';
import {
  alignWarrantyTermsDays,
  colorDisplayName,
  staffDisplayName,
  type TradeInCreditSnapshot,
} from '@installment/shared';
import {
  DeviceDisclosureSummary,
  deviceOriginLabel,
  type DeviceDisclosureInfo,
  WarrantyTermsDetails,
} from '@/components/product/DeviceDisclosureSummary';
import SaleReceiptActions from '@/components/sales/SaleReceiptActions';
import { hasSaleReceipt } from '@/components/sales/saleReceipt';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { exportToExcel, type ExcelColumn } from '@/utils/excel.util';
import { toast } from 'sonner';
import api, { getErrorMessage } from '@/lib/api';
import { useDebounce } from '@/hooks/useDebounce';
import { useAuth } from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import DataTable, { type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/button';
import QueryBoundary from '@/components/QueryBoundary';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getStatusBadgeProps, saleTypeMap, contractStatusMap } from '@/lib/status-badges';
import { Download, RotateCcw, Ban, Info, Package } from '@/lib/icons';
import { formatDateShort, formatDateTime, formatNumberDecimal } from '@/utils/formatters';
import ThaiDateInput from '@/components/ui/ThaiDateInput';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Textarea } from '@/components/ui/textarea';
import { Switch, SwitchWrapper } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { voidGate, type VoidGate } from './sales-history/void-gate';

/** ตรงกับ `VoidSaleDto.reason` ฝั่ง API (MinLength 10) — กันยิงคำขอที่ 400 แน่ ๆ */
const VOID_REASON_MIN = 10;

interface Sale {
  reportSource?: string;
  earnedAmount?: string;
  giftCostSnapshot?: string | null;
  profit?: string | null;
  pendingTransfer?: string | null;
  costPriceSnapshot?: string | null;
  receiptBreakdown?: BookingSaleReceiptData | null;
  tradeInCreditSnapshot?: TradeInCreditSnapshot | null;
  productDisclosure?: DeviceDisclosureInfo | null;
  id: string;
  saleNumber: string;
  saleType: string;
  sellingPrice: string;
  discount: string;
  netAmount: string;
  paymentMethod: string;
  /** เงินที่รับจริงของใบขาย — บิลจ่ายผสมมีหลายแถว (สมุดเงินหน้าร้าน) */
  shopTenders?: { method: string; amount: string | number; reference: string | null; seq: number }[];
  amountReceived: string | null;
  downPaymentAmount: string | null;
  financeCompany: string | null;
  financeRefNumber: string | null;
  financeAmount: string | null;
  notes: string | null;
  createdAt: string;
  /** เวลาที่ยกเลิก (void = soft delete) — null = ใบยังใช้อยู่ */
  deletedAt?: string | null;
  voidReason?: string | null;
  voidedBy?: { id: string; name: string; nickname?: string | null } | null;
  /** PR 5 — ใบขายที่ถูกสลับเครื่องจากเคสเปลี่ยนรุ่นเดิมขายสด (ยกเลิกใบขายไม่ได้อีก) */
  exchangeCase?: { id: string; caseNumber: string; approvedAt: string | null; deviceImei: string | null } | null;
  customer: { id: string; name: string; phone: string };
  product: {
    id: string;
    name: string;
    brand: string;
    model: string;
    /** แบบ ข — ช่องสินค้า "รุ่น · ความจุ · สี" · บิล Tooltify ไม่มีสองช่องนี้ */
    storage?: string | null;
    color?: string | null;
    imeiSerial: string | null;
    serialNumber: string | null;
    costPrice?: string;
  };
  branch: { id: string; name: string };
  salesperson: { id: string; name: string; nickname?: string | null };
  contract: { id: string; contractNumber: string; status: string; monthlyPayment: string; totalMonths: number } | null;
}

interface SalesSummary {
  billCount?: number;
  totalAmount: number;
  totalDiscount: number;
  totalProfit: number | null;
  missingCostCount?: number | null;
  cashCount: number;
  cashAmount: number;
  installmentCount: number;
  installmentAmount: number;
  financeCount: number;
  financeAmount: number;
}

interface SalesResponse {
  data: Sale[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: SalesSummary;
}

const saleTypeLabels: Record<string, string> = {
  CASH: 'เงินสด',
  INSTALLMENT: 'ผ่อนร้าน',
  EXTERNAL_FINANCE: 'ไฟแนนซ์',
};

const paymentMethodLabels: Record<string, string> = {
  CASH: 'เงินสด',
  BANK_TRANSFER: 'โอนเงิน',
  QR_EWALLET: 'QR/E-Wallet',
};

/** วิธีรับของใบขาย: บิลจ่ายผสมแสดงทุกวิธี ("เงินสด + โอนเงิน") · ใบขายก่อนมีสมุดเงินหน้าร้านใช้ `paymentMethod` เดิม */
const saleMethodLabel = (sale: { paymentMethod: string; shopTenders?: { method: string }[] }): string => {
  const methods = sale.shopTenders?.length ? [...new Set(sale.shopTenders.map((t) => t.method))] : [sale.paymentMethod];
  return methods.filter(Boolean).map((m) => paymentMethodLabels[m] || m).join(' + ');
};

/**
 * แบบ ข — บรรทัดสินค้า: รุ่น (ไม่มียี่ห้อ · ไม่มีรุ่น = ชื่อสินค้า) · ความจุ · สี เฉพาะส่วนที่มี
 * สีอังกฤษต่อชื่อไทยในวงเล็บ ("Sierra Blue (สีฟ้า)") ผ่าน `colorDisplayName` ตัวเดียว
 */
function ProductModelLine({ product }: { product: Sale['product'] }) {
  const spec = [product.storage?.trim(), colorDisplayName(product.color)]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className="font-semibold leading-snug">
      {product.model?.trim() || product.name}
      {spec && <span className="font-normal text-muted-foreground"> · {spec}</span>}
    </span>
  );
}

const baht = (value: number) => `${value.toLocaleString()} ฿`;


export default function SalesHistoryPage() {
  useDocumentTitle('รายการขาย');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const saleId = searchParams.get('saleId');
  const saleOpenerId = useRef<string | null>(null);
  const saleListRegion = useRef<HTMLDivElement>(null);
  const openSale = (id: string) => setSearchParams(previous => {
    const next = new URLSearchParams(previous); next.set('saleId', id); return next;
  });
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';
  const isOwnerOrManager = user?.role === 'OWNER' || user?.role === 'BRANCH_MANAGER';

  const [today, setToday] = useState(() => toBangkokDateString());
  const staffDay = isOwner ? undefined : today;
  useEffect(() => {
    if (isOwner) return;
    const refreshDay = () => setToday(toBangkokDateString());
    const timer = window.setTimeout(refreshDay, Math.max(0, Date.parse(toBangkokExpiryInstant(today)) - Date.now()));
    window.addEventListener('focus', refreshDay);
    document.addEventListener('visibilitychange', refreshDay);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refreshDay);
      document.removeEventListener('visibilitychange', refreshDay);
    };
  }, [isOwner, today]);
  const saleDetail = useQuery<Sale>({
    queryKey: ['sale', saleId, user?.id, user?.role, user?.branchId, staffDay], enabled: !!user && !!saleId,
    queryFn: async () => (await api.get(`/sales/${encodeURIComponent(saleId!)}`)).data,
  });
  // Filter states
  const [saleTypeFilter, setSaleTypeFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [ownerStart, setStartDate] = useState(() => searchParams.get('startDate') ?? '');
  const [ownerEnd, setEndDate] = useState(() => searchParams.get('endDate') ?? '');
  const startDate = staffDay ?? ownerStart;
  const endDate = staffDay ?? ownerEnd;
  const [asOf, setAsOf] = useState(() => isOwner ? searchParams.get('asOf') ?? '' : '');
  const [ownerShopSales, setOwnerShopSales] = useState(() => isOwner && searchParams.get('ownerShopSales') === 'true');
  const [missingCost, setMissingCost] = useState(() => isOwner && searchParams.get('missingCost') === 'true');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('');
  const [salespersonFilter, setSalespersonFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState(() => isOwner ? searchParams.get('branchId') ?? '' : '');
  const [contractStatusFilter, setContractStatusFilter] = useState('');
  const [includeVoided, setIncludeVoided] = useState(false);
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(searchInput, 400);
  const limit = 20;
  const queryClient = useQueryClient();

  // Void dialog state
  const [selectedVoidSale, setVoidTarget] = useState<Sale | null>(null);
  const voidTarget = selectedVoidSale && (!staffDay || toBangkokDateString(new Date(selectedVoidSale.createdAt)) === staffDay) ? selectedVoidSale : null;
  const [voidReason, setVoidReason] = useState('');
  const voidReasonOk = voidReason.trim().length >= VOID_REASON_MIN;
  // ไดอะล็อกยกเลิกเปิดจากแผงรายละเอียด — ปิดแล้วโฟกัสกลับในแผง: ยกเลิกสำเร็จ = หัวแผง (ปุ่มหายไป) · ปิดเฉย ๆ = ปุ่มเดิม
  const voidButtonRef = useRef<HTMLButtonElement>(null);
  const saleSummaryRef = useRef<HTMLDivElement>(null);
  const voidSucceeded = useRef(false);

  useEffect(() => {
    setSearch(debouncedSearch);
  }, [debouncedSearch]);

  // Reset page when any filter changes
  useEffect(() => {
    setPage(1);
  }, [search, saleTypeFilter, startDate, endDate, paymentMethodFilter, salespersonFilter, branchFilter, contractStatusFilter, includeVoided, asOf, ownerShopSales, missingCost]);

  const buildParams = (targetPage = page, targetLimit = limit) => {
    const params = new URLSearchParams();
    if (isOwner) params.set('includeHistory','true');
    if (ownerShopSales) params.set('ownerShopSales', 'true');
    if (asOf) params.set('asOf', asOf);
    if (missingCost) params.set('missingCost', 'true');
    if (includeVoided) params.set('includeVoided', 'true');
    if (saleTypeFilter) params.set('saleType', saleTypeFilter);
    if (search) params.set('search', search);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (paymentMethodFilter) params.set('paymentMethod', paymentMethodFilter);
    if (salespersonFilter) params.set('salespersonId', salespersonFilter);
    if (branchFilter) params.set('branchId', branchFilter);
    if (contractStatusFilter) params.set('contractStatus', contractStatusFilter);
    params.set('page', String(targetPage));
    params.set('limit', String(targetLimit));
    return params;
  };

  const {
    data: salesData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<SalesResponse>({
    enabled: !!user,
    queryKey: ['sales-history', user?.id, user?.role, user?.branchId, saleTypeFilter, search, startDate, endDate, paymentMethodFilter, salespersonFilter, branchFilter, contractStatusFilter, includeVoided, asOf, ownerShopSales, missingCost, page],
    queryFn: async () => {
      const { data } = await api.get(`/sales?${buildParams()}`);
      return data;
    },
  });

  useEffect(() => {
    if (salesData && page > Math.max(1, salesData.totalPages)) setPage(Math.max(1, salesData.totalPages));
  }, [salesData, page]);
  const voidMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { data } = await api.post<{
        saleNumber: string;
        restoredProductIds: string[];
        reversalEntryNumbers: string[];
        /** D4 ส่วนที่ 2 — ค่าคอมที่จ่ายแล้วในเงินเดือนและถูกเรียกคืนจากใบนี้ (2 ตำแหน่ง · '0.00' = ไม่มี) */
        paidCommissionClawback?: string;
      }>(`/sales/${id}/void`, { reason });
      return data;
    },
    onSuccess: (data) => {
      toast.success(`ยกเลิกใบขาย ${data.saleNumber} แล้ว — คืนสินค้าเข้าสต็อก ${data.restoredProductIds.length} รายการ`);
      // Decision 6 — ยอดจริงอยู่ในคำตอบเท่านั้น (รายการใบขายไม่มีข้อมูลค่าคอม) ⇒ บอกใน toast แยก
      const clawedBack = parseFloat(data.paidCommissionClawback ?? '0') || 0;
      if (clawedBack > 0) {
        toast.info(`ค่าคอม ${formatNumberDecimal(clawedBack, 2)} บาทที่จ่ายแล้วจะหักคืนจากค่าคอมในเงินเดือนงวดถัดไป (ส่วนที่เกินค่าคอมงวดนั้นยกไปงวดต่อไป)`);
      }
      voidSucceeded.current = true;
      setVoidTarget(null);
      setVoidReason('');
      void invalidateSalesQueries(queryClient, 'sale-voided');
    },
    // ข้อความจาก server ชี้ทางออกของแต่ละด่านอยู่แล้ว — แสดงตรง ๆ ไม่เขียนทับ
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const openVoidDialog = (sale: Sale) => {
    setVoidReason('');
    setVoidTarget(sale);
  };
  // ด่านเดิมของปุ่มยกเลิก (voidGate) บนข้อมูลของแผง — สิทธิ์เดิม OWNER/BRANCH_MANAGER · บิล Tooltify ไม่มีแผง
  // ยกเลิกสำเร็จแล้วแต่แผงยังโหลดข้อมูลใหม่ไม่เสร็จ (ข้อมูลเดิมค้าง) — ปุ่มกดซ้ำไม่ได้
  const voidSettling =
    voidMutation.isSuccess &&
    voidMutation.variables?.id === saleDetail.data?.id &&
    !saleDetail.data?.deletedAt;
  const detailVoidGate: VoidGate =
    saleDetail.data && isOwnerOrManager && !saleDetail.data.reportSource
      ? voidGate(saleDetail.data)
      : { kind: 'none' };

  // Fetch salespersons for OWNER/BRANCH_MANAGER
  const { data: salespersons = [] } = useQuery<{ id: string; name: string; nickname?: string | null }[]>({
    queryKey: ['salespersons'],
    queryFn: async () => (await api.get('/sales/salespersons')).data,
    enabled: !!isOwnerOrManager,
  });

  // Fetch branches for OWNER
  const { data: branches = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ['branches'],
    queryFn: async () => (await api.get('/branches')).data,
    enabled: !!isOwner,
  });

  const summary = salesData?.summary;

  // Date shortcut buttons
  const setDateRange = (type: 'today' | 'week' | 'month' | 'last_month') => {
    const range = computeDefaultTimeRange(type === 'week' ? 'this_week' : type === 'month' ? 'this_month' : type);
    setAsOf('');
    setStartDate(range.startDate); setEndDate(range.endDate);
  };

  const clearFilters = () => {
    setAsOf('');
    setMissingCost(false);
    setOwnerShopSales(false);
    setSaleTypeFilter('');
    setSearchInput('');
    setSearch('');
    setStartDate('');
    setEndDate('');
    setPaymentMethodFilter('');
    setSalespersonFilter('');
    setBranchFilter('');
    setContractStatusFilter('');
    setIncludeVoided(false);
  };

  const hasActiveFilters = saleTypeFilter || search || (isOwner && (startDate || endDate)) || paymentMethodFilter || salespersonFilter || branchFilter || contractStatusFilter || includeVoided || asOf || missingCost || ownerShopSales;

  const [isExporting, setIsExporting] = useState(false);
  // Excel export
  const exportExcel = async () => {
    const assertCurrent = createExportGuard();
    try {
      setIsExporting(true);
      toast.loading('กำลังสร้างไฟล์ Excel...', { id: 'excel-export' });
      const snapshot = await fetchExportSnapshot<Sale>(async () =>
        (await api.get<ExportSnapshot<Sale>>(`/sales/export?${buildParams(1, 50)}`, { timeout: 65_000 })).data, assertCurrent);
      const allRows = snapshot.data;

      const baseCols: ExcelColumn[] = [
        { header: 'ใบจองต้นทาง', key: 'bookingNumber', width: 20 },
        { header: 'มัดจำที่รับไว้แล้ว', key: 'bookingDeposit', width: 18 },
        { header: 'วิธีรับมัดจำ', key: 'bookingDepositMethod', width: 18 },
        { header: 'รับเพิ่มเมื่อขาย', key: 'bookingBalance', width: 18 },
        { header: 'วิธีรับยอดเพิ่ม', key: 'bookingBalanceMethod', width: 18 },
        { header: 'สถานะหลักฐานใบจอง', key: 'bookingEvidence', width: 24 },
        { header: 'เลขที่ขาย', key: 'saleNumber', width: 18 },
        { header: 'วันที่', key: 'date', width: 14 },
        { header: 'ข้อมูล ณ (เวลาไทย)', key: 'fetchedAt', width: 24 },
        { header: 'ประเภท', key: 'saleType', width: 12 },
        { header: 'ยี่ห้อ/รุ่น', key: 'product', width: 25 },
        { header: 'IMEI/SN', key: 'imei', width: 20 },
        { header: 'ลูกค้า', key: 'customer', width: 20 },
        { header: 'เบอร์โทร', key: 'phone', width: 14 },
        { header: 'ราคาขาย', key: 'sellingPrice', width: 14 },
        { header: 'ส่วนลด', key: 'discount', width: 12 },
        { header: 'ยอดสุทธิ', key: 'netAmount', width: 14 },
        { header: 'ยอดขายที่ทำได้', key: 'earnedAmount', width: 16 },
        { header: 'วิธีชำระ', key: 'paymentMethod', width: 14 },
        { header: 'เงินดาวน์', key: 'downPayment', width: 14 },
        { header: 'เงินสด/โอนสุทธิ (รายการเทิร์น)', key: 'tradeCash', width: 20 },
        { header: 'มูลค่าเครื่องเทิร์น', key: 'tradeBase', width: 18 },
        { header: 'โบนัสเทิร์น (รวมในส่วนลด)', key: 'tradeBonus', width: 22 },
        { header: 'ใบรับเครื่องเทิร์น', key: 'tradeVoucher', width: 22 },
        { header: 'ค่างวด', key: 'monthlyPayment', width: 14 },
        { header: 'จำนวนงวด', key: 'totalMonths', width: 10 },
        { header: 'เลขสัญญา', key: 'contractNumber', width: 18 },
        { header: 'สถานะสัญญา', key: 'contractStatus', width: 12 },
        { header: 'บริษัทไฟแนนซ์', key: 'financeCompany', width: 18 },
        { header: 'ยอดไฟแนนซ์', key: 'financeAmount', width: 14 },
        { header: 'เลขอ้างอิง', key: 'financeRef', width: 18 },
        { header: 'พนักงาน', key: 'salesperson', width: 16 },
        { header: 'สาขา', key: 'branch', width: 14 },
        { header: 'เครื่องไทย/นอก ณ วันขาย', key: 'deviceOrigin', width: 22 },
        { header: 'ประกันร้าน ณ วันขาย (วัน)', key: 'warrantyDays', width: 24 },
        { header: 'เงื่อนไขประกัน ณ วันขาย', key: 'warrantyTerms', width: 50 },
      ];

      if (isOwner) {
        baseCols.push(
          { header: 'ต้นทุนเครื่อง ณ วันขาย', key: 'costPrice', width: 14 },
          { header: 'ต้นทุนของแถม', key: 'giftCost', width: 14 },
          { header: 'กำไร', key: 'profit', width: 14 },
          { header: 'รอไฟแนนซ์โอน', key: 'pendingTransfer', width: 16 },
        );
      }
      // เปิดสวิตช์ = ไฟล์ปนใบยกเลิก ⇒ ต้องมีคอลัมน์แยกให้บัญชีเห็น; ปิดสวิตช์ = คอลัมน์เดิมทุกประการ
      if (includeVoided) {
        baseCols.push(
          { header: 'สถานะใบ', key: 'voidStatus', width: 12 },
          { header: 'ยกเลิกเมื่อ', key: 'voidedAt', width: 18 },
          { header: 'เหตุผลยกเลิก', key: 'voidReason', width: 30 },
          { header: 'ผู้ยกเลิก', key: 'voidedBy', width: 24 },
        );
      }

      const now = new Date();
      await exportToExcel({
        assertCurrent,
        columns: baseCols,
        data: allRows.map((s: Sale) => {
          const row: Record<string, unknown> = {
            saleNumber: s.saleNumber,
            bookingNumber: s.receiptBreakdown?.bookingNumber ?? '-',
            bookingDeposit: s.receiptBreakdown?.depositAmount != null ? Number(s.receiptBreakdown.depositAmount) : '-',
            bookingDepositMethod: paymentMethodLabels[s.receiptBreakdown?.depositMethod ?? ''] ?? '-',
            bookingBalance: s.receiptBreakdown?.additionalAmount != null ? Number(s.receiptBreakdown.additionalAmount) : '-',
            bookingBalanceMethod: paymentMethodLabels[s.receiptBreakdown?.additionalMethod ?? ''] ?? '-',
            bookingEvidence: s.receiptBreakdown ? s.receiptBreakdown.needsReview ? 'รอตรวจสอบหลักฐาน' : 'ครบถ้วน' : '-',

            fetchedAt: formatThaiDateTime(snapshot.asOf, 'Asia/Bangkok'),
            date: formatDateShort(s.createdAt),
            saleType: saleTypeLabels[s.saleType] || s.saleType,
            product: `${s.product.brand} ${s.product.model}`,
            deviceOrigin: s.productDisclosure ? deviceOriginLabel(s.productDisclosure.deviceOrigin) : 'ไม่มีข้อมูล ณ วันขาย',
            warrantyDays: s.productDisclosure?.shopWarrantyDays ?? '',
            // ข้อ 1 ตามวันประกัน ณ วันขาย (คำตัดสินเจ้าของ 3 ธ.ค. 2569) — ตรงกับคอลัมน์จำนวนวันข้าง ๆ
            warrantyTerms: s.productDisclosure?.warrantyTerms
              ? alignWarrantyTermsDays(s.productDisclosure.warrantyTerms, s.productDisclosure.shopWarrantyDays)
              : '',
            imei: s.product.imeiSerial || s.product.serialNumber || '-',
            customer: s.customer.name,
            phone: s.customer.phone,
            sellingPrice: Number(s.sellingPrice),
            discount: Number(s.discount),
            netAmount: Number(s.netAmount),
            earnedAmount: Number(s.earnedAmount ?? s.netAmount),
            paymentMethod: s.receiptBreakdown ? 'ดูรายละเอียดใบจอง' : saleMethodLabel(s) || '-',
            downPayment: !s.receiptBreakdown && s.downPaymentAmount != null ? Number(s.downPaymentAmount) : '-',
            tradeCash: s.tradeInCreditSnapshot ? Number(s.tradeInCreditSnapshot.cashDownAmount) : '-',
            tradeBase: s.tradeInCreditSnapshot ? Number(s.tradeInCreditSnapshot.baseAmount) : '-',
            tradeBonus: s.tradeInCreditSnapshot ? Number(s.tradeInCreditSnapshot.bonusAmount) : '-',
            tradeVoucher: s.tradeInCreditSnapshot?.voucherNumber ?? s.tradeInCreditSnapshot?.tradeInId ?? '-',
            monthlyPayment: s.contract ? Number(s.contract.monthlyPayment) : '-',
            totalMonths: s.contract?.totalMonths || '-',
            contractNumber: s.contract?.contractNumber || '-',
            contractStatus: s.contract ? (contractStatusMap[s.contract.status]?.label || s.contract.status) : '-',
            financeCompany: s.financeCompany || '-',
            financeAmount: s.financeAmount ? Number(s.financeAmount) : '-',
            financeRef: s.financeRefNumber || '-',
            salesperson: staffDisplayName(s.salesperson),
            branch: s.branch.name,
          };
          if (isOwner) {
            row.costPrice = s.costPriceSnapshot != null ? Number(s.costPriceSnapshot) : '-';
            row.giftCost = s.giftCostSnapshot == null ? '-' : Number(s.giftCostSnapshot);
            row.profit = s.profit == null ? '-' : Number(s.profit);
            row.pendingTransfer = s.pendingTransfer == null ? '-' : Number(s.pendingTransfer);
          }
          if (includeVoided) {
            row.voidStatus = s.deletedAt ? 'ยกเลิกแล้ว' : 'ใช้อยู่';
            row.voidedAt = s.deletedAt ? formatDateTime(s.deletedAt) : '-';
            row.voidReason = s.voidReason || '-';
            row.voidedBy = staffDisplayName(s.voidedBy) || '-';
          }
          return row;
        }),
        sheetName: 'ประวัติการขาย',
        filename: `ประวัติการขาย_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.xlsx`,
      });
      toast.success(`ดาวน์โหลดสำเร็จ (${allRows.length} รายการ)`, { id: 'excel-export' });
    } catch (error) {
      toast.error(error instanceof ExportError ? error.message : getErrorMessage(error), { id: 'excel-export' });
    } finally { setIsExporting(false); }
  };

  // แบบ ข (เจ้าของเคาะ 2 ธ.ค. 2569): แถวกระชับ — รวม 1104px (เผื่อจากกล่องตารางโซน shop 1120px ที่จอ 1440)
  // ปุ่มยกเลิกใบขายย้ายไปท้ายแผงรายละเอียดใบขาย (ไม่มีคอลัมน์ปุ่มในแถว)
  const columns = useMemo<Column<Sale>[]>(
    () => [
      {
        key: 'saleNumber',
        label: 'ใบขาย',
        width: '112px',
        render: (s: Sale) => (
          <div className="flex min-w-0 flex-col gap-0.5">
            {s.reportSource === 'TOOLTIFY' ? (
              <span className="break-all">
                {s.saleNumber}
                <small className="block text-muted-foreground">Tooltify</small>
              </span>
            ) : (
              <Link
                data-sale-id={s.id}
                to={`/sales?${new URLSearchParams({ ...Object.fromEntries(searchParams), saleId: s.id })}`}
                onClick={(event) => {
                  event.stopPropagation();
                  saleOpenerId.current = s.id;
                }}
                className={`break-all font-mono font-semibold hover:underline ${s.deletedAt ? 'text-muted-foreground line-through' : 'text-primary'}`}
              >
                {s.saleNumber}
              </Link>
            )}
            <span className="text-xs leading-snug text-muted-foreground tabular-nums">
              {formatDateTime(s.createdAt)}
            </span>
            {s.deletedAt && (
              <div className="mt-1 space-y-0.5 text-xs leading-snug">
                <Badge variant="destructive" size="sm">
                  ยกเลิกแล้ว
                </Badge>
                {s.voidReason && <div className="text-foreground">{s.voidReason}</div>}
                <div className="text-muted-foreground">
                  โดย {staffDisplayName(s.voidedBy) || '-'} · {formatDateTime(s.deletedAt)}
                </div>
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'product',
        label: 'สินค้า',
        width: '200px',
        render: (s: Sale) => (
          <div className="flex min-w-0 flex-col gap-0.5">
            <ProductModelLine product={s.product} />
            {(s.product.imeiSerial || s.product.serialNumber) && (
              <span className="break-all font-mono text-xs text-muted-foreground">
                {s.product.imeiSerial || s.product.serialNumber}
              </span>
            )}
            {s.exchangeCase && (
              <span className="block text-2xs text-muted-foreground leading-snug">
                เปลี่ยนเครื่อง{' '}
                {s.exchangeCase.approvedAt ? formatDateTime(s.exchangeCase.approvedAt) : '—'} · เดิม
                IMEI {s.exchangeCase.deviceImei ?? '—'}
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'customer',
        label: 'ลูกค้า',
        width: '140px',
        render: (s: Sale) =>
          s.reportSource ? (
            s.customer.name
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/customers/${s.customer.id}`);
              }}
              className="max-w-full text-left leading-snug hover:underline"
            >
              <div className="text-primary">{s.customer.name}</div>
              <div className="text-xs text-muted-foreground tabular-nums">{s.customer.phone}</div>
            </button>
          ),
      },
      {
        key: 'saleType',
        label: 'ประเภท',
        width: '80px',
        render: (s: Sale) => {
          if (s.reportSource && !saleTypeLabels[s.saleType])
            return <span>{s.saleType === 'MIXED' ? 'หลายประเภท' : 'อื่น ๆ'}</span>;
          const cfg = getStatusBadgeProps(s.saleType, saleTypeMap);
          return (
            <Badge variant={cfg.variant} appearance={cfg.appearance} size="sm">
              {cfg.label}
            </Badge>
          );
        },
      },
      {
        key: 'netAmount',
        label: 'ยอดขาย',
        width: '100px',
        align: 'right',
        className: 'tabular-nums',
        render: (s: Sale) => (
          <div>
            <div className="font-semibold">{baht(Number(s.earnedAmount ?? s.netAmount))}</div>
            {Number(s.discount) > 0 && (
              <div className="text-xs text-destructive">ลด {baht(Number(s.discount))}</div>
            )}
          </div>
        ),
      },
      // ต้นทุน / กำไร / รอไฟแนนซ์โอน — OWNER only
      ...(isOwner
        ? [
            {
              key: 'cost',
              label: 'ต้นทุน',
              width: '132px',
              align: 'right' as const,
              className: 'tabular-nums',
              // ตัวเลขเดียว = ต้นทุนเครื่อง + ต้นทุนของแถม · ของแถม 0 = ไม่มีบรรทัดแยก
              // ของแถม null = มีของแถมแต่ไม่ได้บันทึกต้นทุน ⇒ ตัวเลขเครื่องอย่างเดียว + บอกว่ายังไม่รวม
              render: (s: Sale) => {
                if (s.costPriceSnapshot == null) return '—';
                const device = Number(s.costPriceSnapshot);
                const gift = s.giftCostSnapshot == null ? null : Number(s.giftCostSnapshot);
                const subLine =
                  gift == null
                    ? `เครื่อง ${device.toLocaleString()} · ยังไม่รวมของแถม`
                    : gift > 0
                      ? `เครื่อง ${device.toLocaleString()} + แถม ${gift.toLocaleString()}`
                      : null;
                return (
                  <div className="flex flex-col gap-0.5">
                    <span>{baht(device + (gift ?? 0))}</span>
                    {subLine && (
                      <span className="text-xs leading-snug text-muted-foreground">{subLine}</span>
                    )}
                  </div>
                );
              },
            },
            {
              key: 'profit',
              label: 'กำไร',
              width: '92px',
              align: 'right' as const,
              className: 'tabular-nums',
              render: (s: Sale) => {
                if (s.profit == null)
                  return <span className="text-xs text-muted-foreground">-</span>;
                const profit = Number(s.profit);
                return (
                  <span
                    className={`font-semibold ${profit >= 0 ? 'text-success' : 'text-destructive'}`}
                  >
                    {profit >= 0 ? '+' : ''}
                    {profit.toLocaleString()} ฿
                  </span>
                );
              },
            },
            {
              key: 'pendingTransfer',
              label: 'รอไฟแนนซ์โอน',
              width: '112px',
              align: 'right' as const,
              className: 'tabular-nums',
              render: (s: Sale) =>
                s.pendingTransfer == null ? '—' : baht(Number(s.pendingTransfer)),
            },
          ]
        : []),
      {
        key: 'salesperson',
        label: 'ผู้ขาย',
        width: '136px',
        render: (s: Sale) => (
          <div className="flex min-w-0 flex-col gap-0.5 leading-snug">
            <span>{staffDisplayName(s.salesperson) || '—'}</span>
            <span className="text-xs text-muted-foreground">{s.branch?.name ?? '—'}</span>
          </div>
        ),
      },
    ],
    [navigate, searchParams, isOwner],
  );

  const inputClass = 'min-w-0 max-w-full px-3 py-2 border border-input rounded-lg text-sm bg-background';

  return (
    <div>
      <PageHeader title="รายการขาย" subtitle={isOwner ? "ยอดขายตามตัวกรอง แยกจากยอดเงินที่รับ" : "แสดงเฉพาะรายการขายวันนี้ตามเวลาไทย"} />

      {(asOf || missingCost || ownerShopSales) && <p className="mb-4 text-sm text-muted-foreground">
        {ownerShopSales && 'รายการขาย SHOP · '}{missingCost && 'เฉพาะบิลที่ขาดต้นทุน · '}{asOf && 'ตัดยอด ' + formatThaiDateTime(asOf, 'Asia/Bangkok')}
      </p>}

      {/* Summary Cards */}
      {summary && salesData && (
        <div className={`grid grid-cols-2 ${isOwner ? 'xl:grid-cols-5 [&>div:first-child]:max-xl:col-span-2' : 'xl:grid-cols-4'} gap-5 mb-6`}>
          <Card className="rounded-xl border border-border/50 bg-primary text-primary-foreground shadow-sm overflow-hidden">
            <div className="flex h-full">
              <div className="w-1 shrink-0 rounded-r-full bg-foreground/30" />
              <CardContent className="p-5 flex-1">
                <div className="text-2xs font-medium mb-2">ยอดขายที่ทำได้</div>
                <div className="text-xl font-bold tabular-nums">{summary.totalAmount.toLocaleString()} <span className="text-sm font-normal">฿</span></div>
                <div className="text-sm mt-1">{(summary.billCount ?? salesData.total).toLocaleString()} ใบ</div>
                {summary.totalDiscount > 0 && <div className="text-xs text-destructive mt-1">ส่วนลดรวม {summary.totalDiscount.toLocaleString()} ฿</div>}
              </CardContent>
            </div>
          </Card>
          <Card className="rounded-xl border border-border/50 bg-card shadow-sm overflow-hidden hover:shadow-card-hover transition-all">
            <div className="flex h-full">
              <div className="w-1 shrink-0 rounded-r-full bg-success" />
              <CardContent className="p-5 flex-1">
                <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">เงินสด</div>
                <div className="text-xl font-bold tabular-nums text-success">{summary.cashAmount.toLocaleString()} ฿</div>
                <div className="text-sm text-success mt-1 tabular-nums">{summary.cashCount} ใบ</div>
              </CardContent>
            </div>
          </Card>
          <Card className="rounded-xl border border-border/50 bg-card shadow-sm overflow-hidden hover:shadow-card-hover transition-all">
            <div className="flex h-full">
              <div className="w-1 shrink-0 rounded-r-full bg-primary" />
              <CardContent className="p-5 flex-1">
                <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ผ่อนร้าน</div>
                <div className="text-xl font-bold tabular-nums text-primary">{summary.installmentAmount.toLocaleString()} ฿</div>
                <div className="text-sm text-primary mt-1 tabular-nums">{summary.installmentCount} ใบ</div>
              </CardContent>
            </div>
          </Card>
          <Card className="rounded-xl border border-border/50 bg-card shadow-sm overflow-hidden hover:shadow-card-hover transition-all">
            <div className="flex h-full">
              <div className="w-1 shrink-0 rounded-r-full bg-primary" />
              <CardContent className="p-5 flex-1">
                <div className="text-2xs font-medium text-muted-foreground uppercase tracking-wider mb-2">ไฟแนนซ์</div>
                <div className="text-xl font-bold tabular-nums text-primary">{summary.financeAmount.toLocaleString()} ฿</div>
                <div className="text-sm text-primary mt-1 tabular-nums">{summary.financeCount} ใบ</div>
              </CardContent>
            </div>
          </Card>
          {isOwner && summary.totalProfit != null && (
            <Card className="rounded-xl border border-border/50 bg-card shadow-sm overflow-hidden hover:shadow-card-hover transition-all">
              <div className="flex h-full">
                <div className="w-1 shrink-0 rounded-r-full bg-warning" />
                <CardContent className="p-5 flex-1">
                  <div className="mb-2">
                    <Popover>
                      <PopoverTrigger asChild>
                        <button type="button" aria-label="วิธีคำนวณกำไรรวม" className="inline-flex min-h-8 max-lg:min-h-11 items-center gap-1.5 -my-1 max-lg:-my-2.5 rounded-sm text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          กำไร <Info className="size-3.5" aria-hidden="true" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="max-w-[calc(100vw-2rem)] text-sm" aria-label="วิธีคำนวณกำไรรวม">
                        <p className="font-medium">วิธีคำนวณกำไรรวม</p>
                        <p className="mt-2 text-muted-foreground">ยอดขายที่ทำได้ − ต้นทุนเครื่อง − ต้นทุนของแถม</p>
                        <p className="mt-1 text-muted-foreground">ยอดขายรวมค่าคอมร้านตามสัญญา และหักค่าธรรมเนียม GFIN แล้ว</p>
                        {!!summary.missingCostCount && <p className="mt-2 text-muted-foreground">ไม่รวม {summary.missingCostCount.toLocaleString()} รายการที่ไม่มีต้นทุน ณ วันขาย</p>}
                      </PopoverContent>
                    </Popover>
                  </div>
                  <div className={`text-xl font-bold tabular-nums ${summary.totalProfit != null && summary.totalProfit >= 0 ? 'text-success' : 'text-destructive'}`}>
                    {summary.totalProfit != null && summary.totalProfit >= 0 ? '+' : ''}{summary.totalProfit?.toLocaleString() ?? '—'} <span className="text-sm font-normal">฿</span>
                  </div>
                  {!!summary.missingCostCount && <p className="text-xs text-muted-foreground mt-2">ไม่รวม {summary.missingCostCount.toLocaleString()} รายการที่ขาดต้นทุน</p>}
                </CardContent>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="bg-card rounded-xl border border-border/50 shadow-sm p-5 mb-6">
        {/* Row 1: Search + Type + Payment Method + Contract Status */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-3">
          <input
            type="text"
            aria-label="ค้นหารายการขาย" value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="ค้นหาเลขที่ขาย, ลูกค้า, สินค้า, ไฟแนนซ์..."
            className={`${inputClass} md:col-span-1`}
          />
          <NativeSelect wrapperClassName="w-auto min-w-0 max-w-full"
            aria-label="ประเภทการขาย" value={saleTypeFilter}
            onChange={(e) => setSaleTypeFilter(e.target.value)}
            className={inputClass}
          >
            <option value="">ทุกประเภท</option>
            <option value="CASH">เงินสด</option>
            <option value="INSTALLMENT">ผ่อนร้าน</option>
            <option value="EXTERNAL_FINANCE">ไฟแนนซ์</option>
          </NativeSelect>
          <NativeSelect wrapperClassName="w-auto min-w-0 max-w-full"
            aria-label="วิธีชำระ" value={paymentMethodFilter}
            onChange={(e) => setPaymentMethodFilter(e.target.value)}
            className={inputClass}
          >
            <option value="">ทุกวิธีชำระ</option>
            <option value="CASH">เงินสด</option>
            <option value="BANK_TRANSFER">โอนเงิน</option>
            <option value="QR_EWALLET">QR/E-Wallet</option>
          </NativeSelect>
          <NativeSelect wrapperClassName="w-auto min-w-0 max-w-full"
            aria-label="สถานะสัญญา" value={contractStatusFilter}
            onChange={(e) => setContractStatusFilter(e.target.value)}
            className={inputClass}
          >
            <option value="">ทุกสถานะสัญญา</option>
            <option value="ACTIVE">ใช้งาน</option>
            <option value="OVERDUE">ค้างชำระ</option>
            <option value="DEFAULT">ผิดนัด</option>
            <option value="COMPLETED">ปิดแล้ว</option>
            <option value="DRAFT">ร่าง</option>
          </NativeSelect>
        </div>

        {/* Row 2: Date filters + shortcuts + Excel */}
        <div className="flex flex-wrap items-center gap-3 mb-3">
          {isOwner && <>
            <ThaiDateInput
              aria-label="วันเริ่มต้น" value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setAsOf(''); }}
              className={`${inputClass} w-40`}
            />
            <span className="text-sm text-muted-foreground">ถึง</span>
            <ThaiDateInput
              aria-label="วันสิ้นสุด" value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setAsOf(''); }}
              className={`${inputClass} w-40`}
            />
            <div className="flex flex-wrap gap-1.5">
              <button data-ui-control="button" onClick={() => setDateRange('today')} className="px-3 py-2 text-xs rounded-lg border border-input hover:bg-accent transition-colors">วันนี้</button>
              <button data-ui-control="button" onClick={() => setDateRange('week')} className="px-3 py-2 text-xs rounded-lg border border-input hover:bg-accent transition-colors">สัปดาห์นี้</button>
              <button data-ui-control="button" onClick={() => setDateRange('last_month')} className="px-3 py-2 text-xs rounded-lg border border-input hover:bg-accent">เดือนก่อน</button>
              <button data-ui-control="button" onClick={() => setDateRange('month')} className="px-3 py-2 text-xs rounded-lg border border-input hover:bg-accent transition-colors">เดือนนี้</button>
            </div>
          </>}
          <div className="ml-auto flex gap-2">
            {hasActiveFilters && (
              <button data-ui-control="button" onClick={clearFilters} className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-input hover:bg-accent transition-colors text-muted-foreground">
                <RotateCcw className="w-3.5 h-3.5" />
                ล้างตัวกรอง
              </button>
            )}
            <button data-ui-control="button" onClick={exportExcel} disabled={isExporting || isError || isLoading} className="flex items-center gap-1.5 px-4 py-2 text-xs rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium">
              <Download className="w-3.5 h-3.5" />
              ส่งออก Excel
            </button>
          </div>
        </div>

        {/* Row 3: Salesperson + Branch (role-based) + show-voided switch */}
        {isOwnerOrManager && (
          <div className="flex flex-wrap items-center gap-3">
            <Combobox
              aria-label="พนักงานขาย"
              value={salespersonFilter}
              onChange={(value) => setSalespersonFilter(value)}
              options={[
                { value: '', label: 'ทุกพนักงาน' },
                ...salespersons.map((sp) => ({ value: sp.id, label: staffDisplayName(sp) })),
              ]}
              wrapperClassName="w-full min-w-0 max-w-full sm:w-56"
              className={inputClass}
            />
            {isOwner && (
              <NativeSelect wrapperClassName="w-auto min-w-0 max-w-full"
                aria-label="สาขา" value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className={inputClass}
              >
                <option value="">ทุกสาขา</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </NativeSelect>
            )}
          </div>
        )}

        {/* Row 4: show voided sales */}
        <div className="flex flex-wrap items-center gap-3 mt-3">
          <SwitchWrapper className="gap-2">
            <Switch
              id="include-voided"
              size="sm"
              checked={includeVoided}
              onCheckedChange={(v) => setIncludeVoided(v === true)}
            />
            <Label htmlFor="include-voided" className="text-sm leading-snug cursor-pointer">
              แสดงใบที่ยกเลิกแล้ว
            </Label>
          </SwitchWrapper>
          {includeVoided && (
            <span className="text-xs text-warning-strong leading-snug">
              {isOwner ? 'ยอดสรุปนับเฉพาะใบขายที่สำเร็จ' : 'ยอดสรุปรวมใบที่ยกเลิกแล้วด้วย'}
            </span>
          )}
        </div>
      </div>

      {contractStatusFilter === 'DRAFT' && <p className="text-sm text-warning-strong mb-4">รายการเตรียมสัญญา ยังไม่ใช่ยอดขายสำเร็จ</p>}
      {/* Sales Table */}
      <QueryBoundary
        isLoading={isLoading && !salesData}
        isError={isError}
        error={error}
        onRetry={refetch}
        errorTitle="ไม่สามารถโหลดประวัติการขายได้"
      >
        <div ref={saleListRegion} tabIndex={-1} aria-label="รายการขาย">
        <DataTable
          columns={columns}
          data={salesData?.data || []}
          isLoading={isLoading}
          density="dense"
          emptyMessage={hasActiveFilters ? 'ไม่พบรายการขายตามตัวกรอง' : 'ยังไม่มีรายการขาย'}
          onRowClick={(sale) => { if (!sale.reportSource) { saleOpenerId.current = null; openSale(sale.id); } }}
          pagination={salesData ? {
            page: salesData.page,
            totalPages: salesData.totalPages,
            total: salesData.total,
            onPageChange: setPage,
          } : undefined}
        />
        </div>
      </QueryBoundary>

      <Sheet open={!!saleId} onOpenChange={open => { if (!open) setSearchParams(previous => {
        const next = new URLSearchParams(previous); next.delete('saleId'); return next;
      }); }}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto" onCloseAutoFocus={event => {
          event.preventDefault();
          // Updating URL-driven columns can replace the original link node.
          const opener = Array.from(saleListRegion.current?.querySelectorAll<HTMLAnchorElement>('a[data-sale-id]') ?? [])
            .find(link => link.dataset.saleId === saleOpenerId.current);
          (opener ?? saleListRegion.current)?.focus();
        }}>
          <SheetHeader><SheetTitle>รายละเอียดใบขาย</SheetTitle><SheetDescription>ยอดขาย วิธีรับเงิน และเอกสารที่เกี่ยวข้อง</SheetDescription></SheetHeader>
          <QueryBoundary isLoading={saleDetail.isLoading} isError={saleDetail.isError} error={saleDetail.error} onRetry={saleDetail.refetch}>
            {saleDetail.data && <div className="space-y-5 text-sm">
              <div ref={saleSummaryRef} tabIndex={-1} className="rounded-md focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"><p className="font-mono text-lg font-semibold">{saleDetail.data.saleNumber}</p><p className="text-muted-foreground">{formatThaiDateTime(saleDetail.data.createdAt, 'Asia/Bangkok')}</p>
                <Badge variant={saleDetail.data.deletedAt ? 'destructive' : 'success'}>{saleDetail.data.deletedAt ? 'ยกเลิกแล้ว' : saleDetail.data.contract?.status === 'DRAFT' ? 'เตรียมสัญญา' : 'ขายสำเร็จ'}</Badge></div>
              <div className="space-y-1"><Link className="text-primary underline" to={`/customers/${saleDetail.data.customer.id}`}>{saleDetail.data.customer.name}</Link><p><ProductModelLine product={saleDetail.data.product} /></p>{saleDetail.data.productDisclosure && <DeviceDisclosureSummary product={saleDetail.data.productDisclosure} hideTerms />}<p className="font-mono text-xs text-muted-foreground">{saleDetail.data.product.imeiSerial || saleDetail.data.product.serialNumber}</p>
                {/* แบบ ข — กล่องเงื่อนไขประกันร้าน (พับไว้) ต่อจาก IMEI */}
                <WarrantyTermsDetails terms={saleDetail.data.productDisclosure?.warrantyTerms} days={saleDetail.data.productDisclosure?.shopWarrantyDays} /></div>
              <dl className="space-y-2 tabular-nums">
                {[
                  ['ราคาขาย', Number(saleDetail.data.sellingPrice)], ['ส่วนลด', Number(saleDetail.data.discount)], ['ยอดสุทธิ', Number(saleDetail.data.netAmount)],
                  ['ยอดขายที่ทำได้', Number(saleDetail.data.earnedAmount ?? saleDetail.data.netAmount)],
                  ...(isOwner ? [['ต้นทุนเครื่อง ณ วันขาย', saleDetail.data.costPriceSnapshot], ['ต้นทุนของแถม', saleDetail.data.giftCostSnapshot], ['กำไร', saleDetail.data.profit]] : []),
                  ...(saleDetail.data.pendingTransfer != null ? [['รอไฟแนนซ์โอน', saleDetail.data.pendingTransfer]] : []),
                  ...(!saleDetail.data.receiptBreakdown && saleDetail.data.downPaymentAmount != null ? [['ดาวน์ที่ตกลง', Number(saleDetail.data.downPaymentAmount)]] : []),
                  ...(!saleDetail.data.receiptBreakdown ? [[saleDetail.data.saleType === 'CASH' ? 'รับก่อนทอน' : 'รับดาวน์', saleDetail.data.amountReceived == null ? null : Number(saleDetail.data.amountReceived)]] : []),
                  ...(saleDetail.data.financeAmount ? [['ยอดจัดไฟแนนซ์', Number(saleDetail.data.financeAmount)]] : []),
                ].map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd>{value == null ? 'ยังไม่ระบุ' : `${Number(value).toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท`}</dd></div>)}
              </dl>
              {isOwner && saleDetail.data.costPriceSnapshot == null && <p className="text-muted-foreground">ไม่ทราบต้นทุน ณ วันขาย จึงยังคำนวณกำไรไม่ได้</p>}
              {saleDetail.data.receiptBreakdown && <BookingSaleReceipt receipt={saleDetail.data.receiptBreakdown} />}
              {/* ก้อน 4: ใบเสร็จขายสด — ใบผ่อนใช้ใบเสร็จของสัญญา (hasSaleReceipt) */}
              {hasSaleReceipt(saleDetail.data.saleType) && <div className="space-y-2"><p className="text-muted-foreground">เอกสาร</p><SaleReceiptActions sale={saleDetail.data} size="sm" /></div>}
              <div>{!saleDetail.data.receiptBreakdown && <p>วิธีรับ: {saleMethodLabel(saleDetail.data) || 'ยังไม่ระบุ'}</p>}<p>ผู้ขาย: {staffDisplayName(saleDetail.data.salesperson) || '-'}</p><p>สาขา: {saleDetail.data.branch.name}</p></div>
              {!saleDetail.data.deletedAt && <Link to={`/sales/${saleDetail.data.id}/parcel-label`} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-accent"><Package aria-hidden="true" className="size-4" />พิมพ์ใบปะหน้าพัสดุ</Link>}
              {saleDetail.data.tradeInCreditSnapshot && <div className="rounded-lg border border-border p-3">
                <p>เงินสด/โอนสุทธิ {Number(saleDetail.data.tradeInCreditSnapshot.cashDownAmount).toLocaleString()} บาท</p>
                <p>เครดิตเทิร์น {Number(saleDetail.data.tradeInCreditSnapshot.baseAmount).toLocaleString()} บาท</p>
                <p>โบนัส {Number(saleDetail.data.tradeInCreditSnapshot.bonusAmount).toLocaleString()} บาท (รวมในส่วนลด)</p>
                <p>ใบรับเทิร์น: {saleDetail.data.tradeInCreditSnapshot.voucherNumber ?? saleDetail.data.tradeInCreditSnapshot.tradeInId}</p>
              </div>}
              {saleDetail.data.contract && <p className="tabular-nums">ค่างวด {Number(saleDetail.data.contract.monthlyPayment).toLocaleString()} บาท × {saleDetail.data.contract.totalMonths} งวด</p>}
              {saleDetail.data.contract && <Link className="inline-block text-primary underline" to={`/contracts/${saleDetail.data.contract.id}`}>เปิดสัญญา {saleDetail.data.contract.contractNumber}</Link>}
              {saleDetail.data.financeCompany && <p>ไฟแนนซ์: {saleDetail.data.financeCompany}<br />เลขอ้างอิง: {saleDetail.data.financeRefNumber || '-'}</p>}
              {saleDetail.data.notes && <p className="whitespace-pre-wrap break-words">หมายเหตุ: {saleDetail.data.notes}</p>}
              {saleDetail.data.deletedAt && <p className="text-destructive break-words">ยกเลิกเมื่อ {formatThaiDateTime(saleDetail.data.deletedAt, 'Asia/Bangkok')} โดย {staffDisplayName(saleDetail.data.voidedBy) || '-'}<br />เหตุผล: {saleDetail.data.voidReason}</p>}
              {/* แบบ ข — ปุ่มยกเลิกใบขายย้ายจากแถวมาท้ายแผง · ด่านเดิม (voidGate) · OWNER/BRANCH_MANAGER เท่านั้น */}
              {detailVoidGate.kind !== 'none' && (
                <div className="border-t border-border pt-4">
                  {detailVoidGate.kind === 'text' ? (
                    <div className="space-y-0.5 text-xs leading-snug text-muted-foreground">
                      <p className="font-medium" title={detailVoidGate.title}>
                        {detailVoidGate.text}
                      </p>
                      <p>{detailVoidGate.title}</p>
                    </div>
                  ) : (
                    <Button
                      ref={voidButtonRef}
                      type="button"
                      variant="outline"
                      size="lg"
                      className="border-destructive/40 text-destructive hover:bg-destructive/10"
                      disabled={voidSettling}
                      onClick={() => openVoidDialog(saleDetail.data!)}
                    >
                      <Ban aria-hidden="true" />
                      ยกเลิกใบขาย
                    </Button>
                  )}
                </div>
              )}
            </div>}
          </QueryBoundary>
        </SheetContent>
      </Sheet>

      {/* Void sale dialog */}
      <ConfirmDialog
        open={!!voidTarget}
        onOpenChange={(open) => { if (!open && !voidMutation.isPending) setVoidTarget(null); }}
        title={`ยกเลิกใบขาย ${voidTarget?.saleNumber ?? ''}`}
        description="การยกเลิกทำย้อนกลับไม่ได้ — ระบบจะบันทึกเหตุผลและผู้ยกเลิกไว้ในใบขาย"
        confirmLabel="ยืนยันยกเลิกใบขาย"
        variant="destructive"
        loading={voidMutation.isPending}
        confirmDisabled={!voidReasonOk}
        closeOnConfirm={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = voidSucceeded.current ? saleSummaryRef.current : voidButtonRef.current;
          voidSucceeded.current = false;
          target?.focus();
        }}
        onConfirm={() => {
          if (!voidTarget) return;
          voidMutation.mutate({ id: voidTarget.id, reason: voidReason.trim() });
        }}
      >
        <div className="space-y-3">
          <div className="rounded-md bg-muted p-3 text-xs leading-snug text-muted-foreground space-y-1">
            <div className="font-medium text-foreground">สิ่งที่จะเกิดขึ้น</div>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>สินค้าในใบ (รวมของแถม) กลับเข้าสต็อกพร้อมขาย</li>
              <li>กลับรายการบัญชีฝั่ง SHOP (รายได้/ต้นทุน) ของใบนี้</li>
              <li>เรียกคืนค่าคอมมิชชันของพนักงานขายจากใบนี้</li>
              {/* D4 ส่วนที่ 2 (กระดาน 6C) — ค่าคอมที่จ่ายแล้วไม่บล็อกการยกเลิกอีกต่อไป */}
              <li>ถ้าค่าคอมของใบนี้จ่ายไปแล้วในเงินเดือน ระบบจะหักคืนจากค่าคอมในใบเงินเดือนงวดถัดไป หักได้ไม่เกินค่าคอมงวดนั้น ส่วนที่เหลือยกไปงวดต่อไป · ถ้าพนักงานลาออกแล้ว เจ้าของตัดสินที่หน้าค่าคอม</li>
              {/* รอบจ่ายแบบเดิมสร้างใหม่ไม่ได้แล้ว (จ่ายผ่านใบเงินเดือน) — ไม่ชี้ปุ่มที่ไม่มี */}
              <li>ถ้ามีร่างรอบจ่ายค่าคอมแบบเดิม (สถานะร่าง) ที่รวมใบนี้ ร่างนั้นจะถูกลบไปด้วย</li>
            </ul>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="void-reason" className="text-sm leading-snug">
              เหตุผลในการยกเลิก (อย่างน้อย {VOID_REASON_MIN} ตัวอักษร)
            </Label>
            <Textarea
              id="void-reason"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="เช่น คีย์ผิดรุ่นเครื่อง ลูกค้าไม่ได้ซื้อ"
              rows={3}
              disabled={voidMutation.isPending}
            />
            <div className="text-2xs text-muted-foreground leading-snug">
              {voidReason.trim().length}/{VOID_REASON_MIN} ตัวอักษร
            </div>
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
