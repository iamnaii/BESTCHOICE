import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { SKIP_CSRF_KEY } from '../../../guards/skip-csrf.decorator';
import { ACCESS_POLICIES } from '../../employee-access/access-policy.registry';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { ShopAccountSessionGuard } from '../shop-account-session.guard';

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
