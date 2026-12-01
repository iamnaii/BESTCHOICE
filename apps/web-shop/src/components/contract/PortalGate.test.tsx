import type { ReactNode } from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { CONTRACT_ID, TRACKING_ID, contractsResponse, sessionView } from '@/test/portal-fixtures';
import { renderPortal, routeGet } from '@/test/portal-test-utils';
import { markPortalVerified, savePendingPay, takeReturnRef } from '@/lib/portal-storage';
import { useShopContracts } from '@/hooks/useShopAccount';
import { PortalGate } from './PortalGate';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

function Secret() {
  return <p>ข้อมูลสัญญา</p>;
}

function UsesContracts() {
  const q = useShopContracts();
  return <p>{q.data ? 'มีสัญญา' : 'กำลังโหลด'}</p>;
}

afterEach(() => {
  get.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

describe('PortalGate', () => {
  it('session ใช้ได้ = แสดงเนื้อหา', async () => {
    routeGet(get, { session: sessionView });
    renderPortal(
      <PortalGate>
        <Secret />
      </PortalGate>,
    );
    expect(await screen.findByText('ข้อมูลสัญญา')).toBeInTheDocument();
  });

  it('ไม่มี session (ครั้งแรก) = ไปหน้ายืนยัน ไม่มีข้อความ "ยืนยันตัวตนอีกครั้ง"', async () => {
    routeGet(get, { session: httpError(401, { message: 'ยืนยันตัวตนอีกครั้ง' }) });
    renderPortal(
      <PortalGate>
        <Secret />
      </PortalGate>,
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(screen.queryByText('ข้อมูลสัญญา')).not.toBeInTheDocument();
  });

  it('เครื่องนี้เคยยืนยัน + session หมด = หน้ายืนยันแบบ "ยืนยันตัวตนอีกครั้ง" · เก็บ ref ของการชำระไว้', async () => {
    markPortalVerified();
    routeGet(get, { session: httpError(401) });
    renderPortal(
      <PortalGate>
        <Secret />
      </PortalGate>,
      { entry: `/contract?ref=${TRACKING_ID}`, route: '/contract' },
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(takeReturnRef()).toBe(TRACKING_ID);
  });

  it('401 ระหว่างใช้งาน (คำขออื่น) = กลับหน้ายืนยันแบบ "ยืนยันตัวตนอีกครั้ง"', async () => {
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
  });

  it('401 ระหว่างรอผลชำระ (state มีเลขติดตาม) = เก็บเลขไว้ให้หน้ายืนยันพากลับหน้าผลชำระ (review m3)', async () => {
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
      { entry: { pathname: '/contract/pay', state: { trackingId: TRACKING_ID } } },
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(takeReturnRef()).toBe(TRACKING_ID);
  });

  it('401 บน /contract/pay ที่ state ไม่มีเลข = ใช้รายการชำระค้างของแท็บนี้', async () => {
    savePendingPay({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
      { entry: '/contract/pay' },
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(takeReturnRef()).toBe(TRACKING_ID);
  });

  it('401 บนหน้าอื่น = ไม่หยิบรายการชำระเก่ามาแสดง', async () => {
    savePendingPay({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
      { entry: '/contract/history' },
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(takeReturnRef()).toBeNull();
  });

  it('error อื่น = กล่องเกิดข้อผิดพลาด + ปุ่มโหลดใหม่ที่ยิงซ้ำ', async () => {
    routeGet(get, { session: httpError(503) });
    renderPortal(
      <PortalGate>
        <Secret />
      </PortalGate>,
    );
    // 5xx ลองซ้ำ 1 ครั้ง (portalRetry · หน่วง ~1 วิ) ก่อนขึ้นกล่องข้อผิดพลาด
    const retry = await screen.findByRole('button', { name: 'โหลดใหม่' }, { timeout: 5000 });
    routeGet(get, { session: sessionView, contracts: contractsResponse() });
    await userEvent.click(retry);
    expect(await screen.findByText('ข้อมูลสัญญา')).toBeInTheDocument();
  });

  it('401 ระหว่างใช้งาน = ไม่ล็อกเอาต์ LINE ของหน้าร้านและไม่แตะ storage ล็อกอิน LINE (ข้อกำหนดรีวิว Task 6 ก)', async () => {
    localStorage.setItem('shop_session_id', 'line-session');
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(localStorage.getItem('shop_session_id')).toBe('line-session');
    expect(post).not.toHaveBeenCalled();
  });

  it('หลัง 401 หน้าข้อมูลสัญญาถูกถอดและแคชข้อมูลลูกค้าถูกล้าง (ข้อกำหนดรีวิว Task 6 ข)', async () => {
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    const { client } = renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(screen.queryByText('มีสัญญา')).not.toBeInTheDocument();
    expect(screen.queryByText('กำลังโหลด')).not.toBeInTheDocument();
    expect(client.getQueryData(['shop-account', 'contracts'])).toBeUndefined();
    expect(client.getQueryData(['shop-account', 'session'])).toBeUndefined();
  });
});
