import { shopProductEditCards } from '../../line-oa/flex-messages/shop-product-edit.flex';

it('preserves long Thai values across numbered Giga bubbles and keeps identifiers out of alt text', () => {
  const value = 'รายละเอียดสินค้า'.repeat(300);
  const cards = shopProductEditCards(
    {
      branch: 'ลพบุรี',
      model: 'iPhone 15',
      imei: '001234567890123',
      actor: 'เมย์',
      at: new Date('2026-12-02T17:10:00Z'),
    },
    [{ label: 'ประกัน', before: null, after: value }],
  );
  expect(cards.length).toBeGreaterThan(1);
  const combined = cards.map((card) => JSON.stringify(card.flex.contents)).join('');
  expect(combined).toContain('ยังไม่ระบุ');
  expect(combined).toContain('00:10');
  const reconstructed = cards.flatMap(card => card.lines)
    .filter(line => line.startsWith('ใหม่  ')).map(line => line.slice('ใหม่  '.length)).join('');
  expect(reconstructed).toBe(value);
  for (const card of cards) {
    expect(card.flex.contents).toMatchObject({ size: 'giga' });
    expect(Buffer.byteLength(JSON.stringify(card.flex.contents))).toBeLessThan(30000);
    expect(card.flex.altText).toContain('เปลี่ยน 1 รายการ');
    expect(card.flex.altText).not.toContain('001234567890123');
  }
});

it('labels a serial number correctly when a device has no IMEI', () => {
  const [card] = shopProductEditCards(
    { branch: 'ลพบุรี', model: 'iPad', imei: null, serial: 'TABLET123', actor: 'เมย์', at: new Date() },
    [{ label: 'สี', before: 'ดำ', after: 'เงิน' }],
  );
  expect(card.lines).toContain('Serial TABLET123');
  expect(card.flex.altText).not.toContain('TABLET123');
});

it('counts changed entries once each, including distinct price rows with the same label', () => {
  const info = { branch:'ลพบุรี', model:'iPhone', imei:null, actor:'เมย์', at:new Date() };
  expect(shopProductEditCards(info, [])).toEqual([]);
  const changes = [
    {label:'ราคาขาย',before:'ปกติ ฿900',after:'ปกติ ฿1,000'},
    {label:'ราคาขาย',before:null,after:'สมาชิก ฿850'},
    {label:'รูปด้านหน้า',before:'0 รูป',after:'1 รูป (เพิ่ม 1 รูป)'},
  ];
  const [card] = shopProductEditCards(info,changes);
  expect(card.flex.altText).toContain('เปลี่ยน 3 รายการ');
  expect(JSON.stringify(card.flex.contents)).toContain('เปลี่ยน 3 รายการ');
});
