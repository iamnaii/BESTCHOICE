import { describe, it, expect } from 'vitest';
import { parseIntakeReport, combineIntakeReports } from './source';
const source = {
  sha256: 'a'.repeat(64),
  from: '2026-06-01',
  to: '2026-07-31',
  path: 'fixture.xlsx',
};
const row = (
  barcode = '350000000000001',
  date = '2026-07-01 00:00:00',
  category = 'iPhone มือ 2',
  name = 'Phone',
  cost = '100',
) => [barcode, name, category, cost, '150', '160', '170', '0', '0', '', '', date, ''];
function sheet(body: string[][]) {
  return [
    [`สรุปยอดการนำเข้า ${source.from} ถึง ${source.to}`],
    [],
    [
      'นำเข้าข้อมูลทั้งหมด',
      '',
      String(body.length),
      'รายการ',
      'ต้นทุนสินค้า',
      String(body.reduce((n, r) => n + Number(r[3]), 0)),
    ],
    [],
    [],
    [],
    [],
    [],
    [
      'บาร์โค้ดสินค้า',
      'ชื่อสินค้า',
      'หมวดหมู่สินค้า',
      'ต้นทุนสินค้า',
      'ราคาปลีก',
      'ราคา 2',
      'ราคา 3',
      'ราคา 4',
      'ราคาเบิกซ่อม',
      'แหล่งที่มา',
      'รายละเอียดสินค้า',
      'วันที่นำเข้า',
      'ผู้นำเข้า',
    ],
    ...body,
  ];
}
describe('Tooltify intake source evidence', () => {
  it('preserves each receipt occurrence including identical accessory units and repeat IMEI receipts', () => {
    const r = parseIntakeReport(
      sheet([
        row(),
        row('350000000000001', '2026-07-02 11:00:00'),
        row('CASE', '2026-07-01 10:00:00', 'Accessories'),
        row('CASE', '2026-07-01 10:00:00', 'Accessories'),
      ]),
      source,
    );
    expect(r.events).toHaveLength(4);
    expect(r.events.filter((e) => e.barcode === 'CASE').map((e) => e.occurrence)).toEqual([1, 2]);
    expect(r.events.find((e) => e.barcode === '350000000000001')?.receivedAt).toBe(
      '2026-06-30T17:00:00.000Z',
    );
    expect(r.totalCost).toBe('400.00');
  });
  it('rejects count or cost mismatch and invalid source dates', () => {
    const rows = sheet([row()]);
    rows[2][2] = '2';
    expect(() => parseIntakeReport(rows, source)).toThrow('COUNT_MISMATCH');
    rows[2][2] = '1';
    rows[2][5] = '101';
    expect(() => parseIntakeReport(rows, source)).toThrow('COST_MISMATCH');
    expect(() => parseIntakeReport(sheet([row('X', '2026-02-30 12:00:00')]), source)).toThrow(
      'INVALID_DATE',
    );
    expect(() => parseIntakeReport(sheet([row('X', '2026-08-01 00:00:00')]), source)).toThrow(
      'OUTSIDE_REPORT',
    );
  });
  it('requires explicit evidence for blank categories and preserves non-stock exclusions', () => {
    const rows = sheet([row('DISCOUNT', '2026-07-01 10:00:00', '', 'ส่วนลดเงินดาวน์ 500', '0')]);
    expect(parseIntakeReport(rows, source).events[0].kind).toBe('UNKNOWN');
    const r = parseIntakeReport(rows, {
      ...source,
      overrides: [
        {
          row: 10,
          expectedName: 'ส่วนลดเงินดาวน์ 500',
          kind: 'NON_STOCK',
          reason: 'Discount is not a physical unit',
        },
      ],
    });
    expect(r.events[0].kind).toBe('NON_STOCK');
    expect(r.events).toHaveLength(1);
    expect(() =>
      parseIntakeReport(rows, {
        ...source,
        overrides: [{ row: 10, expectedName: 'Other', kind: 'NON_STOCK', reason: 'wrong' }],
      }),
    ).toThrow('OVERRIDE_MISMATCH');
  });
  it('deduplicates identical export overlap without collapsing real multiplicity', () => {
    const a = parseIntakeReport(sheet([row(), row()]), source);
    const b = parseIntakeReport(sheet([row(), row()]), { ...source, sha256: 'b'.repeat(64) });
    const c = combineIntakeReports([a, b], 'TOOLTIFY_3012');
    expect(c.events).toHaveLength(2);
    expect(c.events[0].sourceRefs).toHaveLength(2);
  });
  it('blocks changed payloads and missing occurrences in overlapping reports', () => {
    const a = parseIntakeReport(sheet([row(), row()]), source);
    const b = parseIntakeReport(sheet([row()]), { ...source, sha256: 'b'.repeat(64) });
    expect(() => combineIntakeReports([a, b], 'TOOLTIFY_3012')).toThrow('OVERLAP_CONFLICT');
    const changed = parseIntakeReport(sheet([row(undefined, undefined, undefined, 'Changed')]), {
      ...source,
      sha256: 'c'.repeat(64),
    });
    expect(() => combineIntakeReports([b, changed], 'TOOLTIFY_3012')).toThrow('OVERLAP_CONFLICT');
  });
});
