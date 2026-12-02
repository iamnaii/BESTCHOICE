import {
  CompatibleCandidate,
  COMPATIBLE_KIND_UNIT_CAP,
  groupCompatibleAccessories,
} from './products-compatible-kinds';

const unit = (
  id: string,
  name: string,
  day: number,
  color: string | null = null,
): CompatibleCandidate => ({
  id,
  name,
  model: 'iPhone 15',
  accessoryType: 'FILM',
  accessoryBrand: 'TEST',
  color,
  createdAt: new Date(2026, 0, day),
});

describe('groupCompatibleAccessories — ของแถมแบบเดียวกันรวมเป็นแถวเดียว', () => {
  it('ชิ้นที่ชื่อ รุ่น ประเภท ยี่ห้อ สี เหมือนกัน = แบบเดียว นับจำนวน และเรียงชิ้นที่รับเข้าก่อนขึ้นก่อน', () => {
    const kinds = groupCompatibleAccessories([
      unit('c', 'ฟิล์ม ก', 3),
      unit('a', 'ฟิล์ม ก', 1),
      unit('b', 'ฟิล์ม ก', 2),
      unit('x', 'ฟิล์ม ข', 1),
    ]);
    expect(kinds.map((k) => [k.available, k.representativeId, k.unitIds])).toEqual([
      [3, 'a', ['a', 'b', 'c']],
      [1, 'x', ['x']],
    ]);
  });

  it('สีต่างกัน = คนละแบบ', () =>
    expect(
      groupCompatibleAccessories([unit('a', 'เคส', 1, 'ดำ'), unit('b', 'เคส', 2, 'ใส')]),
    ).toHaveLength(2));

  it('เก็บรหัสชิ้นไม่เกิน 20 แต่นับจำนวนครบ', () => {
    const [kind] = groupCompatibleAccessories(
      Array.from({ length: 25 }, (_, i) => unit(`u${i}`, 'ฟิล์ม ก', i + 1)),
    );
    expect([kind.available, kind.unitIds.length, kind.unitIds[0]]).toEqual([25, 20, 'u0']);
    expect(COMPATIBLE_KIND_UNIT_CAP).toBe(20);
  });

  it('รับเข้าเวลาเดียวกัน เรียงด้วยรหัสชิ้น · คีย์ = ชื่อ รุ่น ประเภท ยี่ห้อ สี', () => {
    const [kind] = groupCompatibleAccessories([unit('z', 'ฟิล์ม ก', 1), unit('m', 'ฟิล์ม ก', 1)]);
    expect([kind.representativeId, kind.unitIds]).toEqual(['m', ['m', 'z']]);
    expect(kind.key).toBe(JSON.stringify(['ฟิล์ม ก', 'iPhone 15', 'FILM', 'TEST', null]));
  });
});
