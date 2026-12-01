import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ShopAccountSessionService } from './shop-account-session.service';
import {
  SHOP_ACCOUNT_REVERIFY_MESSAGE,
  readSessionCookie,
  setNoStore,
  type ShopAccountPrincipal,
} from './shop-account-session.util';

export type ShopAccountRequest = Request & { shopAccount?: ShopAccountPrincipal };

/**
 * CRM ก้อน 3 — ตัวตนของลูกค้าหน้าร้าน = session จากรหัส SMS (cookie `__session`) · ใส่ระดับ class ของทุก controller ใต้
 * `/api/shop/account/*` ยกเว้น `otp/*` (ระบบไม่มี JWT guard กลาง และ `JwtAudienceGuard` ปล่อยคำขอที่ไม่มี `req.user` — ลืมใส่ = เปิดสาธารณะ) ·
 * ตั้ง `Cache-Control: no-store` ก่อนตรวจ (คำตอบ 401 ก็ไม่ถูกเก็บ) · **ไม่ตั้ง `req.user`** — นโยบาย `customer` ของ access manifest
 * ปล่อยคำขอที่ไม่มี `req.user` และ `JwtAudienceGuard` ไม่เกี่ยว
 */
@Injectable()
export class ShopAccountSessionGuard implements CanActivate {
  constructor(private readonly sessions: ShopAccountSessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<ShopAccountRequest>();
    setNoStore(http.getResponse<Response>());
    const principal = await this.sessions.resolveActive(readSessionCookie(req));
    if (!principal) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    req.shopAccount = principal;
    return true;
  }
}

export function principalOf(req: ShopAccountRequest): ShopAccountPrincipal {
  if (!req.shopAccount) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
  return req.shopAccount;
}
