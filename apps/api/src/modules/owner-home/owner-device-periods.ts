import type { OwnerDeviceCounts, OwnerPeriod } from '@installment/shared';
import { Prisma } from '@prisma/client';
import {
  bangkokCalendarParts,
  bangkokDateString,
  bangkokMidnight,
  bangkokStartOfDay,
} from '../../utils/date.util';

export function ownerPeriods(now: Date) {
  const { year, month } = bangkokCalendarParts(now);
  const start = bangkokMidnight(year, month, 1);
  const prior = bangkokMidnight(year, month - 1, 1);
  const priorEnd = new Date(+start - 1);
  return {
    today: { start: bangkokStartOfDay(now), end: now },
    monthToDate: { start, end: now },
    previousToDate: { start: prior, end: new Date(Math.min(+priorEnd, +prior + (+now - +start))) },
    previousMonth: { start: prior, end: priorEnd },
  };
}
export type DevicePeriods = ReturnType<typeof ownerPeriods>;

/** Calendar months ending with the month of `now`; the last month ends at `now`. */
export function ownerProfitMonths(now: Date, monthCount: number) {
  const { year, month } = bangkokCalendarParts(now);
  return Array.from({ length: monthCount }, (_, index) => {
    const start = bangkokMidnight(year, month - monthCount + 1 + index, 1);
    const end =
      index === monthCount - 1
        ? now
        : new Date(bangkokMidnight(year, month - monthCount + 2 + index, 1).getTime() - 1);
    return { month: bangkokDateString(start).slice(0, 7), start, end };
  });
}

/** The owner overview's profit change: current minus prior, percent only over a positive prior. */
export function profitChange(current: number | null, prior: number | null) {
  const delta = current == null || prior == null ? null : new Prisma.Decimal(current).minus(prior);
  return {
    changeAmount: delta?.toNumber() ?? null,
    changePercent:
      delta && prior != null && prior > 0
        ? delta.times(100).div(prior).toDecimalPlaces(2).toNumber()
        : null,
  };
}

export function periodEntries(periods: DevicePeriods) {
  return Object.entries(periods) as [OwnerPeriod, { start: Date; end: Date }][];
}

export function periodWindowsSql(periods: DevicePeriods) {
  return Prisma.join(
    periodEntries(periods).map(
      ([key, { start, end }]) =>
        Prisma.sql`(${key}::text, ${start.toISOString()}::timestamp, ${end.toISOString()}::timestamp)`,
    ),
  );
}

// Events supply one timestamp and a unit count. A NULL count means unresolved origin.
export async function countDeviceEvents(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  periods: DevicePeriods,
  events: Prisma.Sql,
): Promise<OwnerDeviceCounts> {
  const rows = await db.$queryRaw<{ key: OwnerPeriod; total: bigint | null }[]>(Prisma.sql`
    WITH events AS (${events}), windows(key, lo, hi) AS (VALUES ${periodWindowsSql(periods)})
    SELECT w.key, CASE WHEN COUNT(e.at) = COUNT(e.units) THEN COALESCE(SUM(e.units), 0)::bigint END AS total
    FROM windows w LEFT JOIN events e ON e.at BETWEEN w.lo AND w.hi GROUP BY w.key
  `);
  const counts: OwnerDeviceCounts = {
    today: null,
    monthToDate: null,
    previousToDate: null,
    previousMonth: null,
  };
  for (const row of rows) counts[row.key] = row.total == null ? null : Number(row.total);
  return counts;
}
