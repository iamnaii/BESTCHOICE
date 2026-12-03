import { directReceivePaymentErrors } from './direct-receive.util';
import { describe, it, expect } from 'vitest';
import { lineToUnits, buildDirectReceivePayload, reseedUnits } from './direct-receive.util';
import type { ItemForm, PoFormState, ReceivingUnitForm } from './types';

const blank: ItemForm = {
  brand: '', category: '', model: '', color: '', storage: '', quantity: '1', unitPrice: '',
  accessoryType: '', accessoryBrand: '',
};
const phone: ItemForm = { ...blank, brand: 'Apple', category: 'PHONE_NEW', model: 'iPhone 17 Pro', color: 'Deep Blue', storage: '256GB', quantity: '2', unitPrice: '42900' };
const film: ItemForm = { ...blank, category: 'ACCESSORY', accessoryType: 'F1601', accessoryBrand: 'iStar', model: 'ฟิล์มกระจก iPhone 16 - iStar', quantity: '1', unitPrice: '35', sourceName: 'ฟิล์มกระจก iPhone 16 - iStar', sourceCode: 'F1601', sourceInStock: 13 };
const form: PoFormState = {
  supplierId: 's1', orderDate: '2026-09-06', expectedDate: '', notes: 'ซื้อสด', discount: '35', discountAfterVat: '',
  paymentStatus: 'FULLY_PAID', paymentMethod: 'CASH', paidAmount: '42900', paymentNotes: 'จ่ายหน้าร้าน',
};

describe('lineToUnits — one table row → quantity units for ตรวจรับ', () => {
  it('one unit per piece, labelled from the row, cost = the row price', () => {
    const units = [phone, film].flatMap(lineToUnits);
    expect(units.map((u) => `${u.label} · ${u.category} · ฿${u.costPrice}`)).toEqual([
      'Apple iPhone 17 Pro Deep Blue (สีน้ำเงินเข้ม) 256GB #1 · PHONE_NEW · ฿42900',
      'Apple iPhone 17 Pro Deep Blue (สีน้ำเงินเข้ม) 256GB #2 · PHONE_NEW · ฿42900',
      'ฟิล์มกระจก iPhone 16 - iStar #1 · ACCESSORY · ฿35',
    ]);
    // a phone waits for an explicit ผ่าน/ไม่ผ่าน on its own screen; an accessory line starts counted as received
    expect(units[0]).toMatchObject({ brand: 'Apple', model: 'iPhone 17 Pro', storage: '256GB', status: '', imeiSerial: '', installmentPrice: '', photos: [] });
    expect(units[2]).toMatchObject({ category: 'ACCESSORY', status: 'PASS' });
  });
});

describe('reseedUnits — กลับไปแก้รายการแล้วกดถัดไป ผลตรวจเดิมไม่หาย', () => {
  const inspected = (items: ItemForm[]) =>
    items.flatMap(lineToUnits).map((u, i) => ({ ...u, imeiSerial: `IMEI-${i + 1}`, status: 'PASS' as const }));

  it('ไม่มีผลตรวจเดิม = เครื่องเปล่าตามรายการ', () => {
    const fresh = [phone].flatMap(lineToUnits);
    expect(reseedUnits(fresh, [])).toBe(fresh);
  });

  it('เพิ่มจำนวน = เครื่องเดิมคงผลตรวจ + เครื่องใหม่เปล่า · ราคาทุนใช้ของรายการล่าสุด', () => {
    const before = inspected([phone]);
    const after = reseedUnits([{ ...phone, quantity: '3', unitPrice: '41900' }].flatMap(lineToUnits), before);
    expect(after.map((u) => `${u.imeiSerial || '-'} · ${u.status || '-'} · ฿${u.costPrice}`)).toEqual([
      'IMEI-1 · PASS · ฿41900',
      'IMEI-2 · PASS · ฿41900',
      '- · - · ฿41900',
    ]);
  });

  it('ลดจำนวน = ตัดเครื่องท้ายออก · สินค้าอื่นไม่ปนกัน · ลบรายการ = เครื่องนั้นหายไป', () => {
    const before = inspected([phone, film]);
    const after = reseedUnits([{ ...phone, quantity: '1' }].flatMap(lineToUnits), before);
    expect(after.map((u) => u.imeiSerial)).toEqual(['IMEI-1']);
    const swapped = reseedUnits([film, phone].flatMap(lineToUnits), before);
    expect(swapped.map((u) => u.imeiSerial)).toEqual(['IMEI-3', 'IMEI-1', 'IMEI-2']);
  });

  it('เปลี่ยนสี/ความจุ = สินค้าคนละตัว เริ่มตรวจใหม่', () => {
    const before = inspected([phone]);
    const after = reseedUnits([{ ...phone, storage: '512GB' }].flatMap(lineToUnits), before);
    expect(after.every((u) => u.imeiSerial === '' && u.status === '')).toBe(true);
  });
});

describe('buildDirectReceivePayload — step 3 money + payment travel with the units', () => {
  const unit = { ...lineToUnits(phone)[0], imeiSerial: '356000000090601', sellingPrice: '45900' } as ReceivingUnitForm;

  const doc = { type: 'TAX_INVOICE' as const, number: ' IV-0877 ', date: '2026-09-05' };

  it('sends discount + payment fields when something was paid', () => {
    expect(buildDirectReceivePayload({ form, units: [unit], attachments: ['data:image/png;base64,slip'], today: '2026-09-06', supplierDoc: doc })).toEqual({
      supplierId: 's1', orderDate: '2026-09-06', notes: 'ซื้อสด', items: [unit],
      supplierDocType: 'TAX_INVOICE', supplierDocNumber: 'IV-0877', supplierDocDate: '2026-09-05',
      discount: 35, discountAfterVat: undefined,
      paymentStatus: 'FULLY_PAID', paymentMethod: 'CASH', paidAmount: 42900, paymentNotes: 'จ่ายหน้าร้าน', attachments: ['data:image/png;base64,slip'],
    });
  });

  it('leaves the payment out on credit (UNPAID)', () => {
    const out = buildDirectReceivePayload({
      form: { ...form, paymentStatus: 'UNPAID', paidAmount: '', discount: '' },
      units: [unit],
      attachments: [],
      today: '2026-09-06',
      supplierDoc: { type: 'NONE', number: 'ignored', date: '2026-09-05' },
    });
    // ไม่มีเอกสาร = ส่งแค่ประเภท (เหตุผลอยู่ในหมายเหตุ)
    expect(out).toEqual({ supplierId: 's1', orderDate: '2026-09-06', notes: 'ซื้อสด', items: [unit], supplierDocType: 'NONE', discount: undefined, discountAfterVat: undefined });
  });
});

describe('directReceivePaymentErrors — จ่ายทันทีตอนรับเข้าตรง (ก้อน 2: โอนเท่านั้น + สลิปบังคับ)', () => {
  const paid = { paymentStatus: 'FULLY_PAID', paymentMethod: 'BANK_TRANSFER', paidAmount: '9000', paymentNotes: '' };
  it('ยังไม่จ่าย → ไม่มี error · โอน+สลิป → ไม่มี error', () => {
    expect(directReceivePaymentErrors({ ...paid, paymentStatus: 'UNPAID' }, [], 9000)).toBeNull();
    expect(directReceivePaymentErrors(paid, ['data:image/png;base64,x'], 9000)).toBeNull();
  });
  it('เงินสด/เช็ค → ปฏิเสธ · ไม่มีสลิป → ปฏิเสธ · เกินยอด → ปฏิเสธ', () => {
    expect(directReceivePaymentErrors({ ...paid, paymentMethod: 'CASH' }, ['slip'], 9000)).toMatch(/โอนธนาคาร/);
    expect(directReceivePaymentErrors({ ...paid, paymentMethod: 'CHECK' }, ['slip'], 9000)).toMatch(/โอนธนาคาร/);
    expect(directReceivePaymentErrors(paid, [], 9000)).toMatch(/สลิป/);
    expect(directReceivePaymentErrors({ ...paid, paidAmount: '9001' }, ['slip'], 9000)).toMatch(/เกินยอดสุทธิ/);
  });
});
