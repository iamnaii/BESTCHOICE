import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { PaySolutionsService } from './paysolutions.service';
import { PaySolutionsIntentService } from './services/paysolutions-intent.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { LineOaService } from '../line-oa/line-oa.service';
import { IntegrationConfigService } from '../integrations/integration-config.service';
import { OnlineOrderSaleAdapter } from '../shop-orders/online-order-sale.adapter';
import { ProductsService } from '../products/products.service';
import { JournalAutoService } from '../journal/journal-auto.service';
import { PaymentReceiptTemplate } from '../journal/cpa-templates/payment-receipt.template';
import { Vat60dayReversalTemplate } from '../journal/cpa-templates/vat-60day-reversal.template';
import { PaymentsService } from '../payments/payments.service';
import { BadDebtService } from '../accounting/bad-debt.service';

// We don't care about the underlying Sentry transport during unit tests —
// captureException is spied on directly in the JE-failure test.
jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(),
  captureMessage: jest.fn(),
}));

describe('PaySolutionsService.handlePaymentCallback — payment JE (F-1-003)', () => {
  let service: PaySolutionsService;
  let prisma: any;
  let journalAuto: { createPaymentJournal: jest.Mock };
  let paymentReceiptTemplate: { execute: jest.Mock };
  let badDebtService: { reverseStageOnPayment: jest.Mock };
  const paymentId = 'pay-1';
  const contractId = 'ct-1';
  const linkId = 'link-1';

  beforeEach(async () => {
    // Reset shared Sentry mocks so assertions in one test don't leak.
    (Sentry.captureException as jest.Mock).mockClear();
    (Sentry.captureMessage as jest.Mock).mockClear();

    // Tx mock surface used inside the $transaction callback. It must mirror
    // the Prisma client surface used in the production path: paymentLink
    // updateMany, payment findMany/update.
    const txMock = {
      paymentLink: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      payment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: paymentId,
            contractId,
            installmentNo: 1,
            amountDue: new Prisma.Decimal(1000),
            amountPaid: new Prisma.Decimal(0),
            lateFee: new Prisma.Decimal(0),
            lateFeeWaived: false,
            monthlyPrincipal: new Prisma.Decimal(800),
            monthlyInterest: new Prisma.Decimal(150),
            monthlyCommission: new Prisma.Decimal(50),
            vatAmount: new Prisma.Decimal(0),
          },
        ]),
        update: jest.fn().mockResolvedValue({
          id: paymentId,
          installmentNo: 1,
          amountPaid: new Prisma.Decimal(1000),
          monthlyPrincipal: new Prisma.Decimal(800),
          monthlyInterest: new Prisma.Decimal(150),
          monthlyCommission: new Prisma.Decimal(50),
          vatAmount: new Prisma.Decimal(0),
          lateFee: new Prisma.Decimal(0),
          lateFeeWaived: false,
          paidDate: new Date(),
          status: 'PAID',
        }),
        count: jest.fn().mockResolvedValue(0),
      },
      contract: {
        // webhook อ่านสถานะสัญญาในธุรกรรม ก่อนแก้แถวงวด (ตั้งลูกหนี้งวด ณ วันรับเงิน)
        findUnique: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
        update: jest.fn().mockResolvedValue({ productId: null }),
        // Used by ensureInstallmentSchedules only when the schedule is missing.
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: contractId,
          totalMonths: 12,
          financedAmount: new Prisma.Decimal(10000),
          interestTotal: new Prisma.Decimal(1190),
          monthlyPayment: new Prisma.Decimal('1515.83'),
          paymentDueDay: 5,
          createdAt: new Date(2026, 0, 10),
        }),
      },
      // C2 fix: in-tx JE post calls tx.installmentSchedule.findUnique to map
      // installmentNo → installmentScheduleId. PR-843/I2 Phase 3 3b: the select
      // now also reads vat60dayJournalEntryId (null here = no 60-day reversal).
      // `count` + `createMany` back the lazy-gen recovery (ensureInstallmentSchedules);
      // count>0 => skip generation (the common post-#753 case), so existing
      // assertions are unaffected.
      installmentSchedule: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'inst-sched-1', vat60dayJournalEntryId: null }),
        count: jest.fn().mockResolvedValue(1),
        createMany: jest.fn().mockResolvedValue({ count: 12 }),
      },
    };

    prisma = {
      paymentLink: {
        findFirst: jest.fn().mockResolvedValue({
          id: linkId,
          token: 'refno-1',
          status: 'ACTIVE',
          contractId,
          paymentId,
          amount: new Prisma.Decimal(1000),
          savingPlanId: null,
          payment: { id: paymentId },
        }),
        update: jest.fn(),
      },
      // คำตัดสินเจ้าของ #45 — บัญชีรับเงินของ Pay Solutions (`resolvePaySolutionsDepositAccount`) · ไม่มีค่าตั้ง = 11-1201
      paymentMethodConfig: { findFirst: jest.fn().mockResolvedValue(null) },
      partialPaymentLink: {
        // Default: no partial-payment link exists for this refno (regular path).
        findUnique: jest.fn().mockResolvedValue(null),
      },
      companyInfo: {
        findFirst: jest.fn().mockImplementation((args: any) => {
          if (args?.where?.companyCode === 'SHOP') return Promise.resolve({ id: 'co-shop' });
          if (args?.where?.companyCode === 'FINANCE') return Promise.resolve({ id: 'co-finance' });
          return Promise.resolve({ id: 'co-finance' });
        }),
      },
      // F-1-003 follow-up: real OWNER user resolution for JE.createdById FK.
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: 'user-system-1' }),
      },
      contract: {
        findUnique: jest.fn().mockResolvedValue({
          id: contractId,
          contractNumber: 'CT-2026-0001',
          branchId: 'br-1',
        }),
      },
      installmentSchedule: {
        findUnique: jest.fn().mockResolvedValue({ id: 'inst-sched-1' }),
      },
      // Both the main tx and the post-tx JE-only tx invoke the same callback
      // signature — txMock works for both since JE only needs a Prisma client
      // surface (the real JournalAutoService is mocked).
      $transaction: jest.fn().mockImplementation(async (cb: any) => cb(txMock)),
      __tx: txMock,
    };

    journalAuto = {
      createPaymentJournal: jest.fn().mockResolvedValue('je-1'),
    };

    const lineOa = {} as Partial<LineOaService>;
    const integrationConfig = {
      getValue: jest.fn().mockResolvedValue(''),
    } as Partial<IntegrationConfigService>;
    const config = {
      get: jest.fn().mockImplementation((_k: string, def?: string) => def ?? ''),
    } as Partial<ConfigService>;
    const saleAdapter = {} as Partial<OnlineOrderSaleAdapter>;
    const products = {
      transferOwnership: jest.fn().mockResolvedValue(undefined),
    } as Partial<ProductsService>;

    const mod: TestingModule = await Test.createTestingModule({
      providers: [
        PaySolutionsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: config },
        { provide: LineOaService, useValue: lineOa },
        { provide: IntegrationConfigService, useValue: integrationConfig },
        { provide: OnlineOrderSaleAdapter, useValue: saleAdapter },
        { provide: ProductsService, useValue: products },
        { provide: JournalAutoService, useValue: journalAuto },
        { provide: PaymentReceiptTemplate, useValue: { execute: jest.fn().mockResolvedValue({ entryNo: 'JE-MOCK', split: {} }) } },
        { provide: Vat60dayReversalTemplate, useValue: { execute: jest.fn().mockResolvedValue(null) } },
        { provide: PaymentsService, useValue: { recordPayment: jest.fn() } },
        { provide: BadDebtService, useValue: { reverseStageOnPayment: jest.fn().mockResolvedValue(null) } },
      ],
    }).compile();

    paymentReceiptTemplate = mod.get(PaymentReceiptTemplate);
    badDebtService = mod.get(BadDebtService);
    service = mod.get<PaySolutionsService>(PaySolutionsService);
    // Suppress notification-side-effect logs/throws — we don't test those here.
    jest
      .spyOn<any, any>(service as any, 'sendPaymentSuccessNotification')
      .mockResolvedValue(undefined);
    jest
      .spyOn<any, any>(service as any, 'sendEarlyPayoffSuccessNotification')
      .mockResolvedValue(undefined);
  });

  it('posts payment JE on successful webhook callback (F-1-003, C2 in-tx)', async () => {
    await service.handlePaymentCallback({
      refno: 'refno-1',
      result_code: '00',
      order_no: 'order-1',
      transaction_id: 'tx-1',
      total: '1000',
    });

    // PR-843/I2 Phase 3 3b: JE posted via the PaymentReceiptTemplate primitive
    // INSIDE the tx (2nd arg = outer tx for atomicity). The primitive receives
    // the per-receipt DELTA (here delta=1000, the full installment) — NOT the
    // legacy cumulative `amountReceived` — plus isFinalReceipt + paymentId.
    expect(paymentReceiptTemplate.execute).toHaveBeenCalledTimes(1);
    expect(paymentReceiptTemplate.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        installmentScheduleId: 'inst-sched-1',
        debitAccountCode: '11-1201', // คำตัดสินเจ้าของ #45 — บัญชีรับเงินของ Pay Solutions (เดิม 11-1202)
        isFinalReceipt: true,
        paymentId,
      }),
      prisma.__tx,
    );
    // Delta is the DELTA applied this webhook (1000), never cumulative.
    const jeInput = paymentReceiptTemplate.execute.mock.calls[0][0];
    expect(jeInput.delta.toString()).toBe('1000');
  });

  it('ordinary single-installment payment — reverseStageOnPayment fires once with (contractId, tx) after the receipt JE (ECL follow-up to C1)', async () => {
    await service.handlePaymentCallback({
      refno: 'refno-1',
      result_code: '00',
      order_no: 'order-1',
      transaction_id: 'tx-1',
      total: '1000',
    });

    expect(badDebtService.reverseStageOnPayment).toHaveBeenCalledTimes(1);
    expect(badDebtService.reverseStageOnPayment).toHaveBeenCalledWith(contractId, prisma.__tx);
  });

  it('hook throwing rolls back the whole webhook tx — matches the orchestrator\'s Sentry-capture-then-rethrow semantics (payment-receipt-orchestrator.ts:478-485), NOT a swallowed/non-blocking failure', async () => {
    const eclError = new Error('ECL reverse JE failed (unbalanced)');
    badDebtService.reverseStageOnPayment.mockRejectedValueOnce(eclError);

    // Same atomicity contract as a receipt-JE failure (see the sibling
    // 'C2 fix: JE failure inside tx rolls back Payment.update' test below):
    // the $transaction callback throws, Prisma aborts the whole tx, and the
    // rejection propagates out of handlePaymentCallback — no orphan PAID
    // rows AND no orphan un-released ECL allowance can exist.
    await expect(
      service.handlePaymentCallback({
        refno: 'refno-1',
        result_code: '00',
        order_no: 'order-1',
        transaction_id: 'tx-1',
        total: '1000',
      }),
    ).rejects.toThrow(/ECL reverse JE failed/);

    // The hook WAS called (mock counts even though it threw) with the exact
    // same call shape as the success case.
    expect(badDebtService.reverseStageOnPayment).toHaveBeenCalledWith(contractId, prisma.__tx);
    // Sentry captured the failure with contract context BEFORE rethrowing.
    expect(Sentry.captureException as jest.Mock).toHaveBeenCalledWith(
      eclError,
      expect.objectContaining({ extra: expect.objectContaining({ contractId }) }),
    );
  });

  it('lazy-generates the schedule for a legacy contract (no rows) then still posts the 2B JE', async () => {
    // PAID-no-JE fix: a pre-#753 contract has no installment_schedules. Before
    // the fix the 2B JE was silently skipped → PAID installment with no ledger.
    // Now ensureInstallmentSchedules materialises the schedule in-tx first.
    prisma.__tx.installmentSchedule.count.mockResolvedValueOnce(0);

    await service.handlePaymentCallback({
      refno: 'refno-1',
      result_code: '00',
      order_no: 'order-1',
      transaction_id: 'tx-1',
      total: '1000',
    });

    // Schedule materialised in-tx ...
    expect(prisma.__tx.installmentSchedule.createMany).toHaveBeenCalledTimes(1);
    // ... and the receipt JE still posts — no orphan PAID-without-ledger.
    expect(paymentReceiptTemplate.execute).toHaveBeenCalledTimes(1);
  });

  it('alarms via Sentry (keeps PAID, never rolls back) when the schedule cannot be generated', async () => {
    (Sentry.captureException as jest.Mock).mockClear();
    // Data anomaly: no schedule rows AND ungeneratable (totalMonths=0), and the
    // post-gen lookup still finds nothing → must NOT silently skip the ledger.
    prisma.__tx.installmentSchedule.count.mockResolvedValueOnce(0);
    prisma.__tx.contract.findUniqueOrThrow.mockResolvedValueOnce({
      id: contractId,
      totalMonths: 0,
      financedAmount: new Prisma.Decimal(0),
      interestTotal: null,
      monthlyPayment: null,
      paymentDueDay: null,
      createdAt: new Date(2026, 0, 10),
    });
    prisma.__tx.installmentSchedule.findUnique.mockResolvedValueOnce(null);

    // Does not throw — the customer's payment is real and stays PAID.
    await service.handlePaymentCallback({
      refno: 'refno-1',
      result_code: '00',
      order_no: 'order-1',
      transaction_id: 'tx-1',
      total: '1000',
    });

    expect(prisma.__tx.installmentSchedule.createMany).not.toHaveBeenCalled();
    expect(paymentReceiptTemplate.execute).not.toHaveBeenCalled();
    expect(Sentry.captureException as jest.Mock).toHaveBeenCalled();
  });

  it('C2 fix: JE failure inside tx rolls back Payment.update — no orphan PAID rows', async () => {
    // C2 fix (2026-05-14): the previous behavior swallowed JE errors AFTER
    // the Payment.update committed → orphan PAID rows with no ledger entries.
    // Now the JE post lives INSIDE the same $transaction, so a JE rejection
    // throws out of the tx callback → Prisma aborts the whole tx → no
    // orphan PAID rows can exist.
    paymentReceiptTemplate.execute.mockRejectedValueOnce(
      new Error('JE post failed (unbalanced)'),
    );

    // The error propagates because the $transaction wrapper re-throws on
    // callback failure. The test asserts that behavior — webhook handler
    // does not swallow this (legitimate atomicity over P2 acknowledgement
    // for an INVALID-data error like an unbalanced JE).
    await expect(
      service.handlePaymentCallback({
        refno: 'refno-1',
        result_code: '00',
        order_no: 'order-1',
        transaction_id: 'tx-1',
        total: '1000',
      }),
    ).rejects.toThrow(/JE post failed/);

    // The template WAS called (mock counts even with thrown error)
    expect(paymentReceiptTemplate.execute).toHaveBeenCalled();
    // And it was called with the outer tx as the second arg (atomicity)
    expect(paymentReceiptTemplate.execute).toHaveBeenCalledWith(
      expect.any(Object),
      prisma.__tx, // outerTx passed through
    );
  });

  it('skips JE entirely when no OWNER user is present (FK-violation guard)', async () => {
    (prisma.user.findFirst as jest.Mock).mockResolvedValueOnce(null);

    await service.handlePaymentCallback({
      refno: 'refno-1',
      result_code: '00',
      order_no: 'order-1',
      transaction_id: 'tx-1',
      total: '1000',
    });

    // No JE was attempted — guard prevents FK violation. The Payment.update
    // still happens (the systemUserId check gates JE only, not the payment
    // mutation), which is acceptable because the JE can be reconciled later.
    expect(paymentReceiptTemplate.execute).not.toHaveBeenCalled();
    expect(prisma.__tx.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PAID' }),
      }),
    );
    expect(Sentry.captureMessage as jest.Mock).toHaveBeenCalledWith(
      expect.stringContaining('no OWNER user'),
      expect.objectContaining({ level: 'error' }),
    );
  });
});

/**
 * CRM ก้อน 3 · review m10 — DB spec ของหน้าร้านผูก intent ตรง จึงไม่เห็นถ้า facade ทิ้ง `shop` (ทิ้งแล้วได้ 400 "กรุณาระบุ LINE ID"
 * แบบปิดไว้ก่อน แต่หน้าร้านชำระไม่ได้เลย)
 */
describe('PaySolutionsService facade — createPaymentIntent', () => {
  afterEach(() => jest.restoreAllMocks());

  it('ส่ง shop (CRM ก้อน 3) ต่อให้ intent ครบทุกพารามิเตอร์ตามลำดับ', async () => {
    const spy = jest
      .spyOn(PaySolutionsIntentService.prototype, 'createPaymentIntent')
      .mockResolvedValue({ paymentId: 'p', paymentUrl: 'u', gatewayRef: 'g' });
    const config = { get: (_k: string, def?: string) => def ?? '' };
    const facade = new PaySolutionsService(
      {} as never,
      config as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const shop = { customerId: 'c1', returnUrlBase: 'https://shop.test/contract' };
    await facade.createPaymentIntent('con1', 100, 'd', undefined, 3, undefined, shop);
    expect(spy).toHaveBeenCalledWith('con1', 100, 'd', undefined, 3, undefined, shop);
  });
});
