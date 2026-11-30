# CRM ก้อน 3 · PR ข-1 — API ของหน้าร้าน: ยืนยันตัวตนด้วยรหัส SMS + บริการลูกค้าเหมือนหน้า LINE Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

## Revision 2 (review fixes) — 30 พ.ย. 2026

ตามผลตรวจ `.superpowers/sdd/handoff/crm3-b1-plan-review.md` + คำตัดสินของผู้คุมงาน · งานเพิ่มจาก 11 เป็น **12** (งาน e2e ใหม่เป็น Task 11 · งานเอกสาร/ตรวจทั้งชุดเลื่อนเป็น Task 12) · path ของ worktree เปลี่ยนเป็น `C:\dev\BESTCHOICE\.worktrees\crm3-portal`

| ข้อ | แก้ที่ | สรุป |
|---|---|---|
| M1 | Task 8 · ตารางข้อ 1, 5 | ค่างวดไม่สร้าง `PaymentLink` ทิ้ง — เลือกงวดด้วยคิวรีเดิม `fifoUnpaidPaymentsArgs` (ตัวเดียวกับ webhook · ไม่ถูกลบ) + `calcOutstanding` แล้วเทียบยอดบนจอก่อนเขียนแถวใด · หน้าร้าน 1 แถว/ครั้ง = 5 ครั้ง/24 ชม. · ยอดเก่า = 0 แถว · LINE ไม่เปลี่ยน (2 แถว/ครั้ง = 3 ครั้ง) · เทสทั้งสองจำนวน |
| M2 | Task 8 | ทั้งค่างวดและปิดยอด: สัญญาต้อง ACTIVE / OVERDUE / DEFAULT (`PAYOFF_ELIGIBLE_CONTRACT_STATUSES`) ก่อนเพดานและก่อนเขียนแถว · ปิดยอดใช้ข้อความเดิมของ LINE (ย้ายเป็นค่าคงที่ `PAYOFF_NOT_ELIGIBLE_MESSAGE` — ข้อความเท่าเดิม) · ค่างวดใช้**ข้อความใหม่** `SHOP_CONTRACT_NOT_PAYABLE_MESSAGE` · เทส COMPLETED + CANCELED |
| M3 | Task 3, 5, 10 · ตารางข้อ 7 | `GET /customers/:id` คืน `shopAccount: { activeSessions, lastSeenAt }` (ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ · ยังไม่หมดอายุ · phoneHash = เบอร์ปัจจุบัน) + `CUSTOMER_READ_FIELDS` + DB spec + เทส managed (Mac) · enum เพิ่ม `PHONE_CHANGED` / `CUSTOMER_DELETED` · endpoint ยกเลิก (OWNER/BM ทุกสาขา) เดิม |
| m1 | Task 4 | เทสที่ปักรายการเหตุการณ์ครบ 19 รายการ + ชื่อเทส |
| m2 | Task 4, 5, 7, 8, 11 | (a) audit จริงของออกจากระบบ/ทุกเครื่อง (b) allow-list `keysOf` ทุกคำตอบหน้าร้าน (c) ยิงพร้อมกัน: งบ k = SMS k · ลูกค้าคนเดียว ≤ 3 (d) e2e HTTP บนฐานจริง (Task 11 ใหม่) (e) งวด 1 จ่ายแล้ว → งวด 2 (f) PENDING หมดอายุยืนยันไม่ได้ |
| m3 | Task 5, 10 | guard ยกเลิกถาวรเมื่อเบอร์ไม่ตรง (`PHONE_CHANGED`) / ลูกค้าถูกลบ (`CUSTOMER_DELETED`) + audit actor `SYSTEM` หลัง commit · `CustomerWriteService.remove` ยกเลิกทุกเครื่อง ⇒ เปลี่ยนเบอร์กลับ / กู้จากถังขยะไม่ฟื้น (แก้แล้ว ไม่ใช่ความเสี่ยงคงเหลือ) |
| m4 | Task 5 | ขอรหัสด้วย cookie ACTIVE = ยกเลิกแถวนั้น (`LOGOUT` + audit `{ via: 'REVERIFY' }`) ก่อนออก cookie PENDING · ทางที่เล็กที่สุด (ไม่ต้องมี cookie ตัวที่สอง) — เหตุผลในคอมเมนต์ของโค้ด |
| m5 | Task 12 | security.md "ไม่เป็น oracle" → "ไม่บอกโดยตรง" + บรรยายช่องทางอ้อมของงบ |
| m6 | Task 6 | DI spec อ่านเส้นทางจาก metadata ของ Nest ใน AppModule — path ที่เป็น `shop/account` หรือขึ้นต้น `shop/account/` ใน controller ใดก็ตามต้องมี guard ระดับ class ถูกตัว |
| m7 | Task 5 | DB spec ใช้ `upsertSystemUser` ไม่สร้างแถวระบบแถวที่สอง |
| m8 | ก่อน deploy | ขั้นของเจ้าของ: ตรวจ `is_system_user` บน prod แบบอ่านอย่างเดียว (ไม่ได้รัน) |
| m9 | Task 12 | ข้อยกเว้น "ตารางผสม" ของ `shop_account_sessions` ใน database.md |
| m10 | Task 3, 6, 8, 9, ก่อน deploy | DI spec ตรวจว่า `StaffNotifyService` ถูกฉีด · `setNoStore` ไม่ทับ header ที่แรงกว่าของ middleware กลาง + เทสใช้ `toContain('no-store')` + ดาวน์โหลดเลิกตั้ง header เอง · เทส facade ส่ง `shop` ต่อ · ขั้นทดสอบ Safari ตอนกลับจาก gateway |

**ข้อความถึงลูกค้าใหม่ใน Revision 2 (เจ้าของผ่าน 30 พ.ย. 2026):** `สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา` (ชำระค่างวดของสัญญาที่ไม่อยู่ในสถานะ ACTIVE/OVERDUE/DEFAULT) · ข้อความอื่นของรอบนี้เป็นข้อความเดิม

**ส่วนที่ต้องรันบน Mac:** `employee-access/access-party-queries.integration.spec.ts` (ตัวเลข 9→10 · 15→16 + เทส managed `shopAccount` ใหม่) และ `employee-access/*.integration.spec.ts` ทั้งหมด

**Goal:** ลูกค้าเปิดหน้าร้านโดยไม่ต้องล็อกอิน LINE ยืนยันตัวตนด้วยเบอร์ + รหัส SMS แล้วดูสัญญา ประวัติชำระ ใบเสร็จ ประกัน เคสหลังการขาย ยอดปิด และชำระค่างวด/ปิดยอดผ่าน PaySolutions ได้ด้วย cookie `__session` — โดย LINE ทำงานเหมือนเดิมทุกอย่าง (ยกเว้นการเลือกลูกค้าเมื่อเบอร์ซ้ำที่ตั้งใจเปลี่ยน)

**Architecture:** แกนกลาง `CustomerPortalService` (รับรหัสลูกค้า) แยกออกจาก `LiffApiService` — LINE หาลูกค้าจากแถว OTP แล้วเรียกแกน · หน้าร้านหาลูกค้าจาก session · `VerificationService` ตัวเดิมมีเจ้าของคำขอสองแบบ (LINE = lineUserId · หน้าร้าน = `shop:<id ของแถว PENDING>`) ใช้ตัวสร้างรหัส การกิน attempt แถวหลอก และเวลาตอบขั้นต่ำร่วมกัน แต่เพดานแยก (3 รหัส/ลูกค้า/วัน + งบ SMS 100/วัน) · ตาราง `shop_account_sessions` เก็บ sha256 ของ token · `ShopAccountSessionGuard` ระดับ class ตรวจทุกคำขอ (ยังไม่ถูกยกเลิก · ยังไม่หมดอายุ · ลูกค้ายังอยู่ · เบอร์ปัจจุบันของลูกค้ายังเท่ากับเบอร์ที่ยืนยัน — สองข้อหลังไม่ผ่าน = ยกเลิก session ถาวร `CUSTOMER_DELETED` / `PHONE_CHANGED` ⇒ `revokedAt: null` = ยังใช้ได้จริง ตัวนับของพนักงานเชื่อได้)

**Tech Stack:** NestJS 11 · Express 5 · Prisma 6 · PostgreSQL · Jest (unit + DB spec บน Postgres จริง + HTTP ด้วย supertest)

สเปก: `docs/superpowers/specs/2026-11-30-crm-shop-otp-portal-design.md` ส่วนที่ 1 · 3 · 5 (เจ้าของผ่าน 30 พ.ย. 2026) · หน้าจอ (`apps/web-shop`) และปุ่มพนักงานใน `apps/web` อยู่ PR ข-2

## Global Constraints

- **commit ในเครื่องบน branch `feat/crm-shop-portal` ได้ตอนจบแต่ละงาน (เจ้าของอนุญาต 30 พ.ย. 2026 — ขั้น "หยุด — ไม่ commit" ของทุกงานให้อ่านเป็น "commit งานนี้") · ห้าม push / เปิด PR / deploy จนกว่าเจ้าของสั่งแยก**
- ทำงานใน worktree `C:\dev\BESTCHOICE\.worktrees\crm3-portal` สาขา `feat/crm-shop-portal` (bash: `/c/dev/BESTCHOICE/.worktrees/crm3-portal`) — ห้ามแตะ working tree หลัก `C:\dev\BESTCHOICE` และสำเนาเก่า `D:\BESTCHOICE APP` · Windows + Git Bash: `cd` ไป path เต็มทุกคำสั่ง
- LINE OTP ใช้งานจริงตั้งแต่ 1 ธ.ค. — คำตอบ เพดาน การล็อก และข้อความของ LINE ต้องเหมือนเดิมทุกตัวอักษร · การเปลี่ยนที่ตั้งใจมีข้อเดียว: เลือกลูกค้าเมื่อเบอร์ซ้ำแบบแน่นอน (`createdAt` เก่าก่อน แล้ว `id`)
- cookie: ชื่อ `__session` · `HttpOnly` · `Secure` · `SameSite=Strict` · `Path=/api/shop/account` · **ไม่ตั้ง `Domain`** · remember = `Max-Age` 30 วัน · ไม่ remember = cookie ของเบราว์เซอร์ (ไม่มี Max-Age) · แถว PENDING = 10 นาที
- อายุ session: PENDING 10 นาที · ACTIVE + remember 30 วันนับจากยืนยัน (ไม่ต่ออายุ) · ACTIVE ไม่ remember 12 ชั่วโมง · `lastSeenAt` เขียนไม่เกินทุก 5 นาที
- ไม่ผ่านด่าน session ข้อใด = 401 "ยืนยันตัวตนอีกครั้ง" · ทุกคำตอบใต้ `/api/shop/account/*` มี `no-store` ใน `Cache-Control` (middleware กลางของ `/api/*` ตั้ง `no-store, no-cache, must-revalidate, private` อยู่แล้ว — `setNoStore` เป็นตาข่ายที่ไม่ทับค่านั้น · เทสตรวจด้วย `toContain('no-store')`)
- เพดานหน้าร้าน: 3 รหัส/ลูกค้า/วันไทย (แยกจาก LINE) · งบ SMS รวม 100/วันไทย (SystemConfig `shop_otp_daily_sms_budget` — ไม่มีแถว/ค่าเพี้ยน = 100) · ช่วงพัก 60 วินาทีต่อแถว PENDING · throttle `otp/request` 5 ครั้ง/นาที (กันยิงรัว ไม่ใช่ตัวคุมความปลอดภัย)
- งบหมด = 429 `{ code: 'SHOP_OTP_BUDGET_EXHAUSTED', message: 'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา' }` ทุกเบอร์ (ตัดสินก่อนค้นเบอร์) · ถึง 80% = Sentry warning + `StaffNotifyService.notify('shop.otp_budget', …)` วันละครั้ง · ข้อความ SMS ≤ 70 ตัว
- POST ทุกเส้นใต้ `/api/shop/account/*` ผ่าน `CsrfGuard` กลาง (header `X-Requested-With: XMLHttpRequest`) — **ห้าม `@SkipCsrf()`** · ทุก controller ยกเว้น `otp/*` ใส่ `ShopAccountSessionGuard` ระดับ class · guard ไม่ตั้ง `req.user` (ตัวตนอยู่ที่ `req.shopAccount`)
- audit ฝั่งลูกค้าเขียนในนามผู้ใช้ระบบ (`isSystemUser`) + `newValue.actor = 'CUSTOMER'` + `newValue.customerId` · ไม่มีผู้ใช้ระบบ = Sentry warning ไม่ล้มคำขอ · audit เขียนหลัง commit เสมอ (`.claude/rules/database.md` หัวข้อ AuditLog)
- เงิน: `Prisma.Decimal` / `dClose` ±0.01 เท่านั้น · ไม่แตะ webhook การลงบัญชี ใบเสร็จ และข้อความ LINE แจ้งชำระสำเร็จ
- jest ของ API บนเครื่องนี้: รันจาก `apps/api` ด้วย `NODE_OPTIONS=--max-old-space-size=8192` และ `-w 2` · ตัดไฟล์ฐานข้อมูลด้วย `--testPathIgnorePatterns 'db.spec' 'integration.spec'` (ต้องใส่ทั้งสองคำ)
- DB spec: `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public"` + `--runInBand` · ทุกไฟล์ throw ใน `beforeAll` ถ้าชื่อฐานไม่ตรง `/^test_db$|_test$/` · migration: `npx prisma migrate deploy` ด้วย URL เดียวกัน
- เทส `employee-access/*.integration.spec.ts` (ระบบสิทธิ์รายคน) รันบน Mac เท่านั้น — บนเครื่องนี้แก้ตัวเลขในเทสแล้วบันทึกว่า "รอรันบน Mac"
- ห้ามรัน `npm run lint` (มี `--fix`) — ใช้ `npx eslint <ไฟล์ที่แก้>` · `tools/check-access-coverage.mjs` อ่าน path ของ Windows ผิด — ใช้ `.superpowers/sdd/surface-check.mjs` (Task 6)
- Prettier: semi · singleQuote · printWidth 100 · tabWidth 2 · ข้อความถึงผู้ใช้ภาษาไทย ชี้เฉพาะทางที่มีจริง
- ไฟล์ `.ts` ที่สร้างใหม่ทุกไฟล์: ก่อนจบงานรัน `npx prettier --write <ไฟล์>` จาก root ของ worktree (ไฟล์เดิมที่แก้ — `npx prettier --check <ไฟล์>` เท่านั้น ห้าม format ทั้งไฟล์ถ้าต่างจากเดิมนอกบรรทัดที่แก้)

---

## ข้อที่ต่างจากสเปก / ต้องให้เจ้าของตัดสิน

แผนนี้ใช้ทางที่แนะนำทุกข้อ (ทำเครื่องหมาย **[แนะนำ — ใช้ในแผน]** ในงานที่เกี่ยวข้อง) — เจ้าของกลับคำได้ก่อนเริ่มงานนั้น

| # | เรื่อง | หลักฐาน | ทางที่แนะนำ (ใช้ในแผน) |
|---|---|---|---|
| 1 | สเปกเขียนว่า `POST pay` แบบ `INSTALLMENT` "สร้างคำสั่งชำระด้วย token ของลิงก์นั้น (ทางเดียวกับหน้า `/pay/:token`)" — **ไม่จริง**: ทาง token รับเฉพาะลิงก์ `PAYOFF`/`AMOUNT` และหน้า `/pay/:token` ส่ง**เลขงวด**สำหรับลิงก์ `INSTALLMENT` | `apps/api/src/modules/paysolutions/services/paysolutions-intent.service.ts:383-393` (`amountPayLink` ปฏิเสธ purpose อื่น) · `packages/shared/src/liff-pay-intent.ts:40-41` | **Revision 2 (review M1):** ไม่สร้างลิงก์ — เลือกงวดค้างเลขน้อยสุดด้วยคิวรีเดิม `fifoUnpaidPaymentsArgs` (`paysolutions/pay-allocation.ts:14` · ตัวเดียวกับที่ webhook กระจายเงิน · ไม่ถูกลบ) → ยอดค้าง `calcOutstanding` → เทียบยอดบนจอ**ก่อนเขียนแถวใด** → `createPaymentIntent(…, installmentNo)` = ทางเดียวกับที่หน้า `/pay/:token` ทำกับลิงก์ INSTALLMENT · ด่านยอดค้างงวดของ intent ตรวจซ้ำ · ก่อนทั้งหมด: สัญญาต้อง ACTIVE / OVERDUE / DEFAULT (review M2) (Task 8) |
| 2 | ผู้ใช้ที่เขียน audit ฝั่งลูกค้า: สเปกเขียนว่า "แบบเดียวกับ webhook ชำระเงิน (ผู้ใช้ OWNER ของระบบ)" แต่ webhook ใช้ **OWNER คนแรกที่สร้าง** (คนจริง) เพราะต้องการ FK ของรายการบัญชี ไม่ใช่ผู้ใช้ระบบ | `paysolutions-webhook.service.ts:382-386` · ผู้ใช้ระบบจริงมี `isSystemUser = true` (`prisma/seeds/collections-foundation.seed.ts:16-38`) ใช้กับ cron เช่น `crm-followup.cron.ts:90-92` | เขียนในนามผู้ใช้ `isSystemUser` (เก่าสุดก่อน) — audit ของลูกค้าจะไม่ขึ้นเป็นชื่อเจ้าของร้าน (Task 5) |
| 3 | โหมดทดสอบ (`TEST_MODE_BYPASS`) ของ LINE ข้าม SMS/เพดาน/การเทียบรหัส — สเปกไม่ได้พูดถึงหน้าร้าน | `verification.service.ts:230` (requestOtp) · `:392` (verifyOtp) | หน้าร้าน**ไม่ใช้**โหมดทดสอบเลย (ส่ง SMS จริงและตรวจรหัสจริงเสมอ) — โหมดนี้เปิดได้บน UAT และการเปิด session ของหน้าร้านเข้าถึงข้อมูลสัญญาได้ทันที (Task 4) |
| 4 | ข้อความลูกค้าของทางปิดยอดชี้หน้าจอ LINE ("กลับไปดูสัญญา" · "ยังปิดยอดผ่าน LINE ไม่ได้") ซึ่งไม่มีในหน้าร้าน | `paysolutions-intent.service.ts:52-61` · `paysolutions/payoff-intent-guard.ts:52-54` · `refunds/pending-bank-refund.ts:41-42` | ข้อความชุดใหม่ของหน้าร้านที่ไม่อ้างหน้าจอ LINE (`shopPayoffAmountChangedMessage` · `openPayoffIntentShopMessage` · `PENDING_BANK_REFUND_SHOP_MESSAGE` · `shopInstallmentAmountChangedMessage`) — **เจ้าของผ่านแล้ว 30 พ.ย. 2026 (ทั้ง 4 ข้อความ)** · **ข้อความใหม่ใน Revision 2 — เจ้าของผ่านแล้ว 30 พ.ย. 2026:** `SHOP_CONTRACT_NOT_PAYABLE_MESSAGE` "สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา" (ค่างวดของสัญญาที่ไม่อยู่ในสถานะ ACTIVE/OVERDUE/DEFAULT — review M2 · ปิดยอดใช้ข้อความเดิมของ LINE "สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้") (Task 8) |
| 5 | เพดาน 5 ลิงก์/สัญญา/24 ชม.: LINE ตรวจเฉพาะ `liff/create-payment-link` และนับทุกแถว `payment_links` ของสัญญา (รวมแถวติดตาม intent) | `liff-api.controller.ts:169-172` · `liff-api.service.ts:362-370` | ย้ายเข้าแกน (`assertPaymentLinkQuota`) ใช้กับ `create-payment-link` ของ LINE และ `POST pay` ทั้งสองแบบ · **Revision 2 (review M1):** หน้าร้านเขียน 1 แถวต่อครั้ง (แถวติดตามเท่านั้น — ไม่มีลิงก์ทิ้ง) ⇒ ชำระค่างวด/ปิดยอดได้ **5 ครั้ง/24 ชม.** · ยอดบนจอเก่า (400) และสถานะสัญญาไม่ผ่าน (400) = 0 แถว · LINE **ไม่เปลี่ยน**: ลิงก์ + แถวติดตาม = 2 แถว/ครั้ง ⇒ 3 ครั้ง/24 ชม. เท่าเดิม · แถวของสองทางนับรวมกันต่อสัญญา (เทสทั้งสองจำนวนใน `shop-account-pay.db.spec.ts`) (Task 2, 8) |
| 6 | `GET session` สเปกให้คืน `{ verified, … }` | สเปกส่วนที่ 3 ตารางเส้นทาง | อยู่หลัง guard ⇒ ไม่มี session = 401 · 200 = `verified: true` เสมอ (cookie PENDING ก็ได้ 401) (Task 6) |
| 7 | แถว "เข้าระบบหน้าร้าน" ในฟอร์มแก้ไขลูกค้า (จำนวนเครื่อง + ใช้ล่าสุด) ต้องเพิ่มข้อมูลใน `GET /customers/:id` ซึ่งผ่าน projection ของระบบสิทธิ์ | สเปกส่วนที่ 1 ตาราง "ยกเลิก session" | **Revision 2: ย้ายเข้า Task 10 แล้ว (ผู้คุมงานตัดสิน — review M3)** · `GET /customers/:id` (+ `/:id/detail`) คืน `shopAccount: { activeSessions: number; lastSeenAt: string \| null }` (นับเฉพาะ ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ · ยังไม่หมดอายุ · phoneHash = เบอร์ปัจจุบัน) + `CUSTOMER_READ_FIELDS` + endpoint ยกเลิก `POST /customers/:id/shop-account-sessions/revoke` (OWNER/BM ทุกสาขา) · guard ยกเลิกถาวรเมื่อเบอร์เปลี่ยน (`PHONE_CHANGED`) / ลูกค้าถูกลบ (`CUSTOMER_DELETED`) และ `remove` ยกเลิกทุกเครื่อง ⇒ ตัวนับเชื่อได้ กู้จากถังขยะไม่ฟื้น · PR ข-2 เหลือหน้าจอ (Task 5, 10) |
| 8 | สถานะ HTTP เมื่องบ SMS หมด สเปกไม่ระบุ | — | 429 + `code: 'SHOP_OTP_BUDGET_EXHAUSTED'` (filter กลางส่ง `code` ต่อเมื่อ status < 500 — `filters/sentry-exception.filter.ts:77`) (Task 4) |
| 9 | ลบแถว PENDING จริงด้วย cron ขัดกติกา "ห้าม hard delete" | `.claude/rules/database.md` หัวข้อ Soft Delete + ข้อยกเว้น One-time tokens | ใช้ข้อยกเว้น one-time token: ลบเฉพาะแถว `PENDING` ที่หมดอายุเกิน 1 วัน · แถว `ACTIVE` ไม่ลบ · เขียน `///` ใน schema · บันทึกเป็นข้อยกเว้น "ตารางผสม" ใน `.claude/rules/database.md` (Task 3, 5, 12 — review m9) |
| 10 | งบ SMS = `0` ถือเป็น "ค่าเพี้ยน" หรือไม่ | สเปก "ไม่มีแถว/ค่าเพี้ยน = 100" | `0` = ปิดการส่งรหัสหน้าร้านโดยตั้งใจ (ทุกเบอร์ได้ข้อความงบหมด) · ค่าที่ไม่ใช่จำนวนเต็ม 0–99999 = 100 (Task 4) |
| 11 | เบอร์ของลูกค้าถูกแก้ระหว่างขอรหัสกับกรอกรหัส | สเปก "phoneHash คิดจากเบอร์ตอนยืนยัน" | ยืนยันไม่ผ่านถ้าเบอร์ตอนกรอกรหัสไม่ใช่เบอร์ที่ส่งรหัสไป ("ไม่พบข้อมูลลูกค้า" แล้วทิ้งรหัส) — รหัสพิสูจน์เบอร์เดิม ไม่ใช่เบอร์ใหม่ (Task 4) |

### การเปลี่ยนพฤติกรรมของ LINE (ทั้งหมดที่มี)

| จุด | ก่อน | หลัง | เทสที่ปัก |
|---|---|---|---|
| ค้นลูกค้าจากเบอร์ตอนขอรหัส (`issueOtpLocked`) | `findFirst` ไม่มี `orderBy` | `orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]` (**ตั้งใจ**) | `verification.service.spec.ts` + `verification-shop-otp.db.spec.ts` เคส "เบอร์ซ้ำ" |
| ข้อความ SMS | inline | `otpSmsText(otp)` — ข้อความเดิมทุกตัวอักษร | `shop-otp-policy.spec.ts` + เทส LINE เดิม |
| cooldown/ล็อก · การกิน attempt | inline | ย้ายเป็น `assertRequestAllowed` / `consumeAndMatchOtp` — ข้อความและลำดับเดิม | `verification.service.spec.ts` · `verification-otp-limits.db.spec.ts` เดิมผ่านโดยไม่แก้ |
| tag Sentry ของ SMS ล้ม | `flow: 'finance-verify'` | ค่าเดิม (`issued.flow`) | เทสเดิม |
| คำตอบ `liff/contracts` · `history` · `profile` · `receipts` · ยอดปิด | คิวรีใน service/controller | คิวรีเดียวกันย้ายเข้า `CustomerPortalService` | `customer-portal.db.spec.ts` (เทียบคำตอบ LINE = แกน) + เทส LINE เดิม |
| เพดาน 5 ลิงก์ของ `liff/create-payment-link` | ใน controller | `assertPaymentLinkQuota` ข้อความเดิม | `liff-api.controller.spec.ts` (แก้ mock) · `shop-account-pay.db.spec.ts` "เพดานของ LINE ไม่เปลี่ยน" (3 ครั้ง) |
| ข้อความ "สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้" ของ intent ปิดยอด | literal ใน `paysolutions-intent.service.ts:160` | ค่าคงที่ `PAYOFF_NOT_ELIGIBLE_MESSAGE` (ข้อความเดิมทุกตัวอักษร — หน้าร้านใช้ร่วม) | `paysolutions.gateway-payoff.db.spec.ts` เดิม |

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `apps/api/src/modules/line-oa/services/customer-portal.service.ts` (ใหม่) | แกนกลางรับรหัสลูกค้า: สัญญา · ประวัติ · โปรไฟล์ · ใบเสร็จ · ความเป็นเจ้าของ · เพดานลิงก์ · ตัวแปลงยอดปิด |
| `apps/api/src/modules/line-oa/services/customer-portal.service.spec.ts` (ใหม่) | unit ของแกน |
| `apps/api/src/modules/line-oa/__tests__/portal-fixtures.ts` (ใหม่) | ตัวสร้างแถวทดสอบที่ DB spec ใช้ร่วมกัน |
| `apps/api/src/modules/line-oa/__tests__/customer-portal.db.spec.ts` (ใหม่) | Postgres จริง: LINE = แกน · ข้ามลูกค้าไม่ได้ |
| `apps/api/src/modules/line-oa/liff-api.service.ts` · `liff-api.controller.ts` | LINE เรียกแกน (คำตอบเดิม) |
| `apps/api/src/modules/line-oa/liff-warranty.service.ts` · `liff-after-sales.service.ts` | เพิ่มตัวรับรหัสลูกค้าตรง |
| `apps/api/src/modules/line-oa/line-oa.module.ts` | provide/export แกน + export ประกัน/หลังการขาย |
| `apps/api/prisma/schema.prisma` · `apps/api/prisma/migrations/20261130120000_shop_account_sessions/migration.sql` (ใหม่) | ตาราง `shop_account_sessions` |
| `apps/api/src/cli/factory-reset-tables.ts` · `.spec.ts` | ล้างตารางใหม่ตอน factory reset |
| `apps/api/src/modules/chatbot-finance/services/shop-otp-policy.ts` (ใหม่) + `.spec.ts` | ค่าคงที่/ตัวอ่านงบ/ข้อความ SMS |
| `apps/api/src/modules/chatbot-finance/services/verification.service.ts` | เจ้าของคำขอแบบหน้าร้าน · เพดาน/งบ · เลือกลูกค้าแบบแน่นอน |
| `apps/api/src/modules/chatbot-finance/services/verification-shop-otp.db.spec.ts` (ใหม่) | Postgres จริง: เพดาน งบ แถวหลอก เบอร์ซ้ำ |
| `apps/api/src/modules/staff-notify/staff-event-catalog.ts` + เทส 2 ไฟล์ | เหตุการณ์ `shop.otp_budget` |
| `apps/api/src/modules/shop-account/*` (ใหม่ทั้งโฟลเดอร์) | session · guard · controllers · ชำระเงิน · DTO · สถานะสำหรับพนักงาน (`shop-account-status.ts` — Revision 2) · เทส (รวม e2e HTTP บนฐานจริง `shop-account.e2e.db.spec.ts` — Revision 2) |
| `apps/api/src/app.module.ts` | import `ShopAccountModule` |
| `apps/api/src/modules/paysolutions/services/paysolutions-intent.service.ts` · `paysolutions.service.ts` (+ `.spec.ts` ใหม่) · `payoff-intent-guard.ts` · `payoff-quote-snapshot.ts` | ทางหน้าร้าน (เจ้าของจากรหัสลูกค้า · return URL · ข้อความ · ค่าคงที่ข้อความสถานะปิดยอดเดิม) |
| `apps/api/src/modules/refunds/pending-bank-refund.ts` · `contracts/contract-payment.service.ts` | ข้อความลูกค้าหน้าร้านของ #24 |
| `apps/api/src/modules/sales/sales.module.ts` | export `SaleReceiptPdfService` |
| `apps/api/src/modules/customers/customers.controller.ts` · `customers.service.ts` · `services/customer-write.service.ts` · `services/customer-query.service.ts` + เทส | พนักงานยกเลิก session ทุกเครื่อง · `shopAccount` ใน `GET /customers/:id` · ลบลูกค้า = ยกเลิก session (Revision 2) |
| `apps/api/src/modules/employee-access/access-policy.manifest.json` · `access-party-boundaries.ts` · `access-party-query-plan.ts` · `access-party-queries.integration.spec.ts` | ลงทะเบียนเส้นทางใหม่ · `shopAccount` ใน `CUSTOMER_READ_FIELDS` (Revision 2) |
| `apps/api/src/modules/staff-notify/__tests__/staff-notify-rules.service.spec.ts` | รายการเหตุการณ์ครบ 19 รายการ (review m1) |
| `.superpowers/sdd/surface-check.mjs` (ไฟล์ local ที่ gitignore) | ตัวตรวจรอยประจำเส้นทางที่อ่าน path ของ Windows ถูก |
| `.claude/rules/security.md` · `.claude/rules/database.md` · `.claude/CLAUDE.md` | บันทึกกติกา (database.md — ข้อยกเว้นตารางผสมของ `shop_account_sessions` · review m9) |

---

### Task 1: แกนกลาง `CustomerPortalService` (อ่าน) + LINE เรียกแกน

**Files:**
- Create: `apps/api/src/modules/line-oa/services/customer-portal.service.ts`
- Create: `apps/api/src/modules/line-oa/services/customer-portal.service.spec.ts`
- Create: `apps/api/src/modules/line-oa/__tests__/portal-fixtures.ts`
- Create: `apps/api/src/modules/line-oa/__tests__/customer-portal.db.spec.ts`
- Modify: `apps/api/src/modules/line-oa/liff-api.service.ts` (ทั้งไฟล์ — ตามโค้ดใน Step 5)
- Modify: `apps/api/src/modules/line-oa/liff-api.controller.ts:19` (import) และ `:298-344` (`getLiffReceipts`)

**Interfaces:**
- Produces (`customer-portal.service.ts`):
  - `export interface LiffHistoryPayment` · `export interface LiffHistoryResponse` · `export interface LiffProfileResponse` (ย้ายมาจาก `liff-api.service.ts:20-22` รูปเดิม)
  - `export type CustomerReceiptRow = { id: string; receiptNumber: string; receiptType: string; amount: number; paidDate: string; paymentMethod: string | null; installmentNo: number | null; contractNumber: string; hasFile: boolean }`
  - `class CustomerPortalService { constructor(prisma: PrismaService) · getContracts(customerId): Promise<LiffContractResponse | null> · getPaymentHistory(customerId): Promise<LiffHistoryResponse | null> · getProfile(customerId): Promise<LiffProfileResponse | null> · getReceipts(customerId): Promise<CustomerReceiptRow[]> · findContractForCustomer(contractId, customerId): Promise<Contract | null> · resolveDownloadDocumentId(customerId, kind: LiffEDocumentKind, resourceId): Promise<string> · assertOwnSaleReceipt(customerId, saleId): Promise<void> }`
  - `LiffApiService` constructor `(prisma: PrismaService, @Optional() portal?: CustomerPortalService)` · เมธอดใหม่ `findCustomerReceipts(lineId): Promise<CustomerReceiptRow[] | null>`
  - `portal-fixtures.ts`: `createPortalFixture(prisma: PrismaClient, tag: string): Promise<PortalFixture>` (รูปใน Step 3)

- [ ] **Step 0: เตรียม worktree (ครั้งแรกเท่านั้น)**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal"
git status --short | head -5
npm ci
cd apps/api && npx prisma generate && npm run prisma:finance:generate && cd ../..
npm run build --workspace=@installment/shared
docker start installment-postgres
cd apps/api && DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" npx prisma migrate deploy && cd ../..
```

Expected: `git status` ว่าง (สาขา `feat/crm-shop-portal`) · `migrate deploy` บอก "All migrations have been successfully applied" หรือ "No pending migrations"

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — `customer-portal.service.spec.ts`**

```ts
import { NotFoundException } from '@nestjs/common';
import { CustomerPortalService } from './customer-portal.service';
import type { PrismaService } from '../../../prisma/prisma.service';

describe('CustomerPortalService (unit)', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  let portal: CustomerPortalService;

  beforeEach(() => {
    prisma = {
      customer: { findFirst: jest.fn() },
      contract: { findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
      receipt: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
      eDocument: { findFirst: jest.fn() },
      sale: { findFirst: jest.fn() },
      loyaltyPoint: { aggregate: jest.fn().mockResolvedValue({ _sum: { points: null } }) },
    };
    portal = new CustomerPortalService(prisma as PrismaService);
  });

  it('getReceipts: ใบของลูกค้าคนนี้ที่ไม่ยกเลิก 50 ใบล่าสุด + เลขสัญญา + hasFile', async () => {
    prisma.receipt.findMany.mockResolvedValue([
      {
        id: 'r1',
        receiptNumber: 'RT-1',
        receiptType: 'INSTALLMENT',
        amount: { toString: () => '1515.83' },
        paidDate: new Date('2026-11-01T03:00:00.000Z'),
        paymentMethod: 'CASH',
        installmentNo: 1,
        fileUrl: 'f.pdf',
        contractId: 'c1',
      },
    ]);
    prisma.contract.findMany.mockResolvedValue([{ id: 'c1', contractNumber: 'BC-1' }]);
    const rows = await portal.getReceipts('cust1');
    expect(prisma.receipt.findMany.mock.calls[0][0]).toMatchObject({
      where: { contract: { customerId: 'cust1', deletedAt: null }, isVoided: false },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    expect(rows).toEqual([
      {
        id: 'r1',
        receiptNumber: 'RT-1',
        receiptType: 'INSTALLMENT',
        amount: 1515.83,
        paidDate: '2026-11-01T03:00:00.000Z',
        paymentMethod: 'CASH',
        installmentNo: 1,
        contractNumber: 'BC-1',
        hasFile: true,
      },
    ]);
  });

  it('findContractForCustomer: ต้องเป็นของลูกค้าคนนี้และไม่ถูกลบ', async () => {
    await portal.findContractForCustomer('con1', 'cust1');
    expect(prisma.contract.findFirst).toHaveBeenCalledWith({
      where: { id: 'con1', customerId: 'cust1', deletedAt: null },
    });
  });

  it('resolveDownloadDocumentId: สัญญาของคนอื่น = 404 ไม่พบสัญญา (ไม่ค้นเอกสาร)', async () => {
    prisma.contract.findFirst.mockResolvedValue(null);
    await expect(
      portal.resolveDownloadDocumentId('cust1', 'contract-document', 'con-x'),
    ).rejects.toThrow(new NotFoundException('ไม่พบสัญญา'));
    expect(prisma.eDocument.findFirst).not.toHaveBeenCalled();
  });

  it('assertOwnSaleReceipt: ใบขายของคนอื่น = 404 ไม่พบใบเสร็จ', async () => {
    prisma.sale.findFirst.mockResolvedValue(null);
    await expect(portal.assertOwnSaleReceipt('cust1', 'sale-x')).rejects.toThrow('ไม่พบใบเสร็จ');
    expect(prisma.sale.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'sale-x',
      customerId: 'cust1',
    });
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/services/customer-portal.service.spec.ts -w 2
```

Expected: FAIL — `Cannot find module './customer-portal.service'`

- [ ] **Step 3: เขียนตัวสร้างแถวทดสอบ `__tests__/portal-fixtures.ts`**

```ts
/**
 * ตัวสร้างแถวทดสอบของหน้า "สัญญาของฉัน" (LINE + หน้าร้าน) — DB spec ของ CRM ก้อน 3 ใช้ร่วมกัน
 * เขียนแถวจริง: ผู้เรียกต้องตรวจชื่อฐานด้วย `assertTestDatabase()` ก่อน · `cleanup()` ลบตามลำดับ FK
 */
import { ContractStatus, LineChannelType, Prisma, PrismaClient, SaleType } from '@prisma/client';

const DAY = 86_400_000;
export const dec = (v: string) => new Prisma.Decimal(v);

export interface PortalFixture {
  tag: string;
  userId: string;
  branchId: string;
  customer(
    name: string,
    opts?: { phone?: string | null; withLine?: boolean },
  ): Promise<{ id: string; line: string | null }>;
  contract(
    customerId: string,
    status?: ContractStatus,
    extra?: Partial<Prisma.ContractUncheckedCreateInput>,
  ): Promise<{ id: string; contractNumber: string }>;
  installment(
    contractId: string,
    installmentNo: number,
    extra?: Partial<Prisma.PaymentUncheckedCreateInput>,
  ): Promise<string>;
  receipt(contractId: string, extra?: Partial<Prisma.ReceiptUncheckedCreateInput>): Promise<string>;
  eDocument(contractId: string, documentType: string, fileUrl: string): Promise<string>;
  sale(
    customerId: string,
    saleType: SaleType,
    extra?: Partial<Prisma.SaleUncheckedCreateInput>,
  ): Promise<string>;
  /** แถวที่สเปคสร้างเองนอกตัวช่วย (เช่น session) ต้องลบเองก่อนเรียก */
  cleanup(): Promise<void>;
}

export async function createPortalFixture(prisma: PrismaClient, tag: string): Promise<PortalFixture> {
  const ids = {
    customers: [] as string[],
    products: [] as string[],
    contracts: [] as string[],
    payments: [] as string[],
    receipts: [] as string[],
    eDocuments: [] as string[],
    sales: [] as string[],
    links: [] as string[],
  };
  const userId = (
    await prisma.user.create({
      data: { email: `${tag}@test.local`, password: 'x', name: `staff ${tag}`, role: 'OWNER' },
    })
  ).id;
  const branchId = (await prisma.branch.create({ data: { name: `${tag} สาขา` } })).id;
  let seq = 0;
  const now = Date.now();

  async function product(): Promise<string> {
    const p = await prisma.product.create({
      data: {
        name: `spec ${tag} ${++seq}`,
        brand: 'Apple',
        model: 'iPhone 13',
        storage: '128GB',
        category: 'PHONE_USED',
        costPrice: dec('10000.00'),
        branchId,
        imeiSerial: `${tag}-${seq}`,
      },
    });
    ids.products.push(p.id);
    return p.id;
  }

  return {
    tag,
    userId,
    branchId,
    async customer(name, opts = {}) {
      const c = await prisma.customer.create({
        data: { name: `ทดสอบ ${name} ${tag}`, phone: opts.phone ?? null },
      });
      ids.customers.push(c.id);
      if (opts.withLine === false) return { id: c.id, line: null };
      const line = `U${tag}-${ids.customers.length}`;
      const link = await prisma.customerLineLink.create({
        data: { customerId: c.id, lineUserId: line, channel: LineChannelType.FINANCE },
      });
      ids.links.push(link.id);
      return { id: c.id, line };
    },
    async contract(customerId, status = 'ACTIVE', extra = {}) {
      const productId = await product();
      const row = await prisma.contract.create({
        data: {
          contractNumber: `${tag}-C${++seq}`,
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
          deviceReceivedAt: new Date(now - 2 * DAY),
          shopWarrantyStartDate: new Date(now - 2 * DAY),
          shopWarrantyEndDate: new Date(now + 58 * DAY),
          ...extra,
        },
      });
      ids.contracts.push(row.id);
      return { id: row.id, contractNumber: row.contractNumber };
    },
    async installment(contractId, installmentNo, extra = {}) {
      const row = await prisma.payment.create({
        data: {
          contractId,
          installmentNo,
          dueDate: new Date(now + (installmentNo - 1) * 30 * DAY),
          amountDue: dec('1515.83'),
          status: 'PENDING',
          ...extra,
        },
      });
      ids.payments.push(row.id);
      return row.id;
    },
    async receipt(contractId, extra = {}) {
      const row = await prisma.receipt.create({
        data: {
          receiptNumber: `RT-${tag}-${++seq}`,
          contractId,
          receiptType: 'INSTALLMENT',
          payerName: 'ลูกค้า',
          receiverName: 'ร้าน',
          amount: dec('1515.83'),
          paidDate: new Date(now - DAY),
          issuedById: userId,
          ...extra,
        },
      });
      ids.receipts.push(row.id);
      return row.id;
    },
    async eDocument(contractId, documentType, fileUrl) {
      const row = await prisma.eDocument.create({
        data: { contractId, documentType, fileUrl, fileHash: `h-${tag}-${++seq}`, createdById: userId },
      });
      ids.eDocuments.push(row.id);
      return row.id;
    },
    async sale(customerId, saleType, extra = {}) {
      const productId = await product();
      const row = await prisma.sale.create({
        data: {
          saleNumber: `${tag}-S${++seq}`,
          saleType,
          customerId,
          productId,
          branchId,
          salespersonId: userId,
          sellingPrice: dec('9900.00'),
          netAmount: dec('9900.00'),
          shopWarrantyStartDate: new Date(now - 14 * DAY),
          shopWarrantyEndDate: new Date(now + 46 * DAY),
          ...extra,
        },
      });
      ids.sales.push(row.id);
      return row.id;
    },
    async cleanup() {
      await prisma.paymentLink.deleteMany({ where: { contractId: { in: ids.contracts } } });
      await prisma.receipt.deleteMany({ where: { id: { in: ids.receipts } } });
      await prisma.eDocument.deleteMany({ where: { id: { in: ids.eDocuments } } });
      await prisma.payment.deleteMany({ where: { id: { in: ids.payments } } });
      await prisma.sale.deleteMany({ where: { id: { in: ids.sales } } });
      await prisma.contract.deleteMany({ where: { id: { in: ids.contracts } } });
      await prisma.product.deleteMany({ where: { id: { in: ids.products } } });
      await prisma.customerLineLink.deleteMany({ where: { id: { in: ids.links } } });
      await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
      await prisma.branch.deleteMany({ where: { id: branchId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    },
  };
}
```

- [ ] **Step 4: เขียน DB spec ที่ล้มก่อน — `__tests__/customer-portal.db.spec.ts`**

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/line-oa/__tests__/customer-portal.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — แกน `CustomerPortalService` คืนคำตอบเดียวกับ LINE ทุกคีย์ (LINE เรียกแกน) · ลูกค้าที่ไม่มี LINE ก็อ่านได้
 * (หน้าร้าน) · ลูกค้า ก ไม่เห็นใบเสร็จ/เอกสาร/ใบขายของลูกค้า ข · เขียนแถวจริง — ฐานต้องชื่อ test_db หรือลงท้าย _test
 */
import { NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { LiffApiService } from '../liff-api.service';
import { CustomerPortalService } from '../services/customer-portal.service';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import { createPortalFixture, dec, type PortalFixture } from './portal-fixtures';
import type { PrismaService } from '../../../prisma/prisma.service';

const prisma = new PrismaClient();
const portal = new CustomerPortalService(prisma as unknown as PrismaService);
const liff = new LiffApiService(prisma as unknown as PrismaService);
const tag = `cp-${Date.now()}`;
let fx: PortalFixture;

beforeAll(async () => {
  assertTestDatabase();
  fx = await createPortalFixture(prisma, tag);
});

afterAll(async () => {
  await fx?.cleanup();
  await prisma.$disconnect();
});

it('LINE = แกน ทุกคำตอบ (สัญญา · ประวัติ · โปรไฟล์ · ใบเสร็จ)', async () => {
  const a = await fx.customer('ก', { phone: '0811111111' });
  const c = await fx.contract(a.id);
  const paid = await fx.installment(c.id, 1, {
    status: 'PAID',
    amountPaid: dec('1515.83'),
    paidDate: new Date(),
    paymentMethod: 'CASH',
  });
  await fx.installment(c.id, 2);
  await fx.receipt(c.id, { paymentId: paid, installmentNo: 1, fileUrl: `f-${tag}.pdf` });
  await fx.sale(a.id, 'CASH');

  expect(await liff.findCustomerContractsFull(a.line!)).toEqual(await portal.getContracts(a.id));
  expect(await liff.findCustomerPaymentHistory(a.line!)).toEqual(
    await portal.getPaymentHistory(a.id),
  );
  expect(await liff.findCustomerProfile(a.line!)).toEqual(await portal.getProfile(a.id));
  const receipts = await portal.getReceipts(a.id);
  expect(await liff.findCustomerReceipts(a.line!)).toEqual(receipts);
  expect(receipts).toHaveLength(1);
  expect(receipts[0]).toMatchObject({ contractNumber: c.contractNumber, hasFile: true });
  const history = await portal.getPaymentHistory(a.id);
  expect(history!.payments[0].receiptId).toBe(receipts[0].id);
});

it('ลูกค้าที่ไม่มี LINE อ่านผ่านแกนได้ · LINE ที่ไม่มีแถว OTP ได้ null', async () => {
  const b = await fx.customer('ข', { withLine: false });
  await fx.contract(b.id);
  const res = await portal.getContracts(b.id);
  expect(res!.contracts).toHaveLength(1);
  expect(await liff.findCustomerContractsFull(`U${tag}-nobody`)).toBeNull();
  expect(await liff.findCustomerReceipts(`U${tag}-nobody`)).toBeNull();
});

it('ลูกค้า ก ไม่เห็นใบเสร็จ เอกสารสัญญา และใบขายของลูกค้า ข', async () => {
  const a = await fx.customer('ค', { withLine: false });
  const b = await fx.customer('ง', { withLine: false });
  const cb = await fx.contract(b.id);
  const rb = await fx.receipt(cb.id, { fileUrl: `rb-${tag}.pdf` });
  const doc = await fx.eDocument(cb.id, 'CONTRACT', `cb-${tag}.pdf`);
  const sb = await fx.sale(b.id, 'CASH');

  expect(await portal.getReceipts(a.id)).toEqual([]);
  await expect(
    portal.resolveDownloadDocumentId(a.id, 'contract-document', cb.id),
  ).rejects.toBeInstanceOf(NotFoundException);
  await expect(portal.resolveDownloadDocumentId(a.id, 'receipt', rb)).rejects.toBeInstanceOf(
    NotFoundException,
  );
  await expect(portal.assertOwnSaleReceipt(a.id, sb)).rejects.toBeInstanceOf(NotFoundException);
  await expect(portal.resolveDownloadDocumentId(b.id, 'contract-document', cb.id)).resolves.toBe(
    doc,
  );
  await expect(portal.assertOwnSaleReceipt(b.id, sb)).resolves.toBeUndefined();
});
```

- [ ] **Step 5: เขียนแกน `customer-portal.service.ts` และให้ `liff-api.service.ts` เรียกแกน**

`apps/api/src/modules/line-oa/services/customer-portal.service.ts`:

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import type { LiffContractResponse } from '@installment/shared';
import { splitWarrantyTerms } from '@installment/shared';
import { PrismaService } from '../../../prisma/prisma.service';
import { SHOP_WARRANTY_CONTRACT_STATUSES } from '../../customers/services/customer-warranty-ending';
import { loadReceiptTerms } from '../../sales/services/receipt-terms';
import {
  PURCHASE_SALE_SELECT,
  PURCHASE_SALE_WHERE,
  WARRANTY_PRODUCT_SELECT,
  toDeviceWarranty,
  toPurchases,
} from './device-warranty-view';
import { JOURNEY_APPROVAL_SELECT, buildContractJourney } from './contract-journey';
import type { LiffEDocumentKind } from './liff-download-ticket.service';
import { toNum, calcOutstanding } from '../../../utils/decimal.util';

export interface LiffHistoryPayment {
  contractNumber: string;
  installmentNo: number;
  amountPaid: number;
  paidDate: string | null;
  paymentMethod: string | null;
  lateFee: number;
  receiptId: string | null;
}
export interface LiffHistoryResponse {
  customer: { name: string };
  payments: LiffHistoryPayment[];
}
export interface LiffProfileResponse {
  name: string;
  phone: string;
  lineDisplayName: string;
  contractCount: number;
  totalPoints: number;
}
export type CustomerReceiptRow = {
  id: string;
  receiptNumber: string;
  receiptType: string;
  amount: number;
  paidDate: string;
  paymentMethod: string | null;
  installmentNo: number | null;
  contractNumber: string;
  hasFile: boolean;
};

/**
 * CRM ก้อน 3 — แกนกลางของหน้า "สัญญาของฉัน" ที่รับ**รหัสลูกค้าที่ยืนยันตัวตนแล้ว** (ไม่รู้จัก LINE):
 * - LINE (`LiffApiService`) หาลูกค้าจากแถว OTP (`findOtpVerifiedCustomerId`) แล้วเรียกแกนนี้ — คำตอบรูปเดิมทุกคีย์
 * - หน้าร้าน (`/api/shop/account/*`) ส่งรหัสลูกค้าจาก session ที่ยืนยันด้วยรหัส SMS
 * ข้อมูลต้องห้าม (คะแนน/วงเงินเครดิต · เหตุผล · หมายเหตุพนักงาน · รหัส LINE) ไม่มีใน select ใดของไฟล์นี้ — ตัดที่นี่จุดเดียว
 * ความเป็นเจ้าของ (สัญญา · ใบเสร็จ · ใบขาย) ตรวจด้วยรหัสลูกค้าในคำค้นเสมอ ไม่ใช่ของคนอื่น = 404
 */
@Injectable()
export class CustomerPortalService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Contracts ──────────────────────────────────────

  async getContracts(customerId: string): Promise<LiffContractResponse | null> {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, deletedAt: null },
      select: {
        id: true,
        name: true,
        contracts: {
          // CRM ก้อน 2 — รายการเดียวกับประกัน (สัญญาที่ลูกค้ายังถือเครื่อง)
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
        sales: {
          where: PURCHASE_SALE_WHERE,
          orderBy: { createdAt: 'desc' },
          select: PURCHASE_SALE_SELECT,
        },
      },
    });

    if (!customer) return null;

    const now = new Date();
    const warrantyTerms = splitWarrantyTerms(await loadReceiptTerms(this.prisma));

    return {
      customer: { name: customer.name },
      contracts: customer.contracts.map((c) => {
        const totalPaid = c.payments.filter((p) => p.status === 'PAID').length;
        const totalOutstanding = calcOutstanding(c.payments.filter((p) => p.status !== 'PAID'));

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

  // ─── History & Profile ──────────────────────────────

  async getPaymentHistory(customerId: string): Promise<LiffHistoryResponse | null> {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, deletedAt: null },
      select: {
        name: true,
        contracts: {
          where: { deletedAt: null },
          select: {
            contractNumber: true,
            payments: {
              where: { status: 'PAID' },
              orderBy: { paidDate: 'desc' },
              select: {
                id: true,
                installmentNo: true,
                amountPaid: true,
                paidDate: true,
                paymentMethod: true,
                lateFee: true,
              },
            },
          },
        },
      },
    });

    if (!customer) return null;

    // Collect paymentIds to look up receipts in one follow-up query.
    // Receipt has a scalar paymentId (no Prisma back-relation on Payment),
    // so we can't `include` it from the payment tree above.
    const paymentIds = customer.contracts.flatMap((c) => c.payments.map((p) => p.id));
    const receipts = paymentIds.length
      ? await this.prisma.receipt.findMany({
          where: {
            paymentId: { in: paymentIds },
            isVoided: false,
            deletedAt: null,
          },
          select: { id: true, paymentId: true },
        })
      : [];
    const receiptByPaymentId = new Map<string, string>();
    for (const r of receipts) {
      if (r.paymentId) receiptByPaymentId.set(r.paymentId, r.id);
    }

    const payments = customer.contracts.flatMap((c) =>
      c.payments.map((p) => ({
        contractNumber: c.contractNumber,
        installmentNo: p.installmentNo,
        amountPaid: toNum(p.amountPaid),
        paidDate: p.paidDate ? p.paidDate.toISOString() : null,
        paymentMethod: p.paymentMethod,
        lateFee: toNum(p.lateFee),
        receiptId: receiptByPaymentId.get(p.id) ?? null,
      })),
    );

    payments.sort((a, b) => {
      if (!a.paidDate || !b.paidDate) return 0;
      return new Date(b.paidDate).getTime() - new Date(a.paidDate).getTime();
    });

    return { customer: { name: customer.name }, payments };
  }

  async getProfile(customerId: string): Promise<LiffProfileResponse | null> {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, deletedAt: null },
      select: {
        id: true,
        name: true,
        phone: true,
        _count: { select: { contracts: { where: { deletedAt: null } } } },
      },
    });

    if (!customer) return null;

    const pointsAggregate = await this.prisma.loyaltyPoint.aggregate({
      where: { customerId: customer.id, deletedAt: null },
      _sum: { points: true },
    });

    return {
      name: customer.name,
      phone: customer.phone || '-',
      lineDisplayName: '-', // Frontend overlays with LIFF profile displayName
      contractCount: customer._count.contracts,
      totalPoints: pointsAggregate._sum.points ?? 0,
    };
  }

  // ─── Receipts (ย้ายมาจาก LiffApiController.getLiffReceipts) ─────

  async getReceipts(customerId: string): Promise<CustomerReceiptRow[]> {
    const receipts = await this.prisma.receipt.findMany({
      where: {
        contract: { customerId, deletedAt: null },
        isVoided: false,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        receiptNumber: true,
        receiptType: true,
        amount: true,
        paidDate: true,
        paymentMethod: true,
        installmentNo: true,
        fileUrl: true,
        contractId: true,
      },
    });

    // Resolve contract numbers
    const contractIds = [...new Set(receipts.map((r) => r.contractId))];
    const contracts = await this.prisma.contract.findMany({
      where: { id: { in: contractIds } },
      select: { id: true, contractNumber: true },
    });
    const contractMap = new Map(contracts.map((c) => [c.id, c.contractNumber]));

    return receipts.map((r) => ({
      id: r.id,
      receiptNumber: r.receiptNumber,
      receiptType: r.receiptType,
      amount: toNum(r.amount),
      paidDate: r.paidDate.toISOString(),
      paymentMethod: r.paymentMethod,
      installmentNo: r.installmentNo,
      contractNumber: contractMap.get(r.contractId) || '-',
      hasFile: !!r.fileUrl,
    }));
  }

  // ─── Ownership ──────────────────────────────────────

  async findContractForCustomer(contractId: string, customerId: string) {
    return this.prisma.contract.findFirst({
      where: { id: contractId, customerId, deletedAt: null },
    });
  }

  /**
   * เอกสารที่ลูกค้าคนนี้เปิดได้ (สัญญาของตัวเอง / ใบเสร็จที่ยังไม่ยกเลิกของตัวเอง) → id ของ eDocument · ไม่ใช่ของตัวเอง/ไม่มีไฟล์ = 404 ภาษาไทย
   * (Task 22 M-3 เดิม — LINE เรียกผ่าน `LiffApiService.resolveDownloadDocumentId` · หน้าร้านเรียกตรงด้วยรหัสลูกค้าจาก session)
   */
  async resolveDownloadDocumentId(
    customerId: string,
    kind: LiffEDocumentKind,
    resourceId: string,
  ): Promise<string> {
    if (kind === 'contract-document') {
      const contract = await this.findContractForCustomer(resourceId, customerId);
      if (!contract) throw new NotFoundException('ไม่พบสัญญา');
      const doc = await this.prisma.eDocument.findFirst({
        where: { contractId: resourceId, documentType: 'CONTRACT' },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (!doc) throw new NotFoundException('ยังไม่มีเอกสารสัญญา กรุณาติดต่อพนักงาน');
      return doc.id;
    }

    const receipt = await this.prisma.receipt.findFirst({
      where: {
        id: resourceId,
        contract: { customerId, deletedAt: null },
        isVoided: false,
      },
      select: { id: true, fileUrl: true },
    });
    if (!receipt) throw new NotFoundException('ไม่พบใบเสร็จ');
    if (!receipt.fileUrl) {
      throw new NotFoundException('ใบเสร็จนี้ยังไม่มีไฟล์ PDF กรุณาติดต่อพนักงาน 063-134-6356');
    }
    const doc = await this.prisma.eDocument.findFirst({
      where: { fileUrl: receipt.fileUrl },
      select: { id: true },
    });
    if (!doc) throw new NotFoundException('ไม่พบไฟล์ใบเสร็จ กรุณาติดต่อพนักงาน 063-134-6356');
    return doc.id;
  }

  /** ใบเสร็จขายสด/ไฟแนนซ์นอกของลูกค้าคนนี้ (CRM ก้อน 2) · ไม่ใช่ใบของเขา/ใบยกเลิก/ใบของสัญญาผ่อน = 404 */
  async assertOwnSaleReceipt(customerId: string, saleId: string): Promise<void> {
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, customerId, ...PURCHASE_SALE_WHERE },
      select: { id: true },
    });
    if (!sale) throw new NotFoundException('ไม่พบใบเสร็จ');
  }
}
```

`apps/api/src/modules/line-oa/liff-api.service.ts` — แทนทั้งไฟล์ด้วย:

```ts
import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { LiffContractResponse } from '@installment/shared';
import { unlinkFinanceLine } from './services/finance-line-link';
import { findOtpVerifiedCustomerId } from './services/otp-verified-customer';
import { GRANTED_LINE_FINANCE_CONSENT_WHERE } from '../pdpa/line-finance-consent';
import type { LiffEDocumentKind } from './services/liff-download-ticket.service';
import { CustomerPortalService } from './services/customer-portal.service';
import type {
  CustomerReceiptRow,
  LiffHistoryResponse,
  LiffProfileResponse,
} from './services/customer-portal.service';

@Injectable()
export class LiffApiService {
  private readonly logger = new Logger(LiffApiService.name);
  private readonly portal: CustomerPortalService;

  // การผูก LINE การเงินไม่อยู่ใน service นี้แล้ว (Task 19) — ทางเดียวคือยืนยัน OTP
  // (VerificationService ใน chatbot-finance: ดูดห้องผู้สนใจ · customer_line_links · journey · rich menu)
  // CRM ก้อน 3 — งานอ่านที่ไม่ผูกกับ LINE อยู่ใน CustomerPortalService (หน้าร้านใช้ตัวเดียวกัน) · @Optional ให้สเปคที่ provide แค่
  // PrismaService ยังสร้าง service นี้ได้ (แกนไม่มีสถานะ — สร้างเองจาก prisma ตัวเดียวกัน)
  constructor(
    private prisma: PrismaService,
    @Optional() portal?: CustomerPortalService,
  ) {
    this.portal = portal ?? new CustomerPortalService(prisma);
  }

  /**
   * Task 22 I-1 (ก) — ลูกค้าของ LINE นี้ = แถว OTP ช่อง FINANCE ที่ยังผูก (`findOtpVerifiedCustomerId` — unique ต่อ LINE ⇒ แน่นอน)
   * **ไม่ใช่**คอลัมน์ `customers.line_id_finance` ซึ่งแยกจากแถว OTP ได้ (ค่าที่พนักงาน/นำเข้าเขียนก่อน Task 22 · กู้ลูกค้าที่ถูกลบ ·
   * ค่าซ้ำบนสองคน + `findFirst` ไม่มี orderBy) · ไม่มีแถว = null ⇒ ทุก endpoint ของ service นี้ไม่คืน/ไม่แก้ข้อมูลใคร (fail closed —
   * `LiffTokenGuard.enforceChannelBoundary` ปล่อย LINE ที่ยังไม่มีแถว link ผ่านโดยตั้งใจ เพื่อหน้า `/liff/finance-verify`)
   */
  private async linkedCustomerWhere(
    lineId: string,
  ): Promise<{ id: string; deletedAt: null } | null> {
    const id = await findOtpVerifiedCustomerId(this.prisma, lineId);
    return id ? { id, deletedAt: null } : null;
  }

  // ─── Contracts / History / Profile / Receipts (แกนกลาง) ────────

  async findCustomerContractsFull(lineId: string): Promise<LiffContractResponse | null> {
    const customerId = await findOtpVerifiedCustomerId(this.prisma, lineId);
    return customerId ? this.portal.getContracts(customerId) : null;
  }

  async findCustomerPaymentHistory(lineId: string): Promise<LiffHistoryResponse | null> {
    const customerId = await findOtpVerifiedCustomerId(this.prisma, lineId);
    return customerId ? this.portal.getPaymentHistory(customerId) : null;
  }

  async findCustomerProfile(lineId: string): Promise<LiffProfileResponse | null> {
    const customerId = await findOtpVerifiedCustomerId(this.prisma, lineId);
    return customerId ? this.portal.getProfile(customerId) : null;
  }

  /** `GET liff/receipts` — ไม่พบลูกค้า = null (controller ตอบ 404 ข้อความเดิม) */
  async findCustomerReceipts(lineId: string): Promise<CustomerReceiptRow[] | null> {
    const customer = await this.findCustomerByLineId(lineId);
    return customer ? this.portal.getReceipts(customer.id) : null;
  }

  // ─── Unlink ─────────────────────────────────────────

  async unlinkLineAccount(lineId: string): Promise<{ success: boolean; error?: string }> {
    // ผูกอยู่ = แถว OTP (Task 22 I-1) · ไม่มีแถวแต่คอลัมน์ยังค้างค่า LINE นี้ (ข้อมูลก่อน Task 22) ก็ให้เจ้าของ LINE (LiffTokenGuard
    // พิสูจน์แล้ว) ล้างค่าค้างของตัวเองได้ — unlinkFinanceLine ล้างตาม LINE เท่านั้น ไม่แตะลูกค้าที่ไม่ได้ถือ LINE นี้
    const linkedId = await findOtpVerifiedCustomerId(this.prisma, lineId);
    const customer = linkedId
      ? { id: linkedId }
      : await this.prisma.customer.findFirst({
          where: { lineIdFinance: lineId },
          select: { id: true },
        });

    if (!customer) {
      return { success: false, error: 'ไม่พบบัญชีที่ผูกกับ LINE นี้' };
    }

    // ล้างคอลัมน์ + ปิดแถว customer_line_links ของ LINE นี้ในธุรกรรมเดียวกัน (Task 19) — /liff/finance-verify
    // (ทางผูกทางเดียว) ถือแถวนี้เป็นสถานะ "ผูกแล้ว": ถ้าไม่ปิด ลูกค้าที่ยกเลิกแล้วกด "ลงทะเบียนใหม่"
    // จะเจอหน้า "ยืนยันแล้ว" วนอยู่ ผูกกลับไม่ได้ · เตือนค่างวดของบอท (auto-trigger อ่านแถวที่
    // unlinkedAt = null) ก็หยุดตามที่ลูกค้าขอ · ผูกใหม่ด้วย OTP เปิดแถวเดิมกลับ (VerificationService.bind)
    // helper เดียวกับที่พนักงานล้างช่อง LINE การเงิน (Task 22 I3/I4)
    await this.prisma.$transaction((tx) => unlinkFinanceLine(tx, { lineUserId: lineId }));

    // log ด้วย id ไม่ใช่ชื่อ — ชื่อเป็นข้อมูลส่วนบุคคล (PDPA)
    this.logger.log(`[LIFF] Unlinked LINE ${lineId.slice(0, 8)}... from customer ${customer.id}`);
    return { success: true };
  }

  // ─── Payment Helpers ────────────────────────────────

  async findCustomerByLineId(lineId: string) {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    return this.prisma.customer.findFirst({
      where,
      select: { id: true, name: true },
    });
  }

  async findContractForCustomer(contractId: string, customerId: string) {
    return this.portal.findContractForCustomer(contractId, customerId);
  }

  /**
   * เอกสารที่ LINE นี้เปิดได้ — หาลูกค้าจากแถว OTP แล้วให้แกนตรวจความเป็นเจ้าของ · ใช้ทั้งตอนออกตั๋วดาวน์โหลดและตอนใช้ตั๋ว
   * (ตรวจซ้ำด้วย LINE ที่ผูกกับตั๋ว — ยกเลิกผูกระหว่างนั้น = เปิดไม่ได้) — Task 22 M-3
   */
  async resolveDownloadDocumentId(
    lineId: string,
    kind: LiffEDocumentKind,
    resourceId: string,
  ): Promise<string> {
    const customer = await this.findCustomerByLineId(lineId);
    if (!customer) throw new NotFoundException('ไม่พบข้อมูลลูกค้า');
    return this.portal.resolveDownloadDocumentId(customer.id, kind, resourceId);
  }

  /** ใบเสร็จขายสด/ไฟแนนซ์นอกของลูกค้าคนนี้ (CRM ก้อน 2) — ตัวตน = แถว OTP · ตรวจเจ้าของที่แกน */
  async assertOwnSaleReceipt(lineId: string, saleId: string): Promise<void> {
    const customer = await this.findCustomerByLineId(lineId);
    if (!customer) throw new NotFoundException('ไม่พบข้อมูลลูกค้า');
    await this.portal.assertOwnSaleReceipt(customer.id, saleId);
  }

  async countRecentPaymentLinks(contractId: string): Promise<number> {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    return this.prisma.paymentLink.count({
      where: {
        contractId,
        createdAt: { gte: twentyFourHoursAgo },
      },
    });
  }

  // ─── PDPA Consent ───────────────────────────────────

  /**
   * โมดัล "ข้อตกลงการใช้งาน" ของ `/liff/contract` ขึ้นเมื่อ `consent` เป็น false · Task 33 fix round 1 (คำตัดสินเจ้าของข้อ 30): ลูกค้าที่ยินยอม
   * ตอนผูก LINE แล้ว (แถว `pdpa_consents` GRANTED ของวัตถุประสงค์ "แจ้งเตือนค่างวด ใบเสร็จ และข้อมูลสัญญาทาง LINE" — ทุกเวอร์ชันข้อความ)
   * ไม่ต้องถูกถามซ้ำ ⇒ นับเป็นยินยอมแล้ว · ไม่แก้ธง `chat_consent` (เป็นคนละชุด — ผู้ตรวจรอบแจ้งเตือนอ่าน `pdpa_consents`)
   */
  async getConsentStatus(
    lineId: string,
  ): Promise<{ consent: boolean; consentAt: string | null } | null> {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    const customer = await this.prisma.customer.findFirst({
      where,
      select: {
        chatConsent: true,
        chatConsentAt: true,
        pdpaConsents: {
          where: GRANTED_LINE_FINANCE_CONSENT_WHERE,
          select: { grantedAt: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
      },
    });
    if (!customer) return null;
    const lineConsent = customer.pdpaConsents?.[0];
    // fix round 2 R2-M3 — `chat_consent_at` ถูกตั้งทั้งตอนให้และตอนถอน ⇒ ใช้เป็นเวลายินยอมได้เฉพาะเมื่อธงยังเป็น true ·
    // ไม่งั้นใช้วันที่ของแถวความยินยอมตอนผูกที่ยังมีผล (GRANTED) · ไม่มีความยินยอมที่มีผล = null (เวลาถอนไม่ใช่เวลายินยอม)
    const consentAt = customer.chatConsent
      ? customer.chatConsentAt
      : (lineConsent?.grantedAt ?? lineConsent?.createdAt ?? null);
    return {
      consent: customer.chatConsent || !!lineConsent,
      consentAt: consentAt ? consentAt.toISOString() : null,
    };
  }

  async updateConsent(
    lineId: string,
    consent: boolean,
  ): Promise<{ success: boolean; error?: string }> {
    const where = await this.linkedCustomerWhere(lineId);
    const customer = where
      ? await this.prisma.customer.findFirst({ where, select: { id: true } })
      : null;
    if (!customer) {
      return { success: false, error: 'ไม่พบข้อมูลลูกค้า' };
    }

    // Always set chatConsentAt to track when the last consent action happened (grant or revoke).
    // PDPA requires audit trail — never null out the timestamp.
    await this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        chatConsent: consent,
        chatConsentAt: new Date(),
      },
    });

    this.logger.log(`[LIFF] Consent ${consent ? 'granted' : 'revoked'} for LINE ${lineId}`);
    return { success: true };
  }

  // ─── Notification Preferences ────────────────────────

  async getNotificationPreferences(lineId: string) {
    const where = await this.linkedCustomerWhere(lineId);
    if (!where) return null;
    const customer = await this.prisma.customer.findFirst({
      where,
      select: {
        notifPaymentReminder: true,
        notifOverdueNotice: true,
        notifReceipt: true,
      },
    });
    if (!customer) return null;
    return {
      paymentReminder: customer.notifPaymentReminder,
      overdueNotice: customer.notifOverdueNotice,
      receiptNotification: customer.notifReceipt,
    };
  }

  async updateNotificationPreferences(
    lineId: string,
    prefs: { paymentReminder: boolean; overdueNotice: boolean; receiptNotification: boolean },
  ) {
    const where = await this.linkedCustomerWhere(lineId);
    const customer = where
      ? await this.prisma.customer.findFirst({ where, select: { id: true } })
      : null;
    if (!customer) return { success: false, error: 'ไม่พบข้อมูลลูกค้า' };

    await this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        notifPaymentReminder: prefs.paymentReminder,
        notifOverdueNotice: prefs.overdueNotice,
        notifReceipt: prefs.receiptNotification,
      },
    });

    this.logger.log(`[LIFF] Notification prefs updated for LINE ${lineId}`);
    return { success: true };
  }
}
```

> หมายเหตุสำหรับผู้ทำ: `findCustomerContractsFull` / `History` / `Profile` เดิมส่ง `where = { id, deletedAt: null }` ไปที่ `customer.findFirst` — แกนส่งคำค้นเดียวกันทุกตัวอักษร ⇒ `liff-api.service.spec.ts` เดิมต้องผ่านโดยไม่แก้

`apps/api/src/modules/line-oa/liff-api.controller.ts`:
- บรรทัด 19 เปลี่ยน `import { dAdd, dRound, toNum } from '../../utils/decimal.util';` เป็น `import { dAdd, dRound } from '../../utils/decimal.util';`
- แทน `getLiffReceipts` (บรรทัด 298-344) ด้วย (decorator เดิม — รอยประจำเส้นทางไม่เปลี่ยน):

```ts
  @Get('liff/receipts')
  async getLiffReceipts(@Req() req: Request) {
    const lineId = (req as unknown as LiffRequest).liffUserId;

    // CRM ก้อน 3 — คำค้นย้ายเข้า CustomerPortalService.getReceipts (หน้าร้านใช้ตัวเดียวกัน) · คำตอบรูปเดิม
    const receipts = await this.liffApiService.findCustomerReceipts(lineId);
    if (!receipts) throw new NotFoundException('ไม่พบข้อมูลลูกค้า');
    return receipts;
  }
```

- [ ] **Step 6: รันเทส**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/services/customer-portal.service.spec.ts src/modules/line-oa/liff-api.service.spec.ts src/modules/line-oa/liff-api.controller.spec.ts src/modules/line-oa/liff-download.controller.spec.ts -w 2
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/__tests__/customer-portal.db.spec.ts src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts --runInBand
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/line-oa/services/customer-portal.service.ts src/modules/line-oa/services/customer-portal.service.spec.ts src/modules/line-oa/__tests__/portal-fixtures.ts src/modules/line-oa/__tests__/customer-portal.db.spec.ts src/modules/line-oa/liff-api.service.ts src/modules/line-oa/liff-api.controller.ts
```

Expected: PASS ทุกไฟล์ (สเปค LINE เดิมผ่านโดยไม่แก้) · DB spec ใหม่ 3 เทส + `liff-customer-portal.db.spec.ts` เดิมผ่าน · `tsc` ไม่มี error · eslint ไม่มี error

- [ ] **Step 7: หยุด — ไม่ commit** (รายงานผลให้ผู้คุมงาน)

---

### Task 2: เพดานลิงก์ชำระ + ตัวแปลงยอดปิด + ประกัน/หลังการขายรับรหัสลูกค้า + export ของ `LineOaModule`

**Files:**
- Modify: `apps/api/src/modules/line-oa/services/customer-portal.service.ts` (import + ส่วนบนก่อน class + เมธอดใหม่)
- Modify: `apps/api/src/modules/line-oa/services/customer-portal.service.spec.ts` (เพิ่มเทส)
- Modify: `apps/api/src/modules/line-oa/liff-api.service.ts` (`countRecentPaymentLinks` → `assertPaymentLinkQuota`)
- Modify: `apps/api/src/modules/line-oa/liff-api.service.spec.ts:710-716`
- Modify: `apps/api/src/modules/line-oa/liff-api.controller.ts` (import decimal · `liffCreatePaymentLink` · `getLiffEarlyPayoffQuote`)
- Modify: `apps/api/src/modules/line-oa/liff-api.controller.spec.ts` (mock `countRecentPaymentLinks` → `assertPaymentLinkQuota`)
- Modify: `apps/api/src/modules/line-oa/liff-warranty.service.ts` · `apps/api/src/modules/line-oa/liff-after-sales.service.ts`
- Modify: `apps/api/src/modules/line-oa/__tests__/liff-warranty.service.spec.ts` · `apps/api/src/modules/line-oa/liff-after-sales.service.spec.ts` (เพิ่มเทส)
- Modify: `apps/api/src/modules/line-oa/line-oa.module.ts` (providers/exports)

**Interfaces:**
- Consumes: `CustomerPortalService` (Task 1)
- Produces:
  - `export const PAYMENT_LINK_DAILY_LIMIT = 5` · `export const PAYMENT_LINK_DAILY_LIMIT_MESSAGE = 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง'`
  - `CustomerPortalService.assertPaymentLinkQuota(contractId: string): Promise<void>` (ครบ = `BadRequestException(PAYMENT_LINK_DAILY_LIMIT_MESSAGE)`)
  - `export type CustomerPayoffQuoteSource` · `export function toCustomerPayoffQuote(quote: CustomerPayoffQuoteSource, contractNumber: string, customerName: string): LiffEarlyPayoffQuote`
  - `LiffApiService.assertPaymentLinkQuota(contractId): Promise<void>` (แทน `countRecentPaymentLinks` — ตัวเดิมถูกลบ)
  - `LiffWarrantyService.getWarrantiesForCustomer(customer: { id: string; name: string }): Promise<LiffWarrantyResponse>`
  - `LiffAfterSalesService.getCasesForCustomer(customerId: string): Promise<LiffAfterSalesResponse>`
  - `LineOaModule` exports เพิ่ม `CustomerPortalService` · `LiffWarrantyService` · `LiffAfterSalesService`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`customer-portal.service.spec.ts` — เปลี่ยน import บรรทัดบนเป็น:

```ts
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  CustomerPortalService,
  PAYMENT_LINK_DAILY_LIMIT_MESSAGE,
  toCustomerPayoffQuote,
} from './customer-portal.service';
import type { PrismaService } from '../../../prisma/prisma.service';
```

และเพิ่มก่อน `});` ปิดของ `describe('CustomerPortalService (unit)')`:

```ts
  describe('assertPaymentLinkQuota (ย้ายมาจาก LiffApiController — ใช้ทั้ง LINE และหน้าร้าน)', () => {
    beforeEach(() => {
      prisma.paymentLink = { count: jest.fn() };
    });

    it('4 แถวใน 24 ชม. = ผ่าน · นับทุกแถวของสัญญา (รวมแถวติดตาม intent)', async () => {
      prisma.paymentLink.count.mockResolvedValue(4);
      await expect(portal.assertPaymentLinkQuota('con1')).resolves.toBeUndefined();
      const where = prisma.paymentLink.count.mock.calls[0][0].where;
      expect(where.contractId).toBe('con1');
      expect(Date.now() - where.createdAt.gte.getTime()).toBeGreaterThanOrEqual(
        24 * 60 * 60 * 1000 - 1000,
      );
    });

    it('5 แถว = 400 ข้อความเดิมของ LINE', async () => {
      prisma.paymentLink.count.mockResolvedValue(5);
      await expect(portal.assertPaymentLinkQuota('con1')).rejects.toThrow(
        new BadRequestException(PAYMENT_LINK_DAILY_LIMIT_MESSAGE),
      );
      expect(PAYMENT_LINK_DAILY_LIMIT_MESSAGE).toBe(
        'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง',
      );
    });
  });

  it('toCustomerPayoffQuote: คีย์และลำดับเดิมของ LIFF · ไม่มีศัพท์ต้นทุน/กำไร', () => {
    const view = toCustomerPayoffQuote(
      {
        remainingMonths: 12,
        dueMonths: 0,
        discountPct: 50,
        remainingCost: 10697.64,
        grossProfit: 5554.66,
        discountAmount: 2777.33,
        advancePayment: 300,
        advanceBalanceApplied: 500,
        unpaidLateFees: 0,
        totalPayoff: 14612.63,
      },
      'BC-001',
      'สมชาย',
    );
    expect(Object.keys(view)).toEqual([
      'remainingMonths',
      'dueMonths',
      'discountPct',
      'remainingPrincipal',
      'remainingInterest',
      'discount',
      'partiallyPaidCredit',
      'unpaidLateFees',
      'totalPayoff',
      'contractNumber',
      'customerName',
    ]);
    expect(view).toMatchObject({ partiallyPaidCredit: 800, remainingInterest: 5554.66 });
    const negative = toCustomerPayoffQuote(
      {
        remainingMonths: 1,
        dueMonths: 0,
        discountPct: 50,
        remainingCost: 1,
        grossProfit: -3,
        discountAmount: 0,
        advancePayment: 0,
        advanceBalanceApplied: 0,
        unpaidLateFees: 0,
        totalPayoff: 1,
      },
      'X',
      'Y',
    );
    expect(negative.remainingInterest).toBe(0);
  });
```

`__tests__/liff-warranty.service.spec.ts` — เพิ่มใน `describe('LiffWarrantyService.getMyWarranties')`:

```ts
  it('CRM ก้อน 3: getWarrantiesForCustomer ใช้รหัสลูกค้าที่ส่งมาตรง — ไม่ค้นแถว LINE และไม่อ่านลูกค้าซ้ำ', async () => {
    const res = await service.getWarrantiesForCustomer({ id: 'c-shop', name: 'นาย ค' });
    expect(res).toEqual({ linked: true, customerName: 'นาย ค', devices: [] });
    expect(prisma.customerLineLink.findFirst).not.toHaveBeenCalled();
    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
    expect(prisma.sale.findMany.mock.calls[0][0].where.customerId).toBe('c-shop');
    expect(prisma.contract.findMany.mock.calls[0][0].where.customerId).toBe('c-shop');
  });
```

`liff-after-sales.service.spec.ts` — เพิ่มใน `describe('LiffAfterSalesService')`:

```ts
  it('CRM ก้อน 3: getCasesForCustomer ใช้รหัสลูกค้าที่ส่งมาตรง — ไม่ค้นแถว LINE', async () => {
    const res = await service.getCasesForCustomer('c-shop');
    expect(res).toEqual({ linked: true, cases: [] });
    expect(prisma.customerLineLink.findFirst).not.toHaveBeenCalled();
    expect(prisma.afterSalesCase.findMany.mock.calls[0][0].where.customerId).toBe('c-shop');
  });
```

`liff-api.service.spec.ts:710-716` — แทน `describe('countRecentPaymentLinks', …)` ทั้งบล็อกด้วย:

```ts
  describe('assertPaymentLinkQuota (CRM ก้อน 3 — เรียกแกน)', () => {
    it('ครบ 5 ลิงก์ใน 24 ชม. = 400 ข้อความเดิม', async () => {
      prisma.paymentLink.count.mockResolvedValue(5);
      await expect(service.assertPaymentLinkQuota('con1')).rejects.toThrow(
        'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง',
      );
    });

    it('ยังไม่ครบ = ผ่าน', async () => {
      prisma.paymentLink.count.mockResolvedValue(3);
      await expect(service.assertPaymentLinkQuota('con1')).resolves.toBeUndefined();
    });
  });
```

`liff-api.controller.spec.ts`:
- ใน `liffService = { … }` เปลี่ยน `countRecentPaymentLinks: jest.fn(),` เป็น `assertPaymentLinkQuota: jest.fn().mockResolvedValue(undefined),`
- เทส "creates payment link for valid contract": ลบบรรทัด `liffService.countRecentPaymentLinks.mockResolvedValue(0);` และเพิ่มก่อน `expect(result)`:

```ts
      expect(liffService.assertPaymentLinkQuota).toHaveBeenCalledWith('con1');
```

- เทส "throws BadRequestException when rate limited (5/24h)": แทน `liffService.countRecentPaymentLinks.mockResolvedValue(5);` ด้วย

```ts
      liffService.assertPaymentLinkQuota.mockRejectedValue(
        new BadRequestException('สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง'),
      );
```

  และเพิ่มท้ายเทสนั้น `expect(paymentLinkService.createPaymentLink).not.toHaveBeenCalled();`

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/services/customer-portal.service.spec.ts src/modules/line-oa/liff-api.service.spec.ts src/modules/line-oa/liff-api.controller.spec.ts src/modules/line-oa/__tests__/liff-warranty.service.spec.ts src/modules/line-oa/liff-after-sales.service.spec.ts -w 2
```

Expected: FAIL — `assertPaymentLinkQuota` / `toCustomerPayoffQuote` / `getWarrantiesForCustomer` / `getCasesForCustomer` ยังไม่มี

- [ ] **Step 3: เขียนโค้ด**

`customer-portal.service.ts` — import:
- `import { Injectable, NotFoundException } from '@nestjs/common';` → `import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';`
- `import type { LiffContractResponse } from '@installment/shared';` → `import type { LiffContractResponse, LiffEarlyPayoffQuote } from '@installment/shared';`
- `import { toNum, calcOutstanding } from '../../../utils/decimal.util';` → `import { toNum, calcOutstanding, dAdd, dRound } from '../../../utils/decimal.util';`
- เพิ่ม `import type { ContractPaymentService } from '../../contracts/contract-payment.service';` (import แบบ type — ไม่สร้างวงจร runtime)

เพิ่มก่อนบล็อก JSDoc + `@Injectable()` ของ class:

```ts
/** เพดานลิงก์ชำระต่อสัญญาต่อ 24 ชม. — นับทุกแถว `payment_links` ของสัญญา (ลิงก์ + แถวติดตาม intent) · เดิมอยู่ใน LiffApiController */
export const PAYMENT_LINK_DAILY_LIMIT = 5;
export const PAYMENT_LINK_DAILY_LIMIT_MESSAGE = 'สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง';

export type CustomerPayoffQuoteSource = Pick<
  Awaited<ReturnType<ContractPaymentService['getEarlyPayoffQuote']>>,
  | 'remainingMonths'
  | 'dueMonths'
  | 'discountPct'
  | 'remainingCost'
  | 'grossProfit'
  | 'discountAmount'
  | 'advancePayment'
  | 'advanceBalanceApplied'
  | 'unpaidLateFees'
  | 'totalPayoff'
>;

/**
 * ยอดปิดของสูตรกลาง → คำของลูกค้า (`LiffEarlyPayoffQuote` ใน shared/liff-types.ts) — ไม่มีศัพท์ต้นทุน/กำไรภายใน · ย้ายมาจาก
 * `LiffApiController.getLiffEarlyPayoffQuote` (หน้าร้านใช้ตัวเดียวกัน) · PR5ข: เงินรับล่วงหน้าถังรวมที่ยอดปิดหักรวมในแถว
 * "หักยอดชำระบางส่วน" ⇒ "ยอดเต็มก่อนหักส่วนลด" บนจอยังเท่ายอดค้างเต็ม
 */
export function toCustomerPayoffQuote(
  quote: CustomerPayoffQuoteSource,
  contractNumber: string,
  customerName: string,
): LiffEarlyPayoffQuote {
  return {
    remainingMonths: quote.remainingMonths,
    dueMonths: quote.dueMonths,
    discountPct: quote.discountPct,
    remainingPrincipal: quote.remainingCost,
    remainingInterest: Math.max(0, quote.grossProfit),
    discount: quote.discountAmount,
    partiallyPaidCredit: dRound(dAdd(quote.advancePayment, quote.advanceBalanceApplied)).toNumber(),
    unpaidLateFees: quote.unpaidLateFees,
    totalPayoff: quote.totalPayoff,
    contractNumber,
    customerName,
  };
}
```

เพิ่มเมธอดใน class ต่อจาก `assertOwnSaleReceipt`:

```ts
  /** เพดาน 5 ลิงก์ชำระ/สัญญา/24 ชม. — `liff/create-payment-link` ของ LINE และ `POST /shop/account/pay` ทั้งสองแบบ */
  async assertPaymentLinkQuota(contractId: string): Promise<void> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await this.prisma.paymentLink.count({
      where: { contractId, createdAt: { gte: since } },
    });
    if (recent >= PAYMENT_LINK_DAILY_LIMIT) {
      throw new BadRequestException(PAYMENT_LINK_DAILY_LIMIT_MESSAGE);
    }
  }
```

`liff-api.service.ts` — แทนเมธอด `countRecentPaymentLinks` ทั้งเมธอดด้วย:

```ts
  /** เพดาน 5 ลิงก์/สัญญา/24 ชม. — กติกาเดียวอยู่ที่แกน (หน้าร้านใช้ตัวเดียวกัน) */
  assertPaymentLinkQuota(contractId: string): Promise<void> {
    return this.portal.assertPaymentLinkQuota(contractId);
  }
```

`liff-api.controller.ts`:
- ลบบรรทัด `import { dAdd, dRound } from '../../utils/decimal.util';` และเพิ่ม `import { toCustomerPayoffQuote } from './services/customer-portal.service';`
- ใน `liffCreatePaymentLink` แทน 5 บรรทัด

```ts
    // Rate limit: max 5 active payment links per contract in 24 hours
    const recentLinks = await this.liffApiService.countRecentPaymentLinks(dto.contractId);
    if (recentLinks >= 5) {
      throw new BadRequestException('สร้างลิงก์ชำระเงินได้สูงสุด 5 ครั้งต่อ 24 ชั่วโมง');
    }
```

  ด้วย

```ts
    // Rate limit: max 5 payment links per contract in 24 hours — กติกาเดียวที่แกน (CRM ก้อน 3)
    await this.liffApiService.assertPaymentLinkQuota(dto.contractId);
```

- ใน `getLiffEarlyPayoffQuote` แทนตั้งแต่ `const quote = await this.contractPaymentService.getEarlyPayoffQuote(contractId);` จนจบ `return { … };` ของเมธอดด้วย

```ts
    const quote = await this.contractPaymentService.getEarlyPayoffQuote(contractId);
    // Map service field names → LiffEarlyPayoffQuote — ตัวแปลงเดียวที่แกน (หน้าร้านใช้ตัวเดียวกัน)
    return toCustomerPayoffQuote(quote, contract.contractNumber, customer.name);
```

`liff-warranty.service.ts` — แทน `getMyWarranties` ทั้งเมธอดด้วย:

```ts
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
    return this.getWarrantiesForCustomer(customer);
  }

  /**
   * CRM ก้อน 3 — หน้าร้าน: ลูกค้าจาก session ที่ยืนยันด้วยรหัส SMS แล้ว (ไม่ผ่าน `findShopLiffCustomerId` และไม่ใช้ทางสำรอง `line_id_shop`) ·
   * ผู้เรียกรับรองว่าลูกค้ายังไม่ถูกลบ (guard ของ session ตรวจทุกคำขอ)
   */
  async getWarrantiesForCustomer(customer: {
    id: string;
    name: string;
  }): Promise<LiffWarrantyResponse> {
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
```

`liff-after-sales.service.ts` — แทน `getMyCases` ทั้งเมธอดด้วย:

```ts
  async getMyCases(lineUserId: string): Promise<LiffAfterSalesResponse> {
    const customerId = await findShopLiffCustomerId(this.prisma, lineUserId);

    // ยังไม่ยืนยันตัวตน — หน้าจอจะบอกวิธี ไม่ใช่ error (เหมือน LiffWarrantyService)
    if (!customerId) return { linked: false, cases: [] };
    return this.getCasesForCustomer(customerId);
  }

  /** CRM ก้อน 3 — หน้าร้าน: รหัสลูกค้าจาก session (ไม่ผ่าน `findShopLiffCustomerId`) */
  async getCasesForCustomer(customerId: string): Promise<LiffAfterSalesResponse> {
    const closedSince = new Date(Date.now() - FOURTEEN_DAYS_MS);
    const rows = await this.prisma.afterSalesCase.findMany({
      where: {
        customerId,
        deletedAt: null,
        // final fix M-3 — เคสที่ยกเลิกโชว์ 14 วันเหมือนเคสที่ปิด (เดิมหลุดทันทีเพราะ stored CANCELLED)
        OR: [
          { stage: { notIn: ['CLOSED', 'CANCELLED'] } },
          { closedAt: { gte: closedSince } },
          { cancelledAt: { gte: closedSince } },
        ],
      },
      select: SELECT,
      orderBy: { receivedAt: 'desc' },
      take: 10,
    });

    const cases: LiffAfterSalesCase[] = [];
    for (const row of rows) {
      // stage ที่เก็บไว้อาจดริฟท์จากความจริง (ดู after-sales-stage-reconcile.ts) — reconcile
      // ก่อนแปลงเป็นถ้อยคำลูกค้าเสมอ ไม่ใช้ row.stage ดิบ
      const reconciled = await reconcileStage(this.prisma, row);
      cases.push(toLiffCase(reconciled));
    }

    return { linked: true, cases };
  }
```

`line-oa.module.ts`:
- เพิ่ม `import { CustomerPortalService } from './services/customer-portal.service';`
- `providers`: เพิ่ม `CustomerPortalService,` ต่อจาก `LiffApiService,`
- `exports`: เพิ่ม `CustomerPortalService,` · `LiffWarrantyService,` · `LiffAfterSalesService,` ต่อจาก `LiffApiService,`

- [ ] **Step 4: รันเทส**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa/services/customer-portal.service.spec.ts src/modules/line-oa/liff-api.service.spec.ts src/modules/line-oa/liff-api.controller.spec.ts src/modules/line-oa/__tests__/liff-warranty.service.spec.ts src/modules/line-oa/liff-after-sales.service.spec.ts src/modules/line-oa/liff-download.controller.spec.ts -w 2
grep -rn "countRecentPaymentLinks" src --include=*.ts
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/line-oa/services/customer-portal.service.ts src/modules/line-oa/services/customer-portal.service.spec.ts src/modules/line-oa/liff-api.service.ts src/modules/line-oa/liff-api.controller.ts src/modules/line-oa/liff-warranty.service.ts src/modules/line-oa/liff-after-sales.service.ts src/modules/line-oa/line-oa.module.ts
```

Expected: PASS ทั้งหมด (เทสยอดปิดเดิมของ controller ผ่านโดยไม่แก้) · `grep` ไม่มีผลลัพธ์ · `tsc` / eslint ไม่มี error

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 3: ตาราง `shop_account_sessions` + ตัวช่วย session/cookie

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (enum 2 ตัวก่อน `model Branch {` บรรทัด 855 · model ใหม่ต่อจาก `model CustomerLineLink` บรรทัด 6320 · back-relation ใน `Customer` บรรทัด 1398 และ `User` บรรทัด 946)
- Create: `apps/api/prisma/migrations/20261130120000_shop_account_sessions/migration.sql`
- Create: `apps/api/src/modules/shop-account/shop-account-session.util.ts`
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account-session.util.spec.ts`
- Modify: `apps/api/src/cli/factory-reset-tables.ts` (WIPE_TABLES) · `apps/api/src/cli/factory-reset-tables.spec.ts`

**Interfaces:**
- Produces:
  - Prisma: `ShopAccountSession` · enum `ShopAccountSessionStatus { PENDING ACTIVE }` · enum `ShopAccountRevokeReason { LOGOUT LOGOUT_ALL STAFF PHONE_CHANGED CUSTOMER_DELETED }` (สองค่าหลัง — Revision 2 review m3/M3: ยกเลิกถาวรเมื่อเบอร์เปลี่ยน/ลูกค้าถูกลบ)
  - `shop-account-session.util.ts`: `SHOP_ACCOUNT_COOKIE = '__session'` · `SHOP_ACCOUNT_COOKIE_PATH = '/api/shop/account'` · `SHOP_ACCOUNT_PENDING_TTL_MS` (600000) · `SHOP_ACCOUNT_REMEMBER_TTL_MS` (2592000000) · `SHOP_ACCOUNT_SESSION_TTL_MS` (43200000) · `SHOP_ACCOUNT_LAST_SEEN_THROTTLE_MS` (300000) · `SHOP_ACCOUNT_REVERIFY_MESSAGE = 'ยืนยันตัวตนอีกครั้ง'` · `interface ShopAccountPrincipal { sessionId: string; customerId: string; customerName: string; expiresAt: Date; remember: boolean }` · `interface ShopAccountRequestMeta { ipHash: string | null; userAgent: string | null }` · `interface ShopAccountSessionView { verified: true; customerName: string; expiresAt: string; remember: boolean }` · `newSessionToken(): string` · `hashSessionToken(token): string` · `sessionPhoneHash(phone: string | null | undefined): string | null` · `requestMetaOf(req: Request): ShopAccountRequestMeta` · `readSessionCookie(req: Request): string | null` · `setPendingSessionCookie(res, token): void` · `setActiveSessionCookie(res, token, remember: boolean): void` · `clearSessionCookie(res): void` · `setNoStore(res): void` · `toSessionView(p: ShopAccountPrincipal): ShopAccountSessionView` · `revokeShopAccountSessions(client, where: { customerId: string } | { id: string }, reason: ShopAccountRevokeReason, revokedById: string | null, now?: Date): Promise<number>`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — `__tests__/shop-account-session.util.spec.ts`**

```ts
import type { Request, Response } from 'express';
import {
  SHOP_ACCOUNT_COOKIE,
  clearSessionCookie,
  hashSessionToken,
  newSessionToken,
  readSessionCookie,
  revokeShopAccountSessions,
  sessionPhoneHash,
  setActiveSessionCookie,
  setNoStore,
  setPendingSessionCookie,
  toSessionView,
} from '../shop-account-session.util';

const SALT = 'x'.repeat(32);

describe('shop-account-session.util', () => {
  const saved = process.env.PII_HASH_SALT;
  beforeAll(() => {
    process.env.PII_HASH_SALT = SALT;
  });
  afterAll(() => {
    process.env.PII_HASH_SALT = saved;
  });

  it('token 256 บิต base64url · hash = sha256 hex', () => {
    const t = newSessionToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionToken()).not.toBe(t);
    expect(hashSessionToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('phoneHash ไม่ขึ้นกับรูปแบบเบอร์ · ไม่มีเบอร์ = null', () => {
    const a = sessionPhoneHash('081-234-5678');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionPhoneHash('0812345678')).toBe(a);
    expect(sessionPhoneHash('+66812345678')).toBe(a);
    expect(sessionPhoneHash('0899999999')).not.toBe(a);
    expect(sessionPhoneHash(null)).toBeNull();
    expect(sessionPhoneHash('')).toBeNull();
  });

  it('cookie: host-only · HttpOnly · Secure · SameSite=Strict · Path=/api/shop/account', () => {
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };
    setPendingSessionCookie(res as unknown as Response, 'p');
    setActiveSessionCookie(res as unknown as Response, 'a1', true);
    setActiveSessionCookie(res as unknown as Response, 'a2', false);
    clearSessionCookie(res as unknown as Response);
    const base = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/shop/account' };
    expect(res.cookie.mock.calls).toEqual([
      [SHOP_ACCOUNT_COOKIE, 'p', { ...base, maxAge: 600000 }],
      [SHOP_ACCOUNT_COOKIE, 'a1', { ...base, maxAge: 2592000000 }],
      [SHOP_ACCOUNT_COOKIE, 'a2', base],
    ]);
    expect(res.clearCookie).toHaveBeenCalledWith(SHOP_ACCOUNT_COOKIE, base);
    for (const call of res.cookie.mock.calls) expect(call[2]).not.toHaveProperty('domain');
  });

  it('setNoStore: ไม่ทับค่าของ middleware กลางที่มี no-store อยู่แล้ว · ไม่มี = ตั้ง no-store (review m10)', () => {
    const withGlobal = {
      getHeader: jest.fn().mockReturnValue('no-store, no-cache, must-revalidate, private'),
      setHeader: jest.fn(),
    };
    setNoStore(withGlobal as unknown as Response);
    expect(withGlobal.setHeader).not.toHaveBeenCalled();

    const bare = { getHeader: jest.fn().mockReturnValue(undefined), setHeader: jest.fn() };
    setNoStore(bare as unknown as Response);
    expect(bare.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');

    const weak = { getHeader: jest.fn().mockReturnValue('public, max-age=60'), setHeader: jest.fn() };
    setNoStore(weak as unknown as Response);
    expect(weak.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('readSessionCookie อ่านเฉพาะ __session ที่เป็นสตริงยาว 1–128', () => {
    const req = (cookies: unknown) => ({ cookies }) as unknown as Request;
    expect(readSessionCookie(req({ __session: 'tok' }))).toBe('tok');
    expect(readSessionCookie(req({ __session: '' }))).toBeNull();
    expect(readSessionCookie(req({ __session: 'x'.repeat(129) }))).toBeNull();
    expect(readSessionCookie(req({ other: 'tok' }))).toBeNull();
    expect(readSessionCookie(req(undefined))).toBeNull();
  });

  it('toSessionView', () => {
    expect(
      toSessionView({
        sessionId: 's',
        customerId: 'c',
        customerName: 'นาย ก',
        expiresAt: new Date('2026-12-30T00:00:00.000Z'),
        remember: true,
      }),
    ).toEqual({
      verified: true,
      customerName: 'นาย ก',
      expiresAt: '2026-12-30T00:00:00.000Z',
      remember: true,
    });
  });

  it('revokeShopAccountSessions: เฉพาะแถว ACTIVE ที่ยังใช้ได้ · คืนจำนวน', async () => {
    const now = new Date('2026-11-30T05:00:00.000Z');
    const client = {
      shopAccountSession: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    await expect(
      revokeShopAccountSessions(client as never, { customerId: 'c1' }, 'STAFF', 'u1', now),
    ).resolves.toBe(2);
    expect(client.shopAccountSession.updateMany).toHaveBeenCalledWith({
      where: {
        customerId: 'c1',
        status: 'ACTIVE',
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now, revokedById: 'u1', revokeReason: 'STAFF' },
    });
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account-session.util.spec.ts -w 2
```

Expected: FAIL — `Cannot find module '../shop-account-session.util'`

- [ ] **Step 3: schema + migration**

`schema.prisma` — เพิ่มระหว่าง `enum RecurringBillStatus { … }` กับ `model Branch {`:

```prisma
/// CRM ก้อน 3 — session ของลูกค้าหน้าร้าน (`shop_account_sessions`)
enum ShopAccountSessionStatus {
  PENDING
  ACTIVE
}

/// LOGOUT / LOGOUT_ALL / STAFF = คนกด · PHONE_CHANGED = guard พบว่าเบอร์ปัจจุบันของลูกค้าไม่ใช่เบอร์ที่ยืนยัน (ยกเลิกถาวร — เปลี่ยนเบอร์กลับก็ไม่ฟื้น) ·
/// CUSTOMER_DELETED = ลบลูกค้า (CustomerWriteService.remove) หรือ guard พบลูกค้าถูกลบ (กู้จากถังขยะก็ไม่ฟื้น) — review m3
enum ShopAccountRevokeReason {
  LOGOUT
  LOGOUT_ALL
  STAFF
  PHONE_CHANGED
  CUSTOMER_DELETED
}

```

เพิ่มต่อจาก `}` ที่ปิด `model CustomerLineLink` (หลัง `@@map("customer_line_links")`):

```prisma

/// CRM ก้อน 3 — session ของลูกค้าที่ยืนยันตัวตนด้วยรหัส SMS ในหน้าร้าน (`/api/shop/account/*`) · cookie `__session` ถือ token ดิบ ตารางเก็บแค่ sha256
/// PENDING = ถือแถว OTP `shop:<id>` (ยังไม่ยืนยัน · customerId ว่าง) · ยืนยันผ่าน = สร้างแถว ACTIVE ใหม่ด้วย token ใหม่ และตั้ง deletedAt ให้แถว PENDING
/// ข้อยกเว้น hard delete (one-time token — database.md): cron ลบแถว PENDING ที่หมดอายุเกิน 1 วัน · แถว ACTIVE ไม่ลบ (ประวัติ)
/// phoneHash = hashPII(normalizeThaiPhone(เบอร์ข้อความของลูกค้าตอนยืนยัน)) — guard เทียบกับเบอร์ปัจจุบันทุกคำขอ (ไม่ใช้ customers.phone_hash)
model ShopAccountSession {
  id           String                   @id @default(uuid())
  tokenHash    String                   @unique @map("token_hash")
  status       ShopAccountSessionStatus @default(PENDING)
  customerId   String?                  @map("customer_id")
  customer     Customer?                @relation(fields: [customerId], references: [id], onDelete: Restrict)
  phoneHash    String?                  @map("phone_hash")
  remember     Boolean                  @default(false)
  expiresAt    DateTime                 @map("expires_at")
  verifiedAt   DateTime?                @map("verified_at")
  lastSeenAt   DateTime?                @map("last_seen_at")
  revokedAt    DateTime?                @map("revoked_at")
  revokedById  String?                  @map("revoked_by_id")
  revokedBy    User?                    @relation("ShopAccountSessionRevokedBy", fields: [revokedById], references: [id], onDelete: SetNull)
  revokeReason ShopAccountRevokeReason? @map("revoke_reason")
  ipHash       String?                  @map("ip_hash")
  userAgent    String?                  @map("user_agent")
  createdAt    DateTime                 @default(now()) @map("created_at")
  updatedAt    DateTime                 @updatedAt @map("updated_at")
  deletedAt    DateTime?                @map("deleted_at")

  @@index([customerId, status])
  @@index([status, expiresAt])
  @@map("shop_account_sessions")
}
```

ใน `model Customer` ต่อจากบรรทัด `  lineLinks        CustomerLineLink[]`:

```prisma
  shopAccountSessions ShopAccountSession[]
```

ใน `model User {` เป็นบรรทัดแรกของบล็อก (ก่อน `  chatDispatchMemberships ChatDispatchMember[]`):

```prisma
  revokedShopAccountSessions ShopAccountSession[] @relation("ShopAccountSessionRevokedBy")
```

`apps/api/prisma/migrations/20261130120000_shop_account_sessions/migration.sql`:

```sql
-- CRM ก้อน 3 · PR ข-1 — session ของลูกค้าหน้าร้าน (ยืนยันด้วยรหัส SMS) · เพิ่มตารางใหม่อย่างเดียว ไม่แตะตารางเดิม
CREATE TYPE "ShopAccountSessionStatus" AS ENUM ('PENDING', 'ACTIVE');
CREATE TYPE "ShopAccountRevokeReason" AS ENUM ('LOGOUT', 'LOGOUT_ALL', 'STAFF', 'PHONE_CHANGED', 'CUSTOMER_DELETED');

CREATE TABLE "shop_account_sessions" (
    "id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "status" "ShopAccountSessionStatus" NOT NULL DEFAULT 'PENDING',
    "customer_id" TEXT,
    "phone_hash" TEXT,
    "remember" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoked_by_id" TEXT,
    "revoke_reason" "ShopAccountRevokeReason",
    "ip_hash" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "shop_account_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shop_account_sessions_token_hash_key" ON "shop_account_sessions"("token_hash");
CREATE INDEX "shop_account_sessions_customer_id_status_idx" ON "shop_account_sessions"("customer_id", "status");
CREATE INDEX "shop_account_sessions_status_expires_at_idx" ON "shop_account_sessions"("status", "expires_at");

ALTER TABLE "shop_account_sessions" ADD CONSTRAINT "shop_account_sessions_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shop_account_sessions" ADD CONSTRAINT "shop_account_sessions_revoked_by_id_fkey"
    FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
```

- [ ] **Step 4: ตัวช่วย `shop-account-session.util.ts`**

```ts
import { createHash, randomBytes } from 'crypto';
import type { Request, Response } from 'express';
import type { Prisma, ShopAccountRevokeReason } from '@prisma/client';
import { hashPII } from '../../utils/pii.util';
import { normalizeThaiPhone } from '../../utils/thai-phone.util';
import { clientIp } from '../../utils/client-ip.util';

/**
 * CRM ก้อน 3 — cookie ของหน้าร้าน: ชื่อ `__session` เพราะ Firebase Hosting ส่งต่อให้ Cloud Run เฉพาะ cookie ชื่อนี้ ·
 * host-only (ไม่ตั้ง Domain — ห้ามใช้ COOKIE_DOMAIN ของพนักงาน) · Path จำกัดที่ `/api/shop/account` ⇒ เส้นทางอื่นไม่ได้รับ token
 */
export const SHOP_ACCOUNT_COOKIE = '__session';
export const SHOP_ACCOUNT_COOKIE_PATH = '/api/shop/account';
export const SHOP_ACCOUNT_PENDING_TTL_MS = 10 * 60 * 1000;
export const SHOP_ACCOUNT_REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SHOP_ACCOUNT_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const SHOP_ACCOUNT_LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;
export const SHOP_ACCOUNT_REVERIFY_MESSAGE = 'ยืนยันตัวตนอีกครั้ง';
const USER_AGENT_MAX = 300;
const TOKEN_MAX = 128;

export interface ShopAccountPrincipal {
  sessionId: string;
  customerId: string;
  customerName: string;
  expiresAt: Date;
  remember: boolean;
}

export interface ShopAccountRequestMeta {
  ipHash: string | null;
  userAgent: string | null;
}

export interface ShopAccountSessionView {
  verified: true;
  customerName: string;
  expiresAt: string;
  remember: boolean;
}

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * เบอร์ข้อความ → hash ที่ session ผูกไว้ (คิดจาก `customers.phone` — ไม่อ่าน `phone_hash` ซึ่งแถวเก่าบางแถวไม่มีค่า) ·
 * ไม่มีเบอร์ = null (guard ปฏิเสธ) · ไม่มี PII_HASH_SALT = throw (fail closed)
 */
export function sessionPhoneHash(phone: string | null | undefined): string | null {
  const normalized = normalizeThaiPhone(phone);
  if (!normalized) return null;
  return hashPII(normalized, process.env.PII_HASH_SALT ?? '');
}

/** ตอนสร้างแถว — ใช้ตรวจย้อน ไม่ใช้ตัดสินสิทธิ์ · ไม่มี salt = ไม่เก็บ ip */
export function requestMetaOf(req: Request): ShopAccountRequestMeta {
  let ipHash: string | null = null;
  try {
    ipHash = hashPII(clientIp(req), process.env.PII_HASH_SALT ?? '') || null;
  } catch {
    ipHash = null;
  }
  const ua = req.headers['user-agent'];
  return {
    ipHash,
    userAgent: typeof ua === 'string' && ua ? ua.slice(0, USER_AGENT_MAX) : null,
  };
}

export function readSessionCookie(req: Request): string | null {
  const raw = (req.cookies as Record<string, unknown> | undefined)?.[SHOP_ACCOUNT_COOKIE];
  return typeof raw === 'string' && raw.length > 0 && raw.length <= TOKEN_MAX ? raw : null;
}

const baseCookie = () => ({
  httpOnly: true,
  secure: true,
  sameSite: 'strict' as const,
  path: SHOP_ACCOUNT_COOKIE_PATH,
});

export function setPendingSessionCookie(res: Response, token: string): void {
  res.cookie(SHOP_ACCOUNT_COOKIE, token, { ...baseCookie(), maxAge: SHOP_ACCOUNT_PENDING_TTL_MS });
}

/** remember = จำเครื่อง 30 วัน · ไม่ remember = cookie หมดเมื่อปิดเบราว์เซอร์ (แถวหมดอายุ 12 ชม.) */
export function setActiveSessionCookie(res: Response, token: string, remember: boolean): void {
  res.cookie(
    SHOP_ACCOUNT_COOKIE,
    token,
    remember ? { ...baseCookie(), maxAge: SHOP_ACCOUNT_REMEMBER_TTL_MS } : baseCookie(),
  );
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SHOP_ACCOUNT_COOKIE, baseCookie());
}

/**
 * ตาข่ายกันคำตอบถูกเก็บ: middleware กลางของ `/api/*` (`app.setup.ts:77-80`) ตั้ง `no-store, no-cache, must-revalidate, private` ไว้แล้ว —
 * ไม่ทับค่าที่แรงกว่า (review m10) · ตั้ง `no-store` เฉพาะเมื่อไม่มีหรือไม่มีคำนี้
 */
export function setNoStore(res: Response): void {
  const current = res.getHeader('Cache-Control');
  if (typeof current === 'string' && current.includes('no-store')) return;
  res.setHeader('Cache-Control', 'no-store');
}

export function toSessionView(p: ShopAccountPrincipal): ShopAccountSessionView {
  return {
    verified: true,
    customerName: p.customerName,
    expiresAt: p.expiresAt.toISOString(),
    remember: p.remember,
  };
}

/**
 * ยกเลิก session ที่ยังใช้ได้ — ลูกค้าออกจากระบบ (แถวเดียว / ทุกเครื่อง) หรือพนักงานยกเลิกให้ · คืนจำนวนแถวที่ยกเลิก ·
 * เรียกใน tx ของผู้เรียกได้ (managed) · audit เป็นหน้าที่ของผู้เรียก (หลัง commit)
 */
export async function revokeShopAccountSessions(
  client: Pick<Prisma.TransactionClient, 'shopAccountSession'>,
  where: { customerId: string } | { id: string },
  reason: ShopAccountRevokeReason,
  revokedById: string | null,
  now: Date = new Date(),
): Promise<number> {
  const { count } = await client.shopAccountSession.updateMany({
    where: { ...where, status: 'ACTIVE', revokedAt: null, deletedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now, revokedById, revokeReason: reason },
  });
  return count;
}
```

`apps/api/src/cli/factory-reset-tables.ts` — ใน `WIPE_TABLES` ต่อจากบรรทัด `  'chatbot_otp_requests',`:

```ts
  'shop_account_sessions',          // CRM ก้อน 3 — session หน้าร้าน (อ้างลูกค้าที่เก็บไว้ · ลูกค้ายืนยันใหม่ได้)
```

`apps/api/src/cli/factory-reset-tables.spec.ts` — เพิ่มใน describe เดิม:

```ts
  it('shop_account_sessions is wiped (session หน้าร้าน — ลูกค้ายืนยันใหม่ได้) and not kept', () => {
    expect(WIPE_TABLES.has('shop_account_sessions')).toBe(true);
    expect(KEEP_TABLES.has('shop_account_sessions')).toBe(false);
  });
```

- [ ] **Step 5: generate + migrate + รันเทส**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
npx prisma format
npx prisma generate
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" npx prisma migrate deploy
npx prisma migrate diff --from-url "postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" --to-schema-datamodel prisma/schema.prisma --script | grep -i "shop_account"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account-session.util.spec.ts src/cli/factory-reset-tables.spec.ts -w 2
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/shop-account/shop-account-session.util.ts src/modules/shop-account/__tests__/shop-account-session.util.spec.ts src/cli/factory-reset-tables.ts src/cli/factory-reset-tables.spec.ts
```

Expected: `migrate deploy` ใช้ `20261130120000_shop_account_sessions` · `migrate diff … | grep` ไม่มีผลลัพธ์ (schema ตรง migration · ส่วนต่างอื่นของฐานที่มีมาก่อนไม่เกี่ยว) · `prisma format` แก้แค่ช่องว่าง · เทส PASS · `tsc` / eslint ไม่มี error

- [ ] **Step 6: หยุด — ไม่ commit**

---

### Task 4: `VerificationService` — เจ้าของคำขอแบบหน้าร้าน · เพดาน/งบ SMS · เลือกลูกค้าเมื่อเบอร์ซ้ำแบบแน่นอน

**Files:**
- Create: `apps/api/src/modules/chatbot-finance/services/shop-otp-policy.ts`
- Create: `apps/api/src/modules/chatbot-finance/services/shop-otp-policy.spec.ts`
- Create: `apps/api/src/modules/chatbot-finance/services/verification-shop-otp.db.spec.ts`
- Modify: `apps/api/src/modules/chatbot-finance/services/verification.service.ts` (import · `IssuedOtp` บรรทัด 80-86 · constructor 133-145 · `issueOtpLocked` 254-363 · `verifyOtp` 437-474 · `dispatchOtpSms` 819-841 · `handleSmsFailure` 847-883 · เมธอดใหม่)
- Modify: `apps/api/src/modules/chatbot-finance/services/verification.service.spec.ts` (เพิ่ม 1 เทสใน `describe('requestOtp')`)
- Modify: `apps/api/src/modules/staff-notify/staff-event-catalog.ts` · `apps/api/src/modules/staff-notify/__tests__/staff-notify-rules.service.spec.ts:25-33,51,74,80` (รายการเหตุการณ์ทั้งชุด + จำนวน — review m1) · `apps/api/src/modules/staff-notify/__tests__/staff-notify.controller.spec.ts:37`

**Interfaces:**
- Produces (`shop-otp-policy.ts`): `SHOP_OTP_SUBJECT_PREFIX = 'shop:'` · `shopOtpSubjectKey(pendingSessionId: string): string` · `SHOP_OTP_DAILY_REQUESTS_PER_CUSTOMER = 3` · `SHOP_OTP_QUOTA_KEY_PREFIX = 'otp-quota:shop-customer:'` · `SHOP_OTP_SMS_BUDGET_KEY = 'otp-quota:shop-sms-budget'` · `SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY = 'shop_otp_daily_sms_budget'` · `SHOP_OTP_DEFAULT_DAILY_SMS_BUDGET = 100` · `SHOP_OTP_BUDGET_EXHAUSTED_CODE = 'SHOP_OTP_BUDGET_EXHAUSTED'` · `SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE` · `parseShopOtpDailySmsBudget(raw): number` · `readShopOtpDailySmsBudget(client): Promise<number>` · `shopOtpBudgetAlertAt(budget): number | null` · `OTP_SMS_MAX_CHARS = 70` · `otpSmsText(otp): string`
- Produces (`VerificationService`):
  - `requestShopOtp(params: { pendingSessionId: string; phone: string }): Promise<{ maskedPhone: string; expiresInSeconds: number }>` — งบหมด = `HttpException` 429 `{ code: 'SHOP_OTP_BUDGET_EXHAUSTED', message }`
  - `verifyShopOtp(params: { pendingSessionId: string; otp: string }): Promise<{ customerId: string; customerName: string; customerPhone: string; otpRowId: string }>` — **ไม่ลบแถว OTP** (ผู้เรียกลบใน tx เดียวกับการเปิด session) · ไม่ผูกอะไรกับ LINE
  - constructor เพิ่มพารามิเตอร์สุดท้าย `@Optional() private staffNotify?: StaffNotifyService`
- Produces (catalog): `StaffEventKey` เพิ่ม `'shop.otp_budget'`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — `shop-otp-policy.spec.ts`**

```ts
import {
  OTP_SMS_MAX_CHARS,
  SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE,
  otpSmsText,
  parseShopOtpDailySmsBudget,
  readShopOtpDailySmsBudget,
  shopOtpBudgetAlertAt,
  shopOtpSubjectKey,
} from './shop-otp-policy';

describe('shop-otp-policy', () => {
  it('ข้อความ SMS = ข้อความเดิมของ LINE ทุกตัวอักษร และไม่เกิน 70 ตัว (1 เครดิต)', () => {
    expect(otpSmsText('123456')).toBe('BESTCHOICE: รหัส OTP ของคุณคือ 123456 (ใช้ได้ใน 5 นาที)');
    expect(otpSmsText('999999').length).toBeLessThanOrEqual(OTP_SMS_MAX_CHARS);
    expect(OTP_SMS_MAX_CHARS).toBe(70);
  });

  it.each([
    [undefined, 100],
    [null, 100],
    ['', 100],
    ['abc', 100],
    ['12.5', 100],
    ['-1', 100],
    ['100000', 100],
    ['0', 0],
    ['50', 50],
    [' 80 ', 80],
  ])('งบ %p → %p', (raw, expected) => {
    expect(parseShopOtpDailySmsBudget(raw as string | null | undefined)).toBe(expected);
  });

  it('อ่านงบจาก SystemConfig · อ่านไม่ได้ = 100', async () => {
    const ok = { systemConfig: { findFirst: jest.fn().mockResolvedValue({ value: '7' }) } };
    await expect(readShopOtpDailySmsBudget(ok as never)).resolves.toBe(7);
    expect(ok.systemConfig.findFirst.mock.calls[0][0].where).toEqual({
      key: 'shop_otp_daily_sms_budget',
      deletedAt: null,
    });
    const none = { systemConfig: { findFirst: jest.fn().mockResolvedValue(null) } };
    await expect(readShopOtpDailySmsBudget(none as never)).resolves.toBe(100);
    const broken = { systemConfig: { findFirst: jest.fn().mockRejectedValue(new Error('db')) } };
    await expect(readShopOtpDailySmsBudget(broken as never)).resolves.toBe(100);
  });

  it('จุดเตือน 80%', () => {
    expect(shopOtpBudgetAlertAt(100)).toBe(80);
    expect(shopOtpBudgetAlertAt(5)).toBe(4);
    expect(shopOtpBudgetAlertAt(1)).toBe(1);
    expect(shopOtpBudgetAlertAt(0)).toBeNull();
  });

  it('คีย์แถว OTP ของหน้าร้านไม่ชนกับ LINE (U + hex) และข้อความงบหมดตามสเปก', () => {
    expect(shopOtpSubjectKey('abc')).toBe('shop:abc');
    expect(SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE).toBe(
      'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา',
    );
  });
});
```

เพิ่มใน `verification.service.spec.ts` ภายใน `describe('requestOtp')` (ต่อจากเทส "normalizes +66 format phone number"):

```ts
    it('CRM ก้อน 3: เบอร์ซ้ำ — เลือกลูกค้าที่สร้างก่อนแบบแน่นอน (createdAt แล้ว id)', async () => {
      prisma.customer.findFirst.mockResolvedValue({ id: 'c1', name: 'สมชาย', phone: '0891234567' });

      await service.requestOtp({ lineUserId: 'U123', phone: '0891234567' });

      expect(prisma.customer.findFirst.mock.calls[0][0].orderBy).toEqual([
        { createdAt: 'asc' },
        { id: 'asc' },
      ]);
    });
```

- [ ] **Step 2: เขียน DB spec ที่ล้มก่อน — `verification-shop-otp.db.spec.ts`**

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/chatbot-finance/services/verification-shop-otp.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — รหัส SMS ของหน้าร้านบน Postgres จริง (VerificationService ตัวเดียวกับ LINE · เจ้าของคำขอ `shop:<id แถว PENDING>`):
 *  1. คำตอบเหมือนกันทุกไบต์ เบอร์มี/ไม่มี + รอเวลาตอบขั้นต่ำ
 *  2. ผิด 3 ครั้ง = ล็อก รหัสถูกก็ใช้ไม่ได้
 *  3. 3 รหัส/ลูกค้า/วัน (แยกจาก LINE) — ครั้งที่ 4 ไม่ส่ง SMS · LINE ของลูกค้าคนเดียวกันยังได้ SMS
 *  4. งบหมด = 429 ข้อความเดียวทุกเบอร์ ไม่ส่ง SMS
 *  5. ถึง 80% แจ้งเจ้าของครั้งเดียว
 *  6. ส่ง SMS ไม่สำเร็จ = คืนงบเสมอ · คืนโควตาลูกค้าเฉพาะเมื่อรหัสยังไม่ถูกเดา
 *  7. เบอร์ซ้ำ = ลูกค้าที่สร้างก่อน ทั้งหน้าร้านและ LINE
 *  8. ยืนยันผ่านไม่ผูกอะไรกับ LINE และไม่ลบแถว OTP (ผู้เรียกลบใน tx ของ session)
 *  9. เบอร์ของลูกค้าเปลี่ยนระหว่างขอกับยืนยัน = ไม่ผ่าน
 * เขียน/ลบแถวจริง — ฐานต้องชื่อ test_db หรือลงท้าย _test · แถวงบ `otp-quota:shop-sms-budget` และค่าตั้ง `shop_otp_daily_sms_budget`
 * เป็นของทั้งฐาน — สเปคล้างก่อนทุกเทสและหลังจบ
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { HttpException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { VerificationService } from './verification.service';
import {
  SHOP_OTP_BUDGET_EXHAUSTED_CODE,
  SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE,
  SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY,
  SHOP_OTP_QUOTA_KEY_PREFIX,
  SHOP_OTP_SMS_BUDGET_KEY,
  shopOtpSubjectKey,
} from './shop-otp-policy';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';

const prisma = new PrismaClient();
const tag = `shotp-${Date.now()}`;
const digits = () => String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8);
const customerIds: string[] = [];
let seq = 0;
const pending = () => `${tag}-p${++seq}`;

const sms = { sendSmsFromQueue: jest.fn().mockResolvedValue(undefined) };
const staffNotify = { notify: jest.fn().mockResolvedValue({}) };
let verification: VerificationService;

const lastOtp = () =>
  (sms.sendSmsFromQueue.mock.calls.at(-1)?.[1] as string).match(/(\d{6})/)![1];
const wrongOf = (otp: string) => String((Number(otp) + 1) % 1_000_000).padStart(6, '0');
const settle = () => verification._settleSmsDispatchesForTests();
const setBudget = (value: string) =>
  prisma.systemConfig.upsert({
    where: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY },
    create: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY, value },
    update: { value, deletedAt: null },
  });
const budgetUsed = async () =>
  (await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: SHOP_OTP_SMS_BUDGET_KEY } }))
    ?.attempts ?? 0;

async function customer(phone: string, createdAt?: Date) {
  const c = await prisma.customer.create({
    data: { name: `ทดสอบ ${tag} ${customerIds.length}`, phone, ...(createdAt ? { createdAt } : {}) },
  });
  customerIds.push(c.id);
  return c;
}

beforeAll(() => {
  assertTestDatabase();
  verification = new VerificationService(
    prisma as never,
    sms as never,
    { isEnabled: jest.fn().mockResolvedValue(false) } as never,
    { log: jest.fn().mockResolvedValue(undefined) } as never,
    undefined,
    undefined,
    undefined,
    staffNotify as never,
  );
  verification._setResponseFloorForTests(0);
});

beforeEach(async () => {
  sms.sendSmsFromQueue.mockReset().mockResolvedValue(undefined);
  staffNotify.notify.mockClear();
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      OR: [
        { lineUserId: { contains: tag } },
        { lineUserId: SHOP_OTP_SMS_BUDGET_KEY },
        { customerId: { in: customerIds } },
      ],
    },
  });
  await prisma.systemConfig.deleteMany({ where: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY } });
});

afterAll(async () => {
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      OR: [
        { lineUserId: { contains: tag } },
        { lineUserId: SHOP_OTP_SMS_BUDGET_KEY },
        { customerId: { in: customerIds } },
      ],
    },
  });
  await prisma.systemConfig.deleteMany({ where: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY } });
  await prisma.customerLineLink.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

it('1. เบอร์มี/ไม่มี ได้คำตอบเดียวกัน · รอเวลาตอบขั้นต่ำ 1 วินาที', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  verification._setResponseFloorForTests(1000);
  try {
    const t0 = Date.now();
    const known = await verification.requestShopOtp({ pendingSessionId: pending(), phone });
    const t1 = Date.now();
    const unknown = await verification.requestShopOtp({
      pendingSessionId: pending(),
      phone: `06${digits()}`,
    });
    const t2 = Date.now();
    expect(Object.keys(known)).toEqual(Object.keys(unknown));
    expect(known.expiresInSeconds).toBe(unknown.expiresInSeconds);
    expect(t1 - t0).toBeGreaterThanOrEqual(990);
    expect(t2 - t1).toBeGreaterThanOrEqual(990);
  } finally {
    verification._setResponseFloorForTests(0);
  }
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(1);
});

it('2. ผิด 3 ครั้ง = ล็อก รหัสถูกก็ใช้ไม่ได้', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const otp = lastOtp();
  for (let i = 0; i < 3; i++) {
    await expect(verification.verifyShopOtp({ pendingSessionId: p, otp: wrongOf(otp) })).rejects.toThrow();
  }
  await expect(verification.verifyShopOtp({ pendingSessionId: p, otp })).rejects.toThrow(
    /ใส่ OTP ผิดครบ 3 ครั้งแล้ว/,
  );
});

it('3. 3 รหัส/ลูกค้า/วัน — ครั้งที่ 4 ไม่ส่ง SMS · LINE ยังได้ SMS (คนละเพดาน)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  for (let i = 0; i < 4; i++) {
    await verification.requestShopOtp({ pendingSessionId: pending(), phone });
  }
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(3);
  const quota = await prisma.chatbotOtpRequest.findUnique({
    where: { lineUserId: `${SHOP_OTP_QUOTA_KEY_PREFIX}${c.id}` },
  });
  expect(quota?.attempts).toBe(3);

  await verification.requestOtp({ lineUserId: `U${tag}-line3`, phone });
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(4);
});

it('4. งบหมด = 429 ข้อความเดียวทุกเบอร์ ไม่ส่ง SMS', async () => {
  await setBudget('1');
  const phoneA = `09${digits()}`;
  const phoneB = `09${digits()}`;
  await customer(phoneA);
  await customer(phoneB);
  await verification.requestShopOtp({ pendingSessionId: pending(), phone: phoneA });
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(1);

  for (const phone of [phoneB, `06${digits()}`]) {
    const err = await verification
      .requestShopOtp({ pendingSessionId: pending(), phone })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(429);
    expect((err as HttpException).getResponse()).toEqual({
      code: SHOP_OTP_BUDGET_EXHAUSTED_CODE,
      message: SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE,
    });
  }
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(1);

  await setBudget('0');
  await expect(
    verification.requestShopOtp({ pendingSessionId: pending(), phone: phoneA }),
  ).rejects.toBeInstanceOf(HttpException);
});

it('5. ใช้งบถึง 80% แจ้งเจ้าของครั้งเดียว', async () => {
  await setBudget('5');
  const a = `09${digits()}`;
  const b = `09${digits()}`;
  await customer(a);
  await customer(b);
  for (const phone of [a, a, a, b, b]) {
    await verification.requestShopOtp({ pendingSessionId: pending(), phone });
  }
  await settle();
  expect(await budgetUsed()).toBe(5);
  expect(staffNotify.notify).toHaveBeenCalledTimes(1);
  expect(staffNotify.notify.mock.calls[0][0]).toBe('shop.otp_budget');
  expect(staffNotify.notify.mock.calls[0][1]).toMatchObject({
    title: 'งบรหัส SMS หน้าร้านใช้ไปแล้ว 80%',
  });
});

it('6. ส่ง SMS ไม่สำเร็จ = คืนงบเสมอ · คืนโควตาลูกค้าเฉพาะเมื่อรหัสยังไม่ถูกเดา', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const quotaKey = `${SHOP_OTP_QUOTA_KEY_PREFIX}${c.id}`;

  sms.sendSmsFromQueue.mockRejectedValueOnce(new Error('provider down'));
  await verification.requestShopOtp({ pendingSessionId: pending(), phone });
  await settle();
  expect(await budgetUsed()).toBe(0);
  expect(
    (await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: quotaKey } }))?.attempts,
  ).toBe(0);

  let fail!: (e: Error) => void;
  sms.sendSmsFromQueue.mockImplementationOnce(
    () => new Promise((_resolve, reject) => (fail = reject)),
  );
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await expect(verification.verifyShopOtp({ pendingSessionId: p, otp: '000000' })).rejects.toThrow();
  fail(new Error('provider down'));
  await settle();
  expect(await budgetUsed()).toBe(0);
  expect(
    (await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: quotaKey } }))?.attempts,
  ).toBe(1);
});

it('6ข. ยิงพร้อมกัน: งบ 3 = ส่ง SMS 3 ข้อความพอดี · ที่เหลือได้คำตอบปกติ (แถวหลอก) หรือ 429 งบหมด (review m2c)', async () => {
  await setBudget('3');
  const phones = Array.from({ length: 6 }, () => `09${digits()}`);
  for (const phone of phones) await customer(phone);
  // คนละแถว PENDING = คนละล็อก ⇒ ทำงานพร้อมกันจริง · ตัวกันคือ updateManyAndReturn `attempts < budget` ของแถวงบ
  const results = await Promise.allSettled(
    phones.map((phone) => verification.requestShopOtp({ pendingSessionId: pending(), phone })),
  );
  await settle();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(3);
  expect(await budgetUsed()).toBe(3);
  for (const r of results) {
    if (r.status === 'rejected') {
      expect(r.reason).toBeInstanceOf(HttpException);
      expect((r.reason as HttpException).getStatus()).toBe(429);
    }
  }
});

it('6ค. ลูกค้าคนเดียว 5 คำขอพร้อมกัน = SMS ไม่เกิน 3 (เพดานต่อลูกค้า) · ทุกคำขอได้คำตอบเดียวกัน (review m2c)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      verification.requestShopOtp({ pendingSessionId: pending(), phone }),
    ),
  );
  await settle();
  expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(3);
  expect(
    (
      await prisma.chatbotOtpRequest.findUnique({
        where: { lineUserId: `${SHOP_OTP_QUOTA_KEY_PREFIX}${c.id}` },
      })
    )?.attempts,
  ).toBe(3);
});

it('7. เบอร์ซ้ำ = ลูกค้าที่สร้างก่อน ทั้งหน้าร้านและ LINE', async () => {
  const phone = `09${digits()}`;
  const older = await customer(phone, new Date('2026-01-01T00:00:00.000Z'));
  await customer(phone, new Date('2026-06-01T00:00:00.000Z'));
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const res = await verification.verifyShopOtp({ pendingSessionId: p, otp: lastOtp() });
  expect(res.customerId).toBe(older.id);

  const line = `U${tag}-dup`;
  await verification.requestOtp({ lineUserId: line, phone });
  const row = await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: line } });
  expect(row?.customerId).toBe(older.id);
});

it('8. ยืนยันผ่านไม่ผูก LINE และไม่ลบแถว OTP', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const res = await verification.verifyShopOtp({ pendingSessionId: p, otp: lastOtp() });
  expect(res).toMatchObject({ customerId: c.id, customerPhone: phone });
  expect(await prisma.customerLineLink.count({ where: { customerId: c.id } })).toBe(0);
  const row = await prisma.chatbotOtpRequest.findUnique({
    where: { lineUserId: shopOtpSubjectKey(p) },
  });
  expect(row?.id).toBe(res.otpRowId);
});

it('9. เบอร์ของลูกค้าเปลี่ยนระหว่างขอกับยืนยัน = ไม่ผ่าน และทิ้งรหัส', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const p = pending();
  await verification.requestShopOtp({ pendingSessionId: p, phone });
  await settle();
  const otp = lastOtp();
  await prisma.customer.update({ where: { id: c.id }, data: { phone: `08${digits()}` } });
  await expect(verification.verifyShopOtp({ pendingSessionId: p, otp })).rejects.toThrow(
    'ไม่พบข้อมูลลูกค้า',
  );
  expect(
    await prisma.chatbotOtpRequest.findUnique({ where: { lineUserId: shopOtpSubjectKey(p) } }),
  ).toBeNull();
});
```

- [ ] **Step 3: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/chatbot-finance/services/shop-otp-policy.spec.ts src/modules/chatbot-finance/services/verification.service.spec.ts -w 2
```

Expected: FAIL — `Cannot find module './shop-otp-policy'` และเทส `orderBy` ได้ `undefined`

- [ ] **Step 4: `shop-otp-policy.ts`**

```ts
import type { Prisma } from '@prisma/client';

/**
 * CRM ก้อน 3 — กติการหัส SMS ของหน้าร้าน (ใช้ `VerificationService` ตัวเดียวกับ LINE แต่เพดานแยก)
 * แถวทั้งหมดอยู่ในตาราง `chatbot_otp_requests` เดิม (คีย์ `line_user_id` — LINE user id จริงเป็น `U` + hex 32 ตัว ชนกันไม่ได้):
 *   แถวรหัส `shop:<id ของแถว PENDING ใน shop_account_sessions>` · โควตาลูกค้า `otp-quota:shop-customer:<customerId>` ·
 *   งบ SMS รวมของหน้าร้าน `otp-quota:shop-sms-budget` (`attempts` = จำนวน SMS ที่ส่งวันนี้ · หมดอายุเที่ยงคืนไทยถัดไป)
 */
export const SHOP_OTP_SUBJECT_PREFIX = 'shop:';
export function shopOtpSubjectKey(pendingSessionId: string): string {
  return `${SHOP_OTP_SUBJECT_PREFIX}${pendingSessionId}`;
}

/** ตัวคุมการเดารหัส: เดาได้ไม่เกิน 3 × 3 = 9 ครั้ง/ลูกค้า/วันจากหน้าร้าน · แยกจากเพดาน 8 ของ LINE (ผู้อื่นเผาโควตา LINE ไม่ได้) */
export const SHOP_OTP_DAILY_REQUESTS_PER_CUSTOMER = 3;
export const SHOP_OTP_QUOTA_KEY_PREFIX = 'otp-quota:shop-customer:';
export const SHOP_OTP_SMS_BUDGET_KEY = 'otp-quota:shop-sms-budget';
export const SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY = 'shop_otp_daily_sms_budget';
export const SHOP_OTP_DEFAULT_DAILY_SMS_BUDGET = 100;
export const SHOP_OTP_BUDGET_EXHAUSTED_CODE = 'SHOP_OTP_BUDGET_EXHAUSTED';
export const SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE =
  'ตอนนี้ส่งรหัสทางหน้าร้านไม่ได้ชั่วคราว ดูสัญญาได้ใน LINE น้องเบส หรือโทรหาสาขา';

/** ไม่มีแถว / ไม่ใช่จำนวนเต็ม 0–99999 = 100 · `0` = ปิดการส่งรหัสหน้าร้านโดยตั้งใจ */
export function parseShopOtpDailySmsBudget(raw: string | null | undefined): number {
  const value = raw?.trim() ?? '';
  return /^\d{1,5}$/.test(value) ? Number(value) : SHOP_OTP_DEFAULT_DAILY_SMS_BUDGET;
}

export async function readShopOtpDailySmsBudget(
  client: Pick<Prisma.TransactionClient, 'systemConfig'>,
): Promise<number> {
  try {
    const row = await client.systemConfig.findFirst({
      where: { key: SHOP_OTP_DAILY_SMS_BUDGET_CONFIG_KEY, deletedAt: null },
      select: { value: true },
    });
    return parseShopOtpDailySmsBudget(row?.value);
  } catch {
    return SHOP_OTP_DEFAULT_DAILY_SMS_BUDGET;
  }
}

/** ครั้งที่ทำให้ใช้งบถึง 80% (ปัดขึ้น) — แจ้งเจ้าของเมื่อ SMS ครั้งนั้นออก · งบ 0 = ไม่มีจุดเตือน */
export function shopOtpBudgetAlertAt(budget: number): number | null {
  return budget >= 1 ? Math.ceil(budget * 0.8) : null;
}

/** ภาษาไทย 1 SMS = 70 ตัว — เกินเป็น 2 เครดิต · ข้อความเดียวกับ LINE */
export const OTP_SMS_MAX_CHARS = 70;
export function otpSmsText(otp: string): string {
  return `BESTCHOICE: รหัส OTP ของคุณคือ ${otp} (ใช้ได้ใน 5 นาที)`;
}
```

- [ ] **Step 5: แก้ `verification.service.ts`**

(5.1) import ด้านบน:
- แทนบล็อก `import { Injectable, Logger, BadRequestException, ConflictException, NotFoundException, Optional } from '@nestjs/common';` (บรรทัด 1-8) ด้วย

```ts
import {
  Injectable,
  Logger,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  Optional,
} from '@nestjs/common';
```

- `import { bangkokCalendarParts, bangkokMidnight } from '../../../utils/date.util';` → `import { bangkokCalendarParts, bangkokDateString, bangkokMidnight } from '../../../utils/date.util';`
- `import { LineChannelType, Prisma } from '@prisma/client';` → `import { ChatbotOtpRequest, LineChannelType, Prisma } from '@prisma/client';`
- เพิ่มต่อจาก `import { runWithTransactionRetry } from '../../../utils/transaction-retry.util';`:

```ts
import { StaffNotifyService } from '../../staff-notify/staff-notify.service';
import {
  SHOP_OTP_BUDGET_EXHAUSTED_CODE,
  SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE,
  SHOP_OTP_DAILY_REQUESTS_PER_CUSTOMER,
  SHOP_OTP_QUOTA_KEY_PREFIX,
  SHOP_OTP_SMS_BUDGET_KEY,
  otpSmsText,
  readShopOtpDailySmsBudget,
  shopOtpBudgetAlertAt,
  shopOtpSubjectKey,
} from './shop-otp-policy';
```

(5.2) แทน `type IssuedOtp = { … };` (บรรทัด 80-86) ด้วย:

```ts
type IssuedOtp = {
  otp: string;
  hash: string;
  phone: string;
  quotaKeys: string[];
  /** CRM ก้อน 3 — แถวนับที่คืนเสมอเมื่อส่ง SMS ไม่สำเร็จ (งบ SMS ของหน้าร้าน: ส่งไม่ออก = ไม่มีค่าใช้จ่าย) · LINE = [] */
  refundAlwaysKeys: string[];
  attemptsAtIssue: number;
  /** tag Sentry ของ SMS ที่ล้ม — LINE = 'finance-verify' (ค่าเดิม) · หน้าร้าน = 'shop-account' */
  flow: 'finance-verify' | 'shop-account';
  /** หน้าร้าน — จำนวน SMS ของวันนี้หลังนับครั้งนี้ (ใช้ตัดสินจุดเตือน 80%) */
  budgetUsed?: number;
};
```

(5.3) constructor — เพิ่มพารามิเตอร์ต่อจาก `@Optional() private moduleRef?: ModuleRef,`:

```ts
    // CRM ก้อน 3 — แจ้งเจ้าของเมื่องบ SMS หน้าร้านถึง 80% (โมดูล staff-notify เป็น @Global · ไม่มี = ข้าม)
    @Optional() private staffNotify?: StaffNotifyService,
```

(5.4) ใน `issueOtpLocked` แทนบล็อก

```ts
    if (existing && now.getTime() - existing.lastRequestAt.getTime() < OTP_REQUEST_COOLDOWN_MS) {
      throw new BadRequestException(
        this.cooldownMessage(
          OTP_REQUEST_COOLDOWN_MS - (now.getTime() - existing.lastRequestAt.getTime()),
        ),
      );
    }
    // I1: ผิดครบแล้วในช่วงเดิม → ขอรหัสใหม่ไม่ได้จนหมดช่วง (เดิม upsert รีเซ็ต attempts เป็น 0 ทุกครั้ง)
    if (existing && existing.expiresAt > now && existing.attempts >= OTP_MAX_ATTEMPTS) {
      throw new BadRequestException(this.lockedOutMessage(existing.expiresAt, now));
    }
```

ด้วย `    this.assertRequestAllowed(existing, now);` · แทนบล็อก

```ts
    // Search with multiple Thai phone formats (DB may store 0812345678 or 081-234-5678)
    const digits = phone.replace(/\D/g, '');
    const phoneVariants = [digits];
    if (digits.length === 10) {
      phoneVariants.push(`${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`);
      phoneVariants.push(`${digits.slice(0, 3)}-${digits.slice(3)}`);
    }
    const customer = await tx.customer.findFirst({
      where: { phone: { in: phoneVariants }, deletedAt: null },
      select: { id: true, name: true, phone: true },
    });
```

ด้วย `    const customer = await this.findCustomerByPhone(tx, phone);` · และแทนบรรทัดคืนค่าท้ายเมธอด `    return { otp, hash, phone: customerPhone, quotaKeys, attemptsAtIssue };` ด้วย

```ts
    return {
      otp,
      hash,
      phone: customerPhone,
      quotaKeys,
      refundAlwaysKeys: [],
      attemptsAtIssue,
      flow: 'finance-verify',
    };
```

(5.5) ใน `verifyOtp` (ทางจริง) แทนตั้งแต่บรรทัด `// I1: กิน attempt ก่อนเทียบรหัสด้วย UPDATE … WHERE attempts < max AND expires_at > now RETURNING` จนจบบล็อก `if (!this.otpMatches(otpInput, consumed.hash)) { … }` (บรรทัด 434-474) ด้วย:

```ts
    const now = new Date();
    const consumed = await this.consumeAndMatchOtp(params.lineUserId, otpInput, now);
```

(บรรทัด `const now = new Date();` เดิมอยู่ในช่วงที่ถูกแทน — ต้องมีบรรทัดเดียว)

(5.6) เพิ่มเมธอดสาธารณะต่อจาก `verifyOtp` (ก่อน `/** เช็คว่า lineUserId นี้ verify แล้วหรือยัง */`):

```ts
  /**
   * CRM ก้อน 3 — ขอรหัสจากหน้าร้าน: เจ้าของคำขอ = แถว PENDING ของ `shop_account_sessions` (คีย์ `shop:<id>`) · ใช้ตัวสร้างรหัส ·
   * แถวหลอก · cooldown 60 วิ (ล็อก `otp-request:shop:<id>`) · เวลาตอบขั้นต่ำ ชุดเดียวกับ LINE · เพดานแยก: 3 รหัส/ลูกค้า/วัน + งบ SMS รวม
   * ของหน้าร้าน (ตัดสินก่อนค้นเบอร์ — งบหมด = 429 ข้อความเดียวทุกเบอร์) · **ไม่ใช้โหมดทดสอบ** (session หน้าร้านเปิดข้อมูลสัญญาทันที)
   */
  async requestShopOtp(params: { pendingSessionId: string; phone: string }): Promise<{
    maskedPhone: string;
    expiresInSeconds: number;
  }> {
    const phone = this.normalizePhone(params.phone);
    if (!phone) throw new BadRequestException('เบอร์โทรไม่ถูกต้อง');

    const startedAt = Date.now();
    const response = {
      maskedPhone: maskPhone(phone),
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    };
    const key = shopOtpSubjectKey(params.pendingSessionId);
    const budget = await readShopOtpDailySmsBudget(this.prisma);
    const issued = await this.withOtpRequestLock(key, (tx) =>
      this.issueShopOtpLocked(tx, key, phone, budget, new Date()),
    );
    if (issued) {
      this.dispatchOtpSms(key, issued);
      this.alertShopBudgetIfThreshold(issued.budgetUsed, budget);
    }
    await this.waitForResponseFloor(startedAt);
    return response;
  }

  /**
   * CRM ก้อน 3 — ยืนยันรหัสของหน้าร้าน: กิน attempt แบบ atomic ชุดเดียวกับ LINE · ถูก = คืนลูกค้า (ไม่ผูกอะไรกับ LINE) ·
   * **ไม่ลบแถว OTP** — `ShopAccountSessionService.verify` ลบในธุรกรรมเดียวกับการเปิด session · เบอร์ของลูกค้าเปลี่ยนหลังส่งรหัส =
   * ไม่ผ่าน (รหัสพิสูจน์เบอร์เดิม)
   */
  async verifyShopOtp(params: { pendingSessionId: string; otp: string }): Promise<{
    customerId: string;
    customerName: string;
    customerPhone: string;
    otpRowId: string;
  }> {
    const otpInput = params.otp.replace(/\D/g, '');
    if (otpInput.length !== OTP_LENGTH) {
      throw new BadRequestException(`รหัส OTP ต้องเป็นตัวเลข ${OTP_LENGTH} หลัก`);
    }
    const consumed = await this.consumeAndMatchOtp(
      shopOtpSubjectKey(params.pendingSessionId),
      otpInput,
      new Date(),
    );
    const customer = await this.prisma.customer.findFirst({
      where: { id: consumed.customerId, deletedAt: null },
      select: { id: true, name: true, phone: true },
    });
    const sentTo = this.normalizePhone(consumed.phone);
    const current = customer?.phone ? this.normalizePhone(customer.phone) : null;
    if (!customer?.phone || !sentTo || sentTo !== current) {
      await this.prisma.chatbotOtpRequest.deleteMany({ where: { id: consumed.id } });
      throw new NotFoundException('ไม่พบข้อมูลลูกค้า');
    }
    return {
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      otpRowId: consumed.id,
    };
  }
```

(5.7) เพิ่มเมธอดส่วนตัวต่อจาก `reportQuotaHit` (ก่อน `/** ไม่ใช่ hex 64 ตัว ⇒ ไม่มีรหัส 6 หลักใดที่ sha256 แล้วตรง */`):

```ts
  /** cooldown 60 วิ + ผิดครบแล้วล็อกจนหมดช่วง — LINE และหน้าร้านใช้ร่วมกัน (ข้อความเดิม) */
  private assertRequestAllowed(
    existing: { lastRequestAt: Date; expiresAt: Date; attempts: number } | null,
    now: Date,
  ): void {
    if (existing && now.getTime() - existing.lastRequestAt.getTime() < OTP_REQUEST_COOLDOWN_MS) {
      throw new BadRequestException(
        this.cooldownMessage(
          OTP_REQUEST_COOLDOWN_MS - (now.getTime() - existing.lastRequestAt.getTime()),
        ),
      );
    }
    // I1: ผิดครบแล้วในช่วงเดิม → ขอรหัสใหม่ไม่ได้จนหมดช่วง (เดิม upsert รีเซ็ต attempts เป็น 0 ทุกครั้ง)
    if (existing && existing.expiresAt > now && existing.attempts >= OTP_MAX_ATTEMPTS) {
      throw new BadRequestException(this.lockedOutMessage(existing.expiresAt, now));
    }
  }

  /**
   * ค้นลูกค้าจากเบอร์ข้อความหลายรูปแบบ (DB อาจเก็บ 0812345678 หรือ 081-234-5678) — LINE และหน้าร้านใช้ตัวเดียวกัน ·
   * CRM ก้อน 3: เบอร์เดียวกันมีลูกค้าที่ยังไม่ถูกลบหลายคน (ข้อมูลเก่า — database.md หัวข้อล็อกเบอร์หลัก) ⇒ เลือกคนที่สร้างก่อนแบบแน่นอน
   * (เดิม `findFirst` ไม่มี orderBy = สุ่ม)
   */
  private findCustomerByPhone(client: Prisma.TransactionClient, phone: string) {
    const digits = phone.replace(/\D/g, '');
    const phoneVariants = [digits];
    if (digits.length === 10) {
      phoneVariants.push(`${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`);
      phoneVariants.push(`${digits.slice(0, 3)}-${digits.slice(3)}`);
    }
    return client.customer.findFirst({
      where: { phone: { in: phoneVariants }, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, phone: true },
    });
  }

  /**
   * I1: กิน attempt ก่อนเทียบรหัสด้วย UPDATE … WHERE attempts < max AND expires_at > now RETURNING คำสั่งเดียว — คำขอขนานกี่ตัวก็ได้
   * ไม่เกิน OTP_MAX_ATTEMPTS ครั้งต่อรหัส · เทียบกับแถวที่ UPDATE คืนมา · `key` = lineUserId (LINE) หรือ `shop:<id>` (หน้าร้าน)
   */
  private async consumeAndMatchOtp(
    key: string,
    otpInput: string,
    now: Date,
  ): Promise<ChatbotOtpRequest> {
    const [consumed] = await this.prisma.chatbotOtpRequest.updateManyAndReturn({
      where: {
        lineUserId: key,
        attempts: { lt: OTP_MAX_ATTEMPTS },
        expiresAt: { gt: now },
      },
      data: { attempts: { increment: 1 } },
    });
    if (!consumed) {
      // ไม่ได้ attempt — แยกเหตุจากแถวปัจจุบัน
      const current = await this.prisma.chatbotOtpRequest.findUnique({
        where: { lineUserId: key },
      });
      if (!current) throw new BadRequestException('กรุณาขอ OTP ใหม่');
      if (current.expiresAt <= now) {
        await this.prisma.chatbotOtpRequest.deleteMany({ where: { id: current.id } });
        throw new BadRequestException('OTP หมดอายุ กรุณาขอใหม่');
      }
      if (current.attempts >= OTP_MAX_ATTEMPTS) {
        // ผิดครบแล้ว — คงแถวไว้จนหมดช่วง (ลบ = ขอใหม่แล้วได้ attempts ใหม่ทันที)
        throw new BadRequestException(this.lockedOutMessage(current.expiresAt, now));
      }
      // แถวถูกเขียนใหม่ระหว่างคำสั่ง (ขอรหัสใหม่พร้อมกัน) — ให้ลองอีกครั้ง ไม่เทียบรหัสโดยไม่กิน attempt
      throw new BadRequestException('กรุณาลองใหม่อีกครั้ง');
    }

    if (!this.otpMatches(otpInput, consumed.hash)) {
      const remaining = OTP_MAX_ATTEMPTS - consumed.attempts;
      throw new BadRequestException(
        remaining > 0
          ? `OTP ไม่ถูกต้อง (เหลือ ${remaining} ครั้ง)`
          : this.lockedOutMessage(consumed.expiresAt, now),
      );
    }
    return consumed;
  }

  /**
   * ขั้นขอรหัสของหน้าร้านใต้ล็อกของแถว PENDING นี้ — คืนรหัสที่ต้องส่ง SMS หรือ null (แถวหลอก: ไม่พบเบอร์ / เกินโควตาลูกค้า / งบเต็มระหว่างทาง)
   * งบหมดตัดสิน**ก่อนค้นเบอร์** ⇒ ทุกเบอร์ได้ 429 ข้อความเดียว ไม่บอกว่าเบอร์มีในระบบ · แถวหลอกไม่กินงบ (นับเฉพาะ SMS ที่ส่งจริง)
   */
  private async issueShopOtpLocked(
    tx: Prisma.TransactionClient,
    key: string,
    phone: string,
    budget: number,
    now: Date,
  ): Promise<IssuedOtp | null> {
    const existing = await tx.chatbotOtpRequest.findUnique({ where: { lineUserId: key } });
    this.assertRequestAllowed(existing, now);

    const budgetRow = await tx.chatbotOtpRequest.findUnique({
      where: { lineUserId: SHOP_OTP_SMS_BUDGET_KEY },
    });
    const usedToday = budgetRow && budgetRow.expiresAt > now ? budgetRow.attempts : 0;
    if (budget <= 0 || usedToday >= budget) throw this.shopBudgetExhausted();

    const decoy = async (): Promise<null> => {
      await this.writeOtpRow(tx, key, existing, now, {
        customerId: DECOY_CUSTOMER_ID,
        phone,
        hash: this.decoyHash(),
      });
      return null;
    };

    const customer = await this.findCustomerByPhone(tx, phone);
    const customerPhone = customer?.phone;
    if (!customer || !customerPhone) {
      this.logger.log(`[Verify] shop OTP requested for unknown phone (decoy)`);
      return decoy();
    }

    const quotaKey = `${SHOP_OTP_QUOTA_KEY_PREFIX}${customer.id}`;
    if (
      !(await this.consumeDailyQuota(
        tx,
        quotaKey,
        customer.id,
        SHOP_OTP_DAILY_REQUESTS_PER_CUSTOMER,
        now,
      ))
    ) {
      this.reportShopQuotaHit(customer.id);
      return decoy();
    }

    const budgetUsed = await this.consumeShopSmsBudget(tx, budget, now);
    if (budgetUsed === null) {
      // งบเต็มระหว่างทาง (คำขออื่นนับไปก่อน) — คืนโควตาลูกค้า ตอบเหมือนสำเร็จ ไม่ส่ง SMS (เบอร์ไม่พบก็ได้คำตอบนี้)
      await tx.chatbotOtpRequest.updateMany({
        where: { lineUserId: quotaKey, attempts: { gt: 0 } },
        data: { attempts: { decrement: 1 } },
      });
      return decoy();
    }

    const otp = this.generateOtp();
    const hash = this.hashOtp(otp);
    const attemptsAtIssue = await this.writeOtpRow(tx, key, existing, now, {
      customerId: customer.id,
      phone: customerPhone,
      hash,
    });
    return {
      otp,
      hash,
      phone: customerPhone,
      quotaKeys: [quotaKey],
      refundAlwaysKeys: [SHOP_OTP_SMS_BUDGET_KEY],
      attemptsAtIssue,
      flow: 'shop-account',
      budgetUsed,
    };
  }

  /** นับ SMS ของหน้าร้านวันนี้ 1 ครั้ง (แบบ `consumeDailyQuota` แต่คืนยอดหลังนับ) — งบเต็ม = null */
  private async consumeShopSmsBudget(
    client: Prisma.TransactionClient,
    budget: number,
    now: Date,
  ): Promise<number | null> {
    const { year, month, day } = bangkokCalendarParts(now);
    const windowEnd = bangkokMidnight(year, month, day + 1);
    await client.chatbotOtpRequest.deleteMany({
      where: { lineUserId: SHOP_OTP_SMS_BUDGET_KEY, expiresAt: { lte: now } },
    });
    await client.chatbotOtpRequest.createMany({
      data: [
        {
          lineUserId: SHOP_OTP_SMS_BUDGET_KEY,
          customerId: DECOY_CUSTOMER_ID,
          phone: '',
          hash: '',
          expiresAt: windowEnd,
          attempts: 0,
          lastRequestAt: now,
        },
      ],
      skipDuplicates: true,
    });
    const [row] = await client.chatbotOtpRequest.updateManyAndReturn({
      where: { lineUserId: SHOP_OTP_SMS_BUDGET_KEY, attempts: { lt: budget } },
      data: { attempts: { increment: 1 }, lastRequestAt: now },
    });
    return row ? row.attempts : null;
  }

  private shopBudgetExhausted(): HttpException {
    return new HttpException(
      { code: SHOP_OTP_BUDGET_EXHAUSTED_CODE, message: SHOP_OTP_BUDGET_EXHAUSTED_MESSAGE },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  /** ใช้งบถึง 80% = Sentry warning + แจ้งเจ้าของทาง LINE พนักงาน (dedupe ต่อวันไทย) — ไม่ throw ไม่ให้คำตอบรอ */
  private alertShopBudgetIfThreshold(used: number | undefined, budget: number): void {
    const alertAt = shopOtpBudgetAlertAt(budget);
    if (used === undefined || alertAt === null || used !== alertAt) return;
    this.logger.warn(`[Verify] shop OTP SMS budget reached ${used}/${budget}`);
    Sentry.captureMessage('[Verify] shop OTP SMS budget reached 80%', {
      level: 'warning',
      tags: { kind: 'otp-quota', flow: 'shop-account', scope: 'shop-sms-budget' },
      extra: { used, budget },
    });
    const staffNotify = this.staffNotify;
    if (!staffNotify) return;
    const notifying: Promise<void> = Promise.resolve()
      .then(() =>
        staffNotify.notify('shop.otp_budget', {
          title: 'งบรหัส SMS หน้าร้านใช้ไปแล้ว 80%',
          lines: [
            `วันนี้ส่งรหัสยืนยันตัวตนทางหน้าร้านไปแล้ว ${used} จาก ${budget} ข้อความ`,
            'ครบงบแล้วหน้าร้านจะส่งรหัสไม่ได้จนถึงเที่ยงคืน (LINE ไม่กระทบ)',
          ],
          dedupeKey: bangkokDateString(),
        }),
      )
      .then(
        () => undefined,
        () => undefined,
      )
      .finally(() => this.smsDispatches.delete(notifying));
    this.smsDispatches.add(notifying);
  }

  private reportShopQuotaHit(customerId: string): void {
    this.logger.warn(`[Verify] daily shop OTP quota reached — customer ${customerId}`);
    Sentry.captureMessage('[Verify] daily OTP request quota reached', {
      level: 'warning',
      tags: { kind: 'otp-quota', flow: 'shop-account', scope: 'shop-customer' },
      extra: { customerId },
    });
  }
```

(5.8) แทน `dispatchOtpSms` ทั้งเมธอดด้วย:

```ts
  /** M1: ส่ง SMS โดยไม่ให้ผู้ขอรอผล — ล้มเมื่อไร handleSmsFailure เก็บกวาด (ไม่ throw ออกไป) · `subjectKey` = คีย์แถว OTP */
  private dispatchOtpSms(subjectKey: string, issued: IssuedOtp): void {
    let sending: Promise<unknown>;
    try {
      sending = this.notifications.sendSmsFromQueue(issued.phone, otpSmsText(issued.otp));
    } catch (err) {
      sending = Promise.reject(err);
    }
    const dispatch: Promise<void> = sending
      .then(
        () => this.logger.log(`[Verify] OTP sent to ${maskPhone(issued.phone)}`),
        (err: unknown) => this.handleSmsFailure(subjectKey, issued, err),
      )
      // Task 21 R-3: logger/Sentry ที่โยนเองต้องไม่กลายเป็น unhandled rejection (งานนี้ไม่มีใครรอ)
      .catch(() => undefined)
      .finally(() => this.smsDispatches.delete(dispatch));
    this.smsDispatches.add(dispatch);
  }
```

(5.9) แทน `handleSmsFailure` ทั้งเมธอด (รวม JSDoc เดิมคงไว้) ด้วย:

```ts
  private async handleSmsFailure(
    subjectKey: string,
    issued: IssuedOtp,
    err: unknown,
  ): Promise<void> {
    this.logger.error(`[Verify] SMS send failed: ${err instanceof Error ? err.message : err}`);
    Sentry.captureException(err, { tags: { kind: 'otp-sms', flow: issued.flow } });
    try {
      // CRM ก้อน 3 — งบ SMS ของหน้าร้าน: ส่งไม่ออก = ไม่มีค่าใช้จ่าย คืนเสมอ (ไม่ขึ้นกับว่ารหัสถูกเดาหรือยัง)
      for (const key of issued.refundAlwaysKeys) {
        await this.prisma.chatbotOtpRequest.updateMany({
          where: { lineUserId: key, attempts: { gt: 0 } },
          data: { attempts: { decrement: 1 } },
        });
      }
      const discard = { hash: this.decoyHash(), lastRequestAt: new Date(0) };
      const unguessed = await this.prisma.chatbotOtpRequest.updateMany({
        where: { lineUserId: subjectKey, hash: issued.hash, attempts: issued.attemptsAtIssue },
        data: discard,
      });
      if (unguessed.count !== 1) {
        // รหัสถูกเดาไปแล้ว (หรือถูกแทนด้วยรหัสใหม่) — ยังทิ้งรหัสนี้ถ้าแถวยังถืออยู่ แต่ไม่คืนโควตา
        await this.prisma.chatbotOtpRequest.updateMany({
          where: { lineUserId: subjectKey, hash: issued.hash },
          data: discard,
        });
        return;
      }
      for (const key of issued.quotaKeys) {
        await this.prisma.chatbotOtpRequest.updateMany({
          where: { lineUserId: key, attempts: { gt: 0 } },
          data: { attempts: { decrement: 1 } },
        });
      }
    } catch (cleanupErr) {
      this.logger.error(
        `[Verify] SMS failure cleanup failed: ${cleanupErr instanceof Error ? cleanupErr.message : cleanupErr}`,
      );
      Sentry.captureException(cleanupErr, {
        tags: { kind: 'otp-sms-cleanup', flow: issued.flow },
      });
    }
  }
```

(5.10) `staff-event-catalog.ts`: ใน `export type StaffEventKey =` เปลี่ยน `  | 'sms.credit_low';` เป็น

```ts
  | 'sms.credit_low'
  | 'shop.otp_budget';
```

และเพิ่มเป็นรายการสุดท้ายของ `STAFF_EVENT_CATALOG` (ต่อจากรายการ `'sms.credit_low'`):

```ts
  {
    key: 'shop.otp_budget',
    group: 'ระบบ',
    label: 'งบรหัส SMS หน้าร้านใกล้หมด',
    description: 'เมื่อวันนี้ส่งรหัสยืนยันตัวตนทางหน้าร้านถึง 80% ของงบรายวัน',
    defaults: rule(['OWNER']),
    dedupeWindowHours: 20,
    sample: {
      title: 'งบรหัส SMS หน้าร้านใช้ไปแล้ว 80%',
      lines: ['วันนี้ส่งรหัสยืนยันตัวตนทางหน้าร้านไปแล้ว 80 จาก 100 ข้อความ'],
    },
  },
```

เทส staff-notify (Revision 2 · review m1 — เดิมแผนแก้แค่ `toHaveLength` จึงพลาดเทสที่ปักรายการเหตุการณ์ทั้งชุด ⇒ Step 6 ล้มแน่นอน):
- `__tests__/staff-notify-rules.service.spec.ts` บรรทัด 25 ชื่อเทส `'has the 18 events of spec §5 + §13.4 with their default routing'` → `'has the 19 events of spec §5 + §13.4 + CRM ก้อน 3 with their default routing'` · บรรทัด 32 `      'report.owner_daily', 'collections.daily_summary', 'sms.credit_low',` → `      'report.owner_daily', 'collections.daily_summary', 'sms.credit_low', 'shop.otp_budget',` (รายการท้ายสุด — ลำดับเดียวกับ catalog)
- `__tests__/staff-notify-rules.service.spec.ts` บรรทัด 51 และ 80 `toHaveLength(18)` → `toHaveLength(19)` · ชื่อเทสบรรทัด 74 `'R4 saveRules validates, stores all 18 keys and audits'` → `'R4 saveRules validates, stores all 19 keys and audits'`
- `__tests__/staff-notify.controller.spec.ts` บรรทัด 37 `toHaveLength(18)` → `toHaveLength(19)`
- ก่อนรัน Step 6 ค้นซ้ำ `18` ในสองไฟล์นี้ (`grep -n "18" src/modules/staff-notify/__tests__/staff-notify-rules.service.spec.ts src/modules/staff-notify/__tests__/staff-notify.controller.spec.ts`) — จุดที่หมายถึงจำนวนเหตุการณ์ต้องเป็น 19 ทั้งหมด

- [ ] **Step 6: รันเทส (unit + DB ใหม่ + DB ของ LINE เดิมทั้งชุด)**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/chatbot-finance src/modules/staff-notify -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/chatbot-finance/services/verification-shop-otp.db.spec.ts src/modules/chatbot-finance/services/verification-otp-limits.db.spec.ts src/modules/chatbot-finance/services/verification-link.db.spec.ts src/modules/chatbot-finance/services/verification-consent.db.spec.ts --runInBand
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/chatbot-finance/services/shop-otp-policy.ts src/modules/chatbot-finance/services/shop-otp-policy.spec.ts src/modules/chatbot-finance/services/verification.service.ts src/modules/chatbot-finance/services/verification-shop-otp.db.spec.ts src/modules/staff-notify/staff-event-catalog.ts
```

Expected: unit PASS ทั้งหมด (`verification.rich-menu-di.spec.ts` / `chatbot-finance.inbox-only-di.spec.ts` บูต AppModule — ต้องผ่านด้วย) · DB spec ใหม่ 11 เทสผ่าน (รวมยิงพร้อมกัน 6ข · 6ค — Revision 2) · DB spec ของ LINE 3 ไฟล์เดิมผ่านโดยไม่แก้ (หลักฐานว่า LINE ไม่เปลี่ยน) · `tsc` / eslint ไม่มี error

- [ ] **Step 7: หยุด — ไม่ commit**

---

### Task 5: `ShopAccountSessionService` + `ShopAccountSessionGuard` + audit ฝั่งลูกค้า

**Files:**
- Create: `apps/api/src/modules/shop-account/shop-account-audit.ts`
- Create: `apps/api/src/modules/shop-account/shop-account-session.service.ts`
- Create: `apps/api/src/modules/shop-account/shop-account-session.guard.ts`
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account-audit.spec.ts`
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account-session.db.spec.ts`

**Interfaces:**
- Consumes: Task 3 (`shop-account-session.util.ts`, Prisma `ShopAccountSession`) · Task 4 (`VerificationService.verifyShopOtp`)
- Produces:
  - `logCustomerAudit(prisma: Pick<PrismaService, 'user'>, audit: Pick<AuditService, 'log'>, input: { action: string; entity: string; entityId: string; customerId: string; actor?: 'CUSTOMER' | 'SYSTEM'; extra?: Record<string, unknown> }): Promise<void>` — ไม่ throw · `actor` ค่าเริ่มต้น `CUSTOMER`
  - `SHOP_OTP_REQUEST_AGAIN_MESSAGE = 'กรุณาขอ OTP ใหม่'` · `SHOP_PENDING_RETENTION_MS` (86400000)
  - `class ShopAccountSessionService { constructor(prisma: PrismaService, verification: VerificationService, audit: AuditService) · ensurePendingSession(rawToken: string | null, meta: ShopAccountRequestMeta, now?: Date): Promise<{ id: string; token: string }> · findPendingSession(rawToken: string, now?: Date): Promise<{ id: string } | null> · verify(rawToken: string | null, otp: string, remember: boolean, meta: ShopAccountRequestMeta): Promise<{ token: string; principal: ShopAccountPrincipal }> · resolveActive(rawToken: string | null, now?: Date): Promise<ShopAccountPrincipal | null> · logout(p: ShopAccountPrincipal): Promise<void> · logoutAll(p: ShopAccountPrincipal): Promise<number> · cleanupExpiredPending(now?: Date): Promise<number> }`
    - Revision 2: `resolveActive` เบอร์ไม่ตรง = ยกเลิกถาวร `PHONE_CHANGED` · ลูกค้าถูกลบ/ไม่มี = `CUSTOMER_DELETED` (+ audit `SHOP_ACCOUNT_SESSION_REVOKED` actor `SYSTEM` หลัง commit — review m3/M3) · `ensurePendingSession` cookie เป็น ACTIVE = ยกเลิกแถวนั้น `LOGOUT` + audit `{ via: 'REVERIFY' }` (review m4)
  - `type ShopAccountRequest = Request & { shopAccount?: ShopAccountPrincipal }` · `class ShopAccountSessionGuard implements CanActivate` (`setNoStore` ก่อนตรวจ — ไม่ทับ `no-store` ของ middleware กลาง · ไม่ผ่าน = `UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE)` · ผ่าน = `req.shopAccount`) · `principalOf(req: ShopAccountRequest): ShopAccountPrincipal`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — `__tests__/shop-account-audit.spec.ts`**

```ts
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import * as Sentry from '@sentry/nestjs';
import { logCustomerAudit } from '../shop-account-audit';

describe('logCustomerAudit', () => {
  it('เขียนในนามผู้ใช้ระบบ (เก่าสุดก่อน) + actor CUSTOMER + customerId', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue({ id: 'sys-1' }) } };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    await logCustomerAudit(prisma as never, audit as never, {
      action: 'SHOP_ACCOUNT_VERIFIED',
      entity: 'shop_account_session',
      entityId: 's-1',
      customerId: 'c-1',
      extra: { remember: true },
    });
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { isSystemUser: true, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    expect(audit.log).toHaveBeenCalledWith({
      userId: 'sys-1',
      action: 'SHOP_ACCOUNT_VERIFIED',
      entity: 'shop_account_session',
      entityId: 's-1',
      newValue: { remember: true, actor: 'CUSTOMER', customerId: 'c-1' },
    });
  });

  it('actor SYSTEM (guard ยกเลิกเองเมื่อเบอร์เปลี่ยน/ลูกค้าถูกลบ) · extra เขียนทับ actor/customerId ไม่ได้', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue({ id: 'sys-1' }) } };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    await logCustomerAudit(prisma as never, audit as never, {
      action: 'SHOP_ACCOUNT_SESSION_REVOKED',
      entity: 'shop_account_session',
      entityId: 's-1',
      customerId: 'c-1',
      actor: 'SYSTEM',
      extra: { reason: 'PHONE_CHANGED', actor: 'CUSTOMER', customerId: 'x' },
    });
    expect(audit.log).toHaveBeenCalledWith({
      userId: 'sys-1',
      action: 'SHOP_ACCOUNT_SESSION_REVOKED',
      entity: 'shop_account_session',
      entityId: 's-1',
      newValue: { reason: 'PHONE_CHANGED', actor: 'SYSTEM', customerId: 'c-1' },
    });
  });

  it('ไม่มีผู้ใช้ระบบ = Sentry warning ไม่ throw ไม่เขียน', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue(null) } };
    const audit = { log: jest.fn() };
    await expect(
      logCustomerAudit(prisma as never, audit as never, {
        action: 'SHOP_ACCOUNT_LOGOUT',
        entity: 'shop_account_session',
        entityId: 's-1',
        customerId: 'c-1',
      }),
    ).resolves.toBeUndefined();
    expect(audit.log).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).toHaveBeenCalled();
  });

  it('ฐานข้อมูลล้ม = Sentry ไม่ throw (คำขอของลูกค้าสำเร็จไปแล้ว)', async () => {
    const prisma = { user: { findFirst: jest.fn().mockRejectedValue(new Error('db')) } };
    await expect(
      logCustomerAudit(prisma as never, { log: jest.fn() } as never, {
        action: 'SHOP_ACCOUNT_LOGOUT_ALL',
        entity: 'customer',
        entityId: 'c-1',
        customerId: 'c-1',
      }),
    ).resolves.toBeUndefined();
    expect(Sentry.captureException).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: เขียน DB spec ที่ล้มก่อน — `__tests__/shop-account-session.db.spec.ts`**

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-account/__tests__/shop-account-session.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — session หน้าร้านบน Postgres จริง (VerificationService + AuditService ตัวจริง):
 * ยืนยันผ่าน = แถว ACTIVE + audit ในนามผู้ใช้ระบบ · remember 30 วัน / ไม่ remember 12 ชม. · token PENDING ใช้ซ้ำ/ใช้อ่านไม่ได้ ·
 * PENDING หมดอายุ = ยืนยันไม่ได้ · ออกจากระบบ / ทุกเครื่อง / พนักงานยกเลิก (+ audit จริง) · ขอรหัสใหม่ด้วย cookie ACTIVE = ยกเลิกแถวนั้น ·
 * แก้เบอร์ (ทุกทาง) = ยกเลิกถาวร PHONE_CHANGED (เปลี่ยนกลับไม่ฟื้น) แต่เปลี่ยนแค่รูปแบบเบอร์ไม่หลุด · ลูกค้าถูกลบ = ยกเลิกถาวร
 * CUSTOMER_DELETED (กู้จากถังขยะไม่ฟื้น) · หมดอายุ = หลุด · lastSeenAt เขียนไม่เกินทุก 5 นาที · cron ลบเฉพาะ PENDING ที่หมดอายุเกิน 1 วัน
 * เขียนแถวจริง (audit_logs ลบไม่ได้ — ผู้ใช้ระบบที่สร้างอยู่ต่อในฐานทดสอบ) — ฐานต้องชื่อ test_db หรือลงท้าย _test
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { VerificationService } from '../../chatbot-finance/services/verification.service';
import {
  SHOP_OTP_QUOTA_KEY_PREFIX,
  SHOP_OTP_SMS_BUDGET_KEY,
} from '../../chatbot-finance/services/shop-otp-policy';
import { ShopAccountSessionService } from '../shop-account-session.service';
import { hashSessionToken, revokeShopAccountSessions } from '../shop-account-session.util';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import { upsertSystemUser } from '../../../../prisma/seeds/collections-foundation.seed';

const prisma = new PrismaClient();
const tag = `shsess-${Date.now()}`;
const digits = () => String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8);
const META = { ipHash: null, userAgent: 'jest' };
const customerIds: string[] = [];
const sms = { sendSmsFromQueue: jest.fn().mockResolvedValue(undefined) };
let verification: VerificationService;
let sessions: ShopAccountSessionService;
let systemUserId = '';

const lastOtp = () =>
  (sms.sendSmsFromQueue.mock.calls.at(-1)?.[1] as string).match(/(\d{6})/)![1];

async function customer(phone: string) {
  const c = await prisma.customer.create({ data: { name: `ทดสอบ ${tag} ${customerIds.length}`, phone } });
  customerIds.push(c.id);
  return c;
}

/** ขอรหัส → ยืนยัน เหมือน controller (cookie = token ที่ได้) · ล้างโควตา 3 รหัส/วันของลูกค้าในสเปคก่อน (บางเทสยืนยันหลายเครื่อง) */
async function signIn(phone: string, remember = true) {
  await prisma.chatbotOtpRequest.deleteMany({
    where: { lineUserId: { startsWith: SHOP_OTP_QUOTA_KEY_PREFIX }, customerId: { in: customerIds } },
  });
  const pending = await sessions.ensurePendingSession(null, META);
  await verification.requestShopOtp({ pendingSessionId: pending.id, phone });
  await verification._settleSmsDispatchesForTests();
  const verified = await sessions.verify(pending.token, lastOtp(), remember, META);
  return { pending, ...verified };
}

beforeAll(async () => {
  assertTestDatabase();
  process.env.PII_HASH_SALT ||= 'shop-account-session-db-spec-salt-32chars';
  // review m7 — ใช้ตัวสร้างผู้ใช้ระบบตัวเดียวของ repo (แถว system@bestchoice.internal · idempotent) ห้ามสร้างแถวระบบแถวที่สอง ·
  // ผู้ใช้ที่ audit ใช้ = แถวระบบเก่าสุด (กติกาเดียวกับ logCustomerAudit) — ฐานทดสอบที่มีแถวระบบเก่ากว่าอยู่แล้วก็ยังตรง
  await upsertSystemUser(prisma);
  systemUserId = (
    await prisma.user.findFirstOrThrow({
      where: { isSystemUser: true, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    })
  ).id;
  verification = new VerificationService(
    prisma as never,
    sms as never,
    { isEnabled: jest.fn().mockResolvedValue(false) } as never,
    { log: jest.fn() } as never,
  );
  verification._setResponseFloorForTests(0);
  sessions = new ShopAccountSessionService(
    prisma as never,
    verification,
    new AuditService(prisma as never),
  );
});

beforeEach(async () => {
  sms.sendSmsFromQueue.mockClear();
  await prisma.chatbotOtpRequest.deleteMany({ where: { lineUserId: SHOP_OTP_SMS_BUDGET_KEY } });
});

afterAll(async () => {
  await prisma.shopAccountSession.deleteMany({
    where: { OR: [{ customerId: { in: customerIds } }, { userAgent: 'jest' }] },
  });
  await prisma.chatbotOtpRequest.deleteMany({
    where: { OR: [{ customerId: { in: customerIds } }, { lineUserId: SHOP_OTP_SMS_BUDGET_KEY }] },
  });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

it('ยืนยันผ่าน: แถว ACTIVE ใหม่ · PENDING ถูกปิด · แถว OTP ถูกลบ · audit ในนามผู้ใช้ระบบ', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const t0 = Date.now();
  const { pending, token, principal } = await signIn(phone, true);

  expect(principal).toMatchObject({ customerId: c.id, remember: true });
  expect(principal.expiresAt.getTime() - t0).toBeGreaterThan(30 * 86_400_000 - 60_000);
  const active = await prisma.shopAccountSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
  });
  expect(active).toMatchObject({ status: 'ACTIVE', customerId: c.id, remember: true, deletedAt: null });
  expect(active!.phoneHash).toMatch(/^[0-9a-f]{64}$/);
  const pendingRow = await prisma.shopAccountSession.findUnique({ where: { id: pending.id } });
  expect(pendingRow!.deletedAt).not.toBeNull();
  expect(await prisma.chatbotOtpRequest.count({ where: { lineUserId: `shop:${pending.id}` } })).toBe(0);

  const audit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_VERIFIED', entityId: principal.sessionId },
  });
  expect(audit).toMatchObject({ userId: systemUserId, entity: 'shop_account_session' });
  expect(audit!.newValue).toMatchObject({ actor: 'CUSTOMER', customerId: c.id, remember: true });
  expect(JSON.stringify(audit!.newValue)).not.toContain(phone);

  expect(await sessions.resolveActive(token)).toMatchObject({ customerId: c.id });
});

it('ไม่ remember = 12 ชั่วโมง', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  const t0 = Date.now();
  const { principal } = await signIn(phone, false);
  const ms = principal.expiresAt.getTime() - t0;
  expect(ms).toBeGreaterThan(12 * 3_600_000 - 60_000);
  expect(ms).toBeLessThan(12 * 3_600_000 + 60_000);
});

it('token PENDING อ่านข้อมูลไม่ได้ และใช้ยืนยันซ้ำไม่ได้', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  const { pending } = await signIn(phone);
  expect(await sessions.resolveActive(pending.token)).toBeNull();
  await expect(sessions.verify(pending.token, '123456', true, META)).rejects.toThrow(
    new BadRequestException('กรุณาขอ OTP ใหม่'),
  );
  await expect(sessions.verify(null, '123456', true, META)).rejects.toThrow('กรุณาขอ OTP ใหม่');
});

it('ออกจากระบบ / ทุกเครื่อง / พนักงานยกเลิก', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const a = await signIn(phone);
  const b = await signIn(phone);

  await sessions.logout(a.principal);
  expect(await sessions.resolveActive(a.token)).toBeNull();
  expect(await sessions.resolveActive(b.token)).not.toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: a.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'LOGOUT', revokedById: null });
  // review m2a — audit จริงของออกจากระบบ (สเปกส่วนที่ 5) ในนามผู้ใช้ระบบ
  const logoutAudit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_LOGOUT', entityId: a.principal.sessionId },
  });
  expect(logoutAudit).toMatchObject({ userId: systemUserId, entity: 'shop_account_session' });
  expect(logoutAudit!.newValue).toMatchObject({ actor: 'CUSTOMER', customerId: c.id });

  const c2 = await signIn(phone);
  expect(await sessions.logoutAll(b.principal)).toBe(2);
  expect(await sessions.resolveActive(b.token)).toBeNull();
  expect(await sessions.resolveActive(c2.token)).toBeNull();
  const logoutAllAudit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_LOGOUT_ALL', entityId: c.id },
    orderBy: { createdAt: 'desc' },
  });
  expect(logoutAllAudit).toMatchObject({ userId: systemUserId, entity: 'customer' });
  expect(logoutAllAudit!.newValue).toMatchObject({
    actor: 'CUSTOMER',
    customerId: c.id,
    revokedCount: 2,
  });

  const d = await signIn(phone);
  expect(await revokeShopAccountSessions(prisma, { customerId: c.id }, 'STAFF', systemUserId)).toBe(1);
  expect(await sessions.resolveActive(d.token)).toBeNull();
});

it('แก้เบอร์ = ยกเลิกถาวร (PHONE_CHANGED) · เปลี่ยนเบอร์กลับไม่ฟื้น · เปลี่ยนแค่รูปแบบเบอร์ไม่หลุด · ไม่มีเบอร์ = ยกเลิก (review m3)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const s = await signIn(phone);
  const dashed = `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}`;
  await prisma.customer.update({ where: { id: c.id }, data: { phone: dashed } });
  expect(await sessions.resolveActive(s.token)).not.toBeNull();

  await prisma.customer.update({ where: { id: c.id }, data: { phone: `08${digits()}` } });
  expect(await sessions.resolveActive(s.token)).toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: s.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'PHONE_CHANGED', revokedById: null });
  const revokedAudit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_SESSION_REVOKED', entityId: s.principal.sessionId },
  });
  expect(revokedAudit).toMatchObject({ userId: systemUserId, entity: 'shop_account_session' });
  expect(revokedAudit!.newValue).toMatchObject({
    actor: 'SYSTEM',
    customerId: c.id,
    reason: 'PHONE_CHANGED',
  });

  // เปลี่ยนเบอร์กลับ (เช่นพนักงานแก้ผิดแล้วคืนค่า) — session เดิมต้องไม่ฟื้น ลูกค้ายืนยันใหม่
  await prisma.customer.update({ where: { id: c.id }, data: { phone: dashed } });
  expect(await sessions.resolveActive(s.token)).toBeNull();

  const t = await signIn(phone);
  await prisma.customer.update({ where: { id: c.id }, data: { phone: null } });
  expect(await sessions.resolveActive(t.token)).toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: t.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'PHONE_CHANGED' });
});

it('ลูกค้าถูกลบ = ยกเลิกถาวร (CUSTOMER_DELETED) · กู้จากถังขยะไม่ฟื้น · หมดอายุ = หลุด (review m3)', async () => {
  const p1 = `09${digits()}`;
  const c1 = await customer(p1);
  const s1 = await signIn(p1);
  await prisma.customer.update({ where: { id: c1.id }, data: { deletedAt: new Date() } });
  expect(await sessions.resolveActive(s1.token)).toBeNull();
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: s1.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'CUSTOMER_DELETED' });
  // กู้จากถังขยะ = deletedAt: null (trash-registry) — session เดิมต้องไม่ฟื้น
  await prisma.customer.update({ where: { id: c1.id }, data: { deletedAt: null } });
  expect(await sessions.resolveActive(s1.token)).toBeNull();

  const p2 = `09${digits()}`;
  await customer(p2);
  const s2 = await signIn(p2);
  await prisma.shopAccountSession.update({
    where: { id: s2.principal.sessionId },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  expect(await sessions.resolveActive(s2.token)).toBeNull();
});

it('แถว PENDING หมดอายุ (เกิน 10 นาที) = ยืนยันไม่ได้แม้รหัสถูก (review m2f)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  await prisma.chatbotOtpRequest.deleteMany({
    where: { lineUserId: { startsWith: SHOP_OTP_QUOTA_KEY_PREFIX }, customerId: { in: customerIds } },
  });
  const pending = await sessions.ensurePendingSession(null, META);
  await verification.requestShopOtp({ pendingSessionId: pending.id, phone });
  await verification._settleSmsDispatchesForTests();
  await prisma.shopAccountSession.update({
    where: { id: pending.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await expect(sessions.verify(pending.token, lastOtp(), true, META)).rejects.toThrow(
    new BadRequestException('กรุณาขอ OTP ใหม่'),
  );
  expect(await prisma.shopAccountSession.count({ where: { customerId: c.id } })).toBe(0);
  expect((await prisma.shopAccountSession.findUnique({ where: { id: pending.id } }))!.deletedAt).toBeNull();
});

it('ขอรหัสใหม่ขณะ cookie เป็น ACTIVE = ยกเลิกแถวนั้น (LOGOUT · via REVERIFY) · แถวของเครื่องอื่นไม่แตะ (review m4)', async () => {
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const a = await signIn(phone);
  const b = await signIn(phone);
  const pending = await sessions.ensurePendingSession(a.token, META);
  expect(pending.token).not.toBe(a.token);
  expect(
    await prisma.shopAccountSession.findUnique({ where: { id: a.principal.sessionId } }),
  ).toMatchObject({ revokeReason: 'LOGOUT', revokedById: null });
  expect(await sessions.resolveActive(a.token)).toBeNull();
  expect(await sessions.resolveActive(b.token)).not.toBeNull();
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_LOGOUT', entityId: a.principal.sessionId },
  });
  expect(audit).toMatchObject({ userId: systemUserId });
  expect(audit!.newValue).toMatchObject({ actor: 'CUSTOMER', customerId: c.id, via: 'REVERIFY' });
});

it('lastSeenAt เขียนไม่เกินทุก 5 นาที', async () => {
  const phone = `09${digits()}`;
  await customer(phone);
  const s = await signIn(phone);
  const oneMinAgo = new Date(Date.now() - 60_000);
  await prisma.shopAccountSession.update({
    where: { id: s.principal.sessionId },
    data: { lastSeenAt: oneMinAgo },
  });
  await sessions.resolveActive(s.token);
  expect(
    (await prisma.shopAccountSession.findUnique({ where: { id: s.principal.sessionId } }))!.lastSeenAt,
  ).toEqual(oneMinAgo);
  await prisma.shopAccountSession.update({
    where: { id: s.principal.sessionId },
    data: { lastSeenAt: new Date(Date.now() - 6 * 60_000) },
  });
  await sessions.resolveActive(s.token);
  const seen = (await prisma.shopAccountSession.findUnique({ where: { id: s.principal.sessionId } }))!
    .lastSeenAt!;
  expect(Date.now() - seen.getTime()).toBeLessThan(10_000);
});

it('cron ลบเฉพาะแถว PENDING ที่หมดอายุเกิน 1 วัน · แถว ACTIVE ไม่ลบ', async () => {
  const old = new Date(Date.now() - 2 * 86_400_000);
  const stale = await prisma.shopAccountSession.create({
    data: { tokenHash: `${tag}-stale`, status: 'PENDING', expiresAt: old, userAgent: 'jest' },
  });
  const fresh = await prisma.shopAccountSession.create({
    data: {
      tokenHash: `${tag}-fresh`,
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 3_600_000),
      userAgent: 'jest',
    },
  });
  const phone = `09${digits()}`;
  const c = await customer(phone);
  const activeOld = await prisma.shopAccountSession.create({
    data: {
      tokenHash: `${tag}-active-old`,
      status: 'ACTIVE',
      customerId: c.id,
      phoneHash: 'x',
      expiresAt: old,
      userAgent: 'jest',
    },
  });
  await sessions.cleanupExpiredPending();
  expect(await prisma.shopAccountSession.findUnique({ where: { id: stale.id } })).toBeNull();
  expect(await prisma.shopAccountSession.findUnique({ where: { id: fresh.id } })).not.toBeNull();
  expect(await prisma.shopAccountSession.findUnique({ where: { id: activeOld.id } })).not.toBeNull();
});
```

- [ ] **Step 3: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account-audit.spec.ts -w 2
```

Expected: FAIL — `Cannot find module '../shop-account-audit'`

- [ ] **Step 4: เขียนโค้ด**

`apps/api/src/modules/shop-account/shop-account-audit.ts`:

```ts
import * as Sentry from '@sentry/nestjs';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';

export interface CustomerAuditInput {
  action: string;
  entity: string;
  entityId: string;
  customerId: string;
  /** CUSTOMER (ค่าเริ่มต้น) = ลูกค้ากดเอง · SYSTEM = guard ยกเลิก session เอง (เบอร์เปลี่ยน/ลูกค้าถูกลบ — review m3) */
  actor?: 'CUSTOMER' | 'SYSTEM';
  extra?: Record<string, unknown>;
}

/**
 * audit ของการกระทำฝั่งลูกค้าหน้าร้าน (ลูกค้าไม่มีบัญชีผู้ใช้ และ `AuditService.log` ทิ้งรายการที่ไม่มี userId) — เขียนในนามผู้ใช้ระบบ
 * (`isSystemUser` เก่าสุดก่อน) + `newValue.actor = 'CUSTOMER'` + `newValue.customerId` · ไม่มีเบอร์/token ใน audit ·
 * ไม่มีผู้ใช้ระบบ/ฐานล้ม = Sentry ไม่ throw (งานของลูกค้า commit แล้ว) · เรียกหลัง commit เสมอ (database.md หัวข้อ AuditLog)
 */
export async function logCustomerAudit(
  prisma: Pick<PrismaService, 'user'>,
  audit: Pick<AuditService, 'log'>,
  input: CustomerAuditInput,
): Promise<void> {
  try {
    const system = await prisma.user.findFirst({
      where: { isSystemUser: true, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!system) {
      Sentry.captureMessage('[shop-account] no system user for customer audit', {
        level: 'warning',
        tags: { subsystem: 'shop-account' },
        extra: { action: input.action },
      });
      return;
    }
    await audit.log({
      userId: system.id,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      newValue: { ...input.extra, actor: input.actor ?? 'CUSTOMER', customerId: input.customerId },
    });
  } catch (err) {
    Sentry.captureException(err, {
      tags: { subsystem: 'shop-account', action: 'customer-audit' },
    });
  }
}
```

`apps/api/src/modules/shop-account/shop-account-session.service.ts`:

```ts
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { ShopAccountRevokeReason } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { VerificationService } from '../chatbot-finance/services/verification.service';
import { logCustomerAudit } from './shop-account-audit';
import {
  SHOP_ACCOUNT_LAST_SEEN_THROTTLE_MS,
  SHOP_ACCOUNT_PENDING_TTL_MS,
  SHOP_ACCOUNT_REMEMBER_TTL_MS,
  SHOP_ACCOUNT_SESSION_TTL_MS,
  hashSessionToken,
  newSessionToken,
  revokeShopAccountSessions,
  sessionPhoneHash,
  type ShopAccountPrincipal,
  type ShopAccountRequestMeta,
} from './shop-account-session.util';

export const SHOP_OTP_REQUEST_AGAIN_MESSAGE = 'กรุณาขอ OTP ใหม่';
/** แถว PENDING ที่หมดอายุเกินเท่านี้ถูกลบจริง (one-time token — schema `ShopAccountSession`) */
export const SHOP_PENDING_RETENTION_MS = 24 * 60 * 60 * 1000;

/**
 * CRM ก้อน 3 — session ของลูกค้าหน้าร้าน (สเปก 2026-11-30 ส่วนที่ 1):
 * - `otp/request` ใช้แถว PENDING ของ cookie ถ้ายังใช้ได้ (ต่ออายุ 10 นาที) ไม่งั้นสร้างใหม่ด้วย token ใหม่ · cookie เดิมเป็น ACTIVE = ยกเลิกแถวนั้นก่อน (review m4)
 * - `otp/verify` ผ่าน = ปิดแถว PENDING (`deletedAt`) + ลบแถว OTP + สร้างแถว ACTIVE ด้วย token ใหม่ ในธุรกรรมเดียว (token ชั่วคราวใช้ซ้ำไม่ได้)
 * - ทุกคำขอ (`resolveActive`): ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ · ยังไม่หมดอายุ · ลูกค้ายังอยู่ · hash ของ**เบอร์ข้อความปัจจุบัน**ของลูกค้า =
 *   phoneHash ของ session (แก้เบอร์ทางใดก็ตาม ทุก session ของเบอร์เดิมหลุดเอง — ไม่ต้องตามใส่โค้ดทุกทางที่แก้เบอร์)
 */
@Injectable()
export class ShopAccountSessionService {
  private readonly logger = new Logger(ShopAccountSessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: VerificationService,
    private readonly audit: AuditService,
  ) {}

  async ensurePendingSession(
    rawToken: string | null,
    meta: ShopAccountRequestMeta,
    now: Date = new Date(),
  ): Promise<{ id: string; token: string }> {
    const expiresAt = new Date(now.getTime() + SHOP_ACCOUNT_PENDING_TTL_MS);
    if (rawToken) {
      const row = await this.findPendingSession(rawToken, now);
      if (row) {
        await this.prisma.shopAccountSession.updateMany({
          where: { id: row.id, status: 'PENDING', deletedAt: null },
          data: { expiresAt },
        });
        return { id: row.id, token: rawToken };
      }
      await this.revokeReplacedActive(rawToken, now);
    }
    const token = newSessionToken();
    const row = await this.prisma.shopAccountSession.create({
      data: {
        tokenHash: hashSessionToken(token),
        status: 'PENDING',
        expiresAt,
        ipHash: meta.ipHash,
        userAgent: meta.userAgent,
      },
      select: { id: true },
    });
    return { id: row.id, token };
  }

  /**
   * review m4 — `otp/request` ทับ cookie ด้วย token PENDING ใหม่ ⇒ แถว ACTIVE ของ cookie เดิมบนเครื่องนี้ไม่มีใครถือ token แล้ว แต่ยังใช้ได้ถึง 30 วัน
   * (ถึงได้ด้วย "ออกทุกเครื่อง" เท่านั้น) · ทางที่เล็กที่สุด: ยกเลิกแถวนั้น (`LOGOUT`) + audit `SHOP_ACCOUNT_LOGOUT` `{ via: 'REVERIFY' }` ·
   * ไม่เลือกทาง "เก็บ cookie ACTIVE ไว้จนยืนยันใหม่สำเร็จ" เพราะต้องมี cookie ตัวที่สอง · ผลข้างเคียงที่ยอมรับ: ขอรหัสแล้วไม่กรอก = เครื่องนี้ออกจากระบบ
   * (หน้าร้านแสดงฟอร์มขอรหัสเฉพาะเมื่อ `GET session` ได้ 401 อยู่แล้ว) · แถว ACTIVE ของเครื่องอื่น (cookie คนละตัว) ไม่แตะ
   */
  private async revokeReplacedActive(rawToken: string, now: Date): Promise<void> {
    const active = await this.prisma.shopAccountSession.findFirst({
      where: {
        tokenHash: hashSessionToken(rawToken),
        status: 'ACTIVE',
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: now },
      },
      select: { id: true, customerId: true },
    });
    if (!active?.customerId) return;
    const count = await revokeShopAccountSessions(this.prisma, { id: active.id }, 'LOGOUT', null, now);
    if (count > 0) {
      await logCustomerAudit(this.prisma, this.audit, {
        action: 'SHOP_ACCOUNT_LOGOUT',
        entity: 'shop_account_session',
        entityId: active.id,
        customerId: active.customerId,
        extra: { via: 'REVERIFY' },
      });
    }
  }

  findPendingSession(rawToken: string, now: Date = new Date()): Promise<{ id: string } | null> {
    return this.prisma.shopAccountSession.findFirst({
      where: {
        tokenHash: hashSessionToken(rawToken),
        status: 'PENDING',
        deletedAt: null,
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
  }

  async verify(
    rawToken: string | null,
    otp: string,
    remember: boolean,
    meta: ShopAccountRequestMeta,
  ): Promise<{ token: string; principal: ShopAccountPrincipal }> {
    const pending = rawToken ? await this.findPendingSession(rawToken) : null;
    if (!pending) throw new BadRequestException(SHOP_OTP_REQUEST_AGAIN_MESSAGE);

    const verified = await this.verification.verifyShopOtp({ pendingSessionId: pending.id, otp });
    const phoneHash = sessionPhoneHash(verified.customerPhone);
    if (!phoneHash) throw new BadRequestException(SHOP_OTP_REQUEST_AGAIN_MESSAGE);

    const token = newSessionToken();
    const verifiedAt = new Date();
    const expiresAt = new Date(
      verifiedAt.getTime() + (remember ? SHOP_ACCOUNT_REMEMBER_TTL_MS : SHOP_ACCOUNT_SESSION_TTL_MS),
    );
    const session = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.shopAccountSession.updateMany({
        where: { id: pending.id, status: 'PENDING', deletedAt: null },
        data: { deletedAt: verifiedAt },
      });
      if (consumed.count !== 1) throw new BadRequestException(SHOP_OTP_REQUEST_AGAIN_MESSAGE);
      await tx.chatbotOtpRequest.deleteMany({ where: { id: verified.otpRowId } });
      return tx.shopAccountSession.create({
        data: {
          tokenHash: hashSessionToken(token),
          status: 'ACTIVE',
          customerId: verified.customerId,
          phoneHash,
          remember,
          expiresAt,
          verifiedAt,
          lastSeenAt: verifiedAt,
          ipHash: meta.ipHash,
          userAgent: meta.userAgent,
        },
        select: { id: true },
      });
    });

    await logCustomerAudit(this.prisma, this.audit, {
      action: 'SHOP_ACCOUNT_VERIFIED',
      entity: 'shop_account_session',
      entityId: session.id,
      customerId: verified.customerId,
      extra: { remember },
    });
    return {
      token,
      principal: {
        sessionId: session.id,
        customerId: verified.customerId,
        customerName: verified.customerName,
        expiresAt,
        remember,
      },
    };
  }

  async resolveActive(
    rawToken: string | null,
    now: Date = new Date(),
  ): Promise<ShopAccountPrincipal | null> {
    if (!rawToken) return null;
    const session = await this.prisma.shopAccountSession.findFirst({
      where: {
        tokenHash: hashSessionToken(rawToken),
        status: 'ACTIVE',
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: now },
      },
      select: {
        id: true,
        customerId: true,
        phoneHash: true,
        remember: true,
        expiresAt: true,
        lastSeenAt: true,
      },
    });
    if (!session?.customerId || !session.phoneHash) return null;

    // review m3 / M3 — ไม่ใช่แค่ "ไม่ผ่าน" แต่ยกเลิกถาวร: เปลี่ยนเบอร์กลับ / กู้ลูกค้าจากถังขยะ ต้องไม่ทำให้ session เดิมฟื้น ·
    // และตัวนับ "เครื่องที่ใช้อยู่" ของพนักงาน (Task 10) เชื่อ `revokedAt: null` ได้
    const customer = await this.prisma.customer.findUnique({
      where: { id: session.customerId },
      select: { name: true, phone: true, deletedAt: true },
    });
    const revokeReason: ShopAccountRevokeReason | null =
      !customer || customer.deletedAt
        ? 'CUSTOMER_DELETED'
        : sessionPhoneHash(customer.phone) !== session.phoneHash
          ? 'PHONE_CHANGED'
          : null;
    // `!customer` ซ้ำกับเงื่อนไขของ revokeReason โดยตั้งใจ — ให้ TS รู้ว่า customer ไม่ว่างหลังบล็อกนี้
    if (!customer || revokeReason) {
      const reason = revokeReason ?? 'CUSTOMER_DELETED';
      const count = await revokeShopAccountSessions(this.prisma, { id: session.id }, reason, null, now);
      if (count > 0) {
        // updateMany คำสั่งเดียว (commit แล้ว) → audit หลัง commit · คำขอพร้อมกันได้ count 0 = ไม่เขียนซ้ำ
        await logCustomerAudit(this.prisma, this.audit, {
          action: 'SHOP_ACCOUNT_SESSION_REVOKED',
          entity: 'shop_account_session',
          entityId: session.id,
          customerId: session.customerId,
          actor: 'SYSTEM',
          extra: { reason },
        });
      }
      return null;
    }

    const staleBefore = new Date(now.getTime() - SHOP_ACCOUNT_LAST_SEEN_THROTTLE_MS);
    if (!session.lastSeenAt || session.lastSeenAt <= staleBefore) {
      await this.prisma.shopAccountSession.updateMany({
        where: {
          id: session.id,
          OR: [{ lastSeenAt: null }, { lastSeenAt: { lte: staleBefore } }],
        },
        data: { lastSeenAt: now },
      });
    }
    return {
      sessionId: session.id,
      customerId: session.customerId,
      customerName: customer.name,
      expiresAt: session.expiresAt,
      remember: session.remember,
    };
  }

  async logout(principal: ShopAccountPrincipal): Promise<void> {
    const count = await revokeShopAccountSessions(
      this.prisma,
      { id: principal.sessionId },
      'LOGOUT',
      null,
    );
    if (count > 0) {
      await logCustomerAudit(this.prisma, this.audit, {
        action: 'SHOP_ACCOUNT_LOGOUT',
        entity: 'shop_account_session',
        entityId: principal.sessionId,
        customerId: principal.customerId,
      });
    }
  }

  async logoutAll(principal: ShopAccountPrincipal): Promise<number> {
    const count = await revokeShopAccountSessions(
      this.prisma,
      { customerId: principal.customerId },
      'LOGOUT_ALL',
      null,
    );
    await logCustomerAudit(this.prisma, this.audit, {
      action: 'SHOP_ACCOUNT_LOGOUT_ALL',
      entity: 'customer',
      entityId: principal.customerId,
      customerId: principal.customerId,
      extra: { revokedCount: count },
    });
    return count;
  }

  /** แถว PENDING ที่หมดอายุเกิน 1 วัน (token ใช้ครั้งเดียว) ลบจริง · แถว ACTIVE เก็บเป็นประวัติ · แถว OTP `shop:*` ล้างโดย cron ของ VerificationService */
  @Cron(CronExpression.EVERY_HOUR)
  async cleanupExpiredPending(now: Date = new Date()): Promise<number> {
    try {
      const { count } = await this.prisma.shopAccountSession.deleteMany({
        where: {
          status: 'PENDING',
          expiresAt: { lt: new Date(now.getTime() - SHOP_PENDING_RETENTION_MS) },
        },
      });
      if (count > 0) this.logger.debug(`[shop-account] cleaned ${count} expired pending session(s)`);
      return count;
    } catch (error) {
      this.logger.error(
        `[shop-account] pending cleanup failed: ${error instanceof Error ? error.message : error}`,
      );
      Sentry.captureException(error, {
        tags: { kind: 'cron-job', cron: 'shop-account-pending-cleanup' },
      });
      return 0;
    }
  }
}
```

`apps/api/src/modules/shop-account/shop-account-session.guard.ts`:

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ShopAccountSessionService } from './shop-account-session.service';
import {
  SHOP_ACCOUNT_REVERIFY_MESSAGE,
  readSessionCookie,
  setNoStore,
  type ShopAccountPrincipal,
} from './shop-account-session.util';

export type ShopAccountRequest = Request & { shopAccount?: ShopAccountPrincipal };

/**
 * CRM ก้อน 3 — ตัวตนของลูกค้าหน้าร้าน = session จากรหัส SMS (cookie `__session`) · ใส่ระดับ class ของทุก controller ใต้
 * `/api/shop/account/*` ยกเว้น `otp/*` (ระบบไม่มี JWT guard กลาง และ `JwtAudienceGuard` ปล่อยคำขอที่ไม่มี `req.user` — ลืมใส่ = เปิดสาธารณะ) ·
 * ตั้ง `Cache-Control: no-store` ก่อนตรวจ (คำตอบ 401 ก็ไม่ถูกเก็บ) · **ไม่ตั้ง `req.user`** — นโยบาย `customer` ของ access manifest
 * ปล่อยคำขอที่ไม่มี `req.user` และ `JwtAudienceGuard` ไม่เกี่ยว
 */
@Injectable()
export class ShopAccountSessionGuard implements CanActivate {
  constructor(private readonly sessions: ShopAccountSessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<ShopAccountRequest>();
    setNoStore(http.getResponse<Response>());
    const principal = await this.sessions.resolveActive(readSessionCookie(req));
    if (!principal) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    req.shopAccount = principal;
    return true;
  }
}

export function principalOf(req: ShopAccountRequest): ShopAccountPrincipal {
  if (!req.shopAccount) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
  return req.shopAccount;
}
```

- [ ] **Step 5: รันเทส**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account-session.db.spec.ts --runInBand
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/shop-account/shop-account-audit.ts src/modules/shop-account/shop-account-session.service.ts src/modules/shop-account/shop-account-session.guard.ts src/modules/shop-account/__tests__/shop-account-audit.spec.ts src/modules/shop-account/__tests__/shop-account-session.db.spec.ts
```

Expected: unit PASS · DB spec 10 เทสผ่าน (เพิ่ม PENDING หมดอายุ · ขอรหัสด้วย cookie ACTIVE — Revision 2) · `tsc` / eslint ไม่มี error

- [ ] **Step 6: หยุด — ไม่ commit**

---

### Task 6: `ShopAccountModule` + เส้นทาง `otp/*` · `session` · `logout` · `logout-all` + ลงทะเบียนเส้นทาง

**Files:**
- Create: `apps/api/src/modules/shop-account/dto/shop-account.dto.ts`
- Create: `apps/api/src/modules/shop-account/shop-account-otp.controller.ts`
- Create: `apps/api/src/modules/shop-account/shop-account.controller.ts`
- Create: `apps/api/src/modules/shop-account/shop-account.module.ts`
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account.http.spec.ts`
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account.guards.spec.ts`
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account.di.spec.ts`
- Modify: `apps/api/src/app.module.ts:129` (import) และ `:373` (imports array)
- Modify: `apps/api/src/modules/employee-access/access-policy.manifest.json` (5 บรรทัด)
- Modify (ไฟล์ local · gitignore): `.superpowers/sdd/surface-check.mjs`

**Interfaces:**
- Consumes: Task 3 util · Task 5 `ShopAccountSessionService` / `ShopAccountSessionGuard` / `principalOf` · Task 4 `VerificationService.requestShopOtp`
- Produces:
  - DTO: `ShopOtpRequestDto { phone: string }` · `ShopOtpVerifyDto { otp: string; remember?: unknown }`
  - `ShopAccountOtpController` (`@Controller('shop/account')` + `@UseGuards(ShopBotDefenseGuard)`): `requestOtp` `POST otp/request` · `verifyOtp` `POST otp/verify`
  - `ShopAccountController` (`@Controller('shop/account')` + `@UseGuards(ShopAccountSessionGuard)`): `getSession` `GET session` · `logout` `POST logout` · `logoutAll` `POST logout-all`
  - `ShopAccountModule` (providers `ShopAccountSessionService`, `ShopAccountSessionGuard`)
  - รอยประจำเส้นทาง: `ShopAccountOtpController.requestOtp` = `c752e7091c3426cdb738` · `.verifyOtp` = `11e629366084ac295ab7` · `ShopAccountController.getSession` = `9fc7b1a4ce283a610048` · `.logout` = `776ba4022d4dc6d5e783` · `.logoutAll` = `c031c247fb15b7f42c9c` (คำนวณจาก decorator ตามโค้ดใน Step 4 — เขียน `@Controller` / `@UseGuards` / `@Get` / `@Post` ตามนี้ทุกตัวอักษร บรรทัดเดียว)

- [ ] **Step 1: ตัวตรวจรอยประจำเส้นทางที่อ่าน path ของ Windows ถูก — แทน `.superpowers/sdd/surface-check.mjs` ทั้งไฟล์**

```js
// ตรวจรอยประจำเส้นทางเทียบ access-policy.manifest.json (แทน tools/check-access-coverage.mjs ที่อ่าน path แบบ \ ของ Windows ผิด)
// ใช้: node .superpowers/sdd/surface-check.mjs <Controller|Controller.method> ...   (ไม่ใส่ = ทุกเส้นทาง)
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { inventory } = await import(pathToFileURL(`${root}/tools/lib/access-entrypoints.mjs`).href);
const RE =
  /^(Controller|WebSocketGateway|UseGuards|Roles|Public|Entity|RequireAudience|AccessPolicy|Get|Post|Put|Patch|Delete|Head|Options|All|Sse|SubscribeMessage)\(/;
const surface = (e) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify([...e.classDecorators, ...e.decorators].filter((d) => RE.test(d))))
    .digest('hex')
    .slice(0, 20);
const manifest = JSON.parse(
  fs.readFileSync(`${root}/apps/api/src/modules/employee-access/access-policy.manifest.json`, 'utf8'),
);
const wanted = process.argv.slice(2);
let bad = 0;
for (const e of inventory(root)) {
  const key = `${e.controller}.${e.method}`;
  if (wanted.length && !wanted.some((w) => key === w || e.controller === w)) continue;
  const m = manifest[key];
  const s = surface(e);
  const file = e.file.replace(/\\/g, '/');
  const problems = [];
  if (!m) problems.push('MISSING in manifest');
  else {
    if (m.surface !== s) problems.push(`surface ${m.surface} != ${s}`);
    if (m.file !== file) problems.push(`file ${m.file} != ${file}`);
    if (m.transport !== e.transport) problems.push(`transport ${m.transport} != ${e.transport}`);
  }
  if (problems.length) bad += 1;
  console.log(`${problems.length ? 'FAIL' : 'OK  '} ${key} ${s} ${problems.join(' · ')}`);
}
process.exit(bad ? 1 : 0);
```

- [ ] **Step 2: เขียนเทสที่ล้มก่อน**

`__tests__/shop-account.http.spec.ts`:

```ts
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../../app.setup';
import { CsrfGuard } from '../../../guards/csrf.guard';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { VerificationService } from '../../chatbot-finance/services/verification.service';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { ShopAccountSessionService } from '../shop-account-session.service';

/**
 * CRM ก้อน 3 — `/api/shop/account/*` ผ่าน HTTP จริง (`configureApp` ตัวเดียวกับ prod + `CsrfGuard` กลาง):
 * cookie `__session` ตามสเปก (HttpOnly · Secure · SameSite=Strict · Path · ไม่มี Domain · Max-Age ตามการจำเครื่อง) ·
 * POST ต้องมี X-Requested-With · ทุกคำตอบ `Cache-Control: no-store` · ไม่มี session = 401 "ยืนยันตัวตนอีกครั้ง"
 */
const PRINCIPAL = {
  sessionId: 's-1',
  customerId: 'c-1',
  customerName: 'นาย ก',
  expiresAt: new Date('2026-12-30T00:00:00.000Z'),
  remember: true,
};

describe('/api/shop/account (HTTP)', () => {
  let app: INestApplication;
  const sessions = {
    ensurePendingSession: jest.fn(),
    verify: jest.fn(),
    resolveActive: jest.fn(),
    logout: jest.fn(),
    logoutAll: jest.fn(),
  };
  const verification = { requestShopOtp: jest.fn() };
  const xhr = { 'X-Requested-With': 'XMLHttpRequest' };
  const sessionCookie = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('__session='));

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [ShopAccountOtpController, ShopAccountController],
      providers: [
        { provide: ShopAccountSessionService, useValue: sessions },
        { provide: VerificationService, useValue: verification },
        { provide: APP_GUARD, useClass: CsrfGuard },
      ],
    })
      .overrideGuard(ShopBotDefenseGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = mod.createNestApplication();
    configureApp(app, { swagger: false });
    await app.init();
  });
  afterAll(async () => app?.close());

  beforeEach(() => {
    jest.clearAllMocks();
    sessions.ensurePendingSession.mockResolvedValue({ id: 'p-1', token: 'pending-token' });
    sessions.verify.mockResolvedValue({ token: 'active-token', principal: PRINCIPAL });
    sessions.resolveActive.mockImplementation(async (t: string | null) =>
      t === 'active-token' ? PRINCIPAL : null,
    );
    sessions.logout.mockResolvedValue(undefined);
    sessions.logoutAll.mockResolvedValue(2);
    verification.requestShopOtp.mockResolvedValue({
      maskedPhone: '081-***-5678',
      expiresInSeconds: 300,
    });
  });

  it('POST otp/request ไม่มี X-Requested-With = 403 ไม่ถึง service', async () => {
    await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .send({ phone: '0812345678' })
      .expect(403);
    expect(verification.requestShopOtp).not.toHaveBeenCalled();
  });

  it('POST otp/request: cookie PENDING 10 นาที ตามสเปก · no-store · ส่งแถว PENDING ให้ VerificationService', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .set(xhr)
      .send({ phone: '0812345678' })
      .expect(201);
    expect(res.body.data).toEqual({ maskedPhone: '081-***-5678', expiresInSeconds: 300 });
    expect(res.headers['cache-control']).toContain('no-store');
    const cookie = sessionCookie(res)!;
    expect(cookie).toMatch(/^__session=pending-token;/);
    expect(cookie).toContain('Max-Age=600');
    expect(cookie).toContain('Path=/api/shop/account');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).not.toMatch(/Domain=/i);
    expect(sessions.ensurePendingSession.mock.calls[0][0]).toBeNull();
    expect(verification.requestShopOtp).toHaveBeenCalledWith({
      pendingSessionId: 'p-1',
      phone: '0812345678',
    });
  });

  it('POST otp/request ส่ง cookie เดิมให้ใช้แถว PENDING เดิม · ไม่มีเบอร์ = 400', async () => {
    await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .set(xhr)
      .set('Cookie', '__session=old-pending')
      .send({ phone: '0812345678' })
      .expect(201);
    expect(sessions.ensurePendingSession.mock.calls[0][0]).toBe('old-pending');
    await request(app.getHttpServer())
      .post('/api/shop/account/otp/request')
      .set(xhr)
      .send({})
      .expect(400);
    expect(verification.requestShopOtp).toHaveBeenCalledTimes(1);
  });

  it('POST otp/verify จำเครื่อง (ค่าเริ่มต้น) = Max-Age 30 วัน · ไม่จำ = cookie ของเบราว์เซอร์', async () => {
    const remembered = await request(app.getHttpServer())
      .post('/api/shop/account/otp/verify')
      .set(xhr)
      .set('Cookie', '__session=pending-token')
      .send({ otp: '123456' })
      .expect(201);
    expect(remembered.body.data).toEqual({
      verified: true,
      customerName: 'นาย ก',
      expiresAt: '2026-12-30T00:00:00.000Z',
      remember: true,
    });
    expect(sessionCookie(remembered)).toContain('Max-Age=2592000');
    expect(sessions.verify.mock.calls[0].slice(0, 3)).toEqual(['pending-token', '123456', true]);

    const session = await request(app.getHttpServer())
      .post('/api/shop/account/otp/verify')
      .set(xhr)
      .set('Cookie', '__session=pending-token')
      .send({ otp: '123456', remember: false })
      .expect(201);
    const cookie = sessionCookie(session)!;
    expect(cookie).toMatch(/^__session=active-token;/);
    expect(cookie).not.toContain('Max-Age');
    expect(cookie).not.toContain('Expires');
    expect(sessions.verify.mock.calls[1][2]).toBe(false);
  });

  it('remember เป็นสตริง "false" = 400 (ไม่แปลงเป็น true เงียบ ๆ)', async () => {
    await request(app.getHttpServer())
      .post('/api/shop/account/otp/verify')
      .set(xhr)
      .send({ otp: '123456', remember: 'false' })
      .expect(400);
    expect(sessions.verify).not.toHaveBeenCalled();
  });

  it('GET session ไม่มี session = 401 ยืนยันตัวตนอีกครั้ง + no-store · มี session = 200', async () => {
    const denied = await request(app.getHttpServer()).get('/api/shop/account/session').expect(401);
    expect(String(denied.body.message)).toContain('ยืนยันตัวตนอีกครั้ง');
    expect(denied.headers['cache-control']).toContain('no-store');
    await request(app.getHttpServer())
      .get('/api/shop/account/session')
      .set('Cookie', '__session=pending-token')
      .expect(401);

    const ok = await request(app.getHttpServer())
      .get('/api/shop/account/session')
      .set('Cookie', '__session=active-token')
      .expect(200);
    expect(ok.body.data).toEqual({
      verified: true,
      customerName: 'นาย ก',
      expiresAt: '2026-12-30T00:00:00.000Z',
      remember: true,
    });
    expect(ok.headers['cache-control']).toContain('no-store');
  });

  it('POST logout / logout-all ลบ cookie · ต้องมี X-Requested-With', async () => {
    await request(app.getHttpServer())
      .post('/api/shop/account/logout')
      .set('Cookie', '__session=active-token')
      .expect(403);
    const out = await request(app.getHttpServer())
      .post('/api/shop/account/logout')
      .set(xhr)
      .set('Cookie', '__session=active-token')
      .expect(201);
    expect(out.body.data).toEqual({ success: true });
    expect(sessionCookie(out)).toMatch(/^__session=;/);
    expect(sessionCookie(out)).toContain('Expires=Thu, 01 Jan 1970');
    expect(sessions.logout).toHaveBeenCalledWith(PRINCIPAL);

    const all = await request(app.getHttpServer())
      .post('/api/shop/account/logout-all')
      .set(xhr)
      .set('Cookie', '__session=active-token')
      .expect(201);
    expect(all.body.data).toEqual({ success: true, revokedCount: 2 });
  });
});
```

`__tests__/shop-account.guards.spec.ts`:

```ts
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { SKIP_CSRF_KEY } from '../../../guards/skip-csrf.decorator';
import { ACCESS_POLICIES } from '../../employee-access/access-policy.registry';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { ShopAccountSessionGuard } from '../shop-account-session.guard';

/**
 * CRM ก้อน 3 — ทุก controller ใต้ `@Controller('shop/account…')` ต้องอยู่ในรายการนี้: `otp` = ShopBotDefenseGuard (ทางเปิด session) ·
 * ที่เหลือ = ShopAccountSessionGuard ระดับ class (ลืมใส่ = เส้นทางเปิดสาธารณะ เพราะไม่มี JWT guard กลาง) · ไม่มี @SkipCsrf ·
 * ทุกเส้นทางลงทะเบียนใน access manifest (`public` สำหรับ otp · `customer` ที่เหลือ) ·
 * การสแกนข้อความข้างล่างจับเฉพาะ `@Controller('shop/account…')` — ตัวตรวจเส้นทางจริง (รวม `@Controller('shop')` + `@Get('account/…')`) อยู่ใน
 * `shop-account.di.spec.ts` ที่อ่าน metadata ของ Nest ใน AppModule (review m6)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const KNOWN: Record<string, { cls: any; guard: unknown; classification: string }> = {
  ShopAccountOtpController: {
    cls: ShopAccountOtpController,
    guard: ShopBotDefenseGuard,
    classification: 'public',
  },
  ShopAccountController: {
    cls: ShopAccountController,
    guard: ShopAccountSessionGuard,
    classification: 'customer',
  },
};

function scanShopAccountControllers(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== 'node_modules') scanShopAccountControllers(full, out);
    } else if (name.endsWith('.ts') && !name.endsWith('.spec.ts')) {
      const text = readFileSync(full, 'utf8');
      const re = /@Controller\('shop\/account[^']*'\)[\s\S]*?export class (\w+)/g;
      for (let m = re.exec(text); m; m = re.exec(text)) out.push(m[1]);
    }
  }
  return out;
}

describe('shop/account controllers — guards · CSRF · manifest', () => {
  it('controller ใต้ shop/account มีเฉพาะที่รู้จัก', () => {
    const found = scanShopAccountControllers(join(__dirname, '..', '..', '..')).sort();
    expect(found).toEqual(Object.keys(KNOWN).sort());
  });

  it.each(Object.entries(KNOWN))('%s ใส่ guard ระดับ class ถูกตัว · ไม่มี SkipCsrf · ลงทะเบียนครบ', (name, k) => {
    const guards = (Reflect.getMetadata(GUARDS_METADATA, k.cls) ?? []) as unknown[];
    expect(guards).toContain(k.guard);
    expect(Reflect.getMetadata(SKIP_CSRF_KEY, k.cls)).toBeUndefined();
    const routes = Object.getOwnPropertyNames(k.cls.prototype).filter(
      (m) => m !== 'constructor' && Reflect.getMetadata(PATH_METADATA, k.cls.prototype[m]) !== undefined,
    );
    expect(routes.length).toBeGreaterThan(0);
    for (const method of routes) {
      expect(Reflect.getMetadata(SKIP_CSRF_KEY, k.cls.prototype[method])).toBeUndefined();
      expect(ACCESS_POLICIES[`${name}.${method}`]?.classification).toBe(k.classification);
    }
  });
});
```

`__tests__/shop-account.di.spec.ts`:

```ts
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from '../../../app.module';
import { VerificationService } from '../../chatbot-finance/services/verification.service';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { StaffNotifyService } from '../../staff-notify/staff-notify.service';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { ShopAccountSessionGuard } from '../shop-account-session.guard';

// บูตใน jest ปกติ (ไม่มี .env): strategy JWT ต้องการ secret ตอนสร้าง provider — ค่าใดก็ได้
process.env.JWT_SECRET ??= 'test-jwt-secret-di-boot';
process.env.JWT_REFRESH_SECRET ??= 'test-jwt-refresh-secret-di-boot';

/**
 * controller ที่ได้รับ cookie `__session` (path `shop/account…`) และ guard ระดับ class ที่ต้องมี — ทุก Task ที่เพิ่ม controller ใต้ path นี้
 * ต้องเพิ่มที่นี่ (Task 8 เพิ่ม `ShopAccountPaymentController`) · `otp` = ทางเปิด session · ที่เหลือ = session guard
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SHOP_ACCOUNT_CONTROLLERS = new Map<any, unknown>([
  [ShopAccountOtpController, ShopBotDefenseGuard],
  [ShopAccountController, ShopAccountSessionGuard],
]);

/** PATH_METADATA เป็นสตริงหรืออาร์เรย์ — ตัด `/` หัวท้ายเพื่อต่อ path */
const asPaths = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [v ?? '']).map((s) => String(s).replace(/^\/+|\/+$/g, ''));
/** `shop/account` หรือ `shop/account/…` เท่านั้น (ไม่ใช่ `shop/accounting`) */
const SHOP_ACCOUNT_PATH = /^shop\/account(\/|$)/;

/**
 * CRM ก้อน 3 — ShopAccountModule ต่อ DI ได้ใน AppModule จริง (forwardRef ของโมดูลที่วนกัน) · review m6: หาเส้นทางจาก metadata ของ Nest
 * (ไม่ใช่สแกนข้อความ `@Controller('shop/account…')`) — `@Controller('shop')` + `@Get('account/x')` ใน controller อื่นก็ถูกจับ ·
 * review m10: `StaffNotifyService` ถูกฉีดเข้า `VerificationService` จริง (เป็น `@Optional()` — ต่อผิดแล้วแจ้งเตือนงบ 80% หายเงียบ)
 */
describe('ShopAccountModule — DI ใน AppModule จริง', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  }, 120_000);
  afterAll(async () => {
    await moduleRef?.close();
  });

  it('สร้าง controller ของหน้าร้านได้', () => {
    expect(moduleRef.get(ShopAccountOtpController, { strict: false })).toBeInstanceOf(
      ShopAccountOtpController,
    );
    expect(moduleRef.get(ShopAccountController, { strict: false })).toBeInstanceOf(
      ShopAccountController,
    );
  });

  it('ทุกเส้นทางที่ขึ้นต้น shop/account อยู่ใน controller ที่รู้จักและมี guard ระดับ class ถูกตัว (review m6)', () => {
    const offenders: string[] = [];
    const seen = new Set<unknown>();
    for (const mod of moduleRef.get(ModulesContainer).values()) {
      for (const wrapper of mod.controllers.values()) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const cls = wrapper.metatype as any;
        if (!cls || seen.has(cls)) continue;
        seen.add(cls);
        const bases = asPaths(Reflect.getMetadata(PATH_METADATA, cls));
        for (const method of Object.getOwnPropertyNames(cls.prototype)) {
          if (method === 'constructor') continue;
          const sub = Reflect.getMetadata(PATH_METADATA, cls.prototype[method]);
          if (sub === undefined) continue;
          for (const base of bases) {
            for (const path of asPaths(sub)) {
              const full = [base, path].filter(Boolean).join('/');
              if (!SHOP_ACCOUNT_PATH.test(full)) continue;
              const required = SHOP_ACCOUNT_CONTROLLERS.get(cls);
              const guards = (Reflect.getMetadata(GUARDS_METADATA, cls) ?? []) as unknown[];
              if (!required || !guards.includes(required)) {
                offenders.push(`${cls.name}.${method} → ${full}`);
              }
            }
          }
        }
      }
    }
    expect(offenders).toEqual([]);
    for (const cls of SHOP_ACCOUNT_CONTROLLERS.keys()) expect(seen.has(cls)).toBe(true);
  });

  it('StaffNotifyService ถูกฉีดเข้า VerificationService (review m10)', () => {
    const verification = moduleRef.get(VerificationService, { strict: false }) as unknown as {
      staffNotify?: unknown;
    };
    expect(verification.staffNotify).toBeInstanceOf(StaffNotifyService);
  });
});
```

- [ ] **Step 3: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account.http.spec.ts src/modules/shop-account/__tests__/shop-account.guards.spec.ts -w 2
```

Expected: FAIL — `Cannot find module '../shop-account-otp.controller'`

- [ ] **Step 4: เขียนโค้ด**

`dto/shop-account.dto.ts`:

```ts
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ShopOtpRequestDto {
  @IsString({ message: 'กรุณาระบุเบอร์โทร' })
  @MaxLength(32, { message: 'เบอร์โทรไม่ถูกต้อง' })
  phone!: string;
}

export class ShopOtpVerifyDto {
  @IsString({ message: 'กรุณาระบุรหัส OTP' })
  @MaxLength(16, { message: 'รหัส OTP ไม่ถูกต้อง' })
  otp!: string;

  /**
   * ติ๊ก "จำเครื่องนี้ 30 วัน" — ไม่ส่ง = จำ (หน้าจอติ๊กไว้เป็นค่าเริ่มต้น) · ชนิด unknown: ValidationPipe กลางเปิด
   * `enableImplicitConversion` ถ้าประกาศเป็น boolean สตริง "false" จะกลายเป็น true
   */
  @IsOptional()
  @IsIn([true, false], { message: 'ค่าจำเครื่องไม่ถูกต้อง' })
  remember?: unknown;
}
```

`shop-account-otp.controller.ts`:

```ts
import { Body, Controller, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ShopBotDefenseGuard } from '../shop-bot-defense/shop-bot-defense.guard';
import { VerificationService } from '../chatbot-finance/services/verification.service';
import { ShopAccountSessionService } from './shop-account-session.service';
import { ShopOtpRequestDto, ShopOtpVerifyDto } from './dto/shop-account.dto';
import {
  readSessionCookie,
  requestMetaOf,
  setActiveSessionCookie,
  setNoStore,
  setPendingSessionCookie,
  toSessionView,
  type ShopAccountSessionView,
} from './shop-account-session.util';

/**
 * CRM ก้อน 3 — ขอ/ยืนยันรหัส SMS ของหน้าร้าน (ไม่ต้องล็อกอิน LINE) · เป็นทางเปิด session จึงไม่มี ShopAccountSessionGuard ·
 * ShopBotDefenseGuard + throttle (กันยิงรัว — ไม่ใช่ตัวคุมความปลอดภัย: ตัวคุมคือเพดานต่อลูกค้า + งบ SMS ใน VerificationService) ·
 * ผ่าน CsrfGuard กลาง (ห้าม @SkipCsrf) · คำตอบของ otp/request เหมือนกันทุกไบต์ทุกเบอร์ ยกเว้นงบหมด (429 ข้อความเดียวทุกเบอร์)
 */
@Controller('shop/account')
@UseGuards(ShopBotDefenseGuard)
export class ShopAccountOtpController {
  constructor(
    private readonly sessions: ShopAccountSessionService,
    private readonly verification: VerificationService,
  ) {}

  @Post('otp/request')
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  async requestOtp(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: ShopOtpRequestDto,
  ): Promise<{ maskedPhone: string; expiresInSeconds: number }> {
    setNoStore(res);
    const pending = await this.sessions.ensurePendingSession(
      readSessionCookie(req),
      requestMetaOf(req),
    );
    // ตั้ง cookie ก่อนขอรหัส — คำตอบ 400 (cooldown) / 429 (งบหมด) ก็ยังถือแถว PENDING เดิม
    setPendingSessionCookie(res, pending.token);
    return this.verification.requestShopOtp({ pendingSessionId: pending.id, phone: dto.phone });
  }

  @Post('otp/verify')
  @Throttle({ short: { ttl: 60_000, limit: 10 } })
  async verifyOtp(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: ShopOtpVerifyDto,
  ): Promise<ShopAccountSessionView> {
    setNoStore(res);
    const remember = dto.remember !== false;
    const { token, principal } = await this.sessions.verify(
      readSessionCookie(req),
      dto.otp,
      remember,
      requestMetaOf(req),
    );
    setActiveSessionCookie(res, token, remember);
    return toSessionView(principal);
  }
}
```

`shop-account.controller.ts`:

```ts
import { Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ShopAccountSessionService } from './shop-account-session.service';
import {
  ShopAccountSessionGuard,
  principalOf,
  type ShopAccountRequest,
} from './shop-account-session.guard';
import {
  clearSessionCookie,
  toSessionView,
  type ShopAccountSessionView,
} from './shop-account-session.util';

/**
 * CRM ก้อน 3 — หน้า "สัญญาของฉัน" ของหน้าร้าน (cookie `__session` จากรหัส SMS) · ShopAccountSessionGuard ระดับ class (ห้ามถอด)
 */
@Controller('shop/account')
@UseGuards(ShopAccountSessionGuard)
export class ShopAccountController {
  constructor(private readonly sessions: ShopAccountSessionService) {}

  @Get('session')
  getSession(@Req() req: ShopAccountRequest): ShopAccountSessionView {
    return toSessionView(principalOf(req));
  }

  @Post('logout')
  async logout(
    @Req() req: ShopAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true }> {
    await this.sessions.logout(principalOf(req));
    clearSessionCookie(res);
    return { success: true };
  }

  @Post('logout-all')
  async logoutAll(
    @Req() req: ShopAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true; revokedCount: number }> {
    const revokedCount = await this.sessions.logoutAll(principalOf(req));
    clearSessionCookie(res);
    return { success: true, revokedCount };
  }
}
```

`shop-account.module.ts`:

```ts
import { Module, forwardRef } from '@nestjs/common';
import { ChatbotFinanceModule } from '../chatbot-finance/chatbot-finance.module';
import { ShopAccountOtpController } from './shop-account-otp.controller';
import { ShopAccountController } from './shop-account.controller';
import { ShopAccountSessionService } from './shop-account-session.service';
import { ShopAccountSessionGuard } from './shop-account-session.guard';

/**
 * CRM ก้อน 3 — `/api/shop/account/*` (สเปก 2026-11-30 ส่วนที่ 1 + 3) · PrismaModule / AuditModule / ShopBotDefenseModule /
 * StaffNotifyModule เป็น @Global · forwardRef เพราะ ChatbotFinanceModule อยู่ในวงจรเดียวกับ LineOaModule
 */
@Module({
  imports: [forwardRef(() => ChatbotFinanceModule)],
  controllers: [ShopAccountOtpController, ShopAccountController],
  providers: [ShopAccountSessionService, ShopAccountSessionGuard],
})
export class ShopAccountModule {}
```

`app.module.ts`:
- ต่อจากบรรทัด 129 `import { ShopMeModule } from './modules/shop-me/shop-me.module';` เพิ่ม `import { ShopAccountModule } from './modules/shop-account/shop-account.module';`
- ใน `imports` ต่อจากบรรทัด `    ShopMeModule,` เพิ่ม `    ShopAccountModule,`

`access-policy.manifest.json` — เพิ่ม 5 บรรทัดก่อนบรรทัด `  "ShopAuthSocialController.facebookCallback": …`:

```json
  "ShopAccountOtpController.requestOtp": {"classification":"public","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account-otp.controller.ts","transport":"Post('otp/request')","surface":"c752e7091c3426cdb738","resolution":"none"},
  "ShopAccountOtpController.verifyOtp": {"classification":"public","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account-otp.controller.ts","transport":"Post('otp/verify')","surface":"11e629366084ac295ab7","resolution":"none"},
  "ShopAccountController.getSession": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Get('session')","surface":"9fc7b1a4ce283a610048","resolution":"none"},
  "ShopAccountController.logout": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Post('logout')","surface":"776ba4022d4dc6d5e783","resolution":"none"},
  "ShopAccountController.logoutAll": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Post('logout-all')","surface":"c031c247fb15b7f42c9c","resolution":"none"},
```

- [ ] **Step 5: รันเทส + ตรวจรอยประจำเส้นทาง**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/employee-access/access-runtime.spec.ts -w 2
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/shop-account src/app.module.ts
cd ../.. && node .superpowers/sdd/surface-check.mjs ShopAccountOtpController ShopAccountController ShopAuthSocialController ShopMeController
```

Expected: เทส PASS ทุกไฟล์ (รวม DI boot) · `access-runtime.spec.ts` ผ่าน (manifest อ่านได้) · `tsc` / eslint ไม่มี error · `surface-check` พิมพ์ `OK` ทุกบรรทัด (5 เส้นทางใหม่ + ของเดิม) และ exit 0

- [ ] **Step 6: หยุด — ไม่ commit**

---

### Task 7: เส้นทางอ่าน — สัญญา · ประวัติ · โปรไฟล์ · ใบเสร็จ · ประกัน · เคสหลังการขาย · ยอดปิด

**Files:**
- Modify: `apps/api/src/modules/shop-account/shop-account.controller.ts` (แทนทั้งไฟล์)
- Modify: `apps/api/src/modules/shop-account/shop-account.module.ts` (imports)
- Modify: `apps/api/src/modules/shop-account/__tests__/shop-account.http.spec.ts` (providers + เทสอ่าน)
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account-reads.db.spec.ts`
- Modify: `apps/api/src/modules/refunds/pending-bank-refund.ts` (audience หน้าร้าน)
- Modify: `apps/api/src/modules/contracts/contract-payment.service.ts:497-502` (ชนิด audience)
- Modify: `apps/api/src/modules/employee-access/access-policy.manifest.json` (7 บรรทัด)

**Interfaces:**
- Consumes: Task 1-2 (`CustomerPortalService.getContracts/getPaymentHistory/getProfile/getReceipts/findContractForCustomer` · `toCustomerPayoffQuote` · `LiffWarrantyService.getWarrantiesForCustomer` · `LiffAfterSalesService.getCasesForCustomer`) · Task 5-6
- Produces:
  - `export type PendingBankRefundAudience = 'staff' | 'customer' | 'shop-customer'` · `export const PENDING_BANK_REFUND_SHOP_MESSAGE` · `assertNoPendingBankRefund(client, contractId, action, audience: PendingBankRefundAudience = 'staff')` · `ContractPaymentService.assertNoPendingBankRefundForPayoff(contractId, audience: PendingBankRefundAudience = 'staff')`
  - `ShopAccountController` constructor `(sessions: ShopAccountSessionService, portal: CustomerPortalService, warranty: LiffWarrantyService, afterSales: LiffAfterSalesService, contractPayment: ContractPaymentService)` · routes `getContracts` `GET contracts` · `getHistory` `GET history` · `getProfile` `GET profile` · `getReceipts` `GET receipts` · `getWarranties` `GET warranties` · `getAfterSalesCases` `GET after-sales-cases` · `getEarlyPayoffQuote` `GET early-payoff-quote?contractId=`
  - รอยประจำเส้นทาง: `getContracts` `cddcfc4701dc41b18c3e` · `getHistory` `6fd1947c9e884ecc5c65` · `getProfile` `24c3c366d0899de54060` · `getReceipts` `fb7ce440302a51c9ae1e` · `getWarranties` `d9224032f0897ab14f8d` · `getAfterSalesCases` `e1837bf7271f85730325` · `getEarlyPayoffQuote` `7e7d59d5a2e1f46e84b8`

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`__tests__/shop-account.http.spec.ts` — เพิ่ม import:

```ts
import { CustomerPortalService } from '../../line-oa/services/customer-portal.service';
import { LiffWarrantyService } from '../../line-oa/liff-warranty.service';
import { LiffAfterSalesService } from '../../line-oa/liff-after-sales.service';
import { ContractPaymentService } from '../../contracts/contract-payment.service';
```

เพิ่มตัวแปรถัดจาก `const verification = { requestShopOtp: jest.fn() };`:

```ts
  const portal = {
    getContracts: jest.fn(),
    getPaymentHistory: jest.fn(),
    getProfile: jest.fn(),
    getReceipts: jest.fn(),
    findContractForCustomer: jest.fn(),
  };
  const warranty = { getWarrantiesForCustomer: jest.fn() };
  const afterSales = { getCasesForCustomer: jest.fn() };
  const contractPayment = {
    assertNoPendingBankRefundForPayoff: jest.fn(),
    getEarlyPayoffQuote: jest.fn(),
  };
```

ใน `providers` ของ `Test.createTestingModule` เพิ่ม:

```ts
        { provide: CustomerPortalService, useValue: portal },
        { provide: LiffWarrantyService, useValue: warranty },
        { provide: LiffAfterSalesService, useValue: afterSales },
        { provide: ContractPaymentService, useValue: contractPayment },
```

เพิ่มเทสท้าย describe:

```ts
  it('GET อ่านทุกเส้นใช้รหัสลูกค้าจาก session · ไม่มี session = 401 ไม่ถึงแกน', async () => {
    portal.getContracts.mockResolvedValue({ customer: { name: 'นาย ก' }, contracts: [], purchases: [], warrantyTerms: [] });
    portal.getPaymentHistory.mockResolvedValue({ customer: { name: 'นาย ก' }, payments: [] });
    portal.getProfile.mockResolvedValue({ name: 'นาย ก', phone: '081', lineDisplayName: '-', contractCount: 0, totalPoints: 0 });
    portal.getReceipts.mockResolvedValue([]);
    warranty.getWarrantiesForCustomer.mockResolvedValue({ linked: true, customerName: 'นาย ก', devices: [] });
    afterSales.getCasesForCustomer.mockResolvedValue({ linked: true, cases: [] });

    for (const path of ['contracts', 'history', 'profile', 'receipts', 'warranties', 'after-sales-cases']) {
      await request(app.getHttpServer()).get(`/api/shop/account/${path}`).expect(401);
      const ok = await request(app.getHttpServer())
        .get(`/api/shop/account/${path}`)
        .set('Cookie', '__session=active-token')
        .expect(200);
      expect(ok.headers['cache-control']).toContain('no-store');
    }
    expect(portal.getContracts).toHaveBeenCalledWith('c-1');
    expect(portal.getPaymentHistory).toHaveBeenCalledWith('c-1');
    expect(portal.getProfile).toHaveBeenCalledWith('c-1');
    expect(portal.getReceipts).toHaveBeenCalledWith('c-1');
    expect(warranty.getWarrantiesForCustomer).toHaveBeenCalledWith({ id: 'c-1', name: 'นาย ก' });
    expect(afterSales.getCasesForCustomer).toHaveBeenCalledWith('c-1');
  });
```

`__tests__/shop-account-reads.db.spec.ts`:

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-account/__tests__/shop-account-reads.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — เส้นทางอ่านของหน้าร้านบน Postgres จริง: คำตอบเท่า LINE ของลูกค้าคนเดียวกัน · ลูกค้าที่ไม่เคยผูก LINE ใช้ได้ ·
 * ไม่มีรหัส LINE/ข้อมูลเครดิตในคำตอบ · ยอดปิดของสัญญาคนอื่น = 404 · สัญญาที่ปิดยอดไม่ได้ = 400 · คำขอคืนเงินรอธนาคาร = ข้อความหน้าร้าน
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { PrismaService } from '../../../prisma/prisma.service';
import { LiffApiService } from '../../line-oa/liff-api.service';
import { LiffWarrantyService } from '../../line-oa/liff-warranty.service';
import { LiffAfterSalesService } from '../../line-oa/liff-after-sales.service';
import { CustomerPortalService } from '../../line-oa/services/customer-portal.service';
import { ShopAccountController } from '../shop-account.controller';
import type { ShopAccountRequest } from '../shop-account-session.guard';
import {
  PENDING_BANK_REFUND_SHOP_MESSAGE,
  assertNoPendingBankRefund,
} from '../../refunds/pending-bank-refund';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import { createPortalFixture, dec, type PortalFixture } from '../../line-oa/__tests__/portal-fixtures';

const prisma = new PrismaClient();
const tag = `shrd-${Date.now()}`;
const asPrisma = prisma as unknown as PrismaService;
const portal = new CustomerPortalService(asPrisma);
const liff = new LiffApiService(asPrisma, portal);
const quote = {
  remainingMonths: 12,
  dueMonths: 0,
  discountPct: 50,
  remainingCost: 10697.64,
  grossProfit: 5554.66,
  discountAmount: 2777.33,
  advancePayment: 300,
  advanceBalanceApplied: 500,
  unpaidLateFees: 0,
  totalPayoff: 14612.63,
};
const contractPayment = {
  assertNoPendingBankRefundForPayoff: jest.fn((id: string, audience: 'shop-customer') =>
    assertNoPendingBankRefund(prisma, id, 'EARLY_PAYOFF', audience),
  ),
  getEarlyPayoffQuote: jest.fn().mockResolvedValue(quote),
};
const controller = new ShopAccountController(
  {} as never,
  portal,
  new LiffWarrantyService(asPrisma),
  new LiffAfterSalesService(asPrisma),
  contractPayment as never,
);
const reqOf = (customerId: string, customerName: string) =>
  ({
    shopAccount: {
      sessionId: 's',
      customerId,
      customerName,
      expiresAt: new Date(Date.now() + 3_600_000),
      remember: true,
    },
  }) as unknown as ShopAccountRequest;
let fx: PortalFixture;

/**
 * review m2b — allow-list แบบ ก้อน 2 (`liff-customer-portal.db.spec.ts:137-158`): ทุกคีย์ (ลึกทุกชั้น) ของทุกคำตอบหน้าร้านต้องอยู่ในรายการ ·
 * รายการตามโค้ดที่สร้างคำตอบจริง (ไม่ใช่ deny-list ไม่กี่คำ) — เพิ่มฟิลด์ใหม่ในคำตอบ = ต้องเพิ่มที่นี่โดยตั้งใจ
 */
function keysOf(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === 'object' && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}
const leakedKeys = (value: unknown, allowed: readonly string[]) =>
  [...keysOf(value)].filter((k) => !allowed.includes(k));

/** `findCustomerContractsFull` (`liff-api.service.ts:47-155`) — ชุดเดียวกับ ALLOWED_KEYS ของ ก้อน 2 (50 คีย์) */
const CONTRACTS_KEYS = [
  'customer', 'name', 'contracts', 'purchases', 'warrantyTerms',
  'id', 'contractNumber', 'status', 'dunningStage', 'daysOverdue', 'product', 'sellingPrice', 'downPayment',
  'monthlyPayment', 'totalMonths', 'paidInstallments', 'totalOutstanding', 'createdAt', 'payments',
  'installmentNo', 'dueDate', 'amountDue', 'amountPaid', 'lateFee', 'paidDate', 'paymentMethod',
  'journey', 'credit', 'checkedAt', 'approvedAt', 'startedAt', 'finishedAt', 'finishKind', 'remainingInstallments', 'scheduledEndDate',
  'warranty', 'device', 'saleId', 'saleType', 'purchasedAt',
  'title', 'imeiSerial', 'shopWarrantyStartDate', 'shopWarrantyEndDate', 'shopWarrantyDays', 'shopWarrantyDaysLeft',
  'manufacturerWarrantyEndDate', 'manufacturerWarrantyDaysLeft', 'exchangeUntil', 'exchangeDaysLeft',
] as const;
/** `findCustomerPaymentHistory` (`liff-api.service.ts:159-226`) */
const HISTORY_KEYS = [
  'customer', 'name', 'payments', 'contractNumber', 'installmentNo', 'amountPaid', 'paidDate',
  'paymentMethod', 'lateFee', 'receiptId',
] as const;
/** `findCustomerProfile` (`liff-api.service.ts:228-256`) */
const PROFILE_KEYS = ['name', 'phone', 'lineDisplayName', 'contractCount', 'totalPoints'] as const;
/** ใบเสร็จ (เดิม `liff-api.controller.ts:298-344` → แกน `getReceipts`) — แถวละ 9 คีย์ ไม่มี fileUrl/contractId */
const RECEIPT_KEYS = [
  'id', 'receiptNumber', 'receiptType', 'amount', 'paidDate', 'paymentMethod', 'installmentNo',
  'contractNumber', 'hasFile',
] as const;
/** ประกัน (`liff-warranty.service.ts` + `device-warranty-view.ts:137-150`) */
const WARRANTY_KEYS = [
  'linked', 'customerName', 'devices', 'title', 'imeiSerial', 'purchasedAt', 'shopWarrantyStartDate',
  'shopWarrantyEndDate', 'shopWarrantyDays', 'shopWarrantyDaysLeft', 'manufacturerWarrantyEndDate',
  'manufacturerWarrantyDaysLeft', 'exchangeUntil', 'exchangeDaysLeft', 'status',
] as const;
/** เคสหลังการขาย (`liff-after-sales.service.ts:62-79, 244-265`) */
const AFTER_SALES_KEYS = [
  'linked', 'cases', 'caseNumber', 'outcome', 'stageLabel', 'deviceName', 'branchName', 'steps',
  'title', 'state', 'hint', 'updatedAt', 'costLine',
] as const;
/** ยอดปิด (`toCustomerPayoffQuote` — เดิม `liff-api.controller.ts:210-226`) */
const PAYOFF_KEYS = [
  'remainingMonths', 'dueMonths', 'discountPct', 'remainingPrincipal', 'remainingInterest', 'discount',
  'partiallyPaidCredit', 'unpaidLateFees', 'totalPayoff', 'contractNumber', 'customerName',
] as const;

beforeAll(async () => {
  assertTestDatabase();
  fx = await createPortalFixture(prisma, tag);
});

afterAll(async () => {
  await fx?.cleanup();
  await prisma.$disconnect();
});

it('คำตอบเท่า LINE ของลูกค้าคนเดียวกัน · ไม่มีรหัส LINE ในคำตอบ', async () => {
  const a = await fx.customer('ก', { phone: '0811111111' });
  const c = await fx.contract(a.id);
  const paid = await fx.installment(c.id, 1, {
    status: 'PAID',
    amountPaid: dec('1515.83'),
    paidDate: new Date(),
  });
  await fx.receipt(c.id, { paymentId: paid, installmentNo: 1 });
  await fx.sale(a.id, 'CASH');
  const req = reqOf(a.id, `ทดสอบ ก ${tag}`);

  const contracts = await controller.getContracts(req);
  const history = await controller.getHistory(req);
  const profile = await controller.getProfile(req);
  const receipts = await controller.getReceipts(req);
  const warranties = await controller.getWarranties(req);
  const afterSales = await controller.getAfterSalesCases(req);
  expect(contracts).toEqual(await liff.findCustomerContractsFull(a.line!));
  expect(history).toEqual(await liff.findCustomerPaymentHistory(a.line!));
  expect(profile).toEqual(await liff.findCustomerProfile(a.line!));
  expect(receipts).toEqual(await liff.findCustomerReceipts(a.line!));
  expect(warranties.devices.length).toBeGreaterThan(0);
  expect(afterSales).toEqual({ linked: true, cases: [] });

  // review m2b — allow-list ทุกคำตอบ (คีย์นอกรายการ = รั่ว) + ไม่มีรหัส LINE ในค่าใดเลย
  expect(leakedKeys(contracts, CONTRACTS_KEYS)).toEqual([]);
  expect(leakedKeys(history, HISTORY_KEYS)).toEqual([]);
  expect(leakedKeys(profile, PROFILE_KEYS)).toEqual([]);
  expect(receipts.length).toBeGreaterThan(0);
  expect(leakedKeys(receipts, RECEIPT_KEYS)).toEqual([]);
  expect(leakedKeys(warranties, WARRANTY_KEYS)).toEqual([]);
  expect(leakedKeys(afterSales, AFTER_SALES_KEYS)).toEqual([]);
  expect(JSON.stringify([contracts, history, profile, receipts, warranties, afterSales])).not.toContain(
    a.line!,
  );
});

it('ลูกค้าที่ไม่เคยผูก LINE ใช้หน้าร้านได้', async () => {
  const b = await fx.customer('ข', { phone: '0822222222', withLine: false });
  await fx.contract(b.id);
  const res = await controller.getContracts(reqOf(b.id, `ทดสอบ ข ${tag}`));
  expect(res.contracts).toHaveLength(1);
});

it('ยอดปิด: สัญญาคนอื่น = 404 · ปิดยอดไม่ได้ = 400 · คำขอคืนเงินรอธนาคาร = ข้อความหน้าร้าน · ปกติ = รูป LIFF + ชื่อจาก session', async () => {
  const a = await fx.customer('ค', { withLine: false });
  const b = await fx.customer('ง', { withLine: false });
  const own = await fx.contract(a.id);
  const done = await fx.contract(a.id, 'COMPLETED');
  const other = await fx.contract(b.id);
  const req = reqOf(a.id, 'ชื่อจาก session');

  await expect(controller.getEarlyPayoffQuote(req, other.id)).rejects.toBeInstanceOf(
    NotFoundException,
  );
  await expect(controller.getEarlyPayoffQuote(req, done.id)).rejects.toThrow(
    new BadRequestException('สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้'),
  );
  await expect(controller.getEarlyPayoffQuote(req, undefined)).rejects.toBeInstanceOf(
    BadRequestException,
  );

  const view = await controller.getEarlyPayoffQuote(req, own.id);
  expect(view).toMatchObject({
    totalPayoff: 14612.63,
    partiallyPaidCredit: 800,
    contractNumber: own.contractNumber,
    customerName: 'ชื่อจาก session',
  });
  expect(leakedKeys(view, PAYOFF_KEYS)).toEqual([]);
  expect(contractPayment.assertNoPendingBankRefundForPayoff).toHaveBeenCalledWith(
    own.id,
    'shop-customer',
  );

  const pay = await fx.installment(own.id, 1);
  const refund = await prisma.refund.create({
    data: {
      contractId: own.id,
      paymentId: pay,
      amount: dec('100.00'),
      reason: `spec ${tag}`,
      status: 'APPROVED',
      requestedById: fx.userId,
      approvedAt: new Date(),
    },
  });
  try {
    await expect(controller.getEarlyPayoffQuote(req, own.id)).rejects.toThrow(
      new BadRequestException(PENDING_BANK_REFUND_SHOP_MESSAGE),
    );
  } finally {
    await prisma.refund.delete({ where: { id: refund.id } });
  }
});
```

> `model Refund` บังคับ `paymentId` · `contractId` · `amount` · `reason` · `requestedById` (ตรวจแล้ว) · แถวคืนเงินอ้างงวดแบบ Restrict จึงลบใน `finally` ก่อน `fx.cleanup()`

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account.http.spec.ts -w 2
```

Expected: FAIL — เส้นทาง `contracts` ฯลฯ ตอบ 404 (ยังไม่มี route)

- [ ] **Step 3: เขียนโค้ด**

`refunds/pending-bank-refund.ts`:
- ต่อจาก `PENDING_BANK_REFUND_CUSTOMER_MESSAGE` เพิ่ม:

```ts
/** CRM ก้อน 3 — ข้อความถึงลูกค้าหน้าร้าน (ไม่อ้างหน้าจอ LINE) */
export const PENDING_BANK_REFUND_SHOP_MESSAGE =
  'ยังปิดยอดทางหน้าร้านไม่ได้ในขณะนี้ — สัญญานี้มีรายการคืนเงินที่รอธนาคารดำเนินการ กรุณาติดต่อสาขาหรือเจ้าหน้าที่';

export type PendingBankRefundAudience = 'staff' | 'customer' | 'shop-customer';
```

- แทนฟังก์ชัน `assertNoPendingBankRefund` ทั้งฟังก์ชันด้วย:

```ts
/** ด่าน: มีคำขอที่รอผลธนาคาร → 400 (พนักงาน = ข้อความเต็ม · ลูกค้า LINE / หน้าร้าน = ข้อความลูกค้าของช่องทางนั้น) */
export async function assertNoPendingBankRefund(
  client: Pick<Prisma.TransactionClient, 'refund'>,
  contractId: string,
  action: PendingBankRefundAction,
  audience: PendingBankRefundAudience = 'staff',
): Promise<void> {
  const pending = await findPendingBankRefunds(client, contractId);
  if (pending.length === 0) return;
  throw new BadRequestException(
    audience === 'customer'
      ? PENDING_BANK_REFUND_CUSTOMER_MESSAGE
      : audience === 'shop-customer'
        ? PENDING_BANK_REFUND_SHOP_MESSAGE
        : pendingBankRefundMessage(pending, action),
  );
}
```

`contracts/contract-payment.service.ts:497-502` — แทน signature เป็น:

```ts
  async assertNoPendingBankRefundForPayoff(
    contractId: string,
    audience: PendingBankRefundAudience = 'staff',
  ): Promise<void> {
    await assertNoPendingBankRefund(this.prisma, contractId, 'EARLY_PAYOFF', audience);
  }
```

และบรรทัด 44 `import { assertNoPendingBankRefund } from '../refunds/pending-bank-refund';` → `import { assertNoPendingBankRefund, type PendingBankRefundAudience } from '../refunds/pending-bank-refund';`

`shop-account.controller.ts` — แทนทั้งไฟล์ด้วย:

```ts
import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { LiffContractResponse, LiffEarlyPayoffQuote } from '@installment/shared';
import type { Response } from 'express';
import { ContractPaymentService } from '../contracts/contract-payment.service';
import { LiffAfterSalesService, type LiffAfterSalesResponse } from '../line-oa/liff-after-sales.service';
import { LiffWarrantyService, type LiffWarrantyResponse } from '../line-oa/liff-warranty.service';
import {
  CustomerPortalService,
  toCustomerPayoffQuote,
  type CustomerReceiptRow,
  type LiffHistoryResponse,
  type LiffProfileResponse,
} from '../line-oa/services/customer-portal.service';
import { PAYOFF_ELIGIBLE_CONTRACT_STATUSES } from '../paysolutions/payoff-quote-snapshot';
import { ShopAccountSessionService } from './shop-account-session.service';
import {
  ShopAccountSessionGuard,
  principalOf,
  type ShopAccountRequest,
} from './shop-account-session.guard';
import {
  SHOP_ACCOUNT_REVERIFY_MESSAGE,
  clearSessionCookie,
  toSessionView,
  type ShopAccountSessionView,
} from './shop-account-session.util';

/**
 * CRM ก้อน 3 — หน้า "สัญญาของฉัน" ของหน้าร้าน (cookie `__session` จากรหัส SMS) · ShopAccountSessionGuard ระดับ class (ห้ามถอด) ·
 * งานอ่านทั้งหมดผ่านแกน `CustomerPortalService` ตัวเดียวกับ LINE ด้วยรหัสลูกค้าจาก session · ไม่มีตั้งค่าการแจ้งเตือน / ยกเลิกผูก LINE /
 * ความยินยอมแชท / รายชื่อสาขา (สเปกส่วนที่ 3 "ไม่มีในหน้าร้าน")
 */
@Controller('shop/account')
@UseGuards(ShopAccountSessionGuard)
export class ShopAccountController {
  constructor(
    private readonly sessions: ShopAccountSessionService,
    private readonly portal: CustomerPortalService,
    private readonly warranty: LiffWarrantyService,
    private readonly afterSales: LiffAfterSalesService,
    private readonly contractPayment: ContractPaymentService,
  ) {}

  @Get('session')
  getSession(@Req() req: ShopAccountRequest): ShopAccountSessionView {
    return toSessionView(principalOf(req));
  }

  @Post('logout')
  async logout(
    @Req() req: ShopAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true }> {
    await this.sessions.logout(principalOf(req));
    clearSessionCookie(res);
    return { success: true };
  }

  @Post('logout-all')
  async logoutAll(
    @Req() req: ShopAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true; revokedCount: number }> {
    const revokedCount = await this.sessions.logoutAll(principalOf(req));
    clearSessionCookie(res);
    return { success: true, revokedCount };
  }

  @Get('contracts')
  async getContracts(@Req() req: ShopAccountRequest): Promise<LiffContractResponse> {
    const result = await this.portal.getContracts(principalOf(req).customerId);
    // null = ลูกค้าถูกลบระหว่าง guard กับคำค้น — ให้ยืนยันตัวตนใหม่
    if (!result) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    return result;
  }

  @Get('history')
  async getHistory(@Req() req: ShopAccountRequest): Promise<LiffHistoryResponse> {
    const result = await this.portal.getPaymentHistory(principalOf(req).customerId);
    if (!result) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    return result;
  }

  @Get('profile')
  async getProfile(@Req() req: ShopAccountRequest): Promise<LiffProfileResponse> {
    const result = await this.portal.getProfile(principalOf(req).customerId);
    if (!result) throw new UnauthorizedException(SHOP_ACCOUNT_REVERIFY_MESSAGE);
    return result;
  }

  @Get('receipts')
  getReceipts(@Req() req: ShopAccountRequest): Promise<CustomerReceiptRow[]> {
    return this.portal.getReceipts(principalOf(req).customerId);
  }

  @Get('warranties')
  getWarranties(@Req() req: ShopAccountRequest): Promise<LiffWarrantyResponse> {
    const p = principalOf(req);
    return this.warranty.getWarrantiesForCustomer({ id: p.customerId, name: p.customerName });
  }

  @Get('after-sales-cases')
  getAfterSalesCases(@Req() req: ShopAccountRequest): Promise<LiffAfterSalesResponse> {
    return this.afterSales.getCasesForCustomer(principalOf(req).customerId);
  }

  @Get('early-payoff-quote')
  async getEarlyPayoffQuote(
    @Req() req: ShopAccountRequest,
    @Query('contractId') contractId: string | undefined,
  ): Promise<LiffEarlyPayoffQuote> {
    const p = principalOf(req);
    if (typeof contractId !== 'string' || !contractId) {
      throw new BadRequestException('กรุณาระบุ contractId');
    }
    const contract = await this.portal.findContractForCustomer(contractId, p.customerId);
    if (!contract) throw new NotFoundException('ไม่พบสัญญา');
    if (!PAYOFF_ELIGIBLE_CONTRACT_STATUSES.includes(contract.status)) {
      throw new BadRequestException('สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้');
    }
    // #24 — คำขอคืนเงินที่รอผลธนาคาร = ปิดยอดไม่ได้ (ข้อความหน้าร้าน)
    await this.contractPayment.assertNoPendingBankRefundForPayoff(contractId, 'shop-customer');
    const quote = await this.contractPayment.getEarlyPayoffQuote(contractId);
    return toCustomerPayoffQuote(quote, contract.contractNumber, p.customerName);
  }
}
```

`shop-account.module.ts` — แทนทั้งไฟล์ด้วย:

```ts
import { Module, forwardRef } from '@nestjs/common';
import { ChatbotFinanceModule } from '../chatbot-finance/chatbot-finance.module';
import { ContractsModule } from '../contracts/contracts.module';
import { LineOaModule } from '../line-oa/line-oa.module';
import { ShopAccountOtpController } from './shop-account-otp.controller';
import { ShopAccountController } from './shop-account.controller';
import { ShopAccountSessionService } from './shop-account-session.service';
import { ShopAccountSessionGuard } from './shop-account-session.guard';

/**
 * CRM ก้อน 3 — `/api/shop/account/*` (สเปก 2026-11-30 ส่วนที่ 1 + 3) · PrismaModule / AuditModule / ShopBotDefenseModule /
 * StaffNotifyModule เป็น @Global · forwardRef เพราะ LineOaModule ↔ ContractsModule ↔ ChatbotFinanceModule อยู่ในวงจรเดียวกัน
 */
@Module({
  imports: [
    forwardRef(() => ChatbotFinanceModule),
    forwardRef(() => LineOaModule),
    forwardRef(() => ContractsModule),
  ],
  controllers: [ShopAccountOtpController, ShopAccountController],
  providers: [ShopAccountSessionService, ShopAccountSessionGuard],
})
export class ShopAccountModule {}
```

`access-policy.manifest.json` — เพิ่มต่อจากบรรทัด `"ShopAccountController.logoutAll": …`:

```json
  "ShopAccountController.getContracts": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Get('contracts')","surface":"cddcfc4701dc41b18c3e","resolution":"none"},
  "ShopAccountController.getHistory": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Get('history')","surface":"6fd1947c9e884ecc5c65","resolution":"none"},
  "ShopAccountController.getProfile": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Get('profile')","surface":"24c3c366d0899de54060","resolution":"none"},
  "ShopAccountController.getReceipts": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Get('receipts')","surface":"fb7ce440302a51c9ae1e","resolution":"none"},
  "ShopAccountController.getWarranties": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Get('warranties')","surface":"d9224032f0897ab14f8d","resolution":"none"},
  "ShopAccountController.getAfterSalesCases": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Get('after-sales-cases')","surface":"e1837bf7271f85730325","resolution":"none"},
  "ShopAccountController.getEarlyPayoffQuote": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account.controller.ts","transport":"Get('early-payoff-quote')","surface":"7e7d59d5a2e1f46e84b8","resolution":"none"},
```

- [ ] **Step 4: รันเทส**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account src/modules/refunds src/modules/contracts/contract-payment -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account-reads.db.spec.ts --runInBand
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/shop-account src/modules/refunds/pending-bank-refund.ts src/modules/contracts/contract-payment.service.ts
cd ../.. && node .superpowers/sdd/surface-check.mjs ShopAccountOtpController ShopAccountController
```

Expected: PASS ทั้งหมด (`shop-account.guards.spec.ts` ตรวจ 7 เส้นใหม่ว่าเป็น `customer`) · DB spec 3 เทสผ่าน · `tsc` / eslint ไม่มี error · `surface-check` OK ทุกบรรทัด

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 8: ชำระเงิน — `POST pay` · `GET pay/:id/status` (ท่อ PaySolutions เดิม)

**Files:**
- Modify: `apps/api/src/modules/paysolutions/services/paysolutions-intent.service.ts` (`PaymentIntentResult` บรรทัด 78-83 · ข้อความใหม่ · `createPaymentIntent` บรรทัด 116-348)
- Modify: `apps/api/src/modules/paysolutions/payoff-intent-guard.ts` (ข้อความหน้าร้าน)
- Modify: `apps/api/src/modules/paysolutions/payoff-quote-snapshot.ts` (export ข้อความสถานะปิดยอดที่มีอยู่แล้ว — ข้อความเดิมทุกตัวอักษร)
- Modify: `apps/api/src/modules/paysolutions/paysolutions.service.ts:151-167` (facade)
- Create: `apps/api/src/modules/paysolutions/paysolutions.service.spec.ts` (ยังไม่มีไฟล์นี้ — facade ส่ง `shop` ต่อ · review m10)
- Modify: `apps/api/src/modules/shop-account/dto/shop-account.dto.ts` (เพิ่ม `ShopAccountPayDto`)
- Create: `apps/api/src/modules/shop-account/shop-account-payment.service.ts`
- Create: `apps/api/src/modules/shop-account/shop-account-payment.controller.ts`
- Modify: `apps/api/src/modules/shop-account/shop-account.module.ts`
- Modify: `apps/api/src/modules/shop-account/__tests__/shop-account.guards.spec.ts` · `shop-account.di.spec.ts` · `shop-account.http.spec.ts`
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account-pay.db.spec.ts`
- Modify: `apps/api/src/modules/employee-access/access-policy.manifest.json` (2 บรรทัด)

**Interfaces:**
- Consumes: Task 2 `CustomerPortalService.assertPaymentLinkQuota` / `findContractForCustomer` · Task 7 `PendingBankRefundAudience` / `PENDING_BANK_REFUND_SHOP_MESSAGE` · `fifoUnpaidPaymentsArgs(contractId)` (`paysolutions/pay-allocation.ts:14` — เดิม: งวดที่ยังไม่ `PAID` · ไม่ถูกลบ · งวดเก่าก่อน = ตัวเลือกงวดเดียวกับที่ webhook กระจายเงินและหน้า `/pay/:token` แสดง) · `calcOutstanding` (`utils/decimal.util.ts:17` — เดิม) · `PAYOFF_ELIGIBLE_CONTRACT_STATUSES` (`paysolutions/payoff-quote-snapshot.ts:16` — เดิม)
- **ไม่ใช้ `PaymentLinkService.createPaymentLink`** (review M1): เดิมแผนสร้างลิงก์ค่างวดทิ้งเพื่อเลือกงวด ⇒ 2 แถว/ครั้ง (ลิงก์ + แถวติดตาม) · ยอดบนจอเก่า (400) ก็ยังกิน 1 แถว · ลิงก์ที่สร้างค้าง ACTIVE 24 ชม. โดยไม่มีใครใช้ · ตอนนี้เลือกงวดด้วยคิวรีเดิม `fifoUnpaidPaymentsArgs` แล้วเทียบยอดก่อนเขียนแถวใด ⇒ หน้าร้าน 1 แถว/ครั้ง = ชำระได้ 5 ครั้ง/24 ชม. · ยอดเก่า = 0 แถว · LINE ไม่เปลี่ยน (`createPaymentLink` ไม่ถูกแตะ — ตัวเลือกงวดของมันเท่ากับ `fifoUnpaidPaymentsArgs` ยกเว้นไม่กรอง `deletedAt` ซึ่งเป็นของเดิม · แถวงวดที่ถูกลบมีเฉพาะสัญญา `CANCELED` ซึ่งด่านสถานะข้างล่างกันไว้)
- Produces:
  - `PaymentIntentResult` เพิ่ม `trackingId?: string; amount?: number` · `export interface ShopPaymentIntentOptions { customerId: string; returnUrlBase: string }` · `createPaymentIntent(contractId, amount, description?, lineId?, installmentNo?, paymentLinkToken?, shop?: ShopPaymentIntentOptions)` (ทั้ง intent service และ facade `PaySolutionsService`)
  - `export function shopPayoffAmountChangedMessage(totalPayoff: string): string` (intent service) · `export function openPayoffIntentShopMessage(expiresAt: Date): string` (payoff-intent-guard) · `export const PAYOFF_NOT_ELIGIBLE_MESSAGE = 'สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้'` (payoff-quote-snapshot — ข้อความเดิมของ intent บรรทัด 160 ย้ายมาเป็นค่าคงที่)
  - `ShopAccountPayDto { contractId: string; purpose: 'INSTALLMENT' | 'PAYOFF'; expectedAmount: number }`
  - `shop-account-payment.service.ts`: `export interface ShopAccountPayResult { paymentUrl: string; trackingId: string; amount: number }` · `export function shopInstallmentAmountChangedMessage(amount: number): string` · `export const SHOP_CONTRACT_NOT_PAYABLE_MESSAGE = 'สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา'` (**ข้อความใหม่** — review M2) · `export function shopContractReturnBase(): string` · `class ShopAccountPaymentService { createPayment(p: ShopAccountPrincipal, dto: ShopAccountPayDto): Promise<ShopAccountPayResult> · getPaymentStatus(p: ShopAccountPrincipal, trackingId: string): Promise<PaymentStatusResult> }`
  - `ShopAccountPaymentController`: `createPayment` `POST pay` (`429becd2c178dfd89115`) · `getPaymentStatus` `GET pay/:id/status` (`9055839ac565c8a874b4`)

- [ ] **Step 1: เขียน DB spec ที่ล้มก่อน — `__tests__/shop-account-pay.db.spec.ts`**

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-account/__tests__/shop-account-pay.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 — `POST /shop/account/pay` บน Postgres จริง (PaySolutionsIntentService + ContractPaymentService ตัวจริง · gateway จำลอง):
 * ค่างวด = งวดค้างเลขน้อยสุด (fifoUnpaidPaymentsArgs) แล้ว intent ทางเลขงวด · 1 แถวต่อครั้ง ไม่มีลิงก์ทิ้ง (review M1) · return URL หน้าร้าน
 * `/contract?ref=<แถวติดตาม>` · ยอดบนจอไม่ตรง = 400 ไม่เขียนแถว · สัญญาคนอื่น = 404 · สถานะสัญญานอก ACTIVE/OVERDUE/DEFAULT = 400 ทั้งสองแบบ (review M2) ·
 * ปิดยอด = ยอดของ server · #24 = ข้อความหน้าร้าน · QR ปิดยอดใบเดียว · เพดานแถวใช้ร่วมกับ LINE (หน้าร้าน 5 ครั้ง · LINE 3 ครั้งเท่าเดิม) ·
 * สถานะเฉพาะแถวของตัวเอง
 * ฐานสร้างด้วย `prisma migrate deploy` — สเปคสร้างผังบัญชี บริษัท FINANCE และผู้ใช้ระบบเอง (แบบ paysolutions.gateway-payoff.db.spec.ts)
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ContractStatus, Prisma, PrismaClient } from '@prisma/client';
import { randomBytes } from 'crypto';
import { seedFinanceCoa } from '../../../../prisma/seed-coa-finance';
import { bangkokCalendarParts, bangkokMidnight } from '../../../utils/date.util';
import { JournalAutoService } from '../../journal/journal-auto.service';
import { ContractActivation1ATemplate } from '../../journal/cpa-templates/contract-activation-1a.template';
import { EarlyPayoffJP4Template } from '../../journal/cpa-templates/early-payoff-jp4.template';
import { Vat60dayReversalTemplate } from '../../journal/cpa-templates/vat-60day-reversal.template';
import { ShopCollectSettlementTemplate } from '../../journal/cpa-templates/shop-collect-settlement.template';
import { EclStageReverseTemplate } from '../../journal/cpa-templates/ecl-stage-reverse.template';
import { ProductsService } from '../../products/products.service';
import { ReceiptIssuanceService } from '../../receipts/services/receipt-issuance.service';
import { ReceiptNumberService } from '../../receipts/services/receipt-number.service';
import { JourneyEntryWriter } from '../../customer-journey/journey-entry-writer.service';
import { ContractPaymentService } from '../../contracts/contract-payment.service';
import { PaySolutionsIntentService } from '../../paysolutions/services/paysolutions-intent.service';
import { PaySolutionsConfirmationService } from '../../paysolutions/services/paysolutions-confirmation.service';
import { PaymentLinkService } from '../../line-oa/payment-links/payment-link.service';
import {
  CustomerPortalService,
  PAYMENT_LINK_DAILY_LIMIT_MESSAGE,
} from '../../line-oa/services/customer-portal.service';
import { PENDING_BANK_REFUND_SHOP_MESSAGE } from '../../refunds/pending-bank-refund';
import { PAYOFF_NOT_ELIGIBLE_MESSAGE } from '../../paysolutions/payoff-quote-snapshot';
import {
  SHOP_CONTRACT_NOT_PAYABLE_MESSAGE,
  ShopAccountPaymentService,
} from '../shop-account-payment.service';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import type { ShopAccountPrincipal } from '../shop-account-session.util';

const prisma = new PrismaClient();
const stamp = `shpay-${Date.now().toString(36)}`;
let seq = 0;
let branchId = '';
let ownerId = '';
/** intent ตัวจริง + PaymentLinkService ตัวจริง — ใช้จำลองทาง LINE ในเทสเพดาน (ลิงก์ + แถวติดตาม = 2 แถว/ครั้ง) */
let intent: PaySolutionsIntentService;
let paymentLinks: PaymentLinkService;
const linkRows = (contractId: string) => prisma.paymentLink.count({ where: { contractId } });
const createUiPayment = jest.fn(async (_payload: { amount: number; returnUrl: string }) => ({
  gatewayResponse: {},
  paymentUrl: 'https://gw.test/pay',
}));
const gateway = {
  getMerchantId: async () => 'M-TEST',
  getTerminalId: async () => 'T-TEST',
  createUiPayment,
};
let service: ShopAccountPaymentService;
let portal: CustomerPortalService;

const principalOf = (customerId: string): ShopAccountPrincipal => ({
  sessionId: 's',
  customerId,
  customerName: 'ลูกค้า',
  expiresAt: new Date(Date.now() + 3_600_000),
  remember: true,
});

function dueIn(months: number): Date {
  const { year, month, day } = bangkokCalendarParts(new Date());
  return bangkokMidnight(year, month + months, day);
}

/**
 * สัญญา 17,000/12 ยังไม่จ่าย + 1A (ตัวอย่างทองของ accounting.md — ยอดปิด 15,189.98 ที่ส่วนลด 50%) · ลูกค้าไม่ผูก LINE ·
 * `status` = เปลี่ยนสถานะหลัง 1A (เทสด่านสถานะ) · `CANCELED` ลบแถวงวดแบบเดียวกับการยกเลิกสัญญาจริง (accounting.md "ยกเลิกสัญญา")
 */
async function createContract(opts: { status?: ContractStatus } = {}) {
  const label = `${stamp}-${++seq}`;
  const customer = await prisma.customer.create({ data: { name: `ทดสอบระบบ ${label}` } });
  const product = await prisma.product.create({
    data: {
      name: `spec ${label}`,
      brand: 'Apple',
      model: 'iPhone 15',
      category: 'PHONE_NEW',
      costPrice: new Prisma.Decimal('8000.00'),
      branchId,
      imeiSerial: `IMEI-${label}`,
    },
  });
  const contract = await prisma.contract.create({
    data: {
      contractNumber: `CT-${label}`,
      customerId: customer.id,
      productId: product.id,
      branchId,
      salespersonId: ownerId,
      planType: 'STORE_WITH_INTEREST',
      sellingPrice: new Prisma.Decimal('12000.00'),
      downPayment: new Prisma.Decimal('2000.00'),
      financedAmount: new Prisma.Decimal('10000.00'),
      interestRate: new Prisma.Decimal('0.6000'),
      totalMonths: 12,
      interestTotal: new Prisma.Decimal('6000.00'),
      storeCommission: new Prisma.Decimal('1000.00'),
      vatAmount: new Prisma.Decimal('1190.00'),
      vatPct: new Prisma.Decimal('0.0700'),
      monthlyPayment: new Prisma.Decimal('1515.83'),
      status: 'ACTIVE',
    },
  });
  for (let installmentNo = 1; installmentNo <= 12; installmentNo++) {
    const dueDate = dueIn(installmentNo);
    await prisma.installmentSchedule.create({
      data: {
        contractId: contract.id,
        installmentNo,
        dueDate,
        principal: new Prisma.Decimal('833.33'),
        interest: new Prisma.Decimal('500.00'),
        amountDue: new Prisma.Decimal('1515.83'),
      },
    });
    await prisma.payment.create({
      data: {
        contractId: contract.id,
        installmentNo,
        dueDate,
        amountDue: new Prisma.Decimal('1515.83'),
        status: 'PENDING',
      },
    });
  }
  const journal = new JournalAutoService(prisma as never);
  await new ContractActivation1ATemplate(journal, prisma as never).execute(contract.id);
  if (opts.status) {
    await prisma.contract.update({ where: { id: contract.id }, data: { status: opts.status } });
    if (opts.status === 'CANCELED') {
      await prisma.payment.updateMany({
        where: { contractId: contract.id },
        data: { deletedAt: new Date() },
      });
    }
  }
  return { contractId: contract.id, contractNumber: contract.contractNumber, customerId: customer.id };
}

beforeAll(async () => {
  assertTestDatabase();
  process.env.SHOP_BASE_URL = 'https://shop.test';
  await seedFinanceCoa(prisma);
  if (!(await prisma.companyInfo.findFirst({ where: { companyCode: 'FINANCE', deletedAt: null } }))) {
    await prisma.companyInfo.create({
      data: {
        nameTh: 'BESTCHOICE FINANCE',
        taxId: '0000000000002',
        companyCode: 'FINANCE',
        address: '1 Finance Rd.',
        directorName: 'Test Director',
        vatRegistered: true,
        vatRate: new Prisma.Decimal('0.0700'),
      },
    });
  }
  if (!(await prisma.user.findFirst({ where: { email: 'admin@bestchoice.com' } }))) {
    await prisma.user.create({
      data: { email: 'admin@bestchoice.com', password: 'x', name: 'admin', role: 'OWNER' },
    });
  }
  ownerId = (
    await prisma.user.create({
      data: { email: `${stamp}-owner@bestchoice.test`, password: 'x', name: 'owner', role: 'OWNER' },
    })
  ).id;
  branchId = (await prisma.branch.create({ data: { name: `${stamp} สาขา` } })).id;

  const journal = new JournalAutoService(prisma as never);
  const vat60 = new Vat60dayReversalTemplate(journal, prisma as never);
  const contractPayment = new ContractPaymentService(
    prisma as never,
    new ProductsService(prisma as never),
    journal,
    new EarlyPayoffJP4Template(journal, prisma as never, vat60),
    new ShopCollectSettlementTemplate(journal, prisma as never),
    new ReceiptIssuanceService(
      prisma as never,
      undefined,
      new ReceiptNumberService(prisma as never),
    ) as never,
    new EclStageReverseTemplate(journal, prisma as never),
    new JourneyEntryWriter(prisma as never),
  );
  const config = { get: (_k: string, def?: string) => def ?? '' };
  intent = new PaySolutionsIntentService(
    gateway as never,
    prisma as never,
    {} as never,
    config as never,
    contractPayment,
  );
  const confirmation = new PaySolutionsConfirmationService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
  );
  portal = new CustomerPortalService(prisma as never);
  paymentLinks = new PaymentLinkService(
    config as never,
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
  );
  service = new ShopAccountPaymentService(prisma as never, portal, {
    createPaymentIntent: intent.createPaymentIntent.bind(intent),
    getPaymentStatus: confirmation.getPaymentStatus.bind(confirmation),
  } as never);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(() => {
  createUiPayment.mockClear();
});

it('ค่างวด: งวดค้างเลขน้อยสุด · intent ทางเลขงวด · 1 แถวต่อครั้ง (ไม่มีลิงก์ทิ้ง) · กลับหน้าร้าน /contract?ref=<แถวติดตาม>', async () => {
  const f = await createContract();
  const res = await service.createPayment(principalOf(f.customerId), {
    contractId: f.contractId,
    purpose: 'INSTALLMENT',
    expectedAmount: 1515.83,
  });
  expect(createUiPayment).toHaveBeenCalledTimes(1);
  const payload = createUiPayment.mock.calls[0][0];
  expect(payload.amount).toBe(1515.83);
  expect(payload.returnUrl).toBe(`https://shop.test/contract?ref=${res.trackingId}`);
  expect(res).toMatchObject({ paymentUrl: 'https://gw.test/pay', amount: 1515.83 });
  const tracking = await prisma.paymentLink.findUniqueOrThrow({
    where: { id: res.trackingId },
    include: { payment: true },
  });
  expect(tracking.purpose).toBe('INSTALLMENT');
  expect(tracking.payment?.installmentNo).toBe(1);
  // review M1: แถวเดียวของสัญญา = แถวติดตาม (ไม่มีลิงก์ /pay/:token ค้าง ACTIVE)
  expect(await linkRows(f.contractId)).toBe(1);
});

it('ค่างวด: งวด 1 ชำระแล้ว → เลือกงวด 2 (review m2e)', async () => {
  const f = await createContract();
  await prisma.payment.updateMany({
    where: { contractId: f.contractId, installmentNo: 1 },
    data: { status: 'PAID', amountPaid: new Prisma.Decimal('1515.83'), paidDate: new Date() },
  });
  const res = await service.createPayment(principalOf(f.customerId), {
    contractId: f.contractId,
    purpose: 'INSTALLMENT',
    expectedAmount: 1515.83,
  });
  const tracking = await prisma.paymentLink.findUniqueOrThrow({
    where: { id: res.trackingId },
    include: { payment: true },
  });
  expect(tracking.payment?.installmentNo).toBe(2);
});

it('ค่างวด: ยอดบนจอไม่ตรง = 400 ไม่ถึง gateway ไม่เขียนแถวใด · สัญญาคนอื่น = 404', async () => {
  const f = await createContract();
  const g = await createContract();
  await expect(
    service.createPayment(principalOf(f.customerId), {
      contractId: f.contractId,
      purpose: 'INSTALLMENT',
      expectedAmount: 1500,
    }),
  ).rejects.toThrow(/ยอดค่างวดเปลี่ยนแล้ว.*1,515\.83/);
  expect(await linkRows(f.contractId)).toBe(0);
  await expect(
    service.createPayment(principalOf(f.customerId), {
      contractId: g.contractId,
      purpose: 'INSTALLMENT',
      expectedAmount: 1515.83,
    }),
  ).rejects.toBeInstanceOf(NotFoundException);
  expect(await linkRows(g.contractId)).toBe(0);
  expect(createUiPayment).not.toHaveBeenCalled();
});

it('สถานะสัญญานอก ACTIVE/OVERDUE/DEFAULT = 400 ทั้งค่างวดและปิดยอด · ไม่เขียนแถว ไม่ถึง gateway (review M2)', async () => {
  for (const status of ['COMPLETED', 'CANCELED'] as const) {
    const f = await createContract({ status });
    const p = principalOf(f.customerId);
    await expect(
      service.createPayment(p, {
        contractId: f.contractId,
        purpose: 'INSTALLMENT',
        expectedAmount: 1515.83,
      }),
    ).rejects.toThrow(new BadRequestException(SHOP_CONTRACT_NOT_PAYABLE_MESSAGE));
    await expect(
      service.createPayment(p, {
        contractId: f.contractId,
        purpose: 'PAYOFF',
        expectedAmount: 15189.98,
      }),
    ).rejects.toThrow(new BadRequestException(PAYOFF_NOT_ELIGIBLE_MESSAGE));
    expect(await linkRows(f.contractId)).toBe(0);
  }
  expect(createUiPayment).not.toHaveBeenCalled();
});

it('ปิดยอด: ยอดของ server · ยอดบนจอเก่า = 400 ข้อความหน้าร้าน (ไม่อ้างหน้าจอ LINE) · QR ปิดยอดใบเดียว', async () => {
  const f = await createContract();
  const p = principalOf(f.customerId);
  const stale = service.createPayment(p, {
    contractId: f.contractId,
    purpose: 'PAYOFF',
    expectedAmount: 100,
  });
  await expect(stale).rejects.toThrow(/ยอดปิดสัญญาเปลี่ยนแล้ว.*15,189\.98/);
  await expect(
    service.createPayment(p, { contractId: f.contractId, purpose: 'PAYOFF', expectedAmount: 100 }),
  ).rejects.not.toThrow(/กลับไปดูสัญญา/);

  const res = await service.createPayment(p, {
    contractId: f.contractId,
    purpose: 'PAYOFF',
    expectedAmount: 15189.98,
  });
  expect(createUiPayment.mock.calls.at(-1)![0].amount).toBe(15189.98);
  const tracking = await prisma.paymentLink.findUniqueOrThrow({ where: { id: res.trackingId } });
  expect(tracking.purpose).toBe('PAYOFF');
  expect(tracking.payoffQuote).toMatchObject({ totalPayoff: '15189.98' });

  const second = await service
    .createPayment(p, { contractId: f.contractId, purpose: 'PAYOFF', expectedAmount: 15189.98 })
    .catch((e: unknown) => e);
  expect(second).toBeInstanceOf(BadRequestException);
  expect((second as Error).message).toContain('มี QR ปิดยอดของสัญญานี้ที่สร้างไว้แล้ว');
  expect((second as Error).message).not.toContain('กลับไปดูสัญญา');
});

it('ปิดยอด: คำขอคืนเงินรอธนาคาร (#24) = ข้อความหน้าร้าน ไม่ถึง gateway', async () => {
  const f = await createContract();
  const pay = await prisma.payment.findFirstOrThrow({
    where: { contractId: f.contractId, installmentNo: 1 },
  });
  await prisma.refund.create({
    data: {
      contractId: f.contractId,
      paymentId: pay.id,
      amount: new Prisma.Decimal('100.00'),
      reason: `spec ${stamp}`,
      status: 'APPROVED',
      requestedById: ownerId,
      approvedAt: new Date(),
    },
  });
  await expect(
    service.createPayment(principalOf(f.customerId), {
      contractId: f.contractId,
      purpose: 'PAYOFF',
      expectedAmount: 15189.98,
    }),
  ).rejects.toThrow(new BadRequestException(PENDING_BANK_REFUND_SHOP_MESSAGE));
  expect(createUiPayment).not.toHaveBeenCalled();
});

it('เพดานหน้าร้าน: ค่างวด 5 ครั้ง/24 ชม. (1 แถวต่อครั้ง) ครั้งที่ 6 = ข้อความเพดานเดิม · ด่านของ LINE เห็นแถวเดียวกัน', async () => {
  const f = await createContract();
  const p = principalOf(f.customerId);
  const body = { contractId: f.contractId, purpose: 'INSTALLMENT' as const, expectedAmount: 1515.83 };
  for (let i = 0; i < 5; i++) {
    await service.createPayment(p, body);
  }
  expect(await linkRows(f.contractId)).toBe(5);
  await expect(service.createPayment(p, body)).rejects.toThrow(PAYMENT_LINK_DAILY_LIMIT_MESSAGE);
  await expect(portal.assertPaymentLinkQuota(f.contractId)).rejects.toThrow(
    PAYMENT_LINK_DAILY_LIMIT_MESSAGE,
  );
  expect(createUiPayment).toHaveBeenCalledTimes(5);
});

it('เพดานของ LINE ไม่เปลี่ยน: ลิงก์ + แถวติดตาม = 2 แถว/ครั้ง ⇒ 3 ครั้ง/24 ชม.', async () => {
  const f = await createContract();
  const lineUserId = `U${randomBytes(16).toString('hex')}`;
  await prisma.customerLineLink.create({
    data: { customerId: f.customerId, lineUserId, channel: 'FINANCE' },
  });
  // ลำดับเดียวกับ LINE จริง: `liff/create-payment-link` (ตรวจเพดาน → createPaymentLink) แล้วหน้า /pay/:token ส่งเลขงวด + LINE
  for (let i = 0; i < 3; i++) {
    await portal.assertPaymentLinkQuota(f.contractId);
    const link = await paymentLinks.createPaymentLink(f.contractId);
    await intent.createPaymentIntent(f.contractId, link.amount, undefined, lineUserId, 1);
  }
  expect(await linkRows(f.contractId)).toBe(6);
  await expect(portal.assertPaymentLinkQuota(f.contractId)).rejects.toThrow(
    PAYMENT_LINK_DAILY_LIMIT_MESSAGE,
  );
});

it('สถานะ: เฉพาะแถวติดตามของลูกค้าใน session', async () => {
  const f = await createContract();
  const g = await createContract();
  const res = await service.createPayment(principalOf(f.customerId), {
    contractId: f.contractId,
    purpose: 'INSTALLMENT',
    expectedAmount: 1515.83,
  });
  // review m2b — allow-list: คำตอบ POST pay 3 คีย์ · สถานะ = PaymentStatusResult (`paysolutions-confirmation.service.ts:14-21`)
  expect(Object.keys(res).sort()).toEqual(['amount', 'paymentUrl', 'trackingId']);
  const status = await service.getPaymentStatus(principalOf(f.customerId), res.trackingId);
  expect(status).toMatchObject({ status: 'PENDING' });
  const STATUS_KEYS = ['paymentId', 'status', 'gatewayRef', 'gatewayStatus', 'amount', 'paidAt'];
  expect(Object.keys(status).filter((k) => !STATUS_KEYS.includes(k))).toEqual([]);
  await expect(
    service.getPaymentStatus(principalOf(g.customerId), res.trackingId),
  ).rejects.toThrow(new NotFoundException('ไม่พบรายการชำระเงิน'));
});
```

> ถ้ารันแล้ว `ContractPaymentService` constructor ไม่ตรง (มีพารามิเตอร์เพิ่มหลังสเปค Task 41) ให้คัดลอกการสร้างจาก `buildServices()` ใน `apps/api/src/modules/paysolutions/paysolutions.gateway-payoff.db.spec.ts` บรรทัด 113-138 ตรงตัว — ไฟล์นั้นคือแหล่งความจริงของลำดับพารามิเตอร์

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account-pay.db.spec.ts --runInBand
```

Expected: FAIL — `Cannot find module '../shop-account-payment.service'`

- [ ] **Step 3: แก้ intent + facade + ข้อความ**

`payoff-quote-snapshot.ts` — เพิ่มต่อจาก `PAYOFF_ELIGIBLE_CONTRACT_STATUSES` (ข้อความเดิมของ intent บรรทัด 160 ทุกตัวอักษร — หน้าร้านใช้ตัวเดียวกันในด่านสถานะ review M2):

```ts
/** ข้อความลูกค้าเมื่อสัญญาไม่อยู่ในสถานะที่ปิดยอดได้ — LINE (intent) และหน้าร้านใช้ตัวเดียวกัน */
export const PAYOFF_NOT_ELIGIBLE_MESSAGE = 'สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้';
```

`paysolutions-intent.service.ts` — ใน import จาก `'../payoff-quote-snapshot'` (บรรทัด 29-34) เพิ่ม `PAYOFF_NOT_ELIGIBLE_MESSAGE,` ต่อจาก `PAYOFF_ELIGIBLE_CONTRACT_STATUSES,` แล้วแทนบรรทัด 160 `throw new BadRequestException('สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้');` ด้วย `throw new BadRequestException(PAYOFF_NOT_ELIGIBLE_MESSAGE);` (ข้อความ LINE เดิมทุกตัวอักษร)

`payoff-intent-guard.ts` — เพิ่มต่อจากฟังก์ชัน `openPayoffIntentMessage`:

```ts
/** CRM ก้อน 3 — ข้อความเดียวกันสำหรับลูกค้าหน้าร้าน (ไม่อ้างปุ่ม "กลับไปดูสัญญา" ของหน้า LINE) */
export function openPayoffIntentShopMessage(expiresAt: Date): string {
  return `มี QR ปิดยอดของสัญญานี้ที่สร้างไว้แล้ว ใช้ได้ถึง ${formatDateTime(expiresAt)} น. — ถ้าชำระไปแล้ว ดูผลได้ที่ประวัติชำระเงินของสัญญา · ถ้ายังไม่ได้ชำระ กรุณารอให้เลยเวลานั้นแล้วกดชำระใหม่`;
}
```

`paysolutions-intent.service.ts`:
- ใน import จาก `'../payoff-intent-guard'` เพิ่ม `openPayoffIntentShopMessage,`
- ต่อจากฟังก์ชัน `stalePayoffLinkMessage` เพิ่ม:

```ts
/** CRM ก้อน 3 — ยอดปิดที่หน้าร้านส่งมาไม่ตรงยอดปิดของ server (ข้อความไม่อ้างหน้าจอ LINE) */
export function shopPayoffAmountChangedMessage(totalPayoff: string): string {
  const formatted = Number(totalPayoff).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `ยอดปิดสัญญาเปลี่ยนแล้ว — ยอดล่าสุด ${formatted} บาท · กรุณาโหลดยอดปิดใหม่แล้วกดชำระอีกครั้ง`;
}

/**
 * CRM ก้อน 3 — ผู้สร้างคำสั่งชำระจากหน้าร้าน: เจ้าของสัญญา = ลูกค้าที่ยืนยันด้วยรหัส SMS (session) แทน LINE ·
 * returnUrlBase = หน้า `/contract` ของหน้าร้าน (ต่อท้าย `?ref=<id แถวติดตาม>`)
 */
export interface ShopPaymentIntentOptions {
  customerId: string;
  returnUrlBase: string;
}
```

- แทน `export interface PaymentIntentResult { … }` ด้วย:

```ts
export interface PaymentIntentResult {
  paymentId: string;
  paymentUrl: string;
  gatewayRef: string;
  qrCodeUrl?: string;
  /** id ของแถวติดตาม (ref ของ return URL) — createPaymentIntent ตั้งค่าเสมอ · ผู้สร้างอื่นอาจไม่ตั้ง */
  trackingId?: string;
  /** ยอดที่ส่ง gateway จริง (หลังใช้ยอดของ server/ลิงก์) */
  amount?: number;
}
```

- signature ของ `createPaymentIntent`: เพิ่มพารามิเตอร์สุดท้ายต่อจาก `paymentLinkToken?: string,` — `    shop?: ShopPaymentIntentOptions,`
- แทนบล็อกตรวจเจ้าของ (ตั้งแต่คอมเมนต์ `// ตรวจสอบว่า contract เป็นของ customer ที่ผูก LINE …` จนจบ `if ((await findOtpVerifiedCustomerId(…)) !== contract.customerId) { … }`) ด้วย:

```ts
    if (shop) {
      // CRM ก้อน 3 — หน้าร้าน: เจ้าของ = ลูกค้าที่ยืนยันด้วยรหัส SMS (session) · ไม่รับ token ของลิงก์ (หน้าร้านไม่มีหน้า /pay/:token)
      if (contract.customerId !== shop.customerId) {
        throw new BadRequestException('สัญญานี้ไม่ตรงกับบัญชีของคุณ');
      }
      if (paymentLinkToken) throw new BadRequestException('ลิงก์ชำระเงินไม่ถูกต้อง');
    } else {
      // ตรวจสอบว่า contract เป็นของ customer ที่ผูก LINE (บังคับ — ป้องกันสร้าง intent โดยไม่ยืนยันตัวตน)
      // Task 22 I-1 (ก): เจ้าของ = ลูกค้าของแถว OTP ช่อง FINANCE ที่ยังผูกของ LINE นี้ (findOtpVerifiedCustomerId) — ไม่ใช่คอลัมน์
      // `line_id_finance` (แยกจากแถว OTP ได้: ค่าที่พนักงาน/นำเข้าเขียนก่อน Task 22 · กู้ลูกค้าที่ถูกลบ) · ไม่มีแถว = ปฏิเสธ
      if (!lineId) {
        throw new BadRequestException('กรุณาระบุ LINE ID เพื่อยืนยันตัวตน');
      }
      if ((await findOtpVerifiedCustomerId(this.prisma, lineId)) !== contract.customerId) {
        throw new BadRequestException('สัญญานี้ไม่ตรงกับบัญชี LINE ของคุณ');
      }
    }
```

- ในบล็อก `if (isPayoff) { … }`:
  - `await assertNoPendingBankRefund(this.prisma, contractId, 'EARLY_PAYOFF', 'customer');` → `await assertNoPendingBankRefund(this.prisma, contractId, 'EARLY_PAYOFF', shop ? 'shop-customer' : 'customer');`
  - `throw new BadRequestException(openPayoffIntentMessage(openPayoff.expiresAt));` → `throw new BadRequestException(shop ? openPayoffIntentShopMessage(openPayoff.expiresAt) : openPayoffIntentMessage(openPayoff.expiresAt));`
  - `throw new BadRequestException(payoffAmountChangedMessage(payoffQuote.totalPayoff));` → `throw new BadRequestException(shop ? shopPayoffAmountChangedMessage(payoffQuote.totalPayoff) : payoffAmountChangedMessage(payoffQuote.totalPayoff));`
- ในธุรกรรมสร้างแถวติดตาม: `throw new BadRequestException(openPayoffIntentMessage(raced.expiresAt));` → `throw new BadRequestException(shop ? openPayoffIntentShopMessage(raced.expiresAt) : openPayoffIntentMessage(raced.expiresAt));`
- แทนบรรทัด `const returnUrlWithRef = \`${this.returnUrl || …}/liff/contract\`}?ref=${trackingId}\`;` ด้วย:

```ts
    const returnBase = shop
      ? shop.returnUrlBase
      : this.returnUrl ||
        `${this.config.get('FRONTEND_URL', 'http://localhost:5173')}/liff/contract`;
    const returnUrlWithRef = `${returnBase}?ref=${trackingId}`;
```

- แทน `return { … paymentId: paymentRecord?.id || tracking?.id || orderRef, paymentUrl, gatewayRef, };` ท้ายเมธอดด้วย:

```ts
    return {
      // ไม่มีงวด (ลิงก์ PAYOFF / AMOUNT · LiffEarlyPayoff) → id ของแถวติดตาม (UUID) ให้หน้าเว็บ poll `GET /paysolutions/status/:id` ได้
      // (เดิมคืนเลขอ้างอิง 12 หลัก ซึ่ง endpoint สถานะ (ParseUUIDPipe) ตอบ 400 — Task 39)
      paymentId: paymentRecord?.id || tracking?.id || orderRef,
      paymentUrl,
      gatewayRef,
      trackingId,
      amount,
    };
```

`paysolutions.service.ts` — แทน facade `createPaymentIntent` ด้วย (และเพิ่ม `ShopPaymentIntentOptions` ใน import จาก `'./services/paysolutions-intent.service'` บรรทัดที่ import `PaymentIntentResult`):

```ts
  createPaymentIntent(
    contractId: string,
    amount: number,
    description?: string,
    lineId?: string,
    installmentNo?: number,
    paymentLinkToken?: string,
    shop?: ShopPaymentIntentOptions,
  ): Promise<PaymentIntentResult> {
    return this.services().intent.createPaymentIntent(
      contractId,
      amount,
      description,
      lineId,
      installmentNo,
      paymentLinkToken,
      shop,
    );
  }
```

`paysolutions.service.spec.ts` (ใหม่ — review m10: DB spec ของ Task นี้ผูก intent ตรง จึงไม่เห็นถ้า facade ทิ้ง `shop` · ทิ้งแล้วจะได้ 400 "กรุณาระบุ LINE ID" แบบปิดไว้ก่อน แต่หน้าร้านชำระไม่ได้เลย):

```ts
import { PaySolutionsService } from './paysolutions.service';
import { PaySolutionsIntentService } from './services/paysolutions-intent.service';

describe('PaySolutionsService facade — createPaymentIntent', () => {
  afterEach(() => jest.restoreAllMocks());

  it('ส่ง shop (CRM ก้อน 3) ต่อให้ intent ครบทุกพารามิเตอร์ตามลำดับ', async () => {
    const spy = jest
      .spyOn(PaySolutionsIntentService.prototype, 'createPaymentIntent')
      .mockResolvedValue({ paymentId: 'p', paymentUrl: 'u', gatewayRef: 'g' });
    const config = { get: (_k: string, def?: string) => def ?? '' };
    const facade = new PaySolutionsService(
      {} as never,
      config as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const shop = { customerId: 'c1', returnUrlBase: 'https://shop.test/contract' };
    await facade.createPaymentIntent('con1', 100, 'd', undefined, 3, undefined, shop);
    expect(spy).toHaveBeenCalledWith('con1', 100, 'd', undefined, 3, undefined, shop);
  });
});
```

> facade สร้าง sub-service ทั้งสี่ตอนเรียกครั้งแรก (`services()` บรรทัด 102-147) — ถ้า constructor ของ sub-service ตัวใดอ่านค่าจาก dependency ตอนสร้างจนล้มด้วย `{}` ให้เติมเฉพาะช่องที่ถูกอ่านใน stub (ห้ามแก้ facade เพื่อให้เทสผ่าน)

- [ ] **Step 4: service + controller + DTO + module + manifest**

`dto/shop-account.dto.ts` — import บรรทัดบนเปลี่ยนเป็น `import { IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';` และเพิ่มท้ายไฟล์:

```ts
export class ShopAccountPayDto {
  @IsUUID('all', { message: 'รหัสสัญญาไม่ถูกต้อง' })
  contractId!: string;

  /** ไม่รับเลขงวดจากลูกค้า — ค่างวด = งวดค้างเลขน้อยสุด (server เลือก) · ปิดยอด = ยอดของ server */
  @IsIn(['INSTALLMENT', 'PAYOFF'], { message: 'ประเภทการชำระไม่ถูกต้อง' })
  purpose!: 'INSTALLMENT' | 'PAYOFF';

  /** ยอดที่ลูกค้าเห็นบนจอ — ใช้เทียบเท่านั้น (ต่างเกิน 0.01 = 400 ให้โหลดยอดใหม่) */
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'ยอดชำระไม่ถูกต้อง' })
  @Min(0.01, { message: 'ยอดชำระไม่ถูกต้อง' })
  expectedAmount!: number;
}
```

`shop-account-payment.service.ts`:

```ts
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { calcOutstanding, dClose } from '../../utils/decimal.util';
import { shopBaseUrl } from '../../utils/shop-base-url.util';
import { CustomerPortalService } from '../line-oa/services/customer-portal.service';
import { fifoUnpaidPaymentsArgs } from '../paysolutions/pay-allocation';
import {
  PAYOFF_ELIGIBLE_CONTRACT_STATUSES,
  PAYOFF_NOT_ELIGIBLE_MESSAGE,
} from '../paysolutions/payoff-quote-snapshot';
import { PaySolutionsService } from '../paysolutions/paysolutions.service';
import type { PaymentStatusResult } from '../paysolutions/services/paysolutions-confirmation.service';
import type { PaymentIntentResult } from '../paysolutions/services/paysolutions-intent.service';
import type { ShopAccountPayDto } from './dto/shop-account.dto';
import type { ShopAccountPrincipal } from './shop-account-session.util';

export interface ShopAccountPayResult {
  paymentUrl: string;
  trackingId: string;
  amount: number;
}

export function shopInstallmentAmountChangedMessage(amount: number): string {
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `ยอดค่างวดเปลี่ยนแล้ว — ยอดล่าสุด ${formatted} บาท · กรุณาโหลดหน้าสัญญาใหม่แล้วกดชำระอีกครั้ง`;
}

/**
 * สัญญาที่ไม่อยู่ในสถานะ ACTIVE / OVERDUE / DEFAULT ชำระค่างวดจากหน้าร้านไม่ได้ (review M2 — ปิด ยกเลิก ยึด เปลี่ยนเครื่อง ตัดหนี้สูญ) ·
 * ปิดยอดใช้ข้อความเดิมของทาง LINE (`PAYOFF_NOT_ELIGIBLE_MESSAGE`) · ข้อความใหม่ — เจ้าของผ่านแล้ว 30 พ.ย. 2026
 */
export const SHOP_CONTRACT_NOT_PAYABLE_MESSAGE = 'สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา';

/** หน้า `/contract` ของหน้าร้าน (SHOP_BASE_URL — ตัวเดียวกับ return URL ของออเดอร์หน้าร้าน) · dev = localhost:5174 */
export function shopContractReturnBase(): string {
  return `${shopBaseUrl() ?? 'http://localhost:5174'}/contract`;
}

/**
 * CRM ก้อน 3 — ชำระจากหน้าร้านด้วยท่อ PaySolutions เดิม (สเปกส่วนที่ 3 "ชำระเงิน"):
 * - ทั้งสองแบบ ตามลำดับ (ไม่มีแถวใดถูกเขียนก่อนผ่านครบ): สัญญาต้องเป็นของลูกค้าใน session (404) → สถานะ ACTIVE / OVERDUE / DEFAULT (400 —
 *   review M2 · ชุดเดียวกับการปิดยอดและคิวรับชำระของพนักงาน) → เพดาน 5 แถว `payment_links`/สัญญา/24 ชม. (แกนเดียวกับ LINE)
 * - `INSTALLMENT`: เลือกงวดด้วย `fifoUnpaidPaymentsArgs` (งวดที่ยังไม่ `PAID` · ไม่ถูกลบ · เลขน้อยสุด — ตัวเดียวกับที่ webhook กระจายเงิน) →
 *   ยอดค้าง `calcOutstanding` (สูตรเดียวกับที่ intent ตรวจงวด) → ยอดบนจอไม่ตรง = 400 **ก่อนเขียนแถวใด** → คำสั่งชำระ**ทางเลขงวด**
 *   (ทางเดียวกับที่หน้า `/pay/:token` ทำกับลิงก์ INSTALLMENT — ทาง token รับแค่ PAYOFF/AMOUNT) ⇒ 1 แถว (แถวติดตาม) ต่อครั้ง · ไม่สร้างลิงก์ทิ้ง (review M1)
 * - `PAYOFF`: ทางเดียวกับ `LiffEarlyPayoff` (ไม่มีเลขงวดและ token) — ยอดปิดของ server · #24 · QR ปิดยอดใบเดียว
 * ไม่แตะ webhook การลงบัญชี ใบเสร็จ และข้อความ LINE แจ้งชำระสำเร็จ
 */
@Injectable()
export class ShopAccountPaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly portal: CustomerPortalService,
    private readonly paySolutions: PaySolutionsService,
  ) {}

  async createPayment(
    principal: ShopAccountPrincipal,
    dto: ShopAccountPayDto,
  ): Promise<ShopAccountPayResult> {
    const contract = await this.portal.findContractForCustomer(dto.contractId, principal.customerId);
    if (!contract) throw new NotFoundException('ไม่พบสัญญา');
    if (!PAYOFF_ELIGIBLE_CONTRACT_STATUSES.includes(contract.status)) {
      throw new BadRequestException(
        dto.purpose === 'PAYOFF' ? PAYOFF_NOT_ELIGIBLE_MESSAGE : SHOP_CONTRACT_NOT_PAYABLE_MESSAGE,
      );
    }
    await this.portal.assertPaymentLinkQuota(contract.id);
    const shop = { customerId: principal.customerId, returnUrlBase: shopContractReturnBase() };

    if (dto.purpose === 'PAYOFF') {
      const result = await this.paySolutions.createPaymentIntent(
        contract.id,
        dto.expectedAmount,
        `ปิดยอดก่อนกำหนด สัญญา ${contract.contractNumber}`,
        undefined,
        undefined,
        undefined,
        shop,
      );
      return this.toResult(result);
    }

    const next = await this.prisma.payment.findFirst({
      ...fifoUnpaidPaymentsArgs(contract.id),
      select: { installmentNo: true, amountDue: true, lateFee: true, amountPaid: true },
    });
    if (!next) throw new NotFoundException('ไม่พบงวดค้างชำระ');
    const amount = calcOutstanding(next);
    if (!dClose(dto.expectedAmount, amount)) {
      throw new BadRequestException(shopInstallmentAmountChangedMessage(amount));
    }
    const result = await this.paySolutions.createPaymentIntent(
      contract.id,
      amount,
      `ชำระค่างวด สัญญา ${contract.contractNumber}`,
      undefined,
      next.installmentNo,
      undefined,
      shop,
    );
    return this.toResult(result);
  }

  /** สถานะเฉพาะแถว `payment_links` ของสัญญาของลูกค้าใน session · ของคนอื่น = 404 แบบเดียวกับไม่มีแถว */
  async getPaymentStatus(
    principal: ShopAccountPrincipal,
    trackingId: string,
  ): Promise<PaymentStatusResult> {
    const link = await this.prisma.paymentLink.findFirst({
      where: { id: trackingId, deletedAt: null, contract: { customerId: principal.customerId } },
      select: { id: true },
    });
    if (!link) throw new NotFoundException('ไม่พบรายการชำระเงิน');
    return this.paySolutions.getPaymentStatus(link.id);
  }

  private toResult(result: PaymentIntentResult): ShopAccountPayResult {
    if (!result.trackingId || result.amount === undefined) {
      throw new InternalServerErrorException('ระบบชำระเงินไม่พร้อม กรุณาลองใหม่อีกครั้ง');
    }
    return { paymentUrl: result.paymentUrl, trackingId: result.trackingId, amount: result.amount };
  }
}
```

`shop-account-payment.controller.ts`:

```ts
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { PaymentStatusResult } from '../paysolutions/services/paysolutions-confirmation.service';
import { ShopAccountPayDto } from './dto/shop-account.dto';
import { ShopAccountPaymentService, type ShopAccountPayResult } from './shop-account-payment.service';
import {
  ShopAccountSessionGuard,
  principalOf,
  type ShopAccountRequest,
} from './shop-account-session.guard';

/** CRM ก้อน 3 — ชำระค่างวด/ปิดยอดจากหน้าร้าน · ShopAccountSessionGuard ระดับ class (ห้ามถอด) · POST ผ่าน CsrfGuard กลาง */
@Controller('shop/account')
@UseGuards(ShopAccountSessionGuard)
export class ShopAccountPaymentController {
  constructor(private readonly payments: ShopAccountPaymentService) {}

  @Post('pay')
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  createPayment(
    @Req() req: ShopAccountRequest,
    @Body() dto: ShopAccountPayDto,
  ): Promise<ShopAccountPayResult> {
    return this.payments.createPayment(principalOf(req), dto);
  }

  @Get('pay/:id/status')
  getPaymentStatus(
    @Req() req: ShopAccountRequest,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 400 })) id: string,
  ): Promise<PaymentStatusResult> {
    return this.payments.getPaymentStatus(principalOf(req), id);
  }
}
```

`shop-account.module.ts` — แทนทั้งไฟล์ด้วย:

```ts
import { Module, forwardRef } from '@nestjs/common';
import { ChatbotFinanceModule } from '../chatbot-finance/chatbot-finance.module';
import { ContractsModule } from '../contracts/contracts.module';
import { LineOaModule } from '../line-oa/line-oa.module';
import { PaySolutionsModule } from '../paysolutions/paysolutions.module';
import { ShopAccountOtpController } from './shop-account-otp.controller';
import { ShopAccountController } from './shop-account.controller';
import { ShopAccountPaymentController } from './shop-account-payment.controller';
import { ShopAccountPaymentService } from './shop-account-payment.service';
import { ShopAccountSessionService } from './shop-account-session.service';
import { ShopAccountSessionGuard } from './shop-account-session.guard';

/**
 * CRM ก้อน 3 — `/api/shop/account/*` (สเปก 2026-11-30 ส่วนที่ 1 + 3) · PrismaModule / AuditModule / ShopBotDefenseModule /
 * StaffNotifyModule เป็น @Global · forwardRef เพราะ LineOaModule ↔ ContractsModule ↔ ChatbotFinanceModule ↔ PaySolutionsModule วนกัน
 */
@Module({
  imports: [
    forwardRef(() => ChatbotFinanceModule),
    forwardRef(() => LineOaModule),
    forwardRef(() => ContractsModule),
    forwardRef(() => PaySolutionsModule),
  ],
  controllers: [ShopAccountOtpController, ShopAccountController, ShopAccountPaymentController],
  providers: [ShopAccountSessionService, ShopAccountSessionGuard, ShopAccountPaymentService],
})
export class ShopAccountModule {}
```

`access-policy.manifest.json` — เพิ่มต่อจากบรรทัด `"ShopAccountController.getEarlyPayoffQuote": …`:

```json
  "ShopAccountPaymentController.createPayment": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account-payment.controller.ts","transport":"Post('pay')","surface":"429becd2c178dfd89115","resolution":"none"},
  "ShopAccountPaymentController.getPaymentStatus": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account-payment.controller.ts","transport":"Get('pay/:id/status')","surface":"9055839ac565c8a874b4","resolution":"none"},
```

เทส:
- `shop-account.guards.spec.ts` — เพิ่ม `import { ShopAccountPaymentController } from '../shop-account-payment.controller';` และใน `KNOWN` เพิ่ม:

```ts
  ShopAccountPaymentController: {
    cls: ShopAccountPaymentController,
    guard: ShopAccountSessionGuard,
    classification: 'customer',
  },
```

- `shop-account.di.spec.ts` — เพิ่ม import, เพิ่มแถวใน `SHOP_ACCOUNT_CONTROLLERS` (เทสเส้นทางจาก metadata — review m6) และ assertion ในเทส "สร้าง controller ของหน้าร้านได้":

```ts
import { ShopAccountPaymentController } from '../shop-account-payment.controller';
```

```ts
  [ShopAccountPaymentController, ShopAccountSessionGuard],
```

```ts
    expect(moduleRef.get(ShopAccountPaymentController, { strict: false })).toBeInstanceOf(
      ShopAccountPaymentController,
    );
```

- `shop-account.http.spec.ts` — เพิ่ม import `import { ShopAccountPaymentController } from '../shop-account-payment.controller';` และ `import { ShopAccountPaymentService } from '../shop-account-payment.service';` · เพิ่ม `ShopAccountPaymentController` ใน `controllers` · เพิ่มตัวแปร `const payments = { createPayment: jest.fn(), getPaymentStatus: jest.fn() };` และ provider `{ provide: ShopAccountPaymentService, useValue: payments },` · เพิ่มเทส:

```ts
  it('POST pay: ต้องมี X-Requested-With · DTO ไม่รับประเภทอื่น/ยอดผิดรูป · ส่ง principal + dto ให้ service', async () => {
    payments.createPayment.mockResolvedValue({
      paymentUrl: 'https://gw.test/pay',
      trackingId: '11111111-1111-4111-8111-111111111111',
      amount: 1515.83,
    });
    const body = {
      contractId: '22222222-2222-4222-8222-222222222222',
      purpose: 'INSTALLMENT',
      expectedAmount: 1515.83,
    };
    const send = (b: Record<string, unknown>, withXhr = true) => {
      const r = request(app.getHttpServer())
        .post('/api/shop/account/pay')
        .set('Cookie', '__session=active-token');
      return (withXhr ? r.set(xhr) : r).send(b);
    };
    await send(body, false).expect(403);
    await send({ ...body, purpose: 'AMOUNT' }).expect(400);
    await send({ ...body, expectedAmount: 1.234 }).expect(400);
    await send({ ...body, contractId: 'not-a-uuid' }).expect(400);
    const ok = await send(body).expect(201);
    expect(ok.body.data.trackingId).toBe('11111111-1111-4111-8111-111111111111');
    expect(payments.createPayment).toHaveBeenCalledWith(PRINCIPAL, body);

    await request(app.getHttpServer())
      .get('/api/shop/account/pay/not-a-uuid/status')
      .set('Cookie', '__session=active-token')
      .expect(400);
  });
```

- [ ] **Step 5: รันเทส**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account src/modules/paysolutions src/modules/line-oa/liff-api.controller.spec.ts -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account-pay.db.spec.ts src/modules/paysolutions/paysolutions.gateway-payoff.db.spec.ts src/modules/notifications/dunning-event-amount.db.spec.ts --runInBand
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/shop-account src/modules/paysolutions/services/paysolutions-intent.service.ts src/modules/paysolutions/payoff-intent-guard.ts src/modules/paysolutions/paysolutions.service.ts
cd ../.. && node .superpowers/sdd/surface-check.mjs ShopAccountPaymentController PaySolutionsController
```

Expected: unit PASS (สเปค intent/LIFF เดิมผ่านโดยไม่แก้ — ทาง LINE ไม่ส่ง `shop` · `paysolutions.service.spec.ts` ใหม่ผ่าน) · DB spec ใหม่ 9 เทสผ่าน + `paysolutions.gateway-payoff.db.spec.ts` / `dunning-event-amount.db.spec.ts` เดิมผ่าน (หลักฐานว่า LINE ไม่เปลี่ยน — ข้อความ "กลับไปดูสัญญา" และ "สัญญานี้ไม่สามารถปิดยอดก่อนกำหนดได้" ยังอยู่) · `tsc` / eslint ไม่มี error · `surface-check` OK

- [ ] **Step 6: หยุด — ไม่ commit**

---

### Task 9: ดาวน์โหลดเอกสารด้วย cookie — สัญญา PDF · ใบเสร็จค่างวด · ใบเสร็จขายสด

**Files:**
- Modify: `apps/api/src/modules/shop-account/shop-account-payment.controller.ts` (แทนทั้งไฟล์)
- Modify: `apps/api/src/modules/shop-account/shop-account.module.ts` (import `SalesModule`)
- Modify: `apps/api/src/modules/sales/sales.module.ts:22` (export `SaleReceiptPdfService`)
- Modify: `apps/api/src/modules/shop-account/__tests__/shop-account.http.spec.ts` (providers + เทสดาวน์โหลด)
- Modify: `apps/api/src/modules/employee-access/access-policy.manifest.json` (3 บรรทัด)

**Interfaces:**
- Consumes: Task 1 `CustomerPortalService.resolveDownloadDocumentId(customerId, kind, id)` / `assertOwnSaleReceipt(customerId, saleId)` · `DocumentsService.getDocumentStream(documentId): Promise<{ stream; filename; contentType }>` (เดิม) · `SaleReceiptPdfService.generate(saleId, null): Promise<{ pdf: Buffer; saleNumber: string }>` (เดิม)
- Produces: `ShopAccountPaymentController` constructor `(payments: ShopAccountPaymentService, portal: CustomerPortalService, documents: DocumentsService, saleReceipts: SaleReceiptPdfService)` · routes `getContractDocument` `GET contracts/:id/document` (`d3e6c8502526e675f3cc`) · `downloadReceipt` `GET receipts/:id/download` (`3b4018c512c50c5139a8`) · `downloadSaleReceipt` `GET sales/:id/receipt` (`01a58357550e9c140c2c`)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน — เพิ่มใน `shop-account.http.spec.ts`**

import เพิ่ม:

```ts
import { NotFoundException } from '@nestjs/common';
import { Readable } from 'stream';
import { DocumentsService } from '../../contracts/documents.service';
import { SaleReceiptPdfService } from '../../sales/services/sale-receipt-pdf.service';
```

(รวม `NotFoundException` เข้ากับบรรทัด `import { INestApplication } from '@nestjs/common';` เดิมเป็น `import { INestApplication, NotFoundException } from '@nestjs/common';`)

ใน `portal` เพิ่ม `resolveDownloadDocumentId: jest.fn(),` · `assertOwnSaleReceipt: jest.fn(),` · เพิ่มตัวแปร:

```ts
  const documents = { getDocumentStream: jest.fn() };
  const saleReceipts = { generate: jest.fn() };
```

provider เพิ่ม `{ provide: DocumentsService, useValue: documents },` · `{ provide: SaleReceiptPdfService, useValue: saleReceipts },` · เทสท้าย describe:

```ts
  it('ดาวน์โหลดด้วย cookie: ตรวจเจ้าของด้วยรหัสลูกค้าใน session · ไม่ใช่เจ้าของ = 404 · ไม่มี session = 401 · no-store', async () => {
    portal.resolveDownloadDocumentId.mockImplementation(
      async (customerId: string, _kind: string, id: string) => {
        if (id === 'other') throw new NotFoundException('ไม่พบสัญญา');
        return `doc-${customerId}`;
      },
    );
    documents.getDocumentStream.mockImplementation(async () => ({
      stream: Readable.from([Buffer.from('%PDF-1.4 test')]),
      filename: 'สัญญา.pdf',
      contentType: 'application/pdf',
    }));
    portal.assertOwnSaleReceipt.mockResolvedValue(undefined);
    saleReceipts.generate.mockResolvedValue({ pdf: Buffer.from('%PDF-sale'), saleNumber: 'S-1' });
    const get = (path: string, cookie = true) => {
      const r = request(app.getHttpServer()).get(`/api/shop/account/${path}`);
      return cookie ? r.set('Cookie', '__session=active-token') : r;
    };

    await get('contracts/con-1/document', false).expect(401);
    const doc = await get('contracts/con-1/document').expect(200);
    expect(doc.headers['content-type']).toContain('application/pdf');
    expect(doc.headers['cache-control']).toContain('no-store');
    expect(portal.resolveDownloadDocumentId).toHaveBeenCalledWith('c-1', 'contract-document', 'con-1');
    expect(documents.getDocumentStream).toHaveBeenCalledWith('doc-c-1');
    await get('contracts/other/document').expect(404);

    await get('receipts/r-1/download').expect(200);
    expect(portal.resolveDownloadDocumentId).toHaveBeenCalledWith('c-1', 'receipt', 'r-1');

    const sale = await get('sales/s-1/receipt').expect(200);
    expect(sale.headers['cache-control']).toContain('no-store');
    expect(portal.assertOwnSaleReceipt).toHaveBeenCalledWith('c-1', 's-1');
    expect(saleReceipts.generate).toHaveBeenCalledWith('s-1', null);
    await get('sales/s-1/receipt', false).expect(401);
  });
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account.http.spec.ts -w 2
```

Expected: FAIL — `GET …/contracts/con-1/document` ได้ 404 (ยังไม่มี route)

- [ ] **Step 3: เขียนโค้ด**

`sales/sales.module.ts:22` — `exports: [SalesService, SaleVoidService],` → `exports: [SalesService, SaleVoidService, SaleReceiptPdfService],`

`shop-account-payment.controller.ts` — แทนทั้งไฟล์ด้วย:

```ts
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DocumentsService } from '../contracts/documents.service';
import { CustomerPortalService } from '../line-oa/services/customer-portal.service';
import type { PaymentStatusResult } from '../paysolutions/services/paysolutions-confirmation.service';
import { SaleReceiptPdfService } from '../sales/services/sale-receipt-pdf.service';
import { ShopAccountPayDto } from './dto/shop-account.dto';
import { ShopAccountPaymentService, type ShopAccountPayResult } from './shop-account-payment.service';
import {
  ShopAccountSessionGuard,
  principalOf,
  type ShopAccountRequest,
} from './shop-account-session.guard';

/**
 * CRM ก้อน 3 — ชำระค่างวด/ปิดยอด และดาวน์โหลดเอกสารของหน้าร้าน · ShopAccountSessionGuard ระดับ class (ห้ามถอด) · POST ผ่าน CsrfGuard กลาง ·
 * ดาวน์โหลดใช้ cookie ไม่ใช้ตั๋ว: แท็บใหม่ใน host เดียวกันส่ง `__session` (SameSite=Strict) เอง · เว็บอื่นทำให้เบราว์เซอร์แนบ cookie ไม่ได้ ·
 * ตรวจเจ้าของทุกครั้งที่เปิด (ไม่ใช่เจ้าของ = 404) · ไม่มีการเผาตั๋ว จึงไม่ต้องกัน HEAD แบบหน้า LINE
 */
@Controller('shop/account')
@UseGuards(ShopAccountSessionGuard)
export class ShopAccountPaymentController {
  constructor(
    private readonly payments: ShopAccountPaymentService,
    private readonly portal: CustomerPortalService,
    private readonly documents: DocumentsService,
    private readonly saleReceipts: SaleReceiptPdfService,
  ) {}

  @Post('pay')
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  createPayment(
    @Req() req: ShopAccountRequest,
    @Body() dto: ShopAccountPayDto,
  ): Promise<ShopAccountPayResult> {
    return this.payments.createPayment(principalOf(req), dto);
  }

  @Get('pay/:id/status')
  getPaymentStatus(
    @Req() req: ShopAccountRequest,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 400 })) id: string,
  ): Promise<PaymentStatusResult> {
    return this.payments.getPaymentStatus(principalOf(req), id);
  }

  @Get('contracts/:id/document')
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  async getContractDocument(
    @Req() req: ShopAccountRequest,
    @Res() res: Response,
    @Param('id') id: string,
  ): Promise<void> {
    const documentId = await this.portal.resolveDownloadDocumentId(
      principalOf(req).customerId,
      'contract-document',
      id,
    );
    await this.streamDocument(res, documentId);
  }

  @Get('receipts/:id/download')
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  async downloadReceipt(
    @Req() req: ShopAccountRequest,
    @Res() res: Response,
    @Param('id') id: string,
  ): Promise<void> {
    const documentId = await this.portal.resolveDownloadDocumentId(
      principalOf(req).customerId,
      'receipt',
      id,
    );
    await this.streamDocument(res, documentId);
  }

  /** ใบเสร็จขายสด/ไฟแนนซ์นอก (CRM ก้อน 2) ของลูกค้าคนนี้ — ไม่ใช่ใบของเขา/ใบยกเลิก/ใบของสัญญาผ่อน = 404 */
  @Get('sales/:id/receipt')
  @Throttle({ short: { ttl: 60_000, limit: 30 } })
  async downloadSaleReceipt(
    @Req() req: ShopAccountRequest,
    @Res() res: Response,
    @Param('id') id: string,
  ): Promise<void> {
    await this.portal.assertOwnSaleReceipt(principalOf(req).customerId, id);
    const { pdf, saleNumber } = await this.saleReceipts.generate(id, null);
    // Cache-Control: ไม่ตั้งที่นี่ — middleware กลางตั้ง `no-store, no-cache, must-revalidate, private` และ guard เติม `no-store`
    // เมื่อไม่มี (setNoStore) · ตั้งซ้ำตรงนี้จะทับค่าที่แรงกว่า (review m10)
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${encodeURIComponent(`ใบเสร็จ-${saleNumber}`)}.pdf"`,
      'Content-Length': pdf.length.toString(),
    });
    res.send(pdf);
  }

  private async streamDocument(res: Response, documentId: string): Promise<void> {
    const { stream, filename, contentType } = await this.documents.getDocumentStream(documentId);
    res.set({
      'Content-Type': contentType,
      'Content-Disposition': `inline; filename="${encodeURIComponent(filename)}"`,
    });
    stream.pipe(res);
  }
}
```

`shop-account.module.ts` — เพิ่ม `import { SalesModule } from '../sales/sales.module';` และใน `imports` เพิ่ม `    forwardRef(() => SalesModule),` ต่อจาก `forwardRef(() => PaySolutionsModule),` · คอมเมนต์บนโมดูลเพิ่มคำ "↔ SalesModule"

`access-policy.manifest.json` — เพิ่มต่อจากบรรทัด `"ShopAccountPaymentController.getPaymentStatus": …`:

```json
  "ShopAccountPaymentController.getContractDocument": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account-payment.controller.ts","transport":"Get('contracts/:id/document')","surface":"d3e6c8502526e675f3cc","resolution":"none"},
  "ShopAccountPaymentController.downloadReceipt": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account-payment.controller.ts","transport":"Get('receipts/:id/download')","surface":"3b4018c512c50c5139a8","resolution":"none"},
  "ShopAccountPaymentController.downloadSaleReceipt": {"classification":"customer","permission":null,"resource":"none","company":"not-applicable","file":"apps/api/src/modules/shop-account/shop-account-payment.controller.ts","transport":"Get('sales/:id/receipt')","surface":"01a58357550e9c140c2c","resolution":"none"},
```

- [ ] **Step 4: รันเทส**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account src/modules/sales src/modules/line-oa/liff-download.controller.spec.ts -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/shop-account src/modules/sales/sales.module.ts
cd ../.. && node .superpowers/sdd/surface-check.mjs ShopAccountPaymentController LiffDownloadController
```

Expected: PASS ทั้งหมด (DI boot ยังผ่านเมื่อ import `SalesModule`) · `tsc` / eslint ไม่มี error · `surface-check` OK (ของ LINE ไม่เปลี่ยน)

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 10: ฝั่งพนักงาน — สถานะ "เข้าระบบหน้าร้าน" ใน `GET /customers/:id` + ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง (OWNER / BRANCH_MANAGER) + ลบลูกค้า = ยกเลิก session

> **Revision 2 (review M3 — ผู้คุมงานตัดสิน):** ข้อมูลแสดงในฟอร์ม (`shopAccount { activeSessions, lastSeenAt }`) ย้ายจาก PR ข-2 เข้างานนี้ ·
> "ใช้อยู่" = ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ · ยังไม่หมดอายุ · `phoneHash` = hash ของเบอร์ปัจจุบัน (นิยามเดียวกับ guard — session ของเบอร์เก่าที่ guard
> ยังไม่ได้ยกเลิกเพราะยังไม่มีคำขอ ไม่นับ) · ลบลูกค้า (`CustomerWriteService.remove`) ยกเลิก session ทุกเครื่อง `CUSTOMER_DELETED` ในงานเดียวกัน ⇒
> กู้จากถังขยะแล้ว session เดิมไม่ฟื้น แม้ลูกค้าไม่ได้ส่งคำขอระหว่างถูกลบ (guard ยกเลิกเองอีกชั้น — Task 5)

**Files:**
- Create: `apps/api/src/modules/shop-account/shop-account-status.ts` (+ `__tests__/shop-account-status.spec.ts`)
- Modify: `apps/api/src/modules/customers/services/customer-query.service.ts` (`findOne` บรรทัด 1226-1320 · import บรรทัด 60-63)
- Create: `apps/api/src/modules/customers/services/customer-query.shop-account.db.spec.ts`
- Modify: `apps/api/src/modules/employee-access/access-party-query-plan.ts:41-90` (`CUSTOMER_READ_FIELDS` เพิ่ม `'shopAccount'`)
- Modify: `apps/api/src/modules/customers/services/customer-write.service.ts` (เมธอดใหม่ต่อจาก `auditFinanceLineUnlink` · `remove` บรรทัด 864-890 · import)
- Modify: `apps/api/src/modules/customers/customers.service.ts:88-90` (ตัวส่งต่อ)
- Modify: `apps/api/src/modules/customers/customers.controller.ts` (route ใหม่ต่อจาก `unlinkFinanceLine` บรรทัด 404-408)
- Create: `apps/api/src/modules/customers/customers.shop-account-revoke.http.spec.ts`
- Create: `apps/api/src/modules/customers/services/customer-write.shop-account-revoke.db.spec.ts`
- Modify: `apps/api/src/modules/employee-access/access-policy.manifest.json` (1 บรรทัด)
- Modify: `apps/api/src/modules/employee-access/access-party-boundaries.ts:35-46` (PARTY_WRITE_ROUTES) และคำตอบใต้ managed (บรรทัด ~330)
- Modify: `apps/api/src/modules/employee-access/access-party-queries.integration.spec.ts:841-847` (นับ 9→10, 15→16) และเทสใหม่ต่อจากเทส Task 27 บรรทัด 303-315 (managed projection ของ `shopAccount`) — **รันบน Mac**
- Modify: `apps/api/src/modules/customers/customers.service.spec.ts:432-486` (mock `shopAccountSession` ของเทส `remove`)

**Interfaces:**
- Consumes: Task 3 `revokeShopAccountSessions(client, { customerId }, 'STAFF' | 'CUSTOMER_DELETED', actorId)` · `sessionPhoneHash(phone)`
- Produces:
  - `shop-account-status.ts`: `export interface ShopAccountStatus { activeSessions: number; lastSeenAt: string | null }` · `export function shopAccountStatusInclude(now?: Date)` (relation `shopAccountSessions` สำหรับ `include` ของลูกค้า) · `export function withShopAccountStatus<T>(row: T): Omit<T, 'shopAccountSessions'> & { shopAccount: ShopAccountStatus }`
  - `GET /customers/:id` (และ `/:id/detail` ที่ต่อจาก `findOne`) เพิ่ม `shopAccount: { activeSessions: number; lastSeenAt: string | null }` — ไม่มี token/hash/IP/user agent (ชื่อฟิลด์ตามที่ผู้คุมงานกำหนด ห้ามเปลี่ยน) `CustomerWriteService.revokeShopAccountSessionsByStaff(id: string, actor: { id: string }): Promise<{ id: string; revokedCount: number }>` · `CustomersService.revokeShopAccountSessionsByStaff(id, actor)` · route `CustomersController.revokeShopAccountSessions` `POST /customers/:id/shop-account-sessions/revoke` (`@Roles('OWNER', 'BRANCH_MANAGER')`, รอยประจำเส้นทาง `a6ab81cd25955e4617a2`) · audit `SHOP_ACCOUNT_SESSIONS_REVOKED` (`entity: 'customer'`, `newValue.revokedCount`)

- [ ] **Step 1: เขียนเทสที่ล้มก่อน**

`customers/customers.shop-account-revoke.http.spec.ts`:

```ts
import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CustomerBlacklistService } from './customer-blacklist.service';
import { CustomerTierService } from './customer-tier.service';
import { SkipTracingService } from './skip-tracing.service';
import { CustomerInsightsService } from '../overdue/customer-insights.service';
import { CustomerMergeService } from '../chat-prospects/customer-merge.service';
import { PiiAuditService } from '../pii/pii-audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BranchGuard } from '../auth/guards/branch.guard';
import { AccessPolicyService } from '../employee-access/access-policy';
import { ACCESS_POLICIES } from '../employee-access/access-policy.registry';
import { PARTY_WRITE_ROUTES } from '../employee-access/access-party-boundaries';

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';

/**
 * CRM ก้อน 3 — `POST /customers/:id/shop-account-sessions/revoke` (ปุ่ม "ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง" — หน้าจอมาใน PR ข-2):
 * สิทธิ์เท่าทางยกเลิกผูก LINE ของพนักงาน (OWNER/BRANCH_MANAGER ไม่จำกัดสาขา) · ลงทะเบียนใน access manifest + PARTY_WRITE_ROUTES
 */
describe('POST /customers/:id/shop-account-sessions/revoke (HTTP)', () => {
  let app: INestApplication;
  let actor = { id: 'u-1', role: 'OWNER' };
  const revoke = jest.fn();

  beforeAll(async () => {
    const policies = new AccessPolicyService(new Reflector());
    const module = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [
        { provide: PrismaService, useValue: {} },
        RolesGuard,
        BranchGuard,
        { provide: CustomersService, useValue: { revokeShopAccountSessionsByStaff: revoke } },
        { provide: PiiAuditService, useValue: {} },
        { provide: CustomerTierService, useValue: {} },
        { provide: SkipTracingService, useValue: {} },
        { provide: CustomerInsightsService, useValue: {} },
        { provide: CustomerMergeService, useValue: {} },
        { provide: CustomerBlacklistService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: async (context: ExecutionContext) => {
          context.switchToHttp().getRequest().user = {
            ...actor,
            access: { userId: actor.id, managed: false },
          };
          await policies.authorize(context);
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.listen(0, '127.0.0.1');
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    revoke.mockReset().mockResolvedValue({ id: CUSTOMER_ID, revokedCount: 2 });
  });

  it('จัดประเภทเป็นงานพนักงาน customers.update ต่อแถว + อยู่ใน PARTY_WRITE_ROUTES', () => {
    expect(ACCESS_POLICIES['CustomersController.revokeShopAccountSessions']).toMatchObject({
      classification: 'staff',
      permission: 'customers.update',
      resolution: 'record',
      transport: "Post(':id/shop-account-sessions/revoke')",
    });
    expect(PARTY_WRITE_ROUTES).toContain('CustomersController.revokeShopAccountSessions');
  });

  it.each(['OWNER', 'BRANCH_MANAGER'])('%s → 201 · ส่ง id + ผู้กดให้ service', async (role) => {
    actor = { id: `u-${role}`, role };
    const res = await request(app.getHttpServer())
      .post(`/customers/${CUSTOMER_ID}/shop-account-sessions/revoke`)
      .expect(201);
    expect(res.body).toEqual({ id: CUSTOMER_ID, revokedCount: 2 });
    expect(revoke).toHaveBeenCalledWith(CUSTOMER_ID, { id: `u-${role}` });
  });

  it.each(['SALES', 'FINANCE_MANAGER', 'ACCOUNTANT'])('%s → 403 ไม่ถึง service', async (role) => {
    actor = { id: `u-${role}`, role };
    await request(app.getHttpServer())
      .post(`/customers/${CUSTOMER_ID}/shop-account-sessions/revoke`)
      .expect(403);
    expect(revoke).not.toHaveBeenCalled();
  });
});
```

`customers/services/customer-write.shop-account-revoke.db.spec.ts`:

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/services/customer-write.shop-account-revoke.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 — พนักงานยกเลิก session หน้าร้านทุกเครื่องของลูกค้า: แถว ACTIVE ที่ยังใช้ได้ → revokeReason STAFF + ผู้กด · แถว PENDING /
 * หมดอายุ / ของลูกค้าอื่นไม่แตะ · audit SHOP_ACCOUNT_SESSIONS_REVOKED ทุกครั้ง (รวม 0 เครื่อง) · ลูกค้าถูกลบ = 404
 * เขียนแถวจริง (audit_logs ลบไม่ได้) — ฐานต้องชื่อ test_db หรือลงท้าย _test
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { CustomerQueryService } from './customer-query.service';
import { CustomerWriteService } from './customer-write.service';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';

const prisma = new PrismaClient();
const tag = `t-shrv-${Date.now()}`;
const customerIds: string[] = [];
let service: CustomerWriteService;
let staffId = '';

async function customer(name: string) {
  const c = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}`, phone: null } });
  customerIds.push(c.id);
  return c;
}
async function session(customerId: string, extra: Record<string, unknown> = {}) {
  return prisma.shopAccountSession.create({
    data: {
      tokenHash: `${tag}-${Math.random()}`,
      status: 'ACTIVE',
      customerId,
      phoneHash: 'x',
      expiresAt: new Date(Date.now() + 3_600_000),
      ...extra,
    },
  });
}

beforeAll(async () => {
  assertTestDatabase();
  staffId = (
    await prisma.user.create({
      data: { email: `${tag}@test.local`, password: 'x', name: `พนักงาน ${tag}`, role: 'BRANCH_MANAGER' },
    })
  ).id;
  const query = new CustomerQueryService(prisma as never, {} as never, {} as never, {} as never);
  service = new CustomerWriteService(
    prisma as never,
    {} as never,
    query,
    undefined,
    new AuditService(prisma as never),
  );
});

afterAll(async () => {
  await prisma.shopAccountSession.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

it('ยกเลิกเฉพาะแถว ACTIVE ที่ยังใช้ได้ของลูกค้าคนนี้ + audit ชื่อผู้กด', async () => {
  const a = await customer('ก');
  const b = await customer('ข');
  const live1 = await session(a.id);
  const live2 = await session(a.id);
  const expired = await session(a.id, { expiresAt: new Date(Date.now() - 1000) });
  const pending = await session(a.id, { status: 'PENDING', customerId: null });
  const otherCustomer = await session(b.id);

  await expect(service.revokeShopAccountSessionsByStaff(a.id, { id: staffId })).resolves.toEqual({
    id: a.id,
    revokedCount: 2,
  });
  for (const s of [live1, live2]) {
    expect(await prisma.shopAccountSession.findUnique({ where: { id: s.id } })).toMatchObject({
      revokeReason: 'STAFF',
      revokedById: staffId,
    });
  }
  for (const s of [expired, pending, otherCustomer]) {
    expect((await prisma.shopAccountSession.findUnique({ where: { id: s.id } }))!.revokedAt).toBeNull();
  }
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'SHOP_ACCOUNT_SESSIONS_REVOKED', entityId: a.id },
  });
  expect(audit).toMatchObject({ userId: staffId, entity: 'customer' });
  expect(audit!.newValue).toMatchObject({ revokedCount: 2 });
  await prisma.shopAccountSession.delete({ where: { id: pending.id } });
});

it('ไม่มีเครื่องให้ยกเลิก = สำเร็จ revokedCount 0 + audit · ลูกค้าถูกลบ = 404', async () => {
  const c = await customer('ค');
  await expect(service.revokeShopAccountSessionsByStaff(c.id, { id: staffId })).resolves.toEqual({
    id: c.id,
    revokedCount: 0,
  });
  expect(
    await prisma.auditLog.count({ where: { action: 'SHOP_ACCOUNT_SESSIONS_REVOKED', entityId: c.id } }),
  ).toBe(1);
  await prisma.customer.update({ where: { id: c.id }, data: { deletedAt: new Date() } });
  await expect(service.revokeShopAccountSessionsByStaff(c.id, { id: staffId })).rejects.toBeInstanceOf(
    NotFoundException,
  );
});

it('ลบลูกค้า = ยกเลิก session หน้าร้านทุกเครื่อง (CUSTOMER_DELETED) · กู้จากถังขยะแล้วยังถูกยกเลิก (review m3)', async () => {
  const d = await customer('ง');
  const live = await session(d.id);
  const other = await session((await customer('จ')).id);
  await service.remove(d.id);
  expect(await prisma.shopAccountSession.findUnique({ where: { id: live.id } })).toMatchObject({
    revokeReason: 'CUSTOMER_DELETED',
    revokedById: null,
  });
  expect((await prisma.shopAccountSession.findUnique({ where: { id: other.id } }))!.revokedAt).toBeNull();
  // กู้จากถังขยะ = deletedAt: null (trash-registry) — session เดิมยังถูกยกเลิก
  await prisma.customer.update({ where: { id: d.id }, data: { deletedAt: null } });
  expect((await prisma.shopAccountSession.findUnique({ where: { id: live.id } }))!.revokedAt).not.toBeNull();
});
```

`shop-account/__tests__/shop-account-status.spec.ts` (ใหม่):

```ts
import { sessionPhoneHash } from '../shop-account-session.util';
import { withShopAccountStatus } from '../shop-account-status';

describe('withShopAccountStatus', () => {
  beforeAll(() => {
    process.env.PII_HASH_SALT ||= 'shop-account-status-spec-salt-32chars';
  });

  it('นับเฉพาะ session ของเบอร์ปัจจุบัน · lastSeenAt = มากสุด (ว่าง = verifiedAt) · ตัด relation ดิบทิ้ง', () => {
    const phone = '0812345678';
    const current = sessionPhoneHash(phone);
    const out = withShopAccountStatus({
      id: 'c-1',
      phone,
      shopAccountSessions: [
        { phoneHash: current, lastSeenAt: new Date('2026-11-30T01:00:00.000Z'), verifiedAt: null },
        { phoneHash: current, lastSeenAt: null, verifiedAt: new Date('2026-11-30T02:00:00.000Z') },
        { phoneHash: sessionPhoneHash('0899999999'), lastSeenAt: new Date('2026-11-30T09:00:00.000Z'), verifiedAt: null },
      ],
    });
    expect(out).toEqual({
      id: 'c-1',
      phone,
      shopAccount: { activeSessions: 2, lastSeenAt: '2026-11-30T02:00:00.000Z' },
    });
  });

  it('ไม่มีเบอร์ / ไม่มี relation = 0 เครื่อง', () => {
    expect(
      withShopAccountStatus({
        phone: null,
        shopAccountSessions: [{ phoneHash: null, lastSeenAt: null, verifiedAt: null }],
      }).shopAccount,
    ).toEqual({ activeSessions: 0, lastSeenAt: null });
    expect(withShopAccountStatus({ phone: '0812345678' }).shopAccount).toEqual({
      activeSessions: 0,
      lastSeenAt: null,
    });
  });
});
```

`customers/services/customer-query.shop-account.db.spec.ts` (ใหม่ — แบบ `customer-query.finance-line.db.spec.ts`):

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/services/customer-query.shop-account.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 (Revision 2 · review M3) — `GET /customers/:id` (+ `/:id/detail` ที่ต่อจาก findOne) → `shopAccount: { activeSessions, lastSeenAt }`
 * สำหรับแถว "เข้าระบบหน้าร้าน" ในฟอร์มแก้ไขลูกค้า (หน้าจอ PR ข-2) · นับเฉพาะ session ที่ guard ยังให้ผ่าน: ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ ·
 * ยังไม่หมดอายุ · phoneHash = เบอร์ปัจจุบัน · ไม่ส่ง relation ดิบ / hash ออกไป
 */
import { PrismaClient } from '@prisma/client';
import { CustomerQueryService } from './customer-query.service';
import { sessionPhoneHash } from '../../shop-account/shop-account-session.util';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';

const prisma = new PrismaClient();
const tag = `shst-${Date.now()}`;
const digits = () => String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8);
const customerIds: string[] = [];
let query: CustomerQueryService;

async function customer(phone: string | null) {
  const row = await prisma.customer.create({
    data: { name: `ทดสอบ ${tag} ${customerIds.length}`, phone },
  });
  customerIds.push(row.id);
  return row;
}

async function session(
  customerId: string,
  phone: string | null,
  extra: Record<string, unknown> = {},
) {
  return prisma.shopAccountSession.create({
    data: {
      tokenHash: `${tag}-${Math.random()}`,
      status: 'ACTIVE',
      customerId,
      phoneHash: sessionPhoneHash(phone),
      expiresAt: new Date(Date.now() + 3_600_000),
      verifiedAt: new Date('2026-11-30T00:00:00.000Z'),
      userAgent: 'jest',
      ...extra,
    },
  });
}

beforeAll(() => {
  assertTestDatabase();
  process.env.PII_HASH_SALT ||= 'customer-query-shop-account-db-spec-salt';
  query = new CustomerQueryService(prisma as never, {} as never, {} as never, {} as never);
});

afterAll(async () => {
  await prisma.shopAccountSession.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

describe('GET /customers/:id → shopAccount (CRM ก้อน 3)', () => {
  it('นับเฉพาะ session ที่ใช้อยู่ · lastSeenAt = ค่ามากสุด · ไม่ส่ง relation/hash', async () => {
    const phone = `09${digits()}`;
    const c = await customer(phone);
    const t1 = new Date('2026-11-30T03:00:00.000Z');
    const t2 = new Date('2026-11-30T05:00:00.000Z');
    await session(c.id, phone, { lastSeenAt: t1 });
    await session(c.id, phone, { lastSeenAt: t2 });
    await session(c.id, phone, { revokedAt: new Date(), revokeReason: 'LOGOUT' });
    await session(c.id, phone, { expiresAt: new Date(Date.now() - 1000) });
    await session(c.id, phone, { deletedAt: new Date() });
    await session(c.id, phone, { status: 'PENDING' });
    await session(c.id, `08${digits()}`, { lastSeenAt: new Date('2026-11-30T09:00:00.000Z') });

    const out = await query.findOne(c.id);

    expect(out.shopAccount).toEqual({ activeSessions: 2, lastSeenAt: t2.toISOString() });
    expect(out).not.toHaveProperty('shopAccountSessions');
    expect(JSON.stringify(out)).not.toContain(sessionPhoneHash(phone)!);
  });

  it('ไม่มี session = 0 เครื่อง · lastSeenAt null', async () => {
    const c = await customer(`09${digits()}`);
    expect((await query.findOne(c.id)).shopAccount).toEqual({ activeSessions: 0, lastSeenAt: null });
  });

  it('พนักงานเปลี่ยนเบอร์แล้ว: session ของเบอร์เก่าไม่นับ แม้ guard ยังไม่ได้ยกเลิก (ยังไม่มีคำขอ)', async () => {
    const phone = `09${digits()}`;
    const c = await customer(phone);
    await session(c.id, phone);
    expect((await query.findOne(c.id)).shopAccount.activeSessions).toBe(1);
    await prisma.customer.update({ where: { id: c.id }, data: { phone: `08${digits()}` } });
    expect((await query.findOne(c.id)).shopAccount).toEqual({ activeSessions: 0, lastSeenAt: null });
  });

  it('เปลี่ยนแค่รูปแบบเบอร์ (มีขีด) ยังนับ · lastSeenAt ว่าง = ใช้ verifiedAt', async () => {
    const phone = `09${digits()}`;
    const c = await customer(phone);
    await session(c.id, phone);
    const dashed = `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}`;
    await prisma.customer.update({ where: { id: c.id }, data: { phone: dashed } });
    expect((await query.findOne(c.id)).shopAccount).toEqual({
      activeSessions: 1,
      lastSeenAt: '2026-11-30T00:00:00.000Z',
    });
  });
});
```

`employee-access/access-party-queries.integration.spec.ts` — เพิ่ม `import { sessionPhoneHash } from '../shop-account/shop-account-session.util';` และเทสต่อจากเทส `'Task 27: managed customer read projects financeLine …'` (บรรทัด 303-315) — **รันบน Mac เท่านั้น**:

```ts
it('CRM ก้อน 3: managed customer read projects shopAccount without session hashes', async () => {
  const id = await reader(['customers.read'], 'SHOP', [branchA]);
  const phone = '09' + String(Date.now()).slice(-8);
  const c = await customer({ phone });
  const lastSeenAt = new Date('2026-11-30T03:00:00.000Z');
  await db.shopAccountSession.create({
    data: {
      tokenHash: 'it-' + randomUUID(),
      status: 'ACTIVE',
      customerId: c.id,
      phoneHash: sessionPhoneHash(phone),
      expiresAt: new Date(Date.now() + 3_600_000),
      lastSeenAt,
    },
  });
  const res = await http('get', '/customers/' + c.id, undefined, id).expect(200);
  expect(res.body.shopAccount).toEqual({ activeSessions: 1, lastSeenAt: lastSeenAt.toISOString() });
  expect(res.body).not.toHaveProperty('shopAccountSessions');
  expect(JSON.stringify(res.body)).not.toContain(sessionPhoneHash(phone)!);
});
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/customers.shop-account-revoke.http.spec.ts src/modules/shop-account/__tests__/shop-account-status.spec.ts -w 2
```

Expected: FAIL — `ACCESS_POLICIES['CustomersController.revokeShopAccountSessions']` เป็น undefined และ POST ได้ 404 · `Cannot find module '../shop-account-status'`

- [ ] **Step 3: เขียนโค้ด**

`apps/api/src/modules/shop-account/shop-account-status.ts` (ใหม่):

```ts
import type { Prisma } from '@prisma/client';
import { sessionPhoneHash } from './shop-account-session.util';

/** CRM ก้อน 3 — แถว "เข้าระบบหน้าร้าน" ในฟอร์มแก้ไขลูกค้า (หน้าจอ PR ข-2) · ไม่มี token / hash / IP / user agent ในคำตอบ */
export interface ShopAccountStatus {
  activeSessions: number;
  lastSeenAt: string | null;
}

interface SessionStatusRow {
  phoneHash: string | null;
  lastSeenAt: Date | null;
  verifiedAt: Date | null;
}

/**
 * relation บนแถวลูกค้า (ใส่ใน `include` ของ `CustomerQueryService.findOne` — คิวรีเดียวกับข้อมูลลูกค้า จึงอยู่ใต้ party-query plan ของระบบสิทธิ์) ·
 * "ใช้อยู่" นิยามเดียวกับ `ShopAccountSessionGuard`: ACTIVE · ไม่ถูกยกเลิก · ไม่ถูกลบ · ยังไม่หมดอายุ — ข้อเบอร์ตรงกรองใน `withShopAccountStatus`
 * (ต้องคิด hash จากเบอร์ที่ถอดรหัสแล้ว)
 */
export function shopAccountStatusInclude(now: Date = new Date()) {
  return {
    shopAccountSessions: {
      where: { status: 'ACTIVE', revokedAt: null, deletedAt: null, expiresAt: { gt: now } },
      select: { phoneHash: true, lastSeenAt: true, verifiedAt: true },
    },
  } satisfies Prisma.CustomerInclude;
}

/**
 * แปลงแถวลูกค้าที่ include `shopAccountSessions` → `shopAccount` แล้วตัด relation ดิบทิ้ง · นับเฉพาะ session ที่ phoneHash = hash ของเบอร์ปัจจุบัน
 * (พนักงานเปลี่ยนเบอร์แล้ว session ของเบอร์เก่าที่ guard ยังไม่ได้ยกเลิกเพราะยังไม่มีคำขอ — ไม่นับ) · lastSeenAt = มากสุดของ `lastSeenAt ?? verifiedAt`
 */
export function withShopAccountStatus<
  T extends { phone?: string | null; shopAccountSessions?: SessionStatusRow[] },
>(row: T): Omit<T, 'shopAccountSessions'> & { shopAccount: ShopAccountStatus } {
  const { shopAccountSessions, ...rest } = row;
  const current = sessionPhoneHash(row.phone);
  const live = current ? (shopAccountSessions ?? []).filter((s) => s.phoneHash === current) : [];
  let last: Date | null = null;
  for (const s of live) {
    const seen = s.lastSeenAt ?? s.verifiedAt;
    if (seen && (!last || seen > last)) last = seen;
  }
  return {
    ...rest,
    shopAccount: { activeSessions: live.length, lastSeenAt: last ? last.toISOString() : null },
  };
}
```

`customer-query.service.ts`:
- import ต่อจากบล็อก import `FINANCE_LINE_STATUS_SELECT` (บรรทัด 60-63): `import { shopAccountStatusInclude, withShopAccountStatus } from '../../shop-account/shop-account-status';`
- ใน `findOne` — `include` ต่อจากบรรทัด `        ...FINANCE_LINE_STATUS_SELECT,` (บรรทัด 1272) เพิ่ม:

```ts
        // CRM ก้อน 3 — แถว "เข้าระบบหน้าร้าน" (จำนวนเครื่องที่ใช้อยู่ + ใช้ล่าสุด) · relation ดิบถูกตัดก่อนตอบ (withShopAccountStatus)
        ...shopAccountStatusInclude(),
```

- บรรทัด `      ...withFinanceLineStatus(decrypted),` (บรรทัด 1295) → `      ...withShopAccountStatus(withFinanceLineStatus(decrypted)),` (`decrypted.phone` = เบอร์ที่ถอดรหัสแล้ว — ถอดเฉพาะฟิลด์ระดับบนของแถวลูกค้า (`decryptCustomerPII` บรรทัด 1686-1725) relation ไม่ถูกแตะ)

`access-party-query-plan.ts` — ใน `CUSTOMER_READ_FIELDS` ต่อจากบรรทัด `  'financeLine',` (บรรทัด 55):

```ts
  // CRM ก้อน 3 — สถานะเข้าระบบหน้าร้าน (จำนวนเครื่อง + ใช้ล่าสุด) · ไม่มี token/hash · ไม่มีรายการนี้ = projection ของ managed ตัดทิ้ง
  'shopAccount',
```

`customer-write.service.ts` — `remove` (บรรทัด 864-890): ต่อจาก `const row = await this.prisma.customer.update({ where: { id }, data: { deletedAt: new Date() } });` เพิ่ม:

```ts
    // CRM ก้อน 3 (review m3) — ลบลูกค้า = ยกเลิก session หน้าร้านทุกเครื่อง ⇒ กู้จากถังขยะแล้ว session เดิมไม่ฟื้น
    // (guard ยกเลิกเองอีกชั้นเมื่อมีคำขอระหว่างถูกลบ) · managed: ใน tx ของระบบสิทธิ์ (แบบ revokeShopAccountSessionsByStaff)
    await revokeShopAccountSessions(
      ctx ? ctx.client : this.prisma,
      { customerId: id },
      'CUSTOMER_DELETED',
      null,
    );
```

`customers/customers.service.spec.ts` — describe `'CustomersService.remove — block if open contracts'` (บรรทัด 432-486) mock prisma ไม่มี `shopAccountSession` ⇒ `remove` จะ TypeError:
- ใน `prisma = { … }` (บรรทัด 439-445) ต่อจาก `contract: { count: jest.fn() },` เพิ่ม `shopAccountSession: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },`
- ท้ายเทส `'soft-deletes customer with no open contracts'` เพิ่ม:

```ts
    expect(prisma.shopAccountSession.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ customerId: 'c1', status: 'ACTIVE', revokedAt: null }),
      data: expect.objectContaining({ revokeReason: 'CUSTOMER_DELETED', revokedById: null }),
    });
```

- ท้ายเทส `'throws BadRequestException if customer has open contracts'` เพิ่ม `expect(prisma.shopAccountSession.updateMany).not.toHaveBeenCalled();`

`customer-write.service.ts` — เพิ่ม import `import { revokeShopAccountSessions } from '../../shop-account/shop-account-session.util';` และเมธอดต่อจาก `auditFinanceLineUnlink`:

```ts
  /**
   * CRM ก้อน 3 — ปุ่ม "ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง" (ฟอร์มแก้ไขลูกค้า · หน้าจอใน PR ข-2): ยกเลิก session หน้าร้านที่ยังใช้ได้ทั้งหมดของลูกค้า
   * (`revokeReason = STAFF` + ผู้กด) · ไม่จำกัดสาขา (แบบยกเลิกผูก LINE) · audit `SHOP_ACCOUNT_SESSIONS_REVOKED` ทุกครั้ง แม้ไม่มีเครื่อง
   * (legacy: หลัง commit · managed: ใน tx ของระบบสิทธิ์ — แบบ `auditFinanceLineUnlink`) · ลูกค้าถูกลบ/ไม่มี = 404
   */
  async revokeShopAccountSessionsByStaff(
    id: string,
    actor: { id: string },
  ): Promise<{ id: string; revokedCount: number }> {
    const ctx = partyWriteExecution();
    if (ctx && actor.id !== ctx.snapshot.userId) throw new Error('Customer actor mismatch');
    if (ctx) await this.parties!.mutation(ctx.client, 'customer', id, 'customers.update');
    const client = ctx ? ctx.client : this.prisma;
    const customer = await client.customer.findUnique({ where: { id }, select: { deletedAt: true } });
    if (!customer || customer.deletedAt) throw new NotFoundException('ไม่พบลูกค้า');
    const revokedCount = await revokeShopAccountSessions(
      client,
      { customerId: id },
      'STAFF',
      actor.id,
    );
    const entry = {
      userId: actor.id,
      action: 'SHOP_ACCOUNT_SESSIONS_REVOKED',
      entity: 'customer',
      entityId: id,
      newValue: { revokedCount },
    };
    if (ctx) {
      if (!this.audit) throw new Error('Required customer audit writer unavailable');
      await this.audit.log(entry, ctx.client);
    } else await this.audit?.log(entry);
    return { id, revokedCount };
  }
```

`customers.service.ts` — ต่อจากเมธอด `unlinkFinanceLineByStaff` (บรรทัด 88-90):

```ts
  revokeShopAccountSessionsByStaff(id: string, actor: { id: string }) {
    return this.write.revokeShopAccountSessionsByStaff(id, actor);
  }
```

`customers.controller.ts` — ต่อจากเมธอด `unlinkFinanceLine` (ปิด `}` บรรทัด 408):

```ts

  /**
   * CRM ก้อน 3 — ปุ่ม "ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง" ในฟอร์มแก้ไขลูกค้า (หน้าจอมาใน PR ข-2): ยกเลิก session หน้าร้านที่ยังใช้ได้ทั้งหมด
   * ของลูกค้า · roles เท่าทางยกเลิกผูก LINE ของพนักงาน (OWNER/BM ไม่จำกัดสาขา) · audit `SHOP_ACCOUNT_SESSIONS_REVOKED` ·
   * ตอบ 201 `{ id, revokedCount }` (ใต้ managed: `{ id, revokedCount }` เช่นกัน — access-party-boundaries)
   */
  @Post(':id/shop-account-sessions/revoke')
  @Roles('OWNER', 'BRANCH_MANAGER')
  revokeShopAccountSessions(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.customersService.revokeShopAccountSessionsByStaff(id, { id: user.id });
  }
```

`access-policy.manifest.json` — เพิ่มต่อจากบรรทัด `"CustomersController.unlinkFinanceLine": …`:

```json
  "CustomersController.revokeShopAccountSessions": {"classification":"staff","permission":"customers.update","resource":"domain","company":"resolved-source","file":"apps/api/src/modules/customers/customers.controller.ts","transport":"Post(':id/shop-account-sessions/revoke')","surface":"a6ab81cd25955e4617a2","resolution":"record"},
```

`access-party-boundaries.ts`:
- ใน `PARTY_WRITE_ROUTES` ต่อจาก `'CustomersController.unlinkFinanceLine',` เพิ่ม:

```ts
  // CRM ก้อน 3 — ปุ่ม "ยกเลิกการเข้าระบบหน้าร้านทุกเครื่อง" (customers.update ต่อลูกค้า · ตอบ { id, revokedCount } ใต้ managed)
  'CustomersController.revokeShopAccountSessions',
```

- ใน execute ของ PARTY_WRITE_ROUTES ก่อนบรรทัดคอมเมนต์ `// Mutation acknowledgement never doubles as a broad party/history read.` เพิ่ม:

```ts
                    if (route === 'CustomersController.revokeShopAccountSessions')
                      return { id: result.id, revokedCount: result.revokedCount };
```

`access-party-queries.integration.spec.ts:841-847`:
- ชื่อเทส `'reconciles exactly nine reviewed writer and six actual query registrations without catalog credit'` → `'reconciles exactly ten reviewed writer and six actual query registrations without catalog credit'`
- เพิ่มคอมเมนต์ใต้คอมเมนต์ Task 27: `  // CRM ก้อน 3 — + CustomersController.revokeShopAccountSessions (ยกเลิกเข้าระบบหน้าร้านทุกเครื่อง)`
- `expect(PARTY_WRITE_ROUTES).toHaveLength(9);` → `toHaveLength(10)` · `expect(new Set(routes).size).toBe(15);` → `toBe(16)`

- [ ] **Step 4: รันเทส (ยกเว้น integration ของระบบสิทธิ์ — รันบน Mac)**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers src/modules/employee-access src/modules/shop-account/__tests__/shop-account-status.spec.ts -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-write.shop-account-revoke.db.spec.ts src/modules/customers/services/customer-query.shop-account.db.spec.ts src/modules/customers/services/customer-query.finance-line.db.spec.ts src/modules/customers/services/customer-write.finance-line-unlink.db.spec.ts --runInBand
npx tsc --noEmit -p tsconfig.json
npx eslint src/modules/customers/customers.controller.ts src/modules/customers/customers.service.ts src/modules/customers/services/customer-write.service.ts src/modules/customers/services/customer-query.service.ts src/modules/customers/customers.shop-account-revoke.http.spec.ts src/modules/customers/services/customer-write.shop-account-revoke.db.spec.ts src/modules/customers/services/customer-query.shop-account.db.spec.ts src/modules/shop-account/shop-account-status.ts src/modules/shop-account/__tests__/shop-account-status.spec.ts src/modules/employee-access/access-party-boundaries.ts src/modules/employee-access/access-party-query-plan.ts
cd ../.. && node .superpowers/sdd/surface-check.mjs CustomersController
```

Expected: unit PASS (รวม `customers.service.spec.ts` ที่แก้ mock) · DB spec: revoke 3 เทส + shopAccount 4 เทส + finance-line (query/unlink) เดิมผ่าน · `tsc` / eslint ไม่มี error · `surface-check` OK ทุกเส้นของ `CustomersController` (เส้นเดิมรอยไม่เปลี่ยน — `GET :id` ไม่เปลี่ยน decorator) · บันทึกในรายงาน: `access-party-queries.integration.spec.ts` แก้ตัวเลข + เทส managed `shopAccount` ใหม่ **รอรันบน Mac**

- [ ] **Step 5: หยุด — ไม่ commit**

---

### Task 11: e2e HTTP บน Postgres จริง — ยืนยันเบอร์ → ดูสัญญา → พนักงานยกเลิก → 401 (Revision 2 · review m2d)

> เดิม HTTP spec (Task 6-9) mock `ShopAccountSessionService` และ DB spec (Task 5) ไม่ผ่าน HTTP ⇒ ไม่มีเทสใดเดินทั้งสาย cookie จริง → แถวจริง → guard จริง ·
> งานนี้เป็นเทสอย่างเดียว ไม่มีโค้ด production ใหม่ (ล้ม = กลับไปแก้งานที่เกี่ยว ไม่แก้เทสให้ผ่าน)

**Files:**
- Create: `apps/api/src/modules/shop-account/__tests__/shop-account.e2e.db.spec.ts`

**Interfaces:**
- Consumes: Task 4 (`VerificationService` ตัวจริง · `_setResponseFloorForTests` · `_settleSmsDispatchesForTests`) · Task 5 (`ShopAccountSessionService` · guard) · Task 6-7 (`ShopAccountOtpController` · `ShopAccountController`) · Task 10 (`CustomerWriteService.revokeShopAccountSessionsByStaff`)
- Produces: ไม่มี (เทส)

- [ ] **Step 1: เขียนเทส**

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/shop-account/__tests__/shop-account.e2e.db.spec.ts --runInBand
 *
 * CRM ก้อน 3 · PR ข-1 (Revision 2 · review m2d) — HTTP จริง (`configureApp` + `CsrfGuard` กลาง) บน Postgres จริง · ไม่ mock session /
 * VerificationService / CustomerPortalService / guard (SMS จำลองอย่างเดียว): otp/request → otp/verify (รหัสจาก SMS) → GET contracts ด้วย cookie →
 * พนักงานยกเลิกทุกเครื่อง → 401 "ยืนยันตัวตนอีกครั้ง" · cookie PENDING อ่านข้อมูลไม่ได้
 * เขียนแถวจริง (audit_logs ลบไม่ได้) — ฐานต้องชื่อ test_db หรือลงท้าย _test
 */
jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn(), captureMessage: jest.fn() }));

import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { configureApp } from '../../../app.setup';
import { CsrfGuard } from '../../../guards/csrf.guard';
import { PrismaService } from '../../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { VerificationService } from '../../chatbot-finance/services/verification.service';
import {
  SHOP_OTP_QUOTA_KEY_PREFIX,
  SHOP_OTP_SMS_BUDGET_KEY,
} from '../../chatbot-finance/services/shop-otp-policy';
import { ContractPaymentService } from '../../contracts/contract-payment.service';
import { CustomerQueryService } from '../../customers/services/customer-query.service';
import { CustomerWriteService } from '../../customers/services/customer-write.service';
import { LiffAfterSalesService } from '../../line-oa/liff-after-sales.service';
import { LiffWarrantyService } from '../../line-oa/liff-warranty.service';
import { CustomerPortalService } from '../../line-oa/services/customer-portal.service';
import { assertTestDatabase } from '../../notifications/__tests__/finance-line-fixtures';
import { ShopBotDefenseGuard } from '../../shop-bot-defense/shop-bot-defense.guard';
import { ShopAccountOtpController } from '../shop-account-otp.controller';
import { ShopAccountController } from '../shop-account.controller';
import { ShopAccountSessionService } from '../shop-account-session.service';
import { upsertSystemUser } from '../../../../prisma/seeds/collections-foundation.seed';

const prisma = new PrismaClient();
const tag = `shop-e2e-${Date.now()}`;
const xhr = { 'X-Requested-With': 'XMLHttpRequest' };
const sms = { sendSmsFromQueue: jest.fn().mockResolvedValue(undefined) };
const customerIds: string[] = [];
let app: INestApplication;
let verification: VerificationService;
let staffWrite: CustomerWriteService;
let staffId = '';

const lastOtp = () =>
  (sms.sendSmsFromQueue.mock.calls.at(-1)?.[1] as string).match(/(\d{6})/)![1];
/** ค่า `__session` จาก Set-Cookie (cookie เป็น Secure — supertest ไม่เก็บให้เอง จึงส่งกลับด้วยมือ) */
const sessionCookieValue = (res: request.Response) => {
  const raw = ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => c.startsWith('__session='));
  return raw ? raw.split(';')[0].slice('__session='.length) : null;
};

beforeAll(async () => {
  assertTestDatabase();
  process.env.PII_HASH_SALT ||= 'shop-account-e2e-db-spec-salt-32chars';
  await upsertSystemUser(prisma);
  staffId = (
    await prisma.user.create({
      data: { email: `${tag}@test.local`, password: 'x', name: `พนักงาน ${tag}`, role: 'BRANCH_MANAGER' },
    })
  ).id;

  verification = new VerificationService(
    prisma as never,
    sms as never,
    { isEnabled: jest.fn().mockResolvedValue(false) } as never,
    { log: jest.fn() } as never,
  );
  verification._setResponseFloorForTests(0);
  const audit = new AuditService(prisma as never);
  const sessions = new ShopAccountSessionService(prisma as never, verification, audit);
  staffWrite = new CustomerWriteService(
    prisma as never,
    {} as never,
    new CustomerQueryService(prisma as never, {} as never, {} as never, {} as never),
    undefined,
    audit,
  );

  const mod = await Test.createTestingModule({
    controllers: [ShopAccountOtpController, ShopAccountController],
    providers: [
      { provide: PrismaService, useValue: prisma },
      { provide: ShopAccountSessionService, useValue: sessions },
      { provide: VerificationService, useValue: verification },
      { provide: CustomerPortalService, useValue: new CustomerPortalService(prisma as never) },
      { provide: LiffWarrantyService, useValue: {} },
      { provide: LiffAfterSalesService, useValue: {} },
      { provide: ContractPaymentService, useValue: {} },
      { provide: APP_GUARD, useClass: CsrfGuard },
    ],
  })
    .overrideGuard(ShopBotDefenseGuard)
    .useValue({ canActivate: () => true })
    .compile();
  app = mod.createNestApplication();
  configureApp(app, { swagger: false });
  await app.init();
});

beforeEach(async () => {
  sms.sendSmsFromQueue.mockClear();
  await prisma.chatbotOtpRequest.deleteMany({
    where: {
      OR: [
        { lineUserId: SHOP_OTP_SMS_BUDGET_KEY },
        { lineUserId: { startsWith: SHOP_OTP_QUOTA_KEY_PREFIX }, customerId: { in: customerIds } },
      ],
    },
  });
});

afterAll(async () => {
  await app?.close();
  await prisma.shopAccountSession.deleteMany({
    where: { OR: [{ customerId: { in: customerIds } }, { userAgent: { contains: 'node-superagent' } }] },
  });
  await prisma.chatbotOtpRequest.deleteMany({
    where: { OR: [{ customerId: { in: customerIds } }, { lineUserId: SHOP_OTP_SMS_BUDGET_KEY }] },
  });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.$disconnect();
});

it('ยืนยันเบอร์ → ดูสัญญาด้วย cookie → พนักงานยกเลิกทุกเครื่อง → 401', async () => {
  const phone = `09${String(Date.now()).slice(-8)}`;
  const c = await prisma.customer.create({ data: { name: `ทดสอบ ${tag}`, phone } });
  customerIds.push(c.id);
  const server = app.getHttpServer();

  const requested = await request(server)
    .post('/api/shop/account/otp/request')
    .set(xhr)
    .send({ phone })
    .expect(201);
  const pendingToken = sessionCookieValue(requested);
  expect(pendingToken).toBeTruthy();
  await verification._settleSmsDispatchesForTests();
  expect(sms.sendSmsFromQueue).toHaveBeenCalledTimes(1);

  // cookie PENDING อ่านข้อมูลไม่ได้
  await request(server)
    .get('/api/shop/account/contracts')
    .set('Cookie', `__session=${pendingToken}`)
    .expect(401);

  const verified = await request(server)
    .post('/api/shop/account/otp/verify')
    .set(xhr)
    .set('Cookie', `__session=${pendingToken}`)
    .send({ otp: lastOtp(), remember: true })
    .expect(201);
  const activeToken = sessionCookieValue(verified);
  expect(activeToken).toBeTruthy();
  expect(activeToken).not.toBe(pendingToken);

  const contracts = await request(server)
    .get('/api/shop/account/contracts')
    .set('Cookie', `__session=${activeToken}`)
    .expect(200);
  expect(contracts.body.data.customer.name).toBe(c.name);
  expect(contracts.headers['cache-control']).toContain('no-store');

  await expect(staffWrite.revokeShopAccountSessionsByStaff(c.id, { id: staffId })).resolves.toEqual({
    id: c.id,
    revokedCount: 1,
  });
  const denied = await request(server)
    .get('/api/shop/account/contracts')
    .set('Cookie', `__session=${activeToken}`)
    .expect(401);
  expect(String(denied.body.message)).toContain('ยืนยันตัวตนอีกครั้ง');
});
```

> `ShopAccountController` มี dependency ตามที่ Task 7 สร้าง (`sessions` · `portal` · `warranty` · `afterSales` · `contractPayment`) — ถ้า Task 7-9 เพิ่ม dependency ให้ controller ใด ให้ใส่เป็น `{}` ในรายการ providers (เทสนี้เรียกแค่ `otp/*` และ `contracts`) · ห้ามแก้ controller เพื่อให้เทสผ่าน

- [ ] **Step 2: รันเทส**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-account/__tests__/shop-account.e2e.db.spec.ts --runInBand
npx eslint src/modules/shop-account/__tests__/shop-account.e2e.db.spec.ts
cd ../.. && npx prettier --write apps/api/src/modules/shop-account/__tests__/shop-account.e2e.db.spec.ts
```

Expected: 1 เทสผ่าน (Task 4-10 เสร็จแล้ว — เทสนี้ไม่มีขั้น "ล้มก่อน" เพราะไม่มีโค้ดใหม่) · eslint ไม่มี error

- [ ] **Step 3: หยุด — ไม่ commit**

---

### Task 12: บันทึกกติกาความปลอดภัย + ตรวจทั้งชุด

**Files:**
- Modify: `.claude/rules/security.md:6` (ข้อยกเว้นเรื่องที่เก็บ token) · `:54` (ต่อท้ายรายการ Intentionally Public) · หัวข้อ LINE ข้อ 4 (ต่อท้ายย่อหน้า)
- Modify: `.claude/rules/database.md` หัวข้อ Timestamps › Exception patterns (ตารางผสม `shop_account_sessions` — review m9)
- Modify: `.claude/CLAUDE.md:367` (จำนวนเหตุการณ์แจ้งพนักงาน 18 → 19)

**Interfaces:**
- Consumes: ทุกงานก่อนหน้า (เส้นทาง · guard · ค่าคงที่ · เหตุการณ์ `shop.otp_budget`)
- Produces: เอกสารกติกาที่ผู้ตรวจและงาน PR ข-2 อ่าน · ผลตรวจทั้งชุด

- [ ] **Step 1: เพิ่มข้อยกเว้น cookie ของลูกค้าหน้าร้าน (`security.md` หัวข้อ JWT & Authentication)**

ต่อจากบรรทัดที่ 6 (`  - **ข้อยกเว้นเดียว (ก้อน 10 ลงเวลา 2026-10-27):** …`) เพิ่มบรรทัด:

```markdown
  - **ข้อยกเว้นที่สอง (CRM ก้อน 3 หน้าร้าน 2026-11-30):** cookie `__session` ของ**ลูกค้าหน้าร้าน** (`apps/web-shop`) — ไม่ใช่ JWT ของพนักงานและ JS อ่านไม่ได้ (`HttpOnly` · `Secure` · `SameSite=Strict` · `Path=/api/shop/account` · ไม่ตั้ง `Domain`) · DB เก็บ sha256 ของ token เท่านั้น (`shop_account_sessions.token_hash`) · ใช้ได้เฉพาะเส้นทาง `/api/shop/account/*` · ยกเลิกได้จาก server ทุกเมื่อ (ออกจากระบบ · ออกทุกเครื่อง · ขอรหัสใหม่บนเครื่องที่เข้าระบบอยู่ = ยกเลิก session เดิมของเครื่องนั้น · พนักงาน OWNER/BM กดยกเลิก · เบอร์หลักของลูกค้าเปลี่ยน = guard เทียบ `phoneHash` ทุกคำขอแล้วยกเลิกถาวร `PHONE_CHANGED` · ลบลูกค้า = ยกเลิกทุกเครื่อง `CUSTOMER_DELETED` — เปลี่ยนเบอร์กลับ/กู้จากถังขยะ session เดิมไม่ฟื้น) · อายุ: ยืนยันแล้วจำเครื่อง 30 วัน (ไม่ต่ออายุ) · ไม่จำ 12 ชม. · ขั้นรอรหัส 10 นาที (spec `docs/superpowers/specs/2026-11-30-crm-shop-otp-portal-design.md` ส่วนที่ 3)
```

- [ ] **Step 2: เพิ่มรายการเส้นทางสาธารณะ (`security.md` หัวข้อ Intentionally Public Endpoints)**

ต่อจากบรรทัด `- \`kiosk\` (…)` (บรรทัดที่ 54 — ก่อนบรรทัดว่างและ `**หมายเหตุ**`) เพิ่มบรรทัด:

```markdown
- `shop/account/*` (หน้าร้าน · CRM ก้อน 3 · `apps/api/src/modules/shop-account/`) — ไม่มี `JwtAuthGuard` โดยตั้งใจ: **ทางเปิด session** `POST shop/account/otp/request` + `POST shop/account/otp/verify` ใช้ `ShopBotDefenseGuard` + throttle 5 / 10 ต่อนาที (กันยิงรัว — ไม่ใช่ตัวคุม) · ตัวคุมจริงอยู่ใน `VerificationService` ตัวเดียวกับ LINE: ตอบเหมือนกันทุกไบต์ทั้งเบอร์ที่พบ/ไม่พบ/ถึงเพดาน + เวลาตอบขั้นต่ำ 1 วิ · 3 ครั้งต่อรหัส · เพดาน 3 รหัส/ลูกค้า/วันไทย แยกจาก LINE · งบ SMS รวมทุกเบอร์ `shop_otp_daily_sms_budget` (ไม่มีแถว/ค่าเพี้ยน = 100 · `0` = ปิดโดยตั้งใจ) หมด = 429 `SHOP_OTP_BUDGET_EXHAUSTED` ทุกเบอร์ (ตัดสินก่อนค้นเบอร์ — **ไม่บอกโดยตรง**ว่าเบอร์มีในระบบ · ยังเหลือช่องทางอ้อมที่อ่อนมาก: เฉพาะลูกค้าจริงที่ยังไม่เต็มเพดานกินงบ ⇒ ตอนงบใกล้หมด จังหวะที่ 429 แรกเกิดบอกได้ว่าเบอร์ที่ลองก่อนหน้าเป็นลูกค้าหรือไม่ — ต้องเผางบด้วยเบอร์ลูกค้าจริงก่อน แพงและเห็นได้จากแจ้งเตือน 80% · review m5) · ถึง 80% = Sentry + แจ้งพนักงาน `shop.otp_budget` · **ไม่ใช้ `TEST_MODE_BYPASS`** · **เส้นอื่นทั้งหมดใต้ `shop/account`** ใส่ `ShopAccountSessionGuard` ระดับ class: cookie `__session` → sha256 → แถว `ACTIVE` ที่ยังไม่ถูกยกเลิก/ไม่หมดอายุ + ลูกค้ายังไม่ถูกลบ + `phoneHash` เท่ากับเบอร์ปัจจุบัน (สองข้อหลังไม่ผ่าน = ยกเลิก session ถาวร `CUSTOMER_DELETED` / `PHONE_CHANGED` + audit `SHOP_ACCOUNT_SESSION_REVOKED` actor `SYSTEM`) · ไม่ผ่าน = 401 "ยืนยันตัวตนอีกครั้ง" · guard **ไม่ตั้ง `req.user`** (ตัวตนอยู่ที่ `req.shopAccount`) · POST ทุกเส้นผ่าน `CsrfGuard` กลาง — **ห้าม `@SkipCsrf()`** · ทุกคำตอบมี `no-store` ใน `Cache-Control` (middleware กลาง + `setNoStore` ที่ไม่ทับค่าที่แรงกว่า) · ข้อมูลทุกเส้นหาด้วย `customerId` ของ session ผ่าน `CustomerPortalService` (แกนเดียวกับ LINE — ห้ามเขียนคิวรีชุดที่สอง) สัญญา/ใบเสร็จ/ใบขายที่ไม่ใช่ของลูกค้าคนนี้ = ไม่พบ · ชำระเงิน (`POST pay`) ใช้ `createPaymentIntent` ตัวเดียวกับ LINE (เจ้าของสัญญาจากรหัสลูกค้า · ห้ามส่ง token ลิงก์) · สัญญาต้อง ACTIVE / OVERDUE / DEFAULT ก่อนเขียนแถวใด · ค่างวด = งวดค้างเลขน้อยสุด (`fifoUnpaidPaymentsArgs`) ไม่สร้างลิงก์ทิ้ง · เพดาน 5 แถว `payment_links`/สัญญา/24 ชม. ใช้ร่วมกับ LINE (หน้าร้าน 1 แถวต่อครั้ง · LINE 2) · ดาวน์โหลด throttle 30/นาที · audit ฝั่งลูกค้าเขียนในนามผู้ใช้ระบบ (`isSystemUser`) + `newValue.actor = 'CUSTOMER'` · ใน access manifest จัดเป็น `"classification":"customer"` · **เส้นใหม่ที่ path ขึ้นต้น `shop/account` (controller ใดก็ตาม) ต้องอยู่ใน `SHOP_ACCOUNT_CONTROLLERS` ของ `shop-account/__tests__/shop-account.di.spec.ts`** (อ่าน metadata ของ Nest ใน AppModule — ไม่มี guard ระดับ class ถูกตัว = เทสล้ม) และรายการ `KNOWN` ของ `shop-account.guards.spec.ts` (manifest + ไม่มี SkipCsrf) · ลบแถว `PENDING` ที่หมดอายุเกิน 1 วันจริงด้วย cron (ข้อยกเว้นตารางผสมใน `database.md`) · พนักงานเห็นจำนวนเครื่องที่ใช้อยู่ใน `GET /customers/:id` (`shopAccount`) และยกเลิกทุกเครื่องด้วย `POST /customers/:id/shop-account-sessions/revoke` (OWNER/BM ทุกสาขา)
```

- [ ] **Step 3: ต่อท้ายหัวข้อ LINE ข้อ 4 (เพดาน OTP)**

ใน `security.md` หัวข้อ "LINE — ตัวตนลูกค้า · OTP · redirect" ข้อ 4 หาวลีท้ายย่อหน้า:

```markdown
lock ในหน่วยความจำนับเฉพาะเบอร์ผิดรูปแบบ (นับ "ไม่พบ" = oracle)
```

แทนด้วย:

```markdown
lock ในหน่วยความจำนับเฉพาะเบอร์ผิดรูปแบบ (นับ "ไม่พบ" = oracle) ·
   **หน้าร้าน (CRM ก้อน 3 · 2026-11-30)** ใช้ `VerificationService` ตัวเดียวกัน — เจ้าของคำขอ = `shop:<id แถว PENDING ของ shop_account_sessions>`
   (แทน U-id) · ตัวสร้างรหัส การกิน attempt แถวหลอก และเวลาตอบขั้นต่ำใช้ร่วมกัน · เพดานแยก (`otp-quota:shop-customer:<id>` 3/วัน ·
   `otp-quota:shop-sms-budget` งบรวม — รายละเอียดในรายการ `shop/account/*` ข้างบน) · **ลูกค้าเมื่อเบอร์ซ้ำเลือกแบบแน่นอนทั้ง LINE และหน้าร้าน**
   (`createdAt` เก่าก่อน แล้ว `id` — เดิม `findFirst` ไม่มีลำดับ) · เบอร์ของลูกค้าเปลี่ยนระหว่างขอรหัสกับกรอกรหัส = ยืนยันไม่ผ่าน (รหัสพิสูจน์เบอร์เดิม)
```

- [ ] **Step 3ข: ข้อยกเว้นตารางผสม (`.claude/rules/database.md` หัวข้อ Timestamps › Exception patterns — review m9)**

ต่อจากบรรทัด `- **Append-only event logs** (ChatMessage, CallLog, BroadcastMessage receipts) — ไม่มี \`updatedAt\` เพราะ events ไม่แก้หลัง insert` (บรรทัด 19) เพิ่มบรรทัด:

```markdown
- **ตารางผสม: one-time token + ประวัติ** (ShopAccountSession — `shop_account_sessions` · CRM ก้อน 3) — มีครบ `createdAt`/`updatedAt`/`deletedAt` แต่**แถว `PENDING`** (token ชั่วคราวระหว่างรอรหัส SMS · ใช้ครั้งเดียว) ที่หมดอายุเกิน 1 วันถูก**ลบจริง**ด้วย cron `ShopAccountSessionService.cleanupExpiredPending` (ข้อยกเว้นแบบ one-time token) · **แถว `ACTIVE` ไม่ลบ** — ยกเลิกด้วย `revokedAt`/`revokeReason` (ประวัติการเข้าระบบ) · PENDING ที่ยืนยันแล้วปิดด้วย `deletedAt` ในธุรกรรมเดียวกับการสร้างแถว ACTIVE · `///` ใน schema บอกเหตุผล
```

- [ ] **Step 4: แก้จำนวนเหตุการณ์แจ้งพนักงาน (`.claude/CLAUDE.md:367`)**

ในบรรทัด "แจ้งพนักงานทาง LINE (2026-10-26 · ก้อน 7 A16)" แทน:

```markdown
แคตตาล็อก 18 เหตุการณ์ใน `staff-event-catalog.ts`
```

ด้วย:

```markdown
แคตตาล็อก 19 เหตุการณ์ใน `staff-event-catalog.ts` (ล่าสุด `shop.otp_budget` — งบ SMS ของหน้าร้านถึง 80% · CRM ก้อน 3)
```

- [ ] **Step 5: ตรวจทั้งชุด**

```bash
cd "/c/dev/BESTCHOICE/.worktrees/crm3-portal/apps/api"
npx prisma validate
npx tsc --noEmit -p tsconfig.json
cd ../.. && git status --porcelain -uall | awk '{print $NF}' | grep -E '^apps/api/(src|prisma)/.*\.ts$' | sed 's#^apps/api/##' > ../changed-api-ts.txt && cat ../changed-api-ts.txt
cd apps/api && xargs npx eslint < ../../../changed-api-ts.txt
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/line-oa src/modules/chatbot-finance src/modules/shop-account src/modules/paysolutions src/modules/customers src/modules/staff-notify src/modules/refunds src/modules/contracts src/modules/sales src/modules/employee-access src/cli -w 2 --testPathIgnorePatterns 'db.spec' 'integration.spec'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" npx prisma migrate deploy
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm3_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest \
  src/modules/line-oa/__tests__/customer-portal.db.spec.ts \
  src/modules/line-oa/__tests__/liff-customer-portal.db.spec.ts \
  src/modules/line-oa/services/finance-line-lock-order.db.spec.ts \
  src/modules/chatbot-finance/services/verification-shop-otp.db.spec.ts \
  src/modules/chatbot-finance/services/verification-otp-limits.db.spec.ts \
  src/modules/chatbot-finance/services/verification-link.db.spec.ts \
  src/modules/chatbot-finance/services/verification-consent.db.spec.ts \
  src/modules/shop-account/__tests__/shop-account-session.db.spec.ts \
  src/modules/shop-account/__tests__/shop-account-reads.db.spec.ts \
  src/modules/shop-account/__tests__/shop-account-pay.db.spec.ts \
  src/modules/paysolutions/paysolutions.gateway-payoff.db.spec.ts \
  src/modules/notifications/dunning-event-amount.db.spec.ts \
  src/modules/customers/services/customer-write.shop-account-revoke.db.spec.ts \
  src/modules/customers/services/customer-write.finance-line-unlink.db.spec.ts \
  src/modules/customers/services/customer-query.shop-account.db.spec.ts \
  src/modules/customers/services/customer-query.finance-line.db.spec.ts \
  src/modules/shop-account/__tests__/shop-account.e2e.db.spec.ts \
  --runInBand
cd ../.. && node .superpowers/sdd/surface-check.mjs ShopAccountOtpController ShopAccountController ShopAccountPaymentController CustomersController LiffApiController LiffDownloadController PaySolutionsController
NODE_OPTIONS=--max-old-space-size=8192 npm run build --workspace=apps/api
```

Expected:
- `prisma validate` ผ่าน · `tsc` 0 error · eslint 0 error ทุกไฟล์ในรายการ
- jest unit ผ่านทั้งหมด (รวมเทส LINE เดิมที่ไม่ได้แก้) · DB spec 17 ไฟล์ผ่าน (ไฟล์เดิม 9 ไฟล์ผ่านโดยไม่แก้ — ยืนยันว่า LINE / ปิดยอดผ่าน QR / ยกเลิกผูก LINE / สถานะ LINE ในฟอร์มลูกค้า ไม่เปลี่ยน · ไฟล์ใหม่ 8 รวม e2e HTTP บนฐานจริงของ Task 11)
- `surface-check` = OK ทุกเส้นของ 7 controller (รอยของเส้นเดิมไม่เปลี่ยน · เส้นใหม่ตรงกับ manifest)
- `build` ของ API ผ่าน (DI ของ `ShopAccountModule` ถูกตรวจซ้ำใน `shop-account.di.spec.ts` แล้ว)
- บันทึกในรายงานส่งงาน: `access-party-queries.integration.spec.ts` (Task 10 — ตัวเลข 9→10 / 15→16 + เทสใหม่ "managed customer read projects shopAccount") และเทส `employee-access/*.integration.spec.ts` ทั้งหมด **รอรันบน Mac** · ไม่ได้รัน e2e ของ `apps/web-shop` (PR ข-2)

- [ ] **Step 6: หยุด — ไม่ commit**

---

## ก่อน deploy (บันทึกให้คนกด deploy — ไม่ใช่ขั้นของ PR นี้)

- **ลำดับ:** API + migration `20261130120000_shop_account_sessions` ขึ้นก่อนหรือพร้อมเว็บหน้าร้านของ PR ข-2 — CI ไม่บังคับลำดับ (`.github/workflows/deploy-gcp.yml` `deploy-web` ไม่รอ `deploy-api`) · migration เป็นแบบเพิ่มอย่างเดียว (ตารางใหม่ + enum ใหม่ ไม่แตะตารางเดิม) ⇒ API เก่าบนฐานใหม่ทำงานได้
- **PR ข-1 ขึ้นเดี่ยวได้:** ยังไม่มีหน้าจอเรียกเส้นทาง `/api/shop/account/*` · LINE เปลี่ยนเฉพาะการเลือกลูกค้าเมื่อเบอร์ซ้ำ (ตารางในหัวข้อ "การเปลี่ยนพฤติกรรมของ LINE")
- **ควรรอให้ LINE OTP (เปิด 1 ธ.ค.) นิ่งก่อน merge** — งานนี้แก้ `VerificationService` ที่ลูกค้าจริงใช้ · ดู Sentry `finance-verify` และจำนวน SMS ล้มหลังขึ้น
- **PR ข-2 ต้องจัดการ:** ตัว client ของ `apps/web-shop` (`src/lib/api.ts`) ต้องส่ง `credentials: 'include'` + header `X-Requested-With: XMLHttpRequest` ให้เส้นทาง cookie และรับมือ 401 "ยืนยันตัวตนอีกครั้ง" ด้วยการพาไปหน้ายืนยันเบอร์ (ไม่ใช่ refresh token แบบหน้าพนักงาน) · 429 `SHOP_OTP_BUDGET_EXHAUSTED` แสดงข้อความของ server · ข้อความลูกค้าชุดใหม่ของหน้าร้าน (ข้อ 4 ในตารางตัดสิน): 4 ข้อความเจ้าของผ่านแล้ว 30 พ.ย. · `SHOP_CONTRACT_NOT_PAYABLE_MESSAGE` "สัญญานี้ชำระผ่านหน้าร้านไม่ได้ กรุณาติดต่อสาขา" (Revision 2) เจ้าของผ่านแล้ว 30 พ.ย. 2026
- **ทดสอบบนเครื่องจริงก่อนเปิดให้ลูกค้า:** cookie `__session` ต้องผ่าน rewrite `/api/**` ของ Firebase Hosting (Firebase ส่งต่อเฉพาะ cookie ชื่อ `__session` — เหตุผลที่ใช้ชื่อนี้) บน Safari (iPhone) · Chrome (Android) · เบราว์เซอร์ในแอป LINE · เบราว์เซอร์ในแอป Facebook (ครบตามสเปกส่วนที่ 5) + Chrome desktop: ยืนยันเบอร์ → ดูสัญญา → รีเฟรช (ยังเข้าได้) → ปิดเบราว์เซอร์ไม่ติ๊กจำเครื่อง (ต้องยืนยันใหม่) → ติ๊กจำเครื่อง (อยู่ได้ 30 วัน) → พนักงานกดยกเลิกทุกเครื่อง (401 ทันที) → แก้เบอร์ลูกค้า (401 ทันที · แก้เบอร์กลับแล้วยังต้องยืนยันใหม่) · ชำระค่างวด/ปิดยอดผ่าน QR แล้วหน้าเว็บเห็นผล · **ขั้นแยกบน Safari (iPhone) — review m10:** หลังจ่ายใน PaySolutions แล้ว gateway พากลับ `/contract?ref=<แถวติดตาม>` (ข้ามเว็บกลับมา) ต้องเห็นผลการชำระโดยไม่ต้องยืนยันเบอร์ใหม่ — cookie เป็น `SameSite=Strict` แต่คำขอสถานะ (`GET pay/:id/status`) เป็น XHR ของหน้าเว็บเราเอง (same-site) จึงควรแนบ cookie · ถ้า Safari ไม่แนบ (ได้ 401 หลังกลับจาก gateway) ให้หยุดแล้วแจ้งทีมพัฒนาก่อนเปิดใช้ ห้ามเปลี่ยนเป็น `SameSite=Lax` เอง
- **SystemConfig:** ไม่ต้องสร้างแถว `shop_otp_daily_sms_budget` (ไม่มีแถว = 100) · ปิดการส่งรหัสหน้าร้านชั่วคราวได้ด้วยค่า `0`
- **ผู้ใช้ระบบ (`isSystemUser`)** ต้องมีบน prod — ไม่มี = audit ฝั่งลูกค้าทุกรายการ (ยืนยัน · ออกจากระบบ · ยกเลิกอัตโนมัติเมื่อเบอร์เปลี่ยน) ไม่ถูกเขียน (Sentry warning `[shop-account] no system user for customer audit`) แต่คำขอไม่ล้ม · **ขั้นของเจ้าของก่อน merge (review m8 — อ่านอย่างเดียว · ทีมพัฒนาไม่รันเอง):** ต่อ prod ผ่าน cloud-sql-proxy (พอร์ต 15432) แบบอ่านอย่างเดียวแล้วรัน
  ```bash
  PGOPTIONS='-c default_transaction_read_only=on' psql "postgresql://<ผู้ใช้>@127.0.0.1:15432/bestchoice" \
    -c "SELECT id, email, created_at FROM users WHERE is_system_user AND deleted_at IS NULL ORDER BY created_at;"
  ```
  ผลที่ต้องได้: อย่างน้อย 1 แถว (ปกติ `system@bestchoice.internal` จาก `upsertSystemUser`) · แถวแรก (เก่าสุด) คือผู้ใช้ที่ audit ของลูกค้าหน้าร้านใช้ · ไม่มีแถว = แจ้งทีมพัฒนาให้รัน seed `collections-foundation` (`upsertSystemUser` — idempotent) บน prod ก่อน deploy · มีมากกว่า 1 แถว = ไม่เป็นไร (ใช้เก่าสุด) แต่บันทึกไว้ (ตัวอย่างปัญหาแถวระบบซ้ำ: คอมเมนต์ I-1 ใน `apps/api/src/cli/legacy-backoffice-import.cli.ts:607`)
