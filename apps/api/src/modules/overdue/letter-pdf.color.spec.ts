import { letterColorPhrase } from './letter-pdf.service';

describe('สีเครื่องในจดหมายทวง (คำตัดสินเจ้าของ 3 ธ.ค. 2569)', () => {
  it('ชื่อสีอังกฤษที่รู้จัก = "สี Black (สีดำ)"', () => {
    expect(letterColorPhrase('Black')).toBe(' สี Black (สีดำ)');
    expect(letterColorPhrase(' midnight ')).toBe(' สี midnight (สีดำ)');
  });
  it('ค่าไทยไม่เติม "สี" ซ้ำ · ไม่รู้จัก = "สี Foo" · ว่าง = ไม่พิมพ์', () => {
    expect(letterColorPhrase('สีดำ')).toBe(' สีดำ');
    expect(letterColorPhrase('ดำ')).toBe(' สีดำ');
    expect(letterColorPhrase('Nebula Haze')).toBe(' สี Nebula Haze');
    expect(letterColorPhrase(null)).toBe('');
    expect(letterColorPhrase('  ')).toBe('');
  });
  it('escape ค่าที่พิมพ์ลง HTML', () => {
    expect(letterColorPhrase('<b>x</b>')).toBe(' สี &lt;b&gt;x&lt;/b&gt;');
  });
});
