import { bangkokDateRange } from '../../../utils/date.util';
import { BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateCreditCheckDto } from '../dto/credit-check.dto';
import { CreditCheckRiskService } from './credit-check-risk.service';
import { creditHistoryAccess, CreditHistoryActor } from './room-credit-access';
import { approvalHistoryInclude } from './credit-approval';
import { lockCreditCustomer } from './room-credit-history';
import { readIntFlag } from '../../../utils/config.util';
import {
  awaitingConfirmWhere,
  CREDIT_QUEUE_OVERDUE_DAYS_DEFAULT,
  CREDIT_QUEUE_OVERDUE_DAYS_KEY,
  CREDIT_QUEUE_OVERDUE_DAYS_MAX,
  CREDIT_QUEUE_OVERDUE_DAYS_MIN,
  loadAwaitingConfirmIds,
  NEEDS_DECISION,
  needsDecisionWhere,
  overdueCutoff,
} from './credit-queue';

/**
 * CRUD sub-service for credit-check. Plain class (NOT @Injectable) —
 * instantiated internally by the CreditCheckService facade. Depends on
 * CreditCheckRiskService for the background auto-score on create.
 *
 * Owns: findAll, findByContract, findByCustomer, findLatestByCustomer,
 * createForCustomer, create, updateWithAiFields.
 */
export class CreditCheckCrudService {
  private readonly logger = new Logger(CreditCheckCrudService.name);

  constructor(
    private prisma: PrismaService,
    private risk: CreditCheckRiskService,
  ) {}

  async findAll(filters: {
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
    startDate?: string;
    endDate?: string;
    branchId?: string;
    checkedById?: string;
  }, actor?: CreditHistoryActor) {
    // ชุด "รอยืนยันยอดผ่อน" ใช้ทั้งตัวกรองคิว ป้ายต่อแถว และตัวนับบนการ์ด (credit-queue.ts)
    const [awaitingIds, overdueDays] = await Promise.all([
      loadAwaitingConfirmIds(this.prisma),
      readIntFlag(
        this.prisma,
        CREDIT_QUEUE_OVERDUE_DAYS_KEY,
        CREDIT_QUEUE_OVERDUE_DAYS_DEFAULT,
        CREDIT_QUEUE_OVERDUE_DAYS_MIN,
        CREDIT_QUEUE_OVERDUE_DAYS_MAX,
      ),
    ]);
    const isQueue = filters.status === NEEDS_DECISION;

    const where: Record<string, unknown> = { deletedAt: null, ...creditHistoryAccess(actor) };
    // ใช้ AND ไม่ใช่ OR ระดับบน — creditHistoryAccess(actor) อาจมี OR ของตัวเองอยู่แล้ว (ไม่มี AND)
    if (isQueue) where.AND = [needsDecisionWhere(awaitingIds)];
    else if (filters.status) where.status = filters.status;
    if (filters.search) {
      where.customer = { name: { contains: filters.search, mode: 'insensitive' } };
    }
    if (filters.startDate !== undefined || filters.endDate !== undefined) {
      where.createdAt = bangkokDateRange(filters.startDate, filters.endDate);
    }
    if (filters.branchId) {
      where.customer = {
        ...((where.customer as Record<string, unknown>) || {}),
        contracts: { some: { branchId: filters.branchId } },
      };
    }
    if (filters.checkedById) where.checkedById = filters.checkedById;

    // การ์ดสรุปนับทุกสถานะ — หน้าคิวเปิดมาที่คิวงาน ถ้ากรองสถานะด้วย การ์ดอื่นจะเป็น 0 เสมอ
    const summaryWhere = { ...where };
    delete summaryWhere.status;
    delete summaryWhere.AND;
    const cardsWhere = summaryWhere as Prisma.CreditCheckWhereInput;

    const page = filters.page || 1;
    const limit = Math.min(filters.limit || 50, 200);

    const [rows, total, summaryData, awaitingConfirmCount, overdueCount] = await Promise.all([
      this.prisma.creditCheck.findMany({
        where,
        // คิวงานเรียงรายที่รอนานที่สุดก่อน — ตัวกรองอื่นเรียงใหม่ก่อนเหมือนเดิม
        orderBy: isQueue
          ? [{ createdAt: 'asc' }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, name: true, phone: true, salary: true, occupation: true } },
          contract: { select: { id: true, contractNumber: true } },
          checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
        },
      }),
      this.prisma.creditCheck.count({ where }),
      this.prisma.creditCheck.findMany({
        where: summaryWhere,
        select: { status: true, aiScore: true },
      }),
      this.prisma.creditCheck.count({ where: { AND: [cardsWhere, awaitingConfirmWhere(awaitingIds)] } }),
      this.prisma.creditCheck.count({
        where: {
          AND: [
            cardsWhere,
            needsDecisionWhere(awaitingIds),
            { createdAt: { lte: overdueCutoff(new Date(), overdueDays) } },
          ],
        },
      }),
    ]);
    const awaitingSet = new Set(awaitingIds);
    // เงื่อนไขเดียวกับ awaitingConfirmWhere — แถวที่ถูกตัดสิน/ผูกสัญญาหลังโหลดชุดเลขไม่ติดป้าย
    const data = rows.map((row) => ({
      ...row,
      awaitingConfirm: awaitingSet.has(row.id) && row.status === 'APPROVED' && !row.contractId,
    }));

    // Calculate summary stats
    const pendingAndReview = summaryData.filter((c) => c.status === 'PENDING' || c.status === 'MANUAL_REVIEW').length;
    const approved = summaryData.filter((c) => c.status === 'APPROVED').length;
    const rejected = summaryData.filter((c) => c.status === 'REJECTED').length;
    const scoredItems = summaryData.filter((c) => c.aiScore !== null);
    const avgScore = scoredItems.length > 0 ? Math.round(scoredItems.reduce((sum, c) => sum + (c.aiScore || 0), 0) / scoredItems.length) : null;

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      summary: {
        totalCount: total,
        pendingCount: pendingAndReview,
        approvedCount: approved,
        rejectedCount: rejected,
        avgScore,
        awaitingConfirmCount,
        overdueCount,
        overdueDays,
      },
    };
  }

  async findByContract(contractId: string, actor?: CreditHistoryActor) {
    const creditCheck = await this.prisma.creditCheck.findUnique({
      where: actor ? { contractId, AND: creditHistoryAccess(actor) } : { contractId },
      include: {
        customer: { select: { id: true, name: true, phone: true, salary: true, occupation: true } },
        checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
      },
    });
    if (creditCheck?.deletedAt) return null;
    return creditCheck;
  }

  // === Customer-level credit check (ไม่ต้องมีสัญญา) ===
  async findByCustomer(customerId: string, actor?: CreditHistoryActor) {
    return this.prisma.creditCheck.findMany({
      where: { customerId, deletedAt: null, ...creditHistoryAccess(actor) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        contract: { select: { id: true, contractNumber: true } },
        checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
      },
    });
  }

  async findLatestByCustomer(customerId: string, actor?: CreditHistoryActor) {
    const include = {
      customer: { select: { id: true, name: true, phone: true, salary: true, occupation: true } },
      checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
    };

    // Prefer the latest FULL check (real credit assessment: statement + AI
    // analysis + explicit manager decision) over PRE checks (preliminary
    // tier-based intake decisions). PRE checks are noise for contract gating —
    // a customer intake PRE=MANUAL_REVIEW shouldn't override an earlier
    // FULL=APPROVED that a manager signed off on.
    const latestFull = await this.prisma.creditCheck.findFirst({
      where: { customerId, deletedAt: null, checkType: 'FULL', ...creditHistoryAccess(actor) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include,
    });
    if (latestFull) return latestFull;

    // No FULL check yet — fall back to latest PRE (covers GOLD-tier
    // auto-approve via pre-check flow).
    return this.prisma.creditCheck.findFirst({
      where: { customerId, deletedAt: null, ...creditHistoryAccess(actor) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include,
    });
  }

  async createForCustomer(customerId: string, dto: CreateCreditCheckDto, _userId: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer || customer.deletedAt) throw new NotFoundException('ไม่พบลูกค้า');

    // Idempotency: if an identical submission just landed (double-click, retry
    // after slow network, two tabs), return the existing record instead of
    // creating a duplicate. Window is short (30s) so legitimate re-checks on
    // the same day are still allowed.
    const recentCutoff = new Date(Date.now() - 30_000);
    const recentDuplicate = await this.prisma.creditCheck.findFirst({
      where: {
        customerId,
        deletedAt: null,
        createdAt: { gte: recentCutoff },
        roomAnalysis: { is: null },
        bankName: dto.bankName ?? null,
        statementMonths: dto.statementMonths ?? 3,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        customer: { select: { id: true, name: true, phone: true, salary: true, occupation: true } },
        checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
      },
    });
    if (recentDuplicate) return recentDuplicate;

    const creditCheck = await this.prisma.$transaction(async tx => {
      await lockCreditCustomer(tx, customerId);
      return tx.creditCheck.create({
      data: {
        customerId,
        bankName: dto.bankName,
        statementFiles: dto.statementFiles,
        statementMonths: dto.statementMonths ?? 3,
        reviewNotes: dto.reviewNotes,
      },
      include: {
        customer: { select: { id: true, name: true, phone: true, salary: true, occupation: true } },
        checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
      },
      });
    });

    // Auto-calculate risk score in background (don't block creation)
    this.risk.calculateRiskScore(creditCheck.id)
      .then(async (result) => {
        await this.prisma.creditCheck.update({
          where: { id: creditCheck.id },
          data: {
            aiScore: result.score,
            aiSummary: `คะแนนอัตโนมัติ: ${result.score}/100 (${result.riskLevel})`,
            aiRecommendation: result.recommendation,
            aiAnalysis: { autoScore: true, factors: result.factors },
          },
        });
      })
      .catch((err) => this.logger.warn(`Auto-score failed for ${creditCheck.id}: ${err.message}`));

    return creditCheck;
  }

  async create(contractId: string, dto: CreateCreditCheckDto, _userId: string) {
    const contract = await this.prisma.contract.findUnique({
      where: { id: contractId },
      include: { customer: true },
    });
    if (!contract || contract.deletedAt) throw new NotFoundException('ไม่พบสัญญา');

    // Check if credit check already exists
    const existing = await this.prisma.creditCheck.findUnique({ where: { contractId } });
    if (existing) {
      if ((existing.aiAnalysis as Record<string, unknown> | null)?.source === 'chat-statement') {
        throw new BadRequestException('ผลสเตทเม้นจากแชทต้องวิเคราะห์ใหม่จากห้องต้นทาง');
      }
      // Update existing
      return this.prisma.creditCheck.update({
        where: { contractId },
        data: {
          bankName: dto.bankName,
          statementFiles: dto.statementFiles,
          statementMonths: dto.statementMonths ?? 3,
          status: 'PENDING',
          aiAnalysis: Prisma.JsonNull,
          aiScore: null,
          aiSummary: null,
          aiRecommendation: null,
        },
        include: {
          customer: { select: { id: true, name: true, phone: true, salary: true, occupation: true } },
          checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
        },
      });
    }

    const creditCheck = await this.prisma.$transaction(async tx => {
      await lockCreditCustomer(tx, contract.customerId);
      return tx.creditCheck.create({
      data: {
        contractId,
        customerId: contract.customerId,
        bankName: dto.bankName,
        statementFiles: dto.statementFiles,
        statementMonths: dto.statementMonths ?? 3,
      },
      include: {
        customer: { select: { id: true, name: true, phone: true, salary: true, occupation: true } },
        checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
      },
      });
    });

    // Auto-calculate risk score in background (don't block creation)
    this.risk.calculateRiskScore(creditCheck.id)
      .then(async (result) => {
        await this.prisma.creditCheck.update({
          where: { id: creditCheck.id },
          data: {
            aiScore: result.score,
            aiSummary: `คะแนนอัตโนมัติ: ${result.score}/100 (${result.riskLevel})`,
            aiRecommendation: result.recommendation,
            aiAnalysis: { autoScore: true, factors: result.factors },
          },
        });
      })
      .catch((err) => this.logger.warn(`Auto-score failed for ${creditCheck.id}: ${err.message}`));

    return creditCheck;
  }

  // === Update Credit Check with AI fields ===
  async updateWithAiFields(creditCheckId: string, data: {
    salaryVerified?: number;
    employerName?: string;
    salaryPayDay?: number;
    salarySlipFiles?: string[];
    statementBankName?: string;
    statementAvgIncome?: number;
    statementAvgExpense?: number;
    statementAvgBalance?: number;
  }) {
    const creditCheck = await this.prisma.creditCheck.findUnique({
      where: { id: creditCheckId },
      select: { id: true, deletedAt: true, customerId: true, aiAnalysis: true },
    });
    if (!creditCheck || creditCheck.deletedAt) {
      throw new NotFoundException('ไม่พบข้อมูลตรวจสอบเครดิต');
    }

    const updateData: Record<string, unknown> = {};
    if ((creditCheck.aiAnalysis as Record<string, unknown> | null)?.source === 'chat-statement') {
      throw new BadRequestException('ผลสเตทเม้นจากแชทต้องวิเคราะห์ใหม่จากห้องต้นทาง');
    }
    if (data.salaryVerified != null) updateData.salaryVerified = data.salaryVerified;
    if (data.employerName != null) updateData.employerName = data.employerName;
    if (data.salaryPayDay != null) updateData.salaryPayDay = data.salaryPayDay;
    if (data.salarySlipFiles != null) updateData.salarySlipFiles = data.salarySlipFiles;
    if (data.statementBankName != null) updateData.statementBankName = data.statementBankName;
    if (data.statementAvgIncome != null) updateData.statementAvgIncome = data.statementAvgIncome;
    if (data.statementAvgExpense != null) updateData.statementAvgExpense = data.statementAvgExpense;
    if (data.statementAvgBalance != null) updateData.statementAvgBalance = data.statementAvgBalance;

    const updated = await this.prisma.creditCheck.update({
      where: { id: creditCheckId },
      data: updateData,
      include: {
        customer: { select: { id: true, name: true, phone: true, salary: true, occupation: true } },
        checkedBy: { select: { id: true, name: true, nickname: true } },
          approvals: approvalHistoryInclude,
      },
    });

    // Also update customer.salaryPayDay if provided
    if (data.salaryPayDay != null) {
      await this.prisma.customer.update({
        where: { id: creditCheck.customerId },
        data: { salaryPayDay: data.salaryPayDay },
      });
    }

    return updated;
  }
}
