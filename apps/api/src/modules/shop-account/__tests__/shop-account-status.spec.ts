import { sessionPhoneHash } from '../shop-account-session.util';
import { withShopAccountStatus } from '../shop-account-status';

describe('withShopAccountStatus', () => {
  beforeAll(() => {
    process.env.PII_HASH_SALT ||= 'shop-account-status-spec-salt-32chars';
  });

  it('นับเฉพาะ session ของเบอร์ปัจจุบัน · lastSeenAt = มากสุด (ว่าง = verifiedAt) · ตัด relation ดิบทิ้ง', () => {
    const phone = '0812345678';
    const current = sessionPhoneHash(phone);
    const out = withShopAccountStatus({
      id: 'c-1',
      phone,
      shopAccountSessions: [
        { phoneHash: current, lastSeenAt: new Date('2026-11-30T01:00:00.000Z'), verifiedAt: null },
        { phoneHash: current, lastSeenAt: null, verifiedAt: new Date('2026-11-30T02:00:00.000Z') },
        {
          phoneHash: sessionPhoneHash('0899999999'),
          lastSeenAt: new Date('2026-11-30T09:00:00.000Z'),
          verifiedAt: null,
        },
      ],
    });
    expect(out).toEqual({
      id: 'c-1',
      phone,
      shopAccount: { activeSessions: 2, lastSeenAt: '2026-11-30T02:00:00.000Z' },
    });
  });

  it('ไม่มีเบอร์ / ไม่มี relation = 0 เครื่อง', () => {
    expect(
      withShopAccountStatus({
        phone: null,
        shopAccountSessions: [{ phoneHash: null, lastSeenAt: null, verifiedAt: null }],
      }).shopAccount,
    ).toEqual({ activeSessions: 0, lastSeenAt: null });
    expect(withShopAccountStatus({ phone: '0812345678' }).shopAccount).toEqual({
      activeSessions: 0,
      lastSeenAt: null,
    });
  });
});
