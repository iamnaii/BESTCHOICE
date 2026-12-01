import { Prisma } from '@prisma/client';
import type { OwnerHomeFinance } from '@installment/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { sqlBkkDate } from '../../utils/bangkok-sql.util';
import { bangkokDateString, bangkokStartOfDay } from '../../utils/date.util';
import { MONEY_IN_RECEIPT } from '../payments/services/payment-query.service';
import {
  INSTALLMENT_MONEY_RECEIPT_TYPES,
  INSTALLMENT_RECEIPT_SOURCE_TAGS,
} from '../receipts/receipt-types.constants';

type CashEntry = {
  id: string;
  payment: string | null;
  contract: string | null;
  cash: Prisma.Decimal;
};

export async function installmentCash(
  prisma: PrismaService,
  companyId: string,
  now: Date,
  branchId?: string,
): Promise<OwnerHomeFinance['receipts']> {
  const dayStart = bangkokStartOfDay(now);
  const [receipts, entries] = await prisma.$transaction(
    async (tx) => {
      // Start with the day's posted cash entries. Starting with today's receipts would
      // never find a payment whose sole receipt failed to issue after commit.
      const entries = await tx.$queryRaw<CashEntry[]>`
      SELECT je.id, je.metadata->>'paymentId' AS payment,
             COALESCE(je.metadata->>'contractId', p.contract_id) AS contract,
             SUM(l.debit - l.credit) AS cash
      FROM journal_entries je
      JOIN journal_lines l ON l.journal_entry_id = je.id AND l.deleted_at IS NULL
      LEFT JOIN payments p ON p.id = je.metadata->>'paymentId'
      LEFT JOIN contracts c ON c.id = COALESCE(je.metadata->>'contractId', p.contract_id)
      WHERE je.company_id = ${companyId} AND je.status = 'POSTED' AND je.deleted_at IS NULL
        AND je.entry_date BETWEEN ${dayStart.toISOString()}::timestamp AND ${now.toISOString()}::timestamp
        AND je.metadata->>'tag' IN (${Prisma.join([...INSTALLMENT_RECEIPT_SOURCE_TAGS])})
        AND COALESCE(je.metadata->>'reversed', 'false') <> 'true'
        AND l.account_code ~ '^11-(11|12)[0-9]{2}$'
        ${branchId ? Prisma.sql`AND c.branch_id = ${branchId}` : Prisma.empty}
      GROUP BY je.id, p.contract_id HAVING SUM(l.debit - l.credit) > 0
    `;

      // A posted FINANCE receipt still belongs to that book after a later product
      // exchange or repossession. Match its contract and installment before reading
      // it. Older receipts without a GL source use the portfolio ownership rule.
      const sources: Prisma.ReceiptWhereInput[] = entries.flatMap((e) =>
        e.contract && e.payment
          ? [
              {
                contractId: e.contract,
                paymentId: e.payment,
                OR: [
                  { sourceJournalEntryId: e.id },
                  { sourceJournalEntryId: null, amount: e.cash },
                ],
              },
            ]
          : [],
      );
      const rows = await tx.receipt.findMany({
        where: {
          paidDate: { gte: dayStart, lte: now },
          deletedAt: null,
          receiptType: { in: [...INSTALLMENT_MONEY_RECEIPT_TYPES] },
          contract: { deletedAt: null, branchId },
          AND: [
            MONEY_IN_RECEIPT,
            {
              OR: [
                { contract: { product: { deletedAt: null, ownedByCompanyId: companyId } } },
                ...sources,
              ],
            },
          ],
        },
        select: {
          id: true,
          contractId: true,
          paymentId: true,
          receiptNumber: true,
          amount: true,
          paidDate: true,
          isVoided: true,
          sourceJournalEntryId: true,
          amountBeforeVat: true,
          vatAmount: true,
          lateFeeAmount: true,
          roundingAmount: true,
          advanceAmount: true,
          contract: { select: { branch: { select: { name: true } } } },
        },
        orderBy: [{ paidDate: 'desc' }, { receiptNumber: 'desc' }],
      });
      return [rows, entries] as const;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );

  const linked = new Map<string, typeof receipts>();
  const legacy = new Map<string, number>();
  const key = (contract: string | null, payment: string | null, amount: Prisma.Decimal) =>
    JSON.stringify([contract, payment, amount.toFixed(2)]);

  for (const receipt of receipts) {
    if (receipt.sourceJournalEntryId) {
      const group = linked.get(receipt.sourceJournalEntryId) ?? [];
      group.push(receipt);
      linked.set(receipt.sourceJournalEntryId, group);
    } else if (!receipt.isVoided && receipt.paymentId) {
      const group = key(receipt.contractId, receipt.paymentId, receipt.amount);
      legacy.set(group, (legacy.get(group) ?? 0) + 1);
    }
  }

  let incomplete = false;
  const disputed = new Set<string>();
  for (const entry of entries) {
    const matches = linked.get(entry.id);
    if (matches) {
      if (
        matches.length !== 1 ||
        matches[0].contractId !== entry.contract ||
        matches[0].paymentId !== entry.payment ||
        !matches[0].amount.eq(entry.cash)
      ) {
        incomplete = true;
        for (const receipt of matches) disputed.add(receipt.id);
      }
    } else {
      // Consume one legacy receipt per posting, including repeated equal amounts.
      const group = key(entry.contract, entry.payment, entry.cash);
      const available = legacy.get(group) ?? 0;
      if (!available) incomplete = true;
      else legacy.set(group, available - 1);
    }
  }
  const effective = receipts.filter((r) => !r.isVoided && !disputed.has(r.id));
  return {
    status: incomplete ? 'review' : 'ready',
    amount: incomplete
      ? null
      : effective.reduce((sum, r) => sum.add(r.amount), new Prisma.Decimal(0)).toNumber(),
    rows: effective.map((r) => ({
      id: r.id,
      contractId: r.contractId,
      number: r.receiptNumber,
      paidAt: r.paidDate.toISOString(),
      branchName: r.contract.branch.name,
      amount: r.amount.toNumber(),
      beforeVat: r.amountBeforeVat?.toNumber() ?? null,
      vat: r.vatAmount?.toNumber() ?? null,
      lateFee: r.lateFeeAmount?.toNumber() ?? null,
      rounding: r.roundingAmount?.toNumber() ?? null,
      advance: r.advanceAmount?.toNumber() ?? null,
    })),
  };
}

type AgingRow = {
  branchId: string;
  branchName: string;
  bucket: number;
  count: bigint;
  amount: Prisma.Decimal;
  dueToday: Prisma.Decimal;
};
const agingLabels = ['ยังไม่เกินกำหนด', '1–30 วัน', '31–60 วัน', '61–90 วัน', 'เกิน 90 วัน'];

export async function installmentPortfolio(
  prisma: PrismaService,
  companyId: string,
  now: Date,
  branchId?: string,
): Promise<NonNullable<OwnerHomeFinance['portfolio']>> {
  // วันนี้ตามปฏิทินไทย ส่งเป็นพารามิเตอร์ · due_date เก็บ UTC จึงห่อด้วย sqlBkkDate
  const today = bangkokDateString(now);
  // Payment.amountPaid includes collected late fees. Only the scheduled portion
  // clears amountDue. A fully paid installment can include an approved rounding.
  const rows = await prisma.$queryRaw<AgingRow[]>`
    WITH scoped AS (
      SELECT p.id, c.branch_id, b.name, p.amount_due, p.amount_paid, p.status, p.paid_date,
             (${today}::date - ${sqlBkkDate('p.due_date')}) AS days
      FROM payments p
      JOIN contracts c ON c.id = p.contract_id AND c.deleted_at IS NULL
      JOIN products prod ON prod.id = c.product_id AND prod.deleted_at IS NULL
      JOIN branches b ON b.id = c.branch_id
      WHERE prod.owned_by_company_id = ${companyId} AND p.deleted_at IS NULL
        AND c.status IN ('ACTIVE','OVERDUE','DEFAULT','COMPLETED','EARLY_PAYOFF','EXCHANGED')
        AND c.created_at <= ${now.toISOString()}::timestamp AND p.created_at <= ${now.toISOString()}::timestamp
        ${branchId ? Prisma.sql`AND c.branch_id = ${branchId}` : Prisma.empty}
    ), allocations AS (
      SELECT p.id,
             SUM(CASE WHEN je.entry_date <= ${now.toISOString()}::timestamp THEN
               CASE l.account_code WHEN '42-1103' THEN l.credit - l.debit WHEN '52-1105' THEN l.credit - l.debit ELSE 0 END
               ELSE 0 END) AS paid_fees,
             SUM(CASE WHEN je.entry_date > ${now.toISOString()}::timestamp AND l.account_code IN ('11-2103','42-1103','52-1105')
                      THEN l.credit - l.debit ELSE 0 END) AS later_paid
      FROM scoped p
      JOIN journal_entries je ON je.metadata->>'paymentId' = p.id AND je.company_id = ${companyId}
        AND je.status = 'POSTED' AND je.deleted_at IS NULL
        AND je.metadata->>'tag' IN (${Prisma.join([...INSTALLMENT_RECEIPT_SOURCE_TAGS])})
        AND COALESCE(je.metadata->>'reversed','false') <> 'true'
      JOIN journal_lines l ON l.journal_entry_id = je.id AND l.deleted_at IS NULL
      GROUP BY p.id
    ), balances AS (
      SELECT p.*, CASE WHEN p.status = 'PAID' AND (p.paid_date IS NULL OR p.paid_date <= ${now.toISOString()}::timestamp) THEN 0
                       ELSE GREATEST(0, LEAST(p.amount_due,
                         p.amount_due - p.amount_paid + COALESCE(a.paid_fees,0) + COALESCE(a.later_paid,0))) END AS remaining
      FROM scoped p LEFT JOIN allocations a ON a.id = p.id
    )
    SELECT branch_id AS "branchId", name AS "branchName",
           CASE WHEN days <= 0 THEN 0 WHEN days <= 30 THEN 1 WHEN days <= 60 THEN 2 WHEN days <= 90 THEN 3 ELSE 4 END AS bucket,
           COUNT(*) FILTER (WHERE remaining > 0) AS count, SUM(remaining) AS amount,
           SUM(CASE WHEN days = 0 THEN amount_due ELSE 0 END) AS "dueToday"
    FROM balances GROUP BY branch_id, name, bucket
  `;
  const zero = () => new Prisma.Decimal(0);
  const aging = agingLabels.map((label) => ({ label, count: 0, amount: zero() }));
  const branches = new Map<
    string,
    { branchId: string; branchName: string; overdue: Prisma.Decimal }
  >();
  let overdue = zero(),
    dueToday = zero(),
    outstanding = zero();
  for (const row of rows) {
    const branch = branches.get(row.branchId) ?? {
      branchId: row.branchId,
      branchName: row.branchName,
      overdue: zero(),
    };
    if (row.bucket > 0) {
      overdue = overdue.plus(row.amount);
      branch.overdue = branch.overdue.plus(row.amount);
    }
    branches.set(row.branchId, branch);
    outstanding = outstanding.plus(row.amount);
    dueToday = dueToday.plus(row.dueToday);
    aging[row.bucket].amount = aging[row.bucket].amount.plus(row.amount);
    aging[row.bucket].count += Number(row.count);
  }
  return {
    overdue: overdue.toNumber(),
    dueToday: dueToday.toNumber(),
    outstanding: outstanding.toNumber(),
    aging: aging.map((a) => ({ ...a, amount: a.amount.toNumber() })),
    branches: [...branches.values()]
      .map((b) => ({ ...b, overdue: b.overdue.toNumber() }))
      .sort((a, b) => a.branchName.localeCompare(b.branchName, 'th')),
  };
}
