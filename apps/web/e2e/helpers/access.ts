import { Page } from '@playwright/test';

/**
 * ข้อความที่ถือว่า "ถูกปฏิเสธสิทธิ์"
 *
 * `403` ต้องมีขอบคำ (`\b403\b`) เท่านั้น — เดิมเขียนลอย ๆ แล้วไปจับ "รหัสบัญชี"
 * `53-1403` ที่ตาราง PEAK mapping เรนเดอร์ในหน้า /settings/accounting ทำให้
 * เทส "ต้องถูกปฏิเสธ" ของ ACCOUNTANT/FINANCE_MANAGER เขียวมาตลอดทั้งที่หน้านั้น
 * เปิดให้เข้าได้จริงตั้งแต่ #1286 (พังตอน #1542 ย้ายตารางออกไปหน้า ผังบัญชี)
 */
export const ACCESS_DENIED_TEXT = /ไม่มีสิทธิ์|access denied|unauthorized|\b403\b|ไม่อนุญาต/i;

/**
 * Check if user was denied access (redirect or access denied message).
 *
 * NOTE: the check is `page.url().includes(targetUrl)`, so any route that is a
 * `<Navigate>` redirect must be listed by its FINAL destination, not the old
 * path — otherwise the redirect itself reads as "denied". Current redirects:
 *   /receipts  → /payments?tab=receipts   (App.tsx)
 *   /overdue   → /collections             (App.tsx)
 *
 * ข้อความที่อยู่ใน `<table>` ไม่นับ — ข้อความปฏิเสธสิทธิ์จริง (หัวข้อ "ไม่มีสิทธิ์เข้าถึง"
 * ของ ProtectedRoute · toast ของ MainLayout) ไม่เคยอยู่ในตาราง ส่วนในตารางคือข้อมูลจาก DB
 * และ getByText อ่านข้อความทั้ง `<tbody>` ต่อกันโดยไม่มีตัวคั่น: หน้า /audit-logs มีแถวที่
 * คอลัมน์ ms = "4" ต่อด้วยแถวถัดไปที่ขึ้นต้น "03/12/2569" → "-403/12/2569" ตรง `\b403\b`
 * เทส OWNER Audit Logs จึงล้มเฉพาะวันที่ 3 ของเดือนเมื่อข้อมูลบังเอิญเรียงแบบนั้น (#1891)
 */
export async function isAccessDenied(page: Page, targetUrl: string): Promise<boolean> {
  await page.waitForTimeout(2000);
  const redirectedAway = !page.url().includes(targetUrl);
  let matched: string | null = null;
  for (const candidate of await page.getByText(ACCESS_DENIED_TEXT).all()) {
    if (!(await candidate.isVisible().catch(() => false))) continue;
    // บอกว่าเจออะไร — เทส OWNER Audit Logs ล้มบน CI โดยไม่มีหลักฐานว่าเจอข้อความไหน
    const hit = await candidate
      .evaluate((el) => {
        if (el.closest('table')) return null;
        const path: string[] = [];
        for (let n: Element | null = el; n && path.length < 6; n = n.parentElement) {
          path.push(n.tagName.toLowerCase() + (n.id ? `#${n.id}` : ''));
        }
        return `${path.join(' < ')} :: ${el.outerHTML.slice(0, 600)}`;
      })
      .catch(() => null);
    if (hit) {
      matched = hit;
      break;
    }
  }
  const deniedMsg = matched !== null;
  if (redirectedAway || deniedMsg) {
    console.log(`[isAccessDenied] ${targetUrl} url=${page.url()} matched=${matched}`);
  }
  return redirectedAway || deniedMsg;
}
