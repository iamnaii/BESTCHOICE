import {
  Body,
  Controller,
  Get,
  Logger,
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import * as Sentry from '@sentry/nestjs';
import { LineChannelType } from '@prisma/client';
import { Request, Response } from 'express';
import { SkipCsrf } from '../../guards/skip-csrf.decorator';
import { DocumentsService } from '../contracts/documents.service';
import { SaleReceiptPdfService } from '../sales/services/sale-receipt-pdf.service';
import { LiffDownloadTicketDto } from './dto/liff.dto';
import { LiffChannel } from './guards/liff-channel.decorator';
import { LiffRequest, LiffTokenGuard } from './guards/liff-token.guard';
import { LiffApiService } from './liff-api.service';
import {
  LiffDownloadTicketService,
  LiffEDocumentKind,
} from './services/liff-download-ticket.service';

/** ตั๋วไม่มี / ใช้แล้ว / หมดอายุ / ไม่ใช่เอกสารนี้ — ข้อความเดียวกันทุกกรณี (ผู้ใช้เห็นในแท็บที่เปิดเอกสาร) */
export const LIFF_DOWNLOAD_TICKET_INVALID_MESSAGE =
  'ลิงก์ดาวน์โหลดหมดอายุหรือถูกใช้แล้ว — กลับไปหน้าเดิมในไลน์แล้วกดดาวน์โหลดอีกครั้ง';

/**
 * ดาวน์โหลดเอกสารของหน้า LIFF การเงิน (สัญญา PDF · ใบเสร็จ PDF) — Task 22 M-3
 *
 * ลิงก์เปิดแท็บใหม่ (`<a target="_blank">`) แนบ header `X-Liff-Id-Token` ไม่ได้ ⇒ เดิมใส่ id_token ใน `?idToken=` ซึ่งไปอยู่ใน
 * access log ของ Cloud Run/Firebase และใช้ยืนยันตัวตนกับ LINE ได้จนหมดอายุ. ตอนนี้หน้าเว็บแลก id_token (header ผ่าน
 * `LiffTokenGuard`) เป็นตั๋วครั้งเดียว 60 วิ ที่ผูกกับ (LINE, ชนิดเอกสาร, id) แล้วเปิด `…?dl=<ตั๋ว>`.
 *
 * แยก controller จาก `LiffApiController` เพราะตัวนั้นติด `LiffTokenGuard` ระดับคลาส (GET ดาวน์โหลดต้องไม่ต้องใช้ header) ·
 * GET ไม่มี guard ตัวตน — **ตั๋วคือหลักฐานเดียว** แล้วตรวจความเป็นเจ้าของซ้ำด้วย LINE ที่ผูกกับตั๋ว (ทางเดียวกับตอนออกตั๋ว)
 */
@ApiTags('LIFF API')
@Controller('line-oa')
@SkipCsrf()
export class LiffDownloadController {
  constructor(
    private readonly liffApiService: LiffApiService,
    private readonly tickets: LiffDownloadTicketService,
    private readonly documentsService: DocumentsService,
    // SalesModule import LineOaModule อยู่แล้ว (forwardRef) — ดึง service ใบเสร็จขายสดตอนใช้แทนการ import โมดูลวนกลับ
    // (แบบเดียวกับ VerificationService → RichMenuService) · ดึงไม่ได้ = 503 เฉพาะใบเสร็จขายสด เอกสารอื่นใช้ได้ตามเดิม
    private readonly moduleRef: ModuleRef,
  ) {}

  private readonly logger = new Logger(LiffDownloadController.name);

  @Post('liff/download-ticket')
  @UseGuards(LiffTokenGuard)
  @LiffChannel(LineChannelType.FINANCE)
  @Throttle({ short: { ttl: 60000, limit: 30 } })
  async issueDownloadTicket(
    @Req() req: Request,
    @Body() dto: LiffDownloadTicketDto,
  ): Promise<{ ticket: string }> {
    const lineId = (req as unknown as LiffRequest).liffUserId;
    if (dto.kind === 'sale-receipt') {
      await this.liffApiService.assertOwnSaleReceipt(lineId, dto.resourceId);
    } else {
      await this.liffApiService.resolveDownloadDocumentId(lineId, dto.kind, dto.resourceId);
    }
    return { ticket: await this.tickets.issue(lineId, dto.kind, dto.resourceId) };
  }

  @Get('liff/contracts/:contractId/document')
  @Throttle({ short: { ttl: 60000, limit: 30 } })
  async getLiffContractDocument(
    @Req() req: Request,
    @Res() res: Response,
    @Param('contractId') contractId: string,
    @Query('dl') dl: string | undefined,
  ): Promise<void> {
    await this.stream(req, res, 'contract-document', contractId, dl);
  }

  @Get('liff/receipts/:receiptId/download')
  @Throttle({ short: { ttl: 60000, limit: 30 } })
  async downloadLiffReceipt(
    @Req() req: Request,
    @Res() res: Response,
    @Param('receiptId') receiptId: string,
    @Query('dl') dl: string | undefined,
  ): Promise<void> {
    await this.stream(req, res, 'receipt', receiptId, dl);
  }

  /** CRM ก้อน 2 — ใบเสร็จขายสด/ไฟแนนซ์นอก · ตั๋วครั้งเดียวชนิด `sale-receipt` · HEAD = 405 ไม่แตะตั๋ว (กติกาเดียวกับเส้นอื่น) */
  @Get('liff/sales/:saleId/receipt')
  @Throttle({ short: { ttl: 60000, limit: 30 } })
  async downloadLiffSaleReceipt(
    @Req() req: Request,
    @Res() res: Response,
    @Param('saleId') saleId: string,
    @Query('dl') dl: string | undefined,
  ): Promise<void> {
    if (req.method !== 'GET') {
      res.status(405).set('Allow', 'GET').end();
      return;
    }
    // หา service ก่อนใช้ตั๋ว — ต่อสายพลาดต้องไม่เผาตั๋วของลูกค้า
    const receipts = this.resolveSaleReceiptPdf();
    if (!receipts) throw new ServiceUnavailableException('เปิดใบเสร็จไม่ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
    const lineId = await this.tickets.consume(dl, 'sale-receipt', saleId);
    if (!lineId) throw new UnauthorizedException(LIFF_DOWNLOAD_TICKET_INVALID_MESSAGE);
    await this.liffApiService.assertOwnSaleReceipt(lineId, saleId);
    const { pdf, saleNumber } = await receipts.generate(saleId, null);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${encodeURIComponent(`ใบเสร็จ-${saleNumber}`)}.pdf"`,
      'Cache-Control': 'private, no-store',
      'Content-Length': pdf.length.toString(),
    });
    res.send(pdf);
  }

  private resolveSaleReceiptPdf(): SaleReceiptPdfService | null {
    try {
      return this.moduleRef.get(SaleReceiptPdfService, { strict: false });
    } catch (err) {
      this.logger.error('SaleReceiptPdfService unavailable for LIFF sale receipt', err as Error);
      Sentry.captureException(err, { tags: { module: 'liff-download', reason: 'sale-receipt-pdf-unavailable' } });
      return null;
    }
  }

  /**
   * Task 24 (Task 22 review M-5) — Express ส่ง `HEAD` เข้า handler ของ `@Get` ด้วย ⇒ ตัว preview/prefetch ของ in-app browser ที่ยิง HEAD
   * ก่อนเคยเผาตั๋ว (แท็บจริงได้ 401). **เฉพาะ `GET` ใช้ตั๋ว** · `HEAD` (และเมธอดอื่นที่ไหลมา) = 405 `Allow: GET` ไม่แตะตั๋ว/DB/เอกสาร:
   * ตอบ HEAD ให้ตรงกับ GET (RFC 9110 §9.3.2) ต้องตรวจตั๋ว ซึ่งตรวจได้ทางเดียวคือใช้ (เผา) มัน — แอบดูตั๋วโดยไม่เผาจะบอกผู้ยิง prefetch ว่า
   * ตั๋วใช้ได้ไหม และเป็นทางที่สองของการตรวจตั๋ว ⇒ ตอบว่าทรัพยากรนี้ไม่รองรับเมธอดนั้น (405 + `Allow` — RFC 9110 §15.5.6) ตอบเหมือนกันทุกตั๋ว
   */
  private async stream(
    req: Request,
    res: Response,
    kind: LiffEDocumentKind,
    resourceId: string,
    dl: string | undefined,
  ): Promise<void> {
    if (req.method !== 'GET') {
      res.status(405).set('Allow', 'GET').end();
      return;
    }
    const lineId = await this.tickets.consume(dl, kind, resourceId);
    if (!lineId) throw new UnauthorizedException(LIFF_DOWNLOAD_TICKET_INVALID_MESSAGE);
    const documentId = await this.liffApiService.resolveDownloadDocumentId(
      lineId,
      kind,
      resourceId,
    );
    const { stream, filename, contentType } =
      await this.documentsService.getDocumentStream(documentId);
    // เฉพาะ PDF เปิดในแท็บได้ — ชนิดอื่น (เช่น HTML สัญญาเก่า) ต้องดาวน์โหลด ไม่ให้ render บนโดเมนเว็บ
    const disposition = /^application\/pdf(?:\s*;|$)/i.test(contentType) ? 'inline' : 'attachment';
    res.set({
      'Content-Type': contentType,
      'Content-Disposition': `${disposition}; filename="${encodeURIComponent(filename)}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    // สตรีมจาก storage อาจล้มกลางทาง — ไม่มี listener = uncaught exception ล้มทั้ง instance
    stream.once('error', (err) => {
      this.logger.warn(`LIFF download stream failed: ${(err as Error)?.message ?? err}`);
      if (res.headersSent) {
        res.destroy();
      } else {
        res.removeHeader('Content-Disposition');
        res.removeHeader('Content-Type');
        res.status(503).json({ message: 'ดาวน์โหลดเอกสารไม่สำเร็จ กรุณาลองใหม่' });
      }
    });
    // ลูกค้าตัดการเชื่อมต่อ — ปิดสตรีมต้นทางไม่ให้ socket ค้าง
    res.once('close', () => stream.destroy());
    stream.pipe(res);
  }
}
