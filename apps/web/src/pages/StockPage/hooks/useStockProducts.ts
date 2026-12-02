import { useStockInventoryScope } from './useStockInventoryScope';
import { STOCK_SORT_KEYS, colorDisplayName } from '@installment/shared';
import type { TableSort } from '@/components/ui/DataTable';
import { useState, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useDebounce } from '@/hooks/useDebounce';
import { useLatestSearchParams } from '@/hooks/useLatestSearchParams';
import api, { getErrorMessage } from '@/lib/api';
import { statusLabels, categoryLabels } from '@/lib/constants';
import { getPositiveDisplayPrices } from '@/utils/getDisplayPrices';
import { formatBaht } from '@/pages/ProductDetailPage/utils/buildCustomerSummary';
import type { StockProduct } from '../types';

/**
 * มุมมองของหน้ารายการสินค้า (คำขอเจ้าของ 2026-09-11 — แบ่ง "สินค้าทั้งหมด" กับ "สินค้าในสต๊อกพร้อมขาย"):
 * `ready` = ค่าเริ่มต้น เห็นเฉพาะ IN_STOCK · `all` = ทุกสถานะหรือสถานะอื่นที่เลือก
 * UI ใช้ select สถานะเดียว; คง view ใน URL เพื่อรองรับลิงก์เดิม
 * เก็บใน URL `?view=all` ให้แชร์ลิงก์/กดกลับแล้วได้มุมมองเดิม
 */
export type StockView = 'ready' | 'all';
export interface StockViewCounts {
  ready: number;
  all: number;
}

export function useStockProducts() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  // เขียน URL ผ่าน `updateParams` เท่านั้น — เขียนติดกันก่อน render แล้วไม่ทับกัน (ดู useLatestSearchParams)
  const [searchParams, updateParams] = useLatestSearchParams();
  const isManager = user?.role === 'OWNER' || user?.role === 'BRANCH_MANAGER';

  const { inventoryScope, setInventoryScope } = useStockInventoryScope('all', [
    searchParams,
    updateParams,
  ]);
  const aging = searchParams.get('aging') === 'over90' ? 'over90' : undefined;
  const clearAging = () =>
    updateParams((next) => {
      next.delete('aging');
      next.delete('page');
    });
  const filterBranch = searchParams.get('branchId') ?? '';
  const view: StockView = searchParams.get('view') === 'all' ? 'all' : 'ready';
  // ตัวกรองสถานะมีผลเฉพาะมุมมอง "ทั้งหมด" — ในมุมมองพร้อมขาย สถานะถูกล็อกเป็น IN_STOCK
  const filterStatus = view === 'all' ? (searchParams.get('status') ?? '') : '';
  const setView = useCallback(
    (v: StockView) => {
      updateParams((next) => {
        if (v === 'all') next.set('view', 'all');
        else next.delete('view');
        // สลับมุมมองแล้วล้างตัวกรองสถานะเสมอ — ไม่งั้นกลับมาโหมด "ทั้งหมด" จะกรองค้างโดยมองไม่เห็น
        next.delete('status');
        next.delete('page');
      });
    },
    [updateParams],
  );
  const filterCategory = searchParams.get('category') ?? '';
  const accessoryGroupId = searchParams.get('accessoryGroupId') ?? '';
  const sortKey = searchParams.get('sortBy') ?? '';
  const sort: TableSort | null =
    (STOCK_SORT_KEYS as readonly string[]).includes(sortKey) &&
    (isManager || sortKey !== 'costPrice')
      ? { key: sortKey, direction: searchParams.get('sortDirection') === 'desc' ? 'desc' : 'asc' }
      : null;
  const sortDirection = sort?.direction;
  const setSort = useCallback(
    (value: TableSort | null) => {
      updateParams((next) => {
        next.delete('page');
        if (value) {
          next.set('sortBy', value.key);
          next.set('sortDirection', value.direction);
        } else {
          next.delete('sortBy');
          next.delete('sortDirection');
        }
      });
    },
    [updateParams],
  );
  const setAccessoryGroupId = useCallback(
    (id: string) => {
      updateParams((next) => {
        if (id) next.set('accessoryGroupId', id);
        else next.delete('accessoryGroupId');
        next.delete('page');
      });
    },
    [updateParams],
  );
  const filterDeviceOrigin =
    inventoryScope === 'accessories' || filterCategory === 'ACCESSORY'
      ? ''
      : (searchParams.get('deviceOrigin') ?? '');
  const setFilterDeviceOrigin = (value: string) => {
    updateParams((next) => {
      if (value) next.set('deviceOrigin', value);
      else next.delete('deviceOrigin');
      next.delete('page');
    });
  };

  const setFilterBranch = useCallback(
    (v: string) => {
      updateParams((next) => {
        next.delete('accessoryGroupId');
        if (v) next.set('branchId', v);
        else next.delete('branchId');
        next.delete('page');
      });
    },
    [updateParams],
  );

  const setFilterStatus = useCallback(
    (v: string) => {
      updateParams((next) => {
        // One visible status control; keep existing ready/all URLs compatible.
        next.set('view', v === 'IN_STOCK' ? 'ready' : 'all');
        if (v && v !== 'IN_STOCK') next.set('status', v);
        else next.delete('status');
        next.delete('page');
      });
    },
    [updateParams],
  );

  const setFilterCategory = useCallback(
    (v: string) => {
      updateParams((next) => {
        next.delete('accessoryGroupId');
        next.delete('sortBy');
        next.delete('sortDirection');
        if (v === 'ACCESSORY') next.delete('deviceOrigin');
        if (v) next.set('category', v);
        else next.delete('category');
        next.delete('page');
      });
    },
    [updateParams],
  );

  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const debouncedSearch = useDebounce(search);

  const clearFilters = useCallback(() => {
    setSearch('');
    updateParams((next) => {
      next.set('view', 'all');
      [
        'aging',
        'q',
        'status',
        'category',
        'branchId',
        'page',
        'accessoryGroupId',
        'deviceOrigin',
        'sortBy',
        'sortDirection',
      ].forEach((key) => next.delete(key));
    });
  }, [updateParams]);

  const page = Number(searchParams.get('page') ?? '1');
  const setPage = useCallback(
    (v: number) => {
      updateParams((next) => {
        if (v > 1) next.set('page', String(v));
        else next.delete('page');
      });
    },
    [updateParams],
  );

  // Sync debounced search to URL `q` param
  useEffect(() => {
    const current = searchParams.get('q') ?? '';
    if (current === debouncedSearch) return;
    updateParams((next) => {
      if (debouncedSearch) next.set('q', debouncedSearch);
      else next.delete('q');
      next.delete('page');
    });
  }, [debouncedSearch, searchParams, updateParams]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Bulk actions apply to the visible page; never carry hidden selections forward.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [
    view,
    inventoryScope,
    aging,
    filterBranch,
    filterStatus,
    filterCategory,
    filterDeviceOrigin,
    debouncedSearch,
    page,
    accessoryGroupId,
    sortKey,
    sortDirection,
  ]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(
    (listProducts: StockProduct[]) => {
      const units = listProducts.filter((product) => !product.stockGroup);
      if (units.every((product) => selectedIds.has(product.id))) setSelectedIds(new Set());
      else setSelectedIds(new Set(units.map((p) => p.id)));
    },
    [selectedIds],
  );

  // --- Queries ---

  const branchesQuery = useQuery<{ id: string; name: string }[]>({
    queryKey: ['branches'],
    queryFn: async () => {
      const { data } = await api.get('/branches');
      return data;
    },
  });

  const listQuery = useQuery<{
    data: StockProduct[];
    total: number;
    page: number;
    totalPages: number;
    totalUnits?: number;
    unitCounts?: StockViewCounts;
    /** ตัวเลขบนสวิตช์ พร้อมขาย | ทั้งหมด — API นับจากตัวกรองเดียวกันโดยไม่รวมสถานะ */
    viewCounts?: StockViewCounts;
  }>({
    queryKey: [
      'stock-list',
      view,
      inventoryScope,
      aging,
      sort?.key,
      sort?.direction,
      debouncedSearch,
      filterStatus,
      filterCategory,
      filterDeviceOrigin,
      filterBranch,
      page,
      accessoryGroupId,
    ],
    queryFn: async () => {
      const params: Record<string, string> = { inventoryScope };
      if (aging) params.aging = aging;
      if (debouncedSearch) params.search = debouncedSearch;
      if (view === 'ready') params.status = 'IN_STOCK';
      else if (filterStatus) params.status = filterStatus;
      if (filterCategory) params.category = filterCategory;
      if (filterDeviceOrigin) params.deviceOrigin = filterDeviceOrigin;
      if (filterBranch) params.branchId = filterBranch;
      if (sort) {
        params.sortBy = sort.key;
        params.sortDirection = sort.direction;
      }
      params.page = String(page);
      if (accessoryGroupId) params.accessoryGroupId = accessoryGroupId;
      // Every category is a stock view; grouping only affects accessory rows.
      else params.groupAccessories = 'true';
      const { data } = await api.get('/products', { params });
      return data;
    },
  });

  // --- Modals ---

  const [editingProduct, setEditingProduct] = useState<StockProduct | null>(null);
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [priceForm, setPriceForm] = useState({ label: '', amount: '', isDefault: false });

  const [showBulkTransfer, setShowBulkTransfer] = useState(false);
  const [transferBranchId, setTransferBranchId] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  // --- Mutations ---

  const priceMutation = useMutation({
    mutationFn: async ({
      productId,
      priceId,
      data,
    }: {
      productId: string;
      priceId?: string;
      data: { label: string; amount: number; isDefault: boolean };
    }) => {
      if (priceId) return api.patch(`/products/${productId}/prices/${priceId}`, data);
      return api.post(`/products/${productId}/prices`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['stock-list'] });
      toast.success('บันทึกราคาสำเร็จ');
      setEditingPriceId(null);
      setPriceForm({ label: '', amount: '', isDefault: false });
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const deletePriceMutation = useMutation({
    mutationFn: async ({ productId, priceId }: { productId: string; priceId: string }) =>
      api.delete(`/products/${productId}/prices/${priceId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['stock-list'] });
      toast.success('ลบราคาสำเร็จ');
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  const bulkTransferMutation = useMutation({
    mutationFn: async (data: { productIds: string[]; toBranchId: string; notes?: string }) =>
      api.post('/products/bulk-transfer', data),
    onSuccess: (res, variables) => {
      queryClient.invalidateQueries({ queryKey: ['stock'] });
      queryClient.invalidateQueries({ queryKey: ['stock-list'] });
      queryClient.invalidateQueries({ queryKey: ['stock-dashboard'] });
      const batchNumber = res.data?.batchNumber;
      toast.success(
        `โอนสินค้า ${variables.productIds.length} รายการสำเร็จ${batchNumber ? ` (${batchNumber})` : ''}`,
      );
      setShowBulkTransfer(false);
      if (accessoryGroupId) setAccessoryGroupId('');
      setTransferBranchId('');
      setTransferNotes('');
      setSelectedIds(new Set());
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });

  // --- Helpers ---

  const openPriceEdit = useCallback((product: StockProduct) => {
    setEditingProduct(product);
    setEditingPriceId(null);
    setPriceForm({ label: '', amount: '', isDefault: false });
  }, []);

  const startEditPrice = useCallback(
    (price: { id: string; label: string; amount: string; isDefault: boolean }) => {
      setEditingPriceId(price.id);
      setPriceForm({ label: price.label, amount: price.amount, isDefault: price.isDefault });
    },
    [],
  );

  const startAddPrice = useCallback(() => {
    setEditingPriceId('new');
    setPriceForm({ label: '', amount: '', isDefault: false });
  }, []);

  const cancelEditPrice = useCallback(() => {
    setEditingPriceId(null);
    setPriceForm({ label: '', amount: '', isDefault: false });
  }, []);

  const handlePriceSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingProduct) return;
      priceMutation.mutate({
        productId: editingProduct.id,
        priceId: editingPriceId === 'new' ? undefined : editingPriceId || undefined,
        data: {
          label: priceForm.label,
          amount: parseFloat(priceForm.amount) || 0,
          isDefault: priceForm.isDefault,
        },
      });
    },
    [editingProduct, editingPriceId, priceForm, priceMutation],
  );

  const handleExport = useCallback(
    (listProducts: StockProduct[]) => {
      const items =
        selectedIds.size > 0 ? listProducts.filter((p) => selectedIds.has(p.id)) : listProducts;
      if (items.length === 0) {
        toast.error('ไม่มีข้อมูลให้ส่งออก');
        return;
      }
      const headers = [
        'ชื่อสินค้า/รุ่น',
        'IMEI/Serial',
        'ประเภท',
        'สี',
        'ความจุ',
        ...(isManager ? ['ราคาทุน'] : []),
        'ราคาเต็มจำนวน',
        'ยังไม่ตั้งราคาขาย (ชิ้น)',
        'จำนวนในรายการ (ชิ้น)',
        'คงเหลือพร้อมขาย (ชิ้น)',
        'สถานะ',
        'สาขา',
      ];
      const range = (min: string | number | null, max?: string | null) => {
        if (min == null || !Number.isFinite(Number(min))) return '';
        const first = formatBaht(Number(min));
        return max != null && Number(max) > Number(min)
          ? `${first}–${formatBaht(Number(max))}`
          : first;
      };
      const rows = items.map((p) => [
        p.category === 'ACCESSORY' ? p.name || p.model : p.model || p.name,
        p.imeiSerial || '',
        categoryLabels[p.category] || p.category,
        colorDisplayName(p.color) ?? '',
        p.storage || '',
        ...(isManager ? [range(p.costPrice, p.stockGroup?.costPriceMax)] : []),
        range(
          p.stockGroup ? p.cashPrice : getPositiveDisplayPrices(p).cash,
          p.stockGroup?.cashPriceMax,
        ),
        p.stockGroup?.cashPriceMissingCount ?? (getPositiveDisplayPrices(p).cash ? 0 : 1),
        p.stockGroup?.unitCount ?? 1,
        p.stockGroup?.inStockQuantity ?? (p.status === 'IN_STOCK' ? 1 : 0),
        (p.stockGroup?.statuses ?? [p.status])
          .map((status) => statusLabels[status]?.label || status)
          .join(' / '),
        p.branch.name,
      ]);
      const esc = (c: unknown) => `"${String(c ?? '').replace(/"/g, '""')}"`;
      const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n');
      const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stock-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    },
    [isManager, selectedIds],
  );

  return {
    isManager,
    sort,
    setSort,
    // filters (URL-backed)
    search,
    setSearch,
    clearFilters,
    debouncedSearch,
    filterBranch,
    setFilterBranch,
    filterStatus,
    setFilterStatus,
    filterDeviceOrigin,
    setFilterDeviceOrigin,
    filterCategory,
    setFilterCategory,
    accessoryGroupId,
    setAccessoryGroupId,
    page,
    setPage,
    // selection
    selectedIds,
    setSelectedIds,
    toggleSelect,
    toggleSelectAll,
    // queries
    listResult: listQuery.data,
    view,
    setView,
    viewCounts: listQuery.data?.unitCounts ?? listQuery.data?.viewCounts,
    inventoryScope,
    setInventoryScope,
    aging,
    clearAging,
    listLoading: listQuery.isLoading,
    listError: listQuery.isError,
    listErrorObj: listQuery.error,
    listRefetch: listQuery.refetch,
    listProducts: listQuery.data?.data ?? [],
    branches: branchesQuery.data ?? [],
    // export
    handleExport,
    // price modal
    editingProduct,
    setEditingProduct,
    editingPriceId,
    priceForm,
    setPriceForm,
    openPriceEdit,
    startEditPrice,
    startAddPrice,
    cancelEditPrice,
    handlePriceSubmit,
    priceMutation,
    deletePriceMutation,
    // bulk transfer
    showBulkTransfer,
    setShowBulkTransfer,
    transferBranchId,
    setTransferBranchId,
    transferNotes,
    setTransferNotes,
    bulkTransferMutation,
  };
}

export function useEditingProductSync(
  editingProduct: StockProduct | null,
  listProducts: StockProduct[],
  setEditingProduct: (p: StockProduct | null) => void,
) {
  const editingProductId = editingProduct?.id;
  useEffect(() => {
    if (editingProductId && listProducts.length > 0) {
      const updated = listProducts.find((p) => p.id === editingProductId);
      if (updated) setEditingProduct(updated);
    }
  }, [listProducts, editingProductId, setEditingProduct]);
}
