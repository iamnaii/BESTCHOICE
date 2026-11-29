import { tooltifyInventoryKind } from './tooltify-inventory-kind';
it('classifies documented source exceptions without guessing other unknown names', () => {
  expect(tooltifyInventoryKind('-', 'ส่วนลดเงินดาวน์ 500')).toBe('non-stock');
  expect(tooltifyInventoryKind('-', 'iPhone 15 Plus 128GB Black (สีดำ)')).toBe('devices');
  expect(tooltifyInventoryKind('-', 'iPhone unknown')).toBe('unknown');
  expect(tooltifyInventoryKind('Accessories', 'ส่วนลดเงินดาวน์ 500')).toBe('accessories');
});

it('excludes the documented out-of-province discount even when Tooltify categorized it as an accessory', () => {
  expect(tooltifyInventoryKind('Accessories', 'ส่วนลดลูกค้าต่างจังหวัด')).toBe('non-stock');
});
