import { expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CustomerSelectStep } from './CustomerSelectStep';
import { ProductSelectStep } from './ProductSelectStep';
import type { Customer, Product } from '../types';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { role: 'SALES' } }) }));
it('shows the restored customer outside the search page and starts credit from the existing selection', () => {
  const onOpenCredit = vi.fn();
  render(<CustomerSelectStep customers={[]} customerSearch="" setCustomerSearch={vi.fn()}
    selectedCustomer={{ id: 'customer-a', name: 'ลูกค้าที่กู้คืน', nationalId: '1234567890123' } as Customer}
    setSelectedCustomer={vi.fn()} onNext={vi.fn()} latestCreditCheck={null} customerCreditApproved={false}
    onOpenCredit={onOpenCredit} onOpenCustomerModal={vi.fn()} blacklist={{ level: 'NONE', reasons: [], checkedAt: 't' }} blacklistStatus="ready" onRetryBlacklist={vi.fn()}
    overrideAccepted={false} setOverrideAccepted={vi.fn()} overrideReason="" setOverrideReason={vi.fn()} />);
  expect(screen.getByText('ลูกค้าที่กู้คืน')).toBeVisible();
  expect(screen.queryByText('ไม่พบลูกค้า')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ไปตรวจเครดิต' }));
  expect(onOpenCredit).toHaveBeenCalledOnce();
});
it('shows the restored stock item even outside the current product search page', () => {
  // ร่างรุ่นเก่าไม่มีรุ่น/ความจุ → ชื่อสินค้าเป็นหัวแถวและหัวแถบล่าง
  render(<ProductSelectStep products={[]} productSearch="" setProductSearch={vi.fn()}
    deviceOrigin="" setDeviceOrigin={vi.fn()}
    selectedProduct={{ id: 'product-a', name: 'สินค้าที่กู้คืน', brand: 'Apple', model: '', category: 'PHONE_USED', prices: [] } as unknown as Product}
    setSelectedProduct={vi.fn()} onNext={vi.fn()} />);
  expect(screen.getByRole('radio', { name: /สินค้าที่กู้คืน/ })).toBeChecked();
  expect(screen.getAllByText('สินค้าที่กู้คืน').length).toBeGreaterThan(0);
  expect(screen.queryByText('ยังไม่มีเครื่องพร้อมขาย')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /ถัดไป: เลือกลูกค้า/ })).toBeEnabled();
});
