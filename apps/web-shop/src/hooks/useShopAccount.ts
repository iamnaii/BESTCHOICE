import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  LiffAfterSalesResponse,
  LiffContractResponse,
  LiffEarlyPayoffQuote,
  LiffHistoryResponse,
  LiffProfileResponse,
} from '@installment/shared';
import { portalApi } from '@/lib/portal-api';
import { httpStatus, isUnauthorized } from '@/lib/portal-errors';
import { clearPortalStorage, markPortalVerified } from '@/lib/portal-storage';
import type {
  CustomerReceiptRow,
  ShopAccountPayRequest,
  ShopAccountPayResult,
  ShopAccountSessionView,
  ShopOtpRequestResult,
  ShopPayStatus,
} from '@/types/shop-account';

/** CRM ก้อน 3 — query/mutation ทั้งหมดของหน้า "สัญญาของฉัน" (คีย์ขึ้นต้น `shop-account` — ออกจากระบบล้างทั้งชุด) */
export const SHOP_ACCOUNT_KEY = 'shop-account';

export const shopAccountKeys = {
  all: [SHOP_ACCOUNT_KEY] as const,
  session: [SHOP_ACCOUNT_KEY, 'session'] as const,
  contracts: [SHOP_ACCOUNT_KEY, 'contracts'] as const,
  history: [SHOP_ACCOUNT_KEY, 'history'] as const,
  receipts: [SHOP_ACCOUNT_KEY, 'receipts'] as const,
  profile: [SHOP_ACCOUNT_KEY, 'profile'] as const,
  afterSales: [SHOP_ACCOUNT_KEY, 'after-sales-cases'] as const,
  payoffQuote: (contractId: string) =>
    [SHOP_ACCOUNT_KEY, 'early-payoff-quote', contractId] as const,
  payStatus: (trackingId: string) => [SHOP_ACCOUNT_KEY, 'pay-status', trackingId] as const,
};

/** 4xx (รวม 401) ไม่ลองซ้ำ · 5xx/เน็ตหลุด ลองซ้ำ 1 ครั้ง */
export function portalRetry(failureCount: number, err: unknown): boolean {
  const status = httpStatus(err);
  if (status !== null && status >= 400 && status < 500) return false;
  return failureCount < 1;
}

/** ข้อมูลเงินต้องสด — ไม่ใช้ staleTime 60 วิของหน้าร้าน */
const PORTAL_QUERY = { retry: portalRetry, staleTime: 0, refetchOnWindowFocus: false } as const;

export function useShopAccountSession() {
  return useQuery({
    queryKey: shopAccountKeys.session,
    queryFn: () => portalApi.get<ShopAccountSessionView>('session', { quiet401: true }),
    ...PORTAL_QUERY,
  });
}

export function useShopContracts() {
  return useQuery({
    queryKey: shopAccountKeys.contracts,
    queryFn: () => portalApi.get<LiffContractResponse>('contracts'),
    ...PORTAL_QUERY,
  });
}

export function useShopHistory() {
  return useQuery({
    queryKey: shopAccountKeys.history,
    queryFn: () => portalApi.get<LiffHistoryResponse>('history'),
    ...PORTAL_QUERY,
  });
}

export function useShopReceipts() {
  return useQuery({
    queryKey: shopAccountKeys.receipts,
    queryFn: () => portalApi.get<CustomerReceiptRow[]>('receipts'),
    ...PORTAL_QUERY,
  });
}

export function useShopProfile() {
  return useQuery({
    queryKey: shopAccountKeys.profile,
    queryFn: () => portalApi.get<LiffProfileResponse>('profile'),
    ...PORTAL_QUERY,
  });
}

export function useShopAfterSalesCases() {
  return useQuery({
    queryKey: shopAccountKeys.afterSales,
    queryFn: () => portalApi.get<LiffAfterSalesResponse>('after-sales-cases'),
    ...PORTAL_QUERY,
  });
}

export function useEarlyPayoffQuote(contractId: string | null) {
  return useQuery({
    queryKey: shopAccountKeys.payoffQuote(contractId ?? ''),
    queryFn: () =>
      portalApi.get<LiffEarlyPayoffQuote>(
        `early-payoff-quote?contractId=${encodeURIComponent(contractId ?? '')}`,
      ),
    enabled: !!contractId,
    ...PORTAL_QUERY,
  });
}

/** ถามผลชำระสูงสุด 60 ครั้ง (≈ 6 นาที) แล้วแสดง "ยังไม่ได้รับผลการชำระ" */
export const PAY_STATUS_MAX_POLLS = 60;

/** จำนวนครั้งที่ถามผลแล้ว (สำเร็จ + ล้มเหลว) — ใช้ทั้งรอบถามและการตัดสินว่า "ถามครบแล้ว" */
export function payStatusPolls(state: {
  dataUpdateCount: number;
  errorUpdateCount?: number;
}): number {
  return state.dataUpdateCount + (state.errorUpdateCount ?? 0);
}

export function payStatusRefetch(state: {
  status: 'pending' | 'error' | 'success';
  data?: ShopPayStatus;
  error?: unknown;
  dataUpdateCount: number;
  errorUpdateCount?: number;
}): number | false {
  // review m4 — 4xx (ไม่ใช่ของเรา / ไม่มีรายการ) = หยุด · 5xx / เน็ตหลุด = ถามต่อตามรอบเดิม (สะดุดครั้งเดียวไม่ค้าง)
  if (state.status === 'error') {
    const status = httpStatus(state.error);
    if (status !== null && status < 500) return false;
  }
  if (state.data && state.data.status !== 'PENDING') return false;
  const polls = payStatusPolls(state);
  if (polls >= PAY_STATUS_MAX_POLLS) return false;
  if (polls < 20) return 3_000;
  if (polls < 40) return 5_000;
  return 10_000;
}

export function usePayStatus(trackingId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: shopAccountKeys.payStatus(trackingId ?? ''),
    queryFn: () =>
      portalApi.get<ShopPayStatus>(`pay/${encodeURIComponent(trackingId ?? '')}/status`),
    enabled: !!trackingId,
    retry: portalRetry,
    refetchInterval: (q) => payStatusRefetch(q.state),
  });
  const paid = query.data?.status === 'PAID';
  useEffect(() => {
    if (!paid) return;
    // ยอด/งวดถัดไป/ใบเสร็จเปลี่ยน — ให้หน้าถัดไปโหลดใหม่
    for (const key of [
      shopAccountKeys.contracts,
      shopAccountKeys.history,
      shopAccountKeys.receipts,
    ]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
    void queryClient.invalidateQueries({ queryKey: [SHOP_ACCOUNT_KEY, 'early-payoff-quote'] });
  }, [paid, queryClient]);
  const pollState = trackingId
    ? queryClient.getQueryState(shopAccountKeys.payStatus(trackingId))
    : undefined;
  const polls = pollState ? payStatusPolls(pollState) : 0;
  const pollsExhausted = query.data?.status === 'PENDING' && polls >= PAY_STATUS_MAX_POLLS;
  return { ...query, pollsExhausted };
}

export function useRequestOtp() {
  return useMutation({
    mutationFn: (phone: string) =>
      portalApi.post<ShopOtpRequestResult>('otp/request', { phone }, { quiet401: true }),
  });
}

export function useVerifyOtp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { otp: string; remember: boolean }) =>
      portalApi.post<ShopAccountSessionView>('otp/verify', input, { quiet401: true }),
    onSuccess: (session) => {
      markPortalVerified();
      // ข้อมูลของ session เก่า (ถ้ามี) ทิ้งทั้งหมด — อาจเป็นลูกค้าคนละคน
      queryClient.removeQueries({ queryKey: shopAccountKeys.all });
      queryClient.setQueryData(shopAccountKeys.session, session);
    },
  });
}

export type LogoutScope = 'this-device' | 'all-devices';

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (scope: LogoutScope) => {
      try {
        await portalApi.post(
          scope === 'all-devices' ? 'logout-all' : 'logout',
          {},
          { quiet401: true },
        );
      } catch (err) {
        // 401 = session หมดไปก่อนแล้ว = ออกอยู่แล้ว
        if (!isUnauthorized(err)) throw err;
      }
    },
    onSuccess: () => {
      clearPortalStorage();
      queryClient.removeQueries({ queryKey: shopAccountKeys.all });
    },
  });
}

export function useCreatePay() {
  return useMutation({
    mutationFn: (request: ShopAccountPayRequest) =>
      portalApi.post<ShopAccountPayResult>('pay', request),
  });
}
