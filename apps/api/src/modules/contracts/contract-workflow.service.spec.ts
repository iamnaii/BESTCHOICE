import { Test, TestingModule } from '@nestjs/testing';
import * as creditApproval from '../credit-check/services/credit-approval';
import { Prisma } from '@prisma/client';
import { ContractWorkflowService } from './contract-workflow.service';
import { StaffNotifyService } from '../staff-notify/staff-notify.service';
const staffNotifyMock = { notify: jest.fn().mockResolvedValue({ sent: 1 }) };
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { JournalAutoService } from '../journal/journal-auto.service';
import { ProductsService } from '../products/products.service';
import { ContractActivation1ATemplate } from '../journal/cpa-templates/contract-activation-1a.template';
import { ContractExchangeService } from '../contract-exchange/contract-exchange.service';
import { TestModeService } from '../test-mode/test-mode.service';
import { ShopInventoryTransferTemplate } from '../journal/cpa-templates/shop-inventory-transfer.template';
import { ShopDownPaymentTemplate } from '../journal/cpa-templates/shop-down-payment.template';
import { ShopAccountResolver } from '../journal/shop-account-resolver.service';
import { InstallmentInputVatTemplate } from '../journal/cpa-templates/installment-input-vat.template';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { CustomerBlacklistService } from '../customers/customer-blacklist.service';

/**
 * ContractWorkflowService unit tests.
 *
 * Initial coverage focuses on the activate() path and the F-1-002 / F-2-003
 * audit finding: a try/catch around createContractActivationJournal used to
 * swallow JE failures, leaving the contract ACTIVE without any ledger entry.
 * The fix removes that try/catch so the entire $transaction rolls back when
 * the JE fails — atomic with contract activation.
 */

jest.mock('../../utils/sequence.util', () => ({
  generateSaleNumber: jest.fn().mockResolvedValue('SL000001'),
}));

jest.mock('../../utils/validation.util', () => ({
  ...jest.requireActual('../../utils/validation.util'),
  checkAgeEligibility: jest.fn().mockReturnValue({ eligible: true, requiresGuardian: false }),
  checkRequiredContractFields: jest.fn().mockReturnValue([]),
  checkRequiredDocuments: jest.fn().mockReturnValue({ complete: true, checklist: [] }),
  checkRequiredSignatures: jest.fn().mockReturnValue({ complete: true, checklist: [] }),
}));

jest.mock('../../utils/thai-date.util', () => ({
  formatDateShort: jest.fn().mockReturnValue('1 พ.ค. 2026'),
}));

describe('ContractWorkflowService', () => {
  let service: ContractWorkflowService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  let journalAutoMock: { createContractActivationJournal: jest.Mock };
  let contractActivationTemplateMock: { execute: jest.Mock };
  let productsMock: { transferOwnership: jest.Mock };
  let notificationsMock: { send: jest.Mock };
  let exchangeServiceMock: { finalizeAfterActivation: jest.Mock };
  let testModeMock: { isEnabled: jest.Mock };
  // Task 5: SHOP JE wiring mocks
  let shopInventoryTransferTemplate: { execute: jest.Mock };
  let shopDownPaymentTemplate: { execute: jest.Mock };
  let shopAccountResolver: { resolveProductAccounts: jest.Mock; resolveBranchCashAccount: jest.Mock; resolveInflowCashAccount: jest.Mock };
  // ก้อน 5 — ภาษีซื้อเครื่องหลักหลัง 1A
  let installmentInputVatTemplate: { execute: jest.Mock };

  const mockProduct = {
    id: 'product-1',
    name: 'iPhone 15',
    brand: 'Apple',
    model: 'iPhone 15',
    category: 'SMARTPHONE',
    status: 'RESERVED',
    imeiSerial: '123456789012345',
    costPrice: new Prisma.Decimal(20000),
    deletedAt: null,
    prices: [],
  };

  const mockCustomer = {
    id: 'customer-1',
    name: 'สมชาย ใจดี',
    phone: '0891234567',
    nationalId: '1234567890123',
    lineIdFinance: null,
    lineIdShop: null,
    birthDate: null,
    deletedAt: null,
    references: [],
  };

  // Approved DRAFT contract with full signature set + PDPA consent.
  const mockContract = {
    id: 'contract-1',
    contractNumber: 'BC-2026-001',
    customerId: 'customer-1',
    productId: 'product-1',
    branchId: 'branch-1',
    salespersonId: 'user-1',
    status: 'DRAFT',
    workflowStatus: 'APPROVED',
    sellingPrice: new Prisma.Decimal(20000),
    downPayment: new Prisma.Decimal(3000),
    totalMonths: 12,
    interestRate: new Prisma.Decimal(0.08),
    interestTotal: new Prisma.Decimal(1728),
    financedAmount: new Prisma.Decimal(21754.08),
    storeCommission: new Prisma.Decimal(1800),
    vatAmount: new Prisma.Decimal(226.08),
    vatPct: new Prisma.Decimal(0.07),
    monthlyPayment: new Prisma.Decimal(1813),
    paymentDueDay: 5,
    notes: null,
    deletedAt: null,
    pdpaConsentId: 'pdpa-1',
    contractHash: null, // legacy contract — verifyContractHash short-circuits
    customer: mockCustomer,
    product: { ...mockProduct, prices: [] },
    branch: { id: 'branch-1', name: 'สาขาลาดพร้าว' },
    salesperson: { id: 'user-1', name: 'พนักงาน 1' },
    reviewedBy: null,
    interestConfig: null,
    payments: [],
    signatures: [
      { id: 's1', signerType: 'CUSTOMER', signedAt: new Date(), staffUserId: null, deletedAt: null },
      { id: 's2', signerType: 'COMPANY', signedAt: new Date(), staffUserId: 'user-1', deletedAt: null },
      { id: 's3', signerType: 'WITNESS_1', signedAt: new Date(), staffUserId: 'user-1', deletedAt: null },
      { id: 's4', signerType: 'WITNESS_2', signedAt: new Date(), staffUserId: 'user-1', deletedAt: null },
    ],
    eDocuments: [],
    contractDocuments: [],
    creditCheck: { id: 'cc-1', status: 'APPROVED' },
  };

  // Tx mock — runs the callback with prisma itself.
  // Critically: if the callback throws, $transaction re-throws (real Prisma
  // behavior), so the test can assert that errors propagate out of activate().
  const makeTxMock = () =>
    jest.fn().mockImplementation(async (fnOrArray: unknown) => {
      if (typeof fnOrArray === 'function') {
        return (fnOrArray as (tx: unknown) => Promise<unknown>)(prisma);
      }
      return Promise.all(fnOrArray as Promise<unknown>[]);
    });

  beforeEach(async () => {
    jest.spyOn(creditApproval, 'assertContractCreditApproval').mockResolvedValue({ id: 'approved-cap' } as never);

    prisma = {
      // Legacy canonical fixture; managed direct calls require owned current execution.
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'activation-actor', accessManaged: false, role: 'OWNER', isActive: true, isSystemUser: false, deletedAt: null, branchId: 'branch-1' }) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      contract: {
        findMany: jest.fn().mockResolvedValue([]), // ก้อน 5 C3 — assertCustomerContractPolicy ใน tx ของ activate
        findUnique: jest.fn().mockResolvedValue(mockContract),
        findUniqueOrThrow: jest.fn().mockResolvedValue(mockContract),
        update: jest.fn().mockResolvedValue({ ...mockContract, status: 'ACTIVE' }),
        // ก้อน 5 (I1) — findConflictingClaim: ไม่มีสัญญาอื่นเคลมเครื่องนี้อยู่
        findFirst: jest.fn().mockResolvedValue(null),
      },
      installmentSchedule: {
        // generateInstallmentSchedules now runs inside the activation tx. These
        // activate() tests don't exercise schedule math (covered by
        // contract-workflow.schedule.spec.ts) — report existing rows so it takes
        // the idempotent skip path.
        count: jest.fn().mockResolvedValue(1),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      // closeRepossessionOnSale (2026-09-05) — เครื่องยึดที่ขายผ่อนใหม่ปิดรายการยึดใน tx เดียวกัน
      repossession: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      // #1679: เครื่อง RESERVED ต้องไม่ถูกใบจอง PAID ล็อกอยู่ — ค่าเริ่มต้น = ไม่มีใบจองล็อก
      booking: { findFirst: jest.fn().mockResolvedValue(null) },
      product: {
        findUnique: jest.fn().mockResolvedValue(mockProduct),
        // Phase 5 Task 2: activate() ใช้ findFirst (+ deletedAt: null) แทน findUnique
        findFirst: jest.fn().mockResolvedValue(mockProduct),
        update: jest.fn().mockResolvedValue({ ...mockProduct, status: 'SOLD_INSTALLMENT' }),
        // #1679 รอบแก้ 1: flip เป็น SOLD_INSTALLMENT แบบ CAS จากสถานะที่อ่านใน tx — ค่าเริ่มต้น = สำเร็จ
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        // ดึงของแถมมาตัดสต็อกตอน activate — ค่าเริ่มต้น = ไม่มีของแถม
        findMany: jest.fn().mockResolvedValue([]),
      },
      // ค่าคอมพนักงานขายถูกสร้างตอนเปิดใช้สัญญา (2026-09-20) — ค่าเริ่มต้น = ยังไม่มีค่าคอม + ไม่มีกฎ (fallback 3%)
      salesCommission: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'cm-1' }) },
      commissionRule: { findFirst: jest.fn().mockResolvedValue(null) },
      sale: {
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockResolvedValue({ id: 'sale-1' }),
        // ตอน activate ต้องหาของแถมจากใบขาย (Sale.bundleProductIds) เพื่อตัดสต็อก
        // ค่าเริ่มต้น = ไม่มีใบขาย ⇒ ไม่มีของแถม ⇒ JE A เหมือนเดิมทุกไบต์
        findFirst: jest.fn().mockResolvedValue(null),
      },
      payment: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      // C2 (ผู้สอบ รอบ 2, 2026-08-25): activate() อ่านอัตราค่าคอมสำรองจาก config
      // เมื่อสัญญาไม่ได้ระบุค่าคอม — ว่างเปล่า = ใช้ค่าตั้งต้น 10%
      systemConfig: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      journalEntry: {
        // Default: a prior down JE exists → catch-up skipped in existing tests.
        findFirst: jest.fn().mockResolvedValue({ id: 'down-je-1' }),
      },
      companyInfo: {
        findFirst: jest.fn().mockResolvedValue({ id: 'finance-co-1' }),
      },
      $transaction: makeTxMock(),
    };

    journalAutoMock = {
      createContractActivationJournal: jest.fn().mockResolvedValue(undefined),
    };
    productsMock = {
      transferOwnership: jest.fn().mockResolvedValue(undefined),
    };
    notificationsMock = {
      send: jest.fn().mockResolvedValue(undefined),
    };
    exchangeServiceMock = {
      finalizeAfterActivation: jest.fn().mockResolvedValue({
        je1aId: 'je-a1', je2Id: 'je-a2', je3Id: 'je-a3', je4Id: 'je-a4',
      }),
    };
    // Default: test-mode OFF.
    testModeMock = { isEnabled: jest.fn().mockResolvedValue(false) };

    // Task 5: SHOP wiring mocks
    shopInventoryTransferTemplate = {
      execute: jest.fn().mockResolvedValue({
        batchId: 'b', cogsEntryNo: 'c', cogsJournalEntryId: 'cj',
        revenueEntryNo: 'r', revenueJournalEntryId: 'rj',
      }),
    };
    shopDownPaymentTemplate = { execute: jest.fn().mockResolvedValue({ entryNo: 'dp', journalEntryId: 'dpj' }) };
    shopAccountResolver = {
      resolveProductAccounts: jest.fn().mockReturnValue({
        inventoryAccountCode: 'S11-2001',
        cogsAccountCode: 'S50-1101',
        revenueAccountCode: 'S41-1101',
      }),
      resolveBranchCashAccount: jest.fn().mockResolvedValue('S11-1102'),
      resolveInflowCashAccount: jest.fn(async (_branch, method) => method === 'CASH' ? 'S11-1102' : 'S11-1201'),
    };

    installmentInputVatTemplate = { execute: jest.fn().mockResolvedValue({ entryNo: 'JE-VAT', journalEntryId: 'je-vat' }) };
    // ก้อน 5 — ค่าเริ่มต้น: เครื่องไม่มีใบรับของ → NOT_ELIGIBLE (ไม่โพสต์ JE)
    prisma.goodsReceivingItem = { findUnique: jest.fn().mockResolvedValue(null) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContractWorkflowService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: notificationsMock },
        { provide: JournalAutoService, useValue: journalAutoMock },
        { provide: ProductsService, useValue: productsMock },
        { provide: ContractActivation1ATemplate, useValue: { execute: jest.fn().mockResolvedValue({ entryNo: 'JE-MOCK' }) } },
        { provide: ContractExchangeService, useValue: exchangeServiceMock },
        { provide: TestModeService, useValue: testModeMock },
        { provide: ShopInventoryTransferTemplate, useValue: shopInventoryTransferTemplate },
        { provide: ShopDownPaymentTemplate, useValue: shopDownPaymentTemplate },
        { provide: ShopAccountResolver, useValue: shopAccountResolver },
        { provide: CustomerBlacklistService, useValue: { evaluate: jest.fn().mockResolvedValue({ level: 'NONE', reasons: [], checkedAt: 't' }), evaluateMany: jest.fn().mockResolvedValue({}) } }, // ก้อน 5 C3
        { provide: InstallmentInputVatTemplate, useValue: installmentInputVatTemplate },
        { provide: StaffNotifyService, useValue: staffNotifyMock },
      ],
    }).compile();

    contractActivationTemplateMock = module.get(ContractActivation1ATemplate);
    service = module.get<ContractWorkflowService>(ContractWorkflowService);
  });

  describe('activate', () => {
    it('ก้อน 7 A16: หลังเปิดใช้แจ้ง contract.activated ผ่านท่อกลางจากข้อมูลสัญญาที่โหลดแล้ว (ไม่ทำให้ activate ล้ม)', async () => {
      staffNotifyMock.notify.mockClear();
      await service.activate('contract-1', 'activation-actor');
      await new Promise((r) => setImmediate(r));
      expect(staffNotifyMock.notify).toHaveBeenCalledTimes(1);
      expect(staffNotifyMock.notify).toHaveBeenCalledWith('contract.activated', expect.objectContaining({
        title: 'สัญญาผ่อนเปิดใช้ BC-2026-001',
        lines: expect.arrayContaining([expect.stringMatching(/^ลูกค้า /), expect.stringMatching(/ยอดจัด 21,754\.08 บาท/), 'สาขา สาขาลาดพร้าว']),
        link: '/contracts/contract-1',
        branchId: 'branch-1',
        dedupeKey: 'contract-1',
      }));
    });

    it('ก้อน 5: หลัง 1A ตัดสินภาษีซื้อของเครื่องหลักใน tx เดียวกัน — ไม่มีใบรับของ → สัญญา NOT_ELIGIBLE ไม่โพสต์ JE', async () => {
      await service.activate('contract-1', 'activation-actor');
      expect(installmentInputVatTemplate.execute).not.toHaveBeenCalled();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vatUpdate = prisma.contract.update.mock.calls.find((c: any[]) => c[0]?.data?.inputVatStatus);
      expect(vatUpdate?.[0].data).toMatchObject({ inputVatStatus: 'NOT_ELIGIBLE', inputVatReason: expect.stringContaining('ไม่มีใบรับของ') });
    });

    it('ก้อน 5: เครื่องจากใบรับของ TAX_INVOICE ที่มี receivedVat → โพสต์ Dr 11-4101 / Cr 42-1108 ผ่าน template ด้วย contractId/productId ของสัญญา หลัง 1A', async () => {
      prisma.goodsReceivingItem.findUnique.mockResolvedValue({
        receivedVat: new Prisma.Decimal('686'),
        receiving: { id: 'gr-1', grNumber: 'GR-1', supplierDocType: 'TAX_INVOICE', supplierDocNumber: 'IV-9', supplierDocDate: new Date('2026-09-29T17:00:00Z'), taxInvoiceNumber: null, taxInvoiceDate: null },
      });
      await service.activate('contract-1', 'activation-actor');
      expect(installmentInputVatTemplate.execute).toHaveBeenCalledTimes(1);
      expect(installmentInputVatTemplate.execute.mock.calls[0][0]).toMatchObject({ contractId: 'contract-1', productId: mockProduct.id, taxInvoiceNumber: 'IV-9' });
      expect(installmentInputVatTemplate.execute.mock.calls[0][1]).toBe(contractActivationTemplateMock.execute.mock.calls[0][1]);
      expect(installmentInputVatTemplate.execute.mock.calls[0][0].postedAt).toBe(contractActivationTemplateMock.execute.mock.calls[0][2]); // same checked posting date/client
      expect(contractActivationTemplateMock.execute.mock.invocationCallOrder[0]).toBeLessThan(installmentInputVatTemplate.execute.mock.invocationCallOrder[0]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vatUpdate = prisma.contract.update.mock.calls.find((c: any[]) => c[0]?.data?.inputVatStatus);
      expect(vatUpdate?.[0].data).toMatchObject({ inputVatStatus: 'CLAIMED', inputVatJournalEntryId: 'je-vat' });
    });

    it('checks the approved installment amount before activating or posting money', async () => {
      const guard = jest.spyOn(creditApproval, 'assertContractCreditApproval').mockRejectedValue(new Error('ยอดอนุมัติไม่พอ'));
      try {
        await expect(service.activate('contract-1', 'activation-actor')).rejects.toThrow('ยอดอนุมัติไม่พอ');
        expect(prisma.contract.update).not.toHaveBeenCalled();
      } finally { guard.mockRestore(); }
    });
    it('carries the persisted down tender into the activated sale', async () => {
      const transferContract = { ...mockContract, downPaymentMethod: 'BANK_TRANSFER', downPaymentReceivedAt: new Date(), downPaymentReference: 'SYNTHETIC-TRANSFER' };
      prisma.contract.findUnique.mockResolvedValue(transferContract);
      prisma.contract.findUniqueOrThrow.mockResolvedValue(transferContract);
      await service.activate('contract-1', 'activation-actor');
      expect(prisma.sale.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ paymentMethod: 'BANK_TRANSFER' }) }));
    });
    // เจ้าของ 2026-12-05: "ไม่มีค่าคอมพนักงานต่อสัญญา" — 10% ของยอดจัดคือค่าคอมร้าน (contract.storeCommission) ที่ฝั่งไฟแนนซ์จ่ายร้าน
    // ไม่ใช่ค่าคอมพนักงานขาย ⇒ เปิดใช้สัญญาผ่อนแล้วสร้างใบขายตามเดิม แต่ไม่ตั้ง SalesCommission (แทนคำตัดสิน 2026-09-20)
    it('does not create a staff sales commission when activating an installment contract', async () => {
      await service.activate('contract-1', 'activation-actor');
      expect(prisma.sale.create).toHaveBeenCalledTimes(1);
      expect(prisma.salesCommission.create).not.toHaveBeenCalled();
    });
    // review M2 (2026-10-31): the period rows locked FOR SHARE are the Bangkok-calendar month that validatePeriodOpen checks —
    // 17:30Z on 31 Oct is 00:30 on 1 Nov in Bangkok (a UTC process used to lock October rows and check November)
    it('locks the Bangkok-calendar accounting period rows before the period check', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
      jest.setSystemTime(new Date('2026-10-31T17:30:00Z'));
      try {
        await service.activate('contract-1', 'activation-actor');
      } finally {
        jest.useRealTimers();
      }
      const periodLock = prisma.$queryRaw.mock.calls.find((call: unknown[]) =>
        (call[0] as TemplateStringsArray).join('?').includes('FROM accounting_periods'),
      );
      expect(periodLock).toBeDefined();
      expect(periodLock.slice(2)).toEqual([2026, 11]);
    });

    it('activates a fully-approved DRAFT contract and writes the activation JE', async () => {
      await service.activate('contract-1', 'activation-actor');

      // Contract status flipped to ACTIVE
      expect(prisma.contract.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'contract-1' },
          data: expect.objectContaining({ status: 'ACTIVE' }),
        }),
      );
      // Wave 1 / Task 4: JE posted via ContractActivation1ATemplate
      // INSIDE the outer $transaction (tx is passed as 2nd arg).
      expect(contractActivationTemplateMock.execute).toHaveBeenCalledTimes(1);
      expect(contractActivationTemplateMock.execute).toHaveBeenCalledWith(
        'contract-1',
        expect.anything(),
        expect.any(Date), // tx client
      );
    });

    it('closes an open Repossession row for the device (resale on a new installment — 2026-09-05)', async () => {
      await service.activate('contract-1', 'activation-actor');

      expect(prisma.repossession.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.repossession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            deletedAt: null,
            status: { in: ['REPOSSESSED', 'UNDER_REPAIR', 'READY_FOR_SALE'] },
          }),
          data: expect.objectContaining({ status: 'SOLD', soldContractId: 'contract-1' }),
        }),
      );
    });

    it('passes contractId + tx to ContractActivation1ATemplate on activation', async () => {
      // Wave 1 / Task 4: template now runs inside outer $transaction so it
      // receives tx as its 2nd argument. If 1A throws, the whole activation
      // (contract status + product ownership transfer + sale row) rolls back.
      await service.activate('contract-1', 'activation-actor');

      expect(contractActivationTemplateMock.execute).toHaveBeenCalledWith(
        'contract-1',
        expect.anything(),
        expect.any(Date),
      );
    });

    it('rolls back contract activation when 1A JE throws (Wave 1 P0 W-1 atomicity)', async () => {
      // Wave 1 / Task 4: 1A is now inside outer $transaction. Mocked tx
      // re-throws callback errors so service.activate() must reject.
      contractActivationTemplateMock.execute.mockRejectedValueOnce(
        new Error('1A fail'),
      );

      await expect(service.activate('contract-1', 'activation-actor')).rejects.toThrow('1A fail');

      // The 1A template was still called once before rejecting
      expect(contractActivationTemplateMock.execute).toHaveBeenCalledTimes(1);
      // Atomicity assertion: in real Prisma the $transaction would roll back
      // every prior write. We can't assert against a real DB here, but we do
      // confirm the error escapes activate() rather than being swallowed.
    });

    // SP2 sign-then-activate: when a contract was born from an exchange request,
    // activate() must call ContractExchangeService.finalizeAfterActivation()
    // INSTEAD OF the standard ContractActivation1ATemplate (and skip Sale row).
    describe('exchange contract branch (SP2 sign-then-activate)', () => {
      const exchangeContract = {
        ...mockContract,
        id: 'contract-exch',
        contractNumber: 'EXCH-20260524-0001',
        exchangedFromContractId: 'contract-original',
      };

      beforeEach(() => {
        prisma.contract.findUnique.mockResolvedValue(exchangeContract);
      });

      it('calls finalizeAfterActivation with the contract identity + plan numbers', async () => {
        await service.activate('contract-exch', 'activation-actor');

        expect(exchangeServiceMock.finalizeAfterActivation).toHaveBeenCalledTimes(1);
        const [arg, tx] = exchangeServiceMock.finalizeAfterActivation.mock.calls[0];
        expect(arg).toMatchObject({
          id: 'contract-exch',
          productId: 'product-1',
          exchangedFromContractId: 'contract-original',
        });
        // Plan numbers are passed through so the finalize step can build A.3
        // without re-querying the contract row.
        expect(arg.financedAmount).toBeDefined();
        expect(arg.storeCommission).toBeDefined();
        // tx is the prisma transaction client
        expect(tx).toBeDefined();
      });

      it('does NOT call the standard ContractActivation1ATemplate for exchange contracts', async () => {
        await service.activate('contract-exch', 'activation-actor');
        expect(contractActivationTemplateMock.execute).not.toHaveBeenCalled();
      });

      it('does NOT create a Sale row for exchange contracts', async () => {
        await service.activate('contract-exch', 'activation-actor');
        expect(prisma.sale.create).not.toHaveBeenCalled();
      });

      it('still flips the new contract to ACTIVE + transfers product ownership to FINANCE', async () => {
        await service.activate('contract-exch', 'activation-actor');
        expect(prisma.contract.update).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'contract-exch' },
            data: expect.objectContaining({ status: 'ACTIVE' }),
          }),
        );
        expect(prisma.product.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({ id: 'product-1' }),
            data: { status: 'SOLD_INSTALLMENT' },
          }),
        );
        expect(productsMock.transferOwnership).toHaveBeenCalledWith(
          'product-1',
          'finance-co-1',
          expect.anything(),
        );
      });

      it('rolls back activation when finalizeAfterActivation throws', async () => {
        exchangeServiceMock.finalizeAfterActivation.mockRejectedValueOnce(
          new Error('finalize fail'),
        );
        await expect(service.activate('contract-exch', 'activation-actor')).rejects.toThrow('finalize fail');
        // standard 1A path was not used here
        expect(contractActivationTemplateMock.execute).not.toHaveBeenCalled();
      });
    });

    // #1679 ระยะสั้น — RESERVED ไม่มีเจ้าของในสคีมา: เปิดสัญญาบนเครื่อง RESERVED ได้เฉพาะเมื่อพิสูจน์ได้ว่า
    // ไม่มีคนอื่นถือ (ใบจอง PAID ที่ล็อกเครื่อง / ร่างสัญญาอื่นที่ยังไม่ลบบนเครื่องเดียวกัน) · IN_STOCK ผ่านตามเดิม
    describe('#1679 — RESERVED ต้องเป็นของร่างนี้เอง', () => {
      const otherDraftOnSameProduct = () =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        prisma.contract.findFirst.mockImplementation(async (args: any) =>
          args?.where?.status === 'DRAFT' ? { id: 'contract-other', contractNumber: 'BC-2026-999' } : null);

      it('RESERVED + ใบจอง PAID ล็อกเครื่องอยู่ → 409 บอกเลขใบจอง ไม่เปิดสัญญา ไม่ตัดสต็อก', async () => {
        prisma.booking.findFirst.mockResolvedValue({ bookingNumber: 'BK-20261005-0001' });
        const err = await service.activate('contract-1', 'activation-actor').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as Error).message).toBe(
          'เครื่องนี้ถูกใบจอง BK-20261005-0001 ล็อกไว้ — เปิดสัญญาไม่ได้ กรุณาเลือกเครื่องอื่นหรือยกเลิกใบจองก่อน',
        );
        expect(prisma.booking.findFirst).toHaveBeenCalledWith(expect.objectContaining({
          where: { lockedProductId: 'product-1', status: 'PAID', deletedAt: null },
        }));
        expect(prisma.contract.update).not.toHaveBeenCalled();
        expect(prisma.product.update).not.toHaveBeenCalled();
        expect(prisma.product.updateMany).not.toHaveBeenCalled();
      });

      it('ด่านใน tx: นอก tx เห็น IN_STOCK แต่ใน tx ใบจองเพิ่งล็อก (RESERVED) → 409 ก่อนเงิน/กรรมสิทธิ์ขยับ', async () => {
        prisma.product.findFirst
          .mockResolvedValueOnce({ ...mockProduct, status: 'IN_STOCK' }) // ด่านนอก tx
          .mockResolvedValueOnce(mockProduct); // ด่านใน tx — RESERVED
        prisma.booking.findFirst.mockResolvedValue({ bookingNumber: 'BK-20261005-0002' });
        await expect(service.activate('contract-1', 'activation-actor')).rejects.toThrow(/BK-20261005-0002/);
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        expect(prisma.contract.update).not.toHaveBeenCalled();
        expect(prisma.product.update).not.toHaveBeenCalled();
        expect(prisma.product.updateMany).not.toHaveBeenCalled();
        expect(contractActivationTemplateMock.execute).not.toHaveBeenCalled();
      });

      it('RESERVED + ร่างสัญญาอื่น (ยังไม่ลบ) บนเครื่องเดียวกัน → 409 บอกเลขร่างนั้น', async () => {
        otherDraftOnSameProduct();
        const err = await service.activate('contract-1', 'activation-actor').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as Error).message).toMatch(/BC-2026-999/);
        expect(prisma.contract.findFirst).toHaveBeenCalledWith(expect.objectContaining({
          where: { productId: 'product-1', id: { not: 'contract-1' }, status: 'DRAFT', deletedAt: null },
        }));
        expect(prisma.contract.update).not.toHaveBeenCalled();
        expect(prisma.product.update).not.toHaveBeenCalled();
        expect(prisma.product.updateMany).not.toHaveBeenCalled();
      });

      it('RESERVED ที่ไม่มีใครอื่นถือ (ร่างนี้จองเอง) → เปิดสัญญาได้ตามปกติ', async () => {
        await service.activate('contract-1', 'activation-actor');
        expect(prisma.booking.findFirst).toHaveBeenCalled();
        expect(prisma.contract.update).toHaveBeenCalledWith(expect.objectContaining({
          where: { id: 'contract-1' }, data: expect.objectContaining({ status: 'ACTIVE' }),
        }));
        // รอบแก้ 1: flip แบบ CAS จากสถานะที่อ่านใน tx (RESERVED) — ไม่ใช่ update ตรง ๆ
        expect(prisma.product.updateMany).toHaveBeenCalledWith({
          where: { id: 'product-1', status: 'RESERVED', deletedAt: null }, data: { status: 'SOLD_INSTALLMENT' },
        });
        expect(prisma.product.update).not.toHaveBeenCalled();
      });

      it('สัญญาจากเปลี่ยนเครื่อง: approve จองเครื่องใหม่ให้ร่าง EXCH- เอง → ด่านร่างอื่นไม่นับตัวเอง เปิดได้', async () => {
        prisma.contract.findUnique.mockResolvedValue({ ...mockContract, id: 'contract-exch', exchangedFromContractId: 'contract-original' });
        await service.activate('contract-exch', 'activation-actor');
        expect(prisma.contract.findFirst).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ id: { not: 'contract-exch' }, status: 'DRAFT' }),
        }));
        expect(exchangeServiceMock.finalizeAfterActivation).toHaveBeenCalledTimes(1);
      });

      it('IN_STOCK → เปิดได้ตามเดิม ไม่ต้องถามเจ้าของ RESERVED', async () => {
        prisma.product.findFirst.mockResolvedValue({ ...mockProduct, status: 'IN_STOCK' });
        await service.activate('contract-1', 'activation-actor');
        expect(prisma.booking.findFirst).not.toHaveBeenCalled();
        expect(prisma.contract.update).toHaveBeenCalledWith(expect.objectContaining({
          data: expect.objectContaining({ status: 'ACTIVE' }),
        }));
        expect(prisma.product.updateMany).toHaveBeenCalledWith({
          where: { id: 'product-1', status: 'IN_STOCK', deletedAt: null }, data: { status: 'SOLD_INSTALLMENT' },
        });
      });

      // รอบแก้ 1 (ผู้ตรวจอิสระ): activate ใช้ READ COMMITTED — เครื่อง IN_STOCK ถูกใบจองล็อก (CAS ของ payDeposit)
      // คั่นระหว่างอ่านใน tx กับจังหวะ flip ได้ ⇒ flip ต้องเป็น CAS บนสถานะที่อ่านมา ไม่งั้นทับ RESERVED ของใบจอง
      it('flip SOLD_INSTALLMENT CAS count 0 (สถานะเปลี่ยนคั่นกลาง) → 409 ไม่เปิดสัญญา ไม่ย้ายกรรมสิทธิ์ ไม่ลง JE', async () => {
        prisma.product.updateMany.mockResolvedValue({ count: 0 });
        const err = await service.activate('contract-1', 'activation-actor').catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as Error).message).toMatch(/สินค้าเปลี่ยนสถานะระหว่างเปิดสัญญา/);
        expect(prisma.contract.update).not.toHaveBeenCalled();
        expect(productsMock.transferOwnership).not.toHaveBeenCalled();
        expect(prisma.sale.create).not.toHaveBeenCalled();
        expect(contractActivationTemplateMock.execute).not.toHaveBeenCalled();
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Task 5: SHOP inventory-transfer JE wiring (standard branch only)
  // ─────────────────────────────────────────────────────────────────────────────

  describe('SHOP inventory-transfer wiring (Task 5 / D-1)', () => {
    // Contract with the exact values from the brief:
    // sellingPrice 20000, downPayment 2000, financedAmount 18000, storeCommission 1500
    // product category PHONE_NEW, costPrice 15000
    const shopProduct = {
      id: 'product-shop',
      name: 'Samsung A55',
      brand: 'Samsung',
      model: 'A55',
      category: 'PHONE_NEW',
      status: 'RESERVED',
      imeiSerial: '111222333444555',
      costPrice: new Prisma.Decimal(15000),
      deletedAt: null,
      prices: [],
    };
    const shopContract = {
      id: 'c-1',
      contractNumber: 'BC-2026-SHOP',
      customerId: 'customer-1',
      productId: 'product-shop',
      branchId: 'branch-1',
      salespersonId: 'user-1',
      status: 'DRAFT',
      workflowStatus: 'APPROVED',
      sellingPrice: new Prisma.Decimal(20000),
      downPayment: new Prisma.Decimal(2000),
      totalMonths: 12,
      interestRate: new Prisma.Decimal(0.08),
      interestTotal: new Prisma.Decimal(1440),
      financedAmount: new Prisma.Decimal(18000),
      storeCommission: new Prisma.Decimal(1500),
      vatAmount: new Prisma.Decimal(0),
      vatPct: new Prisma.Decimal(0.07),
      monthlyPayment: new Prisma.Decimal(1620),
      paymentDueDay: 5,
      notes: null,
      deletedAt: null,
      pdpaConsentId: 'pdpa-shop-1',
      contractHash: null,
      customer: mockCustomer,
      product: { ...shopProduct, prices: [] },
      branch: { id: 'branch-1', name: 'สาขาลาดพร้าว' },
      salesperson: { id: 'user-1', name: 'พนักงาน 1' },
      reviewedBy: null,
      interestConfig: null,
      payments: [],
      signatures: [
        { id: 's1', signerType: 'CUSTOMER', signedAt: new Date(), staffUserId: null, deletedAt: null },
        { id: 's2', signerType: 'COMPANY', signedAt: new Date(), staffUserId: 'user-1', deletedAt: null },
        { id: 's3', signerType: 'WITNESS_1', signedAt: new Date(), staffUserId: 'user-1', deletedAt: null },
        { id: 's4', signerType: 'WITNESS_2', signedAt: new Date(), staffUserId: 'user-1', deletedAt: null },
      ],
      eDocuments: [],
      contractDocuments: [],
      creditCheck: { id: 'cc-shop', status: 'APPROVED' },
    };

    beforeEach(() => {
      prisma.contract.findUnique.mockResolvedValue(shopContract);
      prisma.product.findUnique.mockResolvedValue(shopProduct);
      prisma.product.findFirst.mockResolvedValue(shopProduct);
      // Default: down JE already exists → catch-up skipped.
      prisma.journalEntry.findFirst.mockResolvedValue({ id: 'down-je-1' });
    });

    it('posts ShopInventoryTransfer with salePrice = down + financed at activation', async () => {
      await service.activate('c-1', 'activation-actor');
      const input = shopInventoryTransferTemplate.execute.mock.calls[0][0];
      // D-8: salePrice must be down + financed (2000 + 18000 = 20000), NOT raw sellingPrice
      expect(input.salePrice.toString()).toBe('20000');
      expect(input.downAmount.toString()).toBe('2000');
      expect(input.financedAmount.toString()).toBe('18000');
      expect(input.commission.toString()).toBe('1500');
      expect(input.costPrice.toString()).toBe('15000');
      expect(input).toMatchObject({
        inventoryAccountCode: 'S11-2001',
        cogsAccountCode: 'S50-1101',
        revenueAccountCode: 'S41-1101',
        idempotencyKey: 'shop-inventory-transfer:c-1',
      });
      // Called with the outer tx as second argument (atomicity guarantee)
      expect(shopInventoryTransferTemplate.execute.mock.calls[0][1]).toBeDefined();
    });

    // ── ของแถมต้องตัดสต็อกทุกครั้ง (คำสั่งเจ้าของ 2026-08-26) ────────────────
    // เดิม markBundleProductsSold พลิกของแถมเป็น SOLD_CASH ตอนสร้างใบขาย
    // แต่ไม่มีใครตัดต้นทุนออกจากสต็อก ⇒ สินค้าคงเหลือสูงเกินจริงถาวร
    it('ของแถมในใบขายถูกส่งเข้า template เพื่อตัดสต็อก — แยกบัญชีตามหมวด', async () => {
      prisma.sale.findFirst.mockResolvedValue({ id: 'sale-existing', sellingPrice: new Prisma.Decimal(20000), bundleProductIds: ['gift-1', 'gift-2'] });
      prisma.product.findMany.mockResolvedValue([
        { id: 'gift-1', category: 'ACCESSORY', costPrice: new Prisma.Decimal(450) },
        { id: 'gift-2', category: 'MOBILE_NEW', costPrice: new Prisma.Decimal(0) },
      ]);

      await service.activate('c-1', 'activation-actor');

      const input = shopInventoryTransferTemplate.execute.mock.calls[0][0];
      expect(input.bundleCosts).toHaveLength(2);
      const gift1 = input.bundleCosts.find((b: { productId: string }) => b.productId === 'gift-1');
      expect(gift1.cost.toString()).toBe('450');
      // บัญชีของแถมต้อง resolve จาก **หมวดของชิ้นนั้น** ไม่ใช่หมวดเครื่องหลัก
      // (resolver ถูก mock ให้คืนค่าเดียว จึงปักที่ argument แทนค่าที่คืนมา)
      expect(shopAccountResolver.resolveProductAccounts).toHaveBeenCalledWith('ACCESSORY');
      // ค้นด้วย contractId ของสัญญานี้ และไม่เอาใบขายที่ถูกลบ
      expect(prisma.sale.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { contractId: 'c-1', deletedAt: null } }),
      );
    });

    it('ไม่มีใบขาย/ไม่มีของแถม → bundleCosts ว่าง (พฤติกรรมเดิม)', async () => {
      await service.activate('c-1', 'activation-actor');
      expect(shopInventoryTransferTemplate.execute.mock.calls[0][0].bundleCosts).toEqual([]);
      // ไม่มีของแถม = ไม่ต้องไปดึงสินค้าเลย
      expect(prisma.product.findMany).not.toHaveBeenCalled();
    });

    // ── C1 (คำวินิจฉัยผู้สอบบัญชี 2026-08-24) ────────────────────────────────
    // "ทำไมต้องตั้ง เพราะเป็นรายได้ หน้าร้าน S41-1201 รายได้ - ค่าคอมจาก FINANCE"
    // สัญญาที่ไม่ระบุค่าคอม: FINANCE (1A) ตั้งเจ้าหนี้ 21-1102 = 10% ของยอดจัด
    // ส่วน SHOP เดิมตั้ง 0 ⇒ ค่าคอมโผล่สมุดเดียว (COMMISSION_ONLY_GAP)
    it('สัญญาไม่ระบุค่าคอม → SHOP ตั้ง fallback 10% ให้ตรง FINANCE (ไม่ใช่ 0)', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...shopContract,
        storeCommission: null,
      });

      await service.activate('c-1', 'activation-actor');

      const input = shopInventoryTransferTemplate.execute.mock.calls[0][0];
      // 18000 × 10% = 1800 — ตัวเลขเดียวกับที่ ContractActivation1ATemplate ตั้งบน 21-1102
      expect(input.commission.toString()).toBe('1800');
      expect(input.commission.toString()).not.toBe('0');
    });

    // C2 (ผู้สอบ รอบ 2): "ตั้งอัตราสำรอง (แก้ไขได้)"
    it('อัตราสำรองอ่านจาก config — ตั้ง 5% แล้ว SHOP ได้ 900 ไม่ใช่ 1800', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...shopContract,
        storeCommission: null,
      });
      prisma.systemConfig.findMany.mockResolvedValue([
        { key: 'store_commission_pct', value: '0.05' },
      ]);

      await service.activate('c-1', 'activation-actor');

      // 18000 × 5% = 900
      const input = shopInventoryTransferTemplate.execute.mock.calls[0][0];
      expect(input.commission.toString()).toBe('900');
    });

    it('ค่าคอมที่ resolve ได้ถูกเขียนกลับลงสัญญา — replay แล้วได้เลขเดิมเสมอ', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...shopContract,
        storeCommission: null,
      });

      await service.activate('c-1', 'activation-actor');

      // ต้องมี update ที่เซ็ต storeCommission ก่อน 1A จะอ่าน
      // (ไม่งั้นอัตราถูกแก้วันหลัง = สองสมุดคำนวณใหม่ได้คนละตัว)
      // makeTxMock ส่ง `prisma` ตัวเดียวกันเข้าไปเป็น tx
      const pinned = prisma.contract.update.mock.calls.find(
        (c: [{ data?: { storeCommission?: unknown } }]) => c[0]?.data?.storeCommission != null,
      );
      expect(pinned).toBeDefined();
      expect(pinned![0].data.storeCommission.toString()).toBe('1800');
    });

    it('ค่าคอม 0 ที่ระบุมาจริง → คง 0 ไม่ถูกยัด fallback', async () => {
      prisma.contract.findUnique.mockResolvedValue({
        ...shopContract,
        storeCommission: new Prisma.Decimal(0),
      });

      await service.activate('c-1', 'activation-actor');

      const input = shopInventoryTransferTemplate.execute.mock.calls[0][0];
      expect(input.commission.toString()).toBe('0');
    });

    it('posts a catch-up only with recorded down receipt evidence', async () => {
      prisma.contract.findUnique.mockResolvedValue({ ...shopContract, downPaymentMethod: 'CASH', downPaymentReceivedAt: new Date() });
      // Receipt metadata exists, but the ledger entry is missing.
      prisma.journalEntry.findFirst.mockResolvedValue(null);
      shopAccountResolver.resolveBranchCashAccount.mockResolvedValue('S11-1102');
      await service.activate('c-1', 'activation-actor');
      expect(shopDownPaymentTemplate.execute).toHaveBeenCalledTimes(1);
      expect(shopDownPaymentTemplate.execute.mock.calls[0][0]).toMatchObject({
        idempotencyKey: 'shop-down-payment:c-1',
        cashAccountCode: 'S11-1102',
      });
    });

    it('does not invent a historical receipt without evidence', async () => {
      prisma.journalEntry.findFirst.mockResolvedValue(null);
      await expect(service.activate('c-1', 'activation-actor')).rejects.toThrow('ไม่พบหลักฐานรับเงินดาวน์');
      expect(shopDownPaymentTemplate.execute).not.toHaveBeenCalled();
    });

    it('skips the catch-up when a down JE already exists (post-Task-6 contract)', async () => {
      prisma.journalEntry.findFirst.mockResolvedValue({ id: 'down-je-1' });
      await service.activate('c-1', 'activation-actor');
      expect(shopDownPaymentTemplate.execute).not.toHaveBeenCalled();
    });

    it('does NOT post SHOP JEs for exchange contracts (exchange branch only)', async () => {
      const exchangeShopContract = {
        ...shopContract,
        id: 'c-exch',
        exchangedFromContractId: 'c-original',
      };
      prisma.contract.findUnique.mockResolvedValue(exchangeShopContract);
      await service.activate('c-exch', 'activation-actor');
      expect(shopInventoryTransferTemplate.execute).not.toHaveBeenCalled();
      expect(shopDownPaymentTemplate.execute).not.toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // submitForReview — Step 1 credit gate (test-mode aware)
  // ─────────────────────────────────────────────────────────────────────────────

  describe('submitForReview — credit gate (Step 1)', () => {
    const submittable = {
      ...mockContract,
      workflowStatus: 'CREATING',
      creditCheck: null, // no approved credit check → gate would normally fire
    };

    const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

    afterEach(() => {
      process.env.NODE_ENV = ORIGINAL_NODE_ENV;
    });

    it('throws the credit error in production when test-mode is OFF', async () => {
      process.env.NODE_ENV = 'production';
      testModeMock.isEnabled.mockResolvedValue(false);
      prisma.contract.findUnique.mockResolvedValue(submittable);

      await expect(service.submitForReview('contract-1', 'user-1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('skips the credit error in production when test-mode is ON', async () => {
      process.env.NODE_ENV = 'production';
      testModeMock.isEnabled.mockResolvedValue(true);
      prisma.contract.findUnique.mockResolvedValue(submittable);

      // Should NOT throw the credit-gate error and should proceed to update.
      await service.submitForReview('contract-1', 'user-1');
      expect(prisma.contract.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'contract-1' },
          data: expect.objectContaining({ workflowStatus: 'PENDING_REVIEW' }),
        }),
      );
    });
  });
});

afterEach(() => jest.restoreAllMocks());
