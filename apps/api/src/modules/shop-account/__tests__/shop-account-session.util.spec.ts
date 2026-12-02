import type { Request, Response } from 'express';
import {
  SHOP_ACCOUNT_COOKIE,
  clearSessionCookie,
  hashSessionToken,
  newSessionToken,
  readSessionCookie,
  revokeShopAccountSessions,
  sessionPhoneHash,
  setActiveSessionCookie,
  setNoStore,
  setPendingSessionCookie,
  toSessionView,
} from '../shop-account-session.util';

const SALT = 'x'.repeat(32);

describe('shop-account-session.util', () => {
  const saved = process.env.PII_HASH_SALT;
  beforeAll(() => {
    process.env.PII_HASH_SALT = SALT;
  });
  afterAll(() => {
    process.env.PII_HASH_SALT = saved;
  });

  it('token 256 บิต base64url · hash = sha256 hex', () => {
    const t = newSessionToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionToken()).not.toBe(t);
    expect(hashSessionToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('phoneHash ไม่ขึ้นกับรูปแบบเบอร์ · ไม่มีเบอร์ = null', () => {
    const a = sessionPhoneHash('081-234-5678');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionPhoneHash('0812345678')).toBe(a);
    expect(sessionPhoneHash('+66812345678')).toBe(a);
    expect(sessionPhoneHash('0899999999')).not.toBe(a);
    expect(sessionPhoneHash(null)).toBeNull();
    expect(sessionPhoneHash('')).toBeNull();
  });

  it('cookie: host-only · HttpOnly · Secure · SameSite=Strict · Path=/api/shop/account', () => {
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };
    setPendingSessionCookie(res as unknown as Response, 'p');
    setActiveSessionCookie(res as unknown as Response, 'a1', true);
    setActiveSessionCookie(res as unknown as Response, 'a2', false);
    clearSessionCookie(res as unknown as Response);
    const base = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/shop/account' };
    expect(res.cookie.mock.calls).toEqual([
      [SHOP_ACCOUNT_COOKIE, 'p', { ...base, maxAge: 600000 }],
      [SHOP_ACCOUNT_COOKIE, 'a1', { ...base, maxAge: 2592000000 }],
      [SHOP_ACCOUNT_COOKIE, 'a2', base],
    ]);
    expect(res.clearCookie).toHaveBeenCalledWith(SHOP_ACCOUNT_COOKIE, base);
    for (const call of res.cookie.mock.calls) expect(call[2]).not.toHaveProperty('domain');
  });

  it('setNoStore: ไม่ทับค่าของ middleware กลางที่มี no-store อยู่แล้ว · ไม่มี = ตั้ง no-store (review m10)', () => {
    const withGlobal = {
      getHeader: jest.fn().mockReturnValue('no-store, no-cache, must-revalidate, private'),
      setHeader: jest.fn(),
    };
    setNoStore(withGlobal as unknown as Response);
    expect(withGlobal.setHeader).not.toHaveBeenCalled();

    const bare = { getHeader: jest.fn().mockReturnValue(undefined), setHeader: jest.fn() };
    setNoStore(bare as unknown as Response);
    expect(bare.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');

    const weak = {
      getHeader: jest.fn().mockReturnValue('public, max-age=60'),
      setHeader: jest.fn(),
    };
    setNoStore(weak as unknown as Response);
    expect(weak.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('readSessionCookie อ่านเฉพาะ __session ที่เป็นสตริงยาว 1–128', () => {
    const req = (cookies: unknown) => ({ cookies }) as unknown as Request;
    expect(readSessionCookie(req({ __session: 'tok' }))).toBe('tok');
    expect(readSessionCookie(req({ __session: '' }))).toBeNull();
    expect(readSessionCookie(req({ __session: 'x'.repeat(129) }))).toBeNull();
    expect(readSessionCookie(req({ other: 'tok' }))).toBeNull();
    expect(readSessionCookie(req(undefined))).toBeNull();
  });

  it('toSessionView', () => {
    expect(
      toSessionView({
        sessionId: 's',
        customerId: 'c',
        customerName: 'นาย ก',
        expiresAt: new Date('2026-12-30T00:00:00.000Z'),
        remember: true,
      }),
    ).toEqual({
      verified: true,
      customerName: 'นาย ก',
      expiresAt: '2026-12-30T00:00:00.000Z',
      remember: true,
    });
  });

  it('revokeShopAccountSessions: เฉพาะแถว ACTIVE ที่ยังใช้ได้ · คืนจำนวน', async () => {
    const now = new Date('2026-11-30T05:00:00.000Z');
    const client = {
      shopAccountSession: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    await expect(
      revokeShopAccountSessions(client as never, { customerId: 'c1' }, 'STAFF', 'u1', now),
    ).resolves.toBe(2);
    expect(client.shopAccountSession.updateMany).toHaveBeenCalledWith({
      where: {
        customerId: 'c1',
        status: 'ACTIVE',
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now, revokedById: 'u1', revokeReason: 'STAFF' },
    });
  });

  it('revokeShopAccountSessions: ระบุแถวด้วย id ได้', async () => {
    const now = new Date('2026-11-30T05:00:00.000Z');
    const client = {
      shopAccountSession: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    await expect(
      revokeShopAccountSessions(client as never, { id: 's1' }, 'LOGOUT', null, now),
    ).resolves.toBe(1);
    expect(client.shopAccountSession.updateMany).toHaveBeenCalledWith({
      where: {
        id: 's1',
        status: 'ACTIVE',
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now, revokedById: null, revokeReason: 'LOGOUT' },
    });
  });

  it.each([
    ['id ไม่มีค่า', { id: undefined }],
    ['customerId ไม่มีค่า', { customerId: undefined }],
    ['id ว่าง', { id: '' }],
    ['customerId ช่องว่างล้วน', { customerId: '  ' }],
    ['ไม่ระบุอะไรเลย', {}],
  ])('revokeShopAccountSessions: %s = ปฏิเสธ ไม่ยกเลิก session ทั้งระบบ', async (_label, where) => {
    const client = { shopAccountSession: { updateMany: jest.fn() } };
    await expect(
      revokeShopAccountSessions(client as never, where as never, 'STAFF', 'u1'),
    ).rejects.toThrow('ต้องระบุ id หรือ customerId');
    expect(client.shopAccountSession.updateMany).not.toHaveBeenCalled();
  });
});
