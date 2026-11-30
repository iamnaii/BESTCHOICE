import {
  Body,
  Controller,
  GoneException,
  HttpException,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ShopAuthSocialService } from './shop-auth-social.service';
import { LineLoginCallbackDto } from './dto/social-login.dto';
import { ShopBotDefenseGuard } from '../shop-bot-defense/shop-bot-defense.guard';
import { shopLineRedirectUri } from '../../utils/shop-base-url.util';

/** หน้า `/login` ของหน้าร้านมีปุ่มเข้าสู่ระบบด้วย LINE อย่างเดียว */
export const FACEBOOK_LOGIN_CLOSED_MESSAGE =
  'ยังไม่เปิดให้เข้าสู่ระบบด้วย Facebook — เข้าสู่ระบบด้วย LINE ได้ที่หน้าเข้าสู่ระบบ';

@Controller('shop/auth')
@UseGuards(ShopBotDefenseGuard)
export class ShopAuthSocialController {
  constructor(private authService: ShopAuthSocialService) {}

  @Post('line/callback')
  @Throttle({ short: { limit: 5, ttl: 60_000 } })
  async lineCallback(@Body() dto: LineLoginCallbackDto) {
    // Exchange code for LINE profile
    const profile = await this.exchangeLineCode(dto.code);
    return this.authService.handleLineLogin(profile);
  }

  /**
   * ปิดแล้ว (CRM ก้อน 3 · PR ก ข้อ 3 — สเปก 2026-11-30 ส่วนที่ 2): หน้าร้านไม่มีปุ่มล็อกอิน Facebook และเส้นทางเดิม
   * ไม่ตรวจว่า access token ออกให้แอปของร้าน แล้วจับคู่ลูกค้าด้วย `customers.facebookUserId` ช่องเดียว ·
   * เปิดใหม่ได้เมื่อออกแบบตารางผูก Facebook (วันผูก วันยกเลิก ประวัติ + ทางให้เจ้าของ/ผู้จัดการสาขายกเลิกผูก) ตามสเปกแม่
   * · คง decorator เดิมไว้ให้รอยประจำเส้นทางใน access manifest ไม่เปลี่ยน
   */
  @Post('facebook/callback')
  @Throttle({ short: { limit: 5, ttl: 60_000 } })
  facebookCallback(): never {
    throw new GoneException(FACEBOOK_LOGIN_CLOSED_MESSAGE);
  }

  // การผูกเบอร์กับบัญชี social ถูกลบแล้ว (CRM ก้อน 3 · PR ก ข้อ 4) — เดิมค้นลูกค้าด้วยเบอร์ดิบและไม่ตรวจ OTP ·
  // ทางยืนยันเบอร์ของหน้าร้านคือขั้น OTP ของ PR ข (`/api/shop/account/otp/*`)

  private async exchangeLineCode(code: string) {
    const tokenRes = await fetch('https://api.line.me/oauth2/v2.1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        // Must byte-match the authorize-time redirect_uri the frontend got
        // from /shop/public-config/auth — both come from the same util.
        redirect_uri: shopLineRedirectUri() ?? '',
        client_id: process.env.LINE_LOGIN_CHANNEL_ID || '',
        client_secret: process.env.LINE_LOGIN_CHANNEL_SECRET || '',
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenRes.ok) throw new HttpException('LINE token exchange failed', HttpStatus.UNAUTHORIZED);
    const tokens = (await tokenRes.json()) as { access_token: string; id_token?: string };

    const profileRes = await fetch('https://api.line.me/v2/profile', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!profileRes.ok) throw new HttpException('LINE profile fetch failed', HttpStatus.UNAUTHORIZED);
    const profile = (await profileRes.json()) as {
      userId: string;
      displayName: string;
      pictureUrl?: string;
    };

    return {
      lineUserId: profile.userId,
      displayName: profile.displayName,
      pictureUrl: profile.pictureUrl,
    };
  }
}
