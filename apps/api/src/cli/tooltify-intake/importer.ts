import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { readXlsxTable } from '../../modules/imported-sales/xlsx-reader';
import { hashImportValue } from '../tooltify-cutover/canonicalize';
import { readImportDatabaseIdentity } from '../tooltify-cutover/plan';
import {
  combineIntakeReports,
  digest,
  IntakeEvent,
  IntakeSource,
  IntakeReport,
  parseIntakeReport,
} from './source';
export type IntakeLink = {
  eventKey: string;
  productId: string;
  referenceStockInDate: string;
  receiptItemId: string;
  reason: string;
};
export type IntakeManifest = {
  version: 1;
  storeKey: string;
  branchId: string;
  cutoverAt: string;
  files: IntakeSource[];
  links: IntakeLink[];
  archivedCopies?: { productId: string; referenceStockInDate: string; deletedAt: string }[];
  archivedCopiesEvidence?: string;
};
export type IntakeInput = {
  manifest: IntakeManifest;
  manifestHash: string;
  events: IntakeEvent[];
  from: Date;
  to: Date;
};
export async function loadIntake(manifest: IntakeManifest): Promise<IntakeInput> {
  if (
    manifest.version !== 1 ||
    !manifest.branchId ||
    !manifest.storeKey ||
    !Number.isFinite(new Date(manifest.cutoverAt).getTime())
  )
    throw new Error('INVALID_MANIFEST');
  const reports: IntakeReport[] = [];
  for (const source of manifest.files) {
    if (
      createHash('sha256')
        .update(await readFile(source.path))
        .digest('hex') !== source.sha256
    )
      throw new Error('SOURCE_HASH_MISMATCH');
    const table = await readXlsxTable(source.path);
    reports.push(parseIntakeReport(table.rows, source));
  }
  const { events } = combineIntakeReports(reports, manifest.storeKey);
  if (
    events.some(
      (e) => new Date(e.receivedAt) > new Date(manifest.cutoverAt) || e.kind === 'UNKNOWN',
    )
  )
    throw new Error('UNRESOLVED_SOURCE');
  const ranges = [...manifest.files].sort((a, b) => a.from.localeCompare(b.from));
  let coveredTo = ranges[0].to;
  for (const range of ranges.slice(1)) {
    if (new Date(range.from).getTime() > new Date(coveredTo).getTime() + 86400000)
      throw new Error('COVERAGE_GAP');
    if (range.to > coveredTo) coveredTo = range.to;
  }
  const from = new Date(`${ranges[0].from}T00:00:00+07:00`);
  const to = new Date(
    Math.min(
      new Date(
        `${ranges
          .map((r) => r.to)
          .sort()
          .at(-1)}T23:59:59.999+07:00`,
      ).getTime(),
      new Date(manifest.cutoverAt).getTime(),
    ),
  );
  const manifestHash = digest({
    ...manifest,
    files: manifest.files.map(({ path, ...s }) => s),
    links: [...manifest.links].sort((a, b) => a.productId.localeCompare(b.productId)),
  });
  return { manifest, manifestHash, events, from, to };
}
export async function planIntake(db: Prisma.TransactionClient, input: IntakeInput) {
  const { manifest: m, events } = input;
  const identity = await readImportDatabaseIdentity(db);
  const branch = await db.branch.findFirst({
    where: {
      id: m.branchId,
      deletedAt: null,
      isActive: true,
      company: { companyCode: 'SHOP', deletedAt: null, isActive: true },
    },
    select: { id: true, companyId: true },
  });
  if (!branch) throw new Error('INVALID_SHOP_BRANCH');
  const batches = await db.importedStockReceiptBatch.findMany({
    where: {
      storeKey: m.storeKey,
      branchId: m.branchId,
      rangeFrom: { lte: input.to },
      rangeTo: { gte: input.from },
    },
    include: { events: { include: { links: true } } },
  });
  if (
    batches.some(
      (b) => b.manifestHash !== input.manifestHash || b.deletedAt || b.status !== 'VERIFIED',
    )
  )
    throw new Error('EXISTING_COVERAGE_CONFLICT');
  const archived = m.archivedCopies ?? [];
  if (archived.length && !m.archivedCopiesEvidence?.trim())
    throw new Error('ARCHIVE_EVIDENCE_REQUIRED');
  const ids = [...m.links.map((l) => l.productId), ...archived.map((p) => p.productId)];
  if (
    new Set(ids).size !== ids.length ||
    new Set(m.links.map((l) => l.eventKey)).size !== m.links.length
  )
    throw new Error('DUPLICATE_LINK');
  const products = await db.product.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      branchId: true,
      stockInDate: true,
      createdAt: true,
      imeiSerial: true,
      name: true,
      category: true,
      deletedAt: true,
    },
  });
  const receipts = await db.tooltifyImportItem.findMany({
    where: {
      id: { in: m.links.map((l) => l.receiptItemId) },
      targetType: 'PRODUCT',
      disposition: 'CREATE',
      reversedAt: null,
      deletedAt: null,
      batch: { status: 'VERIFIED', deletedAt: null, kind: 'STOCK' },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p])),
    byEvent = new Map(events.map((e) => [e.eventKey, e]));
  for (const l of m.links) {
    const p = byId.get(l.productId),
      e = byEvent.get(l.eventKey),
      r = receipts.find((r) => r.id === l.receiptItemId);
    if (
      !p ||
      p.branchId !== m.branchId ||
      !e ||
      e.kind === 'NON_STOCK' ||
      !l.reason.trim() ||
      !r ||
      r.targetId !== p.id ||
      !Array.isArray(r.sourceRefs) ||
      !r.sourceRefs.some(
        (ref) =>
          ref && typeof ref === 'object' && !Array.isArray(ref) && ref.storeKey === m.storeKey,
      ) ||
      (p.stockInDate ?? p.createdAt).toISOString() !==
        new Date(l.referenceStockInDate).toISOString()
    )
      throw new Error('INVALID_PRODUCT_LINK');
    if (p.imeiSerial ? p.imeiSerial !== e.barcode : p.name !== e.productName)
      throw new Error('LINK_IDENTITY_MISMATCH');
  }
  for (const a of archived) {
    const p = byId.get(a.productId);
    if (
      !p ||
      p.branchId !== m.branchId ||
      !p.deletedAt ||
      p.deletedAt.toISOString() !== a.deletedAt ||
      p.deletedAt > new Date(m.cutoverAt) ||
      (p.stockInDate ?? p.createdAt).toISOString() !== a.referenceStockInDate
    )
      throw new Error('ARCHIVED_COPY_CHANGED');
  }
  const existing = batches[0];
  if (existing) {
    const proof = existing.proof as { archivedCopies?: unknown; archivedCopyEvidence?: unknown };
    if (
      existing.rangeFrom.getTime() !== input.from.getTime() ||
      existing.rangeTo.getTime() !== input.to.getTime() ||
      existing.cutoverAt.getTime() !== new Date(m.cutoverAt).getTime() ||
      hashImportValue(existing.sourceFiles) !==
        hashImportValue(m.files.map(({ path, ...f }) => f)) ||
      hashImportValue(proof.archivedCopies ?? null) !== hashImportValue(archived) ||
      proof.archivedCopyEvidence !== (m.archivedCopiesEvidence ?? null)
    )
      throw new Error('EXISTING_PROOF_CONFLICT');
    if (
      existing.events.length !== events.length ||
      existing.events.some(
        (e) =>
          e.deletedAt ||
          byEvent.get(e.eventKey)?.payloadHash !== e.payloadHash ||
          byEvent.get(e.eventKey)?.occurrence !== e.occurrence ||
          hashImportValue(byEvent.get(e.eventKey)?.sourceRefs ?? null) !==
            hashImportValue(e.sourceRefs) ||
          digest({
            barcode: e.barcode,
            receivedAt: e.receivedAt.toISOString(),
            productName: e.productName,
            rawCategory: e.rawCategory,
            kind: e.kind,
            cost: e.cost.toFixed(2),
          }) !== e.payloadHash,
      )
    )
      throw new Error('EXISTING_EVENT_CONFLICT');
    const links = existing.events.flatMap((e) =>
      e.links.map((l) => ({ ...l, eventKey: e.eventKey })),
    );
    if (
      links.length !== m.links.length ||
      links.some(
        (l) =>
          l.deletedAt ||
          !m.links.some(
            (x) =>
              x.eventKey === l.eventKey &&
              x.productId === l.productId &&
              hashImportValue(l.evidence) ===
                hashImportValue({ receiptItemId: x.receiptItemId, reason: x.reason }) &&
              new Date(x.referenceStockInDate).getTime() === l.referenceStockInDate.getTime(),
          ),
      )
    )
      throw new Error('EXISTING_LINK_CONFLICT');
  }
  const protectedFingerprint = digest({
    branch,
    products: products.sort((a, b) => a.id.localeCompare(b.id)),
    receipts: receipts
      .map((r) => ({ id: r.id, targetId: r.targetId, payloadHash: r.payloadHash }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  });
  const counts = {
    rows: events.length,
    physical: events.filter((e) => e.kind !== 'NON_STOCK').length,
    nonStock: events.filter((e) => e.kind === 'NON_STOCK').length,
    links: m.links.length,
    archivedCopies: archived.length,
    cost: events.reduce((n, e) => n.plus(e.cost), new Prisma.Decimal(0)).toFixed(2),
  };
  return {
    databaseFingerprint: identity.fingerprint,
    manifestHash: input.manifestHash,
    planHash: digest([
      identity.fingerprint,
      input.manifestHash,
      protectedFingerprint,
      hashImportValue({ events, from: input.from, to: input.to }),
      !!existing,
    ]),
    counts,
    create: existing ? 0 : events.length,
    batchId: existing?.id,
  };
}
export async function applyIntake(
  db: PrismaClient,
  input: IntakeInput,
  expected: { planHash: string; databaseFingerprint: string },
  failAfterInsert = false,
) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tooltify-intake-history'))`;
      const productIds = [
        ...input.manifest.links.map((l) => l.productId),
        ...(input.manifest.archivedCopies ?? []).map((p) => p.productId),
      ];
      if (productIds.length)
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM products WHERE id IN (${Prisma.join(productIds)}) FOR SHARE`,
        );
      const plan = await planIntake(tx, input);
      if (
        plan.databaseFingerprint !== expected.databaseFingerprint ||
        plan.planHash !== expected.planHash
      )
        throw new Error('PLAN_OR_DATABASE_CHANGED');
      if (!plan.create) return plan;
      const batchId = randomUUID();
      await tx.importedStockReceiptBatch.create({
        data: {
          id: batchId,
          manifestHash: input.manifestHash,
          storeKey: input.manifest.storeKey,
          branchId: input.manifest.branchId,
          rangeFrom: input.from,
          rangeTo: input.to,
          cutoverAt: new Date(input.manifest.cutoverAt),
          sourceFiles: input.manifest.files.map(({ path, ...s }) => s) as Prisma.InputJsonValue,
          proof: {
            planHash: plan.planHash,
            ...plan.counts,
            archivedCopyEvidence: input.manifest.archivedCopiesEvidence ?? null,
            archivedCopies: input.manifest.archivedCopies ?? [],
          },
        },
      });
      const ids = new Map(input.events.map((e) => [e.eventKey, randomUUID()]));
      for (let i = 0; i < input.events.length; i += 400)
        await tx.importedStockReceipt.createMany({
          data: input.events.slice(i, i + 400).map((e) => ({
            ...e,
            id: ids.get(e.eventKey)!,
            batchId,
            receivedAt: new Date(e.receivedAt),
            sourceRefs: e.sourceRefs as Prisma.InputJsonValue,
          })),
        });
      if (failAfterInsert) throw new Error('REHEARSAL_FAILURE');
      await tx.importedStockReceiptLink.createMany({
        data: input.manifest.links.map((l) => ({
          receiptId: ids.get(l.eventKey)!,
          productId: l.productId,
          referenceStockInDate: new Date(l.referenceStockInDate),
          evidence: { receiptItemId: l.receiptItemId, reason: l.reason },
        })),
      });
      const verified = await planIntake(tx, input);
      if (verified.create !== 0) throw new Error('VERIFY_FAILED');
      return { ...plan, batchId };
    },
    { isolationLevel: 'Serializable', maxWait: 10000, timeout: 120000 },
  );
}
