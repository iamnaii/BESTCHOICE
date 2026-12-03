import { describe, it, expect } from 'vitest';
import {
  formatBaht,
  computeDefaultBcInstallment,
  buildCustomerSummary,
  buildShopProductUrl,
} from './buildCustomerSummary';

const config = {
  minDownPct: 0.15,
  commissionPct: 0.1,
  vatPct: 0.07,
  ratePctByMonths: { 5: 0.4, 6: 0.4, 7: 0.5, 8: 0.5, 10: 0.5, 12: 0.5 },
  allowedMonths: [5, 6, 7, 8, 10, 12],
};

describe('formatBaht', () => {
  it('ตัด .00 ทิ้งและใส่ตัวคั่นหลักพัน', () => {
    expect(formatBaht(15900)).toBe('15,900');
    expect(formatBaht(0)).toBe('0');
    expect(formatBaht(1234567)).toBe('1,234,567');
  });

  it('เก็บทศนิยม 2 ตำแหน่งเมื่อมีเศษ', () => {
    expect(formatBaht(2413.21)).toBe('2,413.21');
    expect(formatBaht(99.5)).toBe('99.50');
  });

  it('NaN/Infinity ไม่หลุดออกจอเป็น "NaN.undefined" — คืน "-" แทน', () => {
    expect(formatBaht(NaN)).toBe('-');
    expect(formatBaht(Infinity)).toBe('-');
    expect(formatBaht(-Infinity)).toBe('-');
  });
});

describe('computeDefaultBcInstallment — golden 19,900 (ตรงกับ BcCalculatorCard)', () => {
  it('คืน 12 งวด ดาวน์ 3,000 งวดละ 2,409', () => {
    expect(computeDefaultBcInstallment(19900, config)).toEqual({
      months: 12,
      downAmount: 3000,
      monthlyPayment: 2409,
    });
  });

  it('ไม่มี 12 งวดในตาราง → ใช้งวดแรกที่อนุญาต', () => {
    const out = computeDefaultBcInstallment(19900, { ...config, allowedMonths: [6, 10] });
    expect(out?.months).toBe(6);
  });

  it('ไม่มีราคาผ่อน / ไม่มี config → null', () => {
    expect(computeDefaultBcInstallment(null, config)).toBeNull();
    expect(computeDefaultBcInstallment(0, config)).toBeNull();
    expect(computeDefaultBcInstallment(19900, null)).toBeNull();
    expect(computeDefaultBcInstallment(19900, { ...config, allowedMonths: [] })).toBeNull();
  });

  it('config เสีย (minDownPct/vatPct เป็น NaN) → null ไม่ใช่ NaN (decimal.js ไม่ throw บน NaN)', () => {
    expect(computeDefaultBcInstallment(19900, { ...config, minDownPct: NaN })).toBeNull();
    expect(computeDefaultBcInstallment(19900, { ...config, vatPct: NaN })).toBeNull();
  });
});

describe('buildCustomerSummary', () => {
  it('ประกอบข้อความครบทุกส่วนเมื่อข้อมูลครบ', () => {
    const text = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      storage: '128GB',
      color: 'Black', // product.color เก็บค่าอังกฤษดิบ (VariantSelector IPHONE_COLORS.value) — แสดงผ่าน colorDisplayName
      category: 'PHONE_USED',
      batteryHealth: 89,
      shopWarrantyDays: 30,
      accessoriesIncluded: ['สายชาร์จ', 'กล่อง'],
      cosmeticNotes: 'รอยขีดข่วนมุมล่างซ้าย',
      cashPrice: '15900',
      installmentPrice: '19900',
      installment: { months: 12, downAmount: 2985, monthlyPayment: 2413.21 },
      branchName: 'ลาดพร้าว',
      imeiSerial: '356789012341234',
      link: 'https://www.bestchoicephone.com/products/p-1',
    });

    expect(text).toBe(
      [
        'Apple iPhone 13 128GB Black (สีดำ) (เครื่องมือสอง)',
        'ราคาเงินสด 15,900 บาท',
        'เรทที่ 1 ดาวน์ 2,985 บาท ผ่อนเดือนละ 2,413.21 บาท 12 งวด',
        'แบต 89% | ประกันร้าน 30 วัน | อุปกรณ์: สายชาร์จ, กล่อง',
        'ตำหนิ: รอยขีดข่วนมุมล่างซ้าย',
        'สาขา ลาดพร้าว | เลขเครื่อง 4 ตัวท้าย 1234',
        'ดูรายละเอียด: https://www.bestchoicephone.com/products/p-1',
      ].join('\n'),
    );
  });

  it('ไม่บอกเกรดเครื่อง (เจ้าของ 3 ธ.ค. 2569) · ข้อ 1 ของเงื่อนไขตามวันประกันร้านของเครื่อง', () => {
    const text = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      color: 'Black',
      category: 'PHONE_USED',
      shopWarrantyDays: 60,
      warrantyTerms: '1. ระยะเวลารับประกัน 30 วัน นับแต่วันที่ซื้อ\n3. แบตเตอรี่ รับประกัน 7 วัน',
      cashPrice: '15900',
    });
    expect(text.split('\n')[0]).toBe('Apple iPhone 13 Black (สีดำ) (เครื่องมือสอง)');
    expect(text).not.toContain('เกรด');
    expect(text).toContain('ประกันร้าน 60 วัน');
    expect(text).toContain('เงื่อนไขประกัน: 1. ระยะเวลารับประกัน 60 วัน นับแต่วันที่ซื้อ\n3. แบตเตอรี่ รับประกัน 7 วัน');
  });

  it('ข้ามบรรทัดผ่อนเมื่อไม่มีราคาผ่อน', () => {
    const text = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      category: 'PHONE_NEW',
      cashPrice: 20900,
      installmentPrice: null,
      installment: null,
    });
    expect(text).toBe(['Apple iPhone 13 (เครื่องใหม่)', 'ราคาเงินสด 20,900 บาท'].join('\n'));
    expect(text).not.toContain('ผ่อน');
  });

  it('ไม่มีราคาเงินสด → บอกให้สอบถามแทนที่จะโชว์ 0', () => {
    const text = buildCustomerSummary({ brand: 'Apple', model: 'iPhone 13', cashPrice: null });
    expect(text).toContain('ราคาเงินสด สอบถามแอดมิน');
    expect(text).not.toContain('0 บาท');
  });

  it('null ทุกฟิลด์ก็ไม่พัง — ได้อย่างน้อย 2 บรรทัด', () => {
    const text = buildCustomerSummary({
      brand: null,
      model: null,
      storage: null,
      color: null,
      category: null,
      batteryHealth: null,
      shopWarrantyDays: null,
      accessoriesIncluded: null,
      cosmeticNotes: null,
      cashPrice: null,
      installmentPrice: null,
      installment: null,
      branchName: null,
      imeiSerial: null,
      link: null,
    });
    expect(text.split('\n')).toEqual(['-', 'ราคาเงินสด สอบถามแอดมิน']);
  });

  it('IMEI สั้นกว่า 4 ตัว ไม่ทำให้บรรทัดท้ายเพี้ยน', () => {
    const text = buildCustomerSummary({ brand: 'Apple', model: 'iPhone 13', imeiSerial: '12' });
    expect(text).not.toContain('เลขเครื่อง');
  });

  // สีบนจอ = "English (ไทย)" จากตารางกลาง COLOR_THAI_NAMES (คำตัดสินเจ้าของ 2 ธ.ค. 2569)
  it('สีอังกฤษในตารางกลาง → "Sierra Blue (สีฟ้า)" · ค่าไทยอยู่แล้วแสดงตามเดิม', () => {
    const mapped = buildCustomerSummary({ brand: 'Apple', model: 'iPhone 13 Pro', color: 'Sierra Blue', cashPrice: 25900 });
    expect(mapped.split('\n')[0]).toBe('Apple iPhone 13 Pro Sierra Blue (สีฟ้า)');
    const thai = buildCustomerSummary({ brand: 'Apple', model: 'iPhone 13', color: 'สีดำ', cashPrice: 25900 });
    expect(thai.split('\n')[0]).toBe('Apple iPhone 13 สีดำ');
  });

  it('สีอังกฤษที่ไม่อยู่ในตารางกลาง → ใช้ค่าดิบ ไม่มีวงเล็บ/คำว่า "สี" นำ (ตรงกับหน้าร้านจริง)', () => {
    const text = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 15',
      color: 'Aurora Mint', // ค่า custom ที่พนักงานพิมพ์เอง ไม่อยู่ใน COLOR_THAI_NAMES
      cashPrice: 25900,
    });
    expect(text.split('\n')[0]).toBe('Apple iPhone 15 Aurora Mint');
    expect(text).not.toContain('สีAurora Mint');
  });

  it('บรรทัดผ่อนมีค่า NaN/Infinity (installment object ที่ส่งมาตรงๆ เสีย) → ตัดทั้งบรรทัด ไม่โชว์ "NaN.undefined"', () => {
    const textNaN = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      cashPrice: 19900,
      installmentPrice: 19900,
      installment: { months: 12, downAmount: NaN, monthlyPayment: 2413.21 },
    });
    expect(textNaN).not.toContain('ผ่อน');
    expect(textNaN).not.toContain('NaN');

    const textInfinity = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      cashPrice: 19900,
      installmentPrice: 19900,
      installment: { months: 12, downAmount: 2985, monthlyPayment: Infinity },
    });
    expect(textInfinity).not.toContain('ผ่อน');
    expect(textInfinity).not.toContain('Infinity');
  });

  it('computeDefaultBcInstallment คืน null เมื่อ config เสีย → บรรทัดผ่อนตัดทั้งบรรทัดเหมือนกัน', () => {
    const badConfig = { ...config, minDownPct: NaN, vatPct: NaN };
    const installment = computeDefaultBcInstallment(19900, badConfig);
    expect(installment).toBeNull();

    const text = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      cashPrice: 19900,
      installmentPrice: 19900,
      installment,
    });
    expect(text).not.toContain('ผ่อน');
  });

  it('สมาชิก accessoriesIncluded ที่ว่าง/มีช่องว่างรอบ → trim + กรองทิ้งก่อน join', () => {
    const text = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      cashPrice: 15900,
      accessoriesIncluded: ['', '  กล่อง  ', 'สายชาร์จ', '   '],
    });
    expect(text).toContain('อุปกรณ์: กล่อง, สายชาร์จ');
  });

  it('accessoriesIncluded เป็นค่าว่างล้วน → ไม่มีบรรทัดอุปกรณ์เกิดขึ้นเลย', () => {
    const text = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      cashPrice: 15900,
      accessoriesIncluded: ['', '   '],
    });
    expect(text).not.toContain('อุปกรณ์');
  });

  it('batteryHealth เป็น 0 → ไม่โชว์ "แบต 0%"', () => {
    const text = buildCustomerSummary({
      brand: 'Apple',
      model: 'iPhone 13',
      cashPrice: 15900,
      batteryHealth: 0,
    });
    expect(text).not.toContain('แบต');
  });
});

describe('buildShopProductUrl', () => {
  it('ต่อ path จาก base ที่ส่งเข้ามา', () => {
    expect(buildShopProductUrl('p-1', 'https://www.bestchoicephone.com')).toBe(
      'https://www.bestchoicephone.com/api/shop/share/p-1',
    );
  });

  it('ตัด / ท้าย base ซ้ำซ้อนออก', () => {
    expect(buildShopProductUrl('p-1', 'https://www.bestchoicephone.com/')).toBe(
      'https://www.bestchoicephone.com/api/shop/share/p-1',
    );
  });
});

// 2026-09-11: บรรทัดค่างวดใช้รูปแบบสติกเกอร์/บอท "เรทที่ 1 / เรทที่ 2" — ห้ามเอ่ยชื่อไฟแนนซ์กับลูกค้า
describe('buildCustomerSummary — เรทที่ 2 (ไฟแนนซ์ภายนอก)', () => {
  const base = {
    brand: 'Apple',
    model: 'iPhone 15',
    storage: '128GB',
    color: null,
    category: 'PHONE_NEW',
    cashPrice: '19900',
    installmentPrice: '19900',
    branchName: 'ลพบุรี',
  };

  it('มีทั้ง 2 เรท → 2 บรรทัดต่อกัน และไม่มีคำว่า GFIN/ดอกเบี้ย/%', () => {
    const text = buildCustomerSummary({
      ...base,
      installment: { months: 12, downAmount: 2985, monthlyPayment: 1838.26 },
      installment2: { months: 12, downAmount: 1900, monthlyPayment: 3327 },
    });
    expect(text).toContain(
      'เรทที่ 1 ดาวน์ 2,985 บาท ผ่อนเดือนละ 1,838.26 บาท 12 งวด\nเรทที่ 2 ดาวน์ 1,900 บาท ผ่อนเดือนละ 3,327 บาท 12 งวด',
    );
    expect(text).not.toMatch(/GFIN|ดอกเบี้ย|%/);
  });

  it('เรทที่ 2 เสีย (NaN) → ตัดเฉพาะบรรทัดเรทที่ 2 · ไม่มีเรทที่ 1 แต่มีเรทที่ 2 → ยังโชว์เรทที่ 2', () => {
    const textNaN = buildCustomerSummary({
      ...base,
      installment: { months: 12, downAmount: 2985, monthlyPayment: 1838.26 },
      installment2: { months: 12, downAmount: NaN, monthlyPayment: 3327 },
    });
    expect(textNaN).toContain('เรทที่ 1');
    expect(textNaN).not.toContain('เรทที่ 2');

    const textOnly2 = buildCustomerSummary({
      ...base,
      installment: null,
      installment2: { months: 12, downAmount: 1900, monthlyPayment: 3327 },
    });
    expect(textOnly2).not.toContain('เรทที่ 1');
    expect(textOnly2).toContain('เรทที่ 2 ดาวน์ 1,900 บาท ผ่อนเดือนละ 3,327 บาท 12 งวด');
  });
});
