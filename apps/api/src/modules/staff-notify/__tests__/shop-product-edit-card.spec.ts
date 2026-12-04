import { shopProductEditCards } from '../../line-oa/flex-messages/shop-product-edit.flex';

it('preserves long Thai values across numbered Mega bubbles and keeps identifiers out of alt text', () => {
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
    expect(card.flex.contents).toMatchObject({ size: 'mega' });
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

describe('one-row layout (owner picked แบบ ข, 2026-12-04)', () => {
  const info = { branch: 'ลพบุรี', model: 'iPhone 13', imei: '356789104523871', actor: 'แนน', at: new Date('2026-12-03T07:32:00Z') };
  const spansOf = (node: unknown): string[][] => {
    const found: string[][] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n !== 'object') return;
      const o = n as { type?: string; contents?: unknown };
      if (o.type === 'text' && Array.isArray(o.contents)) found.push(o.contents.map((s: { text: string }) => s.text));
      if (Array.isArray(o.contents)) o.contents.forEach(walk);
      for (const key of ['header', 'body', 'footer']) walk((o as Record<string, unknown>)[key]);
    };
    walk(node);
    return found;
  };

  it('shows each short change as "before → after" with the photo note on its own line and units on the value', () => {
    const [card] = shopProductEditCards(info, [
      { label: 'รูปด้านหน้า', before: '0 รูป', after: '1 รูป (เพิ่ม 1 รูป)' },
      { label: 'สุขภาพแบตเตอรี่ (%)', before: '89', after: '87' },
      { label: 'สี', before: 'Midnight (ดำ)', after: 'Starlight (ขาว)' },
    ]);
    const json = JSON.stringify(card.flex.contents);
    expect(spansOf(card.flex.contents)).toEqual(expect.arrayContaining([
      ['0 รูป', ' → ', '1 รูป'], ['89%', ' → ', '87%'], ['Midnight (ดำ)', ' → ', 'Starlight (ขาว)'],
      ['แก้โดย ', 'แนน', ' · 3 ธ.ค. 2569 14:32 น.'],
    ]));
    expect(json).toContain('"text":"เพิ่ม 1 รูป"');
    expect(json).toContain('"text":"สุขภาพแบตเตอรี่"');
    expect(json).not.toContain('ก่อนแก้');
    expect(json).toContain('ลพบุรี · เปลี่ยน 3 รายการ');
    // alt-text lines keep the raw values
    expect(card.lines).toContain('ใหม่  1 รูป (เพิ่ม 1 รูป)');
  });

  it('keeps long values in before/after bands', () => {
    const [card] = shopProductEditCards(info, [
      { label: 'ตำหนิ', before: null, after: 'รอยขีดข่วนเล็กน้อยที่ขอบด้านล่างใกล้ช่องชาร์จและมุมขวาบน' },
    ]);
    const json = JSON.stringify(card.flex.contents);
    expect(json).toContain('ก่อนแก้');
    expect(json).toContain('หลังแก้');
    expect(spansOf(card.flex.contents)).toHaveLength(1); // only the footer line
  });

  it('fits eight one-row changes on a page and counts a band block as two', () => {
    const row = (i: number) => ({ label: 'รูป ' + i, before: '0 รูป', after: '1 รูป' });
    expect(shopProductEditCards(info, Array.from({ length: 8 }, (_, i) => row(i)))).toHaveLength(1);
    const nine = shopProductEditCards(info, Array.from({ length: 9 }, (_, i) => row(i)));
    expect(nine).toHaveLength(2);
    expect(JSON.stringify(nine[1].flex.contents)).toContain('หน้า 2/2');
    const long = { label: 'ตำหนิ', before: 'ก'.repeat(50), after: 'ข'.repeat(50) };
    expect(shopProductEditCards(info, [...Array.from({ length: 7 }, (_, i) => row(i)), long])).toHaveLength(2);
  });
});
