/**
 * CRM ก้อน 3 — prefix ของหน้า "สัญญาของฉัน" และ API cookie ของมัน (ที่เดียว)
 * ใช้ตัดสิน: ไม่แนบ token LINE · 401 ไม่ออกจากระบบ LINE · ไม่โหลด/ไม่ยิงตัวติดตาม · ไม่นับสถิติหน้าร้าน
 */
export const PORTAL_PAGE_PREFIX = '/contract';
export const PORTAL_API_PREFIX = '/api/shop/account';

/** เหลือเฉพาะ path — ตัด origin / query / hash */
function pathOnly(value: string): string {
  let path = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      path = new URL(value).pathname;
    } catch {
      return '';
    }
  }
  const cut = path.search(/[?#]/);
  return cut >= 0 ? path.slice(0, cut) : path;
}

function underPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

export function isPortalPagePath(pathOrUrl: string): boolean {
  return underPrefix(pathOnly(pathOrUrl), PORTAL_PAGE_PREFIX);
}

export function isPortalApiUrl(url: string | undefined): boolean {
  if (!url) return false;
  return underPrefix(pathOnly(url), PORTAL_API_PREFIX);
}
