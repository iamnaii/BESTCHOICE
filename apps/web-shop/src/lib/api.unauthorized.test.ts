import { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setAccessToken, setUnauthorizedHandler } from './api';

const reject401: AxiosAdapter = async (config) => {
  throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
    status: 401,
    statusText: 'Unauthorized',
    data: {},
    headers: {},
    config,
  });
};

describe('401 ของ API หน้าร้าน', () => {
  const originalAdapter = api.defaults.adapter;
  const handler = vi.fn();

  beforeEach(() => {
    api.defaults.adapter = reject401;
    setUnauthorizedHandler(handler);
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    setUnauthorizedHandler(null);
    setAccessToken(null);
    handler.mockReset();
  });

  it('คำขอที่แนบ token = เรียกตัวจัดการครั้งเดียว', async () => {
    setAccessToken('old-token');

    await api.get('/api/shop/orders').catch(() => undefined);

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('คำขอที่ไม่มี token = ไม่เรียกตัวจัดการ', async () => {
    setAccessToken(null);

    await api.get('/api/shop/catalog').catch(() => undefined);

    expect(handler).not.toHaveBeenCalled();
  });

  it('401 ของคำขอที่แนบ token รุ่นเก่า (ล็อกอินใหม่ไปแล้วระหว่างรอ) = ไม่ออกจากระบบ และไม่ล้าง token ปัจจุบัน', async () => {
    setAccessToken('old-token');
    const seen: unknown[] = [];
    api.defaults.adapter = async (config) => {
      seen.push(config.headers.Authorization);
      if (seen.length === 1) {
        setAccessToken('new-token'); // ล็อกอินใหม่ระหว่างที่คำขอแรกค้างอยู่
        return reject401(config);
      }
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    };

    await api.get('/api/shop/orders').catch(() => undefined);
    await api.get('/api/shop/orders');

    expect(handler).not.toHaveBeenCalled();
    expect(seen).toEqual(['Bearer old-token', 'Bearer new-token']);
  });

  it('เส้นทางหน้าสัญญา (/api/shop/account/*) ไม่แนบ token ล็อกอิน LINE', async () => {
    setAccessToken('line-token');
    const seen: unknown[] = [];
    api.defaults.adapter = async (config) => {
      seen.push(config.headers.Authorization);
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    };

    await api.get('/api/shop/account/contracts');
    await api.get('/api/shop/orders');

    expect(seen).toEqual([undefined, 'Bearer line-token']);
  });

  it('401 ของหน้าสัญญา = ไม่ออกจากระบบ LINE และไม่ล้าง token แม้คำขอนั้นแนบ token ปัจจุบันไป', async () => {
    setAccessToken('line-token');

    // review n2 — บังคับแนบ token เอง: ด่าน "ไม่แนบ token" ของ request interceptor ไม่ช่วยในเคสนี้
    // เหลือแต่ด่าน isPortalApiUrl ฝั่ง 401 ⇒ เทสนี้ล้มถ้าด่านนั้นหายไป (ไม่พึ่งกติกา "token ที่ส่ง = token ปัจจุบัน")
    await api
      .get('/api/shop/account/session', { headers: { Authorization: 'Bearer line-token' } })
      .catch(() => undefined);

    expect(handler).not.toHaveBeenCalled();
    const seen: unknown[] = [];
    api.defaults.adapter = async (config) => {
      seen.push(config.headers.Authorization);
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    };
    await api.get('/api/shop/orders');
    expect(seen).toEqual(['Bearer line-token']);
  });
});
