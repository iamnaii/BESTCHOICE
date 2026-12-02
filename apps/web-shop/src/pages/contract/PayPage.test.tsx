import type { ReactNode } from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { CONTRACT_ID, NOW, TRACKING_ID, contract, contractsResponse } from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost, testQueryClient } from '@/test/portal-test-utils';
import { portalRuntime } from '@/lib/portal-api';
import { readPendingPay, savePendingPay } from '@/lib/portal-storage';
import { shopAccountKeys } from '@/hooks/useShopAccount';
import PayPage from './PayPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const PAYMENT_URL = 'https://pay.example.test/qr/abc';
const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;
const statusPath = `pay/${TRACKING_ID}/status`;

function renderPay(state: unknown, client = testQueryClient()) {
  return renderPortal(<PayPage />, { entry: { pathname: '/contract/pay', state }, client });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
});

describe('เริ่มชำระค่างวด (กระดาน 7)', () => {
  it('ยอด งวด สัญญา และข้อความตาม mockup', async () => {
    routeGet(get, { contracts: contractsResponse() });
    renderPay({ contractId: CONTRACT_ID });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'ชำระค่างวด งวดที่ 5 · สัญญา BCP2610-00123',
      }),
    ).toBeInTheDocument();
    for (const text of [
      '1,515.83 บาท',
      'สแกนด้วยแอปธนาคาร หรือบันทึกภาพหน้าจอแล้วเปิดในแอปธนาคาร',
      'QR ใช้ได้ 30 นาที',
      'ระบบเลือกงวดที่ค้างเก่าที่สุดให้เอง · เงินเข้าแล้วใบเสร็จจะอยู่ใน "ใบเสร็จของฉัน"',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'สัญญาของฉัน' })).toHaveAttribute('href', '/contract');
  });

  it('กด "ชำระด้วย QR" = ส่ง contractId/purpose/ยอดบนจอ (ไม่มีเลขงวด) → จำการชำระ → ไปหน้า PaySolutions', async () => {
    const user = userEvent.setup();
    const assign = vi.spyOn(portalRuntime, 'assign').mockImplementation(() => undefined);
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PENDING', amount: 1515.83 },
    });
    routePost(post, {
      pay: { paymentUrl: PAYMENT_URL, trackingId: TRACKING_ID, amount: 1515.83 },
    });
    renderPay({ contractId: CONTRACT_ID });
    await user.click(await screen.findByRole('button', { name: 'ชำระด้วย QR' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/shop/account/pay', {
        contractId: CONTRACT_ID,
        purpose: 'INSTALLMENT',
        expectedAmount: 1515.83,
      }),
    );
    await waitFor(() => expect(assign).toHaveBeenCalledWith(PAYMENT_URL));
    expect(readPendingPay()).toEqual({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`);
  });

  it('ครบเพดาน 5 ครั้ง/24 ชม. = กล่อง "สร้าง QR ครบจำนวนแล้ว" + ข้อความ server ตามตัวอักษร', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    routePost(post, {
      pay: httpError(400, { message: 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง' }),
    });
    renderPay({ contractId: CONTRACT_ID });
    await user.click(await screen.findByRole('button', { name: 'ชำระด้วย QR' }));
    expect(
      await screen.findByRole('heading', { name: 'สร้าง QR ครบจำนวนแล้ว' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง ลองใหม่ภายหลัง หรือโทรหาสาขา/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute(
      'href',
      'tel:0631346356',
    );
  });

  it('400 อื่น (เช่นสัญญาชำระไม่ได้ / ยอดเปลี่ยน) = แสดงข้อความ server ตามตัวอักษร + ลองอีกครั้ง', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    routePost(post, {
      pay: httpError(400, { message: 'สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา' }),
    });
    renderPay({ contractId: CONTRACT_ID });
    await user.click(await screen.findByRole('button', { name: 'ชำระด้วย QR' }));
    expect(
      await screen.findByText('สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }));
    expect(
      screen.queryByText('สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา'),
    ).not.toBeInTheDocument();
  });

  it('กดชำระสองครั้งติด ๆ = สร้าง QR ครั้งเดียว (กันนับเพดาน 5 ครั้ง)', async () => {
    const user = userEvent.setup();
    vi.spyOn(portalRuntime, 'assign').mockImplementation(() => undefined);
    routeGet(get, { contracts: contractsResponse() });
    routePost(post, {
      pay: { paymentUrl: PAYMENT_URL, trackingId: TRACKING_ID, amount: 1515.83 },
    });
    renderPay({ contractId: CONTRACT_ID });
    const button = await screen.findByRole('button', { name: 'ชำระด้วย QR' });
    await user.dblClick(button);
    button.focus();
    await user.keyboard('{Enter}{Enter}');
    await waitFor(() => expect(portalRuntime.assign).toHaveBeenCalled());
    expect(post.mock.calls.filter((c) => c[0] === '/api/shop/account/pay')).toHaveLength(1);
  });

  it('คลิกสองครั้งในเฟรมเดียวกัน (ก่อน render ใหม่) = สร้าง QR ครั้งเดียว', async () => {
    vi.spyOn(portalRuntime, 'assign').mockImplementation(() => undefined);
    routeGet(get, { contracts: contractsResponse() });
    routePost(post, {
      pay: { paymentUrl: PAYMENT_URL, trackingId: TRACKING_ID, amount: 1515.83 },
    });
    renderPay({ contractId: CONTRACT_ID });
    const button = await screen.findByRole('button', { name: 'ชำระด้วย QR' });
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(portalRuntime.assign).toHaveBeenCalled());
    expect(post.mock.calls.filter((c) => c[0] === '/api/shop/account/pay')).toHaveLength(1);
  });

  it('ไม่มีงวดค้าง = "ไม่มีงวดค้างชำระ" ไม่มีปุ่มชำระ', async () => {
    routeGet(get, {
      contracts: contractsResponse({ contracts: [contract({ status: 'COMPLETED' }, 12)] }),
    });
    renderPay({ contractId: CONTRACT_ID });
    expect(await screen.findByText('ไม่มีงวดค้างชำระ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ชำระด้วย QR' })).not.toBeInTheDocument();
  });
});

describe('ผลการชำระ (กระดาน 7–8)', () => {
  it('รอผล = "กำลังรอการชำระเงิน"', async () => {
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PENDING', amount: 1515.83 },
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(await screen.findByText('กำลังรอการชำระเงิน')).toBeInTheDocument();
    expect(
      screen.getByText('หน้านี้เปลี่ยนเองเมื่อเงินเข้า ไม่ต้องกดอะไรเพิ่ม'),
    ).toBeInTheDocument();
  });

  it('สำเร็จ = รายการ ยอด งวดถัดไป (จากสัญญาที่โหลดใหม่) + ปุ่ม · ล้างการชำระที่จำไว้', async () => {
    savePendingPay({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    routeGet(get, {
      contracts: contractsResponse({ contracts: [contract({}, 5)] }),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PAID', amount: 1515.83 },
    });
    const impl = get.getMockImplementation()!;
    get.mockImplementation((...a: unknown[]) => {
      vi.setSystemTime(new Date(Date.now() + 1000));
      return impl(...a);
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ชำระเงินสำเร็จ' }),
    ).toBeInTheDocument();
    expect(screen.getByText('ระบบบันทึกการชำระเรียบร้อยแล้ว')).toBeInTheDocument();
    expect(screen.getByText('ค่างวด งวดที่ 5')).toBeInTheDocument();
    expect(screen.getByText('1,515.83 บาท')).toBeInTheDocument();
    expect(await screen.findByText('15 ม.ค. 2570')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ดูใบเสร็จของฉัน' })).toHaveAttribute(
      'href',
      '/contract/receipts',
    );
    expect(screen.getByRole('link', { name: 'กลับไปดูสัญญา' })).toHaveAttribute(
      'href',
      '/contract',
    );
    await waitFor(() => expect(readPendingPay()).toBeNull());
  });

  it('สำเร็จแต่โหลดสัญญาใหม่ไม่ได้ = ไม่แสดงวันครบกำหนดของงวดที่เพิ่งชำระ', async () => {
    const client = testQueryClient();
    client.setQueryData(
      shopAccountKeys.contracts,
      contractsResponse({ contracts: [contract({}, 4)] }),
    );
    vi.setSystemTime(new Date(NOW.getTime() + 60_000));
    savePendingPay({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    routeGet(get, {
      contracts: new Error('network'),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PAID', amount: 1515.83 },
    });
    renderPay({ trackingId: TRACKING_ID }, client);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ชำระเงินสำเร็จ' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(get.mock.calls.some((c) => c[0].endsWith('/contracts'))).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('15 ธ.ค. 2569')).not.toBeInTheDocument();
    expect(screen.queryByText('งวดถัดไป')).not.toBeInTheDocument();
  });

  it('สำเร็จ + สัญญาโหลดใหม่ได้ = แสดงวันครบกำหนดของงวดถัดไป (งวดที่ 6)', async () => {
    const client = testQueryClient();
    client.setQueryData(
      shopAccountKeys.contracts,
      contractsResponse({ contracts: [contract({}, 4)] }),
    );
    vi.setSystemTime(new Date(NOW.getTime() + 60_000));
    savePendingPay({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    routeGet(get, {
      contracts: contractsResponse({ contracts: [contract({}, 5)] }),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PAID', amount: 1515.83 },
    });
    const impl = get.getMockImplementation()!;
    get.mockImplementation((...a: unknown[]) => {
      vi.setSystemTime(new Date(Date.now() + 1000));
      return impl(...a);
    });
    renderPay({ trackingId: TRACKING_ID }, client);
    expect(await screen.findByText('15 ม.ค. 2570')).toBeInTheDocument();
    expect(screen.queryByText('15 ธ.ค. 2569')).not.toBeInTheDocument();
  });

  it('ไม่สำเร็จ = ล้างการชำระที่จำไว้ด้วย', async () => {
    savePendingPay({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: { paymentId: TRACKING_ID, status: 'FAILED', amount: 1515.83 },
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(
      await screen.findByRole('heading', { name: 'การชำระเงินไม่สำเร็จ' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(readPendingPay()).toBeNull());
    expect(screen.getByRole('link', { name: 'ลองอีกครั้ง' })).toBeInTheDocument();
  });

  it('"ตรวจอีกครั้ง" ปิดปุ่มระหว่างกำลังถามผล (ไม่ยิงซ้ำ)', async () => {
    const user = userEvent.setup();
    const client = testQueryClient();
    const pending = { paymentId: TRACKING_ID, status: 'PENDING' as const, amount: 1515.83 };
    for (let i = 0; i < 60; i += 1)
      client.setQueryData(shopAccountKeys.payStatus(TRACKING_ID), pending);
    let statusCalls = 0;
    get.mockImplementation(async (url: string) => {
      if (url.endsWith('/contracts')) return { data: contractsResponse() };
      statusCalls += 1;
      return new Promise(() => undefined);
    });
    renderPay({ trackingId: TRACKING_ID }, client);
    await screen.findByRole('heading', { name: 'ยังไม่ได้รับผลการชำระ' });
    await waitFor(() => expect(statusCalls).toBeGreaterThan(0));
    const before = statusCalls;
    const busy = screen.getByRole('button');
    expect(busy).toBeDisabled();
    await user.click(busy);
    expect(statusCalls).toBe(before);
  });

  it('ไม่สำเร็จ = สาเหตุ + เลขอ้างอิง + ลองอีกครั้ง (กลับหน้าเริ่มชำระของสัญญาเดิม)', async () => {
    const user = userEvent.setup();
    savePendingPay({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: {
        paymentId: TRACKING_ID,
        status: 'FAILED',
        amount: 1515.83,
        gatewayRef: 'PS2611301452',
      },
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(
      await screen.findByRole('heading', { name: 'การชำระเงินไม่สำเร็จ' }),
    ).toBeInTheDocument();
    for (const text of [
      'สาเหตุที่เป็นไปได้:',
      'ยอดเงินในบัญชีไม่เพียงพอ',
      'QR Code หมดอายุ (ใช้ได้ 30 นาที)',
      'การเชื่อมต่อขัดข้อง ลองใหม่อีกครั้ง',
      'เลขอ้างอิง: PS2611301452',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    await user.click(screen.getByRole('link', { name: 'ลองอีกครั้ง' }));
    expect(location()).toBe(`/contract/pay|{"contractId":"${CONTRACT_ID}"}`);
  });

  it('ถามผลไม่ได้ = ข้อความ + "ตรวจอีกครั้ง" · กดแล้วถามใหม่ได้ผล (review m4)', async () => {
    const user = userEvent.setup();
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: httpError(404, { message: 'ไม่พบรายการชำระเงิน' }),
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(await screen.findByText('ไม่พบรายการชำระเงิน')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'กลับไปดูสัญญา' })).toHaveAttribute(
      'href',
      '/contract',
    );

    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PAID', amount: 1515.83 },
    });
    await user.click(screen.getByRole('button', { name: 'ตรวจอีกครั้ง' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ชำระเงินสำเร็จ' }),
    ).toBeInTheDocument();
  });

  it('ถามผลครบแล้วยังไม่มีผล = "ยังไม่ได้รับผลการชำระ" + ตรวจอีกครั้ง', async () => {
    const client = testQueryClient();
    const pending = { paymentId: TRACKING_ID, status: 'PENDING' as const, amount: 1515.83 };
    for (let i = 0; i < 60; i += 1)
      client.setQueryData(shopAccountKeys.payStatus(TRACKING_ID), pending);
    routeGet(get, { contracts: contractsResponse(), [statusPath]: pending });
    renderPay({ trackingId: TRACKING_ID }, client);
    expect(
      await screen.findByRole('heading', { name: 'ยังไม่ได้รับผลการชำระ' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('ถ้าชำระแล้ว ผลจะขึ้นใน "ประวัติชำระเงิน" ภายในไม่กี่นาที'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ตรวจอีกครั้ง' })).toBeInTheDocument();
  });
});
