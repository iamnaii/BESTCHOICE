import type { ProductCategory } from '@prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { bangkokDateString } from '../../src/utils/date.util';
import { isDisposablePreviewDatabase } from './preview-database';

export async function seedOwnerIntake(db: PrismaService, actorId: string) {
  if (!isDisposablePreviewDatabase())
    throw new Error('Owner intake fixture requires disposable PostgreSQL');
  const now = new Date();
  const number = 'TEST-OWNER-' + bangkokDateString(now);
  const devices: { brand: string; model: string; category: ProductCategory; cost: number }[] = [
    { brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW', cost: 15000 },
    { brand: 'Apple', model: 'iPad (Wi-Fi)', category: 'TABLET', cost: 9000 },
  ];
  await db.$transaction(async (tx) => {
    if (await tx.goodsReceiving.findUnique({ where: { grNumber: number } })) return;
    const branch = await tx.branch.findFirstOrThrow({
      where: { company: { companyCode: 'SHOP' }, isActive: true, deletedAt: null },
      orderBy: { name: 'asc' },
    });
    const supplier = await tx.supplier.create({
      data: { name: '[ทดสอบระบบ] ผู้จัดจำหน่ายเครื่อง', phone: '0000000000' },
    });
    const total = devices.reduce((sum, device) => sum + device.cost, 0);
    const po = await tx.purchaseOrder.create({
      data: {
        poNumber: number,
        orderDate: now,
        accessCompanyCode: 'SHOP',
        accessBranchId: branch.id,
        status: 'FULLY_RECEIVED',
        supplierId: supplier.id,
        totalAmount: total,
        netAmount: total,
        createdById: actorId,
      },
    });
    const receipt = await tx.goodsReceiving.create({
      data: { grNumber: number, receivedById: actorId, receivedBranchId: branch.id, poId: po.id },
    });
    for (const device of devices) {
      const item = await tx.pOItem.create({
        data: {
          poId: po.id,
          quantity: 1,
          receivedQty: 1,
          unitPrice: device.cost,
          category: device.category,
          brand: device.brand,
          model: device.model,
        },
      });
      const product = await tx.product.create({
        data: {
          poId: po.id,
          branchId: branch.id,
          ownedByCompanyId: branch.companyId,
          name: '[ทดสอบระบบ] ' + device.model,
          brand: device.brand,
          model: device.model,
          category: device.category,
          costPrice: device.cost,
          status: 'PHOTO_PENDING',
        },
      });
      await tx.goodsReceivingItem.create({
        data: {
          receivingId: receipt.id,
          productId: product.id,
          poItemId: item.id,
          status: 'PASS',
          serialNumber: device.category === 'TABLET' ? 'DEMO-0002' : null,
          imeiSerial: device.category === 'PHONE_NEW' ? 'DEMO-0001' : null,
        },
      });
    }
  });
}
