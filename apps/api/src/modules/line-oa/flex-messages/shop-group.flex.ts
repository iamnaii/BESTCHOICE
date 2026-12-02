import { colorDisplayName } from '@installment/shared';
import { COLORS, type FlexBox, type FlexComponent, type FlexText, wrapFlexMessage } from './base-template';

const ink = '#172923';
const secondary = '#485A54';
const divider: FlexComponent = { type: 'separator', color: '#DCE5E1' };
const themes = {
  intake: { size: 'giga', surface: '#E5F2F9', ink: '#123F5B', secondary: '#305B74' },
  sale: { size: 'giga', surface: '#105840', ink: '#FFFFFF', secondary: '#CDEBDD' },
  voided: { size: 'giga', surface: '#7D2430', ink: '#FFFFFF', secondary: '#FFE0DF' },
  daily: { size: 'mega', surface: '#23372F', ink: '#FFFFFF', secondary: '#CDEBDD' },
} as const;
type CardTheme = (typeof themes)[keyof typeof themes];

const money = (amount: number) =>
  amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' บาท';

function text(value: string, style: Omit<FlexText, 'text' | 'type'> = {}): FlexText {
  // Bound free-form model and staff names as well as the total Flex bubble size.
  const chars = Array.from(value || '—');
  return { type: 'text', text: chars.length > 160 ? chars.slice(0, 159).join('') + '…' : chars.join(''),
    wrap: true, size: 'sm', color: ink, ...style };
}

function detail(label: string, value: string, valueFlex = 2): FlexBox {
  return { type: 'box', layout: 'horizontal', spacing: 'md', contents: [
    text(label, { flex: 3, color: secondary }),
    text(value, { flex: valueFlex, weight: 'bold', align: 'end' }),
  ] };
}

function deviceCount(label: string, count: number): FlexBox {
  return { type: 'box', layout: 'vertical', flex: 1, backgroundColor: '#F0F5F2', cornerRadius: '8px',
    paddingAll: '10px', spacing: 'xs', contents: [
      text(label, { color: secondary }), text(count + ' เครื่อง', { size: 'lg', weight: 'bold' }),
    ] };
}

function card(heading: string, branch: string, theme: CardTheme, value: string, caption: string, rows: FlexComponent[], lines: string[], summary: string) {
  const title = heading + ' · ' + branch;
  const altText = `${heading} · ${text(branch).text} · ${summary}`;
  return { title, lines, flex: wrapFlexMessage(altText, {
    type: 'bubble', size: theme.size,
    header: { type: 'box', layout: 'vertical', backgroundColor: theme.surface, paddingAll: '18px', spacing: 'lg', contents: [
      { type: 'box', layout: 'horizontal', spacing: 'md', contents: [
        text('BESTCHOICE', { size: 'xs', weight: 'bold', flex: 0, color: theme.secondary }),
        text(branch, { size: 'xs', align: 'end', flex: 1, color: theme.secondary }),
      ] },
      { type: 'box', layout: 'vertical', spacing: 'xs', contents: [
        text(heading, { size: 'md', weight: 'bold', color: theme.ink }),
        text(value, { size: '3xl', weight: 'bold', color: theme.ink }),
        text(caption, { color: theme.secondary }),
      ] },
    ] },
    body: { type: 'box', layout: 'vertical', backgroundColor: COLORS.WHITE, paddingAll: '18px', spacing: 'lg', contents: rows },
  }) };
}

export type IntakeDevice = {
  model: string;
  color: string | null;
  storage: string | null;
  imei?: string | null;
  unitCost: number | null;
};

export function shopIntakeCard(branch: string, source: string, devices: IntakeDevice[], receiver?: string, supplier?: string | null, batch?: { count: number; cost: number | null }) {
  const quantity = (batch?.count ?? devices.length) + ' เครื่อง';
  const lines = [source + ' · ' + quantity];
  const rows: FlexComponent[] = devices.map(device => {
    const identity = device.imei?.trim() ? 'IMEI ' + device.imei.trim() : 'IMEI ไม่ระบุ';
    const color = colorDisplayName(device.color);
    const variant = [device.model, color && /^[ก-๙]/.test(color) && !color.startsWith('สี') ? 'สี' + color : color || 'ไม่ระบุสี', device.storage?.trim() || 'ไม่ระบุความจุ'].join(' · ');
    const cost = 'ต้นทุน ' + (device.unitCost == null ? 'ไม่ระบุ' : money(device.unitCost));
    lines.push(variant, identity, cost);
    return { type: 'box', layout: 'vertical', spacing: 'xs', contents: [
      text(variant, { size: 'md', weight: 'bold' }),
      text(identity, { color: secondary }), text(cost),
    ] };
  });
  if (supplier) {
    rows.push(detail('ผู้จัดจำหน่าย', supplier, 4));
    lines.push('ผู้จัดจำหน่าย ' + supplier);
  }
  if (receiver) {
    rows.push(divider, text(receiver, { color: secondary }));
    lines.push(receiver);
  }
  const batchCost = batch ? batch.cost : devices.every(d => d.unitCost != null)
    ? devices.reduce((sum, d) => sum + Math.round(d.unitCost! * 100), 0) / 100 : null;
  const cost = batchCost == null ? 'ไม่ระบุ' : money(batchCost);
  rows.unshift(detail('วิธีรับเข้า', source, 4));
  lines.unshift('ต้นทุนรับเข้ารวม ' + cost);
  return card('รับเครื่องเข้า', branch, themes.intake, cost, 'ต้นทุนรับเข้ารวม · ' + quantity, rows, lines, quantity + ' · ' + source);
}

type SoldDevice = { model: string; imei?: string | null };

function deviceDetails(devices: SoldDevice[]) {
  const rows: FlexComponent[] = [];
  const lines: string[] = [];
  for (const device of devices.slice(0, 12)) {
    const contents: FlexComponent[] = [text(device.model, { size: 'lg', weight: 'bold' })];
    lines.push(device.model);
    const imei = device.imei?.trim();
    if (imei) {
      const identity = 'IMEI ' + imei;
      contents.push(text(identity, { color: secondary }));
      lines.push(identity);
    }
    rows.push({ type: 'box', layout: 'vertical', spacing: 'xs', contents });
  }
  if (devices.length > 12) {
    const remainder = `และอีก ${devices.length - 12} เครื่อง`;
    rows.push(text(remainder, { color: secondary }));
    lines.push(remainder);
  }
  return { rows, lines };
}

export interface ShopSaleDetails {
  buyer: string;
  discount: number;
  contractNumber: string | null;
  down: number | null;
  financed: number | null;
  pendingTransfer: number | null;
  provider: string | null;
  monthly: number | null;
  months: number | null;
  payments: { method: string; amount: number | null; reference: string | null }[];
  gifts: { name: string; quantity: number }[];
}

export function shopSaleCard(branch: string, method: string, receipt: string,
  devices: SoldDevice[], amount: number, seller: string, sale?: ShopSaleDetails) {
  const total = money(amount);
  const { rows, lines } = deviceDetails(devices);
  const amounts: FlexComponent[] = [];
  if (sale) {
    if (sale.discount > 0) amounts.push(detail('ส่วนลด', '−' + money(sale.discount)));
    if (sale.down != null) amounts.push(detail(sale.financed == null ? 'เงินดาวน์' : 'เงินดาวน์ตามสัญญา', money(sale.down)));
    if (sale.financed != null) amounts.push(detail('ยอดจัดผ่อน', money(sale.financed)));
    if (sale.pendingTransfer != null) amounts.push(detail('รอไฟแนนซ์โอน', money(sale.pendingTransfer)));
    if (sale.provider) amounts.push(detail('ผู้ให้สินเชื่อ', sale.provider));
    if (sale.monthly != null && sale.months != null) amounts.push(detail('ค่างวด', money(sale.monthly) + ' × ' + sale.months + ' งวด'));
    if (sale.payments.length) amounts.push(text(sale.down != null ? 'วิธีรับเงินดาวน์' : 'วิธีรับชำระ', { weight: 'bold' }));
    for (const payment of sale.payments) {
      amounts.push(detail(payment.method, payment.amount == null ? '—' : money(payment.amount)));
      if (payment.reference || payment.method === 'เงินโอน') amounts.push(detail('เลขที่อ้างอิง', payment.reference || 'ไม่ระบุ', 4));
    }
    rows.unshift(...amounts);
    if (sale.gifts.length) {
      rows.push(divider, detail('ของแถม', sale.gifts.reduce((sum, gift) => sum + gift.quantity, 0) + ' ชิ้น'));
      for (const gift of sale.gifts.slice(0, 12)) rows.push(detail(gift.name, '× ' + gift.quantity));
      if (sale.gifts.length > 12) rows.push(text('และอีก ' + (sale.gifts.length - 12) + ' รายการ'));
    }
  }
  rows.push(divider, detail('เลขที่บิล', receipt, 4));
  if (sale?.contractNumber) rows.push(detail(sale.provider ? 'เลขที่สัญญาไฟแนนซ์' : 'เลขที่สัญญา', sale.contractNumber, 4));
  if (sale?.buyer) rows.push(detail('ชื่อผู้ซื้อ', sale.buyer, 4));
  rows.push(detail('พนักงานขาย', seller, 4));
  lines.unshift(method + ' · ' + receipt);
  lines.push('ยอดขายที่ทำได้ ' + total, 'พนักงานขาย ' + seller);
  return card('ขายสำเร็จ', branch, themes.sale, total, 'ยอดขายที่ทำได้ · ' + method, rows, lines, 'บิล ' + receipt + ' · ' + total);
}

const thaiDate = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
const thaiTime = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Bangkok' });

export function shopSaleVoidedCard(branch: string, method: string, receipt: string,
  devices: SoldDevice[], amount: number, actor: string, voidedAt: Date, soldAt: Date | null, installment = false) {
  const { rows, lines } = deviceDetails(devices);
  const total = money(amount);
  const bill = 'บิล ' + receipt;
  const caption = 'ยอดตามบิลเดิม ' + total + ' · ' + method;
  const actorLabel = installment ? 'ผู้อนุมัติ' : 'ผู้ยกเลิก';
  const when = thaiDate.format(voidedAt) + ' ' + thaiTime.format(voidedAt) + ' น.';
  lines.unshift(bill, caption);
  rows.push(divider, detail(actorLabel, actor, 4), detail('ยกเลิกเมื่อ', when, 4));
  lines.push(actorLabel + ' ' + actor, 'ยกเลิกเมื่อ ' + when);
  if (soldAt && thaiDate.format(soldAt) !== thaiDate.format(voidedAt)) {
    const soldOn = thaiDate.format(soldAt);
    rows.push(detail('วันที่ขายเดิม', soldOn, 4));
    lines.push('วันที่ขายเดิม ' + soldOn);
  }
  return card('ยกเลิกบิลขาย', branch, themes.voided, bill, caption, rows, lines, bill + ' · ' + total);
}

export function shopDailyCard(branch: string, date: string, received: number, sold: number,
  breakdown: { label: string; bills: number; amount: number }[], incomplete = false, voided = { bills: 0, amount: 0 }, undatedBills = 0) {
  const totalSatang = breakdown.reduce((sum, row) => sum + Math.round(row.amount * 100), 0);
  const dateLabel = new Date(date + 'T00:00:00+07:00').toLocaleDateString('th-TH', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok',
  });
  const lines = [dateLabel, `รับเข้า ${received} เครื่อง · ขาย ${sold} เครื่อง`];
  const rows: FlexComponent[] = [
    { type: 'box', layout: 'horizontal', spacing: 'sm', contents: [deviceCount('รับเข้า', received), deviceCount('ขาย', sold)] },
  ];
  for (const row of breakdown) {
    const label = row.label + ' ' + row.bills + ' บิล';
    rows.push(detail(label, money(row.amount), 3));
    lines.push(label + ' · ' + money(row.amount));
  }
  const voidLabel = 'ยกเลิกวันนี้ ' + voided.bills + ' บิล';
  const voidAmount = 'ยอดตามบิลเดิม ' + money(voided.amount);
  rows.push(divider, text(voidLabel, { weight: 'bold' }), text(voidAmount, { color: secondary }));
  lines.push(voidLabel + ' · ' + voidAmount);
  if (undatedBills > 0) {
    const note = `รอตรวจวันเปิดสัญญา · บิลผ่อนที่สร้างวันนี้ ${undatedBills} บิลยังไม่รวมในยอดขาย`;
    rows.push(text(note, { color: '#805500' }));
    lines.push(note);
  }
  if (incomplete) {
    const note = 'ยอดรับเข้านับเฉพาะใบรับที่ระบุสาขาได้';
    rows.push(text(note, { color: '#805500' }));
    lines.push(note);
  }
  return card('สรุปงานประจำวัน', branch, themes.daily, money(totalSatang / 100), 'ยอดขายรวม · ' + dateLabel, rows, lines, dateLabel + ' · ยอดขายรวม ' + money(totalSatang / 100));
}
