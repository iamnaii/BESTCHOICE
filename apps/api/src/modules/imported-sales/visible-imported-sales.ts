import type { Prisma } from '@prisma/client';
import { readSaleOrigins } from '../../cli/tooltify-cutover/plan-targets';
import { currentDomainAccess } from '../employee-access/access-execution-context';

type OriginRow = {
  id: string;
  importBatch: string | null;
  sourceOccurrence?: number;
  barcode: string;
  orderNumber: string;
  soldAt: Date;
};

/**
 * The stock graph's rule for which Tooltify sale lines a reader may count: only lines with a
 * verified cutover origin at a live SHOP branch, inside the branch filter and (managed) branch
 * tuples. Lines without an origin are never assigned to a branch; they are only counted as
 * unattributed for a company-wide reader. Shared by the stock graph and the owner overview so
 * both report the same Tooltify device sales.
 */
export async function visibleImportedSales<T extends OriginRow>(
  db: Prisma.TransactionClient,
  rows: T[],
  branchId?: string,
) {
  const ctx = currentDomainAccess();
  const origins = await readSaleOrigins(db, rows);
  const branchTuples = ctx?.scope.tuples.filter((t) => t.userId === ctx.scope.userId) ?? [];
  const companyAccess = !ctx || branchTuples.some((t) => t.scope === 'COMPANY');
  const permittedBranches = new Set(
    branchTuples.flatMap((t) => (t.scope === 'BRANCHES' ? [...t.branchIds] : [])),
  );
  const liveBranches = await db.branch.findMany({
    where: {
      isActive: true,
      deletedAt: null,
      company: { companyCode: 'SHOP', isActive: true, deletedAt: null },
    },
    select: { id: true },
  });
  const validBranches = new Set(liveBranches.map((b) => b.id));
  const visible: T[] = [];
  let unattributedCount = 0;
  for (const row of rows) {
    const origin = origins.get(row.id);
    if (!origin) {
      if (companyAccess && !branchId) unattributedCount++;
      continue;
    }
    if (
      !validBranches.has(origin.branchId) ||
      (branchId && origin.branchId !== branchId) ||
      (!companyAccess && !permittedBranches.has(origin.branchId))
    )
      continue;
    visible.push(row);
  }
  return { origins, visible, unattributedCount };
}
