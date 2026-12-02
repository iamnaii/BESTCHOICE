import { INSTALLMENT_MONEY_RECEIPT_TYPES } from '../receipts/receipt-types.constants';
import {
  assertPaymentApprovalPermission,
  getPaymentApprovalPermissions,
  PAYMENT_APPROVAL_USER_ROLES,
  type ResolvedPaymentApprovalPermissions,
} from '../payments/services/payment-approval-permissions';
import { hasCrossBranchAccess } from '../auth/branch-access.util';
import {
  Injectable,
  Logger,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ReceiptVoidReversalTemplate } from '../journal/cpa-templates/receipt-void-reversal.template';
import { assertNoAdvanceExcessIncome } from '../journal/advance-excess-income.util';
import { revertPaymentFromLedger } from '../journal/revert-payment-from-ledger';
import { validatePeriodOpen } from '../../utils/period-lock.util';
import { UNPAY_BLOCKED_CONTRACT_STATUSES } from '../receipts/services/receipt-void-core';
import { isRetryablePrismaWriteError } from '../../utils/transaction-retry.util';
import {
  RequestRefundDto,
  MarkRefundReversedDto,
  RejectRefundDto,
  MarkRefundFailedDto,
} from './dto/refund.dto';

/**
 * งวดที่ไม่มีใบเสร็จ / รายการรับชำระในระบบนี้ให้กลับรายการ (Task 17 A + I-1) — คืนเงินแล้วเงินจะออกจากธนาคารโดยสมุดไม่ขยับ ·
 * ข้อความเดียวทุกด่าน (ขอคืน · อนุมัติ · ยืนยันธนาคาร · ด่านสำรองของ markReversed)
 */
export const NO_REFUNDABLE_RECEIPT_MESSAGE =
  'งวดนี้ไม่มีใบเสร็จ/รายการรับชำระในระบบนี้ให้คืน (เช่น ยอดที่รับในระบบเก่าก่อนย้าย หรือเงินที่ปิดผ่านรายการระดับสัญญา) — ติดต่อฝ่ายบัญชี';

/**
 * งวดที่มีรายการรับชำระที่ยังมีผลแต่ไม่มีแถวใบเสร็จ (Task 18 R-2 — ออกใบหลัง commit ไม่สำเร็จ / แถวรุ่นก่อนมีใบเสร็จ) — ยอดคืนต้องเป็น
 * เงินตามใบเสร็จเท่านั้น จึงต้องออกใบเสร็จให้ครบก่อน แล้วส่งคำขอใหม่ ซึ่งจะคืนเท่ายอดใบเสร็จตามทางปกติ
 *
 * ทางที่ทำได้วันนี้ (กติกา "ชี้ทางที่ทำได้จริง" — `coding-standards.md`): ยังไม่มีปุ่ม/endpoint ออกใบซ้ำ — การออกซ้ำเป็นงานครั้งเดียวของ
 * ทีมระบบตาม runbook "ออกใบเสร็จซ้ำ" (`.claude/rules/accounting.md`) ⇒ ข้อความบอกผู้ขอ/ผู้อนุมัติให้แจ้งฝ่ายบัญชี (แบบเดียวกับ
 * `NO_REFUNDABLE_RECEIPT_MESSAGE`) ไม่อ้างบทบาทที่ระบบไม่มี หรือเอกสารที่พนักงานเปิดไม่ได้
 */
export const RECEIPT_NOT_ISSUED_REFUND_MESSAGE =
  'งวดนี้มีรายการรับชำระแต่ใบเสร็จยังออกไม่สำเร็จ — แจ้งฝ่ายบัญชีให้ทีมระบบออกใบเสร็จของงวดนี้ก่อน (ยังไม่มีปุ่มในระบบ) แล้วจึงส่งคำขอคืนเงินใหม่';

/**
 * สัญญาที่ปิดแล้วคืนเงินไม่ได้ (คำตัดสินเจ้าของ 2026-10-31) — กติกาเดียวกับยกเลิกใบเสร็จ: คืนเงิน = un-pay งวด (`markReversed` กลับรายการ
 * รับชำระ + คืนแถวงวดเป็นค้างจากยอดในบัญชี) ซึ่งสัญญาที่ปิดแล้วถอยไม่ได้ · ชุดสถานะคือ `UNPAY_BLOCKED_CONTRACT_STATUSES` ตัวเดียวกับยกเลิก
 * ใบเสร็จ (ไม่มีชุดที่สอง) · ตรวจตอนขอคืนและตอนอนุมัติ. ทางที่ทำได้จริง (`coding-standards.md`): ระบบไม่มีทางเปิดสัญญาที่ปิดแล้วกลับมา ⇒
 * ข้อความไม่อ้างการเปิดสัญญา — ชี้ฝ่ายบัญชี (แบบเดียวกับ `NO_REFUNDABLE_RECEIPT_MESSAGE`)
 */
export function closedContractRefundMessage(status: string): string {
  return (
    `สัญญานี้ปิดแล้ว (สถานะ ${status}) — คืนเงินผ่านระบบไม่ได้ เพราะการคืนเงินจะยกเลิกการรับชำระของงวดในสัญญาที่ปิดไปแล้ว ` +
    'ทำให้สถานะสัญญาและกรรมสิทธิ์สินค้าไม่ตรงกับบัญชี (กติกาเดียวกับการยกเลิกใบเสร็จ) · ' +
    'ระบบไม่มีทางเปิดสัญญาที่ปิดแล้วกลับมา — ติดต่อฝ่ายบัญชีเพื่อพิจารณาเป็นรายกรณี'
  );
}

/** ด่านสัญญาปิด (ขอคืน + อนุมัติ) — `UNPAY_BLOCKED_CONTRACT_STATUSES` ชุดเดียวกับยกเลิกใบเสร็จ */
function assertContractNotClosed(contract: { status: string }): void {
  if (UNPAY_BLOCKED_CONTRACT_STATUSES.includes(contract.status)) {
    throw new BadRequestException(closedContractRefundMessage(contract.status));
  }
}

/**
 * Refund workflow — T1-C1 / P2Q7=F (bank reversal policy).
 *
 * The company does NOT pay refunds from its own bank. Staff call the bank to
 * reverse the original charge back to the customer. This service is the
 * bookkeeping layer: one row per refund request, one approval slot, one
 * bank-confirmation slot. Every state change goes to AuditLog.
 *
 * Approval uses current per-user REFUND grants and branch scope.
 * SoD: another account approves; OWNER self-approval requires a reason.
 * Bank confirmation remains restricted to current OWNER / FINANCE_MANAGER.
 */
@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);
  static readonly APPROVER_ROLES = ['OWNER', 'FINANCE_MANAGER'];

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly receiptVoidReversalTemplate: ReceiptVoidReversalTemplate,
  ) {}

  async requestRefund(dto: RequestRefundDto, userId: string) {
    return this.financialTransaction(async (tx) => {
      const actor = await this.refundActor(tx, userId);
      const payment = await tx.payment.findUnique({
        where: { id: dto.paymentId },
        include: { refunds: { where: { deletedAt: null } } },
      });
      if (!payment || payment.deletedAt) {
        throw new NotFoundException('ไม่พบรายการชำระเงิน');
      }
      const contract = await this.assertContractAccess(tx, actor, payment.contractId);
      assertContractNotClosed(contract);
      if (payment.status !== 'PAID' && payment.status !== 'PARTIALLY_PAID') {
        throw new BadRequestException(
          `ขอคืนเงินได้เฉพาะงวดที่ชำระแล้ว (สถานะปัจจุบัน: ${payment.status})`,
        );
      }
      // PR4 ต6ข (final review I3): สัญญาที่รอบกวาดลงเงินพักส่วนเกินเป็นรายได้ 42-1106 แล้ว — ด่านเดียวกับยกเลิกใบเสร็จ
      // (คืนเงิน = un-pay งวดเดียวกัน) · ให้ผู้ดูแลระบบกลับรายการกวาดด้วย advance-excess:reverse ก่อน
      await assertNoAdvanceExcessIncome(tx, payment.contractId);

      const openRefund = payment.refunds.find(
        (r) => r.status === 'REQUESTED' || r.status === 'APPROVED',
      );
      if (openRefund) {
        throw new BadRequestException(
          'มีคำขอคืนเงินที่ยังไม่ปิดสำหรับงวดนี้ — กรุณาจัดการคำขอเดิมก่อน',
        );
      }

      // ยอดคงเหลือที่คืนได้ = ใบเสร็จของงวดที่ยังมีผล (refundableCash) — ไม่หัก Σ คืนเงิน PROCESSED อีก (Task 18 M-3): คืนเงินที่
      // PROCESSED แล้วยกเลิกใบเสร็จของงวดทุกใบใน tx เดียวกับการกลับรายการ (markReversed) ใบเหล่านั้นจึงหลุดจากยอดนี้อยู่แล้ว ·
      // หักซ้ำทำให้คืนเงินรอบสองหลังรับเงินใหม่ได้ 0 เสมอ · กันคืนซ้ำของเงินก้อนเดิมด้วยใบที่ถูกยกเลิก + ต้นฉบับ reversed (ด่าน R-1)
      const refundable = await this.refundableCash(tx, payment);
      if (refundable.blockedReason) throw new BadRequestException(refundable.blockedReason);
      if (new Prisma.Decimal(dto.amount).gt(refundable.amount)) {
        throw new BadRequestException(
          `จำนวนเงินคืน (${dto.amount.toLocaleString()}) เกินยอดคงเหลือที่คืนได้ ` +
            `(${refundable.amount.toFixed(2)} บาท)`,
        );
      }
      // Full refunds return the actual cash shown on the installment receipts.
      // amountPaid also contains approved shortage/advance relief and is not cash.
      if (refundable.amount.lte(0) || !new Prisma.Decimal(dto.amount).equals(refundable.amount)) {
        throw new BadRequestException(
          'รองรับเฉพาะการคืนเงินเต็มจำนวนที่รับจริงตามใบเสร็จของงวด — การคืนบางส่วนยังไม่รองรับ',
        );
      }

      const refund = await tx.refund.create({
        data: {
          paymentId: payment.id,
          contractId: payment.contractId,
          amount: new Prisma.Decimal(dto.amount),
          reason: dto.reason,
          status: 'REQUESTED',
          requestedById: userId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'REFUND_REQUESTED',
          entity: 'Refund',
          entityId: refund.id,
          newValue: {
            paymentId: payment.id,
            contractId: payment.contractId,
            amount: dto.amount,
            reason: dto.reason,
          },
        },
      });

      return refund;
    });
  }

  async approveRefund(
    refundId: string,
    userId: string,
    _userRole: string,
    approvalReason?: string,
  ) {
    return this.financialTransaction(async (tx) => {
      const actor = await this.refundActor(tx, userId, true);
      const refund = await tx.refund.findUnique({ where: { id: refundId } });
      if (!refund || refund.deletedAt) throw new NotFoundException('ไม่พบคำขอคืนเงิน');
      // คำตัดสินเจ้าของ #24: ปิดยอด (JP4) / ยืนยันรับเครื่องคืน (JP5) ถือแถวสัญญา FOR UPDATE ระหว่างตรวจคำขอคืนเงินที่ APPROVED
      // (`refunds/pending-bank-refund.ts`) — ล็อกแถวเดียวกัน FOR SHARE ก่อนอ่านสถานะ. อนุมัติมาทีหลังการปิด: รอล็อกนี้ แล้วการปิด commit
      // การแก้แถวสัญญา ⇒ ธุรกรรมนี้ (Serializable) ได้ 40001 จากคำสั่ง raw = **P2010** → 409 "ข้อมูลคืนเงินเปลี่ยนระหว่างทำรายการ"
      // (`financialTransaction` — review I-2) · กดใหม่ = เห็นสัญญาปิด → 400 ของด่านสัญญาปิดข้างล่าง. อนุมัติมาก่อน: ดูกลไกฝั่งปิดที่
      // `pending-bank-refund.ts`
      await tx.$queryRaw`SELECT id FROM contracts WHERE id=${refund.contractId} FOR SHARE`;
      const contract = await this.assertContractAccess(tx, actor, refund.contractId);
      if (refund.status !== 'REQUESTED') {
        throw new BadRequestException(
          `อนุมัติได้เฉพาะคำขอสถานะ REQUESTED (สถานะปัจจุบัน: ${refund.status})`,
        );
      }
      // สัญญาอาจปิดระหว่างคำขอค้างคิว (ผ่อนครบ / ปิดยอด / ยึด) — ตรวจซ้ำก่อนอนุมัติ · คำขอที่ค้างยังปฏิเสธ (reject) ได้
      assertContractNotClosed(contract);
      await this.assertCurrentRefundAmount(tx, refund);
      const reason = approvalReason?.trim() || null;
      const ownerSelfApproval = refund.requestedById === userId && actor.role === 'OWNER';
      if (refund.requestedById === userId && !ownerSelfApproval) {
        throw new ForbiddenException('ผู้อนุมัติต้องไม่ใช่ผู้ขอคืนเงิน');
      }
      if (ownerSelfApproval && !reason) {
        throw new BadRequestException('เจ้าของต้องระบุเหตุผลเมื่ออนุมัติคำขอคืนเงินของตนเอง');
      }
      const cas = await tx.refund.updateMany({
        where: { id: refundId, status: 'REQUESTED', deletedAt: null },
        data: { status: 'APPROVED', approvedById: userId, approvedAt: new Date() },
      });
      if (cas.count !== 1) {
        throw new ConflictException('คำขอคืนเงินถูกเปลี่ยนสถานะโดยผู้อื่นแล้ว — กรุณาโหลดใหม่');
      }
      const updated = await tx.refund.findUnique({ where: { id: refundId } });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'REFUND_APPROVED',
          entity: 'Refund',
          entityId: refundId,
          oldValue: { status: 'REQUESTED' },
          newValue: { status: 'APPROVED', approvedById: userId, reason, ownerSelfApproval },
        },
      });
      return updated;
    });
  }

  async rejectRefund(refundId: string, dto: RejectRefundDto, userId: string, _userRole: string) {
    return this.financialTransaction(async (tx) => {
      const actor = await this.refundActor(tx, userId, true);
      const refund = await tx.refund.findUnique({ where: { id: refundId } });
      if (!refund || refund.deletedAt) throw new NotFoundException('ไม่พบคำขอคืนเงิน');
      await this.assertContractAccess(tx, actor, refund.contractId);
      if (refund.status !== 'REQUESTED') {
        throw new BadRequestException('ปฏิเสธได้เฉพาะคำขอสถานะ REQUESTED');
      }
      const reason = dto.reason.trim();
      if (!reason) throw new BadRequestException('ต้องระบุเหตุผลการปฏิเสธ');
      if (refund.requestedById === userId && actor.role !== 'OWNER') {
        throw new ForbiddenException('ผู้ปฏิเสธต้องไม่ใช่ผู้ขอคืนเงิน');
      }
      const cas = await tx.refund.updateMany({
        where: { id: refundId, status: 'REQUESTED', deletedAt: null },
        data: {
          status: 'REJECTED',
          rejectedById: userId,
          rejectedAt: new Date(),
          rejectedReason: reason,
        },
      });
      if (cas.count !== 1)
        throw new ConflictException('คำขอคืนเงินถูกเปลี่ยนสถานะโดยผู้อื่นแล้ว — กรุณาโหลดใหม่');
      await tx.auditLog.create({
        data: {
          userId,
          action: 'REFUND_REJECTED',
          entity: 'Refund',
          entityId: refundId,
          oldValue: { status: 'REQUESTED' },
          newValue: { status: 'REJECTED', rejectedById: userId, rejectedReason: reason },
        },
      });
      return tx.refund.findUnique({ where: { id: refundId } });
    });
  }

  /** Called after staff manually confirms with the bank that reversal went through. */
  async markReversed(
    refundId: string,
    dto: MarkRefundReversedDto,
    userId: string,
    _userRole: string,
  ) {
    /** สถานะสัญญาที่ปิดแล้ว ณ ตอนยืนยันธนาคาร — ส่งสัญญาณเตือนหลัง commit (null = สัญญายังไม่ปิด) */
    let closedAtProcessing: { contractId: string; status: string } | null = null;
    const processed = await this.financialTransaction(async (tx) => {
      const actor = await this.refundActor(tx, userId, true, true);
      const refund = await tx.refund.findUnique({ where: { id: refundId } });
      if (!refund || refund.deletedAt) throw new NotFoundException('ไม่พบคำขอคืนเงิน');
      const contract = await this.assertContractAccess(tx, actor, refund.contractId);
      // review M1 (2026-10-31): **ไม่ปฏิเสธ** สัญญาที่ปิดหลังอนุมัติ — ขั้นนี้บันทึกเงินที่ธนาคารคืนไปแล้ว ปฏิเสธ = เงินออกโดยสมุดไม่ขยับ.
      // แต่การกลับรายการจะคืนงวดเป็นค้าง + 11-2103 ค้างบนสัญญาที่ไม่มีใครเก็บเงิน ⇒ flag ใน audit + Sentry warning หลัง commit
      closedAtProcessing = UNPAY_BLOCKED_CONTRACT_STATUSES.includes(contract.status)
        ? { contractId: refund.contractId, status: contract.status }
        : null;
      // PR4 ต6ข (final review I3): ตรวจซ้ำตอนดำเนินการ — รอบกวาดอาจลงรายการระหว่างคำขอค้างคิว (วางก่อนแตะ Payment/JE ใด)
      await assertNoAdvanceExcessIncome(tx, refund.contractId);
      if (refund.status !== 'APPROVED') {
        throw new BadRequestException(
          `บันทึกว่าธนาคาร reverse สำเร็จได้เฉพาะคำขอสถานะ APPROVED ` +
            `(สถานะปัจจุบัน: ${refund.status})`,
        );
      }
      // T1-C8: bank reversal is write-once. If bankReversalRef is already set
      // (or the lock timestamp exists), reject further writes outright so staff
      // can't silently edit the bank evidence after the fact.
      if (refund.bankReversalLockedAt || refund.bankReversalRef) {
        throw new BadRequestException(
          'ข้อมูล bank reversal ถูกล็อคแล้วหลังจากบันทึกครั้งแรก — แก้ไขไม่ได้',
        );
      }

      await this.assertCurrentRefundAmount(tx, refund);

      const now = new Date();

      // PR-843/I2 Phase 3 PR 3.1 — find ALL POSTED receipt JEs of this payment and
      // reverse EACH. The epic posts MULTIPLE receipt JEs per Payment (a partial then
      // a completion); each carries a fresh unique `reference`, so the old
      // `referenceId == paymentId` findFirst found at most ONE and left the other
      // receipt's Cr 11-2103 un-reversed. The canonical payment→JE link is
      // `metadata.paymentId`, stamped by every receipt path (the primitive, the legacy
      // 2B full/2B-split-final templates, and applyCreditBalance). Refunds are
      // always-full (owner-confirmed #1164), so reversing ALL receipt JEs = full
      // reversal — the correct semantics. Backward-compatible: a single-receipt payment
      // returns one JE → one reversal (same as before).
      // FINAL-REVIEW BLOCKER 2 — restrict the reversal to TRUE receivable-clearing
      // receipt JEs. autoAllocate's overpayment JE shares the same metadata.paymentId
      // but carries tag:'overpayment-credit' (Dr cash / Cr 21-5101 customer credit);
      // reversing it on a refund would phantom-Dr 21-5101/Cr cash and leave the
      // creditBalance un-restored. The tag filter excludes it (and any
      // paysolutions-surplus-advance, which has no paymentId). The advance-consume 2B
      // JE also has no paymentId so it is already not matched.
      const matchedEntries = await tx.journalEntry.findMany({
        where: {
          AND: [
            { metadata: { path: ['paymentId'], equals: refund.paymentId } },
            {
              OR: [
                { metadata: { path: ['tag'], equals: 'receipt' } },
                { metadata: { path: ['tag'], equals: '2B' } },
                // legacy credit-funded clears (applyCreditBalance credit-allocation JE)
                { metadata: { path: ['tag'], equals: 'credit-allocation' } },
              ],
            },
            { status: 'POSTED' },
            { deletedAt: null },
          ],
        },
      });
      // Skip originals already reversed by a PRIOR void/refund cycle (their
      // status stays POSTED; only metadata.reversed flips) — otherwise the
      // reversal template throws "already reversed" and the whole refund
      // aborts. JS filter, not SQL: JSON-path equality on a missing key is
      // NULL in Postgres, so a SQL NOT(...) would drop never-reversed JEs too.
      const originalEntries = matchedEntries.filter(
        (e) => (e.metadata as Prisma.JsonObject | null)?.reversed !== true,
      );
      // ด่านสำรอง (Task 17 I-1): ไม่มีรายการรับชำระให้กลับ = ธนาคารคืนเงินโดยสมุดไม่ขยับ — ปฏิเสธก่อนเขียนอะไร
      // (เดิม warn แล้วตั้งงวดเป็นค้างโดยไม่มีรายการกลับ)
      if (originalEntries.length === 0) {
        throw new BadRequestException(NO_REFUNDABLE_RECEIPT_MESSAGE);
      }

      // The reversal posts to the current period of the payment's company — guard it
      // open (companyId-aware: runs the Tier-1 AccountingPeriod check, not just Tier-2).
      // All receipt JEs of one payment share the same FINANCE company; use the first.
      await validatePeriodOpen(tx, now, originalEntries[0]?.companyId ?? undefined);

      // CAS: only flip APPROVED → PROCESSED if it is *still* APPROVED — closes the
      // TOCTOU gap between the pre-tx read and this write.
      const cas = await tx.refund.updateMany({
        where: {
          id: refundId,
          status: 'APPROVED',
          deletedAt: null,
          bankReversalLockedAt: null,
          bankReversalRef: null,
        },
        data: {
          status: 'PROCESSED',
          bankReversalRef: dto.bankReversalRef,
          bankReversalAt: now,
          bankReversalNotes: dto.notes,
          // T1-C8 — freeze bankReversalRef / bankReversalAt on first write.
          bankReversalLockedAt: now,
        },
      });
      if (cas.count !== 1) {
        throw new ConflictException('คำขอคืนเงินถูกเปลี่ยนสถานะโดยผู้อื่นแล้ว — กรุณาลองใหม่');
      }
      const updated = await tx.refund.findUnique({ where: { id: refundId } });

      // Reverse EVERY receipt JE of the payment in full (A.5a mirror). One reversal
      // JE per original (at least one — guarded above); the audit log records the comma-joined list.
      const revNos: string[] = [];
      for (const originalEntry of originalEntries) {
        const rev = await this.receiptVoidReversalTemplate.voidReceipt(originalEntry.id, tx, {
          flow: 'refund-reversal',
        });
        revNos.push(rev.entryNo);
      }
      const reversalEntryNo = revNos.join(',');

      // Restore the installment from the LEDGER (Task 17 A — same helper as receipt void) and
      // void its receipts. Not a blind 0: part of amountPaid may have cleared 11-2103 without a
      // receipt (nightly advance / park consume · the legacy-import pre-cutover marker) — none
      // of it carries paymentId, so it survives the reversal above and must stay on the row.
      // Planned-schedule fields (monthlyPrincipal/Interest/Commission, amountDue) and lateFee
      // describe the plan, not this reverted payment.
      const payment = await tx.payment.findUnique({
        where: { id: refund.paymentId },
        select: {
          id: true,
          contractId: true,
          installmentNo: true,
          amountDue: true,
          dueDate: true,
          amountPaid: true,
          status: true,
        },
      });
      if (!payment) throw new NotFoundException('ไม่พบรายการชำระเงินของคำขอคืนเงิน');
      const reverted = await revertPaymentFromLedger(tx, payment);
      await tx.receipt.updateMany({
        where: { paymentId: refund.paymentId, isVoided: false, deletedAt: null },
        data: {
          isVoided: true,
          voidReason: `คืนเงิน (refund ${refundId})`,
          voidApprovedById: userId,
          voidApprovedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'REFUND_PROCESSED',
          entity: 'Refund',
          entityId: refundId,
          oldValue: { status: 'APPROVED' },
          newValue: {
            status: 'PROCESSED',
            bankReversalRef: dto.bankReversalRef,
            reversalEntryNo,
            paymentReverted: {
              paymentId: payment.id,
              fromStatus: payment.status,
              toStatus: reverted.status,
              previousAmountPaid: payment.amountPaid.toString(),
              survivingAmountPaid: reverted.survivingPaid.toString(),
            },
            contractClosedAtProcessing: closedAtProcessing?.status ?? null,
          },
        },
      });

      return updated;
    });
    if (closedAtProcessing) {
      const { contractId, status } = closedAtProcessing;
      Sentry.captureMessage(
        'Refund bank reversal recorded on a closed contract — the installment and 11-2103 were reopened on a contract nobody collects; accounting must review',
        {
          level: 'warning',
          tags: { subsystem: 'refunds', action: 'refund-processed-closed-contract' },
          extra: { refundId, contractId, contractStatus: status },
        },
      );
    }
    return processed;
  }

  async markFailed(refundId: string, dto: MarkRefundFailedDto, userId: string, _userRole: string) {
    return this.financialTransaction(async (tx) => {
      const actor = await this.refundActor(tx, userId, true, true);
      const refund = await tx.refund.findUnique({ where: { id: refundId } });
      if (!refund || refund.deletedAt) throw new NotFoundException('ไม่พบคำขอคืนเงิน');
      await this.assertContractAccess(tx, actor, refund.contractId);
      if (refund.status !== 'APPROVED')
        throw new BadRequestException('บันทึกธนาคาร reverse ไม่สำเร็จได้เฉพาะคำขอสถานะ APPROVED');
      const cas = await tx.refund.updateMany({
        where: { id: refundId, status: 'APPROVED', deletedAt: null },
        data: { status: 'FAILED', failureReason: dto.failureReason },
      });
      if (cas.count !== 1)
        throw new ConflictException('คำขอคืนเงินถูกเปลี่ยนสถานะโดยผู้อื่นแล้ว — กรุณาโหลดใหม่');
      await tx.auditLog.create({
        data: {
          userId,
          action: 'REFUND_FAILED',
          entity: 'Refund',
          entityId: refundId,
          oldValue: { status: 'APPROVED' },
          newValue: { status: 'FAILED', failureReason: dto.failureReason },
        },
      });
      return tx.refund.findUnique({ where: { id: refundId } });
    });
  }

  async findAll(
    filters: { status?: string; contractId?: string; page?: number; limit?: number },
    userId: string,
  ) {
    const actor = await this.refundActor(this.prisma, userId);
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 50));
    const where: Prisma.RefundWhereInput = {
      deletedAt: null,
      payment: {
        contract: {
          deletedAt: null,
          ...(!hasCrossBranchAccess(actor) ? { branchId: actor.branchId ?? '__unassigned__' } : {}),
        },
      },
    };
    if (filters.status) where.status = filters.status as Prisma.EnumRefundStatusFilter['equals'];
    if (filters.contractId) where.contractId = filters.contractId;

    const [data, total] = await Promise.all([
      this.prisma.refund.findMany({
        where,
        include: {
          payment: { select: { id: true, installmentNo: true, amountPaid: true } },
          requestedBy: { select: { id: true, name: true, nickname: true } },
          approvedBy: { select: { id: true, name: true, nickname: true } },
          rejectedBy: { select: { id: true, name: true, nickname: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.refund.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, userId: string) {
    const actor = await this.refundActor(this.prisma, userId);
    const refund = await this.prisma.refund.findUnique({
      where: { id },
      include: {
        payment: true,
        requestedBy: { select: { id: true, name: true, nickname: true } },
        approvedBy: { select: { id: true, name: true, nickname: true } },
        rejectedBy: { select: { id: true, name: true, nickname: true } },
      },
    });
    if (!refund || refund.deletedAt) throw new NotFoundException('ไม่พบคำขอคืนเงิน');
    await this.assertContractAccess(this.prisma, actor, refund.contractId);
    return refund;
  }

  /**
   * Receipt.amount is cash — the only source of the refundable amount. Payment.amountPaid may also
   * contain non-cash debt relief and money that cleared the row without a receipt.
   * `blockedReason` = ผู้เรียกต้องปฏิเสธด้วยข้อความนี้ (ยอดคืนได้ 0)
   *
   * งวดนำเข้าจากระบบเก่าไม่ต้องมีกติกาแยก (Task 17 A ปิดด้วย `legacyInstallmentCode` — ถูกแทนด้วยสองด่านข้างล่าง): ยอดก่อนวันตัด
   * ไม่มีรายการผูก `paymentId` (marker ของตัวนำเข้า) และไม่มีแถวใบเสร็จ ⇒ ไม่มีรายการให้กลับ = ด่านแรก · มีรายการหลังวันตัดแต่ใบเสร็จ
   * ออกไม่สำเร็จ = ด่านที่สอง (ออกใบซ้ำแล้วคืนเท่าใบหลังวันตัด — ยอดก่อนวันตัดไม่อยู่ในใบ)
   */
  private async refundableCash(
    tx: Prisma.TransactionClient,
    payment: { id: string; contractId: string },
  ): Promise<{ amount: Prisma.Decimal; latestReceiptAt: Date | null; blockedReason?: string }> {
    const { liveReceiptEntries } = await this.assertCashOnlyRefund(tx, payment.id);
    // ทุกงวด (Task 18 R-1): ไม่มีรายการรับชำระที่ผูกงวดนี้และยังมีผลให้ markReversed กลับรายการ = เงินจะออกจากธนาคารโดยสมุดไม่ขยับ —
    // ปฏิเสธตั้งแต่ขอคืน/อนุมัติ (ก่อนพนักงานโทรให้ธนาคารคืนเงิน) แม้ใบเสร็จยังไม่ถูกยกเลิก (เช่น รายการถูก JournalService.void
    // เป็น VOIDED) · ด่านใน markReversed คงไว้กันจังหวะแข่ง
    if (liveReceiptEntries === 0) {
      return {
        amount: new Prisma.Decimal(0),
        latestReceiptAt: null,
        blockedReason: NO_REFUNDABLE_RECEIPT_MESSAGE,
      };
    }
    const receipts = await tx.receipt.findMany({
      where: {
        paymentId: payment.id,
        contractId: payment.contractId,
        receiptType: { in: [...INSTALLMENT_MONEY_RECEIPT_TYPES] },
      },
      select: { amount: true, isVoided: true, deletedAt: true, createdAt: true },
    });
    // Existing voided/deleted receipt history is authoritative too: zero active
    // receipts means zero refundable cash, not a fallback to settled debt.
    if (receipts.length === 0) {
      // ไม่มีใบเสร็จ แต่มีรายการรับชำระที่ยังมีผล (ด่านข้างบน) — Task 18 R-2: ไม่ถอยไป amountPaid อีก (เดิมคืนทั้งก้อน ขณะที่
      // markReversed กลับเฉพาะรายการที่ผูก paymentId ⇒ ส่วนที่ล้างงวดโดยไม่มีใบเสร็จ เช่น รอบกลางคืนหักเงินรับล่วงหน้า / ยอดก่อนวันตัด
      // ของงวดนำเข้า ออกจากธนาคารโดยไม่มีรายการบัญชี) และไม่คำนวณ "เงินสดของรายการ" ขึ้นใหม่ (Cr 11-2103 + 42-1103 ไม่ใช่เงินสดเมื่อมี
      // ส่วนขาด 52-1104 / อนุโลมค่าปรับ 52-1105 / เศษ 53-1503 — สูตรที่สองของ "เงินที่รับจริง") ⇒ ออกใบเสร็จให้ครบก่อน แล้วคืนตามใบ
      return {
        amount: new Prisma.Decimal(0),
        latestReceiptAt: null,
        blockedReason: RECEIPT_NOT_ISSUED_REFUND_MESSAGE,
      };
    }
    const active = receipts.filter((receipt) => !receipt.isVoided && !receipt.deletedAt);
    return {
      amount: active.reduce((sum, receipt) => sum.plus(receipt.amount), new Prisma.Decimal(0)),
      latestReceiptAt: active.reduce<Date | null>(
        (latest, receipt) => (!latest || receipt.createdAt > latest ? receipt.createdAt : latest),
        null,
      ),
    };
  }

  /** Mixed-funding reversals require the receipt-void workflow, which restores balances. */
  private async assertCashOnlyRefund(tx: Prisma.TransactionClient, paymentId: string) {
    const entries = await tx.journalEntry.findMany({
      where: {
        AND: [
          { metadata: { path: ['paymentId'], equals: paymentId } },
          {
            OR: [
              { metadata: { path: ['tag'], equals: 'receipt' } },
              { metadata: { path: ['tag'], equals: '2B' } },
              { metadata: { path: ['tag'], equals: 'credit-allocation' } },
            ],
          },
          { status: 'POSTED' },
          { deletedAt: null },
        ],
      },
      select: {
        metadata: true,
        lines: {
          where: { deletedAt: null, accountCode: { in: ['21-1103', '21-5101'] } },
          select: { debit: true, credit: true },
        },
      },
    });
    const live = entries.filter(
      (entry) => (entry.metadata as Prisma.JsonObject | null)?.reversed !== true,
    );
    if (
      live.some((entry) =>
        entry.lines.some((line) => !line.debit.isZero() || !line.credit.isZero()),
      )
    ) {
      throw new BadRequestException(
        'งวดนี้มีเงินรับล่วงหน้าหรือเครดิตลูกค้าร่วมด้วย — กรุณาส่งคำขอยกเลิกใบเสร็จให้ผู้มีสิทธิอนุมัติแทน เพื่อคืนยอดเงินรับล่วงหน้าและเครดิตให้ถูกต้อง',
      );
    }
    /** รายการรับชำระที่ผูกงวดนี้และยังไม่ถูกกลับ — สิ่งที่ markReversed จะกลับรายการได้ */
    return { liveReceiptEntries: live.length };
  }

  private async assertCurrentRefundAmount(
    tx: Prisma.TransactionClient,
    refund: { paymentId: string; contractId: string; amount: Prisma.Decimal; requestedAt: Date },
  ) {
    const payment = await tx.payment.findUnique({
      where: { id: refund.paymentId },
      select: { id: true, contractId: true, deletedAt: true, status: true },
    });
    if (!payment || payment.deletedAt)
      throw new NotFoundException('ไม่พบรายการชำระเงินของคำขอคืนเงิน');
    if (
      payment.contractId !== refund.contractId ||
      !['PAID', 'PARTIALLY_PAID'].includes(payment.status)
    ) {
      throw new ConflictException('รายการชำระเงินเปลี่ยนแล้ว — กรุณาส่งคำขอคืนเงินใหม่');
    }
    const current = await this.refundableCash(tx, payment);
    if (current.blockedReason) throw new BadRequestException(current.blockedReason);
    if (current.amount.lte(0) || !current.amount.equals(refund.amount)) {
      throw new BadRequestException(
        'ยอดคืนต้องเท่ากับเงินที่รับจริงตามใบเสร็จของงวด — กรุณาส่งคำขอคืนเงินใหม่',
      );
    }
    if (current.latestReceiptAt && current.latestReceiptAt > refund.requestedAt) {
      throw new ConflictException('มีใบเสร็จใหม่หลังส่งคำขอคืนเงิน — กรุณาส่งคำขอใหม่');
    }
  }

  private async refundActor(
    tx: Prisma.TransactionClient,
    userId: string,
    requiresApproval = false,
    bankConfirmation = false,
  ): Promise<ResolvedPaymentApprovalPermissions['user']> {
    const resolved = requiresApproval
      ? await assertPaymentApprovalPermission(tx, userId, 'REFUND')
      : await getPaymentApprovalPermissions(tx, userId);
    if (!PAYMENT_APPROVAL_USER_ROLES.includes(resolved.user.role)) {
      throw new ForbiddenException('ไม่มีสิทธิ์ทำรายการคืนเงิน');
    }
    if (bankConfirmation && !RefundsService.APPROVER_ROLES.includes(resolved.user.role)) {
      throw new ForbiddenException('สิทธิ์บันทึกผล bank reversal เฉพาะ OWNER / FINANCE_MANAGER');
    }
    return resolved.user;
  }

  /** สิทธิ์สาขาของผู้ทำรายการ — คืนสถานะสัญญาที่อ่านในธุรกรรมเดียวกันให้ด่านสัญญาปิด (`assertContractNotClosed`) */
  private async assertContractAccess(
    tx: Prisma.TransactionClient,
    actor: ResolvedPaymentApprovalPermissions['user'],
    contractId: string,
  ): Promise<{ branchId: string; status: string }> {
    const contract = await tx.contract.findFirst({
      where: { id: contractId, deletedAt: null },
      select: { branchId: true, status: true },
    });
    if (!contract) throw new NotFoundException('ไม่พบสัญญาของคำขอคืนเงิน');
    if (!hasCrossBranchAccess(actor) && (!actor.branchId || actor.branchId !== contract.branchId)) {
      throw new ForbiddenException('ไม่มีสิทธิ์เข้าถึงคำขอคืนเงินต่างสาขา');
    }
    return contract;
  }

  private async financialTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      // Serializable write conflict / deadlock → 409 (no retry): P2034 for typed writes, **P2010 with meta.code 40001/40P01**
      // for the raw `FOR SHARE` row lock of approveRefund (#24 · review I-2) — `isRetryablePrismaWriteError` knows both.
      // P2002 keeps its old meaning here (not a concurrency 409), although that helper counts it as retryable.
      const uniqueViolation =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      if (!uniqueViolation && isRetryablePrismaWriteError(error)) {
        throw new ConflictException('ข้อมูลคืนเงินเปลี่ยนระหว่างทำรายการ — กรุณาโหลดใหม่');
      }
      throw error;
    }
  }
}
