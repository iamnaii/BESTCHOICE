/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/line-oa/__tests__/customer-portal.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — แกน `CustomerPortalService` คืนคำตอบเดียวกับ LINE ทุกคีย์ (LINE เรียกแกน) · ลูกค้าที่ไม่มี LINE ก็อ่านได้
 * (หน้าร้าน) · ลูกค้า ก ไม่เห็นใบเสร็จ/เอกสาร/ใบขายของลูกค้า ข · เขียนแถวจริง — ฐานต้องชื่อ test_db หรือลงท้าย _test
 */
import { NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { LiffApiService } from '../liff-api.service';
import { CustomerPortalService } from '../services/customer-portal.service';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import { createPortalFixture, dec, type PortalFixture } from './portal-fixtures';
import type { PrismaService } from '../../../prisma/prisma.service';

const prisma = new PrismaClient();
const portal = new CustomerPortalService(prisma as unknown as PrismaService);
const liff = new LiffApiService(prisma as unknown as PrismaService);
const tag = `cp-${Date.now()}`;
let fx: PortalFixture;

beforeAll(async () => {
  assertTestDatabase();
  fx = await createPortalFixture(prisma, tag);
});

afterAll(async () => {
  await fx?.cleanup();
  await prisma.$disconnect();
});

it('LINE = แกน ทุกคำตอบ (สัญญา · ประวัติ · โปรไฟล์ · ใบเสร็จ)', async () => {
  const a = await fx.customer('ก', { phone: '0811111111' });
  const c = await fx.contract(a.id);
  const paid = await fx.installment(c.id, 1, {
    status: 'PAID',
    amountPaid: dec('1515.83'),
    paidDate: new Date(),
    paymentMethod: 'CASH',
  });
  await fx.installment(c.id, 2);
  await fx.receipt(c.id, { paymentId: paid, installmentNo: 1, fileUrl: `f-${tag}.pdf` });
  await fx.sale(a.id, 'CASH');

  expect(await liff.findCustomerContractsFull(a.line!)).toEqual(await portal.getContracts(a.id));
  expect(await liff.findCustomerPaymentHistory(a.line!)).toEqual(
    await portal.getPaymentHistory(a.id),
  );
  expect(await liff.findCustomerProfile(a.line!)).toEqual(await portal.getProfile(a.id));
  const receipts = await portal.getReceipts(a.id);
  expect(await liff.findCustomerReceipts(a.line!)).toEqual(receipts);
  expect(receipts).toHaveLength(1);
  expect(receipts[0]).toMatchObject({ contractNumber: c.contractNumber, hasFile: true });
  const history = await portal.getPaymentHistory(a.id);
  expect(history!.payments[0].receiptId).toBe(receipts[0].id);
});

it('ลูกค้าที่ไม่มี LINE อ่านผ่านแกนได้ · LINE ที่ไม่มีแถว OTP ได้ null', async () => {
  const b = await fx.customer('ข', { withLine: false });
  await fx.contract(b.id);
  const res = await portal.getContracts(b.id);
  expect(res!.contracts).toHaveLength(1);
  expect(await liff.findCustomerContractsFull(`U${tag}-nobody`)).toBeNull();
  expect(await liff.findCustomerReceipts(`U${tag}-nobody`)).toBeNull();
});

it('ลูกค้า ก ไม่เห็นใบเสร็จ เอกสารสัญญา และใบขายของลูกค้า ข', async () => {
  const a = await fx.customer('ค', { withLine: false });
  const b = await fx.customer('ง', { withLine: false });
  const cb = await fx.contract(b.id);
  const rb = await fx.receipt(cb.id, { fileUrl: `rb-${tag}.pdf` });
  const doc = await fx.eDocument(cb.id, 'CONTRACT', `cb-${tag}.pdf`);
  const sb = await fx.sale(b.id, 'CASH');

  expect(await portal.getReceipts(a.id)).toEqual([]);
  await expect(
    portal.resolveDownloadDocumentId(a.id, 'contract-document', cb.id),
  ).rejects.toBeInstanceOf(NotFoundException);
  // ใบของ ข มีไฟล์ + EDocument ครบ — ถ้าไม่มีตัวกรองเจ้าของ ก จะได้ id เอกสารจริง (ไม่ใช่ NotFound ของข้อความอื่น)
  const rbDoc = await fx.eDocument(cb.id, 'RECEIPT', `rb-${tag}.pdf`);
  await expect(portal.resolveDownloadDocumentId(a.id, 'receipt', rb)).rejects.toThrow(
    'ไม่พบใบเสร็จ',
  );
  await expect(portal.resolveDownloadDocumentId(b.id, 'receipt', rb)).resolves.toBe(rbDoc);
  await expect(portal.assertOwnSaleReceipt(a.id, sb)).rejects.toBeInstanceOf(NotFoundException);
  await expect(portal.resolveDownloadDocumentId(b.id, 'contract-document', cb.id)).resolves.toBe(
    doc,
  );
  await expect(portal.assertOwnSaleReceipt(b.id, sb)).resolves.toBeUndefined();
});
