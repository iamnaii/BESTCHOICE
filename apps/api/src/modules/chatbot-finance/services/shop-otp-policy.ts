import type { Prisma } from '@prisma/client';

/**
 * CRM ก้อน 3 — กติการหัส SMS ของหน้าร้าน (ใช้ `VerificationService` ตัวเดียวกับ LINE แต่เพดานแยก)
 * แถวทั้งหมดอยู่ในตาราง `chatbot_otp_requests` เดิม (คีย์ `line_user_id` — LINE user id จริงเป็น `U` + hex 32 ตัว ชนกันไม่ได้):
 *   แถวรหัส `shop:<id ของแถว PENDING ใน shop_account_sessions>` · โควตาลูกค้า `otp-quota:shop-customer:<customerId>` ·
 *   งบ SMS รวมของหน้าร้าน `otp-quota:shop-sms-budget` (`attempts` = จำนวน SMS ที่ส่งวันนี้ · หมดอายุเที่ยงคืนไทยถัดไป)
 */
export const SHOP_OTP_SUBJECT_PREFIX = 'shop:';
export function shopOtpSubjectKey(pendingSessionId: string): string {
  return `${SHOP_OTP_SUBJECT_PREFIX}${pendingSessionId}`;
}

/** ตัวคุมการเดารหัส: เดาได้ไม่เกิน 3 × 3 = 9 ครั้ง/ลูกค้า/วันจากหน้าร้าน · แยกจากเพดาน 8 ของ LINE (ผู้อื่นเผาโควตา LINE ไม่ได้) */
export const SHOP_OTP_DAILY_REQUESTS_PER_CUSTOMER = 3;
export const SHOP_OTP_QUOTA_KEY_PREFIX = 'otp-quota:shop-customer:';
export const SHOP_OTP_SMS_BUDGET_KEY = 'otp-quota:shop-sms-budget';
export const SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY = 'shop_otp_daily_sms_budget';
export const SHOP_OTP_DEFAULT_DAILY_SMS_BUDGET = 100;
export const SHOP_OTP_BUDGET_EXHAUSTED_CODE = 'SHOP_OTP_BUDGET_EXHAUSTED';
export const SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE =
  'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา';

/** ไม่มีแถว / ไม่ใช่จำนวนเต็ม 0–99999 = 100 · `0` = ปิดการส่งรหัสหน้าร้านโดยตั้งใจ */
export function parseShopOtpDailySmsBudget(raw: string | null | undefined): number {
  const value = raw?.trim() ?? '';
  return /^\d{1,5}$/.test(value) ? Number(value) : SHOP_OTP_DEFAULT_DAILY_SMS_BUDGET;
}

export async function readShopOtpDailySmsBudget(
  client: Pick<Prisma.TransactionClient, 'systemConfig'>,
): Promise<number> {
  try {
    const row = await client.systemConfig.findFirst({
      where: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY, deletedAt: null },
      select: { value: true },
    });
    return parseShopOtpDailySmsBudget(row?.value);
  } catch {
    return SHOP_OTP_DEFAULT_DAILY_SMS_BUDGET;
  }
}

/** ครั้งที่ทำให้ใช้งบถึง 80% (ปัดขึ้น) — แจ้งเจ้าของเมื่อ SMS ครั้งนั้นออก · งบ 0 = ไม่มีจุดเตือน */
export function shopOtpBudgetAlertAt(budget: number): number | null {
  return budget >= 1 ? Math.ceil(budget * 0.8) : null;
}

/** ภาษาไทย 1 SMS = 70 ตัว — เกินเป็น 2 เครดิต · ข้อความเดียวกับ LINE */
export const OTP_SMS_MAX_CHARS = 70;
export function otpSmsText(otp: string): string {
  return `BESTCHOICE: รหัส OTP ของคุณคือ ${otp} (ใช้ได้ใน 5 นาที)`;
}
