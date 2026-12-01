import type { ReactNode } from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { TRACKING_ID, sessionView } from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost } from '@/test/portal-test-utils';
import { stashReturnRef } from '@/lib/portal-storage';
import VerifyPage from './VerifyPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const OTP_SENT = { maskedPhone: '081-***-5678', expiresInSeconds: 300 };
const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

function renderVerify(state: unknown = null) {
  return renderPortal(<VerifyPage />, { entry: { pathname: '/contract/verify', state } });
}

async function sendPhone(user: ReturnType<typeof userEvent.setup>, phone = '081-234-5678') {
  await user.type(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน'), phone);
  await user.click(screen.getByRole('button', { name: 'ส่งรหัส OTP' }));
}

beforeEach(() => {
  // ค่าเริ่มต้น = ยังไม่มี session (หน้ายืนยันถาม `GET session` เพื่อข้ามคนที่จำเครื่องไว้ — review M2)
  get.mockReset();
  get.mockRejectedValue(httpError(401, { message: 'ยืนยันตัวตนอีกครั้ง' }));
});

afterEach(() => {
  post.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe('หน้า /contract/verify', () => {
  it('ขั้นกรอกเบอร์ — ข้อความตาม mockup กระดาน 1', () => {
    renderVerify();
    expect(
      screen.getByRole('heading', { level: 1, name: 'ดูสัญญาและค่างวดด้วยเบอร์โทร' }),
    ).toBeInTheDocument();
    for (const text of [
      'สัญญาของฉัน',
      'ระบบจะส่งรหัส 6 หลักทาง SMS ไปที่เบอร์ที่ให้ไว้ตอนซื้อ ไม่ต้องล็อกอิน LINE',
      'ขั้นที่ 1 จาก 2',
      'ใช้เบอร์เดียวกับที่ให้ไว้ตอนทำสัญญาหรือตอนซื้อเครื่อง',
      'รหัสใช้ได้ 5 นาที · ขอรหัสทางหน้าร้านได้วันละ 3 ครั้ง',
      'ยืนยันแล้วทำอะไรได้บ้าง',
      'ชำระค่างวดหรือปิดยอดด้วย QR',
      'ผ่อนกับเราและใช้ LINE น้องเบสอยู่แล้ว ดูสัญญาในแชทได้เหมือนเดิม',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it('เบอร์ไม่ครบ = แจ้งในช่อง ไม่ยิง API', async () => {
    const user = userEvent.setup();
    renderVerify();
    await sendPhone(user, '0812');
    expect(screen.getByText('กรุณากรอกเบอร์โทร 10 หลัก เช่น 081-234-5678')).toBeInTheDocument();
    expect(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('ส่งรหัสแล้ว = ขั้นที่ 2 · ส่งเบอร์ 10 หลัก · "จำเครื่องนี้ 30 วัน" ติ๊กไว้ก่อน (กระดาน 2)', async () => {
    const user = userEvent.setup();
    routePost(post, { 'otp/request': OTP_SENT });
    renderVerify();
    await sendPhone(user);
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/api/shop/account/otp/request', { phone: '0812345678' }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'กรอกรหัส 6 หลัก' }),
    ).toBeInTheDocument();
    expect(screen.getByText('ขั้นที่ 2 จาก 2')).toBeInTheDocument();
    expect(screen.getByText('ส่งรหัสไปที่ 081-XXX-5678 แล้ว')).toBeInTheDocument();
    expect(screen.queryByText(/0812345678|081-234-5678/)).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'จำเครื่องนี้ 30 วัน' })).toBeChecked();
    expect(
      screen.getByText(
        'ถ้าไม่ติ๊ก ระบบจะออกจากระบบให้ภายใน 12 ชั่วโมง · ใช้เครื่องคนอื่น กด "ออกจากระบบ" ทุกครั้ง',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/^ขอรหัสใหม่ได้ในอีก [01]:\d\d$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute(
      'href',
      'tel:0631346356',
    );
    expect(screen.getByText(/ไม่ได้รับ SMS ภายใน 2 นาที\? โทรหาสาขา/)).toBeInTheDocument();
  });

  it('รหัสผิด = "รหัสไม่ถูกต้อง · เหลือลองได้อีก 2 ครั้ง"', async () => {
    const user = userEvent.setup();
    routePost(post, {
      'otp/request': OTP_SENT,
      'otp/verify': httpError(400, { message: 'OTP ไม่ถูกต้อง (เหลือ 2 ครั้ง)' }),
    });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '111111');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    expect(await screen.findByText('รหัสไม่ถูกต้อง · เหลือลองได้อีก 2 ครั้ง')).toBeInTheDocument();
    expect(screen.getByLabelText('รหัส OTP')).toHaveValue('');
  });

  it('ยืนยันสำเร็จ (เอาติ๊กจำเครื่องออก) = ส่ง remember false แล้วไปหน้าสัญญา', async () => {
    const user = userEvent.setup();
    routePost(post, { 'otp/request': OTP_SENT, 'otp/verify': sessionView });
    renderVerify();
    await sendPhone(user);
    await user.click(await screen.findByRole('checkbox', { name: 'จำเครื่องนี้ 30 วัน' }));
    await user.type(screen.getByLabelText('รหัส OTP'), '123456');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    await waitFor(() => expect(location()).toBe('/contract|null'));
    expect(post).toHaveBeenLastCalledWith('/api/shop/account/otp/verify', {
      otp: '123456',
      remember: false,
    });
  });

  it('มีการชำระค้างจากก่อน session หลุด = หลังยืนยันไปหน้าผลชำระ', async () => {
    stashReturnRef(TRACKING_ID);
    const user = userEvent.setup();
    routePost(post, { 'otp/request': OTP_SENT, 'otp/verify': sessionView });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '123456');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    await waitFor(() => expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`));
  });

  it('มี session อยู่แล้ว (จำเครื่อง 30 วัน) = ไปหน้าสัญญาทันที ไม่ขอรหัสใหม่ (review M2)', async () => {
    routeGet(get, { session: sessionView });
    renderVerify();
    await waitFor(() => expect(location()).toBe('/contract|null'));
    expect(get).toHaveBeenCalledWith('/api/shop/account/session');
    expect(post).not.toHaveBeenCalled();
  });

  it('มี session อยู่แล้ว + มีการชำระค้าง = ไปหน้าผลชำระ', async () => {
    stashReturnRef(TRACKING_ID);
    routeGet(get, { session: sessionView });
    renderVerify();
    await waitFor(() => expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`));
  });

  it('งบ SMS หมด = กล่อง "ส่งรหัสไม่ได้ชั่วคราว" (กระดาน 3 ข)', async () => {
    const user = userEvent.setup();
    routePost(post, {
      'otp/request': httpError(429, {
        code: 'SHOP_OTP_BUDGET_EXHAUSTED',
        message: 'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา',
      }),
    });
    renderVerify();
    await sendPhone(user);
    expect(await screen.findByRole('heading', { name: 'ส่งรหัสไม่ได้ชั่วคราว' })).toHaveFocus();
    expect(screen.getByText('ส่งได้อีกครั้งหลังเที่ยงคืน')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute(
      'href',
      'tel:0631346356',
    );
    expect(screen.queryByRole('button', { name: 'ส่งรหัส OTP' })).not.toBeInTheDocument();
  });

  it('ผิดครบ 3 ครั้ง = กล่อง "รหัสนี้ใช้ไม่ได้แล้ว" + นับถอยหลัง (กระดาน 3 ก)', async () => {
    const user = userEvent.setup();
    routePost(post, {
      'otp/request': OTP_SENT,
      'otp/verify': httpError(400, {
        message: 'ใส่ OTP ผิดครบ 3 ครั้งแล้ว — ขอรหัสใหม่ได้ในอีก 4 นาที',
      }),
    });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '999999');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    expect(
      await screen.findByRole('heading', { name: 'รหัสนี้ใช้ไม่ได้แล้ว' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('ใส่รหัสผิดครบ 3 ครั้ง ระบบพักรหัสนี้ไว้เพื่อความปลอดภัย'),
    ).toBeInTheDocument();
    expect(screen.getByText(/^ขอรหัสใหม่ได้ในอีก [34]:\d\d$/)).toBeInTheDocument();
  });

  it('มาจาก session หมด = กล่อง "ยืนยันตัวตนอีกครั้ง" → ปุ่มพาไปกรอกเบอร์ (กระดาน 3 ค)', async () => {
    const user = userEvent.setup();
    renderVerify({ reason: 'expired' });
    expect(screen.getByRole('heading', { name: 'ยืนยันตัวตนอีกครั้ง' })).toBeInTheDocument();
    expect(
      screen.getByText('เพื่อความปลอดภัยของข้อมูลสัญญา กรุณากรอกเบอร์และรหัสใหม่'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ยืนยันด้วยเบอร์โทร' }));
    expect(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน')).toHaveFocus();
  });

  it('ครบ 60 วินาที = ปุ่ม "ขอรหัสใหม่" ส่งเบอร์เดิม · "เปลี่ยนเบอร์" กลับขั้นที่ 1 พร้อมเบอร์เดิม', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    routePost(post, { 'otp/request': OTP_SENT });
    renderVerify();
    await sendPhone(user);
    await screen.findByLabelText('รหัส OTP');
    expect(screen.queryByRole('button', { name: 'ขอรหัสใหม่' })).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(61_000));
    await user.click(await screen.findByRole('button', { name: 'ขอรหัสใหม่' }));
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenLastCalledWith('/api/shop/account/otp/request', { phone: '0812345678' });
    await user.click(screen.getByRole('button', { name: 'เปลี่ยนเบอร์' }));
    expect(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน')).toHaveValue('081-234-5678');
  });

  it('กด Enter ซ้ำที่ช่องเบอร์ = ขอรหัสครั้งเดียว (รีวิว 1)', async () => {
    const user = userEvent.setup();
    post.mockImplementation(() => new Promise(() => {}));
    renderVerify();
    await user.type(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน'), '0812345678{Enter}{Enter}');
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('กด Enter ซ้ำที่ช่องรหัส = ยืนยันครั้งเดียว (รีวิว 1)', async () => {
    const user = userEvent.setup();
    post.mockImplementation(async (url: string) => {
      if (url.endsWith('otp/request')) return { data: OTP_SENT };
      return new Promise(() => {});
    });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '123456{Enter}{Enter}');
    expect(post.mock.calls.filter(([url]) => String(url).endsWith('otp/verify'))).toHaveLength(1);
  });

  it('กดปุ่ม "ส่งรหัส OTP" สองครั้งใน act เดียว = ขอรหัสครั้งเดียว', async () => {
    const user = userEvent.setup();
    post.mockImplementation(() => new Promise(() => {}));
    renderVerify();
    await user.type(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน'), '0812345678');
    await act(async () => {}); // ให้ผลเช็ค session (401) กลับก่อน
    const button = screen.getByRole('button', { name: 'ส่งรหัส OTP' });
    await act(async () => {
      button.click();
      button.click();
    });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('กดปุ่ม "ยืนยัน" สองครั้งใน act เดียว = ยืนยันครั้งเดียว', async () => {
    const user = userEvent.setup();
    post.mockImplementation(async (url: string) => {
      if (url.endsWith('otp/request')) return { data: OTP_SENT };
      return new Promise(() => {});
    });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '123456');
    const button = screen.getByRole('button', { name: 'ยืนยันรหัส' });
    await act(async () => {
      button.click();
      button.click();
    });
    expect(post.mock.calls.filter(([url]) => String(url).endsWith('otp/verify'))).toHaveLength(1);
  });

  it('ส่งฟอร์มขณะเช็ค session ยังไม่กลับ แล้ว session ใช้ได้ = ไม่ขอรหัส ไปหน้าสัญญา (รีวิว 2)', async () => {
    const user = userEvent.setup();
    let resolveSession: (v: unknown) => void = () => {};
    get.mockReturnValue(new Promise((r) => (resolveSession = r)));
    renderVerify();
    await user.type(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน'), '0812345678{Enter}');
    resolveSession({ data: sessionView });
    await waitFor(() => expect(location()).toBe('/contract|null'));
    expect(post).not.toHaveBeenCalled();
  });

  it('ช่อง "จำเครื่องนี้ 30 วัน" กดที่แถวข้อความแล้วสลับได้ (รีวิว 4)', async () => {
    const user = userEvent.setup();
    routePost(post, { 'otp/request': OTP_SENT });
    renderVerify();
    await sendPhone(user);
    const box = await screen.findByRole('checkbox', { name: 'จำเครื่องนี้ 30 วัน' });
    await user.click(screen.getByText(/^ถ้าไม่ติ๊ก ระบบจะออกจากระบบให้/));
    expect(box).not.toBeChecked();
    expect(box.closest('label')).toHaveClass('min-h-11');
  });

  it('นับถอยหลังล็อกไม่ประกาศทุกวินาที (รีวิว 3)', async () => {
    const user = userEvent.setup();
    routePost(post, {
      'otp/request': OTP_SENT,
      'otp/verify': httpError(400, {
        message: 'ใส่ OTP ผิดครบ 3 ครั้งแล้ว — ขอรหัสใหม่ได้ในอีก 4 นาที',
      }),
    });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '999999');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    const countdown = await screen.findByText(/^ขอรหัสใหม่ได้ในอีก [34]:\d\d$/);
    expect(countdown).toHaveAttribute('aria-live', 'off');
  });
});
