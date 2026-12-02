import { shopDailyCard, shopSaleCard, shopSaleVoidedCard } from './shop-group.flex';

const devices = [{ model: 'รุ่น A', imei: '001234567890123' }, { model: 'รุ่น B', imei: null }];
const saleDate = new Date('2026-12-01T16:59:00Z');
const voidDate = new Date('2026-12-01T17:01:00Z');

it('pairs each IMEI with its device and distinguishes a voided bill from the original sale in a notification', () => {
  const sale = shopSaleCard('สยาม', 'ผ่อนร้าน', 'S-00125', devices, 18900, 'สมใจ');
  const cancelled = shopSaleVoidedCard('สยาม', 'ผ่อนร้าน', 'S-00125', devices, 18900, 'สมใจ', voidDate, saleDate, true);
  expect(sale.flex.altText).toBe('ขายสำเร็จ · สยาม · บิล S-00125 · 18,900.00 บาท');
  expect(cancelled.flex.altText).toBe('ยกเลิกบิลขาย · สยาม · บิล S-00125 · 18,900.00 บาท');
  for (const result of [sale, cancelled]) {
    expect(result.flex.contents).toMatchObject({ body: { contents: expect.arrayContaining([
      expect.objectContaining({ contents: [expect.objectContaining({ text: 'รุ่น A' }), expect.objectContaining({ text: 'IMEI 001234567890123' })] }),
      expect.objectContaining({ contents: [expect.objectContaining({ text: 'รุ่น B' })] }),
    ]) } });
  }
  expect(cancelled.lines.join('\n')).toMatch(/ผู้อนุมัติ.*สมใจ/);
  expect(cancelled.lines.join('\n')).toMatch(/วันที่ขายเดิม.*1 ธ.ค./);
  expect(cancelled.lines.join('\n')).toMatch(/ยกเลิกเมื่อ.*2 ธ.ค./);
});

it('separates voided bills from sales and keeps both zeroes and large amounts readable', () => {
  const summary = shopDailyCard('สาขาชื่อยาว'.repeat(14), '2026-12-01', 0, 0, [], false, { bills: 1, amount: 1000000 });
  expect(summary.flex.altText).toContain('ยอดขายรวม 0.00 บาท');
  expect(summary.lines.join('\n')).toContain('ยกเลิกวันนี้ 1 บิล · ยอดตามบิลเดิม 1,000,000.00 บาท');
});
