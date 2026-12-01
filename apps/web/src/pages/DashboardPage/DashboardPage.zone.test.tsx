import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router';
import DashboardPage from './index';

/**
 * หน้า `/` เลือกหน้าตามโซนที่สวิตช์เมนูอยู่ (spec §3): โซนหน้าร้าน → ShopHome ทุกบทบาท;
 * โซนการเงิน → ของเดิม (SALES → StaffHome, อื่น → ManagementDashboard)
 */
const state = vi.hoisted(() => ({ role: 'OWNER', zone: 'shop' }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u-1', name: 'ผู้ใช้ทดสอบ', role: state.role } }),
}));
vi.mock('@/components/layout/LayoutContext', () => ({
  useLayout: () => ({ workZone: state.zone, currentZone: state.zone }),
}));
vi.mock('@/pages/OwnerHomePage', () => ({ default: () => <main aria-label="owner-home" /> }));
vi.mock('@/pages/ShopHomePage', () => ({ default: () => <main aria-label="shop-home" /> }));
vi.mock('./ManagementDashboard', () => ({ default: () => <main aria-label="management" /> }));
vi.mock('./components/StaffHome', () => ({ default: () => <main aria-label="staff-home" /> }));

beforeEach(() => {
  state.role = 'OWNER';
  state.zone = 'shop';
});

describe('DashboardPage เลือกหน้าตามโซน × บทบาท', () => {
  it('opens the owner summary for a legacy SHOP link resolved into the only granted FINANCE zone', async () => {
    state.zone = 'fin';
    render(<MemoryRouter initialEntries={['/?zone=shop']}><DashboardPage /></MemoryRouter>);
    expect(await screen.findByLabelText('owner-home')).toBeInTheDocument();
  });

  it.each([
    ['OWNER', 'shop', 'owner-home'],
    ['SALES', 'shop', 'shop-home'],
    ['FINANCE_MANAGER', 'shop', 'shop-home'],
    ['OWNER', 'fin', 'management'],
    ['SALES', 'fin', 'staff-home'],
  ])('%s ในโซน %s → %s', async (role, zone, expected) => {
    state.role = role;
    state.zone = zone;
    render(<MemoryRouter initialEntries={['/?zone=' + zone]}><DashboardPage /></MemoryRouter>);
    expect(await screen.findByLabelText(expected)).toBeInTheDocument();
  });
});
