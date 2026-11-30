import { hashImportValue, receiptDigest } from '../../src/cli/tooltify-cutover/canonicalize';
import { saleIdentity } from '../../src/cli/tooltify-cutover/plan-targets';
import { PrismaService } from '../../src/prisma/prisma.service';
import { isDisposablePreviewDatabase } from './preview-database';

/** Disposable preview only. Stable unit IDs preserve edits across preview restarts. */
export async function seedPreviewStock(db: PrismaService, userId: string) {
  if (!isDisposablePreviewDatabase()) {
    throw new Error('Stock fixtures require the disposable PostgreSQL harness');
  }
  const branch = await db.branch.findFirstOrThrow({
    where: { name: 'LOCAL PREVIEW BRANCH', deletedAt: null },
  });
  await seedPreviewStockHistory(db, branch.id);
  const secondBranch =
    (await db.branch.findFirst({ where: { name: '[ทดสอบระบบ] สาขาอุปกรณ์', deletedAt: null } })) ??
    (await db.branch.create({
      data: { name: '[ทดสอบระบบ] สาขาอุปกรณ์', companyId: branch.companyId },
    }));
  for (let index = 0; index < 6; index++) {
    const id = `51000000-0000-4000-8000-00000000000${index}`;
    await db.product.upsert({
      where: { id },
      update: {},
      create: {
        id,
        name: '[ทดสอบระบบ] เคสใส iPhone 16',
        brand: 'TEST',
        model: 'iPhone 16',
        category: 'ACCESSORY',
        accessoryType: 'เคส',
        accessoryBrand: 'TEST',
        color: index === 5 ? 'ชมพู' : 'ใส',
        branchId: index >= 3 && index < 5 ? secondBranch.id : branch.id,
        costPrice: index === 1 ? '120' : '100',
        cashPrice: index === 1 ? '290' : '250',
        status: index === 2 ? 'RESERVED' : index === 4 ? 'SOLD_CASH' : 'IN_STOCK',
        legacyProductCode: `TEST-LOCAL-ACCESSORY-${index + 1}`,
      },
    });
  }
  for (const [index, status] of ['QC_PENDING', 'IN_STOCK'].entries()) {
    const id = `55000000-0000-4000-8000-00000000000${index}`;
    await db.product.upsert({
      where: { id },
      update: {},
      create: {
        id,
        branchId: branch.id,
        name: '[ทดสอบระบบ] เครื่องตรวจสอบภาพรวม',
        brand: 'TEST',
        model: 'Overview',
        category: 'PHONE_USED',
        status: status as 'QC_PENDING' | 'IN_STOCK',
        costPrice: 10000,
        stockInDate: new Date(Date.now() - 92 * 86400000),
      },
    });
  }
  const devices = [
    { category: 'PHONE_NEW' as const, model: 'iPhone 16 (ทดสอบ)', age: 12 },
    { category: 'PHONE_USED' as const, model: 'iPhone 13 (ทดสอบ)', age: 48 },
    { category: 'TABLET' as const, model: 'iPad 10 Wi-Fi (ทดสอบ)', age: 90 },
  ];
  for (const [index, device] of devices.entries()) {
    const id = `52000000-0000-4000-8000-00000000000${index}`;
    const stockInDate = new Date();
    stockInDate.setDate(stockInDate.getDate() - device.age);
    await db.product.upsert({
      where: { id },
      update: {},
      create: {
        id,
        name: `[ทดสอบระบบ] ${device.model}`,
        model: device.model,
        brand: 'TEST',
        category: device.category,
        branchId: branch.id,
        status: 'IN_STOCK',
        stockInDate,
        color: 'Blue',
        storage: '128GB',
        imeiSerial: `TEST-STOCK-DATE-${index}`,
        costPrice: '10000',
        cashPrice: '15000',
        installmentPrice: '18000',
        ...(device.category === 'PHONE_USED'
          ? { batteryHealth: 89, hasBox: true, warrantyExpired: true }
          : {}),
      },
    });
  }
  const warehouse = await db.branch.findFirst({ where: { isMainWarehouse: true, isActive: true, deletedAt: null } })
    ?? await db.branch.update({ where: { id: branch.id }, data: { isMainWarehouse: true } });
  await seedPreviewReorderPoints(db, warehouse.id, secondBranch.id, userId);
}

async function seedPreviewReorderPoints(
  db: PrismaService,
  firstBranchId: string,
  secondBranchId: string,
  userId: string,
) {
  const device = { brand: 'Apple', model: 'iPhone 16', category: 'PHONE_NEW' as const, storage: '128GB' };
  const accessory = { brand: 'TEST', model: 'iPhone 16', category: 'ACCESSORY' as const };
  const points = [
    { ...device, branchId: firstBranchId, minQuantity: 3, reorderQuantity: 5 },
    { ...device, branchId: secondBranchId, minQuantity: 2, reorderQuantity: 4 },
    { ...accessory, branchId: secondBranchId, minQuantity: 3, reorderQuantity: 6 },
  ];

  const supplierId = '56000000-0000-4000-8000-000000000010';
  await db.$transaction(async (tx) => {
    const supplierName = '[ทดสอบระบบ] ผู้จัดจำหน่ายคลัง';
    const contact = await tx.contact.upsert({
      where: { contactCode: 'TEST-STOCK-SUPPLIER' }, update: {},
      create: { contactCode: 'TEST-STOCK-SUPPLIER', name: supplierName, roles: ['SUPPLIER'] },
    });
    await tx.supplier.upsert({
      where: { id: supplierId }, update: {},
      create: { id: supplierId, contactId: contact.id, name: supplierName, phone: '0000000000' },
    });
    const deviceId = '56000000-0000-4000-8000-000000000020';
    await tx.product.upsert({
      where: { id: deviceId }, update: {},
      create: { id: deviceId, name: '[ทดสอบระบบ] เครื่องพร้อมจัดซื้อ iPhone 16', ...device,
        status: 'IN_STOCK', branchId: firstBranchId, costPrice: 10000, color: 'Black' },
    });
    const transitDeviceId = '56000000-0000-4000-8000-000000000022';
    await tx.product.upsert({
      where: { id: transitDeviceId }, update: {},
      create: { id: transitDeviceId, name: '[ทดสอบระบบ] เครื่องระหว่างโอน', brand: 'Apple', model: 'iPhone 13',
        category: 'PHONE_USED', storage: '128GB', status: 'IN_STOCK', branchId: firstBranchId, costPrice: 8000 },
    });
    const transferId = '56000000-0000-4000-8000-000000000021';
    await tx.stockTransfer.upsert({
      where: { id: transferId }, update: {},
      create: { id: transferId, productId: transitDeviceId, fromBranchId: firstBranchId, toBranchId: secondBranchId,
        status: 'IN_TRANSIT', batchNumber: 'TEST-STOCK-TRANSFER', transferredBy: userId,
        dispatchedById: userId, dispatchedAt: new Date() },
    });
    for (const [index, point] of points.entries()) {
      const id = `56000000-0000-4000-8000-00000000000${index}`;
      await tx.reorderPoint.upsert({ where: { id }, update: {}, create: { id, ...point } });
    }
    // Both origin branches order the same catalog SKU. Physical PO receipt is at the main warehouse.
    for (const [branchId, poNumber, quantity, receivedQty, status] of [
      [firstBranchId, 'TEST-STOCK-PO-A', 4, 1, 'PARTIALLY_RECEIVED'],
      [secondBranchId, 'TEST-STOCK-PO-B', 2, 1, 'PARTIALLY_RECEIVED'],
      [null, 'TEST-STOCK-PO-C', 2, 0, 'APPROVED'],
    ] as const) {
      await tx.purchaseOrder.upsert({
        where: { poNumber },
        update: {},
        create: {
          poNumber, supplierId, createdById: userId, orderDate: new Date(),
          expectedDate: new Date(Date.now() + 6 * 86_400_000), status,
          totalAmount: quantity * 10000, netAmount: quantity * 10000,
          accessCompanyCode: 'SHOP', accessBranchId: branchId,
          items: { create: { ...device, quantity, receivedQty, unitPrice: 10000 } },
        },
      });
    }
  });
}

/** Synthetic, proven Tooltify events for exercising the real analytics reader. */
async function seedPreviewStockHistory(db: PrismaService, branchId: string) {
  const batchId = '53000000-0000-4000-8000-000000000001';
  if (await db.tooltifyImportBatch.findUnique({ where: { id: batchId } })) return;
  const soldAt = new Date();
  const fileSha256 = hashImportValue('preview-stock-history');
  const rows = Array.from({ length: 3 }, (_, i) => ({
    id: `54000000-0000-4000-8000-00000000000${i}`,
    source: 'TOOLTIFY',
    barcode: i < 2 ? 'TEST-REPEAT-IMEI' : 'TEST-GIFT',
    orderNumber: 'TEST-HISTORY',
    productName: i < 2 ? '[ทดสอบระบบ] iPhone ประวัติขาย' : '[ทดสอบระบบ] เคสของแถม',
    category: i < 2 ? 'iPhone มือ 2' : 'Accessories',
    buyerLabel: 'ข้อมูลจำลอง',
    paymentType: 'CASH',
    priceGroup: 'Retail',
    saleChannel: 'CASH',
    salespersonName: 'ข้อมูลจำลอง',
    soldAt,
    sourceOccurrence: i === 1 ? 2 : 1,
    salePrice: i < 2 ? 10000 : 0,
    listPrice: i < 2 ? 10000 : 0,
    costTotal: 0,
    profit: i < 2 ? 10000 : 0,
    importBatch: batchId,
  }));
  const items = rows.map((row, i) => ({
    batchId,
    sourceKey: hashImportValue(row.id),
    disposition: 'CREATE' as const,
    targetType: 'IMPORTED_SALE' as const,
    targetId: row.id,
    identityHash: saleIdentity(row, row.sourceOccurrence),
    payloadHash: hashImportValue(row),
    afterFingerprint: hashImportValue(row),
    dependencyFingerprint: hashImportValue(null),
    sourceRefs: [{ fileSha256, sheet: 'Synthetic preview', row: i + 1, storeKey: 'preview' }],
  }));
  await db.$transaction(async (tx) => {
    await tx.tooltifyImportBatch.create({
      data: {
        id: batchId,
        canonicalSetId: batchId,
        kind: 'SALES',
        manifestHash: fileSha256,
        planHash: hashImportValue(items),
        reconciliationSnapshot: {
          files: [{ fileSha256, branchId }],
          expectedReceiptsHash: receiptDigest(items),
        },
        sourceCutoverAt: soldAt,
        status: 'APPLIED',
        codeRevision: 'synthetic-preview',
      },
    });
    await tx.importedSale.createMany({ data: rows });
    await tx.tooltifyImportItem.createMany({ data: items });
  });
}
