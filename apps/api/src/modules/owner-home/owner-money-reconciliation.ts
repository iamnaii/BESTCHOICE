import { Prisma } from '@prisma/client';
import { bangkokDateString } from '../../utils/date.util';

const codes = ['21-1101', '21-1102', '11-2107', 'S11-3001', 'S11-3002', 'S21-1104', 'S41-1201'];
const monthOf = (date: Date) => bangkokDateString(date).slice(0, 7);
const zero = () => new Prisma.Decimal(0);
type Line = { accountCode: string; debit: Prisma.Decimal; credit: Prisma.Decimal };
type Event = { month: string; key: string; entries: Entry[] };
type Entry = {
  id: string;
  companyId: string;
  entryDate: Date;
  entryNumber: string;
  referenceId: string | null;
  metadata: Prisma.JsonValue;
  lines: Line[];
};
type Period = { count: number; eliminated: Prisma.Decimal; issues: Set<string> };

function balance(entries: Entry[], code: string) {
  return entries
    .flatMap((e) => e.lines)
    .filter((l) => l.accountCode === code)
    .reduce((sum, l) => sum.plus(l.debit).minus(l.credit), zero());
}

function metadata(entry: Entry) {
  return entry.metadata && typeof entry.metadata === 'object' && !Array.isArray(entry.metadata)
    ? entry.metadata
    : {};
}

function settledLeg(entry: Entry) {
  const meta = metadata(entry);
  return meta.flow === 'interco-settlement-batch-reverse' || meta.tag === 'REVERSAL'
    ? 'reverse'
    : 'post';
}

// A month without payments can still contain a one-sided opening balance.
// Group the two legal books by source reference before comparing each pair.
// Return only the exceptions from PostgreSQL, including an unpaid documented
// origin whose principal/commission differs from the actual register.
async function outstandingDifferences(
  tx: Prisma.TransactionClient,
  start: Date,
  end: Date,
  shopId: string,
  financeId: string,
) {
  return tx.$queryRaw<{ month: string; reference: string }[]>`
    WITH periods AS (
      SELECT to_char(m, 'YYYY-MM') AS month,
        LEAST(m + interval '1 month' - interval '7 hours' - interval '1 millisecond',
              ${end.toISOString()}::timestamp) AS cutoff
      FROM generate_series(
        date_trunc('month', ${start.toISOString()}::timestamp + interval '7 hours'),
        date_trunc('month', ${end.toISOString()}::timestamp + interval '7 hours'), interval '1 month'
      ) m
    ), movements AS (
      SELECT je.entry_date,
        COALESCE(je.metadata->>'settlementBatchId', je.metadata->>'contractId', je.reference_id, je.id) AS ref,
        je.metadata->>'settlementBatchId' IS NOT NULL AS batch, l.account_code,
        l.debit - l.credit AS amount
      FROM journal_entries je JOIN journal_lines l ON l.journal_entry_id = je.id
      WHERE je.status = 'POSTED' AND je.deleted_at IS NULL AND l.deleted_at IS NULL
        AND je.entry_date <= ${end.toISOString()}::timestamp
        AND ((je.company_id = ${financeId} AND l.account_code IN ('21-1101','21-1102','11-2107'))
          OR (je.company_id = ${shopId} AND l.account_code IN ('S11-3001','S11-3002','S21-1104')))
    ), balances AS (
      SELECT p.month, p.cutoff, m.ref, m.batch,
        SUM(CASE WHEN account_code IN ('21-1101','S11-3001') THEN amount ELSE 0 END) AS principal_drift,
        SUM(CASE WHEN account_code IN ('21-1102','S11-3002') THEN amount ELSE 0 END) AS commission_drift,
        SUM(CASE WHEN account_code IN ('11-2107','S21-1104') THEN amount ELSE 0 END) AS offset_drift,
        SUM(CASE WHEN account_code = '21-1101' THEN -amount ELSE 0 END) AS owed_principal,
        SUM(CASE WHEN account_code = '21-1102' THEN -amount ELSE 0 END) AS owed_commission
      FROM periods p JOIN movements m ON m.entry_date <= p.cutoff
      GROUP BY p.month, p.cutoff, m.ref, m.batch
    )
    SELECT month, ref AS reference FROM balances b
    WHERE principal_drift <> 0 OR commission_drift <> 0 OR offset_drift <> 0
      OR (NOT b.batch AND (owed_principal > 0 OR owed_commission > 0)
        AND NOT EXISTS (
          SELECT 1 FROM inter_company_transactions t
          WHERE t.deleted_at IS NULL AND (t.contract_id = b.ref OR t.id = b.ref) AND t.created_at <= b.cutoff
            AND t.type = 'FINANCE_PURCHASE' AND t.from_company_id = ${financeId} AND t.to_company_id = ${shopId}
            AND t.principal = b.owed_principal AND t.commission = b.owed_commission
            AND t.principal + t.commission = t.total_amount
        )
        AND NOT EXISTS (
          SELECT 1 FROM inter_co_settlement_items i JOIN inter_co_settlement_batches s ON s.id = i.batch_id
          WHERE i.contract_id = b.ref AND i.deleted_at IS NULL AND s.deleted_at IS NULL
            AND s.status = 'POSTED' AND s.posted_at <= b.cutoff AND s.finance_journal_entry_id IS NOT NULL
            AND s.shop_journal_entry_id IS NOT NULL AND NOT i.legacy_no_shop
            AND i.financed_gl = b.owed_principal AND i.commission_gl = b.owed_commission
            AND i.shop_financed_gl = b.owed_principal AND i.shop_commission_gl = b.owed_commission
        )
      )
  `;
}

/** Verify source registers and matching GL legs in the same accounting period.
 * The current 1A template is a pass-through. Eliminating the reciprocal asset
 * and liability does not reverse booked customer revenue or recognize expense. */
export async function reconcilePeriods(
  prisma: Prisma.TransactionClient,
  start: Date,
  end: Date,
  shopId: string,
  financeId: string,
) {
  const periodFilter = { gte: start, lte: end };
  const entrySelect = {
    id: true,
    companyId: true,
    entryDate: true,
    entryNumber: true,
    referenceId: true,
    metadata: true,
    lines: { where: { deletedAt: null }, select: { accountCode: true, debit: true, credit: true } },
  } as const;
  const [entries, batches, outstanding] = await Promise.all([
    prisma.journalEntry.findMany({
      where: {
        companyId: { in: [shopId, financeId] },
        entryDate: periodFilter,
        status: 'POSTED',
        deletedAt: null,
        lines: { some: { deletedAt: null, accountCode: { in: codes } } },
      },
      select: entrySelect,
    }),
    prisma.interCoSettlementBatch.findMany({
      where: {
        deletedAt: null,
        status: { in: ['POSTED', 'REVERSED'] },
        OR: [{ postedAt: periodFilter }, { status: 'REVERSED', updatedAt: periodFilter }],
      },
      select: {
        id: true,
        batchNumber: true,
        postedAt: true,
        financeJournalEntryId: true,
        shopJournalEntryId: true,
        financeBankCode: true,
        shopBankCode: true,
        totalFinanced: true,
        totalCommission: true,
        totalAmount: true,
        netTransferAmount: true,
        totalDeduction: true,
        items: {
          where: { deletedAt: null },
          select: {
            contractId: true,
            financedGl: true,
            commissionGl: true,
            shopFinancedGl: true,
            shopCommissionGl: true,
            legacyNoShop: true,
          },
        },
      },
    }),
    outstandingDifferences(prisma, start, end, shopId, financeId),
  ]);

  const contracts = new Set(batches.flatMap((batch) => batch.items.map((item) => item.contractId)));
  const references = new Set<string>();
  for (const entry of entries) {
    const id = metadata(entry).contractId;
    if (typeof id === 'string') contracts.add(id);
    if (entry.referenceId) references.add(entry.referenceId);
  }
  const transactions = await prisma.interCompanyTransaction.findMany({
    where: {
      deletedAt: null,
      createdAt: { lte: end },
      AND: [
        {
          OR: [
            { fromCompanyId: financeId, toCompanyId: shopId },
            { fromCompanyId: shopId, toCompanyId: financeId },
          ],
        },
        {
          OR: [
            { createdAt: periodFilter },
            { id: { in: [...references] } },
            { contractId: { in: [...contracts, ...references] } },
          ],
        },
      ],
    },
    select: {
      id: true,
      contractId: true,
      createdAt: true,
      status: true,
      type: true,
      principal: true,
      commission: true,
      totalAmount: true,
      interestTotal: true,
      downPayment: true,
      fromCompanyId: true,
      toCompanyId: true,
    },
  });

  const periods = new Map<string, Period>();
  function forMonth(month: string) {
    let p = periods.get(month);
    if (!p) {
      p = { count: 0, eliminated: zero(), issues: new Set() };
      periods.set(month, p);
    }
    return p;
  }
  for (const row of outstanding) {
    forMonth(row.month).issues.add('ตรวจยอดคงค้างของเอกสาร ' + row.reference);
  }
  const byContract = new Map<string, typeof transactions>();
  const byTransaction = new Map(transactions.map((t) => [t.id, t]));
  for (const t of transactions) {
    if (!t.contractId) {
      if (t.createdAt >= start && t.status !== 'CANCELLED')
        forMonth(monthOf(t.createdAt)).issues.add('รายการระหว่างฝ่ายขาดสัญญาอ้างอิง');
      continue;
    }
    const group = byContract.get(t.contractId) ?? [];
    group.push(t);
    byContract.set(t.contractId, group);
  }
  const byBatch = new Map(batches.map((b) => [b.id, b]));
  const byBatchEntry = new Map<string, string>();
  for (const b of batches) {
    if (b.financeJournalEntryId) byBatchEntry.set(b.financeJournalEntryId, b.id);
    if (b.shopJournalEntryId) byBatchEntry.set(b.shopJournalEntryId, b.id);
  }
  const seenBatches = new Set<string>();
  const seenOrigins = new Set<string>();
  const groups = new Map<string, Event>();
  for (const entry of entries) {
    const meta = metadata(entry);
    const month = monthOf(entry.entryDate);
    const source = entry.referenceId ? byTransaction.get(entry.referenceId) : undefined;
    const contractId =
      typeof meta.contractId === 'string'
        ? meta.contractId
        : (source?.contractId ?? entry.referenceId);
    const batchId =
      typeof meta.settlementBatchId === 'string'
        ? meta.settlementBatchId
        : byBatchEntry.get(entry.id);
    const key = batchId ? 'batch/' + batchId : 'contract/' + (contractId ?? entry.id);
    const groupKey = [month, key, settledLeg(entry)].join('|');
    const group = groups.get(groupKey) ?? { month, key, entries: [] };
    group.entries.push(entry);
    groups.set(groupKey, group);
  }
  for (const group of groups.values()) {
    const period = forMonth(group.month);
    const shop = group.entries.filter((e) => e.companyId === shopId);
    const finance = group.entries.filter((e) => e.companyId === financeId);
    const principal = balance(shop, 'S11-3001');
    const commission = balance(shop, 'S11-3002');
    const offsets = balance(shop, 'S21-1104');
    const income = balance(shop, 'S41-1201').neg();
    let ok =
      shop.length > 0 &&
      finance.length > 0 &&
      principal.eq(balance(finance, '21-1101').neg()) &&
      commission.eq(balance(finance, '21-1102').neg()) &&
      offsets.eq(balance(finance, '11-2107').neg()) &&
      group.entries.every((e) =>
        e.lines.reduce((net, l) => net.plus(l.debit).minus(l.credit), zero()).isZero(),
      );
    const reference = group.key.slice(group.key.indexOf('/') + 1);
    const sample = group.entries[0].entryNumber;
    if (group.key.startsWith('batch/')) {
      const b = byBatch.get(reference);
      if (b) {
        const reverse = settledLeg(group.entries[0]) === 'reverse';
        const sign = reverse ? 1 : -1;
        if (!reverse) seenBatches.add(b.id);
        const transfer = b.netTransferAmount ?? b.totalAmount;
        ok =
          ok &&
          (reverse ||
            (shop.some((e) => e.id === b.shopJournalEntryId) &&
              finance.some((e) => e.id === b.financeJournalEntryId))) &&
          b.items.length > 0 &&
          b.items.every(
            (i) =>
              !i.legacyNoShop &&
              i.financedGl.eq(i.shopFinancedGl) &&
              i.commissionGl.eq(i.shopCommissionGl),
          ) &&
          b.items.reduce((sum, i) => sum.plus(i.financedGl), zero()).eq(b.totalFinanced) &&
          b.items.reduce((sum, i) => sum.plus(i.commissionGl), zero()).eq(b.totalCommission) &&
          b.items.every((i) => {
            const sources = byContract.get(i.contractId);
            return (
              sources?.length === 1 &&
              sources[0].type === 'FINANCE_PURCHASE' &&
              sources[0].fromCompanyId === financeId &&
              sources[0].toCompanyId === shopId &&
              sources[0].totalAmount.eq(sources[0].principal.plus(sources[0].commission)) &&
              i.financedGl.lte(sources[0].principal) &&
              i.commissionGl.lte(sources[0].commission)
            );
          }) &&
          group.entries.every((e) => e.lines.every((l) => !/^S?[45][0-9]-/.test(l.accountCode))) &&
          b.totalFinanced.plus(b.totalCommission).eq(b.totalAmount) &&
          b.totalAmount.minus(b.totalDeduction).eq(transfer) &&
          principal.eq(b.totalFinanced.times(sign)) &&
          commission.eq(b.totalCommission.times(sign)) &&
          offsets.eq(b.totalDeduction.times(-sign)) &&
          income.isZero() &&
          balance(shop, b.shopBankCode).eq(transfer.times(-sign)) &&
          balance(finance, b.financeBankCode).eq(transfer.times(sign));
      } else ok = false;
    } else {
      const docs = byContract.get(reference);
      const doc = docs?.length === 1 ? docs[0] : undefined;
      if (doc) {
        seenOrigins.add(doc.id);
        // Only recognize the posted activation pair. Other intercompany document
        // types must have their own verified accounting treatment before release.
        ok =
          ok &&
          doc.type === 'FINANCE_PURCHASE' &&
          doc.fromCompanyId === financeId &&
          doc.toCompanyId === shopId &&
          doc.principal.plus(doc.commission).eq(doc.totalAmount) &&
          principal.eq(doc.principal) &&
          commission.eq(doc.commission) &&
          income.eq(doc.commission) &&
          balance(finance, '11-2101').eq(doc.totalAmount.plus(doc.interestTotal)) &&
          balance(finance, '11-2106').eq(doc.interestTotal.neg()) &&
          balance(shop, 'S21-2001').eq(doc.downPayment) &&
          offsets.isZero() &&
          finance.every((e) => e.lines.every((l) => !/^[45][0-9]-/.test(l.accountCode)));
      } else ok = false;
    }
    if (!ok) period.issues.add('ตรวจเอกสารและบัญชีคู่ของ ' + sample);
    else {
      period.count += 1;
      period.eliminated = period.eliminated
        .plus(principal.abs())
        .plus(commission.abs())
        .plus(offsets.abs());
    }
  }
  for (const doc of transactions) {
    if (doc.createdAt >= start && doc.status !== 'CANCELLED' && !seenOrigins.has(doc.id))
      forMonth(monthOf(doc.createdAt)).issues.add('ไม่พบคู่บัญชีของรายการ ' + doc.id);
  }
  for (const b of batches) {
    if (b.postedAt && b.postedAt >= start && b.postedAt <= end && !seenBatches.has(b.id))
      forMonth(monthOf(b.postedAt)).issues.add('ไม่พบคู่บัญชีของรอบจ่าย ' + b.batchNumber);
  }
  return periods;
}
