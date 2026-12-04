import { type FlexBox, type FlexComponent, type FlexSpan, type FlexText, wrapFlexMessage } from './base-template';

export interface ProductEditChange {
  label: string;
  before: string | null;
  after: string | null;
}
export interface ProductEditInfo {
  branch: string;
  model: string;
  imei: string | null;
  serial?: string | null;
  actor: string;
  at: Date;
}

const text = (value: string, style: Partial<FlexText> = {}): FlexText => ({
  type: 'text',
  text: value,
  wrap: true,
  size: 'sm',
  color: '#19261F',
  ...style,
});
const box = (contents: FlexBox['contents'], style: Partial<FlexBox> = {}): FlexBox => ({
  type: 'box',
  layout: 'vertical',
  contents,
  ...style,
});
const localTime = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const chunks = (value: string | null) => (value || 'ยังไม่ระบุ').match(/[\s\S]{1,240}/gu) ?? [];

const ink = '#19261F';
const amber = '#814615';
const muted = '#526159';
const separator: FlexComponent = { type: 'separator', color: '#DDE3DB' };
const rowSeparator: FlexComponent = { type: 'separator', color: '#E8ECE6' };
const padding = (x: number, top: number, bottom = top) => ({
  paddingStart: x + 'px', paddingEnd: x + 'px', paddingTop: top + 'px', paddingBottom: bottom + 'px',
});
const span = (value: string, color: string, bold = false): FlexSpan => ({
  type: 'span', text: value, color, ...(bold && { weight: 'bold' }),
});
const units: Record<string, string> = { 'ประกันร้าน (วัน)': ' วัน', 'สุขภาพแบตเตอรี่ (%)': '%' };
// "1 รูป (เพิ่ม 1 รูป)" → value "1 รูป" + note "เพิ่ม 1 รูป". Only the photo note the edit
// event appends is split off; a value like "Midnight (ดำ)" stays whole.
const photoNote = /^(.*) \(((?:เพิ่ม|ลบ) \d+ รูป(?:, ลบ \d+ รูป)?|สลับลำดับ)\)$/u;
// Longer values (either side) keep the before/after bands so nothing wraps into a cramped column.
const ONE_ROW_MAX = 40;
// A one-row change costs 1, a before/after band block costs 2.
const PAGE_WEIGHT = 8;

function displayLabel(label: string) {
  return units[label] ? label.replace(/ \((?:วัน|%)\)$/u, '') : label;
}
function withUnit(label: string, value: string) {
  return units[label] && /^\d+$/.test(value) ? value + units[label] : value;
}
function changeRow(label: string, before: string, after: string, note: string | null): FlexBox {
  return box([
    text(label, { flex: 5, weight: 'bold' }),
    box([
      text(before + ' → ' + after, {
        align: 'end',
        contents: [span(before, muted), span(' → ', muted), span(after, amber, true)],
      }),
      ...(note ? [text(note, { size: 'xs', color: muted, align: 'end' })] : []),
    ], { flex: 6 }),
  ], { layout: 'horizontal', spacing: 'md', ...padding(0, 7) });
}
function valueBand(label: string, value: string, current: boolean): FlexBox {
  return box([
    text(label, { flex: 0, size: 'xs', color: current ? amber : muted }),
    text(value, { flex: 1, color: current ? amber : ink, weight: current ? 'bold' : 'regular' }),
  ], { layout: 'horizontal', spacing: 'md', backgroundColor: current ? '#FCF3E6' : '#F3F5F1', ...padding(8, 5) });
}

export function shopProductEditCards(info: ProductEditInfo, changes: ProductEditChange[]) {
  const blocks: { weight: number; content: FlexBox; lines: string[] }[] = [];
  for (const change of changes) {
    const before = chunks(change.before);
    const after = chunks(change.after);
    for (let n = 0; n < Math.max(before.length, after.length); n++) {
      const label = change.label + (n ? ' (ต่อ)' : '');
      const lines = [label, ...(before[n] ? ['เดิม  ' + before[n]] : []), ...(after[n] ? ['ใหม่  ' + after[n]] : [])];
      const split = after[n]?.match(photoNote);
      const oneRow = before.length === 1 && after.length === 1
        && before[0].length <= ONE_ROW_MAX && (split?.[1] ?? after[0]).length <= ONE_ROW_MAX;
      if (oneRow) {
        blocks.push({
          weight: 1, lines,
          content: changeRow(displayLabel(change.label), withUnit(change.label, before[0]),
            withUnit(change.label, split?.[1] ?? after[0]), split?.[2] ?? null),
        });
        continue;
      }
      blocks.push({
        weight: 2, lines,
        content: box([text(label, { weight: 'bold' }),
          box([...(before[n] ? [valueBand('ก่อนแก้', before[n], false)] : []),
            ...(after[n] ? [valueBand('หลังแก้', after[n], true)] : [])], { margin: 'xs', spacing: 'xs' })], padding(0, 7)),
      });
    }
  }
  const pageBlocks: (typeof blocks)[] = [];
  let used = PAGE_WEIGHT;
  for (const block of blocks) {
    if (used + block.weight > PAGE_WEIGHT) {
      pageBlocks.push([]);
      used = 0;
    }
    pageBlocks[pageBlocks.length - 1].push(block);
    used += block.weight;
  }
  const pages = pageBlocks.length;
  const count = 'เปลี่ยน ' + changes.length + ' รายการ';
  const title = 'แก้ไขข้อมูลสินค้า';
  const display = (s: string) => Array.from(s).slice(0, 180).join('');
  const model = display(info.model);
  const identity = info.imei ? 'IMEI ' + display(info.imei) : info.serial ? 'Serial ' + display(info.serial) : 'IMEI ยังไม่ระบุ';
  const branch = display(info.branch);
  const actor = display(info.actor);
  const time = localTime.format(info.at);
  return pageBlocks.map((slice, index) => {
    const page = pages > 1 ? ' · หน้า ' + (index + 1) + '/' + pages : '';
    const detail = slice.flatMap((block, i) => (i ? [rowSeparator, block.content] : [block.content]));
    return {
      title, lines: [count + page, model, identity, ...slice.flatMap(block => block.lines), 'ผู้แก้ไข ' + actor + ' · ' + time],
      flex: wrapFlexMessage(title + ' · ' + branch + ' · ' + count + page, {
        type: 'bubble', size: 'mega',
        header: box([
          text(title, { size: 'lg', weight: 'bold', color: '#FFFFFF' }),
          text(branch + ' · ' + count + page, { size: 'xs', color: '#FFEDD2' }),
        ], { backgroundColor: amber, ...padding(16, 10) }),
        body: box([
          box([text(model, { size: 'md', weight: 'bold' }), text(identity, { size: 'xs', color: muted })], padding(16, 10, 8)),
          separator, box(detail, padding(16, 1)),
        ], { paddingAll: '0px', backgroundColor: '#FFFFFF' }),
        footer: box([separator, box([
          text('แก้โดย ' + actor + ' · ' + time + ' น.', {
            size: 'xs', color: muted,
            contents: [span('แก้โดย ', muted), span(actor, ink, true), span(' · ' + time + ' น.', muted)],
          }),
        ], { backgroundColor: '#F7F9F5', ...padding(16, 8) })], { paddingAll: '0px' }),
      }),
    };
  });
}
