import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      name: 'สมหญิง ทดลองดี',
      nickname: 'แนน',
      displayName: 'สมหญิง ทดลองดี (แนน)',
      role: 'SALES',
      branchId: 'b1',
      branchName: 'สาขาตัวอย่าง',
    },
    logout: vi.fn(),
  }),
}));
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'light', setTheme: vi.fn() }) }));
vi.mock('../LayoutContext', () => ({ useLayout: () => ({ setMobileSidebarOpen: vi.fn() }) }));
vi.mock('@/components/CommandPalette', () => ({ useCommandPalette: () => ({ open: vi.fn() }) }));
vi.mock('../Sidebar', () => ({ ChatUnreadBadge: () => null }));
vi.mock('@/hooks/useUnreadNotifications', () => ({ useUnreadNotifications: () => 0 }));

import TopBar from '../TopBar';

describe('TopBar — ชื่อผู้ใช้ที่ล็อกอิน "ชื่อ นามสกุล (ชื่อเล่น)" (2 ธ.ค. 2569)', () => {
  it('ปุ่มเมนูผู้ใช้แสดง displayName (มี title ชื่อเต็ม) · อักษรย่อยังมาจากชื่อจริง', () => {
    render(
      <MemoryRouter>
        <TopBar />
      </MemoryRouter>,
    );
    const name = screen.getByTitle('สมหญิง ทดลองดี (แนน)');
    expect(name).toHaveTextContent('สมหญิง ทดลองดี (แนน)');
    const trigger = screen.getByRole('button', { name: 'เมนูผู้ใช้' });
    // อักษรย่อสองตัวจากชื่อ-นามสกุลจริง ไม่ใช่จากวงเล็บชื่อเล่น
    expect(trigger).toHaveTextContent(/^สท/);
  });
});
