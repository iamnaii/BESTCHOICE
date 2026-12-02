/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-account/__tests__/shop-account-reads.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — เส้นทางอ่านของหน้าร้านบน Postgres จริง: คำตอบเท่า LINE ของลูกค้าคนเดียวกัน · ลูกค้าที่ไม่เคยผูก LINE ใช้ได้ ·
 * ไม่มีรหัส LINE/ข้อมูลเครดิตในคำตอบ · ยอดปิดของสัญญาคนอื่น = 404 · สัญญาที่ปิดยอดไม่ได้ = 400 · คำขอคืนเงินรอธนาคาร = ข้อความหน้าร้าน
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { PrismaService } from '../../../prisma/prisma.service';
import { LiffApiService } from '../../line-oa/liff-api.service';
import { LiffWarrantyService } from '../../line-oa/liff-warranty.service';
import { LiffAfterSalesService } from '../../line-oa/liff-after-sales.service';
import { CustomerPortalService } from '../../line-oa/services/customer-portal.service';
import { ShopAccountController } from '../shop-account.controller';
import type { ShopAccountRequest } from '../shop-account-session.guard';
import {
  PENDING_BANK_REFUND_SHOP_MESSAGE,
  assertNoPendingBankRefund,
} from '../../refunds/pending-bank-refund';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import {
  createPortalFixture,
  dec,
  type PortalFixture,
} from '../../line-oa/__tests__/portal-fixtures';

const prisma = new PrismaClient();
const tag = `shrd-${Date.now()}`;
const asPrisma = prisma as unknown as PrismaService;
const portal = new CustomerPortalService(asPrisma);
const liff = new LiffApiService(asPrisma, portal);
const quote = {
  remainingMonths: 12,
  dueMonths: 0,
  discountPct: 50,
  remainingCost: 10697.64,
  grossProfit: 5554.66,
  discountAmount: 2777.33,
  advancePayment: 300,
  advanceBalanceApplied: 500,
  unpaidLateFees: 0,
  totalPayoff: 14612.63,
};
const contractPayment = {
  assertNoPendingBankRefundForPayoff: jest.fn((id: string, audience: 'shop-customer') =>
    assertNoPendingBankRefund(prisma, id, 'EARLY_PAYOFF', audience),
  ),
  getEarlyPayoffQuote: jest.fn().mockResolvedValue(quote),
};
const controller = new ShopAccountController(
  {} as never,
  portal,
  new LiffWarrantyService(asPrisma),
  new LiffAfterSalesService(asPrisma),
  contractPayment as never,
);
const reqOf = (customerId: string, customerName: string) =>
  ({
    shopAccount: {
      sessionId: 's',
      customerId,
      customerName,
      expiresAt: new Date(Date.now() + 3_600_000),
      remember: true,
    },
  }) as unknown as ShopAccountRequest;
let fx: PortalFixture;

/**
 * review m2b — allow-list แบบ ก้อน 2 (`liff-customer-portal.db.spec.ts:137-158`): ทุกคีย์ (ลึกทุกชั้น) ของทุกคำตอบหน้าร้านต้องอยู่ในรายการ ·
 * รายการตามโค้ดที่สร้างคำตอบจริง (ไม่ใช่ deny-list ไม่กี่คำ) — เพิ่มฟิลด์ใหม่ในคำตอบ = ต้องเพิ่มที่นี่โดยตั้งใจ
 */
function keysOf(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === 'object' && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}
const leakedKeys = (value: unknown, allowed: readonly string[]) =>
  [...keysOf(value)].filter((k) => !allowed.includes(k));

/** `findCustomerContractsFull` (`liff-api.service.ts:47-155`) — ชุดเดียวกับ ALLOWED_KEYS ของ ก้อน 2 (50 คีย์) */
const CONTRACTS_KEYS = [
  'customer',
  'name',
  'contracts',
  'purchases',
  'warrantyTerms',
  'id',
  'contractNumber',
  'status',
  'dunningStage',
  'daysOverdue',
  'product',
  'sellingPrice',
  'downPayment',
  'monthlyPayment',
  'totalMonths',
  'paidInstallments',
  'totalOutstanding',
  'createdAt',
  'payments',
  'installmentNo',
  'dueDate',
  'amountDue',
  'amountPaid',
  'lateFee',
  'paidDate',
  'paymentMethod',
  'journey',
  'credit',
  'checkedAt',
  'approvedAt',
  'startedAt',
  'finishedAt',
  'finishKind',
  'remainingInstallments',
  'scheduledEndDate',
  'warranty',
  'device',
  'saleId',
  'saleType',
  'purchasedAt',
  'title',
  'imeiSerial',
  'shopWarrantyStartDate',
  'shopWarrantyEndDate',
  'shopWarrantyDays',
  'shopWarrantyDaysLeft',
  'manufacturerWarrantyEndDate',
  'manufacturerWarrantyDaysLeft',
  'exchangeUntil',
  'exchangeDaysLeft',
] as const;
/** `findCustomerPaymentHistory` (`liff-api.service.ts:159-226`) */
const HISTORY_KEYS = [
  'customer',
  'name',
  'payments',
  'contractNumber',
  'installmentNo',
  'amountPaid',
  'paidDate',
  'paymentMethod',
  'lateFee',
  'receiptId',
] as const;
/** `findCustomerProfile` (`liff-api.service.ts:228-256`) */
const PROFILE_KEYS = ['name', 'phone', 'lineDisplayName', 'contractCount', 'totalPoints'] as const;
/** ใบเสร็จ (เดิม `liff-api.controller.ts:298-344` → แกน `getReceipts`) — แถวละ 9 คีย์ ไม่มี fileUrl/contractId */
const RECEIPT_KEYS = [
  'id',
  'receiptNumber',
  'receiptType',
  'amount',
  'paidDate',
  'paymentMethod',
  'installmentNo',
  'contractNumber',
  'hasFile',
] as const;
/** ประกัน (`liff-warranty.service.ts` + `device-warranty-view.ts:137-150`) */
const WARRANTY_KEYS = [
  'linked',
  'customerName',
  'devices',
  'title',
  'imeiSerial',
  'purchasedAt',
  'shopWarrantyStartDate',
  'shopWarrantyEndDate',
  'shopWarrantyDays',
  'shopWarrantyDaysLeft',
  'manufacturerWarrantyEndDate',
  'manufacturerWarrantyDaysLeft',
  'exchangeUntil',
  'exchangeDaysLeft',
  'status',
] as const;
/** เคสหลังการขาย (`liff-after-sales.service.ts:62-79, 244-265`) */
const AFTER_SALES_KEYS = [
  'linked',
  'cases',
  'caseNumber',
  'outcome',
  'stageLabel',
  'deviceName',
  'branchName',
  'steps',
  'title',
  'state',
  'hint',
  'updatedAt',
  'costLine',
] as const;
/** ยอดปิด (`toCustomerPayoffQuote` — เดิม `liff-api.controller.ts:210-226`) */
const PAYOFF_KEYS = [
  'remainingMonths',
  'dueMonths',
  'discountPct',
  'remainingPrincipal',
  'remainingInterest',
  'discount',
  'partiallyPaidCredit',
  'unpaidLateFees',
  'totalPayoff',
  'contractNumber',
  'customerName',
] as const;

beforeAll(async () => {
  assertTestDatabase();
  fx = await createPortalFixture(prisma, tag);
});

afterAll(async () => {
  await fx?.cleanup();
  await prisma.$disconnect();
});

it('คำตอบเท่า LINE ของลูกค้าคนเดียวกัน · ไม่มีรหัส LINE ในคำตอบ', async () => {
  const a = await fx.customer('ก', { phone: '0811111111' });
  const c = await fx.contract(a.id);
  const paid = await fx.installment(c.id, 1, {
    status: 'PAID',
    amountPaid: dec('1515.83'),
    paidDate: new Date(),
  });
  await fx.receipt(c.id, { paymentId: paid, installmentNo: 1 });
  await fx.sale(a.id, 'CASH');
  const req = reqOf(a.id, `ทดสอบ ก ${tag}`);

  const contracts = await controller.getContracts(req);
  const history = await controller.getHistory(req);
  const profile = await controller.getProfile(req);
  const receipts = await controller.getReceipts(req);
  const warranties = await controller.getWarranties(req);
  const afterSales = await controller.getAfterSalesCases(req);
  expect(contracts).toEqual(await liff.findCustomerContractsFull(a.line!));
  expect(history).toEqual(await liff.findCustomerPaymentHistory(a.line!));
  // หน้าร้านซ่อนเบอร์ที่ server · LINE ส่งเลขเต็มตามเดิม
  const liffProfile = await liff.findCustomerProfile(a.line!);
  expect(liffProfile?.phone).toBe('0811111111');
  expect(profile).toEqual({ ...liffProfile, phone: '081-XXX-1111' });
  expect(receipts).toEqual(await liff.findCustomerReceipts(a.line!));
  expect(warranties.devices.length).toBeGreaterThan(0);
  expect(afterSales).toEqual({ linked: true, cases: [] });

  // review m2b — allow-list ทุกคำตอบ (คีย์นอกรายการ = รั่ว) + ไม่มีรหัส LINE ในค่าใดเลย
  expect(leakedKeys(contracts, CONTRACTS_KEYS)).toEqual([]);
  expect(leakedKeys(history, HISTORY_KEYS)).toEqual([]);
  expect(leakedKeys(profile, PROFILE_KEYS)).toEqual([]);
  expect(receipts.length).toBeGreaterThan(0);
  expect(leakedKeys(receipts, RECEIPT_KEYS)).toEqual([]);
  expect(leakedKeys(warranties, WARRANTY_KEYS)).toEqual([]);
  expect(leakedKeys(afterSales, AFTER_SALES_KEYS)).toEqual([]);
  expect(
    JSON.stringify([contracts, history, profile, receipts, warranties, afterSales]),
  ).not.toContain(a.line!);
});

it('ลูกค้าที่ไม่เคยผูก LINE ใช้หน้าร้านได้', async () => {
  const b = await fx.customer('ข', { phone: '0822222222', withLine: false });
  await fx.contract(b.id);
  const res = await controller.getContracts(reqOf(b.id, `ทดสอบ ข ${tag}`));
  expect(res.contracts).toHaveLength(1);
});

it('ยอดปิด: สัญญาคนอื่น = 404 · ปิดยอดไม่ได้ = 400 · คำขอคืนเงินรอธนาคาร = ข้อความหน้าร้าน · ปกติ = รูป LIFF + ชื่อจาก session', async () => {
  const a = await fx.customer('ค', { withLine: false });
  const b = await fx.customer('ง', { withLine: false });
  const own = await fx.contract(a.id);
  const done = await fx.contract(a.id, 'COMPLETED');
  const other = await fx.contract(b.id);
  const req = reqOf(a.id, 'ชื่อจาก session');

  await expect(controller.getEarlyPayoffQuote(req, other.id)).rejects.toBeInstanceOf(
    NotFoundException,
  );
  await expect(controller.getEarlyPayoffQuote(req, done.id)).rejects.toThrow(
    new BadRequestException('สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้'),
  );
  await expect(controller.getEarlyPayoffQuote(req, undefined)).rejects.toBeInstanceOf(
    BadRequestException,
  );

  const view = await controller.getEarlyPayoffQuote(req, own.id);
  expect(view).toMatchObject({
    totalPayoff: 14612.63,
    partiallyPaidCredit: 800,
    contractNumber: own.contractNumber,
    customerName: 'ชื่อจาก session',
  });
  expect(leakedKeys(view, PAYOFF_KEYS)).toEqual([]);
  expect(contractPayment.assertNoPendingBankRefundForPayoff).toHaveBeenCalledWith(
    own.id,
    'shop-customer',
  );

  const pay = await fx.installment(own.id, 1);
  const refund = await prisma.refund.create({
    data: {
      contractId: own.id,
      paymentId: pay,
      amount: dec('100.00'),
      reason: `spec ${tag}`,
      status: 'APPROVED',
      requestedById: fx.userId,
      approvedAt: new Date(),
    },
  });
  try {
    await expect(controller.getEarlyPayoffQuote(req, own.id)).rejects.toThrow(
      new BadRequestException(PENDING_BANK_REFUND_SHOP_MESSAGE),
    );
  } finally {
    await prisma.refund.delete({ where: { id: refund.id } });
  }
});
