import { purchaseOrderScopeWhere } from '../../employee-access/access-procurement-scope';
import { domainAccessClient, currentDomainAccess, currentPermissionScope, currentProductReadWhere } from '../../employee-access/access-execution-context';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { d, dAdd, dSub, dSum } from '../../../utils/decimal.util';
import { reportDayEnd, reportDayStart } from '../../../utils/date.util';
import { countPhotoAngles } from '../../quality-control/photo-angles.util';

// Accounts-payable ("ค้างจ่าย") = money actually owed to a supplier: either the
// goods have been RECEIVED (a payable), OR a deposit/partial payment has already
// been made (cash is in-flight and the remainder is still owed). A pure,
// untouched commitment — DRAFT/APPROVED/ORDERED with nothing received and nothing
// paid — is NOT a payable and must be excluded. The AP-tab query and the
// dashboard "ค้างจ่าย" badge MUST share this exact predicate so the count always
// matches the tab.
const AP_OWED_WHERE: Prisma.PurchaseOrderWhereInput = {
  status: { notIn: ['CANCELLED', 'DRAFT'] },
  paymentStatus: { not: 'FULLY_PAID' },
  OR: [
    // ใบปิดรับไม่ครบ (CLOSED_SHORT) ยังเป็นเจ้าหนี้ของที่รับแล้ว — จนกว่าจะจ่ายถึงเพดาน (= ของที่รับจริง) แล้วเป็น FULLY_PAID
    { status: { in: ['PARTIALLY_RECEIVED', 'FULLY_RECEIVED', 'CLOSED_SHORT'] } },
    { paidAmount: { gt: 0 } },
  ],
};

/**
 * Read-side of purchase orders: list/detail reads, accounts-payable
 * supplier-grouping, QC-pending list, goods-receiving history + summary.
 *
 * Owns findOne() — the shared read-validate helper used by the lifecycle
 * mutations (update/approve/reject/cancel/updatePayment).
 *
 * Plain class (not @Injectable) — constructed internally by the
 * PurchaseOrdersService facade so the existing spec/module wiring (which only
 * provides PrismaService) is untouched.
 */
export class PoQueryService {
  private get prisma(): PrismaService { return domainAccessClient(this.basePrisma); }

  constructor(private basePrisma: PrismaService) {}

  async findAll(filters: { status?: string; supplierId?: string; page?: number; limit?: number }) {
    const where: Record<string, unknown> = { deletedAt: null };
    if (filters.status) where.status = filters.status;
    if (filters.supplierId) where.supplierId = filters.supplierId;

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(200, Math.max(1, filters.limit || 20));

    const [data, total] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true, contactName: true, phone: true, hasVat: true } },
          createdBy: { select: { id: true, name: true, nickname: true } },
          approvedBy: { select: { id: true, name: true, nickname: true } },
          closedBy: { select: { id: true, name: true, nickname: true } },
          items: true,
          _count: { select: { products: currentProductReadWhere() ? { where: currentProductReadWhere() } : true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: true,
        createdBy: { select: { id: true, name: true, nickname: true } },
        approvedBy: { select: { id: true, name: true, nickname: true } },
        closedBy: { select: { id: true, name: true, nickname: true } },
        items: {
          include: {
            receivingItems: {
              include: {
                product: { select: { id: true, name: true, imeiSerial: true, serialNumber: true, status: true, branchId: true } },
              },
            },
          },
        },
        products: {
          where: currentProductReadWhere(),
          select: { id: true, name: true, brand: true, model: true, imeiSerial: true, serialNumber: true, photos: true, status: true, costPrice: true, branchId: true, accessoryType: true, accessoryBrand: true },
        },
        goodsReceivings: {
          include: {
            receivedBy: { select: { id: true, name: true, nickname: true } },
            items: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!po || po.deletedAt) throw new NotFoundException('ไม่พบใบสั่งซื้อ');
    return po;
  }

  async getAccountsPayable(page = 1, limit = 50) {
    const safeLimit = Math.min(limit, 100);

    // True accounts payable: received OR already-paid-something, not fully paid (see AP_OWED_WHERE)
    const pos = await this.prisma.purchaseOrder.findMany({
      where: {
        deletedAt: null,
        ...AP_OWED_WHERE,
      },
      include: {
        supplier: { select: { id: true, name: true, contactName: true, phone: true } },
        items: { select: { brand: true, model: true, category: true, quantity: true, unitPrice: true, accessoryType: true } },
      },
      orderBy: { orderDate: 'asc' },
    });

    // Group by supplier
    const supplierMap = new Map<string, {
      supplier: { id: string; name: string; contactName: string; phone: string };
      totalNet: number;
      totalPaid: number;
      totalRemaining: number;
      poCount: number;
      pos: {
        id: string;
        poNumber: string;
        orderDate: string;
        dueDate: string | null;
        netAmount: number;
        paidAmount: number;
        remaining: number;
        paymentStatus: string;
        status: string;
        itemsSummary: string;
      }[];
    }>();

    for (const po of pos) {
      const net = d(po.netAmount);
      const paid = d(po.paidAmount);
      const remaining = dSub(net, paid);

      if (remaining.lte(0)) continue;

      const entry = supplierMap.get(po.supplierId) || {
        supplier: po.supplier as { id: string; name: string; contactName: string; phone: string },
        totalNet: 0,
        totalPaid: 0,
        totalRemaining: 0,
        poCount: 0,
        pos: [] as { id: string; poNumber: string; orderDate: string; dueDate: string | null; netAmount: number; paidAmount: number; remaining: number; paymentStatus: string; status: string; itemsSummary: string }[],
      };

      entry.totalNet = dAdd(entry.totalNet, net).toNumber();
      entry.totalPaid = dAdd(entry.totalPaid, paid).toNumber();
      entry.totalRemaining = dAdd(entry.totalRemaining, remaining).toNumber();
      entry.poCount++;

      // Build items summary
      const itemsSummary = po.items.map((i) =>
        i.category === 'ACCESSORY'
          ? `${i.accessoryType || ''} x${i.quantity}`
          : `${i.brand} ${i.model} x${i.quantity}`
      ).join(', ');

      entry.pos.push({
        id: po.id,
        poNumber: po.poNumber,
        orderDate: po.orderDate.toISOString(),
        dueDate: po.dueDate ? po.dueDate.toISOString() : null,
        netAmount: net.toNumber(),
        paidAmount: paid.toNumber(),
        remaining: remaining.toNumber(),
        paymentStatus: po.paymentStatus,
        status: po.status,
        itemsSummary,
      });

      supplierMap.set(po.supplierId, entry);
    }

    const costScope = currentPermissionScope('sensitive.cost.read');
    const ctx = currentDomainAccess();
    const canSortCost = !ctx || (!!costScope?.tuples.length && await ctx.client.purchaseOrder.count({ where: { AND: [purchaseOrderScopeWhere(ctx.scope), { NOT: purchaseOrderScopeWhere(costScope!) }] } }) === 0);
    const suppliers = Array.from(supplierMap.values()).sort((a, b) => canSortCost ? b.totalRemaining - a.totalRemaining : a.supplier.id.localeCompare(b.supplier.id));
    const grandTotal = dSum(suppliers.map((s) => s.totalRemaining)).toNumber();
    const total = suppliers.length;
    const data = suppliers.slice((page - 1) * safeLimit, page * safeLimit);

    return { grandTotal, data, total, page, limit: safeLimit };
  }

  // === Goods Receiving History ===

  async getGoodsReceivings(poId: string, filters: {
    status?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  } = {}) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id: poId } });
    if (!po || po.deletedAt) throw new NotFoundException('ไม่พบใบสั่งซื้อ');

    // Build item-level filter for status (PASS/REJECT)
    const itemFilter: Record<string, unknown> = {};
    if (filters.status) itemFilter.status = filters.status;

    // Build date filter
    const where: Record<string, unknown> = { poId, deletedAt: null };
    if (filters.startDate || filters.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (filters.startDate) dateFilter.gte = reportDayStart(filters.startDate);
      if (filters.endDate) dateFilter.lte = reportDayEnd(filters.endDate);
      where.createdAt = dateFilter;
    }

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 50));

    const [data, total] = await Promise.all([
      this.prisma.goodsReceiving.findMany({
        where,
        include: {
          receivedBy: { select: { id: true, name: true, nickname: true } },
          items: {
            where: Object.keys(itemFilter).length > 0 ? itemFilter : undefined,
            include: {
              poItem: { select: { id: true, brand: true, model: true, color: true, storage: true, category: true, accessoryType: true } },
              product: { select: { id: true, name: true, imeiSerial: true, status: true, branchId: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.goodsReceiving.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getGoodsReceivingById(poId: string, receivingId: string) {
    const receiving = await this.prisma.goodsReceiving.findFirst({
      where: { id: receivingId, poId },
      include: {
        po: { select: { id: true, poNumber: true, supplierId: true, supplier: { select: { id: true, name: true } } } },
        receivedBy: { select: { id: true, name: true, nickname: true } },
        items: {
          include: {
            poItem: { select: { id: true, brand: true, model: true, color: true, storage: true, category: true, accessoryType: true, accessoryBrand: true, quantity: true, receivedQty: true } },
            product: { select: { id: true, name: true, imeiSerial: true, serialNumber: true, status: true, branchId: true, photos: true } },
          },
        },
      },
    });
    if (!receiving) throw new NotFoundException('ไม่พบรายการรับเข้า');
    return receiving;
  }

  async getReceivingSummary(poId: string, filters: {
    startDate?: string;
    endDate?: string;
  } = {}) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: poId },
      include: { items: true },
    });
    if (!po || po.deletedAt) throw new NotFoundException('ไม่พบใบสั่งซื้อ');

    // Build date filter for receiving records
    const receivingWhere: Record<string, unknown> = { poId };
    if (filters.startDate || filters.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (filters.startDate) dateFilter.gte = reportDayStart(filters.startDate);
      if (filters.endDate) dateFilter.lte = reportDayEnd(filters.endDate);
      receivingWhere.createdAt = dateFilter;
    }

    const receivingItems = await this.prisma.goodsReceivingItem.findMany({
      where: { receiving: receivingWhere },
      select: { status: true, rejectReason: true, poItemId: true },
    });

    const totalOrdered = po.items.reduce((sum, item) => sum + item.quantity, 0);
    const totalReceived = po.items.reduce((sum, item) => sum + item.receivedQty, 0);
    const passedCount = receivingItems.filter((i) => i.status === 'PASS').length;
    const rejectedCount = receivingItems.filter((i) => i.status === 'REJECT').length;
    const remaining = totalOrdered - totalReceived;

    // Group rejection reasons
    const rejectReasons: Record<string, number> = {};
    for (const item of receivingItems) {
      if (item.status === 'REJECT' && item.rejectReason) {
        rejectReasons[item.rejectReason] = (rejectReasons[item.rejectReason] || 0) + 1;
      }
    }

    return {
      poId,
      poStatus: po.status,
      totalOrdered,
      totalReceived,
      remaining,
      passedCount,
      rejectedCount,
      rejectReasons,
    };
  }

  async getSummary() {
    const now = new Date();
    const base = { deletedAt: null };
    const [pendingApproval, toOrder, incoming, overdue, receiving, waitingQc, unpaid] = await Promise.all([
      this.prisma.purchaseOrder.count({ where: { ...base, status: 'DRAFT' } }),
      this.prisma.purchaseOrder.count({ where: { ...base, status: 'APPROVED' } }),
      this.prisma.purchaseOrder.count({ where: { ...base, status: 'ORDERED' } }),
      this.prisma.purchaseOrder.count({ where: { ...base, status: 'ORDERED', expectedDate: { lt: now } } }),
      this.prisma.purchaseOrder.count({ where: { ...base, status: 'PARTIALLY_RECEIVED' } }),
      this.prisma.product.count({ where: { deletedAt: null, status: 'PHOTO_PENDING' } }),
      this.prisma.purchaseOrder.count({ where: { ...base, ...AP_OWED_WHERE } }),
    ]);
    return { pendingApproval, toOrder, incoming, overdue, receiving, waitingQc, unpaid };
  }

  /**
   * คิว "รอถ่ายรูป" — มือสองที่ยังขึ้นขายไม่ได้เพราะรูป 6 มุมยังไม่ครบ (PHOTO_PENDING)
   *
   * 2026-09-07: ขั้น QC_PENDING ถูกยกเลิก (คิวนี้เคยรับสองสถานะ) — flag `includePhotoPending`
   * เดิมยังรับได้แต่ไม่มีผล. แต่ละแถวบอก "ที่มา" จากความสัมพันธ์จริงของเครื่อง ไม่ใช่เดาจาก
   * สถานะ: ยึดเครื่องคืน (Repossession) · รับซื้อมือสอง (TradeIn) · จาก PO (poId) และจำนวนมุม
   * ที่ถ่ายแล้ว (`photoAngles`) ให้หน้าจอโชว์ n/6 โดยไม่โหลด base64
   */
  async getQCPending(filters: {
    branchId?: string;
    poId?: string;
    /** @deprecated ไม่มีผลตั้งแต่ 2026-09-07 — คิวเป็น PHOTO_PENDING อย่างเดียว */
    includePhotoPending?: boolean;
    page?: number;
    limit?: number;
  }) {
    const where: Record<string, unknown> = { deletedAt: null, status: 'PHOTO_PENDING' };
    if (filters.branchId) where.branchId = filters.branchId;
    if (filters.poId) where.poId = filters.poId;

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 50));

    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true } },
          supplier: { select: { id: true, name: true } },
          po: { select: { id: true, poNumber: true } },
          repossession: {
            select: { id: true, contract: { select: { id: true, contractNumber: true } } },
          },
          tradeIns: { where: { deletedAt: null }, select: { id: true }, take: 1 },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    const angles = await countPhotoAngles(this.prisma, rows.map((r) => r.id));
    const data = rows.map(({ repossession, tradeIns, ...p }) => ({
      ...p,
      source: repossession ? 'REPOSSESSION' : tradeIns.length > 0 ? 'TRADE_IN' : p.poId ? 'PO' : 'OTHER',
      repossession: repossession
        ? {
            id: repossession.id,
            contractId: repossession.contract.id,
            contractNumber: repossession.contract.contractNumber,
          }
        : null,
      photoAngles: angles.get(p.id) ?? 0,
    }));

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
}
