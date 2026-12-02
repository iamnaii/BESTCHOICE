import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ default: { get: apiGet }, getErrorMessage: (e: unknown) => String(e) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const exportToExcel = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/utils/excel.util', () => ({ exportToExcel }));

import AuditLogsPage from './AuditLogsPage';

describe('AuditLogsPage — S1-04 ช่องกรองหน้าตาเดียวกัน', () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiGet.mockImplementation(async (url: string) => ({
      data: url === '/audit/logs'
        ? { data: [], total: 0 }
        : { todayCount: 0, weekCount: 0, totalCount: 0, recentErrors: 0 },
    }));
  });

  it('ช่อง "รายการ" ใช้ formControlClass (ขอบ border-input พื้น bg-background) · ช่องวันที่เว้นที่ให้ไอคอนปฏิทิน', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <AuditLogsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const entity = await screen.findByLabelText('รายการ');
    expect(entity).toHaveClass('rounded-lg', 'border-input', 'bg-background');
    // className เดิม "px-3" ทับ "pr-9" ของ ThaiDateInput (tailwind-merge) ⇒ ไอคอนทับตัวอักษร (F4)
    for (const label of ['จากวันที่', 'ถึงวันที่']) {
      expect(screen.getByLabelText(label)).toHaveClass('pr-9');
    }
  });
});

describe('AuditLogsPage — ชื่อผู้ใช้ "ชื่อ นามสกุล (ชื่อเล่น)" (2 ธ.ค. 2569)', () => {
  it('ช่องผู้ใช้ในตารางแสดงชื่อเต็ม + ชื่อเล่น', async () => {
    apiGet.mockReset();
    apiGet.mockImplementation(async (url: string) => ({
      data: url === '/audit/logs'
        ? {
            data: [
              {
                id: 'log-1',
                action: 'UPDATE',
                entity: 'contract',
                entityId: 'abcdef1234567890',
                createdAt: '2026-12-01T03:00:00.000Z',
                user: { id: 'u1', name: 'สมพร ทดสอบ', nickname: 'พร', email: 'u1@example.invalid' },
              },
            ],
            total: 1,
          }
        : { todayCount: 0, weekCount: 0, totalCount: 0, recentErrors: 0 },
    }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <AuditLogsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect((await screen.findAllByText('สมพร ทดสอบ (พร)')).length).toBeGreaterThan(0);

    // ไฟล์ Excel: คอลัมน์ผู้ใช้กว้าง 24 ให้ "ชื่อ นามสกุล (ชื่อเล่น)" ไม่ล้น
    fireEvent.click(screen.getByRole('button', { name: /ส่งออก Excel/ }));
    await waitFor(() => expect(exportToExcel).toHaveBeenCalledTimes(1));
    const arg = exportToExcel.mock.calls[0][0];
    expect(arg.columns.find((c: { key: string }) => c.key === 'user')).toMatchObject({ width: 24 });
    expect(arg.data[0].user).toBe('สมพร ทดสอบ (พร)');
  });
});
