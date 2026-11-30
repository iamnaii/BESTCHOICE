import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, GoneException, NotFoundException } from '@nestjs/common';
import { LiffApiController, LIFF_REGISTER_GONE_MESSAGE } from './liff-api.controller';
import { LiffApiService } from './liff-api.service';
import { PaymentLinkService } from './payment-links/payment-link.service';
import { ContractPaymentService } from '../contracts/contract-payment.service';
import { DocumentsService } from '../contracts/documents.service';
import { PrismaService } from '../../prisma/prisma.service';
import { LiffTokenGuard } from './guards/liff-token.guard';
import { Request } from 'express';

function mockReq(lineId: string): Request {
  return { liffUserId: lineId } as unknown as Request;
}

describe('LiffApiController', () => {
  let controller: LiffApiController;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let liffService: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let paymentLinkService: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let contractPaymentService: any;

  beforeEach(async () => {
    liffService = {
      findCustomerContractsFull: jest.fn(),
      findCustomerPaymentHistory: jest.fn(),
      findCustomerProfile: jest.fn(),
      unlinkLineAccount: jest.fn(),
      findCustomerByLineId: jest.fn(),
      findContractForCustomer: jest.fn(),
      assertPaymentLinkQuota: jest.fn().mockResolvedValue(undefined),
      getConsentStatus: jest.fn(),
      updateConsent: jest.fn(),
    };

    paymentLinkService = {
      createPaymentLink: jest.fn(),
    };

    contractPaymentService = {
      getEarlyPayoffQuote: jest.fn(),
      // #24 ด่านต้นทาง (คำขอคืนเงินที่รอผลธนาคาร) — ผ่านเป็นค่าเริ่มต้น
      assertNoPendingBankRefundForPayoff: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LiffApiController],
      providers: [
        { provide: LiffApiService, useValue: liffService },
        { provide: PaymentLinkService, useValue: paymentLinkService },
        { provide: ContractPaymentService, useValue: contractPaymentService },
        { provide: DocumentsService, useValue: {} },
        { provide: PrismaService, useValue: {} },
      ],
    })
      .overrideGuard(LiffTokenGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<LiffApiController>(LiffApiController);
  });

  // ─── getLiffContracts ───────────────────────────────

  describe('getLiffContracts', () => {
    it('returns contracts for valid customer', async () => {
      const mockData = { customer: { name: 'สมชาย' }, contracts: [] };
      liffService.findCustomerContractsFull.mockResolvedValue(mockData);

      const result = await controller.getLiffContracts(mockReq('U_line'));
      expect(result).toEqual(mockData);
    });

    it('throws NotFoundException when customer not found', async () => {
      liffService.findCustomerContractsFull.mockResolvedValue(null);
      await expect(controller.getLiffContracts(mockReq('U_line')))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ─── liffRegisterLookup / liffRegisterConfirm (ปิดแล้ว — Task 19) ─────────
  // ผูกด้วยเบอร์อย่างเดียวไม่มี OTP — ตอนนี้ตอบ 410 โดยไม่เรียก service ใดเลย (HTTP-level:
  // liff-register-gone.http.spec.ts) · ทางผูกเดียวคือ /liff/finance-verify (VerificationService)

  describe('liffRegisterLookup / liffRegisterConfirm', () => {
    it('lookup → GoneException (410) ชี้ไปทางยืนยันด้วย OTP · ไม่แตะ service', () => {
      expect(() => controller.liffRegisterLookup()).toThrow(GoneException);
      expect(() => controller.liffRegisterLookup()).toThrow(LIFF_REGISTER_GONE_MESSAGE);
      expect(LIFF_REGISTER_GONE_MESSAGE).toContain('OTP');
      for (const fn of Object.values(liffService)) expect(fn).not.toHaveBeenCalled();
    });

    it('confirm → GoneException (410) · ไม่แตะ service', () => {
      expect(() => controller.liffRegisterConfirm()).toThrow(GoneException);
      for (const fn of Object.values(liffService)) expect(fn).not.toHaveBeenCalled();
    });
  });

  // ─── getLiffPaymentHistory ──────────────────────────

  describe('getLiffPaymentHistory', () => {
    it('returns history for valid customer', async () => {
      const mockData = { customer: { name: 'สมชาย' }, payments: [] };
      liffService.findCustomerPaymentHistory.mockResolvedValue(mockData);

      const result = await controller.getLiffPaymentHistory(mockReq('U_line'));
      expect(result).toEqual(mockData);
    });

    it('throws NotFoundException when customer not found', async () => {
      liffService.findCustomerPaymentHistory.mockResolvedValue(null);
      await expect(controller.getLiffPaymentHistory(mockReq('U_line')))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ─── getLiffProfile ─────────────────────────────────

  describe('getLiffProfile', () => {
    it('returns profile for valid customer', async () => {
      const mockData = { name: 'สมชาย', phone: '081xxx', lineDisplayName: '-', contractCount: 2, totalPoints: 100 };
      liffService.findCustomerProfile.mockResolvedValue(mockData);

      const result = await controller.getLiffProfile(mockReq('U_line'));
      expect(result).toEqual(mockData);
    });

    it('throws NotFoundException when customer not found', async () => {
      liffService.findCustomerProfile.mockResolvedValue(null);
      await expect(controller.getLiffProfile(mockReq('U_line')))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ─── unlinkLine ─────────────────────────────────────

  describe('unlinkLine', () => {
    it('returns success on valid unlink', async () => {
      liffService.unlinkLineAccount.mockResolvedValue({ success: true });
      const result = await controller.unlinkLine(mockReq('U_line'));
      expect(result.success).toBe(true);
    });

    it('throws BadRequestException when unlink fails', async () => {
      liffService.unlinkLineAccount.mockResolvedValue({ success: false, error: 'ไม่พบ' });
      await expect(controller.unlinkLine(mockReq('U_line')))
        .rejects.toThrow(BadRequestException);
    });
  });

  // ─── liffCreatePaymentLink ──────────────────────────

  describe('liffCreatePaymentLink', () => {
    it('creates payment link for valid contract', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1', name: 'สมชาย' });
      liffService.findContractForCustomer.mockResolvedValue({ id: 'con1', contractNumber: 'BC-001' });
      paymentLinkService.createPaymentLink.mockResolvedValue({ url: 'https://pay/tok', token: 'tok' });

      const result = await controller.liffCreatePaymentLink(
        mockReq('U_line'),
        { contractId: 'con1' },
      );
      expect(liffService.assertPaymentLinkQuota).toHaveBeenCalledWith('con1');
      expect(result).toEqual({ url: 'https://pay/tok', token: 'tok' });
    });

    it('throws NotFoundException when customer not found', async () => {
      liffService.findCustomerByLineId.mockResolvedValue(null);
      await expect(
        controller.liffCreatePaymentLink(mockReq('U_line'), { contractId: 'con1' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when contract not owned by customer', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1' });
      liffService.findContractForCustomer.mockResolvedValue(null);
      await expect(
        controller.liffCreatePaymentLink(mockReq('U_line'), { contractId: 'con_other' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when rate limited (5/24h)', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1' });
      liffService.findContractForCustomer.mockResolvedValue({ id: 'con1' });
      liffService.assertPaymentLinkQuota.mockRejectedValue(
        new BadRequestException('สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง'),
      );

      await expect(
        controller.liffCreatePaymentLink(mockReq('U_line'), { contractId: 'con1' }),
      ).rejects.toThrow(BadRequestException);
      expect(paymentLinkService.createPaymentLink).not.toHaveBeenCalled();
    });
  });

  // ─── getLiffEarlyPayoffQuote ─────────────────────────

  describe('getLiffEarlyPayoffQuote', () => {
    it('returns quote for active contract with mapped fields', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1', name: 'สมชาย' });
      liffService.findContractForCustomer.mockResolvedValue({
        id: 'con1', contractNumber: 'BC-001', status: 'ACTIVE',
      });
      contractPaymentService.getEarlyPayoffQuote.mockResolvedValue({
        totalPayoff: 8500,
        remainingMonths: 4,
        remainingCost: 6000,
        grossProfit: 2000,
        discountAmount: 1000,
        advancePayment: 500,
        unpaidLateFees: 100,
      });

      const result = await controller.getLiffEarlyPayoffQuote(mockReq('U_line'), 'con1');
      expect(result.totalPayoff).toBe(8500);
      expect(result.contractNumber).toBe('BC-001');
      expect(result.customerName).toBe('สมชาย');
      expect(result.remainingPrincipal).toBe(6000);
      expect(result.remainingInterest).toBe(2000);
      expect(result.discount).toBe(1000);
      expect(result.partiallyPaidCredit).toBe(500);
      expect(result.unpaidLateFees).toBe(100);
    });

    it('PR5ข: เงินรับล่วงหน้าถังรวมที่ยอดปิดหัก รวมในแถว "หักยอดชำระบางส่วน" (ยอดชำระล่วงหน้า 300 + ถังรวม 500 = 800) ⇒ ยอดเต็มก่อนหักส่วนลดบนไลน์ = ยอดค้างเต็ม 18,189.96', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1', name: 'สมชาย' });
      liffService.findContractForCustomer.mockResolvedValue({
        id: 'con1',
        contractNumber: 'BC-001',
        status: 'ACTIVE',
      });
      // ตัวอย่างที่เจ้าของเคาะ (17,000/12 · เครดิต 300 + ถังรวม 500 · ลด 50%)
      contractPaymentService.getEarlyPayoffQuote.mockResolvedValue({
        totalPayoff: 14612.63,
        remainingMonths: 12,
        remainingCost: 10697.64,
        grossProfit: 5554.66,
        discountAmount: 2777.33,
        advancePayment: 300,
        advanceBalanceApplied: 500,
        unpaidLateFees: 0,
      });

      const result = await controller.getLiffEarlyPayoffQuote(mockReq('U_line'), 'con1');
      expect(result.partiallyPaidCredit).toBe(800);
      expect(result.totalPayoff).toBe(14612.63);
      // หน้าไลน์คิด "ยอดเต็มก่อนหักส่วนลด" = ยอดที่ต้องชำระ + ส่วนลด − ค่าปรับ + partiallyPaidCredit (LiffEarlyPayoff.tsx)
      expect(
        Math.round(
          (result.totalPayoff +
            result.discount -
            result.unpaidLateFees +
            result.partiallyPaidCredit) *
            100,
        ) / 100,
      ).toBe(18189.96);
    });

    it('clamps negative grossProfit to 0 for remainingInterest (loss case)', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1', name: 'สมชาย' });
      liffService.findContractForCustomer.mockResolvedValue({
        id: 'con1', contractNumber: 'BC-001', status: 'ACTIVE',
      });
      contractPaymentService.getEarlyPayoffQuote.mockResolvedValue({
        totalPayoff: 5000, remainingMonths: 2,
        remainingCost: 4000, grossProfit: -500,
        discountAmount: 0, advancePayment: 0, unpaidLateFees: 0,
      });

      const result = await controller.getLiffEarlyPayoffQuote(mockReq('U_line'), 'con1');
      expect(result.remainingInterest).toBe(0);
    });

    it('throws BadRequestException if no contractId', async () => {
      await expect(
        controller.getLiffEarlyPayoffQuote(mockReq('U_line'), ''),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException if customer not found', async () => {
      liffService.findCustomerByLineId.mockResolvedValue(null);
      await expect(
        controller.getLiffEarlyPayoffQuote(mockReq('U_line'), 'con1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException for non-active contract', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1', name: 'สมชาย' });
      liffService.findContractForCustomer.mockResolvedValue({
        id: 'con1', contractNumber: 'BC-001', status: 'COMPLETED',
      });

      await expect(
        controller.getLiffEarlyPayoffQuote(mockReq('U_line'), 'con1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── liffEarlyPayoff ───────────────────────────────

  // owner decision #24 (2026-10-31): the customer cannot self-close while an approved refund waits for the bank —
  // enforced when the quote is shown and when the payoff link is created (the webhook never rejects captured money)
  describe('pending bank refund (#24)', () => {
    const blocked = new BadRequestException('ยังปิดยอดผ่าน LINE ไม่ได้ในขณะนี้');

    it('quote: rejects with the customer message before computing the quote', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1', name: 'สมชาย' });
      liffService.findContractForCustomer.mockResolvedValue({ id: 'con1', status: 'ACTIVE' });
      contractPaymentService.assertNoPendingBankRefundForPayoff.mockRejectedValue(blocked);

      await expect(controller.getLiffEarlyPayoffQuote(mockReq('U_line'), 'con1')).rejects.toBe(
        blocked,
      );
      expect(contractPaymentService.assertNoPendingBankRefundForPayoff).toHaveBeenCalledWith(
        'con1',
        'customer',
      );
      expect(contractPaymentService.getEarlyPayoffQuote).not.toHaveBeenCalled();
    });

    it('payoff link: rejects before creating the link', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1' });
      liffService.findContractForCustomer.mockResolvedValue({ id: 'con1', status: 'ACTIVE' });
      contractPaymentService.assertNoPendingBankRefundForPayoff.mockRejectedValue(blocked);

      await expect(
        controller.liffEarlyPayoff(mockReq('U_line'), { contractId: 'con1' }),
      ).rejects.toBe(blocked);
      expect(contractPaymentService.assertNoPendingBankRefundForPayoff).toHaveBeenCalledWith(
        'con1',
        'customer',
      );
      expect(paymentLinkService.createPaymentLink).not.toHaveBeenCalled();
    });
  });

  describe('liffEarlyPayoff', () => {
    it('creates payoff payment link', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1' });
      liffService.findContractForCustomer.mockResolvedValue({ id: 'con1', status: 'ACTIVE' });
      contractPaymentService.getEarlyPayoffQuote.mockResolvedValue({ totalPayoff: 8500 });
      paymentLinkService.createPaymentLink.mockResolvedValue({ url: 'https://pay/tok', token: 'tok' });

      const result = await controller.liffEarlyPayoff(
        mockReq('U_line'),
        { contractId: 'con1' },
      );
      expect(result).toEqual({ url: 'https://pay/tok', token: 'tok', totalPayoff: 8500 });
      // Task 39 — ลิงก์ปิดยอด = PAYOFF (ด่าน #24 ตอนจ่าย · หน้าเว็บส่ง token)
      expect(paymentLinkService.createPaymentLink).toHaveBeenCalledWith('con1', undefined, {
        amount: 8500,
        purpose: 'PAYOFF',
      });
    });

    it('throws NotFoundException if customer not found', async () => {
      liffService.findCustomerByLineId.mockResolvedValue(null);
      await expect(
        controller.liffEarlyPayoff(mockReq('U_line'), { contractId: 'con1' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException if contract not owned', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1' });
      liffService.findContractForCustomer.mockResolvedValue(null);
      await expect(
        controller.liffEarlyPayoff(mockReq('U_line'), { contractId: 'con_other' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException for non-active contract status', async () => {
      liffService.findCustomerByLineId.mockResolvedValue({ id: 'cust1' });
      liffService.findContractForCustomer.mockResolvedValue({ id: 'con1', status: 'COMPLETED' });
      await expect(
        controller.liffEarlyPayoff(mockReq('U_line'), { contractId: 'con1' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ─── getConsentStatus ───────────────────────────────

  describe('getConsentStatus', () => {
    it('returns consent status for valid customer', async () => {
      liffService.getConsentStatus.mockResolvedValue({ consent: true, consentAt: '2026-04-10' });
      const result = await controller.getConsentStatus(mockReq('U_line'));
      expect(result.consent).toBe(true);
    });

    it('throws NotFoundException when customer not found', async () => {
      liffService.getConsentStatus.mockResolvedValue(null);
      await expect(controller.getConsentStatus(mockReq('U_line')))
        .rejects.toThrow(NotFoundException);
    });
  });

  // ─── updateConsent ──────────────────────────────────

  describe('updateConsent', () => {
    it('returns success on valid consent grant', async () => {
      liffService.updateConsent.mockResolvedValue({ success: true });
      const result = await controller.updateConsent(mockReq('U_line'), { consent: true });
      expect(result.success).toBe(true);
      expect(result.consent).toBe(true);
    });

    it('throws BadRequestException when update fails', async () => {
      liffService.updateConsent.mockResolvedValue({ success: false, error: 'ไม่พบ' });
      await expect(
        controller.updateConsent(mockReq('U_line'), { consent: true }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
