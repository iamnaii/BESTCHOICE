import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, it, expect } from 'vitest';
import { applyIntake, planIntake, IntakeInput } from './importer';
import { digest, IntakeEvent } from './source';
import { StockIntakeAnalyticsService } from '../../modules/products/services/stock-intake-analytics.service';
import type { PrismaService } from '../../prisma/prisma.service';
const url = process.env.DATABASE_URL ?? '';
if (
  !/^postgresql:\/\/vitest@localhost:\d+\/bc_vitest_test\?host=\/tmp\/bc-vitest-db\.[^/]+\/socket&schema=public$/.test(
    url,
  )
)
  throw Error('Use isolated test DB');
const db = new PrismaClient();
let input: IntakeInput, productId: string;
beforeAll(async () => {
  const company = await db.companyInfo.upsert({
    where: { companyCode: 'SHOP' },
    update: {},
    create: {
      companyCode: 'SHOP',
      nameTh: 'Fixture',
      taxId: '0000000000000',
      address: 'Fixture',
      directorName: 'Fixture',
    },
  });
  const branch = await db.branch.create({ data: { name: randomUUID(), companyId: company.id } });
  const date = new Date('2026-11-01T00:00:00Z');
  const p = await db.product.create({
    data: {
      name: 'Phone',
      brand: 'Fixture',
      model: 'Fixture',
      category: 'PHONE_USED',
      imeiSerial: randomUUID(),
      branchId: branch.id,
      costPrice: 100,
      stockInDate: date,
    },
  });
  productId = p.id;
  const batch = await db.tooltifyImportBatch.create({
    data: {
      canonicalSetId: randomUUID(),
      kind: 'STOCK',
      manifestHash: 'x',
      planHash: 'x',
      reconciliationSnapshot: { cannotVerifySource: false },
      sourceCutoverAt: date,
      status: 'VERIFIED',
      codeRevision: 'fixture',
    },
  });
  const receipt = await db.tooltifyImportItem.create({
    data: {
      batchId: batch.id,
      sourceKey: 'x',
      sourceRefs: [{ storeKey: 'TOOLTIFY_FIXTURE' }],
      payloadHash: 'x',
      afterFingerprint: 'x',
      dependencyFingerprint: 'x',
      identityHash: 'x',
      disposition: 'CREATE',
      targetType: 'PRODUCT',
      targetId: p.id,
    },
  });
  const events: IntakeEvent[] = [0, 1, 2, 3].map((i) => {
    const payload = {
      barcode: i === 0 ? p.imeiSerial! : String(i),
      receivedAt: i === 1 ? '2026-10-31T17:00:00.000Z' : date.toISOString(),
      productName: i === 3 ? 'Discount' : 'Phone',
      rawCategory: 'Fixture',
      kind:
        i === 2 ? ('ACCESSORY' as const) : i === 3 ? ('NON_STOCK' as const) : ('DEVICE' as const),
      cost: '100.00',
    };
    return {
      ...payload,
      occurrence: 1,
      payloadHash: digest(payload),
      eventKey: digest([branch.id, i]),
      sourceRefs: [{ sha256: 'a'.repeat(64), row: i + 10 }],
    };
  });
  const manifest = {
    version: 1 as const,
    storeKey: 'TOOLTIFY_FIXTURE',
    branchId: branch.id,
    cutoverAt: '2026-11-29T12:00:00Z',
    files: [],
    links: [
      {
        eventKey: events[0].eventKey,
        productId: p.id,
        referenceStockInDate: date.toISOString(),
        receiptItemId: receipt.id,
        reason: 'Exact source identity',
      },
    ],
  };
  input = {
    manifest,
    manifestHash: digest(manifest),
    events,
    from: new Date('2026-10-01T00:00:00+07:00'),
    to: new Date(manifest.cutoverAt),
  };
});
afterAll(() => db.$disconnect());
it('rolls back all history on failure, imports once, and rejects changed plans without touching stock', async () => {
  const before = await db.product.findUniqueOrThrow({ where: { id: productId } });
  const plan = await planIntake(db, input);
  await expect(applyIntake(db, input, { ...plan, planHash: 'wrong' })).rejects.toThrow(
    'PLAN_OR_DATABASE_CHANGED',
  );
  await expect(applyIntake(db, input, plan, true)).rejects.toThrow('REHEARSAL_FAILURE');
  expect(await db.importedStockReceipt.count()).toBe(0);
  const applied = await applyIntake(db, input, plan);
  expect(applied.create).toBe(4);
  const replay = await planIntake(db, input);
  expect(replay.create).toBe(0);
  expect((await applyIntake(db, input, replay)).create).toBe(0);
  expect(await db.product.findUniqueOrThrow({ where: { id: productId } })).toEqual(before);
  await expect(planIntake(db, { ...input, manifestHash: 'different' })).rejects.toThrow(
    'EXISTING_COVERAGE_CONFLICT',
  );
});
it('counts imported history once with category scope and hides it without history permission', async () => {
  const service = new StockIntakeAnalyticsService(db as unknown as PrismaService),
    date = new Date(input.manifest.cutoverAt),
    branch = input.manifest.branchId;
  const owner = await service.read(branch, 'all', date, { role: 'OWNER' });
  expect(owner.monthly.at(-1)?.count).toBe(3);
  expect(owner.suppressedOpeningCopies).toBe(1);
  expect(
    (await service.read(branch, 'devices', date, { role: 'OWNER' })).monthly.at(-1)?.count,
  ).toBe(2);
  expect(
    (await service.read(branch, 'accessories', date, { role: 'OWNER' })).monthly.at(-1)?.count,
  ).toBe(1);
  expect((await service.read(branch, 'all', date, { role: 'SALES' })).monthly.at(-1)?.count).toBe(
    1,
  );
  expect((await service.read(branch, 'all', date)).importedIncluded).toBe(false);
  expect(
    (await service.read(randomUUID(), 'all', date, { role: 'OWNER' })).monthly.at(-1)?.count,
  ).toBe(0);
});
it('retains a later native receipt of a previously linked unit', async () => {
  await db.product.update({
    where: { id: productId },
    data: { stockInDate: new Date('2026-11-10T00:00:00Z') },
  });
  const r = await new StockIntakeAnalyticsService(db as unknown as PrismaService).read(
    input.manifest.branchId,
    'devices',
    new Date(input.manifest.cutoverAt),
    { role: 'OWNER' },
  );
  expect(r.monthly.at(-1)?.count).toBe(3);
  expect(r.suppressedOpeningCopies).toBe(0);
  await expect(planIntake(db, input)).rejects.toThrow('INVALID_PRODUCT_LINK');
});
it('detects mutated stored suppression evidence on replay', async () => {
  await db.product.update({
    where: { id: productId },
    data: { stockInDate: new Date(input.manifest.links[0].referenceStockInDate) },
  });
  const batch = await db.importedStockReceiptBatch.findUniqueOrThrow({
    where: { manifestHash: input.manifestHash },
  });
  await db.importedStockReceiptBatch.update({ where: { id: batch.id }, data: { proof: {} } });
  await expect(planIntake(db, input)).rejects.toThrow('EXISTING_PROOF_CONFLICT');
  await db.importedStockReceiptBatch.update({
    where: { id: batch.id },
    data: { proof: batch.proof as any },
  });
});
it('binds reviewed plan hashes to normalized events as well as source files', async () => {
  const other = {
    ...input,
    manifest: { ...input.manifest, storeKey: 'TOOLTIFY_OTHER', links: [] },
    manifestHash: 'other',
  };
  const plan = await planIntake(db, other);
  const changed = {
    ...other,
    events: other.events.map((e, i) => (i ? e : { ...e, kind: 'NON_STOCK' as const })),
  };
  expect((await planIntake(db, changed)).planHash).not.toBe(plan.planHash);
});
it('suppresses only exact archived snapshots and preserves restoration or a new receipt', async () => {
  const archived = await db.product.create({
    data: {
      name: 'Archived',
      brand: 'Fixture',
      model: 'Fixture',
      category: 'PHONE_USED',
      branchId: input.manifest.branchId,
      costPrice: 1,
      stockInDate: new Date('2026-11-02T00:00:00Z'),
      deletedAt: new Date('2026-11-03T00:00:00Z'),
    },
  });
  const batch = await db.importedStockReceiptBatch.findUniqueOrThrow({
    where: { manifestHash: input.manifestHash },
  });
  const svc = new StockIntakeAnalyticsService(db as unknown as PrismaService);
  const read = () =>
    svc.read(input.manifest.branchId, 'devices', new Date(input.manifest.cutoverAt), {
      role: 'OWNER',
    });
  expect((await read()).monthly.at(-1)?.count).toBe(3);
  await db.importedStockReceiptBatch.update({
    where: { id: batch.id },
    data: {
      proof: {
        ...(batch.proof as object),
        archivedCopies: [
          {
            productId: archived.id,
            referenceStockInDate: archived.stockInDate!.toISOString(),
            deletedAt: archived.deletedAt!.toISOString(),
          },
        ],
      },
    },
  });
  expect((await read()).monthly.at(-1)?.count).toBe(2);
  await db.product.update({ where: { id: archived.id }, data: { deletedAt: null } });
  expect((await read()).monthly.at(-1)?.count).toBe(3);
  await db.product.update({
    where: { id: archived.id },
    data: { deletedAt: archived.deletedAt, stockInDate: new Date('2026-11-04T00:00:00Z') },
  });
  expect((await read()).monthly.at(-1)?.count).toBe(3);
  await db.importedStockReceiptBatch.update({
    where: { id: batch.id },
    data: { proof: batch.proof as any },
  });
});
it('enforces managed history permission, SHOP company, and product branch grants', async () => {
  const { AccessResourceService } =
    await import('../../modules/employee-access/access-resource.service');
  const { AccessSnapshotService } =
    await import('../../modules/employee-access/access-snapshot.service');
  const prisma = db as unknown as PrismaService,
    resources = new AccessResourceService(prisma, new AccessSnapshotService(prisma));
  const svc = new StockIntakeAnalyticsService(prisma);
  const user = await db.user.create({
    data: {
      name: 'Fixture',
      email: randomUUID() + '@test.invalid',
      password: 'unused',
      role: 'ACCOUNTANT',
      accessManaged: true,
    },
  });
  const productPosition = await db.accessPosition.create({
    data: { code: randomUUID(), name: 'Stock', permissions: ['products.read'] },
  });
  const historyPosition = await db.accessPosition.create({
    data: { code: randomUUID(), name: 'History', permissions: ['imported-sales.read'] },
  });
  const other = await db.branch.create({
    data: {
      name: randomUUID(),
      companyId: (await db.branch.findUniqueOrThrow({ where: { id: input.manifest.branchId } }))
        .companyId,
    },
  });
  await db.employeeAccessAssignment.create({
    data: {
      userId: user.id,
      positionId: productPosition.id,
      companyCode: 'SHOP',
      scope: 'BRANCHES',
      branches: { create: { branchId: other.id } },
    },
  });
  const read = () =>
    resources.execute(
      user.id,
      'products.read',
      'SHOP',
      undefined,
      () => svc.read(undefined, 'devices', new Date(input.manifest.cutoverAt)),
      false,
      { isolationLevel: 'Serializable' },
    );
  expect((await read()).result.importedIncluded).toBe(false);
  await db.employeeAccessAssignment.create({
    data: {
      userId: user.id,
      positionId: historyPosition.id,
      companyCode: 'SHOP',
      scope: 'COMPANY',
    },
  });
  const scoped = (await read()).result;
  expect(scoped.importedIncluded).toBe(true);
  expect(scoped.importedCount).toBe(0);
  await db.companyInfo.upsert({
    where: { companyCode: 'FINANCE' },
    update: {},
    create: {
      companyCode: 'FINANCE',
      nameTh: 'Fixture',
      taxId: '0000000000001',
      address: 'Fixture',
      directorName: 'Fixture',
    },
  });
  await db.employeeAccessAssignment.create({
    data: {
      userId: user.id,
      positionId: productPosition.id,
      companyCode: 'FINANCE',
      scope: 'COMPANY',
    },
  });
  const finance = await resources.execute(
    user.id,
    'products.read',
    'FINANCE',
    undefined,
    () => svc.read(undefined, 'all', new Date(input.manifest.cutoverAt)),
    false,
    { isolationLevel: 'Serializable' },
  );
  expect(finance.result.importedIncluded).toBe(false);
  expect(finance.result.importedCount).toBe(0);
});
