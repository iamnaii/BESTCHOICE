import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { SKIP_CSRF_KEY } from '../../../guards/skip-csrf.decorator';
import { ACCESS_POLICIES } from '../../employee-access/access-policy.registry';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { ShopAccountPaymentController } from '../shop-account-payment.controller';
import { ShopAccountSessionGuard } from '../shop-account-session.guard';
import { SHOP_ACCOUNT_REVERIFY_MESSAGE } from '../shop-account-session.util';

/**
 * CRM ก้อน 3 — ทุก controller ใต้ `@Controller('shop/account…')` ต้องอยู่ในรายการนี้: `otp` = ShopBotDefenseGuard (ทางเปิด session) ·
 * ที่เหลือ = ShopAccountSessionGuard ระดับ class (ลืมใส่ = เส้นทางเปิดสาธารณะ เพราะไม่มี JWT guard กลาง) · ไม่มี @SkipCsrf ·
 * ทุกเส้นทางลงทะเบียนใน access manifest (`public` สำหรับ otp · `customer` ที่เหลือ) ·
 * การสแกนข้อความข้างล่างจับเฉพาะ `@Controller('shop/account…')` — ตัวตรวจเส้นทางจริง (รวม `@Controller('shop')` + `@Get('account/…')`) อยู่ใน
 * `shop-account.di.spec.ts` ที่อ่าน metadata ของ Nest ใน AppModule (review m6)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const KNOWN: Record<string, { cls: any; guard: unknown; classification: string }> = {
  ShopAccountOtpController: {
    cls: ShopAccountOtpController,
    guard: ShopBotDefenseGuard,
    classification: 'public',
  },
  ShopAccountController: {
    cls: ShopAccountController,
    guard: ShopAccountSessionGuard,
    classification: 'customer',
  },
  ShopAccountPaymentController: {
    cls: ShopAccountPaymentController,
    guard: ShopAccountSessionGuard,
    classification: 'customer',
  },
};

function scanShopAccountControllers(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== 'node_modules') scanShopAccountControllers(full, out);
    } else if (name.endsWith('.ts') && !name.endsWith('.spec.ts')) {
      const text = readFileSync(full, 'utf8');
      const re = /@Controller\('shop\/account[^']*'\)[\s\S]*?export class (\w+)/g;
      for (let m = re.exec(text); m; m = re.exec(text)) out.push(m[1]);
    }
  }
  return out;
}

describe('shop/account controllers — guards · CSRF · manifest', () => {
  it('controller ใต้ shop/account มีเฉพาะที่รู้จัก', () => {
    const found = scanShopAccountControllers(join(__dirname, '..', '..', '..')).sort();
    expect(found).toEqual(Object.keys(KNOWN).sort());
  });

  it.each(Object.entries(KNOWN))(
    '%s ใส่ guard ระดับ class ถูกตัว · ไม่มี SkipCsrf · ลงทะเบียนครบ',
    (name, k) => {
      const guards = (Reflect.getMetadata(GUARDS_METADATA, k.cls) ?? []) as unknown[];
      expect(guards).toContain(k.guard);
      expect(Reflect.getMetadata(SKIP_CSRF_KEY, k.cls)).toBeUndefined();
      const routes = Object.getOwnPropertyNames(k.cls.prototype).filter(
        (m) =>
          m !== 'constructor' &&
          Reflect.getMetadata(PATH_METADATA, k.cls.prototype[m]) !== undefined,
      );
      expect(routes.length).toBeGreaterThan(0);
      for (const method of routes) {
        expect(Reflect.getMetadata(SKIP_CSRF_KEY, k.cls.prototype[method])).toBeUndefined();
        expect(ACCESS_POLICIES[`${name}.${method}`]?.classification).toBe(k.classification);
      }
    },
  );
});

// ค่าคงที่ของ @nestjs/throttler (ไม่ export จาก index)
const THROTTLER_LIMIT = 'THROTTLER:LIMIT';
const THROTTLER_TTL = 'THROTTLER:TTL';

describe('throttle ของ otp/*', () => {
  it.each([
    ['requestOtp', 5],
    ['verifyOtp', 10],
  ])('%s = short %i ต่อ 60 วินาที', (method, limit) => {
    const fn = ShopAccountOtpController.prototype[method as 'requestOtp'];
    expect(Reflect.getMetadata(THROTTLER_LIMIT + 'short', fn)).toBe(limit);
    expect(Reflect.getMetadata(THROTTLER_TTL + 'short', fn)).toBe(60_000);
  });
});

describe('ShopAccountSessionGuard — พฤติกรรม', () => {
  const principal = {
    sessionId: 's',
    customerId: 'c',
    customerName: 'n',
    expiresAt: new Date(),
    remember: true,
  };
  const make = (cookies: Record<string, string> | undefined, resolved: unknown) => {
    const sessions = { resolveActive: jest.fn().mockResolvedValue(resolved) };
    const headers: Record<string, unknown> = {};
    const req: Record<string, unknown> = { cookies, headers: {} };
    const res = {
      getHeader: (k: string) => headers[k],
      setHeader: (k: string, v: unknown) => {
        headers[k] = v;
      },
    };
    const ctx = { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const guard = new ShopAccountSessionGuard(sessions as any);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { guard, sessions, req, headers, ctx: ctx as any };
  };

  it('ไม่มี session = 401 ข้อความตรง · no-store จากตัว guard เอง · ไม่ตั้ง req.user/shopAccount', async () => {
    const t = make({ __session: 'tok' }, null);
    const err = await t.guard.canActivate(t.ctx).catch((e) => e);
    expect(err).toBeInstanceOf(UnauthorizedException);
    expect((err as UnauthorizedException).message).toBe(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    expect(String(t.headers['Cache-Control'])).toContain('no-store');
    expect(t.req.user).toBeUndefined();
    expect(t.req.shopAccount).toBeUndefined();
    expect(t.sessions.resolveActive).toHaveBeenCalledWith('tok');
  });

  it('ไม่มี cookie = ส่ง null ให้ resolveActive', async () => {
    const t = make(undefined, null);
    await expect(t.guard.canActivate(t.ctx)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(t.sessions.resolveActive).toHaveBeenCalledWith(null);
  });

  it('มี session = true · ตั้ง req.shopAccount แต่ไม่แตะ req.user · no-store', async () => {
    const t = make({ __session: 'tok' }, principal);
    await expect(t.guard.canActivate(t.ctx)).resolves.toBe(true);
    expect(t.req.shopAccount).toEqual(principal);
    expect(t.req.user).toBeUndefined();
    expect(String(t.headers['Cache-Control'])).toContain('no-store');
  });
});
