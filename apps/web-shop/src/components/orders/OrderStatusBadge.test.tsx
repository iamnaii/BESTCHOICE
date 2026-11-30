import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import OrderStatusBadge from './OrderStatusBadge';

// คำสั่งซื้อแบบรับที่ร้านใช้ป้ายของการรับเครื่อง (ร่างข้อความจัดส่ง 30 พ.ย. หมวด 4)
it.each([
  ['PACKING', 'BRANCH_PICKUP', 'กำลังเตรียมเครื่อง'],
  ['SHIPPED', 'BRANCH_PICKUP', 'พร้อมรับที่ร้าน'],
  ['DELIVERED', 'BRANCH_PICKUP', 'รับเครื่องแล้ว'],
  ['PAID', 'BRANCH_PICKUP', 'ชำระแล้ว'],
  ['SHIPPED', 'THAILAND_POST', 'จัดส่งแล้ว'],
  ['DELIVERED', undefined, 'ส่งถึงแล้ว'],
])('status %s with method %s shows %s', (status, method, text) => {
  render(<OrderStatusBadge status={status} shippingMethod={method} />);
  expect(screen.getByText(text)).toBeInTheDocument();
});
