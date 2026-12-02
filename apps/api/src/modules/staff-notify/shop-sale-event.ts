import { Prisma, type SaleType } from '@prisma/client';
import { findActivationPostedAt } from '../journal/input-vat/installment-input-vat.claim';
import { catalogItem, STAFF_NOTIFY_RULES_KEY } from './staff-event-catalog';
import { staffDisplayName } from '@installment/shared';

export type ShopSaleEventKind = 'SALE' | 'VOID';

export interface ShopSaleSnapshot {
  branch: string;
  receipt: string;
  method: SaleType;
  devices: { model: string; imei: string | null }[];
  seller: string;
  actor: string;
  soldAt: string | null;
}

const deviceFields = { id: true, brand: true, model: true, storage: true, imeiSerial: true } as const;

function deviceLine(product: { brand: string | null; model: string | null; storage: string | null; imeiSerial: string | null }) {
  return { model: [product.brand, product.model, product.storage].filter(Boolean).join(' ') || 'สินค้า', imei: product.imeiSerial };
}

// Record even disabled events for the daily report, without replaying history when the switch is enabled.
async function eventEnabled(tx: Prisma.TransactionClient, kind: ShopSaleEventKind) {
  const key = kind === 'SALE' ? 'shop.sale' : 'shop.sale_voided';
  const config = await tx.systemConfig.findFirst({ where: { key: STAFF_NOTIFY_RULES_KEY, deletedAt: null }, select: { value: true } });
  if (config) {
    try {
      const enabled: unknown = JSON.parse(config.value)?.[key]?.enabled;
      if (typeof enabled === 'boolean') return enabled;
    } catch { /* Match the catalog fallback used by StaffNotifyRulesService. */ }
  }
  return catalogItem(key).defaults.enabled;
}

/** Called inside the writer transaction, before soft deletion on a confirmed void. */
export async function recordShopSaleEvent(
  tx: Prisma.TransactionClient,
  where: Prisma.SaleWhereUniqueInput,
  kind: ShopSaleEventKind,
  at?: Date,
  actorId?: string,
) {
  const sale = await tx.sale.findUnique({ where: { ...where, deletedAt: null }, select: {
    id: true, createdAt: true, saleNumber: true, saleType: true, contractId: true,
    branchId: true, branch: { select: { name: true, company: { select: { companyCode: true } } } },
    product: { select: deviceFields }, bundleProductIds: true, netAmount: true, shopSaleAdjustment: true,
    salesperson: { select: { name: true, nickname: true } },
  } });
  if (sale?.branch?.company?.companyCode !== 'SHOP') return;

  // Serialize opt-in changes with capturing this sale or void, including writers in a managed transaction.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('staff_notify_rules'))`;
  const original = kind === 'VOID' ? await tx.shopSaleEvent.findUnique({
    where: { saleId_kind: { saleId: sale.id, kind: 'SALE' } },
  }) : null;
  const occurredAt = at ?? sale.createdAt;
  let snapshot: ShopSaleSnapshot;
  if (original) {
    snapshot = original.snapshot as unknown as ShopSaleSnapshot;
  } else {
    const extras = sale.bundleProductIds.length ? await tx.product.findMany({ where: {
      id: { in: sale.bundleProductIds, not: sale.product.id }, category: { in: ['PHONE_NEW', 'PHONE_USED', 'TABLET'] },
    }, select: deviceFields }) : [];
    const products = new Map(extras.map(p => [p.id, p]));
    const devices = [deviceLine(sale.product)];
    for (const id of new Set(sale.bundleProductIds)) {
      const product = products.get(id);
      if (product) devices.push(deviceLine(product));
    }
    const soldAt = kind === 'SALE' ? occurredAt : sale.saleType === 'INSTALLMENT' && sale.contractId
      ? await findActivationPostedAt(tx, sale.contractId) : sale.createdAt;
    snapshot = { branch: sale.branch.name, receipt: sale.saleNumber, method: sale.saleType, devices,
      seller: staffDisplayName(sale.salesperson), actor: '', soldAt: soldAt?.toISOString() ?? null };
  }
  if (kind === 'VOID') {
    const actor = actorId ? await tx.user.findUnique({ where: { id: actorId }, select: { name: true, nickname: true } }) : null;
    snapshot = { ...snapshot, actor: staffDisplayName(actor) || '—' };
    await tx.shopSaleEvent.updateMany({ where: { saleId: sale.id, kind: 'SALE', status: 'PENDING' },
      data: { status: 'SKIPPED', detail: 'voided' } });
  }
  const enabled = await eventEnabled(tx, kind);
  await tx.shopSaleEvent.createMany({ data: {
    saleId: sale.id, kind, occurredAt, branchId: sale.branchId, amount: original?.amount ?? sale.netAmount.plus(sale.shopSaleAdjustment),
    snapshot: snapshot as unknown as Prisma.InputJsonValue,
    status: enabled ? 'PENDING' : 'SKIPPED', detail: enabled ? null : 'disabled',
  }, skipDuplicates: true });
}
