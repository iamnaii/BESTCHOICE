import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import OrderDetailPage from './OrderDetailPage';
import { AuthContext } from '@/contexts/AuthContext';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get } }));
vi.mock('@/components/layout/ShopLayout', () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
beforeEach(() => vi.clearAllMocks());

const order = {
  orderNumber: 'TEST-ORDER', status: 'PAID', createdAt: '2026-10-16T10:00:00Z',
  product: { name: 'โทรศัพท์ทดสอบ', gallery: [] }, productPrice: '1000',
  shippingMethod: 'THAILAND_POST', shippingFee: '50', totalAmount: '1050',
  shippingAddress: {
    recipientName: 'ลูกค้าทดสอบ', phone: '0800000000', line1: '1/1', subDistrict: 'ทะเลชุบศร',
    district: 'เมืองลพบุรี', province: 'ลพบุรี', postalCode: '15000',
  },
};

const pickupOrder = {
  ...order, status: 'SHIPPED', shippingMethod: 'BRANCH_PICKUP', shippingFee: '0', totalAmount: '1000',
};

function openOrder() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const auth = { customer: { id: 'c1', name: 'บีม', phone: null, lineId: null, loyaltyBalance: 0 }, token: 't', setAuth: vi.fn(), logout: vi.fn(), hydrating: false };
  render(<QueryClientProvider client={client}><AuthContext.Provider value={auth}>
    <MemoryRouter initialEntries={['/orders/TEST-ORDER']}><Routes>
      <Route path="/orders/:orderNumber" element={<OrderDetailPage />} />
    </Routes></MemoryRouter>
  </AuthContext.Provider></QueryClientProvider>);
  return client;
}

it('shows recovery instead of loading forever, and retry loads the order', async () => {
  get.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: order });
  openOrder();
  expect(await screen.findByText('โหลดคำสั่งซื้อไม่สำเร็จ')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'โหลดใหม่' }));
  expect(await screen.findByText('โทรศัพท์ทดสอบ')).toBeInTheDocument();
  expect(screen.queryByText('โหลดคำสั่งซื้อไม่สำเร็จ')).not.toBeInTheDocument();
  expect(get).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenLastCalledWith('/api/shop/orders/TEST-ORDER');
});

it('announces the completed and current steps of a paid order', async () => {
  get.mockResolvedValue({ data: order });
  openOrder();
  const completed = (await screen.findByText('รอชำระ')).closest('li');
  expect(completed).toHaveTextContent('เสร็จแล้ว');
  expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('ชำระแล้ว');
});

it('keeps the loaded order visible when a background refresh fails', async () => {
  get.mockResolvedValueOnce({ data: order }).mockRejectedValue(new Error('offline'));
  const client = openOrder();
  expect(await screen.findByText('โทรศัพท์ทดสอบ')).toBeInTheDocument();
  await act(async () => { await client.refetchQueries({ queryKey: ['order', 'TEST-ORDER'] }); });
  expect(await screen.findByText('อัปเดตสถานะไม่สำเร็จ กำลังแสดงข้อมูลล่าสุดที่โหลดได้')).toBeInTheDocument();
  expect(screen.getByText('โทรศัพท์ทดสอบ')).toBeInTheDocument();
  expect(screen.queryByText('โหลดคำสั่งซื้อไม่สำเร็จ')).not.toBeInTheDocument();
});

// ร่างข้อความจัดส่ง 30 พ.ย. หมวด 4 — แยกรับที่ร้านกับจัดส่ง ไม่แสดงรหัสระบบ
it('shows a delivery order with the carrier name, fee and delivery address', async () => {
  get.mockResolvedValue({ data: { ...order, status: 'SHIPPED' } });
  openOrder();
  expect(await screen.findByText('ค่าจัดส่ง (EMS)')).toBeInTheDocument();
  expect(screen.getByText('฿50')).toBeInTheDocument();
  expect(screen.getByText('ที่อยู่จัดส่ง')).toBeInTheDocument();
  expect(screen.getAllByText('จัดส่งแล้ว').length).toBeGreaterThan(0);
  expect(screen.queryByText(/THAILAND_POST/)).not.toBeInTheDocument();
});

it('shows a pickup order as collected at the shop, free, with the shop address', async () => {
  get.mockResolvedValue({ data: pickupOrder });
  openOrder();
  expect(await screen.findByText('รับที่ร้านลพบุรี')).toBeInTheDocument();
  expect(screen.getByText('ฟรี')).toBeInTheDocument();
  expect(screen.getByText('รับเครื่องที่ร้าน')).toBeInTheDocument();
  expect(screen.getByText(/456\/21 ถนนนารายณ์มหาราช/)).toBeInTheDocument();
  // ป้ายสถานะ + ขั้นตอนปัจจุบันของแถบขั้นตอน
  expect(screen.getAllByText('พร้อมรับที่ร้าน')).toHaveLength(2);
  expect(screen.getByText('เตรียมเครื่อง')).toBeInTheDocument();
  expect(screen.queryByText('ที่อยู่จัดส่ง')).not.toBeInTheDocument();
  expect(screen.queryByText(/จัดส่ง/)).not.toBeInTheDocument();
  expect(screen.queryByText(/BRANCH_PICKUP/)).not.toBeInTheDocument();
});
