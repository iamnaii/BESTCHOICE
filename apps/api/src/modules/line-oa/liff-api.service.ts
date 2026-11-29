import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { LiffContractResponse } from '@installment/shared';
import { splitWarrantyTerms } from '@installment/shared';
import { SHOP_WARRANTY_CONTRACT_STATUSES } from '../customers/services/customer-warranty-ending';
import { loadReceiptTerms } from '../sales/services/receipt-terms';
import {
  PURCHASE_SALE_SELECT,
  PURCHASE_SALE_WHERE,
  WARRANTY_PRODUCT_SELECT,
  toDeviceWarranty,
  toPurchases,
} from './services/device-warranty-view';
import { JOURNEY_APPROVAL_SELECT, buildContractJourney } from './services/contract-journey';
import { unlinkFinanceLine } from './services/finance-line-link';
import { findOtpVerifiedCustomerId } from './services/otp-verified-customer';
import { GRANTED_LINE_FINANCE_CONSENT_WHERE } from '../pdpa/line-finance-consent';
import type { LiffEDocumentKind } from './services/liff-download-ticket.service';
import { toNum, calcOutstanding } from '../../utils/decimal.util';
interface LiffHistoryPayment { contractNumber: string; installmentNo: number; amountPaid: number; paidDate: string | null; paymentMethod: string | null; lateFee: number; receiptId: string | null; }
interface LiffHistoryResponse { customer: { name: string }; payments: LiffHistoryPayment[]; }
interface LiffProfileResponse { name: string; phone: string; lineDisplayName: string; contractCount: number; totalPoints: number; }

@Injectable()
export class LiffApiService {
  private readonly logger = new Logger(LiffApiService.name);

  // การผูก LINE การเงินไม่อยู่ใน service นี้แล้ว (Task 19) — ทางเดียวคือยืนยัน OTP
  // (VerificationService ใน chatbot-finance: ดูดห้องผู้สนใจ · customer_line_links · journey · rich menu)
  constructor(private prisma: PrismaService) {}

  /**
   * Task 22 I-1 (ก) — ลูกค้าของ LINE นี้ = แถว OTP ช่อง FINANCE ที่ยังผูก (`findOtpVerifiedCustomerId` — unique ต่อ LINE ⇒ แน่นอน)
   * **ไม่ใช่**คอลัมน์ `customers.line_id_finance` ซึ่งแยกจากแถว OTP ได้ (ค่าที่พนักงาน/นำเข้าเขียนก่อน Task 22 · กู้ลูกค้าที่ถูกลบ ·
   * ค่าซ้ำบนสองคน + `findFirst` ไม่มี orderBy) · ไม่มีแถว = null ⇒ ทุก endpoint ของ service นี้ไม่คืน/ไม่แก้ข้อมูลใคร (fail closed —
   * `LiffTokenGuard.enforceChannelBoundary` ปล่อย LINE ที่ยังไม่มีแถว link ผ่านโดยตั้งใจ เพื่อหน้า `/liff/finance-verify`)
   */
  private async linkedCustomerWhere(
    lineId: string,
  ): Promise<{ id: string; deletedAt: null } | null> {
    const id = await findOtpVerifiedCustomerId(this.prisma, lineId);
    return id ? { id, deletedAt: null } : null;
  }

  // ─── Contracts ──────────────────────────────────────

  async findCustomerContractsFull(lineId: string): Promise<LiffContractResponse | null> {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    const customer = await this.prisma.customer.findFirst({
      where,
      select: {
        id: true,
        name: true,
        contracts: {
          // CRM ก้อน 2 — รายการเดียวกับประกัน (สัญญาที่ลูกค้ายังถือเครื่อง)
          where: { status: { in: SHOP_WARRANTY_CONTRACT_STATUSES }, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            contractNumber: true,
            status: true,
            // T4-C5 — surface the dunning stage so the LIFF badge can show
            // the customer where they are in the collection cycle rather
            // than them only finding out via a surprise SMS.
            dunningStage: true,
            sellingPrice: true,
            downPayment: true,
            monthlyPayment: true,
            totalMonths: true,
            createdAt: true,
            deviceReceivedAt: true,
            shopWarrantyStartDate: true,
            shopWarrantyEndDate: true,
            product: { select: { name: true, ...WARRANTY_PRODUCT_SELECT } },
            creditApprovals: JOURNEY_APPROVAL_SELECT,
            payments: {
              orderBy: { installmentNo: 'asc' },
              select: {
                id: true,
                installmentNo: true,
                dueDate: true,
                amountDue: true,
                amountPaid: true,
                lateFee: true,
                status: true,
                paidDate: true,
                paymentMethod: true,
              },
            },
          },
        },
        // CRM ก้อน 2 — เครื่องที่ซื้อสด / ไฟแนนซ์นอก (การ์ดประกัน + ปุ่มดูใบเสร็จ)
        sales: { where: PURCHASE_SALE_WHERE, orderBy: { createdAt: 'desc' }, select: PURCHASE_SALE_SELECT },
      },
    });

    if (!customer) return null;

    const now = new Date();
    const warrantyTerms = splitWarrantyTerms(await loadReceiptTerms(this.prisma));

    return {
      customer: { name: customer.name },
      contracts: customer.contracts.map((c) => {
        const totalPaid = c.payments.filter((p) => p.status === 'PAID').length;
        const totalOutstanding = calcOutstanding(
          c.payments.filter((p) => p.status !== 'PAID'),
        );

        // T4-C5 — compute days past due from the oldest unpaid installment.
        // The LIFF badge uses this number directly; service is the single
        // source of truth so the client never invents a count of its own.
        const oldestUnpaid = c.payments
          .filter((p) => p.status !== 'PAID')
          .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
        const daysOverdue =
          oldestUnpaid && oldestUnpaid.dueDate.getTime() < now.getTime()
            ? Math.floor((now.getTime() - oldestUnpaid.dueDate.getTime()) / 86_400_000)
            : 0;

        return {
          id: c.id,
          contractNumber: c.contractNumber,
          status: c.status,
          dunningStage: c.dunningStage ?? 'NONE',
          daysOverdue,
          product: c.product
            ? `${c.product.brand || ''} ${c.product.model || c.product.name}`.trim()
            : '-',
          sellingPrice: toNum(c.sellingPrice),
          downPayment: toNum(c.downPayment),
          monthlyPayment: toNum(c.monthlyPayment),
          totalMonths: c.totalMonths,
          paidInstallments: totalPaid,
          totalOutstanding: Math.round(totalOutstanding * 100) / 100,
          createdAt: c.createdAt.toISOString(),
          payments: c.payments.map((p) => ({
            installmentNo: p.installmentNo,
            dueDate: p.dueDate.toISOString(),
            amountDue: toNum(p.amountDue),
            amountPaid: toNum(p.amountPaid),
            lateFee: toNum(p.lateFee),
            status: p.status,
            paidDate: p.paidDate ? p.paidDate.toISOString() : null,
            paymentMethod: p.paymentMethod,
          })),
          journey: buildContractJourney(c),
          warranty: toDeviceWarranty(c.product, { contract: c }, now),
        };
      }),
      purchases: toPurchases(customer.sales ?? [], now),
      warrantyTerms,
    };
  }

  // ─── History & Profile ──────────────────────────────

  async findCustomerPaymentHistory(lineId: string): Promise<LiffHistoryResponse | null> {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    const customer = await this.prisma.customer.findFirst({
      where,
      select: {
        name: true,
        contracts: {
          where: { deletedAt: null },
          select: {
            contractNumber: true,
            payments: {
              where: { status: 'PAID' },
              orderBy: { paidDate: 'desc' },
              select: {
                id: true,
                installmentNo: true,
                amountPaid: true,
                paidDate: true,
                paymentMethod: true,
                lateFee: true,
              },
            },
          },
        },
      },
    });

    if (!customer) return null;

    // Collect paymentIds to look up receipts in one follow-up query.
    // Receipt has a scalar paymentId (no Prisma back-relation on Payment),
    // so we can't `include` it from the payment tree above.
    const paymentIds = customer.contracts.flatMap((c) => c.payments.map((p) => p.id));
    const receipts = paymentIds.length
      ? await this.prisma.receipt.findMany({
          where: {
            paymentId: { in: paymentIds },
            isVoided: false,
            deletedAt: null,
          },
          select: { id: true, paymentId: true },
        })
      : [];
    const receiptByPaymentId = new Map<string, string>();
    for (const r of receipts) {
      if (r.paymentId) receiptByPaymentId.set(r.paymentId, r.id);
    }

    const payments = customer.contracts.flatMap((c) =>
      c.payments.map((p) => ({
        contractNumber: c.contractNumber,
        installmentNo: p.installmentNo,
        amountPaid: toNum(p.amountPaid),
        paidDate: p.paidDate ? p.paidDate.toISOString() : null,
        paymentMethod: p.paymentMethod,
        lateFee: toNum(p.lateFee),
        receiptId: receiptByPaymentId.get(p.id) ?? null,
      })),
    );

    payments.sort((a, b) => {
      if (!a.paidDate || !b.paidDate) return 0;
      return new Date(b.paidDate).getTime() - new Date(a.paidDate).getTime();
    });

    return { customer: { name: customer.name }, payments };
  }

  async findCustomerProfile(lineId: string): Promise<LiffProfileResponse | null> {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    const customer = await this.prisma.customer.findFirst({
      where,
      select: {
        id: true,
        name: true,
        phone: true,
        _count: { select: { contracts: { where: { deletedAt: null } } } },
      },
    });

    if (!customer) return null;

    const pointsAggregate = await this.prisma.loyaltyPoint.aggregate({
      where: { customerId: customer.id, deletedAt: null },
      _sum: { points: true },
    });

    return {
      name: customer.name,
      phone: customer.phone || '-',
      lineDisplayName: '-', // Frontend overlays with LIFF profile displayName
      contractCount: customer._count.contracts,
      totalPoints: pointsAggregate._sum.points ?? 0,
    };
  }

  // ─── Unlink ─────────────────────────────────────────

  async unlinkLineAccount(lineId: string): Promise<{ success: boolean; error?: string }> {
    // ผูกอยู่ = แถว OTP (Task 22 I-1) · ไม่มีแถวแต่คอลัมน์ยังค้างค่า LINE นี้ (ข้อมูลก่อน Task 22) ก็ให้เจ้าของ LINE (LiffTokenGuard
    // พิสูจน์แล้ว) ล้างค่าค้างของตัวเองได้ — unlinkFinanceLine ล้างตาม LINE เท่านั้น ไม่แตะลูกค้าที่ไม่ได้ถือ LINE นี้
    const linkedId = await findOtpVerifiedCustomerId(this.prisma, lineId);
    const customer = linkedId
      ? { id: linkedId }
      : await this.prisma.customer.findFirst({
          where: { lineIdFinance: lineId },
          select: { id: true },
        });

    if (!customer) {
      return { success: false, error: 'ไม่พบบัญชีที่ผูกกับ LINE นี้' };
    }

    // ล้างคอลัมน์ + ปิดแถว customer_line_links ของ LINE นี้ในธุรกรรมเดียวกัน (Task 19) — /liff/finance-verify
    // (ทางผูกทางเดียว) ถือแถวนี้เป็นสถานะ "ผูกแล้ว": ถ้าไม่ปิด ลูกค้าที่ยกเลิกแล้วกด "ลงทะเบียนใหม่"
    // จะเจอหน้า "ยืนยันแล้ว" วนอยู่ ผูกกลับไม่ได้ · เตือนค่างวดของบอท (auto-trigger อ่านแถวที่
    // unlinkedAt = null) ก็หยุดตามที่ลูกค้าขอ · ผูกใหม่ด้วย OTP เปิดแถวเดิมกลับ (VerificationService.bind)
    // helper เดียวกับที่พนักงานล้างช่อง LINE การเงิน (Task 22 I3/I4)
    await this.prisma.$transaction((tx) => unlinkFinanceLine(tx, { lineUserId: lineId }));

    // log ด้วย id ไม่ใช่ชื่อ — ชื่อเป็นข้อมูลส่วนบุคคล (PDPA)
    this.logger.log(`[LIFF] Unlinked LINE ${lineId.slice(0, 8)}... from customer ${customer.id}`);
    return { success: true };
  }

  // ─── Payment Helpers ────────────────────────────────

  async findCustomerByLineId(lineId: string) {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    return this.prisma.customer.findFirst({
      where,
      select: { id: true, name: true },
    });
  }

  async findContractForCustomer(contractId: string, customerId: string) {
    return this.prisma.contract.findFirst({
      where: { id: contractId, customerId, deletedAt: null },
    });
  }

  /**
   * เอกสารที่ LINE นี้เปิดได้ (สัญญาของตัวเอง / ใบเสร็จที่ยังไม่ยกเลิกของตัวเอง) → id ของ eDocument ที่จะส่ง · ไม่ใช่ของตัวเอง/
   * ไม่มีไฟล์ = 404 ข้อความไทย. ใช้ทั้งตอนออกตั๋วดาวน์โหลด (ผู้ใช้เห็น 404 บนหน้าเดิมแทนแท็บใหม่ที่เป็น JSON) และตอนใช้ตั๋ว
   * (ตรวจซ้ำด้วย LINE ที่ผูกกับตั๋ว — ยกเลิกผูกระหว่างนั้น = เปิดไม่ได้) — Task 22 M-3
   */
  async resolveDownloadDocumentId(
    lineId: string,
    kind: LiffEDocumentKind,
    resourceId: string,
  ): Promise<string> {
    const customer = await this.findCustomerByLineId(lineId);
    if (!customer) throw new NotFoundException('ไม่พบข้อมูลลูกค้า');

    if (kind === 'contract-document') {
      const contract = await this.findContractForCustomer(resourceId, customer.id);
      if (!contract) throw new NotFoundException('ไม่พบสัญญา');
      const doc = await this.prisma.eDocument.findFirst({
        where: { contractId: resourceId, documentType: 'CONTRACT' },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (!doc) throw new NotFoundException('ยังไม่มีเอกสารสัญญา กรุณาติดต่อพนักงาน');
      return doc.id;
    }

    const receipt = await this.prisma.receipt.findFirst({
      where: {
        id: resourceId,
        contract: { customerId: customer.id, deletedAt: null },
        isVoided: false,
      },
      select: { id: true, fileUrl: true },
    });
    if (!receipt) throw new NotFoundException('ไม่พบใบเสร็จ');
    if (!receipt.fileUrl) {
      throw new NotFoundException('ใบเสร็จนี้ยังไม่มีไฟล์ PDF กรุณาติดต่อพนักงาน 063-134-6356');
    }
    const doc = await this.prisma.eDocument.findFirst({
      where: { fileUrl: receipt.fileUrl },
      select: { id: true },
    });
    if (!doc) throw new NotFoundException('ไม่พบไฟล์ใบเสร็จ กรุณาติดต่อพนักงาน 063-134-6356');
    return doc.id;
  }

  /**
   * ใบเสร็จขายสด/ไฟแนนซ์นอกของลูกค้าคนนี้ (CRM ก้อน 2) — ตรวจทั้งตอนออกตั๋วและตอนเปิด · ไม่ใช่ใบของเขา/ใบยกเลิก/ใบของสัญญาผ่อน = 404
   * ตัวตน = แถว OTP (`findCustomerByLineId`) เหมือนเอกสารอื่นของหน้า LIFF การเงิน
   */
  async assertOwnSaleReceipt(lineId: string, saleId: string): Promise<void> {
    const customer = await this.findCustomerByLineId(lineId);
    if (!customer) throw new NotFoundException('ไม่พบข้อมูลลูกค้า');
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, customerId: customer.id, ...PURCHASE_SALE_WHERE },
      select: { id: true },
    });
    if (!sale) throw new NotFoundException('ไม่พบใบเสร็จ');
  }

  async countRecentPaymentLinks(contractId: string): Promise<number> {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    return this.prisma.paymentLink.count({
      where: {
        contractId,
        createdAt: { gte: twentyFourHoursAgo },
      },
    });
  }

  // ─── PDPA Consent ───────────────────────────────────

  /**
   * โมดัล "ข้อตกลงการใช้งาน" ของ `/liff/contract` ขึ้นเมื่อ `consent` เป็น false · Task 33 fix round 1 (คำตัดสินเจ้าของข้อ 30): ลูกค้าที่ยินยอม
   * ตอนผูก LINE แล้ว (แถว `pdpa_consents` GRANTED ของวัตถุประสงค์ "แจ้งเตือนค่างวด ใบเสร็จ และข้อมูลสัญญาทาง LINE" — ทุกเวอร์ชันข้อความ)
   * ไม่ต้องถูกถามซ้ำ ⇒ นับเป็นยินยอมแล้ว · ไม่แก้ธง `chat_consent` (เป็นคนละชุด — ผู้ตรวจรอบแจ้งเตือนอ่าน `pdpa_consents`)
   */
  async getConsentStatus(lineId: string): Promise<{ consent: boolean; consentAt: string | null } | null> {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    const customer = await this.prisma.customer.findFirst({
      where,
      select: {
        chatConsent: true,
        chatConsentAt: true,
        pdpaConsents: {
          where: GRANTED_LINE_FINANCE_CONSENT_WHERE,
          select: { grantedAt: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
      },
    });
    if (!customer) return null;
    const lineConsent = customer.pdpaConsents?.[0];
    // fix round 2 R2-M3 — `chat_consent_at` ถูกตั้งทั้งตอนให้และตอนถอน ⇒ ใช้เป็นเวลายินยอมได้เฉพาะเมื่อธงยังเป็น true ·
    // ไม่งั้นใช้วันที่ของแถวความยินยอมตอนผูกที่ยังมีผล (GRANTED) · ไม่มีความยินยอมที่มีผล = null (เวลาถอนไม่ใช่เวลายินยอม)
    const consentAt = customer.chatConsent
      ? customer.chatConsentAt
      : (lineConsent?.grantedAt ?? lineConsent?.createdAt ?? null);
    return {
      consent: customer.chatConsent || !!lineConsent,
      consentAt: consentAt ? consentAt.toISOString() : null,
    };
  }

  async updateConsent(lineId: string, consent: boolean): Promise<{ success: boolean; error?: string }> {
    const where = await this.linkedCustomerWhere(lineId);
    const customer = where
      ? await this.prisma.customer.findFirst({ where, select: { id: true } })
      : null;
    if (!customer) {
      return { success: false, error: 'ไม่พบข้อมูลลูกค้า' };
    }

    // Always set chatConsentAt to track when the last consent action happened (grant or revoke).
    // PDPA requires audit trail — never null out the timestamp.
    await this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        chatConsent: consent,
        chatConsentAt: new Date(),
      },
    });

    this.logger.log(`[LIFF] Consent ${consent ? 'granted' : 'revoked'} for LINE ${lineId}`);
    return { success: true };
  }

  // ─── Notification Preferences ────────────────────────

  async getNotificationPreferences(lineId: string) {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    const customer = await this.prisma.customer.findFirst({
      where,
      select: {
        notifPaymentReminder: true,
        notifOverdueNotice: true,
        notifReceipt: true,
      },
    });
    if (!customer) return null;
    return {
      paymentReminder: customer.notifPaymentReminder,
      overdueNotice: customer.notifOverdueNotice,
      receiptNotification: customer.notifReceipt,
    };
  }

  async updateNotificationPreferences(
    lineId: string,
    prefs: { paymentReminder: boolean; overdueNotice: boolean; receiptNotification: boolean },
  ) {
    const where = await this.linkedCustomerWhere(lineId);
    const customer = where
      ? await this.prisma.customer.findFirst({ where, select: { id: true } })
      : null;
    if (!customer) return { success: false, error: 'ไม่พบข้อมูลลูกค้า' };

    await this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        notifPaymentReminder: prefs.paymentReminder,
        notifOverdueNotice: prefs.overdueNotice,
        notifReceipt: prefs.receiptNotification,
      },
    });

    this.logger.log(`[LIFF] Notification prefs updated for LINE ${lineId}`);
    return { success: true };
  }

}
