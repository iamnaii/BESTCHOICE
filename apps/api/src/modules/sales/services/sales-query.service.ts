import { importedReportBills } from './imported-report-bills';
import { FINANCE_CONTRACT_READ_LIMIT, lockFinanceContractReadSources } from '../../employee-access/access-party-source.service';
import { currentFinanceReadWhere } from '../../employee-access/access-contract-read-scope';
import { setSaleAggregateWhere } from '../../employee-access/access-sales-aggregate-context';
import { AccessSnapshotService } from '../../employee-access/access-snapshot.service';
import { canAccess } from '@installment/shared';
import { currentCustomerReadWhere } from '../../employee-access/access-sales-scope';
import { currentProductReadWhere } from '../../employee-access/access-execution-context';
import { currentSaleWhere } from '../../employee-access/access-sales-scope';
import { currentDomainAccess, domainAccessClient } from '../../employee-access/access-execution-context';
import { completedSaleWhere } from './completed-sale-policy';
import { assertExportRowCount, EXPORT_ROW_LIMIT, readExportSnapshot } from '../../../common/helpers/export-snapshot';
import { bookingReceipt, bookingReceiptSelect } from './booking-receipt';
import { bangkokDateRange, reportAsOf } from '../../../utils/date.util';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { loadInstallmentConfig } from '../../../utils/config.util';
import type { SalesReadActor, SalesReadFilters } from '../sales-read.types';
import { projectSaleForActor, saleHistoryDayWhere, salesBranchWhere } from './sales-read-policy';

const CONTRACT_SALE_SELECT = {
  id: true, contractNumber: true, status: true, monthlyPayment: true, totalMonths: true,
} satisfies Prisma.ContractSelect;



/**
 * Read-side of SalesService — pure queries with role-dependent response shaping
 * All reads are actor-scoped, including detail, summaries and POS suggestions.
 */
/** เงินที่รับจริงของใบขาย (บิลจ่ายผสม = หลายแถว) — หน้าจอใช้แสดง "เงินสด + โอน" แทนวิธีเดียวใน `paymentMethod` */
export const SALE_TENDERS_SELECT = {
  where: { direction: 'IN' },
  select: { method: true, amount: true, reference: true, seq: true },
  orderBy: { seq: 'asc' },
} as const;

export class SalesQueryService {
  private get prisma(): PrismaService { return domainAccessClient(this.basePrisma); }

  constructor(private readonly basePrisma: PrismaService) {}

  async findAll(filters: SalesReadFilters, actor: SalesReadActor, db: Prisma.TransactionClient = this.prisma, window?: { skip: number; take: number }) {
    const { saleType, branchId, search, startDate, endDate, paymentMethod, salespersonId, contractStatus, includeVoided, page = 1, limit = 50 } = filters;
    const where: Record<string, unknown> = { ...salesBranchWhere(actor, branchId) };
    // ใบที่ยกเลิก (void = soft delete) ถูกซ่อนจากรายการ+ยอดสรุปโดย default —
    // ส่ง includeVoided=true (opt-out เฉพาะหน้ารายการ) เพื่อเห็นทั้งหมด.
    // ทุก query ในเมธอดนี้ (findMany/count/aggregate/groupBy) ใช้ `where` ก้อนเดียวกัน
    // จึงคุมที่จุดสร้างจุดเดียว. รายงานอื่น (getDailySummary / getTopSellingProducts)
    // ไม่มี opt-out โดยเจตนา — รายงานต้องไม่นับใบที่ยกเลิก.
    if (!includeVoided) where.deletedAt = null;

    if (saleType) where.saleType = saleType;
    if (paymentMethod) where.paymentMethod = paymentMethod;
    if (salespersonId) where.salespersonId = salespersonId;
    if (contractStatus) where.contract = { AND: [
      { status: contractStatus },
      ...(currentDomainAccess() ? [await currentFinanceReadWhere(), await currentFinanceReadWhere('payments.read')] : []),
    ] };
    else where.AND = [completedSaleWhere];

    if (startDate !== undefined || endDate !== undefined || filters.asOf) {
      where.createdAt = { ...bangkokDateRange(startDate, endDate), ...(filters.asOf && { lte: reportAsOf(filters.asOf) }) };
    }
    if ((filters.ownerShopSales || filters.missingCost) && (actor.role !== 'OWNER' || !actor.accessibleCompanies?.includes('SHOP'))) {
      throw new ForbiddenException('เฉพาะเจ้าของเท่านั้น');
    }
    if (filters.ownerShopSales) where.branch = { deletedAt: null, company: { companyCode: 'SHOP', deletedAt: null } };
    const knownCost: Prisma.SaleWhereInput = { costSnapshot: { isNot: null }, OR: [
      { bundleProductIds: { isEmpty: true } }, { costSnapshot: { giftCost: { not: null } } },
    ] };
    if (filters.missingCost) where.NOT = knownCost;

    if (search) {
      where.OR = [
        { saleNumber: { contains: search, mode: 'insensitive' } },
        { customer: { AND: [currentCustomerReadWhere() ?? {}, { name: { contains: search, mode: 'insensitive' } }] } },
        { product: { AND: [currentProductReadWhere() ?? {}, { name: { contains: search, mode: 'insensitive' } }] } },
        { financeCompany: { contains: search, mode: 'insensitive' } },
        { financeRefNumber: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (actor.role !== 'OWNER') {
      where.AND = [...(Array.isArray(where.AND) ? where.AND : []), saleHistoryDayWhere(actor)];
    }
    if (currentSaleWhere()) where.AND = [...(Array.isArray(where.AND) ? where.AND : []), currentSaleWhere()];

    if (contractStatus && currentDomainAccess()) {
      // Status contributors beyond the visible page also need current source proof
      // after lock waits, before any count/aggregate/page result is returned.
      // Probe distinct Contracts in SQL, never joined Sale rows or only the page.
      const contributors = await db.contract.findMany({
        where: { sale: { is: where as Prisma.SaleWhereInput } },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: FINANCE_CONTRACT_READ_LIMIT + 1,
      });
      await lockFinanceContractReadSources(db, contributors.map(row => row.id));
    }

    if (limit > 200) assertExportRowCount(await db.sale.count({ where }));

    const summaryWhere = filters.includeHistory ? { AND: [where, { deletedAt: null }, completedSaleWhere] } : where;
    const [data, total, agg, groupBySaleType] = await Promise.all([
      db.sale.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: window?.skip ?? (page - 1) * limit,
        take: window?.take ?? limit,
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          product: { select: { id: true, name: true, brand: true, model: true, storage: true, color: true, imeiSerial: true, serialNumber: true, costPrice: actor.role === 'OWNER' } },
          branch: { select: { id: true, name: true } },
          // หน้ารายการขาย แบบ ข: ผู้ขาย/ผู้ยกเลิกแสดง "ชื่อ (ชื่อเล่น)" (staffDisplayName) · สินค้า = รุ่น · ความจุ · สี
          salesperson: { select: { id: true, name: true, nickname: true } },
          contract: { select: CONTRACT_SALE_SELECT },
          booking: { select: bookingReceiptSelect },
          ...(actor.role === 'OWNER' && (!currentDomainAccess() || currentDomainAccess()?.snapshot.isOwner) ? { financeReceivable: { select: { netExpectedAmount: true, receivedAmount: true, deletedAt: true } } } : {}),
          costSnapshot: actor.role === 'OWNER' ? { select: { mainProductCost: true, giftCost: true } } : false,
          // ชื่อผู้ยกเลิก — หน้ารายการแสดงบนแถวที่ถูกยกเลิกเมื่อเปิด includeVoided
          // (deletedAt / voidReason เป็น scalar มากับ include อยู่แล้ว)
          voidedBy: { select: { id: true, name: true, nickname: true } },
          shopTenders: SALE_TENDERS_SELECT,
          // PR 5 — ใบขายที่ถูกสลับเครื่องจากเคสเปลี่ยนรุ่นเดิมขายสด (ป้าย + ซ่อนปุ่มยกเลิก)
          exchangeCase: { select: { id: true, caseNumber: true, approvedAt: true, deviceImei: true } },
        },
      }),
      db.sale.count({ where }),
      db.sale.aggregate({
        where: summaryWhere,
        _sum: { shopSaleAdjustment: true, netAmount: true, discount: true },
      }),
      db.sale.groupBy({
        by: ['saleType'],
        where: summaryWhere,
        _count: true,
        _sum: { shopSaleAdjustment: true, netAmount: true },
      }),
    ]);

    // Build summary from aggregate + groupBy
    const getGroup = (type: string) => groupBySaleType.find(g => g.saleType === type);
    let totalProfit: number | null = null;

    let missingCostCount: number | null = null;
    if (actor.role === 'OWNER') {
      const [known, cost, missing] = await Promise.all([
        db.sale.aggregate({ where: { AND: [summaryWhere, knownCost] }, _sum: { shopSaleAdjustment: true, netAmount: true } }),
        db.saleCostSnapshot.aggregate({ where: { sale: { AND: [summaryWhere, knownCost] } }, _sum: { mainProductCost: true, giftCost: true } }),
        db.sale.count({ where: { AND: [summaryWhere, { NOT: knownCost }] } }),
      ]);
      totalProfit = new Prisma.Decimal(known._sum.netAmount ?? 0).plus(known._sum.shopSaleAdjustment ?? 0).minus(cost._sum.mainProductCost ?? 0).minus(cost._sum.giftCost ?? 0).toNumber();
      missingCostCount = missing;
    }

    const summary = {
      billCount: groupBySaleType.reduce((count, group) => count + group._count, 0),
      totalAmount: new Prisma.Decimal(agg._sum.netAmount ?? 0).plus(agg._sum.shopSaleAdjustment ?? 0).toNumber(),
      totalDiscount: new Prisma.Decimal(agg._sum.discount ?? 0).toNumber(),
      totalProfit,
      missingCostCount,
      cashCount: getGroup('CASH')?._count || 0,
      cashAmount: new Prisma.Decimal(getGroup('CASH')?._sum.netAmount ?? 0).plus(getGroup('CASH')?._sum.shopSaleAdjustment ?? 0).toNumber(),
      installmentCount: getGroup('INSTALLMENT')?._count || 0,
      installmentAmount: new Prisma.Decimal(getGroup('INSTALLMENT')?._sum.netAmount ?? 0).plus(getGroup('INSTALLMENT')?._sum.shopSaleAdjustment ?? 0).toNumber(),
      financeCount: getGroup('EXTERNAL_FINANCE')?._count || 0,
      financeAmount: new Prisma.Decimal(getGroup('EXTERNAL_FINANCE')?._sum.netAmount ?? 0).plus(getGroup('EXTERNAL_FINANCE')?._sum.shopSaleAdjustment ?? 0).toNumber(),
    };

    if (actor.role === 'OWNER' && currentDomainAccess()) setSaleAggregateWhere(summary, summaryWhere);

    const responseData = data.map(sale => projectSaleForActor({ ...sale, receiptBreakdown: bookingReceipt(sale) }, actor));

    return { data: responseData, total, page, limit, totalPages: Math.ceil(total / limit), summary };
  }

  async reportPage(filters: SalesReadFilters, actor: SalesReadActor, db: Prisma.TransactionClient = this.prisma) {
    const history = await importedReportBills(db, filters, actor);
    if (!history.length) return this.findAll(filters, actor, db);
    const { page = 1, limit = 50 } = filters;
    const skip = (page - 1) * limit;
    // These native rows precede this page even if every imported bill sorts ahead of them.
    const nativeSkip = Math.max(0, skip - history.length);
    const native = await this.findAll(filters, actor, db, { skip: nativeSkip, take: skip - nativeSkip + limit });
    const total = native.total + history.length;
    if (limit > 200) assertExportRowCount(total);
    const summary = native.summary;
    const add = (a: number, b: Prisma.Decimal) => b.plus(a).toNumber();
    summary.billCount += history.length;
    for (const bill of history) {
      summary.totalAmount = add(summary.totalAmount, bill.earnedAmount);
      if (summary.totalProfit != null) summary.totalProfit = add(summary.totalProfit, bill.profit);
      const group = { CASH: 'cash', INSTALLMENT: 'installment', EXTERNAL_FINANCE: 'finance' } as const;
      summary.totalDiscount = add(summary.totalDiscount, bill.discount);
      for (const { channel, amount } of bill.channels) {
        const prefix = group[channel as keyof typeof group];
        if (!prefix || (amount.isZero() && bill.channels.length > 1)) continue;
        summary[`${prefix}Count`]++;
        summary[`${prefix}Amount`] = add(summary[`${prefix}Amount`], amount);
      }
    }
    const data = [...native.data, ...history].sort((a,b) =>
      b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
    ).slice(skip - nativeSkip, skip - nativeSkip + limit);
    return { ...native, data, total, totalPages: Math.ceil(total / limit) };
  }

  exportRows(filters: SalesReadFilters, actor: SalesReadActor) {
    if (currentDomainAccess()) return (async () => {
      const result = await this.reportPage({ ...filters, page: 1, limit: EXPORT_ROW_LIMIT + 1 }, actor);
      assertExportRowCount(result.total);
      const [clock] = await this.prisma.$queryRaw<Array<{ asOf: Date }>>`SELECT transaction_timestamp() AS "asOf"`;
      return { data: result.data, total: result.total, asOf: clock.asOf.toISOString() };
    })();
    return readExportSnapshot(this.prisma, (tx) => this.reportPage({ ...filters, page: 1, limit: EXPORT_ROW_LIMIT + 1 }, actor, tx));
  }

  async getSalespersons(actor: SalesReadActor) {
    const ctx = currentDomainAccess();
    if (ctx) {
      const candidates = await ctx.client.user.findMany({ where: { isActive: true, deletedAt: null, isSystemUser: false }, select: { id: true, name: true, nickname: true }, orderBy: { name: 'asc' } });
      const branches = await ctx.client.branch.findMany({ where: { isActive: true, deletedAt: null, company: { companyCode: 'SHOP', isActive: true, deletedAt: null } }, select: { id: true } });
      const snapshots = new AccessSnapshotService(this.basePrisma);
      const allowed: Array<{ id: string; name: string; nickname: string | null }> = [];
      for (const candidate of candidates) {
        const access = await snapshots.forUserInTransaction(ctx.client, candidate.id);
        if (access.managed && branches.some(b => canAccess(ctx.snapshot, 'sales.read', { company: 'SHOP', branchId: b.id, assignedUserIds: [candidate.id] }) && canAccess(access, 'sales.create', { company: 'SHOP', branchId: b.id, assignedUserIds: [candidate.id] }))) allowed.push(candidate);
      }
      return allowed;
    }
    const where = { isActive: true, deletedAt: null, ...salesBranchWhere(actor) };
    return this.prisma.user.findMany({
      where,
      select: { id: true, name: true, nickname: true },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * เปิดดูใบขายรายใบ — **ใบที่ยกเลิกแล้ว (void = soft delete) เปิดดูได้**
   * พร้อมฟิลด์การยกเลิก (`deletedAt` / `voidReason` / `voidedBy`) ให้หน้าจอแสดง.
   *
   * เดิมเมธอดนี้ throw NotFound เมื่อ `sale.deletedAt` ⇒ เปิดดูใบที่ยกเลิกไม่ได้เลย.
   * เปลี่ยนพฤติกรรมได้อย่างปลอดภัยเพราะผู้เรียกมีทางเดียว: `GET /sales/:id`
   * (ผ่าน facade `SalesService.findOne`) — ไม่มี service อื่นพึ่ง NotFoundException
   * ของใบที่ถูกลบ (ตรวจ 2026-08-23; `SaleVoidService` อ่าน Sale ตรงจาก tx เอง).
   * ผู้เรียกใหม่ที่ต้องการ "ใบที่ยังไม่ยกเลิกเท่านั้น" ต้องเช็ค `deletedAt` เอง.
   */
  async findOne(id: string, actor: SalesReadActor) {
    const sale = await this.prisma.sale.findFirst({
      where: { ...saleHistoryDayWhere(actor), AND: [{ id }, salesBranchWhere(actor), currentSaleWhere() ?? {}] },
      include: {
        customer: { select: { id: true, name: true, phone: true, nationalId: true } },
        product: { select: { id: true, name: true, brand: true, model: true, storage: true, color: true, imeiSerial: true, serialNumber: true, costPrice: actor.role === 'OWNER' } },
        branch: { select: { id: true, name: true } },
        salesperson: { select: { id: true, name: true, nickname: true } },
        voidedBy: { select: { id: true, name: true, nickname: true } },
        shopTenders: SALE_TENDERS_SELECT,
        exchangeCase: { select: { id: true, caseNumber: true, approvedAt: true, deviceImei: true } }, // PR 5
        // Contract snapshots include private customer data; follow the contract
        // link through its own authorized endpoint for anything beyond this summary.
        contract: { select: CONTRACT_SALE_SELECT },
          booking: { select: bookingReceiptSelect },
          ...(actor.role === 'OWNER' && (!currentDomainAccess() || currentDomainAccess()?.snapshot.isOwner) ? { financeReceivable: { select: { netExpectedAmount: true, receivedAmount: true, deletedAt: true } } } : {}),
          costSnapshot: actor.role === 'OWNER' ? { select: { mainProductCost: true, giftCost: true } } : false,
      },
    });
    if (!sale) throw new NotFoundException('ไม่พบใบขาย');
    // ใบปะหน้าพัสดุ (A6 · 2026-10-22): ชื่อของแถมในกล่อง — `bundleProductIds` เป็น string[] ไม่ใช่ relation
    const bundleProducts = sale.bundleProductIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: sale.bundleProductIds }, deletedAt: null },
          select: { id: true, name: true },
        })
      : [];
    return projectSaleForActor({ ...sale, receiptBreakdown: bookingReceipt(sale), bundleProducts }, actor);
  }

  async getPosConfig() {
    return loadInstallmentConfig(this.prisma);
  }

  async getTopSellingProducts(actor: SalesReadActor, limit = 6) {
    const results = await this.prisma.sale.groupBy({
      by: ['productId'],
      where: { deletedAt: null, ...salesBranchWhere(actor), AND: [completedSaleWhere, currentSaleWhere() ?? {}, ...(currentDomainAccess() ? [{ product: currentProductReadWhere() }] : [])] },
      _count: { productId: true },
      orderBy: { _count: { productId: 'desc' } },
      take: limit,
    });

    if (results.length === 0) return [];

    const products = await this.prisma.product.findMany({
      where: { id: { in: results.map(r => r.productId) }, deletedAt: null, AND: currentProductReadWhere() ?? {} },
      select: { id: true, name: true, brand: true, model: true },
    });

    const productMap = new Map(products.map(p => [p.id, p]));
    return results
      .map(r => {
        const p = productMap.get(r.productId);
        return p ? { ...p, count: r._count.productId } : null;
      })
      .filter(Boolean);
  }

  /**
   * ขายดี 30 วันย้อนหลัง สำหรับหน้าหลักหน้าร้าน — จัดกลุ่มตาม "รุ่น" (brand model) และ
   * "หมวด" ไม่ใช่ต่อเครื่องเหมือน getTopSellingProducts (ซึ่งนับทั้งช่วงอายุระบบ).
   * นับเฉพาะใบที่ไม่ถูกยกเลิกและปิดการขายแล้ว ภายใต้ขอบเขตสาขาของผู้เรียก.
   */
  async getTopSellers30d(actor: SalesReadActor, branchId?: string) {
    const since = new Date(Date.now() - 30 * 86400000);
    const rows = await this.prisma.sale.findMany({
      where: {
        deletedAt: null,
        createdAt: { gte: since },
        AND: [completedSaleWhere],
        ...salesBranchWhere(actor, branchId),
      },
      select: { product: { select: { brand: true, model: true, category: true } } },
    });

    const tally = (keyOf: (p: { brand: string; model: string; category: string }) => string) => {
      const counts = new Map<string, number>();
      for (const { product } of rows) {
        const key = keyOf(product);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      return Array.from(counts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);
    };

    return {
      byModel: tally((p) => `${p.brand} ${p.model}`),
      byCategory: tally((p) => p.category),
    };
  }

  async getDailySummary(date: string, actor: SalesReadActor, branchId?: string) {
    const where: Record<string, unknown> = {
      createdAt: bangkokDateRange(date, date),
      AND: [completedSaleWhere, currentSaleWhere() ?? {}, saleHistoryDayWhere(actor)],
      deletedAt: null,
      ...salesBranchWhere(actor, branchId),
    };

    const sales = await this.prisma.sale.findMany({
      where,
      include: {
        customer: { select: { name: true } },
        product: { select: { name: true, brand: true, model: true } },
        salesperson: { select: { name: true, nickname: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    const summary = {
      totalSales: sales.length,
      cashSales: sales.filter(s => s.saleType === 'CASH').length,
      installmentSales: sales.filter(s => s.saleType === 'INSTALLMENT').length,
      externalFinanceSales: sales.filter(s => s.saleType === 'EXTERNAL_FINANCE').length,
      totalRevenue: sales.reduce(
        (sum, s) => sum.add(new Prisma.Decimal(s.netAmount ?? 0)),
        new Prisma.Decimal(0),
      ).toNumber(),
      sales,
    };

    return summary;
  }
}
