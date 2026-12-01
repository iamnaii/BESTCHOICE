import { Prisma } from '@prisma/client';
import { tooltifyInventoryKind } from '../../imported-sales/tooltify-inventory-kind';
import { readSaleOrigins } from '../../../cli/tooltify-cutover/plan-targets';
import { bangkokDateRange, reportAsOf } from '../../../utils/date.util';
import { assertImportedSource, importedCompanyAllows } from '../../employee-access/access-imported-source';
import { currentDomainAccess } from '../../employee-access/access-execution-context';
import type { SalesReadActor, SalesReadFilters } from '../sales-read.types';

export async function importedReportBills(db: Prisma.TransactionClient, filters: SalesReadFilters, actor: SalesReadActor) {
  const ctx = currentDomainAccess();
  if (!filters.includeHistory || actor.role !== 'OWNER' || (ctx && (!ctx.snapshot.isOwner || !importedCompanyAllows('imported-sales.read')))) return [];
  // Imported bills carry neither employee IDs nor native contracts or missing-cost snapshots.
  if (filters.salespersonId || filters.contractStatus || filters.missingCost || filters.ownerShopSales) return [];
  if (ctx) await assertImportedSource();
  const rows = await db.importedSale.findMany({
    where: { source: 'TOOLTIFY', soldAt: { ...bangkokDateRange(filters.startDate, filters.endDate),
      ...(filters.asOf && { lte: reportAsOf(filters.asOf) }) } },
    orderBy: [{ soldAt: 'desc' }, { id: 'desc' }],
  });
  const origins = await readSaleOrigins(db, rows);
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const origin = origins.get(row.id);
    if (filters.branchId && origin?.branchId !== filters.branchId) continue;
    const key = JSON.stringify([origin?.storeKey ?? null, row.orderNumber]);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].flatMap(billLines => {
    const lines = billLines.filter(line => (!filters.saleType || line.saleChannel === filters.saleType)
      && (!filters.paymentMethod || line.paymentType === filters.paymentMethod));
    if (!lines.length) return [];
    const main = lines.find(line => !line.salePrice.isZero()) ?? lines[0];
    const query = filters.search?.trim().toLowerCase();
    if (query && !lines.some(line => [line.orderNumber, line.productName, line.barcode, line.buyerLabel, line.priceGroup].some(value => value.toLowerCase().includes(query)))) return [];
    const sum = (key: 'salePrice' | 'listPrice' | 'profit' | 'costTotal', items = lines) =>
      items.reduce((total, line) => total.plus(line[key]), new Prisma.Decimal(0));
    const gifts = lines.filter(line => line.salePrice.isZero() && tooltifyInventoryKind(line.category, line.productName) === 'accessories');
    const giftCost = sum('costTotal', gifts);
    const amount = sum('salePrice');
    const listed = sum('listPrice');
    const channels = [...new Set(lines.map(line => line.saleChannel))].map(channel => ({
      channel, amount: sum('salePrice', lines.filter(line => line.saleChannel === channel)),
    }));
    const paidChannels = channels.filter(group => !group.amount.isZero());
    return [{
      channels, reportSource: 'TOOLTIFY' as const, id: 'history-' + main.id, saleNumber: main.orderNumber,
      createdAt: lines[0].soldAt, saleType: paidChannels.length > 1 ? 'MIXED' : main.saleChannel, paymentMethod: [...new Set(lines.map(line => line.paymentType))].join(' + '),
      earnedAmount: amount, sellingPrice: listed, netAmount: amount, discount: listed.minus(amount),
      costPriceSnapshot: sum('costTotal').minus(giftCost), giftCostSnapshot: giftCost, profit: sum('profit'),
      branch: { name: main.shopLabel ?? '—' }, salesperson: { name: main.salespersonName },
      customer: { name: main.buyerLabel, phone: '' }, product: { name: main.productName, brand: '', model: main.productName, imeiSerial: main.barcode },
    }];
  });
}
