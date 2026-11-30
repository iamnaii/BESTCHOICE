import type { StockInventoryScope } from '@installment/shared';
import { stockInventoryWhere } from '../products/stock-inventory-filter';
import { domainAccessClient, currentDomainAccess, currentPermissionScope, onDomainCommit } from '../employee-access/access-execution-context';
import { Injectable, NotFoundException, BadRequestException, Logger, Optional } from '@nestjs/common';
import { purchaseOrderScopeWhere } from '../employee-access/access-procurement-scope';
import { findReceivingWarehouse } from '../employee-access/access-procurement-source.service';
import { ProductCategory } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationCategory } from '../notifications/notification-category.enum';
import { StaffNotifyService } from '../staff-notify/staff-notify.service';
import { CreateReorderPointDto, UpdateReorderPointDto } from './dto/reorder-point.dto';

@Injectable()
export class ReorderPointsService {
  private readonly logger = new Logger(ReorderPointsService.name);

  private get prisma(): PrismaService {
    return domainAccessClient(this.basePrisma);
  }

  constructor(
    private readonly basePrisma: PrismaService,
    private notificationsService: NotificationsService,
    @Optional() private readonly staffNotify?: StaffNotifyService,
  ) {}

  private async sendAfterCommit(input: Parameters<NotificationsService['send']>[0]) {
    if (currentDomainAccess())
      onDomainCommit(async () => {
        await this.notificationsService.send(input);
      });
    else await this.notificationsService.send(input);
  }

  async findAll(filters: {
    inventoryScope?: StockInventoryScope;
    branchId?: string;
    isActive?: boolean;
    category?: string;
    page?: number;
    limit?: number;
  }) {
    const where: Record<string, unknown> = {
      deletedAt: null,
      ...stockInventoryWhere(filters.inventoryScope),
    };
    if (filters.branchId) where.branchId = filters.branchId;
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    if (filters.category) {
      if (filters.inventoryScope) where.AND = [{ category: filters.category }];
      else where.category = filters.category;
    }

    const page = filters.page || 1;
    const limit = Math.min(filters.limit || 50, 100);

    const [reorderPoints, total] = await Promise.all([
      this.prisma.reorderPoint.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true } },
        },
        orderBy: [{ brand: 'asc' }, { model: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.reorderPoint.count({ where }),
    ]);

    // Enrich with current stock count (bounded by page size)
    const data = await Promise.all(
      reorderPoints.map(async (rp) => {
        const currentStock = await this.prisma.product.count({
          where: {
            brand: rp.brand,
            model: rp.model,
            ...(rp.storage ? { storage: rp.storage } : {}),
            category: rp.category,
            branchId: rp.branchId,
            status: 'IN_STOCK',
            deletedAt: null,
          },
        });
        return { ...rp, currentStock, isLow: currentStock <= rp.minQuantity };
      }),
    );

    return { data, total, page, limit };
  }

  async findOne(id: string) {
    const rp = await this.prisma.reorderPoint.findUnique({
      where: { id },
      include: { branch: { select: { id: true, name: true } } },
    });
    if (!rp) throw new NotFoundException('ไม่พบข้อมูล Reorder Point');
    return rp;
  }

  async create(dto: CreateReorderPointDto) {
    // Check for duplicate
    const existing = await this.prisma.reorderPoint.findFirst({
      where: {
        brand: dto.brand,
        model: dto.model,
        storage: dto.storage || null,
        category: dto.category as ProductCategory,
        branchId: dto.branchId,
      },
    });
    if (existing) {
      throw new BadRequestException('มี Reorder Point สำหรับสินค้านี้ในสาขานี้อยู่แล้ว');
    }

    // Verify branch exists
    const branch = await this.prisma.branch.findUnique({ where: { id: dto.branchId } });
    if (!branch || branch.deletedAt) throw new NotFoundException('ไม่พบสาขา');

    return this.prisma.reorderPoint.create({
      data: {
        brand: dto.brand,
        model: dto.model,
        storage: dto.storage || null,
        category: dto.category as ProductCategory,
        branchId: dto.branchId,
        minQuantity: dto.minQuantity,
        reorderQuantity: dto.reorderQuantity,
      },
      include: { branch: { select: { id: true, name: true } } },
    });
  }

  async update(id: string, dto: UpdateReorderPointDto) {
    await this.findOne(id);
    return this.prisma.reorderPoint.update({
      where: { id },
      data: dto,
      include: { branch: { select: { id: true, name: true } } },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.reorderPoint.update({ where: { id }, data: { deletedAt: new Date() } });
    return { message: 'ลบ Reorder Point สำเร็จ' };
  }

  // === Stock Check & Alert ===

  /**
   * Check all active reorder points and create alerts for low stock
   * Called by cron job daily or after sales
   */
  async checkStockLevels(): Promise<{ alertsCreated: number; notificationsSent: number }> {
    const activeReorderPoints = await this.prisma.reorderPoint.findMany({
      where: { isActive: true, deletedAt: null },
      include: { branch: { select: { id: true, name: true } } },
    });

    let alertsCreated = 0;
    let notificationsSent = 0;

    for (const rp of activeReorderPoints) {
      const currentStock = await this.prisma.product.count({
        where: {
          brand: rp.brand,
          model: rp.model,
          ...(rp.storage ? { storage: rp.storage } : {}),
          category: rp.category,
          branchId: rp.branchId,
          status: 'IN_STOCK',
          deletedAt: null,
        },
      });

      if (currentStock <= rp.minQuantity) {
        // Check if there's already an active alert for this reorder point
        const existingAlert = await this.prisma.stockAlert.findFirst({
          where: {
            reorderPointId: rp.id,
            status: 'ACTIVE',
          },
        });

        if (!existingAlert) {
          // Create new alert
          await this.prisma.stockAlert.create({
            data: {
              reorderPointId: rp.id,
              brand: rp.brand,
              model: rp.model,
              storage: rp.storage,
              category: rp.category as string,
              branchId: rp.branchId,
              currentStock,
              minQuantity: rp.minQuantity,
              reorderQuantity: rp.reorderQuantity,
              status: 'ACTIVE',
            },
          });
          alertsCreated++;

          // Send notifications to Owner + Branch Manager
          const productDesc = [rp.brand, rp.model, rp.storage].filter(Boolean).join(' ');
          const message = `แจ้งเตือน Stock ต่ำ\nสินค้า: ${productDesc}\nสาขา: ${rp.branch.name}\nคงเหลือ: ${currentStock} เครื่อง (ขั้นต่ำ: ${rp.minQuantity})\nแนะนำสั่ง: ${rp.reorderQuantity} เครื่อง\nกรุณาสร้าง PO สั่งซื้อ`;

          // Notify Owner(s) via IN_APP
          const owners = await this.prisma.user.findMany({
            where: { role: 'OWNER', isActive: true, deletedAt: null },
            select: { email: true, name: true },
          });
          for (const owner of owners) {
            await this.sendAfterCommit({
              channel: 'IN_APP',
              recipient: owner.email,
              subject: `Stock ต่ำ: ${productDesc} (${rp.branch.name})`,
              message,
              relatedId: rp.id,
              category: NotificationCategory.STAFF,
            });
            notificationsSent++;
          }

          // Notify Branch Manager(s) via IN_APP + LINE
          const branchManagers = await this.prisma.user.findMany({
            where: {
              role: 'BRANCH_MANAGER',
              branchId: rp.branchId,
              isActive: true,
              deletedAt: null,
            },
            select: { email: true, name: true },
          });
          for (const manager of branchManagers) {
            await this.sendAfterCommit({
              channel: 'IN_APP',
              recipient: manager.email,
              subject: `Stock ต่ำ: ${productDesc}`,
              message,
              relatedId: rp.id,
              category: NotificationCategory.STAFF,
            });
            notificationsSent++;
          }

          // LINE พนักงาน (ก้อน 7 A16) — ผ่านท่อกลาง: เจ้าของ + ผจก.สาขานั้น ตามสวิตช์ stock.low · ซ้ำไม่เกินวันละครั้งต่อจุดสั่งซื้อ
          // (เดิมส่ง channel LINE ด้วยอีเมลของ OWNER = ไปไม่ถึงใคร)
          if (this.staffNotify) {
            try {
              // employee-access: under a managed domain transaction the LINE push must wait for the outer commit
              const payload = {
                title: `ของต่ำกว่าจุดสั่งซื้อซ้ำ: ${productDesc}`,
                lines: [
                  `สาขา ${rp.branch.name}`,
                  `เหลือ ${currentStock} เครื่อง (ขั้นต่ำ ${rp.minQuantity} · สั่งเพิ่ม ${rp.reorderQuantity})`,
                ],
                link: '/stock/alerts',
                branchId: rp.branchId,
                dedupeKey: rp.id,
              };
              const staffNotify = this.staffNotify;
              let r = { sent: 0 };
              if (currentDomainAccess())
                onDomainCommit(async () => {
                  await staffNotify.notify('stock.low', payload);
                });
              else r = await staffNotify.notify('stock.low', payload);
              notificationsSent += r.sent;
            } catch {
              // ท่อกลางไม่ throw อยู่แล้ว — ตาข่ายสุดท้าย
            }
          }
        }
      }
    }

    this.logger.log(
      `Stock check complete: ${alertsCreated} alerts created, ${notificationsSent} notifications sent`,
    );
    return { alertsCreated, notificationsSent };
  }

  // === Stock Alerts Management ===

  async getActiveAlerts(branchId?: string, page = 1, limit = 50) {
    const safeLimit = Math.min(limit, 100);
    const where: Record<string, unknown> = { status: 'ACTIVE' };
    if (branchId) where.branchId = branchId;

    const [data, total] = await Promise.all([
      this.prisma.stockAlert.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.stockAlert.count({ where }),
    ]);
    return { data, total, page, limit: safeLimit };
  }

  async getAllAlerts(filters: {
    inventoryScope?: StockInventoryScope;
    status?: string;
    branchId?: string;
    page?: number;
    limit?: number;
  }) {
    const where: Record<string, unknown> = { ...stockInventoryWhere(filters.inventoryScope) };
    if (filters.status) where.status = filters.status;
    if (filters.branchId) where.branchId = filters.branchId;

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 50));

    const [data, total] = await Promise.all([
      this.prisma.stockAlert.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.stockAlert.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async resolveAlert(alertId: string, poId?: string) {
    const alert = await this.prisma.stockAlert.findUnique({ where: { id: alertId } });
    if (!alert || alert.deletedAt) throw new NotFoundException('ไม่พบ Stock Alert');

    return this.prisma.stockAlert.update({
      where: { id: alertId },
      data: {
        status: poId ? 'PO_CREATED' : 'RESOLVED',
        poId: poId || null,
        resolvedAt: new Date(),
      },
    });
  }

  /**
   * Get low stock items for dashboard (สินค้าที่ต้องสั่ง)
   */
  async getLowStockDashboard(
    branchId?: string,
    page = 1,
    limit = 50,
    inventoryScope?: StockInventoryScope,
    actor?: { role: string; branchId?: string | null },
  ) {
    const safeLimit = Math.min(limit, 100);
    const where: Record<string, unknown> = {
      isActive: true,
      deletedAt: null,
      ...(inventoryScope ? stockInventoryWhere(inventoryScope) : {}),
    };
    if (branchId) where.branchId = branchId;

    const reorderPoints = await this.prisma.reorderPoint.findMany({
      where,
      include: { branch: { select: { id: true, name: true } } },
    });

    const lowStockItems: {
      reorderPointId: string;
      brand: string;
      model: string;
      storage: string | null;
      category: string;
      branch: { id: string; name: string };
      currentStock: number;
      minQuantity: number;
      reorderQuantity: number;
      hasActiveAlert: boolean;
    }[] = [];

    const ready = reorderPoints.length
      ? await this.prisma.product.groupBy({
          by: ['branchId', 'category', 'brand', 'model', 'storage'],
          where: {
            status: 'IN_STOCK',
            deletedAt: null,
            branchId: { in: [...new Set(reorderPoints.map((r) => r.branchId))] },
            ...stockInventoryWhere(inventoryScope),
          },
          _count: { _all: true },
        })
      : [];
    const key = (
      row: { branchId: string; category: string; brand: string; model: string },
      storage: string | null,
    ) => JSON.stringify([row.branchId, row.category, row.brand, row.model, storage]);
    const quantities = new Map<string, number>();
    for (const group of ready) {
      for (const storage of new Set([null, group.storage])) {
        const k = key(group, storage);
        quantities.set(k, (quantities.get(k) ?? 0) + group._count._all);
      }
    }
    const alerts = reorderPoints.length
      ? await this.prisma.stockAlert.findMany({
          where: {
            reorderPointId: { in: reorderPoints.map((r) => r.id) },
            status: 'ACTIVE',
            deletedAt: null,
          },
          select: { reorderPointId: true },
        })
      : [];
    const alerted = new Set(alerts.map((a) => a.reorderPointId));
    for (const rp of reorderPoints) {
      const currentStock = quantities.get(key(rp, rp.storage)) ?? 0;
      if (currentStock <= rp.minQuantity) {
        const hasActiveAlert = alerted.has(rp.id);
        lowStockItems.push({
          reorderPointId: rp.id,
          brand: rp.brand,
          model: rp.model,
          storage: rp.storage,
          category: rp.category as string,
          branch: rp.branch,
          currentStock,
          minQuantity: rp.minQuantity,
          reorderQuantity: rp.reorderQuantity,
          hasActiveAlert,
        });
      }
    }

    // Sort by urgency (lowest stock ratio first)
    lowStockItems.sort((a, b) => {
      const ratioA = a.minQuantity > 0 ? a.currentStock / a.minQuantity : 0;
      const ratioB = b.minQuantity > 0 ? b.currentStock / b.minQuantity : 0;
      return ratioA - ratioB || a.reorderPointId.localeCompare(b.reorderPointId);
    });

    const total = lowStockItems.length;
    const data = lowStockItems.slice((page - 1) * safeLimit, page * safeLimit);

    const permission = currentPermissionScope('purchase-orders.read');
    const canReadBranch = (id: string) =>
      !permission
        ? actor?.role === 'OWNER' || (actor?.role === 'BRANCH_MANAGER' && actor.branchId === id)
        : permission.tuples.some(
            (tuple) =>
              tuple.userId === permission.userId &&
              (tuple.scope === 'COMPANY' ||
                (tuple.scope === 'BRANCHES' && tuple.branchIds.includes(id))),
          );
    if (!inventoryScope)
      return {
        configuredCount: reorderPoints.length,
        totalLowStock: total,
        data,
        total,
        page,
        limit: safeLimit,
      };

    const visible = data.filter((row) => canReadBranch(row.branch.id));
    const warehouse = visible.length
      ? await findReceivingWarehouse(currentDomainAccess()?.client ?? this.basePrisma)
      : null;
    const sourceScope = permission ?? {
      permission: 'purchase-orders.read' as const,
      company: 'SHOP' as const,
      userId: 'legacy',
      tuples: [
        {
          userId: 'legacy',
          scope: actor?.role === 'OWNER' ? ('COMPANY' as const) : ('BRANCHES' as const),
          branchIds: actor?.branchId ? [actor.branchId] : [],
        },
      ],
    };
    const orders = visible.length
      ? await this.prisma.purchaseOrder.findMany({
          where: {
            AND: [purchaseOrderScopeWhere(sourceScope)],
            deletedAt: null,
            status: { in: ['DRAFT', 'APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED'] },
            items: {
              some: {
                deletedAt: null,
                OR: visible.map((row) => ({
                  ...(row.brand ? { brand: row.brand } : { OR: [{ brand: null }, { brand: '' }] }),
                  model: row.model,
                  category: row.category as ProductCategory,
                  ...(row.storage ? { storage: row.storage } : {}),
                })),
              },
            },
          },
          select: {
            poNumber: true,
            status: true,
            accessBranchId: true,
            expectedDate: true,
            items: {
              where: { deletedAt: null },
              select: {
                brand: true,
                model: true,
                storage: true,
                category: true,
                quantity: true,
                receivedQty: true,
              },
            },
          },
          orderBy: [{ expectedDate: 'asc' }, { poNumber: 'asc' }],
        })
      : [];
    const accessoryRules = data.filter((r) => r.category === 'ACCESSORY');
    const accessories = accessoryRules.length
      ? await this.prisma.product.findMany({
          where: {
            deletedAt: null,
            category: 'ACCESSORY',
            OR: accessoryRules.map((r) => ({
              branchId: r.branch.id,
              brand: r.brand,
              model: r.model,
            })),
          },
          distinct: ['branchId', 'brand', 'model', 'accessoryType', 'accessoryBrand', 'name'],
          select: {
            branchId: true,
            brand: true,
            model: true,
            name: true,
            accessoryType: true,
            accessoryBrand: true,
          },
        })
      : [];
    const withIncoming = data.map((row) => {
      const accessoryOptions = accessories
        .filter(
          (a) => a.branchId === row.branch.id && a.brand === row.brand && a.model === row.model,
        )
        .map((a) => ({
          name: a.name,
          accessoryType: a.accessoryType ?? '',
          accessoryBrand: a.accessoryBrand ?? '',
        }));
      if (!canReadBranch(row.branch.id))
        return {
          ...row,
          accessoryOptions,
          incoming: null,
          pendingApproval: null,
          orderedToWarehouse: null,
        };
      const lines = orders.flatMap((po) => {
        const remaining = po.items
          .filter(
            (i) =>
              (i.brand ?? '') === row.brand &&
              i.model === row.model &&
              i.category === row.category &&
              (!row.storage || i.storage === row.storage),
          )
          .reduce((sum, i) => sum + Math.max(0, i.quantity - i.receivedQty), 0);
        return remaining
          ? [
              {
                poNumber: po.poNumber,
                remaining,
                expectedDate: po.expectedDate,
                status: po.status,
                origin: po.accessBranchId,
              },
            ]
          : [];
      });
      const isWarehouse = warehouse?.id === row.branch.id;
      const display = (line: (typeof lines)[number]) => ({
        poNumber: line.poNumber,
        remaining: line.remaining,
        expectedDate: line.expectedDate,
      });
      return {
        ...row,
        accessoryOptions,
        incoming: isWarehouse ? lines.filter((l) => l.status !== 'DRAFT').map(display) : [],
        pendingApproval: lines
          .filter(
            (l) =>
              l.status === 'DRAFT' && (l.origin === row.branch.id || (isWarehouse && !l.origin)),
          )
          .map(display),
        orderedToWarehouse: isWarehouse
          ? []
          : lines.filter((l) => l.status !== 'DRAFT' && l.origin === row.branch.id).map(display),
      };
    });
    return {
      configuredCount: reorderPoints.length,
      totalLowStock: total,
      data: withIncoming,
      total,
      page,
      limit: safeLimit,
    };
  }
}
