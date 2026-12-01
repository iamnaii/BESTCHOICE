import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';

/** AxiosError ที่มี response — รูปเดียวกับที่ API ตอบ (`{ statusCode, message, code? }`) */
export function httpError(status: number, data: unknown = {}): AxiosError {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
    status,
    statusText: String(status),
    data,
    headers: {},
    config,
  });
}

/** เน็ตหลุด — AxiosError ที่ไม่มี response */
export function networkError(): AxiosError {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
  return new AxiosError('Network Error', 'ERR_NETWORK', config, null, undefined);
}
