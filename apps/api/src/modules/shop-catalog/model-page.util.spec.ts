import {
  buildModelRegistry,
  isModelSlug,
  pickRelatedModels,
  summarizeModelItems,
  toModelSlug,
} from './model-page.util';

describe('toModelSlug', () => {
  it.each([
    ['iPhone 15', 'iphone-15'],
    ['iPhone 15 Pro Max', 'iphone-15-pro-max'],
    ['  iPhone  15  ', 'iphone-15'],
    ['iPhone SE (2022)', 'iphone-se-2022'],
    ['iPhone 16e', 'iphone-16e'],
    ['', ''],
    ['ไอโฟน', ''],
  ])('%s → %s', (model, slug) => expect(toModelSlug(model)).toBe(slug));

  it('ยาวไม่เกิน 60 และไม่ลงท้ายด้วย -', () => {
    const slug = toModelSlug(`${'a'.repeat(59)} b`);
    expect(slug).toBe('a'.repeat(59));
  });
});

describe('isModelSlug', () => {
  it.each(['iphone-15', 'iphone-15-pro-max', 'iphone-16e'])('%s ใช้ได้', (s) =>
    expect(isModelSlug(s)).toBe(true),
  );
  it.each([
    '',
    'iPhone-15',
    'iphone--15',
    '-iphone',
    'iphone-15-',
    'iphone 15',
    'a'.repeat(61),
    '../x',
  ])('%s ใช้ไม่ได้', (s) => expect(isModelSlug(s)).toBe(false));
});

describe('buildModelRegistry', () => {
  it('รวมตาม slug · ชื่อที่แสดง = ชื่อที่มีเครื่องมากสุด · เคยมีมือ 1/มือ 2 · รุ่นใหม่ก่อน · ข้ามชื่อที่ทำ slug ไม่ได้', () => {
    expect(
      buildModelRegistry([
        { model: 'iPhone 15', category: 'PHONE_USED', count: 5 },
        { model: 'iPhone 15', category: 'PHONE_NEW', count: 1 },
        { model: 'iPhone 15 Pro Max', category: 'PHONE_USED', count: 2 },
        { model: 'iphone 15  pro max', category: 'PHONE_USED', count: 1 },
        { model: 'iPhone 12', category: 'PHONE_NEW', count: 1 },
        { model: 'ไอโฟน', category: 'PHONE_USED', count: 3 },
      ]),
    ).toEqual([
      {
        slug: 'iphone-15-pro-max',
        model: 'iPhone 15 Pro Max',
        models: ['iPhone 15 Pro Max', 'iphone 15  pro max'],
        everNew: false,
        everUsed: true,
      },
      {
        slug: 'iphone-15',
        model: 'iPhone 15',
        models: ['iPhone 15'],
        everNew: true,
        everUsed: true,
      },
      {
        slug: 'iphone-12',
        model: 'iPhone 12',
        models: ['iPhone 12'],
        everNew: true,
        everUsed: false,
      },
    ]);
  });
});

describe('pickRelatedModels', () => {
  const inStock = [
    'iPhone 17 Pro Max',
    'iPhone 16',
    'iPhone 15 Pro Max',
    'iPhone 15 Pro',
    'iPhone 15 Plus',
    'iPhone 15',
    'iPhone 14',
    'iphone 15 pro',
  ];

  it('ไม่เกิน 3 รุ่นที่ใกล้ที่สุด ไม่รวมรุ่นนี้ ไม่ซ้ำ slug', () => {
    expect(pickRelatedModels('iphone-15', 'iPhone 15', inStock)).toEqual([
      { slug: 'iphone-15-plus', model: 'iPhone 15 Plus' },
      { slug: 'iphone-15-pro', model: 'iPhone 15 Pro' },
      { slug: 'iphone-15-pro-max', model: 'iPhone 15 Pro Max' },
    ]);
  });

  it('ไม่มีรุ่นอื่นที่มีของ = รายการว่าง', () => {
    expect(pickRelatedModels('iphone-15', 'iPhone 15', ['iPhone 15'])).toEqual([]);
  });
});

describe('summarizeModelItems', () => {
  it('นับเครื่อง + ราคาเริ่มของมือ 1 / มือ 2', () => {
    expect(
      summarizeModelItems([
        { condition: 'NEW', minPrice: 25900, stockCount: 1 },
        { condition: 'USED', minPrice: 18900, stockCount: 1 },
        { condition: 'USED', minPrice: 19900, stockCount: 1 },
        { condition: 'USED', minPrice: null, stockCount: 1 },
      ]),
    ).toEqual({ count: 4, newFrom: 25900, usedFrom: 18900 });
  });

  it('ไม่มีของ = 0 และไม่มีราคา', () => {
    expect(summarizeModelItems([])).toEqual({ count: 0, newFrom: null, usedFrom: null });
  });
});
