import { shopDailyCard, shopIntakeCard, shopSaleCard, shopSaleVoidedCard } from './shop-group.flex';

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

it('shows split installment down payments and keeps their reference and buyer inside the Mega bubble', () => {
  const result = shopSaleCard('สยาม', 'ผ่อนร้าน', 'S-009', devices, 15000, 'สมใจ', {
    buyer: 'ผู้ซื้อทดสอบ', discount: 0, contractNumber: 'CT-009', down: 3000, financed: 12000,
    pendingTransfer: null, provider: null, monthly: 1200, months: 10, gifts: [],
    payments: [{ method: 'เงินสด', amount: 1000, reference: null },
      { method: 'เงินโอน', amount: 2000, reference: 'TRANSFER-009' }],
  });
  expect(result.flex.contents).toMatchObject({ type: 'bubble', size: 'mega' });
  const rendered = JSON.stringify(result.flex.contents);
  for (const value of ['เงินสด', 'รับดาวน์ · เงินสด', 'รับดาวน์ · เงินโอน', '1,000.00 บาท', '2,000.00 บาท', 'เงินดาวน์ตามสัญญา', '3,000.00 บาท',
    'CT-009', 'ผู้ซื้อทดสอบ', 'TRANSFER-009', '1,200.00 บาท × 10 งวด']) expect(rendered).toContain(value);
  for (const value of ['รอไฟแนนซ์โอน', 'ส่วนลด']) expect(rendered).not.toContain(value);
  expect([result.flex.altText, ...result.lines].join(' ')).not.toMatch(/TRANSFER-009|ผู้ซื้อทดสอบ/);
});

describe('compact layout (owner picked แบบ ข, 2026-12-04)', () => {
  const footerSpans = (result: { flex: { contents: unknown } }) =>
    (result.flex.contents as { footer: { contents: { contents?: { contents: { contents?: unknown[] }[] }[] }[] } })
      .footer.contents[1].contents![0].contents;

  it('puts the intake total in one header band, IMEI and cost on one line and the receiver in the footer', () => {
    const result = shopIntakeCard('ลพบุรี', 'รับจากผู้จัดจำหน่าย', [
      { model: 'Apple iPhone 15', color: 'ดำ', storage: '128 GB', imei: '356789104523871', unitCost: 14500 },
      { model: 'Apple iPad Air', color: 'ฟ้า', storage: '256 GB', imei: null, unitCost: null },
    ], 'ผู้รับเข้า กมลชนก (แนน)', 'เอ็มเค โมบาย');
    const bubble = result.flex.contents as { size: string; header: { contents: { text: string; size: string }[] } };
    expect(bubble.size).toBe('mega');
    expect(bubble.header.contents.map(t => [t.text, t.size])).toEqual([
      ['รับเครื่องเข้า', 'lg'], ['ไม่ระบุ', 'xl'], ['ลพบุรี · ต้นทุนรับเข้ารวม · 2 เครื่อง', 'xs'],
    ]);
    expect(result.flex.contents).toMatchObject({ body: { contents: expect.arrayContaining([
      expect.objectContaining({ contents: [expect.objectContaining({ text: 'Apple iPhone 15 · สีดำ · 128 GB' }),
        expect.objectContaining({ layout: 'horizontal', contents: [
          expect.objectContaining({ text: 'IMEI 356789104523871' }), expect.objectContaining({ text: '14,500.00 บาท' })] })] }),
      expect.objectContaining({ contents: expect.arrayContaining([expect.objectContaining({ contents: [
        expect.objectContaining({ text: 'IMEI ไม่ระบุ' }), expect.objectContaining({ text: 'ไม่ระบุต้นทุน' })] })]) }),
    ]) } });
    expect(footerSpans(result)).toEqual([
      expect.objectContaining({ text: 'ผู้รับเข้า ' }),
      expect.objectContaining({ text: 'กมลชนก (แนน)', weight: 'bold' }),
    ]);
    expect(JSON.stringify(result.flex.contents)).not.toContain('BESTCHOICE');
    expect(result.lines).toContain('ผู้รับเข้า กมลชนก (แนน)');
    expect(result.lines).toContain('ต้นทุน ไม่ระบุ');
  });

  it('keeps an unrecognised receiver string whole and leaves out the footer without one', () => {
    const device = { model: 'Apple iPhone 15', color: null, storage: null, imei: null, unitCost: 100 };
    const odd = shopIntakeCard('ลพบุรี', 'เพิ่มเข้าสต๊อก', [device], 'รับโดยระบบ');
    expect(JSON.stringify((odd.flex.contents as { footer: unknown }).footer)).toContain('รับโดยระบบ');
    expect(shopIntakeCard('ลพบุรี', 'เพิ่มเข้าสต๊อก', [device]).flex.contents).not.toHaveProperty('footer');
  });

  it('moves the bill number into the header, lists gifts in one row and names the seller in the footer', () => {
    const result = shopSaleCard('ลพบุรี', 'ขายสด', 'SL000412', [{ model: 'Apple iPhone 13 128GB', imei: '356789104529901' }], 15900, 'กมลชนก (แนน)', {
      buyer: 'ณัฐวุฒิ ศรีสุข', discount: 500, contractNumber: null, down: null, financed: null, pendingTransfer: null,
      provider: null, monthly: null, months: null, payments: [{ method: 'เงินโอน', amount: 15900, reference: 'KB2612031432' }],
      gifts: [{ name: 'เคสใส', quantity: 1 }, { name: 'ฟิล์มกระจก', quantity: 1 }],
    });
    const bubble = result.flex.contents as { size: string; header: { contents: { text: string }[] } };
    expect(bubble.size).toBe('mega');
    expect(bubble.header.contents[2].text).toBe('ลพบุรี · ขายสด · บิล SL000412');
    const rendered = JSON.stringify(result.flex.contents);
    expect(rendered).toContain('รับชำระ · เงินโอน');
    expect(rendered).toContain('ของแถม 2 ชิ้น');
    expect(rendered).toContain('เคสใส × 1\\nฟิล์มกระจก × 1');
    expect(rendered).not.toContain('วิธีรับชำระ');
    expect(footerSpans(result)).toEqual([
      expect.objectContaining({ text: 'พนักงานขาย ' }),
      expect.objectContaining({ text: 'กมลชนก (แนน)', weight: 'bold' }),
    ]);
  });

  it('bounds each gift name and caps the gift list', () => {
    const gifts = Array.from({ length: 14 }, (_, i) => ({ name: 'ของ' + i + 'ก'.repeat(300), quantity: 1 }));
    const result = shopSaleCard('ลพบุรี', 'ขายสด', 'S-1', [], 100, 'เมย์', {
      buyer: '', discount: 0, contractNumber: null, down: null, financed: null, pendingTransfer: null,
      provider: null, monthly: null, months: null, payments: [], gifts,
    });
    const rendered = JSON.stringify(result.flex.contents);
    expect(rendered).toContain('ของแถม 14 ชิ้น');
    expect(rendered).toContain('และอีก 2 รายการ');
    expect(rendered).not.toContain('ก'.repeat(200));
  });

  it('shows the original total in the void card body and the actor with the time in the footer', () => {
    const result = shopSaleVoidedCard('ลพบุรี', 'ขายสด', 'SL000412', [{ model: 'Apple iPhone 13 128GB', imei: '356789104529901' }],
      15900, 'สมศักดิ์ (เอ)', new Date('2026-12-03T14:32:00+07:00'), new Date('2026-12-02T10:00:00+07:00'));
    const bubble = result.flex.contents as { size: string; header: { contents: { text: string }[] } };
    expect(bubble.size).toBe('mega');
    expect(bubble.header.contents.map(t => t.text)).toEqual(['ยกเลิกบิลขาย', 'บิล SL000412', 'ลพบุรี · ขายสด']);
    const rendered = JSON.stringify((result.flex.contents as { body: unknown }).body);
    expect(rendered).toContain('ยอดตามบิลเดิม');
    expect(rendered).toContain('15,900.00 บาท');
    expect(rendered).toContain('วันที่ขายเดิม');
    expect(footerSpans(result)).toEqual([
      expect.objectContaining({ text: 'ผู้ยกเลิก ' }),
      expect.objectContaining({ text: 'สมศักดิ์ (เอ)', weight: 'bold' }),
      expect.objectContaining({ text: expect.stringMatching(/^ · 3 ธ\.ค\. 2569 14:32 น\.$/) }),
    ]);
  });

  it('leaves the daily summary on its own layout', () => {
    const summary = shopDailyCard('ลพบุรี', '2026-12-01', 1, 1, [{ label: 'ขายสด', bills: 1, amount: 100 }]);
    expect(summary.flex.contents).toMatchObject({ size: 'mega' });
    expect(JSON.stringify(summary.flex.contents)).toContain('BESTCHOICE');
  });
});
