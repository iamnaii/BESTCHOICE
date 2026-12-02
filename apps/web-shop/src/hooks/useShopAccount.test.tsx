import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { TRACKING_ID, contractsResponse, sessionView } from '@/test/portal-fixtures';
import { hadPortalSession, markPortalVerified, savePendingPay } from '@/lib/portal-storage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));

import {
  PAY_STATUS_MAX_POLLS,
  payStatusRefetch,
  portalRetry,
  shopAccountKeys,
  useLogout,
  usePayStatus,
  useShopContracts,
  useVerifyOtp,
} from './useShopAccount';

let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  get.mockReset();
  post.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

describe('กติกาการลองซ้ำ / ถามผลชำระ', () => {
  it('4xx ไม่ลองซ้ำ · 5xx/เน็ตหลุด ลองซ้ำ 1 ครั้ง', () => {
    expect(portalRetry(0, httpError(401))).toBe(false);
    expect(portalRetry(0, httpError(404))).toBe(false);
    expect(portalRetry(0, httpError(503))).toBe(true);
    expect(portalRetry(1, httpError(503))).toBe(false);
  });

  it('ถามผลทุก 3 วิ (นาทีแรก) → 5 วิ → 10 วิ · หยุดเมื่อได้ผล/error/ครบ', () => {
    const pending = { paymentId: 'x', status: 'PENDING' as const, amount: 1 };
    expect(payStatusRefetch({ status: 'pending', dataUpdateCount: 0 })).toBe(3_000);
    expect(payStatusRefetch({ status: 'success', data: pending, dataUpdateCount: 5 })).toBe(3_000);
    expect(payStatusRefetch({ status: 'success', data: pending, dataUpdateCount: 25 })).toBe(5_000);
    expect(payStatusRefetch({ status: 'success', data: pending, dataUpdateCount: 45 })).toBe(
      10_000,
    );
    expect(
      payStatusRefetch({ status: 'success', data: pending, dataUpdateCount: PAY_STATUS_MAX_POLLS }),
    ).toBe(false);
    expect(
      payStatusRefetch({
        status: 'success',
        data: { ...pending, status: 'PAID' },
        dataUpdateCount: 1,
      }),
    ).toBe(false);
    expect(payStatusRefetch({ status: 'error', error: httpError(404), dataUpdateCount: 0 })).toBe(
      false,
    );
  });

  it('5xx / เน็ตหลุดระหว่างรอผล = ถามต่อ · นับครั้งที่ล้มเหลวรวมในเพดาน 60 ครั้ง (review m4)', () => {
    expect(
      payStatusRefetch({
        status: 'error',
        error: httpError(503),
        dataUpdateCount: 3,
        errorUpdateCount: 1,
      }),
    ).toBe(3_000);
    expect(
      payStatusRefetch({
        status: 'error',
        error: new Error('offline'),
        dataUpdateCount: 20,
        errorUpdateCount: 5,
      }),
    ).toBe(5_000);
    expect(
      payStatusRefetch({
        status: 'error',
        error: httpError(503),
        dataUpdateCount: 30,
        errorUpdateCount: 30,
      }),
    ).toBe(false);
  });
});

describe('hooks ของหน้าสัญญา', () => {
  it('สัญญา = GET /api/shop/account/contracts', async () => {
    get.mockResolvedValue({ data: contractsResponse() });
    const { result } = renderHook(() => useShopContracts(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(get).toHaveBeenCalledWith('/api/shop/account/contracts');
    expect(result.current.data?.customer.name).toBe('สมหญิง ใจดี');
  });

  it('ยืนยันรหัสสำเร็จ = ตั้งธงเครื่องนี้ + ใส่ session ลง cache (ไม่ต้องยิง GET session ซ้ำ)', async () => {
    post.mockResolvedValue({ data: sessionView });
    const { result } = renderHook(() => useVerifyOtp(), { wrapper });
    await act(() => result.current.mutateAsync({ otp: '123456', remember: true }));
    expect(post).toHaveBeenCalledWith('/api/shop/account/otp/verify', {
      otp: '123456',
      remember: true,
    });
    expect(hadPortalSession()).toBe(true);
    expect(client.getQueryData(shopAccountKeys.session)).toEqual(sessionView);
  });

  it('ยืนยันรหัสสำเร็จ = ทิ้งข้อมูลของ session เก่าทั้งหมด (อาจเป็นลูกค้าคนละคน)', async () => {
    client.setQueryData(shopAccountKeys.contracts, contractsResponse());
    client.setQueryData(shopAccountKeys.payStatus(TRACKING_ID), {
      paymentId: TRACKING_ID,
      status: 'PAID',
      amount: 1,
    });
    post.mockResolvedValue({ data: sessionView });
    const { result } = renderHook(() => useVerifyOtp(), { wrapper });
    await act(() => result.current.mutateAsync({ otp: '123456', remember: true }));
    expect(client.getQueryData(shopAccountKeys.contracts)).toBeUndefined();
    expect(client.getQueryData(shopAccountKeys.payStatus(TRACKING_ID))).toBeUndefined();
    expect(client.getQueryData(shopAccountKeys.session)).toEqual(sessionView);
  });

  it('ออกจากระบบ: 401 = ถือว่าออกแล้ว · ล้าง storage และ cache', async () => {
    markPortalVerified();
    savePendingPay({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: 'c1',
      installmentNo: 5,
    });
    client.setQueryData(shopAccountKeys.contracts, contractsResponse());
    post.mockRejectedValue(httpError(401));
    const { result } = renderHook(() => useLogout(), { wrapper });
    await act(() => result.current.mutateAsync('all-devices'));
    expect(post).toHaveBeenCalledWith('/api/shop/account/logout-all', {});
    expect(hadPortalSession()).toBe(false);
    expect(sessionStorage.length).toBe(0);
    expect(client.getQueryData(shopAccountKeys.contracts)).toBeUndefined();
  });

  it('ผลชำระ PAID = โหลดสัญญา/ประวัติ/ใบเสร็จใหม่', async () => {
    get.mockResolvedValue({
      data: { paymentId: TRACKING_ID, status: 'PAID', amount: 1515.83 },
    });
    client.setQueryData(shopAccountKeys.contracts, contractsResponse());
    const { result } = renderHook(() => usePayStatus(TRACKING_ID), { wrapper });
    await waitFor(() => expect(result.current.data?.status).toBe('PAID'));
    expect(get).toHaveBeenCalledWith(`/api/shop/account/pay/${TRACKING_ID}/status`);
    await waitFor(() =>
      expect(client.getQueryState(shopAccountKeys.contracts)?.isInvalidated).toBe(true),
    );
    expect(result.current.pollsExhausted).toBe(false);
  });
});
