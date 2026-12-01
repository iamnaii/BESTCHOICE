import { describe, expect, it } from 'vitest';
import { httpError, networkError } from '@/test/http-error';
import {
  GENERIC_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  THROTTLED_MESSAGE,
  classifyOtpError,
  classifyPayError,
  isUnauthorized,
  serverCode,
  serverMessage,
} from './portal-errors';

describe('ข้อความ error ของหน้าสัญญา', () => {
  it('ข้อความของ server (string หรือ array จาก ValidationPipe)', () => {
    expect(serverMessage(httpError(400, { message: 'เบอร์โทรไม่ถูกต้อง' }))).toBe(
      'เบอร์โทรไม่ถูกต้อง',
    );
    expect(serverMessage(httpError(400, { message: ['กรุณาระบุเบอร์โทร'] }))).toBe(
      'กรุณาระบุเบอร์โทร',
    );
  });

  it('เน็ตหลุด · 429 ไม่มี code (throttle อังกฤษ) · ไม่มีข้อความ · ไม่ใช่ AxiosError', () => {
    expect(serverMessage(networkError())).toBe(NETWORK_ERROR_MESSAGE);
    expect(
      serverMessage(httpError(429, { message: 'ThrottlerException: Too Many Requests' })),
    ).toBe(THROTTLED_MESSAGE);
    expect(serverMessage(httpError(500, {}))).toBe(GENERIC_ERROR_MESSAGE);
    expect(serverMessage(new Error('boom'))).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('403 (กันบอท/CSRF) และข้อความที่ไม่มีอักษรไทย = ข้อความกลาง ไม่โชว์ "Forbidden" (review m2)', () => {
    expect(serverMessage(httpError(403, { message: 'Forbidden' }))).toBe(GENERIC_ERROR_MESSAGE);
    expect(serverMessage(httpError(403, { message: 'ไม่มีสิทธิ์' }))).toBe(GENERIC_ERROR_MESSAGE);
    expect(serverMessage(httpError(400, { message: 'Bad Request' }))).toBe(GENERIC_ERROR_MESSAGE);
    expect(classifyOtpError(httpError(403, { message: 'Forbidden' }))).toEqual({
      kind: 'message',
      message: GENERIC_ERROR_MESSAGE,
    });
  });

  it('401 · code', () => {
    expect(isUnauthorized(httpError(401, { message: 'ยืนยันตัวตนอีกครั้ง' }))).toBe(true);
    expect(isUnauthorized(httpError(403))).toBe(false);
    expect(serverCode(httpError(429, { code: 'SHOP_OTP_BUDGET_EXHAUSTED', message: 'x' }))).toBe(
      'SHOP_OTP_BUDGET_EXHAUSTED',
    );
    expect(serverCode(httpError(400, { message: 'x' }))).toBeNull();
  });
});

describe('classifyOtpError — อ่านข้อความเดิมของ VerificationService (LINE ไม่เปลี่ยนข้อความ)', () => {
  it('งบ SMS หมด (429 + code)', () => {
    const msg = 'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา';
    expect(
      classifyOtpError(httpError(429, { code: 'SHOP_OTP_BUDGET_EXHAUSTED', message: msg })),
    ).toEqual({
      kind: 'budget',
      message: msg,
    });
  });

  it('ช่วงพัก 60 วินาที', () => {
    expect(
      classifyOtpError(httpError(400, { message: 'รบกวนรอ 42 วินาทีก่อนขอ OTP ใหม่' })),
    ).toEqual({ kind: 'cooldown', message: 'รบกวนรอ 42 วินาทีก่อนขอ OTP ใหม่', waitSeconds: 42 });
  });

  it('ผิดครบ 3 ครั้ง (ข้อความบอกเป็นนาที)', () => {
    const msg = 'ใส่ OTP ผิดครบ 3 ครั้งแล้ว — ขอรหัสใหม่ได้ในอีก 4 นาที';
    expect(classifyOtpError(httpError(400, { message: msg }))).toEqual({
      kind: 'locked',
      message: msg,
      waitSeconds: 240,
    });
  });

  it('รหัสผิด เหลือ n ครั้ง', () => {
    expect(classifyOtpError(httpError(400, { message: 'OTP ไม่ถูกต้อง (เหลือ 2 ครั้ง)' }))).toEqual(
      {
        kind: 'wrong',
        message: 'OTP ไม่ถูกต้อง (เหลือ 2 ครั้ง)',
        remaining: 2,
      },
    );
  });

  it('รหัสหมดอายุ / ต้องขอใหม่ = ขอรหัสใหม่ได้ทันที', () => {
    for (const message of ['OTP หมดอายุ กรุณาขอใหม่', 'กรุณาขอ OTP ใหม่']) {
      expect(classifyOtpError(httpError(400, { message }))).toEqual({ kind: 'restart', message });
    }
  });

  it('อื่น ๆ = ข้อความตามจริง', () => {
    expect(classifyOtpError(httpError(404, { message: 'ไม่พบข้อมูลลูกค้า' }))).toEqual({
      kind: 'message',
      message: 'ไม่พบข้อมูลลูกค้า',
    });
  });
});

describe('classifyPayError — ทุก 400 แสดงข้อความ server ตามตัวอักษร', () => {
  it('เพดาน QR ต่อสัญญา', () => {
    const message = 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง';
    expect(classifyPayError(httpError(400, { message }))).toEqual({ kind: 'limit', message });
  });

  it('สัญญาที่ชำระไม่ได้ / ยอดเปลี่ยน = ข้อความ server', () => {
    const message = 'สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา';
    expect(classifyPayError(httpError(400, { message }))).toEqual({ kind: 'message', message });
  });
});
