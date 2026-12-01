import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { LiffContractResponse, LiffEarlyPayoffQuote } from '@installment/shared';
import type { Response } from 'express';
import { ContractPaymentService } from '../contracts/contract-payment.service';
import {
  LiffAfterSalesService,
  type LiffAfterSalesResponse,
} from '../line-oa/liff-after-sales.service';
import { LiffWarrantyService, type LiffWarrantyResponse } from '../line-oa/liff-warranty.service';
import {
  CustomerPortalService,
  toCustomerPayoffQuote,
  type CustomerReceiptRow,
  type LiffHistoryResponse,
  type LiffProfileResponse,
} from '../line-oa/services/customer-portal.service';
import { PAYOFF_ELIGIBLE_CONTRACT_STATUSES } from '../paysolutions/payoff-quote-snapshot';
import { maskShopPhone } from './shop-account-phone';
import { ShopAccountSessionService } from './shop-account-session.service';
import {
  ShopAccountSessionGuard,
  principalOf,
  type ShopAccountRequest,
} from './shop-account-session.guard';
import {
  SHOP_ACCOUNT_REVERIFY_MESSAGE,
  clearSessionCookie,
  toSessionView,
  type ShopAccountSessionView,
} from './shop-account-session.util';

/**
 * CRM ก้อน 3 — หน้า "สัญญาของฉัน" ของหน้าร้าน (cookie `__session` จากรหัส SMS) · ShopAccountSessionGuard ระดับ class (ห้ามถอด) ·
 * งานอ่านทั้งหมดผ่านแกน `CustomerPortalService` ตัวเดียวกับ LINE ด้วยรหัสลูกค้าจาก session · ไม่มีตั้งค่าการแจ้งเตือน / ยกเลิกผูก LINE /
 * ความยินยอมแชท / รายชื่อสาขา (สเปกส่วนที่ 3 "ไม่มีในหน้าร้าน")
 */
@Controller('shop/account')
@UseGuards(ShopAccountSessionGuard)
export class ShopAccountController {
  constructor(
    private readonly sessions: ShopAccountSessionService,
    private readonly portal: CustomerPortalService,
    private readonly warranty: LiffWarrantyService,
    private readonly afterSales: LiffAfterSalesService,
    private readonly contractPayment: ContractPaymentService,
  ) {}

  @Get('session')
  getSession(@Req() req: ShopAccountRequest): ShopAccountSessionView {
    return toSessionView(principalOf(req));
  }

  @Post('logout')
  async logout(
    @Req() req: ShopAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true }> {
    await this.sessions.logout(principalOf(req));
    clearSessionCookie(res);
    return { success: true };
  }

  @Post('logout-all')
  async logoutAll(
    @Req() req: ShopAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true; revokedCount: number }> {
    const revokedCount = await this.sessions.logoutAll(principalOf(req));
    clearSessionCookie(res);
    return { success: true, revokedCount };
  }

  @Get('contracts')
  async getContracts(@Req() req: ShopAccountRequest): Promise<LiffContractResponse> {
    const result = await this.portal.getContracts(principalOf(req).customerId);
    // null = ลูกค้าถูกลบระหว่าง guard กับคำค้น — ให้ยืนยันตัวตนใหม่
    if (!result) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    return result;
  }

  @Get('history')
  async getHistory(@Req() req: ShopAccountRequest): Promise<LiffHistoryResponse> {
    const result = await this.portal.getPaymentHistory(principalOf(req).customerId);
    if (!result) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    return result;
  }

  @Get('profile')
  async getProfile(@Req() req: ShopAccountRequest): Promise<LiffProfileResponse> {
    const result = await this.portal.getProfile(principalOf(req).customerId);
    if (!result) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    // ซ่อนเบอร์ที่ชั้นหน้าร้านเท่านั้น — แกนร่วม/LINE ส่งเลขเต็มตามเดิม
    return { ...result, phone: maskShopPhone(result.phone) };
  }

  @Get('receipts')
  getReceipts(@Req() req: ShopAccountRequest): Promise<CustomerReceiptRow[]> {
    return this.portal.getReceipts(principalOf(req).customerId);
  }

  @Get('warranties')
  getWarranties(@Req() req: ShopAccountRequest): Promise<LiffWarrantyResponse> {
    const p = principalOf(req);
    return this.warranty.getWarrantiesForCustomer({ id: p.customerId, name: p.customerName });
  }

  @Get('after-sales-cases')
  getAfterSalesCases(@Req() req: ShopAccountRequest): Promise<LiffAfterSalesResponse> {
    return this.afterSales.getCasesForCustomer(principalOf(req).customerId);
  }

  @Get('early-payoff-quote')
  async getEarlyPayoffQuote(
    @Req() req: ShopAccountRequest,
    @Query('contractId') contractId: string | undefined,
  ): Promise<LiffEarlyPayoffQuote> {
    const p = principalOf(req);
    if (typeof contractId !== 'string' || !contractId) {
      throw new BadRequestException('กรุณาระบุ contractId');
    }
    const contract = await this.portal.findContractForCustomer(contractId, p.customerId);
    if (!contract) throw new NotFoundException('ไม่พบสัญญา');
    if (!PAYOFF_ELIGIBLE_CONTRACT_STATUSES.includes(contract.status)) {
      throw new BadRequestException('สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้');
    }
    // #24 — คำขอคืนเงินที่รอผลธนาคาร = ปิดยอดไม่ได้ (ข้อความหน้าร้าน)
    await this.contractPayment.assertNoPendingBankRefundForPayoff(contractId, 'shop-customer');
    const quote = await this.contractPayment.getEarlyPayoffQuote(contractId);
    return toCustomerPayoffQuote(quote, contract.contractNumber, p.customerName);
  }
}
