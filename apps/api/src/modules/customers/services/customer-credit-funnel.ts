import type { PrismaClient } from '@prisma/client';
import {
  PROSPECT_SOURCES,
  type CreditFunnelCounts,
  type CreditFunnelPeriod,
  type CreditFunnelResponse,
  type CreditFunnelSourceRow,
  type ProspectSource,
} from '@installment/shared';
import {
  addBkkDays,
  bangkokCalendarParts,
  bangkokMidnight,
  bangkokStartOfDay,
} from '../../../utils/date.util';
import { deriveSource } from './customer-source';

/**
 * ตาราง "อัตราผ่านแต่ละช่วง" ของหน้า "ลูกค้า" (CRM ก้อน 1B-2) — นิยามเต็มอยู่หัวแผน
 * `docs/superpowers/plans/2026-11-29-crm-credit-funnel.md`
 *
 * กลุ่ม = ลูกค้าที่ใบตรวจเครดิต FULL ใบแรกอยู่ในช่วง · เครดิตผ่าน = มี CreditApproval หลังเช็ค
 * (ผู้จัดการยืนยันยอดผ่อน — ไม่ใช่สถานะ APPROVED ที่ AI ตั้งเอง) · ทำสัญญา = สัญญาไม่ใช่ร่าง/ยกเลิก
 * หลังวันยืนยันยอดผ่อน
 */

const DAY_MS = 86_400_000;
/** จำนวน id ต่อคำค้นหนึ่งครั้ง */
const CHUNK = 1000;

/** สัญญาที่ไม่นับว่า "ทำสัญญาแล้ว" — ร่างยังไม่เปิดใช้ · ยกเลิกถูกกลับรายการหมด */
export const FUNNEL_EXCLUDED_CONTRACT_STATUSES = ['DRAFT', 'CANCELED'] as const;

export function creditFunnelSince(period: CreditFunnelPeriod, asOf: Date): Date {
  if (period === 'year') return bangkokMidnight(bangkokCalendarParts(asOf).year, 0, 1);
  const days = period === '90d' ? 90 : 30;
  return addBkkDays(bangkokStartOfDay(asOf), -(days - 1));
}

export interface CreditFunnelEntry {
  customerId: string;
  source: ProspectSource;
  checkedAt: Date;
  approvedAt: Date | null;
  contractedAt: Date | null;
}

function avgDays(pairs: Array<[Date, Date]>): number | null {
  if (!pairs.length) return null;
  const total = pairs.reduce((sum, [from, to]) => sum + (to.getTime() - from.getTime()), 0);
  return Math.round((total / pairs.length / DAY_MS) * 10) / 10;
}

export function summarizeCreditFunnel(entries: readonly CreditFunnelEntry[]): CreditFunnelCounts {
  const approved = entries.filter((e): e is CreditFunnelEntry & { approvedAt: Date } =>
    Boolean(e.approvedAt),
  );
  const contracted = approved.filter(
    (e): e is CreditFunnelEntry & { approvedAt: Date; contractedAt: Date } =>
      Boolean(e.contractedAt),
  );
  return {
    checked: entries.length,
    approved: approved.length,
    contracted: contracted.length,
    avgDaysCheckToApproved: avgDays(approved.map((e) => [e.checkedAt, e.approvedAt])),
    avgDaysApprovedToContract: avgDays(contracted.map((e) => [e.approvedAt, e.contractedAt])),
    avgDaysCheckToContract: avgDays(contracted.map((e) => [e.checkedAt, e.contractedAt])),
  };
}

export function buildCreditFunnel(
  entries: readonly CreditFunnelEntry[],
  period: CreditFunnelPeriod,
  since: Date,
  asOf: Date,
): CreditFunnelResponse {
  const groups = new Map<ProspectSource, CreditFunnelEntry[]>();
  for (const e of entries) {
    const list = groups.get(e.source);
    if (list) list.push(e);
    else groups.set(e.source, [e]);
  }
  const bySource: CreditFunnelSourceRow[] = [...groups]
    .map(([source, list]) => ({ source, ...summarizeCreditFunnel(list) }))
    .sort(
      (a, b) =>
        b.checked - a.checked ||
        PROSPECT_SOURCES.indexOf(a.source) - PROSPECT_SOURCES.indexOf(b.source),
    );
  return {
    period,
    since: since.toISOString(),
    asOf: asOf.toISOString(),
    total: summarizeCreditFunnel(entries),
    bySource,
  };
}

export type CreditFunnelDb = Pick<
  PrismaClient,
  'creditCheck' | 'creditApproval' | 'contract' | 'customer' | 'chatRoom'
>;

async function inChunks<T>(ids: string[], read: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) out.push(...(await read(ids.slice(i, i + CHUNK))));
  return out;
}

/** วันที่ต่อลูกค้า เรียงเก่าไปใหม่ */
function datesByCustomer(rows: Array<{ customerId: string; createdAt: Date }>) {
  const map = new Map<string, Date[]>();
  for (const r of rows) {
    const list = map.get(r.customerId);
    if (list) list.push(r.createdAt);
    else map.set(r.customerId, [r.createdAt]);
  }
  for (const list of map.values()) list.sort((a, b) => a.getTime() - b.getTime());
  return map;
}

function firstAtOrAfter(dates: Date[] | undefined, from: Date): Date | null {
  return dates?.find((d) => d.getTime() >= from.getTime()) ?? null;
}

export async function loadCreditFunnelEntries(
  db: CreditFunnelDb,
  since: Date,
  asOf: Date,
): Promise<CreditFunnelEntry[]> {
  const firsts = await db.creditCheck.groupBy({
    by: ['customerId'],
    where: { deletedAt: null, checkType: 'FULL', customer: { deletedAt: null } },
    _min: { createdAt: true },
    having: { createdAt: { _min: { gte: since, lte: asOf } } },
  });
  const cohort = firsts.filter((f) => f._min.createdAt);
  if (!cohort.length) return [];
  const ids = cohort.map((f) => f.customerId);

  const approvals = await inChunks(ids, (chunk) =>
    db.creditApproval.findMany({
      where: { customerId: { in: chunk }, deletedAt: null },
      select: { customerId: true, createdAt: true },
    }),
  );
  const contracts = await inChunks(ids, (chunk) =>
    db.contract.findMany({
      where: {
        customerId: { in: chunk },
        deletedAt: null,
        status: { notIn: [...FUNNEL_EXCLUDED_CONTRACT_STATUSES] },
      },
      select: { customerId: true, createdAt: true },
    }),
  );
  const customers = await inChunks(ids, (chunk) =>
    db.customer.findMany({
      where: { id: { in: chunk } },
      select: { id: true, acquisitionSource: true, referredById: true },
    }),
  );
  // ลำดับเดียวกับ CustomerChatRoomsService.forCustomers ⇒ ที่มาตรงกับคอลัมน์ "ที่มา" ของแถว
  const rooms = await inChunks(ids, (chunk) =>
    db.chatRoom.findMany({
      where: { customerId: { in: chunk }, deletedAt: null },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
      select: { customerId: true, channel: true },
    }),
  );

  const approvalDates = datesByCustomer(approvals);
  const contractDates = datesByCustomer(contracts);
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const newestChannel = new Map<string, string>();
  for (const room of rooms) {
    if (room.customerId && !newestChannel.has(room.customerId)) {
      newestChannel.set(room.customerId, room.channel);
    }
  }

  const entries: CreditFunnelEntry[] = [];
  for (const f of cohort) {
    const customer = customerById.get(f.customerId);
    if (!customer) continue;
    const checkedAt = f._min.createdAt as Date;
    const approvedAt = firstAtOrAfter(approvalDates.get(f.customerId), checkedAt);
    const contractedAt = approvedAt
      ? firstAtOrAfter(contractDates.get(f.customerId), approvedAt)
      : null;
    entries.push({
      customerId: f.customerId,
      source: deriveSource(
        customer.acquisitionSource ?? null,
        newestChannel.get(f.customerId) ?? null,
        customer.referredById ?? null,
      ),
      checkedAt,
      approvedAt,
      contractedAt,
    });
  }
  return entries;
}
