import { describe, it, expect } from 'vitest';
import { minimumQuantity } from './MinimumCalculator';
import { orderCoverage, type OrderRule } from './stock-order-coverage';
const rule: OrderRule = {
  reorderPointId: 'a',
  brand: 'Apple',
  model: 'iPhone 16',
  storage: '128GB',
  category: 'PHONE_USED',
  branch: { id: 'b', name: 'ร้าน' },
  currentStock: 1,
  minQuantity: 2,
  reorderQuantity: 4,
  incoming: [],
};
const due = '2026-12-05',
  today = '2026-12-01';
const line = (remaining: number, expectedDate: string | null) => ({
  poNumber: 'PO',
  remaining,
  expectedDate,
});
describe('stock ordering', () => {
  it('rounds up usage for the complete lead time and adds the buffer', () => {
    expect(minimumQuantity('5', '30', '7', '1')).toBe(3);
    expect(minimumQuantity('5', '0', '1', '1')).toBeNull();
  });
  it('requires strictly more than the threshold even when an arrival is unconfirmed', () => {
    expect(orderCoverage({ ...rule, incoming: [line(1, null)] }, due, '1', today).group).toBe(
      'order',
    );
    expect(orderCoverage({ ...rule, incoming: [line(2, null)] }, due, '1', today).group).toBe(
      'track',
    );
  });
  it('counts only lines expected to be ready by the required day', () => {
    const onTime = line(2, '2026-12-04'),
      late = line(5, '2026-12-06');
    expect(orderCoverage({ ...rule, incoming: [onTime, late] }, due, '1', today).status).toBe(
      'ติดตามการส่ง',
    );
    expect(orderCoverage({ ...rule, incoming: [onTime, late] }, due, '2', today).group).toBe(
      'order',
    );
  });
  it('considers the actual quantity of an undated shipment and unapproved orders', () => {
    const shortage = {
      ...rule,
      currentStock: 0,
      minQuantity: 5,
      incoming: [line(9, '2026-12-09'), line(1, null)],
    };
    expect(orderCoverage(shortage, due, '0', today).group).toBe('order');
    expect(
      orderCoverage(
        { ...shortage, incoming: [], pendingApproval: [line(1, null)] },
        due,
        '0',
        today,
      ).group,
    ).toBe('order');
  });
  it('keeps pending approval, central warehouse orders and denied PO reads distinct', () => {
    const pending = [line(2, null)];
    expect(orderCoverage({ ...rule, pendingApproval: pending }, due, '0', today).status).toBe(
      'รออนุมัติใบสั่งซื้อ',
    );
    expect(orderCoverage({ ...rule, orderedToWarehouse: pending }, due, '0', today).status).toBe(
      'ติดตามการโอนจากคลังกลาง',
    );
    expect(orderCoverage({ ...rule, incoming: null }, due, '0', today).status).toMatch(/สิทธิ์/);
  });
});
