import type { Prisma } from '@prisma/client';
import { sessionPhoneHash } from './shop-account-session.util';

/** CRM ก้อน 3 — แถว "เข้าระบบหน้าร้าน" ในฟอร์มแก้ไขลูกค้า (หน้าจอ PR ข-2) · ไม่มี token / hash / IP / user agent ในคำตอบ */
export interface ShopAccountStatus {
  activeSessions: number;
  lastSeenAt: string | null;
}

interface SessionStatusRow {
  phoneHash: string | null;
  lastSeenAt: Date | null;
  verifiedAt: Date | null;
}

/**
 * relation บนแถวลูกค้า (ใส่ใน `include` ของ `CustomerQueryService.findOne` — คิวรีเดียวกับข้อมูลลูกค้า จึงอยู่ใต้ party-query plan ของระบบสิทธิ์) ·
 * "ใช้อยู่" นิยามเดียวกับ `ShopAccountSessionGuard`: ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ · ยังไม่หมดอายุ — ข้อเบอร์ตรงกรองใน `withShopAccountStatus`
 * (ต้องคิด hash จากเบอร์ที่ถอดรหัสแล้ว)
 */
export function shopAccountStatusInclude(now: Date = new Date()) {
  return {
    shopAccountSessions: {
      where: { status: 'ACTIVE', revokedAt: null, deletedAt: null, expiresAt: { gt: now } },
      select: { phoneHash: true, lastSeenAt: true, verifiedAt: true },
    },
  } satisfies Prisma.CustomerInclude;
}

/**
 * แปลงแถวลูกค้าที่ include `shopAccountSessions` → `shopAccount` แล้วตัด relation ดิบทิ้ง · นับเฉพาะ session ที่ phoneHash = hash ของเบอร์ปัจจุบัน
 * (พนักงานเปลี่ยนเบอร์แล้ว session ของเบอร์เก่าที่ guard ยังไม่ได้ยกเลิกเพราะยังไม่มีคำขอ — ไม่นับ) · lastSeenAt = มากสุดของ `lastSeenAt ?? verifiedAt`
 */
export function withShopAccountStatus<
  T extends { phone?: string | null; shopAccountSessions?: SessionStatusRow[] },
>(row: T): Omit<T, 'shopAccountSessions'> & { shopAccount: ShopAccountStatus } {
  const { shopAccountSessions, ...rest } = row;
  // ไม่มี session = ไม่ต้องคิด hash (findOne ของลูกค้าทุกคนผ่านทางนี้ — ไม่ให้ต้องมี PII_HASH_SALT เมื่อไม่มีอะไรให้เทียบ)
  const sessions = shopAccountSessions ?? [];
  const current = sessions.length ? sessionPhoneHash(row.phone) : null;
  const live = current ? sessions.filter((s) => s.phoneHash === current) : [];
  let last: Date | null = null;
  for (const s of live) {
    const seen = s.lastSeenAt ?? s.verifiedAt;
    if (seen && (!last || seen > last)) last = seen;
  }
  return {
    ...rest,
    shopAccount: { activeSessions: live.length, lastSeenAt: last ? last.toISOString() : null },
  };
}
