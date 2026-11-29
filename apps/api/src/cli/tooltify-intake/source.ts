import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { isCalendarDay, sourceTimestamp } from '../../modules/imported-sales/tooltify-date';
export type IntakeKind = 'DEVICE' | 'ACCESSORY' | 'NON_STOCK' | 'UNKNOWN';
export type IntakeSource = {
  path: string;
  sha256: string;
  from: string;
  to: string;
  overrides?: { row: number; expectedName: string; kind: IntakeKind; reason: string }[];
};
export type IntakeEvent = {
  barcode: string;
  receivedAt: string;
  occurrence: number;
  productName: string;
  rawCategory: string;
  kind: IntakeKind;
  cost: string;
  payloadHash: string;
  sourceRefs: {
    sha256: string;
    row: number;
    override?: IntakeSource['overrides'] extends (infer T)[] | undefined ? T : never;
  }[];
  eventKey: string;
};
export type IntakeReport = { source: IntakeSource; events: IntakeEvent[]; totalCost: string };
export const digest = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const deviceCategories = new Set([
  'iPhone มือ 1',
  'iPhone มือ 2',
  'iPhone มือ 2 (เครื่องนอก)',
  'iPad มือ 1',
]);
export function parseIntakeReport(rows: string[][], source: IntakeSource): IntakeReport {
  if (
    !/^[a-f0-9]{64}$/.test(source.sha256) ||
    !isCalendarDay(source.from) ||
    !isCalendarDay(source.to) ||
    source.from > source.to
  )
    throw new Error('INVALID_SOURCE');
  if (!rows[0]?.[0]?.includes(`${source.from} ถึง ${source.to}`))
    throw new Error('REPORT_RANGE_MISMATCH');
  const header = rows.findIndex((r) => r[0]?.trim() === 'บาร์โค้ดสินค้า');
  if (
    header < 0 ||
    rows[header][1] !== 'ชื่อสินค้า' ||
    rows[header][3] !== 'ต้นทุนสินค้า' ||
    rows[header][11] !== 'วันที่นำเข้า'
  )
    throw new Error('INVALID_HEADER');
  const summary = rows.find((r) => r[0]?.trim() === 'นำเข้าข้อมูลทั้งหมด');
  const overrides = new Map((source.overrides ?? []).map((o) => [o.row, o]));
  if (overrides.size !== (source.overrides ?? []).length) throw new Error('DUPLICATE_OVERRIDE');
  const events: IntakeEvent[] = [];
  let total = new Prisma.Decimal(0);
  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i].map((v) => String(v ?? '').trim());
    if (!r.some(Boolean)) continue;
    if (!r[0] || !r[1]) throw new Error(`INVALID_ROW:${i + 1}`);
    const date = sourceTimestamp(r[11]);
    if (!date) throw new Error(`INVALID_DATE:${i + 1}`);
    if (date.slice(0, 10) < source.from || date.slice(0, 10) > source.to)
      throw new Error(`OUTSIDE_REPORT:${i + 1}`);
    if (!/^-?\d+(\.\d{1,2})?$/.test(r[3])) throw new Error(`INVALID_COST:${i + 1}`);
    const cost = new Prisma.Decimal(r[3]);
    total = total.plus(cost);
    const override = overrides.get(i + 1);
    if (
      override &&
      (override.expectedName !== r[1] ||
        !override.reason.trim() ||
        !['DEVICE', 'ACCESSORY', 'NON_STOCK', 'UNKNOWN'].includes(override.kind))
    )
      throw new Error(`OVERRIDE_MISMATCH:${i + 1}`);
    overrides.delete(i + 1);
    const kind: IntakeKind =
      override?.kind ??
      (deviceCategories.has(r[2]) ? 'DEVICE' : r[2] === 'Accessories' ? 'ACCESSORY' : 'UNKNOWN');
    const payload = {
      barcode: r[0],
      receivedAt: new Date(date).toISOString(),
      productName: r[1],
      rawCategory: r[2],
      kind,
      cost: cost.toFixed(2),
    };
    events.push({
      ...payload,
      occurrence: 0,
      payloadHash: digest(payload),
      sourceRefs: [{ sha256: source.sha256, row: i + 1, ...(override ? { override } : {}) }],
      eventKey: '',
    });
  }
  if (overrides.size) throw new Error('OVERRIDE_MISMATCH');
  if (!summary || String(events.length) !== summary[2]) throw new Error('COUNT_MISMATCH');
  if (!total.equals(new Prisma.Decimal(summary[5]))) throw new Error('COST_MISMATCH');
  // Payload order makes occurrence keys independent of worksheet sorting, without
  // collapsing identical physical units. A corrected overlapping report fails below.
  events.sort(
    (a, b) =>
      a.barcode.localeCompare(b.barcode) ||
      a.receivedAt.localeCompare(b.receivedAt) ||
      a.payloadHash.localeCompare(b.payloadHash) ||
      a.sourceRefs[0].row - b.sourceRefs[0].row,
  );
  const counts = new Map<string, number>();
  for (const e of events) {
    const k = JSON.stringify([e.barcode, e.receivedAt]);
    e.occurrence = (counts.get(k) ?? 0) + 1;
    counts.set(k, e.occurrence);
  }
  return { source, events, totalCost: total.toFixed(2) };
}
export function combineIntakeReports(reports: IntakeReport[], storeKey: string) {
  if (!storeKey.trim() || !reports.length) throw new Error('EMPTY_SOURCE');
  const day = (e: IntakeEvent) =>
    new Date(new Date(e.receivedAt).getTime() + 7 * 3600000).toISOString().slice(0, 10);
  for (let i = 0; i < reports.length; i++)
    for (const b of reports.slice(i + 1)) {
      const a = reports[i],
        from = a.source.from > b.source.from ? a.source.from : b.source.from,
        to = a.source.to < b.source.to ? a.source.to : b.source.to;
      if (from > to) continue;
      const keys = (r: IntakeReport) =>
        r.events
          .filter((e) => day(e) >= from && day(e) <= to)
          .map((e) => `${e.payloadHash}:${e.occurrence}`)
          .sort();
      if (JSON.stringify(keys(a)) !== JSON.stringify(keys(b))) throw new Error('OVERLAP_CONFLICT');
    }
  const events = new Map<string, IntakeEvent>();
  for (const r of reports)
    for (const e of r.events) {
      const key = digest([storeKey, e.barcode, e.receivedAt, e.occurrence]);
      const old = events.get(key);
      if (old && old.payloadHash !== e.payloadHash) throw new Error('OVERLAP_CONFLICT');
      if (old)
        for (const ref of e.sourceRefs) {
          if (!old.sourceRefs.some((x) => x.sha256 === ref.sha256 && x.row === ref.row))
            old.sourceRefs.push(ref);
        }
      else events.set(key, { ...e, eventKey: key, sourceRefs: [...e.sourceRefs] });
    }
  return { events: [...events.values()].sort((a, b) => a.eventKey.localeCompare(b.eventKey)) };
}
