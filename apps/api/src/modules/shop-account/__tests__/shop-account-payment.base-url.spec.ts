import { InternalServerErrorException } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  SHOP_PAYMENT_UNAVAILABLE_MESSAGE,
  ShopAccountPaymentService,
  shopContractReturnBase,
} from '../shop-account-payment.service';

jest.mock('@sentry/nestjs', () => ({ captureMessage: jest.fn(), captureException: jest.fn() }));

const saved = { base: process.env.SHOP_BASE_URL, env: process.env.NODE_ENV };
afterEach(() => {
  const restore = (k: string, v: string | undefined) =>
    v === undefined ? delete process.env[k] : (process.env[k] = v);
  restore('SHOP_BASE_URL', saved.base);
  restore('NODE_ENV', saved.env);
  jest.clearAllMocks();
});

describe('shopContractReturnBase', () => {
  it('production + ไม่มี SHOP_BASE_URL → Sentry error + 500', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SHOP_BASE_URL;
    expect(() => shopContractReturnBase()).toThrow(InternalServerErrorException);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        level: 'error',
        tags: expect.objectContaining({ subsystem: 'shop-account' }),
      }),
    );
  });
  it('production + ค่าว่างช่องว่าง → ปฏิเสธเหมือนกัน', () => {
    process.env.NODE_ENV = 'production';
    process.env.SHOP_BASE_URL = '  ';
    expect(() => shopContractReturnBase()).toThrow(InternalServerErrorException);
  });
  it('production + ตั้งค่า → ใช้ค่านั้น', () => {
    process.env.NODE_ENV = 'production';
    process.env.SHOP_BASE_URL = 'https://shop.test/';
    expect(shopContractReturnBase()).toBe('https://shop.test/contract');
  });
  it('dev + ไม่มีค่า → localhost', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.SHOP_BASE_URL;
    expect(shopContractReturnBase()).toBe('http://localhost:5174/contract');
  });
});

describe('createPayment บน production ไม่มี SHOP_BASE_URL', () => {
  it('ไม่เรียก gateway · ไม่เขียนแถวใด', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SHOP_BASE_URL;
    const prisma = { payment: { findFirst: jest.fn() }, paymentLink: { create: jest.fn() } };
    const portal = {
      findContractForCustomer: jest
        .fn()
        .mockResolvedValue({ id: 'k1', status: 'ACTIVE', contractNumber: 'C-1' }),
      assertPaymentLinkQuota: jest.fn().mockResolvedValue(undefined),
    };
    const pay = { createPaymentIntent: jest.fn() };
    const svc = new ShopAccountPaymentService(prisma as never, portal as never, pay as never);
    await expect(
      svc.createPayment(
        { customerId: 'c1' } as never,
        {
          contractId: 'k1',
          purpose: 'PAYOFF',
          expectedAmount: 100,
        } as never,
      ),
    ).rejects.toThrow(SHOP_PAYMENT_UNAVAILABLE_MESSAGE);
    expect(pay.createPaymentIntent).not.toHaveBeenCalled();
    expect(prisma.paymentLink.create).not.toHaveBeenCalled();
  });
});
