import type { ReactNode } from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { profileView, sessionView } from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost } from '@/test/portal-test-utils';
import { hadPortalSession, markPortalVerified } from '@/lib/portal-storage';
import ProfilePage from './ProfilePage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

function renderProfile() {
  return renderPortal(<ProfilePage />, { entry: '/contract/profile' });
}

afterEach(() => {
  get.mockReset();
  post.mockReset();
  localStorage.clear();
});

describe('หน้า /contract/profile (กระดาน 12)', () => {
  it('ชื่อ · เบอร์ซ่อนกลาง · จำเครื่องถึงวันไหน · ติดต่อสาขา', async () => {
    routeGet(get, { profile: profileView, session: sessionView });
    renderProfile();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ข้อมูลของฉัน' }),
    ).toBeInTheDocument();
    for (const text of [
      'ชื่อ',
      'สมหญิง ใจดี',
      'เบอร์โทร',
      '081-XXX-5678',
      'เครื่องนี้',
      'จำไว้ถึง 30 ธ.ค. 2569',
      'ใช้เมื่อเคยยืนยันในเครื่องคนอื่น หรือมือถือหาย',
    ]) {
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText(/ต้องการแก้ชื่อหรือเบอร์ ติดต่อสาขา/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute(
      'href',
      'tel:0631346356',
    );
    expect(screen.queryByText('0812345678')).not.toBeInTheDocument();
  });

  it('API ส่งเบอร์เต็มมาโดยพลาด = หน้าเว็บก็ไม่โชว์เต็ม (ซ่อนซ้ำอีกชั้น)', async () => {
    routeGet(get, { profile: { ...profileView, phone: '0812345678' }, session: sessionView });
    renderProfile();
    expect(await screen.findByText('081-XXX-5678')).toBeInTheDocument();
    expect(screen.queryByText(/0812345678|081-234-5678/)).not.toBeInTheDocument();
  });

  it('ไม่ได้ติ๊กจำเครื่อง = "ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง"', async () => {
    routeGet(get, { profile: profileView, session: { ...sessionView, remember: false } });
    renderProfile();
    expect(await screen.findByText('ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง')).toBeInTheDocument();
  });

  it('ออกจากระบบ = POST logout → หน้ายืนยัน · ล้างธงเครื่องนี้', async () => {
    const user = userEvent.setup();
    markPortalVerified();
    routeGet(get, { profile: profileView, session: sessionView });
    routePost(post, { logout: { success: true } });
    renderProfile();
    await user.click(await screen.findByRole('button', { name: 'ออกจากระบบ' }));
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(post).toHaveBeenCalledWith('/api/shop/account/logout', {});
    expect(hadPortalSession()).toBe(false);
  });

  it('กด "ออกจากระบบ" สองครั้งติดกัน = ยิง logout ครั้งเดียว', async () => {
    routeGet(get, { profile: profileView, session: sessionView });
    routePost(post, { logout: { success: true } });
    renderProfile();
    const button = await screen.findByRole('button', { name: 'ออกจากระบบ' });
    await act(async () => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('ออกจากระบบทุกเครื่อง = ยืนยันก่อน · ยกเลิกได้ · ยืนยัน = POST logout-all', async () => {
    const user = userEvent.setup();
    routeGet(get, { profile: profileView, session: sessionView });
    routePost(post, { 'logout-all': { success: true, revokedCount: 2 } });
    renderProfile();
    await user.click(await screen.findByRole('button', { name: 'ออกจากระบบทุกเครื่อง' }));
    const dialog = await screen.findByRole('dialog', { name: 'ออกจากระบบทุกเครื่อง?' });
    expect(dialog).toHaveTextContent(
      'ทุกเครื่องที่จำไว้ รวมเครื่องนี้ ต้องกรอกเบอร์และรหัสใหม่ก่อนดูสัญญา',
    );
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'ออกจากระบบทุกเครื่อง' }));
    await user.click(await screen.findByRole('button', { name: 'ออกทุกเครื่อง' }));
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(post).toHaveBeenCalledWith('/api/shop/account/logout-all', {});
  });

  it('กด "ออกทุกเครื่อง" สองครั้งติดกัน = ยิง logout-all ครั้งเดียว', async () => {
    const user = userEvent.setup();
    routeGet(get, { profile: profileView, session: sessionView });
    routePost(post, { 'logout-all': { success: true, revokedCount: 1 } });
    renderProfile();
    await user.click(await screen.findByRole('button', { name: 'ออกจากระบบทุกเครื่อง' }));
    const confirm = await screen.findByRole('button', { name: 'ออกทุกเครื่อง' });
    await act(async () => {
      confirm.click();
      confirm.click();
    });
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(post).toHaveBeenCalledTimes(1);
  });
});
