import { tradeInAllows } from '../../employee-access/access-trade-in-scope';
import { maskBankAccount } from '../../../utils/pii.util';
import { domainAccessClient, currentDomainAccess } from '../../employee-access/access-execution-context';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { VoucherNumberService } from './voucher/voucher-number.service';
import { VoucherHtmlBuilder } from './voucher/voucher-html.builder';
import { VoucherPdfRenderer } from './voucher/voucher-pdf.renderer';
import { staffDisplayName } from '@installment/shared';

/**
 * Voucher Service — สร้างใบสำคัญจ่ายเงินเงิน (Expense Voucher) สำหรับรายการรับซื้อมือถือ (Trade-In)
 *
 * - เลขที่ใบสำคัญรูปแบบ: EXP-YYYYMMNNNNN  (เช่น EXP-20260300064)
 * - Reset เลขลำดับทุกเดือน เริ่ม 00001
 * - PDF render ด้วย puppeteer + อัปขึ้น S3 ผ่าน StorageService
 *
 * Facade — keeps the public surface (allocate / renderPdf) + the (basePrisma, storage)
 * constructor stable while delegating to three internally-constructed sub-services:
 *  - VoucherNumberService  (EXP-YYYYMMNNNNN sequence + tx + P2002 retry + idempotency)
 *  - VoucherHtmlBuilder    (pure inline HTML/CSS template + presentation helpers)
 *  - VoucherPdfRenderer    (puppeteer htmlToPdf + cross-instance shared-browser singleton)
 */
@Injectable()
export class TradeInVoucherService {
  private readonly numbers: VoucherNumberService;
  private readonly builder: VoucherHtmlBuilder;
  private readonly renderer: VoucherPdfRenderer;

  private get prisma(): PrismaService { return domainAccessClient(this.basePrisma); }

  constructor(
    private readonly basePrisma: PrismaService,
    private storage: StorageService,
  ) {
    this.numbers = new VoucherNumberService(basePrisma);
    this.builder = new VoucherHtmlBuilder();
    this.renderer = new VoucherPdfRenderer();
  }

  // ─── Allocate voucher number (no PDF — render on-demand) ──
  async allocate(tradeInId: string): Promise<{
    voucherNumber: string;
    voucherDate: Date;
  }> {
    return this.numbers.allocate(tradeInId);
  }

  // ─── Render PDF on-demand (no storage required) ───────────
  async renderPdf(
    tradeInId: string,
  ): Promise<{ buffer: Buffer; voucherNumber: string; filename: string }> {
    const tradeIn = await this.prisma.tradeIn.findUnique({
      where: { id: tradeInId },
      include: {
        customer: true,
        branch: { include: { company: true } },
        appraisedBy: { select: { id: true, name: true, nickname: true, savedSignature: true } },
        idCardVerifiedBy: { select: { id: true, name: true, nickname: true, savedSignature: true } },
      },
    });
    if (!tradeIn || tradeIn.deletedAt) throw new NotFoundException('ไม่พบรายการรับซื้อ');
    if (!tradeIn.voucherNumber || !tradeIn.voucherDate) {
      throw new BadRequestException('ยังไม่ได้สร้างเลขที่ใบสำคัญ');
    }

    if(currentDomainAccess() && !await tradeInAllows(tradeInId,'customers.read')) tradeIn.customer=null;
    const amount = Number(tradeIn.agreedPrice ?? tradeIn.offeredPrice ?? 0);
    const sellerName = tradeIn.sellerName || tradeIn.customer?.name || '-';
    const sellerAddress = tradeIn.sellerAddress || tradeIn.customer?.addressIdCard || '-';
    const sellerPhone = tradeIn.sellerPhone || tradeIn.customer?.phone || '-';
    const sellerIdCard = tradeIn.sellerIdCardNumber || tradeIn.customer?.nationalId || '-';
    const issuer = tradeIn.idCardVerifiedBy || tradeIn.appraisedBy;
    const issuerName = staffDisplayName(issuer) || 'BESTCHOICE';
    const issuerSignature = issuer?.savedSignature || null;
    // Historical signatures must retain the text originally accepted, never today's terms.
    const declaration = tradeIn.sellerDeclarationSnapshot;
    let sellerDeclarationText: string | null = null;
    if (declaration != null) {
      if (typeof declaration !== 'object' || Array.isArray(declaration) ||
        typeof declaration.text !== 'string' || !declaration.text.trim()) {
        throw new BadRequestException('ข้อมูลคำรับรองที่ลงนามไม่สมบูรณ์ ไม่สามารถออกเอกสารได้');
      }
      sellerDeclarationText = declaration.text;
    }

    // ─── (สำเนา) detection: ครั้งแรกพิมพ์ → save voucherPrintedAt
    //     ครั้งถัดไป → ทำเครื่องหมาย "สำเนา"
    const isReprint = !!tradeIn.voucherPrintedAt;
    if (!tradeIn.voucherPrintedAt) {
      await this.prisma.tradeIn.update({
        where: { id: tradeInId },
        data: { voucherPrintedAt: new Date() },
      });
    }

    const html = this.builder.buildHtml({
      voucherNumber: tradeIn.voucherNumber,
      voucherDate: tradeIn.voucherDate,
      isReprint,
      company: tradeIn.branch?.company ?? null,
      sellerName,
      sellerAddress,
      sellerPhone,
      sellerIdCard,
      sellerSignatureBase64: tradeIn.sellerSignatureBase64,
      sellerDeclarationText,
      issuerName,
      issuerSignatureBase64: issuerSignature,
      deviceLabel: this.builder.buildDeviceLabel(tradeIn),
      amount,
      amountText: this.builder.numberToThaiBahtText(amount),
      creditBaseAmount: tradeIn.creditBaseAmount == null ? null : Number(tradeIn.creditBaseAmount),
      creditBonusAmount: tradeIn.creditBonusAmount == null ? null : Number(tradeIn.creditBonusAmount),
      // Legacy counter purchases had flow=EXCHANGE despite an actual CASH/TRANSFER payout.
      // Preserve their original receipt; only explicit credit acceptance gets a credit receipt.
      paymentMethod:
        tradeIn.paymentMethod === 'TRADE_IN_CREDIT'
          ? 'TRADE_IN_CREDIT'
          : ((tradeIn.paymentMethod as 'CASH' | 'TRANSFER' | null) ?? 'CASH'),
      transferBankName: tradeIn.transferBankName,
      transferAccountNumber: currentDomainAccess() && !await tradeInAllows(tradeInId,'sensitive.seller-bank.read') && tradeIn.transferAccountNumber ? maskBankAccount(tradeIn.transferAccountNumber) : tradeIn.transferAccountNumber,
      transferAccountName: tradeIn.transferAccountName,
    });

    const buffer = await this.renderer.htmlToPdf(html);
    const documentName =
      tradeIn.paymentMethod === 'TRADE_IN_CREDIT' ? 'ใบรับเครื่องเทิร์น' : 'ใบสำคัญจ่ายเงิน';
    return {
      buffer,
      voucherNumber: tradeIn.voucherNumber,
      filename: `${documentName}_${tradeIn.voucherNumber}.pdf`,
    };
  }
}
