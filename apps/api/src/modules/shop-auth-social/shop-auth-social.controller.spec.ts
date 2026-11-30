import { GoneException } from '@nestjs/common';
import {
  FACEBOOK_LOGIN_CLOSED_MESSAGE,
  ShopAuthSocialController,
} from './shop-auth-social.controller';
import type { ShopAuthSocialService } from './shop-auth-social.service';

describe('ShopAuthSocialController — facebook/callback ปิดแล้ว (CRM ก้อน 3 · PR ก ข้อ 3)', () => {
  it('ตอบ 410 พร้อมข้อความไทย และไม่เรียก Facebook หรือ service', () => {
    const service = { handleLineLogin: jest.fn() } as unknown as ShopAuthSocialService;
    const fetchSpy = jest.spyOn(global, 'fetch');
    const controller = new ShopAuthSocialController(service);

    let caught: unknown;
    try {
      controller.facebookCallback();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GoneException);
    expect((caught as GoneException).getStatus()).toBe(410);
    expect((caught as GoneException).message).toBe(FACEBOOK_LOGIN_CLOSED_MESSAGE);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(service.handleLineLogin).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
