import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { LiffContractResponse } from '@installment/shared';
import { unlinkFinanceLine } from './services/finance-line-link';
import { findOtpVerifiedCustomerId } from './services/otp-verified-customer';
import { GRANTED_LINE_FINANCE_CONSENT_WHERE } from '../pdpa/line-finance-consent';
import type { LiffEDocumentKind } from './services/liff-download-ticket.service';
import { CustomerPortalService } from './services/customer-portal.service';
import type {
  CustomerReceiptRow,
  LiffHistoryResponse,
  LiffProfileResponse,
} from './services/customer-portal.service';

@Injectable()
export class LiffApiService {
  private readonly logger = new Logger(LiffApiService.name);
  private readonly portal: CustomerPortalService;

  // การผูก LINE การเงินไม่อยู่ใน service นี้แล้ว (Task 19) — ทางเดียวคือยืนยัน OTP
  // (VerificationService ใน chatbot-finance: ดูดห้องผู้สนใจ · customer_line_links · journey · rich menu)
  // CRM ก้อน 3 — งานอ่านที่ไม่ผูกกับ LINE อยู่ใน CustomerPortalService (หน้าร้านใช้ตัวเดียวกัน) · @Optional ให้สเปคที่ provide แค่
  // PrismaService ยังสร้าง service นี้ได้ (แกนไม่มีสถานะ — สร้างเองจาก prisma ตัวเดียวกัน)
  constructor(
    private prisma: PrismaService,
    @Optional() portal?: CustomerPortalService,
  ) {
    this.portal = portal ?? new CustomerPortalService(prisma);
  }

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

  // ─── Contracts / History / Profile / Receipts (แกนกลาง) ────────

  async findCustomerContractsFull(lineId: string): Promise<LiffContractResponse | null> {
    const customerId = await findOtpVerifiedCustomerId(this.prisma, lineId);
    return customerId ? this.portal.getContracts(customerId) : null;
  }

  async findCustomerPaymentHistory(lineId: string): Promise<LiffHistoryResponse | null> {
    const customerId = await findOtpVerifiedCustomerId(this.prisma, lineId);
    return customerId ? this.portal.getPaymentHistory(customerId) : null;
  }

  async findCustomerProfile(lineId: string): Promise<LiffProfileResponse | null> {
    const customerId = await findOtpVerifiedCustomerId(this.prisma, lineId);
    return customerId ? this.portal.getProfile(customerId) : null;
  }

  /** `GET liff/receipts` — ไม่พบลูกค้า = null (controller ตอบ 404 ข้อความเดิม) */
  async findCustomerReceipts(lineId: string): Promise<CustomerReceiptRow[] | null> {
    const customer = await this.findCustomerByLineId(lineId);
    return customer ? this.portal.getReceipts(customer.id) : null;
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
    return this.portal.findContractForCustomer(contractId, customerId);
  }

  /**
   * เอกสารที่ LINE นี้เปิดได้ — หาลูกค้าจากแถว OTP แล้วให้แกนตรวจความเป็นเจ้าของ · ใช้ทั้งตอนออกตั๋วดาวน์โหลดและตอนใช้ตั๋ว
   * (ตรวจซ้ำด้วย LINE ที่ผูกกับตั๋ว — ยกเลิกผูกระหว่างนั้น = เปิดไม่ได้) — Task 22 M-3
   */
  async resolveDownloadDocumentId(
    lineId: string,
    kind: LiffEDocumentKind,
    resourceId: string,
  ): Promise<string> {
    const customer = await this.findCustomerByLineId(lineId);
    if (!customer) throw new NotFoundException('ไม่พบข้อมูลลูกค้า');
    return this.portal.resolveDownloadDocumentId(customer.id, kind, resourceId);
  }

  /** ใบเสร็จขายสด/ไฟแนนซ์นอกของลูกค้าคนนี้ (CRM ก้อน 2) — ตัวตน = แถว OTP · ตรวจเจ้าของที่แกน */
  async assertOwnSaleReceipt(lineId: string, saleId: string): Promise<void> {
    const customer = await this.findCustomerByLineId(lineId);
    if (!customer) throw new NotFoundException('ไม่พบข้อมูลลูกค้า');
    await this.portal.assertOwnSaleReceipt(customer.id, saleId);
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
  async getConsentStatus(
    lineId: string,
  ): Promise<{ consent: boolean; consentAt: string | null } | null> {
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

  async updateConsent(
    lineId: string,
    consent: boolean,
  ): Promise<{ success: boolean; error?: string }> {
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
