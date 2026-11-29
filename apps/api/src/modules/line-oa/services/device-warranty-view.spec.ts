import { exchangeWindow, toDeviceWarranty, toPurchases } from './device-warranty-view';

// 29 พ.ย. 2569 12:00 น. ไทย
const NOW = new Date('2026-11-29T05:00:00.000Z');
const USED = {
  brand: 'Apple',
  model: 'iPhone 13',
  storage: '128GB',
  imeiSerial: '356789104523781',
  warrantyExpireDate: null,
  category: 'PHONE_USED',
};
const NEW = {
  ...USED,
  model: 'iPhone 15',
  category: 'PHONE_NEW',
  warrantyExpireDate: new Date('2027-09-01T05:00:00.000Z'),
};

describe('exchangeWindow (คำตัดสินเจ้าของ 29 พ.ย. — วัน 0–6 ตามปฏิทินไทย มือสองเท่านั้น)', () => {
  it('รับเครื่อง 27 พ.ย. วันนี้ 29 พ.ย. ⇒ ถึง 3 ธ.ค. 00:00 น. ไทย เหลือ 5 วัน', () => {
    const w = exchangeWindow('PHONE_USED', new Date('2026-11-27T03:00:00.000Z'), NOW);
    expect(w).toEqual({ until: new Date('2026-12-02T17:00:00.000Z'), daysLeft: 5 });
  });

  it('วันรับเครื่อง = เหลือ 7 วัน · วันที่ 6 = เหลือ 1 วัน · วันที่ 7 = พ้นช่วง', () => {
    const anchor = new Date('2026-11-29T01:00:00.000Z');
    expect(exchangeWindow('PHONE_USED', anchor, NOW)?.daysLeft).toBe(7);
    expect(exchangeWindow('PHONE_USED', new Date('2026-11-23T10:00:00.000Z'), NOW)?.daysLeft).toBe(
      1,
    );
    expect(
      exchangeWindow('PHONE_USED', new Date('2026-11-22T10:00:00.000Z'), NOW)?.daysLeft,
    ).toBeNull();
  });

  it('รับเครื่อง 23:30 น. ไทย นับเป็นวันนั้น (ไม่ใช่วันถัดไปตามเวลา UTC)', () => {
    // 23 พ.ย. 23:30 น. ไทย = 23 พ.ย. 16:30Z ⇒ วันที่ 6 ของวันนี้
    expect(exchangeWindow('PHONE_USED', new Date('2026-11-23T16:30:00.000Z'), NOW)?.daysLeft).toBe(
      1,
    );
  });

  it('เครื่องใหม่ / ไม่มีจุดเริ่ม ⇒ ไม่มีสิทธิ์ (null)', () => {
    expect(exchangeWindow('PHONE_NEW', new Date('2026-11-28T03:00:00.000Z'), NOW)).toBeNull();
    expect(exchangeWindow('PHONE_USED', null, NOW)).toBeNull();
    expect(exchangeWindow(null, new Date('2026-11-28T03:00:00.000Z'), NOW)).toBeNull();
  });
});

describe('toDeviceWarranty', () => {
  const contract = {
    createdAt: new Date('2026-11-25T03:00:00.000Z'),
    deviceReceivedAt: new Date('2026-11-27T03:00:00.000Z'),
    shopWarrantyStartDate: null,
    shopWarrantyEndDate: new Date('2027-01-26T03:00:00.000Z'),
  };

  beforeAll(() => jest.useFakeTimers().setSystemTime(NOW));
  afterAll(() => jest.useRealTimers());

  it('ตัวเลขทองของแบบหน้าจอกระดาน Main', () => {
    expect(toDeviceWarranty(USED, { contract }, NOW)).toEqual({
      title: 'Apple iPhone 13 128GB',
      imeiSerial: '356789104523781',
      purchasedAt: '2026-11-27T03:00:00.000Z',
      shopWarrantyStartDate: '2026-11-27T03:00:00.000Z',
      shopWarrantyEndDate: '2027-01-26T03:00:00.000Z',
      shopWarrantyDays: 60,
      shopWarrantyDaysLeft: 58,
      manufacturerWarrantyEndDate: null,
      manufacturerWarrantyDaysLeft: null,
      exchangeUntil: '2026-12-02T17:00:00.000Z',
      exchangeDaysLeft: 5,
      status: 'IN_SHOP_WARRANTY',
    });
  });

  it('สัญญาที่ยังไม่รับเครื่อง ⇒ ไม่มีช่วงเปลี่ยนเครื่อง (เหมือน detectWarrantyStatus)', () => {
    const d = toDeviceWarranty(USED, { contract: { ...contract, deviceReceivedAt: null } }, NOW);
    expect(d?.exchangeUntil).toBeNull();
    expect(d?.exchangeDaysLeft).toBeNull();
    expect(d?.purchasedAt).toBe('2026-11-25T03:00:00.000Z');
  });

  it('F1: ไม่มี deviceReceivedAt ใช้ shopWarrantyStartDate เป็นจุดเริ่มช่วงเปลี่ยนเครื่อง (มือสอง)', () => {
    const c = {
      ...contract,
      deviceReceivedAt: null,
      shopWarrantyStartDate: new Date('2026-11-26T03:00:00.000Z'),
    };
    const d = toDeviceWarranty(USED, { contract: c }, NOW);
    expect(d?.exchangeUntil).toBe('2026-12-01T17:00:00.000Z');
    expect(d?.exchangeDaysLeft).toBe(4);
    const n = toDeviceWarranty(NEW, { contract: c }, NOW);
    expect(n?.exchangeUntil).toBeNull();
    expect(n?.exchangeDaysLeft).toBeNull();
    const none = toDeviceWarranty(USED, { contract: { ...c, shopWarrantyStartDate: null } }, NOW);
    expect(none?.exchangeUntil).toBeNull();
    expect(none?.exchangeDaysLeft).toBeNull();
  });

  it('เครื่องใหม่ช่วง 7 วันแรก ไม่มีประกันร้าน ⇒ อยู่ในประกันศูนย์ ไม่ใช่ประกันร้าน', () => {
    const d = toDeviceWarranty(NEW, { contract: { ...contract, shopWarrantyEndDate: null } }, NOW);
    expect(d?.status).toBe('IN_MANUFACTURER');
    expect(d?.exchangeUntil).toBeNull();
    expect(d?.shopWarrantyDays).toBeNull();
  });

  it('ใบขายสด: จุดเริ่ม 7 วัน = shopWarrantyStartDate ?? createdAt · ประกันร้านหมดแล้ว ⇒ EXPIRED', () => {
    const sale = {
      createdAt: new Date('2026-09-01T05:00:00.000Z'),
      shopWarrantyStartDate: new Date('2026-09-01T05:00:00.000Z'),
      shopWarrantyEndDate: new Date('2026-10-31T05:00:00.000Z'),
    };
    const d = toDeviceWarranty(USED, { sale }, NOW);
    expect(d?.status).toBe('EXPIRED');
    expect(d?.exchangeUntil).toBe('2026-09-06T17:00:00.000Z');
    expect(d?.exchangeDaysLeft).toBeNull();
    expect(d?.purchasedAt).toBe('2026-09-01T05:00:00.000Z');
  });

  it('ไม่มีสินค้า ⇒ null', () => {
    expect(toDeviceWarranty(null, { contract }, NOW)).toBeNull();
  });
});

describe('toPurchases', () => {
  it('ใบขายที่มีสินค้าเท่านั้น · คงลำดับเดิม', () => {
    const sale = (id: string, product: typeof USED | null) => ({
      id,
      saleType: 'CASH' as const,
      createdAt: new Date('2026-11-15T05:00:00.000Z'),
      shopWarrantyStartDate: new Date('2026-11-15T05:00:00.000Z'),
      shopWarrantyEndDate: new Date('2027-01-14T05:00:00.000Z'),
      product,
    });
    const rows = toPurchases([sale('s1', USED), sale('s2', null)], NOW);
    expect(rows.map((r) => r.saleId)).toEqual(['s1']);
    expect(rows[0]).toMatchObject({ saleType: 'CASH', purchasedAt: '2026-11-15T05:00:00.000Z' });
    expect(rows[0].device.shopWarrantyDays).toBe(60);
  });
});
