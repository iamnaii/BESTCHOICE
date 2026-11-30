# CRM ก้อน 3 · PR ก — ปิดรูเดิมของล็อกอินหน้าร้าน Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ล็อกอิน LINE ของหน้าร้านออก token เฉพาะ LINE ที่ยืนยัน OTP แล้ว · token ใช้ไม่ได้ทันทีเมื่อยกเลิกผูก · ปิดเส้นทาง Facebook · ลบโค้ดผูกเบอร์ที่ไม่ปลอดภัย

**Architecture:** token หน้าร้านพก claim `lnk` = รหัสแถว `customer_line_links` ที่ใช้ออก token · `JwtStrategy` ตรวจทุกคำขอว่าแถวนั้นยังผูก (เกณฑ์เดียว `VERIFIED_FINANCE_LINK_WHERE`) · หน้าร้านออกจากระบบเองเมื่อ token ที่ส่งไปได้ 401

**Tech Stack:** NestJS · Prisma · Jest (API) · React + Vitest (`apps/web-shop`)

สเปก: `docs/superpowers/specs/2026-11-30-crm-shop-otp-portal-design.md` ส่วนที่ 2 (เจ้าของผ่าน 30 พ.ย. 2026)

## Global Constraints

- **ห้าม commit / push / PR** จนกว่าเจ้าของสั่งตรง ๆ — ทุกงานจบที่ "หยุด ไม่ commit"
- ทำงานใน worktree `C:\Users\what_\AppData\Local\Temp\claude\4d4a56c801420ba2\a9b8fc62-7d0b-4b55-97e3-dfbbc4a321d4\scratchpad\crm3-wt` สาขา `feat/crm-shop-otp` — ห้ามแตะ working tree ร่วม `d:\BESTCHOICE APP\BESTCHOICE`
- ตัวตนลูกค้าฝั่ง LINE = แถว OTP (`customer_line_links` ช่อง FINANCE ที่ยังผูก) เท่านั้น · ห้ามอ่าน `customers.line_id_finance` / `line_id_shop` เป็นหลักฐาน
- ข้อความภาษาไทย และชี้ได้เฉพาะหน้าจอที่มีจริง
- รอยประจำเส้นทางใน `apps/api/src/modules/employee-access/access-policy.manifest.json` ต้องไม่เปลี่ยน: `ShopAuthSocialController.facebookCallback` = `a040a4323addfe5aa50f` · `ShopAuthSocialController.lineCallback` = `7a72023f9b09ed705b45` (ห้ามเปลี่ยน decorator `@Controller` / `@UseGuards` / `@Post`)
- jest ของ API บนเครื่องนี้: `NODE_OPTIONS=--max-old-space-size=8192` และ `-w 2` · ห้ามรันทั้งโฟลเดอร์ `line-oa`
- DB spec: `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public"` และ `--runInBand` · container `installment-postgres` ต้องรันอยู่
- ห้ามรัน `npm run lint` ของ `apps/api` และ `apps/web-shop` (ทั้งคู่มี `--fix` แก้ไฟล์อื่น) — ใช้ `npx eslint <ไฟล์ที่แก้>`
- Prettier: semi · singleQuote · printWidth 100 · tabWidth 2

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `apps/api/src/modules/shop-auth-social/shop-auth-social.controller.ts` | `facebook/callback` = 410 · ลบตัวแลก token Facebook |
| `apps/api/src/modules/shop-auth-social/shop-auth-social.service.ts` | ล็อกอิน LINE ด้วยแถวที่ยังผูก · token มี `lnk` · ลบ Facebook/ผูกเบอร์ |
| `apps/api/src/modules/shop-auth-social/dto/social-login.dto.ts` | เหลือ `LineLoginCallbackDto` |
| `apps/api/src/modules/shop-auth-social/shop-auth-social.controller.spec.ts` (ใหม่) | 410 ไม่เรียก Facebook |
| `apps/api/src/modules/shop-auth-social/shop-auth-social.service.spec.ts` | เกณฑ์แถวผูก + claim `lnk` |
| `apps/api/src/modules/shop-auth-social/__tests__/shop-login-holes.db.spec.ts` (ใหม่) | Postgres จริง: ทุกกรณีของรูเดิม |
| `apps/api/src/modules/line-oa/services/otp-verified-customer.ts` | เพิ่ม `findOtpVerifiedLink` |
| `apps/api/src/modules/auth/strategies/jwt.strategy.ts` | สาขา `aud === 'shop'` ตรวจ `lnk` ทุกคำขอ |
| `apps/api/src/modules/auth/strategies/jwt.strategy.spec.ts` | เทสสาขาหน้าร้าน |
| `apps/api/src/modules/employee-access/access-runtime.spec.ts` | token ลูกค้าในเทสต้องมี `lnk` |
| `apps/web-shop/src/lib/api.ts` | 401 ของคำขอที่แนบ token → เรียกตัวจัดการที่ลงทะเบียนไว้ |
| `apps/web-shop/src/contexts/AuthContext.tsx` | ลงทะเบียนตัวจัดการ = ออกจากระบบ |
| `apps/web-shop/src/lib/api.unauthorized.test.ts` (ใหม่) · `apps/web-shop/src/contexts/AuthContext.unauthorized.test.tsx` (ใหม่) | เทสหน้าร้าน |
| `.claude/rules/security.md` | บันทึกกติกาใหม่ของ `shop/auth` |

---

### Task 1: ปิด `facebook/callback` และลบโค้ดผูกเบอร์ที่ไม่ปลอดภัย

**Files:**
- Modify: `apps/api/src/modules/shop-auth-social/shop-auth-social.controller.ts`
- Modify: `apps/api/src/modules/shop-auth-social/shop-auth-social.service.ts`
- Modify: `apps/api/src/modules/shop-auth-social/dto/social-login.dto.ts`
- Modify: `apps/api/src/modules/shop-auth-social/shop-auth-social.service.spec.ts`
- Create: `apps/api/src/modules/shop-auth-social/shop-auth-social.controller.spec.ts`

**Interfaces:**
- Produces: `export const FACEBOOK_LOGIN_CLOSED_MESSAGE: string` (controller file) · `ShopAuthSocialController.facebookCallback(): never` · service ไม่มี `handleFacebookLogin` / `bindPhoneToSocial` / `FacebookLoginInput` แล้ว

- [ ] **Step 0: เตรียม worktree (ครั้งแรกเท่านั้น)**

```bash
cd "/c/Users/what_/AppData/Local/Temp/claude/4d4a56c801420ba2/a9b8fc62-7d0b-4b55-97e3-dfbbc4a321d4/scratchpad/crm3-wt"
npm ci
cd apps/api && npx prisma generate && npm run prisma:finance:generate && cd ../..
npm run build --workspace=@installment/shared
docker start installment-postgres
cd apps/api && DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" npx prisma migrate deploy && cd ../..
```

Expected: `npm ci` จบโดยไม่มี error · `migrate deploy` บอก "All migrations have been successfully applied" หรือ "No pending migrations"

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — `shop-auth-social.controller.spec.ts` (ไฟล์ใหม่)**

```ts
import { GoneException } from '@nestjs/common';
import {
  FACEBOOK_LOGIN_CLOSED_MESSAGE,
  ShopAuthSocialController,
} from './shop-auth-social.controller';
import type { ShopAuthSocialService } from './shop-auth-social.service';

describe('ShopAuthSocialController — facebook/callback ปิดแล้ว (CRM ก้อน 3 · PR ก ข้อ 3)', () => {
  it('ตอบ 410 พร้อมข้อความไทย และไม่เรียก Facebook หรือ service', () => {
    const service = { handleLineLogin: jest.fn() } as unknown as ShopAuthSocialService;
    const fetchSpy = jest.spyOn(global, 'fetch');
    const controller = new ShopAuthSocialController(service);

    let caught: unknown;
    try {
      controller.facebookCallback();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GoneException);
    expect((caught as GoneException).getStatus()).toBe(410);
    expect((caught as GoneException).message).toBe(FACEBOOK_LOGIN_CLOSED_MESSAGE);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(service.handleLineLogin).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-auth-social/shop-auth-social.controller.spec.ts -w 2
```

Expected: FAIL — `FACEBOOK_LOGIN_CLOSED_MESSAGE` ไม่ถูก export / `facebookCallback` ยังรับ dto

- [ ] **Step 3: แก้ controller ทั้งไฟล์เป็น**

```ts
import { Body, Controller, GoneException, HttpException, HttpStatus, Post, UseGuards } from '@nestjs/common';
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
```

- [ ] **Step 4: แก้ service — ลบ `FacebookLoginInput`, `handleFacebookLogin`, `bindPhoneToSocial`, `Logger` ทั้งไฟล์เป็น**

```ts
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';

export interface SocialLoginResult {
  /** Display-safe profile for the customer's OWN session (frontend AuthCustomer). */
  customer: {
    id: string;
    name: string;
    phone: string | null;
    lineId: string | null;
    loyaltyBalance: number;
  } | null;
  token: string | null;
  requiresPhoneBinding: boolean;
}

export interface LineLoginInput {
  lineUserId: string;
  displayName: string;
  pictureUrl?: string;
  email?: string;
}

@Injectable()
export class ShopAuthSocialService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  async handleLineLogin(input: LineLoginInput): Promise<SocialLoginResult> {
    const link = await this.prisma.customerLineLink.findFirst({
      where: { lineUserId: input.lineUserId },
    });
    if (!link) {
      return { customer: null, token: null, requiresPhoneBinding: true };
    }
    const customer = await this.prisma.customer.findFirst({
      where: { id: link.customerId, deletedAt: null },
    });
    if (!customer) {
      return { customer: null, token: null, requiresPhoneBinding: true };
    }
    const token = await this.signToken(customer.id);
    return {
      customer: this.toAuthProfile(customer, input.lineUserId),
      token,
      requiresPhoneBinding: false,
    };
  }

  /** The customer's own display-safe profile — mirrors the frontend AuthCustomer shape. */
  private toAuthProfile(
    customer: { id: string; name: string; phone?: string | null; loyaltyBalance?: number | null },
    lineId: string | null,
  ): NonNullable<SocialLoginResult['customer']> {
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone ?? null,
      lineId,
      loyaltyBalance: customer.loyaltyBalance ?? 0,
    };
  }

  private async signToken(customerId: string): Promise<string> {
    // audience: 'shop' is required — global JwtAudienceGuard blocks /api/shop/*
    // when the JWT aud claim is anything other than 'shop'.
    return this.jwt.signAsync(
      { sub: customerId, role: 'CUSTOMER' },
      { expiresIn: '7d', audience: 'shop' },
    );
  }
}
```

(`handleLineLogin` ยังเป็นแบบเดิม — Task 2 แก้)

- [ ] **Step 5: แก้ DTO ทั้งไฟล์เป็น**

```ts
import { IsString } from 'class-validator';

export class LineLoginCallbackDto {
  @IsString()
  code!: string; // OAuth code from LINE
}
```

- [ ] **Step 6: แก้ `shop-auth-social.service.spec.ts` — ลบ `describe('handleFacebookLogin', …)` และ `describe('bindPhoneToSocial', …)` ทั้งก้อน** (คง `describe('handleLineLogin', …)` ไว้ — Task 2 แก้) และใน `beforeEach` เปลี่ยน mock เป็น

```ts
    prisma = {
      customer: { findFirst: jest.fn() },
      customerLineLink: { findFirst: jest.fn() },
    };
```

- [ ] **Step 7: ตรวจว่าไม่มีใครอ้างของที่ลบ**

```bash
cd "/c/Users/what_/AppData/Local/Temp/claude/4d4a56c801420ba2/a9b8fc62-7d0b-4b55-97e3-dfbbc4a321d4/scratchpad/crm3-wt"
grep -rn "bindPhoneToSocial\|handleFacebookLogin\|FacebookLoginCallbackDto\|BindPhoneDto\|FacebookLoginInput" apps packages --include=*.ts --include=*.tsx | grep -v node_modules
```

Expected: ไม่มีผลลัพธ์

- [ ] **Step 8: รันเทส + ตรวจรอยประจำเส้นทาง**

```bash
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-auth-social -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
cd ../.. && node tools/check-access-coverage.mjs
```

Expected: เทส PASS ทุกไฟล์ · `check-access-coverage` ไม่มี error (ไม่มีบรรทัด "Changed authorization/route surface")

- [ ] **Step 9: หยุด — ไม่ commit** (รายงานผลให้ผู้คุมงาน)

---

### Task 2: ล็อกอิน LINE ใช้แถวผูกที่ยังผูก และ token มี `lnk`

**Files:**
- Modify: `apps/api/src/modules/line-oa/services/otp-verified-customer.ts` (เพิ่มฟังก์ชันใหม่ใต้ `findOtpVerifiedCustomerId` — ห้ามแก้ตัวเดิม)
- Modify: `apps/api/src/modules/shop-auth-social/shop-auth-social.service.ts`
- Modify: `apps/api/src/modules/shop-auth-social/shop-auth-social.service.spec.ts`

**Interfaces:**
- Consumes: `VERIFIED_FINANCE_LINK_WHERE` (มีอยู่แล้วใน `otp-verified-customer.ts`)
- Produces: `findOtpVerifiedLink(prisma: Pick<PrismaService, 'customerLineLink'>, lineUserId: string): Promise<{ id: string; customerId: string } | null>` · payload ของ token หน้าร้าน = `{ sub: customerId, role: 'CUSTOMER', lnk: <customer_line_links.id> }` + `audience: 'shop'`, `expiresIn: '7d'`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — แทน `describe('handleLineLogin', …)` เดิมใน `shop-auth-social.service.spec.ts` ด้วย**

```ts
  describe('handleLineLogin', () => {
    it('ค้นแถวผูกด้วยเกณฑ์ VERIFIED_FINANCE_LINK_WHERE และใส่ lnk ใน token', async () => {
      prisma.customerLineLink.findFirst.mockResolvedValue({ id: 'link-1', customerId: 'c1' });
      prisma.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'Existing' });

      const result = await service.handleLineLogin({ lineUserId: 'U-line-1', displayName: 'Beam' });

      expect(prisma.customerLineLink.findFirst).toHaveBeenCalledWith({
        where: { lineUserId: 'U-line-1', ...VERIFIED_FINANCE_LINK_WHERE },
        select: { id: true, customerId: true },
      });
      expect(jwt.signAsync).toHaveBeenCalledWith(
        { sub: 'c1', role: 'CUSTOMER', lnk: 'link-1' },
        { expiresIn: '7d', audience: 'shop' },
      );
      expect(result.customer!.id).toBe('c1');
      expect(result.token).toBe('mock-jwt');
    });

    it('returns the display-safe profile (phone/lineId/loyaltyBalance) for the session', async () => {
      prisma.customerLineLink.findFirst.mockResolvedValue({ id: 'link-1', customerId: 'c1' });
      prisma.customer.findFirst.mockResolvedValue({
        id: 'c1',
        name: 'Existing',
        phone: '0812345678',
        loyaltyBalance: 500,
      });

      const result = await service.handleLineLogin({ lineUserId: 'U-line-1', displayName: 'Beam' });

      expect(result.customer).toEqual({
        id: 'c1',
        name: 'Existing',
        phone: '0812345678',
        lineId: 'U-line-1',
        loyaltyBalance: 500,
      });
    });

    it('ไม่มีแถวที่ยังผูก = ไม่ออก token', async () => {
      prisma.customerLineLink.findFirst.mockResolvedValue(null);

      const result = await service.handleLineLogin({ lineUserId: 'U-line-new', displayName: 'New' });

      expect(result).toEqual({ customer: null, token: null, requiresPhoneBinding: true });
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });

    it('ลูกค้าของแถวถูกลบ = ไม่ออก token', async () => {
      prisma.customerLineLink.findFirst.mockResolvedValue({ id: 'link-1', customerId: 'c1' });
      prisma.customer.findFirst.mockResolvedValue(null);

      const result = await service.handleLineLogin({ lineUserId: 'U-line-1', displayName: 'Beam' });

      expect(result).toEqual({ customer: null, token: null, requiresPhoneBinding: true });
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });
  });
```

และเพิ่ม import บนสุดของไฟล์:

```ts
import { VERIFIED_FINANCE_LINK_WHERE } from '../line-oa/services/otp-verified-customer';
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-auth-social/shop-auth-social.service.spec.ts -w 2
```

Expected: FAIL — `findFirst` ถูกเรียกด้วย `{ where: { lineUserId } }` และ `signAsync` ไม่มี `lnk`

- [ ] **Step 3: เพิ่ม `findOtpVerifiedLink` ใน `otp-verified-customer.ts` ต่อจาก `findOtpVerifiedCustomerId` (ไม่แก้ตัวเดิม)**

```ts
/**
 * แถวผูก LINE การเงินที่ยังผูกของ LINE นี้ — เกณฑ์เดียวกับ `findOtpVerifiedCustomerId` (`VERIFIED_FINANCE_LINK_WHERE`)
 * แต่คืนรหัสแถวด้วย เพราะ token ล็อกอินหน้าร้านผูกกับแถวนี้ (claim `lnk` — `ShopAuthSocialService.signToken`) และ
 * `JwtStrategy` ตรวจทุกคำขอว่าแถวยังผูก (CRM ก้อน 3 · PR ก) · ไม่ให้ `findOtpVerifiedCustomerId` เรียกตัวนี้ เพราะมีเทส
 * ตรวจคำค้นของตัวเดิมตรงตัว
 */
export async function findOtpVerifiedLink(
  prisma: Pick<PrismaService, 'customerLineLink'>,
  lineUserId: string,
): Promise<{ id: string; customerId: string } | null> {
  return prisma.customerLineLink.findFirst({
    where: { lineUserId, ...VERIFIED_FINANCE_LINK_WHERE },
    select: { id: true, customerId: true },
  });
}
```

- [ ] **Step 4: แก้ service — import + `handleLineLogin` + `signToken`**

เพิ่ม import:

```ts
import { findOtpVerifiedLink } from '../line-oa/services/otp-verified-customer';
```

แทน `handleLineLogin` ด้วย:

```ts
  /**
   * ล็อกอิน LINE ของหน้าร้าน (CRM ก้อน 3 · PR ก ข้อ 1 — สเปก 2026-11-30 ส่วนที่ 2): ออก token เฉพาะ LINE ที่มีแถวผูก LINE
   * การเงินที่ยังผูก (ยืนยัน OTP ทาง SMS แล้ว) · เดิมค้นแถวด้วย lineUserId อย่างเดียว ⇒ LINE ที่ยกเลิกผูกแล้ว (หรือแถวที่ถูกลบ)
   * ยังได้ token ของลูกค้าเดิม เห็นออเดอร์ ที่อยู่ และเบอร์ · token ผูกกับรหัสแถว (claim `lnk`) ให้ `JwtStrategy` ตรวจทุกคำขอ
   */
  async handleLineLogin(input: LineLoginInput): Promise<SocialLoginResult> {
    const link = await findOtpVerifiedLink(this.prisma, input.lineUserId);
    if (!link) {
      return { customer: null, token: null, requiresPhoneBinding: true };
    }
    const customer = await this.prisma.customer.findFirst({
      where: { id: link.customerId, deletedAt: null },
    });
    if (!customer) {
      return { customer: null, token: null, requiresPhoneBinding: true };
    }
    const token = await this.signToken(customer.id, link.id);
    return {
      customer: this.toAuthProfile(customer, input.lineUserId),
      token,
      requiresPhoneBinding: false,
    };
  }
```

แทน `signToken` ด้วย:

```ts
  private async signToken(customerId: string, lineLinkId: string): Promise<string> {
    // audience: 'shop' is required — global JwtAudienceGuard blocks /api/shop/*
    // when the JWT aud claim is anything other than 'shop'.
    // lnk = รหัสแถว customer_line_links ที่ใช้ออก token — JwtStrategy ตรวจทุกคำขอว่ายังผูก (PR ก ข้อ 2)
    return this.jwt.signAsync(
      { sub: customerId, role: 'CUSTOMER', lnk: lineLinkId },
      { expiresIn: '7d', audience: 'shop' },
    );
  }
```

- [ ] **Step 5: รันเทส**

```bash
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-auth-social src/modules/line-oa/services/line-customer-link.service.spec.ts src/modules/chat-prospects/chat-prospect.service.spec.ts -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
```

Expected: PASS ทั้งหมด (สองไฟล์หลังยืนยันว่า `findOtpVerifiedCustomerId` ไม่เปลี่ยน)

- [ ] **Step 6: หยุด — ไม่ commit**

---

### Task 3: `JwtStrategy` ตรวจ `lnk` ทุกคำขอ + DB spec ของรูเดิมทั้งหมด

**Files:**
- Modify: `apps/api/src/modules/auth/strategies/jwt.strategy.ts`
- Modify: `apps/api/src/modules/auth/strategies/jwt.strategy.spec.ts`
- Modify: `apps/api/src/modules/employee-access/access-runtime.spec.ts:68,113`
- Create: `apps/api/src/modules/shop-auth-social/__tests__/shop-login-holes.db.spec.ts`

**Interfaces:**
- Consumes: claim `lnk` จาก Task 2 · `findOtpVerifiedLink` จาก Task 2 (ใช้ใน DB spec ผ่าน `handleLineLogin`) · `VERIFIED_FINANCE_LINK_WHERE`
- Produces: `JwtPayload.lnk?: string` · `export const SHOP_LOGIN_EXPIRED_MESSAGE: string` (ใน `jwt.strategy.ts`) · สาขาหน้าร้านคืน `{ sub, id, name, role: 'CUSTOMER', aud: 'shop' }` เหมือนเดิม

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — `jwt.strategy.spec.ts`**

เปลี่ยนชนิดและค่าของ `prismaMock` ใน `beforeEach`:

```ts
  let prismaMock: {
    user: { findUnique: jest.Mock };
    customer: { findFirst: jest.Mock };
    customerLineLink: { findFirst: jest.Mock };
  };
```

```ts
    prismaMock = {
      user: { findUnique: jest.fn() },
      customer: { findFirst: jest.fn() },
      customerLineLink: { findFirst: jest.fn() },
    };
```

แก้เทสเดิม `'token aud=shop ต้องไม่มี accessibleCompanies ติดออกไปเลย'` เป็น:

```ts
    it('token aud=shop ต้องไม่มี accessibleCompanies ติดออกไปเลย', async () => {
      prismaMock.customerLineLink.findFirst.mockResolvedValue({ customer: { id: 'cust-1', name: 'ลูกค้า' } });

      const result = await strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop', lnk: 'link-1' });

      expect(result).not.toHaveProperty('accessibleCompanies');
      expect(result).not.toHaveProperty('primaryCompany');
      expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    });
```

เพิ่ม describe ใหม่ท้ายไฟล์ (ก่อน `});` ปิด describe นอกสุด):

```ts
  describe('token หน้าร้าน (aud=shop) — CRM ก้อน 3 · PR ก ข้อ 2', () => {
    it('ตรวจแถวผูกด้วย lnk + sub + VERIFIED_FINANCE_LINK_WHERE และคืนลูกค้าจากแถว', async () => {
      prismaMock.customerLineLink.findFirst.mockResolvedValue({ customer: { id: 'cust-1', name: 'ลูกค้า' } });

      const result = await strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop', lnk: 'link-1' });

      expect(prismaMock.customerLineLink.findFirst).toHaveBeenCalledWith({
        where: { id: 'link-1', customerId: 'cust-1', ...VERIFIED_FINANCE_LINK_WHERE },
        select: { customer: { select: { id: true, name: true } } },
      });
      expect(result).toEqual({ sub: 'cust-1', id: 'cust-1', name: 'ลูกค้า', role: 'CUSTOMER', aud: 'shop' });
    });

    it('token ไม่มี lnk (ออกก่อน PR ก) = 401 โดยไม่ค้น DB', async () => {
      await expect(strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop' })).rejects.toThrow(
        new UnauthorizedException(SHOP_LOGIN_EXPIRED_MESSAGE),
      );
      expect(prismaMock.customerLineLink.findFirst).not.toHaveBeenCalled();
    });

    it('ไม่พบแถวที่ยังผูก (ยกเลิกผูก/ลบ/ลูกค้าถูกลบ/lnk ของคนอื่น) = 401', async () => {
      prismaMock.customerLineLink.findFirst.mockResolvedValue(null);

      await expect(
        strategy.validate({ sub: 'cust-1', role: 'CUSTOMER', aud: 'shop', lnk: 'link-1' }),
      ).rejects.toThrow(new UnauthorizedException(SHOP_LOGIN_EXPIRED_MESSAGE));
    });
  });
```

แก้ import บนสุดของไฟล์:

```ts
import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy, JwtPayload, SHOP_LOGIN_EXPIRED_MESSAGE } from './jwt.strategy';
import { VERIFIED_FINANCE_LINK_WHERE } from '../../line-oa/services/otp-verified-customer';
```

(สองบรรทัดแรกแทน `import { JwtStrategy, JwtPayload } from './jwt.strategy';` เดิม · บรรทัดที่สามเพิ่มใหม่)

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/auth/strategies/jwt.strategy.spec.ts -w 2
```

Expected: FAIL — `SHOP_LOGIN_EXPIRED_MESSAGE` ไม่มี · สาขาหน้าร้านยังเรียก `customer.findFirst`

- [ ] **Step 3: แก้ `jwt.strategy.ts`**

เพิ่ม import:

```ts
import { VERIFIED_FINANCE_LINK_WHERE } from '../../line-oa/services/otp-verified-customer';
```

เพิ่มใน `JwtPayload` ต่อจาก `aud?: string;`:

```ts
  /**
   * token หน้าร้าน (aud='shop') เท่านั้น — รหัสแถว `customer_line_links` ที่ใช้ออก token (CRM ก้อน 3 · PR ก) ·
   * `validate` ตรวจทุกคำขอว่าแถวนี้ยังผูกและเป็นของลูกค้าใน `sub`
   */
  lnk?: string;
```

เพิ่มเหนือ `@Injectable()`:

```ts
/** token หน้าร้านใช้ไม่ได้แล้ว — หน้าร้านออกจากระบบเองเมื่อได้ 401 แล้วพาไปหน้าเข้าสู่ระบบ */
export const SHOP_LOGIN_EXPIRED_MESSAGE = 'กรุณาเข้าสู่ระบบใหม่';
```

แทนสาขา `if (payload.aud === 'shop') { … }` ทั้งก้อนด้วย:

```ts
    // Shop/customer tokens (aud='shop') carry sub=customerId — JwtAudienceGuard enforces the aud claim at route level.
    // CRM ก้อน 3 · PR ก ข้อ 2 (สเปก 2026-11-30 ส่วนที่ 2): ตรวจทุกคำขอว่าแถวผูก LINE การเงินที่ใช้ออก token (claim `lnk`)
    // ยังผูกอยู่และเป็นของลูกค้าใน `sub` — ยกเลิกผูก / แถวถูกลบ / ลูกค้าถูกลบ = token ใช้ไม่ได้ทันที (เดิมตรวจแค่ลูกค้ายังอยู่
    // ⇒ ยกเลิก token ไม่ได้ 7 วัน) · token ที่ไม่มี `lnk` (ออกก่อน PR ก) = 401 ให้ล็อกอินใหม่
    if (payload.aud === 'shop') {
      const link = payload.lnk
        ? await this.prisma.customerLineLink.findFirst({
            where: { id: payload.lnk, customerId: payload.sub, ...VERIFIED_FINANCE_LINK_WHERE },
            select: { customer: { select: { id: true, name: true } } },
          })
        : null;
      if (!link) {
        throw new UnauthorizedException(SHOP_LOGIN_EXPIRED_MESSAGE);
      }
      return {
        sub: link.customer.id,
        id: link.customer.id,
        name: link.customer.name,
        role: 'CUSTOMER',
        aud: 'shop',
      };
    }
```

- [ ] **Step 4: แก้ `access-runtime.spec.ts`**

บรรทัด 68 — ใน `useValue` ของ `PrismaService` เพิ่ม `customerLineLink` ต่อจาก `customer`:

```ts
        { provide: PrismaService, useValue: { user: { findUnique: async () => ({ id: 'u', name: 'Staff', role: 'SALES', isActive: active, branchId: 'legacy-wrong', accessibleCompanies: ['FINANCE'] }) }, customer: { findFirst: async () => ({ id: 'customer', name: 'Customer' }) }, customerLineLink: { findFirst: async () => ({ customer: { id: 'customer', name: 'Customer' } }) } } },
```

บรรทัด 113 — token ลูกค้ามี `lnk` (เจตนาของเทสคือ token ลูกค้าที่ใช้ได้ต้องเข้าเส้นทางพนักงานไม่ได้):

```ts
    const customer = jwt.sign({ sub: 'customer', role: 'CUSTOMER', aud: 'shop', lnk: 'link-1' });
```

- [ ] **Step 5: เขียน DB spec `__tests__/shop-login-holes.db.spec.ts` (ไฟล์ใหม่)**

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-auth-social/__tests__/shop-login-holes.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ก (สเปก 2026-11-30 ส่วนที่ 2 ข้อ 1–2) — ล็อกอิน LINE ของหน้าร้านออก token เฉพาะแถวผูก LINE การเงินที่ยังผูก ·
 * token ใช้ไม่ได้ทันทีเมื่อแถวผูกถูกยกเลิก/ลบ หรือลูกค้าถูกลบ · เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { LineChannelType, PrismaClient } from '@prisma/client';
import { JwtStrategy, type JwtPayload } from '../../auth/strategies/jwt.strategy';
import type { AccessSnapshotService } from '../../employee-access/access-snapshot.service';
import type { PrismaService } from '../../../prisma/prisma.service';
import { ShopAuthSocialService } from '../shop-auth-social.service';

const SECRET = 'shop-login-holes-secret';
const prisma = new PrismaClient();
const jwt = new JwtService({ secret: SECRET });
const service = new ShopAuthSocialService(prisma as unknown as PrismaService, jwt);
const strategy = new JwtStrategy(
  { get: () => SECRET } as unknown as ConfigService,
  prisma as unknown as PrismaService,
  {} as AccessSnapshotService,
);
const tag = `slh-${Date.now()}`;
const ids = { customers: [] as string[], links: [] as string[] };

async function customerWithLink(channel: LineChannelType = LineChannelType.FINANCE) {
  const n = ids.customers.length + 1;
  const customer = await prisma.customer.create({ data: { name: `ทดสอบ ${tag} ${n}` } });
  ids.customers.push(customer.id);
  const lineUserId = `U${tag}-${n}`;
  const link = await prisma.customerLineLink.create({
    data: { customerId: customer.id, lineUserId, channel },
  });
  ids.links.push(link.id);
  return { customerId: customer.id, lineUserId, linkId: link.id };
}

async function loginPayload(lineUserId: string): Promise<JwtPayload> {
  const res = await service.handleLineLogin({ lineUserId, displayName: 'ทดสอบ' });
  expect(res.token).not.toBeNull();
  return jwt.verifyAsync<JwtPayload>(res.token!, { audience: 'shop' });
}

beforeAll(() => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
});

afterAll(async () => {
  await prisma.customerLineLink.deleteMany({ where: { id: { in: ids.links } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
  await prisma.$disconnect();
});

it('แถวที่ยังผูก: token มี lnk = รหัสแถว และใช้ได้', async () => {
  const a = await customerWithLink();
  const payload = await loginPayload(a.lineUserId);

  expect(payload).toMatchObject({ sub: a.customerId, role: 'CUSTOMER', lnk: a.linkId, aud: 'shop' });
  await expect(strategy.validate(payload)).resolves.toMatchObject({
    id: a.customerId,
    role: 'CUSTOMER',
    aud: 'shop',
  });
});

it('แถวที่ยกเลิกผูกแล้ว / ถูกลบ / ช่อง SHOP: ไม่ได้ token', async () => {
  const unlinked = await customerWithLink();
  await prisma.customerLineLink.update({ where: { id: unlinked.linkId }, data: { unlinkedAt: new Date() } });
  const deleted = await customerWithLink();
  await prisma.customerLineLink.update({ where: { id: deleted.linkId }, data: { deletedAt: new Date() } });
  const shopOnly = await customerWithLink(LineChannelType.SHOP);

  for (const c of [unlinked, deleted, shopOnly]) {
    const res = await service.handleLineLogin({ lineUserId: c.lineUserId, displayName: 'ทดสอบ' });
    expect(res).toEqual({ customer: null, token: null, requiresPhoneBinding: true });
  }
});

it('ยกเลิกผูกหลังออก token แล้ว: คำขอถัดไปถูกปฏิเสธทันที', async () => {
  const a = await customerWithLink();
  const payload = await loginPayload(a.lineUserId);
  await expect(strategy.validate(payload)).resolves.toBeDefined();

  await prisma.customerLineLink.update({ where: { id: a.linkId }, data: { unlinkedAt: new Date() } });

  await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
});

it('ลูกค้าถูกลบหลังออก token: ปฏิเสธ', async () => {
  const a = await customerWithLink();
  const payload = await loginPayload(a.lineUserId);

  await prisma.customer.update({ where: { id: a.customerId }, data: { deletedAt: new Date() } });

  await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
});

it('token ไม่มี lnk / lnk ของลูกค้าคนอื่น: ปฏิเสธ', async () => {
  const a = await customerWithLink();
  const b = await customerWithLink();

  await expect(strategy.validate({ sub: a.customerId, role: 'CUSTOMER', aud: 'shop' })).rejects.toThrow(
    UnauthorizedException,
  );
  await expect(
    strategy.validate({ sub: a.customerId, role: 'CUSTOMER', aud: 'shop', lnk: b.linkId }),
  ).rejects.toThrow(UnauthorizedException);
});
```

- [ ] **Step 6: รันเทสทั้งหมดของงานนี้**

```bash
cd apps/api
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/auth/strategies src/modules/employee-access/access-runtime.spec.ts src/modules/shop-auth-social -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-auth-social/__tests__/shop-login-holes.db.spec.ts --runInBand
```

Expected: PASS ทั้งหมด · DB spec 5 เทสผ่าน

- [ ] **Step 7: หยุด — ไม่ commit**

---

### Task 4: หน้าร้านออกจากระบบเองเมื่อ token ที่ส่งไปได้ 401

ทำไม: หลัง Task 3 token ที่ออกก่อน PR ก ได้ 401 ทุกคำขอ · วันนี้ `api.ts` ล้างแค่ token ในหน่วยความจำ ส่วน sessionStorage ยังถือ token และข้อมูลลูกค้า ⇒ หน้าจอยังแสดงว่าล็อกอินอยู่ และโหลดหน้าใหม่ก็ได้ token เดิมกลับมา ลูกค้าจะติดอยู่ในสถานะ "ล็อกอินแต่ใช้อะไรไม่ได้"

**Files:**
- Modify: `apps/web-shop/src/lib/api.ts`
- Modify: `apps/web-shop/src/contexts/AuthContext.tsx`
- Create: `apps/web-shop/src/lib/api.unauthorized.test.ts`
- Create: `apps/web-shop/src/contexts/AuthContext.unauthorized.test.tsx`

**Interfaces:**
- Produces: `setUnauthorizedHandler(handler: (() => void) | null): void` (export จาก `@/lib/api`)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — `src/lib/api.unauthorized.test.ts`**

```ts
import { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setAccessToken, setUnauthorizedHandler } from './api';

const reject401: AxiosAdapter = async (config) => {
  throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
    status: 401,
    statusText: 'Unauthorized',
    data: {},
    headers: {},
    config,
  });
};

describe('401 ของ API หน้าร้าน', () => {
  const originalAdapter = api.defaults.adapter;
  const handler = vi.fn();

  beforeEach(() => {
    api.defaults.adapter = reject401;
    setUnauthorizedHandler(handler);
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    setUnauthorizedHandler(null);
    setAccessToken(null);
    handler.mockReset();
  });

  it('คำขอที่แนบ token = เรียกตัวจัดการครั้งเดียว', async () => {
    setAccessToken('old-token');

    await api.get('/api/shop/orders').catch(() => undefined);

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('คำขอที่ไม่มี token = ไม่เรียกตัวจัดการ', async () => {
    setAccessToken(null);

    await api.get('/api/shop/catalog').catch(() => undefined);

    expect(handler).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: เขียนเทสที่ล้มก่อน — `src/contexts/AuthContext.unauthorized.test.tsx`**

```tsx
import { act, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosAdapter } from 'axios';
import { useContext } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '@/lib/api';
import { AuthContext, AuthProvider } from './AuthContext';

const reject401: AxiosAdapter = async (config) => {
  throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
    status: 401,
    statusText: 'Unauthorized',
    data: {},
    headers: {},
    config,
  });
};

function Probe() {
  const { customer } = useContext(AuthContext);
  return <p>{customer ? `in:${customer.name}` : 'out'}</p>;
}

describe('token หน้าร้านใช้ไม่ได้แล้ว = ออกจากระบบ', () => {
  const originalAdapter = api.defaults.adapter;

  beforeEach(() => {
    sessionStorage.clear();
    api.defaults.adapter = reject401;
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    sessionStorage.clear();
  });

  it('401 ของคำขอที่แนบ token = ล้าง sessionStorage และสถานะล็อกอิน', async () => {
    sessionStorage.setItem('shop_auth_token', 'old-token');
    sessionStorage.setItem(
      'shop_auth_customer',
      JSON.stringify({ id: 'c1', name: 'บีม', phone: null, lineId: null, loyaltyBalance: 0 }),
    );
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await screen.findByText('in:บีม');

    await act(async () => {
      await api.get('/api/shop/orders').catch(() => undefined);
    });

    await waitFor(() => expect(screen.getByText('out')).toBeInTheDocument());
    expect(sessionStorage.getItem('shop_auth_token')).toBeNull();
    expect(sessionStorage.getItem('shop_auth_customer')).toBeNull();
  });
});
```

- [ ] **Step 3: รันให้เห็นว่าล้ม**

```bash
cd apps/web-shop && npx vitest run src/lib/api.unauthorized.test.ts src/contexts/AuthContext.unauthorized.test.tsx
```

Expected: FAIL — `setUnauthorizedHandler` ไม่ถูก export · สถานะยังเป็น `in:บีม`

- [ ] **Step 4: แก้ `src/lib/api.ts`**

เพิ่มต่อจาก `setAccessToken`:

```ts
let unauthorizedHandler: (() => void) | null = null;

/**
 * `AuthContext` ลงทะเบียนตัวนี้ = ออกจากระบบ — token หน้าร้านที่ส่งไปใช้ไม่ได้แล้ว (หมดอายุ · ลูกค้ายกเลิกผูก LINE ·
 * token รุ่นก่อน CRM ก้อน 3 PR ก ที่ไม่มี claim `lnk`) · ถ้าไม่ล้าง sessionStorage หน้าจอจะค้างว่าล็อกอินอยู่ทั้งที่ใช้อะไรไม่ได้
 */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}
```

แทน response interceptor ตัวที่สอง (ตัวที่ดู 401) ด้วย:

```ts
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      // ออกจากระบบเฉพาะคำขอที่แนบ token หน้าร้านไป — 401 ของคำขอที่ไม่มี token ไม่ได้บอกอะไรเรื่องการล็อกอิน ·
      // CRM ก้อน 3 PR ข: เส้นทาง cookie `/api/shop/account/*` ต้องไม่ทำให้ล็อกอิน LINE หลุด — เติมเงื่อนไข path ตอนเพิ่มเส้นทางนั้น
      const sentToken = Boolean(err.config?.headers?.Authorization);
      setAccessToken(null);
      if (sentToken) unauthorizedHandler?.();
    }
    return Promise.reject(err);
  }
);
```

- [ ] **Step 5: แก้ `src/contexts/AuthContext.tsx`**

แก้ import:

```ts
import { setAccessToken, setUnauthorizedHandler } from '../lib/api';
```

เพิ่มต่อจาก `const logout = useCallback(…, []);`:

```ts
  // token ที่ส่งไปได้ 401 = ออกจากระบบ (หน้า /account พาไปหน้าเข้าสู่ระบบเองเมื่อไม่มีลูกค้า)
  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);
```

- [ ] **Step 6: รันเทส + ตรวจชนิด**

```bash
cd apps/web-shop && npx vitest run src/lib/api.unauthorized.test.ts src/contexts src/pages/account src/pages/auth && npx tsc --noEmit
```

Expected: PASS ทั้งหมด · `tsc` ไม่มี error

- [ ] **Step 7: หยุด — ไม่ commit**

---

### Task 5: บันทึกกติกาใน `security.md` และตรวจทั้งก้อน

**Files:**
- Modify: `.claude/rules/security.md:48` (เพิ่มบรรทัดใหม่ต่อจาก bullet `shop-*` storefront family)

**Interfaces:**
- Consumes: ชื่อจาก Task 1–4 (`findOtpVerifiedLink` · claim `lnk` · `SHOP_LOGIN_EXPIRED_MESSAGE` · `FACEBOOK_LOGIN_CLOSED_MESSAGE` · `setUnauthorizedHandler`)

- [ ] **Step 1: เพิ่ม bullet ใน `.claude/rules/security.md` ต่อจากบรรทัด 48 (`- \`shop-*\` storefront family …`)**

```markdown
- `shop/auth` (`POST line/callback` · `POST facebook/callback`) — ล็อกอินหน้าร้าน (CRM ก้อน 3 · PR ก 2026-11-30 · สเปก `docs/superpowers/specs/2026-11-30-crm-shop-otp-portal-design.md` ส่วนที่ 2): `line/callback` ออก token `aud=shop` อายุ 7 วัน **เฉพาะ LINE ที่มีแถวผูก LINE การเงินที่ยังผูก** (`findOtpVerifiedLink` — เกณฑ์ `VERIFIED_FINANCE_LINK_WHERE` · เดิมค้นด้วย lineUserId อย่างเดียว แถวที่ยกเลิกผูก/ถูกลบก็ได้ token) · token มี claim `lnk` = รหัสแถวผูก และ `JwtStrategy` ตรวจทุกคำขอว่าแถวนั้นยังผูกและเป็นของลูกค้าใน `sub` (ยกเลิกผูก / แถวถูกลบ / ลูกค้าถูกลบ / ไม่มี `lnk` = 401 `SHOP_LOGIN_EXPIRED_MESSAGE` ทันที) · หน้าร้านได้ 401 ของคำขอที่แนบ token = ออกจากระบบเอง (`setUnauthorizedHandler`) · token นี้เข้าได้แค่ออเดอร์/ที่อยู่ — สัญญา ค่างวด ประกันอยู่หลังขั้น OTP ของ PR ข · `facebook/callback` ตอบ 410 ถาวร (`FACEBOOK_LOGIN_CLOSED_MESSAGE`) จนกว่าจะออกแบบตารางผูก Facebook (วันผูก วันยกเลิก ประวัติ) — `customers.facebookUserId` ช่องเดียวไม่ใช่หลักฐานตัวตน · `bindPhoneToSocial` (ค้นลูกค้าด้วยเบอร์ดิบ ไม่ตรวจ OTP) ถูกลบ
```

- [ ] **Step 2: ตรวจทั้งก้อน (ทุกคำสั่งต้องผ่าน)**

```bash
cd "/c/Users/what_/AppData/Local/Temp/claude/4d4a56c801420ba2/a9b8fc62-7d0b-4b55-97e3-dfbbc4a321d4/scratchpad/crm3-wt"
node tools/check-access-coverage.mjs
cd apps/api
NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/shop-auth-social src/modules/auth/strategies/jwt.strategy.ts src/modules/auth/strategies/jwt.strategy.spec.ts src/modules/line-oa/services/otp-verified-customer.ts src/modules/employee-access/access-runtime.spec.ts
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-auth-social src/modules/auth src/modules/employee-access src/modules/line-oa/services src/modules/chat-prospects -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-auth-social/__tests__/shop-login-holes.db.spec.ts --runInBand
cd ../web-shop
npx vitest run
npx tsc --noEmit
npx eslint src/lib/api.ts src/contexts/AuthContext.tsx src/lib/api.unauthorized.test.ts src/contexts/AuthContext.unauthorized.test.tsx
```

Expected: `check-access-coverage` ไม่มี error · `tsc` 0 error ทั้งสองแอป · eslint 0 error · jest และ vitest ผ่านทั้งหมด (ถ้ามีเทสล้มที่ไม่เกี่ยวกับไฟล์ของแผนนี้ ให้ยืนยันว่าล้มบน `origin/main` ด้วยก่อนรายงานว่าไม่เกี่ยว)

- [ ] **Step 3: หยุด — ไม่ commit** (รายงานผลทุกคำสั่งพร้อมจำนวนที่ผ่าน/ล้มให้ผู้คุมงาน)

---

## ก่อน deploy (บันทึกให้เจ้าของ)

- ไม่มี migration
- หลัง deploy ลูกค้าที่ล็อกอิน LINE ค้างในหน้าร้านจะหลุดหนึ่งครั้ง (token ไม่มี `lnk`) แล้วต้องเข้าสู่ระบบใหม่
- ลูกค้าที่ LINE ยังไม่เคยยืนยัน OTP หรือยกเลิกผูกไปแล้ว จะเข้าสู่ระบบหน้าร้านไม่ได้ (เห็นหน้า "ยังไม่พบบัญชีลูกค้าที่ผูกกับ LINE นี้" เดิม)
- API ขึ้นก่อนหรือพร้อมเว็บหน้าร้าน (CI ไม่บังคับลำดับ) — เว็บใหม่กับ API เก่า: ทำงานเหมือนเดิม · API ใหม่กับเว็บเก่า: ลูกค้าที่ token เก่าค้าง หน้าจอยังแสดงว่าล็อกอินอยู่แต่เปิดออเดอร์ไม่ได้ จนกว่าจะกด "ออกจากระบบ" แล้วเข้าสู่ระบบใหม่
