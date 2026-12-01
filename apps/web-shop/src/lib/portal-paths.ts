/**
 * CRM ก้อน 3 — prefix ของหน้า "สัญญาของฉัน" และ API cookie ของมัน (ที่เดียว)
 * ใช้ตัดสิน: ไม่แนบ token LINE · 401 ไม่ออกจากระบบ LINE · ไม่โหลด/ไม่ยิงตัวติดตาม · ไม่นับสถิติหน้าร้าน
 */
export const PORTAL_PAGE_PREFIX = '/contract';
export const PORTAL_API_PREFIX = '/api/shop/account';

/**
 * เหลือเฉพาะ path แบบ normalise — ผ่าน URL parser (ตัด origin / query / hash · คลี่ `..` · รองรับ `//host/…`)
 * ถอดรหัส % แล้วทำเป็นตัวพิมพ์เล็ก เพราะ react-router และ Express จับคู่ path แบบไม่สนตัวพิมพ์ (`/Contract` = หน้าสัญญา)
 */
function pathOnly(value: string): string {
  try {
    const pathname = new URL(value, 'https://placeholder.invalid').pathname;
    // react-router ถอดรหัส % ก่อนจับคู่ route (`/%63ontract` = `/contract`) — escape เสียคงเดิม
    let decoded = pathname;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      // keep undecoded
    }
    return decoded.toLowerCase();
  } catch {
    return '';
  }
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
