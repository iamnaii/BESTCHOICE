import { currentDomainAccess } from '../../employee-access/access-execution-context';
import { Prisma } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import { getBranchScope } from '../../auth/branch-access.util';
import { bangkokDateRange, bangkokDateString } from '../../../utils/date.util';
import { maskNationalId } from '../../../utils/pii.util';
import type { SalesReadActor } from '../sales-read.types';

export function saleHistoryDayWhere(actor: SalesReadActor) {
  if (actor.role === 'OWNER') return {};
  const day = bangkokDateString();
  return { createdAt: bangkokDateRange(day, day) };
}

/** Common fields on Sale and User, so salesperson suggestions use the same scope. */
export function salesBranchWhere(
  actor: SalesReadActor,
  branchId?: string,
): { branchId?: string; id?: { in: string[] } } {
  if (currentDomainAccess()) return branchId ? { branchId } : {};
  const scope = getBranchScope(actor);
  if (scope.all) return branchId ? { branchId } : {};
  if (!scope.branchId) return { id: { in: [] } };
  if (branchId && branchId !== scope.branchId) {
    throw new ForbiddenException('ไม่มีสิทธิ์เข้าถึงสาขานี้');
  }
  return { branchId: scope.branchId };
}

export function pendingFinanceTransfer(receivable?: {
  netExpectedAmount: Prisma.Decimal;
  receivedAmount: Prisma.Decimal | null;
  deletedAt: Date | null;
} | null) {
  if (!receivable || receivable.deletedAt) return null;
  return Prisma.Decimal.max(0, receivable.netExpectedAmount.minus(receivable.receivedAmount ?? 0));
}

export function projectSaleForActor<T extends {
  costSnapshot?: { mainProductCost: unknown; giftCost?: unknown } | null;
  financeReceivable?: { netExpectedAmount: Prisma.Decimal; receivedAmount: Prisma.Decimal | null; deletedAt: Date | null } | null;
  bundleProductIds?: string[];
  netAmount?: unknown;
  shopSaleAdjustment?: unknown;
  product: { costPrice?: unknown };
  customer: { id: string; nationalId?: string | null };
}>(sale: T, actor: SalesReadActor) {
  const { financeReceivable, ...saleFields } = sale;
  const pendingTransfer = pendingFinanceTransfer(financeReceivable);
  const giftCostSnapshot = sale.costSnapshot?.giftCost ?? (sale.bundleProductIds?.length ? null : 0);
  const earnedAmount = new Prisma.Decimal(String(sale.netAmount ?? 0)).plus(String(sale.shopSaleAdjustment ?? 0));
  const profit = sale.costSnapshot && giftCostSnapshot != null
    ? earnedAmount.minus(String(sale.costSnapshot.mainProductCost)).minus(String(giftCostSnapshot)) : null;
  if (actor.role === 'OWNER' && currentDomainAccess()) return { ...saleFields, pendingTransfer, giftCostSnapshot, earnedAmount, profit, costPriceSnapshot: sale.costSnapshot?.mainProductCost ?? null };
  const productWithoutCost = { ...sale.product };
  delete productWithoutCost.costPrice;
  const customer = actor.role === 'SALES' && sale.customer.nationalId
    ? { ...sale.customer, nationalId: maskNationalId(sale.customer.nationalId) }
    : sale.customer;
  // ใบเสร็จขายสด (ก้อน 4): token ลิงก์สาธารณะเป็น bearer credential ของเอกสารลูกค้า — ออกให้ผ่าน
  // POST /sales/:id/receipt/share เท่านั้น ห้ามรั่วไปกับ payload รายการ/รายละเอียด
  const { costSnapshot, receiptToken: _token, receiptTokenExpiresAt: _tokenExpiry, ...safeSale } = saleFields as typeof saleFields & {
    receiptToken?: unknown;
    receiptTokenExpiresAt?: unknown;
  };
  const staffFields: { costPriceSnapshot?: null } = currentDomainAccess() ? { costPriceSnapshot: null } : {};
  return { ...safeSale, earnedAmount, ...(actor.role === 'OWNER' ? { pendingTransfer, giftCostSnapshot, profit, costPriceSnapshot: costSnapshot?.mainProductCost ?? null } : staffFields), customer, product: actor.role === 'OWNER' ? sale.product : productWithoutCost };
}
