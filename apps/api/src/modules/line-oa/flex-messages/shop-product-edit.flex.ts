import { type FlexBox, type FlexText, wrapFlexMessage } from './base-template';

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
  color: '#342617',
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

export function shopProductEditCards(info: ProductEditInfo, changes: ProductEditChange[]) {
  const blocks: FlexBox[] = [];
  for (const change of changes) {
    const before = chunks(change.before);
    const after = chunks(change.after);
    for (let n = 0; n < Math.max(before.length, after.length); n++) {
      blocks.push(
        box(
          [
            text(change.label + (n ? ' (ต่อ)' : ''), { weight: 'bold' }),
            ...(before[n] ? [text('เดิม  ' + before[n], { color: '#66594B' })] : []),
            ...(after[n] ? [text('ใหม่  ' + after[n], { color: '#854500', weight: 'bold' })] : []),
          ],
          { spacing: 'xs' },
        ),
      );
    }
  }
  const pages = Math.ceil(blocks.length / 4);
  return Array.from({ length: pages }, (_, index) => {
    const page = pages > 1 ? ` · ชุด ${index + 1}/${pages}` : '';
    const title = 'แก้ไขข้อมูลสินค้า';
    const display = (s: string) => Array.from(s).slice(0, 180).join('');
    const identity = [
      display(info.model),
      info.imei
        ? 'IMEI ' + display(info.imei)
        : info.serial
          ? 'Serial ' + display(info.serial)
          : 'IMEI ยังไม่ระบุ',
    ];
    const actor = 'ผู้แก้ไข ' + display(info.actor) + ' · ' + localTime.format(info.at);
    const slice = blocks.slice(index * 4, index * 4 + 4);
    return {
      title,
      lines: [
        ...identity,
        ...slice.flatMap((b) => b.contents.map((c) => (c as FlexText).text)),
        actor,
      ],
      flex: wrapFlexMessage(title + ' · ' + display(info.branch) + page, {
        type: 'bubble',
        size: 'giga',
        header: box(
          [
            text('BESTCHOICE · ' + display(info.branch), { color: '#FFFFFF' }),
            text(title + page, { color: '#FFFFFF', size: 'xl', weight: 'bold' }),
          ],
          { backgroundColor: '#884600', spacing: 'sm' },
        ),
        body: box(
          [text(identity[0], { size: 'lg', weight: 'bold' }), text(identity[1]), ...slice],
          { backgroundColor: '#FFFFFF', spacing: 'md' },
        ),
        footer: box([text(actor)], { backgroundColor: '#FFF2DA' }),
      }),
    };
  });
}
