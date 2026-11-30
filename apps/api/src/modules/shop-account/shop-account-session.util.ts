import { createHash, randomBytes } from 'crypto';
import type { Request, Response } from 'express';
import type { Prisma, ShopAccountRevokeReason } from '@prisma/client';
import { hashPII } from '../../utils/pii.util';
import { normalizeThaiPhone } from '../../utils/thai-phone.util';
import { clientIp } from '../../utils/client-ip.util';

/**
 * CRM ก้อน 3 — cookie ของหน้าร้าน: ชื่อ `__session` เพราะ Firebase Hosting ส่งต่อให้ Cloud Run เฉพาะ cookie ชื่อนี้ ·
 * host-only (ไม่ตั้ง Domain — ห้ามใช้ COOKIE_DOMAIN ของพนักงาน) · Path จำกัดที่ `/api/shop/account` ⇒ เส้นทางอื่นไม่ได้รับ token
 */
export const SHOP_ACCOUNT_COOKIE = '__session';
export const SHOP_ACCOUNT_COOKIE_PATH = '/api/shop/account';
export const SHOP_ACCOUNT_PENDING_TTL_MS = 10 * 60 * 1000;
export const SHOP_ACCOUNT_REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SHOP_ACCOUNT_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const SHOP_ACCOUNT_LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;
export const SHOP_ACCOUNT_REVERIFY_MESSAGE = 'ยืนยันตัวตนอีกครั้ง';
const USER_AGENT_MAX = 300;
const TOKEN_MAX = 128;

export interface ShopAccountPrincipal {
  sessionId: string;
  customerId: string;
  customerName: string;
  expiresAt: Date;
  remember: boolean;
}

export interface ShopAccountRequestMeta {
  ipHash: string | null;
  userAgent: string | null;
}

export interface ShopAccountSessionView {
  verified: true;
  customerName: string;
  expiresAt: string;
  remember: boolean;
}

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * เบอร์ข้อความ → hash ที่ session ผูกไว้ (คิดจาก `customers.phone` — ไม่อ่าน `phone_hash` ซึ่งแถวเก่าบางแถวไม่มีค่า) ·
 * ไม่มีเบอร์ = null (guard ปฏิเสธ) · ไม่มี PII_HASH_SALT = throw (fail closed)
 */
export function sessionPhoneHash(phone: string | null | undefined): string | null {
  const normalized = normalizeThaiPhone(phone);
  if (!normalized) return null;
  return hashPII(normalized, process.env.PII_HASH_SALT ?? '');
}

/** ตอนสร้างแถว — ใช้ตรวจย้อน ไม่ใช้ตัดสินสิทธิ์ · ไม่มี salt = ไม่เก็บ ip */
export function requestMetaOf(req: Request): ShopAccountRequestMeta {
  let ipHash: string | null = null;
  try {
    ipHash = hashPII(clientIp(req), process.env.PII_HASH_SALT ?? '') || null;
  } catch {
    ipHash = null;
  }
  const ua = req.headers['user-agent'];
  return {
    ipHash,
    userAgent: typeof ua === 'string' && ua ? ua.slice(0, USER_AGENT_MAX) : null,
  };
}

export function readSessionCookie(req: Request): string | null {
  const raw = (req.cookies as Record<string, unknown> | undefined)?.[SHOP_ACCOUNT_COOKIE];
  return typeof raw === 'string' && raw.length > 0 && raw.length <= TOKEN_MAX ? raw : null;
}

const baseCookie = () => ({
  httpOnly: true,
  secure: true,
  sameSite: 'strict' as const,
  path: SHOP_ACCOUNT_COOKIE_PATH,
});

export function setPendingSessionCookie(res: Response, token: string): void {
  res.cookie(SHOP_ACCOUNT_COOKIE, token, { ...baseCookie(), maxAge: SHOP_ACCOUNT_PENDING_TTL_MS });
}

/** remember = จำเครื่อง 30 วัน · ไม่ remember = cookie หมดเมื่อปิดเบราว์เซอร์ (แถวหมดอายุ 12 ชม.) */
export function setActiveSessionCookie(res: Response, token: string, remember: boolean): void {
  res.cookie(
    SHOP_ACCOUNT_COOKIE,
    token,
    remember ? { ...baseCookie(), maxAge: SHOP_ACCOUNT_REMEMBER_TTL_MS } : baseCookie(),
  );
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SHOP_ACCOUNT_COOKIE, baseCookie());
}

/**
 * ตาข่ายกันคำตอบถูกเก็บ: middleware กลางของ `/api/*` (`app.setup.ts:77-80`) ตั้ง `no-store, no-cache, must-revalidate, private` ไว้แล้ว —
 * ไม่ทับค่าที่แรงกว่า (review m10) · ตั้ง `no-store` เฉพาะเมื่อไม่มีหรือไม่มีคำนี้
 */
export function setNoStore(res: Response): void {
  const current = res.getHeader('Cache-Control');
  if (typeof current === 'string' && current.includes('no-store')) return;
  res.setHeader('Cache-Control', 'no-store');
}

export function toSessionView(p: ShopAccountPrincipal): ShopAccountSessionView {
  return {
    verified: true,
    customerName: p.customerName,
    expiresAt: p.expiresAt.toISOString(),
    remember: p.remember,
  };
}

/**
 * ยกเลิก session ที่ยังใช้ได้ — ลูกค้าออกจากระบบ (แถวเดียว / ทุกเครื่อง) หรือพนักงานยกเลิกให้ · คืนจำนวนแถวที่ยกเลิก ·
 * เรียกใน tx ของผู้เรียกได้ (managed) · audit เป็นหน้าที่ของผู้เรียก (หลัง commit) ·
 * ค่าระบุแถวว่าง/ไม่มี = throw — Prisma ตัดเงื่อนไขที่เป็น `undefined` ทิ้ง ถ้าปล่อยผ่านจะยกเลิก session ของทุกคน
 */
export async function revokeShopAccountSessions(
  client: Pick<Prisma.TransactionClient, 'shopAccountSession'>,
  where: { customerId: string } | { id: string },
  reason: ShopAccountRevokeReason,
  revokedById: string | null,
  now: Date = new Date(),
): Promise<number> {
  const scope: unknown = 'id' in where ? where.id : where.customerId;
  if (typeof scope !== 'string' || scope.trim() === '') {
    throw new Error('revokeShopAccountSessions: ต้องระบุ id หรือ customerId ที่ไม่ว่าง');
  }
  const { count } = await client.shopAccountSession.updateMany({
    where: { ...where, status: 'ACTIVE', revokedAt: null, deletedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now, revokedById, revokeReason: reason },
  });
  return count;
}
