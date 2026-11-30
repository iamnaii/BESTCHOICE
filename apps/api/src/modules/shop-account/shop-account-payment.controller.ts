import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { PaymentStatusResult } from '../paysolutions/services/paysolutions-confirmation.service';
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

/** CRM ก้อน 3 — ชำระค่างวด/ปิดยอดจากหน้าร้าน · ShopAccountSessionGuard ระดับ class (ห้ามถอด) · POST ผ่าน CsrfGuard กลาง */
@Controller('shop/account')
@UseGuards(ShopAccountSessionGuard)
export class ShopAccountPaymentController {
  constructor(private readonly payments: ShopAccountPaymentService) {}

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
}
