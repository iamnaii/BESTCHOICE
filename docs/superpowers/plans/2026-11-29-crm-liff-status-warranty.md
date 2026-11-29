# การ์ด "สถานะของคุณ" + "ประกันเครื่อง" ในหน้าสัญญาใน LINE (CRM ก้อน 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เติมการ์ด "สถานะของคุณ" (แถบ 4 จุด) และ "ประกันเครื่อง" (แถบเวลาประกัน + หน้าต่างเงื่อนไข) ในหน้า `/liff/contract` เดิม ให้ลูกค้าซื้อสด/ไฟแนนซ์นอกเห็นประกันกับปุ่มดูใบเสร็จแทน "ไม่มีสัญญา" และแก้ข้อความเงื่อนไขประกันร้าน (ใบเสร็จขายสดเปลี่ยนตาม) ตามแบบที่เจ้าของอนุมัติ 29 พ.ย. 2026 (artifact `5auzbsjwjSmr4EgSb2Ted3` — 5 กระดาน)

**Architecture:**
- **API อ่านอย่างเดียว ไม่มีตารางใหม่ ไม่มี migration:** `GET /line-oa/liff/contracts` เดิมคืนข้อมูลเพิ่ม — ต่อสัญญา: `journey` (วันที่ของแต่ละจุด) + `warranty` · ระดับลูกค้า: `purchases` (ใบขายสด/ไฟแนนซ์นอก) + `warrantyTerms` (ข้อความเงื่อนไขแตกเป็นบรรทัด)
- **ตัวคำนวณประกันตัวเดียว** `line-oa/services/device-warranty-view.ts` ใช้ทั้งหน้าสัญญาและหน้า "ประกันของฉัน" เดิม (`LiffWarrantyService`) · รายการสถานะสัญญาที่มีประกันประกาศที่เดียว (`SHOP_WARRANTY_CONTRACT_STATUSES` เดิมของ CRM ก้อน 1B-1) ⇒ แก้บั๊กหน้า "ประกันของฉัน" ที่แสดงเครื่องของสัญญาที่ถูกยึด/ยกเลิก
- **ใบเสร็จขายสดจาก LINE:** ตั๋วดาวน์โหลดครั้งเดียวแบบเดิม (`LiffDownloadTicketService`) ชนิดใหม่ `sale-receipt` + เส้น `GET line-oa/liff/sales/:saleId/receipt` เรนเดอร์ด้วย `SaleReceiptPdfService` ตัวเดิม — ไม่มี token ใน URL
- **เว็บ:** คอมโพเนนต์ใหม่ 4 ตัว + ฟังก์ชันคำนวณ 2 ไฟล์ แล้วเสียบเข้า `LiffContract.tsx` สามจุด · สีใช้ token เท่านั้น

**Tech Stack:** NestJS + Prisma (`apps/api`) · React 18 + React Query + Vitest (`apps/web`) · `packages/shared` (Vitest) · Jest (API)

**สเปก:** `docs/superpowers/specs/2026-11-28-customer-crm-design.md` ก้อน 2 + ตารางคำตัดสินเจ้าของ 29 พ.ย. · แบบหน้าจอ https://claude.ai/artifact/5auzbsjwjSmr4EgSb2Ted3

## Global Constraints

- **ห้าม commit / push / deploy / PR** จนกว่าเจ้าของสั่งตรง ๆ (คำสั่งเจ้าของ 2026-09-05) — ขั้น "Commit" ของ writing-plans ถูกตัดออกจากทุกงานในแผนนี้
- ทำงานบน working tree ร่วม (branch `main`) — **ห้ามแตะไฟล์ที่ session อื่นแก้ค้าง**: `apps/web/src/pages/ProductCreatePage/**`, `docs/reports/2026-11-27-web-shop-seo-audit-handoff.md`, แผน/สเปก price-master และ gfin · ห้ามใช้คำสั่ง git ที่เปลี่ยน working tree/index (add, stash, checkout, reset, restore)
- **ห้ามแตะการเชื่อม/ล็อคเครื่อง MDM**
- **ตัวตนลูกค้า = แถว OTP ที่ยังผูกเท่านั้น** (`findOtpVerifiedCustomerId` ผ่าน `LiffApiService.linkedCustomerWhere` / `findCustomerByLineId` / `findShopLiffCustomerId` ของหน้า "ประกันของฉัน") — ห้ามอ่าน `customers.line_id_finance` (เทส `line-id-finance-readers.spec.ts` บังคับ)
- **คำตอบฝั่งลูกค้าห้ามมี** คะแนน/วงเงิน/รายได้/ยอดอนุมัติ/เหตุผล/หมายเหตุพนักงาน/รหัส LINE — จาก `CreditApproval` เลือกได้แค่ `createdAt` และ `creditCheck.createdAt`
- **คำตัดสินเจ้าของ 29 พ.ย. (ห้ามเสนอกลับ):**
  - วันที่ "เปลี่ยนเครื่องได้ถึง" ที่ลูกค้าเห็น = **วัน 0–6 ตามปฏิทินไทย** (วันรับเครื่อง + 6 วัน) · เฉพาะ**มือสอง** (`PHONE_USED`) · **ฝั่งพนักงานไม่เปลี่ยน** (`defect-exchange.service.ts` / `detect-warranty-status.ts` / `cash-exchange-window.ts` ห้ามแก้)
  - ข้อความเงื่อนไขประกันร้าน = **ชุด 6 ข้อของ main (24 พ.ย.)** ทั้งใน LINE และบนใบเสร็จขายสด (เจ้าของเลือกตอนรวมโค้ด 29 พ.ย. — แทนร่าง 4 บรรทัดด้านล่าง ซึ่งไม่ได้ใช้)
  - ลูกค้าที่มีทั้งสัญญาผ่อนและเครื่องซื้อสด ⇒ แสดงเครื่องซื้อสดท้ายหน้าสัญญา
  - ตำแหน่ง: "สถานะของคุณ" ใต้หัวข้อ "เกี่ยวกับสัญญา" · "ประกันเครื่อง" ก่อน "ตารางชำระเงิน" · ปุ่มชำระอยู่บนสุดตามเดิม
- UI ภาษาไทย · ใช้ token สีเท่านั้นในไฟล์ใหม่ (ห้าม hex / `text-gray-*` / `bg-white` / `text-white` บนพื้น `bg-primary` — ใช้ `text-primary-foreground`) · `leading-snug` กับข้อความไทย · สถานะห้ามบอกด้วยสีอย่างเดียว (มีไอคอนหรือข้อความ) · เลขสัญญา/IMEI ใส่ `translate="no"`
- ข้อความ error ภาษาไทย ชี้เฉพาะหน้าจอที่มีจริง
- **API ต้อง deploy ก่อนหรือพร้อมเว็บ** — เว็บใหม่บน API เก่า: ไม่มี `journey`/`warranty`/`purchases` ⇒ หน้าเว็บต้องทนได้ (ไม่แสดงการ์ด · ซื้อสดยังเห็น "ไม่มีสัญญา")
- route ใหม่ต้องมีรายการใน `apps/api/src/modules/employee-access/access-policy.manifest.json` — ไม่มี = `AccessPolicyGuard` ปฏิเสธทุกคน
- รัน jest ของ API บนเครื่องนี้: `NODE_OPTIONS=--max-old-space-size=8192` · API อ่าน `@installment/shared` จาก `dist` ⇒ `npm run build --workspace=@installment/shared` ทุกครั้งที่แก้ shared ก่อนรัน jest/tsc ของ API
- ฐานทดสอบ DB spec: `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public"` (Docker `installment-postgres` — ไม่ได้เปิด ⇒ เปิด Docker Desktop แล้ว `docker start installment-postgres`)
- generated Prisma client ใน node_modules ห้าม regenerate

## นิยามที่ใช้ทั้งแผน

**ข้อความเงื่อนไขประกันร้าน (ค่าเริ่มต้นใหม่ · คั่นด้วย " · "):**
`ตำหนิจากการผลิตภายใน 7 วันนับจากวันรับเครื่อง เปลี่ยนเครื่องรุ่นเดิม · หลังจากนั้นจนถึงวันหมดประกันร้าน ซ่อมให้ตามเงื่อนไขประกันร้าน · ไม่รวมตก น้ำเข้า จอแตก · ประกันศูนย์ตามเงื่อนไขผู้ผลิต`
— ค่าที่ตั้งทับใน SystemConfig `receipt_shop_warranty_terms` ชนะ (`loadReceiptTerms` เดิม) · หน้าต่างใน LINE แตกเป็นบรรทัดด้วย `·`

**ประกันของเครื่อง (`LiffDeviceWarranty`):**

| ช่อง | ค่า |
|---|---|
| `purchasedAt` | ใบขาย = `sale.createdAt` · สัญญา = `deviceReceivedAt ?? createdAt` (เหมือนเดิม) |
| `shopWarrantyStartDate` | ใบขาย = `sale.shopWarrantyStartDate` · สัญญา = `shopWarrantyStartDate ?? deviceReceivedAt` |
| `shopWarrantyDays` | `bangkokDayDiff(start, end)` เมื่อมีทั้งคู่ ไม่งั้น `null` |
| `shopWarrantyDaysLeft` / `manufacturerWarrantyDaysLeft` | สูตรเดิม `ceil((end − now) / 1 วัน)` > 0 ไม่งั้น `null` |
| `exchangeUntil` | เฉพาะ `product.category === 'PHONE_USED'` และมีจุดเริ่ม: `addBkkDays(bangkokStartOfDay(จุดเริ่ม), 6)` · จุดเริ่ม: สัญญา = `deviceReceivedAt` (ไม่มี = ไม่มีสิทธิ์ — เหมือน `detectWarrantyStatus`) · ใบขาย = `saleSoldAt(sale)` (`shopWarrantyStartDate ?? createdAt` — PR 5 เปลี่ยนรุ่นเดิมตั้งใหม่ = วันส่งมอบ) · อื่น ๆ `null` |
| `exchangeDaysLeft` | วันที่ `d = bangkokDayDiff(จุดเริ่ม, now)` อยู่ใน 0–6 ⇒ `7 − d` (รวมวันนี้) · นอกช่วง `null` |
| `status` | `detectWarrantyStatus` ตัวเดิม: `IN_SHOP_WARRANTY` → `IN_SHOP_WARRANTY` · `IN_7DAY_DEFECT` → `IN_SHOP_WARRANTY` **เฉพาะเครื่องที่มีวันหมดประกันร้าน** (ไม่มี = ดูประกันศูนย์ต่อ — เครื่องใหม่ไม่มีประกันร้าน) · `IN_MANUFACTURER` → `IN_MANUFACTURER` · อื่น ๆ → `EXPIRED` |

ตัวเลขทอง (แบบหน้าจอกระดาน Main · `now` = 29 พ.ย. 2569 12:00 น. ไทย): รับเครื่อง 27 พ.ย. 10:00 น. ไทย · ประกันร้านถึง 26 ม.ค. 2570 ⇒ `shopWarrantyDays` 60 · `exchangeUntil` 3 ธ.ค. 2569 00:00 น. ไทย (`2026-12-02T17:00:00.000Z`) · `exchangeDaysLeft` 5

**สถานะของคุณ (`LiffContractJourney`):**

| ช่อง | ค่า |
|---|---|
| `credit` | `CreditApproval` ที่ `usedByContractId = สัญญานี้` ไม่ถูกลบ ล่าสุด ⇒ `{ checkedAt: creditCheck.createdAt, approvedAt: createdAt }` · ไม่มี = `null` (สัญญาเก่า/ยกมา — แถบเริ่มที่ "กำลังผ่อน") |
| `startedAt` | `deviceReceivedAt ?? createdAt` (ตาราง contracts ไม่มีคอลัมน์วันเปิดใช้) |
| `finishKind` | สถานะ `COMPLETED` / `EARLY_PAYOFF` ⇒ ค่านั้น · อื่น ๆ `null` |
| `finishedAt` | มี `finishKind` ⇒ `paidDate` ล่าสุดของงวดที่ `PAID` (ไม่มี = `null`) |
| `remainingInstallments` | จำนวนงวดที่ไม่ใช่ `PAID` |
| `scheduledEndDate` | `dueDate` ล่าสุดของตารางงวด (ไม่มีงวด = `null`) |

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `packages/shared/src/sale-receipt.ts` (แก้) | ข้อความเงื่อนไขใหม่ + `splitWarrantyTerms` |
| `packages/shared/src/sale-receipt.test.ts` (ใหม่) | เทส `splitWarrantyTerms` |
| `packages/shared/src/liff-types.ts` (แก้) | `LiffDeviceWarranty` · `LiffContractJourney` · `LiffPurchase` · ขยาย `LiffContract` / `LiffContractResponse` |
| `apps/api/src/modules/sales/services/receipt-terms.ts` (ใหม่) | `loadReceiptTerms` ย้ายมาไฟล์เบา (ไม่ดึง puppeteer) |
| `apps/api/src/modules/sales/services/sale-receipt-pdf.service.ts` (แก้) | import + re-export `loadReceiptTerms` จากไฟล์ใหม่ |
| `apps/api/src/modules/line-oa/services/device-warranty-view.ts` (ใหม่) | `toDeviceWarranty` · `exchangeWindow` · `toPurchases` · select/where ที่ใช้ร่วม |
| `apps/api/src/modules/line-oa/services/device-warranty-view.spec.ts` (ใหม่) | เทสตัวคำนวณ |
| `apps/api/src/modules/line-oa/liff-warranty.service.ts` (แก้) | ใช้ตัวคำนวณใหม่ + กรองสถานะสัญญา + ชนิดใบขาย |
| `apps/api/src/modules/line-oa/services/contract-journey.ts` (ใหม่) | `buildContractJourney` + select ของใบอนุมัติ |
| `apps/api/src/modules/line-oa/services/contract-journey.spec.ts` (ใหม่) | เทส journey |
| `apps/api/src/modules/line-oa/liff-api.service.ts` (แก้) | ขยาย `findCustomerContractsFull` + `assertOwnSaleReceipt` |
| `apps/api/src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts` (ใหม่) | เทส DB ครบทุกกรณีของสเปก |
| `apps/api/src/modules/line-oa/services/liff-download-ticket.service.ts` (แก้) | ชนิด `sale-receipt` |
| `apps/api/src/modules/line-oa/liff-download.controller.ts` (แก้) | เส้นใบเสร็จขายสด + ออกตั๋ว |
| `apps/api/src/modules/employee-access/access-policy.manifest.json` (แก้) | รายการเส้นใหม่ |
| `apps/web/src/lib/liff-download.ts` (แก้) | ชนิด `sale-receipt` |
| `apps/web/src/pages/liff/components/contract-journey.ts` (ใหม่) | จุดของแถบ + บรรทัดล่าง |
| `apps/web/src/pages/liff/components/LiffJourneyCard.tsx` (ใหม่) | การ์ด "สถานะของคุณ" |
| `apps/web/src/pages/liff/components/warranty-timeline.ts` (ใหม่) | ตำแหน่งแถบเวลาประกัน |
| `apps/web/src/pages/liff/components/LiffWarrantyCard.tsx` (ใหม่) | การ์ดประกันของเครื่องหนึ่งเครื่อง |
| `apps/web/src/pages/liff/components/WarrantyTermsSheet.tsx` (ใหม่) | หน้าต่างเงื่อนไข |
| `apps/web/src/pages/liff/components/LiffPurchasesSection.tsx` (ใหม่) | รายการเครื่องซื้อสด (ใช้ทั้งหน้าซื้อสดและท้ายหน้าสัญญา) |
| `apps/web/src/pages/liff/components/LiffCashBuyerView.tsx` (ใหม่) | หน้าของลูกค้าที่ไม่มีสัญญาแต่มีเครื่องซื้อสด |
| `apps/web/src/pages/liff/LiffContract.tsx` (แก้) | เสียบการ์ด 3 จุด + หน้าซื้อสด |
| `.claude/rules/security.md` (แก้) | เส้นสาธารณะใหม่ |

---

### Task 1: shared — ข้อความเงื่อนไขใหม่ + ชนิดข้อมูลของหน้า LINE

**Files:**
- Modify: `packages/shared/src/sale-receipt.ts:8-13`
- Create: `packages/shared/src/sale-receipt.test.ts`
- Modify: `packages/shared/src/liff-types.ts:17-38`
- Modify (ถ้าเทสเดิมชนข้อความ): `apps/api/src/modules/sales/services/sale-receipt-html.spec.ts`, `apps/api/src/modules/sales/services/sale-receipt-pdf.service.spec.ts`, `apps/web/src/pages/SettingsPage/__tests__/ReceiptsSettingsPage.test.tsx` — ทั้งหมด import ค่าคงที่อยู่แล้ว ควรผ่านโดยไม่ต้องแก้

**Interfaces:**
- Produces:
  - `DEFAULT_RECEIPT_WARRANTY_TERMS: string` (ค่าใหม่)
  - `splitWarrantyTerms(terms: string): string[]`
  - `interface LiffDeviceWarranty`, `interface LiffContractJourney`, `interface LiffPurchase` (ตามโค้ดข้างล่าง)
  - `LiffContract` เพิ่ม `dunningStage: string; daysOverdue: number; journey: LiffContractJourney; warranty: LiffDeviceWarranty | null`
  - `LiffContractResponse` เพิ่ม `purchases: LiffPurchase[]; warrantyTerms: string[]`

- [ ] **Step 1: เขียนเทสที่ล้ม** — `packages/shared/src/sale-receipt.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_RECEIPT_WARRANTY_TERMS, splitWarrantyTerms } from './sale-receipt';

describe('splitWarrantyTerms', () => {
  it('ค่าเริ่มต้นแตกเป็น 4 บรรทัดตามคำตัดสินเจ้าของ 29 พ.ย.', () => {
    expect(splitWarrantyTerms(DEFAULT_RECEIPT_WARRANTY_TERMS)).toEqual([
      'ตำหนิจากการผลิตภายใน 7 วันนับจากวันรับเครื่อง เปลี่ยนเครื่องรุ่นเดิม',
      'หลังจากนั้นจนถึงวันหมดประกันร้าน ซ่อมให้ตามเงื่อนไขประกันร้าน',
      'ไม่รวมตก น้ำเข้า จอแตก',
      'ประกันศูนย์ตามเงื่อนไขผู้ผลิต',
    ]);
  });

  it('ค่าที่ตั้งทับไม่มีตัวคั่น = บรรทัดเดียว · ตัดช่องว่างและบรรทัดว่างทิ้ง', () => {
    expect(splitWarrantyTerms('  ประกันร้าน 30 วัน  ')).toEqual(['ประกันร้าน 30 วัน']);
    expect(splitWarrantyTerms('ก ·· ข · ')).toEqual(['ก', 'ข']);
    expect(splitWarrantyTerms('')).toEqual([]);
  });
});
```

- [ ] **Step 2: รันให้ล้ม**

Run: `cd packages/shared && npx vitest run src/sale-receipt.test.ts`
Expected: FAIL — `splitWarrantyTerms is not a function` (หรือ import ไม่พบ)

- [ ] **Step 3: แก้ `packages/shared/src/sale-receipt.ts`** — แทนบรรทัด 8-13 (JSDoc + ค่าคงที่เดิม)

```ts
/**
 * ค่าเริ่มต้นเมื่อไม่มีแถวตั้งค่า — คำตัดสินเจ้าของ 28 พ.ย. 2026 ข้อ 6 (ตำหนิภายใน 7 วันเปลี่ยนเครื่อง หลังจากนั้นซ่อม)
 * ถ้อยคำเจ้าของอนุมัติ 29 พ.ย. 2026 (CRM ก้อน 2) · ไม่ฝังจำนวนวันประกันร้าน (จำนวนวันจริงมาจาก `warranty.shopWarrantyDays`
 * และพิมพ์แยกบรรทัดพร้อมวันเริ่ม–สิ้นสุดของใบขาย) · ใช้ทั้งใบเสร็จขายสดและหน้าต่างเงื่อนไขใน LINE (แตกด้วย `splitWarrantyTerms`)
 */
export const DEFAULT_RECEIPT_WARRANTY_TERMS =
  'ตำหนิจากการผลิตภายใน 7 วันนับจากวันรับเครื่อง เปลี่ยนเครื่องรุ่นเดิม · หลังจากนั้นจนถึงวันหมดประกันร้าน ซ่อมให้ตามเงื่อนไขประกันร้าน · ไม่รวมตก น้ำเข้า จอแตก · ประกันศูนย์ตามเงื่อนไขผู้ผลิต';

/** แตกข้อความเงื่อนไข (คั่นด้วย "·") เป็นบรรทัดของหน้าต่างเงื่อนไขใน LINE — ค่าที่ตั้งทับไม่มีตัวคั่น = บรรทัดเดียว */
export function splitWarrantyTerms(terms: string): string[] {
  return terms
    .split('·')
    .map((line) => line.trim())
    .filter(Boolean);
}
```

- [ ] **Step 4: ขยายชนิดข้อมูลใน `packages/shared/src/liff-types.ts`** — แทน `LiffContract` และ `LiffContractResponse` (บรรทัด 17-38) ด้วย

```ts
/**
 * ประกันของเครื่องหนึ่งเครื่อง (CRM ก้อน 2) — ตัวคำนวณเดียวของ API `line-oa/services/device-warranty-view.ts`
 * ใช้ทั้งหน้าสัญญา (`GET /line-oa/liff/contracts`) และหน้า "ประกันของฉัน" (`GET /line-oa/liff/my-warranties`)
 */
export interface LiffDeviceWarranty {
  /** ชื่อรุ่นที่ลูกค้าอ่านรู้เรื่อง เช่น "Samsung A16 128GB" */
  title: string;
  imeiSerial: string | null;
  purchasedAt: string | null;
  shopWarrantyStartDate: string | null;
  /** ประกันร้าน — null = ไม่มี (เครื่องใหม่ใช้ประกันศูนย์อย่างเดียว) */
  shopWarrantyEndDate: string | null;
  shopWarrantyDays: number | null;
  shopWarrantyDaysLeft: number | null;
  manufacturerWarrantyEndDate: string | null;
  manufacturerWarrantyDaysLeft: number | null;
  /**
   * วันสุดท้ายที่เปลี่ยนเครื่องรุ่นเดิมได้ถ้ามีตำหนิจากการผลิต — วัน 0–6 ตามปฏิทินไทย เฉพาะมือสอง
   * (คำตัดสินเจ้าของ 29 พ.ย. 2026 · ฝั่งพนักงานใช้กติกาของตัวเอง) · null = เครื่องนี้ไม่มีสิทธิ์เปลี่ยน
   */
  exchangeUntil: string | null;
  /** วันที่เหลือรวมวันนี้ (1–7) · null = ไม่มีสิทธิ์ หรือพ้นช่วงแล้ว */
  exchangeDaysLeft: number | null;
  status: 'IN_SHOP_WARRANTY' | 'IN_MANUFACTURER' | 'EXPIRED';
}

/** วันที่ของแถบ "สถานะของคุณ" (CRM ก้อน 2) — ไม่มีคะแนน/วงเงิน/เหตุผลของเครดิต */
export interface LiffContractJourney {
  /** null = สัญญาไม่มีใบอนุมัติเครดิตผูก (สัญญาเก่า/ยกมา) — แถบเริ่มที่ "กำลังผ่อน" */
  credit: { checkedAt: string; approvedAt: string } | null;
  /** วันรับเครื่อง (ไม่มี = วันสร้างสัญญา) */
  startedAt: string;
  /** วันชำระงวดสุดท้าย — มีเมื่อ `finishKind` ไม่ว่าง */
  finishedAt: string | null;
  finishKind: 'COMPLETED' | 'EARLY_PAYOFF' | null;
  remainingInstallments: number;
  /** วันครบกำหนดงวดสุดท้ายตามตาราง */
  scheduledEndDate: string | null;
}

/** เครื่องที่ซื้อสด / ผ่านไฟแนนซ์ภายนอก (ใบขายที่ไม่ผูกสัญญาผ่อน) */
export interface LiffPurchase {
  saleId: string;
  saleType: 'CASH' | 'EXTERNAL_FINANCE';
  purchasedAt: string;
  device: LiffDeviceWarranty;
}

/** Contract summary returned by GET /line-oa/liff/contracts */
export interface LiffContract {
  id: string;
  contractNumber: string;
  status: string;
  dunningStage: string;
  daysOverdue: number;
  product: string;
  sellingPrice: number;
  downPayment: number;
  monthlyPayment: number;
  totalMonths: number;
  paidInstallments: number;
  totalOutstanding: number;
  createdAt: string;
  payments: LiffPayment[];
  journey: LiffContractJourney;
  /** null = สัญญาไม่มีสินค้า */
  warranty: LiffDeviceWarranty | null;
}

/** Top-level response for GET /line-oa/liff/contracts */
export interface LiffContractResponse {
  customer: { name: string };
  contracts: LiffContract[];
  purchases: LiffPurchase[];
  /** ข้อความเงื่อนไขประกันร้าน (ค่าเดียวกับใบเสร็จขายสด) แตกเป็นบรรทัด */
  warrantyTerms: string[];
}
```

- [ ] **Step 5: รันเทส shared + build**

Run: `cd packages/shared && npx vitest run src/sale-receipt.test.ts && cd ../.. && npm run build --workspace=@installment/shared`
Expected: PASS 2 tests · build exit 0

- [ ] **Step 6: เทสเดิมที่ใช้ข้อความ**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/sales/services/sale-receipt-html.spec.ts src/modules/sales/services/sale-receipt-pdf.service.spec.ts` และ `cd apps/web && npx vitest run src/pages/SettingsPage/__tests__/ReceiptsSettingsPage.test.tsx`
Expected: PASS ทั้งหมด (import ค่าคงที่ ไม่ได้ฝังข้อความ) · ถ้าเว็บล้มเพราะ `slice(0, 20)` มีอักขระพิเศษของ regex ให้เปลี่ยนเป็น `getByText((t) => t.includes(DEFAULT_RECEIPT_WARRANTY_TERMS.slice(0, 20)))`

- [ ] **Step 7: หยุด — ห้าม commit**

---

### Task 2: API — ตัวคำนวณประกันตัวเดียว + แก้หน้า "ประกันของฉัน"

**Files:**
- Create: `apps/api/src/modules/line-oa/services/device-warranty-view.ts`
- Create: `apps/api/src/modules/line-oa/services/device-warranty-view.spec.ts`
- Modify: `apps/api/src/modules/line-oa/liff-warranty.service.ts` (ทั้งไฟล์ — โค้ดข้างล่าง)
- Modify: `apps/api/src/modules/line-oa/__tests__/liff-warranty.service.spec.ts` (เพิ่มเคส + ปรับ mock)

**Interfaces:**
- Consumes: `LiffDeviceWarranty`, `LiffPurchase` (Task 1) · `SHOP_WARRANTY_CONTRACT_STATUSES` จาก `customers/services/customer-warranty-ending.ts` · `CUSTOMER_BOUGHT_SALE_TYPES` จาก `@installment/shared` · `detectWarrantyStatus` · `saleSoldAt` · `addBkkDays` / `bangkokDayDiff` / `bangkokStartOfDay`
- Produces (ใช้ใน Task 3):
  - `CUSTOMER_EXCHANGE_LAST_DAY = 6`
  - `WARRANTY_PRODUCT_SELECT` (Prisma select ของสินค้า)
  - `PURCHASE_SALE_WHERE` (where ของใบขายที่ลูกค้าซื้อเอง — ไม่รวม `customerId`) · `PURCHASE_SALE_SELECT`
  - `toDeviceWarranty(product: WarrantyProduct | null, source: WarrantySource, now?: Date): LiffDeviceWarranty | null`
  - `toPurchases(sales: PurchaseSaleRow[], now?: Date): LiffPurchase[]`
  - ชนิด `WarrantyProduct`, `WarrantySource`, `PurchaseSaleRow`

- [ ] **Step 1: เขียนเทสที่ล้ม** — `apps/api/src/modules/line-oa/services/device-warranty-view.spec.ts`

```ts
import { exchangeWindow, toDeviceWarranty, toPurchases } from './device-warranty-view';

// 29 พ.ย. 2569 12:00 น. ไทย
const NOW = new Date('2026-11-29T05:00:00.000Z');
const USED = {
  brand: 'Apple',
  model: 'iPhone 13',
  storage: '128GB',
  imeiSerial: '356789104523781',
  warrantyExpireDate: null,
  category: 'PHONE_USED',
};
const NEW = { ...USED, model: 'iPhone 15', category: 'PHONE_NEW', warrantyExpireDate: new Date('2027-09-01T05:00:00.000Z') };

describe('exchangeWindow (คำตัดสินเจ้าของ 29 พ.ย. — วัน 0–6 ตามปฏิทินไทย มือสองเท่านั้น)', () => {
  it('รับเครื่อง 27 พ.ย. วันนี้ 29 พ.ย. ⇒ ถึง 3 ธ.ค. 00:00 น. ไทย เหลือ 5 วัน', () => {
    const w = exchangeWindow('PHONE_USED', new Date('2026-11-27T03:00:00.000Z'), NOW);
    expect(w).toEqual({ until: new Date('2026-12-02T17:00:00.000Z'), daysLeft: 5 });
  });

  it('วันรับเครื่อง = เหลือ 7 วัน · วันที่ 6 = เหลือ 1 วัน · วันที่ 7 = พ้นช่วง', () => {
    const anchor = new Date('2026-11-29T01:00:00.000Z');
    expect(exchangeWindow('PHONE_USED', anchor, NOW)?.daysLeft).toBe(7);
    expect(exchangeWindow('PHONE_USED', new Date('2026-11-23T10:00:00.000Z'), NOW)?.daysLeft).toBe(1);
    expect(exchangeWindow('PHONE_USED', new Date('2026-11-22T10:00:00.000Z'), NOW)?.daysLeft).toBeNull();
  });

  it('รับเครื่อง 23:30 น. ไทย นับเป็นวันนั้น (ไม่ใช่วันถัดไปตามเวลา UTC)', () => {
    // 23 พ.ย. 23:30 น. ไทย = 23 พ.ย. 16:30Z ⇒ วันที่ 6 ของวันนี้
    expect(exchangeWindow('PHONE_USED', new Date('2026-11-23T16:30:00.000Z'), NOW)?.daysLeft).toBe(1);
  });

  it('เครื่องใหม่ / ไม่มีจุดเริ่ม ⇒ ไม่มีสิทธิ์ (null)', () => {
    expect(exchangeWindow('PHONE_NEW', new Date('2026-11-28T03:00:00.000Z'), NOW)).toBeNull();
    expect(exchangeWindow('PHONE_USED', null, NOW)).toBeNull();
    expect(exchangeWindow(null, new Date('2026-11-28T03:00:00.000Z'), NOW)).toBeNull();
  });
});

describe('toDeviceWarranty', () => {
  const contract = {
    createdAt: new Date('2026-11-25T03:00:00.000Z'),
    deviceReceivedAt: new Date('2026-11-27T03:00:00.000Z'),
    shopWarrantyStartDate: null,
    shopWarrantyEndDate: new Date('2027-01-26T03:00:00.000Z'),
  };

  beforeAll(() => jest.useFakeTimers().setSystemTime(NOW));
  afterAll(() => jest.useRealTimers());

  it('ตัวเลขทองของแบบหน้าจอกระดาน Main', () => {
    expect(toDeviceWarranty(USED, { contract }, NOW)).toEqual({
      title: 'Apple iPhone 13 128GB',
      imeiSerial: '356789104523781',
      purchasedAt: '2026-11-27T03:00:00.000Z',
      shopWarrantyStartDate: '2026-11-27T03:00:00.000Z',
      shopWarrantyEndDate: '2027-01-26T03:00:00.000Z',
      shopWarrantyDays: 60,
      shopWarrantyDaysLeft: 58,
      manufacturerWarrantyEndDate: null,
      manufacturerWarrantyDaysLeft: null,
      exchangeUntil: '2026-12-02T17:00:00.000Z',
      exchangeDaysLeft: 5,
      status: 'IN_SHOP_WARRANTY',
    });
  });

  it('สัญญาที่ยังไม่รับเครื่อง ⇒ ไม่มีช่วงเปลี่ยนเครื่อง (เหมือน detectWarrantyStatus)', () => {
    const d = toDeviceWarranty(USED, { contract: { ...contract, deviceReceivedAt: null } }, NOW);
    expect(d?.exchangeUntil).toBeNull();
    expect(d?.exchangeDaysLeft).toBeNull();
    expect(d?.purchasedAt).toBe('2026-11-25T03:00:00.000Z');
  });

  it('เครื่องใหม่ช่วง 7 วันแรก ไม่มีประกันร้าน ⇒ อยู่ในประกันศูนย์ ไม่ใช่ประกันร้าน', () => {
    const d = toDeviceWarranty(NEW, { contract: { ...contract, shopWarrantyEndDate: null } }, NOW);
    expect(d?.status).toBe('IN_MANUFACTURER');
    expect(d?.exchangeUntil).toBeNull();
    expect(d?.shopWarrantyDays).toBeNull();
  });

  it('ใบขายสด: จุดเริ่ม 7 วัน = shopWarrantyStartDate ?? createdAt · ประกันร้านหมดแล้ว ⇒ EXPIRED', () => {
    const sale = {
      createdAt: new Date('2026-09-01T05:00:00.000Z'),
      shopWarrantyStartDate: new Date('2026-09-01T05:00:00.000Z'),
      shopWarrantyEndDate: new Date('2026-10-31T05:00:00.000Z'),
    };
    const d = toDeviceWarranty(USED, { sale }, NOW);
    expect(d?.status).toBe('EXPIRED');
    expect(d?.exchangeUntil).toBe('2026-09-06T17:00:00.000Z');
    expect(d?.exchangeDaysLeft).toBeNull();
    expect(d?.purchasedAt).toBe('2026-09-01T05:00:00.000Z');
  });

  it('ไม่มีสินค้า ⇒ null', () => {
    expect(toDeviceWarranty(null, { contract }, NOW)).toBeNull();
  });
});

describe('toPurchases', () => {
  it('ใบขายที่มีสินค้าเท่านั้น · คงลำดับเดิม', () => {
    const sale = (id: string, product: typeof USED | null) => ({
      id,
      saleType: 'CASH' as const,
      createdAt: new Date('2026-11-15T05:00:00.000Z'),
      shopWarrantyStartDate: new Date('2026-11-15T05:00:00.000Z'),
      shopWarrantyEndDate: new Date('2027-01-14T05:00:00.000Z'),
      product,
    });
    const rows = toPurchases([sale('s1', USED), sale('s2', null)], NOW);
    expect(rows.map((r) => r.saleId)).toEqual(['s1']);
    expect(rows[0]).toMatchObject({ saleType: 'CASH', purchasedAt: '2026-11-15T05:00:00.000Z' });
    expect(rows[0].device.shopWarrantyDays).toBe(60);
  });
});
```

- [ ] **Step 2: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/services/device-warranty-view.spec.ts`
Expected: FAIL — `Cannot find module './device-warranty-view'`

- [ ] **Step 3: สร้าง `apps/api/src/modules/line-oa/services/device-warranty-view.ts`**

```ts
import type { Prisma } from '@prisma/client';
import { CUSTOMER_BOUGHT_SALE_TYPES } from '@installment/shared';
import type { LiffDeviceWarranty, LiffPurchase } from '@installment/shared';
import { detectWarrantyStatus } from '../../repair-tickets/utils/detect-warranty-status';
import { saleSoldAt } from '../../repair-tickets/utils/sale-sold-at';
import { addBkkDays, bangkokDayDiff, bangkokStartOfDay } from '../../../utils/date.util';

/**
 * ประกันของเครื่องที่ลูกค้าเห็นใน LINE (CRM ก้อน 2) — ตัวคำนวณเดียว ใช้ทั้งหน้าสัญญา (`LiffApiService.findCustomerContractsFull`)
 * และหน้า "ประกันของฉัน" (`LiffWarrantyService`) ⇒ สองหน้าแสดงตรงกัน · สถานะมาจาก `detectWarrantyStatus` ตัวเดียวกับหน้าร้าน
 */

/**
 * วันสุดท้ายของช่วงเปลี่ยนเครื่องที่ลูกค้าเห็น = วันที่ 6 นับจากวันรับเครื่อง (วันรับเครื่อง = วันที่ 0 · ปฏิทินไทย)
 * คำตัดสินเจ้าของ 29 พ.ย. 2026 — ตรงกับปุ่มเปลี่ยนเครื่องขายสด (`after-sales/utils/cash-exchange-window.ts`) ·
 * **ฝั่งพนักงานไม่เปลี่ยน** (สัญญาผ่อนยังเปลี่ยนได้ถึงวันที่ 7 ตามเวลา · ป้ายใบซ่อมนับ 0–7) — ลูกค้าเห็นวันที่ไม่เกินที่ร้านทำได้
 */
export const CUSTOMER_EXCHANGE_LAST_DAY = 6;

export const WARRANTY_PRODUCT_SELECT = {
  brand: true,
  model: true,
  storage: true,
  imeiSerial: true,
  warrantyExpireDate: true,
  category: true,
} satisfies Prisma.ProductSelect;

/** ใบขายที่ลูกค้าซื้อเอง (ขายสด / ไฟแนนซ์นอก) — ใบขายของสัญญาผ่อนมี `contractId` และอยู่ที่สัญญาแล้ว · ใบยกเลิก = `deletedAt` */
export const PURCHASE_SALE_WHERE = {
  contractId: null,
  deletedAt: null,
  saleType: { in: [...CUSTOMER_BOUGHT_SALE_TYPES] },
} satisfies Prisma.SaleWhereInput;

export const PURCHASE_SALE_SELECT = {
  id: true,
  saleType: true,
  createdAt: true,
  shopWarrantyStartDate: true,
  shopWarrantyEndDate: true,
  product: { select: WARRANTY_PRODUCT_SELECT },
} satisfies Prisma.SaleSelect;

export interface WarrantyProduct {
  brand: string | null;
  model: string | null;
  storage: string | null;
  imeiSerial: string | null;
  warrantyExpireDate: Date | null;
  category?: string | null;
}

export type WarrantySource =
  | { sale: { createdAt: Date; shopWarrantyStartDate: Date | null; shopWarrantyEndDate: Date | null } }
  | {
      contract: {
        createdAt: Date;
        deviceReceivedAt: Date | null;
        shopWarrantyStartDate: Date | null;
        shopWarrantyEndDate: Date | null;
      };
    };

export interface PurchaseSaleRow {
  id: string;
  saleType: string;
  createdAt: Date;
  shopWarrantyStartDate: Date | null;
  shopWarrantyEndDate: Date | null;
  product: WarrantyProduct | null;
}

/** วันที่เหลือแบบปัดขึ้นเป็นวัน — หมดแล้ว = null (สูตรเดิมของหน้า "ประกันของฉัน") */
function daysLeft(end: Date | null | undefined, now: Date): number | null {
  if (!end) return null;
  const diff = Math.ceil((end.getTime() - now.getTime()) / 86_400_000);
  return diff > 0 ? diff : null;
}

/** ช่วงเปลี่ยนเครื่องของลูกค้า — มือสองเท่านั้น · `daysLeft` รวมวันนี้ · พ้นช่วง = null แต่ `until` ยังมี (แถบเวลาแสดงว่าผ่านแล้ว) */
export function exchangeWindow(
  category: string | null | undefined,
  anchor: Date | null,
  now: Date,
): { until: Date; daysLeft: number | null } | null {
  if (category !== 'PHONE_USED' || !anchor) return null;
  const until = addBkkDays(bangkokStartOfDay(anchor), CUSTOMER_EXCHANGE_LAST_DAY);
  const day = bangkokDayDiff(anchor, now);
  const inWindow = day >= 0 && day <= CUSTOMER_EXCHANGE_LAST_DAY;
  return { until, daysLeft: inWindow ? CUSTOMER_EXCHANGE_LAST_DAY + 1 - day : null };
}

export function toDeviceWarranty(
  product: WarrantyProduct | null,
  source: WarrantySource,
  now: Date = new Date(),
): LiffDeviceWarranty | null {
  if (!product) return null;

  const isSale = 'sale' in source;
  const shopEnd = isSale ? source.sale.shopWarrantyEndDate : source.contract.shopWarrantyEndDate;
  const shopStart = isSale
    ? source.sale.shopWarrantyStartDate
    : (source.contract.shopWarrantyStartDate ?? source.contract.deviceReceivedAt);
  const purchasedAt = isSale
    ? source.sale.createdAt
    : (source.contract.deviceReceivedAt ?? source.contract.createdAt);
  // จุดเริ่ม 7 วัน: สัญญา = วันรับเครื่องเท่านั้น (ยังไม่รับ = ไม่มีสิทธิ์ — เหมือน detectWarrantyStatus) · ใบขาย = วันขาย
  const anchor = isSale ? saleSoldAt(source.sale) : source.contract.deviceReceivedAt;

  // ตัวตัดสินเดียวกับหน้าร้าน/ใบซ่อม — ใบขายส่งเฉพาะวันหมดประกันร้าน (พฤติกรรมเดิมของหน้า "ประกันของฉัน")
  const raw = detectWarrantyStatus(
    isSale
      ? { sale: { shopWarrantyEndDate: shopEnd }, product }
      : {
          contract: { deviceReceivedAt: source.contract.deviceReceivedAt, shopWarrantyEndDate: shopEnd },
          product,
        },
  );
  const manufacturerActive = !!product.warrantyExpireDate && product.warrantyExpireDate > now;
  const status: LiffDeviceWarranty['status'] =
    raw === 'IN_SHOP_WARRANTY' || (raw === 'IN_7DAY_DEFECT' && shopEnd)
      ? 'IN_SHOP_WARRANTY'
      : raw === 'IN_MANUFACTURER' || (raw === 'IN_7DAY_DEFECT' && manufacturerActive)
        ? 'IN_MANUFACTURER'
        : 'EXPIRED';

  const window = exchangeWindow(product.category, anchor, now);

  return {
    title: [product.brand, product.model, product.storage].filter(Boolean).join(' '),
    imeiSerial: product.imeiSerial,
    purchasedAt: purchasedAt?.toISOString() ?? null,
    shopWarrantyStartDate: shopStart?.toISOString() ?? null,
    shopWarrantyEndDate: shopEnd?.toISOString() ?? null,
    shopWarrantyDays: shopStart && shopEnd ? bangkokDayDiff(shopStart, shopEnd) : null,
    shopWarrantyDaysLeft: daysLeft(shopEnd, now),
    manufacturerWarrantyEndDate: product.warrantyExpireDate?.toISOString() ?? null,
    manufacturerWarrantyDaysLeft: daysLeft(product.warrantyExpireDate, now),
    exchangeUntil: window ? window.until.toISOString() : null,
    exchangeDaysLeft: window?.daysLeft ?? null,
    status,
  };
}

export function toPurchases(sales: PurchaseSaleRow[], now: Date = new Date()): LiffPurchase[] {
  const rows: LiffPurchase[] = [];
  for (const s of sales) {
    const device = toDeviceWarranty(s.product, { sale: s }, now);
    if (!device) continue;
    rows.push({
      saleId: s.id,
      saleType: s.saleType === 'EXTERNAL_FINANCE' ? 'EXTERNAL_FINANCE' : 'CASH',
      purchasedAt: s.createdAt.toISOString(),
      device,
    });
  }
  return rows;
}
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/services/device-warranty-view.spec.ts`
Expected: PASS 10 tests

- [ ] **Step 5: เขียนเทสที่ล้มของหน้า "ประกันของฉัน"** — เพิ่มท้าย `describe` ใน `apps/api/src/modules/line-oa/__tests__/liff-warranty.service.spec.ts`

```ts
  it('CRM ก้อน 2: กรองสัญญาเฉพาะที่ลูกค้ายังถือเครื่อง และใบขายเฉพาะขายสด/ไฟแนนซ์นอก', async () => {
    prisma.customerLineLink.findFirst.mockResolvedValue({ customerId: 'c-1' });
    await service.getMyWarranties('U-verified');
    expect(prisma.contract.findMany.mock.calls[0][0].where).toEqual({
      customerId: 'c-1',
      deletedAt: null,
      status: { in: ['ACTIVE', 'OVERDUE', 'DEFAULT', 'COMPLETED', 'EARLY_PAYOFF'] },
    });
    expect(prisma.sale.findMany.mock.calls[0][0].where).toEqual({
      customerId: 'c-1',
      contractId: null,
      deletedAt: null,
      saleType: { in: ['CASH', 'EXTERNAL_FINANCE'] },
    });
  });

  it('CRM ก้อน 2: อุปกรณ์มีช่องช่วงเปลี่ยนเครื่องและจำนวนวันประกันร้าน', async () => {
    prisma.customerLineLink.findFirst.mockResolvedValue({ customerId: 'c-1' });
    prisma.contract.findMany.mockResolvedValue([
      {
        createdAt: past(3),
        deviceReceivedAt: past(2),
        shopWarrantyStartDate: past(2),
        shopWarrantyEndDate: future(58),
        product: { ...PRODUCT, category: 'PHONE_USED' },
      },
    ]);
    const res = await service.getMyWarranties('U-verified');
    expect(res.devices[0]).toMatchObject({ shopWarrantyDays: 60, exchangeDaysLeft: 5 });
    expect(res.devices[0].exchangeUntil).not.toBeNull();
  });
```

- [ ] **Step 6: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/__tests__/liff-warranty.service.spec.ts`
Expected: FAIL — where ไม่มี `status` / `saleType` · ไม่มี `shopWarrantyDays`

- [ ] **Step 7: เขียน `apps/api/src/modules/line-oa/liff-warranty.service.ts` ใหม่ทั้งไฟล์**

```ts
import { Injectable } from '@nestjs/common';
import type { LiffDeviceWarranty } from '@installment/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { findShopLiffCustomerId } from './services/otp-verified-customer';
import { SHOP_WARRANTY_CONTRACT_STATUSES } from '../customers/services/customer-warranty-ending';
import {
  PURCHASE_SALE_SELECT,
  PURCHASE_SALE_WHERE,
  WARRANTY_PRODUCT_SELECT,
  toDeviceWarranty,
  toPurchases,
} from './services/device-warranty-view';

/** ชื่อเดิมของชนิดอุปกรณ์ — ตอนนี้คือชนิดเดียวกับการ์ดประกันในหน้าสัญญา */
export type LiffWarrantyDevice = LiffDeviceWarranty;

export interface LiffWarrantyResponse {
  linked: boolean;
  customerName: string | null;
  devices: LiffWarrantyDevice[];
}

/**
 * "ประกันของฉัน" สำหรับลูกค้าที่เปิดจาก LINE OA ร้าน (ช่อง SHOP)
 *
 * รวมเครื่องจาก **ทั้งสองเส้นทาง** ที่ลูกค้าอาจได้เครื่องไป:
 *   - ใบขาย (`Sale`) ขายสด / ไฟแนนซ์นอก — `PURCHASE_SALE_WHERE` (ใบขายของสัญญาผ่อนถูกกรองออก ไม่งั้นเครื่องเดียวโผล่สองแถว)
 *   - สัญญาผ่อน (`Contract`) — เฉพาะสัญญาที่ลูกค้ายังถือเครื่อง (`SHOP_WARRANTY_CONTRACT_STATUSES` — CRM ก้อน 2:
 *     ยึด/บอกเลิก/ยกเลิก/เปลี่ยนเครื่องไม่แสดง · รายการเดียวกับการ์ดประกันในหน้าสัญญา)
 * ตัวคำนวณ = `toDeviceWarranty` ตัวเดียวกับหน้าสัญญา
 *
 * ตัวตนลูกค้า (Task 22 — ทางเลือก ก): แถว OTP ช่อง FINANCE ของ LINE เดียวกัน (`findShopLiffCustomerId`) ·
 * `customer.lineIdShop` เป็นทางสำรองเฉพาะค่าที่เขียนก่อน Task 20 — ดู `.claude/rules/security.md` หัวข้อ "LINE — ตัวตนลูกค้า · OTP · redirect"
 */
@Injectable()
export class LiffWarrantyService {
  constructor(private prisma: PrismaService) {}

  async getMyWarranties(lineUserId: string): Promise<LiffWarrantyResponse> {
    const customerId = await findShopLiffCustomerId(this.prisma, lineUserId);
    const customer = customerId
      ? await this.prisma.customer.findFirst({
          where: { id: customerId, deletedAt: null },
          select: { id: true, name: true },
        })
      : null;

    // ยังไม่ยืนยันตัวตน — หน้าจอบอกวิธี (พิมพ์ "ลงทะเบียน" ในแชท → ลิงก์ยืนยันด้วย OTP) ไม่ใช่ error
    if (!customer) return { linked: false, customerName: null, devices: [] };

    const [sales, contracts] = await Promise.all([
      this.prisma.sale.findMany({
        where: { customerId: customer.id, ...PURCHASE_SALE_WHERE },
        orderBy: { createdAt: 'desc' },
        select: PURCHASE_SALE_SELECT,
      }),
      this.prisma.contract.findMany({
        where: {
          customerId: customer.id,
          deletedAt: null,
          status: { in: SHOP_WARRANTY_CONTRACT_STATUSES },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          createdAt: true,
          deviceReceivedAt: true,
          shopWarrantyStartDate: true,
          shopWarrantyEndDate: true,
          product: { select: WARRANTY_PRODUCT_SELECT },
        },
      }),
    ]);

    const now = new Date();
    const devices: LiffWarrantyDevice[] = [
      ...toPurchases(sales, now).map((p) => p.device),
      ...contracts
        .map((c) => toDeviceWarranty(c.product, { contract: c }, now))
        .filter((d): d is LiffWarrantyDevice => d !== null),
    ];

    return { linked: true, customerName: customer.name, devices };
  }
}
```

- [ ] **Step 8: รันเทสของไฟล์นี้ทั้งชุด**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/__tests__/liff-warranty.service.spec.ts src/modules/line-oa/services/device-warranty-view.spec.ts`
Expected: PASS ทั้งหมด · เทสเดิมที่ mock ใบขายไม่มี `createdAt`/`shopWarrantyStartDate` ให้เติมใน mock (`createdAt: past(1), shopWarrantyStartDate: null`) — ห้ามแก้ความคาดหวังเดิมเรื่องตัวตน

- [ ] **Step 9: หยุด — ห้าม commit**

---

### Task 3: API — "สถานะของคุณ" + ข้อมูลเพิ่มของ `GET /line-oa/liff/contracts`

**Files:**
- Create: `apps/api/src/modules/sales/services/receipt-terms.ts`
- Modify: `apps/api/src/modules/sales/services/sale-receipt-pdf.service.ts:19-23` (ลบฟังก์ชันเดิม import + re-export จากไฟล์ใหม่)
- Create: `apps/api/src/modules/line-oa/services/contract-journey.ts`
- Create: `apps/api/src/modules/line-oa/services/contract-journey.spec.ts`
- Modify: `apps/api/src/modules/line-oa/liff-api.service.ts:1-14` (import + ชนิด) และ `:39-139` (`findCustomerContractsFull`)
- Modify: `apps/api/src/modules/line-oa/liff-api.service.spec.ts` (mock `sale` + `systemConfig` + เคสใหม่)
- Create: `apps/api/src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts`

**Interfaces:**
- Consumes: Task 1 (ชนิด + `splitWarrantyTerms`) · Task 2 (`toDeviceWarranty`, `toPurchases`, `WARRANTY_PRODUCT_SELECT`, `PURCHASE_SALE_WHERE`, `PURCHASE_SALE_SELECT`) · `SHOP_WARRANTY_CONTRACT_STATUSES`
- Produces:
  - `loadReceiptTerms(prisma: Pick<PrismaClient, 'systemConfig'>): Promise<string>` (ย้ายที่ — ชื่อเดิม)
  - `JOURNEY_APPROVAL_SELECT` · `buildContractJourney(c: JourneyContractInput): LiffContractJourney`
  - คำตอบ `GET /line-oa/liff/contracts` = `LiffContractResponse` ของ Task 1

- [ ] **Step 1: ย้าย `loadReceiptTerms` ไปไฟล์เบา** — สร้าง `apps/api/src/modules/sales/services/receipt-terms.ts`

```ts
import type { PrismaClient } from '@prisma/client';
import { DEFAULT_RECEIPT_WARRANTY_TERMS, RECEIPT_WARRANTY_TERMS_KEY } from '@installment/shared';

/**
 * ข้อความเงื่อนไขประกันร้าน — แก้ได้ที่ ตั้งค่า › สินค้า & การขาย › ใบเสร็จขายสด
 * ใช้ทั้งท้ายใบเสร็จขายสด (`SaleReceiptPdfService`) และหน้าต่างเงื่อนไขใน LINE (`LiffApiService` — CRM ก้อน 2)
 * แยกไฟล์จาก service ใบเสร็จเพื่อไม่ดึง puppeteer เข้าโมดูล LINE
 */
export async function loadReceiptTerms(prisma: Pick<PrismaClient, 'systemConfig'>): Promise<string> {
  const row = await prisma.systemConfig.findUnique({ where: { key: RECEIPT_WARRANTY_TERMS_KEY } });
  return row?.value?.trim() || DEFAULT_RECEIPT_WARRANTY_TERMS;
}
```

ใน `sale-receipt-pdf.service.ts` ลบฟังก์ชัน `loadReceiptTerms` เดิม (บรรทัด 19-23 พร้อม JSDoc) แล้วเพิ่มใต้ import:

```ts
import { loadReceiptTerms } from './receipt-terms';
export { loadReceiptTerms };
```

ถ้า import `DEFAULT_RECEIPT_WARRANTY_TERMS` / `RECEIPT_WARRANTY_TERMS_KEY` ในไฟล์นั้นไม่มีที่ใช้แล้ว ให้ลบออกจาก import (tsc/eslint จะบอก)

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/sales/services/sale-receipt-pdf.service.spec.ts`
Expected: PASS (พฤติกรรมไม่เปลี่ยน)

- [ ] **Step 2: เขียนเทสที่ล้มของ journey** — `apps/api/src/modules/line-oa/services/contract-journey.spec.ts`

```ts
import { buildContractJourney } from './contract-journey';

const pay = (status: string, due: string, paid: string | null = null) => ({
  status,
  dueDate: new Date(due),
  paidDate: paid ? new Date(paid) : null,
});

describe('buildContractJourney', () => {
  const base = {
    status: 'ACTIVE',
    createdAt: new Date('2026-11-25T03:00:00.000Z'),
    deviceReceivedAt: new Date('2026-11-27T03:00:00.000Z'),
    payments: [pay('PENDING', '2026-12-27T05:00:00.000Z'), pay('PENDING', '2027-11-27T05:00:00.000Z')],
    creditApprovals: [
      {
        createdAt: new Date('2026-11-26T05:00:00.000Z'),
        creditCheck: { createdAt: new Date('2026-11-25T05:00:00.000Z') },
      },
    ],
  };

  it('ผ่อนอยู่ มีใบอนุมัติ ⇒ มีวันเช็ค/วันผ่าน · ยังไม่จบ · วันผ่อนหมดตามตาราง = งวดสุดท้าย', () => {
    expect(buildContractJourney(base)).toEqual({
      credit: { checkedAt: '2026-11-25T05:00:00.000Z', approvedAt: '2026-11-26T05:00:00.000Z' },
      startedAt: '2026-11-27T03:00:00.000Z',
      finishedAt: null,
      finishKind: null,
      remainingInstallments: 2,
      scheduledEndDate: '2027-11-27T05:00:00.000Z',
    });
  });

  it('สัญญาเก่าไม่มีใบอนุมัติ ⇒ credit null · ยังไม่รับเครื่อง ⇒ startedAt = วันสร้างสัญญา', () => {
    const j = buildContractJourney({ ...base, creditApprovals: [], deviceReceivedAt: null });
    expect(j.credit).toBeNull();
    expect(j.startedAt).toBe('2026-11-25T03:00:00.000Z');
  });

  it('ผ่อนหมด ⇒ finishedAt = วันชำระล่าสุด · ปิดก่อนกำหนด ⇒ finishKind EARLY_PAYOFF', () => {
    const payments = [
      pay('PAID', '2026-12-27T05:00:00.000Z', '2026-12-20T05:00:00.000Z'),
      pay('PAID', '2027-01-27T05:00:00.000Z', '2027-01-25T05:00:00.000Z'),
    ];
    expect(buildContractJourney({ ...base, status: 'COMPLETED', payments })).toMatchObject({
      finishKind: 'COMPLETED',
      finishedAt: '2027-01-25T05:00:00.000Z',
      remainingInstallments: 0,
    });
    expect(buildContractJourney({ ...base, status: 'EARLY_PAYOFF', payments }).finishKind).toBe(
      'EARLY_PAYOFF',
    );
  });

  it('ไม่มีงวด / ใบอนุมัติไม่ได้ส่งมา ⇒ ไม่ล้ม', () => {
    const j = buildContractJourney({ ...base, payments: [], creditApprovals: undefined });
    expect(j).toMatchObject({ credit: null, scheduledEndDate: null, remainingInstallments: 0 });
  });
});
```

- [ ] **Step 3: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/services/contract-journey.spec.ts`
Expected: FAIL — `Cannot find module './contract-journey'`

- [ ] **Step 4: สร้าง `apps/api/src/modules/line-oa/services/contract-journey.ts`**

```ts
import type { Prisma } from '@prisma/client';
import type { LiffContractJourney } from '@installment/shared';

/**
 * แถบ "สถานะของคุณ" ในหน้าสัญญาใน LINE (CRM ก้อน 2) — วันที่ของแต่ละจุดเท่านั้น
 * จากใบอนุมัติเลือกได้แค่วันที่ — **ห้ามเพิ่ม**ยอด/รายได้/หมายเหตุ (คำตัดสินเจ้าของข้อ 2: ลูกค้าเห็นแค่สถานะ)
 */
export const JOURNEY_APPROVAL_SELECT = {
  where: { deletedAt: null },
  orderBy: { createdAt: 'desc' },
  take: 1,
  select: { createdAt: true, creditCheck: { select: { createdAt: true } } },
} satisfies Prisma.Contract$creditApprovalsArgs;

export interface JourneyContractInput {
  status: string;
  createdAt: Date;
  deviceReceivedAt: Date | null;
  payments: { status: string; dueDate: Date; paidDate: Date | null }[];
  creditApprovals?: { createdAt: Date; creditCheck: { createdAt: Date } | null }[];
}

const latest = (dates: Date[]): Date | null =>
  dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;

export function buildContractJourney(c: JourneyContractInput): LiffContractJourney {
  const approval = c.creditApprovals?.[0];
  const credit =
    approval && approval.creditCheck
      ? {
          checkedAt: approval.creditCheck.createdAt.toISOString(),
          approvedAt: approval.createdAt.toISOString(),
        }
      : null;
  const finishKind =
    c.status === 'COMPLETED' || c.status === 'EARLY_PAYOFF' ? c.status : null;
  const finishedAt = finishKind
    ? latest(c.payments.filter((p) => p.status === 'PAID' && p.paidDate).map((p) => p.paidDate!))
    : null;

  return {
    credit,
    startedAt: (c.deviceReceivedAt ?? c.createdAt).toISOString(),
    finishedAt: finishedAt?.toISOString() ?? null,
    finishKind,
    remainingInstallments: c.payments.filter((p) => p.status !== 'PAID').length,
    scheduledEndDate: latest(c.payments.map((p) => p.dueDate))?.toISOString() ?? null,
  };
}
```

ถ้า tsc บอกว่าไม่มีชนิด `Prisma.Contract$creditApprovalsArgs` ให้เปลี่ยนเป็น `satisfies Prisma.CreditApprovalFindManyArgs`

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/services/contract-journey.spec.ts`
Expected: PASS 4 tests

- [ ] **Step 5: เขียนเทสที่ล้มของ `findCustomerContractsFull`** — ใน `apps/api/src/modules/line-oa/liff-api.service.spec.ts`
  1. ใน `beforeEach` เพิ่ม mock: `systemConfig: { findUnique: jest.fn().mockResolvedValue(null) },` ใต้ `customerLineLink`
  2. เพิ่มเคสใน `describe('findCustomerContractsFull')`:

```ts
    it('CRM ก้อน 2: คืน journey + warranty ต่อสัญญา · purchases · warrantyTerms ค่าเริ่มต้น', async () => {
      prisma.customer.findFirst.mockResolvedValue({
        id: 'cust1',
        name: 'สมชาย',
        contracts: [
          {
            id: 'con1',
            contractNumber: 'CT-1',
            status: 'ACTIVE',
            sellingPrice: new Prisma.Decimal('18000'),
            downPayment: new Prisma.Decimal('0'),
            monthlyPayment: new Prisma.Decimal('1515.83'),
            totalMonths: 12,
            createdAt: new Date('2026-11-25T03:00:00.000Z'),
            deviceReceivedAt: new Date('2026-11-27T03:00:00.000Z'),
            shopWarrantyStartDate: null,
            shopWarrantyEndDate: new Date('2027-01-26T03:00:00.000Z'),
            product: { name: 'iPhone 13', brand: 'Apple', model: 'iPhone 13', storage: '128GB', imeiSerial: 'I1', warrantyExpireDate: null, category: 'PHONE_USED' },
            creditApprovals: [{ createdAt: new Date('2026-11-26T05:00:00.000Z'), creditCheck: { createdAt: new Date('2026-11-25T05:00:00.000Z') } }],
            payments: [],
          },
        ],
        sales: [
          {
            id: 'sale1',
            saleType: 'CASH',
            createdAt: new Date('2026-11-15T05:00:00.000Z'),
            shopWarrantyStartDate: new Date('2026-11-15T05:00:00.000Z'),
            shopWarrantyEndDate: new Date('2027-01-14T05:00:00.000Z'),
            product: { brand: 'Samsung', model: 'A55', storage: '256GB', imeiSerial: 'I2', warrantyExpireDate: null, category: 'PHONE_USED' },
          },
        ],
      });

      const result = await service.findCustomerContractsFull('U_line');
      const c = result!.contracts[0];
      expect(c.journey.credit).toEqual({
        checkedAt: '2026-11-25T05:00:00.000Z',
        approvedAt: '2026-11-26T05:00:00.000Z',
      });
      expect(c.warranty).toMatchObject({ title: 'Apple iPhone 13 128GB', shopWarrantyDays: 60 });
      expect(result!.purchases).toEqual([
        expect.objectContaining({ saleId: 'sale1', saleType: 'CASH' }),
      ]);
      expect(result!.warrantyTerms).toHaveLength(4);

      const select = prisma.customer.findFirst.mock.calls[0][0].select;
      expect(select.contracts.where.status).toEqual({
        in: ['ACTIVE', 'OVERDUE', 'DEFAULT', 'COMPLETED', 'EARLY_PAYOFF'],
      });
      // จากใบอนุมัติเลือกได้แค่วันที่ (คำตัดสินเจ้าของข้อ 2)
      expect(select.contracts.select.creditApprovals.select).toEqual({
        createdAt: true,
        creditCheck: { select: { createdAt: true } },
      });
      expect(select.sales.where).toEqual({
        contractId: null,
        deletedAt: null,
        saleType: { in: ['CASH', 'EXTERNAL_FINANCE'] },
      });
    });

    it('CRM ก้อน 2: ค่าเงื่อนไขที่ตั้งทับชนะ', async () => {
      prisma.customer.findFirst.mockResolvedValue({ id: 'cust1', name: 'ก', contracts: [], sales: [] });
      prisma.systemConfig.findUnique.mockResolvedValue({ value: 'ประกันร้าน 30 วัน · ไม่รวมจอแตก' });
      const result = await service.findCustomerContractsFull('U_line');
      expect(result!.warrantyTerms).toEqual(['ประกันร้าน 30 วัน', 'ไม่รวมจอแตก']);
      expect(result!.purchases).toEqual([]);
    });
```

- [ ] **Step 6: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/liff-api.service.spec.ts -t "findCustomerContractsFull"`
Expected: FAIL — `journey` undefined / `purchases` undefined

- [ ] **Step 7: แก้ `apps/api/src/modules/line-oa/liff-api.service.ts`**

7a. แทน import และชนิดเฉพาะไฟล์ (บรรทัด 1-14) ส่วนที่เกี่ยวกับสัญญา — ลบ `interface LiffPaymentItem`, `interface LiffContractItem`, `interface LiffContractResponse` แล้วเพิ่ม import:

```ts
import type { LiffContractResponse } from '@installment/shared';
import { splitWarrantyTerms } from '@installment/shared';
import { SHOP_WARRANTY_CONTRACT_STATUSES } from '../customers/services/customer-warranty-ending';
import { loadReceiptTerms } from '../sales/services/receipt-terms';
import {
  PURCHASE_SALE_SELECT,
  PURCHASE_SALE_WHERE,
  WARRANTY_PRODUCT_SELECT,
  toDeviceWarranty,
  toPurchases,
} from './services/device-warranty-view';
import { JOURNEY_APPROVAL_SELECT, buildContractJourney } from './services/contract-journey';
```

(ชนิด `LiffHistoryPayment` / `LiffHistoryResponse` / `LiffProfileResponse` เดิมคงไว้)

7b. แทน `findCustomerContractsFull` ทั้งเมธอด (บรรทัด 39-139):

```ts
  async findCustomerContractsFull(lineId: string): Promise<LiffContractResponse | null> {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    const customer = await this.prisma.customer.findFirst({
      where,
      select: {
        id: true,
        name: true,
        contracts: {
          // CRM ก้อน 2 — รายการเดียวกับประกัน (สัญญาที่ลูกค้ายังถือเครื่อง) · ยึด/บอกเลิก/ยกเลิก/เปลี่ยนเครื่อง ไม่แสดง
          where: { status: { in: SHOP_WARRANTY_CONTRACT_STATUSES }, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            contractNumber: true,
            status: true,
            // T4-C5 — surface the dunning stage so the LIFF badge can show
            // the customer where they are in the collection cycle rather
            // than them only finding out via a surprise SMS.
            dunningStage: true,
            sellingPrice: true,
            downPayment: true,
            monthlyPayment: true,
            totalMonths: true,
            createdAt: true,
            deviceReceivedAt: true,
            shopWarrantyStartDate: true,
            shopWarrantyEndDate: true,
            product: { select: { name: true, ...WARRANTY_PRODUCT_SELECT } },
            creditApprovals: JOURNEY_APPROVAL_SELECT,
            payments: {
              orderBy: { installmentNo: 'asc' },
              select: {
                id: true,
                installmentNo: true,
                dueDate: true,
                amountDue: true,
                amountPaid: true,
                lateFee: true,
                status: true,
                paidDate: true,
                paymentMethod: true,
              },
            },
          },
        },
        // CRM ก้อน 2 — เครื่องที่ซื้อสด / ไฟแนนซ์นอก (การ์ดประกัน + ปุ่มดูใบเสร็จ)
        sales: { where: PURCHASE_SALE_WHERE, orderBy: { createdAt: 'desc' }, select: PURCHASE_SALE_SELECT },
      },
    });

    if (!customer) return null;

    const now = new Date();
    const warrantyTerms = splitWarrantyTerms(await loadReceiptTerms(this.prisma));

    return {
      customer: { name: customer.name },
      contracts: customer.contracts.map((c) => {
        const totalPaid = c.payments.filter((p) => p.status === 'PAID').length;
        const totalOutstanding = calcOutstanding(
          c.payments.filter((p) => p.status !== 'PAID'),
        );

        // T4-C5 — compute days past due from the oldest unpaid installment.
        // The LIFF badge uses this number directly; service is the single
        // source of truth so the client never invents a count of its own.
        const oldestUnpaid = c.payments
          .filter((p) => p.status !== 'PAID')
          .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
        const daysOverdue =
          oldestUnpaid && oldestUnpaid.dueDate.getTime() < now.getTime()
            ? Math.floor((now.getTime() - oldestUnpaid.dueDate.getTime()) / 86_400_000)
            : 0;

        return {
          id: c.id,
          contractNumber: c.contractNumber,
          status: c.status,
          dunningStage: c.dunningStage ?? 'NONE',
          daysOverdue,
          product: c.product
            ? `${c.product.brand || ''} ${c.product.model || c.product.name}`.trim()
            : '-',
          sellingPrice: toNum(c.sellingPrice),
          downPayment: toNum(c.downPayment),
          monthlyPayment: toNum(c.monthlyPayment),
          totalMonths: c.totalMonths,
          paidInstallments: totalPaid,
          totalOutstanding: Math.round(totalOutstanding * 100) / 100,
          createdAt: c.createdAt.toISOString(),
          payments: c.payments.map((p) => ({
            installmentNo: p.installmentNo,
            dueDate: p.dueDate.toISOString(),
            amountDue: toNum(p.amountDue),
            amountPaid: toNum(p.amountPaid),
            lateFee: toNum(p.lateFee),
            status: p.status,
            paidDate: p.paidDate ? p.paidDate.toISOString() : null,
            paymentMethod: p.paymentMethod,
          })),
          journey: buildContractJourney(c),
          warranty: toDeviceWarranty(c.product, { contract: c }, now),
        };
      }),
      purchases: toPurchases(customer.sales ?? [], now),
      warrantyTerms,
    };
  }
```

หมายเหตุ: mock เดิมของเคส `handles product with no brand` / `null product` ไม่มีช่องประกัน ⇒ `toDeviceWarranty` ต้องไม่ล้ม (ช่องเป็น `undefined` = ไม่มีค่า) และ `customer.sales ?? []` รับ mock ที่ไม่มี `sales`

- [ ] **Step 8: รันเทสหน่วยของ service + controller**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/liff-api.service.spec.ts src/modules/line-oa/liff-api.controller.spec.ts src/modules/line-oa/services/line-id-finance-readers.spec.ts`
Expected: PASS ทั้งหมด

- [ ] **Step 9: เขียน DB spec** — `apps/api/src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts`

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts --runInBand
 *
 * CRM ก้อน 2 — ทุกแถวของตาราง "กรณีที่ต้องรองรับ" ในสเปก + ลูกค้า ก ไม่เห็นข้อมูลลูกค้า ข + ประกันของสัญญาที่ถูกยึดไม่แสดง
 * ทั้งการ์ดใหม่และหน้า "ประกันของฉัน" · เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { ContractStatus, LineChannelType, Prisma, PrismaClient, SaleType } from '@prisma/client';
import { LiffApiService } from '../liff-api.service';
import { LiffWarrantyService } from '../liff-warranty.service';
import type { PrismaService } from '../../../prisma/prisma.service';

const prisma = new PrismaClient();
const service = new LiffApiService(prisma as unknown as PrismaService);
const warranty = new LiffWarrantyService(prisma as unknown as PrismaService);
const tag = `lp-${Date.now()}`;
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
const dec = (v: string) => new Prisma.Decimal(v);

const ids = { customers: [] as string[], products: [] as string[], contracts: [] as string[], sales: [] as string[], checks: [] as string[], approvals: [] as string[], links: [] as string[] };
let userId = '';
let branchId = '';

async function customerWithLine(name: string) {
  const c = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}` } });
  ids.customers.push(c.id);
  const line = `U${tag}-${ids.customers.length}`;
  const link = await prisma.customerLineLink.create({
    data: { customerId: c.id, lineUserId: line, channel: LineChannelType.FINANCE },
  });
  ids.links.push(link.id);
  return { id: c.id, line };
}

async function product(category: 'PHONE_USED' | 'PHONE_NEW') {
  const p = await prisma.product.create({
    data: {
      name: `spec ${tag} ${ids.products.length}`,
      brand: 'Apple',
      model: 'iPhone 13',
      storage: '128GB',
      category,
      costPrice: dec('10000.00'),
      branchId,
      imeiSerial: `${tag}-${ids.products.length}`,
    },
  });
  ids.products.push(p.id);
  return p.id;
}

async function contract(customerId: string, status: ContractStatus, extra: Partial<Prisma.ContractUncheckedCreateInput> = {}) {
  const productId = await product('PHONE_USED');
  const row = await prisma.contract.create({
    data: {
      contractNumber: `${tag}-${ids.contracts.length}`,
      customerId,
      productId,
      branchId,
      salespersonId: userId,
      planType: 'STORE_WITH_INTEREST',
      sellingPrice: dec('18000.00'),
      downPayment: dec('0.00'),
      interestRate: dec('0.0500'),
      totalMonths: 12,
      interestTotal: dec('6000.00'),
      financedAmount: dec('18000.00'),
      monthlyPayment: dec('1515.83'),
      status,
      deviceReceivedAt: daysAgo(2),
      shopWarrantyStartDate: daysAgo(2),
      shopWarrantyEndDate: new Date(daysAgo(2).getTime() + 60 * DAY),
      ...extra,
    },
  });
  ids.contracts.push(row.id);
  return row.id;
}

async function approvalFor(customerId: string, contractId: string) {
  const check = await prisma.creditCheck.create({
    data: { customerId, status: 'APPROVED', checkType: 'FULL', createdAt: daysAgo(4), contractId },
  });
  ids.checks.push(check.id);
  const a = await prisma.creditApproval.create({
    data: {
      creditCheckId: check.id,
      customerId,
      approvedById: userId,
      policyVersion: 'test',
      verifiedMonthlyIncome: 20000,
      livingExpenses: 8000,
      externalMonthlyDebt: 0,
      internalMonthlyDebt: 0,
      remainingIncome: 12000,
      maximumMonthlyPayment: 4000,
      approvedMonthlyPayment: 3000,
      salaryPayDay: 25,
      evidenceNotes: 'หมายเหตุลับของพนักงาน',
      sourceFinancialHash: `src-${tag}-${ids.approvals.length}`,
      customerFinancialHash: `cus-${tag}-${ids.approvals.length}`,
      commitments: [],
      usedByContractId: contractId,
      usedAt: daysAgo(3),
      createdAt: daysAgo(3),
    },
  });
  ids.approvals.push(a.id);
}

async function sale(customerId: string, saleType: SaleType, extra: Partial<Prisma.SaleUncheckedCreateInput> = {}) {
  const productId = await product('PHONE_USED');
  const row = await prisma.sale.create({
    data: {
      saleNumber: `${tag}-S${ids.sales.length}`,
      saleType,
      customerId,
      productId,
      branchId,
      salespersonId: userId,
      sellingPrice: dec('9900.00'),
      netAmount: dec('9900.00'),
      shopWarrantyStartDate: daysAgo(14),
      shopWarrantyEndDate: new Date(daysAgo(14).getTime() + 60 * DAY),
      ...extra,
    },
  });
  ids.sales.push(row.id);
  return row.id;
}

/** ทุกคีย์ (ลึกทุกชั้น) ของคำตอบ — ต้องอยู่ในรายการที่อนุญาตเท่านั้น */
function keysOf(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}
const ALLOWED_KEYS = new Set([
  'customer', 'name', 'contracts', 'purchases', 'warrantyTerms',
  'id', 'contractNumber', 'status', 'dunningStage', 'daysOverdue', 'product', 'sellingPrice', 'downPayment',
  'monthlyPayment', 'totalMonths', 'paidInstallments', 'totalOutstanding', 'createdAt', 'payments',
  'installmentNo', 'dueDate', 'amountDue', 'amountPaid', 'lateFee', 'paidDate', 'paymentMethod',
  'journey', 'credit', 'checkedAt', 'approvedAt', 'startedAt', 'finishedAt', 'finishKind', 'remainingInstallments', 'scheduledEndDate',
  'warranty', 'device', 'saleId', 'saleType', 'purchasedAt',
  'title', 'imeiSerial', 'shopWarrantyStartDate', 'shopWarrantyEndDate', 'shopWarrantyDays', 'shopWarrantyDaysLeft',
  'manufacturerWarrantyEndDate', 'manufacturerWarrantyDaysLeft', 'exchangeUntil', 'exchangeDaysLeft',
]);

beforeAll(async () => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
  userId = (await prisma.user.create({ data: { email: `${tag}@test.local`, password: 'x', name: `staff ${tag}`, role: 'OWNER' } })).id;
  branchId = (await prisma.branch.create({ data: { name: `${tag} สาขา` } })).id;
});

afterAll(async () => {
  await prisma.creditApproval.deleteMany({ where: { id: { in: ids.approvals } } });
  await prisma.creditCheck.deleteMany({ where: { id: { in: ids.checks } } });
  await prisma.sale.deleteMany({ where: { id: { in: ids.sales } } });
  await prisma.contract.deleteMany({ where: { id: { in: ids.contracts } } });
  await prisma.product.deleteMany({ where: { id: { in: ids.products } } });
  await prisma.customerLineLink.deleteMany({ where: { id: { in: ids.links } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

it('ผ่อนอยู่ + ผ่อนหมด + ปิดก่อนกำหนด + สัญญาเก่า · ยึด/บอกเลิกไม่แสดงทั้งสองหน้า · ไม่มีคีย์นอกรายการ', async () => {
  const a = await customerWithLine('ก');
  const active = await contract(a.id, 'ACTIVE');
  await approvalFor(a.id, active);
  await contract(a.id, 'COMPLETED');
  await contract(a.id, 'EARLY_PAYOFF');
  const legacy = await contract(a.id, 'ACTIVE', { legacyContractCode: `${tag}-legacy` });
  const repossessed = await contract(a.id, 'CLOSED_BAD_DEBT');
  const terminated = await contract(a.id, 'TERMINATED');

  const res = await service.findCustomerContractsFull(a.line);
  expect(res).not.toBeNull();
  const byId = new Map(res!.contracts.map((c) => [c.id, c]));
  expect(byId.has(repossessed)).toBe(false);
  expect(byId.has(terminated)).toBe(false);
  expect(byId.get(active)!.journey.credit).not.toBeNull();
  expect(byId.get(active)!.warranty).toMatchObject({ shopWarrantyDays: 60, exchangeDaysLeft: 5 });
  expect(byId.get(legacy)!.journey.credit).toBeNull();
  expect(res!.contracts.map((c) => c.journey.finishKind).sort()).toEqual(
    ['COMPLETED', 'EARLY_PAYOFF', null, null].sort(),
  );

  const leaked = [...keysOf(res)].filter((k) => !ALLOWED_KEYS.has(k));
  expect(leaked).toEqual([]);
  expect(JSON.stringify(res)).not.toContain('หมายเหตุลับของพนักงาน');

  const shopPage = await warranty.getMyWarranties(a.line);
  expect(shopPage.devices).toHaveLength(4); // ACTIVE · COMPLETED · EARLY_PAYOFF · legacy — ไม่มีเครื่องที่ถูกยึด/บอกเลิก
});

it('ซื้อสด/ไฟแนนซ์นอก ไม่มีสัญญา ⇒ contracts ว่าง purchases 2 ใบ · ใบยกเลิกไม่แสดง', async () => {
  const b = await customerWithLine('ข');
  await sale(b.id, 'CASH');
  await sale(b.id, 'EXTERNAL_FINANCE');
  await sale(b.id, 'CASH', { deletedAt: NOW });

  const res = await service.findCustomerContractsFull(b.line);
  expect(res!.contracts).toEqual([]);
  expect(res!.purchases.map((p) => p.saleType).sort()).toEqual(['CASH', 'EXTERNAL_FINANCE']);
  expect(res!.purchases[0].device.exchangeDaysLeft).toBeNull(); // ขายมา 14 วันแล้ว
  expect(res!.warrantyTerms.length).toBeGreaterThan(0);
});

it('ลูกค้า ก ไม่เห็นข้อมูลลูกค้า ข · LINE ที่ยังไม่ยืนยัน OTP ได้ null', async () => {
  const c = await customerWithLine('ค');
  const d = await customerWithLine('ง');
  await contract(d.id, 'ACTIVE');
  await sale(d.id, 'CASH');

  const res = await service.findCustomerContractsFull(c.line);
  expect(res!.contracts).toEqual([]);
  expect(res!.purchases).toEqual([]);
  await expect(service.findCustomerContractsFull(`U${tag}-unverified`)).resolves.toBeNull();
});
```

ถ้า `prisma.sale.create` ต้องการช่องบังคับอื่น (เช่น `paymentMethod`) ให้ดู `apps/api/prisma/seed.ts` ที่สร้างใบขาย แล้วเติมให้ครบ — ห้ามเดา

- [ ] **Step 10: รัน DB spec**

Run: `cd apps/api && DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts --runInBand`
Expected: PASS 3 tests

- [ ] **Step 11: tsc ของ API**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p tsconfig.json`
Expected: exit 0

- [ ] **Step 12: หยุด — ห้าม commit**

---

### Task 4: API — เปิดใบเสร็จขายสดจาก LINE ด้วยตั๋วครั้งเดียว

**Files:**
- Modify: `apps/api/src/modules/line-oa/services/liff-download-ticket.service.ts:5-7`
- Modify: `apps/api/src/modules/line-oa/liff-api.service.ts` (เมธอดใหม่ `assertOwnSaleReceipt` · ชนิดพารามิเตอร์ของ `resolveDownloadDocumentId`)
- Modify: `apps/api/src/modules/line-oa/liff-download.controller.ts`
- Modify: `apps/api/src/modules/line-oa/liff-download.controller.spec.ts`
- Modify: `apps/api/src/modules/line-oa/liff-download.http.spec.ts`
- Modify: `apps/api/src/modules/line-oa/liff-api.service.spec.ts` (เคส `assertOwnSaleReceipt`)
- Modify: `apps/api/src/modules/employee-access/access-policy.manifest.json` (บรรทัดถัดจาก 706)
- Modify: `.claude/rules/security.md` (bullet `line-oa/liff/contracts/:contractId/document + …`)

**Interfaces:**
- Consumes: `LiffDownloadTicketService` เดิม · `SaleReceiptPdfService.generate(saleId, null)` เดิม (actor null = ใบยกเลิกไม่พบ · ไม่ต่ออายุ token สาธารณะ) · `PURCHASE_SALE_WHERE` (Task 2)
- Produces:
  - `LIFF_DOWNLOAD_KINDS = ['contract-document', 'receipt', 'sale-receipt']`
  - `LiffApiService.assertOwnSaleReceipt(lineId: string, saleId: string): Promise<void>` — ไม่ใช่ใบของลูกค้าคนนี้ = `NotFoundException('ไม่พบใบเสร็จ')`
  - `GET /api/line-oa/liff/sales/:saleId/receipt?dl=<ตั๋ว>` → PDF

- [ ] **Step 1: เทสที่ล้มของ service** — เพิ่มใน `liff-api.service.spec.ts` (เติม mock `sale: { findFirst: jest.fn() }` ใน `prisma` ของ `beforeEach`)

```ts
  describe('assertOwnSaleReceipt (CRM ก้อน 2)', () => {
    it('ใบขายสดของลูกค้าคนนี้ ⇒ ผ่าน · where มีลูกค้า + ไม่ผูกสัญญา + ไม่ยกเลิก + ชนิดขายสด/ไฟแนนซ์นอก', async () => {
      prisma.customer.findFirst.mockResolvedValue({ id: 'cust1' });
      prisma.sale.findFirst.mockResolvedValue({ id: 'sale1' });
      await expect(service.assertOwnSaleReceipt('U_line', 'sale1')).resolves.toBeUndefined();
      expect(prisma.sale.findFirst.mock.calls[0][0].where).toEqual({
        id: 'sale1',
        customerId: 'cust1',
        contractId: null,
        deletedAt: null,
        saleType: { in: ['CASH', 'EXTERNAL_FINANCE'] },
      });
    });

    it('ไม่ใช่ใบของลูกค้าคนนี้ ⇒ 404 ไม่พบใบเสร็จ', async () => {
      prisma.customer.findFirst.mockResolvedValue({ id: 'cust1' });
      prisma.sale.findFirst.mockResolvedValue(null);
      await expect(service.assertOwnSaleReceipt('U_line', 'sale-x')).rejects.toThrow('ไม่พบใบเสร็จ');
    });
  });
```

ตรวจก่อนว่า `findCustomerByLineId` อ่านลูกค้าด้วย `prisma.customer.findFirst` (เคสเดิม `describe('findCustomerByLineId')`) — ถ้าใช้ query อื่นให้ mock ตามนั้น

- [ ] **Step 2: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/liff-api.service.spec.ts -t "assertOwnSaleReceipt"`
Expected: FAIL — `service.assertOwnSaleReceipt is not a function`

- [ ] **Step 3: เพิ่มชนิดเอกสาร** — `liff-download-ticket.service.ts` บรรทัด 5-7

```ts
/** เอกสารที่หน้า LIFF การเงินเปิดด้วยลิงก์ธรรมดา (`<a href>` แท็บใหม่ — แนบ header `X-Liff-Id-Token` ไม่ได้) ·
 * `sale-receipt` = ใบเสร็จขายสด/ไฟแนนซ์นอก (CRM ก้อน 2 — เรนเดอร์สดจาก `Sale` ไม่มีแถว EDocument) */
export const LIFF_DOWNLOAD_KINDS = ['contract-document', 'receipt', 'sale-receipt'] as const;
export type LiffDownloadKind = (typeof LIFF_DOWNLOAD_KINDS)[number];
/** ชนิดที่เปิดจากแถว EDocument (`resolveDownloadDocumentId`) */
export type LiffEDocumentKind = Exclude<LiffDownloadKind, 'sale-receipt'>;
```

- [ ] **Step 4: เมธอดใหม่ใน `LiffApiService`** — ใต้ `resolveDownloadDocumentId` · เปลี่ยนชนิดพารามิเตอร์ `kind` ของ `resolveDownloadDocumentId` เป็น `LiffEDocumentKind` (import จาก `./services/liff-download-ticket.service`)

```ts
  /**
   * ใบเสร็จขายสด/ไฟแนนซ์นอกของลูกค้าคนนี้ (CRM ก้อน 2) — ตรวจทั้งตอนออกตั๋วและตอนเปิด · ไม่ใช่ใบของเขา/ใบยกเลิก/ใบของสัญญาผ่อน = 404
   * ตัวตน = แถว OTP (`findCustomerByLineId`) เหมือนเอกสารอื่นของหน้า LIFF การเงิน
   */
  async assertOwnSaleReceipt(lineId: string, saleId: string): Promise<void> {
    const customer = await this.findCustomerByLineId(lineId);
    if (!customer) throw new NotFoundException('ไม่พบข้อมูลลูกค้า');
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, customerId: customer.id, ...PURCHASE_SALE_WHERE },
      select: { id: true },
    });
    if (!sale) throw new NotFoundException('ไม่พบใบเสร็จ');
  }
```

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/liff-api.service.spec.ts`
Expected: PASS

- [ ] **Step 5: เทสที่ล้มของ controller** — ใน `liff-download.controller.spec.ts`:
  - `liff` mock เพิ่ม `assertOwnSaleReceipt: jest.fn().mockResolvedValue(undefined)`
  - สร้าง controller ด้วย ModuleRef ปลอม: `const pdf = { generate: jest.fn().mockResolvedValue({ pdf: Buffer.from('%PDF'), saleNumber: 'S-1', voided: false }) }; const moduleRef = { get: jest.fn().mockReturnValue(pdf) };` แล้ว `new LiffDownloadController(liff as never, tickets as never, documents as never, moduleRef as never)`
  - `res` mock เพิ่ม `send: jest.fn()`, `status: jest.fn().mockReturnThis()`, `end: jest.fn()` (ถ้าเคสเดิมมีแล้วไม่ต้องซ้ำ)
  - เพิ่มเคส:

```ts
  describe('ใบเสร็จขายสด (CRM ก้อน 2)', () => {
    const SALE = '3f1c2b7a-5d4e-4c3b-9a8f-1e2d3c4b5a69';

    it('ออกตั๋ว: ตรวจว่าเป็นใบขายของ LINE นี้ (ไม่ใช่ EDocument)', async () => {
      await controller.issueDownloadTicket(req, { kind: 'sale-receipt', resourceId: SALE });
      expect(liff.assertOwnSaleReceipt).toHaveBeenCalledWith(LINE, SALE);
      expect(liff.resolveDownloadDocumentId).not.toHaveBeenCalled();
      expect(tickets.issue).toHaveBeenCalledWith(LINE, 'sale-receipt', SALE);
    });

    it('เปิด: ใช้ตั๋ว → ตรวจเจ้าของซ้ำ → เรนเดอร์แบบสาธารณะ (actor null) ส่ง PDF', async () => {
      tickets.consume.mockResolvedValue(LINE);
      await controller.downloadLiffSaleReceipt(getReq, res as never, SALE, 'T');
      expect(tickets.consume).toHaveBeenCalledWith('T', 'sale-receipt', SALE);
      expect(liff.assertOwnSaleReceipt).toHaveBeenCalledWith(LINE, SALE);
      expect(pdf.generate).toHaveBeenCalledWith(SALE, null);
      expect(res.set).toHaveBeenCalledWith(expect.objectContaining({ 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store' }));
      expect(res.send).toHaveBeenCalled();
    });

    it('ตั๋วใช้ไม่ได้ → 401 ข้อความเดิม ไม่เรนเดอร์', async () => {
      tickets.consume.mockResolvedValue(null);
      await expect(controller.downloadLiffSaleReceipt(getReq, res as never, SALE, 'bad')).rejects.toThrow(
        LIFF_DOWNLOAD_TICKET_INVALID_MESSAGE,
      );
      expect(pdf.generate).not.toHaveBeenCalled();
    });
  });
```

(ประกาศ `pdf` และ `moduleRef` ไว้ระดับ `describe` ด้วย `let` แล้วตั้งค่าใน `beforeEach` เพื่อให้เคสอ่านได้)

- [ ] **Step 6: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/liff-download.controller.spec.ts`
Expected: FAIL — `controller.downloadLiffSaleReceipt is not a function`

- [ ] **Step 7: แก้ `liff-download.controller.ts`**

7a. import เพิ่ม:

```ts
import { Optional, ServiceUnavailableException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { SaleReceiptPdfService } from '../sales/services/sale-receipt-pdf.service';
import { LiffEDocumentKind } from './services/liff-download-ticket.service';
```

(รวม `Optional`, `ServiceUnavailableException` เข้า import ของ `@nestjs/common` เดิม · `LiffEDocumentKind` เข้า import เดิมของไฟล์ ticket service)

7b. constructor:

```ts
  constructor(
    private readonly liffApiService: LiffApiService,
    private readonly tickets: LiffDownloadTicketService,
    private readonly documentsService: DocumentsService,
    // SalesModule import LineOaModule อยู่แล้ว (forwardRef) — ดึง service ใบเสร็จขายสดตอนใช้แทนการ import โมดูลวนกลับ
    // (แบบเดียวกับ VerificationService → RichMenuService) · ไม่มี = เปิดใบเสร็จขายสดไม่ได้ แต่เอกสารอื่นใช้ได้ตามเดิม
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}
```

7c. `issueDownloadTicket` เปลี่ยนบรรทัดตรวจเจ้าของ:

```ts
    if (dto.kind === 'sale-receipt') {
      await this.liffApiService.assertOwnSaleReceipt(lineId, dto.resourceId);
    } else {
      await this.liffApiService.resolveDownloadDocumentId(lineId, dto.kind, dto.resourceId);
    }
    return { ticket: await this.tickets.issue(lineId, dto.kind, dto.resourceId) };
```

7d. เส้นใหม่ ใต้ `downloadLiffReceipt`:

```ts
  /** CRM ก้อน 2 — ใบเสร็จขายสด/ไฟแนนซ์นอก · ตั๋วครั้งเดียวชนิด `sale-receipt` · HEAD = 405 ไม่แตะตั๋ว (กติกาเดียวกับเส้นอื่น) */
  @Get('liff/sales/:saleId/receipt')
  @Throttle({ short: { ttl: 60000, limit: 30 } })
  async downloadLiffSaleReceipt(
    @Req() req: Request,
    @Res() res: Response,
    @Param('saleId') saleId: string,
    @Query('dl') dl: string | undefined,
  ): Promise<void> {
    if (req.method !== 'GET') {
      res.status(405).set('Allow', 'GET').end();
      return;
    }
    const lineId = await this.tickets.consume(dl, 'sale-receipt', saleId);
    if (!lineId) throw new UnauthorizedException(LIFF_DOWNLOAD_TICKET_INVALID_MESSAGE);
    await this.liffApiService.assertOwnSaleReceipt(lineId, saleId);
    const receipts = this.resolveSaleReceiptPdf();
    if (!receipts) throw new ServiceUnavailableException('เปิดใบเสร็จไม่ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
    const { pdf, saleNumber } = await receipts.generate(saleId, null);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${encodeURIComponent(`ใบเสร็จ-${saleNumber}`)}.pdf"`,
      'Cache-Control': 'private, no-store',
      'Content-Length': pdf.length.toString(),
    });
    res.send(pdf);
  }

  private resolveSaleReceiptPdf(): SaleReceiptPdfService | null {
    if (!this.moduleRef) return null;
    try {
      return this.moduleRef.get(SaleReceiptPdfService, { strict: false });
    } catch {
      return null;
    }
  }
```

7e. เปลี่ยนชนิดพารามิเตอร์ `kind` ของเมธอด `stream` เป็น `LiffEDocumentKind`

- [ ] **Step 8: รันให้ผ่าน**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/liff-download.controller.spec.ts`
Expected: PASS

- [ ] **Step 9: HTTP spec — HEAD ไม่เผาตั๋วของเส้นใหม่** — ใน `liff-download.http.spec.ts`:
  - `liff` mock เพิ่ม `assertOwnSaleReceipt: jest.fn().mockResolvedValue(undefined)`
  - providers เพิ่ม `{ provide: SaleReceiptPdfService, useValue: { generate: jest.fn(async () => ({ pdf: Buffer.from(PDF), saleNumber: 'S-1', voided: false })) } }` (import จาก `../sales/services/sale-receipt-pdf.service`)
  - เพิ่ม `const SALE = '3f1c2b7a-5d4e-4c3b-9a8f-1e2d3c4b5a69';` และ `const saleUrl = (dl: string) => \`/api/line-oa/liff/sales/${SALE}/receipt?dl=${dl}\`;`
  - เพิ่มเคส:

```ts
  it('CRM ก้อน 2: HEAD บนเส้นใบเสร็จขายสด → 405 ไม่แตะตั๋ว · GET ต่อมาได้ PDF', async () => {
    const ticket = await tickets.issue(LINE, 'sale-receipt', SALE);
    const head = await request(app.getHttpServer()).head(saleUrl(ticket));
    expect(head.status).toBe(405);
    expect(rows.size).toBe(1);
    const get = await request(app.getHttpServer()).get(saleUrl(ticket)).buffer(true);
    expect(get.status).toBe(200);
    expect(get.headers['content-type']).toContain('application/pdf');
    expect(liff.assertOwnSaleReceipt).toHaveBeenCalledWith(LINE, SALE);
  });
```

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/liff-download.http.spec.ts`
Expected: PASS ทั้งหมด

- [ ] **Step 10: รายการใน access manifest** — คำนวณ surface (Windows: สคริปต์ตรวจทั้งไฟล์ใช้ไม่ได้ ให้คำนวณเฉพาะเส้นนี้)

Run (จากราก repo):
```bash
node --input-type=module -e "import crypto from 'node:crypto'; import { inventory } from './tools/lib/access-entrypoints.mjs'; const e = inventory().find((x) => x.controller === 'LiffDownloadController' && x.method === 'downloadLiffSaleReceipt'); const keep = /^(Controller|WebSocketGateway|UseGuards|Roles|Public|Entity|RequireAudience|AccessPolicy|Get|Post|Put|Patch|Delete|Head|Options|All|Sse|SubscribeMessage)\(/; console.log(crypto.createHash('sha256').update(JSON.stringify([...e.classDecorators, ...e.decorators].filter((d) => keep.test(d)))).digest('hex').slice(0, 20));"
```
Expected: สตริง hex 20 ตัว · ตรวจเส้นเดิมด้วยคำสั่งเดียวกัน (`downloadLiffReceipt`) ต้องได้ `f6835d9cd5c860c792b5` ตรงกับ manifest — ไม่ตรง = สูตรผิด หยุดแล้วรายงาน

เพิ่มบรรทัดใต้ `LiffDownloadController.downloadLiffReceipt` (เรียงตามตัวอักษรของคีย์):

```json
  "LiffDownloadController.downloadLiffSaleReceipt": {"classification":"public","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/line-oa/liff-download.controller.ts","transport":"Get('liff/sales/:saleId/receipt')","surface":"<ค่าที่คำนวณได้>","resolution":"none"},
```

ตรวจว่า surface ของ `issueDownloadTicket` / `downloadLiffReceipt` / `getLiffContractDocument` ไม่เปลี่ยน (decorator เดิม) ด้วยคำสั่งเดียวกัน

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/employee-access --testPathIgnorePatterns "\.db\.spec" "\.integration\.spec"`
Expected: PASS (เทส manifest ของโมดูลนี้)

- [ ] **Step 11: `.claude/rules/security.md`** — ใน bullet ที่ขึ้นต้น `` `line-oa/liff/contracts/:contractId/document` + `line-oa/liff/receipts/:receiptId/download` `` เพิ่มเส้นที่สามต่อท้ายรายการเส้น:

```text
+ `line-oa/liff/sales/:saleId/receipt` (CRM ก้อน 2 · 2026-11-29 — ใบเสร็จขายสด/ไฟแนนซ์นอก ตั๋วชนิด `sale-receipt` · ตรวจเจ้าของด้วย `assertOwnSaleReceipt` ทั้งตอนออกตั๋วและตอนเปิด · เรนเดอร์ `SaleReceiptPdfService.generate(saleId, null)` = ใบยกเลิกไม่พบ ไม่ต่ออายุลิงก์สาธารณะ)
```

- [ ] **Step 12: ตรวจว่าแอปยังบูตได้** — `SalesModule` import `LineOaModule` (forwardRef) และตอนนี้ไฟล์ controller ของ LINE import คลาส `SaleReceiptPdfService` ⇒ ตรวจว่าไม่มี import วนระดับไฟล์ที่ทำให้คลาสเป็น `undefined`:

Run: `cd apps/api && grep -rn "line-oa" src/modules/sales/services/sale-receipt-pdf.service.ts src/modules/sales/services/sale-receipt-html.ts src/modules/sales/services/sale-receipt-token.service.ts`
Expected: ไม่พบ (ไฟล์ใบเสร็จไม่ import อะไรจาก line-oa) — ถ้าพบ ให้หยุดแล้วรายงาน ห้ามแก้เอง

- [ ] **Step 13: หยุด — ห้าม commit**

---

### Task 5: เว็บ — การ์ด "สถานะของคุณ"

**Files:**
- Create: `apps/web/src/pages/liff/components/contract-journey.ts`
- Create: `apps/web/src/pages/liff/components/contract-journey.test.ts`
- Create: `apps/web/src/pages/liff/components/LiffJourneyCard.tsx`
- Create: `apps/web/src/pages/liff/components/LiffJourneyCard.test.tsx`

**Interfaces:**
- Consumes: `LiffContractJourney` (Task 1) · `formatDateMedium` จาก `@/utils/formatters`
- Produces:
  - `type JourneyStepState = 'done' | 'current' | 'upcoming'`
  - `interface JourneyStep { key: 'CREDIT_CHECK' | 'CREDIT_APPROVED' | 'INSTALLING' | 'FINISHED'; label: string; state: JourneyStepState; caption: string }`
  - `journeySteps(j: LiffContractJourney, fmt: (iso: string) => string): JourneyStep[]`
  - `journeyProgressIndex(steps: JourneyStep[]): number`
  - `journeyFootnote(j: LiffContractJourney, totalMonths: number, fmt: (iso: string) => string): string | null`
  - `<LiffJourneyCard journey={LiffContractJourney} totalMonths={number} />`

- [ ] **Step 1: เทสที่ล้ม** — `contract-journey.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import type { LiffContractJourney } from '@installment/shared';
import { journeyFootnote, journeyProgressIndex, journeySteps } from './contract-journey';

const fmt = (iso: string) => iso.slice(0, 10);
const active: LiffContractJourney = {
  credit: { checkedAt: '2026-11-25T05:00:00.000Z', approvedAt: '2026-11-26T05:00:00.000Z' },
  startedAt: '2026-11-27T03:00:00.000Z',
  finishedAt: null,
  finishKind: null,
  remainingInstallments: 12,
  scheduledEndDate: '2027-11-27T05:00:00.000Z',
};

describe('journeySteps', () => {
  it('ผ่อนอยู่ = 4 จุด · สองจุดแรกผ่านแล้วพร้อมวันที่ · กำลังผ่อน = ตอนนี้ · ผ่อนหมด = อีก N งวด', () => {
    const steps = journeySteps(active, fmt);
    expect(steps.map((s) => [s.label, s.state, s.caption])).toEqual([
      ['เช็คเครดิต', 'done', '2026-11-25'],
      ['เครดิตผ่าน', 'done', '2026-11-26'],
      ['กำลังผ่อน', 'current', 'ตอนนี้'],
      ['ผ่อนหมด', 'upcoming', 'อีก 12 งวด'],
    ]);
    expect(journeyProgressIndex(steps)).toBe(2);
  });

  it('สัญญาเก่าไม่มีใบอนุมัติ ⇒ เริ่มที่กำลังผ่อน (2 จุด)', () => {
    const steps = journeySteps({ ...active, credit: null, remainingInstallments: 3 }, fmt);
    expect(steps.map((s) => s.label)).toEqual(['กำลังผ่อน', 'ผ่อนหมด']);
    expect(journeyProgressIndex(steps)).toBe(0);
  });

  it('ผ่อนหมด ⇒ ทุกจุดผ่านแล้ว · จุดสุดท้ายมีวันที่ · ปิดก่อนกำหนดใช้คำว่า ปิดยอดแล้ว', () => {
    const done = { ...active, finishKind: 'COMPLETED' as const, finishedAt: '2027-11-10T05:00:00.000Z', remainingInstallments: 0 };
    const steps = journeySteps(done, fmt);
    expect(steps.every((s) => s.state === 'done')).toBe(true);
    expect(steps[2].caption).toBe('2026-11-27');
    expect(steps[3]).toMatchObject({ label: 'ผ่อนหมด', caption: '2027-11-10' });
    expect(journeyProgressIndex(steps)).toBe(3);
    expect(journeySteps({ ...done, finishKind: 'EARLY_PAYOFF' }, fmt)[3].label).toBe('ปิดยอดแล้ว');
  });
});

describe('journeyFootnote', () => {
  it('ผ่อนอยู่ ⇒ วันผ่อนหมดตามตาราง · ผ่อนหมด ⇒ กรรมสิทธิ์ · ไม่มีงวด ⇒ null', () => {
    expect(journeyFootnote(active, 12, fmt)).toBe('ชำระตรงตามกำหนด จะผ่อนหมดวันที่ 2027-11-27');
    expect(journeyFootnote({ ...active, finishKind: 'COMPLETED' }, 12, fmt)).toBe(
      'ผ่อนครบ 12 งวดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ',
    );
    expect(journeyFootnote({ ...active, finishKind: 'EARLY_PAYOFF' }, 12, fmt)).toBe(
      'ปิดยอดก่อนกำหนดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ',
    );
    expect(journeyFootnote({ ...active, scheduledEndDate: null }, 12, fmt)).toBeNull();
  });
});
```

- [ ] **Step 2: รันให้ล้ม**

Run: `cd apps/web && npx vitest run src/pages/liff/components/contract-journey.test.ts`
Expected: FAIL — ไม่พบโมดูล

- [ ] **Step 3: สร้าง `contract-journey.ts`**

```ts
import type { LiffContractJourney } from '@installment/shared';

export type JourneyStepState = 'done' | 'current' | 'upcoming';

export interface JourneyStep {
  key: 'CREDIT_CHECK' | 'CREDIT_APPROVED' | 'INSTALLING' | 'FINISHED';
  label: string;
  state: JourneyStepState;
  caption: string;
}

/** แถบ "สถานะของคุณ" (CRM ก้อน 2 · แบบหน้าจอที่เจ้าของอนุมัติ 29 พ.ย.) — สัญญาเก่าไม่มีใบอนุมัติเริ่มที่ "กำลังผ่อน" */
export function journeySteps(j: LiffContractJourney, fmt: (iso: string) => string): JourneyStep[] {
  const steps: JourneyStep[] = [];
  if (j.credit) {
    steps.push({ key: 'CREDIT_CHECK', label: 'เช็คเครดิต', state: 'done', caption: fmt(j.credit.checkedAt) });
    steps.push({ key: 'CREDIT_APPROVED', label: 'เครดิตผ่าน', state: 'done', caption: fmt(j.credit.approvedAt) });
  }
  if (j.finishKind) {
    steps.push({ key: 'INSTALLING', label: 'กำลังผ่อน', state: 'done', caption: fmt(j.startedAt) });
    steps.push({
      key: 'FINISHED',
      label: j.finishKind === 'EARLY_PAYOFF' ? 'ปิดยอดแล้ว' : 'ผ่อนหมด',
      state: 'done',
      caption: j.finishedAt ? fmt(j.finishedAt) : '',
    });
  } else {
    steps.push({ key: 'INSTALLING', label: 'กำลังผ่อน', state: 'current', caption: 'ตอนนี้' });
    steps.push({ key: 'FINISHED', label: 'ผ่อนหมด', state: 'upcoming', caption: `อีก ${j.remainingInstallments} งวด` });
  }
  return steps;
}

/** จุดที่เส้นสีเขียวไปถึง — จุดปัจจุบัน หรือจุดสุดท้ายเมื่อผ่านหมดแล้ว */
export function journeyProgressIndex(steps: JourneyStep[]): number {
  const current = steps.findIndex((s) => s.state === 'current');
  return current >= 0 ? current : steps.length - 1;
}

export function journeyFootnote(
  j: LiffContractJourney,
  totalMonths: number,
  fmt: (iso: string) => string,
): string | null {
  if (j.finishKind === 'COMPLETED') return `ผ่อนครบ ${totalMonths} งวดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ`;
  if (j.finishKind === 'EARLY_PAYOFF') return 'ปิดยอดก่อนกำหนดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ';
  if (j.scheduledEndDate) return `ชำระตรงตามกำหนด จะผ่อนหมดวันที่ ${fmt(j.scheduledEndDate)}`;
  return null;
}
```

Run: `cd apps/web && npx vitest run src/pages/liff/components/contract-journey.test.ts`
Expected: PASS 4 tests

- [ ] **Step 4: เทสที่ล้มของการ์ด** — `LiffJourneyCard.test.tsx`

```tsx
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { LiffContractJourney } from '@installment/shared';
import LiffJourneyCard from './LiffJourneyCard';

const journey: LiffContractJourney = {
  credit: { checkedAt: '2026-11-25T05:00:00.000Z', approvedAt: '2026-11-26T05:00:00.000Z' },
  startedAt: '2026-11-27T05:00:00.000Z',
  finishedAt: null,
  finishKind: null,
  remainingInstallments: 12,
  scheduledEndDate: '2027-11-27T05:00:00.000Z',
};

describe('LiffJourneyCard', () => {
  it('หัวข้อ + รายการลำดับ 4 จุด · จุดปัจจุบันมี aria-current="step" · บรรทัดล่างบอกวันผ่อนหมด', () => {
    render(<LiffJourneyCard journey={journey} totalMonths={12} />);
    const card = screen.getByRole('region', { name: 'สถานะของคุณ' });
    const items = within(card).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[2]).toHaveAttribute('aria-current', 'step');
    expect(items[2]).toHaveTextContent('กำลังผ่อน');
    expect(items[2]).toHaveTextContent('ตอนนี้');
    expect(items[3]).toHaveTextContent('อีก 12 งวด');
    expect(card).toHaveTextContent(/ชำระตรงตามกำหนด จะผ่อนหมดวันที่ 27 พ\.ย\. 25(69|70)/);
  });

  it('สัญญาเก่า = 2 จุด', () => {
    render(<LiffJourneyCard journey={{ ...journey, credit: null }} totalMonths={10} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
```

(ปีในวันที่ขึ้นกับค่าตั้ง พ.ศ./ค.ศ. ของ `formatDateMedium` — ใช้ regex แบบข้างบน)

- [ ] **Step 5: รันให้ล้ม**

Run: `cd apps/web && npx vitest run src/pages/liff/components/LiffJourneyCard.test.tsx`
Expected: FAIL — ไม่พบโมดูล

- [ ] **Step 6: สร้าง `LiffJourneyCard.tsx`**

```tsx
import { CalendarDays, Check, ShieldCheck } from 'lucide-react';
import type { LiffContractJourney } from '@installment/shared';
import { formatDateMedium } from '@/utils/formatters';
import { journeyFootnote, journeyProgressIndex, journeySteps } from './contract-journey';

interface Props {
  journey: LiffContractJourney;
  totalMonths: number;
}

/** การ์ด "สถานะของคุณ" (CRM ก้อน 2) — ไม่มีคะแนน/วงเงิน/เหตุผลของเครดิต (คำตัดสินเจ้าของข้อ 2) */
export default function LiffJourneyCard({ journey, totalMonths }: Props) {
  const steps = journeySteps(journey, formatDateMedium);
  const n = steps.length;
  const reached = journeyProgressIndex(steps);
  const footnote = journeyFootnote(journey, totalMonths, formatDateMedium);
  const FootIcon = journey.finishKind ? ShieldCheck : CalendarDays;

  return (
    <section
      aria-labelledby="liff-journey-title"
      className="rounded-[22px] border border-border/50 bg-card px-3.5 pb-3.5 pt-4 shadow-sm space-y-3.5"
    >
      <h2 id="liff-journey-title" className="mx-1.5 text-sm font-semibold leading-snug text-foreground">
        สถานะของคุณ
      </h2>
      <div className="relative">
        <div
          aria-hidden="true"
          className="absolute top-[13px] h-0.5 bg-border"
          style={{ left: `${50 / n}%`, right: `${50 / n}%` }}
        />
        <div
          aria-hidden="true"
          className="absolute top-[13px] h-0.5 bg-primary"
          style={{ left: `${50 / n}%`, width: `${(reached / n) * 100}%` }}
        />
        <ol className="relative grid gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {steps.map((s, i) => {
            const isMarked = i === reached;
            return (
              <li
                key={s.key}
                aria-current={isMarked ? 'step' : undefined}
                className="flex flex-col items-center gap-1 text-center"
              >
                {s.state === 'done' ? (
                  <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Check className="size-[15px]" strokeWidth={3} aria-hidden="true" />
                  </span>
                ) : s.state === 'current' ? (
                  <span className="grid size-7 place-items-center rounded-full border-[3px] border-primary bg-card">
                    <span className="size-2.5 rounded-full bg-primary" />
                  </span>
                ) : (
                  <span className="size-7 rounded-full border-2 border-muted-foreground bg-card" />
                )}
                <span
                  className={`text-xs leading-snug ${
                    isMarked ? 'font-bold text-primary' : s.state === 'upcoming' ? 'font-semibold text-muted-foreground' : 'font-semibold text-foreground'
                  }`}
                >
                  {s.label}
                </span>
                {s.caption && (
                  <span className={`text-[11.5px] leading-snug ${isMarked ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>
                    {s.caption}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      {footnote && (
        <p className="mx-1.5 flex items-center gap-2 border-t border-border/60 pt-3 text-[13px] leading-snug text-muted-foreground">
          <FootIcon className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
          <span>{footnote}</span>
        </p>
      )}
    </section>
  );
}
```

Run: `cd apps/web && npx vitest run src/pages/liff/components/LiffJourneyCard.test.tsx src/pages/liff/components/contract-journey.test.ts`
Expected: PASS ทั้งหมด

- [ ] **Step 7: หยุด — ห้าม commit**

---

### Task 6: เว็บ — การ์ดประกัน + แถบเวลา + หน้าต่างเงื่อนไข + ปุ่มใบเสร็จขายสด

**Files:**
- Modify: `apps/web/src/lib/liff-download.ts:6-11` + `apps/web/src/lib/liff-download.test.ts` (เคส path ใหม่)
- Create: `apps/web/src/pages/liff/components/warranty-timeline.ts` + `warranty-timeline.test.ts`
- Create: `apps/web/src/pages/liff/components/WarrantyTermsSheet.tsx`
- Create: `apps/web/src/pages/liff/components/LiffWarrantyCard.tsx` + `LiffWarrantyCard.test.tsx`

**Interfaces:**
- Consumes: `LiffDeviceWarranty` (Task 1) · `Sheet*` จาก `@/components/ui/sheet` · `Button` จาก `@/components/ui/button` · `formatDateMedium`
- Produces:
  - `LiffDownloadKind` เพิ่ม `'sale-receipt'` (path `/api/line-oa/liff/sales/:id/receipt`)
  - `bkkDayIndex(fromIso: string, to: Date): number` · `warrantyTimeline(d: LiffDeviceWarranty, now?: Date): WarrantyTimeline | null` · `interface WarrantyTimeline { exchangePct: number; todayPct: number; exchangePassed: boolean }`
  - `<WarrantyTermsSheet open onOpenChange device terms />`
  - `<LiffWarrantyCard device terms purchase?={ saleId: string; saleType: 'CASH' | 'EXTERNAL_FINANCE' } />`

- [ ] **Step 1: ชนิดดาวน์โหลดใหม่** — `liff-download.ts`

```ts
/** เอกสารที่หน้า LIFF การเงินเปิดเป็นแท็บใหม่ — ต้องตรงกับ `LIFF_DOWNLOAD_KINDS` ฝั่ง API */
export type LiffDownloadKind = 'contract-document' | 'receipt' | 'sale-receipt';

const PATHS: Record<LiffDownloadKind, (id: string) => string> = {
  'contract-document': (id) => `/api/line-oa/liff/contracts/${encodeURIComponent(id)}/document`,
  receipt: (id) => `/api/line-oa/liff/receipts/${encodeURIComponent(id)}/download`,
  'sale-receipt': (id) => `/api/line-oa/liff/sales/${encodeURIComponent(id)}/receipt`,
};
```

เพิ่มเคสใน `liff-download.test.ts`: `expect(liffDownloadPath('sale-receipt', 's1')).toBe('/api/line-oa/liff/sales/s1/receipt');`

Run: `cd apps/web && npx vitest run src/lib/liff-download.test.ts`
Expected: PASS

- [ ] **Step 2: เทสที่ล้มของแถบเวลา** — `warranty-timeline.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import type { LiffDeviceWarranty } from '@installment/shared';
import { bkkDayIndex, warrantyTimeline } from './warranty-timeline';

const NOW = new Date('2026-11-29T05:00:00.000Z'); // 29 พ.ย. 12:00 น. ไทย
const device: LiffDeviceWarranty = {
  title: 'Apple iPhone 13 128GB',
  imeiSerial: '356789104523781',
  purchasedAt: '2026-11-27T03:00:00.000Z',
  shopWarrantyStartDate: '2026-11-27T03:00:00.000Z',
  shopWarrantyEndDate: '2027-01-26T03:00:00.000Z',
  shopWarrantyDays: 60,
  shopWarrantyDaysLeft: 58,
  manufacturerWarrantyEndDate: null,
  manufacturerWarrantyDaysLeft: null,
  exchangeUntil: '2026-12-02T17:00:00.000Z',
  exchangeDaysLeft: 5,
  status: 'IN_SHOP_WARRANTY',
};

describe('bkkDayIndex', () => {
  it('นับวันตามปฏิทินไทย ไม่ขึ้นกับเวลาในวัน', () => {
    expect(bkkDayIndex('2026-11-27T16:30:00.000Z', NOW)).toBe(1); // 27 พ.ย. 23:30 น. ไทย = 28 พ.ย.
    expect(bkkDayIndex('2026-11-27T03:00:00.000Z', NOW)).toBe(2);
  });
});

describe('warrantyTimeline', () => {
  it('ตัวเลขทองกระดาน Main: ช่วงเปลี่ยนเครื่อง 7/60 · วันนี้ 2/60', () => {
    const t = warrantyTimeline(device, NOW)!;
    expect(t.exchangePct).toBeCloseTo(11.67, 1);
    expect(t.todayPct).toBeCloseTo(3.33, 1);
    expect(t.exchangePassed).toBe(false);
  });

  it('พ้นช่วงเปลี่ยนเครื่องแล้ว ⇒ exchangePassed', () => {
    const t = warrantyTimeline({ ...device, exchangeDaysLeft: null }, new Date('2026-12-11T05:00:00.000Z'))!;
    expect(t.exchangePassed).toBe(true);
    expect(t.todayPct).toBeCloseTo(23.33, 1);
  });

  it('เครื่องไม่มีสิทธิ์เปลี่ยน ⇒ ไม่มีช่วงเปลี่ยน (0%)', () => {
    expect(warrantyTimeline({ ...device, exchangeUntil: null, exchangeDaysLeft: null }, NOW)!.exchangePct).toBe(0);
  });

  it('ประกันร้านหมดแล้ว / ไม่มีประกันร้าน ⇒ ไม่มีแถบ (null)', () => {
    expect(warrantyTimeline({ ...device, status: 'EXPIRED' }, NOW)).toBeNull();
    expect(warrantyTimeline({ ...device, shopWarrantyEndDate: null, status: 'IN_MANUFACTURER' }, NOW)).toBeNull();
    expect(warrantyTimeline({ ...device, shopWarrantyStartDate: null }, NOW)).toBeNull();
  });
});
```

- [ ] **Step 3: รันให้ล้ม**

Run: `cd apps/web && npx vitest run src/pages/liff/components/warranty-timeline.test.ts`
Expected: FAIL — ไม่พบโมดูล

- [ ] **Step 4: สร้าง `warranty-timeline.ts`**

```ts
import type { LiffDeviceWarranty } from '@installment/shared';

const bkkDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const bkkMidnight = (d: Date) => new Date(`${bkkDate.format(d)}T00:00:00+07:00`).getTime();

/** จำนวนวันปฏิทินไทยจาก `fromIso` ถึง `to` (ไม่ขึ้นกับ TZ ของเครื่องลูกค้า) */
export function bkkDayIndex(fromIso: string, to: Date): number {
  return Math.round((bkkMidnight(to) - bkkMidnight(new Date(fromIso))) / 86_400_000);
}

export interface WarrantyTimeline {
  /** ความกว้างของช่วงเปลี่ยนเครื่อง (% ของประกันร้าน) · 0 = เครื่องนี้ไม่มีสิทธิ์เปลี่ยน */
  exchangePct: number;
  /** ตำแหน่งขีด "วันนี้" */
  todayPct: number;
  exchangePassed: boolean;
}

const clamp = (v: number) => Math.min(100, Math.max(0, v));

/** แถบเวลาประกันร้าน (CRM ก้อน 2) — แสดงเฉพาะเครื่องที่ยังอยู่ในประกันร้าน */
export function warrantyTimeline(d: LiffDeviceWarranty, now: Date = new Date()): WarrantyTimeline | null {
  if (d.status !== 'IN_SHOP_WARRANTY' || !d.shopWarrantyStartDate || !d.shopWarrantyEndDate) return null;
  const total = bkkDayIndex(d.shopWarrantyStartDate, new Date(d.shopWarrantyEndDate));
  if (total <= 0) return null;
  const exchangeDays = d.exchangeUntil ? bkkDayIndex(d.shopWarrantyStartDate, new Date(d.exchangeUntil)) + 1 : 0;
  return {
    exchangePct: clamp((exchangeDays / total) * 100),
    todayPct: clamp((bkkDayIndex(d.shopWarrantyStartDate, now) / total) * 100),
    exchangePassed: !!d.exchangeUntil && d.exchangeDaysLeft === null,
  };
}
```

Run: `cd apps/web && npx vitest run src/pages/liff/components/warranty-timeline.test.ts`
Expected: PASS 5 tests

- [ ] **Step 5: สร้าง `WarrantyTermsSheet.tsx`**

```tsx
import { Info } from 'lucide-react';
import type { LiffDeviceWarranty } from '@installment/shared';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatDateMedium } from '@/utils/formatters';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  device: LiffDeviceWarranty;
  /** ข้อความเงื่อนไขชุดเดียวกับใบเสร็จขายสด (API แตกเป็นบรรทัดแล้ว) */
  terms: string[];
}

/** หน้าต่าง "เงื่อนไขประกันร้าน" (CRM ก้อน 2 · แบบหน้าจอกระดาน TermsSheet) */
export default function WarrantyTermsSheet({ open, onOpenChange, device, terms }: Props) {
  const start = device.shopWarrantyStartDate ?? device.purchasedAt;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[85vh] overflow-y-auto overscroll-contain rounded-t-3xl px-5 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="text-lg font-bold leading-snug">เงื่อนไขประกันร้าน</SheetTitle>
          <SheetDescription className="leading-snug">
            {device.title}
            {start ? ` · รับเครื่อง ${formatDateMedium(start)}` : ''}
          </SheetDescription>
        </SheetHeader>

        <ol className="space-y-3">
          {terms.map((line) => (
            <li key={line} className="flex items-start gap-2.5 text-[14.5px] leading-snug text-foreground">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <Info className="size-3.5" strokeWidth={2} aria-hidden="true" />
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ol>

        {(device.exchangeDaysLeft !== null || device.shopWarrantyEndDate) && (
          <div className="space-y-1.5 rounded-2xl border border-border/60 bg-muted/40 px-3.5 py-3 text-sm leading-snug">
            <div className="text-xs font-semibold text-muted-foreground">ของเครื่องนี้</div>
            {device.exchangeDaysLeft !== null && device.exchangeUntil && (
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">เปลี่ยนเครื่องได้ถึง</span>
                <span className="text-right font-semibold">{formatDateMedium(device.exchangeUntil)}</span>
              </div>
            )}
            {device.shopWarrantyEndDate && (
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">ซ่อมตามประกันร้านถึง</span>
                <span className="text-right font-semibold">{formatDateMedium(device.shopWarrantyEndDate)}</span>
              </div>
            )}
          </div>
        )}

        <p className="text-[13px] leading-snug text-muted-foreground">
          เครื่องมีปัญหา แจ้งเจ้าหน้าที่ทางแชทนี้ หรือโทรหาสาขา
        </p>

        <SheetClose asChild>
          <Button variant="primary" size="lg" className="w-full">
            เข้าใจแล้ว
          </Button>
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}
```

- [ ] **Step 6: เทสที่ล้มของการ์ดประกัน** — `LiffWarrantyCard.test.tsx`

```tsx
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { LiffDeviceWarranty } from '@installment/shared';
import LiffWarrantyCard from './LiffWarrantyCard';

vi.mock('@/lib/liff-download', () => ({
  liffDownloadPath: (kind: string, id: string) => `/dl/${kind}/${id}`,
  onLiffDownloadClick: () => vi.fn(),
}));

const base: LiffDeviceWarranty = {
  title: 'Apple iPhone 13 128GB',
  imeiSerial: '356789104523781',
  purchasedAt: '2026-11-27T05:00:00.000Z',
  shopWarrantyStartDate: '2026-11-27T05:00:00.000Z',
  shopWarrantyEndDate: '2027-01-26T05:00:00.000Z',
  shopWarrantyDays: 60,
  shopWarrantyDaysLeft: 58,
  manufacturerWarrantyEndDate: null,
  manufacturerWarrantyDaysLeft: null,
  exchangeUntil: '2026-12-02T17:00:00.000Z',
  exchangeDaysLeft: 5,
  status: 'IN_SHOP_WARRANTY',
};
const TERMS = ['ตำหนิจากการผลิตภายใน 7 วัน', 'ไม่รวมตก น้ำเข้า จอแตก'];

describe('LiffWarrantyCard', () => {
  it('ช่วง 7 วันแรก: ป้าย + กล่องช่วงเปลี่ยนเครื่อง + IMEI ไม่ให้แปล + แถบเวลา', () => {
    render(<LiffWarrantyCard device={base} terms={TERMS} />);
    const card = screen.getByRole('region', { name: base.title });
    expect(within(card).getByText('อยู่ในประกันร้าน')).toBeInTheDocument();
    expect(within(card).getByText('ช่วงเปลี่ยนเครื่อง เหลืออีก 5 วัน')).toBeInTheDocument();
    expect(within(card).getByText(/IMEI 356789104523781/)).toHaveAttribute('translate', 'no');
    expect(within(card).getByRole('img', { name: /ประกันร้าน 60 วัน/ })).toBeInTheDocument();
    expect(within(card).getByText('ประกันร้าน 60 วัน')).toBeInTheDocument();
    expect(within(card).getByText('เหลือ 58 วัน')).toBeInTheDocument();
  });

  it('กดดูเงื่อนไข ⇒ หน้าต่างแสดงทุกบรรทัด', () => {
    render(<LiffWarrantyCard device={base} terms={TERMS} />);
    fireEvent.click(screen.getByRole('button', { name: 'ดูเงื่อนไขประกัน' }));
    const dialog = screen.getByRole('dialog', { name: 'เงื่อนไขประกันร้าน' });
    for (const line of TERMS) expect(within(dialog).getByText(line)).toBeInTheDocument();
  });

  it('พ้น 7 วัน ⇒ ไม่มีกล่องช่วงเปลี่ยนเครื่อง', () => {
    render(<LiffWarrantyCard device={{ ...base, exchangeDaysLeft: null }} terms={TERMS} />);
    expect(screen.queryByText(/ช่วงเปลี่ยนเครื่อง เหลืออีก/)).not.toBeInTheDocument();
  });

  it('เครื่องใหม่ซื้อผ่านไฟแนนซ์นอก ⇒ ไม่มีปุ่มเงื่อนไขประกันร้าน · มีหมายเหตุค่างวด · มีปุ่มดูใบเสร็จ', () => {
    const fresh: LiffDeviceWarranty = {
      ...base,
      shopWarrantyStartDate: null,
      shopWarrantyEndDate: null,
      shopWarrantyDays: null,
      shopWarrantyDaysLeft: null,
      manufacturerWarrantyEndDate: '2027-09-01T05:00:00.000Z',
      manufacturerWarrantyDaysLeft: 276,
      exchangeUntil: null,
      exchangeDaysLeft: null,
      status: 'IN_MANUFACTURER',
    };
    render(<LiffWarrantyCard device={fresh} terms={TERMS} purchase={{ saleId: 's1', saleType: 'EXTERNAL_FINANCE' }} />);
    expect(screen.getByText('อยู่ในประกันศูนย์')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ดูเงื่อนไขประกัน' })).not.toBeInTheDocument();
    expect(screen.getByText(/ค่างวดของเครื่องนี้ชำระกับบริษัทไฟแนนซ์/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ดูใบเสร็จ/ })).toHaveAttribute('href', '/dl/sale-receipt/s1');
  });

  it('หมดประกันแล้ว ⇒ ป้ายหมดประกัน ไม่มีแถบเวลา', () => {
    render(
      <LiffWarrantyCard
        device={{ ...base, status: 'EXPIRED', shopWarrantyDaysLeft: null, exchangeDaysLeft: null }}
        terms={TERMS}
      />,
    );
    expect(screen.getByText('หมดประกันแล้ว')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /ประกันร้าน 60 วัน/ })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 7: รันให้ล้ม**

Run: `cd apps/web && npx vitest run src/pages/liff/components/LiffWarrantyCard.test.tsx`
Expected: FAIL — ไม่พบโมดูล

- [ ] **Step 8: สร้าง `LiffWarrantyCard.tsx`**

```tsx
import { useState, type ReactNode } from 'react';
import { FileText, RefreshCw, Shield, ShieldCheck, ShieldOff } from 'lucide-react';
import type { LiffDeviceWarranty } from '@installment/shared';
import { formatDateMedium } from '@/utils/formatters';
import { liffDownloadPath, onLiffDownloadClick } from '@/lib/liff-download';
import { warrantyTimeline } from './warranty-timeline';
import WarrantyTermsSheet from './WarrantyTermsSheet';

interface Props {
  device: LiffDeviceWarranty;
  terms: string[];
  /** เครื่องที่ซื้อสด/ไฟแนนซ์นอก — แสดงแถวการซื้อ + ปุ่มดูใบเสร็จ */
  purchase?: { saleId: string; saleType: 'CASH' | 'EXTERNAL_FINANCE' };
}

const BADGE: Record<LiffDeviceWarranty['status'], { label: string; Icon: typeof Shield; className: string }> = {
  IN_SHOP_WARRANTY: { label: 'อยู่ในประกันร้าน', Icon: ShieldCheck, className: 'border-primary/30 bg-primary/10 text-primary' },
  IN_MANUFACTURER: { label: 'อยู่ในประกันศูนย์', Icon: Shield, className: 'border-border bg-muted text-foreground' },
  EXPIRED: { label: 'หมดประกันแล้ว', Icon: ShieldOff, className: 'border-border bg-muted text-muted-foreground' },
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 flex flex-col text-right">{children}</dd>
    </div>
  );
}

/** การ์ดประกันของเครื่องหนึ่งเครื่อง (CRM ก้อน 2 · แบบหน้าจอกระดาน Main / Completed / CashBuyer) */
export default function LiffWarrantyCard({ device, terms, purchase }: Props) {
  const [termsOpen, setTermsOpen] = useState(false);
  const badge = BADGE[device.status];
  const timeline = warrantyTimeline(device);
  const titleId = `warranty-${device.imeiSerial ?? device.title}`.replace(/\s+/g, '-');
  const hasShopWarranty = !!device.shopWarrantyEndDate;
  const barStart = device.shopWarrantyStartDate;

  return (
    <section aria-labelledby={titleId} className="rounded-[22px] border border-border/50 bg-card p-[18px] shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <h2 id={titleId} className="break-words text-[15px] font-semibold leading-snug text-foreground">
            {device.title}
          </h2>
          {device.imeiSerial && (
            <div translate="no" className="font-mono text-xs text-muted-foreground">
              IMEI {device.imeiSerial}
            </div>
          )}
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-snug ${badge.className}`}>
          <badge.Icon className="size-3.5" strokeWidth={2} aria-hidden="true" />
          {badge.label}
        </span>
      </div>

      {device.exchangeDaysLeft !== null && device.exchangeUntil && (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-primary/30 bg-primary/10 p-3">
          <RefreshCw className="mt-0.5 size-[18px] shrink-0 text-primary" strokeWidth={2} aria-hidden="true" />
          <div className="space-y-0.5 leading-snug text-primary">
            <div className="text-[13.5px] font-bold">ช่วงเปลี่ยนเครื่อง เหลืออีก {device.exchangeDaysLeft} วัน</div>
            <div className="text-[13px]">
              ถ้าพบตำหนิจากการผลิต เปลี่ยนเครื่องรุ่นเดิมได้ถึง {formatDateMedium(device.exchangeUntil)}
            </div>
          </div>
        </div>
      )}

      {timeline && barStart && device.shopWarrantyEndDate && (
        <figure className="m-0 space-y-2">
          <div
            role="img"
            aria-label={`ประกันร้าน ${device.shopWarrantyDays ?? ''} วัน ตั้งแต่ ${formatDateMedium(barStart)} ถึง ${formatDateMedium(device.shopWarrantyEndDate)} · 7 วันแรกเปลี่ยนเครื่องได้ หลังจากนั้นซ่อม`}
            className="relative pt-5"
          >
            <span
              className="absolute top-0 whitespace-nowrap text-[11px] font-bold text-foreground"
              style={{ left: `${timeline.todayPct}%`, transform: `translateX(-${Math.min(50, Math.max(0, timeline.todayPct * 10))}%)` }}
            >
              วันนี้
            </span>
            <span
              className="absolute top-4 -ml-px h-[18px] w-0.5 rounded-sm bg-foreground"
              style={{ left: `${timeline.todayPct}%` }}
            />
            <div className="flex h-2.5 overflow-hidden rounded-full">
              {timeline.exchangePct > 0 && (
                <span
                  className={timeline.exchangePassed ? 'bg-muted-foreground' : 'bg-primary'}
                  style={{ width: `${timeline.exchangePct}%` }}
                />
              )}
              <span className="flex-1 bg-primary/25" />
            </div>
          </div>
          <figcaption className="space-y-1.5">
            <div className="flex justify-between gap-3 text-xs text-muted-foreground">
              <span>รับเครื่อง {formatDateMedium(barStart)}</span>
              <span>ถึง {formatDateMedium(device.shopWarrantyEndDate)}</span>
            </div>
            <div className="flex flex-wrap gap-3.5 text-xs text-foreground">
              {timeline.exchangePct > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${timeline.exchangePassed ? 'bg-muted-foreground' : 'bg-primary'}`} />
                  เปลี่ยนเครื่อง 7 วันแรก{timeline.exchangePassed ? ' (ผ่านแล้ว)' : ''}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-[3px] border border-primary/50 bg-primary/25" />
                ซ่อมตามประกันร้าน
              </span>
            </div>
          </figcaption>
        </figure>
      )}

      <dl className="m-0 space-y-2 border-t border-border/60 pt-3 text-sm leading-snug">
        {purchase && device.purchasedAt && (
          <Row label={purchase.saleType === 'EXTERNAL_FINANCE' ? 'ซื้อผ่านไฟแนนซ์ภายนอก' : 'ซื้อเงินสด'}>
            <span className="font-medium">{formatDateMedium(device.purchasedAt)}</span>
          </Row>
        )}
        {hasShopWarranty && (
          <Row label={device.shopWarrantyDays ? `ประกันร้าน ${device.shopWarrantyDays} วัน` : 'ประกันร้าน'}>
            {device.shopWarrantyDaysLeft !== null ? (
              <>
                <span className="font-semibold">ถึง {formatDateMedium(device.shopWarrantyEndDate!)}</span>
                <span className="text-[12.5px] font-semibold text-primary">เหลือ {device.shopWarrantyDaysLeft} วัน</span>
              </>
            ) : (
              <span className="text-muted-foreground">หมดแล้ว {formatDateMedium(device.shopWarrantyEndDate!)}</span>
            )}
          </Row>
        )}
        {device.manufacturerWarrantyEndDate && (
          <Row label="ประกันศูนย์">
            {device.manufacturerWarrantyDaysLeft !== null ? (
              <>
                <span className="font-semibold">ถึง {formatDateMedium(device.manufacturerWarrantyEndDate)}</span>
                <span className="text-[12.5px] font-semibold text-foreground">เหลือ {device.manufacturerWarrantyDaysLeft} วัน</span>
              </>
            ) : (
              <span className="text-muted-foreground">หมดแล้ว {formatDateMedium(device.manufacturerWarrantyEndDate)}</span>
            )}
          </Row>
        )}
      </dl>

      {!hasShopWarranty && (
        <p className="text-[12.5px] leading-snug text-muted-foreground">
          เครื่องใหม่ใช้ประกันศูนย์ตามเงื่อนไขผู้ผลิต
          {purchase?.saleType === 'EXTERNAL_FINANCE'
            ? ' · ค่างวดของเครื่องนี้ชำระกับบริษัทไฟแนนซ์ตามสัญญาของคุณ ไม่ได้ชำระที่หน้านี้'
            : ''}
        </p>
      )}
      {hasShopWarranty && purchase?.saleType === 'EXTERNAL_FINANCE' && (
        <p className="text-[12.5px] leading-snug text-muted-foreground">
          ค่างวดของเครื่องนี้ชำระกับบริษัทไฟแนนซ์ตามสัญญาของคุณ ไม่ได้ชำระที่หน้านี้
        </p>
      )}

      <div className={`grid gap-2 ${purchase && hasShopWarranty ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {purchase && (
          <a
            href={liffDownloadPath('sale-receipt', purchase.saleId)}
            onClick={onLiffDownloadClick('sale-receipt', purchase.saleId)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-[14px] border border-border bg-card text-sm font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FileText className="size-4" strokeWidth={1.75} aria-hidden="true" />
            ดูใบเสร็จ
          </a>
        )}
        {hasShopWarranty && (
          <button
            type="button"
            onClick={() => setTermsOpen(true)}
            className="min-h-11 rounded-[14px] border border-border bg-card text-sm font-semibold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            ดูเงื่อนไขประกัน
          </button>
        )}
      </div>

      <p className="text-[12.5px] leading-snug text-muted-foreground">เครื่องมีปัญหา แจ้งเจ้าหน้าที่ทางแชทนี้ หรือโทรหาสาขา</p>

      {hasShopWarranty && (
        <WarrantyTermsSheet open={termsOpen} onOpenChange={setTermsOpen} device={device} terms={terms} />
      )}
    </section>
  );
}
```

- [ ] **Step 9: รันเทสของงานนี้ทั้งหมด**

Run: `cd apps/web && npx vitest run src/pages/liff/components/LiffWarrantyCard.test.tsx src/pages/liff/components/warranty-timeline.test.ts src/lib/liff-download.test.ts`
Expected: PASS ทั้งหมด · ถ้าเทส "กดดูเงื่อนไข" หา dialog ไม่เจอเพราะชื่อจาก `SheetTitle` ให้ใช้ `screen.getByRole('dialog')` แล้วตรวจข้อความหัวข้อแยก

- [ ] **Step 10: หยุด — ห้าม commit**

---

### Task 7: เว็บ — เสียบเข้า `LiffContract.tsx` + หน้าของลูกค้าซื้อสด

**Files:**
- Create: `apps/web/src/pages/liff/components/LiffPurchasesSection.tsx`
- Create: `apps/web/src/pages/liff/components/LiffCashBuyerView.tsx`
- Modify: `apps/web/src/pages/liff/LiffContract.tsx` (4 จุด — ระบุด้านล่าง)
- Create: `apps/web/src/pages/liff/LiffContract.cards.test.tsx`

**Interfaces:**
- Consumes: `LiffJourneyCard` (Task 5) · `LiffWarrantyCard` (Task 6) · `LiffContractResponse` (Task 1)
- Produces: `<LiffPurchasesSection heading purchases terms />` · `<LiffCashBuyerView customerName purchases terms lineId />`

- [ ] **Step 1: เทสที่ล้มของหน้า** — `LiffContract.cards.test.tsx`

```tsx
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LiffContractResponse, LiffDeviceWarranty } from '@installment/shared';
import { liffApi } from '@/lib/api';
import LiffContract from './LiffContract';

vi.mock('@/hooks/useLiffInit', () => ({
  useLiffInit: () => ({ lineId: 'U-test', loading: false, error: null }),
}));
vi.mock('@/lib/api', () => ({
  liffApi: { get: vi.fn(), post: vi.fn() },
  getErrorMessage: (e: unknown) => String(e),
}));

const device: LiffDeviceWarranty = {
  title: 'Apple iPhone 13 128GB',
  imeiSerial: '356789104523781',
  purchasedAt: '2026-11-27T05:00:00.000Z',
  shopWarrantyStartDate: '2026-11-27T05:00:00.000Z',
  shopWarrantyEndDate: '2027-01-26T05:00:00.000Z',
  shopWarrantyDays: 60,
  shopWarrantyDaysLeft: 58,
  manufacturerWarrantyEndDate: null,
  manufacturerWarrantyDaysLeft: null,
  exchangeUntil: null,
  exchangeDaysLeft: null,
  status: 'IN_SHOP_WARRANTY',
};

const contract = {
  id: 'con1',
  contractNumber: 'CT-6911-00042',
  status: 'ACTIVE',
  dunningStage: 'NONE',
  daysOverdue: 0,
  product: 'Apple iPhone 13',
  sellingPrice: 18000,
  downPayment: 0,
  monthlyPayment: 1515.83,
  totalMonths: 12,
  paidInstallments: 0,
  totalOutstanding: 18189.96,
  createdAt: '2026-11-25T05:00:00.000Z',
  payments: [
    { installmentNo: 1, dueDate: '2026-12-27T05:00:00.000Z', amountDue: 1515.83, amountPaid: 0, lateFee: 0, status: 'PENDING', paidDate: null, paymentMethod: null },
  ],
  journey: {
    credit: { checkedAt: '2026-11-25T05:00:00.000Z', approvedAt: '2026-11-26T05:00:00.000Z' },
    startedAt: '2026-11-27T05:00:00.000Z',
    finishedAt: null,
    finishKind: null,
    remainingInstallments: 12,
    scheduledEndDate: '2027-11-27T05:00:00.000Z',
  },
  warranty: device,
} as const;

function mockApi(data: Partial<LiffContractResponse>) {
  vi.mocked(liffApi.get).mockImplementation(async (url: string) => {
    if (url.startsWith('/line-oa/liff/consent')) return { data: { consent: true, consentAt: null } };
    return { data: { customer: { name: 'สมชาย' }, contracts: [], purchases: [], warrantyTerms: ['ข้อ 1'], ...data } };
  });
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <LiffContract />
    </QueryClientProvider>,
  );
}

describe('LiffContract — การ์ด CRM ก้อน 2', () => {
  beforeEach(() => vi.mocked(liffApi.get).mockReset());

  it('ผ่อนอยู่: การ์ดสถานะอยู่หลังหัวข้อ เกี่ยวกับสัญญา · การ์ดประกันอยู่ก่อน ตารางชำระเงิน', async () => {
    mockApi({ contracts: [contract as never] });
    renderPage();
    const journey = await screen.findByRole('region', { name: 'สถานะของคุณ' });
    const warranty = screen.getByRole('region', { name: device.title });
    const about = screen.getByText('เกี่ยวกับสัญญา');
    const schedule = screen.getByText('ตารางชำระเงิน');
    const order = (a: Node, b: Node) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(order(about, journey)).toBeTruthy();
    expect(order(journey, warranty)).toBeTruthy();
    expect(order(warranty, schedule)).toBeTruthy();
  });

  it('มีทั้งสัญญาและเครื่องซื้อสด ⇒ ส่วน เครื่องอื่นที่ซื้อกับร้าน ท้ายหน้า', async () => {
    mockApi({
      contracts: [contract as never],
      purchases: [{ saleId: 's1', saleType: 'CASH', purchasedAt: '2026-11-15T05:00:00.000Z', device: { ...device, title: 'Samsung A55 256GB', imeiSerial: 'X2' } }],
    });
    renderPage();
    const section = await screen.findByRole('region', { name: 'เครื่องอื่นที่ซื้อกับร้าน' });
    expect(within(section).getByRole('link', { name: /ดูใบเสร็จ/ })).toBeInTheDocument();
  });

  it('ไม่มีสัญญาแต่มีเครื่องซื้อสด ⇒ หน้า เครื่องของฉัน แทน ไม่มีสัญญา', async () => {
    mockApi({
      purchases: [{ saleId: 's1', saleType: 'CASH', purchasedAt: '2026-11-15T05:00:00.000Z', device }],
    });
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'เครื่องของฉัน' })).toBeInTheDocument();
    expect(screen.queryByText('ไม่มีสัญญา')).not.toBeInTheDocument();
    expect(screen.getByText(/เครื่องที่ซื้อกับร้าน 1 เครื่อง/)).toBeInTheDocument();
  });

  it('ไม่มีทั้งสัญญาและเครื่อง ⇒ ไม่มีสัญญา (เดิม) · API เก่าที่ไม่ส่ง purchases ก็เหมือนกัน', async () => {
    vi.mocked(liffApi.get).mockImplementation(async (url: string) =>
      url.startsWith('/line-oa/liff/consent')
        ? { data: { consent: true, consentAt: null } }
        : { data: { customer: { name: 'สมชาย' }, contracts: [] } },
    );
    renderPage();
    expect(await screen.findByText('ไม่มีสัญญา')).toBeInTheDocument();
  });

  it('API เก่าที่ไม่ส่ง journey/warranty ⇒ ไม่แสดงการ์ดใหม่ หน้าไม่พัง', async () => {
    const { journey: _j, warranty: _w, ...oldContract } = contract;
    mockApi({ contracts: [oldContract as never] });
    renderPage();
    expect(await screen.findByText('เกี่ยวกับสัญญา')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'สถานะของคุณ' })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้ล้ม**

Run: `cd apps/web && npx vitest run src/pages/liff/LiffContract.cards.test.tsx`
Expected: FAIL — ไม่พบภูมิภาค "สถานะของคุณ" / หน้า "เครื่องของฉัน"

- [ ] **Step 3: สร้าง `LiffPurchasesSection.tsx`**

```tsx
import type { LiffPurchase } from '@installment/shared';
import LiffWarrantyCard from './LiffWarrantyCard';

interface Props {
  heading: string;
  purchases: LiffPurchase[];
  terms: string[];
}

/** รายการเครื่องที่ซื้อสด/ไฟแนนซ์นอก (CRM ก้อน 2) — ใช้ทั้งหน้าลูกค้าซื้อสดและท้ายหน้าสัญญา (คำตัดสินเจ้าของ 29 พ.ย.) */
export default function LiffPurchasesSection({ heading, purchases, terms }: Props) {
  const headingId = `purchases-${heading.replace(/\s+/g, '-')}`;
  return (
    <section aria-labelledby={headingId} className="relative z-[1] mt-8 px-5 space-y-3.5">
      <div className="flex items-center gap-3">
        <h2 id={headingId} className="text-[10.5px] font-semibold tracking-[0.12em] text-muted-foreground leading-snug">
          {heading}
        </h2>
        <div className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
      </div>
      {purchases.map((p) => (
        <LiffWarrantyCard
          key={p.saleId}
          device={p.device}
          terms={terms}
          purchase={{ saleId: p.saleId, saleType: p.saleType }}
        />
      ))}
    </section>
  );
}
```

- [ ] **Step 4: สร้าง `LiffCashBuyerView.tsx`**

```tsx
import { ChevronLeft, Smartphone } from 'lucide-react';
import type { LiffPurchase } from '@installment/shared';
import LiffPurchasesSection from './LiffPurchasesSection';

interface Props {
  customerName: string;
  purchases: LiffPurchase[];
  terms: string[];
  lineId: string | null;
}

/** ลูกค้าที่ไม่มีสัญญาผ่อนแต่มีเครื่องซื้อสด/ไฟแนนซ์นอก (CRM ก้อน 2 · แบบหน้าจอกระดาน CashBuyer) — เดิมหน้าขึ้น "ไม่มีสัญญา" แล้วจบ */
export default function LiffCashBuyerView({ customerName, purchases, terms, lineId }: Props) {
  return (
    <div className="relative min-h-screen overflow-x-hidden bg-background">
      <div className="relative mx-auto max-w-[430px] pb-16">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border/50 bg-background/85 px-5 py-3.5 backdrop-blur-xl">
          <button
            type="button"
            aria-label="ย้อนกลับ"
            className="-ml-1.5 grid size-11 place-items-center rounded-full text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => window.history.back()}
          >
            <ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <h1 className="text-[13px] font-medium leading-snug text-foreground">เครื่องของฉัน</h1>
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {customerName.charAt(0) || '?'}
          </span>
        </header>

        <section className="px-5 pt-6">
          <div className="text-xs leading-snug text-muted-foreground">สวัสดี</div>
          <div className="text-[17px] font-medium leading-snug text-foreground">คุณ{customerName}</div>
          <p className="mt-2 flex items-center gap-1.5 text-[13px] leading-snug text-muted-foreground">
            <Smartphone className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            คุณไม่มีสัญญาผ่อนกับเรา · เครื่องที่ซื้อกับร้าน {purchases.length} เครื่อง
          </p>
        </section>

        <LiffPurchasesSection heading="ประกันเครื่อง" purchases={purchases} terms={terms} />

        <section className="mt-6 px-5">
          <a
            href={`/liff/profile${lineId ? `?lineId=${encodeURIComponent(lineId)}` : ''}`}
            className="flex min-h-11 items-center justify-center rounded-2xl border border-border/50 bg-card text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            โปรไฟล์ของฉัน
          </a>
        </section>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: แก้ `LiffContract.tsx` — 4 จุด**

5a. import (ต่อท้าย import เดิม):

```tsx
import LiffJourneyCard from './components/LiffJourneyCard';
import LiffWarrantyCard from './components/LiffWarrantyCard';
import LiffPurchasesSection from './components/LiffPurchasesSection';
import LiffCashBuyerView from './components/LiffCashBuyerView';
```

5b. แทนบล็อก `if (!data || data.contracts.length === 0) { … }` (หน้า "ไม่มีสัญญา") ด้วย:

```tsx
  // API เก่า (ก่อน CRM ก้อน 2) ไม่ส่ง purchases/warrantyTerms — ถือว่าว่าง
  const purchases = data?.purchases ?? [];
  const warrantyTerms = data?.warrantyTerms ?? [];

  if (!data || data.contracts.length === 0) {
    if (data && purchases.length > 0) {
      return (
        <LiffCashBuyerView
          customerName={data.customer.name}
          purchases={purchases}
          terms={warrantyTerms}
          lineId={lineId}
        />
      );
    }
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="text-center py-10">
            <Smartphone className="mx-auto size-12 text-muted-foreground mb-4" strokeWidth={1.5} />
            <h2 className="text-lg font-bold mb-2">ไม่มีสัญญา</h2>
            <p className="text-muted-foreground text-sm leading-snug">
              คุณ{data?.customer.name} ยังไม่มีสัญญาที่ใช้งานอยู่
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }
```

5c. ใต้ divider "เกี่ยวกับสัญญา" (บล็อก `{/* Section divider: เกี่ยวกับสัญญา */}`) และ**ก่อน** `{/* Contract detail card */}` เพิ่ม:

```tsx
        {/* CRM ก้อน 2 — สถานะของคุณ (API เก่าไม่ส่ง journey = ไม่แสดง) */}
        {contract.journey && (
          <section className="relative z-[1] mt-4 px-5">
            <LiffJourneyCard journey={contract.journey} totalMonths={totalCount} />
          </section>
        )}
```

5d. ใต้ `{/* Action row: PDF + early payoff */}` section (ปิด `</section>` ของ action row) และ**ก่อน** `{/* Schedule section header */}` เพิ่ม:

```tsx
        {/* CRM ก้อน 2 — ประกันเครื่องของสัญญาที่เลือก */}
        {contract.warranty && (
          <>
            <div className="relative z-[1] mt-9 flex items-center gap-3 px-5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-muted-foreground leading-snug">
                ประกันเครื่อง
              </span>
              <div className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
            </div>
            <section className="relative z-[1] mt-4 px-5">
              <LiffWarrantyCard device={contract.warranty} terms={warrantyTerms} />
            </section>
          </>
        )}
```

5e. ใต้ `{/* Secondary navigation */}` section และ**ก่อน** `{/* Trust footer */}` เพิ่ม:

```tsx
        {/* CRM ก้อน 2 — เครื่องซื้อสดของลูกค้าที่มีสัญญาด้วย (คำตัดสินเจ้าของ 29 พ.ย.: แสดงท้ายหน้า) */}
        {purchases.length > 0 && (
          <LiffPurchasesSection heading="เครื่องอื่นที่ซื้อกับร้าน" purchases={purchases} terms={warrantyTerms} />
        )}
```

หมายเหตุ: `contract.journey` / `contract.warranty` มีชนิดบังคับใน `LiffContract` ของ shared แต่ API เก่าไม่ส่ง — การเช็ค `&&` ตั้งใจไว้กันช่วง deploy (eslint อาจเตือน `no-unnecessary-condition` ถ้าเปิดไว้ — ให้คงไว้พร้อมคอมเมนต์)

- [ ] **Step 6: รันเทสหน้าและคอมโพเนนต์ LIFF ทั้งหมด**

Run: `cd apps/web && npx vitest run src/pages/liff src/lib/liff-download.test.ts`
Expected: PASS ทั้งหมด (รวมเทสเดิม `LiffWarranty.verify-text.test.tsx` · `LiffPayment.*` · `MyAfterSalesCases.test.tsx`)

- [ ] **Step 7: tsc + lint ของเว็บ**

Run: `cd apps/web && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit && npx eslint src/pages/liff src/lib/liff-download.ts`
Expected: exit 0 ทั้งคู่ (ถ้า eslint ไม่มี config สำหรับรายไฟล์ ให้รัน `npm run lint --workspace=apps/web` แล้วดูเฉพาะไฟล์ในแผนนี้)

- [ ] **Step 8: หยุด — ห้าม commit**

---

### Task 8: ตรวจทั้งชุด + เอกสาร

**Files:**
- Modify: `docs/superpowers/specs/2026-11-28-customer-crm-design.md` (บรรทัดสถานะ: ก้อน 2 โค้ดเสร็จ เทสผ่าน รอสั่ง commit + ชื่อไฟล์แผนนี้)
- Modify: แผนนี้ — เติมหัวข้อ "ทำแล้ว" และ "ยังเปิดอยู่" ท้ายไฟล์

- [ ] **Step 1: รันชุดตรวจทั้งหมด (foreground)**

```bash
npm run build --workspace=@installment/shared
cd packages/shared && npx vitest run && cd ../..
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa src/modules/sales/services src/modules/employee-access --testPathIgnorePatterns "\.db\.spec" "\.integration\.spec" && cd ../..
cd apps/api && DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts src/modules/line-oa/services/liff-download-ticket.db.spec.ts --runInBand && cd ../..
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p tsconfig.json && cd ../..
cd apps/web && npx vitest run src/pages/liff src/lib src/pages/SettingsPage && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit
```

Expected: ทุกคำสั่ง exit 0 · จดจำนวนเทสที่ผ่านไว้ในหัวข้อ "ทำแล้ว"

- [ ] **Step 2: ขั้นตอนก่อน deploy (เขียนลงท้ายแผน ไม่ต้องทำเอง)**
  - **ลำดับ:** API ขึ้นก่อนหรือพร้อมเว็บ — CI ไม่บังคับลำดับ (`deploy-web` ไม่รอ `deploy-api`) ⇒ คนกด deploy ต้องดูให้ API ขึ้นครบก่อน
  - **ข้อความเงื่อนไขบน prod:** ตรวจ SystemConfig `receipt_shop_warranty_terms` (อ่านอย่างเดียว) — มีค่าตั้งทับ ⇒ เจ้าของแก้ที่ ตั้งค่า › สินค้า & การขาย › ใบเสร็จขายสด ให้ตรงร่าง 4 บรรทัด (ไม่งั้นทั้งใบเสร็จและหน้าต่างใน LINE ใช้ข้อความเก่า)
  - **ตรวจบนเครื่องจริง (แอป LINE iOS + Android):** เปิดหน้าสัญญาของลูกค้าทดสอบที่ยืนยัน OTP แล้ว — การ์ดสถานะ · การ์ดประกัน + แถบเวลา · หน้าต่างเงื่อนไขเลื่อนได้และไม่เลื่อนหน้าข้างหลัง · ปุ่ม "ดูใบเสร็จ" ของเครื่องซื้อสดได้ PDF ในครั้งแรก

- [ ] **Step 3: หยุด — ห้าม commit**

## ยังเปิดอยู่ (รู้ตัวตอนเขียนแผน)

1. **จำนวนวันที่เหลือของประกันร้าน**: การ์ดลูกค้าใช้สูตรเดิมของหน้า "ประกันของฉัน" (ปัดขึ้นตามเวลา) ส่วนป้ายของพนักงานในหน้า "ลูกค้า" นับวันปฏิทินไทย (`customer-warranty-ending.ts`) ⇒ สองจอต่างกันได้ 1 วันในวันท้าย ๆ — ไม่แก้ในแผนนี้ (เปลี่ยนสูตรของหน้า "ประกันของฉัน" ที่เปิดใช้อยู่)
2. **"ประกันศูนย์" ของเครื่องมือสองที่ไม่มีวันหมดในระบบ**: แบบหน้าจอเขียน "หมดแล้ว" แต่ข้อมูลจริงมักว่าง ⇒ การ์ดไม่แสดงแถวนี้เมื่อไม่มีวันที่ (ไม่อ้างสิ่งที่ไม่รู้)
3. **ชื่อจุดเริ่มของแถบเวลา** ใช้ "รับเครื่อง {วันที่}" ทั้งสัญญาและใบขาย (แบบหน้าจอของเครื่องซื้อสดเขียน "ซื้อ") เพราะเครื่องทดแทนจากการเปลี่ยนรุ่นเดิมเริ่มนับจากวันส่งมอบ ไม่ใช่วันซื้อ — แถว "ซื้อเงินสด {วันที่}" ยังบอกวันซื้อ
4. **ไอคอนของแต่ละบรรทัดในหน้าต่างเงื่อนไข** เป็นไอคอนเดียวกันทุกบรรทัด (แบบหน้าจอมีไอคอนต่างกัน) เพราะข้อความตั้งทับได้ — ระบบไม่รู้ว่าบรรทัดไหนพูดเรื่องอะไร
5. **การ์ดประกันของเครื่องใหม่ในสัญญาผ่อน 7 วันแรก**: เดิมหน้า "ประกันของฉัน" ขึ้น "อยู่ในประกันร้าน" (จาก `IN_7DAY_DEFECT`) ทั้งที่เครื่องใหม่ไม่มีประกันร้าน ⇒ แผนนี้เปลี่ยนเป็น "อยู่ในประกันศูนย์" (เทสใน Task 2) — เปลี่ยนพฤติกรรมของหน้าเดิมโดยตั้งใจ
6. **ยังไม่ได้ตรวจบน prod:** จำนวนลูกค้าที่ยืนยัน OTP แล้ว · หน้า "ประกันของฉัน" เปิดให้ลูกค้าแล้วหรือยัง · ค่าเงื่อนไขที่ตั้งทับ (Task 8 Step 2)
7. **พบระหว่างลงมือ (29 พ.ย.):** ฐานทดสอบในเครื่อง `crm_followup_test` ถูกเพิ่มคอลัมน์ `products.finance_price` ด้วยมือ (Prisma client ในเครื่องนำหน้า `schema.prisma` จากงานของ session อื่น) — ไม่กระทบ repo · เทส `line-oa/broadcast-media.spec.ts` ล้ม 2 เคส (อัปโหลดรูปได้ 400 จาก `FileTypeValidator` ของ Nest ใต้ Jest) — ไฟล์นี้และ controller ไม่ถูกแตะตั้งแต่ 3 ต.ค. ไม่เกี่ยวกับก้อนนี้ · บนเครื่อง Windows นี้ jest ทั้งโฟลเดอร์ `line-oa` ช้ามาก (worker 15 ตัวแย่งหน่วยความจำ) จนเทส HTTP เกินเวลา 5 วินาที — รันแยกด้วย `-w 2` ผ่าน
8. **ข้อเล็กจากการตรวจทีละงาน** (ให้ผู้ตรวจรวมทั้งชุดคัด): `id` ของหัวข้อการ์ดประกัน/ส่วนเครื่องซื้อสดสร้างจากชื่อ (ควรใช้ `useId`) · ข้อความ "เครื่องใหม่ใช้ประกันศูนย์" ขึ้นกับเครื่องมือสองที่ไม่มีวันหมดประกันร้านด้วย · ป้าย "วันนี้" ล้นขอบขวาเมื่อใกล้หมดประกัน · `<ol>` ของแถบสถานะควรมี `role="list"` · ปุ่มย้อนกลับของหน้าเครื่องของฉันไม่มีทางสำรองเมื่อเป็นหน้าแรกของประวัติ · รายการเต็มอยู่ใน `.superpowers/sdd/progress-crm-2.md`

## ทำแล้ว (29 พ.ย. 2026 — ยังไม่ commit)

- งาน 1–7 ครบตามแผน ผ่านการตรวจทีละงาน (spec + คุณภาพ) ทุกงาน · ไม่มี commit
- ผลตรวจทั้งชุด (Task 8 Step 1, รันบนเครื่อง Windows):
  - `@installment/shared` build ผ่าน · vitest 16 ไฟล์ 217 เทส ผ่าน
  - API jest `line-oa` + `sales/services` + `employee-access` (ไม่รวม db/integration): 55 ชุด 698 เทส — ผ่าน 691 · ล้ม 7 = เกินเวลา 5 วินาทีเพราะเครื่องรับงานหนัก 5 เคส (3 ชุด — รันแยก `-w 2` ผ่านทั้งหมด) + `broadcast-media.spec.ts` 2 เคส (ล้มอยู่ก่อน ไม่เกี่ยวกับก้อนนี้ — ข้อ 7)
  - API DB spec `liff-customer-portal.db.spec.ts` + `liff-download-ticket.db.spec.ts`: 10 เทส ผ่าน
  - API `tsc --noEmit` exit 0 · เว็บ `tsc --noEmit` exit 0
  - เว็บ vitest `src/pages/liff` + `src/lib` + `src/pages/SettingsPage`: 56 ไฟล์ 389 เทส ผ่าน
- รายการใน access manifest: `LiffDownloadController.downloadLiffSaleReceipt` (surface `a847079d796e5dfa411f`) · `.claude/rules/security.md` เพิ่มเส้น `line-oa/liff/sales/:saleId/receipt`
- ก่อน deploy: ทำตาม Task 8 Step 2 (ลำดับ API ก่อนเว็บ · ตรวจ `receipt_shop_warranty_terms` บน prod · ตรวจบนเครื่องจริง)

## ทำแล้ว — รอบแก้หลังผู้ตรวจรวมทั้งชุด (29 พ.ย. 2026 — ยังไม่ commit)

ผู้ตรวจรวม: "With fixes" (ไม่มี Critical) · เจ้าของตัดสิน 3 ข้อ (บันทึกในสเปก ตารางคำตัดสินก้อน 2): วันเริ่ม 7 วันของสัญญาผ่อน = วันรับเครื่อง ถ้ามี ไม่งั้นวันเริ่มประกันร้าน · ใบเสร็จขายสดพิมพ์เงื่อนไขเฉพาะเครื่องที่มีประกันร้าน · หน้าลูกค้าแสดงเฉพาะมือถือ/แท็บเล็ต (ตัดอุปกรณ์เสริมทั้งหน้าสัญญาและ "ประกันของฉัน")

แก้แล้ว: ตั๋วไม่ถูกเผาเมื่อดึงตัวทำใบเสร็จไม่ได้ (+ log/Sentry · เทสเจ้าของไม่ตรงตอนเปิด และ 503) · `useId` แทน id จากชื่อ/IMEI · ข้อความ "ไม่มีประกันร้าน · ประกันศูนย์ตามเงื่อนไขผู้ผลิต" แทน "เครื่องใหม่…" · `leading-snug` · คำอธิบายแถบเวลาสำหรับโปรแกรมอ่านหน้าจอถูกต้องเมื่อไม่มีสิทธิ์เปลี่ยน · บรรทัดติดต่อมีเบอร์สาขา (`LIFF_BRANCH_PHONE`) · `role="list"` · ถอดปุ่มย้อนกลับของหน้าเครื่องของฉัน · "คุณไม่มีสัญญาผ่อนที่ใช้งานอยู่" · security.md กฎข้อ 7 รู้จักชนิด `sale-receipt`
ผลเทสรอบแก้: API 7 ชุดที่แตะผ่าน · DB spec 3/3 · API tsc 0 · เว็บ vitest 47 ไฟล์ 334 เทส · เว็บ tsc 0 · ผู้ตรวจรอบแก้: Approved

## ยังเปิดอยู่ — เพิ่มหลังผู้ตรวจรวม

9. **ต้อง commit/merge พร้อมก้อน 1B-1** — `liff-api.service.ts` / `liff-warranty.service.ts` import `SHOP_WARRANTY_CONTRACT_STATUSES` จาก `customers/services/customer-warranty-ending.ts` (ไฟล์ของ 1B-1 ยังไม่ commit)
10. **ฝั่งพนักงานยังไม่มีใครบันทึก `Contract.deviceReceivedAt`** — หน้าเคสหลังการขาย (`repair-warranty.service.ts` / `detect-warranty-status.ts`) จึงไม่เสนอเปลี่ยนรุ่นเดิมให้สัญญาผ่อน (มีอยู่ก่อน ไม่แตะตามคำตัดสินเจ้าของ) — แก้ = บันทึกวันรับเครื่องตอนเปิดใช้สัญญา เป็นงานแยก
11. **ใบเสร็จขายสดที่เปิดจาก LINE** พิมพ์ QR ของลิงก์สาธารณะเดิมโดยไม่ต่ออายุ ⇒ หลัง 30 วัน QR บนไฟล์ชี้หน้า "ลิงก์หมดอายุ" · ข้อความตั๋วใช้ไม่ได้บอก "กดดาวน์โหลดอีกครั้ง" (ปุ่มชื่อ "ดูใบเสร็จ") · วันที่แสดงตามเขตเวลาของเครื่อง (ลูกค้านอกประเทศอาจเห็นวันสุดท้ายเร็วไป 1 วัน) · `toDeviceWarranty` ใช้นาฬิกาสองตัว (`now` กับ `detectWarrantyStatus` ที่อ่านเวลาเอง) · เครื่องมือสองที่ตั้งประกันร้าน 0 วัน ขึ้นป้าย "หมดประกันแล้ว" แม้ไม่เคยมี
