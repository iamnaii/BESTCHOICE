import { NotificationTransportService } from './notification-transport.service';
import type { FlexMessagePayload } from '../../line-oa/flex-messages/base-template';

it('reuses the stored retry key and accepts only a LINE duplicate that identifies the accepted request', async () => {
  const transport = new NotificationTransportService({} as never, {} as never, { getValue: async () => 'synthetic' } as never);
  const fetch = jest.spyOn(globalThis, 'fetch');
  try {
    fetch.mockResolvedValueOnce(new Response(null, { status: 409, headers: { 'x-line-accepted-request-id': 'prior-request' } }));
    const retryKey = '40440cc6-249d-4e4d-9c3a-2a60c2104649';
    const push = () => transport.sendLineFlexMessage('test', {} as FlexMessagePayload, 'line-staff', retryKey);
    await expect(push()).resolves.toBeUndefined();
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({ 'X-Line-Retry-Key': retryKey });
    fetch.mockResolvedValueOnce(new Response(null, { status: 409 }));
    await expect(push()).rejects.toThrow('409');
  } finally {
    fetch.mockRestore();
  }
});
