import { Body, Controller, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ShopBotDefenseGuard } from '../shop-bot-defense/shop-bot-defense.guard';
import { VerificationService } from '../chatbot-finance/services/verification.service';
import { ShopAccountSessionService } from './shop-account-session.service';
import { ShopOtpRequestDto, ShopOtpVerifyDto } from './dto/shop-account.dto';
import {
  readSessionCookie,
  requestMetaOf,
  setActiveSessionCookie,
  setNoStore,
  setPendingSessionCookie,
  toSessionView,
  type ShopAccountSessionView,
} from './shop-account-session.util';

/**
 * CRM ก้อน 3 — ขอ/ยืนยันรหัส SMS ของหน้าร้าน (ไม่ต้องล็อกอิน LINE) · เป็นทางเปิด session จึงไม่มี ShopAccountSessionGuard ·
 * ShopBotDefenseGuard + throttle (กันยิงรัว — ไม่ใช่ตัวคุมความปลอดภัย: ตัวคุมคือเพดานต่อลูกค้า + งบ SMS ใน VerificationService) ·
 * ผ่าน CsrfGuard กลาง (ห้าม @SkipCsrf) · คำตอบของ otp/request เหมือนกันทุกไบต์ทุกเบอร์ ยกเว้นงบหมด (429 ข้อความเดียวทุกเบอร์)
 */
@Controller('shop/account')
@UseGuards(ShopBotDefenseGuard)
export class ShopAccountOtpController {
  constructor(
    private readonly sessions: ShopAccountSessionService,
    private readonly verification: VerificationService,
  ) {}

  @Post('otp/request')
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  async requestOtp(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: ShopOtpRequestDto,
  ): Promise<{ maskedPhone: string; expiresInSeconds: number }> {
    setNoStore(res);
    const pending = await this.sessions.ensurePendingSession(
      readSessionCookie(req),
      requestMetaOf(req),
    );
    // ตั้ง cookie ก่อนขอรหัส — คำตอบ 400 (cooldown) / 429 (งบหมด) ก็ยังถือแถว PENDING เดิม
    setPendingSessionCookie(res, pending.token);
    return this.verification.requestShopOtp({ pendingSessionId: pending.id, phone: dto.phone });
  }

  @Post('otp/verify')
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  async verifyOtp(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: ShopOtpVerifyDto,
  ): Promise<ShopAccountSessionView> {
    setNoStore(res);
    const remember = dto.remember !== false;
    const { token, principal } = await this.sessions.verify(
      readSessionCookie(req),
      dto.otp,
      remember,
      requestMetaOf(req),
    );
    setActiveSessionCookie(res, token, remember);
    return toSessionView(principal);
  }
}
