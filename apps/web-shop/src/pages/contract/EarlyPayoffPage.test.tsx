import type { ReactNode } from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { CONTRACT_ID, TRACKING_ID, contractsResponse, payoffQuote } from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost } from '@/test/portal-test-utils';
import { portalRuntime } from '@/lib/portal-api';
import { readPendingPay } from '@/lib/portal-storage';
import EarlyPayoffPage from './EarlyPayoffPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const quotePath = `early-payoff-quote?contractId=${CONTRACT_ID}`;
const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

function renderPayoff() {
  return renderPortal(<EarlyPayoffPage />, {
    entry: { pathname: '/contract/early-payoff', state: { contractId: CONTRACT_ID } },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
});

describe('หน้า /contract/early-payoff (กระดาน 9)', () => {
  it('ยอด ส่วนลด และรายละเอียดตาม mockup', async () => {
    routeGet(get, { contracts: contractsResponse(), [quotePath]: payoffQuote });
    renderPayoff();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ยอดปิดสัญญา · ส่วนลด 50%' }),
    ).toBeInTheDocument();
    // ป้ายบนสุด + ชื่อแถวส่วนลด (earlyPayoffDiscountCopy — ไม่มีงวดถึงกำหนด)
    expect(screen.getAllByText('ส่วนลดพิเศษ 50%')).toHaveLength(2);
    for (const text of [
      'ประหยัด 1,999.99 บาท จากยอดเต็ม 12,126.64 บาท',
      'รายละเอียดยอดปิด',
      'งวดคงเหลือ',
      '8 งวด',
      'ยอดเต็มก่อนหักส่วนลด',
      '12,126.64 บาท',
      '−1,999.99 บาท',
      'ค่าปรับค้างชำระ',
      '0.00 บาท',
      'ยอดที่ต้องชำระ',
      'ส่วนลดพิเศษ 50% ของดอกเบี้ยงวดที่ยังไม่ถึงกำหนด เป็นสิทธิ์สำหรับลูกค้าที่ปิดสัญญาก่อนกำหนด ยอดจะปิดสัญญาและย้ายกรรมสิทธิ์เครื่องทันทีหลังชำระสำเร็จ',
      'ยอดปิดคิดใหม่ทุกวัน · เปิด QR ปิดยอดได้ทีละใบ ถ้าสร้างไว้แล้วให้ใช้ใบเดิมจนหมดเวลา',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getAllByText('10,126.65 บาท')).toHaveLength(2);
    expect(screen.queryByText('หักยอดชำระบางส่วน')).not.toBeInTheDocument();
  });

  it('ชำระปิดยอด = ส่งยอดปิดของ server · จำว่าเป็นปิดยอด · ไปหน้า PaySolutions', async () => {
    const user = userEvent.setup();
    const assign = vi.spyOn(portalRuntime, 'assign').mockImplementation(() => undefined);
    routeGet(get, {
      contracts: contractsResponse(),
      [quotePath]: payoffQuote,
      [`pay/${TRACKING_ID}/status`]: {
        paymentId: TRACKING_ID,
        status: 'PENDING',
        amount: 10126.65,
      },
    });
    routePost(post, {
      pay: { paymentUrl: 'https://pay.example.test/x', trackingId: TRACKING_ID, amount: 10126.65 },
    });
    renderPayoff();
    await user.click(await screen.findByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/shop/account/pay', {
        contractId: CONTRACT_ID,
        purpose: 'PAYOFF',
        expectedAmount: 10126.65,
      }),
    );
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://pay.example.test/x'));
    expect(readPendingPay()).toEqual({
      trackingId: TRACKING_ID,
      purpose: 'PAYOFF',
      contractId: CONTRACT_ID,
      installmentNo: null,
    });
    expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`);
  });

  it('ยอดปิดคำนวณไม่ได้ (เช่นคำขอคืนเงินรอธนาคาร) = ข้อความ server ตามตัวอักษร ไม่มีปุ่มชำระ', async () => {
    const message =
      'ยังปิดยอดทางหน้าร้านไม่ได้ในขณะนี้ — สัญญานี้มีรายการคืนเงินที่รอธนาคารดำเนินการ กรุณาติดต่อสาขาหรือเจ้าหน้าที่';
    routeGet(get, { contracts: contractsResponse(), [quotePath]: httpError(400, { message }) });
    renderPayoff();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' }),
    ).not.toBeInTheDocument();
  });

  it('QR ปิดยอดที่สร้างไว้แล้ว = ข้อความ server ตามตัวอักษร', async () => {
    const user = userEvent.setup();
    const message =
      'มี QR ปิดยอดของสัญญานี้ที่สร้างไว้แล้ว ใช้ได้ถึง 30/11/2569 15:12 น. — ถ้าชำระไปแล้ว ดูผลได้ที่ประวัติชำระเงินของสัญญา · ถ้ายังไม่ได้ชำระ กรุณารอให้เลยเวลานั้นแล้วกดชำระใหม่';
    routeGet(get, { contracts: contractsResponse(), [quotePath]: payoffQuote });
    routePost(post, { pay: httpError(400, { message }) });
    renderPayoff();
    await user.click(await screen.findByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('ครบเพดาน = กล่อง "สร้าง QR ครบจำนวนแล้ว"', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse(), [quotePath]: payoffQuote });
    routePost(post, {
      pay: httpError(400, { message: 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง' }),
    });
    renderPayoff();
    await user.click(await screen.findByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' }));
    expect(
      await screen.findByRole('heading', { name: 'สร้าง QR ครบจำนวนแล้ว' }),
    ).toBeInTheDocument();
  });

  it('มียอดชำระบางส่วน = แถว "หักยอดชำระบางส่วน"', async () => {
    routeGet(get, {
      contracts: contractsResponse(),
      [quotePath]: { ...payoffQuote, partiallyPaidCredit: 500, totalPayoff: 9626.65 },
    });
    renderPayoff();
    expect(await screen.findByText('หักยอดชำระบางส่วน')).toBeInTheDocument();
    expect(screen.getByText('−500.00 บาท')).toBeInTheDocument();
  });

  it('คลิกสองครั้งในเฟรมเดียวกัน = สร้าง QR ปิดยอดครั้งเดียว', async () => {
    vi.spyOn(portalRuntime, 'assign').mockImplementation(() => undefined);
    routeGet(get, { contracts: contractsResponse(), [quotePath]: payoffQuote });
    routePost(post, {
      pay: { paymentUrl: 'https://pay.example.test/x', trackingId: TRACKING_ID, amount: 10126.65 },
    });
    renderPayoff();
    const button = await screen.findByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' });
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(portalRuntime.assign).toHaveBeenCalled());
    expect(post.mock.calls.filter((c) => c[0] === '/api/shop/account/pay')).toHaveLength(1);
  });
});
