import { act, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosAdapter } from 'axios';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useContext } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '@/lib/api';
import { AuthContext, AuthProvider } from './AuthContext';

const reject401: AxiosAdapter = async (config) => {
  throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
    status: 401,
    statusText: 'Unauthorized',
    data: {},
    headers: {},
    config,
  });
};

function Probe() {
  const { customer } = useContext(AuthContext);
  return <p>{customer ? `in:${customer.name}` : 'out'}</p>;
}

describe('token หน้าร้านใช้ไม่ได้แล้ว = ออกจากระบบ', () => {
  const originalAdapter = api.defaults.adapter;

  beforeEach(() => {
    sessionStorage.clear();
    api.defaults.adapter = reject401;
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    sessionStorage.clear();
  });

  it('401 ของคำขอที่แนบ token = ล้าง sessionStorage และสถานะล็อกอิน', async () => {
    sessionStorage.setItem('shop_auth_token', 'old-token');
    sessionStorage.setItem(
      'shop_auth_customer',
      JSON.stringify({ id: 'c1', name: 'บีม', phone: null, lineId: null, loyaltyBalance: 0 }),
    );
    const client = new QueryClient();
    client.setQueryData(['my-orders'], [{ id: 'o1' }]);
    client.setQueryData(['order', 'ORD-1'], { id: 'o1' });
    client.setQueryData(['addresses'], [{ id: 'a1' }]);
    client.setQueryData(['shop', 'catalog', 'x'], ['public']);
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await screen.findByText('in:บีม');

    await act(async () => {
      await api.get('/api/shop/orders').catch(() => undefined);
    });
    expect(client.getQueryData(['my-orders'])).toBeUndefined();
    expect(client.getQueryData(['order', 'ORD-1'])).toBeUndefined();
    expect(client.getQueryData(['addresses'])).toBeUndefined();
    expect(client.getQueryData(['shop', 'catalog', 'x'])).toEqual(['public']);

    await waitFor(() => expect(screen.getByText('out')).toBeInTheDocument());
    expect(sessionStorage.getItem('shop_auth_token')).toBeNull();
    expect(sessionStorage.getItem('shop_auth_customer')).toBeNull();
  });
});
