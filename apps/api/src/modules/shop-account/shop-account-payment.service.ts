import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../prisma/prisma.service';
import { calcOutstanding, dClose } from '../../utils/decimal.util';
import { shopBaseUrl } from '../../utils/shop-base-url.util';
import { CustomerPortalService } from '../line-oa/services/customer-portal.service';
import { fifoUnpaidPaymentsArgs } from '../paysolutions/pay-allocation';
import {
  PAYOFF_ELIGIBLE_CONTRACT_STATUSES,
  PAYOFF_NOT_ELIGIBLE_MESSAGE,
} from '../paysolutions/payoff-quote-snapshot';
import { PaySolutionsService } from '../paysolutions/paysolutions.service';
import type { PaymentStatusResult } from '../paysolutions/services/paysolutions-confirmation.service';
import type { PaymentIntentResult } from '../paysolutions/services/paysolutions-intent.service';
import type { ShopAccountPayDto } from './dto/shop-account.dto';
import type { ShopAccountPrincipal } from './shop-account-session.util';

export interface ShopAccountPayResult {
  paymentUrl: string;
  trackingId: string;
  amount: number;
}

export function shopInstallmentAmountChangedMessage(amount: number): string {
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `ยอดค่างวดเปลี่ยนแล้ว — ยอดล่าสุด ${formatted} บาท · กรุณาโหลดหน้าสัญญาใหม่แล้วกดชำระอีกครั้ง`;
}

/**
 * สัญญาที่ไม่อยู่ในสถานะ ACTIVE / OVERDUE / DEFAULT ชำระค่างวดจากหน้าร้านไม่ได้ (review M2 — ปิด ยกเลิก ยึด เปลี่ยนเครื่อง ตัดหนี้สูญ) ·
 * ปิดยอดใช้ข้อความเดิมของทาง LINE (`PAYOFF_NOT_ELIGIBLE_MESSAGE`) · ข้อความใหม่ — เจ้าของผ่านแล้ว 30 พ.ย. 2026
 */
export const SHOP_CONTRACT_NOT_PAYABLE_MESSAGE = 'สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา';

export const SHOP_PAYMENT_UNAVAILABLE_MESSAGE = 'ระบบชำระเงินหน้าร้านยังไม่พร้อม กรุณาติดต่อสาขา';

/**
 * หน้า `/contract` ของหน้าร้าน (SHOP_BASE_URL — ตัวเดียวกับ return URL ของออเดอร์หน้าร้าน) · dev = localhost:5174 ·
 * production ที่ไม่มีค่า = Sentry + 500 (คำตัดสินเจ้าของ 1 ธ.ค. — ไม่ส่งลูกค้าที่จ่ายเงินไป localhost) · ต้องเรียกก่อนเขียนแถวหรือเรียก gateway
 */
export function shopContractReturnBase(): string {
  const base = shopBaseUrl();
  if (!base && process.env.NODE_ENV === 'production') {
    Sentry.captureMessage('[shop-account] SHOP_BASE_URL missing on production — payment refused', {
      level: 'error',
      tags: { subsystem: 'shop-account', action: 'pay-missing-shop-base-url' },
    });
    throw new InternalServerErrorException(SHOP_PAYMENT_UNAVAILABLE_MESSAGE);
  }
  return `${base ?? 'http://localhost:5174'}/contract`;
}

/**
 * CRM ก้อน 3 — ชำระจากหน้าร้านด้วยท่อ PaySolutions เดิม (สเปกส่วนที่ 3 "ชำระเงิน"):
 * - ทั้งสองแบบ ตามลำดับ (ไม่มีแถวใดถูกเขียนก่อนผ่านครบ): สัญญาต้องเป็นของลูกค้าใน session (404) → สถานะ ACTIVE / OVERDUE / DEFAULT (400 —
 *   review M2 · ชุดเดียวกับการปิดยอดและคิวรับชำระของพนักงาน) → เพดาน 5 แถว `payment_links`/สัญญา/24 ชม. (แกนเดียวกับ LINE)
 * - `INSTALLMENT`: เลือกงวดด้วย `fifoUnpaidPaymentsArgs` (งวดที่ยังไม่ `PAID` · ไม่ถูกลบ · เลขน้อยสุด — ตัวเดียวกับที่ webhook กระจายเงิน) →
 *   ยอดค้าง `calcOutstanding` (สูตรเดียวกับที่ intent ตรวจงวด) → ยอดบนจอไม่ตรง = 400 **ก่อนเขียนแถวใด** → คำสั่งชำระ**ทางเลขงวด**
 *   (ทางเดียวกับที่หน้า `/pay/:token` ทำกับลิงก์ INSTALLMENT — ทาง token รับแค่ PAYOFF/AMOUNT) ⇒ 1 แถว (แถวติดตาม) ต่อครั้ง · ไม่สร้างลิงก์ทิ้ง (review M1)
 * - `PAYOFF`: ทางเดียวกับ `LiffEarlyPayoff` (ไม่มีเลขงวดและ token) — ยอดปิดของ server · #24 · QR ปิดยอดใบเดียว
 * ไม่แตะ webhook การลงบัญชี ใบเสร็จ และข้อความ LINE แจ้งชำระสำเร็จ
 */
@Injectable()
export class ShopAccountPaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly portal: CustomerPortalService,
    private readonly paySolutions: PaySolutionsService,
  ) {}

  async createPayment(
    principal: ShopAccountPrincipal,
    dto: ShopAccountPayDto,
  ): Promise<ShopAccountPayResult> {
    const contract = await this.portal.findContractForCustomer(
      dto.contractId,
      principal.customerId,
    );
    if (!contract) throw new NotFoundException('ไม่พบสัญญา');
    if (!PAYOFF_ELIGIBLE_CONTRACT_STATUSES.includes(contract.status)) {
      throw new BadRequestException(
        dto.purpose === 'PAYOFF' ? PAYOFF_NOT_ELIGIBLE_MESSAGE : SHOP_CONTRACT_NOT_PAYABLE_MESSAGE,
      );
    }
    await this.portal.assertPaymentLinkQuota(contract.id);
    const shop = { customerId: principal.customerId, returnUrlBase: shopContractReturnBase() };

    if (dto.purpose === 'PAYOFF') {
      const result = await this.paySolutions.createPaymentIntent(
        contract.id,
        dto.expectedAmount,
        `ปิดยอดก่อนกำหนด สัญญา ${contract.contractNumber}`,
        undefined,
        undefined,
        undefined,
        shop,
      );
      return this.toResult(result);
    }

    const next = await this.prisma.payment.findFirst({
      ...fifoUnpaidPaymentsArgs(contract.id),
      select: { installmentNo: true, amountDue: true, lateFee: true, amountPaid: true },
    });
    if (!next) throw new NotFoundException('ไม่พบงวดค้างชำระ');
    const amount = calcOutstanding(next);
    if (!dClose(dto.expectedAmount, amount)) {
      throw new BadRequestException(shopInstallmentAmountChangedMessage(amount));
    }
    const result = await this.paySolutions.createPaymentIntent(
      contract.id,
      amount,
      `ชำระค่างวด สัญญา ${contract.contractNumber}`,
      undefined,
      next.installmentNo,
      undefined,
      shop,
    );
    return this.toResult(result);
  }

  /** สถานะเฉพาะแถว `payment_links` ของสัญญาของลูกค้าใน session · ของคนอื่น = 404 แบบเดียวกับไม่มีแถว */
  async getPaymentStatus(
    principal: ShopAccountPrincipal,
    trackingId: string,
  ): Promise<PaymentStatusResult> {
    const link = await this.prisma.paymentLink.findFirst({
      where: { id: trackingId, deletedAt: null, contract: { customerId: principal.customerId } },
      select: { id: true },
    });
    if (!link) throw new NotFoundException('ไม่พบรายการชำระเงิน');
    return this.paySolutions.getPaymentStatus(link.id);
  }

  private toResult(result: PaymentIntentResult): ShopAccountPayResult {
    if (!result.trackingId || result.amount === undefined) {
      throw new InternalServerErrorException('ระบบชำระเงินไม่พร้อม กรุณาลองใหม่อีกครั้ง');
    }
    return { paymentUrl: result.paymentUrl, trackingId: result.trackingId, amount: result.amount };
  }
}
