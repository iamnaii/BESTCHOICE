import {
  OTP_SMS_MAX_CHARS,
  SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE,
  otpSmsText,
  parseShopOtpDailySmsBudget,
  readShopOtpDailySmsBudget,
  shopOtpBudgetAlertAt,
  shopOtpSubjectKey,
} from './shop-otp-policy';

describe('shop-otp-policy', () => {
  it('ข้อความ SMS = ข้อความเดิมของ LINE ทุกตัวอักษร และไม่เกิน 70 ตัว (1 เครดิต)', () => {
    expect(otpSmsText('123456')).toBe('BESTCHOICE: รหัส OTP ของคุณคือ 123456 (ใช้ได้ใน 5 นาที)');
    expect(otpSmsText('999999').length).toBeLessThanOrEqual(OTP_SMS_MAX_CHARS);
    expect(OTP_SMS_MAX_CHARS).toBe(70);
  });

  it.each([
    [undefined, 100],
    [null, 100],
    ['', 100],
    ['abc', 100],
    ['12.5', 100],
    ['-1', 100],
    ['100000', 100],
    ['0', 0],
    ['50', 50],
    [' 80 ', 80],
  ])('งบ %p → %p', (raw, expected) => {
    expect(parseShopOtpDailySmsBudget(raw as string | null | undefined)).toBe(expected);
  });

  it('อ่านงบจาก SystemConfig · อ่านไม่ได้ = 100', async () => {
    const ok = { systemConfig: { findFirst: jest.fn().mockResolvedValue({ value: '7' }) } };
    await expect(readShopOtpDailySmsBudget(ok as never)).resolves.toBe(7);
    expect(ok.systemConfig.findFirst.mock.calls[0][0].where).toEqual({
      key: 'shop_otp_daily_sms_budget',
      deletedAt: null,
    });
    const none = { systemConfig: { findFirst: jest.fn().mockResolvedValue(null) } };
    await expect(readShopOtpDailySmsBudget(none as never)).resolves.toBe(100);
    const broken = { systemConfig: { findFirst: jest.fn().mockRejectedValue(new Error('db')) } };
    await expect(readShopOtpDailySmsBudget(broken as never)).resolves.toBe(100);
  });

  it('จุดเตือน 80%', () => {
    expect(shopOtpBudgetAlertAt(100)).toBe(80);
    expect(shopOtpBudgetAlertAt(5)).toBe(4);
    expect(shopOtpBudgetAlertAt(1)).toBe(1);
    expect(shopOtpBudgetAlertAt(0)).toBeNull();
  });

  it('คีย์แถว OTP ของหน้าร้านไม่ชนกับ LINE (U + hex) และข้อความงบหมดตามสเปก', () => {
    expect(shopOtpSubjectKey('abc')).toBe('shop:abc');
    expect(SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE).toBe(
      'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา',
    );
  });
});
