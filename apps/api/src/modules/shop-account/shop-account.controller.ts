import { Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ShopAccountSessionService } from './shop-account-session.service';
import {
  ShopAccountSessionGuard,
  principalOf,
  type ShopAccountRequest,
} from './shop-account-session.guard';
import {
  clearSessionCookie,
  toSessionView,
  type ShopAccountSessionView,
} from './shop-account-session.util';

/**
 * CRM ก้อน 3 — หน้า "สัญญาของฉัน" ของหน้าร้าน (cookie `__session` จากรหัส SMS) · ShopAccountSessionGuard ระดับ class (ห้ามถอด)
 */
@Controller('shop/account')
@UseGuards(ShopAccountSessionGuard)
export class ShopAccountController {
  constructor(private readonly sessions: ShopAccountSessionService) {}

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
}
