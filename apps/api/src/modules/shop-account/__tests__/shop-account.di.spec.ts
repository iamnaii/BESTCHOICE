import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from '../../../app.module';
import { VerificationService } from '../../chatbot-finance/services/verification.service';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { StaffNotifyService } from '../../staff-notify/staff-notify.service';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { ShopAccountPaymentController } from '../shop-account-payment.controller';
import { ShopAccountSessionGuard } from '../shop-account-session.guard';

// บูตใน jest ปกติ (ไม่มี .env): strategy JWT ต้องการ secret ตอนสร้าง provider — ค่าใดก็ได้
process.env.JWT_SECRET ??= 'test-jwt-secret-di-boot';
process.env.JWT_REFRESH_SECRET ??= 'test-jwt-refresh-secret-di-boot';

/**
 * controller ที่ได้รับ cookie `__session` (path `shop/account…`) และ guard ระดับ class ที่ต้องมี — ทุก Task ที่เพิ่ม controller ใต้ path นี้
 * ต้องเพิ่มที่นี่ (Task 8 เพิ่ม `ShopAccountPaymentController`) · `otp` = ทางเปิด session · ที่เหลือ = session guard
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SHOP_ACCOUNT_CONTROLLERS = new Map<any, unknown>([
  [ShopAccountOtpController, ShopBotDefenseGuard],
  [ShopAccountController, ShopAccountSessionGuard],
  [ShopAccountPaymentController, ShopAccountSessionGuard],
]);

/** PATH_METADATA เป็นสตริงหรืออาร์เรย์ — ตัด `/` หัวท้ายเพื่อต่อ path */
const asPaths = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [v ?? '']).map((s) => String(s).replace(/^\/+|\/+$/g, ''));
/** `shop/account` หรือ `shop/account/…` เท่านั้น (ไม่ใช่ `shop/accounting`) */
const SHOP_ACCOUNT_PATH = /^shop\/account(\/|$)/;

/**
 * CRM ก้อน 3 — ShopAccountModule ต่อ DI ได้ใน AppModule จริง (forwardRef ของโมดูลที่วนกัน) · review m6: หาเส้นทางจาก metadata ของ Nest
 * (ไม่ใช่สแกนข้อความ `@Controller('shop/account…')`) — `@Controller('shop')` + `@Get('account/x')` ใน controller อื่นก็ถูกจับ ·
 * review m10: `StaffNotifyService` ถูกฉีดเข้า `VerificationService` จริง (เป็น `@Optional()` — ต่อผิดแล้วแจ้งเตือนงบ 80% หายเงียบ)
 */
describe('ShopAccountModule — DI ใน AppModule จริง', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  }, 180_000);
  afterAll(async () => {
    await moduleRef?.close();
  });

  it('สร้าง controller ของหน้าร้านได้', () => {
    expect(moduleRef.get(ShopAccountOtpController, { strict: false })).toBeInstanceOf(
      ShopAccountOtpController,
    );
    expect(moduleRef.get(ShopAccountController, { strict: false })).toBeInstanceOf(
      ShopAccountController,
    );
    expect(moduleRef.get(ShopAccountPaymentController, { strict: false })).toBeInstanceOf(
      ShopAccountPaymentController,
    );
  });

  it('ทุกเส้นทางที่ขึ้นต้น shop/account อยู่ใน controller ที่รู้จักและมี guard ระดับ class ถูกตัว (review m6)', () => {
    const offenders: string[] = [];
    const seen = new Set<unknown>();
    for (const mod of moduleRef.get(ModulesContainer).values()) {
      for (const wrapper of mod.controllers.values()) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const cls = wrapper.metatype as any;
        if (!cls || seen.has(cls)) continue;
        seen.add(cls);
        const bases = asPaths(Reflect.getMetadata(PATH_METADATA, cls));
        for (const method of Object.getOwnPropertyNames(cls.prototype)) {
          if (method === 'constructor') continue;
          const sub = Reflect.getMetadata(PATH_METADATA, cls.prototype[method]);
          if (sub === undefined) continue;
          for (const base of bases) {
            for (const path of asPaths(sub)) {
              const full = [base, path].filter(Boolean).join('/');
              if (!SHOP_ACCOUNT_PATH.test(full)) continue;
              const required = SHOP_ACCOUNT_CONTROLLERS.get(cls);
              const guards = (Reflect.getMetadata(GUARDS_METADATA, cls) ?? []) as unknown[];
              if (!required || !guards.includes(required)) {
                offenders.push(`${cls.name}.${method} → ${full}`);
              }
            }
          }
        }
      }
    }
    expect(offenders).toEqual([]);
    for (const cls of SHOP_ACCOUNT_CONTROLLERS.keys()) expect(seen.has(cls)).toBe(true);
  });

  it('StaffNotifyService ถูกฉีดเข้า VerificationService (review m10)', () => {
    const verification = moduleRef.get(VerificationService, { strict: false }) as unknown as {
      staffNotify?: unknown;
    };
    expect(verification.staffNotify).toBeInstanceOf(StaffNotifyService);
  });
});
