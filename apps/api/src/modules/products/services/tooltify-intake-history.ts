import type { Prisma } from '@prisma/client';
import { currentDomainAccess } from '../../employee-access/access-execution-context';
import { assertImportedSource } from '../../employee-access/access-imported-source';

/** A native product row as a receipt-history reader sees it. */
export type IntakeProductStamp = {
  id: string;
  stockInDate: Date | null;
  createdAt: Date;
  deletedAt: Date | null;
};

/**
 * The stock graph's Tooltify receipt rule, shared with the owner overview so both report the
 * same received units: verified Tooltify receipts in [start, asOf] at live SHOP branches (branch
 * tuples when managed), and the native product rows they replace — opening-stock copies linked to
 * a receipt by their exact original stock date, and archived copies matching the batch proof.
 * Callers decide whether the reader may see history; this checks the managed source boundary.
 * Receipt evidence is a reporting ledger, never an inventory mutation.
 */
export async function readTooltifyIntakeHistory(
  db: Prisma.TransactionClient,
  {
    branchId,
    start,
    asOf,
    kind,
    products,
  }: {
    branchId?: string;
    start: Date;
    asOf: Date;
    kind?: 'DEVICE' | 'ACCESSORY';
    products: IntakeProductStamp[];
  },
) {
  const ctx = currentDomainAccess();
  const window = { gte: start, lte: asOf };
  const suppressed = new Set<string>();
  const productById = new Map(products.map((p) => [p.id, p]));
  if (ctx) await assertImportedSource();
  const tuples = ctx?.scope.tuples.filter((t) => t.userId === ctx.scope.userId) ?? [];
  const companyAccess = !ctx || tuples.some((t) => t.scope === 'COMPANY');
  const allowed = tuples.flatMap((t) => (t.scope === 'BRANCHES' ? [...t.branchIds] : []));
  const branches = await db.branch.findMany({
    where: {
      isActive: true,
      deletedAt: null,
      company: { companyCode: 'SHOP', isActive: true, deletedAt: null },
      ...(branchId ? { id: branchId } : {}),
      ...(!companyAccess ? { AND: { id: { in: allowed } } } : {}),
    },
    select: { id: true },
  });
  const batches = await db.importedStockReceiptBatch.findMany({
    where: {
      branchId: { in: branches.map((b) => b.id) },
      storeKey: { startsWith: 'TOOLTIFY_' },
      status: 'VERIFIED',
      deletedAt: null,
      rangeFrom: { lte: asOf },
      rangeTo: { gte: start },
    },
    select: { id: true, rangeFrom: true, rangeTo: true, proof: true },
  });
  for (const batch of batches) {
    const proof = batch.proof as {
      archivedCopies?: { productId: string; referenceStockInDate: string; deletedAt: string }[];
    };
    for (const a of proof.archivedCopies ?? []) {
      const p = productById.get(a.productId);
      if (
        p?.deletedAt?.toISOString() === a.deletedAt &&
        (p.stockInDate ?? p.createdAt).toISOString() === a.referenceStockInDate
      )
        suppressed.add(p.id);
    }
  }
  const batchIds = batches.map((b) => b.id);
  const coverage = batches.map((b) => ({
    from: b.rangeFrom.toISOString(),
    to: b.rangeTo.toISOString(),
  }));
  const imported = await db.importedStockReceipt.findMany({
    where: {
      batchId: { in: batchIds },
      deletedAt: null,
      receivedAt: window,
      kind: kind ?? { in: ['DEVICE', 'ACCESSORY'] },
    },
    select: {
      id: true,
      receivedAt: true,
      barcode: true,
      productName: true,
      rawCategory: true,
      kind: true,
      cost: true,
      batch: { select: { branchId: true } },
    },
  });
  // Read links independently of the current graph window/category: the source
  // date or category can differ from its opening-stock copy.
  const links = await db.importedStockReceiptLink.findMany({
    where: {
      deletedAt: null,
      productId: { in: products.map((p) => p.id) },
      receipt: {
        deletedAt: null,
        receivedAt: { lte: asOf },
        batch: {
          branchId: { in: branches.map((b) => b.id) },
          status: 'VERIFIED',
          deletedAt: null,
          storeKey: { startsWith: 'TOOLTIFY_' },
        },
      },
    },
    select: { productId: true, referenceStockInDate: true },
  });
  for (const l of links) {
    const p = productById.get(l.productId);
    if (p && (p.stockInDate ?? p.createdAt).getTime() === l.referenceStockInDate.getTime())
      suppressed.add(p.id);
  }
  return { coverage, imported, suppressed };
}
