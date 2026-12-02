import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  OwnerBranchSales,
  OwnerEmployeeSales,
  OwnerPeriod,
  OwnerHomeShop,
  OwnerWorkItem,
} from '@installment/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { bangkokDateString, bangkokStartOfDay } from '../../utils/date.util';
import { purchaseOrderScopeWhere } from '../employee-access/access-procurement-scope';
import { completedSaleSql } from '../sales/services/completed-sale-policy';
import { SUPPLIER_PAYABLE_ACCOUNTS } from '../purchase-orders/services/supplier-payment.util';
import {
  countDeviceEvents,
  ownerPeriods,
  periodWindowsSql,
  type DevicePeriods,
} from './owner-device-periods';
import { readSection } from './owner-section';

export const deviceInSale = Prisma.sql`(p.id = s.product_id OR p.id = ANY(s.bundle_product_ids))
  AND p.category IN ('PHONE_NEW','PHONE_USED','TABLET')`;
const shopBranch = { deletedAt: null, company: { companyCode: 'SHOP', deletedAt: null } };
const DAY_MS = 86_400_000;
function branchNames(rows: { branch: { name: string } | null }[]) {
  return [...new Set(rows.flatMap((row) => (row.branch ? [row.branch.name] : [])))].sort((a, b) =>
    a.localeCompare(b, 'th'),
  );
}

type Money = Prisma.Decimal;
type SalesRow = {
  byEmployee: boolean;
  period: OwnerPeriod;
  id: string;
  name: string;
  /** เฉพาะแถวพนักงาน (byEmployee) — แถวสาขาเป็น null */
  nickname: string | null;
  sales: Money;
  units: bigint;
  bills: bigint;
  known: bigint;
  profit: Money | null;
};

@Injectable()
export class OwnerShopService {
  constructor(private readonly db: PrismaService) {}

  async read(actorId: string, bothCompanies: boolean, now: Date): Promise<OwnerHomeShop> {
    const [salesReport, cashVariance, poApproval, stockApproval, payables] = await Promise.all([
      readSection('ยอดขายตามสาขาและพนักงาน', () => this.salesByBranchAndEmployee(now)),
      readSection('ผลต่างเงินสด', () => this.cashVariance(now)),
      readSection('ใบสั่งซื้อรออนุมัติ', () => this.poApproval(actorId, bothCompanies, now)),
      readSection('ใบปรับสต๊อกรออนุมัติ', async () => {
        const rows = await this.db.stockAdjustment.findMany({
          select: { branch: { select: { name: true } } },
          where: {
            branch: shopBranch,
            deletedAt: null,
            status: 'PENDING_APPROVAL',
            createdAt: { lte: now },
          },
        });
        return {
          count: rows.length,
          branchNames: branchNames(rows),
          label: 'ใบปรับสต๊อกรออนุมัติ',
          amount: null,
          href: '/stock/adjustments?zone=shop&status=PENDING_APPROVAL',
        };
      }),
      readSection('เจ้าหนี้ครบกำหนด', () => this.payables(now)),
    ]);
    const branches =
      salesReport.status === 'ready'
        ? { status: 'ready' as const, data: salesReport.data.branches }
        : salesReport;
    const sales =
      salesReport.status === 'ready'
        ? {
            status: 'ready' as const,
            data: {
              employees: salesReport.data.employeesByPeriod.today,
              employeesByPeriod: salesReport.data.employeesByPeriod,
              amount: salesReport.data.branches
                .reduce((sum, row) => sum.plus(row.sales), new Prisma.Decimal(0))
                .toNumber(),
              units: salesReport.data.branches.reduce((sum, row) => sum + row.units, 0),
            },
          }
        : salesReport;
    return { sales, branches, cashVariance, poApproval, stockApproval, payables };
  }

  soldDevices(periods: DevicePeriods) {
    return countDeviceEvents(
      this.db,
      periods,
      Prisma.sql`
      SELECT s.created_at AS at, 1 AS units
      FROM sales s JOIN branches b ON b.id = s.branch_id
      JOIN company_info c ON c.id = b.company_id
      LEFT JOIN contracts k ON k.id = s.contract_id
      JOIN products p ON ${deviceInSale}
      WHERE c.company_code = 'SHOP' AND c.deleted_at IS NULL AND b.deleted_at IS NULL
        AND s.deleted_at IS NULL AND ${completedSaleSql}
        AND s.created_at BETWEEN ${periods.previousMonth.start.toISOString()}::timestamp AND ${periods.today.end.toISOString()}::timestamp
    `,
    );
  }

  private async salesByBranchAndEmployee(now: Date) {
    const periods = ownerPeriods(now);
    const rows = await this.db.$queryRaw<SalesRow[]>`
      WITH windows(period, lo, hi) AS (VALUES ${periodWindowsSql(periods)}), eligible AS MATERIALIZED (
        SELECT s.id, s.created_at, s.branch_id, s.salesperson_id, s.net_amount + s.shop_sale_adjustment AS net_amount,
          cost.main_product_cost + CASE WHEN cardinality(s.bundle_product_ids) = 0 THEN 0 ELSE cost.gift_cost END AS sale_cost,
          (SELECT count(*) FROM products p
           WHERE ${deviceInSale}) AS units
        FROM sales s
        LEFT JOIN contracts k ON k.id = s.contract_id
        LEFT JOIN sale_cost_snapshots cost ON cost.sale_id = s.id
        WHERE s.deleted_at IS NULL AND s.created_at >= ${periods.previousMonth.start.toISOString()}::timestamp
          AND s.created_at <= ${now.toISOString()}::timestamp AND ${completedSaleSql}
      )
      SELECT w.period, GROUPING(b.id) = 1 AS "byEmployee",
        CASE WHEN GROUPING(b.id) = 0 THEN b.id ELSE u.id END AS id,
        CASE WHEN GROUPING(b.id) = 0 THEN b.name
          WHEN u.is_system_user THEN 'บัญชีระบบ · ' || u.name ELSE u.name END AS name,
        CASE WHEN GROUPING(b.id) = 0 THEN NULL ELSE u.nickname END AS nickname,
        COALESCE(SUM(e.net_amount),0) AS sales,
        COALESCE(SUM(e.units),0)::bigint AS units, COUNT(e.id) AS bills,
        COUNT(e.sale_cost) AS known, SUM(e.net_amount-e.sale_cost) AS profit
      FROM branches b JOIN company_info c ON c.id = b.company_id
      CROSS JOIN windows w
      LEFT JOIN eligible e ON e.branch_id = b.id AND e.created_at BETWEEN w.lo AND w.hi
      LEFT JOIN users u ON u.id = e.salesperson_id
      WHERE c.company_code='SHOP' AND c.deleted_at IS NULL AND b.deleted_at IS NULL
        AND (b.is_active OR e.id IS NOT NULL)
      GROUP BY w.period, GROUPING SETS ((b.id, b.name), (u.id, u.name, u.nickname, u.is_system_user))
      HAVING (GROUPING(b.id) = 0 AND w.period = 'today') OR (GROUPING(b.id) = 1 AND COUNT(e.id) > 0)
      ORDER BY "byEmployee", CASE WHEN GROUPING(b.id) = 1 THEN SUM(e.net_amount) END DESC,
        CASE WHEN GROUPING(b.id) = 1 THEN SUM(e.units) END DESC, name, id`;
    const branches: OwnerBranchSales[] = rows
      .filter((row) => !row.byEmployee)
      .map((row) => ({
        id: row.id,
        name: row.name,
        sales: Number(row.sales),
        units: Number(row.units),
        bills: Number(row.bills),
        known: Number(row.known),
        profit: row.profit === null ? null : Number(row.profit),
      }));
    const employeesByPeriod: Record<OwnerPeriod, OwnerEmployeeSales[]> = {
      today: [],
      monthToDate: [],
      previousToDate: [],
      previousMonth: [],
    };
    for (const row of rows) {
      if (row.byEmployee)
        employeesByPeriod[row.period].push({
          id: row.id,
          name: row.name,
          nickname: row.nickname ?? null,
          amount: Number(row.sales),
          units: Number(row.units),
        });
    }
    return { branches, employeesByPeriod };
  }

  private async cashVariance(now: Date): Promise<OwnerWorkItem> {
    const rows = await this.db.shopCashClose.findMany({
      where: {
        branch: shopBranch,
        status: 'PENDING_CONFIRM',
        varianceAmount: { not: 0 },
        countedAt: { lte: now },
      },
      orderBy: { countedAt: 'asc' },
      select: {
        countedAt: true,
        branchId: true,
        varianceAmount: true,
        branch: { select: { name: true } },
      },
    });
    return {
      label: 'ยอดปิดลิ้นชักขาดเกินรอยืนยัน',
      count: rows.length,
      branchNames: branchNames(rows),
      documents: rows.map((row) => {
        const date = bangkokDateString(row.countedAt);
        return {
          label: row.branch.name + ' · ' + date,
          href:
            '/shop/daily-cash?' +
            new URLSearchParams({ zone: 'shop', date, branchId: row.branchId }),
        };
      }),
      amount: rows
        .reduce((sum, row) => sum.plus(row.varianceAmount.abs()), new Prisma.Decimal(0))
        .toNumber(),
      href: '/shop/daily-cash?zone=shop',
    };
  }

  private async poApproval(
    actorId: string,
    bothCompanies: boolean,
    now: Date,
  ): Promise<OwnerWorkItem> {
    // Historical drafts predate recorded origins. Only a cross-company owner may include them.
    const scope: Prisma.PurchaseOrderWhereInput = bothCompanies
      ? { OR: [{ accessCompanyCode: 'SHOP' }, { accessCompanyCode: null }] }
      : purchaseOrderScopeWhere({
          company: 'SHOP',
          userId: actorId,
          permission: 'owner-overview.read',
          tuples: [{ userId: actorId, scope: 'COMPANY', branchIds: [] }],
        });
    const rows = await this.db.purchaseOrder.findMany({
      where: { AND: [scope, { status: 'DRAFT', deletedAt: null, createdAt: { lte: now } }] },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        poNumber: true,
        netAmount: true,
        accessBranch: { select: { name: true } },
      },
    });
    return {
      label: 'ใบสั่งซื้อรออนุมัติ',
      count: rows.length,
      branchNames: branchNames(rows.map((row) => ({ branch: row.accessBranch }))),
      documents: rows.map((row) => ({
        label: row.poNumber,
        href: '/purchase-orders?zone=shop&poId=' + encodeURIComponent(row.id),
      })),
      amount: rows.reduce((sum, row) => sum.plus(row.netAmount), new Prisma.Decimal(0)).toNumber(),
      href: '/purchase-orders?zone=shop&status=DRAFT',
    };
  }

  private async payables(now: Date) {
    const start = bangkokStartOfDay(now);
    const due = await this.db.$queryRaw<
      { id: string; number: string; dueDate: Date; amount: Money }[]
    >`
        SELECT po.id, po.po_number AS number, po.due_date AS "dueDate", SUM(l.credit-l.debit) AS amount
        FROM purchase_orders po
        JOIN journal_entries j ON j.metadata->>'poId'=po.id AND j.metadata->>'flow' IN ('shop-goods-receiving','shop-supplier-payment')
        JOIN company_info c ON c.id=j.company_id AND c.company_code='SHOP' AND c.deleted_at IS NULL
        JOIN journal_lines l ON l.journal_entry_id=j.id
        WHERE po.deleted_at IS NULL AND (po.access_company_code='SHOP' OR po.access_company_code IS NULL)
          AND po.status <> 'CANCELLED' AND po.due_date >= ${start.toISOString()}::timestamp AND po.due_date < ${new Date(+start + 7 * DAY_MS).toISOString()}::timestamp
          AND j.deleted_at IS NULL AND j.entry_date<=${now.toISOString()}::timestamp AND j.status='POSTED' AND l.deleted_at IS NULL
          AND l.account_code IN (${Prisma.join(SUPPLIER_PAYABLE_ACCOUNTS)})
        GROUP BY po.id HAVING SUM(l.credit-l.debit)>0 ORDER BY po.due_date,po.po_number`;
    return {
      rows: due.map((row) => ({
        ...row,
        dueDate: row.dueDate.toISOString(),
        amount: Number(row.amount),
      })),
      count: due.length,
      amount: due.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0)).toNumber(),
    };
  }

  async financeWork(now: Date): Promise<OwnerWorkItem> {
    const openContract: Prisma.ContractWhereInput = {
      deletedAt: null,
      status: { in: ['ACTIVE', 'OVERDUE', 'DEFAULT'] },
      product: { ownedBy: { companyCode: 'FINANCE', deletedAt: null } },
      payments: {
        some: {
          deletedAt: null,
          dueDate: { lt: bangkokStartOfDay(now) },
          status: { in: ['OVERDUE', 'PARTIALLY_PAID', 'PENDING'] },
        },
      },
    };
    const logs = await this.db.callLog.findMany({
      where: {
        deletedAt: null,
        contract: openContract,
        result: 'PROMISED',
        canceledAt: null,
        keptAt: null,
        supersededAt: null,
        OR: [
          { slots: { some: { brokenAt: { lte: now }, keptAt: null } } },
          { slots: { none: {} }, brokenAt: { lte: now } },
        ],
      },
      select: {
        id: true,
        contract: { select: { branch: { select: { name: true } } } },
        settlementAmount: true,
        slots: {
          select: { brokenAt: true, keptAt: true, paidAmount: true, settlementAmount: true },
        },
      },
    });
    let count = 0;
    let amount = new Prisma.Decimal(0);
    for (const row of logs) {
      if (!row.slots.length) {
        count++;
        amount = amount.plus(row.settlementAmount ?? 0);
        continue;
      }
      for (const slot of row.slots) {
        if (
          slot.brokenAt &&
          slot.brokenAt <= now &&
          !slot.keptAt &&
          slot.settlementAmount.gt(slot.paidAmount)
        ) {
          count++;
          amount = amount.plus(slot.settlementAmount.minus(slot.paidAmount));
        }
      }
    }
    return {
      label: 'นัดชำระที่ผิดนัด',
      count,
      amount: amount.toNumber(),
      branchNames: branchNames(logs.map((log) => log.contract)),
      href: '/collections?zone=fin&tab=promise',
    };
  }
}
