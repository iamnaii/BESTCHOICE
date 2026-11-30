import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DocumentsService } from '../contracts/documents.service';
import { CustomerPortalService } from '../line-oa/services/customer-portal.service';
import type { PaymentStatusResult } from '../paysolutions/services/paysolutions-confirmation.service';
import { SaleReceiptPdfService } from '../sales/services/sale-receipt-pdf.service';
import { ShopAccountPayDto } from './dto/shop-account.dto';
import {
  ShopAccountPaymentService,
  type ShopAccountPayResult,
} from './shop-account-payment.service';
import {
  ShopAccountSessionGuard,
  principalOf,
  type ShopAccountRequest,
} from './shop-account-session.guard';

/**
 * CRM ก้อน 3 — ชำระค่างวด/ปิดยอด และดาวน์โหลดเอกสารของหน้าร้าน · ShopAccountSessionGuard ระดับ class (ห้ามถอด) · POST ผ่าน CsrfGuard กลาง ·
 * ดาวน์โหลดใช้ cookie ไม่ใช้ตั๋ว: แท็บใหม่ใน host เดียวกันส่ง `__session` (SameSite=Strict) เอง · เว็บอื่นทำให้เบราว์เซอร์แนบ cookie ไม่ได้ ·
 * ตรวจเจ้าของทุกครั้งที่เปิด (ไม่ใช่เจ้าของ = 404) · ไม่มีการเผาตั๋ว จึงไม่ต้องกัน HEAD แบบหน้า LINE
 */
@Controller('shop/account')
@UseGuards(ShopAccountSessionGuard)
export class ShopAccountPaymentController {
  constructor(
    private readonly payments: ShopAccountPaymentService,
    private readonly portal: CustomerPortalService,
    private readonly documents: DocumentsService,
    private readonly saleReceipts: SaleReceiptPdfService,
  ) {}

  @Post('pay')
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  createPayment(
    @Req() req: ShopAccountRequest,
    @Body() dto: ShopAccountPayDto,
  ): Promise<ShopAccountPayResult> {
    return this.payments.createPayment(principalOf(req), dto);
  }

  @Get('pay/:id/status')
  getPaymentStatus(
    @Req() req: ShopAccountRequest,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 400 })) id: string,
  ): Promise<PaymentStatusResult> {
    return this.payments.getPaymentStatus(principalOf(req), id);
  }

  @Get('contracts/:id/document')
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  async getContractDocument(
    @Req() req: ShopAccountRequest,
    @Res() res: Response,
    @Param('id') id: string,
  ): Promise<void> {
    const documentId = await this.portal.resolveDownloadDocumentId(
      principalOf(req).customerId,
      'contract-document',
      id,
    );
    await this.streamDocument(res, documentId);
  }

  @Get('receipts/:id/download')
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  async downloadReceipt(
    @Req() req: ShopAccountRequest,
    @Res() res: Response,
    @Param('id') id: string,
  ): Promise<void> {
    const documentId = await this.portal.resolveDownloadDocumentId(
      principalOf(req).customerId,
      'receipt',
      id,
    );
    await this.streamDocument(res, documentId);
  }

  /** ใบเสร็จขายสด/ไฟแนนซ์นอก (CRM ก้อน 2) ของลูกค้าคนนี้ — ไม่ใช่ใบของเขา/ใบยกเลิก/ใบของสัญญาผ่อน = 404 */
  @Get('sales/:id/receipt')
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  async downloadSaleReceipt(
    @Req() req: ShopAccountRequest,
    @Res() res: Response,
    @Param('id') id: string,
  ): Promise<void> {
    await this.portal.assertOwnSaleReceipt(principalOf(req).customerId, id);
    const { pdf, saleNumber } = await this.saleReceipts.generate(id, null);
    // Cache-Control: ไม่ตั้งที่นี่ — middleware กลางตั้ง `no-store, no-cache, must-revalidate, private` และ guard เติม `no-store`
    // เมื่อไม่มี (setNoStore) · ตั้งซ้ำตรงนี้จะทับค่าที่แรงกว่า (review m10)
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${encodeURIComponent(`ใบเสร็จ-${saleNumber}`)}.pdf"`,
      'Content-Length': pdf.length.toString(),
    });
    res.send(pdf);
  }

  private async streamDocument(res: Response, documentId: string): Promise<void> {
    const { stream, filename, contentType } = await this.documents.getDocumentStream(documentId);
    // HTML เก่าของสัญญาห้ามเรนเดอร์ inline บน origin หน้าร้าน (API ไม่มี CSP) — เฉพาะ PDF เปิดในแท็บ
    const disposition = contentType === 'application/pdf' ? 'inline' : 'attachment';
    res.set({
      'Content-Type': contentType,
      'Content-Disposition': `${disposition}; filename="${encodeURIComponent(filename)}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    // สตรีมจาก storage ระยะไกลอาจพังหลังคืนมาแล้ว — ผูก error/close ก่อน pipe (ตาม pipeDocumentStream)
    // ไม่เรียกตัวนั้นตรง ๆ เพราะมันตั้ง Cache-Control ทับค่าที่แรงกว่าของ middleware กลาง
    stream.once('error', () => {
      if (res.headersSent) res.destroy();
      else {
        res.removeHeader('Content-Disposition');
        res.removeHeader('Content-Type');
        res.status(503).json({ message: 'ดาวน์โหลดเอกสารไม่สำเร็จ กรุณาลองใหม่' });
      }
    });
    res.once('close', () => stream.destroy());
    stream.pipe(res);
  }
}
