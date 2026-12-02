import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, ForbiddenException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ContractsService } from './contracts.service';
import { PrismaService } from '../../prisma/prisma.service';
import { TestModeService } from '../test-mode/test-mode.service';
import { AuditService } from '../audit/audit.service';
import { ShopDownPaymentTemplate } from '../journal/cpa-templates/shop-down-payment.template';
import { ShopDownPaymentReversalTemplate } from '../journal/cpa-templates/shop-down-payment-reversal.template';
import { ShopAccountResolver } from '../journal/shop-account-resolver.service';
import * as creditApproval from '../credit-check/services/credit-approval';
import { CustomerBlacklistService } from '../customers/customer-blacklist.service';

/**
 * ContractsService unit tests.
 *
 * All external utilities (installment calc, config, sequence, validation) are
 * mocked so tests exercise only ContractsService business logic.
 *
 * Coverage:
 *  - findAll   : soft-delete filter, status/branch/search filters, pagination, summary block
 *  - findOne   : not-found, soft-deleted, branch-access enforcement
 *  - create    : product guards, IMEI guard, down-payment bounds, totalMonths range,
 *                credit-check requirement, product reservation, payment schedule creation
 *  - update    : workflow-status guard, creator-only guard, financial-change-after-payment guard
 *  - softDelete: ACTIVE guard, signature guard, success path
 */

// ─── module-level mocks ───────────────────────────────────────────────────────

jest.mock('../../utils/installment.util', () => ({
  calculateInstallment: jest.fn().mockReturnValue({
    principal: 18000,
    interestTotal: 1728,
    storeCommission: 1800,
    vatAmount: 226.08,
    financedAmount: 21754.08,
    monthlyPayment: 1813,
  }),
  calculateInstallmentWithInterest: jest.fn().mockReturnValue({
    principal: 18000,
    interestTotal: 1728,
    storeCommission: 1800,
    vatAmount: 226.08,
    financedAmount: 21754.08,
    monthlyPayment: 1813,
  }),
  roundBaht: jest.fn().mockImplementation((v: number) => Math.round(v * 100) / 100),
  generatePaymentSchedule: jest.fn().mockReturnValue([
    { contractId: 'contract-1', installmentNo: 1, amountDue: 1813, dueDate: new Date(), status: 'PENDING' },
  ]),
}));

jest.mock('../../utils/get-rate-for-months.util', () => ({
  getRateForMonths: jest.fn().mockResolvedValue(0.96),
}));

jest.mock('../../utils/config.util', () => ({
  ...jest.requireActual('../../utils/config.util'),
  loadInstallmentConfig: jest.fn().mockResolvedValue({
    interestRate: 0.08,
    minDownPaymentPct: 0.15,
    minInstallmentMonths: 6,
    maxInstallmentMonths: 12,
    storeCommissionPct: 0.10,
    vatPct: 0.07,
  }),
  resolveInstallmentParams: jest.fn().mockReturnValue({
    interestRate: 0.08,
    minDownPaymentPct: 0.15,
    minInstallmentMonths: 6,
    maxInstallmentMonths: 12,
    storeCommissionPct: 0.10,
    vatPct: 0.07,
  }),
  resolveFinanceVat: jest.fn().mockResolvedValue({ vatPct: 0.07, source: 'FINANCE_COMPANY' }),
}));

jest.mock('../../utils/sequence.util', () => ({
  generateContractNumber: jest.fn().mockResolvedValue('BC-2026-TEST-001'),
  generateSaleNumber: jest.fn().mockResolvedValue('SL000001'),
}));

jest.mock('../../utils/validation.util', () => ({
  ...jest.requireActual('../../utils/validation.util'),
  validateIMEI: jest.fn().mockReturnValue(true),
  validateThaiPhone: jest.fn().mockReturnValue(true),
  checkAgeEligibility: jest.fn().mockReturnValue({ eligible: true, requiresGuardian: false }),
  validateAddress: jest.fn().mockReturnValue(true),
  checkRequiredContractFields: jest.fn().mockReturnValue([]),
  checkRequiredDocuments: jest.fn().mockReturnValue({ complete: true, checklist: [] }),
  checkRequiredSignatures: jest.fn().mockReturnValue({ complete: true, checklist: [] }),
}));

// ─── test suite ──────────────────────────────────────────────────────────────

describe('ContractsService', () => {
  let service: ContractsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  let testModeMock: { isEnabled: jest.Mock };
  let auditMock: { log: jest.Mock };

  // ─── fixtures ──────────────────────────────────────────────────────────────

  const mockProduct = {
    id: 'product-1', branchId: 'branch-1', wasPreviouslyDamaged: false, po: null,
    name: 'iPhone 15',
    brand: 'Apple',
    model: 'iPhone 15',
    category: 'SMARTPHONE',
    status: 'IN_STOCK',
    imeiSerial: '123456789012345',
    costPrice: new Prisma.Decimal(20000),
    deletedAt: null,
    prices: [],
  };

  const mockInterestConfig = {
    id: 'ic-1',
    isActive: true,
    deletedAt: null,
    productCategories: ['SMARTPHONE'],
    interestRate: new Prisma.Decimal(0.08),
    minDownPaymentPct: new Prisma.Decimal(0.15),
    storeCommissionPct: new Prisma.Decimal(0.10),
    vatPct: new Prisma.Decimal(0.07),
    minInstallmentMonths: 6,
    maxInstallmentMonths: 12,
  };

  const mockCustomer = {
    id: 'customer-1',
    name: 'สมชาย ใจดี',
    phone: '0891234567',
    nationalId: '1234567890123',
    prefix: 'นาย',
    nickname: null,
    phoneSecondary: null,
    email: null,
    lineIdFinance: null,
    lineIdShop: null,
    occupation: null,
    salary: null,
    workplace: null,
    addressIdCard: 'กรุงเทพ',
    addressCurrent: 'กรุงเทพ',
    addressWork: null,
    references: [],
    birthDate: null,
    facebookLink: null,
    facebookName: null,
    googleMapLink: null,
    guardianName: null,
    deletedAt: null,
  };

  const mockContract = {
    id: 'contract-1',
    contractNumber: 'BC-2026-001',
    customerId: 'customer-1',
    productId: 'product-1',
    branchId: 'branch-1',
    salespersonId: 'user-1',
    status: 'DRAFT',
    workflowStatus: 'CREATING',
    sellingPrice: new Prisma.Decimal(20000),
    downPayment: new Prisma.Decimal(3000), // exactly 15% — satisfies minDownPaymentPct=0.15
    totalMonths: 12,
    interestRate: new Prisma.Decimal(0.08),
    interestTotal: new Prisma.Decimal(1728),
    financedAmount: new Prisma.Decimal(21754.08),
    storeCommission: new Prisma.Decimal(1800),
    vatAmount: new Prisma.Decimal(226.08),
    vatPct: new Prisma.Decimal(0.07),
    monthlyPayment: new Prisma.Decimal(1813),
    paymentDueDay: 5,
    interestConfigId: 'ic-1',
    notes: null,
    deletedAt: null,
    pdpaConsentId: null,
    planType: 'STORE_DIRECT',
    customer: mockCustomer,
    product: { ...mockProduct, prices: [] },
    branch: { id: 'branch-1', name: 'สาขาลาดพร้าว' },
    salesperson: { id: 'user-1', name: 'พนักงาน 1' },
    reviewedBy: null,
    interestConfig: mockInterestConfig,
    payments: [],
    signatures: [],
    eDocuments: [],
    contractDocuments: [],
    creditCheck: null,
  };

  // ─── base transaction mock — executes callback with prisma itself ───────────
  const makeTxMock = (overrides: Record<string, unknown> = {}) =>
    jest.fn().mockImplementation(async (fnOrArray: unknown) => {
      if (typeof fnOrArray === 'function') {
        return fnOrArray({ ...prisma, ...overrides });
      }
      return Promise.all(fnOrArray as Promise<unknown>[]);
    });

  // ─── beforeEach ────────────────────────────────────────────────────────────

  beforeEach(async () => {
    jest.spyOn(creditApproval, 'claimCreditApproval').mockResolvedValue({ id: 'approved-cap' } as never);
    jest.spyOn(creditApproval, 'assertContractCreditApproval').mockResolvedValue({ id: 'approved-cap' } as never);

    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      // ค่าคอมพนักงานขาย: สร้างตอนเปิดใช้สัญญา / เรียกคืนตอนยกเลิกสัญญา (2026-09-20) — ค่าเริ่มต้น = ไม่มีค่าคอม
      salesCommission: {
        findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'cm-1' }),
        findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      commissionRule: { findFirst: jest.fn().mockResolvedValue(null) },
      commissionPayout: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      // approveCancellation voids the contract's live INSTALLMENT sale rows (2026-09-20) — default = none
      sale: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      financeReceivable: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      product: {
        findUnique: jest.fn().mockResolvedValue(mockProduct),
        // Phase 5 fix round 1 [Important 3]: re-check ใน tx ใช้ findFirst (+ deletedAt: null)
        findFirst: jest.fn(async () => prisma.product.findUnique()),
        update: jest.fn().mockResolvedValue({ ...mockProduct, status: 'RESERVED' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      // approveCancellation → reopenRepossessionOnUnsale (2026-09-05): เครื่องปกติ = 0 แถว
      repossession: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      // #1679: ลบร่างเช็คใบจอง PAID ที่ล็อกเครื่องก่อนปลดจอง — ค่าเริ่มต้น = ไม่มีใบจองล็อก
      booking: { findFirst: jest.fn().mockResolvedValue(null) },
      productReservation: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      interestConfig: {
        findFirst: jest.fn().mockResolvedValue(mockInterestConfig),
        findUnique: jest.fn().mockResolvedValue(mockInterestConfig),
      },
      // #22: GET /contracts/:id แทน interestConfig.vatPct ด้วย VAT ของบริษัท FINANCE
      companyInfo: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ vatRegistered: true, vatRate: new Prisma.Decimal('0.07') }),
      },
      contract: {
        findMany: jest.fn().mockResolvedValue([mockContract]),
        findUnique: jest.fn().mockResolvedValue(mockContract),
        findUniqueOrThrow: jest.fn(async () => prisma.contract.findUnique()),
        count: jest.fn().mockResolvedValue(1),
        aggregate: jest.fn().mockResolvedValue({ _sum: { sellingPrice: new Prisma.Decimal(20000) } }),
        create: jest.fn().mockResolvedValue(mockContract),
        update: jest.fn().mockResolvedValue(mockContract),
      },
      payment: {
        createMany: jest.fn().mockResolvedValue({ count: 12 }),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      creditCheck: {
        findFirst: jest.fn().mockResolvedValue({ id: 'cc-1', status: 'APPROVED', contractId: null }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      kycVerification: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      customer: {
        findUnique: jest.fn().mockResolvedValue(mockCustomer),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ role: 'SALES', branchId: 'branch-1' }),
      },
      systemConfig: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      signature: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
      journalEntry: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      // สมุดเงินหน้าร้าน (shop_tenders, 2026-09-20): create() ที่มีเงินดาวน์เขียนแถว IN ผ่าน ShopTenderRecorder
      // (สร้าง inline ใน ContractLifecycleService — ใช้ tx ตัวเดียวกับสัญญา) · softDelete อ่านแถว IN เพื่อเขียนแถวคืนเงิน.
      // recorder ใช้ ShopAccountResolver ตัวจริงของมันเอง (ไม่ใช่ mock ที่ inject ให้ service) ⇒ tender เงินสดอ่าน
      // ลิ้นชักของสาขา (select shopCashAccountCode) จาก tx; ผู้อ่าน branch รายอื่นได้ null ตามเดิม
      shopTender: {
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      branch: {
        findUnique: jest.fn(async (args: { select?: { shopCashAccountCode?: boolean } }) =>
          args?.select?.shopCashAccountCode ? { shopCashAccountCode: 'S11-1102' } : null),
      },
      $transaction: makeTxMock(),
    };

    // Default: test-mode OFF (existing/production behavior).
    testModeMock = { isEnabled: jest.fn().mockResolvedValue(false) };
    auditMock = { log: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContractsService,
        { provide: PrismaService, useValue: prisma },
        { provide: TestModeService, useValue: testModeMock },
        { provide: AuditService, useValue: auditMock },
        { provide: ShopDownPaymentTemplate, useValue: { execute: jest.fn().mockResolvedValue({ entryNo: 'JE-001', journalEntryId: 'je-1' }) } },
        { provide: ShopDownPaymentReversalTemplate, useValue: { execute: jest.fn().mockResolvedValue({ entryNo: 'JE-REV-001', journalEntryId: 'je-rev-1' }) } },
        { provide: ShopAccountResolver, useValue: { resolveBranchCashAccount: jest.fn().mockResolvedValue('S11-1102'), resolveInflowCashAccount: jest.fn().mockResolvedValue('S11-1102'), resolveProductAccounts: jest.fn() } },
        { provide: CustomerBlacklistService, useValue: { evaluate: jest.fn().mockResolvedValue({ level: 'NONE', reasons: [], checkedAt: 't' }), evaluateMany: jest.fn().mockResolvedValue({}) } }, // ก้อน 5 C3
      ],
    }).compile();

    service = module.get<ContractsService>(ContractsService);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // findAll
  // ─────────────────────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('always includes deletedAt: null to exclude soft-deleted contracts', async () => {
      await service.findAll({});
      const where = prisma.contract.findMany.mock.calls[0][0].where;
      expect(where.deletedAt).toBeNull();
    });

    it('filters by status when provided', async () => {
      await service.findAll({ status: 'ACTIVE' });
      const where = prisma.contract.findMany.mock.calls[0][0].where;
      expect(where.status).toBe('ACTIVE');
    });

    it('filters by branchId when provided', async () => {
      await service.findAll({ branchId: 'branch-99' });
      const where = prisma.contract.findMany.mock.calls[0][0].where;
      expect(where.branchId).toBe('branch-99');
    });

    it('builds OR search across contractNumber and customer name', async () => {
      await service.findAll({ search: 'สมชาย' });
      const where = prisma.contract.findMany.mock.calls[0][0].where;
      expect(where.OR).toBeDefined();
      expect(where.OR).toHaveLength(2);
    });

    it('applies date range filter when startDate + endDate are provided', async () => {
      await service.findAll({ startDate: '2026-01-01', endDate: '2026-01-31' });
      const where = prisma.contract.findMany.mock.calls[0][0].where;
      const createdAt = where.createdAt as Record<string, Date>;
      expect(createdAt.gte).toBeInstanceOf(Date);
      expect(createdAt.lt).toBeInstanceOf(Date);
    });

    it('defaults to page 1 and limit 50', async () => {
      await service.findAll({});
      const call = prisma.contract.findMany.mock.calls[0][0];
      expect(call.skip).toBe(0);
      expect(call.take).toBe(50);
    });

    it('caps limit at 200 regardless of what is passed', async () => {
      await service.findAll({ limit: 999 });
      const call = prisma.contract.findMany.mock.calls[0][0];
      expect(call.take).toBe(200);
    });

    it('returns a summary block alongside paginated data', async () => {
      prisma.contract.count
        .mockResolvedValueOnce(5)   // total
        .mockResolvedValueOnce(3)   // activeContracts
        .mockResolvedValueOnce(1);  // overdueContracts
      prisma.contract.aggregate.mockResolvedValue({
        _sum: { sellingPrice: new Prisma.Decimal(150000) },
      });

      const result = await service.findAll({});

      expect(result.summary.totalContracts).toBe(5);
      expect(result.summary.activeContracts).toBe(3);
      expect(result.summary.overdueContracts).toBe(1);
      expect(result.summary.portfolioValue).toBe(150000);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // findOne
  // ─────────────────────────────────────────────────────────────────────────────

  describe('findOne', () => {
    it('returns the contract when it exists', async () => {
      const result = await service.findOne('contract-1');
      expect(result.id).toBe('contract-1');
    });

    it('throws NotFoundException when contract does not exist', async () => {
      prisma.contract.findUnique.mockResolvedValue(null);
      await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFoundException when contract is soft-deleted', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        deletedAt: new Date(),
      });
      await expect(service.findOne('contract-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws ForbiddenException when SALES user accesses a different-branch contract', async () => {
      const user = { id: 'user-2', role: 'SALES', branchId: 'branch-99' };
      await expect(service.findOne('contract-1', user)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows OWNER to access any branch contract', async () => {
      const owner = { id: 'owner-1', role: 'OWNER', branchId: null };
      const result = await service.findOne('contract-1', owner);
      expect(result.id).toBe('contract-1');
    });

    it('allows a SALES user whose branchId matches the contract branch', async () => {
      const user = { id: 'user-1', role: 'SALES', branchId: 'branch-1' };
      const result = await service.findOne('contract-1', user);
      expect(result.id).toBe('contract-1');
    });

    // owner decision #22 (2026-10-31): the draft-edit preview on the contract page computes VAT from
    // interestConfig.vatPct — the API sends the FINANCE VAT there, never interest_configs.vat_pct
    it('#22 interestConfig.vatPct is the FINANCE VAT, not the column', async () => {
      prisma.companyInfo.findFirst.mockResolvedValue({
        vatRegistered: true,
        vatRate: new Prisma.Decimal('0.05'),
      });
      const result = await service.findOne('contract-1');
      expect(result.interestConfig?.vatPct.toString()).toBe('0.05');
      expect(result.interestConfig?.interestRate.toString()).toBe('0.08');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // create
  // ─────────────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const validDto = {
      customerId: 'customer-1',
      productId: 'product-1',
      branchId: 'branch-1',
      sellingPrice: 20000,
      downPayment: 3500, // 17.5% — above default 15% min
      totalMonths: 12,
    };

    // The active-contract guard runs before all create-path validations.
    // Default mock to "no active contracts" so these tests exercise downstream logic.
    beforeEach(() => {
      prisma.contract.findMany.mockResolvedValue([]);
    });

    it('enforces the approved monthly limit inside contract creation', async () => {
      const claim = jest.spyOn(creditApproval, 'claimCreditApproval')
        .mockRejectedValue(new BadRequestException('ค่างวดเกินยอดอนุมัติ'));
      try {
        await expect(service.create({ ...validDto, paymentDueDay: 25 }, 'user-1'))
          .rejects.toThrow(/ยอดอนุมัติ/);
        expect(claim).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
          customerId: 'customer-1', paymentDueDay: 25, monthlyAmounts: [1813],
        }));
        expect(prisma.product.update).not.toHaveBeenCalled();
      } finally { claim.mockRestore(); }
    });

    it('throws BadRequestException when product does not exist', async () => {
      prisma.product.findUnique.mockResolvedValue(null);
      await expect(service.create(validDto, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when product is soft-deleted', async () => {
      prisma.product.findUnique.mockResolvedValue({
        ...mockProduct,
        deletedAt: new Date(),
      });
      await expect(service.create(validDto, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when product status is not IN_STOCK', async () => {
      prisma.product.findUnique.mockResolvedValue({
        ...mockProduct,
        status: 'RESERVED',
      });
      await expect(service.create(validDto, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when product has no IMEI/Serial', async () => {
      prisma.product.findUnique.mockResolvedValue({
        ...mockProduct,
        imeiSerial: null,
      });
      await expect(service.create(validDto, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when downPayment >= sellingPrice', async () => {
      await expect(
        service.create({ ...validDto, downPayment: 20000 }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when downPayment is negative', async () => {
      await expect(
        service.create({ ...validDto, downPayment: -1 }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when totalMonths is below the minimum allowed', async () => {
      // resolveInstallmentParams mocked to return min=6, so 3 is invalid
      await expect(
        service.create({ ...validDto, totalMonths: 3 }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when totalMonths exceeds the maximum allowed', async () => {
      await expect(
        service.create({ ...validDto, totalMonths: 24 }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([0, 32, 25.5])('throws BadRequestException for invalid paymentDueDay %s', async (paymentDueDay) => {
      await expect(
        service.create({ ...validDto, paymentDueDay }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([29, 30, 31])('creates a contract with payday %i and sends that day to its payment schedule', async (paymentDueDay) => {
      await service.create({ ...validDto, paymentDueDay }, 'user-1');
      expect(prisma.contract.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ paymentDueDay }),
      }));
    });

    it('throws BadRequestException when no approved credit check exists', async () => {
      prisma.creditCheck.findFirst.mockResolvedValue(null);
      await expect(service.create(validDto, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('still requires an approved amount when the old test-mode status gate is bypassed', async () => {
      testModeMock.isEnabled.mockResolvedValue(true);
      prisma.creditCheck.findFirst.mockResolvedValue(null);
      jest.mocked(creditApproval.claimCreditApproval).mockRejectedValue(new BadRequestException('ต้องอนุมัติยอดผ่อน'));
      await expect(service.create(validDto, 'user-1')).rejects.toThrow('ต้องอนุมัติยอดผ่อน');
      expect(prisma.product.update).not.toHaveBeenCalled();
      expect(prisma.payment.createMany).not.toHaveBeenCalled();
    });

    it('does NOT bypass the credit gate when test-mode is OFF (existing behavior)', async () => {
      testModeMock.isEnabled.mockResolvedValue(false);
      prisma.creditCheck.findFirst.mockResolvedValue(null);
      await expect(service.create(validDto, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
      expect(auditMock.log).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when product is already taken inside the transaction', async () => {
      // Product looks fine before tx, but RESERVED when re-checked atomically
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            product: {
              ...prisma.product,
              findUnique: jest.fn().mockResolvedValue({ ...mockProduct, status: 'RESERVED' }),
              // Phase 5 fix round 1 [Important 3]: re-check ใน tx ใช้ findFirst (+ deletedAt: null)
              findFirst: jest.fn().mockResolvedValue({ ...mockProduct, status: 'RESERVED' }),
            },
            creditCheck: {
              findFirst: jest.fn().mockResolvedValue({
                id: 'cc-1',
                status: 'APPROVED',
                contractId: null,
              }),
            },
            customer: { findUnique: jest.fn().mockResolvedValue(mockCustomer) },
          };
          return fn(txPrisma);
        },
      );
      await expect(service.create(validDto, 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('creates a contract and generates a payment schedule on success', async () => {
       
      let paymentCreateManyCalled = false;

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            product: {
              ...prisma.product,
              findUnique: jest.fn().mockResolvedValue(mockProduct),
              // Phase 5 fix round 1 [Important 3]: re-check ใน tx ใช้ findFirst (+ deletedAt: null)
              findFirst: jest.fn().mockResolvedValue(mockProduct),
              update: jest.fn().mockResolvedValue({ ...mockProduct, status: 'RESERVED' }),
            },
            creditCheck: {
              findFirst: jest.fn().mockResolvedValue({
                id: 'cc-1',
                status: 'APPROVED',
                contractId: null,
              }),
              update: jest.fn().mockResolvedValue({}),
            },
            customer: { findUnique: jest.fn().mockResolvedValue(mockCustomer) },
            contract: { ...prisma.contract, ...prisma.contract,
              create: jest.fn().mockResolvedValue(mockContract),
            },
            payment: {
              createMany: jest.fn().mockImplementation(() => {
                paymentCreateManyCalled = true;
                return Promise.resolve({ count: 12 });
              }),
            },
          };
          return fn(txPrisma);
        },
      );

      const result = await service.create(validDto, 'user-1');

      expect(result).toBeDefined();
      expect(result.id).toBe('contract-1');
      expect(paymentCreateManyCalled).toBe(true);
    });

    it('reserves the product after a successful contract creation', async () => {
      let productUpdateCalled = false;

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            product: {
              ...prisma.product,
              findUnique: jest.fn().mockResolvedValue(mockProduct),
              // Phase 5 fix round 1 [Important 3]: re-check ใน tx ใช้ findFirst (+ deletedAt: null)
              findFirst: jest.fn().mockResolvedValue(mockProduct),
              // #1679: จองแบบ CAS — updateMany where IN_STOCK + deletedAt null (ไม่ใช่ update ตรง ๆ)
              updateMany: jest.fn().mockImplementation((args: { where: { status?: string; deletedAt?: null }; data: { status: string } }) => {
                if (args.data.status === 'RESERVED' && args.where.status === 'IN_STOCK' && args.where.deletedAt === null) productUpdateCalled = true;
                return Promise.resolve({ count: 1 });
              }),
            },
            creditCheck: {
              findFirst: jest.fn().mockResolvedValue({ id: 'cc-1', status: 'APPROVED', contractId: null }),
              update: jest.fn().mockResolvedValue({}),
            },
            customer: { findUnique: jest.fn().mockResolvedValue(mockCustomer) },
            contract: { ...prisma.contract, ...prisma.contract, create: jest.fn().mockResolvedValue(mockContract) },
            payment: { createMany: jest.fn().mockResolvedValue({ count: 12 }) },
          };
          return fn(txPrisma);
        },
      );

      await service.create(validDto, 'user-1');
      expect(productUpdateCalled).toBe(true);
    });

    // ─── characterization: create() retry loop + Prisma-error switch ──────────
    // Pins the create $transaction retry/error-translation behavior (P2002/P2034
    // retryable, error switch → Thai BadRequestException, fallthrough → 500) so
    // the decompose stays behavior-identical.

    const makeTxResolver = () =>
      async (fn: (tx: unknown) => Promise<unknown>) => {
        const txPrisma = {
          ...prisma,
          // Phase 5 fix round 1 [Important 3]: re-check ใน tx ใช้ findFirst (+ deletedAt: null)
          product: { ...prisma.product, findUnique: jest.fn().mockResolvedValue(mockProduct), findFirst: jest.fn().mockResolvedValue(mockProduct), update: jest.fn().mockResolvedValue({ ...mockProduct, status: 'RESERVED' }) },
          creditCheck: { findFirst: jest.fn().mockResolvedValue({ id: 'cc-1', status: 'APPROVED', contractId: null }), update: jest.fn().mockResolvedValue({}) },
          customer: { findUnique: jest.fn().mockResolvedValue(mockCustomer) },
          contract: { ...prisma.contract, create: jest.fn().mockResolvedValue(mockContract) },
          payment: { createMany: jest.fn().mockResolvedValue({ count: 12 }) },
        };
        return fn(txPrisma);
      };

    it('retries on a P2002 unique-constraint error and succeeds on the next attempt', async () => {
      const p2002 = new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
      const ok = makeTxResolver();
      prisma.$transaction
        .mockImplementationOnce(async () => { throw p2002; })
        .mockImplementationOnce(ok);

      const result = await service.create(validDto, 'user-1');
      expect(result.id).toBe('contract-1');
      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    });

    it('translates an exhausted P2002 into the Thai duplicate-contract-number BadRequestException', async () => {
      const p2002 = new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
      prisma.$transaction.mockImplementation(async () => { throw p2002; });

      await expect(service.create(validDto, 'user-1')).rejects.toThrow(/เลขสัญญาซ้ำ/);
      expect(prisma.$transaction).toHaveBeenCalledTimes(3); // MAX_RETRIES
    });

    it('translates a P2003 branch FK violation into the Thai branch-not-found BadRequestException', async () => {
      const p2003 = new Prisma.PrismaClientKnownRequestError('fk', {
        code: 'P2003',
        clientVersion: 'x',
        meta: { field_name: 'branch_id' },
      });
      prisma.$transaction.mockImplementation(async () => { throw p2003; });

      await expect(service.create(validDto, 'user-1')).rejects.toThrow(/ไม่พบสาขาที่เลือก/);
      // P2003 is not retryable — fails on the first attempt
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('wraps an unknown (non-Prisma) error into an InternalServerErrorException', async () => {
      prisma.$transaction.mockImplementation(async () => { throw new Error('db exploded'); });

      await expect(service.create(validDto, 'user-1')).rejects.toBeInstanceOf(InternalServerErrorException);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // validateForSubmit — credit-gate (test-mode aware)
  // ─────────────────────────────────────────────────────────────────────────────

  describe('validateForSubmit — credit gate', () => {
    it('pushes the credit error when no approved credit check and test-mode OFF', async () => {
      testModeMock.isEnabled.mockResolvedValue(false);
      prisma.contract.findUnique.mockResolvedValue({ ...mockContract, creditCheck: null });
      const result = await service.validateForSubmit('contract-1');
      expect(result.errors).toContain('ต้องผ่านการตรวจเครดิตก่อน');
    });

    it('skips the credit error when no approved credit check but test-mode ON', async () => {
      testModeMock.isEnabled.mockResolvedValue(true);
      prisma.contract.findUnique.mockResolvedValue({ ...mockContract, creditCheck: null });
      const result = await service.validateForSubmit('contract-1');
      expect(result.errors).not.toContain('ต้องผ่านการตรวจเครดิตก่อน');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // update
  // ─────────────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('throws BadRequestException when workflowStatus is not CREATING or REJECTED', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        workflowStatus: 'SUBMITTED',
      });

      await expect(
        service.update('contract-1', { notes: 'test' }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws ForbiddenException when a non-OWNER user edits another person\'s contract', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        salespersonId: 'other-user',
        workflowStatus: 'CREATING',
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'SALES', branchId: 'branch-1' });

      await expect(
        service.update('contract-1', { notes: 'test' }, 'user-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows OWNER to edit any contract regardless of salespersonId', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        salespersonId: 'other-user',
        workflowStatus: 'CREATING',
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'OWNER', branchId: 'branch-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            payment: {
              count: jest.fn().mockResolvedValue(0),
              updateMany: jest.fn().mockResolvedValue({ count: 0 }),
              createMany: jest.fn().mockResolvedValue({ count: 12 }),
            },
            contract: { ...prisma.contract, ...prisma.contract, update: jest.fn().mockResolvedValue({}) },
          };
          return fn(txPrisma);
        },
      );
      // findOne called a second time after update — mock to return contract again
      prisma.contract.findUnique
        .mockResolvedValueOnce({ ...mockContract, salespersonId: 'other-user', workflowStatus: 'CREATING' })
        .mockResolvedValueOnce(mockContract);

      await expect(
        service.update('contract-1', { notes: 'owner edit' }, 'owner-1'),
      ).resolves.toBeDefined();
    });

    it('throws BadRequestException when financial fields are changed after payments exist', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        salespersonId: 'user-1',
        workflowStatus: 'CREATING',
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'SALES', branchId: 'branch-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            payment: {
              count: jest.fn().mockResolvedValue(3), // 3 paid installments
              updateMany: jest.fn(),
              createMany: jest.fn(),
            },
            contract: { ...prisma.contract, ...prisma.contract, update: jest.fn().mockResolvedValue({}) },
          };
          return fn(txPrisma);
        },
      );

      await expect(
        service.update('contract-1', { sellingPrice: 25000 }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('allows non-financial updates (notes only) when payments exist', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        salespersonId: 'user-1',
        workflowStatus: 'CREATING',
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'SALES', branchId: 'branch-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            payment: {
              count: jest.fn().mockResolvedValue(3),
              updateMany: jest.fn(),
              createMany: jest.fn(),
            },
            contract: { ...prisma.contract, ...prisma.contract, update: jest.fn().mockResolvedValue({}) },
          };
          return fn(txPrisma);
        },
      );
      prisma.contract.findUnique
        .mockResolvedValueOnce({ ...mockContract, salespersonId: 'user-1', workflowStatus: 'CREATING' })
        .mockResolvedValueOnce(mockContract); // for final findOne

      await expect(
        service.update('contract-1', { notes: 'เพิ่มหมายเหตุ' }, 'user-1'),
      ).resolves.toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // softDelete
  // ─────────────────────────────────────────────────────────────────────────────

  describe('softDelete', () => {
    it('throws BadRequestException when the contract is ACTIVE', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'ACTIVE',
        workflowStatus: 'APPROVED',
        signatures: [],
      });

      await expect(service.softDelete('contract-1', 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when workflowStatus is SUBMITTED (not CREATING/REJECTED)', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DRAFT',
        workflowStatus: 'SUBMITTED',
        signatures: [],
      });

      await expect(service.softDelete('contract-1', 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequestException when a CREATING contract already has signatures', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DRAFT',
        workflowStatus: 'CREATING',
        signatures: [{ signerType: 'CUSTOMER', signerName: 'สมชาย' }],
      });

      await expect(service.softDelete('contract-1', 'user-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('allows delete of a REJECTED contract that has signatures — cascade soft-deletes them', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DRAFT',
        workflowStatus: 'REJECTED',
        signatures: [
          { id: 'sig-1', signerType: 'CUSTOMER', signerName: 'สมชาย' },
          { id: 'sig-2', signerType: 'STAFF', signerName: 'พนง.' },
        ],
        productId: 'product-1',
      });
      prisma.$transaction.mockImplementation(async (opsOrFn: unknown) => {
        if (typeof opsOrFn === 'function') return (opsOrFn as (tx: unknown) => Promise<unknown>)(prisma);
        return Promise.all(opsOrFn as Promise<unknown>[]);
      });

      const result = await service.softDelete('contract-1', 'user-1');

      expect(result.message).toContain('ลายเซ็น 2');
      expect(prisma.signature.updateMany).toHaveBeenCalledWith({
        where: { contractId: 'contract-1', deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'CONTRACT_DELETE',
            entity: 'contract',
            entityId: 'contract-1',
            newValue: { cascadedSignatures: 2 },
          }),
        }),
      );
    });

    it('deletes a REJECTED contract without signatures — no signature cascade, no cascade message', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DRAFT',
        workflowStatus: 'REJECTED',
        signatures: [],
      });
      prisma.$transaction.mockImplementation(async (opsOrFn: unknown) => {
        if (typeof opsOrFn === 'function') return (opsOrFn as (tx: unknown) => Promise<unknown>)(prisma);
        return Promise.all(opsOrFn as Promise<unknown>[]);
      });

      const result = await service.softDelete('contract-1', 'user-1');

      expect(result.message).not.toContain('ลายเซ็น');
      expect(prisma.signature.updateMany).not.toHaveBeenCalled();
    });

    it('cascade-nulls CreditCheck.contractId so an approved check can be reused on a new contract', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DRAFT',
        workflowStatus: 'REJECTED',
        signatures: [],
      });
      prisma.$transaction.mockImplementation(async (opsOrFn: unknown) => {
        if (typeof opsOrFn === 'function') return (opsOrFn as (tx: unknown) => Promise<unknown>)(prisma);
        return Promise.all(opsOrFn as Promise<unknown>[]);
      });

      await service.softDelete('contract-1', 'user-1');

      expect(prisma.creditCheck.updateMany).toHaveBeenCalledWith({
        where: { contractId: 'contract-1' },
        data: { contractId: null },
      });
    });

    it('cascade soft-deletes KycVerification records tied to the deleted contract', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DRAFT',
        workflowStatus: 'REJECTED',
        signatures: [],
      });
      prisma.$transaction.mockImplementation(async (opsOrFn: unknown) => {
        if (typeof opsOrFn === 'function') return (opsOrFn as (tx: unknown) => Promise<unknown>)(prisma);
        return Promise.all(opsOrFn as Promise<unknown>[]);
      });

      await service.softDelete('contract-1', 'user-1');

      expect(prisma.kycVerification.updateMany).toHaveBeenCalledWith({
        where: { contractId: 'contract-1', deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it('soft-deletes the contract and releases the product back to IN_STOCK', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DRAFT',
        workflowStatus: 'CREATING',
        signatures: [],
        productId: 'product-1',
      });

      // $transaction receives an array of promises (not a callback) for this path
      prisma.$transaction.mockImplementation(
        async (opsOrFn: unknown) => {
          if (typeof opsOrFn === 'function') return (opsOrFn as (tx: unknown) => Promise<unknown>)(prisma);
          return Promise.all(opsOrFn as Promise<unknown>[]);
        },
      );

      const result = await service.softDelete('contract-1', 'user-1');

      expect(result).toEqual({ message: expect.stringContaining('soft delete') });
      expect(prisma.product.updateMany).toHaveBeenCalledWith({
        where: { id: 'product-1', status: 'RESERVED' }, data: { status: 'IN_STOCK' },
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // T5-C2 — softDelete immutability guard against drifted terminal statuses
  // ─────────────────────────────────────────────────────────────────────────────

  describe('T5-C2 — softDelete terminal-status immutability', () => {
    const txAsArray = async (opsOrFn: unknown) => {
      if (typeof opsOrFn === 'function') return (opsOrFn as (tx: unknown) => Promise<unknown>)(prisma);
      return Promise.all(opsOrFn as Promise<unknown>[]);
    };

    it('DRAFT contract can still be soft-deleted (happy path)', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DRAFT',
        workflowStatus: 'CREATING',
        signatures: [],
      });
      prisma.$transaction.mockImplementation(txAsArray);

      const result = await service.softDelete('contract-1', 'user-1');
      expect(result).toEqual({ message: expect.stringContaining('soft delete') });
    });

    it('ACTIVE contract is rejected with an immutability error (not the old generic error)', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'ACTIVE',
        workflowStatus: 'APPROVED',
        signatures: [],
      });

      await expect(service.softDelete('contract-1', 'user-1')).rejects.toThrow(
        /สถานะ ACTIVE/,
      );
    });

    it('CLOSED_BAD_DEBT contract is rejected even though workflow might still look CREATING', async () => {
      // Edge case: status drifted to CLOSED_BAD_DEBT while workflow never
      // updated — the explicit terminal-status guard catches this.
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'CLOSED_BAD_DEBT',
        workflowStatus: 'CREATING',
        signatures: [],
      });

      await expect(service.softDelete('contract-1', 'user-1')).rejects.toThrow(
        /CLOSED_BAD_DEBT/,
      );
    });

    it('DEFAULT contract is rejected with an immutability error', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'DEFAULT',
        workflowStatus: 'APPROVED',
        signatures: [],
      });

      await expect(service.softDelete('contract-1', 'user-1')).rejects.toThrow(
        /สถานะ DEFAULT/,
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // T5-C4 — financial fields locked once any payment row exists (incl. PENDING)
  // ─────────────────────────────────────────────────────────────────────────────

  describe('T5-C4 — update financials blocked when any payment rows exist', () => {
    it.each([25, 29, 30, 31])('does not change the contract due day to %i once payments exist', async (paymentDueDay) => {
      prisma.contract.findUnique.mockResolvedValue({ ...mockContract, workflowStatus: 'CREATING' });
      prisma.payment.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
      await expect(service.update('contract-1', { paymentDueDay }, 'user-1'))
        .rejects.toThrow(/ไม่สามารถแก้ไขเงื่อนไขทางการเงินได้/);
      expect(prisma.contract.update).not.toHaveBeenCalled();
    });

    it.each([29, 30, 31])('allows payday %i when no payment schedule exists yet', async (paymentDueDay) => {
      prisma.contract.findUnique.mockResolvedValue({ ...mockContract, workflowStatus: 'CREATING' });
      await service.update('contract-1', { paymentDueDay }, 'user-1');
      expect(prisma.contract.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ paymentDueDay }),
      }));
      expect(prisma.payment.createMany).toHaveBeenCalled();
    });

    it('no payments yet → financial edit is allowed', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        salespersonId: 'user-1',
        workflowStatus: 'CREATING',
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'SALES', branchId: 'branch-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            payment: {
              // 1st call: existingPaymentCount, 2nd call: paidOrPartialCount, 3rd: overdueCount
              count: jest.fn().mockResolvedValue(0),
              updateMany: jest.fn().mockResolvedValue({ count: 0 }),
              createMany: jest.fn().mockResolvedValue({ count: 12 }),
            },
            contract: { ...prisma.contract, ...prisma.contract, update: jest.fn().mockResolvedValue({}) },
          };
          return fn(txPrisma);
        },
      );
      prisma.contract.findUnique
        .mockResolvedValueOnce({ ...mockContract, salespersonId: 'user-1', workflowStatus: 'CREATING' })
        .mockResolvedValueOnce(mockContract);

      await expect(
        service.update('contract-1', { sellingPrice: 21000, downPayment: 3500, totalMonths: 12 }, 'user-1'),
      ).resolves.toBeDefined();
    });

    it('one PENDING payment exists → changing sellingPrice is rejected', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        salespersonId: 'user-1',
        workflowStatus: 'CREATING',
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'SALES', branchId: 'branch-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            payment: {
              // existingPaymentCount: 1, paidOrPartialCount: 0
              count: jest.fn()
                .mockResolvedValueOnce(1)
                .mockResolvedValueOnce(0),
              updateMany: jest.fn(),
              createMany: jest.fn(),
            },
            contract: { ...prisma.contract, ...prisma.contract, update: jest.fn().mockResolvedValue({}) },
          };
          return fn(txPrisma);
        },
      );

      // sellingPrice=19000 → 15% min = 2850, existing downPayment=3000 satisfies the floor.
      // This isolates the failure to the T5-C4 financial-change guard rather than
      // the minDownPaymentPct validation.
      await expect(
        service.update('contract-1', { sellingPrice: 19000 }, 'user-1'),
      ).rejects.toThrow(/ไม่สามารถแก้ไขเงื่อนไขทางการเงินได้/);
    });

    it('PENDING payment exists but only notes change → allowed', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        salespersonId: 'user-1',
        workflowStatus: 'CREATING',
      });
      prisma.user.findUnique.mockResolvedValue({ role: 'SALES', branchId: 'branch-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => Promise<unknown>) => {
          const txPrisma = {
            ...prisma,
            payment: {
              // existingPaymentCount: 1, paidOrPartialCount: 0 — no schedule recreation since existingPaymentCount>0
              count: jest.fn()
                .mockResolvedValueOnce(1)
                .mockResolvedValueOnce(0),
              updateMany: jest.fn(),
              createMany: jest.fn(),
            },
            contract: { ...prisma.contract, ...prisma.contract, update: jest.fn().mockResolvedValue({}) },
          };
          return fn(txPrisma);
        },
      );
      prisma.contract.findUnique
        .mockResolvedValueOnce({ ...mockContract, salespersonId: 'user-1', workflowStatus: 'CREATING' })
        .mockResolvedValueOnce(mockContract);

      await expect(
        service.update('contract-1', { notes: 'อัปเดตหมายเหตุ' }, 'user-1'),
      ).resolves.toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // T4-C1 — salesperson reassignment guard
  // ─────────────────────────────────────────────────────────────────────────────

  describe('T4-C1 — updateSalesperson', () => {
    beforeEach(() => {
      prisma.auditLog = { create: jest.fn().mockResolvedValue({}) };
      prisma.$transaction.mockImplementation(
        async (fnOrArr: unknown) => {
          if (typeof fnOrArr === 'function') return (fnOrArr as (tx: unknown) => Promise<unknown>)(prisma);
          return Promise.all(fnOrArr as Promise<unknown>[]);
        },
      );
      // user.findUnique is used both for the actor role check (update path) and
      // new-salesperson lookup — return a generic active user by default.
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-new',
        role: 'SALES',
        deletedAt: null,
      });
    });

    it('DRAFT contract → SALES user can reassign (no lock, still audit-logged)', async () => {
      prisma.contract.findUnique
        .mockResolvedValueOnce({
          ...mockContract,
          status: 'DRAFT',
          workflowStatus: 'CREATING',
          salespersonId: 'user-old',
          signatures: [],
        })
        // second call: findOne() after update
        .mockResolvedValueOnce({ ...mockContract, salespersonId: 'user-new' });

      const result = await service.updateSalesperson('contract-1', 'user-new', {
        id: 'manager-1',
        role: 'BRANCH_MANAGER',
      });

      expect(result).toBeDefined();
      expect(prisma.contract.update).toHaveBeenCalledWith({
        where: { id: 'contract-1' },
        data: { salespersonId: 'user-new' },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'UPDATE_SALESPERSON',
            entity: 'contract',
            entityId: 'contract-1',
          }),
        }),
      );
    });

    it('APPROVED contract + non-OWNER actor → ForbiddenException', async () => {
      prisma.contract.findUnique.mockResolvedValueOnce({
        ...mockContract,
        status: 'ACTIVE',
        workflowStatus: 'APPROVED',
        salespersonId: 'user-old',
        signatures: [],
      });

      await expect(
        service.updateSalesperson('contract-1', 'user-new', {
          id: 'manager-1',
          role: 'BRANCH_MANAGER',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.contract.update).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('APPROVED contract + OWNER actor → allowed and audit entry records override', async () => {
      prisma.contract.findUnique
        .mockResolvedValueOnce({
          ...mockContract,
          status: 'ACTIVE',
          workflowStatus: 'APPROVED',
          salespersonId: 'user-old',
          signatures: [{ id: 'sig-1' }],
          contractNumber: 'BC-2026-001',
        })
        .mockResolvedValueOnce({ ...mockContract, salespersonId: 'user-new' });

      const result = await service.updateSalesperson('contract-1', 'user-new', {
        id: 'owner-1',
        role: 'OWNER',
      });

      expect(result).toBeDefined();
      expect(prisma.contract.update).toHaveBeenCalledWith({
        where: { id: 'contract-1' },
        data: { salespersonId: 'user-new' },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'owner-1',
            action: 'UPDATE_SALESPERSON',
            newValue: expect.objectContaining({
              overrideReason: 'OWNER_OVERRIDE_AFTER_LOCK',
            }),
          }),
        }),
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // P4-SP4: Contract Cancellation
  // ─────────────────────────────────────────────────────────────────────────────

  describe('requestCancellation', () => {
    it('creates a PENDING cancellation row for an ACTIVE contract', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'ACTIVE',
        deletedAt: null,
      });
      prisma.contractCancellation = {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'cancel-1',
          contractId: 'contract-1',
          status: 'PENDING',
          reason: 'ลูกค้าขอยกเลิก',
          refundAmount: 500,
          requestedBy: { id: 'user-1', name: 'พนักงาน 1' },
          contract: { ...prisma.contract, id: 'contract-1', contractNumber: 'BC-2026-001', status: 'ACTIVE' },
        }),
      };

      const result = await service.requestCancellation(
        'contract-1',
        'user-1',
        'ลูกค้าขอยกเลิก',
        500,
      );

      expect(result.status).toBe('PENDING');
      expect(prisma.contractCancellation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            contractId: 'contract-1',
            requestedById: 'user-1',
            reason: 'ลูกค้าขอยกเลิก',
            status: 'PENDING',
          }),
        }),
      );
    });

    it('throws ConflictException when a PENDING cancellation already exists', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'ACTIVE',
        deletedAt: null,
      });
      prisma.contractCancellation = {
        findFirst: jest.fn().mockResolvedValue({ id: 'cancel-existing', status: 'PENDING' }),
        create: jest.fn(),
      };

      await expect(
        service.requestCancellation('contract-1', 'user-1', 'เหตุผล', 0),
      ).rejects.toThrow(ConflictException);
      expect(prisma.contractCancellation.create).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when contract is already CANCELED', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...mockContract,
        status: 'CANCELED',
        deletedAt: null,
      });
      prisma.contractCancellation = {
        findFirst: jest.fn(),
        create: jest.fn(),
      };

      await expect(
        service.requestCancellation('contract-1', 'user-1', 'เหตุผล', 0),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('approveCancellation', () => {
    /**
     * Phase 3 (C-1): the approve tx now runs guards (paid payment / open
     * interco batch / refundAmount / 11-2107 SHOP_COLLECT balance) and a
     * restore block (product back to SHOP + soft-delete payments/schedules),
     * so the tx mock needs those delegates + $queryRaw (typed-balance helper)
     * and the facade needs a late-set companyResolver alongside the template.
     */
    const buildApproveHarness = async (refundAmount = '0') => {
      const mockCancellationTemplate = {
        execute: jest.fn().mockResolvedValue({
          entryNumber: 'JE-202601-00010',
          reversalJeIds: ['je-rev-a', 'je-rev-b'],
        }),
      };

      const moduleWithTemplate = await Test.createTestingModule({
        providers: [
          ContractsService,
          { provide: PrismaService, useValue: prisma },
          { provide: 'ContractCancellationTemplate', useValue: mockCancellationTemplate },
          { provide: ShopDownPaymentTemplate, useValue: { execute: jest.fn().mockResolvedValue({ entryNo: 'JE-001', journalEntryId: 'je-1' }) } },
          { provide: ShopDownPaymentReversalTemplate, useValue: { execute: jest.fn().mockResolvedValue({ entryNo: 'JE-REV-001', journalEntryId: 'je-rev-1' }) } },
          { provide: ShopAccountResolver, useValue: { resolveBranchCashAccount: jest.fn().mockResolvedValue('S11-1102'), resolveInflowCashAccount: jest.fn().mockResolvedValue('S11-1102'), resolveProductAccounts: jest.fn() } },
          { provide: CustomerBlacklistService, useValue: { evaluate: jest.fn().mockResolvedValue({ level: 'NONE', reasons: [], checkedAt: 't' }), evaluateMany: jest.fn().mockResolvedValue({}) } }, // ก้อน 5 C3
        ],
      }).compile();
      const svcWithTemplate = moduleWithTemplate.get<ContractsService>(ContractsService);
      // Inject template + company resolver via the Optional private properties
      (svcWithTemplate as any).cancellationTemplate = mockCancellationTemplate;
      (svcWithTemplate as any).companyResolver = {
        getShopCompanyId: jest.fn().mockResolvedValue('shop-company-1'),
      };

      const mockCancellation = {
        id: 'cancel-1',
        contractId: 'contract-1',
        status: 'PENDING',
        refundAmount: { toString: () => refundAmount },
        deletedAt: null,
        contract: { ...mockContract, status: 'ACTIVE' },
      };

      prisma.contractCancellation = {
        findUnique: jest.fn().mockResolvedValue(mockCancellation),
        update: jest.fn().mockResolvedValue({ ...mockCancellation, status: 'APPROVED' }),
      };
      prisma.journalEntry = {
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'je-reversal-1' }),
      };
      // Fix Round 1: contract is re-read INSIDE the tx (race guard) — include
      // the park-balance fields (all 0 by default so guards pass)
      prisma.contract.findUniqueOrThrow = jest.fn().mockResolvedValue({
        id: 'contract-1',
        status: 'ACTIVE',
        productId: 'product-1',
        advanceBalance: new Prisma.Decimal(0),
        creditBalance: new Prisma.Decimal(0),
        rescheduleAdvanceBalance: new Prisma.Decimal(0),
      });
      // Guard delegates (Phase 3): no paid payment, no open batch item, 0 balance.
      // findMany = C-2 detect (Task 3) — default [] = C-1 (no POSTED settlement)
      prisma.interCoSettlementItem = {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      };
      prisma.payment.findFirst = jest.fn().mockResolvedValue(null);
      prisma.installmentSchedule = { updateMany: jest.fn().mockResolvedValue({ count: 0 }) };
      prisma.$queryRaw = jest.fn().mockResolvedValue([{ balance: '0' }]);

      prisma.$transaction = jest.fn().mockImplementation(async (fn: (tx: any) => Promise<any>) => {
        return fn({ ...prisma });
      });

      return { svcWithTemplate, mockCancellationTemplate };
    };

    it('runs guards + posts sweep + restores product + updates cancellation/contract', async () => {
      const { svcWithTemplate, mockCancellationTemplate } = await buildApproveHarness();

      const result = await svcWithTemplate.approveCancellation('cancel-1', 'approver-1');

      expect(result.status).toBe('APPROVED');
      expect(result.reversalCount).toBe(2);
      // Task 3: template now receives the C-2 detection result — no POSTED
      // settlement item → isC2 false + settledTotal 0
      expect(mockCancellationTemplate.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          contractId: 'contract-1',
          cancellationId: 'cancel-1',
          isC2: false,
        }),
        expect.anything(),
      );
      const [templateParams] = mockCancellationTemplate.execute.mock.calls[0];
      expect(templateParams.settledTotal.toFixed(2)).toBe('0.00');
      expect(prisma.contractCancellation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'cancel-1' },
          data: expect.objectContaining({ status: 'APPROVED', approvedById: 'approver-1' }),
        }),
      );
      expect(prisma.contract.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'contract-1' },
          data: expect.objectContaining({ status: 'CANCELED' }),
        }),
      );
      // Restore: product back to SHOP stock + soft-delete schedule rows
      expect(prisma.product.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'product-1' },
          data: expect.objectContaining({ status: 'IN_STOCK', ownedByCompanyId: 'shop-company-1' }),
        }),
      );
      expect(prisma.payment.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ contractId: 'contract-1', deletedAt: null }),
        }),
      );
      expect(prisma.installmentSchedule.updateMany).toHaveBeenCalled();
      // Audit carries the whole reversal set
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'CONTRACT_CANCELED',
            newValue: expect.objectContaining({
              reversalCount: 2,
              reversalEntryNumber: 'JE-202601-00010',
            }),
          }),
        }),
      );
    });

    it('guard: rejects when a PAID payment exists (void first)', async () => {
      const { svcWithTemplate, mockCancellationTemplate } = await buildApproveHarness();
      prisma.payment.findFirst = jest.fn().mockResolvedValue({ id: 'pay-1' });

      await expect(
        svcWithTemplate.approveCancellation('cancel-1', 'approver-1'),
      ).rejects.toThrow('void ใบเสร็จทั้งหมดก่อนยกเลิก');
      expect(mockCancellationTemplate.execute).not.toHaveBeenCalled();
    });

    it('guard: rejects when refundAmount > 0 (deprecated — SHOP-side refund)', async () => {
      const { svcWithTemplate, mockCancellationTemplate } = await buildApproveHarness('500');

      await expect(
        svcWithTemplate.approveCancellation('cancel-1', 'approver-1'),
      ).rejects.toThrow('refundAmount ไม่รองรับแล้ว');
      expect(mockCancellationTemplate.execute).not.toHaveBeenCalled();
    });

    it('guard: rejects when advance/credit/reschedule-park balance remains', async () => {
      const { svcWithTemplate, mockCancellationTemplate } = await buildApproveHarness();
      prisma.contract.findUniqueOrThrow = jest.fn().mockResolvedValue({
        id: 'contract-1',
        status: 'ACTIVE',
        productId: 'product-1',
        advanceBalance: new Prisma.Decimal(0),
        creditBalance: new Prisma.Decimal(0),
        rescheduleAdvanceBalance: new Prisma.Decimal('50.00'), // ghost 6a park
      });

      await expect(
        svcWithTemplate.approveCancellation('cancel-1', 'approver-1'),
      ).rejects.toThrow('มีเงินรับล่วงหน้า/เครดิตค้างบนสัญญา');
      expect(mockCancellationTemplate.execute).not.toHaveBeenCalled();
    });

    it('guard: rejects when the tx re-read shows the contract is no longer ACTIVE (race)', async () => {
      const { svcWithTemplate, mockCancellationTemplate } = await buildApproveHarness();
      // Pre-tx snapshot says ACTIVE, but the tx re-read sees TERMINATED (JP5 won the race)
      prisma.contract.findUniqueOrThrow = jest.fn().mockResolvedValue({
        id: 'contract-1',
        status: 'TERMINATED',
        productId: 'product-1',
        advanceBalance: new Prisma.Decimal(0),
        creditBalance: new Prisma.Decimal(0),
        rescheduleAdvanceBalance: new Prisma.Decimal(0),
      });

      await expect(
        svcWithTemplate.approveCancellation('cancel-1', 'approver-1'),
      ).rejects.toThrow('เฉพาะสัญญาสถานะ ACTIVE');
      expect(mockCancellationTemplate.execute).not.toHaveBeenCalled();
    });

    it('guard: rejects when the contract sits in an open interco batch', async () => {
      const { svcWithTemplate, mockCancellationTemplate } = await buildApproveHarness();
      prisma.interCoSettlementItem.findFirst = jest.fn().mockResolvedValue({
        id: 'item-1',
        batch: { batchNumber: 'IC-20260820-0001' },
      });

      await expect(
        svcWithTemplate.approveCancellation('cancel-1', 'approver-1'),
      ).rejects.toThrow('IC-20260820-0001');
      expect(mockCancellationTemplate.execute).not.toHaveBeenCalled();
    });

    it('C-2 (Task 3): POSTED settlement items → isC2 + settledTotal to template, audit CONTRACT_CANCELED_AFTER_PAYOUT', async () => {
      const { svcWithTemplate, mockCancellationTemplate } = await buildApproveHarness();
      // Task 4 fold: the service now also reads the SHOP snapshot columns
      // (shopFinancedGl/shopCommissionGl) to build settledShopTotal — the mock
      // item must carry them like a real InterCoSettlementItem row does.
      // Batch หักเครดิตสวอป 2,000 ไว้แล้ว: gross 11,000 / net เงินโอนจริง 9,000
      // — template ต้องได้ gross (cross-check redirect 11-2107), audit ต้องได้ net
      prisma.interCoSettlementItem.findMany = jest.fn().mockResolvedValue([
        {
          contractId: 'contract-1',
          financedGl: new Prisma.Decimal('10000.00'),
          commissionGl: new Prisma.Decimal('1000.00'),
          shopFinancedGl: new Prisma.Decimal('10000.00'),
          shopCommissionGl: new Prisma.Decimal('1000.00'),
          swapCreditAmount: new Prisma.Decimal('2000.00'),
          recallAmount: new Prisma.Decimal(0),
          deviceReturnAmount: new Prisma.Decimal(0),
          batch: { batchNumber: 'IC-20260820-0009' },
        },
      ]);

      await svcWithTemplate.approveCancellation('cancel-1', 'approver-1');

      // Detect query scopes to SETTLEMENT items in POSTED batches only
      expect(prisma.interCoSettlementItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            itemType: 'SETTLEMENT',
            batch: { status: 'POSTED', deletedAt: null },
          }),
        }),
      );
      expect(mockCancellationTemplate.execute).toHaveBeenCalledWith(
        expect.objectContaining({ contractId: 'contract-1', isC2: true }),
        expect.anything(),
      );
      const [templateParams] = mockCancellationTemplate.execute.mock.calls[0];
      expect(templateParams.settledTotal.toFixed(2)).toBe('11000.00');
      // Task 4 fold: SHOP-book expected total forwarded for the S21-1104 cross-check
      expect(templateParams.settledShopTotal.toFixed(2)).toBe('11000.00');

      // Audit (Task 7 review fix): recallAmount = NET (11,000 − 2,000 deduction)
      // — aligned กับ exchange audit / list API / recall queue; gross เก็บใน
      // settledTotal คู่กัน
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'CONTRACT_CANCELED_AFTER_PAYOUT',
            newValue: expect.objectContaining({
              settledTotal: '11000.00',
              recallAmount: '9000.00',
              batchNumbers: ['IC-20260820-0009'],
            }),
          }),
        }),
      );
    });
  });

  describe('rejectCancellation', () => {
    it('updates cancellation to REJECTED without posting any JE', async () => {
      const mockCancellationTemplate = {
        execute: jest.fn(),
      };

      prisma.contractCancellation = {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cancel-1',
          status: 'PENDING',
          deletedAt: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'cancel-1',
          contractId: 'contract-1',
          status: 'REJECTED',
          contract: { ...prisma.contract, id: 'contract-1', contractNumber: 'BC-2026-001' },
          requestedBy: { id: 'user-1', name: 'พนักงาน 1' },
          approvedBy: { id: 'approver-1', name: 'ผู้อนุมัติ' },
        }),
      };

      const result = await service.rejectCancellation('cancel-1', 'approver-1', 'ไม่อนุมัติ');

      expect(result.status).toBe('REJECTED');
      expect(mockCancellationTemplate.execute).not.toHaveBeenCalled();
      expect(prisma.contractCancellation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'REJECTED' }),
        }),
      );
    });
  });

  describe('listPendingCancellations', () => {
    /**
     * Phase 3 Task 7: each queue row exposes `settledInBatch` + `recallAmount`
     * (forecast of the 11-2107 [PAYOUT_RECALL] net the C-2 approve will leave
     * to claw back = settledTotal − settledDeductions) — computed from the
     * SAME POSTED SETTLEMENT items query the C-2 detect in approveCancellation
     * uses (shared helper, no second copy of the formula).
     */
    const pendingRow = (id: string, contractId: string) => ({
      id,
      contractId,
      status: 'PENDING',
      reason: 'ลูกค้าขอยกเลิก',
      refundAmount: new Prisma.Decimal(0),
      createdAt: new Date('2026-08-19T00:00:00Z'),
      contract: {
        id: contractId,
        contractNumber: `BC-${contractId}`,
        status: 'ACTIVE',
        customer: { id: 'customer-1', name: 'สมชาย ใจดี', phone: '0891234567' },
      },
      requestedBy: { id: 'user-1', name: 'พนักงาน 1' },
    });

    it('exposes settledInBatch=false + recallAmount=null when no POSTED settlement exists (C-1)', async () => {
      prisma.contractCancellation = {
        findMany: jest.fn().mockResolvedValue([pendingRow('cancel-1', 'contract-1')]),
      };
      prisma.interCoSettlementItem = { findMany: jest.fn().mockResolvedValue([]) };

      const rows = await service.listPendingCancellations();

      expect(rows).toHaveLength(1);
      expect(rows[0].settledInBatch).toBe(false);
      expect(rows[0].recallAmount).toBeNull();
      // base row shape preserved for the page
      expect(rows[0].contract.contractNumber).toBe('BC-contract-1');
      expect(rows[0].requestedBy.name).toBe('พนักงาน 1');
    });

    it('exposes settledInBatch=true + recallAmount = settledTotal − deductions (C-2 forecast, net)', async () => {
      prisma.contractCancellation = {
        findMany: jest
          .fn()
          .mockResolvedValue([
            pendingRow('cancel-1', 'contract-1'),
            pendingRow('cancel-2', 'contract-2'),
          ]),
      };
      // contract-1 was paid out in a POSTED batch: gross 10,000 + 1,000 with a
      // 2,000 swap-credit deduction → net cash wired = 9,000 = recall forecast
      prisma.interCoSettlementItem = {
        findMany: jest.fn().mockResolvedValue([
          {
            contractId: 'contract-1',
            financedGl: new Prisma.Decimal('10000.00'),
            commissionGl: new Prisma.Decimal('1000.00'),
            shopFinancedGl: new Prisma.Decimal('10000.00'),
            shopCommissionGl: new Prisma.Decimal('1000.00'),
            swapCreditAmount: new Prisma.Decimal('2000.00'),
            recallAmount: new Prisma.Decimal(0),
            deviceReturnAmount: new Prisma.Decimal(0),
            batch: { batchNumber: 'IC-20260820-0009' },
          },
        ]),
      };

      const rows = await service.listPendingCancellations();

      expect(rows[0].settledInBatch).toBe(true);
      expect(rows[0].recallAmount).toBe('9000.00');
      expect(rows[1].settledInBatch).toBe(false);
      expect(rows[1].recallAmount).toBeNull();
      // ONE batched query covering every queue contract (no N+1), same shape
      // as the C-2 detect in approveCancellation
      expect(prisma.interCoSettlementItem.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.interCoSettlementItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            contractId: { in: ['contract-1', 'contract-2'] },
            itemType: 'SETTLEMENT',
            batch: { status: 'POSTED', deletedAt: null },
          }),
        }),
      );
    });
  });
});

afterEach(() => jest.restoreAllMocks());
