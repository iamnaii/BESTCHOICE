import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ default: { get: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock('../assets/api', () => ({
  assetsApi: {
    listAllTransfers: vi.fn().mockResolvedValue({
      data: [
        {
          id: 't1',
          transferId: 'TR-1',
          transferDate: '2026-12-01T00:00:00.000Z',
          fromCustodian: 'ผู้ดูแลเดิม',
          toCustodian: 'ผู้ดูแลใหม่',
          fromLocation: null,
          toLocation: null,
          reason: 'ย้ายสาขา',
          asset: { id: 'a1', assetCode: 'FA-0001', name: 'โน้ตบุ๊ก', serialNo: null, branchId: null },
          // ชื่อสมมุติ
          transferredBy: { id: 'u1', name: 'ทดลอง ใจดี', nickname: 'ต้น' },
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      limit: 50,
    }),
  },
}));

import AssetTransfersListPage from './AssetTransfersListPage';

describe('AssetTransfersListPage — ผู้บันทึก "ชื่อ นามสกุล (ชื่อเล่น)" (คำตัดสินเจ้าของ 2 ธ.ค. 2569)', () => {
  it('คอลัมน์ผู้บันทึกแสดงชื่อพร้อมชื่อเล่น', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AssetTransfersListPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect((await screen.findAllByText('ทดลอง ใจดี (ต้น)')).length).toBeGreaterThan(0);
  });
});
