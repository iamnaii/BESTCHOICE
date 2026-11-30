import { toBangkokDateString } from '@/lib/date';

export interface OrderRule {
  reorderPointId: string;
  brand: string;
  model: string;
  storage: string | null;
  category: string;
  branch: { id: string; name: string };
  currentStock: number;
  minQuantity: number;
  reorderQuantity: number;
  accessoryOptions?: { name: string; accessoryType: string; accessoryBrand: string }[];
  pendingApproval?: { poNumber: string; remaining: number }[] | null;
  orderedToWarehouse?: { poNumber: string; remaining: number }[] | null;
  incoming: { poNumber: string; remaining: number; expectedDate: string | null }[] | null;
}

export function estimatedReadyDate(
  expectedDate: string | null,
  inspectionDays: string,
  today = toBangkokDateString(),
) {
  const days = Number(inspectionDays);
  if (!expectedDate || !inspectionDays.trim() || !Number.isInteger(days) || days < 0 || days > 365)
    return null;
  const arrival = toBangkokDateString(new Date(expectedDate));
  if (arrival < today) return null;
  const date = new Date(arrival + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function orderCoverage(
  rule: OrderRule,
  needBy: string,
  inspectionDays: string,
  today = toBangkokDateString(),
) {
  if (!rule.incoming) return { group: 'track', status: 'ตรวจสอบใบสั่งซื้อกับผู้มีสิทธิ์' };
  const sum = (lines: { remaining: number }[] | null | undefined) =>
    lines?.reduce((n, line) => n + line.remaining, 0) ?? 0;
  const staged = sum(rule.pendingApproval),
    central = sum(rule.orderedToWarehouse);
  if (!rule.incoming.length && !staged && !central)
    return { group: 'order', status: 'พิจารณาสั่งเพิ่ม' };
  if (rule.currentStock + sum(rule.incoming) + staged + central <= rule.minQuantity)
    return { group: 'order', status: 'ของที่สั่งยังไม่พอ' };
  let timely = 0;
  let unknown = 0;
  let late = false;
  for (const shipment of rule.incoming) {
    const ready = estimatedReadyDate(shipment.expectedDate, inspectionDays, today);
    if (!ready || !needBy) {
      unknown += shipment.remaining;
      continue;
    }
    if (ready <= needBy) timely += shipment.remaining;
    else late = true;
  }
  if (rule.currentStock + timely > rule.minQuantity)
    return { group: 'track', status: 'ติดตามการส่ง' };
  if (rule.currentStock + timely + unknown + staged + central > rule.minQuantity) {
    if (unknown) return { group: 'track', status: 'ติดตามวันเข้า / วันพร้อมขาย' };
    if (central) return { group: 'track', status: 'ติดตามการโอนจากคลังกลาง' };
    if (staged) return { group: 'track', status: 'รออนุมัติใบสั่งซื้อ' };
  }
  return { group: 'order', status: late ? 'ของอาจมาไม่ทัน' : 'ของที่มาทันยังไม่พอ' };
}
