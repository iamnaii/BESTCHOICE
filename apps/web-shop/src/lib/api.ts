/// <reference types="vite/client" />
import axios from 'axios';
import { isPortalApiUrl } from './portal-paths';

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

let unauthorizedHandler: (() => void) | null = null;

/**
 * `AuthContext` ลงทะเบียนตัวนี้ = ออกจากระบบ — token หน้าร้านที่ส่งไปใช้ไม่ได้แล้ว (หมดอายุ · ลูกค้ายกเลิกผูก LINE ·
 * token รุ่นก่อน CRM ก้อน 3 PR ก ที่ไม่มี claim `lnk`) · ถ้าไม่ล้าง sessionStorage หน้าจอจะค้างว่าล็อกอินอยู่ทั้งที่ใช้อะไรไม่ได้
 */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

// Same-origin in both dev and prod.
// Dev: Vite proxy rewrites /api → http://localhost:3000 (see vite.config).
// Prod: Firebase Hosting on www.bestchoicephone.com rewrites /api/** to the
// bestchoice-api Cloud Run service (see root firebase.json `shop` target).
//
// X-Requested-With is REQUIRED: the API's global CsrfGuard rejects every
// mutating request (POST/PUT/DELETE) without it — omitting it made every
// form submit on the storefront 403 (จอง/สมัครผ่อน/trade-in/checkout).
// Mirrors apps/web/src/lib/api.ts.
export const api = axios.create({
  baseURL: '',
  withCredentials: true,
  headers: { 'X-Requested-With': 'XMLHttpRequest' },
});

api.interceptors.request.use((config) => {
  // CRM ก้อน 3 — หน้า "สัญญาของฉัน" ใช้ cookie `__session` อย่างเดียว · ห้ามส่ง token ล็อกอิน LINE ไปเส้นนั้น
  if (accessToken && !isPortalApiUrl(config.url)) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

// Response interceptor: unwrap API envelope { success, data, timestamp }
// (matches apps/web/src/lib/api.ts so component code sees the payload
// directly — otherwise `response.data` is the envelope and components
// hit "data.map is not a function" on arrays).
api.interceptors.response.use((response) => {
  if (
    response.data &&
    typeof response.data === 'object' &&
    'success' in response.data &&
    'data' in response.data
  ) {
    response.data = response.data.data;
  }
  return response;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !isPortalApiUrl(err.config?.url)) {
      // ออกจากระบบเฉพาะคำขอที่แนบ token หน้าร้านไป — 401 ของคำขอที่ไม่มี token ไม่ได้บอกอะไรเรื่องการล็อกอิน ·
      // 401 ของ `/api/shop/account/*` (cookie หน้าสัญญา) = ให้ยืนยันเบอร์ใหม่ ห้ามทำให้ล็อกอิน LINE หลุด (portal-api.ts จัดการเอง)
      // และต้องเป็น token ปัจจุบัน — 401 ของคำขอที่ส่งด้วย token รุ่นเก่า (ล็อกอินใหม่ไปแล้วระหว่างรอ) ต้องไม่ล้างล็อกอินใหม่
      const sentToken =
        accessToken !== null && err.config?.headers?.Authorization === `Bearer ${accessToken}`;
      if (sentToken) {
        setAccessToken(null);
        unauthorizedHandler?.();
      }
    }
    return Promise.reject(err);
  }
);
