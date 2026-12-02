import { describe, expect, it } from 'vitest';
import { isPortalApiUrl, isPortalPagePath } from './portal-paths';

describe('prefix ของหน้า "สัญญาของฉัน" (CRM ก้อน 3)', () => {
  it.each([
    ['/contract', true],
    ['/contract/verify', true],
    ['/contract/pay?ref=abc', true],
    ['/contract#top', true],
    ['https://www.bestchoicephone.com/contract/history', true],
    ['/Contract', true],
    ['/CONTRACT/verify', true],
    ['//host/contract/verify', true],
    ['/x/../contract', true],
    ['/%63ontract/verify', true],
    ['/%43ONTRACT', true],
    ['', false],
    ['//[', false],
    ['/%E0%A4%A', false],
    ['/contracts', false],
    ['/contract-terms', false],
    ['/products', false],
    ['/', false],
  ])('หน้า %s → %s', (path, expected) => {
    expect(isPortalPagePath(path)).toBe(expected);
  });

  it.each([
    ['/api/shop/account/contracts', true],
    ['/api/shop/account/pay/0f0e/status', true],
    ['/api/shop/account', true],
    ['/api/shop/account?x=1', true],
    ['//host/api/shop/account/x', true],
    ['/API/shop/account/session', true],
    ['/api/shop/%61ccount/session', true],
    ['/api/shop/accounts', false],
    ['/api/shop/orders', false],
    ['/api/shop/auth/me', false],
    [undefined, false],
  ])('API %s → %s', (url, expected) => {
    expect(isPortalApiUrl(url)).toBe(expected);
  });
});
