import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));

import { portalApi, portalUrl, setPortalSessionExpiredHandler } from './portal-api';

describe('portalApi — ทางเดียวของ /api/shop/account/*', () => {
  const expired = vi.fn();

  afterEach(() => {
    get.mockReset();
    post.mockReset();
    expired.mockReset();
    setPortalSessionExpiredHandler(null);
  });

  it('ต่อ prefix ให้เอง', () => {
    expect(portalUrl('contracts')).toBe('/api/shop/account/contracts');
    expect(portalUrl('/pay/x/status')).toBe('/api/shop/account/pay/x/status');
  });

  it('GET/POST คืน data ที่แกะ envelope แล้ว', async () => {
    get.mockResolvedValue({ data: { ok: 1 } });
    post.mockResolvedValue({ data: { ok: 2 } });
    await expect(portalApi.get('contracts')).resolves.toEqual({ ok: 1 });
    await expect(portalApi.post('pay', { a: 1 })).resolves.toEqual({ ok: 2 });
    expect(get).toHaveBeenCalledWith('/api/shop/account/contracts');
    expect(post).toHaveBeenCalledWith('/api/shop/account/pay', { a: 1 });
  });

  it('401 = เรียกตัวจัดการ session หมด แล้วโยน error ต่อ · quiet401 = ไม่เรียก', async () => {
    setPortalSessionExpiredHandler(expired);
    get.mockRejectedValue(httpError(401, { message: 'ยืนยันตัวตนอีกครั้ง' }));
    await expect(portalApi.get('contracts')).rejects.toBeTruthy();
    expect(expired).toHaveBeenCalledTimes(1);
    await expect(portalApi.get('session', { quiet401: true })).rejects.toBeTruthy();
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('error อื่นไม่เรียกตัวจัดการ', async () => {
    setPortalSessionExpiredHandler(expired);
    post.mockRejectedValue(httpError(400, { message: 'x' }));
    await expect(portalApi.post('pay', {})).rejects.toBeTruthy();
    expect(expired).not.toHaveBeenCalled();
  });
});
