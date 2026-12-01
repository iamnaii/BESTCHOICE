# CRM ก้อน 3 · PR ข-2 — หน้าจอ "สัญญาของฉัน" ในหน้าร้าน (เว็บอย่างเดียว) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

## Revision 2 (review fixes + owner decisions) — 30 พ.ย. 2026

ผลตรวจอิสระ `.superpowers/sdd/handoff/crm3-b2-plan-review.md` (2 major · 4 minor · 2 nit) + คำตัดสินเจ้าของ 3 ข้อ — แก้ในงานเดิม ไม่เพิ่มงาน (ยังเป็น 19 งาน)

| ข้อ | แก้อะไร | งาน |
|---|---|---|
| M1 | ออกจากหน้าสัญญา = โหลดหน้าใหม่ทั้งหน้า: `analytics.ts` จำ `portalSeen` (document เคยแสดงหน้าสัญญา) แล้ว `syncTrackers` reload แทนการโหลด GA4/Meta เข้า document เดิม (ทางเลือก ก ของผู้ตรวจ ขยายจาก "เส้นทางก่อนหน้า" เป็น "document นี้เคยแสดงหน้าสัญญา" — ครอบกรณียินยอมจากแบนเนอร์บนหน้าร้านหลังออกจากหน้าสัญญา และ config ที่มาถึงทีหลังด้วย) · เทส 4 เคส · กติกา "ทางเข้าและทางออกเป็นการโหลดหน้าใหม่ทั้งหน้า" ใน Global Constraints + Task 19 | 3 · 19 |
| M2 | ปุ่ม "ดูสัญญาด้วยเบอร์โทร" (`/login` · ล็อกอิน LINE ไม่พบบัญชี) ไป `/contract` · `VerifyPage` ถาม `GET session` — มี session = ไปหน้าสัญญา/หน้าผลชำระทันที ไม่ขอรหัสใหม่ทับ session · เทส 2 เคส | 8 · 16 |
| m1 | เลิกสัญญา "ออกจากระบบเมื่อปิดเบราว์เซอร์": ข้อความใต้ช่องติ๊กและแถวหน้าข้อมูลของฉันเป็นข้อความ 12 ชั่วโมง (`// ใหม่ — เจ้าของผ่าน 30 พ.ย.` · ส่วน ค.) · เทส copy กันคำ "ปิดเบราว์เซอร์" | 4 · 8 · 15 |
| m2 | `serverMessage`: 403 และข้อความที่ไม่มีอักษรไทย = ข้อความกลาง (ไม่โชว์ "Forbidden") | 4 |
| m3 | ตัวจัดการ 401 ของ `PortalGate` เก็บเลขติดตามการชำระ (router state · หรือรายการชำระค้างเฉพาะบน `/contract/pay`) ก่อนไปหน้ายืนยัน · `portal-route-state.ts` ย้ายจาก Task 10 มา Task 7 · เทส 3 เคส | 7 · 10 |
| m4 | ถามผลชำระต่อเมื่อ 5xx/เน็ตหลุด (หยุดเฉพาะ 4xx · ครั้งที่ล้มเหลวนับในเพดาน 60 ครั้ง `payStatusPolls`) · หน้าผลกรณี error มีปุ่ม "ตรวจอีกครั้ง" · เทส 2 | 6 · 11 |
| n1 | Interfaces: `VerifyRouteState { reason?: 'expired' }` (ไม่มีเบอร์) | 7 |
| n2 | เทส "401 ของหน้าสัญญาไม่ออกจากระบบ LINE" บังคับแนบ Bearer เอง — ทดสอบด่าน `isPortalApiUrl` ฝั่ง 401 แยก | 3 |
| เจ้าของ ① | เบอร์ลูกค้าซ่อนกลาง `081-XXX-5678` ทุกหน้า — รวมหน้า "ไม่พบสัญญาหรือเครื่อง" และขั้นกรอกรหัส "ส่งรหัสไปที่ …" · ตัดข้อ #19 | 8 · 10 |
| เจ้าของ ② | ป้าย "ใหม่" ของเมนู "สัญญาของฉัน" แสดงถึงสิ้นวัน 31 ม.ค. 2570 เวลาไทย (`CONTRACT_MENU_BADGE_HIDDEN_FROM` + `showContractMenuBadge` · เทสสองฝั่งขอบ) · ปิดคำถามใน #16 | 16 |
| เจ้าของ ③ | แถว "เข้าระบบหน้าร้าน" ในฟอร์มพนักงานไม่มีป้าย "ใหม่" · อัปเดต #20 | 18 |

## Revision 3 (เทียบกับ ข-1 ที่สร้างจริง) — 1 ธ.ค. 2026

ตรวจตาราง "Assumed API contract" กับโค้ด ข-1 (ถึง `a7ce97609`) ทีละแถว — ไม่เพิ่มงาน

| ข้อ | แก้อะไร | งาน |
|---|---|---|
| R3-1 | A8: `GET profile` ส่งเบอร์ซ่อนแล้ว (คำตัดสินเจ้าของ 1 ธ.ค. "ซ่อนที่ API หน้าร้านเลย") · `maskThaiPhone` คงไว้ (ซ่อนซ้ำได้ผลเดิม) + เทสค่าที่ซ่อนมาแล้ว | 4 · 15 |
| R3-2 | `isValidPhoneInput` รับเฉพาะมือถือ 10 หลัก (server ปฏิเสธเบอร์บ้าน 9 หลักด้วย `เบอร์โทรไม่ถูกต้อง`) · เทสเบอร์ 9 หลัก = false | 4 |
| R3-3 | A1/A2/A11/A12/A13/A14/A15: ข้อความ error ตามที่ server ส่งจริง · ปิดยอดที่สัญญาปิดแล้วได้ `สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้` (ไม่ใช่ `SHOP_CONTRACT_NOT_PAYABLE_MESSAGE`) · 5xx = ข้อความกลาง · `paymentId` ≠ trackingId · เอกสารไม่ใช่ PDF = ดาวน์โหลด · 503 JSON ดิบในแท็บใหม่ | ตาราง (หน้าจอแสดงข้อความ server อยู่แล้ว — ไม่ต้องแก้โค้ดในงาน) |

**Goal:** ลูกค้าเปิด `www.bestchoicephone.com/contract` ยืนยันเบอร์ด้วยรหัส SMS แล้วดูสัญญา ค่างวด ชำระ ปิดยอด ประวัติ ใบเสร็จ ประกัน เคสซ่อม และออกจากระบบได้ในธีมหน้าร้าน · พนักงานเห็นจำนวนเครื่องที่เข้าระบบหน้าร้านและยกเลิกได้จากฟอร์มลูกค้า

**Architecture:** สูตรและข้อความที่หน้า LINE การเงินใช้ย้ายไป `packages/shared` (หน้า LINE import จากที่ใหม่) · หน้าร้าน (`apps/web-shop`) มีชั้น `portal-*` ของตัวเอง: ทาง HTTP เดียว `portalApi` (cookie `__session` · ไม่แนบ token LINE · 401 = กลับหน้ายืนยัน) → hooks React Query `useShopAccount` → หน้าจอ 8 หน้าใต้ `/contract*` (lazy · `PortalGate` ตรวจ session) · หน้าเหล่านี้ไม่โหลดตัวติดตามโฆษณา ไม่นับสถิติหน้าร้าน noindex และไม่อยู่ใน sitemap/prerender/llms.txt · ฝั่งพนักงาน (`apps/web`) เพิ่มแถว "เข้าระบบหน้าร้าน" ในฟอร์มลูกค้าสองที่

**Tech Stack:** React 19 + react-router v7 + TanStack Query v5 + Tailwind v4 tokens (`apps/web-shop`) · React 18 + shadcn (`apps/web`) · `packages/shared` (CommonJS + vitest) · vitest + Testing Library + user-event · axios · decimal.js

## Global Constraints

- **commit ในเครื่องบน branch `feat/crm-shop-portal` ได้ตอนจบแต่ละงาน (เจ้าของอนุญาต 30 พ.ย. 2026 — ขั้น "หยุด — ไม่ commit" ของทุกงานให้อ่านเป็น "commit งานนี้") · ห้าม push / เปิด PR / deploy จนกว่าเจ้าของสั่งแยก**
- ทำใน worktree เดียวกับ PR ข-1: `WT=/c/dev/BESTCHOICE/.worktrees/crm3-portal` (Windows: `C:\dev\BESTCHOICE\.worktrees\crm3-portal`) สาขา `feat/crm-shop-portal` · Git Bash บน Windows: `cd "$WT/..."` เต็มทุกคำสั่ง · ห้ามแตะ working tree หลัก `C:\dev\BESTCHOICE` และสำเนาเก่า `D:\BESTCHOICE APP`
- **PR ข-1 (API) ต้องขึ้นก่อนหรือพร้อมเว็บนี้** — CI ไม่บังคับลำดับ (`deploy-web` ไม่รอ `deploy-api`) · สัญญาของ API ทุกเส้นที่แผนนี้ใช้อยู่หัวข้อ **"Assumed API contract"** ถัดจากหัวข้อนี้ (อ้าง `docs/superpowers/plans/2026-11-30-crm-shop-portal-api-pr-b1.md` — กำลังแก้คู่ขนาน ผู้คุมงานเทียบสองแผนก่อนเริ่ม)
- เส้นทาง API ของหน้าสัญญา = `/api/shop/account/*` เท่านั้น · ส่ง cookie (`withCredentials`) + `X-Requested-With: XMLHttpRequest` (มีอยู่แล้วใน `api` ของหน้าร้าน) · **ห้ามแนบ `Authorization: Bearer` ของล็อกอิน LINE** · 401 ใต้เส้นทางนี้ = พากลับหน้ายืนยัน "ยืนยันตัวตนอีกครั้ง" **ห้ามทำให้ล็อกอิน LINE หลุด**
- `POST pay` ส่ง `{ contractId, purpose: 'INSTALLMENT' | 'PAYOFF', expectedAmount }` — **ไม่ส่งเลขงวด** · คำตอบ `{ paymentUrl, trackingId, amount }` · กลับมาที่ `/contract?ref=<trackingId>` · ถามผลที่ `GET pay/:trackingId/status` · หน้าร้านสร้าง QR ได้ **5 ครั้ง/สัญญา/24 ชม.** (LINE คง 3 — ไม่แตะ) · สัญญาที่ไม่ใช่ `ACTIVE`/`OVERDUE`/`DEFAULT` = server ตอบ 400 ภาษาไทยทั้งสองแบบ ⇒ หน้าจอซ่อนปุ่มชำระของสัญญาสถานะอื่น และ **ทุก 400 ของ `POST pay` แสดงข้อความของ server ตามตัวอักษร** (ไม่แปล ไม่ตัด) · ข้อยกเว้นเดียวทั้งหน้าสัญญา: 403 และข้อความที่ไม่มีอักษรไทย (guard ของ Nest/กันบอท) = ข้อความกลาง (`serverMessage` — review m2)
- เปลี่ยนเบอร์ลูกค้า = session หน้าร้านของลูกค้าคนนั้นหลุดเอง (ข-1) ⇒ หน้าจอได้ 401 แล้วพากลับหน้ายืนยันตามกติกาข้อบน — ไม่มีโค้ดพิเศษ
- ดาวน์โหลดเอกสาร = ลิงก์ `<a target="_blank">` ไป host เดียวกัน (เบราว์เซอร์ส่ง cookie เอง) ไม่มีตั๋ว
- หน้า `/contract*`: `noindex` · ไม่ prerender · ไม่อยู่ใน `public/sitemap.xml` / `public/llms.txt` · ไม่โหลด/ไม่ยิง GA4/Meta Pixel · ไม่ส่งสถิติ `/api/shop/track` · ไม่มีข้อมูลลูกค้าใน URL ของหน้า (ส่งค่าระหว่างหน้าด้วย router state)
- **ทางเข้าและทางออกของหน้าสัญญาเป็นการโหลดหน้าใหม่ทั้งหน้า** (review M1): เข้าจากหน้าร้านทุกจุด = `Link reloadDocument` · ออก (ลิงก์หัว/ท้ายเว็บ · ลิงก์ในหน้า) = `syncAnalyticsForRoute` → `syncTrackers` reload เมื่อมีตัวติดตามที่จะโหลด (`portalSeen`) — document ที่มีตัวติดตามไม่เคยมี URL `/contract*` ในประวัติของตัวเอง (GA4/Meta ฟัง history แล้วส่ง page view เองตอนกดย้อนกลับ)
- **เบอร์ของลูกค้าบนจอซ่อนกลางเสมอ `081-XXX-5678` (`maskThaiPhone`) ทุกหน้าของลูกค้า** — รวมหน้า "ไม่พบสัญญาหรือเครื่อง" (mockup กระดาน 6 แสดงเต็ม) และขั้นกรอกรหัส "ส่งรหัสไปที่ …" (กระดาน 2) · ไม่ใช้ `formatThaiPhone` กับเบอร์ลูกค้าบนจอ (คำตัดสินเจ้าของ 30 พ.ย. — spec ตารางคำตัดสิน)
- เบอร์บนจอ (คำตัดสินเจ้าของ 30 พ.ย.): เรื่องรหัส ค่างวด ชำระ ปิดยอด = **063-134-6356** (`FINANCE_BRANCH_PHONE` ใน shared — ค่าเดียวกับ `LIFF_BRANCH_PHONE`) · เรื่องเครื่อง ประกัน ซ่อม = **095-567-8887** (`shopInfo.phoneDisplay`) · อ่านจาก `PORTAL_PHONES` ที่เดียว
- ข้อความล็อกอิน LINE ไม่พบบัญชี: ยืนยันเองในแชท LINE น้องเบส (ส่งข้อความใดก็ได้ แล้วกด "เริ่มยืนยันตัวตน") + ปุ่ม "ดูสัญญาด้วยเบอร์โทร" · **ห้ามชี้ไป LINE ร้าน**
- ไม่มีหน้าตั้งค่าการแจ้งเตือน · ข้อความชี้เฉพาะหน้าจอ/ปุ่มที่มีจริง (`.claude/rules/coding-standards.md` หัวข้อ "ข้อความ error ต้องชี้ทางที่ทำได้จริงวันนี้")
- ข้อความตาม mockup 15 กระดานที่เจ้าของผ่าน (https://claude.ai/artifact/TsXDK2TGtKWzJkA6z1cMja · สำเนาใน worktree `.superpowers/sdd/handoff/shop-contract-mockup/project/*.dc.html`) ตัวอักษรต่อตัวอักษร · ข้อความใหม่ที่ mockup ไม่มีอยู่ในหัวข้อท้ายไฟล์ · "จำเครื่องนี้ 30 วัน" อยู่ขั้นกรอกรหัส ติ๊กไว้ก่อน
- UI ไทย · `leading-snug` (ห้าม `leading-none`) · สถานะห้ามบอกด้วยสีอย่างเดียว (มีข้อความ/ไอคอนเสมอ) · ปุ่ม/ลิงก์ที่กด ≥ 44px (`min-h-11` / Button `size` lg·md·sm = h-12/h-11) · ใช้ `button`/`a`/`label` จริง · web-shop `Button` ไม่มี `type` ค่าเริ่มต้น ⇒ ปุ่มที่ไม่ใช่ submit ต้องมี `type="button"`
- หน้าร้าน: ใช้ token สี (`text-primary` = กรมท่า · `text-brand-green-dark` = เขียวตัวอักษร/ลิงก์ · `bg-mint-tint` · `bg-muted` · `text-muted-foreground` · `border-border` · `text-destructive`) — ห้าม hex · ห้าม `font-extrabold` / `tracking-tight` และคำว่า `Prompt` เดี่ยว ๆ (`src/styles/typography-utilities.test.ts`) · ห้ามคำว่า "มือสอง" ใน `src` (ใช้ "มือ 2" — `src/test/used-wording.test.ts`) · ห้าม `toLocaleString()` เปล่า (ใช้ `formatNumber`) · ไอคอนจาก `@/lib/icons` เท่านั้น ห้าม `<svg>` เขียนเอง · `components/index.ts` ห้ามเพิ่ม export (FROZEN) — ชิ้นส่วนใหม่ import ตรงจาก `@/components/contract/*`
- `apps/web-shop` tsconfig มี `noUnusedLocals` / `noUnusedParameters` และ **ไฟล์เทสถูก tsc ตรวจด้วย** (include `src`) · tsc ของหน้าร้านอ่าน `@installment/shared` จาก `dist` ⇒ `npm run build --workspace=@installment/shared` ก่อน `tsc` ทุกครั้งที่ shared เปลี่ยน
- React Query (`useQuery`/`useMutation`) · `toast` จาก `sonner` · lazy routes · functional components · ห้าม `alert()`/`confirm()`
- ESLint: หน้าร้านไม่มีคอนฟิก (ห้ามวางแผน `npm run lint` ที่นั่น) · **ห้ามรัน `npm run lint` ที่ไหนเลย** (มี `--fix`) · `apps/web` ใช้ `npx eslint <ไฟล์ที่แตะ>`
- tsc ของ `apps/web` ใช้หน่วยความจำมาก — ล้ม exit 134 ให้รันซ้ำด้วย `NODE_OPTIONS=--max-old-space-size=6144` (เท่า CI) · worktree ที่ยังไม่มี `node_modules` = `npm install` ที่ `$WT` ก่อนเริ่ม
- `src/styles/typography-utilities.test.ts` ล้มบน Windows อย่างเดียว (เรียก `grep`) — จดไว้ ไม่แก้ · `tools/typography-audit/routes.test.mjs` "shopRoutes covers App.tsx" ล้มอยู่แล้วก่อนงานนี้ (`/privacy` ไม่อยู่ใน `SHOP_ROUTES` + การตั้ง `auth` ของ `/orders`) — งานนี้ต้องไม่เพิ่มเหตุล้มใหม่
- Prettier: semi · singleQuote · printWidth 100 · tabWidth 2

## Assumed API contract (reconcile with ข-1)

ทุกเส้นด้านล่างเป็นสิ่งที่หน้าจอในแผนนี้เรียกจริง · คำตอบ 2xx ของ API ห่อ `{ success, data, timestamp }` และ `api` ของหน้าร้านแกะให้แล้ว (`apps/web-shop/src/lib/api.ts`) · error = `{ statusCode, message, code? }` (`code` ส่งต่อเมื่อ status < 500 — `filters/sentry-exception.filter.ts`) · แหล่ง = ข-1 Task ที่ระบุ · **ตัวหนา = ยังไม่อยู่ในข้อความแผน ข-1 ที่อ่านได้ ณ ตอนเขียน (ผู้คุมงานเพิ่มใน ข-1)**

| # | เส้น (`/api/shop/account/…`) | ส่ง | ได้ (200) | error ที่หน้าจอแยกแสดง | ข-1 |
|---|---|---|---|---|---|
| A1 | `POST otp/request` | `{ phone: string }` (หน้าจอส่งเลข 10 หลัก `0812345678` — server รับเฉพาะ 10 หลักขึ้นต้น 0 หรือ 66… ⇒ `isValidPhoneInput` ต้องไม่รับเบอร์บ้าน 9 หลัก) | `{ maskedPhone: string; expiresInSeconds: number }` เหมือนกันทุกเบอร์ (`maskedPhone` รูป `081-***-5678` — หน้าจอไม่แสดงค่านี้ ใช้ `maskThaiPhone` ของเบอร์ที่กรอกเอง) · ตั้ง cookie PENDING · เบอร์ไม่พบ/ลูกค้าเต็มเพดานวันนี้ = 200 แบบเดียวกันโดยไม่ส่ง SMS (หน้าจอห้ามรับปากว่าส่งถึงแน่ — ใช้ "ไม่ได้รับ SMS ภายใน 2 นาที? โทรหาสาขา") | 400 `รบกวนรอ {n} วินาทีก่อนขอ OTP ใหม่` (อ่าน n) · 400 `ใส่ OTP ผิดครบ 3 ครั้งแล้ว — ขอรหัสใหม่ได้ในอีก {m} นาที` (อ่าน m) · 400 `เบอร์โทรไม่ถูกต้อง` · 429 `{ code: 'SHOP_OTP_BUDGET_EXHAUSTED', message }` · 429 ไม่มี `code` = throttle | Task 4, 6 |
| A2 | `POST otp/verify` | `{ otp: string; remember: boolean }` | `ShopAccountSessionView = { verified: true; customerName: string; expiresAt: string; remember: boolean }` · ตั้ง cookie ACTIVE | 400 `OTP ไม่ถูกต้อง (เหลือ {n} ครั้ง)` · 400 ข้อความล็อก (A1) · 400 `OTP หมดอายุ กรุณาขอใหม่` · 400 `กรุณาขอ OTP ใหม่` · 404 `ไม่พบข้อมูลลูกค้า` · อื่น = แสดงข้อความ server (เช่น 400 `รหัส OTP ต้องเป็นตัวเลข 6 หลัก` · 400 `กรุณาลองใหม่อีกครั้ง`) | Task 4, 5, 6 |
| A3 | `GET session` | — | `ShopAccountSessionView` | 401 `ยืนยันตัวตนอีกครั้ง` (ทุกเส้น A3–A15 ที่ไม่มี/หมด/ถูกยกเลิก session) | Task 6 |
| A4 | `POST logout` | `{}` | `{ success: true }` · ล้าง cookie | 401 = ถือว่าออกแล้ว | Task 6 |
| A5 | `POST logout-all` | `{}` | `{ success: true; revokedCount: number }` · ล้าง cookie | 401 = ถือว่าออกแล้ว | Task 6 |
| A6 | `GET contracts` | — | `LiffContractResponse` (`packages/shared/src/liff-types.ts`: `customer.name` · `contracts[]` พร้อม `payments[]` `journey` `warranty` · `purchases[]` · `warrantyTerms[]`) | — | Task 7 |
| A7 | `GET history` | — | `LiffHistoryResponse` (`payments[]` ของทุกสัญญา: `contractNumber` `installmentNo` `amountPaid` `paidDate` `paymentMethod` `lateFee` `receiptId`) | — | Task 7 |
| A8 | `GET profile` | — | `LiffProfileResponse` (`name` · `phone` **ซ่อนที่ server แล้ว** `081-XXX-5678` — ไม่ใช่เบอร์ = ค่าเดิม · ไม่มีเบอร์ = `-` · คำตัดสินเจ้าของ 1 ธ.ค. · หน้าจอยังเรียก `maskThaiPhone` ได้ เพราะซ่อนซ้ำแล้วผลเดิม · `totalPoints` มีในคำตอบ หน้าจอไม่แสดง) | — | Task 7 · ข-1 `a7ce97609` |
| A9 | `GET receipts` | — | `CustomerReceiptRow[] = { id; receiptNumber; receiptType; amount: number; paidDate: string; paymentMethod: string \| null; installmentNo: number \| null; contractNumber: string; hasFile: boolean }` | — | Task 1, 7 |
| A10 | `GET after-sales-cases` | — | `LiffAfterSalesResponse` (ชนิดย้ายไป shared ใน Task 2 ของแผนนี้) | — | Task 7 |
| A11 | `GET early-payoff-quote?contractId=` | — | `LiffEarlyPayoffQuote` | 400 `สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้` · 400 `PENDING_BANK_REFUND_SHOP_MESSAGE` · 400 `กรุณาระบุ contractId` · 404 `ไม่พบสัญญา` — แสดงข้อความ server | Task 7 |
| A12 | `POST pay` | `{ contractId; purpose: 'INSTALLMENT' \| 'PAYOFF'; expectedAmount: number }` | `{ paymentUrl: string; trackingId: string; amount: number }` · return URL = `/contract?ref=<trackingId>` | 400 ทุกตัวแสดงตามตัวอักษร: เพดาน `สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง` (**หน้าร้าน 5 ครั้ง/สัญญา/24 ชม. · 1 แถวต่อครั้ง** — หน้าจอจับคำขึ้นต้น `สร้างลิงก์ชำระเงินได้สูงสุด` เพื่อเลือกกล่อง "สร้าง QR ครบจำนวนแล้ว") · สัญญาไม่ใช่ ACTIVE/OVERDUE/DEFAULT: ค่างวด `SHOP_CONTRACT_NOT_PAYABLE_MESSAGE` / ปิดยอด `สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้` · `shopInstallmentAmountChangedMessage` · `shopPayoffAmountChangedMessage` · `openPayoffIntentShopMessage` · `PENDING_BANK_REFUND_SHOP_MESSAGE` · 404 `ไม่พบสัญญา` / `ไม่พบงวดค้างชำระ` · 400 จาก DTO (`รหัสสัญญาไม่ถูกต้อง` ฯลฯ) · **5xx ทุกตัว = ข้อความกลาง** (production ไม่มี `SHOP_BASE_URL` = 500 ก่อนถึง gateway — ข-1 `a7ce97609` · production ตัดข้อความ 5xx เป็นข้อความกลางอยู่แล้ว) | Task 8 |
| A13 | `GET pay/:trackingId/status` | — | `{ paymentId: string; status: 'PENDING' \| 'PAID' \| 'FAILED'; gatewayRef?: string; gatewayStatus?: string; amount: number; paidAt?: string }` | 404 (แถวของคนอื่น/ไม่มี) · 400 (ไม่ใช่ UUID) · `paymentId` = รหัสงวดเมื่อชำระค่างวดสำเร็จ ไม่งั้น = รหัสแถวติดตาม (**ห้ามเทียบกับ trackingId**) · `FAILED` เกิดหลัง QR หมดอายุ 30 นาทีเท่านั้น · `PENDING` อาจค้างหลังหมดอายุ (เพดานถามผล 60 ครั้งรองรับแล้ว) | Task 8 |
| A14 | `GET contracts/:contractId/document` | เปิดแท็บใหม่ (cookie) | PDF = `inline` · ไม่ใช่ PDF (HTML สัญญาเก่า) = `attachment` (ดาวน์โหลดแทนเปิด) · `nosniff` | ไม่ใช่เจ้าของ = 404 (เบราว์เซอร์แสดง JSON เอง) · ที่เก็บไฟล์ล้มก่อนส่งข้อมูล = 503 JSON ดิบ `{"message":"ดาวน์โหลดเอกสารไม่สำเร็จ กรุณาลองใหม่"}` (ไม่มี envelope) · 401/429 ก็แสดงเป็น JSON ในแท็บใหม่ (ข้อจำกัดที่ยอมรับ — คลาสเดียวกับ LINE) | Task 9 |
| A15 | `GET receipts/:receiptId/download` · `GET sales/:saleId/receipt` | เปิดแท็บใหม่ | PDF `inline` | 404 · 503 / 401 / 429 แบบ A14 | Task 9 |

ฝั่งพนักงาน (`apps/web` — `api` ของ apps/web ตั้ง baseURL `/api` และแกะ envelope):

| # | เส้น | ได้ | ใคร | ข-1 |
|---|---|---|---|---|
| S1 | `GET /customers/:id` และ `GET /customers/:id/detail` | เพิ่มฟิลด์ **`shopAccount: { activeSessions: number; lastSeenAt: string \| null }`** (นับแถว ACTIVE ที่ยังไม่ถูกยกเลิก/ไม่หมดอายุ · `lastSeenAt` ล่าสุดของแถวเหล่านั้น) — **ผู้คุมงานเพิ่มใน ข-1** (ข้อความแผน ข-1 ข้อ 7 เดิมเขียนว่าย้ายมา ข-2 — คำสั่งผู้คุมงาน 30 พ.ย.: API อยู่ ข-1 · หน้าจออยู่ ข-2) · ไม่มีฟิลด์ (API รุ่นเก่า) = หน้าจอไม่แสดงแถว | ทุก role ที่เปิดฟอร์มได้ | **Task 10 (เพิ่ม)** |
| S2 | `POST /customers/:id/shop-account-sessions/revoke` | `{ id: string; revokedCount: number }` · audit `SHOP_ACCOUNT_SESSIONS_REVOKED` ชื่อผู้กด | OWNER / BRANCH_MANAGER (ไม่จำกัดสาขา) · role อื่น 403 | Task 10 |

ไม่ใช้: `GET warranties` (หน้า "ประกันของฉัน" ใช้ `warranty` ของสัญญา + `purchases` จาก A6 ชุดเดียวกับหน้าหลัก — คำขอเดียว) · ข้อความ LINE ทุกตัวไม่เปลี่ยน (ข-1 Global Constraints) ⇒ การอ่านเลขจากข้อความ A1/A2 ใช้ได้

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `packages/shared/src/contract-journey.ts` (ย้าย) + `.test.ts` | ขั้นของแถบสถานะสัญญา (ชื่อชนิดใหม่ `ContractJourneyStep` / `ContractJourneyStepState` — ชื่อเดิมชนกับ `customer-journey.ts`) |
| `packages/shared/src/warranty-timeline.ts` (ย้าย) + `.test.ts` | `bkkDayIndex` · ตำแหน่งแถบเวลาประกันร้าน |
| `packages/shared/src/early-payoff-copy.ts` (ย้าย) + `.test.ts` | ข้อความส่วนลดปิดยอด |
| `packages/shared/src/pay-link-display.ts` (ย้าย) + `.test.ts` (ใหม่) | ป้ายยอดชำระ |
| `packages/shared/src/customer-portal-contact.ts` (ใหม่) + `.test.ts` | `FINANCE_BRANCH_PHONE` |
| `packages/shared/src/after-sales-case.ts` (ใหม่) + `.test.ts` | ชนิดเคสหลังการขายที่ลูกค้าเห็น · โทนป้ายขั้น · ป้ายชนิดเคส |
| `packages/shared/src/customer-receipt-labels.ts` (ใหม่) + `.test.ts` | ป้ายประเภทใบเสร็จที่ลูกค้าเห็น |
| `packages/shared/src/early-payoff-amounts.ts` (ใหม่) + `.test.ts` | ยอดเต็ม/ประหยัดของหน้าปิดยอด (Decimal) |
| `packages/shared/src/customer-portal-exports.test.ts` (ใหม่) | ทุกสูตรข้างบน export จาก index |
| `apps/web/src/pages/liff/**` · `apps/web/src/lib/receipt-labels.ts` | import จาก shared แทนไฟล์ที่ย้าย (พฤติกรรมเดิม) |
| `apps/web-shop/src/lib/portal-paths.ts` (ใหม่) | prefix หน้า/API ของหน้าสัญญา (ที่เดียว) |
| `apps/web-shop/src/lib/api.ts` | ไม่แนบ Bearer + 401 ไม่ออกจากระบบ LINE สำหรับ `/api/shop/account/*` |
| `apps/web-shop/src/lib/analytics.ts` | ไม่โหลด/ไม่ยิงตัวติดตามบนหน้าสัญญา · `syncAnalyticsForRoute` |
| `apps/web-shop/src/types/shop-account.ts` (ใหม่) | ชนิดคำตอบของ `/api/shop/account/*` ที่ shared ไม่มี |
| `apps/web-shop/src/lib/portal-errors.ts` · `portal-format.ts` · `portal-storage.ts` · `portal-copy.ts` · `portal-contract.ts` · `portal-route-state.ts` (ใหม่) | แยก error · จัดรูปวันที่/เงิน/เบอร์ · storage ที่ไม่มีข้อมูลลูกค้า · ข้อความทั้งหมด · สูตรหน้าสัญญา |
| `apps/web-shop/src/lib/portal-api.ts` (ใหม่) | ทาง HTTP เดียวของหน้าสัญญา + ตัวจัดการ session หมด |
| `apps/web-shop/src/hooks/useShopAccount.ts` · `useCountdown.ts` (ใหม่) | query/mutation ทั้งหมด · นับถอยหลัง |
| `apps/web-shop/src/components/contract/*` (ใหม่) | `PortalPage` · `PortalGate` · `PortalLinks` · `JourneySteps` · `WarrantyTimelineBar` · `DeviceWarrantyCard` · `WarrantyTermsDialog` · `AfterSalesCaseCard` · `HistoryNav` |
| `apps/web-shop/src/pages/contract/*` (ใหม่) | 8 หน้า + `home/*` · `pay/*` |
| `apps/web-shop/src/test/http-error.ts` · `portal-fixtures.ts` · `portal-test-utils.tsx` (ใหม่) | ตัวช่วยเทส |
| `apps/web-shop/src/App.tsx` · `components/layout/ShopHeader.tsx` · `pages/auth/LoginPage.tsx` · `pages/auth/LineCallbackPage.tsx` · `pages/account/AccountPage.tsx` · `lib/copy.ts` · `lib/contract-menu-badge.ts` (ใหม่) | เส้นทาง + ทางเข้า + ข้อความล็อกอิน LINE + ป้าย "ใหม่" ของเมนูถึงสิ้น ม.ค. 2570 |
| `apps/web-shop/public/sitemap.xml` (คอมเมนต์) · `firebase.json` (X-Robots-Tag) · `tools/typography-audit/routes.mjs` · `apps/web-shop/src/test/contract-portal-exclusions.test.ts` | กันการเก็บหน้า (noindex ไม่ใช่ robots Disallow) + รายการเส้นทางของตัวตรวจตัวอักษร |
| `apps/web/src/components/customer/ShopAccessStatusRow.tsx` (ใหม่) + `.test.tsx` · `pages/CustomerDetailPage/types.ts` · `pages/CustomerDetailPage/components/EditCustomerDialog.tsx` · `components/contract/CustomerEditModal.tsx` + เทส `*.shopAccess.test.tsx` สองไฟล์ (ใหม่) | แถว "เข้าระบบหน้าร้าน" ฝั่งพนักงาน (กระดาน 15) |
| `.claude/rules/frontend.md` | กติกาของหน้าสัญญาในหน้าร้าน |

---

### Task 1: ย้ายสูตรของหน้า LINE ไป `packages/shared` (แถบสถานะ · แถบเวลาประกัน · ข้อความปิดยอด · ป้ายยอดชำระ)

**Files:**
- Move: `apps/web/src/pages/liff/components/contract-journey.ts` → `packages/shared/src/contract-journey.ts` (+ `contract-journey.test.ts`)
- Move: `apps/web/src/pages/liff/components/warranty-timeline.ts` → `packages/shared/src/warranty-timeline.ts` (+ `warranty-timeline.test.ts`)
- Move: `apps/web/src/pages/liff/early-payoff-copy.ts` → `packages/shared/src/early-payoff-copy.ts` (+ `early-payoff-copy.test.ts`)
- Move: `apps/web/src/pages/liff/pay-link-display.ts` → `packages/shared/src/pay-link-display.ts`
- Create: `packages/shared/src/pay-link-display.test.ts` · `packages/shared/src/customer-portal-exports.test.ts`
- Modify: `packages/shared/src/index.ts` (ต่อจาก `export * from './liff-pay-intent';`)
- Modify: `apps/web/src/pages/liff/components/LiffJourneyCard.tsx:2-4` · `apps/web/src/pages/liff/components/LiffWarrantyCard.tsx:3,6` · `apps/web/src/pages/liff/LiffEarlyPayoff.tsx:25-30` · `apps/web/src/pages/liff/LiffPayment.tsx:27-28`

**Interfaces:**
- Consumes: `LiffContractJourney` · `LiffDeviceWarranty` · `LiffPayAmountKind` · `LiffPayAllocationLine` จาก `packages/shared/src/liff-types.ts`
- Produces (export จาก `@installment/shared`):
  - `type ContractJourneyStepState = 'done' | 'current' | 'upcoming'` · `interface ContractJourneyStep { key: 'CREDIT_CHECK' | 'CREDIT_APPROVED' | 'INSTALLING' | 'FINISHED'; label: string; state: ContractJourneyStepState; caption: string }`
  - `journeySteps(j: LiffContractJourney, fmt: (iso: string) => string): ContractJourneyStep[]` · `journeyProgressIndex(steps: ContractJourneyStep[]): number` · `journeyFootnote(j, totalMonths: number, fmt): string | null`
  - `bkkDayIndex(fromIso: string, to: Date): number` · `interface WarrantyTimeline { exchangePct: number; todayPct: number; exchangePassed: boolean }` · `warrantyTimeline(d: LiffDeviceWarranty, now?: Date): WarrantyTimeline | null`
  - `interface EarlyPayoffDiscountCopy { badge; sectionLabel; rowLabel; note: string | null; infoNote }` · `earlyPayoffDiscountCopy(q: { discount: number; discountPct?: number | null; dueMonths?: number | null }): EarlyPayoffDiscountCopy`
  - `payAmountLabel(kind: LiffPayAmountKind | undefined): string` · `payAllocationLineLabel(line: LiffPayAllocationLine): string`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`packages/shared/src/customer-portal-exports.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import * as shared from './index';

/** CRM ก้อน 3 — สูตรที่หน้า LINE การเงินและหน้า "สัญญาของฉัน" ของหน้าร้านใช้ร่วมกัน ต้อง export จาก index */
describe('สูตรหน้าลูกค้าใน packages/shared', () => {
  it.each([
    'journeySteps',
    'journeyProgressIndex',
    'journeyFootnote',
    'bkkDayIndex',
    'warrantyTimeline',
    'earlyPayoffDiscountCopy',
    'payAmountLabel',
    'payAllocationLineLabel',
  ])('%s', (name) => {
    expect(typeof (shared as Record<string, unknown>)[name]).toBe('function');
  });
});
```

`packages/shared/src/pay-link-display.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { payAllocationLineLabel, payAmountLabel } from './pay-link-display';

describe('ป้ายยอดของลิงก์ชำระ (ย้ายจากหน้า LINE)', () => {
  it('หัวยอดตามชนิดที่ server ส่ง · ไม่รู้จัก = "ยอดที่ต้องชำระ"', () => {
    expect(payAmountLabel('PAYOFF')).toBe('ยอดปิดสัญญา');
    expect(payAmountLabel('OUTSTANDING')).toBe('ยอดค้างชำระ');
    expect(payAmountLabel('PROMISE')).toBe('ยอดนัดชำระ');
    expect(payAmountLabel('DUE')).toBe('ยอดที่ต้องชำระ');
    expect(payAmountLabel(undefined)).toBe('ยอดที่ต้องชำระ');
  });

  it('แถว "นำไปชำระ (งวดเก่าก่อน)"', () => {
    expect(payAllocationLineLabel({ kind: 'INSTALLMENT', installmentNo: 5, amount: 1515.83 })).toBe(
      'งวดที่ 5 · ค่างวด',
    );
    expect(payAllocationLineLabel({ kind: 'LATE_FEE', installmentNo: 3, amount: 50 })).toBe(
      'งวดที่ 3 · ค่าปรับล่าช้า',
    );
    expect(payAllocationLineLabel({ kind: 'SURPLUS', amount: 10 })).toBe(
      'ส่วนเกิน · เก็บเป็นเงินรับล่วงหน้า',
    );
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/packages/shared" && npx vitest run src/customer-portal-exports.test.ts src/pay-link-display.test.ts
```

Expected: FAIL — `Failed to resolve import "./pay-link-display"` และ 8 เคสของ exports ได้ `undefined`

- [ ] **Step 3: ย้ายไฟล์**

```bash
cd "$WT"
git mv apps/web/src/pages/liff/components/contract-journey.ts packages/shared/src/contract-journey.ts
git mv apps/web/src/pages/liff/components/contract-journey.test.ts packages/shared/src/contract-journey.test.ts
git mv apps/web/src/pages/liff/components/warranty-timeline.ts packages/shared/src/warranty-timeline.ts
git mv apps/web/src/pages/liff/components/warranty-timeline.test.ts packages/shared/src/warranty-timeline.test.ts
git mv apps/web/src/pages/liff/early-payoff-copy.ts packages/shared/src/early-payoff-copy.ts
git mv apps/web/src/pages/liff/early-payoff-copy.test.ts packages/shared/src/early-payoff-copy.test.ts
git mv apps/web/src/pages/liff/pay-link-display.ts packages/shared/src/pay-link-display.ts
```

(`git mv` แค่ย้ายใน index — ไม่ใช่ commit)

- [ ] **Step 4: แก้ import ในไฟล์ที่ย้าย**

`packages/shared/src/contract-journey.ts` — แทนทั้งไฟล์ (ตรรกะเดิมทุกบรรทัด เปลี่ยนเฉพาะ import และชื่อชนิด):

```ts
import type { LiffContractJourney } from './liff-types';

/** ชื่อไม่ใช้ `JourneyStep` — ชื่อนั้นเป็นของการเดินทางของลูกค้าฝั่งพนักงาน (`customer-journey.ts`) */
export type ContractJourneyStepState = 'done' | 'current' | 'upcoming';

export interface ContractJourneyStep {
  key: 'CREDIT_CHECK' | 'CREDIT_APPROVED' | 'INSTALLING' | 'FINISHED';
  label: string;
  state: ContractJourneyStepState;
  caption: string;
}

/**
 * แถบ "สถานะของคุณ" (CRM ก้อน 2 · แบบหน้าจอที่เจ้าของอนุมัติ 29 พ.ย.) — สัญญาเก่าไม่มีใบอนุมัติเริ่มที่ "กำลังผ่อน"
 * ใช้ร่วมกันโดยหน้า LINE การเงิน และหน้า "สัญญาของฉัน" ของหน้าร้าน (CRM ก้อน 3)
 */
export function journeySteps(
  j: LiffContractJourney,
  fmt: (iso: string) => string,
): ContractJourneyStep[] {
  const steps: ContractJourneyStep[] = [];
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
    steps.push({
      key: 'FINISHED',
      label: 'ผ่อนหมด',
      state: 'upcoming',
      caption: `อีก ${j.remainingInstallments} งวด`,
    });
  }
  return steps;
}

/** จุดที่เส้นสีเขียวไปถึง — จุดปัจจุบัน หรือจุดสุดท้ายเมื่อผ่านหมดแล้ว */
export function journeyProgressIndex(steps: ContractJourneyStep[]): number {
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

`packages/shared/src/warranty-timeline.ts:1` — `import type { LiffDeviceWarranty } from '@installment/shared';` → `import type { LiffDeviceWarranty } from './liff-types';` (บรรทัดอื่นไม่แตะ)

`packages/shared/src/pay-link-display.ts:1` — `import type { LiffPayAllocationLine, LiffPayAmountKind } from '@installment/shared';` → `import type { LiffPayAllocationLine, LiffPayAmountKind } from './liff-types';`

`packages/shared/src/contract-journey.test.ts:2` — `import type { LiffContractJourney } from '@installment/shared';` → `import type { LiffContractJourney } from './liff-types';`

`packages/shared/src/warranty-timeline.test.ts:2` — `import type { LiffDeviceWarranty } from '@installment/shared';` → `import type { LiffDeviceWarranty } from './liff-types';`

(`early-payoff-copy.ts` / `.test.ts` ไม่มี import ข้าม package — ไม่ต้องแก้)

`packages/shared/src/index.ts` — ต่อจากบรรทัด `export * from './liff-pay-intent';`:

```ts
export * from './contract-journey';
export * from './warranty-timeline';
export * from './early-payoff-copy';
export * from './pay-link-display';
```

- [ ] **Step 5: ชี้หน้า LINE ไปที่ shared**

`apps/web/src/pages/liff/components/LiffJourneyCard.tsx` — แทนบรรทัด 2 และ 4:

```ts
import {
  journeyFootnote,
  journeyProgressIndex,
  journeySteps,
  type LiffContractJourney,
} from '@installment/shared';
```

(ลบบรรทัด `import type { LiffContractJourney } from '@installment/shared';` และ `import { journeyFootnote, journeyProgressIndex, journeySteps } from './contract-journey';` · คง `import { formatDateMedium } from '@/utils/formatters';`)

`apps/web/src/pages/liff/components/LiffWarrantyCard.tsx` — แทนบรรทัด 3 ด้วย `import { warrantyTimeline, type LiffDeviceWarranty } from '@installment/shared';` และลบบรรทัด 6 `import { warrantyTimeline } from './warranty-timeline';`

`apps/web/src/pages/liff/LiffEarlyPayoff.tsx` — แทนบรรทัด 25-30 (`import { earlyPayoffDiscountCopy } from './early-payoff-copy';` + บรรทัดว่าง + `import type { LiffEarlyPayoffQuote as EarlyPayoffQuote, LiffContractResponse } from '@installment/shared';`) ด้วย:

```ts
import {
  earlyPayoffDiscountCopy,
  type LiffEarlyPayoffQuote as EarlyPayoffQuote,
  type LiffContractResponse,
} from '@installment/shared';
```

`apps/web/src/pages/liff/LiffPayment.tsx` — แทนบรรทัด 27-28 ด้วย:

```ts
import {
  liffPayIntentRequest,
  payAllocationLineLabel,
  payAmountLabel,
  type LiffPaymentLinkData as PaymentLinkData,
} from '@installment/shared';
```

- [ ] **Step 6: รันเทสให้ผ่าน**

```bash
cd "$WT/packages/shared" && npx vitest run
cd "$WT" && npm run build --workspace=@installment/shared
cd "$WT/apps/web" && npx vitest run src/pages/liff
cd "$WT/apps/web" && npx tsc --noEmit
grep -rn "contract-journey'\|warranty-timeline'\|early-payoff-copy'\|pay-link-display'" "$WT/apps/web/src" || echo "ไม่เหลือ import ไฟล์เดิม"
```

Expected: shared ผ่านทุกไฟล์ (รวม 3 ไฟล์ที่ย้ายมา + 2 ไฟล์ใหม่) · build สำเร็จ · LIFF ผ่านทุกไฟล์ (`LiffJourneyCard` · `LiffWarrantyCard` · `LiffPayment.labels` · `LiffContract.cards` ฯลฯ) · tsc 0 error · grep พิมพ์ "ไม่เหลือ import ไฟล์เดิม"

- [ ] **Step 7: หยุด — ไม่ commit** (รอเจ้าของสั่ง)

---

### Task 2: ตัวช่วยใหม่ใน `packages/shared` (เบอร์การเงิน · เคสหลังการขาย · ป้ายใบเสร็จ · ยอดปิด) + หน้า LINE ใช้ร่วม

**Files:**
- Create: `packages/shared/src/customer-portal-contact.ts` + `customer-portal-contact.test.ts`
- Create: `packages/shared/src/after-sales-case.ts` + `after-sales-case.test.ts`
- Create: `packages/shared/src/customer-receipt-labels.ts` + `customer-receipt-labels.test.ts`
- Create: `packages/shared/src/early-payoff-amounts.ts` + `early-payoff-amounts.test.ts`
- Modify: `packages/shared/src/index.ts` · `packages/shared/src/customer-portal-exports.test.ts`
- Modify: `apps/web/src/pages/liff/liff-contact.ts:5` · `apps/web/src/pages/liff/components/MyAfterSalesCases.tsx:8-46` · `apps/web/src/lib/receipt-labels.ts` (ท้ายไฟล์) · `apps/web/src/pages/liff/LiffEarlyPayoff.tsx` (บรรทัด `const baseBeforeDiscount =` … `const savings =` และ `baseBeforeDiscount + quote.unpaidLateFees`)

**Interfaces:**
- Consumes: Task 1 (index export) · `LiffEarlyPayoffQuote` (`liff-types.ts`)
- Produces (export จาก `@installment/shared`):
  - `FINANCE_BRANCH_PHONE: { readonly display: '063-134-6356'; readonly href: 'tel:0631346356' }`
  - `interface LiffAfterSalesStep { title: string; state: 'done' | 'now' | 'idle'; hint: string | null }` · `interface LiffAfterSalesCase { caseNumber; outcome: 'REPAIR' | 'SAME_MODEL_EXCHANGE' | 'PRICED_EXCHANGE' | 'CASH_SAME_MODEL_EXCHANGE' | null; stageLabel; deviceName; branchName; steps: LiffAfterSalesStep[]; updatedAt: string; costLine: string }` · `interface LiffAfterSalesResponse { linked: boolean; cases: LiffAfterSalesCase[] }`
  - `type AfterSalesStageTone = 'warning' | 'primary' | 'neutral'` · `afterSalesStageTone(label: string): AfterSalesStageTone` · `afterSalesOutcomeLabel(outcome: LiffAfterSalesCase['outcome']): string | null`
  - `CUSTOMER_RECEIPT_TYPE_LABELS: Readonly<Record<string, string>>` · `customerReceiptLabel(r: { receiptType: string; installmentNo: number | null }): string`
  - `interface EarlyPayoffAmounts { baseBeforeDiscount: number; savings: number; fullWithFees: number }` · `earlyPayoffAmounts(q: Pick<LiffEarlyPayoffQuote, 'totalPayoff' | 'discount' | 'unpaidLateFees' | 'partiallyPaidCredit'>): EarlyPayoffAmounts`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`packages/shared/src/customer-portal-contact.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { FINANCE_BRANCH_PHONE } from './customer-portal-contact';

describe('เบอร์สาขาเรื่องค่างวด/รหัส/ชำระ/ปิดยอด (คำตัดสินเจ้าของ 30 พ.ย. 2026)', () => {
  it('063-134-6356 ทั้งข้อความและลิงก์โทร', () => {
    expect(FINANCE_BRANCH_PHONE).toEqual({ display: '063-134-6356', href: 'tel:0631346356' });
  });
});
```

`packages/shared/src/after-sales-case.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { afterSalesOutcomeLabel, afterSalesStageTone } from './after-sales-case';

describe('เคสหลังการขายที่ลูกค้าเห็น', () => {
  it('โทนป้ายขั้น: รอทำ = warning · รอลูกค้ามา = primary · อื่น = neutral', () => {
    for (const label of ['กำลังซ่อม', 'รอผู้จัดการยืนยัน', 'รออนุมัติ', 'รับเรื่องแล้ว']) {
      expect(afterSalesStageTone(label)).toBe('warning');
    }
    expect(afterSalesStageTone('รอรับเครื่อง')).toBe('primary');
    expect(afterSalesStageTone('รอทำสัญญาใหม่')).toBe('primary');
    expect(afterSalesStageTone('ปิดเคส')).toBe('neutral');
    expect(afterSalesStageTone('ป้ายที่ไม่รู้จัก')).toBe('neutral');
  });

  it('ชื่อชนิดเคส', () => {
    expect(afterSalesOutcomeLabel('REPAIR')).toBe('ส่งซ่อม');
    expect(afterSalesOutcomeLabel('SAME_MODEL_EXCHANGE')).toBe('เปลี่ยนเครื่อง');
    expect(afterSalesOutcomeLabel('CASH_SAME_MODEL_EXCHANGE')).toBe('เปลี่ยนเครื่อง');
    expect(afterSalesOutcomeLabel('PRICED_EXCHANGE')).toBe('เปลี่ยนรุ่น');
    expect(afterSalesOutcomeLabel(null)).toBeNull();
  });
});
```

`packages/shared/src/customer-receipt-labels.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CUSTOMER_RECEIPT_TYPE_LABELS, customerReceiptLabel } from './customer-receipt-labels';

describe('ป้ายใบเสร็จที่ลูกค้าเห็น (LINE + หน้าร้าน)', () => {
  it('ชุดเดียวกับหน้า "ใบเสร็จของฉัน" ใน LINE', () => {
    expect(CUSTOMER_RECEIPT_TYPE_LABELS).toEqual({
      INSTALLMENT: 'ค่างวด',
      PAYMENT: 'ค่างวด',
      DOWN_PAYMENT: 'เงินดาวน์',
      EARLY_PAYOFF: 'ปิดยอด',
      CREDIT_NOTE: 'ใบลดหนี้',
      RESCHEDULE_FEE: 'ปรับดิว',
      ADVANCE_SURPLUS: 'เงินรับล่วงหน้า',
    });
  });

  it('ใบผูกงวด = "ค่างวด งวดที่ 4" (mockup History) · ไม่ผูกงวด = ป้ายอย่างเดียว · ไม่รู้จัก = "ใบเสร็จ"', () => {
    expect(customerReceiptLabel({ receiptType: 'INSTALLMENT', installmentNo: 4 })).toBe('ค่างวด งวดที่ 4');
    expect(customerReceiptLabel({ receiptType: 'EARLY_PAYOFF', installmentNo: null })).toBe('ปิดยอด');
    expect(customerReceiptLabel({ receiptType: 'SOMETHING_NEW', installmentNo: null })).toBe('ใบเสร็จ');
  });
});
```

`packages/shared/src/early-payoff-amounts.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { earlyPayoffAmounts } from './early-payoff-amounts';

describe('ยอดบนหน้าปิดยอด (สูตรเดียวกับหน้า LINE)', () => {
  it('ตัวเลขของ mockup EarlyPayoff: ยอดปิด 10,126.65 ส่วนลด 1,999.99', () => {
    expect(
      earlyPayoffAmounts({ totalPayoff: 10126.65, discount: 1999.99, unpaidLateFees: 0, partiallyPaidCredit: 0 }),
    ).toEqual({ baseBeforeDiscount: 12126.64, savings: 1999.99, fullWithFees: 12126.64 });
  });

  it('มีค่าปรับค้างและยอดชำระบางส่วน — คิดด้วย Decimal ไม่มีเศษทศนิยมลอย', () => {
    expect(
      earlyPayoffAmounts({ totalPayoff: 10000.1, discount: 2000.2, unpaidLateFees: 100.1, partiallyPaidCredit: 50.3 }),
    ).toEqual({ baseBeforeDiscount: 11950.5, savings: 2050.5, fullWithFees: 12050.6 });
  });
});
```

`packages/shared/src/customer-portal-exports.test.ts` — เพิ่มชื่อในรายการ `it.each([...])` ต่อจาก `'payAllocationLineLabel',`:

```ts
    'afterSalesStageTone',
    'afterSalesOutcomeLabel',
    'customerReceiptLabel',
    'earlyPayoffAmounts',
```

และเพิ่มเคสท้าย describe:

```ts
  it('FINANCE_BRANCH_PHONE · CUSTOMER_RECEIPT_TYPE_LABELS', () => {
    expect(shared.FINANCE_BRANCH_PHONE.display).toBe('063-134-6356');
    expect(shared.CUSTOMER_RECEIPT_TYPE_LABELS.INSTALLMENT).toBe('ค่างวด');
  });
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/packages/shared" && npx vitest run src/customer-portal-contact.test.ts src/after-sales-case.test.ts src/customer-receipt-labels.test.ts src/early-payoff-amounts.test.ts src/customer-portal-exports.test.ts
```

Expected: FAIL — resolve import ไม่ได้ 4 ไฟล์ · exports ใหม่เป็น `undefined`

- [ ] **Step 3: เขียนโค้ด**

`packages/shared/src/customer-portal-contact.ts`:

```ts
/**
 * เบอร์สาขาเรื่องรหัส ค่างวด ชำระเงิน ปิดยอด — คำตัดสินเจ้าของ 30 พ.ย. 2026 (mockup PR ข-2)
 * ค่าเดียวกับ `FINANCE_CONTACT_PHONE` ของ API (บอทการเงิน/ข้อความระบบ) · หน้า LINE การเงินและหน้า "สัญญาของฉัน" ของหน้าร้านอ่านที่นี่
 * (เรื่องเครื่อง ประกัน ซ่อม ใช้เบอร์หน้าร้าน `shopInfo.phoneDisplay` ของ apps/web-shop)
 */
export const FINANCE_BRANCH_PHONE = {
  display: '063-134-6356',
  href: 'tel:0631346356',
} as const;
```

`packages/shared/src/after-sales-case.ts`:

```ts
/**
 * เคสหลังการขายที่ลูกค้าเห็น — รูปคำตอบของ `GET /line-oa/liff/my-after-sales-cases` และ
 * `GET /api/shop/account/after-sales-cases` (ตัวสร้างเดียวกันฝั่ง API `liff-after-sales.service.ts`)
 */
export interface LiffAfterSalesStep {
  title: string;
  state: 'done' | 'now' | 'idle';
  hint: string | null;
}

export interface LiffAfterSalesCase {
  caseNumber: string;
  outcome: 'REPAIR' | 'SAME_MODEL_EXCHANGE' | 'PRICED_EXCHANGE' | 'CASH_SAME_MODEL_EXCHANGE' | null;
  stageLabel: string;
  deviceName: string;
  branchName: string;
  steps: LiffAfterSalesStep[];
  updatedAt: string;
  costLine: string;
}

export interface LiffAfterSalesResponse {
  linked: boolean;
  cases: LiffAfterSalesCase[];
}

/** warning = ร้านกำลังทำ · primary = รอลูกค้ามาสาขา · neutral = ปิดเคส / ยกเลิก / ป้ายที่ไม่รู้จัก */
export type AfterSalesStageTone = 'warning' | 'primary' | 'neutral';

const WARNING_STAGE_LABELS: ReadonlySet<string> = new Set([
  'กำลังซ่อม',
  'รอผู้จัดการยืนยัน',
  'รออนุมัติ',
  'รับเรื่องแล้ว',
]);
// 'รอทำสัญญาใหม่' = PRICED อนุมัติแล้ว ลูกค้าต้องมาสาขา (คู่กับ 'รอรับเครื่อง')
const PRIMARY_STAGE_LABELS: ReadonlySet<string> = new Set(['รอรับเครื่อง', 'รอทำสัญญาใหม่']);

export function afterSalesStageTone(label: string): AfterSalesStageTone {
  if (WARNING_STAGE_LABELS.has(label)) return 'warning';
  if (PRIMARY_STAGE_LABELS.has(label)) return 'primary';
  return 'neutral';
}

const OUTCOME_LABEL: Record<NonNullable<LiffAfterSalesCase['outcome']>, string> = {
  REPAIR: 'ส่งซ่อม',
  SAME_MODEL_EXCHANGE: 'เปลี่ยนเครื่อง',
  CASH_SAME_MODEL_EXCHANGE: 'เปลี่ยนเครื่อง',
  PRICED_EXCHANGE: 'เปลี่ยนรุ่น',
};

export function afterSalesOutcomeLabel(outcome: LiffAfterSalesCase['outcome']): string | null {
  return outcome ? OUTCOME_LABEL[outcome] : null;
}
```

`packages/shared/src/customer-receipt-labels.ts`:

```ts
/**
 * ป้ายประเภทใบเสร็จที่ลูกค้าเห็น — หน้า "ใบเสร็จของฉัน" ใน LINE (`apps/web/src/lib/receipt-labels.ts`) และหน้าร้าน
 * (ใบค่างวดที่ระบบออกใช้ประเภท INSTALLMENT · PAYMENT = ใบรุ่นเก่า)
 */
export const CUSTOMER_RECEIPT_TYPE_LABELS: Readonly<Record<string, string>> = {
  INSTALLMENT: 'ค่างวด',
  PAYMENT: 'ค่างวด',
  DOWN_PAYMENT: 'เงินดาวน์',
  EARLY_PAYOFF: 'ปิดยอด',
  CREDIT_NOTE: 'ใบลดหนี้',
  RESCHEDULE_FEE: 'ปรับดิว',
  ADVANCE_SURPLUS: 'เงินรับล่วงหน้า',
};

/** "ค่างวด งวดที่ 4" — ป้ายที่ไม่รู้จัก = "ใบเสร็จ" (ไม่โชว์รหัสดิบ) */
export function customerReceiptLabel(r: { receiptType: string; installmentNo: number | null }): string {
  const label = CUSTOMER_RECEIPT_TYPE_LABELS[r.receiptType] ?? 'ใบเสร็จ';
  return r.installmentNo ? `${label} งวดที่ ${r.installmentNo}` : label;
}
```

`packages/shared/src/early-payoff-amounts.ts`:

```ts
import Decimal from 'decimal.js';
import type { LiffEarlyPayoffQuote } from './liff-types';

export interface EarlyPayoffAmounts {
  /** "ยอดเต็มก่อนหักส่วนลด" — ฐานเดียวกับ totalPayoff (รวม VAT) จึงลบส่วนลดแล้วเท่ายอดที่ต้องชำระ */
  baseBeforeDiscount: number;
  /** "ประหยัด …" = ส่วนลด + ยอดชำระบางส่วนที่หักให้ */
  savings: number;
  /** "จากยอดเต็ม …" = ยอดเต็ม + ค่าปรับค้าง */
  fullWithFees: number;
}

/**
 * ยอดบนหน้าปิดยอด — สูตรเดิมของหน้า LINE (`LiffEarlyPayoff.tsx`) ย้ายมาให้หน้าร้านใช้ร่วม (CRM ก้อน 3) และคิดด้วย Decimal
 * (หน้าเดิมบวกลบ number ตรง ๆ) — ผลปัด 2 ตำแหน่ง
 */
export function earlyPayoffAmounts(
  q: Pick<LiffEarlyPayoffQuote, 'totalPayoff' | 'discount' | 'unpaidLateFees' | 'partiallyPaidCredit'>,
): EarlyPayoffAmounts {
  const total = new Decimal(q.totalPayoff);
  const discount = new Decimal(q.discount);
  const fees = new Decimal(q.unpaidLateFees);
  const credit = new Decimal(q.partiallyPaidCredit);
  const base = total.plus(discount).minus(fees).plus(credit);
  return {
    baseBeforeDiscount: base.toDecimalPlaces(2).toNumber(),
    savings: discount.plus(credit).toDecimalPlaces(2).toNumber(),
    fullWithFees: base.plus(fees).toDecimalPlaces(2).toNumber(),
  };
}
```

`packages/shared/src/index.ts` — ต่อจากบรรทัด `export * from './pay-link-display';` (Task 1):

```ts
export * from './customer-portal-contact';
export * from './after-sales-case';
export * from './customer-receipt-labels';
export * from './early-payoff-amounts';
```

- [ ] **Step 4: หน้า LINE ใช้ของใน shared (ข้อความ/สีเดิมทุกตัว)**

`apps/web/src/pages/liff/liff-contact.ts` — แทนบรรทัด 5 `export const LIFF_BRANCH_PHONE = '063-134-6356';` ด้วย:

```ts
export const LIFF_BRANCH_PHONE = FINANCE_BRANCH_PHONE.display;
```

และเพิ่มบรรทัดแรกของไฟล์: `import { FINANCE_BRANCH_PHONE } from '@installment/shared';`

`apps/web/src/pages/liff/components/MyAfterSalesCases.tsx` — แทนบรรทัด 8-46 (ตั้งแต่ `// เว็บคอปปี้ของ API contract` ถึงจบฟังก์ชัน `stageChipClass`) ด้วย:

```ts
import {
  afterSalesStageTone,
  type AfterSalesStageTone,
  type LiffAfterSalesResponse,
  type LiffAfterSalesStep,
} from '@installment/shared';

// ชนิดย้ายไป packages/shared (CRM ก้อน 3 — หน้าร้านใช้ร่วม) · คง export เดิมให้ไฟล์ที่ import จากที่นี่
export type { LiffAfterSalesCase, LiffAfterSalesResponse, LiffAfterSalesStep } from '@installment/shared';

// ตาม frontend.md: ชิปสีต้องมีข้อความเสมอ (ห้ามสื่อความหมายด้วยสีอย่างเดียว) และใช้ token เท่านั้น
const STAGE_CHIP_CLASS: Record<AfterSalesStageTone, string> = {
  warning: 'bg-warning/10 text-warning-strong',
  primary: 'bg-primary/10 text-primary',
  neutral: 'bg-muted text-muted-foreground',
};

function stageChipClass(label: string): string {
  return STAGE_CHIP_CLASS[afterSalesStageTone(label)];
}
```

(import 6 บรรทัดแรกของไฟล์คงเดิม — ย้าย import ชุดนี้ขึ้นไปอยู่ใต้ import เดิมได้ตาม Prettier)

`apps/web/src/lib/receipt-labels.ts` — เพิ่มบรรทัดแรก `import { CUSTOMER_RECEIPT_TYPE_LABELS } from '@installment/shared';` และแทน object `LIFF_RECEIPT_TYPE_LABELS` ท้ายไฟล์ด้วย:

```ts
export const LIFF_RECEIPT_TYPE_LABELS: Record<
  string,
  { label: string; variant: 'success' | 'info' | 'secondary' }
> = {
  INSTALLMENT: { label: CUSTOMER_RECEIPT_TYPE_LABELS.INSTALLMENT, variant: 'success' },
  PAYMENT: { label: CUSTOMER_RECEIPT_TYPE_LABELS.PAYMENT, variant: 'success' },
  DOWN_PAYMENT: { label: CUSTOMER_RECEIPT_TYPE_LABELS.DOWN_PAYMENT, variant: 'info' },
  EARLY_PAYOFF: { label: CUSTOMER_RECEIPT_TYPE_LABELS.EARLY_PAYOFF, variant: 'info' },
  CREDIT_NOTE: { label: CUSTOMER_RECEIPT_TYPE_LABELS.CREDIT_NOTE, variant: 'secondary' },
  RESCHEDULE_FEE: { label: CUSTOMER_RECEIPT_TYPE_LABELS.RESCHEDULE_FEE, variant: 'info' },
  ADVANCE_SURPLUS: { label: CUSTOMER_RECEIPT_TYPE_LABELS.ADVANCE_SURPLUS, variant: 'info' },
};
```

`apps/web/src/pages/liff/LiffEarlyPayoff.tsx`:
- import ของ shared (Task 1 Step 5) เพิ่ม `earlyPayoffAmounts,` ต่อจาก `earlyPayoffDiscountCopy,`
- แทน 3 บรรทัด `const baseBeforeDiscount =` / `quote.totalPayoff + quote.discount - quote.unpaidLateFees + quote.partiallyPaidCredit;` / `const savings = quote.discount + quote.partiallyPaidCredit;` ด้วย `const { baseBeforeDiscount, savings, fullWithFees } = earlyPayoffAmounts(quote);` (คงคอมเมนต์เหนือบรรทัดเดิม)
- แทน `formatNumber(baseBeforeDiscount + quote.unpaidLateFees)` ด้วย `formatNumber(fullWithFees)`

- [ ] **Step 5: รันเทสให้ผ่าน**

```bash
cd "$WT/packages/shared" && npx vitest run
cd "$WT" && npm run build --workspace=@installment/shared
cd "$WT/apps/web" && npx vitest run src/pages/liff src/lib/receipt-labels.test.ts
cd "$WT/apps/web" && npx tsc --noEmit
cd "$WT/apps/web" && npx eslint src/pages/liff/liff-contact.ts src/pages/liff/components/MyAfterSalesCases.tsx src/lib/receipt-labels.ts src/pages/liff/LiffEarlyPayoff.tsx src/pages/liff/LiffPayment.tsx src/pages/liff/components/LiffJourneyCard.tsx src/pages/liff/components/LiffWarrantyCard.tsx
```

Expected: ทุกเทสผ่าน (`MyAfterSalesCases.test.tsx` รวมเคส 'ป้าย "รอทำสัญญาใหม่" … ใช้ชิปสีหลัก' · `receipt-labels.test.ts` · `LiffFinanceVerify.*` ที่อ่านเบอร์ 063-134-6356) · tsc 0 error · eslint ไม่มี error

- [ ] **Step 6: หยุด — ไม่ commit**

---

### Task 3: ฐานความเป็นส่วนตัวของหน้าร้าน (prefix ที่เดียว · ไม่แนบ Bearer · ไม่โหลด/ไม่ยิงตัวติดตาม · ไม่นับสถิติ)

**Files:**
- Create: `apps/web-shop/src/lib/portal-paths.ts` + `apps/web-shop/src/lib/portal-paths.test.ts`
- Modify: `apps/web-shop/src/lib/api.ts` (request interceptor + 401 handler) · `apps/web-shop/src/lib/api.unauthorized.test.ts`
- Modify: `apps/web-shop/src/lib/analytics.ts` (`syncTracker` · `track` · ฟังก์ชันใหม่ `syncAnalyticsForRoute`) · `apps/web-shop/src/lib/analytics.test.ts`
- Modify: `apps/web-shop/src/App.tsx` (`RouteTracker` เท่านั้น)
- Create: `apps/web-shop/src/App.portal-tracking.test.tsx`

**Interfaces:**
- Consumes: —
- Produces:
  - `PORTAL_PAGE_PREFIX = '/contract'` · `PORTAL_API_PREFIX = '/api/shop/account'` · `isPortalPagePath(pathOrUrl: string): boolean` · `isPortalApiUrl(url: string | undefined): boolean`
  - `syncAnalyticsForRoute(pathname: string): void` (export จาก `@/lib/analytics`)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/lib/portal-paths.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { isPortalApiUrl, isPortalPagePath } from './portal-paths';

describe('prefix ของหน้า "สัญญาของฉัน" (CRM ก้อน 3)', () => {
  it.each([
    ['/contract', true],
    ['/contract/verify', true],
    ['/contract/pay?ref=abc', true],
    ['/contract#top', true],
    ['https://www.bestchoicephone.com/contract/history', true],
    ['/contracts', false],
    ['/contract-terms', false],
    ['/products', false],
    ['/', false],
  ])('หน้า %s → %s', (path, expected) => {
    expect(isPortalPagePath(path)).toBe(expected);
  });

  it.each([
    ['/api/shop/account/contracts', true],
    ['/api/shop/account/pay/0f0e/status', true],
    ['/api/shop/account', true],
    ['/api/shop/account?x=1', true],
    ['/api/shop/accounts', false],
    ['/api/shop/orders', false],
    ['/api/shop/auth/me', false],
    [undefined, false],
  ])('API %s → %s', (url, expected) => {
    expect(isPortalApiUrl(url)).toBe(expected);
  });
});
```

`apps/web-shop/src/lib/api.unauthorized.test.ts` — เพิ่มสองเคสท้าย `describe` (ใช้ `reject401` / `handler` เดิม):

```ts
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
```

`apps/web-shop/src/lib/analytics.test.ts` — เพิ่ม `describe` ใหม่ท้ายไฟล์:

```ts
describe('หน้า "สัญญาของฉัน" (CRM ก้อน 3 — ไม่โหลดและไม่ยิงตัวติดตามโฆษณา)', () => {
  afterEach(() => {
    window.history.pushState({}, '', '/');
  });

  test('เปิดหน้าสัญญาโดยตรง (ยินยอมแล้ว + มี ID) → ไม่มีสคริปต์ตัวติดตาม', async () => {
    window.history.pushState({}, '', '/contract/verify');
    storeConsent(true, true);
    await start();
    await flush();
    expect(gaScripts()).toHaveLength(0);
    expect(fbScripts()).toHaveLength(0);
    expect(window.gtag).toBeUndefined();
    expect(window.fbq).toBeUndefined();
  });

  test('ตัวติดตามโหลดจากหน้าร้านแล้ว — บนหน้าสัญญา track() และการกดลิงก์โทรไม่ส่งอะไร', async () => {
    storeConsent(true, true);
    const { analytics } = await start();
    window.history.pushState({}, '', '/contract');
    const before = { ga: gaEvents('contact').length, fb: fbTracks('Contact').length };

    analytics.track({ name: 'contact', channel: 'phone' });
    const link = document.createElement('a');
    link.href = 'tel:0631346356';
    document.body.appendChild(link);
    link.click();

    expect(gaEvents('contact')).toHaveLength(before.ga);
    expect(fbTracks('Contact')).toHaveLength(before.fb);
  });

  test('syncAnalyticsForRoute: เข้าหน้าสัญญาขณะตัวติดตามโหลดอยู่ (เช่นปุ่มย้อนกลับ) → reload หน้า', async () => {
    storeConsent(true, true);
    const { analytics } = await start();
    expect(gaScripts()).toHaveLength(1);
    window.history.pushState({}, '', '/contract');

    analytics.syncAnalyticsForRoute('/contract');

    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('syncAnalyticsForRoute: ออกจากหน้าสัญญากลับหน้าร้าน (ยินยอม + มี ID) → โหลดหน้าใหม่ทั้งหน้า ไม่โหลดตัวติดตามเข้า document เดิม', async () => {
    window.history.pushState({}, '', '/contract');
    storeConsent(true, false);
    const { analytics } = await start();
    analytics.syncAnalyticsForRoute('/contract');
    expect(gaScripts()).toHaveLength(0);

    window.history.pushState({}, '', '/products');
    analytics.syncAnalyticsForRoute('/products');

    // ประวัติของ document นี้มี /contract — โหลด GA/Meta ที่นี่ = กดย้อนกลับแล้วตัวติดตามส่ง page view ของ /contract (review M1)
    expect(reload).toHaveBeenCalledTimes(1);
    expect(gaScripts()).toHaveLength(0);
  });

  test('ออกจากหน้าสัญญาโดยยังไม่ยินยอม → ไม่ reload · ยินยอมทีหลังบนหน้าร้าน → reload แทนการโหลดเข้า document เดิม', async () => {
    window.history.pushState({}, '', '/contract');
    const { analytics, consent } = await start();
    analytics.syncAnalyticsForRoute('/contract');
    window.history.pushState({}, '', '/products');
    analytics.syncAnalyticsForRoute('/products');
    expect(reload).not.toHaveBeenCalled();

    consent.saveConsent({ analytics: true, marketing: true });

    expect(reload).toHaveBeenCalledTimes(1);
    expect(gaScripts()).toHaveLength(0);
    expect(fbScripts()).toHaveLength(0);
  });

  test('ยินยอมบนหน้าสัญญา → ไม่โหลด ไม่ reload (รอออกจากหน้าสัญญา)', async () => {
    window.history.pushState({}, '', '/contract/verify');
    const { analytics, consent } = await start();
    analytics.syncAnalyticsForRoute('/contract/verify');

    consent.saveConsent({ analytics: true, marketing: true });

    expect(reload).not.toHaveBeenCalled();
    expect(gaScripts()).toHaveLength(0);
    expect(fbScripts()).toHaveLength(0);
  });

  test('document ที่ไม่เคยแสดงหน้าสัญญา → เปลี่ยนเส้นทางในหน้าร้านไม่ reload (พฤติกรรมเดิม)', async () => {
    storeConsent(true, false);
    const { analytics } = await start();
    analytics.syncAnalyticsForRoute('/');
    window.history.pushState({}, '', '/products');
    analytics.syncAnalyticsForRoute('/products');

    expect(gaScripts()).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
  });

  test('syncAnalyticsForRoute ก่อน initAnalytics = ไม่ทำอะไร', async () => {
    storeConsent(true, true);
    const { analytics } = await load();

    analytics.syncAnalyticsForRoute('/contract');
    analytics.syncAnalyticsForRoute('/products');

    expect(reload).not.toHaveBeenCalled();
    expect(gaScripts()).toHaveLength(0);
  });
});
```

`apps/web-shop/src/App.portal-tracking.test.tsx`:

```tsx
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

const mocks = vi.hoisted(() => ({ trackPageView: vi.fn(), sync: vi.fn() }));

vi.mock('./lib/tracking', () => ({ trackPageView: mocks.trackPageView }));
vi.mock('./lib/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/analytics')>()),
  syncAnalyticsForRoute: mocks.sync,
}));
vi.mock('./components/ScrollToTop', () => ({ ScrollToTop: () => null }));
vi.mock('./pages/CatalogPage', () => ({ default: () => null }));
vi.mock('./pages/NotFoundPage', () => ({ default: () => null }));

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <App />
    </MemoryRouter>,
  );
}

describe('RouteTracker — หน้าสัญญาไม่นับสถิติหน้าร้าน (CRM ก้อน 3)', () => {
  beforeEach(() => {
    mocks.trackPageView.mockReset();
    mocks.sync.mockReset();
  });

  it('หน้าร้าน = นับสถิติ + sync ตัวติดตาม', () => {
    renderAt('/products');
    expect(mocks.trackPageView).toHaveBeenCalledWith('/products');
    expect(mocks.sync).toHaveBeenCalledWith('/products');
  });

  it('หน้าสัญญา = ไม่นับสถิติ แต่ยัง sync ตัวติดตาม (เพื่อ reload ถ้าโหลดค้าง)', () => {
    renderAt('/contract/verify');
    expect(mocks.trackPageView).not.toHaveBeenCalled();
    expect(mocks.sync).toHaveBeenCalledWith('/contract/verify');
  });
});
```

(ก่อน Task 16 `/contract/verify` ตกไปที่ `NotFoundPage` ที่ถูก mock — เทสนี้ทดสอบ `RouteTracker` อย่างเดียว · หลัง Task 16 หน้านี้เป็น lazy route ที่ render ใน `Suspense` ซึ่งไม่กระทบ effect ของ `RouteTracker`)

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/lib/portal-paths.test.ts src/lib/api.unauthorized.test.ts src/lib/analytics.test.ts src/App.portal-tracking.test.tsx
```

Expected: FAIL — `Failed to resolve import "./portal-paths"` · เคส Bearer ได้ `['Bearer line-token', 'Bearer line-token']` · เคส 401 เรียก handler · `analytics.syncAnalyticsForRoute is not a function` · เคสหน้าสัญญาเห็นสคริปต์ GA/Meta · App เรียก `trackPageView('/contract/verify')`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/lib/portal-paths.ts`:

```ts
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
```

`apps/web-shop/src/lib/api.ts`:
- เพิ่ม import ใต้ `import axios from 'axios';`: `import { isPortalApiUrl } from './portal-paths';`
- แทน request interceptor ด้วย:

```ts
api.interceptors.request.use((config) => {
  // CRM ก้อน 3 — หน้า "สัญญาของฉัน" ใช้ cookie `__session` อย่างเดียว · ห้ามส่ง token ล็อกอิน LINE ไปเส้นนั้น
  if (accessToken && !isPortalApiUrl(config.url)) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});
```

- ใน error handler แทนบรรทัด `if (err.response?.status === 401) {` และคอมเมนต์สองบรรทัดใต้ (บรรทัดที่ขึ้นต้น `// ออกจากระบบเฉพาะ…` กับ `// CRM ก้อน 3 PR ข: …`) ด้วย:

```ts
    if (err.response?.status === 401 && !isPortalApiUrl(err.config?.url)) {
      // ออกจากระบบเฉพาะคำขอที่แนบ token หน้าร้านไป — 401 ของคำขอที่ไม่มี token ไม่ได้บอกอะไรเรื่องการล็อกอิน ·
      // 401 ของ `/api/shop/account/*` (cookie หน้าสัญญา) = ให้ยืนยันเบอร์ใหม่ ห้ามทำให้ล็อกอิน LINE หลุด (portal-api.ts จัดการเอง)
```

(บรรทัด `// และต้องเป็น token ปัจจุบัน …` และ `const sentToken = …` คงเดิม)

`apps/web-shop/src/lib/analytics.ts`:
- เพิ่ม import ใต้ import ของ `@/lib/consent`: `import { isPortalPagePath } from '@/lib/portal-paths';`
- เพิ่มต่อจากฟังก์ชัน `attempt`:

```ts
/** CRM ก้อน 3 — หน้า "สัญญาของฉัน" ไม่โหลดและไม่ยิงตัวติดตามโฆษณา (คำตัดสินเจ้าของ 30 พ.ย. 2026) */
function onPortalPage(): boolean {
  return isPortalPagePath(window.location.pathname);
}

/**
 * document นี้เคยแสดงหน้าสัญญา (review M1) — ห้ามโหลด GA4/Meta เข้า document นี้อีก: ตัวติดตามฟัง history ของ document
 * (popstate/pushState) และส่ง page view ของ `/contract` เองเมื่อกดย้อนกลับ ก่อน React จะทันทำอะไร
 * ⇒ ออกจากหน้าสัญญาแล้วมีตัวติดตามที่จะโหลด = โหลดหน้าใหม่ทั้งหน้าแทน (`syncTrackers`)
 */
let portalSeen = false;
```

- เพิ่มต่อจากค่าคงที่ `TRACKERS` (ก่อน `expireCookies`):

```ts
/** มีตัวติดตามที่ `syncTrackers` จะโหลดตอนนี้ (ยินยอม + รู้ ID + ยังไม่เคยโหลด + ยังไม่ถอนความยินยอม) */
function wouldLoadTracker(consent: ConsentState): boolean {
  return TRACKERS.some(
    (tracker) =>
      !tracker.withdrawn &&
      tracker.loadedId === null &&
      tracker.id !== null &&
      consent[tracker.category],
  );
}
```

- ใน `syncTrackers` ต่อจากบรรทัด `const consent = getConsentState();` เพิ่ม:

```ts
  if (portalSeen && wouldLoadTracker(consent)) {
    // CRM ก้อน 3 (review M1) — ไม่โหลดตัวติดตามเข้า document ที่มีหน้าสัญญาในประวัติ · อยู่หน้าร้านแล้ว = โหลดหน้าใหม่ทั้งหน้า
    // (document ใหม่ไม่มีหน้าสัญญาในประวัติของตัวเอง · กดย้อนกลับไปหน้าสัญญา = โหลดหน้าสัญญาใหม่ทั้งหน้า ไม่มีตัวติดตาม)
    // อยู่บนหน้าสัญญา (ยินยอมจากแบนเนอร์บนหน้าสัญญา / config มาถึงทีหลัง) = รอจนออกจากหน้าสัญญา
    if (!onPortalPage()) analyticsRuntime.reload();
    return;
  }
```

(ใน document ที่เคยแสดงหน้าสัญญาไม่มีตัวติดตามที่โหลดค้าง — เข้าหน้าสัญญาขณะตัวติดตามโหลดอยู่ reload เสมอ — การ `return` ก่อนขั้นถอนความยินยอมจึงไม่ข้ามอะไร)

- ใน `syncTracker` แทน `if (granted && id) {` ด้วย `if (granted && id && !onPortalPage()) {` (ตาข่ายชั้นสอง)
- ใน `initAnalytics` ต่อจาก `initialized = true;` เพิ่ม `portalSeen = onPortalPage();` (เปิดหน้าสัญญาโดยตรง)
- ใน `track` แทน `if (typeof window === 'undefined') return;` ด้วย `if (typeof window === 'undefined' || onPortalPage()) return;`
- เพิ่มต่อจากฟังก์ชัน `initAnalytics`:

```ts
/**
 * เรียกทุกครั้งที่เส้นทางเปลี่ยน (`RouteTracker`) — **ทางเข้าและทางออกของหน้าสัญญาเป็นการโหลดหน้าใหม่ทั้งหน้า**:
 * เข้า = `Link reloadDocument` + ตาข่ายที่นี่ (เข้าหน้าสัญญาขณะตัวติดตามโหลดอยู่ เช่นกดย้อนกลับ = reload — สคริปต์ที่โหลดแล้วถอดออกไม่ได้) ·
 * ออก = ลิงก์ธรรมดาของหัว/ท้ายเว็บก็ได้ — `syncTrackers` เห็น `portalSeen` แล้ว reload แทนการโหลดตัวติดตามเข้า document เดิม
 * (review M1) · ก่อน `initAnalytics` = ไม่ทำอะไร
 */
export function syncAnalyticsForRoute(pathname: string): void {
  if (typeof window === 'undefined' || !initialized) return;
  if (isPortalPagePath(pathname)) {
    portalSeen = true;
    if (TRACKERS.some((tracker) => tracker.loadedId !== null && !tracker.withdrawn)) {
      analyticsRuntime.reload();
    }
    return;
  }
  syncTrackers();
}
```

`apps/web-shop/src/App.tsx`:
- เพิ่ม import ใต้ `import { trackPageView } from './lib/tracking';`:

```ts
import { syncAnalyticsForRoute } from './lib/analytics';
import { isPortalPagePath } from './lib/portal-paths';
```

- แทนฟังก์ชัน `RouteTracker` ทั้งฟังก์ชันด้วย:

```tsx
function RouteTracker() {
  const location = useLocation();
  useEffect(() => {
    syncAnalyticsForRoute(location.pathname);
    // CRM ก้อน 3 — หน้า "สัญญาของฉัน" ไม่นับสถิติหน้าร้าน (คำตัดสินเจ้าของ 30 พ.ย. 2026)
    if (!isPortalPagePath(location.pathname)) trackPageView(location.pathname);
  }, [location.pathname]);
  return null;
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/lib/portal-paths.test.ts src/lib/api.unauthorized.test.ts src/lib/analytics.test.ts src/App.portal-tracking.test.tsx src/App.redirects.test.tsx
cd "$WT" && npm run build --workspace=@installment/shared && cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่านทั้งหมด (เทส analytics เดิมทุกเคสยังผ่าน — `window.location.pathname` ของ jsdom เป็น `/` เมื่อไม่ได้ `pushState`) · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 4: ชนิดคำตอบ · แยก error · จัดรูปแบบ · storage · ข้อความทั้งหมดของหน้าสัญญา

**Files:**
- Create: `apps/web-shop/src/types/shop-account.ts`
- Create: `apps/web-shop/src/test/http-error.ts`
- Create: `apps/web-shop/src/lib/portal-errors.ts` + `portal-errors.test.ts`
- Create: `apps/web-shop/src/lib/portal-format.ts` + `portal-format.test.ts`
- Create: `apps/web-shop/src/lib/portal-storage.ts` + `portal-storage.test.ts`
- Create: `apps/web-shop/src/lib/portal-copy.ts` + `portal-copy.test.ts`

**Interfaces:**
- Consumes: Task 2 `FINANCE_BRANCH_PHONE` (`@installment/shared`) · `shopInfo` (`@/lib/copy`) · `formatNumber` (`@/lib/format`)
- Produces:
  - `types/shop-account.ts`: `ShopAccountSessionView` · `ShopOtpRequestResult` · `ShopLogoutAllResult` · `CustomerReceiptRow` · `ShopPayPurpose` · `ShopAccountPayRequest` · `ShopAccountPayResult` · `ShopPayStatus` (รูปตาม "Assumed API contract" A1–A13)
  - `portal-errors.ts`: `GENERIC_ERROR_MESSAGE` · `NETWORK_ERROR_MESSAGE` · `THROTTLED_MESSAGE` · `SHOP_OTP_BUDGET_EXHAUSTED_CODE` · `PAY_LIMIT_PREFIX` · `httpStatus(err): number | null` · `isUnauthorized(err): boolean` · `serverCode(err): string | null` · `serverMessage(err): string` · `type OtpError` · `classifyOtpError(err): OtpError` · `type PayError` · `classifyPayError(err): PayError`
  - `portal-format.ts`: `formatThaiDate(iso | Date): string` ("15 ธ.ค. 2569") · `formatBaht(n): string` ("1,515.83") · `normalizePhoneInput(raw): string` · `isValidPhoneInput(phone): boolean` · `formatThaiPhone(phone): string` ("081-234-5678") · `maskThaiPhone(phone): string` ("081-XXX-5678") · `formatCountdown(seconds): string` ("0:42")
  - `portal-storage.ts`: `markPortalVerified()` · `clearPortalVerified()` · `hadPortalSession(): boolean` · `interface PendingPay { trackingId: string; purpose: ShopPayPurpose; contractId: string; installmentNo: number | null }` · `savePendingPay(p)` · `readPendingPay(): PendingPay | null` · `clearPendingPay()` · `stashReturnRef(ref)` · `takeReturnRef(): string | null` · `isTrackingId(v): boolean` · `clearPortalStorage()`
  - `portal-copy.ts`: `PORTAL_PHONES: { finance: { display; href }; shop: { display; href } }` · `portalCopy` (ทุกข้อความของ Task 8–15)
  - `test/http-error.ts`: `httpError(status, data?): AxiosError` · `networkError(): AxiosError`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/test/http-error.ts`:

```ts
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
```

`apps/web-shop/src/lib/portal-errors.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { httpError, networkError } from '@/test/http-error';
import {
  GENERIC_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  THROTTLED_MESSAGE,
  classifyOtpError,
  classifyPayError,
  isUnauthorized,
  serverCode,
  serverMessage,
} from './portal-errors';

describe('ข้อความ error ของหน้าสัญญา', () => {
  it('ข้อความของ server (string หรือ array จาก ValidationPipe)', () => {
    expect(serverMessage(httpError(400, { message: 'เบอร์โทรไม่ถูกต้อง' }))).toBe('เบอร์โทรไม่ถูกต้อง');
    expect(serverMessage(httpError(400, { message: ['กรุณาระบุเบอร์โทร'] }))).toBe('กรุณาระบุเบอร์โทร');
  });

  it('เน็ตหลุด · 429 ไม่มี code (throttle อังกฤษ) · ไม่มีข้อความ · ไม่ใช่ AxiosError', () => {
    expect(serverMessage(networkError())).toBe(NETWORK_ERROR_MESSAGE);
    expect(serverMessage(httpError(429, { message: 'ThrottlerException: Too Many Requests' }))).toBe(
      THROTTLED_MESSAGE,
    );
    expect(serverMessage(httpError(500, {}))).toBe(GENERIC_ERROR_MESSAGE);
    expect(serverMessage(new Error('boom'))).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('403 (กันบอท/CSRF) และข้อความที่ไม่มีอักษรไทย = ข้อความกลาง ไม่โชว์ "Forbidden" (review m2)', () => {
    expect(serverMessage(httpError(403, { message: 'Forbidden' }))).toBe(GENERIC_ERROR_MESSAGE);
    expect(serverMessage(httpError(403, { message: 'ไม่มีสิทธิ์' }))).toBe(GENERIC_ERROR_MESSAGE);
    expect(serverMessage(httpError(400, { message: 'Bad Request' }))).toBe(GENERIC_ERROR_MESSAGE);
    expect(classifyOtpError(httpError(403, { message: 'Forbidden' }))).toEqual({
      kind: 'message',
      message: GENERIC_ERROR_MESSAGE,
    });
  });

  it('401 · code', () => {
    expect(isUnauthorized(httpError(401, { message: 'ยืนยันตัวตนอีกครั้ง' }))).toBe(true);
    expect(isUnauthorized(httpError(403))).toBe(false);
    expect(serverCode(httpError(429, { code: 'SHOP_OTP_BUDGET_EXHAUSTED', message: 'x' }))).toBe(
      'SHOP_OTP_BUDGET_EXHAUSTED',
    );
    expect(serverCode(httpError(400, { message: 'x' }))).toBeNull();
  });
});

describe('classifyOtpError — อ่านข้อความเดิมของ VerificationService (LINE ไม่เปลี่ยนข้อความ)', () => {
  it('งบ SMS หมด (429 + code)', () => {
    const msg = 'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา';
    expect(classifyOtpError(httpError(429, { code: 'SHOP_OTP_BUDGET_EXHAUSTED', message: msg }))).toEqual({
      kind: 'budget',
      message: msg,
    });
  });

  it('ช่วงพัก 60 วินาที', () => {
    expect(
      classifyOtpError(httpError(400, { message: 'รบกวนรอ 42 วินาทีก่อนขอ OTP ใหม่' })),
    ).toEqual({ kind: 'cooldown', message: 'รบกวนรอ 42 วินาทีก่อนขอ OTP ใหม่', waitSeconds: 42 });
  });

  it('ผิดครบ 3 ครั้ง (ข้อความบอกเป็นนาที)', () => {
    const msg = 'ใส่ OTP ผิดครบ 3 ครั้งแล้ว — ขอรหัสใหม่ได้ในอีก 4 นาที';
    expect(classifyOtpError(httpError(400, { message: msg }))).toEqual({
      kind: 'locked',
      message: msg,
      waitSeconds: 240,
    });
  });

  it('รหัสผิด เหลือ n ครั้ง', () => {
    expect(classifyOtpError(httpError(400, { message: 'OTP ไม่ถูกต้อง (เหลือ 2 ครั้ง)' }))).toEqual({
      kind: 'wrong',
      message: 'OTP ไม่ถูกต้อง (เหลือ 2 ครั้ง)',
      remaining: 2,
    });
  });

  it('รหัสหมดอายุ / ต้องขอใหม่ = ขอรหัสใหม่ได้ทันที', () => {
    for (const message of ['OTP หมดอายุ กรุณาขอใหม่', 'กรุณาขอ OTP ใหม่']) {
      expect(classifyOtpError(httpError(400, { message }))).toEqual({ kind: 'restart', message });
    }
  });

  it('อื่น ๆ = ข้อความตามจริง', () => {
    expect(classifyOtpError(httpError(404, { message: 'ไม่พบข้อมูลลูกค้า' }))).toEqual({
      kind: 'message',
      message: 'ไม่พบข้อมูลลูกค้า',
    });
  });
});

describe('classifyPayError — ทุก 400 แสดงข้อความ server ตามตัวอักษร', () => {
  it('เพดาน QR ต่อสัญญา', () => {
    const message = 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง';
    expect(classifyPayError(httpError(400, { message }))).toEqual({ kind: 'limit', message });
  });

  it('สัญญาที่ชำระไม่ได้ / ยอดเปลี่ยน = ข้อความ server', () => {
    const message = 'สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา';
    expect(classifyPayError(httpError(400, { message }))).toEqual({ kind: 'message', message });
  });
});
```

`apps/web-shop/src/lib/portal-format.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  formatBaht,
  formatCountdown,
  formatThaiDate,
  formatThaiPhone,
  isValidPhoneInput,
  maskThaiPhone,
  normalizePhoneInput,
} from './portal-format';

describe('จัดรูปแบบหน้าสัญญา', () => {
  it('วันที่ไทย พ.ศ. ตามเวลาไทย (mockup "15 ธ.ค. 2569")', () => {
    expect(formatThaiDate('2026-12-15T00:00:00+07:00')).toBe('15 ธ.ค. 2569');
    // 17:30Z = 00:30 วันถัดไปเวลาไทย
    expect(formatThaiDate('2027-01-14T17:30:00Z')).toBe('15 ม.ค. 2570');
    expect(formatThaiDate(new Date('2026-11-26T05:00:00Z'))).toBe('26 พ.ย. 2569');
  });

  it('เงินบาท 2 ตำแหน่ง', () => {
    expect(formatBaht(1515.83)).toBe('1,515.83');
    expect(formatBaht(0)).toBe('0.00');
    expect(formatBaht(10126.65)).toBe('10,126.65');
  });

  it('เบอร์ที่กรอก → เลข 10 หลัก', () => {
    expect(normalizePhoneInput('081-234-5678')).toBe('0812345678');
    expect(normalizePhoneInput('+66 81 234 5678')).toBe('0812345678');
    expect(normalizePhoneInput(' 08 1234 5678 ')).toBe('0812345678');
    expect(isValidPhoneInput('0812345678')).toBe(true);
    expect(isValidPhoneInput('021234567')).toBe(false);
    expect(isValidPhoneInput('081234567')).toBe(false);
    expect(isValidPhoneInput('12345')).toBe(false);
    expect(isValidPhoneInput('812345678')).toBe(false);
  });

  it('แสดงเบอร์ · ซ่อนกลาง (mockup Profile "081-XXX-5678")', () => {
    expect(formatThaiPhone('0812345678')).toBe('081-234-5678');
    expect(formatThaiPhone('021234567')).toBe('02-123-4567');
    expect(maskThaiPhone('0812345678')).toBe('081-XXX-5678');
    expect(maskThaiPhone('081-234-5678')).toBe('081-XXX-5678');
    expect(maskThaiPhone('081-XXX-5678')).toBe('081-XXX-5678'); // API ซ่อนมาแล้ว (A8) — ซ้ำได้
    expect(maskThaiPhone('-')).toBe('-');
  });

  it('นับถอยหลัง m:ss', () => {
    expect(formatCountdown(42)).toBe('0:42');
    expect(formatCountdown(192)).toBe('3:12');
    expect(formatCountdown(60)).toBe('1:00');
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-5)).toBe('0:00');
  });
});
```

`apps/web-shop/src/lib/portal-storage.test.ts`:

```ts
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearPendingPay,
  clearPortalStorage,
  clearPortalVerified,
  hadPortalSession,
  isTrackingId,
  markPortalVerified,
  readPendingPay,
  savePendingPay,
  stashReturnRef,
  takeReturnRef,
} from './portal-storage';

const TRACKING = '7d0f3a4e-1c2b-4f5a-9e8d-0a1b2c3d4e5f';

describe('storage ของหน้าสัญญา (ไม่มีชื่อ เบอร์ หรือยอดเงิน)', () => {
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('ธงว่าเครื่องนี้เคยยืนยัน — ใช้เลือกข้อความ "ยืนยันตัวตนอีกครั้ง"', () => {
    expect(hadPortalSession()).toBe(false);
    markPortalVerified();
    expect(hadPortalSession()).toBe(true);
    clearPortalVerified();
    expect(hadPortalSession()).toBe(false);
  });

  it('การชำระที่ค้าง (แท็บนี้) — อ่านคืนได้ · ข้อมูลเพี้ยน = null', () => {
    savePendingPay({ trackingId: TRACKING, purpose: 'INSTALLMENT', contractId: 'c1', installmentNo: 5 });
    expect(readPendingPay()).toEqual({
      trackingId: TRACKING,
      purpose: 'INSTALLMENT',
      contractId: 'c1',
      installmentNo: 5,
    });
    expect(JSON.stringify(sessionStorage)).not.toMatch(/1,515|081|สมหญิง/);
    clearPendingPay();
    expect(readPendingPay()).toBeNull();
    sessionStorage.setItem('bc.portal.pendingPay', '{"trackingId":"x"}');
    expect(readPendingPay()).toBeNull();
  });

  it('ref ที่กลับจาก PaySolutions — เก็บเฉพาะ UUID · อ่านแล้วลบ', () => {
    stashReturnRef('not-a-uuid');
    expect(takeReturnRef()).toBeNull();
    stashReturnRef(TRACKING);
    expect(takeReturnRef()).toBe(TRACKING);
    expect(takeReturnRef()).toBeNull();
    expect(isTrackingId(TRACKING)).toBe(true);
    expect(isTrackingId('PS2611301452')).toBe(false);
  });

  it('ล้างทั้งหมดตอนออกจากระบบ', () => {
    markPortalVerified();
    savePendingPay({ trackingId: TRACKING, purpose: 'PAYOFF', contractId: 'c1', installmentNo: null });
    stashReturnRef(TRACKING);
    clearPortalStorage();
    expect(hadPortalSession()).toBe(false);
    expect(readPendingPay()).toBeNull();
    expect(takeReturnRef()).toBeNull();
  });
});
```

`apps/web-shop/src/lib/portal-copy.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PORTAL_PHONES, portalCopy } from './portal-copy';

describe('ข้อความหน้าสัญญา (mockup 30 พ.ย. — คำตัดสินเจ้าของ)', () => {
  it('สองเบอร์: การเงิน 063-134-6356 · หน้าร้าน 095-567-8887', () => {
    expect(PORTAL_PHONES.finance).toEqual({ display: '063-134-6356', href: 'tel:0631346356' });
    expect(PORTAL_PHONES.shop).toEqual({ display: '095-567-8887', href: 'tel:+66955678887' });
  });

  it('ข้อความตามตัวอักษรของ mockup', () => {
    expect(portalCopy.verify.remember).toBe('จำเครื่องนี้ 30 วัน');
    expect(portalCopy.verify.sendNote).toBe('รหัสใช้ได้ 5 นาที · ขอรหัสทางหน้าร้านได้วันละ 3 ครั้ง');
    expect(portalCopy.verify.wrongCode(2)).toBe('รหัสไม่ถูกต้อง · เหลือลองได้อีก 2 ครั้ง');
    expect(portalCopy.home.dueLine('15 ธ.ค. 2569', 'อีก 15 วัน')).toBe('ครบกำหนด 15 ธ.ค. 2569 · อีก 15 วัน');
    expect(portalCopy.pay.title(5, 'BCP2610-00123')).toBe('ชำระค่างวด งวดที่ 5 · สัญญา BCP2610-00123');
    expect(portalCopy.history.summary(4, 12, '6,113.32')).toBe('ชำระแล้ว 4 จาก 12 งวด · รวม 6,113.32 บาท');
    expect(portalCopy.profile.confirmBody).toBe(
      'ทุกเครื่องที่จำไว้ รวมเครื่องนี้ ต้องกรอกเบอร์และรหัสใหม่ก่อนดูสัญญา',
    );
  });

  it('ไม่มีหน้าตั้งค่าการแจ้งเตือน และไม่ชี้ไปหน้าที่ไม่มี', () => {
    expect(JSON.stringify(portalCopy)).not.toMatch(/ตั้งค่าการแจ้งเตือน|ทักไลน์แจ้งทีมงานเพื่อผูกบัญชี/);
  });

  it('ไม่สัญญาว่า "ปิดเบราว์เซอร์แล้วออกจากระบบ" (มือถือคืน cookie ได้ · session API 12 ชม. — review m1)', () => {
    expect(JSON.stringify(portalCopy)).not.toMatch(/ปิดเบราว์เซอร์/);
    expect(portalCopy.verify.rememberHint).toBe(
      'ถ้าไม่ติ๊ก ระบบจะออกจากระบบให้ภายใน 12 ชั่วโมง · ใช้เครื่องคนอื่น กด "ออกจากระบบ" ทุกครั้ง',
    );
    expect(portalCopy.profile.notRemembered).toBe('ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง');
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/lib/portal-errors.test.ts src/lib/portal-format.test.ts src/lib/portal-storage.test.ts src/lib/portal-copy.test.ts
```

Expected: FAIL — resolve import ไม่ได้ 4 ไฟล์

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/types/shop-account.ts`:

```ts
/**
 * CRM ก้อน 3 — ชนิดคำตอบของ `/api/shop/account/*` ที่ `@installment/shared` ไม่มี
 * (สัญญาของ API: หัวข้อ "Assumed API contract" ในแผน `2026-11-30-crm-shop-portal-web-pr-b2.md`)
 * ชนิดที่ใช้ร่วมกับหน้า LINE (`LiffContractResponse` ฯลฯ) import จาก `@installment/shared` โดยตรง
 */
export interface ShopAccountSessionView {
  verified: true;
  customerName: string;
  /** ISO — remember = ยืนยัน + 30 วัน · ไม่ remember = ยืนยัน + 12 ชั่วโมง */
  expiresAt: string;
  remember: boolean;
}

/** `POST otp/request` — เหมือนกันทุกเบอร์ (เบอร์มี/ไม่มี/ถึงเพดาน) */
export interface ShopOtpRequestResult {
  maskedPhone: string;
  expiresInSeconds: number;
}

export interface ShopLogoutAllResult {
  success: true;
  revokedCount: number;
}

/** `GET receipts` (แกน `CustomerPortalService.getReceipts` — ชุดเดียวกับหน้า LINE) */
export interface CustomerReceiptRow {
  id: string;
  receiptNumber: string;
  receiptType: string;
  amount: number;
  paidDate: string;
  paymentMethod: string | null;
  installmentNo: number | null;
  contractNumber: string;
  /** มีไฟล์ PDF ให้เปิดที่ `receipts/:id/download` */
  hasFile: boolean;
}

export type ShopPayPurpose = 'INSTALLMENT' | 'PAYOFF';

/** ไม่ส่งเลขงวด — ค่างวด = งวดค้างเลขน้อยสุด (server เลือก) · ปิดยอด = ยอดของ server */
export interface ShopAccountPayRequest {
  contractId: string;
  purpose: ShopPayPurpose;
  /** ยอดบนจอ — server ใช้เทียบเท่านั้น (ต่างเกิน 0.01 = 400 ให้โหลดยอดใหม่) */
  expectedAmount: number;
}

export interface ShopAccountPayResult {
  /** หน้าชำระของ PaySolutions (QR อยู่ที่นั่น) */
  paymentUrl: string;
  /** id แถวติดตาม — return URL = `/contract?ref=<trackingId>` */
  trackingId: string;
  amount: number;
}

/** `GET pay/:trackingId/status` (`PaymentStatusResult` ของ API) */
export interface ShopPayStatus {
  paymentId: string;
  status: 'PENDING' | 'PAID' | 'FAILED';
  gatewayRef?: string;
  gatewayStatus?: string;
  amount: number;
  paidAt?: string;
}
```

`apps/web-shop/src/lib/portal-errors.ts`:

```ts
import { isAxiosError } from 'axios';

/** ข้อความกลางเมื่อ server ไม่ส่งข้อความ (ใหม่ — หัวข้อท้ายแผน) */
export const GENERIC_ERROR_MESSAGE = 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง';
export const NETWORK_ERROR_MESSAGE = 'เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง';
/** throttle ของ Nest ตอบอังกฤษ — ไม่แสดงกับลูกค้า */
export const THROTTLED_MESSAGE = 'ลองถี่เกินไป รอสักครู่แล้วลองใหม่';

export const SHOP_OTP_BUDGET_EXHAUSTED_CODE = 'SHOP_OTP_BUDGET_EXHAUSTED';
/** คำขึ้นต้นของข้อความเพดาน QR ต่อสัญญา (`PAYMENT_LINK_DAILY_LIMIT_MESSAGE` ของ API) */
export const PAY_LIMIT_PREFIX = 'สร้างลิงก์ชำระเงินได้สูงสุด';

interface ErrorBody {
  message?: unknown;
  code?: unknown;
}

function errorBody(err: unknown): ErrorBody | null {
  if (!isAxiosError(err)) return null;
  const data: unknown = err.response?.data;
  return data && typeof data === 'object' ? (data as ErrorBody) : null;
}

export function httpStatus(err: unknown): number | null {
  return isAxiosError(err) ? (err.response?.status ?? null) : null;
}

export function isUnauthorized(err: unknown): boolean {
  return httpStatus(err) === 401;
}

export function serverCode(err: unknown): string | null {
  const code = errorBody(err)?.code;
  return typeof code === 'string' ? code : null;
}

/** มีอักษรไทย — ข้อความของ guard (Nest · กันบอท · CSRF) เป็นอังกฤษ เช่น "Forbidden" ไม่แสดงกับลูกค้า (review m2) */
const THAI_TEXT_RE = /[\u0E00-\u0E7F]/;

/**
 * ข้อความของ server ตามตัวอักษร (string หรือข้อแรกของ array) · ไม่มี = ข้อความกลางตามประเภท
 * 403 (กันบอท `ShopBotDefenseGuard` / `CsrfGuard` — ลูกค้าแก้เองไม่ได้) และข้อความที่ไม่มีอักษรไทย = ข้อความกลาง (review m2)
 */
export function serverMessage(err: unknown): string {
  if (isAxiosError(err) && !err.response) return NETWORK_ERROR_MESSAGE;
  const status = httpStatus(err);
  if (status === 429 && !serverCode(err)) return THROTTLED_MESSAGE;
  if (status === 403) return GENERIC_ERROR_MESSAGE;
  const raw = errorBody(err)?.message;
  const text = Array.isArray(raw) ? raw.find((m): m is string => typeof m === 'string') : raw;
  return typeof text === 'string' && THAI_TEXT_RE.test(text) ? text.trim() : GENERIC_ERROR_MESSAGE;
}

export type OtpError =
  | { kind: 'budget'; message: string }
  | { kind: 'cooldown'; message: string; waitSeconds: number }
  | { kind: 'locked'; message: string; waitSeconds: number }
  | { kind: 'wrong'; message: string; remaining: number }
  | { kind: 'restart'; message: string }
  | { kind: 'message'; message: string };

// ข้อความเดิมของ VerificationService (LINE ไม่เปลี่ยนข้อความ — แผน ข-1 Global Constraints)
const COOLDOWN_RE = /^รบกวนรอ (\d+) วินาทีก่อนขอ OTP ใหม่$/;
const LOCKED_RE = /ขอรหัสใหม่ได้ในอีก (\d+) นาที$/;
const WRONG_RE = /^OTP ไม่ถูกต้อง \(เหลือ (\d+) ครั้ง\)$/;
const RESTART_MESSAGES: ReadonlySet<string> = new Set(['OTP หมดอายุ กรุณาขอใหม่', 'กรุณาขอ OTP ใหม่']);

export function classifyOtpError(err: unknown): OtpError {
  const message = serverMessage(err);
  if (serverCode(err) === SHOP_OTP_BUDGET_EXHAUSTED_CODE) return { kind: 'budget', message };
  const cooldown = COOLDOWN_RE.exec(message);
  if (cooldown) return { kind: 'cooldown', message, waitSeconds: Number(cooldown[1]) };
  const locked = LOCKED_RE.exec(message);
  if (locked) return { kind: 'locked', message, waitSeconds: Number(locked[1]) * 60 };
  const wrong = WRONG_RE.exec(message);
  if (wrong) return { kind: 'wrong', message, remaining: Number(wrong[1]) };
  if (RESTART_MESSAGES.has(message)) return { kind: 'restart', message };
  return { kind: 'message', message };
}

export type PayError = { kind: 'limit'; message: string } | { kind: 'message'; message: string };

export function classifyPayError(err: unknown): PayError {
  const message = serverMessage(err);
  return httpStatus(err) === 400 && message.startsWith(PAY_LIMIT_PREFIX)
    ? { kind: 'limit', message }
    : { kind: 'message', message };
}
```

`apps/web-shop/src/lib/portal-format.ts`:

```ts
import { formatNumber } from './format';

const TIME_ZONE = 'Asia/Bangkok';
const dateFormatter = new Intl.DateTimeFormat('th-TH', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "15 ธ.ค. 2569" — ปฏิทินไทยตามเวลาไทย ไม่ขึ้นกับภาษาของเครื่อง */
export function formatThaiDate(value: string | Date): string {
  return dateFormatter.format(typeof value === 'string' ? new Date(value) : value);
}

/** "1,515.83" — 2 ตำแหน่งเสมอ */
export function formatBaht(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** เบอร์ที่ลูกค้ากรอก → ตัวเลขล้วน · +66 / 66 นำหน้า → 0 */
export function normalizePhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('66') && (digits.length === 11 || digits.length === 10)) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

/** มือถือ 10 หลักขึ้นต้น 0 — ตรงกับที่ server รับ (`VerificationService.normalizePhone`) · เบอร์บ้านรับ SMS ไม่ได้ */
export function isValidPhoneInput(phone: string): boolean {
  return /^0\d{9}$/.test(phone);
}

export function formatThaiPhone(phone: string): string {
  const d = normalizePhoneInput(phone);
  if (/^0\d{9}$/.test(d)) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (/^0\d{8}$/.test(d)) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return phone;
}

/** "081-XXX-5678" (mockup Profile) · ไม่ใช่เบอร์ = คืนค่าเดิม (API ส่ง "-" เมื่อไม่มีเบอร์) */
export function maskThaiPhone(phone: string): string {
  const d = normalizePhoneInput(phone);
  if (!/^0\d{8,9}$/.test(d)) return phone;
  return `${d.slice(0, 3)}-XXX-${d.slice(-4)}`;
}

/** "0:42" · "3:12" */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
```

`apps/web-shop/src/lib/portal-storage.ts`:

```ts
import type { ShopPayPurpose } from '@/types/shop-account';

/**
 * CRM ก้อน 3 — storage ของหน้าสัญญา: **ไม่มีชื่อ เบอร์ หรือยอดเงิน** (ตัวตนอยู่ที่ cookie HttpOnly เท่านั้น)
 * ทุกการอ่าน/เขียนห่อ try/catch — โหมดส่วนตัวของ Safari โยน error
 */
const VERIFIED_KEY = 'bc.portal.verified';
const PENDING_PAY_KEY = 'bc.portal.pendingPay';
const RETURN_REF_KEY = 'bc.portal.returnRef';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

/** เครื่องนี้เคยยืนยันสำเร็จ — ใช้เลือกข้อความ "ยืนยันตัวตนอีกครั้ง" เมื่อได้ 401 (ไม่ใช่หลักฐานตัวตน) */
export function markPortalVerified(): void {
  safe(() => localStorage.setItem(VERIFIED_KEY, '1'), undefined);
}

export function clearPortalVerified(): void {
  safe(() => localStorage.removeItem(VERIFIED_KEY), undefined);
}

export function hadPortalSession(): boolean {
  return safe(() => localStorage.getItem(VERIFIED_KEY) === '1', false);
}

export function isTrackingId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** การชำระที่เปิดหน้า PaySolutions ไปแล้วในแท็บนี้ — ใช้แสดงผลหลังกลับมา */
export interface PendingPay {
  trackingId: string;
  purpose: ShopPayPurpose;
  contractId: string;
  /** งวดที่ชำระ (ค่างวด) · null = ปิดยอด */
  installmentNo: number | null;
}

export function savePendingPay(pending: PendingPay): void {
  safe(() => sessionStorage.setItem(PENDING_PAY_KEY, JSON.stringify(pending)), undefined);
}

export function readPendingPay(): PendingPay | null {
  const raw = safe(() => sessionStorage.getItem(PENDING_PAY_KEY), null);
  if (!raw) return null;
  const value = safe<unknown>(() => JSON.parse(raw), null);
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!isTrackingId(v.trackingId)) return null;
  if (v.purpose !== 'INSTALLMENT' && v.purpose !== 'PAYOFF') return null;
  if (typeof v.contractId !== 'string') return null;
  const installmentNo = typeof v.installmentNo === 'number' ? v.installmentNo : null;
  return { trackingId: v.trackingId, purpose: v.purpose, contractId: v.contractId, installmentNo };
}

export function clearPendingPay(): void {
  safe(() => sessionStorage.removeItem(PENDING_PAY_KEY), undefined);
}

/** `?ref=` ที่กลับจาก PaySolutions ขณะ session หลุด — เก็บไว้แสดงผลหลังยืนยันตัวตนใหม่ */
export function stashReturnRef(ref: string): void {
  if (!isTrackingId(ref)) return;
  safe(() => sessionStorage.setItem(RETURN_REF_KEY, ref), undefined);
}

export function takeReturnRef(): string | null {
  const ref = safe(() => sessionStorage.getItem(RETURN_REF_KEY), null);
  safe(() => sessionStorage.removeItem(RETURN_REF_KEY), undefined);
  return isTrackingId(ref) ? ref : null;
}

/** ออกจากระบบ — ล้างทุกอย่างของหน้าสัญญาบนเครื่องนี้ */
export function clearPortalStorage(): void {
  clearPortalVerified();
  clearPendingPay();
  safe(() => sessionStorage.removeItem(RETURN_REF_KEY), undefined);
}
```

`apps/web-shop/src/lib/portal-copy.ts`:

```ts
import { FINANCE_BRANCH_PHONE } from '@installment/shared';
import { shopInfo } from './copy';

/**
 * CRM ก้อน 3 — ข้อความทั้งหมดของหน้า "สัญญาของฉัน" (mockup 15 กระดาน เจ้าของผ่าน 30 พ.ย. 2026 — ตัวอักษรต่อตัวอักษร)
 * ข้อความที่ mockup ไม่มีติดคอมเมนต์ `// ใหม่` และอยู่ในหัวข้อท้ายแผน ข-2 ให้เจ้าของทวน
 * เบอร์ (คำตัดสินเจ้าของ ①): รหัส/ค่างวด/ชำระ/ปิดยอด = finance · เครื่อง/ประกัน/ซ่อม = shop
 */
export const PORTAL_PHONES = {
  finance: FINANCE_BRANCH_PHONE,
  shop: { display: shopInfo.phoneDisplay, href: shopInfo.phoneHref },
} as const;

export const portalCopy = {
  backToContract: 'สัญญาของฉัน',
  loading: 'กำลังโหลด…', // ใหม่ (ข้อความสำหรับโปรแกรมอ่านหน้าจอ)
  titles: {
    verify: 'ยืนยันตัวตน',
    home: 'สัญญาของฉัน',
    pay: 'ชำระค่างวด',
    payoff: 'ปิดยอดก่อนกำหนด',
    history: 'ประวัติชำระเงินและใบเสร็จ',
    warranty: 'ประกันและเคสของฉัน',
    profile: 'ข้อมูลของฉัน',
  },

  verify: {
    eyebrow: 'สัญญาของฉัน',
    title: 'ดูสัญญาและค่างวดด้วยเบอร์โทร',
    lead: 'ระบบจะส่งรหัส 6 หลักทาง SMS ไปที่เบอร์ที่ให้ไว้ตอนซื้อ ไม่ต้องล็อกอิน LINE',
    stepPhone: 'ขั้นที่ 1 จาก 2',
    stepCode: 'ขั้นที่ 2 จาก 2',
    phoneHeading: 'เบอร์โทร',
    phoneLabel: 'เบอร์โทรที่ให้ไว้กับร้าน',
    phoneHint: 'ใช้เบอร์เดียวกับที่ให้ไว้ตอนทำสัญญาหรือตอนซื้อเครื่อง',
    phoneInvalid: 'กรุณากรอกเบอร์โทร 10 หลัก เช่น 081-234-5678', // ใหม่
    sendCta: 'ส่งรหัส OTP',
    sendNote: 'รหัสใช้ได้ 5 นาที · ขอรหัสทางหน้าร้านได้วันละ 3 ครั้ง',
    benefitsTitle: 'ยืนยันแล้วทำอะไรได้บ้าง',
    benefits: [
      'ดูค่างวดและงวดถัดไป',
      'ชำระค่างวดหรือปิดยอดด้วย QR',
      'ประวัติชำระและดาวน์โหลดใบเสร็จ',
      'ประกันเครื่องและเคสซ่อม',
    ],
    lineNote: 'ผ่อนกับเราและใช้ LINE น้องเบสอยู่แล้ว ดูสัญญาในแชทได้เหมือนเดิม',
    changePhone: 'เปลี่ยนเบอร์',
    codeHeading: 'รหัส OTP',
    codeTitle: 'กรอกรหัส 6 หลัก',
    sentTo: (phone: string) => `ส่งรหัสไปที่ ${phone} แล้ว`,
    codeLabel: 'รหัส OTP',
    codeInvalid: 'กรุณากรอกรหัส 6 หลัก', // ใหม่
    wrongCode: (remaining: number) => `รหัสไม่ถูกต้อง · เหลือลองได้อีก ${remaining} ครั้ง`,
    remember: 'จำเครื่องนี้ 30 วัน',
    // ใหม่ — เจ้าของผ่าน 30 พ.ย. (review m1: แทนข้อความ mockup "…ออกจากระบบเมื่อปิดเบราว์เซอร์" — Chrome Android / Safari iOS
    // คืน cookie ของ session หลังปิดแท็บได้ และแถว session ฝั่ง API อยู่ 12 ชม. ⇒ สัญญาว่า "ปิดแล้วออก" ไม่จริงบนมือถือ)
    rememberHint: 'ถ้าไม่ติ๊ก ระบบจะออกจากระบบให้ภายใน 12 ชั่วโมง · ใช้เครื่องคนอื่น กด "ออกจากระบบ" ทุกครั้ง',
    verifyCta: 'ยืนยันรหัส',
    resendIn: (countdown: string) => `ขอรหัสใหม่ได้ในอีก ${countdown}`,
    resendCta: 'ขอรหัสใหม่', // ใหม่
    noSmsLead: 'ไม่ได้รับ SMS ภายใน 2 นาที? โทรหาสาขา',
    lockedTitle: 'รหัสนี้ใช้ไม่ได้แล้ว',
    lockedBody: 'ใส่รหัสผิดครบ 3 ครั้ง ระบบพักรหัสนี้ไว้เพื่อความปลอดภัย',
    budgetTitle: 'ส่งรหัสไม่ได้ชั่วคราว',
    budgetBody: 'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา',
    budgetNote: 'ส่งได้อีกครั้งหลังเที่ยงคืน',
    expiredTitle: 'ยืนยันตัวตนอีกครั้ง',
    expiredBody: 'เพื่อความปลอดภัยของข้อมูลสัญญา กรุณากรอกเบอร์และรหัสใหม่',
    expiredCta: 'ยืนยันด้วยเบอร์โทร',
  },

  home: {
    greeting: (firstName: string) => `สวัสดี คุณ${firstName}`,
    profileLink: 'ข้อมูลของฉัน',
    contractSub: (contractNumber: string, totalMonths: number) =>
      `สัญญา ${contractNumber} · ผ่อน ${totalMonths} งวด`,
    pickContract: 'เลือกสัญญา', // ใหม่ (ลูกค้ามีหลายสัญญา)
    status: {
      ACTIVE: 'กำลังผ่อน',
      OVERDUE: 'ค้างชำระ', // ใหม่
      DEFAULT: 'ค้างชำระ', // ใหม่
      COMPLETED: 'ผ่อนครบแล้ว', // ใหม่
      EARLY_PAYOFF: 'ปิดยอดแล้ว', // ใหม่
      OTHER: 'สิ้นสุดสัญญา', // ใหม่
    },
    journeyLabel: 'สถานะของสัญญา', // ใหม่ (ชื่อรายการสำหรับโปรแกรมอ่านหน้าจอ)
    stepDone: (label: string) => `${label} (เสร็จแล้ว)`,
    nextLabel: (no: number, total: number) => `งวดถัดไป · งวดที่ ${no} จาก ${total}`,
    amount: (baht: string) => `${baht} บาท`,
    dueLine: (date: string, days: string) => `ครบกำหนด ${date} · ${days}`,
    daysLeft: (n: number) => `อีก ${n} วัน`,
    dueToday: 'วันนี้', // ใหม่
    daysOverdue: (n: number) => `เลยกำหนด ${n} วัน`, // ใหม่
    paidOf: (paid: number, total: number) => `ชำระแล้ว ${paid} จาก ${total} งวด`,
    payCta: 'ชำระค่างวดตอนนี้',
    payoffCta: 'ปิดยอดก่อนกำหนด · ลดดอกเบี้ย',
    scheduleTitle: 'ตารางชำระเงิน',
    scheduleRow: (no: number, date: string) => `งวดที่ ${no} · ${date}`,
    schedulePaid: 'ชำระแล้ว',
    scheduleNext: (baht: string) => `${baht} · งวดถัดไป`,
    showAll: (n: number) => `ดูทั้ง ${n} งวด`,
    showLess: 'ย่อตาราง', // ใหม่
    warrantyTitle: 'ประกันเครื่อง',
    historyLink: 'ประวัติชำระเงิน',
    receiptsLink: 'ใบเสร็จของฉัน',
    contractPdf: 'สัญญา (PDF)',
    contactLead: 'สอบถามเรื่องค่างวด โทร',
  },

  devices: {
    title: 'เครื่องของฉัน',
    boughtCash: (date: string) => `ซื้อเงินสด ${date}`,
    boughtFinance: (date: string) => `ซื้อผ่านไฟแนนซ์ ${date}`, // ใหม่
    installedWithUs: (contractNumber: string) => `ผ่อนกับเรา (${contractNumber})`,
    statusChip: {
      IN_SHOP_WARRANTY: 'อยู่ในประกันร้าน',
      IN_MANUFACTURER: 'อยู่ในประกันศูนย์',
      EXPIRED: 'หมดประกันแล้ว',
    },
    shopWarrantyDays: (days: number) => `ประกันร้าน ${days} วัน`,
    until: (date: string) => `ถึง ${date}`,
    shopWarrantyCompact: (days: number, date: string) => `ประกันร้าน ${days} วัน ถึง ${date}`,
    manufacturerCompact: (date: string) => `ประกันศูนย์ ถึง ${date}`,
    homeLine: {
      IN_SHOP_WARRANTY: (date: string) => `อยู่ในประกันร้าน · ถึง ${date}`,
      IN_MANUFACTURER: (date: string) => `อยู่ในประกันศูนย์ · ถึง ${date}`,
      EXPIRED: 'หมดประกันแล้ว',
    },
    timelineExchange: '7 วันแรก เปลี่ยนเครื่องได้',
    timelineRepair: 'หลังจากนั้น ซ่อม',
    timelineToday: 'วันนี้',
    timelineCompact: '7 วันแรกเปลี่ยนเครื่องได้ หลังจากนั้นซ่อม',
    timelineAria: (exchangeUntil: string) =>
      `ประกันร้าน: 7 วันแรกเปลี่ยนเครื่องได้ถึง ${exchangeUntil} หลังจากนั้นซ่อม`, // ใหม่ (โปรแกรมอ่านหน้าจอ)
    exchangeNote: (date: string) =>
      `ถ้าพบตำหนิ เปลี่ยนเครื่องได้ถึง ${date} · นำเครื่องและกล่องมาที่สาขาที่ซื้อ`,
    receipt: 'ใบเสร็จ',
    terms: 'เงื่อนไขประกัน',
    termsClose: 'ปิด', // ใหม่
    helpLead: 'เครื่องมีปัญหา? ทัก LINE',
    helpMid: 'หรือโทร',
    upsellLead: 'อยากผ่อนเครื่องใหม่?',
    upsellCta: 'เช็คยอดผ่อนทันที',
  },

  empty: {
    title: 'ยังไม่พบสัญญาหรือเครื่องที่ซื้อกับเรา',
    body: (phone: string) =>
      `เบอร์ ${phone} อาจไม่ใช่เบอร์ที่ให้ไว้ตอนซื้อ หรือร้านยังไม่ได้บันทึกการซื้อของคุณ`,
    contactCta: 'ติดต่อร้าน',
    logoutRetry: 'ออกจากระบบแล้วลองเบอร์อื่น',
    notBoughtLead: 'ยังไม่เคยซื้อกับเรา?',
    notBoughtBody: 'ดูเครื่องพร้อมขายและยอดผ่อนต่อเดือนได้ที่',
    notBoughtCta: 'เช็คยอดผ่อนทันที',
  },

  pay: {
    title: (no: number, contractNumber: string) => `ชำระค่างวด งวดที่ ${no} · สัญญา ${contractNumber}`,
    amount: (baht: string) => `${baht} บาท`,
    scanHint: 'สแกนด้วยแอปธนาคาร หรือบันทึกภาพหน้าจอแล้วเปิดในแอปธนาคาร',
    openCta: 'ชำระด้วย QR', // ใหม่ (QR อยู่หน้า PaySolutions — แสดงในหน้าเราไม่ได้)
    qrValidity: 'QR ใช้ได้ 30 นาที', // ใหม่ (แทน "QR ใช้ได้ถึง 15:12 น.")
    opening: 'กำลังเปิดหน้าชำระเงิน…', // ใหม่
    autoNote: 'ระบบเลือกงวดที่ค้างเก่าที่สุดให้เอง · เงินเข้าแล้วใบเสร็จจะอยู่ใน "ใบเสร็จของฉัน"',
    nothingDue: 'ไม่มีงวดค้างชำระ', // ใหม่
    waitingTitle: 'กำลังรอการชำระเงิน',
    waitingBody: 'หน้านี้เปลี่ยนเองเมื่อเงินเข้า ไม่ต้องกดอะไรเพิ่ม',
    successTitle: 'ชำระเงินสำเร็จ',
    successBody: 'ระบบบันทึกการชำระเรียบร้อยแล้ว',
    rowItem: 'รายการ',
    itemInstallment: (no: number) => `ค่างวด งวดที่ ${no}`,
    itemPayoff: 'ปิดยอดสัญญา', // ใหม่
    rowAmount: 'ยอดชำระ',
    rowNext: 'งวดถัดไป',
    viewReceipts: 'ดูใบเสร็จของฉัน',
    backToContract: 'กลับไปดูสัญญา',
    failTitle: 'การชำระเงินไม่สำเร็จ',
    failCausesLead: 'สาเหตุที่เป็นไปได้:',
    failCauses: [
      'ยอดเงินในบัญชีไม่เพียงพอ',
      'QR Code หมดอายุ (ใช้ได้ 30 นาที)',
      'การเชื่อมต่อขัดข้อง ลองใหม่อีกครั้ง',
    ],
    reference: (ref: string) => `เลขอ้างอิง: ${ref}`,
    retry: 'ลองอีกครั้ง',
    limitTitle: 'สร้าง QR ครบจำนวนแล้ว',
    limitTail: 'ลองใหม่ภายหลัง หรือโทรหาสาขา',
    timeoutTitle: 'ยังไม่ได้รับผลการชำระ', // ใหม่
    timeoutBody: 'ถ้าชำระแล้ว ผลจะขึ้นใน "ประวัติชำระเงิน" ภายในไม่กี่นาที', // ใหม่
    checkAgain: 'ตรวจอีกครั้ง', // ใหม่
  },

  payoff: {
    savings: (savings: string, full: string) => `ประหยัด ${savings} บาท จากยอดเต็ม ${full} บาท`,
    cta: 'ชำระเพื่อปิดสัญญาทันที',
    detailsTitle: 'รายละเอียดยอดปิด',
    remainingRow: 'งวดคงเหลือ',
    remainingValue: (n: number) => `${n} งวด`,
    baseRow: 'ยอดเต็มก่อนหักส่วนลด',
    creditRow: 'หักยอดชำระบางส่วน', // ข้อความเดียวกับหน้า LINE (mockup ไม่มีแถวนี้ — แสดงเมื่อ > 0)
    lateFeeRow: 'ค่าปรับค้างชำระ',
    totalRow: 'ยอดที่ต้องชำระ',
    baht: (baht: string) => `${baht} บาท`,
    minusBaht: (baht: string) => `−${baht} บาท`,
    footnote: 'ยอดปิดคิดใหม่ทุกวัน · เปิด QR ปิดยอดได้ทีละใบ ถ้าสร้างไว้แล้วให้ใช้ใบเดิมจนหมดเวลา',
  },

  history: {
    tabHistory: 'ประวัติชำระเงิน',
    tabReceipts: 'ใบเสร็จของฉัน',
    tabsLabel: 'เลือกหน้า', // ใหม่ (ชื่อกลุ่มแท็บสำหรับโปรแกรมอ่านหน้าจอ)
    contractHeading: (contractNumber: string) => `สัญญา ${contractNumber}`,
    installment: (no: number) => `งวดที่ ${no}`,
    dateMethod: (date: string, method: string) => (method ? `${date} · ${method}` : date),
    withLateFee: (fee: string) => `รวมค่าปรับ ${fee}`,
    summary: (paid: number, total: number, sum: string) =>
      `ชำระแล้ว ${paid} จาก ${total} งวด · รวม ${sum} บาท`,
    methods: {
      QR_EWALLET: 'QR พร้อมเพย์',
      ONLINE_GATEWAY: 'QR พร้อมเพย์',
      CASH: 'เงินสดที่สาขา',
      BANK_TRANSFER: 'โอนเงิน',
      CREDIT_BALANCE: 'หักจากยอดชำระเกิน', // ใหม่
      CARD: 'บัตรที่สาขา', // ใหม่
    } as Record<string, string>,
    empty: 'ยังไม่มีประวัติชำระ', // ข้อความเดียวกับหน้า LINE
  },

  receipts: {
    line: (label: string, baht: string) => `${label} · ${baht} บาท`,
    pdf: 'PDF',
    pdfAria: (receiptNumber: string) => `เปิดใบเสร็จ ${receiptNumber} (PDF) ในแท็บใหม่`, // ใหม่ (โปรแกรมอ่านหน้าจอ)
    noFile: 'ยังไม่มีไฟล์', // ใหม่
    note: 'กด PDF แล้วใบเสร็จเปิดในแท็บใหม่ บันทึกหรือส่งต่อได้จากแท็บนั้น',
    empty: 'ยังไม่มีใบเสร็จ', // ข้อความเดียวกับหน้า LINE
  },

  warranty: {
    casesTitle: 'เคสของฉัน',
    caseTitle: (device: string, outcome: string | null) => (outcome ? `${device} · ${outcome}` : device),
    caseSub: (caseNumber: string, date: string) => `เคส ${caseNumber} · อัปเดตล่าสุด ${date}`, // ใหม่ (API ไม่มีวันรับเรื่อง)
    caseMeta: (branch: string, cost: string) => `${branch} · ค่าใช้จ่าย: ${cost}`, // ข้อความเดียวกับหน้า LINE (mockup ไม่มี)
    stepsLabel: 'ขั้นตอน', // ข้อความเดียวกับหน้า LINE
    devicesTitle: 'ประกันของฉัน',
    noDevices: 'ยังไม่มีเครื่องที่ซื้อกับเรา', // ใหม่
  },

  profile: {
    title: 'ข้อมูลของฉัน',
    nameRow: 'ชื่อ',
    phoneRow: 'เบอร์โทร',
    deviceRow: 'เครื่องนี้',
    rememberedUntil: (date: string) => `จำไว้ถึง ${date}`,
    notRemembered: 'ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง', // ใหม่ — เจ้าของผ่าน 30 พ.ย. (ไม่ได้ติ๊กจำเครื่อง · review m1)
    editLead: 'ต้องการแก้ชื่อหรือเบอร์ ติดต่อสาขา',
    logout: 'ออกจากระบบ',
    logoutAll: 'ออกจากระบบทุกเครื่อง',
    logoutAllHint: 'ใช้เมื่อเคยยืนยันในเครื่องคนอื่น หรือมือถือหาย',
    confirmTitle: 'ออกจากระบบทุกเครื่อง?',
    confirmBody: 'ทุกเครื่องที่จำไว้ รวมเครื่องนี้ ต้องกรอกเบอร์และรหัสใหม่ก่อนดูสัญญา',
    confirmCta: 'ออกทุกเครื่อง',
    cancel: 'ยกเลิก',
  },
} as const;
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/lib/portal-errors.test.ts src/lib/portal-format.test.ts src/lib/portal-storage.test.ts src/lib/portal-copy.test.ts src/test/used-wording.test.ts src/lib/format.test.ts
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่านทั้งหมด (`used-wording` ไม่เจอคำต้องห้าม · `format.test` ไม่เจอ `toLocaleString()` เปล่า) · tsc 0 error · ถ้า `formatThaiDate` ได้ปีคริสต์ศักราช = Node ไม่มี full ICU — ตรวจ `node -p "process.versions.icu"` (ต้องมีค่า) ก่อนแก้โค้ด

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 5: สูตรหน้าสัญญา (`portal-contract.ts`) + ข้อมูลตัวอย่างของเทส

**Files:**
- Create: `apps/web-shop/src/lib/portal-contract.ts` + `portal-contract.test.ts`
- Create: `apps/web-shop/src/test/portal-fixtures.ts`

**Interfaces:**
- Consumes: `LiffContract` · `LiffPayment` · `LiffDeviceWarranty` · `LiffHistoryPayment` · `bkkDayIndex` (`@installment/shared`, Task 1) · Task 4 (`formatThaiDate` · `portalCopy`)
- Produces:
  - `PAYABLE_CONTRACT_STATUSES: ReadonlySet<string>` (`ACTIVE` · `OVERDUE` · `DEFAULT` — ชุดเดียวกับที่ `POST pay` รับ) · `isPayableContract(c): boolean`
  - `firstName(fullName: string): string` · `pickInitialContractIndex(contracts: LiffContract[]): number`
  - `installmentDue(p: Pick<LiffPayment, 'amountDue' | 'lateFee' | 'amountPaid'>): number` (สูตร `calcOutstanding` ของ API — ยอดที่ `POST pay` เทียบ)
  - `nextInstallment(c): LiffPayment | null` · `canPayInstallment(c): boolean` · `canPayoff(c): boolean`
  - `daysUntilDue(dueIso: string, now?: Date): number` · `daysUntilLabel(days: number): string`
  - `scheduleWindow(c): LiffPayment[]` (4 แถวรอบงวดถัดไป)
  - `type StatusTone = 'primary' | 'warning' | 'success' | 'neutral'` · `contractStatus(status: string): { label: string; tone: StatusTone }`
  - `paymentMethodLabel(method: string | null): string`
  - `warrantyStatusLine(w: LiffDeviceWarranty): string` · `warrantyTimelineAria(w): string | null`
  - `historySummary(rows: LiffHistoryPayment[], contract?: Pick<LiffContract, 'paidInstallments' | 'totalMonths'>): { paid: number; total: number | null; sum: number }`
  - fixtures: `CONTRACT_ID` · `CONTRACT_NUMBER` · `TRACKING_ID` · `SALE_ID` · `RECEIPT_ID` · `NOW` · `payment(no, o?)` · `paidPayment(no, o?)` · `deviceWarranty(o?)` · `shopWarrantyDevice(o?)` · `contract(o?, paidThrough?)` · `purchase(o?)` · `contractsResponse(o?)` · `sessionView` · `profileView` · `historyResponse()` · `receiptRows()` · `payoffQuote` · `afterSalesResponse()`

- [ ] **Step 1: เขียนข้อมูลตัวอย่าง + เทสที่ล้มก่อน**

`apps/web-shop/src/test/portal-fixtures.ts` (ตัวเลขตาม mockup: สัญญา BCP2610-00123 · 12 งวด × 1,515.83 · จ่ายแล้ว 4 · งวดถัดไป 15 ธ.ค. 2569 ห่างจาก 30 พ.ย. 15 วัน):

```ts
import type {
  LiffAfterSalesResponse,
  LiffContract,
  LiffContractResponse,
  LiffDeviceWarranty,
  LiffEarlyPayoffQuote,
  LiffHistoryResponse,
  LiffPayment,
  LiffProfileResponse,
  LiffPurchase,
} from '@installment/shared';
import type { CustomerReceiptRow, ShopAccountSessionView } from '@/types/shop-account';

export const CONTRACT_ID = '3f2a1b0c-4d5e-4f60-8a7b-9c0d1e2f3a4b';
export const CONTRACT_NUMBER = 'BCP2610-00123';
export const TRACKING_ID = '7d0f3a4e-1c2b-4f5a-9e8d-0a1b2c3d4e5f';
export const SALE_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
export const RECEIPT_ID = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';
/** 30 พ.ย. 2569 10:00 เวลาไทย */
export const NOW = new Date('2026-11-30T03:00:00Z');

function dueIso(no: number): string {
  return new Date(Date.UTC(2026, 7 + no - 1, 15)).toISOString();
}

export function payment(no: number, overrides: Partial<LiffPayment> = {}): LiffPayment {
  return {
    installmentNo: no,
    dueDate: dueIso(no),
    amountDue: 1515.83,
    amountPaid: 0,
    lateFee: 0,
    status: 'PENDING',
    paidDate: null,
    paymentMethod: null,
    ...overrides,
  };
}

export function paidPayment(no: number, overrides: Partial<LiffPayment> = {}): LiffPayment {
  return payment(no, {
    amountPaid: 1515.83,
    status: 'PAID',
    paidDate: dueIso(no),
    paymentMethod: 'QR_EWALLET',
    ...overrides,
  });
}

/** เครื่องใหม่ อยู่ในประกันศูนย์ถึง 9 ส.ค. 2570 */
export function deviceWarranty(overrides: Partial<LiffDeviceWarranty> = {}): LiffDeviceWarranty {
  return {
    title: 'iPhone 15 128GB',
    imeiSerial: null,
    purchasedAt: '2026-08-02T03:00:00Z',
    shopWarrantyStartDate: null,
    shopWarrantyEndDate: null,
    shopWarrantyDays: null,
    shopWarrantyDaysLeft: null,
    manufacturerWarrantyEndDate: '2027-08-09T00:00:00Z',
    manufacturerWarrantyDaysLeft: 252,
    exchangeUntil: null,
    exchangeDaysLeft: null,
    status: 'IN_MANUFACTURER',
    ...overrides,
  };
}

/** มือ 2 ซื้อ 26 พ.ย. 2569 · ประกันร้าน 90 วันถึง 23 ก.พ. 2570 · เปลี่ยนได้ถึง 2 ธ.ค. 2569 */
export function shopWarrantyDevice(overrides: Partial<LiffDeviceWarranty> = {}): LiffDeviceWarranty {
  return deviceWarranty({
    title: 'iPhone 13 128GB',
    purchasedAt: '2026-11-26T05:00:00Z',
    shopWarrantyStartDate: '2026-11-26T05:00:00Z',
    shopWarrantyEndDate: '2027-02-23T05:00:00Z',
    shopWarrantyDays: 90,
    shopWarrantyDaysLeft: 86,
    manufacturerWarrantyEndDate: null,
    manufacturerWarrantyDaysLeft: null,
    exchangeUntil: '2026-12-02T05:00:00Z',
    exchangeDaysLeft: 3,
    status: 'IN_SHOP_WARRANTY',
    ...overrides,
  });
}

export function contract(overrides: Partial<LiffContract> = {}, paidThrough = 4): LiffContract {
  const payments = Array.from({ length: 12 }, (_, i) =>
    i + 1 <= paidThrough ? paidPayment(i + 1) : payment(i + 1),
  );
  return {
    id: CONTRACT_ID,
    contractNumber: CONTRACT_NUMBER,
    status: 'ACTIVE',
    dunningStage: 'NONE',
    daysOverdue: 0,
    product: 'iPhone 15 128GB',
    sellingPrice: 25000,
    downPayment: 7000,
    monthlyPayment: 1515.83,
    totalMonths: 12,
    paidInstallments: paidThrough,
    totalOutstanding: 1515.83 * (12 - paidThrough),
    createdAt: '2026-08-01T03:00:00Z',
    payments,
    journey: {
      credit: { checkedAt: '2026-08-01T03:00:00Z', approvedAt: '2026-08-01T05:00:00Z' },
      startedAt: '2026-08-02T03:00:00Z',
      finishedAt: null,
      finishKind: null,
      remainingInstallments: 12 - paidThrough,
      scheduledEndDate: dueIso(12),
    },
    warranty: deviceWarranty(),
    ...overrides,
  };
}

export function purchase(overrides: Partial<LiffPurchase> = {}): LiffPurchase {
  return {
    saleId: SALE_ID,
    saleType: 'CASH',
    purchasedAt: '2026-11-26T05:00:00Z',
    device: shopWarrantyDevice(),
    ...overrides,
  };
}

export function contractsResponse(overrides: Partial<LiffContractResponse> = {}): LiffContractResponse {
  return {
    customer: { name: 'สมหญิง ใจดี' },
    contracts: [contract()],
    purchases: [],
    warrantyTerms: ['รับประกันเครื่อง 90 วันนับจากวันซื้อ', 'พบตำหนิจากการผลิตภายใน 7 วัน เปลี่ยนเครื่องรุ่นเดิมได้'],
    ...overrides,
  };
}

export const sessionView: ShopAccountSessionView = {
  verified: true,
  customerName: 'สมหญิง ใจดี',
  expiresAt: '2026-12-30T03:00:00Z',
  remember: true,
};

export const profileView: LiffProfileResponse = {
  name: 'สมหญิง ใจดี',
  phone: '0812345678',
  lineDisplayName: '',
  contractCount: 1,
  totalPoints: 0,
};

export function historyResponse(): LiffHistoryResponse {
  const row = (no: number, paidDate: string, method: string, amountPaid = 1515.83, lateFee = 0) => ({
    contractNumber: CONTRACT_NUMBER,
    installmentNo: no,
    amountPaid,
    paidDate,
    paymentMethod: method,
    lateFee,
    receiptId: null,
  });
  return {
    customer: { name: 'สมหญิง ใจดี' },
    payments: [
      row(4, '2026-11-14T04:00:00Z', 'QR_EWALLET'),
      row(3, '2026-10-16T04:00:00Z', 'CASH', 1565.83, 50),
      row(2, '2026-09-15T04:00:00Z', 'QR_EWALLET'),
      row(1, '2026-08-13T04:00:00Z', 'BANK_TRANSFER'),
    ],
  };
}

export function receiptRows(): CustomerReceiptRow[] {
  return [
    {
      id: RECEIPT_ID,
      receiptNumber: 'RT-202611-00184',
      receiptType: 'INSTALLMENT',
      amount: 1515.83,
      paidDate: '2026-11-14T04:00:00Z',
      paymentMethod: 'QR_EWALLET',
      installmentNo: 4,
      contractNumber: CONTRACT_NUMBER,
      hasFile: true,
    },
    {
      id: 'c3d4e5f6-a7b8-4c9d-8e0f-2a3b4c5d6e7f',
      receiptNumber: 'RT-202610-00121',
      receiptType: 'INSTALLMENT',
      amount: 1565.83,
      paidDate: '2026-10-16T04:00:00Z',
      paymentMethod: 'CASH',
      installmentNo: 3,
      contractNumber: CONTRACT_NUMBER,
      hasFile: false,
    },
  ];
}

/** mockup EarlyPayoff: ยอดปิด 10,126.65 · ส่วนลด 50% 1,999.99 · งวดคงเหลือ 8 */
export const payoffQuote: LiffEarlyPayoffQuote = {
  remainingMonths: 8,
  dueMonths: 0,
  discountPct: 50,
  remainingPrincipal: 8126.66,
  remainingInterest: 3999.98,
  discount: 1999.99,
  partiallyPaidCredit: 0,
  unpaidLateFees: 0,
  totalPayoff: 10126.65,
  contractNumber: CONTRACT_NUMBER,
  customerName: 'สมหญิง ใจดี',
};

export function afterSalesResponse(): LiffAfterSalesResponse {
  return {
    linked: true,
    cases: [
      {
        caseNumber: 'AS-20261128-0003',
        outcome: 'REPAIR',
        stageLabel: 'กำลังซ่อม',
        deviceName: 'iPhone 15 128GB',
        branchName: 'สาขาลพบุรี',
        steps: [
          { title: 'รับเรื่องแล้ว', state: 'done', hint: null },
          { title: 'กำลังซ่อม', state: 'now', hint: 'ส่งศูนย์บริการ 29 พ.ย. 69' },
          { title: 'รอรับเครื่อง', state: 'idle', hint: null },
          { title: 'ปิดเคส', state: 'idle', hint: null },
        ],
        updatedAt: '2026-11-29T04:00:00Z',
        costLine: 'ไม่มีค่าใช้จ่าย (อยู่ในประกัน)',
      },
    ],
  };
}
```

`apps/web-shop/src/lib/portal-contract.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  canPayInstallment,
  canPayoff,
  contractStatus,
  daysUntilDue,
  daysUntilLabel,
  firstName,
  historySummary,
  installmentDue,
  isPayableContract,
  nextInstallment,
  paymentMethodLabel,
  pickInitialContractIndex,
  scheduleWindow,
  warrantyStatusLine,
  warrantyTimelineAria,
} from './portal-contract';
import {
  NOW,
  contract,
  deviceWarranty,
  historyResponse,
  payment,
  shopWarrantyDevice,
} from '@/test/portal-fixtures';

describe('สูตรหน้าสัญญา', () => {
  it('ชื่อเล่นสำหรับคำทักทาย — ตัดคำนำหน้า', () => {
    expect(firstName('สมหญิง ใจดี')).toBe('สมหญิง');
    expect(firstName('นางสาว สมหญิง ใจดี')).toBe('สมหญิง');
    expect(firstName('  วีระ  ')).toBe('วีระ');
  });

  it('สัญญาที่ชำระได้ = ACTIVE / OVERDUE / DEFAULT (ชุดเดียวกับ POST pay)', () => {
    for (const status of ['ACTIVE', 'OVERDUE', 'DEFAULT']) {
      expect(isPayableContract({ status })).toBe(true);
    }
    for (const status of ['COMPLETED', 'EARLY_PAYOFF', 'TERMINATED', 'CLOSED_BAD_DEBT']) {
      expect(isPayableContract({ status })).toBe(false);
    }
  });

  it('เลือกสัญญาที่ยังผ่อนอยู่ก่อน', () => {
    const done = contract({ status: 'COMPLETED' }, 12);
    const active = contract({ id: 'c2' });
    expect(pickInitialContractIndex([done, active])).toBe(1);
    expect(pickInitialContractIndex([done])).toBe(0);
  });

  it('ยอดงวด = ค่างวด + ค่าปรับ − ชำระแล้ว (สูตร calcOutstanding ของ API)', () => {
    expect(installmentDue({ amountDue: 1515.83, lateFee: 50, amountPaid: 500.1 })).toBe(1065.73);
    expect(installmentDue({ amountDue: 1515.83, lateFee: 0, amountPaid: 0 })).toBe(1515.83);
  });

  it('งวดถัดไป = งวดแรกที่ยังไม่ PAID ตามเลขงวด', () => {
    const c = contract();
    expect(nextInstallment(c)?.installmentNo).toBe(5);
    expect(nextInstallment(contract({ status: 'COMPLETED' }, 12))).toBeNull();
    const shuffled = contract({ payments: [payment(2), payment(1, { status: 'PAID' })] });
    expect(nextInstallment(shuffled)?.installmentNo).toBe(2);
  });

  it('ปุ่มชำระ/ปิดยอด เฉพาะสัญญาที่ชำระได้และยังมีงวดค้าง', () => {
    expect(canPayInstallment(contract())).toBe(true);
    expect(canPayoff(contract())).toBe(true);
    expect(canPayInstallment(contract({ status: 'TERMINATED' }))).toBe(false);
    expect(canPayoff(contract({ status: 'COMPLETED' }, 12))).toBe(false);
  });

  it('วันถึงกำหนดตามปฏิทินไทย (mockup "อีก 15 วัน")', () => {
    const due = contract().payments[4].dueDate;
    expect(daysUntilDue(due, NOW)).toBe(15);
    expect(daysUntilLabel(15)).toBe('อีก 15 วัน');
    expect(daysUntilLabel(0)).toBe('วันนี้');
    expect(daysUntilLabel(-3)).toBe('เลยกำหนด 3 วัน');
  });

  it('ตาราง 4 แถวรอบงวดถัดไป (mockup งวด 3–6)', () => {
    expect(scheduleWindow(contract()).map((p) => p.installmentNo)).toEqual([3, 4, 5, 6]);
    expect(scheduleWindow(contract({}, 0)).map((p) => p.installmentNo)).toEqual([1, 2, 3, 4]);
    expect(scheduleWindow(contract({}, 12)).map((p) => p.installmentNo)).toEqual([9, 10, 11, 12]);
  });

  it('ป้ายสถานะสัญญามีข้อความเสมอ', () => {
    expect(contractStatus('ACTIVE')).toEqual({ label: 'กำลังผ่อน', tone: 'primary' });
    expect(contractStatus('OVERDUE')).toEqual({ label: 'ค้างชำระ', tone: 'warning' });
    expect(contractStatus('COMPLETED')).toEqual({ label: 'ผ่อนครบแล้ว', tone: 'success' });
    expect(contractStatus('EARLY_PAYOFF')).toEqual({ label: 'ปิดยอดแล้ว', tone: 'success' });
    expect(contractStatus('TERMINATED')).toEqual({ label: 'สิ้นสุดสัญญา', tone: 'neutral' });
  });

  it('วิธีชำระ (mockup History) · ไม่รู้จัก = ว่าง', () => {
    expect(paymentMethodLabel('QR_EWALLET')).toBe('QR พร้อมเพย์');
    expect(paymentMethodLabel('CASH')).toBe('เงินสดที่สาขา');
    expect(paymentMethodLabel('BANK_TRANSFER')).toBe('โอนเงิน');
    expect(paymentMethodLabel(null)).toBe('');
    expect(paymentMethodLabel('SOMETHING')).toBe('');
  });

  it('บรรทัดประกันบนหน้าสัญญา (mockup "อยู่ในประกันศูนย์ · ถึง 9 ส.ค. 2570")', () => {
    expect(warrantyStatusLine(deviceWarranty())).toBe('อยู่ในประกันศูนย์ · ถึง 9 ส.ค. 2570');
    expect(warrantyStatusLine(shopWarrantyDevice())).toBe('อยู่ในประกันร้าน · ถึง 23 ก.พ. 2570');
    expect(warrantyStatusLine(deviceWarranty({ status: 'EXPIRED' }))).toBe('หมดประกันแล้ว');
  });

  it('คำอธิบายแถบเวลาประกันสำหรับโปรแกรมอ่านหน้าจอ', () => {
    expect(warrantyTimelineAria(shopWarrantyDevice())).toBe(
      'ประกันร้าน: 7 วันแรกเปลี่ยนเครื่องได้ถึง 2 ธ.ค. 2569 หลังจากนั้นซ่อม',
    );
    expect(warrantyTimelineAria(deviceWarranty())).toBeNull();
  });

  it('สรุปประวัติ (mockup "ชำระแล้ว 4 จาก 12 งวด · รวม 6,113.32 บาท")', () => {
    expect(historySummary(historyResponse().payments, contract())).toEqual({
      paid: 4,
      total: 12,
      sum: 6113.32,
    });
    expect(historySummary(historyResponse().payments)).toEqual({ paid: 4, total: null, sum: 6113.32 });
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/lib/portal-contract.test.ts
```

Expected: FAIL — `Failed to resolve import "./portal-contract"`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/lib/portal-contract.ts`:

```ts
import Decimal from 'decimal.js';
import {
  bkkDayIndex,
  type LiffContract,
  type LiffDeviceWarranty,
  type LiffHistoryPayment,
  type LiffPayment,
} from '@installment/shared';
import { portalCopy } from './portal-copy';
import { formatThaiDate } from './portal-format';

/** CRM ก้อน 3 — สูตรของหน้า "สัญญาของฉัน" (ไม่มี JSX · เทสได้ทุกตัว) */

/** สถานะที่ `POST /api/shop/account/pay` รับทั้งสองแบบ (นอกนี้ server ตอบ 400) */
export const PAYABLE_CONTRACT_STATUSES: ReadonlySet<string> = new Set(['ACTIVE', 'OVERDUE', 'DEFAULT']);

export function isPayableContract(c: Pick<LiffContract, 'status'>): boolean {
  return PAYABLE_CONTRACT_STATUSES.has(c.status);
}

const NAME_PREFIXES: ReadonlySet<string> = new Set(['นาย', 'นาง', 'นางสาว', 'น.ส.', 'ด.ช.', 'ด.ญ.']);

export function firstName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const name = parts.find((p) => !NAME_PREFIXES.has(p));
  return name ?? fullName.trim();
}

/** สัญญาที่ยังผ่อนอยู่ก่อน · ไม่มี = สัญญาแรก */
export function pickInitialContractIndex(contracts: LiffContract[]): number {
  const index = contracts.findIndex(isPayableContract);
  return index >= 0 ? index : 0;
}

/** ค่างวด + ค่าปรับ − ชำระแล้ว — สูตร `calcOutstanding` ที่ `POST pay` ใช้เทียบ `expectedAmount` */
export function installmentDue(p: Pick<LiffPayment, 'amountDue' | 'lateFee' | 'amountPaid'>): number {
  return new Decimal(p.amountDue)
    .plus(p.lateFee)
    .minus(p.amountPaid)
    .toDecimalPlaces(2)
    .toNumber();
}

function byInstallmentNo(c: Pick<LiffContract, 'payments'>): LiffPayment[] {
  return [...c.payments].sort((a, b) => a.installmentNo - b.installmentNo);
}

/** งวดค้างเลขน้อยสุด — งวดเดียวกับที่ server เลือกตอนชำระค่างวด */
export function nextInstallment(c: Pick<LiffContract, 'payments'>): LiffPayment | null {
  return byInstallmentNo(c).find((p) => p.status !== 'PAID') ?? null;
}

export function canPayInstallment(c: LiffContract): boolean {
  const next = nextInstallment(c);
  return isPayableContract(c) && next !== null && installmentDue(next) > 0;
}

export function canPayoff(c: LiffContract): boolean {
  return isPayableContract(c) && nextInstallment(c) !== null;
}

/** จำนวนวันปฏิทินไทยจากวันนี้ถึงวันครบกำหนด (ติดลบ = เลยกำหนด) */
export function daysUntilDue(dueIso: string, now: Date = new Date()): number {
  return bkkDayIndex(now.toISOString(), new Date(dueIso));
}

export function daysUntilLabel(days: number): string {
  if (days > 0) return portalCopy.home.daysLeft(days);
  if (days === 0) return portalCopy.home.dueToday;
  return portalCopy.home.daysOverdue(-days);
}

/** ตาราง 4 แถว: 2 งวดก่อนงวดถัดไป + งวดถัดไป + งวดหลัง (mockup งวด 3–6) */
export function scheduleWindow(c: Pick<LiffContract, 'payments'>): LiffPayment[] {
  const rows = byInstallmentNo(c);
  const nextIndex = rows.findIndex((p) => p.status !== 'PAID');
  const anchor = nextIndex >= 0 ? nextIndex : rows.length;
  const start = Math.max(0, Math.min(anchor - 2, rows.length - 4));
  return rows.slice(start, start + 4);
}

export type StatusTone = 'primary' | 'warning' | 'success' | 'neutral';

export function contractStatus(status: string): { label: string; tone: StatusTone } {
  const labels = portalCopy.home.status;
  switch (status) {
    case 'ACTIVE':
      return { label: labels.ACTIVE, tone: 'primary' };
    case 'OVERDUE':
      return { label: labels.OVERDUE, tone: 'warning' };
    case 'DEFAULT':
      return { label: labels.DEFAULT, tone: 'warning' };
    case 'COMPLETED':
      return { label: labels.COMPLETED, tone: 'success' };
    case 'EARLY_PAYOFF':
      return { label: labels.EARLY_PAYOFF, tone: 'success' };
    default:
      return { label: labels.OTHER, tone: 'neutral' };
  }
}

export function paymentMethodLabel(method: string | null): string {
  return method ? (portalCopy.history.methods[method] ?? '') : '';
}

export function warrantyStatusLine(w: LiffDeviceWarranty): string {
  const line = portalCopy.devices.homeLine;
  if (w.status === 'IN_SHOP_WARRANTY' && w.shopWarrantyEndDate) {
    return line.IN_SHOP_WARRANTY(formatThaiDate(w.shopWarrantyEndDate));
  }
  if (w.status === 'IN_MANUFACTURER' && w.manufacturerWarrantyEndDate) {
    return line.IN_MANUFACTURER(formatThaiDate(w.manufacturerWarrantyEndDate));
  }
  return line.EXPIRED;
}

/** ข้อความแทนแถบเวลาประกันร้าน (แถบเป็นภาพ — ต้องมีข้อความคู่) · ไม่มีสิทธิ์เปลี่ยน = null */
export function warrantyTimelineAria(w: LiffDeviceWarranty): string | null {
  if (w.status !== 'IN_SHOP_WARRANTY' || !w.exchangeUntil) return null;
  return portalCopy.devices.timelineAria(formatThaiDate(w.exchangeUntil));
}

/** "ชำระแล้ว x จาก y งวด · รวม z บาท" — รวมจากแถวที่ชำระแล้วของสัญญานั้น (รวมค่าปรับ) */
export function historySummary(
  rows: LiffHistoryPayment[],
  contract?: Pick<LiffContract, 'paidInstallments' | 'totalMonths'>,
): { paid: number; total: number | null; sum: number } {
  const sum = rows
    .reduce((acc, r) => acc.plus(r.amountPaid), new Decimal(0))
    .toDecimalPlaces(2)
    .toNumber();
  const paid = contract?.paidInstallments ?? new Set(rows.map((r) => r.installmentNo)).size;
  return { paid, total: contract?.totalMonths ?? null, sum };
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/lib/portal-contract.test.ts
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน · tsc 0 error (ไฟล์ fixtures ถูก tsc ตรวจ — ทุก export ถูกใช้โดยเทสของงานถัดไป แต่ export ที่ยังไม่ถูกใช้ไม่ทำให้ `noUnusedLocals` ล้ม)

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 6: ทาง HTTP เดียวของหน้าสัญญา (`portalApi`) + hooks React Query + นับถอยหลัง

**Files:**
- Create: `apps/web-shop/src/lib/portal-api.ts` + `portal-api.test.ts`
- Create: `apps/web-shop/src/hooks/useShopAccount.ts` + `useShopAccount.test.tsx`
- Create: `apps/web-shop/src/hooks/useCountdown.ts` + `useCountdown.test.tsx`

**Interfaces:**
- Consumes: `api` (`@/lib/api` — Task 3 ไม่แนบ Bearer ให้ prefix นี้แล้ว) · `PORTAL_API_PREFIX` (Task 3) · Task 4 (`httpStatus` · `isUnauthorized` · storage · ชนิด) · ชนิด `Liff*` (`@installment/shared`)
- Produces:
  - `portal-api.ts`: `portalUrl(path): string` · `setPortalSessionExpiredHandler(h: (() => void) | null): void` · `portalApi.get<T>(path, opts?: { quiet401?: boolean }): Promise<T>` · `portalApi.post<T>(path, body?, opts?): Promise<T>` · `portalRuntime.assign(url): void` (test seam ของการไปหน้า PaySolutions)
  - `useShopAccount.ts`: `SHOP_ACCOUNT_KEY` · `shopAccountKeys` · `portalRetry(failureCount, err): boolean` · `PAY_STATUS_MAX_POLLS = 60` · `payStatusPolls(state): number` · `payStatusRefetch(state: { status: 'pending' | 'error' | 'success'; data?: ShopPayStatus; dataUpdateCount: number }): number | false` · `useShopAccountSession()` · `useShopContracts()` · `useShopHistory()` · `useShopReceipts()` · `useShopProfile()` · `useShopAfterSalesCases()` · `useEarlyPayoffQuote(contractId: string | null)` · `usePayStatus(trackingId: string | null)` (ผล `UseQueryResult<ShopPayStatus>` + `pollsExhausted: boolean`) · `useRequestOtp()` · `useVerifyOtp()` · `type LogoutScope = 'this-device' | 'all-devices'` · `useLogout()` · `useCreatePay()`
  - `useCountdown(deadline: number | null): number` (วินาทีที่เหลือ ปัดขึ้น · ไม่มี deadline = 0)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/lib/portal-api.test.ts`:

```ts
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
```

`apps/web-shop/src/hooks/useShopAccount.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { TRACKING_ID, contractsResponse, sessionView } from '@/test/portal-fixtures';
import { hadPortalSession, markPortalVerified, savePendingPay } from '@/lib/portal-storage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));

import {
  PAY_STATUS_MAX_POLLS,
  payStatusRefetch,
  portalRetry,
  shopAccountKeys,
  useLogout,
  usePayStatus,
  useShopContracts,
  useVerifyOtp,
} from './useShopAccount';

let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  get.mockReset();
  post.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

describe('กติกาการลองซ้ำ / ถามผลชำระ', () => {
  it('4xx ไม่ลองซ้ำ · 5xx/เน็ตหลุด ลองซ้ำ 1 ครั้ง', () => {
    expect(portalRetry(0, httpError(401))).toBe(false);
    expect(portalRetry(0, httpError(404))).toBe(false);
    expect(portalRetry(0, httpError(503))).toBe(true);
    expect(portalRetry(1, httpError(503))).toBe(false);
  });

  it('ถามผลทุก 3 วิ (นาทีแรก) → 5 วิ → 10 วิ · หยุดเมื่อได้ผล/error/ครบ', () => {
    const pending = { paymentId: 'x', status: 'PENDING' as const, amount: 1 };
    expect(payStatusRefetch({ status: 'pending', dataUpdateCount: 0 })).toBe(3_000);
    expect(payStatusRefetch({ status: 'success', data: pending, dataUpdateCount: 5 })).toBe(3_000);
    expect(payStatusRefetch({ status: 'success', data: pending, dataUpdateCount: 25 })).toBe(5_000);
    expect(payStatusRefetch({ status: 'success', data: pending, dataUpdateCount: 45 })).toBe(10_000);
    expect(
      payStatusRefetch({ status: 'success', data: pending, dataUpdateCount: PAY_STATUS_MAX_POLLS }),
    ).toBe(false);
    expect(
      payStatusRefetch({ status: 'success', data: { ...pending, status: 'PAID' }, dataUpdateCount: 1 }),
    ).toBe(false);
    expect(payStatusRefetch({ status: 'error', error: httpError(404), dataUpdateCount: 0 })).toBe(false);
  });

  it('5xx / เน็ตหลุดระหว่างรอผล = ถามต่อ · นับครั้งที่ล้มเหลวรวมในเพดาน 60 ครั้ง (review m4)', () => {
    expect(
      payStatusRefetch({ status: 'error', error: httpError(503), dataUpdateCount: 3, errorUpdateCount: 1 }),
    ).toBe(3_000);
    expect(
      payStatusRefetch({ status: 'error', error: new Error('offline'), dataUpdateCount: 20, errorUpdateCount: 5 }),
    ).toBe(5_000);
    expect(
      payStatusRefetch({ status: 'error', error: httpError(503), dataUpdateCount: 30, errorUpdateCount: 30 }),
    ).toBe(false);
  });
});

describe('hooks ของหน้าสัญญา', () => {
  it('สัญญา = GET /api/shop/account/contracts', async () => {
    get.mockResolvedValue({ data: contractsResponse() });
    const { result } = renderHook(() => useShopContracts(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(get).toHaveBeenCalledWith('/api/shop/account/contracts');
    expect(result.current.data?.customer.name).toBe('สมหญิง ใจดี');
  });

  it('ยืนยันรหัสสำเร็จ = ตั้งธงเครื่องนี้ + ใส่ session ลง cache (ไม่ต้องยิง GET session ซ้ำ)', async () => {
    post.mockResolvedValue({ data: sessionView });
    const { result } = renderHook(() => useVerifyOtp(), { wrapper });
    await act(() => result.current.mutateAsync({ otp: '123456', remember: true }));
    expect(post).toHaveBeenCalledWith('/api/shop/account/otp/verify', { otp: '123456', remember: true });
    expect(hadPortalSession()).toBe(true);
    expect(client.getQueryData(shopAccountKeys.session)).toEqual(sessionView);
  });

  it('ออกจากระบบ: 401 = ถือว่าออกแล้ว · ล้าง storage และ cache', async () => {
    markPortalVerified();
    savePendingPay({ trackingId: TRACKING_ID, purpose: 'INSTALLMENT', contractId: 'c1', installmentNo: 5 });
    client.setQueryData(shopAccountKeys.contracts, contractsResponse());
    post.mockRejectedValue(httpError(401));
    const { result } = renderHook(() => useLogout(), { wrapper });
    await act(() => result.current.mutateAsync('all-devices'));
    expect(post).toHaveBeenCalledWith('/api/shop/account/logout-all', {});
    expect(hadPortalSession()).toBe(false);
    expect(sessionStorage.length).toBe(0);
    expect(client.getQueryData(shopAccountKeys.contracts)).toBeUndefined();
  });

  it('ผลชำระ PAID = โหลดสัญญา/ประวัติ/ใบเสร็จใหม่', async () => {
    get.mockResolvedValue({
      data: { paymentId: TRACKING_ID, status: 'PAID', amount: 1515.83 },
    });
    client.setQueryData(shopAccountKeys.contracts, contractsResponse());
    const { result } = renderHook(() => usePayStatus(TRACKING_ID), { wrapper });
    await waitFor(() => expect(result.current.data?.status).toBe('PAID'));
    expect(get).toHaveBeenCalledWith(`/api/shop/account/pay/${TRACKING_ID}/status`);
    await waitFor(() =>
      expect(client.getQueryState(shopAccountKeys.contracts)?.isInvalidated).toBe(true),
    );
    expect(result.current.pollsExhausted).toBe(false);
  });
});
```

`apps/web-shop/src/hooks/useCountdown.test.tsx`:

```tsx
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from './useCountdown';

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T03:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('นับถอยหลังทีละวินาทีจากเวลาจริง ไม่ติดลบ', () => {
    const { result } = renderHook(() => useCountdown(Date.now() + 60_000));
    expect(result.current).toBe(60);
    act(() => vi.advanceTimersByTime(18_000));
    expect(result.current).toBe(42);
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBe(0);
  });

  it('ไม่มี deadline = 0', () => {
    const { result } = renderHook(() => useCountdown(null));
    expect(result.current).toBe(0);
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/lib/portal-api.test.ts src/hooks/useShopAccount.test.tsx src/hooks/useCountdown.test.tsx
```

Expected: FAIL — resolve import ไม่ได้ 3 ไฟล์

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/lib/portal-api.ts`:

```ts
import { api } from '@/lib/api';
import { isUnauthorized } from '@/lib/portal-errors';
import { PORTAL_API_PREFIX } from '@/lib/portal-paths';

/**
 * CRM ก้อน 3 — ทาง HTTP เดียวของหน้า "สัญญาของฉัน" (`/api/shop/account/*` · cookie `__session`)
 * `api` ของหน้าร้านส่ง cookie + `X-Requested-With` อยู่แล้ว และไม่แนบ token LINE ให้ prefix นี้ (Task 3)
 * 401 = session หมด/ถูกยกเลิก → ตัวจัดการที่ `PortalGate` ลงทะเบียน (พากลับหน้ายืนยัน) — ไม่แตะล็อกอิน LINE
 */
let sessionExpiredHandler: (() => void) | null = null;

export function setPortalSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export function portalUrl(path: string): string {
  return `${PORTAL_API_PREFIX}/${path.replace(/^\/+/, '')}`;
}

interface PortalRequestOptions {
  /** ไม่เรียกตัวจัดการ session หมดเมื่อได้ 401 (คำขอที่ 401 เป็นคำตอบปกติ: session · otp · logout) */
  quiet401?: boolean;
}

async function call<T>(send: () => Promise<{ data: T }>, opts: PortalRequestOptions): Promise<T> {
  try {
    const res = await send();
    return res.data;
  } catch (err) {
    if (!opts.quiet401 && isUnauthorized(err)) sessionExpiredHandler?.();
    throw err;
  }
}

export const portalApi = {
  get<T>(path: string, opts: PortalRequestOptions = {}): Promise<T> {
    return call(() => api.get<T>(portalUrl(path)), opts);
  },
  post<T>(path: string, body: unknown = {}, opts: PortalRequestOptions = {}): Promise<T> {
    return call(() => api.post<T>(portalUrl(path), body), opts);
  },
};

/** test seam — ไปหน้าชำระของ PaySolutions (ออกจากเว็บเรา) */
export const portalRuntime = {
  assign(url: string): void {
    window.location.assign(url);
  },
};
```

`apps/web-shop/src/hooks/useShopAccount.ts`:

```ts
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  LiffAfterSalesResponse,
  LiffContractResponse,
  LiffEarlyPayoffQuote,
  LiffHistoryResponse,
  LiffProfileResponse,
} from '@installment/shared';
import { portalApi } from '@/lib/portal-api';
import { httpStatus, isUnauthorized } from '@/lib/portal-errors';
import { clearPortalStorage, markPortalVerified } from '@/lib/portal-storage';
import type {
  CustomerReceiptRow,
  ShopAccountPayRequest,
  ShopAccountPayResult,
  ShopAccountSessionView,
  ShopOtpRequestResult,
  ShopPayStatus,
} from '@/types/shop-account';

/** CRM ก้อน 3 — query/mutation ทั้งหมดของหน้า "สัญญาของฉัน" (คีย์ขึ้นต้น `shop-account` — ออกจากระบบล้างทั้งชุด) */
export const SHOP_ACCOUNT_KEY = 'shop-account';

export const shopAccountKeys = {
  all: [SHOP_ACCOUNT_KEY] as const,
  session: [SHOP_ACCOUNT_KEY, 'session'] as const,
  contracts: [SHOP_ACCOUNT_KEY, 'contracts'] as const,
  history: [SHOP_ACCOUNT_KEY, 'history'] as const,
  receipts: [SHOP_ACCOUNT_KEY, 'receipts'] as const,
  profile: [SHOP_ACCOUNT_KEY, 'profile'] as const,
  afterSales: [SHOP_ACCOUNT_KEY, 'after-sales-cases'] as const,
  payoffQuote: (contractId: string) => [SHOP_ACCOUNT_KEY, 'early-payoff-quote', contractId] as const,
  payStatus: (trackingId: string) => [SHOP_ACCOUNT_KEY, 'pay-status', trackingId] as const,
};

/** 4xx (รวม 401) ไม่ลองซ้ำ · 5xx/เน็ตหลุด ลองซ้ำ 1 ครั้ง */
export function portalRetry(failureCount: number, err: unknown): boolean {
  const status = httpStatus(err);
  if (status !== null && status >= 400 && status < 500) return false;
  return failureCount < 1;
}

/** ข้อมูลเงินต้องสด — ไม่ใช้ staleTime 60 วิของหน้าร้าน */
const PORTAL_QUERY = { retry: portalRetry, staleTime: 0, refetchOnWindowFocus: false } as const;

export function useShopAccountSession() {
  return useQuery({
    queryKey: shopAccountKeys.session,
    queryFn: () => portalApi.get<ShopAccountSessionView>('session', { quiet401: true }),
    ...PORTAL_QUERY,
  });
}

export function useShopContracts() {
  return useQuery({
    queryKey: shopAccountKeys.contracts,
    queryFn: () => portalApi.get<LiffContractResponse>('contracts'),
    ...PORTAL_QUERY,
  });
}

export function useShopHistory() {
  return useQuery({
    queryKey: shopAccountKeys.history,
    queryFn: () => portalApi.get<LiffHistoryResponse>('history'),
    ...PORTAL_QUERY,
  });
}

export function useShopReceipts() {
  return useQuery({
    queryKey: shopAccountKeys.receipts,
    queryFn: () => portalApi.get<CustomerReceiptRow[]>('receipts'),
    ...PORTAL_QUERY,
  });
}

export function useShopProfile() {
  return useQuery({
    queryKey: shopAccountKeys.profile,
    queryFn: () => portalApi.get<LiffProfileResponse>('profile'),
    ...PORTAL_QUERY,
  });
}

export function useShopAfterSalesCases() {
  return useQuery({
    queryKey: shopAccountKeys.afterSales,
    queryFn: () => portalApi.get<LiffAfterSalesResponse>('after-sales-cases'),
    ...PORTAL_QUERY,
  });
}

export function useEarlyPayoffQuote(contractId: string | null) {
  return useQuery({
    queryKey: shopAccountKeys.payoffQuote(contractId ?? ''),
    queryFn: () =>
      portalApi.get<LiffEarlyPayoffQuote>(
        `early-payoff-quote?contractId=${encodeURIComponent(contractId ?? '')}`,
      ),
    enabled: !!contractId,
    ...PORTAL_QUERY,
  });
}

/** ถามผลชำระสูงสุด 60 ครั้ง (≈ 6 นาที) แล้วแสดง "ยังไม่ได้รับผลการชำระ" */
export const PAY_STATUS_MAX_POLLS = 60;

/** จำนวนครั้งที่ถามผลแล้ว (สำเร็จ + ล้มเหลว) — ใช้ทั้งรอบถามและการตัดสินว่า "ถามครบแล้ว" */
export function payStatusPolls(state: { dataUpdateCount: number; errorUpdateCount?: number }): number {
  return state.dataUpdateCount + (state.errorUpdateCount ?? 0);
}

export function payStatusRefetch(state: {
  status: 'pending' | 'error' | 'success';
  data?: ShopPayStatus;
  error?: unknown;
  dataUpdateCount: number;
  errorUpdateCount?: number;
}): number | false {
  // review m4 — 4xx (ไม่ใช่ของเรา / ไม่มีรายการ) = หยุด · 5xx / เน็ตหลุด = ถามต่อตามรอบเดิม (สะดุดครั้งเดียวไม่ค้าง)
  if (state.status === 'error') {
    const status = httpStatus(state.error);
    if (status !== null && status < 500) return false;
  }
  if (state.data && state.data.status !== 'PENDING') return false;
  const polls = payStatusPolls(state);
  if (polls >= PAY_STATUS_MAX_POLLS) return false;
  if (polls < 20) return 3_000;
  if (polls < 40) return 5_000;
  return 10_000;
}

export function usePayStatus(trackingId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: shopAccountKeys.payStatus(trackingId ?? ''),
    queryFn: () => portalApi.get<ShopPayStatus>(`pay/${encodeURIComponent(trackingId ?? '')}/status`),
    enabled: !!trackingId,
    retry: portalRetry,
    refetchInterval: (q) => payStatusRefetch(q.state),
  });
  const paid = query.data?.status === 'PAID';
  useEffect(() => {
    if (!paid) return;
    // ยอด/งวดถัดไป/ใบเสร็จเปลี่ยน — ให้หน้าถัดไปโหลดใหม่
    for (const key of [shopAccountKeys.contracts, shopAccountKeys.history, shopAccountKeys.receipts]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
    void queryClient.invalidateQueries({ queryKey: [SHOP_ACCOUNT_KEY, 'early-payoff-quote'] });
  }, [paid, queryClient]);
  const pollState = trackingId
    ? queryClient.getQueryState(shopAccountKeys.payStatus(trackingId))
    : undefined;
  const polls = pollState ? payStatusPolls(pollState) : 0;
  const pollsExhausted = query.data?.status === 'PENDING' && polls >= PAY_STATUS_MAX_POLLS;
  return { ...query, pollsExhausted };
}

export function useRequestOtp() {
  return useMutation({
    mutationFn: (phone: string) =>
      portalApi.post<ShopOtpRequestResult>('otp/request', { phone }, { quiet401: true }),
  });
}

export function useVerifyOtp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { otp: string; remember: boolean }) =>
      portalApi.post<ShopAccountSessionView>('otp/verify', input, { quiet401: true }),
    onSuccess: (session) => {
      markPortalVerified();
      // ข้อมูลของ session เก่า (ถ้ามี) ทิ้งทั้งหมด — อาจเป็นลูกค้าคนละคน
      queryClient.removeQueries({ queryKey: shopAccountKeys.all });
      queryClient.setQueryData(shopAccountKeys.session, session);
    },
  });
}

export type LogoutScope = 'this-device' | 'all-devices';

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (scope: LogoutScope) => {
      try {
        await portalApi.post(scope === 'all-devices' ? 'logout-all' : 'logout', {}, { quiet401: true });
      } catch (err) {
        // 401 = session หมดไปก่อนแล้ว = ออกอยู่แล้ว
        if (!isUnauthorized(err)) throw err;
      }
    },
    onSuccess: () => {
      clearPortalStorage();
      queryClient.removeQueries({ queryKey: shopAccountKeys.all });
    },
  });
}

export function useCreatePay() {
  return useMutation({
    mutationFn: (request: ShopAccountPayRequest) => portalApi.post<ShopAccountPayResult>('pay', request),
  });
}
```

`apps/web-shop/src/hooks/useCountdown.ts`:

```ts
import { useEffect, useState } from 'react';

/** วินาทีที่เหลือถึง `deadline` (epoch ms) — คิดจากเวลาจริงทุกครั้งที่ render (ไม่สะสมคลาด) · null = 0 */
export function useCountdown(deadline: number | null): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (deadline === null || deadline <= Date.now()) return;
    const id = window.setInterval(() => {
      setTick((n) => n + 1);
      if (Date.now() >= deadline) window.clearInterval(id);
    }, 1_000);
    return () => window.clearInterval(id);
  }, [deadline]);
  if (deadline === null) return 0;
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1_000));
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/lib/portal-api.test.ts src/hooks/useShopAccount.test.tsx src/hooks/useCountdown.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่านทั้งหมด · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 7: โครงหน้า (`PortalPage`) · ด่าน session (`PortalGate`) · ลิงก์ร่วม · ตัวช่วยเทสหน้า

**Files:**
- Create: `apps/web-shop/src/components/contract/PortalPage.tsx`
- Create: `apps/web-shop/src/components/contract/PortalGate.tsx` + `PortalGate.test.tsx`
- Create: `apps/web-shop/src/lib/portal-route-state.ts` (ย้ายมาจาก Task 10 — `PortalGate` อ่านเลขติดตามจาก state · review m3)
- Create: `apps/web-shop/src/components/contract/PortalLinks.tsx`
- Create: `apps/web-shop/src/test/portal-test-utils.tsx`

**Interfaces:**
- Consumes: Task 4 (`portalCopy` · `PORTAL_PHONES` · `isUnauthorized` · storage) · Task 6 (`useShopAccountSession` · `shopAccountKeys` · `setPortalSessionExpiredHandler`) · `usePageMeta` · `ShopLayout` · `Container` · `ErrorState` · `shopInfo`
- Produces:
  - `PortalPage({ title, heading?, eyebrow?, lead?, back?, children })` — `noindex` · `ShopLayout mobileFloatingContact={false}` · `Container narrow` · ลิงก์กลับ "สัญญาของฉัน" เมื่อ `back`
  - `PortalLoading()` (ในหน้า) · `PortalLoadingPage()` (ทั้งหน้า)
  - `VERIFY_PATH = '/contract/verify'` · `interface VerifyRouteState { reason?: 'expired' }` (ไม่มีเบอร์ — ข้อมูลลูกค้าไม่ผ่าน router state/URL · review n1)
  - `PortalGate({ children })` — session ผ่าน = แสดงลูก · 401 = `Navigate` ไปหน้ายืนยัน (`state.reason = 'expired'` ถ้าเครื่องนี้เคยยืนยัน · เก็บ `?ref`) · error อื่น = `ErrorState` พร้อมปุ่มโหลดใหม่ · ลงทะเบียนตัวจัดการ 401 ของ `portalApi`
  - `PortalSuspense({ children })`
  - `portal-route-state.ts`: `interface ContractRouteState { contractId?: string }` · `interface PayRouteState { contractId?: string; trackingId?: string }` · `readContractId(state: unknown): string | null` · `readTrackingId(state: unknown): string | null`
  - ตัวจัดการ 401 ระหว่างใช้งานเก็บเลขติดตามการชำระ (`stashReturnRef`) ก่อนพาไปหน้ายืนยัน — จาก router state หรือ (อยู่ `/contract/pay`) `readPendingPay()` (review m3)
  - `PORTAL_INLINE_LINK` · `PORTAL_ACTION_LINK` (class) · `PhoneLink({ phone })` · `PortalBackLink()` · `ProfileLink()` · `DeviceHelp()`
  - test utils: `LocationProbe()` · `renderPortal(ui, opts?: { entry?: string | { pathname: string; search?: string; state?: unknown }; route?: string; client?: QueryClient })` · `testQueryClient()` · `routeGet(mock, routes)` · `routePost(mock, routes)`

- [ ] **Step 1: เขียนตัวช่วยเทส + เทสที่ล้มก่อน**

`apps/web-shop/src/test/portal-test-utils.tsx`:

```tsx
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { Mock } from 'vitest';

/**
 * ตัวช่วยเทสหน้า "สัญญาของฉัน" — ทุกไฟล์เทสหน้าต้อง mock `ShopLayout` เอง (vi.mock ต้องอยู่ในไฟล์เทส):
 *   vi.mock('@/components/layout/ShopLayout', () => ({
 *     default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
 *   }));
 */
export function LocationProbe() {
  const location = useLocation();
  return (
    <output aria-label="ที่อยู่ปัจจุบัน">
      {location.pathname}
      {location.search}|{JSON.stringify(location.state ?? null)}
    </output>
  );
}

export function testQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

interface RenderPortalOptions {
  entry?: string | { pathname: string; search?: string; state?: unknown };
  /** path ของ Route ที่ render `ui` (ค่าเริ่มต้น = pathname ของ entry) */
  route?: string;
  client?: QueryClient;
}

export function renderPortal(ui: ReactElement, opts: RenderPortalOptions = {}) {
  const entry = opts.entry ?? '/contract';
  const pathname = typeof entry === 'string' ? entry.split('?')[0] : entry.pathname;
  const client = opts.client ?? testQueryClient();
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path={opts.route ?? pathname} element={ui} />
          <Route path="*" element={null} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

/** ตั้งคำตอบของ `api.get` ตาม path ใต้ `/api/shop/account/` · ค่า Error = โยน · path ที่ไม่ได้เตรียม = โยน */
export function routeGet(get: Mock, routes: Record<string, unknown>): void {
  get.mockImplementation(async (url: string) => {
    const path = url.replace('/api/shop/account/', '');
    if (!(path in routes)) throw new Error(`ไม่ได้เตรียมคำตอบของ GET ${url}`);
    const value = routes[path];
    if (value instanceof Error) throw value;
    return { data: value };
  });
}

/** เหมือน `routeGet` สำหรับ `api.post` — ค่าเป็นฟังก์ชัน = เรียกด้วย body (ตอบต่างกันตามครั้ง/ค่า) */
export function routePost(post: Mock, routes: Record<string, unknown>): void {
  post.mockImplementation(async (url: string, body: unknown) => {
    const path = url.replace('/api/shop/account/', '');
    if (!(path in routes)) throw new Error(`ไม่ได้เตรียมคำตอบของ POST ${url}`);
    const entry = routes[path];
    const value = typeof entry === 'function' ? (entry as (b: unknown) => unknown)(body) : entry;
    if (value instanceof Error) throw value;
    return { data: value };
  });
}
```

`apps/web-shop/src/components/contract/PortalGate.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { CONTRACT_ID, TRACKING_ID, contractsResponse, sessionView } from '@/test/portal-fixtures';
import { renderPortal, routeGet } from '@/test/portal-test-utils';
import { markPortalVerified, savePendingPay, takeReturnRef } from '@/lib/portal-storage';
import { useShopContracts } from '@/hooks/useShopAccount';
import { PortalGate } from './PortalGate';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

function Secret() {
  return <p>ข้อมูลสัญญา</p>;
}

function UsesContracts() {
  const q = useShopContracts();
  return <p>{q.data ? 'มีสัญญา' : 'กำลังโหลด'}</p>;
}

afterEach(() => {
  get.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

describe('PortalGate', () => {
  it('session ใช้ได้ = แสดงเนื้อหา', async () => {
    routeGet(get, { session: sessionView });
    renderPortal(
      <PortalGate>
        <Secret />
      </PortalGate>,
    );
    expect(await screen.findByText('ข้อมูลสัญญา')).toBeInTheDocument();
  });

  it('ไม่มี session (ครั้งแรก) = ไปหน้ายืนยัน ไม่มีข้อความ "ยืนยันตัวตนอีกครั้ง"', async () => {
    routeGet(get, { session: httpError(401, { message: 'ยืนยันตัวตนอีกครั้ง' }) });
    renderPortal(
      <PortalGate>
        <Secret />
      </PortalGate>,
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(screen.queryByText('ข้อมูลสัญญา')).not.toBeInTheDocument();
  });

  it('เครื่องนี้เคยยืนยัน + session หมด = หน้ายืนยันแบบ "ยืนยันตัวตนอีกครั้ง" · เก็บ ref ของการชำระไว้', async () => {
    markPortalVerified();
    routeGet(get, { session: httpError(401) });
    renderPortal(
      <PortalGate>
        <Secret />
      </PortalGate>,
      { entry: `/contract?ref=${TRACKING_ID}`, route: '/contract' },
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(takeReturnRef()).toBe(TRACKING_ID);
  });

  it('401 ระหว่างใช้งาน (คำขออื่น) = กลับหน้ายืนยันแบบ "ยืนยันตัวตนอีกครั้ง"', async () => {
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
  });

  it('401 ระหว่างรอผลชำระ (state มีเลขติดตาม) = เก็บเลขไว้ให้หน้ายืนยันพากลับหน้าผลชำระ (review m3)', async () => {
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
      { entry: { pathname: '/contract/pay', state: { trackingId: TRACKING_ID } } },
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(takeReturnRef()).toBe(TRACKING_ID);
  });

  it('401 บน /contract/pay ที่ state ไม่มีเลข = ใช้รายการชำระค้างของแท็บนี้', async () => {
    savePendingPay({ trackingId: TRACKING_ID, purpose: 'INSTALLMENT', contractId: CONTRACT_ID, installmentNo: 5 });
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
      { entry: '/contract/pay' },
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(takeReturnRef()).toBe(TRACKING_ID);
  });

  it('401 บนหน้าอื่น = ไม่หยิบรายการชำระเก่ามาแสดง', async () => {
    savePendingPay({ trackingId: TRACKING_ID, purpose: 'INSTALLMENT', contractId: CONTRACT_ID, installmentNo: 5 });
    routeGet(get, { session: sessionView, contracts: httpError(401) });
    renderPortal(
      <PortalGate>
        <UsesContracts />
      </PortalGate>,
      { entry: '/contract/history' },
    );
    await waitFor(() => expect(location()).toBe('/contract/verify|{"reason":"expired"}'));
    expect(takeReturnRef()).toBeNull();
  });

  it('error อื่น = กล่องเกิดข้อผิดพลาด + ปุ่มโหลดใหม่ที่ยิงซ้ำ', async () => {
    routeGet(get, { session: httpError(503) });
    renderPortal(
      <PortalGate>
        <Secret />
      </PortalGate>,
    );
    const retry = await screen.findByRole('button', { name: 'โหลดใหม่' });
    routeGet(get, { session: sessionView, contracts: contractsResponse() });
    await userEvent.click(retry);
    expect(await screen.findByText('ข้อมูลสัญญา')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/components/contract/PortalGate.test.tsx
```

Expected: FAIL — `Failed to resolve import "./PortalGate"`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/components/contract/PortalLinks.tsx`:

```tsx
import { Link } from 'react-router';
import { ChevronLeft, User } from '@/lib/icons';
import { shopInfo } from '@/lib/copy';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';

/** ลิงก์ในประโยค (ยกเว้นเกณฑ์ 44px ของ WCAG — ลิงก์ในข้อความ) */
export const PORTAL_INLINE_LINK =
  'font-semibold text-brand-green-dark underline underline-offset-4 hover:text-primary';

/** ลิงก์เดี่ยว — พื้นที่กด ≥ 44px */
export const PORTAL_ACTION_LINK =
  'inline-flex min-h-11 items-center gap-1.5 font-head text-sm font-semibold leading-snug text-brand-green-dark hover:text-primary';

export function PhoneLink({ phone }: { phone: { display: string; href: string } }) {
  return (
    <a href={phone.href} className={PORTAL_INLINE_LINK}>
      {phone.display}
    </a>
  );
}

export function PortalBackLink() {
  return (
    <Link to="/contract" className={PORTAL_ACTION_LINK}>
      <ChevronLeft className="size-4" aria-hidden="true" />
      {portalCopy.backToContract}
    </Link>
  );
}

export function ProfileLink() {
  return (
    <Link to="/contract/profile" className={PORTAL_ACTION_LINK}>
      <User className="size-4" aria-hidden="true" />
      {portalCopy.home.profileLink}
    </Link>
  );
}

/** "เครื่องมีปัญหา? ทัก LINE @bestchoice หรือโทร 095-567-8887" — เรื่องเครื่อง = เบอร์หน้าร้าน (คำตัดสินเจ้าของ ①) */
export function DeviceHelp() {
  const c = portalCopy.devices;
  return (
    <p className="text-sm leading-snug text-muted-foreground">
      {c.helpLead}{' '}
      <a
        href={shopInfo.lineUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={PORTAL_INLINE_LINK}
      >
        {shopInfo.lineHandle}
      </a>{' '}
      {c.helpMid} <PhoneLink phone={PORTAL_PHONES.shop} />
    </p>
  );
}
```

`apps/web-shop/src/components/contract/PortalPage.tsx`:

```tsx
import type { ReactNode } from 'react';
import ShopLayout from '@/components/layout/ShopLayout';
import { Container } from '@/components/layout/Container';
import { usePageMeta } from '@/hooks/usePageMeta';
import { Loader2 } from '@/lib/icons';
import { portalCopy } from '@/lib/portal-copy';
import { PortalBackLink } from './PortalLinks';

interface PortalPageProps {
  /** ชื่อแท็บ (`<title>`) */
  title: string;
  /** หัวข้อ h1 — ไม่ส่ง = หน้า render h1 เอง */
  heading?: string;
  eyebrow?: string;
  lead?: ReactNode;
  /** ลิงก์ "สัญญาของฉัน" กลับหน้าหลักของสัญญา */
  back?: boolean;
  children: ReactNode;
}

/**
 * CRM ก้อน 3 — โครงทุกหน้าของ "สัญญาของฉัน": noindex (ไม่ขึ้น Google) · ไม่มีปุ่ม LINE ลอยบนมือถือ ·
 * ความกว้างอ่านง่ายบนมือถือ (mockup 390px)
 */
export function PortalPage({ title, heading, eyebrow, lead, back, children }: PortalPageProps) {
  usePageMeta(title, undefined, { noindex: true });
  return (
    <ShopLayout mobileFloatingContact={false}>
      <Container narrow className="space-y-6 py-6 leading-snug md:py-10">
        {back && <PortalBackLink />}
        {(eyebrow || heading || lead) && (
          <header className="space-y-2">
            {eyebrow && (
              <p className="font-head text-sm font-semibold text-brand-green-dark">{eyebrow}</p>
            )}
            {heading && <h1 className="font-head text-2xl font-bold text-primary">{heading}</h1>}
            {lead && <p className="text-sm text-muted-foreground">{lead}</p>}
          </header>
        )}
        {children}
      </Container>
    </ShopLayout>
  );
}

export function PortalLoading() {
  return (
    <div role="status" className="flex justify-center py-16">
      <Loader2 className="size-8 animate-spin text-primary" aria-hidden="true" />
      <span className="sr-only">{portalCopy.loading}</span>
    </div>
  );
}

export function PortalLoadingPage() {
  return (
    <PortalPage title={portalCopy.titles.home}>
      <PortalLoading />
    </PortalPage>
  );
}
```

`apps/web-shop/src/lib/portal-route-state.ts`:

```ts
import { isTrackingId } from './portal-storage';

/** CRM ก้อน 3 — ค่าที่ส่งระหว่างหน้าสัญญาทาง router state (ไม่ใส่ใน URL) */
export interface ContractRouteState {
  contractId?: string;
}

export interface PayRouteState {
  contractId?: string;
  trackingId?: string;
}

function field(state: unknown, key: string): unknown {
  return state && typeof state === 'object' ? (state as Record<string, unknown>)[key] : undefined;
}

export function readContractId(state: unknown): string | null {
  const value = field(state, 'contractId');
  return typeof value === 'string' && value ? value : null;
}

export function readTrackingId(state: unknown): string | null {
  const value = field(state, 'trackingId');
  return isTrackingId(value) ? value : null;
}
```

`apps/web-shop/src/components/contract/PortalGate.tsx`:

```tsx
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ErrorState } from '@/components/states/ErrorState';
import { shopAccountKeys, useShopAccountSession } from '@/hooks/useShopAccount';
import { setPortalSessionExpiredHandler } from '@/lib/portal-api';
import { portalCopy } from '@/lib/portal-copy';
import { isUnauthorized } from '@/lib/portal-errors';
import { readTrackingId } from '@/lib/portal-route-state';
import { hadPortalSession, readPendingPay, stashReturnRef } from '@/lib/portal-storage';
import { PortalLoadingPage, PortalPage } from './PortalPage';

export const VERIFY_PATH = '/contract/verify';

/** state ของหน้า `/contract/verify` (ไม่มีข้อมูลลูกค้าใน URL — ส่งผ่าน router state) */
export interface VerifyRouteState {
  reason?: 'expired';
}

function RedirectToVerify({ keepRef }: { keepRef: string | null }) {
  useEffect(() => {
    if (keepRef) stashReturnRef(keepRef);
  }, [keepRef]);
  const state: VerifyRouteState | null = hadPortalSession() ? { reason: 'expired' } : null;
  return <Navigate to={VERIFY_PATH} replace state={state} />;
}

/**
 * ด่าน session ของทุกหน้าใต้ `/contract` ยกเว้นหน้ายืนยัน:
 * - `GET session` 401 = ไปหน้ายืนยัน (เคยยืนยันบนเครื่องนี้ = "ยืนยันตัวตนอีกครั้ง") · เก็บ `?ref=` ของการชำระไว้แสดงผลหลังยืนยัน
 * - 401 ของคำขออื่นระหว่างใช้งาน (หมดอายุ · ออกจากระบบทุกเครื่อง · เจ้าหน้าที่ยกเลิก · เปลี่ยนเบอร์) = เหมือนกัน
 * - ไม่แตะล็อกอิน LINE ของหน้าร้าน
 */
export function PortalGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const session = useShopAccountSession();

  useEffect(() => {
    setPortalSessionExpiredHandler(() => {
      // review m3 — 401 ระหว่างรอผลชำระ: เก็บเลขติดตามไว้ หน้ายืนยัน (`takeReturnRef`) พากลับหน้าผลชำระหลังยืนยัน
      // `readPendingPay` ใช้เฉพาะบน /contract/pay — หน้าอื่นอาจมีรายการค้างของการชำระเก่า (ไม่ล้างเมื่อไม่สำเร็จ) ห้ามพาไปหน้านั้น
      const trackingId =
        readTrackingId(location.state) ??
        (location.pathname === '/contract/pay' ? (readPendingPay()?.trackingId ?? null) : null);
      if (trackingId) stashReturnRef(trackingId);
      queryClient.removeQueries({ queryKey: shopAccountKeys.all });
      const state: VerifyRouteState = { reason: 'expired' };
      navigate(VERIFY_PATH, { replace: true, state });
    });
    return () => setPortalSessionExpiredHandler(null);
  }, [navigate, queryClient, location.pathname, location.state]);

  if (session.isPending) return <PortalLoadingPage />;
  if (session.isError) {
    if (isUnauthorized(session.error)) {
      return <RedirectToVerify keepRef={new URLSearchParams(location.search).get('ref')} />;
    }
    return (
      <PortalPage title={portalCopy.titles.home}>
        <ErrorState onRetry={() => void session.refetch()} />
      </PortalPage>
    );
  }
  return <>{children}</>;
}

/** lazy route ของหน้าสัญญา */
export function PortalSuspense({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PortalLoadingPage />}>{children}</Suspense>;
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/components/contract/PortalGate.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน 8 เคส · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 8: หน้า `/contract/verify` — กรอกเบอร์ → รหัส 6 หลัก · จำเครื่อง · สถานะล็อก/งบหมด/หมดอายุ (กระดาน 1–3)

**Files:**
- Create: `apps/web-shop/src/pages/contract/VerifyPage.tsx` + `VerifyPage.test.tsx`

**Interfaces:**
- Consumes: Task 4 (`portalCopy.verify` · `PORTAL_PHONES` · `classifyOtpError` · `normalizePhoneInput` · `isValidPhoneInput` · `maskThaiPhone` · `formatCountdown` · `takeReturnRef`) · Task 6 (`useShopAccountSession` · `useRequestOtp` · `useVerifyOtp` · `useCountdown`) · Task 7 (`PortalPage` · `PhoneLink` · `PORTAL_ACTION_LINK` · `VerifyRouteState`) · `Button` · `Input` · `Card` · `CardBody` (`@/components`)
- Produces: `export default function VerifyPage()` — สำเร็จ = `navigate('/contract', { replace: true })` หรือ (มี ref ค้าง) `navigate('/contract/pay', { replace: true, state: { trackingId } })` · **มี session อยู่แล้ว (`GET session` 200) = นำทางแบบเดียวกันทันที ไม่ให้ขอรหัสใหม่** (review M2 — ขอ OTP ขณะถือ cookie ที่ใช้ได้ = API ยกเลิก session นั้นและกินโควตา SMS)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/pages/contract/VerifyPage.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { TRACKING_ID, sessionView } from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost } from '@/test/portal-test-utils';
import { stashReturnRef } from '@/lib/portal-storage';
import VerifyPage from './VerifyPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const OTP_SENT = { maskedPhone: '081-***-5678', expiresInSeconds: 300 };
const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

function renderVerify(state: unknown = null) {
  return renderPortal(<VerifyPage />, { entry: { pathname: '/contract/verify', state } });
}

async function sendPhone(user: ReturnType<typeof userEvent.setup>, phone = '081-234-5678') {
  await user.type(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน'), phone);
  await user.click(screen.getByRole('button', { name: 'ส่งรหัส OTP' }));
}

beforeEach(() => {
  // ค่าเริ่มต้น = ยังไม่มี session (หน้ายืนยันถาม `GET session` เพื่อข้ามคนที่จำเครื่องไว้ — review M2)
  get.mockReset();
  get.mockRejectedValue(httpError(401, { message: 'ยืนยันตัวตนอีกครั้ง' }));
});

afterEach(() => {
  post.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe('หน้า /contract/verify', () => {
  it('ขั้นกรอกเบอร์ — ข้อความตาม mockup กระดาน 1', () => {
    renderVerify();
    expect(screen.getByRole('heading', { level: 1, name: 'ดูสัญญาและค่างวดด้วยเบอร์โทร' })).toBeInTheDocument();
    for (const text of [
      'สัญญาของฉัน',
      'ระบบจะส่งรหัส 6 หลักทาง SMS ไปที่เบอร์ที่ให้ไว้ตอนซื้อ ไม่ต้องล็อกอิน LINE',
      'ขั้นที่ 1 จาก 2',
      'ใช้เบอร์เดียวกับที่ให้ไว้ตอนทำสัญญาหรือตอนซื้อเครื่อง',
      'รหัสใช้ได้ 5 นาที · ขอรหัสทางหน้าร้านได้วันละ 3 ครั้ง',
      'ยืนยันแล้วทำอะไรได้บ้าง',
      'ชำระค่างวดหรือปิดยอดด้วย QR',
      'ผ่อนกับเราและใช้ LINE น้องเบสอยู่แล้ว ดูสัญญาในแชทได้เหมือนเดิม',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it('เบอร์ไม่ครบ = แจ้งในช่อง ไม่ยิง API', async () => {
    const user = userEvent.setup();
    renderVerify();
    await sendPhone(user, '0812');
    expect(screen.getByText('กรุณากรอกเบอร์โทร 10 หลัก เช่น 081-234-5678')).toBeInTheDocument();
    expect(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน')).toHaveAttribute('aria-invalid', 'true');
    expect(post).not.toHaveBeenCalled();
  });

  it('ส่งรหัสแล้ว = ขั้นที่ 2 · ส่งเบอร์ 10 หลัก · "จำเครื่องนี้ 30 วัน" ติ๊กไว้ก่อน (กระดาน 2)', async () => {
    const user = userEvent.setup();
    routePost(post, { 'otp/request': OTP_SENT });
    renderVerify();
    await sendPhone(user);
    expect(post).toHaveBeenCalledWith('/api/shop/account/otp/request', { phone: '0812345678' });
    expect(await screen.findByRole('heading', { level: 1, name: 'กรอกรหัส 6 หลัก' })).toBeInTheDocument();
    expect(screen.getByText('ขั้นที่ 2 จาก 2')).toBeInTheDocument();
    expect(screen.getByText('ส่งรหัสไปที่ 081-XXX-5678 แล้ว')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'จำเครื่องนี้ 30 วัน' })).toBeChecked();
    expect(
      screen.getByText(
        'ถ้าไม่ติ๊ก ระบบจะออกจากระบบให้ภายใน 12 ชั่วโมง · ใช้เครื่องคนอื่น กด "ออกจากระบบ" ทุกครั้ง',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/^ขอรหัสใหม่ได้ในอีก [01]:\d\d$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute('href', 'tel:0631346356');
    expect(screen.getByText(/ไม่ได้รับ SMS ภายใน 2 นาที\? โทรหาสาขา/)).toBeInTheDocument();
  });

  it('รหัสผิด = "รหัสไม่ถูกต้อง · เหลือลองได้อีก 2 ครั้ง"', async () => {
    const user = userEvent.setup();
    routePost(post, {
      'otp/request': OTP_SENT,
      'otp/verify': httpError(400, { message: 'OTP ไม่ถูกต้อง (เหลือ 2 ครั้ง)' }),
    });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '111111');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    expect(await screen.findByText('รหัสไม่ถูกต้อง · เหลือลองได้อีก 2 ครั้ง')).toBeInTheDocument();
    expect(screen.getByLabelText('รหัส OTP')).toHaveValue('');
  });

  it('ยืนยันสำเร็จ (เอาติ๊กจำเครื่องออก) = ส่ง remember false แล้วไปหน้าสัญญา', async () => {
    const user = userEvent.setup();
    routePost(post, { 'otp/request': OTP_SENT, 'otp/verify': sessionView });
    renderVerify();
    await sendPhone(user);
    await user.click(await screen.findByRole('checkbox', { name: 'จำเครื่องนี้ 30 วัน' }));
    await user.type(screen.getByLabelText('รหัส OTP'), '123456');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    await waitFor(() => expect(location()).toBe('/contract|null'));
    expect(post).toHaveBeenLastCalledWith('/api/shop/account/otp/verify', {
      otp: '123456',
      remember: false,
    });
  });

  it('มีการชำระค้างจากก่อน session หลุด = หลังยืนยันไปหน้าผลชำระ', async () => {
    stashReturnRef(TRACKING_ID);
    const user = userEvent.setup();
    routePost(post, { 'otp/request': OTP_SENT, 'otp/verify': sessionView });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '123456');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    await waitFor(() =>
      expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`),
    );
  });

  it('มี session อยู่แล้ว (จำเครื่อง 30 วัน) = ไปหน้าสัญญาทันที ไม่ขอรหัสใหม่ (review M2)', async () => {
    routeGet(get, { session: sessionView });
    renderVerify();
    await waitFor(() => expect(location()).toBe('/contract|null'));
    expect(get).toHaveBeenCalledWith('/api/shop/account/session');
    expect(post).not.toHaveBeenCalled();
  });

  it('มี session อยู่แล้ว + มีการชำระค้าง = ไปหน้าผลชำระ', async () => {
    stashReturnRef(TRACKING_ID);
    routeGet(get, { session: sessionView });
    renderVerify();
    await waitFor(() =>
      expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`),
    );
  });

  it('งบ SMS หมด = กล่อง "ส่งรหัสไม่ได้ชั่วคราว" (กระดาน 3 ข)', async () => {
    const user = userEvent.setup();
    routePost(post, {
      'otp/request': httpError(429, {
        code: 'SHOP_OTP_BUDGET_EXHAUSTED',
        message: 'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา',
      }),
    });
    renderVerify();
    await sendPhone(user);
    expect(await screen.findByRole('heading', { name: 'ส่งรหัสไม่ได้ชั่วคราว' })).toHaveFocus();
    expect(screen.getByText('ส่งได้อีกครั้งหลังเที่ยงคืน')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute('href', 'tel:0631346356');
    expect(screen.queryByRole('button', { name: 'ส่งรหัส OTP' })).not.toBeInTheDocument();
  });

  it('ผิดครบ 3 ครั้ง = กล่อง "รหัสนี้ใช้ไม่ได้แล้ว" + นับถอยหลัง (กระดาน 3 ก)', async () => {
    const user = userEvent.setup();
    routePost(post, {
      'otp/request': OTP_SENT,
      'otp/verify': httpError(400, {
        message: 'ใส่ OTP ผิดครบ 3 ครั้งแล้ว — ขอรหัสใหม่ได้ในอีก 4 นาที',
      }),
    });
    renderVerify();
    await sendPhone(user);
    await user.type(await screen.findByLabelText('รหัส OTP'), '999999');
    await user.click(screen.getByRole('button', { name: 'ยืนยันรหัส' }));
    expect(await screen.findByRole('heading', { name: 'รหัสนี้ใช้ไม่ได้แล้ว' })).toBeInTheDocument();
    expect(
      screen.getByText('ใส่รหัสผิดครบ 3 ครั้ง ระบบพักรหัสนี้ไว้เพื่อความปลอดภัย'),
    ).toBeInTheDocument();
    expect(screen.getByText(/^ขอรหัสใหม่ได้ในอีก [34]:\d\d$/)).toBeInTheDocument();
  });

  it('มาจาก session หมด = กล่อง "ยืนยันตัวตนอีกครั้ง" → ปุ่มพาไปกรอกเบอร์ (กระดาน 3 ค)', async () => {
    const user = userEvent.setup();
    renderVerify({ reason: 'expired' });
    expect(screen.getByRole('heading', { name: 'ยืนยันตัวตนอีกครั้ง' })).toBeInTheDocument();
    expect(
      screen.getByText('เพื่อความปลอดภัยของข้อมูลสัญญา กรุณากรอกเบอร์และรหัสใหม่'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ยืนยันด้วยเบอร์โทร' }));
    expect(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน')).toHaveFocus();
  });

  it('ครบ 60 วินาที = ปุ่ม "ขอรหัสใหม่" ส่งเบอร์เดิม · "เปลี่ยนเบอร์" กลับขั้นที่ 1 พร้อมเบอร์เดิม', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    routePost(post, { 'otp/request': OTP_SENT });
    renderVerify();
    await sendPhone(user);
    await screen.findByLabelText('รหัส OTP');
    expect(screen.queryByRole('button', { name: 'ขอรหัสใหม่' })).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(61_000));
    await user.click(await screen.findByRole('button', { name: 'ขอรหัสใหม่' }));
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenLastCalledWith('/api/shop/account/otp/request', { phone: '0812345678' });
    await user.click(screen.getByRole('button', { name: 'เปลี่ยนเบอร์' }));
    expect(screen.getByLabelText('เบอร์โทรที่ให้ไว้กับร้าน')).toHaveValue('081-234-5678');
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/VerifyPage.test.tsx
```

Expected: FAIL — `Failed to resolve import "./VerifyPage"`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/pages/contract/VerifyPage.tsx`:

```tsx
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button, Card, CardBody, Input } from '@/components';
import { PortalPage } from '@/components/contract/PortalPage';
import { PORTAL_ACTION_LINK, PhoneLink } from '@/components/contract/PortalLinks';
import type { VerifyRouteState } from '@/components/contract/PortalGate';
import { useCountdown } from '@/hooks/useCountdown';
import { useRequestOtp, useShopAccountSession, useVerifyOtp } from '@/hooks/useShopAccount';
import { CheckCircle2, ChevronLeft } from '@/lib/icons';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';
import { classifyOtpError } from '@/lib/portal-errors';
import {
  formatCountdown,
  isValidPhoneInput,
  maskThaiPhone,
  normalizePhoneInput,
} from '@/lib/portal-format';
import { takeReturnRef } from '@/lib/portal-storage';

const c = portalCopy.verify;
/** ช่วงพักของ API (60 วินาทีต่อแถว PENDING) — ซ่อนปุ่มขอรหัสใหม่ระหว่างนี้ */
const RESEND_COOLDOWN_MS = 60_000;

type Panel = 'form' | 'expired' | 'budget' | 'locked';
type Step = 'phone' | 'code';
type Where = 'phone' | 'code';

/** หัวข้อของกล่องสถานะ — รับโฟกัสเมื่อกล่องแทนฟอร์ม (โปรแกรมอ่านหน้าจออ่านทันที) */
function PanelHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <h2 ref={ref} tabIndex={-1} className="font-head text-lg font-bold text-primary outline-none">
      {children}
    </h2>
  );
}

function StepLabel({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold text-muted-foreground">{children}</p>;
}

export default function VerifyPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state ?? null) as VerifyRouteState | null;
  const phoneId = useId();
  const codeId = useId();
  const rememberId = useId();
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const [panel, setPanel] = useState<Panel>(routeState?.reason === 'expired' ? 'expired' : 'form');
  const [step, setStep] = useState<Step>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [focusPhone, setFocusPhone] = useState(false);

  const requestOtp = useRequestOtp();
  const verifyOtp = useVerifyOtp();
  const resendLeft = useCountdown(resendAt);
  const lockLeft = useCountdown(lockedUntil);

  // review M2 — มี session อยู่แล้ว (จำเครื่อง 30 วัน · ที่คั่นหน้า · พิมพ์ URL เอง) = ไปต่อทันที ไม่ให้ขอรหัสใหม่
  // (ขอ OTP ขณะถือ cookie ที่ยังใช้ได้ = API ยกเลิก session นั้น + กินโควตา SMS) · ระหว่างถามแสดงฟอร์มตามปกติ (ไม่มีหน้าโหลดคั่น)
  // `!isFetching` = ไม่เชื่อค่าเก่าในแคช · `verifyOtp.isIdle` = หลังยืนยันสำเร็จ hook เติม session เอง ให้ onSuccess ของการยืนยันนำทาง
  // ref กันนำทางซ้ำ (StrictMode เรียก effect สองรอบ — รอบสอง takeReturnRef ได้ null แล้วจะทับไปหน้าสัญญา)
  const session = useShopAccountSession();
  const alreadyVerified = session.isSuccess && !session.isFetching && verifyOtp.isIdle;
  const redirected = useRef(false);
  useEffect(() => {
    if (!alreadyVerified || redirected.current) return;
    redirected.current = true;
    goToPortal();
  }, [alreadyVerified]);

  useEffect(() => {
    if (step === 'code' && panel === 'form') codeInputRef.current?.focus();
  }, [step, panel]);

  useEffect(() => {
    if (focusPhone && panel === 'form' && step === 'phone') {
      phoneInputRef.current?.focus();
      setFocusPhone(false);
    }
  }, [focusPhone, panel, step]);

  function handleOtpError(err: unknown, where: Where) {
    const e = classifyOtpError(err);
    switch (e.kind) {
      case 'budget':
        setPanel('budget');
        return;
      case 'locked':
        setLockedUntil(Date.now() + e.waitSeconds * 1_000);
        setPanel('locked');
        return;
      case 'wrong':
        setCode('');
        setCodeError(c.wrongCode(e.remaining));
        codeInputRef.current?.focus();
        return;
      case 'restart':
        setCode('');
        setResendAt(null);
        setCodeError(e.message);
        return;
      case 'cooldown':
        if (where === 'code') {
          setResendAt(Date.now() + e.waitSeconds * 1_000);
          setCodeError(e.message);
        } else {
          setPhoneError(e.message);
        }
        return;
      default:
        if (where === 'phone') setPhoneError(e.message);
        else setCodeError(e.message);
    }
  }

  function sendCode(phone: string, where: Where) {
    requestOtp.mutate(phone, {
      onSuccess: () => {
        setSentTo(phone);
        setStep('code');
        setPanel('form');
        setCode('');
        setCodeError(null);
        setPhoneError(null);
        setResendAt(Date.now() + RESEND_COOLDOWN_MS);
      },
      onError: (err) => handleOtpError(err, where),
    });
  }

  function onSubmitPhone(event: FormEvent) {
    event.preventDefault();
    const phone = normalizePhoneInput(phoneInput);
    if (!isValidPhoneInput(phone)) {
      setPhoneError(c.phoneInvalid);
      phoneInputRef.current?.focus();
      return;
    }
    setPhoneError(null);
    sendCode(phone, 'phone');
  }

  function onSubmitCode(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setCodeError(c.codeInvalid);
      codeInputRef.current?.focus();
      return;
    }
    setCodeError(null);
    verifyOtp.mutate(
      { otp: code, remember },
      {
        onSuccess: () => goToPortal(),
        onError: (err) => handleOtpError(err, 'code'),
      },
    );
  }

  /** ยืนยันแล้ว / มี session อยู่แล้ว — มีเลขติดตามการชำระค้าง = หน้าผลชำระ · ไม่งั้นหน้าสัญญา */
  function goToPortal() {
    const ref = takeReturnRef();
    if (ref) navigate('/contract/pay', { replace: true, state: { trackingId: ref } });
    else navigate('/contract', { replace: true });
  }

  function backToPhone() {
    setPanel('form');
    setStep('phone');
    setLockedUntil(null);
    setFocusPhone(true);
  }

  const showHero = panel !== 'form' || step === 'phone';
  const phoneHintId = `${phoneId}-hint`;
  const phoneErrorId = `${phoneId}-error`;
  const codeErrorId = `${codeId}-error`;
  const rememberHintId = `${rememberId}-hint`;

  return (
    <PortalPage
      title={portalCopy.titles.verify}
      eyebrow={showHero ? c.eyebrow : undefined}
      heading={showHero ? c.title : undefined}
      lead={showHero ? c.lead : undefined}
    >
      {panel === 'expired' && (
        <Card variant="plain">
          <CardBody className="space-y-3">
            <PanelHeading>{c.expiredTitle}</PanelHeading>
            <p className="text-sm text-muted-foreground">{c.expiredBody}</p>
            <Button type="button" size="lg" fullWidth onClick={backToPhone}>
              {c.expiredCta}
            </Button>
          </CardBody>
        </Card>
      )}

      {panel === 'budget' && (
        <Card variant="plain">
          <CardBody className="space-y-3">
            <PanelHeading>{c.budgetTitle}</PanelHeading>
            <p className="text-sm text-foreground">
              {c.budgetBody} <PhoneLink phone={PORTAL_PHONES.finance} />
            </p>
            <p className="text-sm text-muted-foreground">{c.budgetNote}</p>
          </CardBody>
        </Card>
      )}

      {panel === 'locked' && (
        <Card variant="plain">
          <CardBody className="space-y-3">
            <PanelHeading>{c.lockedTitle}</PanelHeading>
            <p className="text-sm text-muted-foreground">{c.lockedBody}</p>
            {lockLeft > 0 ? (
              <p className="text-sm font-semibold text-foreground" aria-live="polite">
                {c.resendIn(formatCountdown(lockLeft))}
              </p>
            ) : (
              <Button type="button" size="lg" fullWidth onClick={backToPhone}>
                {c.resendCta}
              </Button>
            )}
          </CardBody>
        </Card>
      )}

      {panel === 'form' && step === 'phone' && (
        <>
          <Card variant="plain">
            <CardBody>
              <form noValidate onSubmit={onSubmitPhone} className="space-y-4">
                <div className="space-y-1">
                  <StepLabel>{c.stepPhone}</StepLabel>
                  <h2 className="font-head text-lg font-bold text-primary">{c.phoneHeading}</h2>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={phoneId} className="text-sm font-medium text-foreground">
                    {c.phoneLabel}
                  </label>
                  <Input
                    ref={phoneInputRef}
                    id={phoneId}
                    variant="lg"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    aria-invalid={phoneError ? true : undefined}
                    aria-describedby={phoneError ? `${phoneHintId} ${phoneErrorId}` : phoneHintId}
                  />
                  <p id={phoneHintId} className="text-xs text-muted-foreground">
                    {c.phoneHint}
                  </p>
                  {phoneError && (
                    <p id={phoneErrorId} role="alert" className="text-sm text-destructive">
                      {phoneError}
                    </p>
                  )}
                </div>
                <Button type="submit" size="lg" fullWidth loading={requestOtp.isPending}>
                  {c.sendCta}
                </Button>
                <p className="text-xs text-muted-foreground">{c.sendNote}</p>
              </form>
            </CardBody>
          </Card>

          <section aria-labelledby={`${phoneId}-benefits`} className="space-y-3">
            <h2 id={`${phoneId}-benefits`} className="font-head text-base font-semibold text-primary">
              {c.benefitsTitle}
            </h2>
            <ul className="space-y-2">
              {c.benefits.map((benefit) => (
                <li key={benefit} className="flex items-start gap-2 text-sm text-foreground">
                  <CheckCircle2 className="mt-0.5 size-4 text-brand-green-dark" aria-hidden="true" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">{c.lineNote}</p>
          </section>
        </>
      )}

      {panel === 'form' && step === 'code' && (
        <Card variant="plain">
          <CardBody>
            <form noValidate onSubmit={onSubmitCode} className="space-y-4">
              <button type="button" onClick={backToPhone} className={PORTAL_ACTION_LINK}>
                <ChevronLeft className="size-4" aria-hidden="true" />
                {c.changePhone}
              </button>
              <div className="space-y-1">
                <StepLabel>{c.stepCode}</StepLabel>
                <p className="text-sm font-semibold text-brand-green-dark">{c.codeHeading}</p>
                <h1 className="font-head text-2xl font-bold text-primary">{c.codeTitle}</h1>
                <p className="text-sm text-muted-foreground">{c.sentTo(maskThaiPhone(sentTo))}</p>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={codeId} className="text-sm font-medium text-foreground">
                  {c.codeLabel}
                </label>
                <Input
                  ref={codeInputRef}
                  id={codeId}
                  variant="lg"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="font-head text-xl tracking-widest"
                  aria-invalid={codeError ? true : undefined}
                  aria-describedby={codeError ? codeErrorId : undefined}
                />
                {codeError && (
                  <p id={codeErrorId} role="alert" className="text-sm text-destructive">
                    {codeError}
                  </p>
                )}
              </div>
              <div className="flex min-h-11 items-start gap-3">
                <input
                  id={rememberId}
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  aria-describedby={rememberHintId}
                  className="mt-0.5 size-5 shrink-0 accent-primary"
                />
                <div className="space-y-1">
                  <label htmlFor={rememberId} className="text-sm font-semibold text-foreground">
                    {c.remember}
                  </label>
                  <p id={rememberHintId} className="text-xs text-muted-foreground">
                    {c.rememberHint}
                  </p>
                </div>
              </div>
              <Button type="submit" size="lg" fullWidth loading={verifyOtp.isPending}>
                {c.verifyCta}
              </Button>
              {resendLeft > 0 ? (
                <p className="text-center text-sm text-muted-foreground" aria-live="off">
                  {c.resendIn(formatCountdown(resendLeft))}
                </p>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  fullWidth
                  loading={requestOtp.isPending}
                  onClick={() => sendCode(sentTo, 'code')}
                >
                  {c.resendCta}
                </Button>
              )}
              <p className="text-center text-sm text-muted-foreground">
                {c.noSmsLead} <PhoneLink phone={PORTAL_PHONES.finance} />
              </p>
            </form>
          </CardBody>
        </Card>
      )}
    </PortalPage>
  );
}
```

(`Input` ของหน้าร้านส่ง `ref` ต่อได้ — React 19 รับ `ref` เป็น prop ของ function component · `tracking-widest` ไม่ใช่ `tracking-tight` ที่ถูกห้าม)

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/VerifyPage.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน 12 เคส · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 9: ชิ้นส่วนแสดงสัญญา/เครื่อง — แถบสถานะ · แถบเวลาประกัน · การ์ดเครื่อง · เงื่อนไขประกัน

**Files:**
- Create: `apps/web-shop/src/components/contract/JourneySteps.tsx` + `JourneySteps.test.tsx`
- Create: `apps/web-shop/src/components/contract/WarrantyTimelineBar.tsx`
- Create: `apps/web-shop/src/components/contract/WarrantyTermsDialog.tsx`
- Create: `apps/web-shop/src/components/contract/DeviceWarrantyCard.tsx` + `DeviceWarrantyCard.test.tsx`

**Interfaces:**
- Consumes: `journeySteps` · `journeyProgressIndex` · `warrantyTimeline` · `LiffContractJourney` · `LiffDeviceWarranty` (`@installment/shared`, Task 1) · Task 4 (`portalCopy` · `formatThaiDate`) · Task 5 (`warrantyTimelineAria`) · Task 6 (`portalUrl`) · `Badge` · `Button` · `Card` · `CardBody` · `Dialog*` (`@/components`)
- Produces:
  - `JourneySteps({ journey }: { journey: LiffContractJourney })`
  - `WarrantyTimelineBar({ device, now? }: { device: LiffDeviceWarranty; now?: Date })` — ไม่ใช่ประกันร้าน = ไม่ render
  - `WarrantyTermsDialog({ open, onOpenChange, terms }: { open: boolean; onOpenChange: (open: boolean) => void; terms: string[] })`
  - `type DeviceSource = { kind: 'contract'; contractNumber: string } | { kind: 'purchase'; saleId: string; saleType: 'CASH' | 'EXTERNAL_FINANCE'; purchasedAt: string }`
  - `DeviceWarrantyCard({ device, source, variant, terms?, now? }: { device: LiffDeviceWarranty; source: DeviceSource; variant: 'full' | 'compact'; terms?: string[]; now?: Date })` — `full` = กระดาน 5 (แถบเวลา + ปุ่มใบเสร็จ/เงื่อนไข) · `compact` = กระดาน 11

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/components/contract/JourneySteps.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { contract } from '@/test/portal-fixtures';
import { JourneySteps } from './JourneySteps';

describe('JourneySteps (กระดาน 4)', () => {
  it('ขั้นที่เสร็จแล้วอ่านว่า "(เสร็จแล้ว)" · ขั้นปัจจุบันมี aria-current · ขั้นถัดไปบอกงวดที่เหลือ', () => {
    render(<JourneySteps journey={contract().journey} />);
    const list = screen.getByRole('list', { name: 'สถานะของสัญญา' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(screen.getByText('เช็คเครดิต (เสร็จแล้ว)')).toBeInTheDocument();
    expect(screen.getByText('เครดิตผ่าน (เสร็จแล้ว)')).toBeInTheDocument();
    expect(items[2]).toHaveAttribute('aria-current', 'step');
    expect(items[2]).toHaveTextContent('กำลังผ่อน');
    expect(items[3]).toHaveTextContent('ผ่อนหมด');
    expect(items[3]).toHaveTextContent('อีก 8 งวด');
  });

  it('สัญญาเก่าไม่มีใบเครดิต = เริ่มที่ "กำลังผ่อน"', () => {
    render(<JourneySteps journey={{ ...contract().journey, credit: null }} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
```

`apps/web-shop/src/components/contract/DeviceWarrantyCard.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  CONTRACT_NUMBER,
  NOW,
  SALE_ID,
  contractsResponse,
  deviceWarranty,
  shopWarrantyDevice,
} from '@/test/portal-fixtures';
import { DeviceWarrantyCard } from './DeviceWarrantyCard';

const purchaseSource = {
  kind: 'purchase' as const,
  saleId: SALE_ID,
  saleType: 'CASH' as const,
  purchasedAt: '2026-11-26T05:00:00Z',
};

describe('DeviceWarrantyCard', () => {
  it('แบบเต็ม (กระดาน 5): ประกันร้าน + แถบเวลา + ข้อความเปลี่ยนเครื่อง + ใบเสร็จ + เงื่อนไข', async () => {
    const user = userEvent.setup();
    render(
      <DeviceWarrantyCard
        device={shopWarrantyDevice()}
        source={purchaseSource}
        variant="full"
        terms={contractsResponse().warrantyTerms}
        now={NOW}
      />,
    );
    for (const text of [
      'iPhone 13 128GB',
      'ซื้อเงินสด 26 พ.ย. 2569',
      'อยู่ในประกันร้าน',
      'ประกันร้าน 90 วัน',
      'ถึง 23 ก.พ. 2570',
      '7 วันแรก เปลี่ยนเครื่องได้',
      'หลังจากนั้น ซ่อม',
      'วันนี้',
      'ถ้าพบตำหนิ เปลี่ยนเครื่องได้ถึง 2 ธ.ค. 2569 · นำเครื่องและกล่องมาที่สาขาที่ซื้อ',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(
      screen.getByRole('img', {
        name: 'ประกันร้าน: 7 วันแรกเปลี่ยนเครื่องได้ถึง 2 ธ.ค. 2569 หลังจากนั้นซ่อม',
      }),
    ).toBeInTheDocument();
    const receipt = screen.getByRole('link', { name: 'ใบเสร็จ' });
    expect(receipt).toHaveAttribute('href', `/api/shop/account/sales/${SALE_ID}/receipt`);
    expect(receipt).toHaveAttribute('target', '_blank');
    await user.click(screen.getByRole('button', { name: 'เงื่อนไขประกัน' }));
    expect(await screen.findByRole('dialog', { name: 'เงื่อนไขประกัน' })).toBeInTheDocument();
    expect(screen.getByText('รับประกันเครื่อง 90 วันนับจากวันซื้อ')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ปิด' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('แบบย่อ (กระดาน 11): สัญญาผ่อน · ประกันศูนย์ · ไม่มีปุ่มใบเสร็จ', () => {
    render(
      <DeviceWarrantyCard
        device={deviceWarranty()}
        source={{ kind: 'contract', contractNumber: CONTRACT_NUMBER }}
        variant="compact"
        now={NOW}
      />,
    );
    expect(screen.getByText('ผ่อนกับเรา (BCP2610-00123)')).toBeInTheDocument();
    expect(screen.getByText('อยู่ในประกันศูนย์')).toBeInTheDocument();
    expect(screen.getByText('ประกันศูนย์ ถึง 9 ส.ค. 2570')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('แบบย่อ ประกันร้าน = บรรทัดเดียว + กติกา 7 วัน (ไม่มีแถบ)', () => {
    render(
      <DeviceWarrantyCard device={shopWarrantyDevice()} source={purchaseSource} variant="compact" now={NOW} />,
    );
    expect(screen.getByText('ประกันร้าน 90 วัน ถึง 23 ก.พ. 2570')).toBeInTheDocument();
    expect(screen.getByText('7 วันแรกเปลี่ยนเครื่องได้ หลังจากนั้นซ่อม')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('หมดประกัน = ป้ายข้อความ ไม่มีแถบ · พ้นช่วงเปลี่ยนเครื่อง = ไม่มีข้อความเปลี่ยนเครื่อง', () => {
    const { unmount } = render(
      <DeviceWarrantyCard
        device={deviceWarranty({ title: 'Samsung Galaxy A55', status: 'EXPIRED' })}
        source={{ ...purchaseSource, purchasedAt: '2026-01-03T05:00:00Z' }}
        variant="full"
        now={NOW}
      />,
    );
    expect(screen.getByText('หมดประกันแล้ว')).toBeInTheDocument();
    expect(screen.getByText('ซื้อเงินสด 3 ม.ค. 2569')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    unmount();
    render(
      <DeviceWarrantyCard
        device={shopWarrantyDevice({ exchangeDaysLeft: null })}
        source={purchaseSource}
        variant="full"
        now={NOW}
      />,
    );
    expect(screen.queryByText(/ถ้าพบตำหนิ/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/components/contract/JourneySteps.test.tsx src/components/contract/DeviceWarrantyCard.test.tsx
```

Expected: FAIL — resolve import ไม่ได้

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/components/contract/JourneySteps.tsx`:

```tsx
import {
  journeyProgressIndex,
  journeySteps,
  type LiffContractJourney,
} from '@installment/shared';
import { Check } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { portalCopy } from '@/lib/portal-copy';
import { formatThaiDate } from '@/lib/portal-format';

/** แถบสถานะของสัญญา (สูตรเดียวกับหน้า LINE — packages/shared) · สถานะอ่านได้จากข้อความ ไม่ใช่สีอย่างเดียว */
export function JourneySteps({ journey }: { journey: LiffContractJourney }) {
  const steps = journeySteps(journey, formatThaiDate);
  const progress = journeyProgressIndex(steps);
  return (
    <ol
      aria-label={portalCopy.home.journeyLabel}
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
    >
      {steps.map((step, index) => (
        <li
          key={step.key}
          aria-current={step.state === 'current' ? 'step' : undefined}
          className="flex flex-col items-center gap-1 text-center"
        >
          <span
            aria-hidden="true"
            className={cn('h-1 w-full rounded-full', index <= progress ? 'bg-brand-green' : 'bg-border')}
          />
          <span
            aria-hidden="true"
            className={cn(
              'flex size-7 items-center justify-center rounded-full font-head text-xs font-bold',
              step.state === 'done' && 'bg-brand-green-dark text-white',
              step.state === 'current' && 'bg-primary text-primary-foreground',
              step.state === 'upcoming' && 'bg-muted text-muted-foreground',
            )}
          >
            {step.state === 'done' ? <Check className="size-4" /> : index + 1}
          </span>
          {step.state === 'done' ? (
            <>
              <span className="sr-only">{portalCopy.home.stepDone(step.label)}</span>
              <span aria-hidden="true" className="text-xs font-semibold text-foreground">
                {step.label}
              </span>
            </>
          ) : (
            <span
              className={cn(
                'text-xs font-semibold',
                step.state === 'current' ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              {step.label}
            </span>
          )}
          {step.caption && <span className="text-xs text-muted-foreground">{step.caption}</span>}
        </li>
      ))}
    </ol>
  );
}
```

`apps/web-shop/src/components/contract/WarrantyTimelineBar.tsx`:

```tsx
import { warrantyTimeline, type LiffDeviceWarranty } from '@installment/shared';
import { portalCopy } from '@/lib/portal-copy';
import { warrantyTimelineAria } from '@/lib/portal-contract';
import { formatThaiDate } from '@/lib/portal-format';

/** แถบเวลาประกันร้าน (สูตร `warrantyTimeline` ของหน้า LINE) — ภาพ + ข้อความแทนภาพ · ไม่ใช่ประกันร้าน = ไม่แสดง */
export function WarrantyTimelineBar({ device, now }: { device: LiffDeviceWarranty; now?: Date }) {
  const timeline = warrantyTimeline(device, now);
  if (!timeline || !device.shopWarrantyEndDate) return null;
  const c = portalCopy.devices;
  const label =
    warrantyTimelineAria(device) ??
    c.shopWarrantyCompact(device.shopWarrantyDays ?? 0, formatThaiDate(device.shopWarrantyEndDate));
  const hasExchange = timeline.exchangePct > 0;
  return (
    <div className="space-y-1">
      <div role="img" aria-label={label} className="relative h-2 rounded-full bg-muted">
        {hasExchange && (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-brand-green"
            style={{ width: `${timeline.exchangePct}%` }}
          />
        )}
        <div
          className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-primary"
          style={{ left: `${timeline.todayPct}%` }}
        />
      </div>
      <div aria-hidden="true" className="relative h-4 text-xs text-muted-foreground">
        <span
          className="absolute -translate-x-1/2 font-semibold text-primary"
          style={{ left: `${Math.min(92, Math.max(8, timeline.todayPct))}%` }}
        >
          {c.timelineToday}
        </span>
      </div>
      {hasExchange && (
        <div aria-hidden="true" className="flex justify-between gap-2 text-xs text-muted-foreground">
          <span>{c.timelineExchange}</span>
          <span>{c.timelineRepair}</span>
        </div>
      )}
    </div>
  );
}
```

`apps/web-shop/src/components/contract/WarrantyTermsDialog.tsx`:

```tsx
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components';
import { portalCopy } from '@/lib/portal-copy';

/** ข้อความเงื่อนไขประกันร้าน (ค่าเดียวกับใบเสร็จขายสด — `warrantyTerms` จาก API) · ปุ่มปิด 44px (ไม่ใช้ X เล็ก) */
export function WarrantyTermsDialog({
  open,
  onOpenChange,
  terms,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  terms: string[];
}) {
  const c = portalCopy.devices;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{c.terms}</DialogTitle>
        </DialogHeader>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-snug text-foreground">
          {terms.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" size="lg" variant="outline" onClick={() => onOpenChange(false)}>
            {c.termsClose}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

`apps/web-shop/src/components/contract/DeviceWarrantyCard.tsx`:

```tsx
import { useState } from 'react';
import type { LiffDeviceWarranty } from '@installment/shared';
import { Badge, Button, Card, CardBody } from '@/components';
import { FileText, ShieldCheck, ShieldOff } from '@/lib/icons';
import { portalUrl } from '@/lib/portal-api';
import { portalCopy } from '@/lib/portal-copy';
import { formatThaiDate } from '@/lib/portal-format';
import { WarrantyTermsDialog } from './WarrantyTermsDialog';
import { WarrantyTimelineBar } from './WarrantyTimelineBar';

export type DeviceSource =
  | { kind: 'contract'; contractNumber: string }
  | {
      kind: 'purchase';
      saleId: string;
      saleType: 'CASH' | 'EXTERNAL_FINANCE';
      purchasedAt: string;
    };

const STATUS_BADGE = {
  IN_SHOP_WARRANTY: 'success',
  IN_MANUFACTURER: 'primary',
  EXPIRED: 'default',
} as const;

function sourceLine(source: DeviceSource): string {
  const c = portalCopy.devices;
  if (source.kind === 'contract') return c.installedWithUs(source.contractNumber);
  const date = formatThaiDate(source.purchasedAt);
  return source.saleType === 'CASH' ? c.boughtCash(date) : c.boughtFinance(date);
}

/** การ์ดเครื่อง — `full` = หน้า "เครื่องของฉัน" (กระดาน 5) · `compact` = หน้า "ประกันของฉัน" (กระดาน 11) */
export function DeviceWarrantyCard({
  device,
  source,
  variant,
  terms = [],
  now,
}: {
  device: LiffDeviceWarranty;
  source: DeviceSource;
  variant: 'full' | 'compact';
  terms?: string[];
  now?: Date;
}) {
  const [termsOpen, setTermsOpen] = useState(false);
  const c = portalCopy.devices;
  const inShop = device.status === 'IN_SHOP_WARRANTY' && !!device.shopWarrantyEndDate;
  const inManufacturer =
    device.status === 'IN_MANUFACTURER' && !!device.manufacturerWarrantyEndDate;
  const StatusIcon = device.status === 'EXPIRED' ? ShieldOff : ShieldCheck;
  const exchangeOpen = !!device.exchangeUntil && device.exchangeDaysLeft !== null;

  return (
    <Card variant="plain">
      <CardBody className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="font-head text-base font-bold text-primary">{device.title}</h3>
            <p className="text-sm text-muted-foreground">{sourceLine(source)}</p>
          </div>
          <Badge variant={STATUS_BADGE[device.status]} size="md">
            <StatusIcon className="size-3.5" aria-hidden="true" />
            {c.statusChip[device.status]}
          </Badge>
        </div>

        {variant === 'full' && inShop && device.shopWarrantyEndDate && (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold text-foreground">
                {c.shopWarrantyDays(device.shopWarrantyDays ?? 0)}
              </span>
              <span className="text-muted-foreground">
                {c.until(formatThaiDate(device.shopWarrantyEndDate))}
              </span>
            </div>
            <WarrantyTimelineBar device={device} now={now} />
            {exchangeOpen && device.exchangeUntil && (
              <p className="rounded-xl bg-mint-tint px-3 py-2 text-sm text-foreground">
                {c.exchangeNote(formatThaiDate(device.exchangeUntil))}
              </p>
            )}
          </div>
        )}

        {variant === 'compact' && inShop && device.shopWarrantyEndDate && (
          <div className="space-y-0.5 text-sm">
            <p className="text-foreground">
              {c.shopWarrantyCompact(
                device.shopWarrantyDays ?? 0,
                formatThaiDate(device.shopWarrantyEndDate),
              )}
            </p>
            {device.exchangeUntil && <p className="text-muted-foreground">{c.timelineCompact}</p>}
          </div>
        )}

        {inManufacturer && device.manufacturerWarrantyEndDate && (
          <p className="text-sm text-foreground">
            {c.manufacturerCompact(formatThaiDate(device.manufacturerWarrantyEndDate))}
          </p>
        )}

        {variant === 'full' && (source.kind === 'purchase' || terms.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {source.kind === 'purchase' && (
              <Button asChild variant="outline" size="md">
                <a
                  href={portalUrl(`sales/${source.saleId}/receipt`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText className="size-4" aria-hidden="true" />
                  {c.receipt}
                </a>
              </Button>
            )}
            {terms.length > 0 && (
              <Button type="button" variant="outline" size="md" onClick={() => setTermsOpen(true)}>
                {c.terms}
              </Button>
            )}
          </div>
        )}
      </CardBody>
      {terms.length > 0 && (
        <WarrantyTermsDialog open={termsOpen} onOpenChange={setTermsOpen} terms={terms} />
      )}
    </Card>
  );
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/components/contract/JourneySteps.test.tsx src/components/contract/DeviceWarrantyCard.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน · tsc 0 error (ถ้า `DialogContent` ไม่รับ `aria-describedby` ให้ลบ prop นั้น — Radix เตือนใน console เท่านั้น)

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 10: หน้า `/contract` — สัญญาของฉัน · เครื่องของฉัน · ไม่พบสัญญา (กระดาน 4–6)

**Files:**
- Create: `apps/web-shop/src/pages/contract/ContractHomePage.tsx` + `ContractHomePage.test.tsx`
- Create: `apps/web-shop/src/pages/contract/home/ContractOverview.tsx`
- Create: `apps/web-shop/src/pages/contract/home/MyDevicesView.tsx`
- Create: `apps/web-shop/src/pages/contract/home/ContractEmptyView.tsx`

**Interfaces:**
- Consumes: Task 4–9 ทั้งหมด (copy · format · contract · hooks · PortalPage/Links · JourneySteps · DeviceWarrantyCard) · `journeyFootnote` (`@installment/shared`) · `toast` (`sonner`)
- Produces:
  - `ContractHomePage` (default) — `?ref=<UUID>` = `Navigate('/contract/pay', { replace, state: { trackingId } })` (เอา ref ออกจาก URL) · มีสัญญา = `ContractOverview` · ไม่มีสัญญาแต่มีเครื่องซื้อสด = `MyDevicesView` · ไม่มีทั้งคู่ = `ContractEmptyView`
  - `STATUS_BADGE_VARIANT: Record<StatusTone, 'primary' | 'warning' | 'success' | 'default'>` (export จาก `ContractOverview.tsx`)
  - ปุ่ม "ชำระค่างวดตอนนี้" = `Link to="/contract/pay" state={{ contractId }}` · "ปิดยอดก่อนกำหนด · ลดดอกเบี้ย" = `Link to="/contract/early-payoff" state={{ contractId }}` — แสดงเฉพาะสัญญา ACTIVE/OVERDUE/DEFAULT ที่ยังมีงวดค้าง

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/pages/contract/ContractHomePage.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTRACT_ID,
  NOW,
  SALE_ID,
  TRACKING_ID,
  contract,
  contractsResponse,
  profileView,
  purchase,
} from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost } from '@/test/portal-test-utils';
import ContractHomePage from './ContractHomePage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  get.mockReset();
  post.mockReset();
});

describe('หน้า /contract — มีสัญญา (กระดาน 4)', () => {
  it('ข้อความและตัวเลขตาม mockup', async () => {
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'สวัสดี คุณสมหญิง' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ข้อมูลของฉัน' })).toHaveAttribute('href', '/contract/profile');
    for (const text of [
      'iPhone 15 128GB',
      'สัญญา BCP2610-00123 · ผ่อน 12 งวด',
      'กำลังผ่อน',
      'งวดถัดไป · งวดที่ 5 จาก 12',
      '1,515.83 บาท',
      'ครบกำหนด 15 ธ.ค. 2569 · อีก 15 วัน',
      'ชำระแล้ว 4 จาก 12 งวด',
      'ตารางชำระเงิน',
      'งวดที่ 3 · 15 ต.ค. 2569',
      'งวดที่ 6 · 15 ม.ค. 2570',
      '1,515.83 · งวดถัดไป',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getAllByText('ชำระแล้ว')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /ประกันเครื่อง/ })).toHaveTextContent(
      'อยู่ในประกันศูนย์ · ถึง 9 ส.ค. 2570',
    );
    expect(screen.getByRole('link', { name: 'ประวัติชำระเงิน' })).toHaveAttribute('href', '/contract/history');
    expect(screen.getByRole('link', { name: 'ใบเสร็จของฉัน' })).toHaveAttribute('href', '/contract/receipts');
    const pdf = screen.getByRole('link', { name: 'สัญญา (PDF)' });
    expect(pdf).toHaveAttribute('href', `/api/shop/account/contracts/${CONTRACT_ID}/document`);
    expect(pdf).toHaveAttribute('target', '_blank');
    expect(screen.getByText(/สอบถามเรื่องค่างวด โทร/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute('href', 'tel:0631346356');
  });

  it('ปุ่มชำระค่างวด/ปิดยอดส่ง contractId ทาง router state (ไม่อยู่ใน URL)', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />);
    await user.click(await screen.findByRole('link', { name: 'ชำระค่างวดตอนนี้' }));
    expect(location()).toBe(`/contract/pay|{"contractId":"${CONTRACT_ID}"}`);
  });

  it('ปิดยอดก่อนกำหนด', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />);
    await user.click(await screen.findByRole('link', { name: 'ปิดยอดก่อนกำหนด · ลดดอกเบี้ย' }));
    expect(location()).toBe(`/contract/early-payoff|{"contractId":"${CONTRACT_ID}"}`);
  });

  it('"ดูทั้ง 12 งวด" แสดงครบ แล้ว "ย่อตาราง" กลับ', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />);
    const more = await screen.findByRole('button', { name: 'ดูทั้ง 12 งวด' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);
    expect(screen.getByText('งวดที่ 12 · 15 ก.ค. 2570')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ย่อตาราง' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('สัญญาสถานะอื่น (เช่นบอกเลิกแล้ว) = ไม่มีปุ่มชำระ ไม่มีกล่องงวดถัดไป', async () => {
    routeGet(get, {
      contracts: contractsResponse({ contracts: [contract({ status: 'TERMINATED' })] }),
    });
    renderPortal(<ContractHomePage />);
    expect(await screen.findByText('สิ้นสุดสัญญา')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ชำระค่างวดตอนนี้' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /ปิดยอดก่อนกำหนด/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/งวดถัดไป ·/)).not.toBeInTheDocument();
  });

  it('ผ่อนครบ = ข้อความกรรมสิทธิ์ ไม่มีปุ่มชำระ', async () => {
    const done = contract(
      {
        status: 'COMPLETED',
        journey: {
          ...contract().journey,
          finishKind: 'COMPLETED',
          finishedAt: '2027-07-15T04:00:00Z',
          remainingInstallments: 0,
        },
      },
      12,
    );
    routeGet(get, { contracts: contractsResponse({ contracts: [done] }) });
    renderPortal(<ContractHomePage />);
    expect(
      await screen.findByText('ผ่อนครบ 12 งวดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ'),
    ).toBeInTheDocument();
    expect(screen.getByText('ผ่อนครบแล้ว')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ชำระค่างวดตอนนี้' })).not.toBeInTheDocument();
  });

  it('หลายสัญญา = เลือกสัญญาได้', async () => {
    const user = userEvent.setup();
    const second = contract({ id: 'c-2', contractNumber: 'BCP2611-00001', product: 'iPhone 16 256GB' });
    routeGet(get, { contracts: contractsResponse({ contracts: [contract(), second] }) });
    renderPortal(<ContractHomePage />);
    await user.selectOptions(await screen.findByLabelText('เลือกสัญญา'), '1');
    expect(screen.getByRole('heading', { level: 2, name: 'iPhone 16 256GB' })).toBeInTheDocument();
  });

  it('กลับจาก PaySolutions ด้วย ?ref=<UUID> = ไปหน้าผลชำระ (ref ออกจาก URL) · ref เพี้ยน = ไม่สนใจ', async () => {
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />, { entry: `/contract?ref=${TRACKING_ID}`, route: '/contract' });
    await waitFor(() =>
      expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`),
    );
  });

  it('ref ที่ไม่ใช่ UUID = แสดงหน้าสัญญาตามปกติ', async () => {
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />, { entry: '/contract?ref=PS2611301452', route: '/contract' });
    expect(await screen.findByText('สวัสดี คุณสมหญิง')).toBeInTheDocument();
  });
});

describe('หน้า /contract — ซื้อเงินสด ไม่มีสัญญา (กระดาน 5)', () => {
  it('เครื่องของฉัน + ช่วยเหลือเรื่องเครื่อง (095) + ชวนผ่อน', async () => {
    routeGet(get, {
      contracts: contractsResponse({
        customer: { name: 'วีระ ทดสอบ' },
        contracts: [],
        purchases: [purchase()],
      }),
    });
    renderPortal(<ContractHomePage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'เครื่องของฉัน' })).toBeInTheDocument();
    expect(screen.getByText('สวัสดี คุณวีระ')).toBeInTheDocument();
    expect(screen.getByText('iPhone 13 128GB')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ใบเสร็จ' })).toHaveAttribute(
      'href',
      `/api/shop/account/sales/${SALE_ID}/receipt`,
    );
    expect(screen.getByRole('link', { name: '@bestchoice' })).toHaveAttribute(
      'href',
      'https://line.me/R/ti/p/@bestchoice',
    );
    expect(screen.getByRole('link', { name: '095-567-8887' })).toHaveAttribute('href', 'tel:+66955678887');
    expect(screen.getByRole('link', { name: 'เช็คยอดผ่อนทันที' })).toHaveAttribute('href', '/how-it-works');
  });
});

describe('หน้า /contract — ไม่พบอะไรเลย (กระดาน 6)', () => {
  it('ข้อความ + เบอร์ที่ยืนยัน + ออกจากระบบแล้วลองเบอร์อื่น', async () => {
    const user = userEvent.setup();
    routeGet(get, {
      contracts: contractsResponse({ contracts: [], purchases: [] }),
      profile: profileView,
    });
    routePost(post, { logout: { success: true } });
    renderPortal(<ContractHomePage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ยังไม่พบสัญญาหรือเครื่องที่ซื้อกับเรา' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        'เบอร์ 081-XXX-5678 อาจไม่ใช่เบอร์ที่ให้ไว้ตอนซื้อ หรือร้านยังไม่ได้บันทึกการซื้อของคุณ',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/081-234-5678/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ติดต่อร้าน' })).toHaveAttribute('href', '/contact');
    const notBought = screen.getByText('ยังไม่เคยซื้อกับเรา?').closest('p') as HTMLElement;
    expect(within(notBought).getByRole('link', { name: 'เช็คยอดผ่อนทันที' })).toHaveAttribute(
      'href',
      '/how-it-works',
    );
    await user.click(screen.getByRole('button', { name: 'ออกจากระบบแล้วลองเบอร์อื่น' }));
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(post).toHaveBeenCalledWith('/api/shop/account/logout', {});
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/ContractHomePage.test.tsx
```

Expected: FAIL — `Failed to resolve import "./ContractHomePage"`

- [ ] **Step 3: เขียนโค้ด**

(`portal-route-state.ts` สร้างแล้วใน Task 7)

`apps/web-shop/src/pages/contract/home/ContractOverview.tsx`:

```tsx
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { journeyFootnote, type LiffContract, type LiffContractResponse } from '@installment/shared';
import { Badge, Button, Card, CardBody } from '@/components';
import { JourneySteps } from '@/components/contract/JourneySteps';
import { PortalPage } from '@/components/contract/PortalPage';
import { PORTAL_ACTION_LINK, PhoneLink, ProfileLink } from '@/components/contract/PortalLinks';
import { CheckCircle2, ChevronRight, FileText, History, Receipt } from '@/lib/icons';
import { portalUrl } from '@/lib/portal-api';
import {
  canPayInstallment,
  canPayoff,
  contractStatus,
  daysUntilDue,
  daysUntilLabel,
  firstName,
  installmentDue,
  isPayableContract,
  nextInstallment,
  pickInitialContractIndex,
  scheduleWindow,
  warrantyStatusLine,
  type StatusTone,
} from '@/lib/portal-contract';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';
import { formatBaht, formatThaiDate } from '@/lib/portal-format';
import type { ContractRouteState } from '@/lib/portal-route-state';

const c = portalCopy.home;

/** ป้ายสถานะ = ข้อความเสมอ สีเป็นตัวเสริม */
export const STATUS_BADGE_VARIANT: Record<StatusTone, 'primary' | 'warning' | 'success' | 'default'> = {
  primary: 'primary',
  warning: 'warning',
  success: 'success',
  neutral: 'default',
};

function ContractCard({ contract }: { contract: LiffContract }) {
  const [expanded, setExpanded] = useState(false);
  const scheduleId = useId();
  const status = contractStatus(contract.status);
  const next = nextInstallment(contract);
  const payable = isPayableContract(contract);
  const allRows = [...contract.payments].sort((a, b) => a.installmentNo - b.installmentNo);
  const rows = expanded ? allRows : scheduleWindow(contract);
  const routeState: ContractRouteState = { contractId: contract.id };
  const paidPct =
    contract.totalMonths > 0
      ? Math.min(100, Math.round((contract.paidInstallments / contract.totalMonths) * 100))
      : 0;
  const footnote = contract.journey.finishKind
    ? journeyFootnote(contract.journey, contract.totalMonths, formatThaiDate)
    : null;

  return (
    <>
      <Card variant="plain">
        <CardBody className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-head text-lg font-bold text-primary">{contract.product}</h2>
              <p className="text-sm text-muted-foreground">
                {c.contractSub(contract.contractNumber, contract.totalMonths)}
              </p>
            </div>
            <Badge variant={STATUS_BADGE_VARIANT[status.tone]} size="md">
              {status.label}
            </Badge>
          </div>

          <JourneySteps journey={contract.journey} />

          {payable && next ? (
            <div className="space-y-1 rounded-xl bg-mint-tint p-4">
              <p className="text-sm font-semibold text-foreground">
                {c.nextLabel(next.installmentNo, contract.totalMonths)}
              </p>
              <p className="font-head text-3xl font-bold text-primary">
                {c.amount(formatBaht(installmentDue(next)))}
              </p>
              <p className="text-sm text-foreground">
                {c.dueLine(formatThaiDate(next.dueDate), daysUntilLabel(daysUntilDue(next.dueDate)))}
              </p>
              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-background">
                <div className="h-full rounded-full bg-brand-green" style={{ width: `${paidPct}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">
                {c.paidOf(contract.paidInstallments, contract.totalMonths)}
              </p>
            </div>
          ) : (
            footnote && <p className="text-sm text-foreground">{footnote}</p>
          )}

          {(canPayInstallment(contract) || canPayoff(contract)) && (
            <div className="grid gap-2">
              {canPayInstallment(contract) && (
                <Button asChild size="lg" fullWidth>
                  <Link to="/contract/pay" state={routeState}>
                    {c.payCta}
                  </Link>
                </Button>
              )}
              {canPayoff(contract) && (
                <Button asChild size="lg" variant="outline" fullWidth>
                  <Link to="/contract/early-payoff" state={routeState}>
                    {c.payoffCta}
                  </Link>
                </Button>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      <section aria-labelledby={scheduleId} className="space-y-2">
        <h2 id={scheduleId} className="font-head text-base font-bold text-primary">
          {c.scheduleTitle}
        </h2>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {rows.map((p) => {
            const isNext = payable && next?.installmentNo === p.installmentNo;
            return (
              <li
                key={p.installmentNo}
                className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className={isNext ? 'font-semibold text-foreground' : 'text-foreground'}>
                  {c.scheduleRow(p.installmentNo, formatThaiDate(p.dueDate))}
                </span>
                {p.status === 'PAID' ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-brand-green-dark">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    {c.schedulePaid}
                  </span>
                ) : isNext ? (
                  <span className="font-semibold text-primary">
                    {c.scheduleNext(formatBaht(installmentDue(p)))}
                  </span>
                ) : (
                  <span className="text-muted-foreground">{formatBaht(installmentDue(p))}</span>
                )}
              </li>
            );
          })}
        </ul>
        {allRows.length > 4 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
            className={PORTAL_ACTION_LINK}
          >
            {expanded ? c.showLess : c.showAll(allRows.length)}
          </button>
        )}
      </section>

      {contract.warranty && (
        <Link
          to="/contract/warranty"
          className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3"
        >
          <span>
            <span className="block font-head text-base font-semibold text-primary">
              {c.warrantyTitle}
            </span>
            <span className="block text-sm text-muted-foreground">
              {warrantyStatusLine(contract.warranty)}
            </span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      )}

      <div className="grid gap-1">
        <Link to="/contract/history" className={PORTAL_ACTION_LINK}>
          <History className="size-4" aria-hidden="true" />
          {c.historyLink}
        </Link>
        <Link to="/contract/receipts" className={PORTAL_ACTION_LINK}>
          <Receipt className="size-4" aria-hidden="true" />
          {c.receiptsLink}
        </Link>
        <a
          href={portalUrl(`contracts/${contract.id}/document`)}
          target="_blank"
          rel="noopener noreferrer"
          className={PORTAL_ACTION_LINK}
        >
          <FileText className="size-4" aria-hidden="true" />
          {c.contractPdf}
        </a>
      </div>

      <p className="text-sm text-muted-foreground">
        {c.contactLead} <PhoneLink phone={PORTAL_PHONES.finance} />
      </p>
    </>
  );
}

/** กระดาน 4 — สัญญาของฉัน (ลูกค้าหลายสัญญาเลือกได้ — สัญญาที่ยังผ่อนอยู่ขึ้นก่อน) */
export function ContractOverview({ data }: { data: LiffContractResponse }) {
  const [index, setIndex] = useState(() => pickInitialContractIndex(data.contracts));
  const pickerId = useId();
  const contract = data.contracts[Math.min(index, data.contracts.length - 1)];
  return (
    <PortalPage title={portalCopy.titles.home}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-head text-2xl font-bold text-primary">
          {c.greeting(firstName(data.customer.name))}
        </h1>
        <ProfileLink />
      </div>
      {data.contracts.length > 1 && (
        <div className="space-y-1.5">
          <label htmlFor={pickerId} className="text-sm font-medium text-foreground">
            {c.pickContract}
          </label>
          <select
            id={pickerId}
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
            className="h-12 w-full rounded-md border border-border bg-background px-3 text-base leading-snug text-foreground"
          >
            {data.contracts.map((item, i) => (
              <option key={item.id} value={i}>
                {`${item.product} · ${item.contractNumber}`}
              </option>
            ))}
          </select>
        </div>
      )}
      <ContractCard key={contract.id} contract={contract} />
    </PortalPage>
  );
}
```

`apps/web-shop/src/pages/contract/home/MyDevicesView.tsx`:

```tsx
import { Link } from 'react-router';
import type { LiffContractResponse } from '@installment/shared';
import { DeviceWarrantyCard } from '@/components/contract/DeviceWarrantyCard';
import { PortalPage } from '@/components/contract/PortalPage';
import { DeviceHelp, PORTAL_INLINE_LINK, ProfileLink } from '@/components/contract/PortalLinks';
import { firstName } from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';

/** กระดาน 5 — ลูกค้าซื้อเงินสด/ไฟแนนซ์นอก ไม่มีสัญญาผ่อนกับเรา */
export function MyDevicesView({ data }: { data: LiffContractResponse }) {
  const d = portalCopy.devices;
  return (
    <PortalPage title={d.title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h1 className="font-head text-2xl font-bold text-primary">{d.title}</h1>
          <p className="text-sm text-muted-foreground">
            {portalCopy.home.greeting(firstName(data.customer.name))}
          </p>
        </div>
        <ProfileLink />
      </div>
      <div className="space-y-3">
        {data.purchases.map((p) => (
          <DeviceWarrantyCard
            key={p.saleId}
            device={p.device}
            source={{ kind: 'purchase', saleId: p.saleId, saleType: p.saleType, purchasedAt: p.purchasedAt }}
            variant="full"
            terms={data.warrantyTerms}
          />
        ))}
      </div>
      <DeviceHelp />
      <p className="text-sm text-muted-foreground">
        {d.upsellLead}{' '}
        <Link to="/how-it-works" className={PORTAL_INLINE_LINK}>
          {d.upsellCta}
        </Link>
      </p>
    </PortalPage>
  );
}
```

`apps/web-shop/src/pages/contract/home/ContractEmptyView.tsx`:

```tsx
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button, Card, CardBody } from '@/components';
import { PortalPage } from '@/components/contract/PortalPage';
import { PORTAL_INLINE_LINK } from '@/components/contract/PortalLinks';
import { useLogout, useShopProfile } from '@/hooks/useShopAccount';
import { SearchX } from '@/lib/icons';
import { portalCopy } from '@/lib/portal-copy';
import { serverMessage } from '@/lib/portal-errors';
import { isValidPhoneInput, maskThaiPhone, normalizePhoneInput } from '@/lib/portal-format';

/** กระดาน 6 — ยืนยันเบอร์ผ่านแต่ไม่มีสัญญาและเครื่องที่ซื้อ */
export function ContractEmptyView() {
  const e = portalCopy.empty;
  const navigate = useNavigate();
  const profile = useShopProfile();
  const logout = useLogout();
  const rawPhone = profile.data?.phone ?? '';
  // ซ่อนกลางทุกหน้า (คำตัดสินเจ้าของ 30 พ.ย. — mockup กระดาน 6 แสดงเต็ม)
  const phone = isValidPhoneInput(normalizePhoneInput(rawPhone)) ? maskThaiPhone(rawPhone) : null;

  return (
    <PortalPage title={portalCopy.titles.home}>
      <Card variant="plain">
        <CardBody className="space-y-4 text-center">
          <SearchX className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
          <h1 className="font-head text-xl font-bold text-primary">{e.title}</h1>
          {phone && <p className="text-sm text-muted-foreground">{e.body(phone)}</p>}
          <div className="grid gap-2">
            <Button asChild size="lg" fullWidth>
              <Link to="/contact">{e.contactCta}</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              fullWidth
              loading={logout.isPending}
              onClick={() =>
                logout.mutate('this-device', {
                  onSuccess: () => navigate('/contract/verify', { replace: true }),
                  onError: (err) => toast.error(serverMessage(err)),
                })
              }
            >
              {e.logoutRetry}
            </Button>
          </div>
        </CardBody>
      </Card>
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{e.notBoughtLead}</span> {e.notBoughtBody}{' '}
        <Link to="/how-it-works" className={PORTAL_INLINE_LINK}>
          {e.notBoughtCta}
        </Link>
      </p>
    </PortalPage>
  );
}
```

`apps/web-shop/src/pages/contract/ContractHomePage.tsx`:

```tsx
import { Navigate, useLocation } from 'react-router';
import { ErrorState } from '@/components/states/ErrorState';
import { PortalLoadingPage, PortalPage } from '@/components/contract/PortalPage';
import { useShopContracts } from '@/hooks/useShopAccount';
import { portalCopy } from '@/lib/portal-copy';
import type { PayRouteState } from '@/lib/portal-route-state';
import { isTrackingId } from '@/lib/portal-storage';
import { ContractEmptyView } from './home/ContractEmptyView';
import { ContractOverview } from './home/ContractOverview';
import { MyDevicesView } from './home/MyDevicesView';

function ContractHome() {
  const contracts = useShopContracts();
  if (contracts.isPending) return <PortalLoadingPage />;
  if (contracts.isError) {
    return (
      <PortalPage title={portalCopy.titles.home}>
        <ErrorState onRetry={() => void contracts.refetch()} />
      </PortalPage>
    );
  }
  const data = contracts.data;
  if (data.contracts.length > 0) return <ContractOverview data={data} />;
  if (data.purchases.length > 0) return <MyDevicesView data={data} />;
  return <ContractEmptyView />;
}

/**
 * `/contract` — PaySolutions พาลูกค้ากลับมาที่ `/contract?ref=<id แถวติดตาม>` (return URL ของ API) ⇒ ส่งต่อหน้าผลชำระ
 * ทาง router state แล้วเอา ref ออกจาก URL (ไม่ค้างในประวัติ/ไม่ถูกแชร์ต่อ)
 */
export default function ContractHomePage() {
  const location = useLocation();
  const ref = new URLSearchParams(location.search).get('ref');
  if (isTrackingId(ref)) {
    const state: PayRouteState = { trackingId: ref };
    return <Navigate to="/contract/pay" replace state={state} />;
  }
  return <ContractHome />;
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/ContractHomePage.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน 11 เคส · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 11: หน้า `/contract/pay` — เริ่มชำระค่างวด (ไปหน้า QR ของ PaySolutions) · รอผล · สำเร็จ · ไม่สำเร็จ · ครบเพดาน (กระดาน 7–8)

QR อยู่บนหน้า PaySolutions (คำตอบ `paymentUrl`) — หน้าเราแสดง QR เองไม่ได้ ⇒ หน้าเริ่มชำระแสดงยอด + ปุ่ม "ชำระด้วย QR" แล้วพาไปหน้า PaySolutions · ก่อนออกจากเว็บ แทนที่ history ด้วย `/contract/pay` + `state.trackingId` (กดย้อนกลับจาก PaySolutions = เห็นหน้ารอผลทันที) · PaySolutions พากลับ `/contract?ref=` → Task 10 ส่งต่อมาหน้านี้

**Files:**
- Create: `apps/web-shop/src/pages/contract/PayPage.tsx` + `PayPage.test.tsx`
- Create: `apps/web-shop/src/pages/contract/pay/PayStartView.tsx`
- Create: `apps/web-shop/src/pages/contract/pay/PayResultView.tsx`
- Create: `apps/web-shop/src/pages/contract/pay/PayLimitNotice.tsx`

**Interfaces:**
- Consumes: Task 4 (`classifyPayError` · `serverMessage` · `savePendingPay` · `readPendingPay` · `clearPendingPay`) · Task 5 · Task 6 (`useShopContracts` · `useCreatePay` · `usePayStatus` · `portalRuntime`) · Task 7 · Task 7 (`readContractId` · `readTrackingId` · `PayRouteState` — `portal-route-state.ts`)
- Produces:
  - `PayPage` (default) — `state.trackingId` = `PayResultView` · ไม่มี = `PayStartView`
  - `PayLimitNotice({ message }: { message: string })` — กล่อง "สร้าง QR ครบจำนวนแล้ว" (ใช้ซ้ำใน Task 12)
  - `startPayment(args)` ไม่มี — ทุก view เรียก `useCreatePay` เอง แล้ว `savePendingPay` → `navigate('/contract/pay', { replace: true, state: { trackingId } })` → `portalRuntime.assign(paymentUrl)`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/pages/contract/PayPage.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import {
  CONTRACT_ID,
  NOW,
  TRACKING_ID,
  contract,
  contractsResponse,
} from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost, testQueryClient } from '@/test/portal-test-utils';
import { portalRuntime } from '@/lib/portal-api';
import { readPendingPay, savePendingPay } from '@/lib/portal-storage';
import { shopAccountKeys } from '@/hooks/useShopAccount';
import PayPage from './PayPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const PAYMENT_URL = 'https://pay.example.test/qr/abc';
const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;
const statusPath = `pay/${TRACKING_ID}/status`;

function renderPay(state: unknown, client = testQueryClient()) {
  return renderPortal(<PayPage />, { entry: { pathname: '/contract/pay', state }, client });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
});

describe('เริ่มชำระค่างวด (กระดาน 7)', () => {
  it('ยอด งวด สัญญา และข้อความตาม mockup', async () => {
    routeGet(get, { contracts: contractsResponse() });
    renderPay({ contractId: CONTRACT_ID });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'ชำระค่างวด งวดที่ 5 · สัญญา BCP2610-00123',
      }),
    ).toBeInTheDocument();
    for (const text of [
      '1,515.83 บาท',
      'สแกนด้วยแอปธนาคาร หรือบันทึกภาพหน้าจอแล้วเปิดในแอปธนาคาร',
      'QR ใช้ได้ 30 นาที',
      'ระบบเลือกงวดที่ค้างเก่าที่สุดให้เอง · เงินเข้าแล้วใบเสร็จจะอยู่ใน "ใบเสร็จของฉัน"',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'สัญญาของฉัน' })).toHaveAttribute('href', '/contract');
  });

  it('กด "ชำระด้วย QR" = ส่ง contractId/purpose/ยอดบนจอ (ไม่มีเลขงวด) → จำการชำระ → ไปหน้า PaySolutions', async () => {
    const user = userEvent.setup();
    const assign = vi.spyOn(portalRuntime, 'assign').mockImplementation(() => undefined);
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PENDING', amount: 1515.83 },
    });
    routePost(post, {
      pay: { paymentUrl: PAYMENT_URL, trackingId: TRACKING_ID, amount: 1515.83 },
    });
    renderPay({ contractId: CONTRACT_ID });
    await user.click(await screen.findByRole('button', { name: 'ชำระด้วย QR' }));
    expect(post).toHaveBeenCalledWith('/api/shop/account/pay', {
      contractId: CONTRACT_ID,
      purpose: 'INSTALLMENT',
      expectedAmount: 1515.83,
    });
    await waitFor(() => expect(assign).toHaveBeenCalledWith(PAYMENT_URL));
    expect(readPendingPay()).toEqual({
      trackingId: TRACKING_ID,
      purpose: 'INSTALLMENT',
      contractId: CONTRACT_ID,
      installmentNo: 5,
    });
    expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`);
  });

  it('ครบเพดาน 5 ครั้ง/24 ชม. = กล่อง "สร้าง QR ครบจำนวนแล้ว" + ข้อความ server ตามตัวอักษร', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    routePost(post, {
      pay: httpError(400, { message: 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง' }),
    });
    renderPay({ contractId: CONTRACT_ID });
    await user.click(await screen.findByRole('button', { name: 'ชำระด้วย QR' }));
    expect(await screen.findByRole('heading', { name: 'สร้าง QR ครบจำนวนแล้ว' })).toBeInTheDocument();
    expect(
      screen.getByText(/สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง ลองใหม่ภายหลัง หรือโทรหาสาขา/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute('href', 'tel:0631346356');
  });

  it('400 อื่น (เช่นสัญญาชำระไม่ได้ / ยอดเปลี่ยน) = แสดงข้อความ server ตามตัวอักษร + ลองอีกครั้ง', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    routePost(post, {
      pay: httpError(400, { message: 'สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา' }),
    });
    renderPay({ contractId: CONTRACT_ID });
    await user.click(await screen.findByRole('button', { name: 'ชำระด้วย QR' }));
    expect(
      await screen.findByText('สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }));
    expect(screen.queryByText('สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา')).not.toBeInTheDocument();
  });

  it('ไม่มีงวดค้าง = "ไม่มีงวดค้างชำระ" ไม่มีปุ่มชำระ', async () => {
    routeGet(get, {
      contracts: contractsResponse({ contracts: [contract({ status: 'COMPLETED' }, 12)] }),
    });
    renderPay({ contractId: CONTRACT_ID });
    expect(await screen.findByText('ไม่มีงวดค้างชำระ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ชำระด้วย QR' })).not.toBeInTheDocument();
  });
});

describe('ผลการชำระ (กระดาน 7–8)', () => {
  it('รอผล = "กำลังรอการชำระเงิน"', async () => {
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PENDING', amount: 1515.83 },
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(await screen.findByText('กำลังรอการชำระเงิน')).toBeInTheDocument();
    expect(screen.getByText('หน้านี้เปลี่ยนเองเมื่อเงินเข้า ไม่ต้องกดอะไรเพิ่ม')).toBeInTheDocument();
  });

  it('สำเร็จ = รายการ ยอด งวดถัดไป (จากสัญญาที่โหลดใหม่) + ปุ่ม · ล้างการชำระที่จำไว้', async () => {
    savePendingPay({ trackingId: TRACKING_ID, purpose: 'INSTALLMENT', contractId: CONTRACT_ID, installmentNo: 5 });
    routeGet(get, {
      contracts: contractsResponse({ contracts: [contract({}, 5)] }),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PAID', amount: 1515.83 },
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(await screen.findByRole('heading', { level: 1, name: 'ชำระเงินสำเร็จ' })).toBeInTheDocument();
    expect(screen.getByText('ระบบบันทึกการชำระเรียบร้อยแล้ว')).toBeInTheDocument();
    expect(screen.getByText('ค่างวด งวดที่ 5')).toBeInTheDocument();
    expect(screen.getByText('1,515.83 บาท')).toBeInTheDocument();
    expect(await screen.findByText('15 ม.ค. 2570')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ดูใบเสร็จของฉัน' })).toHaveAttribute('href', '/contract/receipts');
    expect(screen.getByRole('link', { name: 'กลับไปดูสัญญา' })).toHaveAttribute('href', '/contract');
    await waitFor(() => expect(readPendingPay()).toBeNull());
  });

  it('ไม่สำเร็จ = สาเหตุ + เลขอ้างอิง + ลองอีกครั้ง (กลับหน้าเริ่มชำระของสัญญาเดิม)', async () => {
    const user = userEvent.setup();
    savePendingPay({ trackingId: TRACKING_ID, purpose: 'INSTALLMENT', contractId: CONTRACT_ID, installmentNo: 5 });
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: {
        paymentId: TRACKING_ID,
        status: 'FAILED',
        amount: 1515.83,
        gatewayRef: 'PS2611301452',
      },
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(await screen.findByRole('heading', { name: 'การชำระเงินไม่สำเร็จ' })).toBeInTheDocument();
    for (const text of [
      'สาเหตุที่เป็นไปได้:',
      'ยอดเงินในบัญชีไม่เพียงพอ',
      'QR Code หมดอายุ (ใช้ได้ 30 นาที)',
      'การเชื่อมต่อขัดข้อง ลองใหม่อีกครั้ง',
      'เลขอ้างอิง: PS2611301452',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    await user.click(screen.getByRole('link', { name: 'ลองอีกครั้ง' }));
    expect(location()).toBe(`/contract/pay|{"contractId":"${CONTRACT_ID}"}`);
  });

  it('ถามผลไม่ได้ = ข้อความ + "ตรวจอีกครั้ง" · กดแล้วถามใหม่ได้ผล (review m4)', async () => {
    const user = userEvent.setup();
    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: httpError(404, { message: 'ไม่พบรายการชำระเงิน' }),
    });
    renderPay({ trackingId: TRACKING_ID });
    expect(await screen.findByText('ไม่พบรายการชำระเงิน')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'กลับไปดูสัญญา' })).toHaveAttribute('href', '/contract');

    routeGet(get, {
      contracts: contractsResponse(),
      [statusPath]: { paymentId: TRACKING_ID, status: 'PAID', amount: 1515.83 },
    });
    await user.click(screen.getByRole('button', { name: 'ตรวจอีกครั้ง' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'ชำระเงินสำเร็จ' })).toBeInTheDocument();
  });

  it('ถามผลครบแล้วยังไม่มีผล = "ยังไม่ได้รับผลการชำระ" + ตรวจอีกครั้ง', async () => {
    const client = testQueryClient();
    const pending = { paymentId: TRACKING_ID, status: 'PENDING' as const, amount: 1515.83 };
    for (let i = 0; i < 60; i += 1) client.setQueryData(shopAccountKeys.payStatus(TRACKING_ID), pending);
    routeGet(get, { contracts: contractsResponse(), [statusPath]: pending });
    renderPay({ trackingId: TRACKING_ID }, client);
    expect(await screen.findByRole('heading', { name: 'ยังไม่ได้รับผลการชำระ' })).toBeInTheDocument();
    expect(
      screen.getByText('ถ้าชำระแล้ว ผลจะขึ้นใน "ประวัติชำระเงิน" ภายในไม่กี่นาที'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ตรวจอีกครั้ง' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/PayPage.test.tsx
```

Expected: FAIL — `Failed to resolve import "./PayPage"`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/pages/contract/pay/PayLimitNotice.tsx`:

```tsx
import { Card, CardBody } from '@/components';
import { PhoneLink } from '@/components/contract/PortalLinks';
import { AlertTriangle } from '@/lib/icons';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';

/** กระดาน 8 — "สร้าง QR ครบจำนวนแล้ว" · ข้อความเพดานมาจาก server ตามตัวอักษร (หน้าร้าน 5 ครั้ง/สัญญา/24 ชม.) */
export function PayLimitNotice({ message }: { message: string }) {
  const p = portalCopy.pay;
  return (
    <Card variant="plain" role="alert">
      <CardBody className="space-y-2">
        <h2 className="flex items-center gap-2 font-head text-lg font-bold text-primary">
          <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
          {p.limitTitle}
        </h2>
        <p className="text-sm text-foreground">
          {message} {p.limitTail} <PhoneLink phone={PORTAL_PHONES.finance} />
        </p>
      </CardBody>
    </Card>
  );
}
```

`apps/web-shop/src/pages/contract/pay/PayStartView.tsx`:

```tsx
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, Card, CardBody } from '@/components';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import { useCreatePay, useShopContracts } from '@/hooks/useShopAccount';
import { QrCode } from '@/lib/icons';
import { portalRuntime } from '@/lib/portal-api';
import {
  canPayInstallment,
  installmentDue,
  nextInstallment,
  pickInitialContractIndex,
} from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';
import { classifyPayError, type PayError } from '@/lib/portal-errors';
import { formatBaht } from '@/lib/portal-format';
import type { PayRouteState } from '@/lib/portal-route-state';
import { savePendingPay } from '@/lib/portal-storage';
import { PayLimitNotice } from './PayLimitNotice';

const p = portalCopy.pay;

/** กระดาน 7 (ส่วนก่อนสแกน) — ยอดงวดค้างเก่าสุด + ปุ่มไปหน้า QR ของ PaySolutions */
export function PayStartView({ contractId }: { contractId: string | null }) {
  const navigate = useNavigate();
  const contracts = useShopContracts();
  const createPay = useCreatePay();
  const [error, setError] = useState<PayError | null>(null);
  const [leaving, setLeaving] = useState(false);

  if (contracts.isPending) {
    return (
      <PortalPage title={portalCopy.titles.pay} back>
        <PortalLoading />
      </PortalPage>
    );
  }
  if (contracts.isError) {
    return (
      <PortalPage title={portalCopy.titles.pay} back>
        <ErrorState onRetry={() => void contracts.refetch()} />
      </PortalPage>
    );
  }

  const list = contracts.data.contracts;
  const contract =
    list.find((c) => c.id === contractId) ?? list[pickInitialContractIndex(list)] ?? null;
  const next = contract ? nextInstallment(contract) : null;

  if (!contract || !next || !canPayInstallment(contract)) {
    return (
      <PortalPage title={portalCopy.titles.pay} back>
        <p className="text-sm text-foreground">{p.nothingDue}</p>
      </PortalPage>
    );
  }

  const amount = installmentDue(next);

  function startPayment() {
    if (!contract || !next) return;
    setError(null);
    createPay.mutate(
      { contractId: contract.id, purpose: 'INSTALLMENT', expectedAmount: amount },
      {
        onSuccess: (result) => {
          setLeaving(true);
          savePendingPay({
            trackingId: result.trackingId,
            purpose: 'INSTALLMENT',
            contractId: contract.id,
            installmentNo: next.installmentNo,
          });
          const state: PayRouteState = { trackingId: result.trackingId };
          navigate('/contract/pay', { replace: true, state });
          portalRuntime.assign(result.paymentUrl);
        },
        onError: (err) => setError(classifyPayError(err)),
      },
    );
  }

  return (
    <PortalPage title={portalCopy.titles.pay} back>
      <Card variant="plain">
        <CardBody className="space-y-4 text-center">
          <h1 className="font-head text-lg font-bold text-primary">
            {p.title(next.installmentNo, contract.contractNumber)}
          </h1>
          <p className="font-head text-3xl font-bold text-primary">{p.amount(formatBaht(amount))}</p>
          <p className="text-sm text-muted-foreground">{p.scanHint}</p>
          {error?.kind === 'message' && (
            <div role="alert" className="space-y-2 rounded-xl bg-muted p-3 text-sm text-foreground">
              <p>{error.message}</p>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => {
                  setError(null);
                  void contracts.refetch();
                }}
              >
                {p.retry}
              </Button>
            </div>
          )}
          {error?.kind !== 'limit' && (
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={createPay.isPending || leaving}
              onClick={startPayment}
            >
              <QrCode className="size-5" aria-hidden="true" />
              {leaving ? p.opening : p.openCta}
            </Button>
          )}
          <p className="text-xs text-muted-foreground">{p.qrValidity}</p>
        </CardBody>
      </Card>
      {error?.kind === 'limit' && <PayLimitNotice message={error.message} />}
      <p className="text-sm text-muted-foreground">{p.autoNote}</p>
    </PortalPage>
  );
}
```

`apps/web-shop/src/pages/contract/pay/PayResultView.tsx`:

```tsx
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Card, CardBody } from '@/components';
import { PortalPage } from '@/components/contract/PortalPage';
import { usePayStatus, useShopContracts } from '@/hooks/useShopAccount';
import { CheckCircle2, Clock, Loader2, XCircle } from '@/lib/icons';
import { isPayableContract, nextInstallment } from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';
import { serverMessage } from '@/lib/portal-errors';
import { formatBaht, formatThaiDate } from '@/lib/portal-format';
import type { ContractRouteState } from '@/lib/portal-route-state';
import { clearPendingPay, readPendingPay } from '@/lib/portal-storage';

const p = portalCopy.pay;

function ResultCard({ children }: { children: ReactNode }) {
  return (
    <Card variant="plain">
      <CardBody className="space-y-4 text-center">{children}</CardBody>
    </Card>
  );
}

function BackToContract({ primary }: { primary?: boolean }) {
  return (
    <Button asChild size="lg" variant={primary ? 'primary' : 'outline'} fullWidth>
      <Link to="/contract">{p.backToContract}</Link>
    </Button>
  );
}

/** กระดาน 7 (รอผล) + กระดาน 8 (สำเร็จ / ไม่สำเร็จ) · ถามผลจาก `GET pay/:trackingId/status` */
export function PayResultView({ trackingId }: { trackingId: string }) {
  const status = usePayStatus(trackingId);
  const contracts = useShopContracts();
  const pending = readPendingPay();
  const mine = pending?.trackingId === trackingId ? pending : null;
  const paid = status.data?.status === 'PAID';

  useEffect(() => {
    if (paid && mine) clearPendingPay();
  }, [paid, mine]);

  if (status.isError) {
    // 5xx/เน็ตหลุด = hook ยังถามต่อเอง (กลับเป็นรอผล/ผลจริงเมื่อถามได้) · ปุ่มให้ลูกค้าถามเองได้ทันที (review m4)
    return (
      <PortalPage title={portalCopy.titles.pay}>
        <ResultCard>
          <p role="alert" className="text-sm text-foreground">
            {serverMessage(status.error)}
          </p>
          <div className="grid gap-2">
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={status.isFetching}
              onClick={() => void status.refetch()}
            >
              {p.checkAgain}
            </Button>
            <BackToContract />
          </div>
        </ResultCard>
      </PortalPage>
    );
  }

  if (paid && status.data) {
    const contract = contracts.data?.contracts.find((c) => c.id === mine?.contractId) ?? null;
    const next = contract && isPayableContract(contract) ? nextInstallment(contract) : null;
    const item =
      mine?.purpose === 'PAYOFF'
        ? p.itemPayoff
        : mine?.installmentNo
          ? p.itemInstallment(mine.installmentNo)
          : null;
    return (
      <PortalPage title={portalCopy.titles.pay}>
        <ResultCard>
          <CheckCircle2 className="mx-auto size-12 text-brand-green-dark" aria-hidden="true" />
          <h1 className="font-head text-xl font-bold text-primary">{p.successTitle}</h1>
          <p className="text-sm text-muted-foreground">{p.successBody}</p>
          <dl className="divide-y divide-border rounded-xl border border-border text-left text-sm">
            {item && (
              <div className="flex justify-between gap-3 px-4 py-2.5">
                <dt className="text-muted-foreground">{p.rowItem}</dt>
                <dd className="font-semibold text-foreground">{item}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3 px-4 py-2.5">
              <dt className="text-muted-foreground">{p.rowAmount}</dt>
              <dd className="font-semibold text-foreground">
                {portalCopy.payoff.baht(formatBaht(status.data.amount))}
              </dd>
            </div>
            {next && (
              <div className="flex justify-between gap-3 px-4 py-2.5">
                <dt className="text-muted-foreground">{p.rowNext}</dt>
                <dd className="font-semibold text-foreground">{formatThaiDate(next.dueDate)}</dd>
              </div>
            )}
          </dl>
          <div className="grid gap-2">
            <Button asChild size="lg" fullWidth>
              <Link to="/contract/receipts">{p.viewReceipts}</Link>
            </Button>
            <BackToContract />
          </div>
        </ResultCard>
      </PortalPage>
    );
  }

  if (status.data?.status === 'FAILED') {
    const retryState: ContractRouteState = { contractId: mine?.contractId };
    const retryPath = mine?.purpose === 'PAYOFF' ? '/contract/early-payoff' : '/contract/pay';
    return (
      <PortalPage title={portalCopy.titles.pay}>
        <ResultCard>
          <XCircle className="mx-auto size-12 text-destructive" aria-hidden="true" />
          <h1 className="font-head text-xl font-bold text-primary">{p.failTitle}</h1>
          <div className="space-y-1 text-left text-sm text-foreground">
            <p>{p.failCausesLead}</p>
            <ul className="list-disc space-y-1 pl-5">
              {p.failCauses.map((cause) => (
                <li key={cause}>{cause}</li>
              ))}
            </ul>
          </div>
          {status.data.gatewayRef && (
            <p className="text-xs text-muted-foreground">{p.reference(status.data.gatewayRef)}</p>
          )}
          <div className="grid gap-2">
            <Button asChild size="lg" fullWidth>
              <Link to={retryPath} state={retryState}>
                {p.retry}
              </Link>
            </Button>
            <BackToContract />
          </div>
        </ResultCard>
      </PortalPage>
    );
  }

  if (status.pollsExhausted) {
    return (
      <PortalPage title={portalCopy.titles.pay}>
        <ResultCard>
          <Clock className="mx-auto size-12 text-muted-foreground" aria-hidden="true" />
          <h1 className="font-head text-xl font-bold text-primary">{p.timeoutTitle}</h1>
          <p className="text-sm text-muted-foreground">{p.timeoutBody}</p>
          <div className="grid gap-2">
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={status.isFetching}
              onClick={() => void status.refetch()}
            >
              {p.checkAgain}
            </Button>
            <BackToContract />
          </div>
        </ResultCard>
      </PortalPage>
    );
  }

  return (
    <PortalPage title={portalCopy.titles.pay}>
      <ResultCard>
        <div role="status" className="space-y-2">
          <Loader2 className="mx-auto size-10 animate-spin text-primary" aria-hidden="true" />
          <h1 className="font-head text-lg font-bold text-primary">{p.waitingTitle}</h1>
          <p className="text-sm text-muted-foreground">{p.waitingBody}</p>
        </div>
      </ResultCard>
    </PortalPage>
  );
}
```

`apps/web-shop/src/pages/contract/PayPage.tsx`:

```tsx
import { useLocation } from 'react-router';
import { readContractId, readTrackingId } from '@/lib/portal-route-state';
import { PayResultView } from './pay/PayResultView';
import { PayStartView } from './pay/PayStartView';

/** `/contract/pay` — state `{ trackingId }` = ผลการชำระ · `{ contractId }` = เริ่มชำระค่างวด (ไม่มีข้อมูลใน URL) */
export default function PayPage() {
  const location = useLocation();
  const trackingId = readTrackingId(location.state);
  if (trackingId) return <PayResultView key={trackingId} trackingId={trackingId} />;
  return <PayStartView contractId={readContractId(location.state)} />;
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/PayPage.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน 10 เคส · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 12: หน้า `/contract/early-payoff` — ยอดปิด ส่วนลด รายละเอียด ปุ่มชำระปิดยอด (กระดาน 9)

**Files:**
- Create: `apps/web-shop/src/pages/contract/EarlyPayoffPage.tsx` + `EarlyPayoffPage.test.tsx`

**Interfaces:**
- Consumes: `earlyPayoffDiscountCopy` · `earlyPayoffAmounts` (`@installment/shared`, Task 1–2) · Task 4 · Task 5 (`pickInitialContractIndex`) · Task 6 (`useShopContracts` · `useEarlyPayoffQuote` · `useCreatePay` · `portalRuntime`) · Task 7 · Task 7 (`readContractId`) · Task 11 (`PayLimitNotice`)
- Produces: `EarlyPayoffPage` (default) — ชำระ = `POST pay { contractId, purpose: 'PAYOFF', expectedAmount: quote.totalPayoff }` → `savePendingPay({ purpose: 'PAYOFF', installmentNo: null })` → `navigate('/contract/pay', { replace: true, state: { trackingId } })` → `portalRuntime.assign(paymentUrl)`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/pages/contract/EarlyPayoffPage.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { CONTRACT_ID, TRACKING_ID, contractsResponse, payoffQuote } from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost } from '@/test/portal-test-utils';
import { portalRuntime } from '@/lib/portal-api';
import { readPendingPay } from '@/lib/portal-storage';
import EarlyPayoffPage from './EarlyPayoffPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const quotePath = `early-payoff-quote?contractId=${CONTRACT_ID}`;
const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

function renderPayoff() {
  return renderPortal(<EarlyPayoffPage />, {
    entry: { pathname: '/contract/early-payoff', state: { contractId: CONTRACT_ID } },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
});

describe('หน้า /contract/early-payoff (กระดาน 9)', () => {
  it('ยอด ส่วนลด และรายละเอียดตาม mockup', async () => {
    routeGet(get, { contracts: contractsResponse(), [quotePath]: payoffQuote });
    renderPayoff();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ยอดปิดสัญญา · ส่วนลด 50%' }),
    ).toBeInTheDocument();
    // ป้ายบนสุด + ชื่อแถวส่วนลด (earlyPayoffDiscountCopy — ไม่มีงวดถึงกำหนด)
    expect(screen.getAllByText('ส่วนลดพิเศษ 50%')).toHaveLength(2);
    for (const text of [
      'ประหยัด 1,999.99 บาท จากยอดเต็ม 12,126.64 บาท',
      'รายละเอียดยอดปิด',
      'งวดคงเหลือ',
      '8 งวด',
      'ยอดเต็มก่อนหักส่วนลด',
      '12,126.64 บาท',
      '−1,999.99 บาท',
      'ค่าปรับค้างชำระ',
      '0.00 บาท',
      'ยอดที่ต้องชำระ',
      'ส่วนลดพิเศษ 50% ของดอกเบี้ยงวดที่ยังไม่ถึงกำหนด เป็นสิทธิ์สำหรับลูกค้าที่ปิดสัญญาก่อนกำหนด ยอดจะปิดสัญญาและย้ายกรรมสิทธิ์เครื่องทันทีหลังชำระสำเร็จ',
      'ยอดปิดคิดใหม่ทุกวัน · เปิด QR ปิดยอดได้ทีละใบ ถ้าสร้างไว้แล้วให้ใช้ใบเดิมจนหมดเวลา',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getAllByText('10,126.65 บาท')).toHaveLength(2);
    expect(screen.queryByText('หักยอดชำระบางส่วน')).not.toBeInTheDocument();
  });

  it('ชำระปิดยอด = ส่งยอดปิดของ server · จำว่าเป็นปิดยอด · ไปหน้า PaySolutions', async () => {
    const user = userEvent.setup();
    const assign = vi.spyOn(portalRuntime, 'assign').mockImplementation(() => undefined);
    routeGet(get, {
      contracts: contractsResponse(),
      [quotePath]: payoffQuote,
      [`pay/${TRACKING_ID}/status`]: { paymentId: TRACKING_ID, status: 'PENDING', amount: 10126.65 },
    });
    routePost(post, {
      pay: { paymentUrl: 'https://pay.example.test/x', trackingId: TRACKING_ID, amount: 10126.65 },
    });
    renderPayoff();
    await user.click(await screen.findByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' }));
    expect(post).toHaveBeenCalledWith('/api/shop/account/pay', {
      contractId: CONTRACT_ID,
      purpose: 'PAYOFF',
      expectedAmount: 10126.65,
    });
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://pay.example.test/x'));
    expect(readPendingPay()).toEqual({
      trackingId: TRACKING_ID,
      purpose: 'PAYOFF',
      contractId: CONTRACT_ID,
      installmentNo: null,
    });
    expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`);
  });

  it('ยอดปิดคำนวณไม่ได้ (เช่นคำขอคืนเงินรอธนาคาร) = ข้อความ server ตามตัวอักษร ไม่มีปุ่มชำระ', async () => {
    const message =
      'ยังปิดยอดทางหน้าร้านไม่ได้ในขณะนี้ — สัญญานี้มีรายการคืนเงินที่รอธนาคารดำเนินการ กรุณาติดต่อสาขาหรือเจ้าหน้าที่';
    routeGet(get, { contracts: contractsResponse(), [quotePath]: httpError(400, { message }) });
    renderPayoff();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' })).not.toBeInTheDocument();
  });

  it('QR ปิดยอดที่สร้างไว้แล้ว = ข้อความ server ตามตัวอักษร', async () => {
    const user = userEvent.setup();
    const message =
      'มี QR ปิดยอดของสัญญานี้ที่สร้างไว้แล้ว ใช้ได้ถึง 30/11/2569 15:12 น. — ถ้าชำระไปแล้ว ดูผลได้ที่ประวัติชำระเงินของสัญญา · ถ้ายังไม่ได้ชำระ กรุณารอให้เลยเวลานั้นแล้วกดชำระใหม่';
    routeGet(get, { contracts: contractsResponse(), [quotePath]: payoffQuote });
    routePost(post, { pay: httpError(400, { message }) });
    renderPayoff();
    await user.click(await screen.findByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('ครบเพดาน = กล่อง "สร้าง QR ครบจำนวนแล้ว"', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse(), [quotePath]: payoffQuote });
    routePost(post, {
      pay: httpError(400, { message: 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง' }),
    });
    renderPayoff();
    await user.click(await screen.findByRole('button', { name: 'ชำระเพื่อปิดสัญญาทันที' }));
    expect(await screen.findByRole('heading', { name: 'สร้าง QR ครบจำนวนแล้ว' })).toBeInTheDocument();
  });

  it('มียอดชำระบางส่วน = แถว "หักยอดชำระบางส่วน"', async () => {
    routeGet(get, {
      contracts: contractsResponse(),
      [quotePath]: { ...payoffQuote, partiallyPaidCredit: 500, totalPayoff: 9626.65 },
    });
    renderPayoff();
    expect(await screen.findByText('หักยอดชำระบางส่วน')).toBeInTheDocument();
    expect(screen.getByText('−500.00 บาท')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/EarlyPayoffPage.test.tsx
```

Expected: FAIL — `Failed to resolve import "./EarlyPayoffPage"`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/pages/contract/EarlyPayoffPage.tsx`:

```tsx
import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { earlyPayoffAmounts, earlyPayoffDiscountCopy } from '@installment/shared';
import { Badge, Button, Card, CardBody } from '@/components';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { useCreatePay, useEarlyPayoffQuote, useShopContracts } from '@/hooks/useShopAccount';
import { Info, QrCode } from '@/lib/icons';
import { portalRuntime } from '@/lib/portal-api';
import { pickInitialContractIndex } from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';
import { classifyPayError, serverMessage, type PayError } from '@/lib/portal-errors';
import { formatBaht } from '@/lib/portal-format';
import { readContractId, type PayRouteState } from '@/lib/portal-route-state';
import { savePendingPay } from '@/lib/portal-storage';
import { PayLimitNotice } from './pay/PayLimitNotice';

const o = portalCopy.payoff;

function Row({ label, value, strong, note }: { label: string; value: string; strong?: boolean; note?: string | null }) {
  return (
    <div className="space-y-0.5 px-4 py-2.5">
      <div className="flex justify-between gap-3">
        <dt className={strong ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{label}</dt>
        <dd className={strong ? 'font-head font-bold text-primary' : 'font-semibold text-foreground'}>
          {value}
        </dd>
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-xl bg-muted p-3 text-sm text-foreground">
      {children}
    </div>
  );
}

/** กระดาน 9 — ยอดปิดของ server (สูตรร่วมกับหน้า LINE ใน packages/shared) · ปุ่มเดียวไปหน้า QR ปิดยอดของ PaySolutions */
export default function EarlyPayoffPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const contracts = useShopContracts();
  const stateContractId = readContractId(location.state);
  const list = contracts.data?.contracts ?? [];
  const contractId =
    stateContractId ?? (list.length > 0 ? list[pickInitialContractIndex(list)].id : null);
  const quote = useEarlyPayoffQuote(contracts.isSuccess ? contractId : null);
  const createPay = useCreatePay();
  const [error, setError] = useState<PayError | null>(null);
  const [leaving, setLeaving] = useState(false);

  if (contracts.isPending || (contractId && quote.isPending)) {
    return (
      <PortalPage title={portalCopy.titles.payoff} back>
        <PortalLoading />
      </PortalPage>
    );
  }
  if (contracts.isError || quote.isError || !quote.data) {
    const err = contracts.error ?? quote.error;
    return (
      <PortalPage title={portalCopy.titles.payoff} back>
        <Notice>{err ? serverMessage(err) : portalCopy.pay.nothingDue}</Notice>
      </PortalPage>
    );
  }

  const q = quote.data;
  const copy = earlyPayoffDiscountCopy({
    discount: q.discount,
    discountPct: q.discountPct,
    dueMonths: q.dueMonths,
  });
  const amounts = earlyPayoffAmounts(q);

  function startPayoff() {
    if (!contractId) return;
    setError(null);
    createPay.mutate(
      { contractId, purpose: 'PAYOFF', expectedAmount: q.totalPayoff },
      {
        onSuccess: (result) => {
          setLeaving(true);
          savePendingPay({
            trackingId: result.trackingId,
            purpose: 'PAYOFF',
            contractId,
            installmentNo: null,
          });
          const state: PayRouteState = { trackingId: result.trackingId };
          navigate('/contract/pay', { replace: true, state });
          portalRuntime.assign(result.paymentUrl);
        },
        onError: (err) => setError(classifyPayError(err)),
      },
    );
  }

  return (
    <PortalPage title={portalCopy.titles.payoff} back>
      <Card variant="plain">
        <CardBody className="space-y-3 text-center">
          <Badge variant="promo" size="lg">
            {copy.badge}
          </Badge>
          <h1 className="font-head text-base font-semibold text-foreground">{copy.sectionLabel}</h1>
          <p className="font-head text-3xl font-bold text-primary">{o.baht(formatBaht(q.totalPayoff))}</p>
          {amounts.savings > 0 && (
            <p className="text-sm text-brand-green-dark">
              {o.savings(formatBaht(amounts.savings), formatBaht(amounts.fullWithFees))}
            </p>
          )}
          {error?.kind === 'message' && (
            <Notice>
              <p>{error.message}</p>
              <Button
                type="button"
                variant="outline"
                size="md"
                className="mt-2"
                onClick={() => {
                  setError(null);
                  void quote.refetch();
                }}
              >
                {portalCopy.pay.retry}
              </Button>
            </Notice>
          )}
          {error?.kind !== 'limit' && (
            <Button
              type="button"
              size="lg"
              fullWidth
              loading={createPay.isPending || leaving}
              onClick={startPayoff}
            >
              <QrCode className="size-5" aria-hidden="true" />
              {leaving ? portalCopy.pay.opening : o.cta}
            </Button>
          )}
        </CardBody>
      </Card>
      {error?.kind === 'limit' && <PayLimitNotice message={error.message} />}

      <section className="space-y-2">
        <h2 className="font-head text-base font-bold text-primary">{o.detailsTitle}</h2>
        <dl className="divide-y divide-border rounded-2xl border border-border bg-card text-sm">
          <Row label={o.remainingRow} value={o.remainingValue(q.remainingMonths)} />
          <Row label={o.baseRow} value={o.baht(formatBaht(amounts.baseBeforeDiscount))} />
          <Row label={copy.rowLabel} value={o.minusBaht(formatBaht(q.discount))} note={copy.note} />
          {q.partiallyPaidCredit > 0 && (
            <Row label={o.creditRow} value={o.minusBaht(formatBaht(q.partiallyPaidCredit))} />
          )}
          <Row label={o.lateFeeRow} value={o.baht(formatBaht(q.unpaidLateFees))} />
          <Row label={o.totalRow} value={o.baht(formatBaht(q.totalPayoff))} strong />
        </dl>
      </section>

      <p className="flex items-start gap-2 rounded-xl bg-mint-tint p-3 text-sm text-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-brand-green-dark" aria-hidden="true" />
        <span>{copy.infoNote}</span>
      </p>
      <p className="text-xs text-muted-foreground">{o.footnote}</p>
    </PortalPage>
  );
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/EarlyPayoffPage.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน 6 เคส · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 13: หน้า `/contract/history` + `/contract/receipts` — ประวัติชำระเงิน · ใบเสร็จของฉัน (กระดาน 10)

**Files:**
- Create: `apps/web-shop/src/components/contract/HistoryNav.tsx`
- Create: `apps/web-shop/src/pages/contract/HistoryPage.tsx`
- Create: `apps/web-shop/src/pages/contract/ReceiptsPage.tsx`
- Create: `apps/web-shop/src/pages/contract/HistoryPages.test.tsx`

**Interfaces:**
- Consumes: `customerReceiptLabel` (`@installment/shared`, Task 2) · `LiffHistoryPayment` · Task 4 · Task 5 (`paymentMethodLabel` · `historySummary`) · Task 6 (`useShopHistory` · `useShopContracts` · `useShopReceipts` · `portalUrl`) · Task 7
- Produces:
  - `HistoryNav({ current }: { current: 'history' | 'receipts' })` — ลิงก์สองแท็บ (`aria-current="page"`)
  - `HistoryPage` (default) · `ReceiptsPage` (default)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/pages/contract/HistoryPages.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RECEIPT_ID,
  contractsResponse,
  historyResponse,
  receiptRows,
} from '@/test/portal-fixtures';
import { renderPortal, routeGet } from '@/test/portal-test-utils';
import HistoryPage from './HistoryPage';
import ReceiptsPage from './ReceiptsPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

afterEach(() => {
  get.mockReset();
});

describe('ประวัติชำระเงิน (กระดาน 10)', () => {
  it('แถวตาม mockup + สรุป + แท็บ', async () => {
    routeGet(get, { history: historyResponse(), contracts: contractsResponse() });
    renderPortal(<HistoryPage />, { entry: '/contract/history' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ประวัติชำระเงิน' }),
    ).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'เลือกหน้า' });
    expect(within(nav).getByRole('link', { name: 'ประวัติชำระเงิน' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'ใบเสร็จของฉัน' })).toHaveAttribute(
      'href',
      '/contract/receipts',
    );
    for (const text of [
      'งวดที่ 4',
      '14 พ.ย. 2569 · QR พร้อมเพย์',
      '16 ต.ค. 2569 · เงินสดที่สาขา',
      '1,565.83',
      'รวมค่าปรับ 50.00',
      '13 ส.ค. 2569 · โอนเงิน',
      'ชำระแล้ว 4 จาก 12 งวด · รวม 6,113.32 บาท',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'สัญญาของฉัน' })).toHaveAttribute('href', '/contract');
  });

  it('ยังไม่มีประวัติ', async () => {
    routeGet(get, {
      history: { customer: { name: 'สมหญิง ใจดี' }, payments: [] },
      contracts: contractsResponse(),
    });
    renderPortal(<HistoryPage />, { entry: '/contract/history' });
    expect(await screen.findByText('ยังไม่มีประวัติชำระ')).toBeInTheDocument();
  });

  it('หลายสัญญา = หัวข้อแยกตามสัญญา', async () => {
    const history = historyResponse();
    history.payments.push({ ...history.payments[0], contractNumber: 'BCP2611-00001', installmentNo: 1 });
    routeGet(get, { history, contracts: contractsResponse() });
    renderPortal(<HistoryPage />, { entry: '/contract/history' });
    expect(await screen.findByRole('heading', { level: 2, name: 'สัญญา BCP2610-00123' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'สัญญา BCP2611-00001' })).toBeInTheDocument();
  });
});

describe('ใบเสร็จของฉัน (กระดาน 10 แท็บที่สอง)', () => {
  it('เลขใบ ป้าย ยอด + ลิงก์ PDF แท็บใหม่ · ใบที่ยังไม่มีไฟล์บอกเป็นข้อความ', async () => {
    routeGet(get, { receipts: receiptRows() });
    renderPortal(<ReceiptsPage />, { entry: '/contract/receipts' });
    expect(await screen.findByRole('heading', { level: 1, name: 'ใบเสร็จของฉัน' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'เลือกหน้า' })).getByRole('link', {
        name: 'ใบเสร็จของฉัน',
      }),
    ).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('RT-202611-00184')).toBeInTheDocument();
    expect(screen.getByText('ค่างวด งวดที่ 4 · 1,515.83 บาท')).toBeInTheDocument();
    const pdf = screen.getByRole('link', { name: 'เปิดใบเสร็จ RT-202611-00184 (PDF) ในแท็บใหม่' });
    expect(pdf).toHaveAttribute('href', `/api/shop/account/receipts/${RECEIPT_ID}/download`);
    expect(pdf).toHaveAttribute('target', '_blank');
    expect(pdf).toHaveTextContent('PDF');
    expect(screen.getByText('ค่างวด งวดที่ 3 · 1,565.83 บาท')).toBeInTheDocument();
    expect(screen.getByText('ยังไม่มีไฟล์')).toBeInTheDocument();
    expect(
      screen.getByText('กด PDF แล้วใบเสร็จเปิดในแท็บใหม่ บันทึกหรือส่งต่อได้จากแท็บนั้น'),
    ).toBeInTheDocument();
  });

  it('ยังไม่มีใบเสร็จ', async () => {
    routeGet(get, { receipts: [] });
    renderPortal(<ReceiptsPage />, { entry: '/contract/receipts' });
    expect(await screen.findByText('ยังไม่มีใบเสร็จ')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/HistoryPages.test.tsx
```

Expected: FAIL — resolve import ไม่ได้

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/components/contract/HistoryNav.tsx`:

```tsx
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { portalCopy } from '@/lib/portal-copy';

const TABS = [
  { key: 'history', to: '/contract/history', label: portalCopy.history.tabHistory },
  { key: 'receipts', to: '/contract/receipts', label: portalCopy.history.tabReceipts },
] as const;

/** แท็บ "ประวัติชำระเงิน | ใบเสร็จของฉัน" (กระดาน 10) — เป็นลิงก์สองหน้า ไม่ใช่ tab panel */
export function HistoryNav({ current }: { current: 'history' | 'receipts' }) {
  return (
    <nav aria-label={portalCopy.history.tabsLabel} className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
      {TABS.map((tab) => {
        const active = tab.key === current;
        return (
          <Link
            key={tab.key}
            to={tab.to}
            replace
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-h-11 items-center justify-center rounded-full px-3 font-head text-sm font-semibold leading-snug',
              active ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-primary',
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
```

`apps/web-shop/src/pages/contract/HistoryPage.tsx`:

```tsx
import type { ReactNode } from 'react';
import type { LiffHistoryPayment } from '@installment/shared';
import { HistoryNav } from '@/components/contract/HistoryNav';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import { useShopContracts, useShopHistory } from '@/hooks/useShopAccount';
import { historySummary, paymentMethodLabel } from '@/lib/portal-contract';
import { portalCopy } from '@/lib/portal-copy';
import { formatBaht, formatThaiDate } from '@/lib/portal-format';

const h = portalCopy.history;

function groupByContract(rows: LiffHistoryPayment[]): Array<[string, LiffHistoryPayment[]]> {
  const groups = new Map<string, LiffHistoryPayment[]>();
  for (const row of rows) {
    const list = groups.get(row.contractNumber) ?? [];
    list.push(row);
    groups.set(row.contractNumber, list);
  }
  return [...groups.entries()];
}

/** กระดาน 10 — ประวัติชำระเงิน (ทุกสัญญาของลูกค้า · แยกหัวข้อเมื่อมีหลายสัญญา) */
export default function HistoryPage() {
  const history = useShopHistory();
  const contracts = useShopContracts();

  let body: ReactNode;
  if (history.isPending) {
    body = <PortalLoading />;
  } else if (history.isError) {
    body = <ErrorState onRetry={() => void history.refetch()} />;
  } else if (history.data.payments.length === 0) {
    body = <p className="text-sm text-muted-foreground">{h.empty}</p>;
  } else {
    const groups = groupByContract(history.data.payments);
    body = groups.map(([contractNumber, rows]) => {
      const contract = contracts.data?.contracts.find((c) => c.contractNumber === contractNumber);
      const summary = historySummary(rows, contract);
      return (
        <section key={contractNumber} className="space-y-2">
          {groups.length > 1 && (
            <h2 className="font-head text-base font-bold text-primary">
              {h.contractHeading(contractNumber)}
            </h2>
          )}
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {rows.map((row) => (
              <li
                key={`${row.contractNumber}-${row.installmentNo}-${row.paidDate ?? ''}`}
                className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-foreground">{h.installment(row.installmentNo)}</p>
                  {row.paidDate && (
                    <p className="text-xs text-muted-foreground">
                      {h.dateMethod(formatThaiDate(row.paidDate), paymentMethodLabel(row.paymentMethod))}
                    </p>
                  )}
                </div>
                <div className="space-y-0.5 text-right">
                  <p className="font-semibold text-foreground">{formatBaht(row.amountPaid)}</p>
                  {row.lateFee > 0 && (
                    <p className="text-xs text-muted-foreground">{h.withLateFee(formatBaht(row.lateFee))}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {summary.total !== null && (
            <p className="text-sm text-muted-foreground">
              {h.summary(summary.paid, summary.total, formatBaht(summary.sum))}
            </p>
          )}
        </section>
      );
    });
  }

  return (
    <PortalPage title={portalCopy.titles.history} back>
      <HistoryNav current="history" />
      <h1 className="font-head text-xl font-bold text-primary">{h.tabHistory}</h1>
      {body}
    </PortalPage>
  );
}
```

`apps/web-shop/src/pages/contract/ReceiptsPage.tsx`:

```tsx
import type { ReactNode } from 'react';
import { customerReceiptLabel } from '@installment/shared';
import { Button } from '@/components';
import { HistoryNav } from '@/components/contract/HistoryNav';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import { useShopReceipts } from '@/hooks/useShopAccount';
import { FileText } from '@/lib/icons';
import { portalUrl } from '@/lib/portal-api';
import { portalCopy } from '@/lib/portal-copy';
import { formatBaht } from '@/lib/portal-format';

const r = portalCopy.receipts;

/** กระดาน 10 แท็บที่สอง — ใบเสร็จเปิดในแท็บใหม่ (host เดียวกัน · cookie ตามไปเอง ไม่มีตั๋ว) */
export default function ReceiptsPage() {
  const receipts = useShopReceipts();

  let body: ReactNode;
  if (receipts.isPending) {
    body = <PortalLoading />;
  } else if (receipts.isError) {
    body = <ErrorState onRetry={() => void receipts.refetch()} />;
  } else if (receipts.data.length === 0) {
    body = <p className="text-sm text-muted-foreground">{r.empty}</p>;
  } else {
    body = (
      <>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {receipts.data.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold text-foreground">{row.receiptNumber}</p>
                <p className="text-xs text-muted-foreground">
                  {r.line(customerReceiptLabel(row), formatBaht(row.amount))}
                </p>
              </div>
              {row.hasFile ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={portalUrl(`receipts/${row.id}/download`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={r.pdfAria(row.receiptNumber)}
                  >
                    <FileText className="size-4" aria-hidden="true" />
                    {r.pdf}
                  </a>
                </Button>
              ) : (
                <span className="shrink-0 text-xs text-muted-foreground">{r.noFile}</span>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{r.note}</p>
      </>
    );
  }

  return (
    <PortalPage title={portalCopy.titles.history} back>
      <HistoryNav current="receipts" />
      <h1 className="font-head text-xl font-bold text-primary">{portalCopy.history.tabReceipts}</h1>
      {body}
    </PortalPage>
  );
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/HistoryPages.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน 5 เคส · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 14: หน้า `/contract/warranty` — เคสของฉัน + ประกันของฉัน (กระดาน 11)

**Files:**
- Create: `apps/web-shop/src/components/contract/AfterSalesCaseCard.tsx`
- Create: `apps/web-shop/src/pages/contract/WarrantyPage.tsx` + `WarrantyPage.test.tsx`

**Interfaces:**
- Consumes: `afterSalesStageTone` · `afterSalesOutcomeLabel` · `LiffAfterSalesCase` (`@installment/shared`, Task 2) · Task 4 · Task 6 (`useShopContracts` · `useShopAfterSalesCases`) · Task 7 (`DeviceHelp`) · Task 9 (`DeviceWarrantyCard` compact)
- Produces: `AfterSalesCaseCard({ item }: { item: LiffAfterSalesCase })` · `WarrantyPage` (default) — เคสมาก่อน (กระดาน 11) · เคส error/ไม่มี = ไม่แสดงส่วนเคส (แบบหน้า LINE) · เครื่อง = `warranty` ของทุกสัญญา + `purchases` จาก `GET contracts` (ไม่ใช้ `GET warranties`)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/pages/contract/WarrantyPage.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { afterSalesResponse, contractsResponse, purchase } from '@/test/portal-fixtures';
import { renderPortal, routeGet } from '@/test/portal-test-utils';
import WarrantyPage from './WarrantyPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

afterEach(() => {
  get.mockReset();
});

function renderWarranty() {
  return renderPortal(<WarrantyPage />, { entry: '/contract/warranty' });
}

describe('หน้า /contract/warranty (กระดาน 11)', () => {
  it('เคสของฉัน: ชื่อเครื่อง·ชนิดเคส · เลขเคส · ขั้น · ขั้นปัจจุบันมีคำอธิบาย', async () => {
    routeGet(get, {
      contracts: contractsResponse({ purchases: [purchase()] }),
      'after-sales-cases': afterSalesResponse(),
    });
    renderWarranty();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'ประกันและเคสของฉัน' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'เคสของฉัน' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'iPhone 15 128GB · ส่งซ่อม' }),
    ).toBeInTheDocument();
    expect(screen.getByText('เคส AS-20261128-0003 · อัปเดตล่าสุด 29 พ.ย. 2569')).toBeInTheDocument();
    const steps = screen.getByRole('list', { name: 'ขั้นตอน' });
    const items = within(steps).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[1]).toHaveTextContent('ส่งศูนย์บริการ 29 พ.ย. 69');
    expect(screen.getByText('สาขาลพบุรี · ค่าใช้จ่าย: ไม่มีค่าใช้จ่าย (อยู่ในประกัน)')).toBeInTheDocument();
  });

  it('ประกันของฉัน: เครื่องผ่อน (ประกันศูนย์) + เครื่องซื้อสด (ประกันร้าน) แบบย่อ', async () => {
    routeGet(get, {
      contracts: contractsResponse({ purchases: [purchase()] }),
      'after-sales-cases': { linked: true, cases: [] },
    });
    renderWarranty();
    expect(await screen.findByRole('heading', { level: 2, name: 'ประกันของฉัน' })).toBeInTheDocument();
    for (const text of [
      'ผ่อนกับเรา (BCP2610-00123)',
      'ประกันศูนย์ ถึง 9 ส.ค. 2570',
      'ซื้อเงินสด 26 พ.ย. 2569',
      'ประกันร้าน 90 วัน ถึง 23 ก.พ. 2570',
      '7 วันแรกเปลี่ยนเครื่องได้ หลังจากนั้นซ่อม',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.queryByRole('heading', { name: 'เคสของฉัน' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '095-567-8887' })).toHaveAttribute('href', 'tel:+66955678887');
  });

  it('โหลดเคสไม่ได้ = ไม่แสดงส่วนเคส (ประกันยังแสดง)', async () => {
    routeGet(get, {
      contracts: contractsResponse(),
      'after-sales-cases': httpError(503),
    });
    renderWarranty();
    expect(await screen.findByText('ผ่อนกับเรา (BCP2610-00123)')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'เคสของฉัน' })).not.toBeInTheDocument();
  });

  it('ไม่มีเครื่องเลย', async () => {
    routeGet(get, {
      contracts: contractsResponse({ contracts: [], purchases: [] }),
      'after-sales-cases': { linked: true, cases: [] },
    });
    renderWarranty();
    expect(await screen.findByText('ยังไม่มีเครื่องที่ซื้อกับเรา')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/WarrantyPage.test.tsx
```

Expected: FAIL — `Failed to resolve import "./WarrantyPage"`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/components/contract/AfterSalesCaseCard.tsx`:

```tsx
import {
  afterSalesOutcomeLabel,
  afterSalesStageTone,
  type AfterSalesStageTone,
  type LiffAfterSalesCase,
} from '@installment/shared';
import { Badge, Card, CardBody } from '@/components';
import { Check } from '@/lib/icons';
import { cn } from '@/lib/utils';
import { portalCopy } from '@/lib/portal-copy';
import { formatThaiDate } from '@/lib/portal-format';

const STAGE_BADGE: Record<AfterSalesStageTone, 'warning' | 'primary' | 'default'> = {
  warning: 'warning',
  primary: 'primary',
  neutral: 'default',
};

/** การ์ดเคสหลังการขาย (ข้อมูลชุดเดียวกับหน้า LINE — ตัวสร้างของ API `liff-after-sales.service.ts`) */
export function AfterSalesCaseCard({ item }: { item: LiffAfterSalesCase }) {
  const w = portalCopy.warranty;
  return (
    <Card variant="plain">
      <CardBody className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="font-head text-base font-bold text-primary">
              {w.caseTitle(item.deviceName, afterSalesOutcomeLabel(item.outcome))}
            </h3>
            <p className="text-xs text-muted-foreground">
              {w.caseSub(item.caseNumber, formatThaiDate(item.updatedAt))}
            </p>
          </div>
          <Badge variant={STAGE_BADGE[afterSalesStageTone(item.stageLabel)]} size="md">
            {item.stageLabel}
          </Badge>
        </div>
        <ol aria-label={w.stepsLabel} className="space-y-2 border-t border-border pt-3">
          {item.steps.map((step, index) => (
            <li
              key={`${index}-${step.title}`}
              aria-current={step.state === 'now' ? 'step' : undefined}
              className="flex items-start gap-2.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  step.state === 'done' && 'bg-brand-green-dark text-white',
                  step.state === 'now' && 'bg-primary text-primary-foreground',
                  step.state === 'idle' && 'bg-muted text-muted-foreground',
                )}
              >
                {step.state === 'done' ? <Check className="size-3.5" /> : index + 1}
              </span>
              <span className="text-sm">
                <span className={step.state === 'idle' ? 'text-muted-foreground' : 'text-foreground'}>
                  {step.title}
                </span>
                {step.state === 'now' && step.hint && (
                  <span className="block text-xs text-muted-foreground">{step.hint}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">{w.caseMeta(item.branchName, item.costLine)}</p>
      </CardBody>
    </Card>
  );
}
```

`apps/web-shop/src/pages/contract/WarrantyPage.tsx`:

```tsx
import { AfterSalesCaseCard } from '@/components/contract/AfterSalesCaseCard';
import { DeviceWarrantyCard } from '@/components/contract/DeviceWarrantyCard';
import { DeviceHelp } from '@/components/contract/PortalLinks';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import { useShopAfterSalesCases, useShopContracts } from '@/hooks/useShopAccount';
import { portalCopy } from '@/lib/portal-copy';

const w = portalCopy.warranty;

/** กระดาน 11 — เคสของฉัน (เฉพาะเมื่อมีเคส) + ประกันของฉัน · เรื่องเครื่อง = เบอร์หน้าร้าน */
export default function WarrantyPage() {
  const contracts = useShopContracts();
  const cases = useShopAfterSalesCases();

  if (contracts.isPending) {
    return (
      <PortalPage title={portalCopy.titles.warranty} back heading={portalCopy.titles.warranty}>
        <PortalLoading />
      </PortalPage>
    );
  }
  if (contracts.isError) {
    return (
      <PortalPage title={portalCopy.titles.warranty} back heading={portalCopy.titles.warranty}>
        <ErrorState onRetry={() => void contracts.refetch()} />
      </PortalPage>
    );
  }

  const data = contracts.data;
  const contractDevices = data.contracts.filter((c) => c.warranty !== null);
  const caseList = cases.data?.cases ?? [];
  const hasDevices = contractDevices.length > 0 || data.purchases.length > 0;

  return (
    <PortalPage title={portalCopy.titles.warranty} back heading={portalCopy.titles.warranty}>
      {caseList.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-head text-lg font-bold text-primary">{w.casesTitle}</h2>
          {caseList.map((item) => (
            <AfterSalesCaseCard key={item.caseNumber} item={item} />
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-head text-lg font-bold text-primary">{w.devicesTitle}</h2>
        {!hasDevices && <p className="text-sm text-muted-foreground">{w.noDevices}</p>}
        {contractDevices.map((c) =>
          c.warranty ? (
            <DeviceWarrantyCard
              key={c.id}
              device={c.warranty}
              source={{ kind: 'contract', contractNumber: c.contractNumber }}
              variant="compact"
            />
          ) : null,
        )}
        {data.purchases.map((p) => (
          <DeviceWarrantyCard
            key={p.saleId}
            device={p.device}
            source={{ kind: 'purchase', saleId: p.saleId, saleType: p.saleType, purchasedAt: p.purchasedAt }}
            variant="compact"
          />
        ))}
      </section>

      <DeviceHelp />
    </PortalPage>
  );
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/WarrantyPage.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน 4 เคส · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 15: หน้า `/contract/profile` — ข้อมูลของฉัน · ออกจากระบบ · ออกจากระบบทุกเครื่อง (กระดาน 12)

**Files:**
- Create: `apps/web-shop/src/pages/contract/ProfilePage.tsx` + `ProfilePage.test.tsx`

**Interfaces:**
- Consumes: Task 4 (`maskThaiPhone` · `formatThaiDate` · `serverMessage` · copy) · Task 6 (`useShopProfile` · `useShopAccountSession` · `useLogout`) · Task 7 · `Dialog*` · `Button` (`@/components`) · `toast` (`sonner`)
- Produces: `ProfilePage` (default) — ออกจากระบบ/ทุกเครื่องสำเร็จ (รวม 401) = `navigate('/contract/verify', { replace: true })` (ไม่มี state — ไม่ใช่ "ยืนยันตัวตนอีกครั้ง")

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/pages/contract/ProfilePage.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { profileView, sessionView } from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost } from '@/test/portal-test-utils';
import { hadPortalSession, markPortalVerified } from '@/lib/portal-storage';
import ProfilePage from './ProfilePage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

function renderProfile() {
  return renderPortal(<ProfilePage />, { entry: '/contract/profile' });
}

afterEach(() => {
  get.mockReset();
  post.mockReset();
  localStorage.clear();
});

describe('หน้า /contract/profile (กระดาน 12)', () => {
  it('ชื่อ · เบอร์ซ่อนกลาง · จำเครื่องถึงวันไหน · ติดต่อสาขา', async () => {
    routeGet(get, { profile: profileView, session: sessionView });
    renderProfile();
    expect(await screen.findByRole('heading', { level: 1, name: 'ข้อมูลของฉัน' })).toBeInTheDocument();
    for (const text of [
      'ชื่อ',
      'สมหญิง ใจดี',
      'เบอร์โทร',
      '081-XXX-5678',
      'เครื่องนี้',
      'จำไว้ถึง 30 ธ.ค. 2569',
      'ใช้เมื่อเคยยืนยันในเครื่องคนอื่น หรือมือถือหาย',
    ]) {
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText(/ต้องการแก้ชื่อหรือเบอร์ ติดต่อสาขา/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute('href', 'tel:0631346356');
    expect(screen.queryByText('0812345678')).not.toBeInTheDocument();
  });

  it('ไม่ได้ติ๊กจำเครื่อง = "ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง"', async () => {
    routeGet(get, { profile: profileView, session: { ...sessionView, remember: false } });
    renderProfile();
    expect(await screen.findByText('ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง')).toBeInTheDocument();
  });

  it('ออกจากระบบ = POST logout → หน้ายืนยัน · ล้างธงเครื่องนี้', async () => {
    const user = userEvent.setup();
    markPortalVerified();
    routeGet(get, { profile: profileView, session: sessionView });
    routePost(post, { logout: { success: true } });
    renderProfile();
    await user.click(await screen.findByRole('button', { name: 'ออกจากระบบ' }));
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(post).toHaveBeenCalledWith('/api/shop/account/logout', {});
    expect(hadPortalSession()).toBe(false);
  });

  it('ออกจากระบบทุกเครื่อง = ยืนยันก่อน · ยกเลิกได้ · ยืนยัน = POST logout-all', async () => {
    const user = userEvent.setup();
    routeGet(get, { profile: profileView, session: sessionView });
    routePost(post, { 'logout-all': { success: true, revokedCount: 2 } });
    renderProfile();
    await user.click(await screen.findByRole('button', { name: 'ออกจากระบบทุกเครื่อง' }));
    const dialog = await screen.findByRole('dialog', { name: 'ออกจากระบบทุกเครื่อง?' });
    expect(dialog).toHaveTextContent(
      'ทุกเครื่องที่จำไว้ รวมเครื่องนี้ ต้องกรอกเบอร์และรหัสใหม่ก่อนดูสัญญา',
    );
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'ออกจากระบบทุกเครื่อง' }));
    await user.click(await screen.findByRole('button', { name: 'ออกทุกเครื่อง' }));
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(post).toHaveBeenCalledWith('/api/shop/account/logout-all', {});
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/ProfilePage.test.tsx
```

Expected: FAIL — `Failed to resolve import "./ProfilePage"`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/pages/contract/ProfilePage.tsx`:

```tsx
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components';
import { PhoneLink } from '@/components/contract/PortalLinks';
import { PortalLoading, PortalPage } from '@/components/contract/PortalPage';
import { ErrorState } from '@/components/states/ErrorState';
import {
  useLogout,
  useShopAccountSession,
  useShopProfile,
  type LogoutScope,
} from '@/hooks/useShopAccount';
import { LogOut } from '@/lib/icons';
import { PORTAL_PHONES, portalCopy } from '@/lib/portal-copy';
import { serverMessage } from '@/lib/portal-errors';
import { formatThaiDate, maskThaiPhone } from '@/lib/portal-format';

const f = portalCopy.profile;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 px-4 py-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold text-foreground">{value}</dd>
    </div>
  );
}

/** กระดาน 12 — ไม่มีตั้งค่าการแจ้งเตือน (คำตัดสินเจ้าของ) · แก้ชื่อ/เบอร์ = ติดต่อสาขา */
export default function ProfilePage() {
  const navigate = useNavigate();
  const profile = useShopProfile();
  const session = useShopAccountSession();
  const logout = useLogout();
  const [confirmOpen, setConfirmOpen] = useState(false);

  function runLogout(scope: LogoutScope) {
    logout.mutate(scope, {
      onSuccess: () => {
        setConfirmOpen(false);
        navigate('/contract/verify', { replace: true });
      },
      onError: (err) => toast.error(serverMessage(err)),
    });
  }

  if (profile.isPending) {
    return (
      <PortalPage title={f.title} back heading={f.title}>
        <PortalLoading />
      </PortalPage>
    );
  }
  if (profile.isError) {
    return (
      <PortalPage title={f.title} back heading={f.title}>
        <ErrorState onRetry={() => void profile.refetch()} />
      </PortalPage>
    );
  }

  const deviceValue = session.data
    ? session.data.remember
      ? f.rememberedUntil(formatThaiDate(session.data.expiresAt))
      : f.notRemembered
    : null;

  return (
    <PortalPage title={f.title} back heading={f.title}>
      <dl className="divide-y divide-border rounded-2xl border border-border bg-card">
        <Row label={f.nameRow} value={profile.data.name} />
        <Row label={f.phoneRow} value={maskThaiPhone(profile.data.phone)} />
        {deviceValue && <Row label={f.deviceRow} value={deviceValue} />}
      </dl>
      <p className="text-sm text-muted-foreground">
        {f.editLead} <PhoneLink phone={PORTAL_PHONES.finance} />
      </p>

      <div className="grid gap-3">
        <Button
          type="button"
          variant="outline"
          size="lg"
          fullWidth
          loading={logout.isPending && !confirmOpen}
          onClick={() => runLogout('this-device')}
        >
          <LogOut className="size-5" aria-hidden="true" />
          {f.logout}
        </Button>
        <div className="space-y-1">
          <Button
            type="button"
            variant="outline"
            size="lg"
            fullWidth
            className="text-destructive"
            onClick={() => setConfirmOpen(true)}
          >
            {f.logoutAll}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{f.logoutAllHint}</p>
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{f.confirmTitle}</DialogTitle>
            <DialogDescription>{f.confirmBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="destructive"
              size="lg"
              loading={logout.isPending}
              onClick={() => runLogout('all-devices')}
            >
              {f.confirmCta}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => setConfirmOpen(false)}>
              {f.cancel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PortalPage>
  );
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/pages/contract/ProfilePage.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่าน 4 เคส · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 16: ลงทะเบียนเส้นทาง + ทางเข้า (เมนู · `/login` · `/account`) + ข้อความล็อกอิน LINE ไม่พบบัญชี (กระดาน 13–14)

**Files:**
- Modify: `apps/web-shop/src/App.tsx` (import + 8 routes)
- Create: `apps/web-shop/src/App.portal-routes.test.tsx`
- Create: `apps/web-shop/src/lib/contract-menu-badge.ts` + `contract-menu-badge.test.ts` (คำตัดสินเจ้าของ 30 พ.ย. — ป้าย "ใหม่" ถึงสิ้นวัน 31 ม.ค. 2570)
- Modify: `apps/web-shop/src/components/layout/ShopHeader.tsx` (`NAV_LINKS` + สองลูปที่ render)
- Modify: `apps/web-shop/src/pages/auth/LoginPage.tsx` (ต่อท้ายการ์ด)
- Modify: `apps/web-shop/src/pages/auth/LineCallbackPage.tsx` (สถานะ not-linked)
- Modify: `apps/web-shop/src/pages/account/AccountPage.tsx` (`HubItem` + `hubs`)
- Modify: `apps/web-shop/src/lib/copy.ts` (`copy.login`)
- Create: `apps/web-shop/src/pages/contract/entry-points.test.tsx`

**Interfaces:**
- Consumes: Task 7 (`PortalGate` · `PortalSuspense`) · Task 8–15 (หน้า default export) · `copy` / `shopInfo`
- Produces:
  - เส้นทาง (lazy · path ตัวอักษรตรง ๆ ให้ `tools/typography-audit` อ่านได้): `/contract` · `/contract/verify` (ไม่ผ่าน `PortalGate`) · `/contract/pay` · `/contract/early-payoff` · `/contract/history` · `/contract/receipts` · `/contract/warranty` · `/contract/profile`
  - `contract-menu-badge.ts`: `CONTRACT_MENU_BADGE_HIDDEN_FROM = '2027-02-01T00:00:00+07:00'` · `showContractMenuBadge(now: Date): boolean` (ฟังก์ชันบริสุทธิ์ — `now` ก่อนเวลานั้น = แสดง · ตรงเวลานั้นหรือหลัง = ซ่อน)
  - `copy.login`: `notLinkedDescription` (ข้อความใหม่ตามกระดาน 14) · `notLinkedPhonePrompt` · `or` · `phoneCta` · `phoneNote` (ใหม่)
  - ทางเข้าหน้าสัญญาทุกจุด = `Link reloadDocument` ไป **`/contract`** (ไม่ใช่ `/contract/verify` — `PortalGate` พาคนที่ไม่มี session ไปหน้ายืนยันเอง · คนที่จำเครื่องไว้เห็นสัญญาเลย — review M2)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/App.portal-routes.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '@/test/http-error';
import { sessionView } from '@/test/portal-fixtures';
import App from './App';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post }, setAccessToken: vi.fn(), setUnauthorizedHandler: vi.fn() }));
vi.mock('./lib/tracking', () => ({ trackPageView: vi.fn() }));
vi.mock('./components/ScrollToTop', () => ({ ScrollToTop: () => null }));
vi.mock('./pages/NotFoundPage', () => ({ default: () => <p>ไม่พบหน้า</p> }));
vi.mock('./components/consent/ConsentUi', () => ({ default: () => null }));

const PAGES = {
  VerifyPage: 'หน้า:verify',
  ContractHomePage: 'หน้า:home',
  PayPage: 'หน้า:pay',
  EarlyPayoffPage: 'หน้า:payoff',
  HistoryPage: 'หน้า:history',
  ReceiptsPage: 'หน้า:receipts',
  WarrantyPage: 'หน้า:warranty',
  ProfilePage: 'หน้า:profile',
} as const;
vi.mock('./pages/contract/VerifyPage', () => ({ default: () => <p>หน้า:verify</p> }));
vi.mock('./pages/contract/ContractHomePage', () => ({ default: () => <p>หน้า:home</p> }));
vi.mock('./pages/contract/PayPage', () => ({ default: () => <p>หน้า:pay</p> }));
vi.mock('./pages/contract/EarlyPayoffPage', () => ({ default: () => <p>หน้า:payoff</p> }));
vi.mock('./pages/contract/HistoryPage', () => ({ default: () => <p>หน้า:history</p> }));
vi.mock('./pages/contract/ReceiptsPage', () => ({ default: () => <p>หน้า:receipts</p> }));
vi.mock('./pages/contract/WarrantyPage', () => ({ default: () => <p>หน้า:warranty</p> }));
vi.mock('./pages/contract/ProfilePage', () => ({ default: () => <p>หน้า:profile</p> }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  get.mockReset();
});

describe('เส้นทางหน้า "สัญญาของฉัน" (CRM ก้อน 3)', () => {
  it.each([
    ['/contract', PAGES.ContractHomePage],
    ['/contract/pay', PAGES.PayPage],
    ['/contract/early-payoff', PAGES.EarlyPayoffPage],
    ['/contract/history', PAGES.HistoryPage],
    ['/contract/receipts', PAGES.ReceiptsPage],
    ['/contract/warranty', PAGES.WarrantyPage],
    ['/contract/profile', PAGES.ProfilePage],
  ])('%s ผ่านด่าน session แล้วแสดงหน้า', async (url, marker) => {
    get.mockImplementation(async (path: string) => {
      if (path === '/api/shop/account/session') return { data: sessionView };
      throw httpError(404);
    });
    renderAt(url);
    expect(await screen.findByText(marker)).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/api/shop/account/session');
  });

  it('/contract/verify ไม่ผ่านด่าน session (หน้ายืนยันถาม session เอง — เทสใน VerifyPage.test)', async () => {
    renderAt('/contract/verify');
    expect(await screen.findByText(PAGES.VerifyPage)).toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith('/api/shop/account/session');
  });

  it('ไม่มี session = ไปหน้ายืนยัน', async () => {
    get.mockImplementation(async (path: string) => {
      if (path === '/api/shop/account/session') throw httpError(401);
      throw httpError(404);
    });
    renderAt('/contract/history');
    expect(await screen.findByText(PAGES.VerifyPage)).toBeInTheDocument();
  });

  it('path อื่นใต้ /contract = ไม่พบหน้า', async () => {
    renderAt('/contract/nope');
    expect(await screen.findByText('ไม่พบหน้า')).toBeInTheDocument();
  });
});
```

`apps/web-shop/src/lib/contract-menu-badge.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTRACT_MENU_BADGE_HIDDEN_FROM, showContractMenuBadge } from './contract-menu-badge';

/** คำตัดสินเจ้าของ 30 พ.ย. 2026 — ป้าย "ใหม่" ของเมนู "สัญญาของฉัน" แสดงถึงสิ้นวัน 31 ม.ค. 2570 เวลาไทย */
describe('ป้าย "ใหม่" ของเมนู "สัญญาของฉัน"', () => {
  it('ขอบ = 00:00 น. 1 ก.พ. 2570 เวลาไทย (= 31 ม.ค. 2027 17:00 UTC)', () => {
    expect(new Date(CONTRACT_MENU_BADGE_HIDDEN_FROM).toISOString()).toBe('2027-01-31T17:00:00.000Z');
  });

  it('แสดงถึงเสี้ยววินาทีสุดท้ายของ 31 ม.ค. 2570 เวลาไทย', () => {
    expect(showContractMenuBadge(new Date('2026-12-01T10:00:00+07:00'))).toBe(true);
    expect(showContractMenuBadge(new Date('2027-01-31T23:59:59.999+07:00'))).toBe(true);
    expect(showContractMenuBadge(new Date('2027-01-31T16:59:59.999Z'))).toBe(true);
  });

  it('ซ่อนตั้งแต่ 00:00 น. 1 ก.พ. 2570 เวลาไทย', () => {
    expect(showContractMenuBadge(new Date('2027-02-01T00:00:00+07:00'))).toBe(false);
    expect(showContractMenuBadge(new Date('2027-01-31T17:00:00Z'))).toBe(false);
    expect(showContractMenuBadge(new Date('2027-06-01T09:00:00+07:00'))).toBe(false);
  });
});
```

`apps/web-shop/src/pages/contract/entry-points.test.tsx`:

```tsx
import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '@/contexts/AuthContext';
import { shopInfo } from '@/lib/copy';
import ShopHeader from '@/components/layout/ShopHeader';
import LoginPage, { LINE_LOGIN_STATE_KEY } from '@/pages/auth/LoginPage';
import LineCallbackPage from '@/pages/auth/LineCallbackPage';
import AccountPage from '@/pages/account/AccountPage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

type Auth = React.ContextType<typeof AuthContext>;
const noCustomer: Auth = { customer: null, token: null, setAuth: vi.fn(), logout: vi.fn(), hydrating: false };
const withCustomer: Auth = {
  ...noCustomer,
  customer: { id: 'c', name: 'ลูกค้า', phone: null, lineId: null, loyaltyBalance: 0 },
};

function renderWith(ui: ReactNode, url: string, auth: Auth = noCustomer) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="*" element={ui} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

/** `Link reloadDocument` ไม่ preventDefault — เบราว์เซอร์โหลดหน้าใหม่ทั้งหน้า (fireEvent คืน true เมื่อไม่ถูกยกเลิก) */
function loadsFullPage(link: HTMLElement): boolean {
  return fireEvent.click(link);
}

afterEach(() => {
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
  vi.useRealTimers();
});

describe('ทางเข้าหน้า "สัญญาของฉัน" (กระดาน 13)', () => {
  it('เมนูหลัก: "สัญญาของฉัน" + ป้าย "ใหม่" (ข้อความ ไม่ใช่ไอคอน) · โหลดหน้าใหม่ทั้งหน้า', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T10:00:00+07:00'));
    renderWith(<ShopHeader />, '/');
    const link = screen.getByRole('link', { name: 'สัญญาของฉัน ใหม่' });
    expect(link).toHaveAttribute('href', '/contract');
    expect(link.querySelector('svg, img')).toBeNull();
    expect(loadsFullPage(link)).toBe(true);
  });

  it('ตั้งแต่ 1 ก.พ. 2570 เวลาไทย เมนูไม่มีป้าย "ใหม่" (คำตัดสินเจ้าของ 30 พ.ย.)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-02-01T00:00:00+07:00'));
    renderWith(<ShopHeader />, '/');
    const link = screen.getByRole('link', { name: 'สัญญาของฉัน' });
    expect(link).toHaveAttribute('href', '/contract');
    expect(screen.queryByText('ใหม่')).not.toBeInTheDocument();
  });

  it('/login: "หรือ" + ปุ่มดูสัญญาด้วยเบอร์โทร + คำอธิบาย', async () => {
    get.mockResolvedValue({
      data: { lineLoginEnabled: true, lineLoginChannelId: '1', lineLoginRedirectUri: 'https://x.test/cb' },
    });
    renderWith(<LoginPage />, '/login');
    const link = await screen.findByRole('link', { name: 'ดูสัญญาด้วยเบอร์โทร' });
    // ไป /contract ไม่ใช่ /contract/verify — คนที่จำเครื่องไว้เห็นสัญญาเลย ไม่มีใครขอรหัสใหม่ทับ session (review M2)
    expect(link).toHaveAttribute('href', '/contract');
    expect(screen.getByText('หรือ')).toBeInTheDocument();
    expect(screen.getByText('ไม่ต้องใช้ LINE · ยืนยันด้วยรหัสทาง SMS')).toBeInTheDocument();
    expect(loadsFullPage(link)).toBe(true);
  });

  it('/account: ปุ่ม "สัญญาและค่างวด" + "ยืนยันด้วยเบอร์โทรครั้งแรก"', () => {
    renderWith(<AccountPage />, '/account', withCustomer);
    const link = screen.getByRole('link', { name: /สัญญาและค่างวด/ });
    expect(link).toHaveAttribute('href', '/contract');
    expect(link).toHaveTextContent('ยืนยันด้วยเบอร์โทรครั้งแรก');
    expect(loadsFullPage(link)).toBe(true);
  });
});

describe('ล็อกอิน LINE ไม่พบบัญชี (กระดาน 14 · คำตัดสินเจ้าของ ②)', () => {
  it('ให้ยืนยันเองในแชท LINE น้องเบส + ปุ่มดูสัญญาด้วยเบอร์โทร · ไม่ชี้ไป LINE ร้าน', async () => {
    sessionStorage.setItem(LINE_LOGIN_STATE_KEY, 'xyz');
    post.mockResolvedValue({ data: { customer: null, token: null, requiresPhoneBinding: true } });
    renderWith(<LineCallbackPage />, '/auth/line-callback?code=abc&state=xyz');
    expect(
      await screen.findByRole('heading', { name: 'ยังไม่พบบัญชีลูกค้าที่ผูกกับ LINE นี้' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'LINE นี้ยังไม่ได้ยืนยันตัวตนกับร้าน ยืนยันได้ในแชท LINE น้องเบส ส่งข้อความใดก็ได้ แล้วกด "เริ่มยืนยันตัวตน" จากนั้นกลับมาเข้าสู่ระบบอีกครั้ง',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('อยากดูสัญญาหรือค่างวดตอนนี้?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ดูสัญญาด้วยเบอร์โทร' })).toHaveAttribute(
      'href',
      '/contract',
    );
    expect(screen.getByRole('link', { name: 'กลับไปหน้าเข้าสู่ระบบ' })).toHaveAttribute('href', '/login');
    for (const link of screen.getAllByRole('link')) {
      expect(link).not.toHaveAttribute('href', shopInfo.lineUrl);
    }
    expect(screen.queryByText(/ทักไลน์แจ้งทีมงาน/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/App.portal-routes.test.tsx src/pages/contract/entry-points.test.tsx src/lib/contract-menu-badge.test.ts
```

Expected: FAIL — ไม่พบหน้า marker (เส้นทางยังไม่มี) · ไม่มีลิงก์ "สัญญาของฉัน ใหม่" / "ดูสัญญาด้วยเบอร์โทร" / "สัญญาและค่างวด" · หน้า callback ยังมีลิงก์ไป `shopInfo.lineUrl`

- [ ] **Step 3: เขียนโค้ด**

`apps/web-shop/src/lib/copy.ts` — ใน `login:` แทนบรรทัด `notLinkedDescription:` (2 บรรทัด) ด้วย:

```ts
    // คำตัดสินเจ้าของ 30 พ.ย. 2026 (กระดาน 14): ทีมงานผูก LINE ให้ไม่ได้ — ลูกค้ายืนยันเองในแชท LINE น้องเบส · ห้ามชี้ไป LINE ร้าน
    notLinkedDescription:
      'LINE นี้ยังไม่ได้ยืนยันตัวตนกับร้าน ยืนยันได้ในแชท LINE น้องเบส ส่งข้อความใดก็ได้ แล้วกด "เริ่มยืนยันตัวตน" จากนั้นกลับมาเข้าสู่ระบบอีกครั้ง',
    notLinkedPhonePrompt: 'อยากดูสัญญาหรือค่างวดตอนนี้?',
    // ทางเข้าหน้า "สัญญาของฉัน" (CRM ก้อน 3 · กระดาน 13)
    or: 'หรือ',
    phoneCta: 'ดูสัญญาด้วยเบอร์โทร',
    phoneNote: 'ไม่ต้องใช้ LINE · ยืนยันด้วยรหัสทาง SMS',
```

`apps/web-shop/src/lib/contract-menu-badge.ts`:

```ts
/**
 * CRM ก้อน 3 — ป้าย "ใหม่" ของเมนูหัวเว็บ "สัญญาของฉัน" แสดงถึงสิ้นวัน 31 ม.ค. 2570 เวลาไทย
 * (คำตัดสินเจ้าของ 30 พ.ย. 2026) · ตั้งแต่ 00:00 น. 1 ก.พ. 2570 เวลาไทยซ่อนเอง — ไม่ต้องแก้โค้ดออก
 */
export const CONTRACT_MENU_BADGE_HIDDEN_FROM = '2027-02-01T00:00:00+07:00';

const HIDDEN_FROM_MS = Date.parse(CONTRACT_MENU_BADGE_HIDDEN_FROM);

export function showContractMenuBadge(now: Date): boolean {
  return now.getTime() < HIDDEN_FROM_MS;
}
```

`apps/web-shop/src/components/layout/ShopHeader.tsx`:
- เพิ่ม import: `import { showContractMenuBadge } from '@/lib/contract-menu-badge';`
- แทน `NAV_LINKS` ด้วย:

```ts
interface NavLink {
  to: string;
  label: string;
  /** ป้ายข้อความเล็กหลังชื่อ (เมนูหลักต้องไม่มีไอคอน — navigation-icons.test) */
  badge?: string;
  /** ป้ายแสดงเมื่อไร (ไม่ระบุ = แสดงตลอด) */
  badgeShown?: (now: Date) => boolean;
  /** หน้า "สัญญาของฉัน" โหลดหน้าใหม่ทั้งหน้า — ตัวติดตามโฆษณาที่โหลดบนหน้าร้านไม่ติดไป (CRM ก้อน 3) */
  reloadDocument?: boolean;
}

const NAV_LINKS: NavLink[] = [
  { to: '/', label: 'หน้าหลัก' },
  { to: '/products', label: 'สินค้าทั้งหมด' },
  { to: '/sell', label: 'ขาย/เทิร์น iPhone' },
  { to: '/promotions', label: 'โปรโมชัน' },
  { to: '/how-it-works', label: 'วิธีผ่อน' },
  {
    to: '/contract',
    label: 'สัญญาของฉัน',
    badge: 'ใหม่',
    badgeShown: showContractMenuBadge,
    reloadDocument: true,
  },
  { to: '/contact', label: 'ติดต่อ' },
];

/** ข้อความป้ายของเมนูนี้ ณ เวลา `now` · null = ไม่แสดง */
function navBadge(link: NavLink, now: Date): string | null {
  if (!link.badge) return null;
  return !link.badgeShown || link.badgeShown(now) ? link.badge : null;
}

/** ป้ายหลังชื่อเมนู พร้อมช่องว่างจริงข้างหน้า (ชื่อที่โปรแกรมอ่านหน้าจออ่าน = "สัญญาของฉัน ใหม่") · null = ไม่แสดงอะไร */
function NavBadge({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <>
      {' '}
      <span className="inline-flex items-center rounded-full bg-promo px-1.5 py-0.5 align-middle font-head text-[0.6875rem] font-bold leading-snug text-promo-foreground">
        {text}
      </span>
    </>
  );
}
```

- บรรทัดแรกในตัวฟังก์ชันคอมโพเนนต์ `ShopHeader`: `const now = new Date();` (ป้ายตัดสินตอน render — เปิดหน้าใหม่หลังขอบก็หายเอง)
- ลูปเดสก์ท็อป (`<nav className="hidden lg:flex …">`): ใน `<Link` เพิ่ม `reloadDocument={l.reloadDocument}` และแทน `{l.label}` ด้วย `{l.label}<NavBadge text={navBadge(l, now)} />` (ป้ายใส่ช่องว่างจริงก่อนตัวเอง — ชื่อที่โปรแกรมอ่านหน้าจออ่าน = "สัญญาของฉัน ใหม่" · หมดเวลา = ไม่มีป้ายและไม่มีช่องว่าง)
- ลูปมือถือ (`<nav aria-label="เมนูหลัก" …>`): ใน `<Link` เพิ่ม `reloadDocument={l.reloadDocument}` และแทน `{l.label}` ด้วย `{l.label}<NavBadge text={navBadge(l, now)} />` (ป้ายใส่ช่องว่างจริงก่อนตัวเอง — ชื่อที่โปรแกรมอ่านหน้าจออ่าน = "สัญญาของฉัน ใหม่" · หมดเวลา = ไม่มีป้ายและไม่มีช่องว่าง)

`apps/web-shop/src/pages/auth/LoginPage.tsx`:
- import `Link` จาก `react-router` (รวมกับ `Navigate, useSearchParams`) และ `Smartphone` จาก `@/lib/icons` (รวมกับ `MessageCircle`)
- เพิ่มต่อจากปิด ternary ของการ์ด (หลัง `)}` ตัวสุดท้ายก่อน `</div>` ของ `py-10 md:py-14 max-w-md mx-auto`):

```tsx
          {!(isLoading || hydrating) && (
            <div className="mt-6 space-y-3 leading-snug">
              <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                {copy.login.or}
                <span className="h-px flex-1 bg-border" />
              </div>
              <Button asChild variant="outline" size="lg" fullWidth>
                <Link to="/contract" reloadDocument>
                  <Smartphone className="size-5" aria-hidden="true" />
                  {copy.login.phoneCta}
                </Link>
              </Button>
              <p className="text-center text-xs text-muted-foreground">{copy.login.phoneNote}</p>
            </div>
          )}
```

(เส้นคั่น "หรือ" เป็นภาพ — `aria-hidden` · เทสหา `getByText('หรือ')` ได้เพราะ getByText ไม่กรอง aria-hidden)

`apps/web-shop/src/pages/auth/LineCallbackPage.tsx`:
- import `Smartphone` แทน `MessageCircle` (`MessageCircle` ไม่ถูกใช้แล้ว) · ลบ `shopInfo` ออกจาก import ของ `@/lib/copy` (เหลือ `copy`)
- แทน `<h2 className="text-lg font-semibold">` ด้วย `<h1 className="text-lg font-semibold">` (และ `</h2>` → `</h1>` — หน้านี้ไม่มี h1)
- แทนบล็อก `{status === 'not-linked' && ( <Button asChild variant="line" …> … ทักไลน์ {shopInfo.lineHandle} … </Button> )}` ทั้งบล็อกด้วย:

```tsx
                  {status === 'not-linked' && (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-foreground leading-snug">
                        {copy.login.notLinkedPhonePrompt}
                      </p>
                      <Button asChild size="lg" fullWidth>
                        <Link to="/contract" reloadDocument>
                          <Smartphone className="size-5" aria-hidden="true" />
                          {copy.login.phoneCta}
                        </Link>
                      </Button>
                    </div>
                  )}
```

`apps/web-shop/src/pages/account/AccountPage.tsx`:
- import `FileText` จาก `@/lib/icons` (รวมกับรายการเดิม)
- `interface HubItem` เพิ่มสองช่อง:

```ts
  /** บรรทัดเล็กใต้ชื่อ */
  hint?: string;
  /** โหลดหน้าใหม่ทั้งหน้า (หน้า "สัญญาของฉัน" — CRM ก้อน 3) */
  reloadDocument?: boolean;
```

- ใน `hubs` เพิ่มเป็นรายการแรก:

```ts
    {
      to: '/contract',
      label: 'สัญญาและค่างวด',
      hint: 'ยืนยันด้วยเบอร์โทรครั้งแรก',
      icon: <FileText className="size-6" />,
      reloadDocument: true,
    },
```

- ใน branch `h.to ? (` แทน `<Link to={h.to} className="flex flex-col items-center gap-2 p-4 leading-snug">` ด้วย `<Link to={h.to} reloadDocument={h.reloadDocument} className="flex flex-col items-center gap-2 p-4 leading-snug">` และต่อจาก `<span className="text-sm font-medium text-foreground">{h.label}</span>` เพิ่ม:

```tsx
                      {h.hint && (
                        <span className="text-center text-xs text-muted-foreground">{h.hint}</span>
                      )}
```

`apps/web-shop/src/App.tsx`:
- แทน `import { useEffect } from 'react';` ด้วย `import { lazy, useEffect, type ReactNode } from 'react';`
- เพิ่ม import ใต้ `import ConsentUi from './components/consent/ConsentUi';`:

```ts
import { PortalGate, PortalSuspense } from './components/contract/PortalGate';
```

- เพิ่มต่อจาก import หน้า `NotFoundPage`:

```ts
// CRM ก้อน 3 — หน้า "สัญญาของฉัน" (lazy · ไม่ prerender · noindex · ไม่อยู่ใน sitemap/llms.txt)
const VerifyPage = lazy(() => import('./pages/contract/VerifyPage'));
const ContractHomePage = lazy(() => import('./pages/contract/ContractHomePage'));
const PayPage = lazy(() => import('./pages/contract/PayPage'));
const EarlyPayoffPage = lazy(() => import('./pages/contract/EarlyPayoffPage'));
const HistoryPage = lazy(() => import('./pages/contract/HistoryPage'));
const ReceiptsPage = lazy(() => import('./pages/contract/ReceiptsPage'));
const WarrantyPage = lazy(() => import('./pages/contract/WarrantyPage'));
const ProfilePage = lazy(() => import('./pages/contract/ProfilePage'));

/** หน้าที่ต้องมี session หน้าร้าน (cookie `__session`) */
function portal(page: ReactNode) {
  return (
    <PortalSuspense>
      <PortalGate>{page}</PortalGate>
    </PortalSuspense>
  );
}
```

- เพิ่มต่อจาก `<Route path="/auth/line-callback" element={<LineCallbackPage />} />`:

```tsx
        {/* CRM ก้อน 3 — สัญญาของฉัน: path ตัวอักษรตรง (tools/typography-audit อ่าน) · ห้ามใส่ใน sitemap/prerender/llms.txt */}
        <Route
          path="/contract/verify"
          element={
            <PortalSuspense>
              <VerifyPage />
            </PortalSuspense>
          }
        />
        <Route path="/contract" element={portal(<ContractHomePage />)} />
        <Route path="/contract/pay" element={portal(<PayPage />)} />
        <Route path="/contract/early-payoff" element={portal(<EarlyPayoffPage />)} />
        <Route path="/contract/history" element={portal(<HistoryPage />)} />
        <Route path="/contract/receipts" element={portal(<ReceiptsPage />)} />
        <Route path="/contract/warranty" element={portal(<WarrantyPage />)} />
        <Route path="/contract/profile" element={portal(<ProfilePage />)} />
```

- [ ] **Step 4: รันเทสให้ผ่าน**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/App.portal-routes.test.tsx src/pages/contract/entry-points.test.tsx src/lib/contract-menu-badge.test.ts src/pages/account/navigation-icons.test.tsx src/App.redirects.test.tsx src/App.portal-tracking.test.tsx
cd "$WT/apps/web-shop" && npx tsc --noEmit
```

Expected: ผ่านทั้งหมด (`navigation-icons` ยังผ่าน: เมนูหลักไม่มี svg · ไอคอน `FileText` ของ hub ใหม่ไม่ซ้ำรูปทรงเดิม — ถ้าเทสนั้นล้มเพราะรูปทรงซ้ำ ให้เปลี่ยนเป็น `ReceiptText`) · tsc 0 error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 17: กันหน้าสัญญาออกจาก search/sitemap/prerender + รายการเส้นทางของตัวตรวจตัวอักษร

**ตัดสินใจเชิงเทคนิค:** ใช้ `X-Robots-Tag: noindex, nofollow` (Firebase header) + `<meta name="robots" content="noindex">` (`usePageMeta`) และ **ไม่** ใส่ `Disallow: /contract` ใน robots.txt — Google อ่าน noindex ได้เฉพาะหน้าที่ crawl ได้ (หน้าถูกบล็อกใน robots ยังขึ้นเป็น URL เปล่าได้เมื่อมีลิงก์จากเมนูทุกหน้า) · หน้าเหล่านี้ไม่มีข้อมูลลูกค้าถ้าไม่มี cookie (ได้แค่หน้ากรอกเบอร์)

**Files:**
- Modify: `firebase.json` (target `shop` → `headers` เพิ่ม 2 รายการก่อน `/site.webmanifest`)
- Modify: `apps/web-shop/public/sitemap.xml` (คอมเมนต์หัวไฟล์เท่านั้น)
- Create: `apps/web-shop/src/test/contract-portal-exclusions.test.ts`
- Modify: `tools/typography-audit/routes.mjs` (`SHOP_ROUTES`)

**Interfaces:**
- Consumes: Task 16 (เส้นทางใน `App.tsx`)
- Produces: header `X-Robots-Tag: noindex, nofollow` บน `/contract` และ `/contract/**` · `SHOP_ROUTES` มี 8 เส้นทางใหม่ (`auth: false` — ตัวตรวจจะได้หน้ากรอกเบอร์เมื่อไม่มี cookie)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`apps/web-shop/src/test/contract-portal-exclusions.test.ts`:

```ts
// @vitest-environment node
// (ภายใต้ jsdom import.meta.url ไม่ใช่ file: URL — อ่านไฟล์นอก src ไม่ได้)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

interface HeaderRule {
  source: string;
  headers: Array<{ key: string; value: string }>;
}

describe('หน้า "สัญญาของฉัน" ไม่ขึ้น search / sitemap / prerender (CRM ก้อน 3)', () => {
  it('sitemap.xml · llms.txt ไม่มี /contract', () => {
    expect(read('../../public/sitemap.xml')).not.toMatch(/bestchoicephone\.com\/contract/);
    expect(read('../../public/llms.txt')).not.toMatch(/\/contract/);
  });

  it('prerender ไม่มี /contract', () => {
    expect(read('../../scripts/prerender.mjs')).not.toMatch(/['"]\/contract/);
  });

  it('Firebase ส่ง X-Robots-Tag noindex ให้ /contract และทุกหน้าย่อย', () => {
    const firebase = JSON.parse(read('../../../../firebase.json')) as {
      hosting: Array<{ target: string; headers: HeaderRule[] }>;
    };
    const shop = firebase.hosting.find((h) => h.target === 'shop');
    for (const source of ['/contract', '/contract/**']) {
      const rule = shop?.headers.find((h) => h.source === source);
      expect(rule?.headers, source).toContainEqual({
        key: 'X-Robots-Tag',
        value: 'noindex, nofollow',
      });
    }
  });

  it('robots.txt ไม่บล็อก /contract (ไม่งั้น Google อ่าน noindex ไม่ได้)', () => {
    expect(read('../../public/robots.txt')).not.toMatch(/Disallow:\s*\/contract/);
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/test/contract-portal-exclusions.test.ts
```

Expected: FAIL — เคส Firebase (`rule` เป็น `undefined`) · เคสอื่นผ่านอยู่แล้ว (ปักไว้กันถอยหลัง)

- [ ] **Step 3: แก้ไฟล์**

`firebase.json` — ใน hosting target `"shop"` → `"headers"` เพิ่มก่อน `{ "source": "/site.webmanifest", … }`:

```json
        {
          "source": "/contract",
          "headers": [
            { "key": "X-Robots-Tag", "value": "noindex, nofollow" }
          ]
        },
        {
          "source": "/contract/**",
          "headers": [
            { "key": "X-Robots-Tag", "value": "noindex, nofollow" }
          ]
        },
```

`apps/web-shop/public/sitemap.xml` — แทนสองบรรทัดคอมเมนต์ `Routes under /apply, /checkout, /orders, /account are intentionally` / `excluded — they are disallowed in robots.txt (user flows, not content).` ด้วย:

```xml
     Routes under /apply, /checkout, /orders, /account are intentionally
     excluded — they are disallowed in robots.txt (user flows, not content).
     /contract/* (สัญญาของฉัน · CRM ก้อน 3) is excluded too — noindex via
     X-Robots-Tag in firebase.json (not robots.txt, so Google can read the noindex).
```

`tools/typography-audit/routes.mjs` — ใน `SHOP_ROUTES` แทนบรรทัด `['/login'],` ด้วย:

```js
  ['/login'],
  // CRM ก้อน 3 — สัญญาของฉัน (ไม่มี cookie = หน้ากรอกเบอร์ · auth ของตัวตรวจ = ล็อกอิน LINE ไม่เกี่ยว)
  ['/contract'], ['/contract/verify'], ['/contract/pay'], ['/contract/early-payoff'],
  ['/contract/history'], ['/contract/receipts'], ['/contract/warranty'], ['/contract/profile'],
```

- [ ] **Step 4: รันเทสให้ผ่าน + ตรวจตัวตรวจตัวอักษรไม่ล้มเพิ่ม**

```bash
cd "$WT/apps/web-shop" && npx vitest run src/test/contract-portal-exclusions.test.ts src/test/robots-txt.test.ts
cd "$WT" && node -e "JSON.parse(require('fs').readFileSync('firebase.json','utf8')); console.log('firebase.json ok')"
cd "$WT" && node --input-type=module -e "
import fs from 'node:fs';
import { appPaths, shopRoutes } from './tools/typography-audit/routes.mjs';
const app = appPaths(fs.readFileSync('apps/web-shop/src/App.tsx', 'utf8')).filter((p) => p !== '*' && p !== '/auth/line-callback');
const listed = new Set(shopRoutes().map((r) => r.path));
console.log('missing', app.filter((p) => !listed.has(p)));
console.log('extra', [...listed].filter((p) => !app.includes(p)));
"
```

Expected: vitest ผ่าน · `firebase.json ok` · `missing [ '/privacy' ]` และ `extra []` (`/privacy` ขาดอยู่ก่อนงานนี้ — ไม่แก้ในงานนี้ · ไม่มีเส้น `/contract*` ใน missing) · ไม่ต้องรัน `node --test tools/typography-audit/routes.test.mjs` ให้ผ่าน (ล้มอยู่ก่อนแล้วด้วยสองเหตุเดิม — Global Constraints)

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 18: แถว "เข้าระบบหน้าร้าน" ในฟอร์มแก้ไขลูกค้าสองที่ (`apps/web` · กระดาน 15)

**ที่มา:** คำสั่งผู้คุมงาน 30 พ.ย. ข้อ 3 — API (S1 `shopAccount` · S2 revoke) อยู่ ข-1 · หน้าจออยู่ที่นี่ แบบเดียวกับแถว "LINE น้องเบส (การเงิน)" (`FinanceLineStatusRow`) · ฟอร์มสองที่: หน้าลูกค้า › แก้ไข (`EditCustomerDialog`) · หน้าสัญญา › แก้ไขข้อมูลลูกค้า (`CustomerEditModal`) — ทั้งสองเปิดได้เฉพาะ OWNER/BRANCH_MANAGER (`canEdit` / `canEditMaster`) และส่งสิทธิ์ยกเลิกผูก LINE ตัวเดียวกัน ⇒ ใช้ prop เดิม `canUnlinkFinanceLine` เป็นสิทธิ์ปุ่มนี้ด้วย (กระดาน 15: "ปุ่มยกเลิกเห็นเฉพาะเจ้าของและผู้จัดการสาขา (ทุกสาขา แบบยกเลิกผูก LINE) · บทบาทอื่นเห็นจำนวนเครื่องอย่างเดียว") · ไม่แสดงรุ่นเครื่อง/IP

**Files:**
- Create: `apps/web/src/components/customer/ShopAccessStatusRow.tsx` + `ShopAccessStatusRow.test.tsx`
- Modify: `apps/web/src/pages/CustomerDetailPage/types.ts` (`shopAccount?`)
- Modify: `apps/web/src/pages/CustomerDetailPage/components/EditCustomerDialog.tsx`
- Modify: `apps/web/src/components/contract/CustomerEditModal.tsx`
- Create: `apps/web/src/pages/CustomerDetailPage/__tests__/EditCustomerDialog.shopAccess.test.tsx`
- Create: `apps/web/src/components/contract/CustomerEditModal.shopAccess.test.tsx`

**Interfaces:**
- Consumes: S1 (`shopAccount` บน `GET /customers/:id` — ไม่มีฟิลด์ = ไม่แสดงแถว) · S2 (`POST /customers/:id/shop-account-sessions/revoke` → `{ id, revokedCount }`) · `api` / `getErrorMessage` (`@/lib/api`) · `ConfirmDialog` (`@/components/ui/ConfirmDialog`) · `THAI_MONTHS_SHORT` (`@/lib/date`) · `Smartphone` (`@/lib/icons`)
- Produces:
  - `SHOP_ACCESS_LABEL = 'เข้าระบบหน้าร้าน'`
  - `interface ShopAccountStatus { activeSessions: number; lastSeenAt: string | null }`
  - `formatShopLastSeen(iso: string): string` → `"30 พ.ย. 2569 14:20"` (เวลาไทย · วันที่อ่านไม่ได้ = `'-'`)
  - `useRevokeShopAccess(customerId: string)` — mutation · สำเร็จ = toast `ยกเลิกแล้ว {n} เครื่อง` (n = 0 → `ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่`) + invalidate `['customer', customerId]` · ผิดพลาด = toast ข้อความจาก API
  - `ShopAccessStatusRow({ customerId, shopAccount, canRevoke, labelClassName? })` — `role="group"` ชื่อ `เข้าระบบหน้าร้าน`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — ตัวแถว**

`apps/web/src/components/customer/ShopAccessStatusRow.test.tsx`:

```tsx
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import api, { getErrorMessage } from '@/lib/api';
import {
  ShopAccessStatusRow,
  formatShopLastSeen,
  type ShopAccountStatus,
} from './ShopAccessStatusRow';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const TWO: ShopAccountStatus = { activeSessions: 2, lastSeenAt: '2026-11-30T07:20:00.000Z' };

function renderRow(shopAccount: ShopAccountStatus | null | undefined, canRevoke = true) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ShopAccessStatusRow customerId="c1" shopAccount={shopAccount} canRevoke={canRevoke} />
    </QueryClientProvider>,
  );
}

const row = () => screen.getByRole('group', { name: 'เข้าระบบหน้าร้าน' });
const revokeButton = () =>
  within(row()).getByRole('button', { name: 'ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง' });

describe('formatShopLastSeen', () => {
  it('วันเดือนปี พ.ศ. + เวลาไทย (กระดาน 15)', () => {
    expect(formatShopLastSeen('2026-11-30T07:20:00.000Z')).toBe('30 พ.ย. 2569 14:20');
    expect(formatShopLastSeen('2026-12-31T17:05:00.000Z')).toBe('1 ม.ค. 2570 00:05');
    expect(formatShopLastSeen('ไม่ใช่วันที่')).toBe('-');
  });
});

/** CRM ก้อน 3 กระดาน 15 — แถว "เข้าระบบหน้าร้าน" ในฟอร์มลูกค้า */
describe('ShopAccessStatusRow', () => {
  beforeEach(() => {
    vi.mocked(api.post).mockReset().mockResolvedValue({ data: { id: 'c1', revokedCount: 2 } });
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it('มีเครื่อง + มีสิทธิ์ → จำนวน · ใช้ล่าสุด · ปุ่มยกเลิกทุกเครื่อง · ไม่มีป้าย "ใหม่"', () => {
    renderRow(TWO);
    expect(within(row()).getByText('ใช้อยู่ 2 เครื่อง')).toBeInTheDocument();
    expect(row()).toHaveTextContent('ใช้ล่าสุด 30 พ.ย. 2569 14:20 · ยืนยันด้วยเบอร์ในระบบ');
    expect(revokeButton()).toHaveAttribute('aria-haspopup', 'dialog');
    // คำตัดสินเจ้าของ 30 พ.ย. — แถวในฟอร์มพนักงานไม่มีป้าย "ใหม่" (mockup กระดาน 15 มี)
    expect(screen.queryByText('ใหม่')).not.toBeInTheDocument();
  });

  it('ยังไม่มีเวลาใช้ล่าสุด → บอกแค่วิธียืนยัน', () => {
    renderRow({ activeSessions: 1, lastSeenAt: null });
    expect(within(row()).getByText('ยืนยันด้วยเบอร์ในระบบ')).toBeInTheDocument();
    expect(row()).not.toHaveTextContent('ใช้ล่าสุด');
  });

  it('ไม่มีสิทธิ์ → เห็นจำนวนอย่างเดียว ไม่มีปุ่ม', () => {
    renderRow(TWO, false);
    expect(within(row()).getByText('ใช้อยู่ 2 เครื่อง')).toBeInTheDocument();
    expect(within(row()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('ไม่มีเครื่อง → ข้อความว่าง ไม่มีปุ่มแม้มีสิทธิ์', () => {
    renderRow({ activeSessions: 0, lastSeenAt: '2026-11-30T07:20:00.000Z' });
    expect(within(row()).getByText('ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่')).toBeInTheDocument();
    expect(within(row()).queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([undefined, null])('ไม่รู้สถานะ (%s — API รุ่นเก่า/โหลดไม่ได้) → ไม่แสดงแถว', (value) => {
    renderRow(value);
    expect(screen.queryByText('เข้าระบบหน้าร้าน')).not.toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it('กดปุ่ม → ยืนยันก่อน · "ไม่ใช่ตอนนี้" ไม่เรียก API · ยืนยัน → ยกเลิก + toast + แถวเป็นไม่มีเครื่อง', async () => {
    const user = userEvent.setup();
    renderRow(TWO);

    await user.click(revokeButton());
    const dialog = await screen.findByRole('dialog', {
      name: 'ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง?',
    });
    expect(dialog).toHaveTextContent(
      'ลูกค้าต้องยืนยันเบอร์ด้วยรหัส SMS ใหม่ก่อนดูสัญญาในหน้าร้าน · LINE น้องเบสไม่กระทบ',
    );
    await user.click(within(dialog).getByRole('button', { name: 'ไม่ใช่ตอนนี้' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.post).not.toHaveBeenCalled();

    await user.click(revokeButton());
    const again = await screen.findByRole('dialog');
    await user.click(within(again).getByRole('button', { name: 'ยกเลิกทุกเครื่อง' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith('/customers/c1/shop-account-sessions/revoke');
    expect(toast.success).toHaveBeenCalledWith('ยกเลิกแล้ว 2 เครื่อง');
    expect(within(row()).getByText('ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่')).toBeInTheDocument();
  });

  it('server ยกเลิกได้ 0 เครื่อง (มีคนยกเลิกไปก่อน) → แจ้งว่าไม่มีเครื่องอยู่', async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValue({ data: { id: 'c1', revokedCount: 0 } });
    renderRow(TWO);
    await user.click(revokeButton());
    await user.click(await screen.findByRole('button', { name: 'ยกเลิกทุกเครื่อง' }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่'),
    );
  });

  it('ผิดพลาด → toast ข้อความจาก API · หน้าต่างค้างไว้ให้ลองใหม่ · จำนวนเดิม', async () => {
    const user = userEvent.setup();
    const err = { response: { status: 403, data: { message: 'Forbidden resource' } } };
    vi.mocked(api.post).mockRejectedValue(err);
    renderRow(TWO);
    await user.click(revokeButton());
    await user.click(await screen.findByRole('button', { name: 'ยกเลิกทุกเครื่อง' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(getErrorMessage(err)));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // ระหว่างหน้าต่างเปิด Radix ซ่อนส่วนอื่นจาก role query (aria-hidden) ⇒ ตรวจด้วยข้อความ
    expect(screen.getByText('ใช้อยู่ 2 เครื่อง')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web" && npx vitest run src/components/customer/ShopAccessStatusRow.test.tsx
```

Expected: FAIL — `Failed to resolve import "./ShopAccessStatusRow"`

- [ ] **Step 3: เขียนตัวแถว**

`apps/web/src/components/customer/ShopAccessStatusRow.tsx`:

```tsx
import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Smartphone } from '@/lib/icons';
import api, { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { THAI_MONTHS_SHORT } from '@/lib/date';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

/**
 * CRM ก้อน 3 (mockup กระดาน 15) — แถว "เข้าระบบหน้าร้าน" ในฟอร์มแก้ไขลูกค้าสองที่ ต่อจากแถว LINE น้องเบส:
 * จำนวนเครื่องที่ยืนยันเบอร์ด้วยรหัส SMS ในหน้า "สัญญาของฉัน" ของเว็บร้าน (`shopAccount` จาก `GET /customers/:id`)
 * + ปุ่มยกเลิกทุกเครื่อง (OWNER/BRANCH_MANAGER ไม่จำกัดสาขา — ชุดเดียวกับปุ่มยกเลิกผูก LINE) · ไม่แสดงรุ่นเครื่อง/IP
 * · แก้เบอร์ลูกค้า = ทุกเครื่องที่ยืนยันด้วยเบอร์เดิมหลุดเอง (API) ไม่ต้องกดปุ่มนี้ · LINE น้องเบสไม่กระทบ
 */
export const SHOP_ACCESS_LABEL = 'เข้าระบบหน้าร้าน';

/** `shopAccount` ของ `GET /customers/:id` — นับแถวที่ยังใช้ได้ (ไม่ถูกยกเลิก · ไม่หมดอายุ) */
export interface ShopAccountStatus {
  activeSessions: number;
  lastSeenAt: string | null;
}

interface RevokeResult {
  id: string;
  revokedCount: number;
}

const LAST_SEEN_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "30 พ.ย. 2569 14:20" เวลาไทย (กระดาน 15 — `formatThaiDateTime` ให้รูปตัวเลข 30/11/2569) */
export function formatShopLastSeen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  const part: Record<string, string> = {};
  for (const p of LAST_SEEN_PARTS.formatToParts(date)) part[p.type] = p.value;
  const month = THAI_MONTHS_SHORT[Number(part.month) - 1];
  return `${Number(part.day)} ${month} ${Number(part.year) + 543} ${part.hour}:${part.minute}`;
}

/** ยกเลิกทุกเครื่องทันที (ไม่ต้องบันทึกฟอร์ม) — `POST /customers/:id/shop-account-sessions/revoke` */
export function useRevokeShopAccess(customerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<RevokeResult>(
        `/customers/${customerId}/shop-account-sessions/revoke`,
      );
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        data.revokedCount > 0
          ? `ยกเลิกแล้ว ${data.revokedCount} เครื่อง`
          : 'ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่',
      );
      queryClient.invalidateQueries({ queryKey: ['customer', customerId] });
    },
    onError: (err: unknown) => toast.error(getErrorMessage(err)),
  });
}

interface ShopAccessStatusRowProps {
  customerId: string;
  /** ไม่มีฟิลด์ (API ก่อน ข-1 / โหลดข้อมูลฉบับเต็มไม่ได้) = ไม่แสดงแถว — ไม่เดา */
  shopAccount: ShopAccountStatus | null | undefined;
  /** OWNER/BRANCH_MANAGER — ชุดเดียวกับปุ่มยกเลิกผูก LINE · ไม่มีสิทธิ์ = เห็นจำนวนอย่างเดียว */
  canRevoke: boolean;
  /** ให้ป้ายกำกับเข้ากับป้ายของช่องอื่นในฟอร์มนั้น */
  labelClassName?: string;
}

export function ShopAccessStatusRow({
  customerId,
  shopAccount,
  canRevoke,
  labelClassName,
}: ShopAccessStatusRowProps) {
  const labelId = useId();
  const [revokedHere, setRevokedHere] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const revoke = useRevokeShopAccess(customerId);

  if (!shopAccount) return null;
  const count = revokedHere ? 0 : shopAccount.activeSessions;

  const confirmRevoke = () => {
    revoke.mutate(undefined, {
      onSuccess: () => {
        setRevokedHere(true);
        setConfirmOpen(false);
      },
    });
  };

  return (
    <div className="col-span-full flex flex-col gap-1.5">
      {/* ไม่มีป้าย "ใหม่" ข้างชื่อแถว (คำตัดสินเจ้าของ 30 พ.ย. — mockup กระดาน 15 มี) */}
      <span id={labelId} className={cn('text-xs font-medium text-foreground', labelClassName)}>
        {SHOP_ACCESS_LABEL}
      </span>
      {count > 0 ? (
        <div
          role="group"
          aria-labelledby={labelId}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-border py-3 pl-3.5 pr-3"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-1.5 text-sm font-semibold leading-snug text-foreground">
              <Smartphone className="size-4 shrink-0" aria-hidden="true" />
              {`ใช้อยู่ ${count} เครื่อง`}
            </span>
            <span className="text-xs leading-snug text-muted-foreground">
              {shopAccount.lastSeenAt
                ? `ใช้ล่าสุด ${formatShopLastSeen(shopAccount.lastSeenAt)} · ยืนยันด้วยเบอร์ในระบบ`
                : 'ยืนยันด้วยเบอร์ในระบบ'}
            </span>
          </div>
          {canRevoke && (
            <Button
              type="button"
              variant="outline"
              size="md"
              aria-haspopup="dialog"
              className="shrink-0 border-destructive/40 text-destructive hover:text-destructive"
              onClick={() => setConfirmOpen(true)}
            >
              ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง
            </Button>
          )}
        </div>
      ) : (
        <div
          role="group"
          aria-labelledby={labelId}
          className="rounded-lg border border-border bg-muted px-3.5 py-3 text-sm leading-snug text-muted-foreground"
        >
          ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่
        </div>
      )}

      {/* closeOnConfirm=false — ปิดเองหลังสำเร็จ · ผิดพลาด = ค้างไว้ให้ลองใหม่ (แบบ FinanceLineStatusRow) */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!revoke.isPending) setConfirmOpen(open);
        }}
        title="ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง?"
        description="ลูกค้าต้องยืนยันเบอร์ด้วยรหัส SMS ใหม่ก่อนดูสัญญาในหน้าร้าน · LINE น้องเบสไม่กระทบ"
        confirmLabel="ยกเลิกทุกเครื่อง"
        cancelLabel="ไม่ใช่ตอนนี้"
        variant="destructive"
        loading={revoke.isPending}
        closeOnConfirm={false}
        onConfirm={confirmRevoke}
      />
    </div>
  );
}
```

- [ ] **Step 4: รันเทสตัวแถวให้ผ่าน**

```bash
cd "$WT/apps/web" && npx vitest run src/components/customer/ShopAccessStatusRow.test.tsx
```

Expected: ผ่าน 10 เคส (1 + 9 รวม `it.each` 2 แถว)

- [ ] **Step 5: เขียนเทสของฟอร์มทั้งสองที่ (ล้มก่อน)**

`apps/web/src/pages/CustomerDetailPage/__tests__/EditCustomerDialog.shopAccess.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import EditCustomerDialog from '../components/EditCustomerDialog';
import { detail } from './fixtures';
import type { CustomerDetail } from '../types';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function renderDialog(over: Partial<CustomerDetail> = {}, canUnlinkFinanceLine = true) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <EditCustomerDialog
        customer={detail(over)}
        open
        onClose={vi.fn()}
        canUnlinkFinanceLine={canUnlinkFinanceLine}
      />
    </QueryClientProvider>,
  );
}

/** CRM ก้อน 3 กระดาน 15 — หน้าลูกค้า › แก้ไข */
describe('EditCustomerDialog — เข้าระบบหน้าร้าน', () => {
  it('มี shopAccount → แถวต่อจาก LINE น้องเบส · OWNER/BM มีปุ่มยกเลิก', () => {
    renderDialog({
      financeLine: { verified: false, linkedAt: null },
      shopAccount: { activeSessions: 1, lastSeenAt: null },
    });
    const shop = screen.getByRole('group', { name: 'เข้าระบบหน้าร้าน' });
    expect(within(shop).getByText('ใช้อยู่ 1 เครื่อง')).toBeInTheDocument();
    expect(
      within(shop).getByRole('button', { name: 'ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง' }),
    ).toBeInTheDocument();
    const finance = screen.getByRole('group', { name: 'LINE น้องเบส (การเงิน)' });
    expect(finance.compareDocumentPosition(shop) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ไม่มีสิทธิ์ → จำนวนอย่างเดียว', () => {
    renderDialog({ shopAccount: { activeSessions: 1, lastSeenAt: null } }, false);
    const shop = screen.getByRole('group', { name: 'เข้าระบบหน้าร้าน' });
    expect(within(shop).queryByRole('button')).not.toBeInTheDocument();
  });

  it('API ก่อน ข-1 (ไม่มี shopAccount) → ไม่มีแถว', () => {
    renderDialog();
    expect(screen.queryByRole('group', { name: 'เข้าระบบหน้าร้าน' })).not.toBeInTheDocument();
  });
});
```

`apps/web/src/components/contract/CustomerEditModal.shopAccess.test.tsx`:

```tsx
import { render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '@/lib/api';
import CustomerEditModal from './CustomerEditModal';

vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const FULL = {
  id: 'c1',
  name: 'สมชาย ใจดี',
  phone: '0812345678',
  references: [],
  financeLine: { verified: true, linkedAt: '2026-10-30T03:00:00.000Z' },
  shopAccount: { activeSessions: 2, lastSeenAt: '2026-11-30T07:20:00.000Z' },
};

function renderModal(canUnlinkFinanceLine = true) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CustomerEditModal
        customerId="c1"
        customerSnapshot={{ name: 'สมชาย ใจดี', phone: '0812345678' }}
        customerBasic={{ name: 'สมชาย ใจดี', phone: '0812345678' }}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        canUnlinkFinanceLine={canUnlinkFinanceLine}
      />
    </QueryClientProvider>,
  );
}

/** CRM ก้อน 3 กระดาน 15 — หน้าสัญญา › แก้ไขข้อมูลลูกค้า */
describe('CustomerEditModal — เข้าระบบหน้าร้าน', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
  });

  it('อ่าน shopAccount จาก GET /customers/:id → จำนวน · ใช้ล่าสุด · ปุ่ม', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: FULL });
    renderModal();
    const shop = await screen.findByRole('group', { name: 'เข้าระบบหน้าร้าน' });
    expect(within(shop).getByText('ใช้อยู่ 2 เครื่อง')).toBeInTheDocument();
    expect(shop).toHaveTextContent('ใช้ล่าสุด 30 พ.ย. 2569 14:20 · ยืนยันด้วยเบอร์ในระบบ');
    expect(
      within(shop).getByRole('button', { name: 'ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง' }),
    ).toBeInTheDocument();
  });

  it('ไม่ส่งสิทธิ์ → ไม่มีปุ่ม', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: FULL });
    renderModal(false);
    const shop = await screen.findByRole('group', { name: 'เข้าระบบหน้าร้าน' });
    expect(within(shop).queryByRole('button')).not.toBeInTheDocument();
  });

  it('โหลดข้อมูลฉบับเต็มไม่ได้ → ไม่มีแถว (ไม่รู้สถานะ = ไม่เดา)', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network'));
    renderModal();
    const save = await screen.findByRole('button', { name: 'บันทึก' });
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(screen.queryByRole('group', { name: 'เข้าระบบหน้าร้าน' })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 6: รันให้เห็นว่าล้ม**

```bash
cd "$WT/apps/web" && npx vitest run src/pages/CustomerDetailPage/__tests__/EditCustomerDialog.shopAccess.test.tsx src/components/contract/CustomerEditModal.shopAccess.test.tsx
```

Expected: FAIL — ไม่พบ group `เข้าระบบหน้าร้าน` (เคส "ไม่มีแถว" ผ่านอยู่แล้ว) · tsc จะฟ้อง `shopAccount` ไม่อยู่ใน `CustomerDetail` จนกว่าจะแก้ Step 7

- [ ] **Step 7: ต่อเข้าฟอร์มทั้งสองที่**

`apps/web/src/pages/CustomerDetailPage/types.ts` — import ข้างบรรทัด `import type { FinanceLineStatus } …`:

```ts
import type { ShopAccountStatus } from '@/components/customer/ShopAccessStatusRow';
```

และใน `CustomerDetail` ต่อจาก `financeLine?: FinanceLineStatus;`:

```ts
  /** CRM ก้อน 3 — เครื่องที่เข้าระบบหน้า "สัญญาของฉัน" ของเว็บร้าน (S1 ของแผน ข-2) · API ก่อน ข-1 ไม่ส่ง */
  shopAccount?: ShopAccountStatus;
```

`apps/web/src/pages/CustomerDetailPage/components/EditCustomerDialog.tsx`:
- ต่อจาก `import { FinanceLineStatusRow } from '@/components/customer/FinanceLineStatusRow';` เพิ่ม `import { ShopAccessStatusRow } from '@/components/customer/ShopAccessStatusRow';`
- แทนคอมเมนต์ของ prop `canUnlinkFinanceLine` ด้วย `/** สิทธิ์ปุ่ม "ยกเลิกการผูก" LINE น้องเบส และ "ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง" — หน้าส่ง canEdit ตัวเดียวกับที่เปิดฟอร์มนี้ (OWNER/BRANCH_MANAGER) · ไม่ส่ง = ซ่อน */`
- ต่อจาก `<FinanceLineStatusRow customerId={customer.id} financeLine={customer.financeLine} canUnlink={canUnlinkFinanceLine} />`:

```tsx
                <ShopAccessStatusRow
                  customerId={customer.id}
                  shopAccount={customer.shopAccount}
                  canRevoke={canUnlinkFinanceLine}
                />
```

`apps/web/src/components/contract/CustomerEditModal.tsx`:
- ต่อจาก import `FinanceLineStatusRow, type FinanceLineStatus` เพิ่ม:

```tsx
import {
  ShopAccessStatusRow,
  type ShopAccountStatus,
} from '@/components/customer/ShopAccessStatusRow';
```

- แทนคอมเมนต์ของ prop `canUnlinkFinanceLine` ด้วย `/** สิทธิ์ปุ่ม "ยกเลิกการผูก" LINE น้องเบส และ "ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง" — หน้าสัญญาส่ง canEditMaster ตัวเดียวกับที่เปิดฟอร์มนี้ · ไม่ส่ง = ซ่อน */`
- ต่อจาก `const [financeLine, setFinanceLine] = useState<FinanceLineStatus | null>(null);`:

```tsx
  // CRM ก้อน 3 — เครื่องที่เข้าระบบหน้าร้าน (GET /customers/:id) · null = ไม่รู้ (ทางสำรอง/API เก่า) ⇒ ไม่แสดงแถว
  const [shopAccount, setShopAccount] = useState<ShopAccountStatus | null>(null);
```

- ต่อจาก `setFinanceLine(fc.financeLine ?? null);`: `setShopAccount(fc.shopAccount ?? null);`
- ต่อจาก `<FinanceLineStatusRow customerId={customerId} financeLine={financeLine} canUnlink={canUnlinkFinanceLine} labelClassName="font-normal text-muted-foreground" />`:

```tsx
                  <ShopAccessStatusRow
                    customerId={customerId}
                    shopAccount={shopAccount}
                    canRevoke={canUnlinkFinanceLine}
                    labelClassName="font-normal text-muted-foreground"
                  />
```

- [ ] **Step 8: รันเทสให้ผ่าน + เทสเดิมของสองฟอร์ม + ด่านตรวจทั้งโฟลเดอร์ + tsc + eslint**

```bash
cd "$WT/apps/web" && npx vitest run src/components/customer/ShopAccessStatusRow.test.tsx src/pages/CustomerDetailPage/__tests__/EditCustomerDialog.shopAccess.test.tsx src/components/contract/CustomerEditModal.shopAccess.test.tsx src/pages/CustomerDetailPage/__tests__/EditCustomerDialog.financeLine.test.tsx src/pages/CustomerDetailPage/__tests__/EditCustomerDialog.test.tsx src/components/contract/CustomerEditModal.fallback.test.tsx src/components/ui/field-guards.inventory.test.ts
cd "$WT/apps/web" && npx tsc --noEmit
cd "$WT/apps/web" && npx eslint src/components/customer/ShopAccessStatusRow.tsx src/components/customer/ShopAccessStatusRow.test.tsx src/pages/CustomerDetailPage/types.ts src/pages/CustomerDetailPage/components/EditCustomerDialog.tsx src/pages/CustomerDetailPage/__tests__/EditCustomerDialog.shopAccess.test.tsx src/components/contract/CustomerEditModal.tsx src/components/contract/CustomerEditModal.shopAccess.test.tsx
```

Expected: vitest ผ่านทุกไฟล์ (ใหม่ 16 เคส · เดิมไม่เปลี่ยน — fixture `detail()` ไม่มี `shopAccount` แถวจึงไม่โผล่ในเทสเดิม) · tsc 0 error · eslint ไม่มี error (ห้าม `npm run lint` — มี `--fix`)

- [ ] **Step 9: หยุด — ไม่ commit**

---

### Task 19: ตรวจรวมทั้งชุด + กติกาหน้าสัญญาใน `.claude/rules/frontend.md`

**Files:**
- Modify: `.claude/rules/frontend.md` (หัวข้อใหม่ท้ายไฟล์)

**Interfaces:**
- Consumes: Task 1–18 ทั้งหมด
- Produces: ผลตรวจครบชุด (ไม่มีโค้ดใหม่) · กติกาสำหรับคนแก้หน้าสัญญาครั้งต่อไป

- [ ] **Step 1: เพิ่มกติกาใน `.claude/rules/frontend.md`**

ต่อท้ายไฟล์ (หลังหัวข้อ `## Reference Files`):

```md
## หน้า "สัญญาของฉัน" ในหน้าร้าน (`apps/web-shop` `/contract*` · CRM ก้อน 3)

- prefix ของหน้าและ API อยู่ที่เดียว `apps/web-shop/src/lib/portal-paths.ts` (`isPortalPagePath` · `isPortalApiUrl`) — ห้ามเขียน `'/contract'` / `'/api/shop/account'` ซ้ำในไฟล์อื่น
- เรียก API ผ่าน `portalApi` (`lib/portal-api.ts`) + hooks `hooks/useShopAccount.ts` เท่านั้น · `lib/api.ts` ไม่แนบ `Authorization: Bearer` ของล็อกอิน LINE ให้เส้น `/api/shop/account/*` และ 401 ใต้เส้นนี้**ไม่**ทำให้ล็อกอิน LINE หลุด (พากลับ `/contract/verify` แทน)
- หน้าสัญญาไม่โหลด/ไม่ยิง GA4 · Meta Pixel และไม่ส่ง `/api/shop/track` (`analytics.ts` `onPortalPage` · `portalSeen` · `syncAnalyticsForRoute` · `RouteTracker` ใน `App.tsx`) · **ทางเข้าและทางออกเป็นการโหลดหน้าใหม่ทั้งหน้า**: เข้า = `Link reloadDocument` (ทางเข้าใหม่ต้องเป็นแบบเดียวกัน) · ออก = `syncTrackers` reload เองเมื่อ document เคยแสดงหน้าสัญญา — ห้ามโหลดตัวติดตามเข้า document ที่มี `/contract*` ในประวัติ (GA4/Meta ส่ง page view ของ URL นั้นเองตอนกดย้อนกลับ)
- ไม่มีข้อมูลลูกค้าใน URL ของหน้า — ส่งค่าระหว่างหน้าด้วย router state (`lib/portal-route-state.ts`) · storage เก็บแค่ธงเคยยืนยัน + เลขติดตามการชำระ (`lib/portal-storage.ts`) ไม่มีชื่อ/เบอร์/ยอด
- noindex = header `X-Robots-Tag` ใน `firebase.json` + meta จาก `PortalPage` · **ห้ามใส่ `Disallow: /contract` ใน robots.txt** (Google อ่าน noindex ของหน้าที่ถูกบล็อกไม่ได้) · ไม่อยู่ใน sitemap / llms.txt / prerender — ปักด้วย `src/test/contract-portal-exclusions.test.ts`
- เบอร์ของลูกค้าบนจอซ่อนกลาง `081-XXX-5678` ทุกหน้า (`maskThaiPhone` — คำตัดสินเจ้าของ 30 พ.ย.) · ป้าย "ใหม่" ของเมนูหัวเว็บหมดเองตั้งแต่ 1 ก.พ. 2570 เวลาไทย (`lib/contract-menu-badge.ts`)
- ข้อความทั้งหมดอยู่ `lib/portal-copy.ts` · เบอร์จาก `PORTAL_PHONES` ที่เดียว (รหัส/ค่างวด/ชำระ/ปิดยอด = 063-134-6356 `FINANCE_BRANCH_PHONE` · เครื่อง/ประกัน/ซ่อม = 095-567-8887) · 400 ของ `POST pay` แสดงข้อความ server ตามตัวอักษร
- สูตร/ชนิดที่หน้า LINE การเงินใช้ร่วม (แถบสถานะสัญญา · แถบเวลาประกัน · ข้อความส่วนลดปิดยอด · ยอดปิด · ป้ายใบเสร็จ · เคสหลังการขาย · เบอร์การเงิน) อยู่ `packages/shared` — แก้ที่เดียว สองหน้าได้ผลเดียวกัน
- ฝั่งพนักงาน: แถว "เข้าระบบหน้าร้าน" (`apps/web/src/components/customer/ShopAccessStatusRow.tsx`) อยู่ในฟอร์มแก้ไขลูกค้าสองที่ ต่อจากแถว LINE น้องเบส · สิทธิ์ปุ่มยกเลิก = prop เดียวกับปุ่มยกเลิกผูก LINE (`canUnlinkFinanceLine`)
```

- [ ] **Step 2: build shared + tsc ทั้งสามแพ็กเกจ**

```bash
cd "$WT" && npm run build --workspace=@installment/shared
cd "$WT/packages/shared" && npx tsc --noEmit -p tsconfig.json
cd "$WT/apps/web-shop" && npx tsc --noEmit
cd "$WT/apps/web" && npx tsc --noEmit
```

Expected: 0 error ทั้งสี่คำสั่ง · tsc ของ `apps/web` ล้ม exit 134 (heap) = รันซ้ำด้วย `NODE_OPTIONS=--max-old-space-size=6144` (เท่า CI) — ไม่ใช่ข้อผิดพลาดของงานนี้

- [ ] **Step 3: vitest ทั้งชุดที่แตะ**

```bash
cd "$WT/packages/shared" && npx vitest run
cd "$WT/apps/web-shop" && npx vitest run
cd "$WT/apps/web" && npx vitest run src/pages/liff src/lib/receipt-labels src/components/customer src/pages/CustomerDetailPage src/components/contract/CustomerEditModal src/components/ui/field-guards.inventory.test.ts
```

Expected:
- shared: ผ่านทั้งหมด
- web-shop: ผ่านทั้งหมด **ยกเว้น** `src/styles/typography-utilities.test.ts` บน Windows (เรียก `grep` — ล้มอยู่ก่อนงานนี้ · ไม่แก้) · ถ้ารันบน macOS/Linux/CI ต้องผ่านด้วย
- web: ผ่านทั้งหมด (หน้า LINE ทำงานเหมือนเดิมหลังย้ายสูตรไป shared · ฟอร์มลูกค้าสองที่ + แถวใหม่ · ด่านตรวจทั้งโฟลเดอร์)

- [ ] **Step 4: eslint เฉพาะไฟล์ `apps/web` ที่แตะ (ห้าม `npm run lint` — มี `--fix`)**

```bash
cd "$WT/apps/web" && npx eslint src/pages/liff/components/LiffJourneyCard.tsx src/pages/liff/components/LiffWarrantyCard.tsx src/pages/liff/LiffEarlyPayoff.tsx src/pages/liff/LiffPayment.tsx src/pages/liff/liff-contact.ts src/pages/liff/components/MyAfterSalesCases.tsx src/lib/receipt-labels.ts src/components/customer/ShopAccessStatusRow.tsx src/components/customer/ShopAccessStatusRow.test.tsx src/pages/CustomerDetailPage/types.ts src/pages/CustomerDetailPage/components/EditCustomerDialog.tsx src/pages/CustomerDetailPage/__tests__/EditCustomerDialog.shopAccess.test.tsx src/components/contract/CustomerEditModal.tsx src/components/contract/CustomerEditModal.shopAccess.test.tsx
```

Expected: ไม่มี error · `apps/web-shop` ไม่มีคอนฟิก ESLint (ไม่รัน)

- [ ] **Step 5: ตัวตรวจเส้นทางตัวอักษร + การไม่เก็บหน้า (ซ้ำจาก Task 17 กันถอยหลัง)**

```bash
cd "$WT" && node --input-type=module -e "
import fs from 'node:fs';
import { appPaths, shopRoutes } from './tools/typography-audit/routes.mjs';
const app = appPaths(fs.readFileSync('apps/web-shop/src/App.tsx', 'utf8')).filter((p) => p !== '*' && p !== '/auth/line-callback');
const listed = new Set(shopRoutes().map((r) => r.path));
console.log('missing', app.filter((p) => !listed.has(p)));
console.log('extra', [...listed].filter((p) => !app.includes(p)));
"
cd "$WT" && grep -rn "/contract" apps/web-shop/public/sitemap.xml apps/web-shop/public/llms.txt apps/web-shop/scripts/prerender.mjs apps/web-shop/public/robots.txt || echo "ไม่มี /contract ในไฟล์เก็บหน้า"
```

Expected: `missing [ '/privacy' ]` · `extra []` · บรรทัดเดียวจาก grep คือคอมเมนต์ใน `sitemap.xml` (`/contract/* … is excluded too`) — ไม่มี `<loc>` ของ `/contract`

- [ ] **Step 6: ตรวจว่าแตะเฉพาะไฟล์ในแผน**

```bash
cd "$WT" && git status --short
```

Expected: ไฟล์ทุกบรรทัดอยู่ในหัวข้อ File Structure (รวมไฟล์ที่ `git mv` ใน Task 1 แสดงเป็น `R`) · **ไม่มี** `apps/web-shop/src/components/index.ts` · ไม่มีไฟล์ของ ข-1 (`apps/api/**`) ที่งานนี้แก้ · ไม่มี `public/robots.txt`

- [ ] **Step 7: ตรวจด้วยตาบนเบราว์เซอร์ (ทำเมื่อ API ของ ข-1 รันอยู่ในเครื่อง — ไม่มี = ข้ามและจดไว้ในรายงาน)**

```bash
cd "$WT/apps/web-shop" && npm run dev
```

เปิด `http://localhost:5174/contract` (พอร์ตตามที่ Vite พิมพ์) แล้วตรวจทีละข้อ:
1. ไม่มี cookie → หน้ากรอกเบอร์ · ขอรหัส → ขั้นกรอกรหัสมีช่อง "จำเครื่องนี้ 30 วัน" ติ๊กไว้แล้ว
2. DevTools › Network ทั้งช่วง `/contract*`: **ไม่มี** `googletagmanager.com` · `connect.facebook.net` · `/api/shop/track` และคำขอ `/api/shop/account/*` ไม่มี header `Authorization`
3. Response header ของหน้า (หลัง deploy เท่านั้น — Vite ไม่ส่ง) มี `X-Robots-Tag: noindex, nofollow` · ใน `<head>` มี `<meta name="robots" content="noindex">`
4. URL ของทุกหน้าไม่มีเบอร์/ชื่อ/ยอด (มีได้แค่ `?ref=<UUID>` ชั่วครู่ตอนกลับจาก PaySolutions แล้วหายไป)
5. จอแคบ 375px: ไม่มีแถบเลื่อนแนวนอน · ปุ่มทุกปุ่มสูง ≥ 44px · ตัวอักษรไทยไม่ถูกตัดสระบน
6. ล็อกอิน LINE ค้างอยู่ แล้วออกจากระบบหน้าสัญญา → ยังล็อกอิน LINE อยู่ที่ `/account`

- [ ] **Step 8: หยุด — ไม่ commit** · รายงานผู้คุมงาน: ผลแต่ละ step · เคสที่ข้าม (Step 7 ถ้าไม่มี API) · ความล้มเหลวที่มีอยู่ก่อนงานนี้ (`typography-utilities` บน Windows · `routes.test.mjs` ข้อ `/privacy` + `/orders`)

---

## ข้อที่ต่างจากสเปก/mockup — ต้องให้เจ้าของตัดสิน

ทุกข้อด้านล่างอยู่ในโค้ดของแผนแล้ว (ทำตามค่าที่เสนอ) · เจ้าของตอบ "ไม่" ข้อใด = แก้เฉพาะจุดที่ระบุ ไม่กระทบงานอื่น · ข้อความใหม่ทุกตัวติด `// ใหม่` ใน `apps/web-shop/src/lib/portal-copy.ts`

### ก. ทำตาม mockup ไม่ได้ — ข้อจำกัดของ PaySolutions หรือข้อมูลที่ API ไม่มี

| # | mockup | ในแผน | เหตุผล |
|---|---|---|---|
| 1 | กระดาน 7 แสดง QR บนหน้าเรา + "QR ใช้ได้ถึง 15:12 น." | ปุ่ม "ชำระด้วย QR" (Task 11) พาไปหน้า QR ของ PaySolutions + บรรทัด "QR ใช้ได้ 30 นาที" · จ่ายแล้วกลับมาหน้ารอผลของเรา | PaySolutions ให้แค่ลิงก์หน้าชำระ (`paymentUrl`) ไม่ให้รูป QR · คำตอบ `POST pay` ไม่มีเวลาหมดอายุ |
| 2 | กระดาน 8 ไม่มีสถานะ "ยังไม่รู้ผล" | ถามผลทุก 3 วิ (20 ครั้ง) → 5 วิ (20) → 10 วิ (20) รวม 6 นาที แล้วขึ้น "ยังไม่ได้รับผลการชำระ" + "ถ้าชำระแล้ว ผลจะขึ้นใน "ประวัติชำระเงิน" ภายในไม่กี่นาที" + ปุ่ม "ตรวจอีกครั้ง" | กัน spinner ค้างไม่รู้จบเมื่อลูกค้าปิดหน้า QR โดยไม่จ่าย |
| 3 | กระดาน 8 "เลขอ้างอิง …" เสมอ | แสดงเฉพาะเมื่อ API ส่ง `gatewayRef` | A13 `gatewayRef` ไม่บังคับ |
| 4 | การ์ดเครื่องมีป้าย "มือสอง/เครื่องใหม่" · การ์ดซื้อสดมี "ใบขาย SL-… · สาขา …" | ตัดออกทั้งสองอย่าง | A6 (`LiffDeviceWarranty`) ไม่มีสภาพเครื่อง/เลขใบขาย/สาขา · คำว่า "มือสอง" ห้ามใน `apps/web-shop/src` (เทส `used-wording`) — ถ้าต้องการป้ายนี้ ข-1 ต้องเพิ่มฟิลด์ และใช้คำ "มือ 2" |
| 5 | กระดาน 11 เคส "รับเรื่อง {วันที่}" + วันที่ทุกขั้น | "เคส AS-… · อัปเดตล่าสุด {วันที่}" (`updatedAt`) · วันที่ของขั้นมีเฉพาะที่อยู่ในคำอธิบายของขั้นปัจจุบัน | A10 (ตัวสร้างเดียวกับหน้า LINE) ไม่มีวันรับเรื่องและวันที่รายขั้น |
| 6 | กระดาน 3 นับถอยหลังล็อกรหัสเป็นวินาที | นับจาก "อีก m นาที" × 60 | ข้อความ server ให้หน่วยนาที — เวลาบนจออาจคลาดจริงไม่เกิน 1 นาที |
| 7 | สเปก: robots ไม่ให้เก็บหน้า | `X-Robots-Tag: noindex, nofollow` (firebase.json) + meta noindex · **ไม่**ใส่ `Disallow: /contract` | หน้าที่ robots บล็อก Google อ่าน noindex ไม่ได้ แล้ว URL ยังขึ้นผลค้นหาได้จากลิงก์เมนูทุกหน้า |
| 8 | สเปก: ไม่ยิง GA4/Meta Pixel | ไม่ส่งสถิติหน้าร้านของเราเอง (`/api/shop/track`) บนหน้าสัญญาด้วย | ไม่มีข้อมูลลูกค้าหลุดไปตัวนับใดเลย · ผลคือยอดเข้าชมหน้าสัญญาไม่อยู่ในรายงานหน้าร้าน |

### ข. เพิ่มจาก mockup (mockup วาดกรณีเดียว)

| # | ในแผน | เหตุผล |
|---|---|---|
| 9 | ลูกค้ามีหลายสัญญา → แถบ "เลือกสัญญา" เหนือการ์ด (Task 10) · เปิดสัญญาแรกที่ยังผ่อนอยู่ (ACTIVE/OVERDUE/DEFAULT) ก่อน | mockup วาดสัญญาเดียว |
| 10 | สัญญาที่ไม่ใช่ ACTIVE/OVERDUE/DEFAULT: ป้าย "ผ่อนครบแล้ว" / "ปิดยอดแล้ว" / "สิ้นสุดสัญญา" · ไม่มีกล่องงวดถัดไป ไม่มีปุ่มชำระ/ปิดยอด · ค้าง = ป้าย "ค้างชำระ" | API ปฏิเสธการชำระของสถานะอื่นอยู่แล้ว (A12) |
| 11 | งวดถัดไป "วันนี้" / "เลยกำหนด n วัน" (mockup มีแค่ "อีก n วัน") · ตาราง "ย่อตาราง" คู่กับ "ดูทั้ง n งวด" | ครบทุกสถานะของวันครบกำหนด |
| 12 | หน้าปิดยอด: แถว "หักยอดชำระบางส่วน" เมื่อ > 0 (ข้อความเดียวกับหน้า LINE) · แถว "ค่าปรับค้างชำระ" แสดงเสมอแม้ 0.00 | ยอดในรายละเอียดต้องรวมกันได้เท่ายอดปิด |
| 13 | การ์ดเคสมีบรรทัด "สาขา … · ค่าใช้จ่าย: …" | หน้า LINE แสดงอยู่แล้ว (ข้อมูลชุดเดียวกัน) |
| 14 | หน้า `/contract` ของคนที่มีทั้งสัญญาและเครื่องซื้อสด แสดงสัญญา · เครื่องซื้อสดดูที่ "ประกันและเคสของฉัน" · ไม่มีสัญญาเลย = หน้า "เครื่องของฉัน" (กระดาน 5) | mockup แยกสองกรณีไว้ไม่ซ้อนกัน |
| 15 | หน้าประกันใช้หัวเรื่อง "ประกันและเคสของฉัน" และหัวข้อย่อย "เคสของฉัน" / "ประกันของฉัน" · ไม่มีเครื่องเลย = "ยังไม่มีเครื่องที่ซื้อกับเรา" | หน้าต้องมีหัวเรื่องเดียว (โปรแกรมอ่านหน้าจอ) |
| 16 | เมนูหัวเว็บ "สัญญาของฉัน" มีป้าย "ใหม่" (กระดาน 13) ถึงสิ้นวัน 31 ม.ค. 2570 เวลาไทย แล้วซ่อนเอง (`CONTRACT_MENU_BADGE_HIDDEN_FROM` · `showContractMenuBadge` — Task 16) | **เจ้าของตัดสินแล้ว 30 พ.ย.** — ไม่ต้องแก้โค้ดออก |
| 17 | ปุ่ม "ดูสัญญาด้วยเบอร์โทร" ที่ `/login` แสดงแม้ปิดล็อกอิน LINE ไว้ | ทางเข้าหน้าสัญญาไม่ขึ้นกับ LINE |
| 18 | ลิงก์ "เช็คยอดผ่อนทันที" ไปหน้า `/how-it-works` | mockup ไม่ระบุปลายทาง · เป็นหน้าคำนวณยอดผ่อนที่มีอยู่ |
| 19 | ~~หน้า "ไม่พบสัญญา" แสดงเบอร์เต็ม~~ — **ตัดแล้ว** (เจ้าของตัดสิน 30 พ.ย.: ซ่อนกลาง `081-XXX-5678` ทุกหน้าของลูกค้า รวมกระดาน 6 และขั้นกรอกรหัส — Global Constraints) | — |
| 20 | ฝั่งพนักงาน (กระดาน 15): **ไม่มีป้าย "ใหม่" ข้างชื่อแถว** (เจ้าของตัดสิน 30 พ.ย. — mockup มี) · ไม่แสดงหมายเหตุ "แก้เบอร์ลูกค้าแล้ว…" บนจอ (เป็นโน้ตของ mockup) · server ยกเลิกได้ 0 เครื่อง = toast "ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่" | — |
| 21 | ฝั่งพนักงาน: "บทบาทอื่นเห็นจำนวนอย่างเดียว" ทำไว้ในตัวแถวแล้ว แต่วันนี้ฟอร์มแก้ไขลูกค้าทั้งสองที่เปิดได้เฉพาะ OWNER/BM ⇒ บทบาทอื่นไม่เห็นแถวนี้เลย | **ถามเจ้าของ:** ต้องการให้ ผจก.การเงิน/บัญชี/พนักงานขายเห็นจำนวนที่หน้าลูกค้าด้วยไหม (ต้องเพิ่มจุดแสดงนอกฟอร์ม — ไม่อยู่ในแผนนี้) |

### ค. ข้อความใหม่ที่ mockup ไม่มี (ทั้งหมด — ให้เจ้าของอ่านทีละบรรทัด)

| ที่ | ข้อความ |
|---|---|
| ทุกหน้า | "กำลังโหลด…" (โปรแกรมอ่านหน้าจอ) · "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง" · "เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง" · "ลองถี่เกินไป รอสักครู่แล้วลองใหม่" |
| ยืนยันตัวตน | "กรุณากรอกเบอร์โทร 10 หลัก เช่น 081-234-5678" · "กรุณากรอกรหัส 6 หลัก" · "ขอรหัสใหม่" |
| ยืนยันตัวตน — **เจ้าของผ่าน 30 พ.ย.** (review m1 · แทนข้อความ mockup) | ใต้ช่องติ๊ก "จำเครื่องนี้ 30 วัน": "ถ้าไม่ติ๊ก ระบบจะออกจากระบบให้ภายใน 12 ชั่วโมง · ใช้เครื่องคนอื่น กด "ออกจากระบบ" ทุกครั้ง" — แทน "ไม่ต้องกรอกรหัสใหม่บนเครื่องนี้ 30 วัน · ใช้เครื่องคนอื่นให้เอาติ๊กออก แล้วระบบจะออกจากระบบเมื่อปิดเบราว์เซอร์" เพราะ Chrome Android / Safari iOS คืน cookie หลังปิดแท็บได้ และ session ที่ไม่ติ๊กอยู่ฝั่ง API 12 ชม. (คำสัญญา "ปิดแล้วออก" ไม่จริงบนมือถือ — เครื่องยืม/ใช้ร่วม) |
| สัญญาของฉัน | "เลือกสัญญา" · ป้าย "ค้างชำระ" / "ผ่อนครบแล้ว" / "ปิดยอดแล้ว" / "สิ้นสุดสัญญา" · "สถานะของสัญญา" (โปรแกรมอ่านหน้าจอ) · "วันนี้" · "เลยกำหนด n วัน" · "ย่อตาราง" |
| เครื่อง/ประกัน | "ซื้อผ่านไฟแนนซ์ {วันที่}" · "ประกันร้าน: 7 วันแรกเปลี่ยนเครื่องได้ถึง {วันที่} หลังจากนั้นซ่อม" (โปรแกรมอ่านหน้าจอ) · "ปิด" (หน้าต่างเงื่อนไขประกัน) · "ยังไม่มีเครื่องที่ซื้อกับเรา" · "เคส {เลข} · อัปเดตล่าสุด {วันที่}" |
| ชำระ | "ชำระด้วย QR" · "QR ใช้ได้ 30 นาที" · "กำลังเปิดหน้าชำระเงิน…" · "ไม่มีงวดค้างชำระ" · "ปิดยอดสัญญา" · "ยังไม่ได้รับผลการชำระ" · "ถ้าชำระแล้ว ผลจะขึ้นใน "ประวัติชำระเงิน" ภายในไม่กี่นาที" · "ตรวจอีกครั้ง" |
| ประวัติ/ใบเสร็จ | "เลือกหน้า" (โปรแกรมอ่านหน้าจอ) · วิธีชำระ "หักจากยอดชำระเกิน" / "บัตรที่สาขา" · "เปิดใบเสร็จ {เลข} (PDF) ในแท็บใหม่" (โปรแกรมอ่านหน้าจอ) · "ยังไม่มีไฟล์" |
| ข้อมูลของฉัน — **เจ้าของผ่าน 30 พ.ย.** (review m1) | แถว "เครื่องนี้" เมื่อไม่ได้ติ๊กจำเครื่อง: "ออกจากระบบอัตโนมัติภายใน 12 ชั่วโมง" (เดิมในแผน "ออกจากระบบเมื่อปิดเบราว์เซอร์") |
| พนักงาน | "ไม่มีเครื่องที่เข้าระบบหน้าร้านอยู่" เป็น toast เมื่อยกเลิกได้ 0 เครื่อง |

### ง. คำถามเปิดถึงผู้คุมงาน (เทียบกับ ข-1 ก่อนเริ่ม)

> **ผู้คุมงานเทียบกับ ข-1 Revision 2 แล้ว (30 พ.ย.) — ตรงทั้ง 4 ข้อ:** (1) S1 อยู่ใน ข-1 Task 10 (`shopAccount: { activeSessions, lastSeenAt }` ·
> S2 คืน `{ id, revokedCount }`) (2) `PAYMENT_LINK_DAILY_LIMIT_MESSAGE` ใน ข-1 Task 2 = ถ้อยคำเดิมทุกตัวอักษร (3) ข้อความ OTP เป็นของเดิมใน
> `verification.service.ts` (บรรทัด 457 · 471 · 815 · 918) ที่ ข-1 ไม่แก้ + `SHOP_OTP_BUDGET_EXHAUSTED` ใน ข-1 Task 4 (4) `shopContractReturnBase()`
> + `?ref=<id แถวติดตาม>` ใน ข-1 Task 8 · ข้อความด้านล่างเก็บไว้เป็นที่มา

1. **S1 `shopAccount`** บน `GET /customers/:id` (+ `/:id/detail`) ยังไม่อยู่ในข้อความแผน ข-1 ที่อ่านได้ — Task 18 อ่านฟิลด์นี้ (ไม่มี = ไม่แสดงแถว จึงไม่พังถ้ามาช้า)
2. ข้อความเพดาน QR: หน้าจอจับคำขึ้นต้น `สร้างลิงก์ชำระเงินได้สูงสุด` (`PAY_LIMIT_PREFIX`) — ข-1 เปลี่ยนถ้อยคำ = แก้ค่าคงที่นี้ (ไม่ตรง = ขึ้นข้อความ server ธรรมดา ไม่ใช่กล่อง "สร้าง QR ครบจำนวนแล้ว")
3. หน้าจออ่านตัวเลขจากข้อความ A1/A2 (วินาทีรอ · นาทีล็อก · ครั้งที่เหลือ) และใช้ `code: 'SHOP_OTP_BUDGET_EXHAUSTED'` — ข-1 ต้องคงถ้อยคำ/รหัสตามตาราง Assumed API contract
4. return URL ของ PaySolutions ต้องเป็น `/contract?ref=<trackingId>` และ `trackingId` เป็น UUID (Task 10 ตรวจรูป UUID ก่อนส่งต่อ)
