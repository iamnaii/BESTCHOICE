import {
  estimateReplyConfidence,
  importedAutoReplyLine,
  parseRecommendationBudget,
} from './bot-input.util';

describe('shared production/evaluation bot policy', () => {
  it.each([
    [null, undefined],
    ['', undefined],
    ['ไม่มีงบ', undefined],
    ['3,000 บาท', 3000],
    ['3 พัน', 3000],
    ['5k', 5000],
    ['1.5 หมื่น', 15000],
    [0, 0],
    [-1, -1],
    ['0', undefined],
    [Infinity, undefined],
  ] as const)('preserves budget parsing for %p', (input, expected) =>
    expect(parseRecommendationBudget(input)).toBe(expected),
  );
  it.each([
    ['ได้ค่ะ', [], 0.6],
    ['ยินดีค่ะ 😊', [], 0.9],
    ['  ', [], 0],
    ['ข้อมูลสินค้า', ['search_products'], 0.95],
    ['ได้ค่ะ', ['handoff_to_human'], 0.3],
    ['', ['handoff_to_human'], 0.3],
  ] as const)('preserves confidence for %s with %p', (reply, tools, expected) =>
    expect(estimateReplyConfidence(reply, [...tools])).toBe(expected),
  );
});

describe('importedAutoReplyLine — ข้อความอัตโนมัติเดิมของเพจยังพูดถึงเครื่องนอก (เจ้าของเลิกขาย 2026-11-30)', () => {
  const pageAutoReply = {
    role: 'assistant' as const,
    content:
      'อันนี้ตารางผ่อนเครื่องนอกค่ะ 😊\n\nดาวน์ 0 บาท\nประกันร้าน 30 วัน\nแถมเคสกับฟิล์มให้ด้วยค่ะ\n\nสนใจรุ่นไหนคะ',
  };

  it('ประวัติฝั่งร้านมีโปรเครื่องนอกเดิม และยังไม่เคยบอกว่าไม่มีแล้ว → บรรทัดระบบสั่งก้อนแรก', () => {
    const line = importedAutoReplyLine([{ role: 'user', content: 'ฟรีดาวน์มีรุ่นไหนบ้าง?' }, pageAutoReply]);
    expect(line).toContain('ตอนนี้ร้านไม่มีเครื่องนอกแล้วค่ะ');
    expect(line).toContain('ลูกค้าไม่เห็น');
  });

  it('บอกลูกค้าไปแล้วว่าร้านไม่มีเครื่องนอก → ไม่ซ้ำ', () => {
    expect(
      importedAutoReplyLine([
        pageAutoReply,
        { role: 'user', content: '15 Pro ค่ะ' },
        {
          role: 'assistant',
          content: 'ตอนนี้ร้านไม่มีเครื่องนอกแล้วค่ะ\nมีเครื่องไทยทั้งมือ 1 และมือสองคัดสภาพ',
        },
      ]),
    ).toBeNull();
  });

  it('คำตอบเรื่องเอาเครื่องนอกของลูกค้ามาเทิร์น (ร้านยังรับ) ไม่ใช่โปรเดิม → ไม่สั่ง', () => {
    expect(
      importedAutoReplyLine([
        { role: 'user', content: 'มีไอโฟนเครื่องนอกอยู่ เอามาเทิร์นได้ไหมคะ' },
        {
          role: 'assistant',
          content:
            'เครื่องนอกนำมาเทิร์นได้ค่ะ\nราคารับซื้อจะต่ำกว่าเครื่องไทยรุ่นเดียวกันประมาณ 1,500 บาท',
        },
      ]),
    ).toBeNull();
  });

  it('ลูกค้าพูดถึงเครื่องนอกเอง (ไม่ใช่ข้อความฝั่งร้าน) → persona ตอบเอง ไม่สั่ง', () => {
    expect(importedAutoReplyLine([{ role: 'user', content: 'ขอตารางผ่อนเครื่องนอกหน่อยค่ะ' }])).toBeNull();
  });

  it('ไม่มีประวัติ / ไม่มีคำว่าเครื่องนอก → ไม่สั่ง', () => {
    expect(importedAutoReplyLine(undefined)).toBeNull();
    expect(importedAutoReplyLine([{ role: 'assistant', content: 'ฟรีดาวน์มีเฉพาะเครื่องไทยมือสองบางเครื่องค่ะ' }])).toBeNull();
  });
});
