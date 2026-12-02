import { type FlexBox, type FlexComponent, type FlexText, wrapFlexMessage } from './base-template';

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

const amber = '#814615';
const muted = '#526159';
const separator: FlexComponent = { type: 'separator', color: '#DDE3DB' };
const padding = (x: number, y: number) => ({
  paddingStart: x + 'px', paddingEnd: x + 'px', paddingTop: y + 'px', paddingBottom: y + 'px',
});
const compactLabels = new Set(['ต้นทุน', 'ราคาขายสด', 'ราคาขายไฟแนนซ์', 'ราคาผ่อนร้าน',
  'ประกันร้าน (วัน)', 'สุขภาพแบตเตอรี่ (%)', 'เกรดสภาพ', 'มีกล่อง', 'ประกันหมดอายุ', 'แสดงบนเว็บ']);
function comparisonRow(label: string, before: string, after: string, heading = false): FlexBox {
  return box([
    text(label, { flex: 10, size: heading ? 'xs' : 'sm', color: heading ? muted : '#19261F', weight: heading ? 'regular' : 'bold' }),
    text(before, { flex: 9, size: heading ? 'xs' : 'sm', align: 'end', color: muted }),
    text(after, { flex: 10, size: heading ? 'xs' : 'sm', align: 'end', color: amber, weight: 'bold' }),
  ], { layout: 'horizontal', alignItems: 'center', spacing: 'sm', ...padding(0, 8) });
}
function valueBand(label: string, value: string, current: boolean): FlexBox {
  return box([
    text(label, { flex: 0, size: 'xs', color: current ? amber : muted }),
    text(value, { flex: 1, color: current ? amber : '#19261F', weight: current ? 'bold' : 'regular' }),
  ], { layout: 'horizontal', spacing: 'md', backgroundColor: current ? '#FCF3E6' : '#F3F5F1', ...padding(10, 6) });
}
function withUnit(label: string, value: string) {
  if (!/^\d+$/.test(value)) return value;
  if (label === 'ประกันร้าน (วัน)') return value + ' วัน';
  if (label === 'สุขภาพแบตเตอรี่ (%)') return value + '%';
  return value;
}

export function shopProductEditCards(info: ProductEditInfo, changes: ProductEditChange[]) {
  const blocks: { compact: boolean; content: FlexBox; lines: string[] }[] = [];
  for (const change of changes) {
    const before = chunks(change.before);
    const after = chunks(change.after);
    for (let n = 0; n < Math.max(before.length, after.length); n++) {
      const label = change.label + (n ? ' (ต่อ)' : '');
      const lines = [label, ...(before[n] ? ['เดิม  ' + before[n]] : []), ...(after[n] ? ['ใหม่  ' + after[n]] : [])];
      const compact = compactLabels.has(label) && before[n]?.length <= 14 && after[n]?.length <= 14;
      const content = compact
        ? comparisonRow(label.replace(/ \(.*\)$/, ''), withUnit(label, before[n]), withUnit(label, after[n]))
        : box([text(label, { weight: 'bold' }),
            box([...(before[n] ? [valueBand('ก่อนแก้', before[n], false)] : []),
              ...(after[n] ? [valueBand('หลังแก้', after[n], true)] : [])], { margin: 'sm' })], padding(0, 8));
      blocks.push({ compact, content, lines });
    }
  }
  const pages = Math.ceil(blocks.length / 4);
  const count = 'เปลี่ยน ' + changes.length + ' รายการ';
  const title = 'แก้ไขข้อมูลสินค้า';
  const display = (s: string) => Array.from(s).slice(0, 180).join('');
  const model = display(info.model);
  const identity = info.imei ? 'IMEI ' + display(info.imei) : info.serial ? 'Serial ' + display(info.serial) : 'IMEI ยังไม่ระบุ';
  const branch = display(info.branch);
  const actor = display(info.actor);
  const time = localTime.format(info.at);
  return Array.from({ length: pages }, (_, index) => {
    const page = pages > 1 ? ' · หน้า ' + (index + 1) + '/' + pages : '';
    const slice = blocks.slice(index * 4, index * 4 + 4);
    const detail: FlexComponent[] = [];
    slice.forEach((block, i) => {
      if (i) detail.push(separator);
      if (block.compact && !slice[i - 1]?.compact) detail.push(comparisonRow('รายการ', 'ก่อนแก้', 'หลังแก้', true), separator);
      detail.push(block.content);
    });
    return {
      title, lines: [count + page, model, identity, ...slice.flatMap(block => block.lines), 'ผู้แก้ไข ' + actor + ' · ' + time],
      flex: wrapFlexMessage(title + ' · ' + branch + ' · ' + count + page, {
        type: 'bubble', size: 'giga',
        header: box([
          box([text('BEST', { size: 'md', weight: 'bold', flex: 0 }), text('CHOICE', { size: 'md', weight: 'bold', color: '#0A714E', flex: 0 }),
            text(branch, { size: 'xs', color: muted, align: 'end', flex: 1 })], { layout: 'horizontal', alignItems: 'center', ...padding(20, 12) }),
          box([text(title, { weight: 'bold', size: 'xl', color: '#FFFFFF', flex: 1 }),
            text(count, { size: 'xs', color: '#FFEDD2', flex: 0 })], { layout: 'horizontal', alignItems: 'center', spacing: 'sm', backgroundColor: amber, ...padding(20, 13) }),
        ], { paddingAll: '0px', backgroundColor: '#FFFFFF' }),
        body: box([
          box([text(model, { size: 'lg', weight: 'bold' }), text(identity, { size: 'xs', color: muted, margin: 'xs' })], padding(20, 14)),
          separator, box(detail, padding(20, 4)),
        ], { paddingAll: '0px', backgroundColor: '#FFFFFF' }),
        footer: box([separator, box([
          box([text('ผู้แก้ไข', { size: 'xs', color: muted }), text(actor, { weight: 'bold' })], { flex: 1 }),
          box([text('วันที่แก้ไข' + page, { size: 'xs', color: muted, align: 'end' }), text(time + ' น.', { align: 'end' })], { flex: 2 }),
        ], { layout: 'horizontal', spacing: 'sm', ...padding(20, 11) })], { paddingAll: '0px', backgroundColor: '#F7F9F5' }),
      }),
    };
  });
}
