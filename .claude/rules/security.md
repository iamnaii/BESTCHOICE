# Security Rules

## JWT & Authentication
- Access token เก็บใน **JS variable (in-memory)** เท่านั้น
- **ห้าม** เก็บ token ใน localStorage, sessionStorage, หรือ cookie
  - **ข้อยกเว้นเดียว (ก้อน 10 ลงเวลา 2026-10-27):** device token ของ**เครื่องตอกบัตรประจำสาขา** เก็บใน localStorage ของเครื่องนั้น (`bc.kiosk.device`) — ไม่ใช่ JWT ของผู้ใช้ หมุนทุกครั้งที่งานสำเร็จ (รุ่นที่ใช้แล้วใช้ซ้ำ = ล็อก) ให้สิทธิ์เฉพาะ `POST kiosk/punch|heartbeat` และยกเลิก/ล็อกจากเซิร์ฟเวอร์ได้ (spec `docs/superpowers/specs/2026-10-27-attendance-kiosk-design.md` §4.3)
  - **ข้อยกเว้นที่สอง (CRM ก้อน 3 หน้าร้าน 2026-11-30):** cookie `__session` ของ**ลูกค้าหน้าร้าน** (`apps/web-shop`) — ไม่ใช่ JWT ของพนักงานและ JS อ่านไม่ได้ (`HttpOnly` · `Secure` · `SameSite=Strict` · `Path=/api/shop/account` · ไม่ตั้ง `Domain`) · DB เก็บ sha256 ของ token เท่านั้น (`shop_account_sessions.token_hash`) · ใช้ได้เฉพาะเส้นทาง `/api/shop/account/*` · ยกเลิกได้จาก server ทุกเมื่อ (ออกจากระบบ · ออกทุกเครื่อง · ขอรหัสใหม่บนเครื่องที่เข้าระบบอยู่ = ยกเลิก session เดิมของเครื่องนั้น · พนักงาน OWNER/BM กดยกเลิก · เบอร์หลักของลูกค้าเปลี่ยน = guard เทียบ `phoneHash` ทุกคำขอแล้วยกเลิกถาวร `PHONE_CHANGED` · ลบลูกค้า = ยกเลิกทุกเครื่อง `CUSTOMER_DELETED` — เปลี่ยนเบอร์กลับ/กู้จากถังขยะ session เดิมไม่ฟื้น) · อายุ: ยืนยันแล้วจำเครื่อง 30 วัน (ไม่ต่ออายุ) · ไม่จำ 12 ชม. · ขั้นรอรหัส 10 นาที (spec `docs/superpowers/specs/2026-11-30-crm-shop-otp-portal-design.md` ส่วนที่ 3)
- Refresh token อยู่ใน httpOnly cookie — browser ส่งให้อัตโนมัติ
- ใช้ token rotation เมื่อ refresh
- Reference: `apps/web/src/lib/api.ts`, `apps/web/src/contexts/AuthContext.tsx`

## Controller Guards
- ทุก controller ต้องมี `@UseGuards(JwtAuthGuard, RolesGuard)` ที่ class level
- ทุก method ต้องมี `@Roles(...)` decorator ระบุ roles ที่เข้าถึงได้
- Roles ที่ใช้: `OWNER`, `BRANCH_MANAGER`, `ACCOUNTANT`, `SALES`
- Reference: `apps/api/src/modules/auth/guards/` (JwtAuthGuard, RolesGuard)
- Global guards อยู่ที่: `apps/api/src/guards/` (CsrfGuard, UserThrottlerGuard)

## Branch scope บน route ที่มีแต่ `:id` — หน้าที่ของ service ไม่ใช่ guard

`BranchGuard` (`apps/api/src/modules/auth/guards/branch.guard.ts`) ทำงาน**เฉพาะ** request ที่มี
`branchId` ใน params/query/body — route รูป `/:id` (เช่น `GET /sales/:id`, `POST /sales/:id/void`)
ไม่มีให้ตรวจ guard จึงปล่อยผ่านเสมอ (doc ของ guard เองระบุว่า "the service layer is expected to
scope by `user.branchId`"). ⇒ mutating route ที่ BRANCH_MANAGER เข้าถึงได้ต้องบังคับขอบเขตสาขาใน
service เอง: อ่าน `branchId` ของ entity ใน tx แล้ว `ForbiddenException` เมื่อ
`role === 'BRANCH_MANAGER' && entity.branchId !== user.branchId` — BM ที่ไม่มี `branchId` ติดตัว
= **fail-closed** (เข้าเงื่อนไขเดียวกัน). ส่ง `@CurrentUser()` ทั้งก้อนเข้า service (ไม่ใช่แค่ `id`).
Precedent: `contract-exchange-cancel.service.ts`, `SaleVoidService` (`VoidSaleActor`, 2026-08-23).
Role ข้ามสาขา (`CROSS_BRANCH_ROLES` ใน `branch-access.util.ts`) ผ่านตามเดิม.

**ข้อยกเว้นที่ตั้งใจ (ไม่ใช่บั๊ก — อย่าแจ้งซ้ำ):** `POST /customers/:id/finance-line/unlink` (+ `PATCH /customers/:id {"lineIdFinance": null}`) — OWNER/BM ยกเลิกผูก LINE ได้ทุกสาขา (เจ้าของตัดสิน 31 ต.ค. 2026 — หัวข้อ LINE ข้อ 6) · `POST /customers/:id/shop-account-sessions/revoke` (CRM ก้อน 3 · PR ข-1 งาน 10 — กติกาเดียวกับ LINE unlink: OWNER/BM ทุกสาขา)

## Global Security (ห้ามปิดหรือ bypass)
- **ThrottlerGuard** — จำกัด 200 req/sec
- **CsrfGuard** — ป้องกัน CSRF สำหรับ mutating endpoints
- **AuditInterceptor** — บันทึก audit log ทุก action

## Input Validation
- ทุก DTO ต้องใช้ class-validator decorators
- **ห้ามเชื่อ client input** — validate ทุกอย่างฝั่ง server
- Error messages เป็นภาษาไทย เช่น `{ message: 'กรุณาระบุชื่อ' }`

## Intentionally Public Endpoints (ไม่มี JwtAuthGuard)
- `chatbot-finance-liff` + `line-oa/liff/*` — LINE LIFF endpoints สำหรับลูกค้าเข้าถึงผ่าน LINE (ใช้ LIFF token แทน JWT) · LIFF token พิสูจน์แค่ว่า "เป็น LINE user คนนี้" ไม่ได้พิสูจน์ว่าเป็นลูกค้าคนไหน ⇒ **การผูก LINE กับลูกค้า (`customers.line_id_finance` / `customer_line_links`) ต้องผ่าน OTP ทาง SMS ไปเบอร์ของลูกค้าเท่านั้น** (`POST chatbot/finance/liff/request-otp` → `verify-otp` → `VerificationService.linkVerifiedLine` — ทางเดียว ทำผลข้างเคียงครบ: ดูดห้องผู้สนใจ · link row · journey · rich menu · **ความยินยอม `pdpa_consents` (Task 33 — กติกาข้อ 10)**) · หน้า LIFF การเงิน/ลิงก์ชำระหาลูกค้าจาก**แถว OTP ที่ยังผูก**เท่านั้น — คอลัมน์ `line_id_finance` ไม่ให้สิทธิ์ (กติกาข้อ 9 ของหัวข้อ LINE) · `POST line-oa/liff/register/lookup|confirm` (เดิมผูกด้วยเบอร์อย่างเดียว · lookup คืน `customerId` ของเจ้าของเบอร์) **ตอบ 410 ถาวร** และหน้า `/liff/register` พาไป `/liff/finance-verify` (Task 19, 2026-10-30) · endpoint ใหม่ที่เขียน `line_id_finance`/`customer_line_links` หรือคืน `customerId`/ชื่อของเจ้าของเบอร์ให้ผู้ที่ยังไม่ผ่าน OTP = security bug · กติกา OA ร้าน / redirect / LINE Login nonce / เพดาน OTP / โหมดทดสอบ และ**ข้อยกเว้นที่ยังเหลือ** (ทดสอบเครื่องจริงของ I-A · ค่า `line_id_finance` ค้างที่ยังแสดงบนหน้าจอพนักงาน · push ฝั่งร้านที่ยังอ่าน `line_id_shop`) อยู่หัวข้อ "LINE — ตัวตนลูกค้า · OTP · redirect" ด้านล่าง
- `line-oa/liff/contracts/:contractId/document` + `line-oa/liff/receipts/:receiptId/download` + `line-oa/liff/sales/:saleId/receipt` (CRM ก้อน 2 · 2026-11-29 — ใบเสร็จขายสด/ไฟแนนซ์นอก ตั๋วชนิด `sale-receipt` · ตรวจเจ้าของด้วย `assertOwnSaleReceipt` ทั้งตอนออกตั๋วและตอนเปิด · เรนเดอร์ `SaleReceiptPdfService.generate(saleId, null)` = ใบยกเลิกไม่พบ ไม่ต่ออายุลิงก์สาธารณะ) (`GET` · `LiffDownloadController`) — **ไม่มี `LiffTokenGuard`** (เปิดเป็นแท็บใหม่ แนบ header ไม่ได้) · หลักฐานเดียวคือตั๋วครั้งเดียว `?dl=` ที่ออกโดย `POST line-oa/liff/download-ticket` (ผ่าน `LiffTokenGuard` ทาง header) — 256 บิต · เก็บเฉพาะ sha256 · อายุ 60 วิ · ผูก (LINE, ชนิด, id เอกสาร) · ใช้แล้วเผา (**เฉพาะ `GET`** — `HEAD` ตอบ 405 ไม่แตะตั๋ว · Task 24 M-5) · ตรวจเจ้าของซ้ำด้วย LINE ของตั๋ว · throttle 30/นาที (Task 22 M-3 · กติกาข้อ 7 ของหัวข้อ LINE ด้านล่าง) · ใน access manifest จัดเป็น `"classification":"public"` (fix round 1 M-4 — แบบเดียวกับเส้นที่ใช้ token ในลิงก์อื่น · ไม่มี guard ตัวตน)
- `line-oa/line-login` (`GET authorize`, `GET callback`, `POST verify`) — LINE Login สำหรับหน้า LIFF ที่เปิดนอก LIFF (เบราว์เซอร์ / in-app browser) · `@SkipCsrf()` (ไม่มี session) · `verify` throttle 20/นาที/IP ยืนยัน id_token กับ LINE + nonce ของแท็บ แล้วคืนตัวตนจาก token เท่านั้น (ไม่เขียนอะไร) — กติกาข้อ 3 ของหัวข้อ LINE ด้านล่าง
- `sms-webhook` — รับ SMS delivery callback จาก provider
- `paysolutions` — รับ payment webhook จาก PaySolutions gateway (verify ด้วย merchantId)
- `address` — ข้อมูล static จังหวัด/อำเภอ/ตำบล (read-only, ไม่มี sensitive data)
- `shop/public-config` — GA4/FB Pixel IDs สำหรับ web-shop (non-sensitive public IDs เท่านั้น, อ่านจาก IntegrationConfig)
- `shop-*` storefront family (`shop-catalog`, `shop-reviews` read, `shop-buyback`, `shop-installment-apply` submit/status, `shop/promotions`) — public ตาม design ของ web-shop สำหรับ anonymous shoppers; ทุกตัว guard ด้วย `ShopBotDefenseGuard` + throttle และ response ต้อง PII-redacted / display-safe fields เท่านั้น
- `shop/auth` (`POST line/callback` · `POST facebook/callback`) — ล็อกอินหน้าร้าน (CRM ก้อน 3 · PR ก 2026-11-30 · สเปก `docs/superpowers/specs/2026-11-30-crm-shop-otp-portal-design.md` ส่วนที่ 2): `line/callback` ออก token `aud=shop` อายุ 7 วัน **เฉพาะ LINE ที่มีแถวผูก LINE การเงินที่ยังผูก** (`findOtpVerifiedLink` — เกณฑ์ `VERIFIED_FINANCE_LINK_WHERE` · เดิมค้นด้วย lineUserId อย่างเดียว แถวที่ยกเลิกผูก/ถูกลบก็ได้ token) · token มี claim `lnk` = รหัสแถวผูก **และ `lna` = `linkedAt` ของแถว (ms)** และ `JwtStrategy` ตรวจทุกคำขอว่าแถวนั้นยังผูก เป็นของลูกค้าใน `sub` และ `linkedAt` ตรง (`VerificationService` ใช้แถวเดิมซ้ำเมื่อลูกค้าเปลี่ยน LINE / ยืนยันซ้ำ — แถวใหม่ linkedAt ใหม่ ⇒ token เก่าใช้ไม่ได้) (ยกเลิกผูก / แถวถูกลบ / ลูกค้าถูกลบ / ไม่มี `lnk` หรือ `lna` = 401 `SHOP_LOGIN_EXPIRED_MESSAGE` ทันที) · หน้าร้านได้ 401 ของคำขอที่แนบ token = ออกจากระบบเอง (`setUnauthorizedHandler`) · token นี้เข้าได้แค่เส้นทาง `/api/shop/*` ที่ใช้ token หน้าร้าน (ออเดอร์ `shop/orders` · ข้อมูลของฉัน/ที่อยู่ `shop/me` · ขอยกเลิก/คืนเงินออเดอร์ `shop/cs` · อัปโหลดสลิป `shop/upload/signed-url`) — สัญญา ค่างวด ประกันอยู่หลังขั้น OTP ของ PR ข · `facebook/callback` ตอบ 410 (`FACEBOOK_LOGIN_CLOSED_MESSAGE`) — เปิดใหม่ได้เมื่อออกแบบตารางผูก Facebook (วันผูก วันยกเลิก ประวัติ) — `customers.facebookUserId` ช่องเดียวไม่ใช่หลักฐานตัวตน · `bindPhoneToSocial` (ค้นลูกค้าด้วยเบอร์ดิบ ไม่ตรวจ OTP) ถูกลบ
- `receipts-public` (`GET receipts/public/:token/pdf`) — ลิงก์ดาวน์โหลด PDF ใบลดหนี้ (Credit Note) ที่ลูกค้ากดจาก LINE; token-gated (256-bit random, unguessable) + หมดอายุ 30 วัน (`Receipt.publicTokenExpiresAt`) + throttled 10/min + read-only (ไม่มี mutating action ใดๆ) — แยก controller (`receipts-public.controller.ts`) เพราะ `ReceiptsController` มี class-level `BranchGuard` ที่ require `request.user` เสมอ ไม่มีทาง bypass ผ่าน `@Public()` ต่อ route ได้
- `sales-receipt-public` (`GET sales/receipt/public/:token/pdf`) — ลิงก์ใบเสร็จรับเงินขายสด (CASH/EXTERNAL_FINANCE) ที่ลูกค้าเปิดจาก LINE / QR บนกระดาษ / ลิงก์ที่พนักงานคัดลอกส่ง (ก้อน 4 · 2026-10-23); token-gated (256-bit random base64url บน `Sale.receiptToken`) + หมดอายุ 30 วัน (`Sale.receiptTokenExpiresAt` — ต่ออายุทุกครั้งที่ออกเอกสาร/แชร์ ไม่หมุน token) + ใบยกเลิก = ไม่พบ + throttled 10/min + read-only + ไม่ log token — แยก controller (`sales-receipt-public.controller.ts`) เพราะ `SalesController` มี `JwtAuthGuard`/`RolesGuard`/`BranchGuard` ระดับ class · ไม่รู้จัก/หมดอายุ/ยกเลิก ตอบ 404 ข้อความเดียวกัน
- `finance-share-public` (`GET g/:token`, `GET g/:token/files/:fileId`, `GET g/:token/zip`, `POST g/:token/reply`) — หน้าลิงก์ชุดเช็คเครดิตให้เจ้าหน้าที่ไฟแนนซ์นอก (GFIN) เปิดจากไลน์; token-gated (256-bit, ค้นด้วย sha256 hash, โทเคนดิบเก็บเข้ารหัส) + หมดอายุ 7 วัน (`ExternalFinanceApplication.shareExpiresAt`) + ยกเลิกได้ (`shareRevokedAt`) + throttled ทุก route (หน้า 60 · ไฟล์ 120 · zip 5 · reply 10 ต่อนาที) + CSP nonce + `noindex` — `POST reply` ใช้ `@SkipCsrf()` เพราะไม่มี session (โทเคนในพาธคือหลักฐานสิทธิ์) และเปลี่ยนสถานะได้เฉพาะใบที่ยังเปิด (409 เมื่อปิดแล้ว) · ไม่พบ/หมดอายุ/ยกเลิก = หน้า 410 เดียวกัน · โทเคนถูก redact จาก log/Sentry (`redactShareToken` + `sentry.ts` hooks) (spec `docs/superpowers/specs/2026-09-24-gfin-precheck-package-design.md` §6, §12)
- `webhooks/line-staff` (`POST`) — webhook ของไลน์พนักงาน (Staff OA, ก้อน 7 A16) ใช้ผูกบัญชีพนักงานด้วยรหัส 6 หลัก; ตรวจลายเซ็น `X-Line-Signature` ด้วย channelSecret ใน `LineStaffWebhookGuard` (ปฏิเสธเมื่อไม่มี secret บน prod) + `@SkipCsrf()` เพราะ LINE ไม่ส่ง `X-Requested-With` · ไม่มี session · ตอบ 200 เสมอ · ไม่ log เนื้อหาข้อความ
- `kiosk` (`POST kiosk/register`, `POST kiosk/heartbeat`, `POST kiosk/punch`) — เครื่องตอกบัตรประจำสาขา (ลงเวลา ก้อน 10): ตัวตน = device token ที่หมุนเมื่องานสำเร็จ (ใน tx เดียวกับงาน) + `requestId` (ส่งซ้ำได้คำตอบเดิม · คำตอบที่จำไว้ไม่มี token ดิบ) ลงทะเบียนครั้งเดียวด้วยรหัส 8 ตัวอายุ 10 นาที · token รุ่นเก่าถูกใช้ซ้ำ = เครื่องถูกล็อกทันที + ติดธงรายการย้อนหลัง · รหัสตอกบัตร 6 หลักผิด 5 ครั้ง = เครื่องพักรับรหัส 15 นาที · error ตอบผ่าน `KioskExceptionFilter` ของ controller (`{statusCode, code, message}` · 5xx ข้อความกลาง + Sentry) · `@SkipCsrf()` (ไม่มี session) · throttle 30/นาที/IP · พิกัดตรวจช่วง lat/lng · รูปพนักงาน ≤ 300 KB เก็บ storage ดูได้เฉพาะ OWNER/BM สาขาตัวเอง (spec `2026-10-27-attendance-kiosk-design.md` §4, §8)
- `shop/account/*` (หน้าร้าน · CRM ก้อน 3 · `apps/api/src/modules/shop-account/`) — ไม่มี `JwtAuthGuard` โดยตั้งใจ: **ทางเปิด session** `POST shop/account/otp/request` + `POST shop/account/otp/verify` ใช้ `ShopBotDefenseGuard` + throttle 5 / 10 ต่อนาที (กันยิงรัว — ไม่ใช่ตัวคุม) · ตัวคุมจริงอยู่ใน `VerificationService` ตัวเดียวกับ LINE: ตอบเหมือนกันทุกไบต์ทั้งเบอร์ที่พบ/ไม่พบ/ถึงเพดาน + เวลาตอบขั้นต่ำ 1 วิ · 3 ครั้งต่อรหัส · เพดาน 3 รหัส/ลูกค้า/วันไทย แยกจาก LINE · งบ SMS รวมทุกเบอร์ `shop_otp_daily_sms_budget` (ไม่มีแถว/ค่าเพี้ยน = 100 · `0` = ปิดโดยตั้งใจ) หมด = 429 `SHOP_OTP_BUDGET_EXHAUSTED` ทุกเบอร์ (ตัดสินก่อนค้นเบอร์ — **ไม่บอกโดยตรง**ว่าเบอร์มีในระบบ · ยังเหลือช่องทางอ้อมที่อ่อนมาก: เฉพาะลูกค้าจริงที่ยังไม่เต็มเพดานกินงบ ⇒ ตอนงบใกล้หมด จังหวะที่ 429 แรกเกิดบอกได้ว่าเบอร์ที่ลองก่อนหน้าเป็นลูกค้าหรือไม่ — ต้องเผางบด้วยเบอร์ลูกค้าจริงก่อน แพงและเห็นได้จากแจ้งเตือน 80% · review m5) · ถึง 80% = Sentry + แจ้งพนักงาน `shop.otp_budget` · **ไม่ใช้ `TEST_MODE_BYPASS`** · **เส้นอื่นทั้งหมดใต้ `shop/account`** ใส่ `ShopAccountSessionGuard` ระดับ class: cookie `__session` → sha256 → แถว `ACTIVE` ที่ยังไม่ถูกยกเลิก/ไม่หมดอายุ + ลูกค้ายังไม่ถูกลบ + `phoneHash` เท่ากับเบอร์ปัจจุบัน (สองข้อหลังไม่ผ่าน = ยกเลิก session ถาวร `CUSTOMER_DELETED` / `PHONE_CHANGED` + audit `SHOP_ACCOUNT_SESSION_REVOKED` actor `SYSTEM`) · ไม่ผ่าน = 401 "ยืนยันตัวตนอีกครั้ง" · guard **ไม่ตั้ง `req.user`** (ตัวตนอยู่ที่ `req.shopAccount`) · POST ทุกเส้นผ่าน `CsrfGuard` กลาง — **ห้าม `@SkipCsrf()`** · ทุกคำตอบมี `no-store` ใน `Cache-Control` (middleware กลาง + `setNoStore` ที่ไม่ทับค่าที่แรงกว่า) · ข้อมูลทุกเส้นหาด้วย `customerId` ของ session ผ่าน `CustomerPortalService` (แกนเดียวกับ LINE — ห้ามเขียนคิวรีชุดที่สอง) สัญญา/ใบเสร็จ/ใบขายที่ไม่ใช่ของลูกค้าคนนี้ = ไม่พบ · ชำระเงิน (`POST pay`) ใช้ `createPaymentIntent` ตัวเดียวกับ LINE (เจ้าของสัญญาจากรหัสลูกค้า · ห้ามส่ง token ลิงก์) · สัญญาต้อง ACTIVE / OVERDUE / DEFAULT ก่อนเขียนแถวใด · ค่างวด = งวดค้างเลขน้อยสุด (`fifoUnpaidPaymentsArgs`) ไม่สร้างลิงก์ทิ้ง · เพดาน 5 แถว `payment_links`/สัญญา/24 ชม. ใช้ร่วมกับ LINE (หน้าร้าน 1 แถวต่อครั้ง · LINE 2) · `GET profile` ซ่อนเบอร์ที่ server (`0XX-XXX-NNNN` — LINE LIFF ส่งเลขเต็มตามเดิม) · `POST pay` บน production ที่ไม่มี `SHOP_BASE_URL` = 500 + Sentry ก่อนเขียนแถว/เรียก gateway · ดาวน์โหลด throttle 30/นาที · audit ฝั่งลูกค้าเขียนในนามผู้ใช้ระบบ (`isSystemUser`) + `newValue.actor = 'CUSTOMER'` · ใน access manifest จัดเป็น `"classification":"customer"` · **เส้นใหม่ที่ path ขึ้นต้น `shop/account` (controller ใดก็ตาม) ต้องอยู่ใน `SHOP_ACCOUNT_CONTROLLERS` ของ `shop-account/__tests__/shop-account.di.spec.ts`** (อ่าน metadata ของ Nest ใน AppModule — ไม่มี guard ระดับ class ถูกตัว = เทสล้ม) และรายการ `KNOWN` ของ `shop-account.guards.spec.ts` (manifest + ไม่มี SkipCsrf) · ลบแถว `PENDING` ที่หมดอายุเกิน 1 วันจริงด้วย cron (ข้อยกเว้นตารางผสมใน `database.md`) · พนักงานเห็นจำนวนเครื่องที่ใช้อยู่ใน `GET /customers/:id` (`shopAccount`) และยกเลิกทุกเครื่องด้วย `POST /customers/:id/shop-account-sessions/revoke` (OWNER/BM ทุกสาขา)

**หมายเหตุ**: ถ้าพบ controller ที่ไม่มี guard ที่ไม่อยู่ในรายการนี้ → ถือว่าเป็น security bug

## LINE — ตัวตนลูกค้า · OTP · redirect (Task 20 + 21 + 22 + 24 + 27 + 29 + 33, 2026-10-31)

**OTP ทาง SMS คือหลักฐานตัวตนเดียวของลูกค้าฝั่ง LINE** — LIFF token / LINE webhook บอกแค่ "เป็น LINE user คนนี้"
ไม่ได้บอกว่าเป็นลูกค้าคนไหน. กติกาด้านล่างบังคับในโค้ดแล้ว เขียน endpoint/บอทใหม่ต้องทำตาม:

1. **OA ร้าน (SHOP) ตอบชื่อเต็ม/สัญญา/ยอด/งวด/ใบเสร็จ/QR ชำระ/รับสลิป/สาขาของสัญญา/บริบท AI เฉพาะ LINE ที่ยืนยัน OTP แล้ว** —
   ตัวตน = แถว `customer_line_links` ช่อง `FINANCE` ที่ยังผูก (`unlinkedAt`/`deletedAt` = null) ผ่าน
   `findOtpVerifiedCustomerId` (`line-oa/services/otp-verified-customer.ts`) · **ห้ามใช้ `customers.line_id_shop` เป็นหลักฐานตัวตน**
   (เคยผูกได้ด้วยการพิมพ์เบอร์ + พนักงานพิมพ์เองได้) · ยังไม่ยืนยัน = `buildShopVerifyPrompt()` ข้อความเดียว (ลิงก์ LINE Login →
   `/liff/finance-verify`) ไม่มีชื่อ ไม่บอกว่าเบอร์มีในระบบ · **พิมพ์เบอร์ในแชทไม่ผูกอะไร** (`selfLinkByPhone` ถูกถอด) ·
   สมมติฐาน: OA ร้าน / OA การเงิน / LIFF channel อยู่ LINE provider เดียวกัน (userId เดียวกัน) — ถ้าไม่ใช่ ไม่มีใครผ่าน (fail closed) ⇒
   **ตรวจใน LINE Developers Console ก่อนเชื่อม OA ร้านกับ prod** ·
   หน้า LIFF ฝั่งร้าน ("ประกันของฉัน" `liff-warranty.service.ts` · เคสหลังการขาย `liff-after-sales.service.ts`) หาลูกค้าด้วย `findShopLiffCustomerId`
   (Task 22 ทางเลือก ก): แถว OTP ของ LINE เดียวกันก่อน (ลูกค้าเงินสดยืนยันได้ — OTP ค้นจากเบอร์ ไม่ดูว่ามีสัญญา) · `line_id_shop` เป็นทางสำรอง**เฉพาะแถวที่
   `updated_at` ก่อน `LEGACY_SHOP_LINE_ID_CUTOFF` (2026-10-31 00:00 เวลาไทย)** — ค่าที่พนักงาน/บอทขายเขียนหลังจากนั้นไม่นับ · ไม่ใช้ทางเลือก ข
   (ให้ OTP เขียน `line_id_shop` ด้วย) เพราะคอลัมน์นั้นยังมีผู้เขียนที่ไม่ผ่าน OTP · หน้าที่ยังไม่ยืนยันบอก "พิมพ์ ลงทะเบียน ในแชท" (บอทร้านตอบลิงก์ยืนยัน)
2. **LINE Login callback redirect เฉพาะหน้า `/liff/*` และ `/pay/*` บนโดเมนเว็บ** — `returnPath` (ใน `state` ที่ไม่ลงนาม) ผ่าน
   `sanitizeReturnPath` (ต้องขึ้นต้น `/` ตัวเดียว · ห้าม `//`, `/\`, `\`, อักขระควบคุม/ช่องว่าง · ตัดสินบน path ที่ normalize dot-segment แล้ว —
   `/..//evil` = `//evil` ไม่ผ่าน · allowlist `^/(liff|pay)(/|$)`) แล้ว `buildFrontendReturnUrl` = `new URL(path, FRONTEND_URL ค่าแรก)` +
   ยืนยัน `origin` ตรง · ไม่ผ่าน = `/liff/contract` (`utils/line-login.util.ts`) · ทั้งทางสำเร็จ (`#id_token=`) และทาง `login_error`
   (FRONTEND_URL ใช้ไม่ได้ = 500 ข้อความกลาง ไม่ throw) · **ห้ามต่อสตริง `${FRONTEND_URL}${path}` เพื่อ redirect อีก**
   (`'https://web' + '@evil/'` = host `evil`) · redirect ปลอดภัยอย่างเดียว**ไม่กัน login CSRF** — ข้อ 3 กัน
3. **LINE Login ผูก id_token กับแท็บที่เริ่มล็อกอินด้วย OIDC `nonce`** (Task 21 I-A — ปิด login CSRF / identity injection ทั้งสองทาง):
   `useLiffInit.redirectToLineLogin` สุ่ม nonce 32 ไบต์ (base64url) เก็บ `sessionStorage` (`bc_ll_nonce`) แล้วส่ง `authorize?nonce=` →
   API ส่งต่อให้ LINE (รูปแบบ `LINE_LOGIN_NONCE_PATTERN` ไม่ตรง = ไม่ส่ง) → LINE ฝังเป็น claim ใน id_token · callback คืน
   **เฉพาะ** `?line_login=true#id_token=` (ไม่มี userId/ชื่อ/รูปใน query อีก) · หน้าเว็บรับ token จาก URL **เฉพาะเมื่อแท็บนี้มี nonce ค้างอยู่**
   และ `POST line-oa/line-login/verify {idToken, nonce}` ผ่าน (API ยืนยันกับ LINE `/oauth2/v2.1/verify` — ลายเซ็น/aud/exp/nonce — แล้วเทียบ
   claim `nonce` (timing-safe) + `aud` + `sub` เอง) · nonce ใช้ครั้งเดียว · **ตัวตน (sub/ชื่อ/รูป) มาจาก payload ที่ยืนยันแล้วเท่านั้น** ·
   ไม่มี/ไม่ตรง = ล้าง URL ทิ้ง token แล้วเริ่มล็อกอินของแท็บนี้ใหม่**หนึ่งครั้งต่อ 2 นาที** (`bc_ll_retry_at` — ในแอป LINE เป็นการล็อกอินอัตโนมัติ)
   ครั้งที่สองบอกให้เปิดลิงก์ใหม่จากแชท · เก็บ nonce ไม่ได้ = ไม่เริ่มล็อกอิน ⇒ code ของผู้โจมตี (ลิงก์ callback) และลิงก์หน้าเว็บที่ฝัง
   `#id_token=` ของผู้โจมตี ใช้ไม่ได้ทั้งคู่ · `buildBrowserUrl` (ลิงก์ที่บอทส่ง) ชี้**หน้าเว็บ** ให้หน้าเว็บเริ่มล็อกอินพร้อม nonce เอง
   (ลิงก์ authorize รุ่นเก่าในประวัติแชทยังใช้ได้ — เสียหนึ่งรอบ) · ทาง LIFF SDK (`liff.init` → `liff.getProfile()`/`getIDToken()` ใต้ `/liff/contract`)
   ไม่ผ่าน nonce นี้ — **และ SDK เองอ่าน `#access_token`/`#id_token` จาก fragment ของ URL ได้** (`@line/liff` บางเวอร์ชัน/UA แอป LINE เก่า) ⇒
   ตัวตนฝั่ง API ปลอดภัยเพราะ **`LiffTokenGuard` ยืนยัน id_token กับ LINE ทุกคำขอ** (ลายเซ็น LINE ปลอมไม่ได้) ไม่ใช่เพราะ SDK ไม่แตะ URL · ห้ามเชื่อ
   `liff.getProfile()`/ค่าจาก SDK เป็นตัวตนฝั่ง server โดยไม่ verify ·
   **ห้ามอ่านตัวตนจาก query/fragment ของ URL ที่ไหนอีก** และห้ามเพิ่มทางรับ id_token จาก URL ที่ไม่ผ่าน `verify` ·
   ไม่ใช้ cookie ผูก state ฝั่ง API: บน prod หน้าเว็บเรียก authorize ผ่าน rewrite `/api/**` ของ Firebase Hosting (host เว็บ — ส่งต่อเฉพาะ cookie
   `__session`) แต่ callback อยู่ host ของ API (`API_BASE_URL`) ⇒ cookie host-only ไปไม่ถึง · HMAC state อย่างเดียวไม่ช่วย (ผู้โจมตีขอ state ที่ลงนามเองได้) ·
   **id_token/nonce ห้ามถึง Sentry/log** (fix round 1 I-1 — id_token ใช้ยืนยันกับ LINE ได้จนหมดอายุ): `sentry.ts` redact body key `idToken`/`id_token`/`nonce`
   (error event + transaction ที่ถูก sample) · header `x-liff-id-token` · `redactShareToken` ล้างพารามิเตอร์ `?idToken=`/`id_token=`/`dl=` (ตั๋วดาวน์โหลด — fix round 1 M-6 ล้างด้วยชื่อ ไม่พึ่งความยาว 43 ตัว) ในทุก string ของ event
   (url · query_string · span attributes · breadcrumb · ข้อความ error) · `query_string` แบบ object / คู่ `[key, value]` ล้างด้วยชื่อที่ `SENSITIVE_QUERY_PARAMS`
   (`sentry.ts`) — endpoint/ฟิลด์ใหม่ที่พก id_token หรือ credential ใน URL ต้องเติมในรายการเหล่านี้ (+ เทสใน `sentry.spec.ts`)
4. **OTP (`VerificationService`)**: 3 ครั้งต่อรหัส (ช่วงละ 5 นาที) กินแบบ atomic ก่อนเทียบรหัส (`updateManyAndReturn` … `WHERE attempts < 3
   AND expires_at > now`) · ขอรหัสใหม่ในช่วงเดิม **ไม่รีเซ็ต** attempts · ผิดครบแล้วล็อกจนหมดช่วง (แถวไม่ถูกลบ) ·
   **cooldown 60 วิ/LINE แบบ atomic**: อ่านแถว→ตรวจ→เพดาน→เขียนแถว อยู่ในทรานแซกชันที่เริ่มด้วย
   `pg_try_advisory_xact_lock(hashtext('otp-request:'||lineUserId))` (ยิงขนานจาก LINE เดียวผ่านได้คำขอเดียว · ล็อกไม่ได้ = ตอบ cooldown ทันที
   ไม่เข้าคิวถือ connection ของ pool — R-2) · ส่ง SMS หลัง commit ·
   **เพดานต่อวันไทย** (แถวนับใน `chatbot_otp_requests` คีย์ `otp-quota:…`): ต่อ LINE ข้ามทุกเบอร์ (นับทั้งจริงและ decoy) **5** · ต่อ (ลูกค้า, LINE) **2**
   (กินก่อน) · ต่อลูกค้ารวมทุก LINE **8** ⇒ เดาได้ ≤ 24 ครั้ง/ลูกค้า/วัน · LINE ผู้โจมตี 3 บัญชีเผาได้ 6 เจ้าของเบอร์ยังได้รหัส (ต้อง ≥ 4 บัญชีถึงล็อกได้ทั้งวัน) ·
   ส่ง SMS ไม่สำเร็จ = log + Sentry + ทิ้งรหัส + ปลด cooldown + คืนโควตาลูกค้า/(ลูกค้า, LINE) **เฉพาะเมื่อรหัสนั้นยังไม่ถูกเดาเลย**
   (`UPDATE … WHERE hash = รหัสที่ออก AND attempts = attempts ตอนออก` คำสั่งเดียว — ถูกเดาแล้ว = ทิ้งรหัสแต่ไม่คืน ⇒ ≤ 24 ครั้ง/ลูกค้า/วัน จริงแม้ provider ล่ม — R-1) ·
   งานส่ง SMS ที่ไม่ await ปิดท้ายด้วย `.catch` (logger/Sentry ที่โยนเองไม่เป็น unhandled rejection — R-3) · cron ล้างแถวหมดอายุลบผ่าน
   `FOR UPDATE SKIP LOCKED` (ไม่รอล็อกแถวของใคร ⇒ ไม่มีวงจร deadlock กับคำขอ OTP · เทียบ `now() AT TIME ZONE 'UTC'` — R-2) ·
   `requestOtp` **ตอบเหมือนกันทุกไบต์** ทั้งเบอร์ที่พบ/ไม่พบ/
   ถึงเพดาน (แถว decoy `customer_id = ''` ไม่มีรหัสที่ใช้ได้ · ไม่ส่ง SMS) และ **ไม่ await SMS + รอเวลาตอบขั้นต่ำ 1 วิ ทุกทางที่สำเร็จ** (timing) ·
   หน้า OTP บอก "ไม่ได้รับ SMS ภายใน 2 นาที? … โทรหาสาขา" (คำตอบเหมือนส่งแล้วเสมอ) · lock ในหน่วยความจำนับเฉพาะเบอร์ผิดรูปแบบ (นับ "ไม่พบ" = oracle) ·
   **หน้าร้าน (CRM ก้อน 3 · 2026-11-30)** ใช้ `VerificationService` ตัวเดียวกัน — เจ้าของคำขอ = `shop:<id แถว PENDING ของ shop_account_sessions>`
   (แทน U-id) · ตัวสร้างรหัส การกิน attempt แถวหลอก และเวลาตอบขั้นต่ำใช้ร่วมกัน · เพดานแยก (`otp-quota:shop-customer:<id>` 3/วัน ·
   `otp-quota:shop-sms-budget` งบรวม — รายละเอียดในรายการ `shop/account/*` ข้างบน) · **ลูกค้าเมื่อเบอร์ซ้ำเลือกแบบแน่นอนทั้ง LINE และหน้าร้าน**
   (`createdAt` เก่าก่อน แล้ว `id` — เดิม `findFirst` ไม่มีลำดับ) · เบอร์ของลูกค้าเปลี่ยนระหว่างขอรหัสกับกรอกรหัส = ยืนยันไม่ผ่าน (รหัสพิสูจน์เบอร์เดิม)
5. **`TEST_MODE_BYPASS` มีผลบน `NODE_ENV=production` เฉพาะเมื่อตั้ง env `ALLOW_TEST_MODE_BYPASS=YES_I_AM_SURE`** — ไม่ตั้ง = flag ถูกเมิน
   (log + Sentry warning ทุก 10 นาที) และ `PUT settings/test-mode` เปิดไม่ได้ (400 ไทย) · dev/UAT (non-production) ทำงานเหมือนเดิม
6. **พนักงาน/API ตั้ง `line_id_finance` ไม่ได้ — ล้างได้ = ยกเลิกผูก** (Task 22 I3/I4 · `line-oa/services/finance-line-link.ts`):
   `staffLineFinanceChange(ค่าที่ส่งมา, ค่าปัจจุบัน)` — ไม่ส่ง/ค่าเดิมที่ไม่ว่าง (ฟอร์มรุ่นเก่าส่งทุกช่องกลับมา) = ไม่แตะ · ว่าง/null/ช่องว่างล้วน = ยกเลิกผูก
   **ไม่ดูคอลัมน์** (Task 29 — คอลัมน์ว่างแต่มีแถว OTP ต้องปิดได้ · แกนเดียวข้างล่างตัดสินว่ามีอะไรให้ล้าง) ·
   ค่าใหม่ = 400 `LINE_FINANCE_LINK_REQUIRES_OTP_MESSAGE` (ชี้ทางของลูกค้าเอง: ส่งข้อความใดก็ได้ในแชท LINE การเงิน → การ์ด "เริ่มยืนยันตัวตน" —
   ระบบไม่มีปุ่มพนักงานส่งลิงก์ยืนยัน) · ใช้ที่ `POST/PATCH /customers` (`CustomerWriteService`) และ skip-tracing `newLineId` (ค่าใหม่ = ทั้งคำขอ 400 · **ค่าว่าง = ไม่แตะ** —
   skip-tracing เปิดให้ SALES/ACCOUNTANT/FM จึงห้ามยกเลิกผูก (fix round 1 M-1)) · **ฟอร์มบนเว็บไม่ส่ง `lineIdFinance`/`newLineId` แล้ว** (Task 27 — ช่องพิมพ์ถูกแทนด้วยแถวสถานะ/หมายเหตุ)
   ⇒ กติกานี้เหลือไว้กันการเรียก API ตรง · **ทางยกเลิกผูกของพนักงาน (OWNER/BM เท่านั้น · ไม่จำกัดสาขา — เจ้าของตัดสิน 31 ต.ค.):** ปุ่ม "ยกเลิกการผูก" ในฟอร์มแก้ไขลูกค้า →
   `POST /customers/:id/finance-line/unlink` (Task 27 — `CustomerWriteService.unlinkFinanceLineByStaff`) **และ** `PATCH /customers/:id {"lineIdFinance": null}` (API อย่างเดียว ·
   `""` / ช่องว่างล้วน เท่ากับ null) **ทำเหมือนกันทุกอย่าง** (Task 29 #2 — เจ้าของตัดสิน 31 ต.ค. · Task 27 review M-3): แกนเดียว `unlinkFinanceLineInTx`
   (ล็อกแถวลูกค้า → ลูกค้าถูกลบ = 404 → ปิด**แถว OTP ที่ยังผูก**แม้คอลัมน์ว่าง + ล้างคอลัมน์ผ่าน `unlinkFinanceLine({ customerId })` ตัวเดิม · ไม่มีอะไรให้ล้าง = สำเร็จแบบไม่แตะ) +
   ผู้เขียน audit เดียว `auditFinanceLineUnlink` (`CUSTOMER_FINANCE_LINE_UNLINKED` สถานะก่อน/หลัง ไม่มี U-id — legacy หลัง commit · managed ใน tx ของระบบสิทธิ์) ·
   PATCH ทำในทรานแซกชันเดียวกับการแก้ไขช่องอื่น (ล็อกเบอร์ยังเป็นคำสั่งแรก) · ปุ่มยังลองทั้งทรานแซกชันใหม่เมื่อโดน deadlock/serialization เป็นตาข่าย (PATCH ไม่ลองซ้ำ) ·
   access manifest + `PARTY_WRITE_ROUTES` · ข้อควรรู้ (fix round 1 M-1): แท็บเว็บรุ่นเก่า (≤26.10.72) ที่ยังเปิดค้าง — `CustomerEditModal` (หน้าสัญญา ›
   แก้ไขข้อมูลลูกค้า) เติมช่องจากคอลัมน์แล้วส่ง `lineIdFinance: form.lineIdFinance || null` ⇒ บันทึกฟอร์มของลูกค้าที่**มีแถว OTP ที่ยังผูกแต่คอลัมน์ว่าง** = ยกเลิกผูก
   (audit ชื่อพนักงาน · ลูกค้าผูกใหม่ด้วย OTP ได้) · คอลัมน์มีค่า = ส่งค่าเดิม = ไม่แตะ · ทางสำรองที่โหลดฉบับเต็มไม่ได้ลบคีย์ null ทิ้ง · `EditCustomerDialog` ไม่เคยส่งค่าว่าง ·
   เว็บ 26.10.73+ ไม่ส่งคีย์นี้ · ขนาดกลุ่มนี้ (อ่านอย่างเดียว): `SELECT count(*) FROM customer_line_links l JOIN customers c ON c.id = l.customer_id
   WHERE l.channel = 'FINANCE' AND l.unlinked_at IS NULL AND l.deleted_at IS NULL AND c.deleted_at IS NULL AND COALESCE(btrim(c.line_id_finance), '') = ''` ·
   **ลำดับล็อกเดียว: แถวลูกค้า (เรียง id) → แถว `customer_line_links` → `chat_rooms`** (Task 29 #1 — เจ้าของตัดสิน 31 ต.ค. · Task 27 review M-2 · `finance-line-link.ts`
   `lockFinanceLineCustomers` — `SELECT … ORDER BY id FOR NO KEY UPDATE` ตัวเดียวของการล็อกลูกค้าหลายแถว): `VerificationService.bind` ล็อกลูกค้าที่ผูก + ผู้ถือแถว link ของ LINE นั้น
   + ผู้ถือคอลัมน์ที่เป็น LINE นั้น ก่อนแตะแถว link/ห้อง (`lockCustomersForFinanceLineBind` — อ่านซ้ำใต้ล็อกจนชุดนิ่ง) · ปุ่ม/PATCH ล็อกลูกค้าก่อนอ่านสถานะ ·
   LIFF (`{ lineUserId }`) ล็อกผู้ถือแถว + ผู้ถือคอลัมน์เรียง id ก่อน UPDATE ⇒ ยืนยัน OTP พร้อมพนักงานยกเลิกผูกไม่ deadlock (เดิม bind ล็อก link/ห้องก่อนลูกค้า = 40P01 ·
   ปักที่ `finance-line-lock-order.db.spec.ts`) · **ทาง "ห้อง → ลูกค้า" เดิมที่ปรับให้ตรงลำดับนี้ (fix round 1 — review I-1 · ปักด้วยสามเคสท้าย spec เดียวกัน):**
   `RoomManagerService.linkCustomer` (ผูกห้องกับลูกค้าในกล่องข้อความ — ล็อกลูกค้าก่อน `lockCreditRoom`) · `RoomCreditService.completeAnalysis` (ผลวิเคราะห์สเตทเม้น
   จากแชทเสร็จ) · `ChatSalesDispositionService.record` (ทำเครื่องหมายแชทขายไม่สำเร็จ/เปิดใหม่ — เดิม `chat_rooms FOR UPDATE` → ลูกค้าตัวจริง `FOR UPDATE` ·
   ตอนนี้ลูกค้าตัวจริงผ่าน helper เดียว (`FOR NO KEY UPDATE` — ยังเรียงคำตัดสินของลูกค้าคนเดียวกันข้ามห้องและชนกับการรวมลูกค้า) ก่อนห้อง) — สองทางหลังใช้รูปเดียวกัน:
   อ่านลูกค้าของห้อง (ไม่ล็อก) → ล็อกลูกค้า → ล็อกห้อง → อ่านซ้ำ · ลูกค้าของห้องเปลี่ยนระหว่างนั้น = `RoomCustomerChangedError` (409 — ยังไม่เขียนอะไร) แล้วลองทั้งก้อนใหม่ ·
   เดิมทั้งสามทางล็อกห้องก่อน (`linkRoomCreditHistory` ล็อกลูกค้าตอนนำเข้าผลวิเคราะห์) จึงสวนกับ bind ลำดับใหม่ · **ตาข่าย:** `bind` · ปุ่มยกเลิกผูก · วิเคราะห์เสร็จ ·
   ทำเครื่องหมายแชท ลองทั้งทรานแซกชันใหม่ด้วย `runWithTransactionRetry` (`utils/transaction-retry.util.ts` — ตัวเดียว · 3 ครั้ง · managed ไม่ลองข้างใน) ·
   เงื่อนไขลองซ้ำเดียว `isLockOrderRetryable` (`finance-line-link.ts` — deadlock/serialization/ชน unique P2002 · ชุดลูกค้าของ bind ไม่นิ่ง · ลูกค้าของห้องเปลี่ยน) · ชุดลูกค้าของ bind
   อ่านซ้ำครบ 5 รอบแล้วยังไม่นิ่ง = Sentry warning (ไม่มี U-id/ข้อมูลลูกค้า) + `FinanceLineLockSetUnstableError` ให้ bind ลองใหม่ (M-2 — ไม่ไปต่อแบบล็อกไม่ครบ) ·
   ทางอื่นที่ล็อก `chat_rooms FOR UPDATE` (handoff · follow-up · service request/case · note mention · response cycle · ไฟล์สเตทเม้น) ไม่ล็อก/แก้แถวลูกค้าในทรานแซกชันเดียวกัน
   (insert ที่อ้าง FK ถือแค่ KEY SHARE ไม่ชน) · managed `AccessPartySourceService.room()` ไล่แล้ว: ไม่มีผู้เรียกที่ส่ง `lock=true` (ผู้เรียกเดียว `access-party-query-plan.ts` ไม่ล็อก)
   ⇒ ไม่มีวงจรกับ bind — ถ้าวันหน้าเปิดล็อกห้อง ต้องล็อกลูกค้าก่อนตามลำดับนี้ ·
   ผลข้างเคียงของ `FOR NO KEY UPDATE`: ทำเครื่องหมายแชทไม่รอ insert ที่อ้าง FK แล้ว ⇒ บันทึก "หลุด" พร้อมใบขายหน้าร้านที่กำลัง commit ได้ —
   สถานะที่คำนวณยังถูกเพราะ `chat-scoped-summary.ts` ตัด "หลุด" ทิ้งเมื่อมีการซื้อ ·
   ทางใหม่ที่แตะแถวลูกค้า + แถว link/ห้อง (รวม `lockCreditRoom`) ในทรานแซกชันเดียวกันต้องล็อกตามลำดับนี้ ·
   นำเข้าลูกค้า (`migration.service.ts`) ตัดคอลัมน์ `lineId` ทิ้ง + แถวเตือน `IMPORT_LINE_ID_IGNORED_MSG` ใน `errors` (แถวยังนำเข้า ไม่นับ failed) ·
   **ยกเลิกผูกมีทางเดียว `unlinkFinanceLine(tx, …)`** ในทรานแซกชันเดียวกับงานของผู้เรียก: `{ lineUserId }` (ลูกค้ากดใน LIFF — ล้างคอลัมน์บนทุกลูกค้าที่ถือ
   LINE นั้น รวมแถวที่ถูกลบ + ปิดแถวของ LINE นั้น) · `{ customerId }` (พนักงาน — ล้างคอลัมน์ + ปิดแถวของลูกค้าคนนั้น**เท่านั้น** ห้ามปิดตาม LINE: ค่าในคอลัมน์อาจเป็น
   U-id ที่พนักงานพิมพ์ซึ่งยืนยัน OTP ไว้กับลูกค้าอีกคน) · ไม่สลับ rich menu · writer ใหม่ของ `line_id_finance`/`customer_line_links` ต้องผ่าน OTP หรือ helper นี้ ·
   **ล้าง `chat_rooms.verified_at` ในทรานแซกชันเดียวกัน** (Task 24 M-8 — `clearFinanceRoomVerification`: ห้อง LINE การเงินของ LINE ที่หลุด + ของลูกค้าที่ไม่เหลือแถวที่ยังผูก ·
   Task 33: ตั้ง `chat_rooms.finance_line_unlinked_at` = เวลาเดียวกับแถว link ที่ปิด (ป้าย "ยกเลิกผูกแล้ว" ในอินบ็อกซ์ — ข้อ 11) · `bind` ล้างค่านี้เมื่อห้องกลับมายืนยัน ·
   `bind` เรียกตัวเดียวกันเมื่อชี้แถวของลูกค้าไป LINE ใหม่ (ห้องของ LINE เดิม) และเมื่อ LINE ย้ายมาจากลูกค้าอื่น (ห้องของลูกค้าเดิม) ⇒ แม่แบบ `verifiedOnly` หยุดส่งเข้าห้องนั้น)
7. **id_token ไม่อยู่ใน URL ที่ไหนอีก (Task 22 M-3)**: `LiffTokenGuard` อ่าน header `X-Liff-Id-Token` เท่านั้น (`?idToken=` ถูกถอด) · ลิงก์ดาวน์โหลด
   (สัญญา PDF / ใบเสร็จ / ใบเสร็จขายสด·ไฟแนนซ์นอก `sale-receipt` — CRM ก้อน 2) = เว็บกดแล้วเปิดแท็บเปล่าในจังหวะคลิก → `POST line-oa/liff/download-ticket` (header) → เปิด `…?dl=<ตั๋ว>`
   (`web lib/liff-download.ts` · `withLiffToken`/`getLiffIdToken` ถูกลบ) · ตั๋ว (`LiffDownloadTicketService`) เก็บในตาราง `chatbot_otp_requests` เดิม คีย์
   `liff-dl:<sha256>` แบบเดียวกับแถวนับเพดาน OTP (`hash` = `<ชนิด>|<id>|<LINE>` · cron ล้างแถวหมดอายุทุก 10 นาที · ไม่ต้อง migration · ใช้ข้าม instance ได้ —
   prod ไม่มี Redis) · ใช้ตั๋ว = `findUnique` แล้ว `deleteMany` ผู้ลบได้คนเดียว (ยิงพร้อมกันผ่านคำขอเดียว) แล้วเทียบอายุ/ชนิด/id — ไม่ตรง = เผาทิ้ง ·
   **เฉพาะ `GET` ใช้ตั๋ว** (Task 24 M-5 — Express ส่ง `HEAD` เข้า handler ของ `@Get`): `HEAD` = 405 `Allow: GET` ไม่แตะตั๋ว/DB/เอกสาร ตอบเหมือนกันทุกตั๋ว
   (ตอบ HEAD ให้ตรง GET ต้องตรวจตั๋ว ซึ่งทำได้ทางเดียวคือเผา — ห้ามเพิ่มทาง "แอบดูตั๋ว") · ปักผ่าน HTTP จริงที่ `liff-download.http.spec.ts` ·
   ตั๋ว (43 ตัว base64url) ถูกล้างใน Sentry ด้วยชื่อพารามิเตอร์ `dl` (ข้อ 3) · access manifest จัด GET สองเส้นเป็น `public` · การล้าง `?idToken=` ใน Sentry คงไว้สำหรับหน้าเว็บรุ่นเก่าที่ยังเปิดค้าง (ลิงก์จากหน้าเหล่านั้นได้ 401)
8. **ปุ่ม quick reply ที่ลูกค้ากดเอง (postback `TEMPLATE:` → `CannedResponseSenderService.send(…, staffId = null)`) เติมตัวแปรลูกค้า**
   (`{customerName}` `{customerPhone}` `{contractNumber}` `{amountDue}` `{dueDate}` `{installmentNo}`) **เฉพาะห้อง LINE ที่
   `findOtpVerifiedCustomerId(room.lineUserId) === room.customerId`** (Task 22 I-C) — ไม่ผ่าน = คำกลาง (`ลูกค้า` / `-`) · Facebook ไม่มีทางยืนยัน OTP ⇒ คำกลางเสมอ ·
   `{branchName}` (สาขาของพนักงานที่ดูแลห้อง) ไม่ใช่ข้อมูลลูกค้า เติมตามเดิม · พนักงานกดส่งเอง (`staffId` มีค่า) ใช้ลูกค้าของห้องตามเดิม (พนักงานเห็นห้องและตัดสินเอง) — **ยกเว้นห้อง `LINE_FINANCE`** ซึ่งใช้กติกาเดียวกับลูกค้ากดเอง (Task 24 round 3 · I-C ด้านล่าง)
9. **`customers.line_id_finance` ไม่ใช่หลักฐานตัวตน และไม่ใช่ปลายทางข้อความการเงิน** (Task 22 fix round 1 I-1 — คอลัมน์แยกจากแถว OTP ได้:
   ค่าที่พนักงาน/นำเข้าเขียนก่อน Task 22 · ลูกค้าที่กู้จากถังขยะ/ชุบ ghost · ค่าที่ค้างบนลูกค้าเดิมหลัง LINE นั้นไปยืนยัน OTP กับอีกคน):
   - **สิทธิ์** — หน้า LIFF การเงินทุกจุด (`liff-api.service.ts` — สัญญา · ประวัติชำระ · โปรไฟล์ · ลิงก์ชำระ · ยอดปิด/ปิดยอด · ใบเสร็จ · ความยินยอม ·
     การแจ้งเตือน · สิทธิ์ออกตั๋วดาวน์โหลด PDF ผ่าน `findCustomerByLineId`)
     และลิงก์ชำระ PaySolutions (`paysolutions-intent.service.ts` `createPaymentIntent` — สัญญาต้องเป็นของลูกค้าตามแถว) หาลูกค้าด้วย `findOtpVerifiedCustomerId`
     ตัวเดียว · ไม่มีแถว active = ไม่มีสิทธิ์ (fail closed) · `LiffTokenGuard` ยังปล่อยผ่าน LINE ที่ไม่มีแถว link (หน้า OTP ต้องเปิดได้) — ปลอดภัย**เพราะ** service
     ตัดสินจากแถว ⇒ endpoint LIFF ใหม่ห้ามอ่านคอลัมน์ · ยกเลิกผูกใน LIFF (`unlinkLineAccount`) ล้างตาม LINE ของผู้เรียกเท่านั้น (ค่าค้างที่ชี้ LINE ตัวเอง — ไม่ให้สิทธิ์ใคร)
   - **ผู้รับข้อความ** — ผู้ส่งข้อความ LINE การเงินทุกตัวอ่าน U-id จากแถว: `FINANCE_LINE_RECIPIENT_SELECT` (ใน select ของลูกค้า) + `financeLineRecipient(customer)`
     หรือ `findFinanceLineRecipient(prisma|tx, customerId)` (`otp-verified-customer.ts`) · คิวส่งกรองด้วย `lineLinks: { some: ACTIVE_FINANCE_LINK_WHERE }` ·
     ชุดปัจจุบัน: เตือนงวด/ค้างชำระ (`notification-reminder`) · `collections-notifier` · `notification-dispatch` (sendBulk) · `overdue` `dunning-engine` /
     `dunning-retry` / `bulk` · `payment-post-commit-hooks` · `paysolutions-webhook` · QR ของ `paysolutions-intent` · `mdm-auto` · เอกสารสัญญา
     (`contract-workflow` / `generated-documents` / `document-persistence`) · `credit-note-delivery` · `device-return-notify` (เลิกทางสำรองคอลัมน์) ·
     ด่านส่งใบเสร็จ (`receipt-issuance`) · `payment-link` / `payment-evidence` · `chat-commerce` (ช่อง LINE_FINANCE) — คอลัมน์ค้างแต่ไม่มีแถว = ไม่ส่ง (ไม่ไปผิดคน)
   - **ปุ่ม "ส่ง LINE" ของพนักงาน** (Task 24 RR-M2) ใช้เกณฑ์เดียวกับผู้ส่ง: API คืน `customer.hasVerifiedLine` (`withVerifiedFinanceLine` — มีแถว OTP ที่ยังผูก ·
     ตัด U-id ของแถวออกจากคำตอบ) ที่ `GET /overdue/queue` + `/overdue/contracts/:id/queue-row` · `GET /collections/session/mine` · `hasLine`/`withLine` ของ `promise-due-reminders` ⇒
     ปุ่มใน `ContractCard` / `Customer360Actions` / `FocusContractCard` · ตัวกรอง "ไม่มี LINE" · ตัวนับ LINE ของโหมดโฟกัส ไม่ดูคอลัมน์ ·
     ส่งไม่ได้เพราะไม่มีแถว (ณ ตอนส่ง) = 400 `LINE_FINANCE_NOT_VERIFIED_MESSAGE` (`POST /overdue/:id/send-line-adhoc` · ส่งซ้ำ dunning ช่อง LINE — บอกว่ายังไม่ยืนยัน OTP +
     ทางของลูกค้าเอง "เริ่มยืนยันตัวตน" เพราะไม่มีปุ่มพนักงานส่งลิงก์ยืนยัน) · ad-hoc ไม่พบสัญญา = 404 (ไม่ตอบ `{sent:0}` ที่หน้าเว็บแปลว่า "ลองใหม่" — fix round 1 M-4) ·
     ส่ง ad-hoc / `bulk/send-line` ใช้ขอบเขตเดียว `lineSendContractScope` (`overdue/line-send-scope.ts` — ย้ายออกจาก `bulk.service.ts` ใน Task 29 · แท็บ "แชท LINE"
     ของแผง 360 ใช้ตัวเดียวกันระดับลูกค้า `lineSendCustomerScope` ข้างล่าง) = ขอบเขตของหน้าจอที่ปุ่มอยู่: role ข้ามสาขา (`getBranchScope`) ทุกสัญญา ·
     นอกนั้น **สาขาตัวเอง** (คิวทวงถาม / `queue-row` / แบนเนอร์นัดครบกำหนด — fix round 1 M-3) **หรือ สัญญาที่ผู้ใช้มีงานรายวันวันนี้** (โหมดโฟกัส `GET /collections/session/mine`
     อ่านตามงานที่จ่าย ซึ่งจ่ายข้ามสาขาได้โดยตั้งใจ — round-robin · เติมขั้นต่ำจาก pool · ความสัมพันธ์เดิม · หยิบจาก pool · `DailyAssignment` ของ (ผู้ใช้, `collectionsSessionDay()`)
     ที่ไม่ถูกลบ — นิยาม "วันนี้" เดียวกับหน้าจอ · fix round 2 I-R1 · ผู้เขียน `date` (auto-assign) / pool / cron ล็อกงาน / สรุปรายวัน ใช้ฟังก์ชันเดียวกัน — round 3) ·
     ข้อควรรู้ของ `daily_assignments.date` (`@db.Date`): บนเครื่องที่ `TZ=Asia/Bangkok` Prisma เก็บวันที่แบบ UTC ของเที่ยงคืนไทย ⇒ วันไทย 31 ต.ค. ลงคอลัมน์เป็น
     `2026-10-30` (ยืนยันบนฐานทดสอบ local — `TZ=UTC` ได้ `2026-10-31`) · โค้ด JS อ่าน/เขียนตรงกันเอง แต่ SQL ดิบ/รายงานที่เทียบกับ `CURRENT_DATE` จะคลาดหนึ่งวัน ·
     นอกขอบเขต = 404 เหมือนไม่พบ · ไม่มีสาขาและไม่มีงาน = ไม่มีอะไร (ฝั่งส่ง fail closed —
     ต่างจากคิวฝั่งอ่านที่เขียน `branchId: userBranchId ?? undefined` ซึ่ง BM/SALES ไม่มีสาขา = ไม่กรอง/fail open) ·
      คอลัมน์ `lineIdFinance` ในคำตอบเหลือไว้แสดงผลเท่านั้น — **ห้ามใช้ตัดสินว่าส่งได้** · แผง 360 ของคิวทวงถาม: ป้าย "LINE (งานการเงิน)" · แท็บ "แชท LINE" ·
      ช่องพิมพ์ในแท็บ (`LineChatPanel` `canSend`) ใช้ `hasVerifiedLine` (Task 27 — ยังไม่ยืนยัน = ไม่มีแท็บ · ช่องพิมพ์ถูกแทนด้วยข้อความวิธีผูกเอง)
   - **ทางส่งข้อความถึงลูกค้าที่เลือกปลายทางจาก `customerId` ต้องเลือกจากแถว OTP ที่ยังผูก — ห้ามเลือก "ห้อง LINE ล่าสุดของลูกค้า"** (Task 24 fix round 1 I-1):
     ห้องของ LINE ที่ลูกค้ายกเลิกแล้วยังถือ `customerId` เดิม (ข้อ 6 ล้างแค่ `verified_at`) ⇒ ผู้ถือ LINE เก่าที่ทักมาล่าสุดจะได้ข้อความของพนักงาน (ยอดหนี้ ฯลฯ) ·
     แท็บ "แชท LINE" ในแผง 360 **ส่งข้อความได้** (`POST /staff-chat/customer/:customerId/messages` → `RoomManagerService.sendCustomerMessage`): ส่งเฉพาะห้อง
     `LINE_FINANCE` ของ `findFinanceLineRecipient` · ไม่มีแถว = 400 `LINE_FINANCE_NOT_VERIFIED_MESSAGE` · มีแต่ห้อง LINE ร้าน = 400 `LINE_SHOP_STAFF_SEND_DISABLED_MESSAGE`
     (ไม่ส่งทาง LINE ร้านจนกว่าฝั่งร้านมี OTP) · ยืนยันแล้วแต่ยังไม่เคยทัก = "รอลูกค้าทักก่อน" (ไม่ถอยไปห้องอื่น) · ประวัติแชท (`GET` เส้นเดียวกัน):
     **มีแถว** = ห้องของ LINE นั้นเท่านั้น (ยังไม่มีห้อง = ว่าง `roomId: null` — ไม่ถอยไปห้องของ LINE อื่น · fix round 2 m-1) · **ไม่มีแถว** = ห้อง LINE ล่าสุดตามเดิม อ่านอย่างเดียว ·
      เงื่อนไขเปิดแท็บ/ช่องพิมพ์ฝั่งเว็บใช้ `hasVerifiedLine` แล้ว (Task 27 — API ปฏิเสธอยู่แล้วไม่ว่าเว็บจะเปิดไหม) ·
     **ขอบเขตสาขา (Task 29 #3 — เจ้าของตัดสิน 31 ต.ค.): `GET` และ `POST` ใช้กติกาเดียวกับปุ่ม "ส่ง LINE"** — `RoomManagerService.assertCustomerLineChatScope` →
     `lineSendCustomerScope(actor)` (ประกอบจาก `lineSendContractScope` ไม่มีกติกาชุดที่สอง): role ข้ามสาขาเห็นทุกลูกค้า (รวมผู้สนใจที่ไม่มีสัญญา) · นอกนั้นเฉพาะลูกค้าที่มีสัญญา
     (ไม่ถูกลบ) ในสาขาตัวเอง **หรือ** ผู้ใช้มีงานรายวันวันนี้ (`collectionsSessionDay`) ของสัญญาใดของลูกค้า · ไม่มีสาขาและไม่มีงาน = ไม่มีอะไร · นอกขอบเขต/ไม่พบลูกค้า = 404
     `ไม่พบลูกค้า` ทั้งอ่านและส่ง (ตรวจก่อนอย่างอื่น — ปักที่ `room-manager.customer-scope.db.spec.ts`) · controller ส่ง `req.user` (id/role/branchId) ทั้งก้อน ·
     ยกเลิกผูก LINE ไม่ใช้ขอบเขตนี้ (เจ้าของตัดสิน) · ฝั่งเว็บ (`useLineChatPanel`) ยังไม่มีข้อความเฉพาะสำหรับ 404 — ผู้ใช้ที่คิวฝั่งอ่านไม่กรองสาขา
     (BM/SALES ไม่มีสาขา) อาจเห็นลูกค้าที่แท็บแชทตอบ 404 · สำเนาข้อความที่ระบบบันทึกลงห้อง (`payment-link` · แม่แบบ Flex ของ `notification-dispatch`)
     ลงห้องของ**ผู้รับจริง** `{ lineUserId: <LINE ที่ push ถึง>, channel }` (fix round 2 m-2 — เดิม "ห้องการเงินล่าสุดของลูกค้า" ⇒ บิลของลูกค้าไปโผล่ในห้องของ LINE เก่า)
   - **ฟอร์มลูกค้า** (Task 27): `GET /customers/:id` (+ `/:id/detail`) คืน `financeLine: { verified, linkedAt }` (`withFinanceLineStatus` + `FINANCE_LINE_STATUS_SELECT` —
     แถวเดียวกับผู้ส่ง ไม่มี U-id · managed projection เปิดฟิลด์นี้) ⇒ ฟอร์มแก้ไขแสดงแถวสถานะ (ยืนยัน OTP แล้ว + วันที่ผูก + ปุ่ม "ยกเลิกการผูก" / ยังไม่ได้ผูก + วิธีผูกเอง) ·
     ฟอร์มสร้างแสดงหมายเหตุ · ไม่มีช่องพิมพ์ LINE การเงินบนเว็บอีก
   - **ผู้อ่านคอลัมน์ที่เหลือ** ถูกปักด้วย `line-oa/services/line-id-finance-readers.spec.ts` (allow-list พร้อมเหตุผล — แสดงผล/รายงาน/ล้างค่า/ข้ามสัญญาใน test-pack ·
     ไม่ตัดสินสิทธิ์ ไม่เป็นปลายทาง) · ไฟล์ใหม่ใต้ `apps/api/src` ทั้งหมด (รวม `src/cli` — Task 24 RR-M1) ที่อ้าง `lineIdFinance` หรือชื่อคอลัมน์ดิบ `line_id_finance`
     (raw SQL) = เทสแดง — ใช้แถว OTP หรือเพิ่มในรายการพร้อมเหตุผลในรีวิว · test-pack (`seed-test-pack` โหมดเดินเรื่อง) ข้ามสัญญาที่ลูกค้ามีแถว OTP ที่ยังผูก **หรือ**
     คอลัมน์ไม่ว่าง (`MAY_RECEIVE_FINANCE_LINE_WHERE` — ไม่ยิง LINE ถึงลูกค้าจริง)
   - **ผูกใหม่ล้างค่าเดิม** — `bind` (`verification.service.ts`) ล้าง U-id นี้ออกจาก `line_id_finance` ของลูกค้าคนอื่นทุกคน (รวมแถวที่ถูกลบ) ในทรานแซกชันเดียวกับการผูก
   - ห้องแชท LINE การเงินใหม่ไม่จับคู่ลูกค้าด้วยคอลัมน์ (`chat-prospect.service.ts` `findExistingCustomerId`: ห้องเดิมของ LINE เดียวกัน → แถว link ที่ยังผูก →
     ไม่พบ = สร้างผู้สนใจใหม่ · คอลัมน์ใช้เฉพาะ `line_id_shop` ของห้อง LINE ร้าน)

10. **ความยินยอมเป็นส่วนหนึ่งของการผูก LINE การเงิน — แบบบังคับ** (Task 33 · mockup C1–C3 ที่เจ้าของอนุมัติ · canvas cRecord):
    หน้า `/liff/finance-verify` ขั้น 1 ติ๊ก "ยินยอมให้บริษัทส่งแจ้งเตือนค่างวด ใบเสร็จ และข้อมูลสัญญาทาง LINE" (จำเป็น — ไม่ติ๊ก = ปุ่ม "ส่งรหัส OTP" disabled จริง + เหตุผล**เหนือ**ปุ่มตาม mockup C1 ·
    ลิงก์ `/privacy`) ติดไปกับขั้น OTP (ช่องติ๊กถูกล็อกระหว่างรอคำตอบของ "ส่งรหัส OTP" · ยืนยันส่ง**ค่าที่ติ๊กอยู่จริง** ไม่ใช่ true ตายตัว — fix round 1 M1) · **ฝั่ง server ไม่เชื่อหน้าเว็บ**: `POST chatbot/finance/liff/verify-otp` บังคับ `consent === true` ที่ DTO (`@Equals(true)` บนช่องชนิด
    `unknown` — ValidationPipe กลางเปิด `enableImplicitConversion` ถ้าประกาศเป็น boolean สตริง `"false"` จะกลายเป็น true) · ไม่มี/false/ค่าอื่น = 400
    `LINE_FINANCE_CONSENT_REQUIRED_MESSAGE` (บอกหน้ารุ่นเก่าให้ปิดแล้วเปิดลิงก์ใหม่จากแชท — ทั้งการ์ด "เริ่มยืนยันตัวตน" ของแชทน้องเบส และพิมพ์ "ลงทะเบียน" ในแชท
    LINE ร้าน (fix round 1 M6 · ระบบไม่มี ID/ลิงก์เพิ่มเพื่อน OA การเงิน จึงไม่ชวนเพิ่มเพื่อน)) **ก่อนแตะ service** (ไม่กิน attempt) · `VerificationService.verifyOtp`
    ตรวจซ้ำ (fail closed) · บันทึก `pdpa_consents` GRANTED (`pdpa/line-finance-consent.ts` `recordLineFinanceConsentInTx` — ข้อความ/วัตถุประสงค์
    `LINE_FINANCE_CONSENT_PURPOSE`/เวอร์ชัน `LINE_FINANCE_CONSENT_VERSION` · IP + user agent เป็นหลักฐาน · `capturedById` ว่าง) **ในทรานแซกชันเดียวกับการผูก** (ท้าย `bindInTx`
    หลังล็อกแถวลูกค้า — ลำดับล็อก ลูกค้า → link → ห้อง ของข้อ 6 คงเดิม · insert อ้าง FK ไม่ล็อกตารางอื่น) · รหัสผิด/หมดอายุ/ล็อก/409 ผูกไม่ได้ = ไม่บันทึกอะไร ·
    **ครั้งเดียวต่อลูกค้าต่อเวอร์ชันข้อความ** (fix round 1 M2): มีแถว GRANTED ที่ยังมีผล (`deletedAt` ว่าง) ของวัตถุประสงค์ + `LINE_FINANCE_CONSENT_VERSION` นี้อยู่แล้ว = ใช้แถวเดิม
    (เปลี่ยนข้อความ = เปลี่ยนเวอร์ชัน ⇒ ผูกครั้งถัดไปได้แถวของฉบับใหม่) (อ่านภายใต้ล็อกแถวลูกค้า · ทรานแซกชันที่ `runWithTransactionRetry` ลองใหม่อ่านใหม่ — ไม่ซ้ำ) ·
    ถูกเพิกถอนแล้วผูก + ยินยอมใหม่ = แถวใหม่ · test-mode bypass ใช้ทางเดียวกัน · คำตอบคืน `consentRecordedAt` (หน้า C3 "บันทึกความยินยอมแล้ว เมื่อ …" —
    API รุ่นเก่าไม่ส่ง = หน้าไม่แสดงกล่องนี้) · ผู้ตรวจความยินยอมเดิมนับแถวนี้ (ปักที่ `verification-consent.db.spec.ts`): รอบเตือนค่างวด/ค้างชำระ
    (`ensurePdpaConsentOrLogSkip` — `notifications/pdpa-consent-gate.ts` · ตั้งแต่ Task 34 ใช้ร่วมกับการ์ดลิงก์ชำระอัตโนมัติ A6 · บอทเตือน/ทวง ·
    ทาง Flex ของแม่แบบขั้นทวง `dunning.*` (ระบบส่งเอง + พนักงานกดส่ง — ข้อยกเว้นส่งด้วยมือมีแค่ช่วงผ่อนผัน 7 วัน ไม่ใช่ PDPA) ซึ่งเดิมไม่มีด่าน —
    **แจ้งล็อก `mdm.lock_notice` ยังไม่มีด่านความยินยอมโดยตั้งใจ** (ห้ามแตะเรื่อง MDM) · ปุ่ม "ส่งลิงก์ชำระ" ใน inbox (`POST /line-oa/payment-flex` —
    การ์ดเตือนค่างวด/แจ้งค้างชำระที่พนักงานกดส่ง) ถาม `hasActivePdpaConsent` ตัวเดียวกัน ไม่มี = 400 ข้อความ `NOT_SENT_REASON_TEXT.NO_CONSENT` ก่อนสร้างลิงก์)
    และ `PDPAService.hasActiveConsent` (compliance · collections-notifier · line-flex-builder) — นิยาม "มีความยินยอม" ที่เดียว `pdpa/active-consent.ts` ⇒ ลูกค้าเก่าที่ไม่มี
    ความยินยอมเดิมแต่ผูกผ่าน OTP + ยินยอม ได้รับแจ้งเตือน · `/liff/contract` ไม่ถามความยินยอม `chat_consent` ซ้ำกับลูกค้าที่มีแถวนี้ (`LiffApiService.getConsentStatus`
    นับ `GRANTED_LINE_FINANCE_CONSENT_WHERE` ทุกเวอร์ชัน · ไม่แตะธง `chat_consent` — fix round 1 คำตัดสินเจ้าของข้อ 30) และโมดัลนั้นบอกทางถอนที่มีจริงชุดเดียวกับ C3
    (`pages/liff/liff-contact.ts` — เดิมอ้าง "หน้าโปรไฟล์" ซึ่งไม่มี) ·
    **deploy (fix round 1 M4): API + migration ก่อนหรือพร้อมเว็บ 26.10.75 — CI ไม่บังคับลำดับนี้** (`.github/workflows/deploy-gcp.yml` `deploy-web` needs แค่
    `[lint-and-test, build-web]` ไม่รอ `deploy-api` ที่รอ `migrate-db`) ⇒ คนกด deploy ต้องดูให้ API ขึ้นครบก่อน หรือ deploy เว็บตามหลัง · เว็บใหม่ + API เก่า = ผูกได้แต่ไม่บันทึก
    ความยินยอม (whitelist ตัดช่องทิ้ง · หน้าไม่โชว์กล่องวันที่ แต่ขั้น C2 บอกไปแล้วว่า "ระบบจะบันทึก…" และลูกค้าคนนั้นติ๊กใหม่ไม่ได้จนกว่าจะยกเลิกผูก) ·
    API ใหม่ + หน้า LIFF เก่า = 400 ข้อความข้างบน (ลูกค้าเปิดหน้าใหม่ · `index.html` no-cache)
11. **สถานะ LINE การเงินของห้องในอินบ็อกซ์คำนวณฝั่ง server — ไม่ส่ง U-id** (Task 33 · mockup A1–A4): `GET /staff-chat/rooms` (ทั้งสองทางของ `listRooms`) และ
    `GET /staff-chat/rooms/:id` คืน `financeLineStatus: { verified, unlinkedAt } | null` (`RoomManagerService.attachFinanceLineStatus` → `findFinanceLineRoomStatuses`
    ใน `otp-verified-customer.ts` — สอง query ต่อหน้า) · `verified` = **กติกาเดียว** `findOtpVerifiedRoomCustomerId` (แถว `VERIFIED_FINANCE_LINK_WHERE` ของ LINE ห้องนี้เป็นของ
    ลูกค้าของห้อง — ย้ายมาจาก `CannedResponseSenderService` ซึ่งเรียกตัวเดียวกันแล้ว ⇒ ป้าย "ยืนยัน OTP แล้ว" ตรงกับห้องที่ข้อความสำเร็จรูปเติมตัวแปรลูกค้า) ·
    ไม่ verified + `unlinkedAt` = ห้องเคยยืนยันแล้วหลุด → ป้าย "ยกเลิกผูกแล้ว" (รายชื่อแชท ป้ายแรก · หัวห้อง + คำอธิบายหนึ่งบรรทัด · บรรทัดเตือนเหนือกรอบพิมพ์ —
    ไม่บล็อกการพิมพ์/ส่ง) · วันที่ = `chat_rooms.finance_line_unlinked_at` (ข้อ 6 — ครอบลูกค้าเปลี่ยน LINE ซึ่งแถว link ถูกชี้ไป LINE ใหม่ ประวัติของ LINE เก่าหาย)
    แล้วถอยไปแถว link ที่ปิดของคู่ (LINE, ลูกค้าของห้อง) เดียวกัน (ห้องที่หลุดก่อน migration `20261109000000`) · `RoomManagerService.linkCustomer` เปลี่ยนลูกค้าของห้อง = ล้างค่านี้
    ในทรานแซกชันเดิม (fix round 1 M3 — ไม่งั้นบอก "ยกเลิกผูกกับ [ลูกค้าใหม่]") · **ไม่ verified ไม่มีวันที่ = พนักงานผูกห้องกับลูกค้าจริงแต่ LINE นี้ไม่เคยยืนยัน OTP → ป้าย
    "ยังไม่ยืนยันตัวตน"** (fix round 1 — mockup A4 · คำตัดสินเจ้าของข้อ 28: สามจุดเดียวกับ A2 · คำอธิบาย "ห้องนี้ผูกกับ … โดยพนักงาน แต่ LINE นี้ยังไม่เคยยืนยันตัวตนด้วยรหัส OTP —
    คนที่คุยในห้องนี้อาจไม่ใช่ลูกค้าคนนี้" · บรรทัดเตือน/ข้อความแนะนำชุดเดิม) · **ห้องที่ไม่มีลูกค้าจริง = null ไม่มีป้าย**: ไม่มีลูกค้า · ช่องอื่น · เจ้าของถูกลบ (Ruling R23) ·
    ผู้สนใจอัตโนมัติที่ระบบสร้างจากห้องเอง (`isLivePlaceholder` — ไม่ใช่การผูกของพนักงาน) · คอลัมน์ภายในถูกตัดออกจากคำตอบ · หัวห้องมือถือแสดงป้ายทั้งสามสถานะข้างชื่อ
    (คำตัดสินเจ้าของข้อ 31 · fix round 2: ชื่อปุ่มตัวตนบนมือถือ = "ข้อมูลลูกค้า [ชื่อ] · [สถานะ]" (`financeLineRoomLabel`) เพราะ `aria-label` ทับเนื้อหาข้างใน ·
    จอแคบ (คอนเทนเนอร์ห้องแชท < 28rem) ป้ายเหลือไอคอน คำเป็น sr-only ชื่อลูกค้ามี `min-w` — ยังไม่ได้ดูบนเครื่องจริง) ·
    หน้าต่าง "ข้อมูลลูกค้า" ของอินบ็อกซ์ (`Customer360Panel`) แสดงแถว "LINE น้องเบส (การเงิน)" จาก `financeLine` ของ `GET /customers/:id` (ชุดเดียวกับฟอร์มแก้ไข — ข้อ 9) แทน
    U-id ดิบ แสดงเสมอแม้ยังไม่ผูก · **ที่ยังส่งถึงหน้าเว็บ (ไม่ได้แตะ):** `lineUserId` ของห้องเอง (ฟิลด์เดิมของ room payload — หน้าเว็บใช้เป็นชื่อสำรองเมื่อไม่มีชื่อ) และคอลัมน์
    `lineIdFinance` ของ `GET /customers/:id` (อินบ็อกซ์เลิกแสดงแล้ว — ผู้อ่านอื่นดูหัวข้อ I3)

**ข้อยกเว้นที่ยังเหลือ (รู้ตัว — ยังไม่ได้ปิด อย่าอ่านกติกาข้างบนว่า "ปิดหมดแล้ว"):**
- **I3 — ปิดในโค้ดแล้ว (Task 22 กติกาข้อ 6 + fix round 1 กติกาข้อ 9) · ที่ยังเหลือ (ส่วนใหญ่เป็นเรื่องการแสดงผล):** (ก) ค่า `line_id_finance` ที่พนักงาน/นำเข้า
  เขียนไว้**ก่อน deploy Task 22** ยังอยู่ — ไม่ให้สิทธิ์ LIFF/ลิงก์ชำระ และไม่เป็นปลายทางข้อความแล้ว (ข้อ 9) แต่ยังแสดงที่ ~~แผง 360 ของอินบ็อกซ์
  (`CustomerInfoRow` "LINE ID (Finance / น้องเบส)")~~ (**ปิดแล้ว Task 33** — แถวสถานะจาก `financeLine` ข้อ 11) · คอลัมน์รายงานลูกหนี้ · ช่อง `{customer_line_id}` ในเอกสารสัญญา ·
  `GET /customers/:id` ยังคืนคอลัมน์ `lineIdFinance` คู่กับ `financeLine` (staff-only · ฟอร์ม/แผงข้างไม่ใช้แล้ว — ตัดออกได้เมื่ออินบ็อกซ์เลิกใช้)
  ⇒ พนักงานอาจเห็นว่าลูกค้า "มี LINE" ทั้งที่ข้อความไม่ถูกส่ง (ปุ่ม "ส่ง LINE" · ตัวกรอง "ไม่มี LINE" · ตัวนับ LINE ของโหมดโฟกัส · แบนเนอร์นัดครบกำหนด —
  Task 24 RR-M2 · ป้าย/แท็บ/ช่องพิมพ์ของแผง 360 คิวทวงถาม + ฟอร์มแก้ไขลูกค้า + ป้ายแผงข้างหน้าลูกค้า (`CustomerSidePanel`) — Task 27 ใช้แถว OTP แล้ว · ข้อ 9) · **กวาดหนึ่งครั้งก่อนเปิด LIFF ให้ลูกค้า (1 ธ.ค.)**
  ด้วย SQL อ่านอย่างเดียวด้านล่าง (รันบน prod ได้ตอนนี้เพื่อรู้ขนาด) แล้วล้างทีละแถว: **ฟอร์มล้างค่าค้างไม่ได้แล้ว** (Task 27 — คอลัมน์ค้างที่ไม่มีแถวหนุนแสดงเป็น
  "ยังไม่ได้ผูก LINE" ไม่มีปุ่ม) ⇒ `POST /customers/:id/finance-line/unlink` ด้วยบัญชี OWNER/BM (ล้างคอลัมน์แม้ไม่มีแถว + audit `CUSTOMER_FINANCE_LINE_UNLINKED` ·
  มีหรือไม่มีสัญญาก็ได้ · ตั้งแต่ Task 29 `PATCH /customers/:id {"lineIdFinance": null}` ได้ผลเดียวกันทุกอย่าง รวม audit) · แถวที่ถูกลบ (`deleted = true`): ล้างหลังกู้จากถังขยะ
  (ถังขยะเตือน "เคยผูก LINE" อยู่แล้ว) — `bind` ของ LINE เดียวกันก็ล้างให้เอง (ข้อ 9) · (ข) ~~ให้ LIFF การเงินอนุญาตจากแถว link~~ — ทำแล้ว (ข้อ 9) ·
  (ค) `line_id_shop` ยังเขียนได้จากฟอร์มพนักงาน/บอทขาย (ไม่มีทาง OTP ฝั่งร้าน — คงไว้) · ไม่ใช่หลักฐานตัวตนแล้ว (ข้อ 1) แต่ยังเป็นปลายทาง push ฝั่งร้าน

  ```sql
  -- (ค-1) คอลัมน์ที่ไม่มีแถว OTP ของ (ลูกค้าคนนี้, LINE นี้) หนุน — รวมแถวที่ถูกลบ (กู้จากถังขยะ/ชุบ ghost ได้)
  --   link_owner ไม่ว่าง = LINE นี้ยืนยัน OTP กับลูกค้า "คนอื่น" (ก่อน fix round 1 เห็นข้อมูลแถวนี้ผ่าน LIFF ได้) ⇒ ล้างก่อน
  --   looks_like_sub = รูปแบบ LINE userId จริง (U + 32 hex) — ค่าที่ไม่ใช่รูปนี้ไม่มีทางตรง `sub` ของ LIFF
  SELECT c.id, c.deleted_at IS NOT NULL AS deleted, c.updated_at,
         c.line_id_finance ~ '^U[0-9a-f]{32}$' AS looks_like_sub,
         l.customer_id AS link_owner,
         (SELECT count(*) FROM contracts k WHERE k.customer_id = c.id AND k.deleted_at IS NULL) AS contracts
  FROM customers c
  LEFT JOIN customer_line_links l
    ON l.line_user_id = c.line_id_finance AND l.channel = 'FINANCE'
   AND l.unlinked_at IS NULL AND l.deleted_at IS NULL
  WHERE NULLIF(btrim(c.line_id_finance), '') IS NOT NULL
    AND l.customer_id IS DISTINCT FROM c.id
  ORDER BY (l.customer_id IS NOT NULL) DESC, deleted, c.updated_at DESC;

  -- (ค-2) U-id เดียวกันบนลูกค้าที่ยังไม่ถูกลบมากกว่า 1 คน
  SELECT line_id_finance, array_agg(id ORDER BY updated_at) AS customer_ids
  FROM customers
  WHERE deleted_at IS NULL AND NULLIF(btrim(line_id_finance), '') IS NOT NULL
  GROUP BY line_id_finance HAVING count(*) > 1;
  ```

- **I4 — ปิดแล้ว (Task 22 · แทนด้วยปุ่มใน Task 27 · PATCH ล้างช่องใช้แกนเดียวกับปุ่มตั้งแต่ Task 29)**: OWNER/BM ยกเลิกผูกด้วยปุ่ม "ยกเลิกการผูก" ในแถวสถานะ "LINE น้องเบส (การเงิน)" ของฟอร์มแก้ไขลูกค้าทั้งสองที่
  (หน้าลูกค้า › แก้ไข `EditCustomerDialog` · หน้าสัญญา › แก้ไขข้อมูลลูกค้า `CustomerEditModal` — สิทธิ์ส่งมาจาก `canEdit`/`canEditMaster` ของหน้าที่เปิดฟอร์ม) →
  หน้าต่างยืนยัน → `POST /customers/:id/finance-line/unlink` ทันที (ไม่ต้องบันทึกฟอร์ม) ⇒ ลูกค้ายืนยัน OTP ด้วย LINE ใหม่ได้ ไม่ติด 409 ·
  ฟอร์มไม่ส่ง `lineIdFinance` อีกเลย ⇒ บันทึกฟอร์ม (รวมทางสำรองที่โหลดฉบับเต็มไม่ได้ — M-2) ยกเลิกผูกไม่ได้ · ทางสำรองไม่แสดงแถวสถานะ (ไม่รู้สถานะ = ไม่เดา)
- **OA ร้าน — หน้า LIFF ประกัน/หลังการขายปิดแล้ว (Task 22 ทางเลือก ก · ข้อ 1) · ที่ยังเหลือก่อนเชื่อมกับ prod**: ข้อความ push ฝั่งร้าน (ใบเสร็จขายสด,
  ประกัน, ออเดอร์ออนไลน์, PaySolutions, หลังการขาย, แคมเปญ) ยังส่งไป `line_id_shop` ⇒ ลูกค้าที่ยืนยัน OTP แล้วแต่ไม่มีค่านี้ไม่ได้รับ push ฝั่งร้าน
  (ไม่รั่ว — แค่ไม่ได้รับ) และค่าที่พนักงานพิมพ์เป็นปลายทางที่ไม่ผ่าน OTP · ป้าย "ผูก LINE ร้านแล้ว" บนหน้าลูกค้า (`LineLinkInvite`) ยังดู `lineIdShop` ·
  แถวสำรองของหน้า LIFF (`line_id_shop` ที่แก้ล่าสุดก่อน cutoff — ชุดจำกัด ไม่โตขึ้น) ตรวจ/ล้างก่อนเชื่อม:

  ```sql
  -- คอลัมน์เก็บ UTC: '2026-10-30 17:00:00' = 31 ต.ค. 00:00 เวลาไทย (LEGACY_SHOP_LINE_ID_CUTOFF)
  -- ตัดแถวที่ LINE เดียวกันยืนยัน OTP แล้ว — หน้า LIFF ใช้แถว OTP ก่อน ไม่ได้พึ่งทางสำรอง (fix round 1 M-7)
  SELECT id FROM customers
  WHERE line_id_shop IS NOT NULL AND deleted_at IS NULL AND updated_at < '2026-10-30 17:00:00'
    AND NOT EXISTS (SELECT 1 FROM customer_line_links l
      WHERE l.line_user_id = customers.line_id_shop AND l.channel = 'FINANCE'
        AND l.unlinked_at IS NULL AND l.deleted_at IS NULL);
  ```

- **I-A Login CSRF — ปิดในโค้ดแล้ว (Task 21, 2026-10-31 · กติกาข้อ 3) · ที่ยังเหลือ:** (ก) **ยังไม่ได้ทดสอบบนเครื่องจริง** — ก่อนเปิด LIFF ให้ลูกค้า (1 ธ.ค.)
  ต้องผ่านครบ 4 แบบ (แอป LINE iOS · แอป LINE Android · Safari · Chrome): เปิดลิงก์ยืนยันตัวตนจากแชท → ล็อกอิน → หน้า OTP แสดงชื่อ/รูป LINE ของตัวเอง ·
  เปิดลิงก์หน้าเว็บที่ฝัง `#id_token=` ของบัญชีอื่น → ไม่ขึ้นชื่อนั้น ได้ล็อกอินเป็นบัญชีตัวเอง · ลิงก์ authorize รุ่นเก่า → ได้หน้า OTP (ล็อกอินเพิ่มหนึ่งรอบ) ·
  ไปหน้า LIFF อื่น/รีเฟรชในแท็บเดิมไม่ต้องล็อกอินซ้ำ · `/liff/contract` ใน LIFF จริง (liff.line.me) ไม่ผ่านทางนี้และต้องทำงานเหมือนเดิม ·
  กดดาวน์โหลดสัญญา PDF / ใบเสร็จในแอป LINE (iOS · Android) ได้ไฟล์ในครั้งแรก — `HEAD` ไม่เผาตั๋วแล้ว (Task 24 M-5 · ข้อ 7) ⇒ ถ้ายังได้ 401 = ตัว preview/prefetch
  ยิง **`GET`** ก่อน (แยกจากแท็บจริงไม่ได้ด้วยเมธอด — ต้องดู header เช่น `Sec-Purpose`/`Purpose: prefetch` ก่อนแก้ ห้ามเดา) ·
  ใน **Sentry** event ของ `/line-login/verify` (503 และ transaction ที่ถูก sample) ไม่มี `idToken`/`nonce` และไม่มี token ใน header/`?idToken=` (ข) ล็อกอินที่ข้ามบริบทกลางทาง (เปิดจากเบราว์เซอร์ภายนอก →
  สลับไปแอป LINE → กลับมาเปิด callback ในแท็บ/เบราว์เซอร์อื่น) **fail closed**: แท็บใหม่ไม่มี nonce ⇒ ทิ้ง token แล้วเริ่มล็อกอินใหม่ในแท็บนั้น (ผู้ใช้อาจต้องกดล็อกอิน
  LINE อีกครั้ง) — ไม่รั่ว แต่ UX อาจวนถ้าระบบเปิดแท็บใหม่ทุกครั้ง (ตรวจในข้อ ก) (ค) เบราว์เซอร์ที่ปิด storage (เช่น Safari "Block All Cookies") ล็อกอินนอก LIFF
  ไม่ได้ — หน้าจอบอกให้เปิดในแอป LINE (ง) ยังไม่มี SMS แจ้งเบอร์ลูกค้าหลังผูก LINE สำเร็จ (มาตรการตรวจจับเสริมที่รีวิวเสนอ — ใช้กับ I3 ได้ด้วย)
  (จ) deploy: เว็บ (26.10.70) กับ API ต้องขึ้นพร้อมกัน — เว็บรุ่นเก่ากับ API ใหม่ = ล็อกอินนอก LIFF ล้ม ("ข้อมูลเข้าสู่ระบบ LINE ไม่ครบ") จนเว็บใหม่ขึ้น ·
  เว็บใหม่กับ API เก่า = verify 404 → "ยืนยันการเข้าสู่ระบบ LINE ไม่ได้ในขณะนี้" (ไม่รั่วทั้งสองแบบ)
  (ฉ) ของเดิมที่ยังไม่แก้ (M-2): session cache ของหน้า LIFF เก็บ id_token ใน sessionStorage (`bcp_liff_session_v1` — กติกา "ห้ามเก็บ token
  ใน sessionStorage" ข้างบนหมายถึง access token ของพนักงาน) · ~~M-3 ลิงก์ดาวน์โหลดใส่ id_token ใน `?idToken=`~~ — **ปิดแล้ว (Task 22 · ข้อ 7)** ·
  deploy Task 22: เว็บ (26.10.71) กับ API ขึ้นพร้อมกัน — เว็บรุ่นเก่ากับ API ใหม่ = ปุ่มดาวน์โหลดได้ 401 (ไม่มีตั๋ว) จนเว็บใหม่ขึ้น
- **I-C — ปิดแล้ว (Task 22 · ข้อ 8) · ที่ยังเหลือ:** ด่าน `verifiedOnly` ของแม่แบบดู `chat_rooms.verified_at` — ห้อง LINE การเงินได้ค่านี้จากแถว OTP ที่ยังผูกเท่านั้น
  (`bind` · `ChatRoomService.linkRoomToCustomer` หลัง `isLinked` · สร้างห้องใหม่ของ LINE ที่มีแถวยังผูก) และ**ถูกล้างเมื่อยกเลิกผูก/ย้าย LINE** (Task 24 M-8 · ข้อ 6) ·
  "แถวยังผูก" = เกณฑ์เดียว `VERIFIED_FINANCE_LINK_WHERE` (`otp-verified-customer.ts` — FINANCE · unlinked/deleted ว่าง · ลูกค้าไม่ถูกลบ) ใช้ทั้ง `findOtpVerifiedCustomerId` ·
  `isLinked` · `ChatRoomService.getOrCreate` · `RoomManagerService.getOrCreateRoom` ช่อง FINANCE (fix round 1 M-1/M-2) ·
  **ช่อง SHOP ของ `RoomManagerService.getOrCreateRoom` ยังรับแถว link ทุกสถานะ** (TODO ในโค้ด — วันนี้ไม่มีผู้เขียนแถวช่อง SHOP · ต้องใช้เกณฑ์เดียวกันเมื่อเชื่อม OA ร้านพร้อม OTP ฝั่งร้าน) ·
  `findExistingCustomerId` (chat-prospects) ใช้ค่าคงที่เดียวกัน · เตือนงวดอัตโนมัติ (`AutoTriggerService`) อ่านผู้รับด้วย `FINANCE_LINE_RECIPIENT_SELECT` (fix round 2 m-5) ·
  **ห้องของ LINE ที่ลูกค้ายกเลิกแล้วยังถือ `customerId` เดิม** (ข้อ 6 ล้างแค่ `verified_at`) ⇒ ในกล่องข้อความรวม (`/inbox` — ส่งตามห้อง `rooms/:id/messages`) ห้องนั้นยังขึ้นเป็นของลูกค้า
  และลิงก์แชทในรายชื่อลูกค้าพาไปห้องใหม่สุด: **ข้อความที่พนักงานพิมพ์ในห้องนั้นถึงผู้ถือ LINE เก่า** (และข้อความสำเร็จรูปที่พนักงานกดเติมตัวแปรจาก `room.customerId` —
  ด่าน `verifiedOnly` กันได้เฉพาะแม่แบบที่ติดธง) — สำเนาบิล/ลิงก์ชำระไม่ไปลงห้องนั้นแล้ว (m-2) จึงไม่ชวนให้ตอบ แต่ทางส่งตามห้องยังไม่ตรวจแถว OTP (คลาสเดียวกับ I3 — งานต่อ:
  ให้ทางส่งตามห้อง `LINE_FINANCE` ต้องมี `verifiedAt`/แถวที่ยังผูก หรือปลด `customerId` ของห้องตอนยกเลิกผูก — ต้องตัดสินเรื่องประวัติแชทก่อน) ·
  **ข้อความสำเร็จรูปที่พนักงานกดในห้อง `LINE_FINANCE`** เติมตัวแปรลูกค้าเฉพาะห้องที่ `otpVerifiedRoomCustomerId` ผ่าน (กติกาเดียวกับลูกค้ากดเองข้อ 8 — Task 24 round 3 ·
  m-R2-1 ทางเลือก ข) ⇒ ห้องของ LINE ที่ยกเลิกผูกได้คำกลาง ไม่ได้ยอด/สัญญาของลูกค้า · `chat_rooms.customer_id` ไม่ถูกแตะ (ไม่ใช้ทางเลือก ก) · ข้อความที่พนักงาน**พิมพ์เอง**
  ในห้องนั้นยังส่งถึงผู้ถือ LINE เก่าได้ ⇒ ~~งานเว็บต่อ: ป้าย "ยกเลิกผูกแล้ว/ยังไม่ยืนยัน" บนห้องใน inbox~~ — **"ยกเลิกผูกแล้ว" ทำแล้ว (Task 33 · ข้อ 11 — เตือน ไม่บล็อก)** ·
  ห้องที่พนักงานผูกเองแต่ LINE ไม่เคยยืนยัน → ป้าย "ยังไม่ยืนยันตัวตน" (fix round 1 — mockup A4 · ข้อ 11) ·
  พนักงานกดส่งเองยังใช้ลูกค้าของห้อง (บอทขาย `LINKED_BY_PHONE`
  ทำให้พนักงานเห็นห้องเป็นลูกค้าคนนั้น — social engineering คลาสเดียวกับ I3) · Facebook: ปุ่มที่ลูกค้ากดได้คำกลางเสมอ — ตรวจแม่แบบที่ใช้ตัวแปรลูกค้าและมี
  ปุ่ม `TEMPLATE:` บน Facebook ว่ายังสื่อความได้
- **ข้อย่อยจากรีวิว Task 22 (สถานะหลัง Task 24, 2026-10-31):** RR-M1 (test-pack ตัดสินการยิง LINE ด้วยคอลัมน์ + ตัวสแกนผู้อ่านคอลัมน์ครอบแค่ `src/modules`) ·
  RR-M2 (ปุ่ม LINE ของคิวทวงถามเปิดตามคอลัมน์ + 400 ไม่บอกเหตุ) · M-5 (`HEAD`/prefetch เผาตั๋วดาวน์โหลด) · M-8 (ยกเลิกผูกไม่ล้าง `verified_at`) — **ปิดแล้ว** ·
  deploy: เว็บ 26.10.72 ขึ้นพร้อมหรือหลัง API (เว็บใหม่ + API เก่า = ไม่มี `hasVerifiedLine` ⇒ ปุ่ม "ส่ง LINE" ปิดทุกแถว — fail closed · API ใหม่ + เว็บเก่า = ปุ่มตามคอลัมน์เดิม) ·
  รีวิว Task 24 (fix round 1): I-1 (แท็บ "แชท LINE" ส่งเข้าห้องล่าสุดของลูกค้า) — **ปิดฝั่ง API** (ฝั่งเว็บ Task 27) · M-1 · M-2 (FINANCE — SHOP เป็น TODO) · M-3 (branch scope ของ
  ad-hoc/bulk) · M-4 (404/400 แทน `{sent:0}`) · M-5 (test-pack ก้าวเปิดสัญญาไม่แจ้งคนจริง — `ACTIVATION_SILENT_CUSTOMER_WHERE`) — **ปิดแล้ว** · M-6 (ตัวตัดคอมเมนต์ของ readers spec
  เป็น regex — สตริงที่มี `/*` อาจตัดโค้ดจริง) — ยอมรับ · รีวิวซ้ำ (fix round 2): I-R1 (ด่านสาขาของ M-3 ทำให้โหมดโฟกัสข้ามสาขาส่ง LINE ไม่ได้ → ยอมงานรายวันวันนี้) ·
  m-1 (ประวัติถอยไปห้อง LINE อื่น) · m-2 (สำเนาลงห้องผู้รับ) · m-3 (เอกสาร/docblock) · m-4 (ด่านเปิดสัญญาของ test-pack ตรงรูปเบอร์ของ seeder ทุกตัวอักษร —
  `_test-customer-phone.ts`) · m-5 (เศษเกณฑ์เดียว) — **ปิดแล้ว** · รีวิวซ้ำ 2 = Approved · round 3: m-R2-1 (ข้อความสำเร็จรูปที่พนักงานกดในห้องการเงินใช้กติกา I-C — ฝั่ง API ·
  ป้ายใน inbox เป็นงานเว็บ) · m-R2-2 (ทุกที่ที่คิด "วันนี้" ของงานรายวันใช้ `collectionsSessionDay`) — **ปิดแล้ว** ·
  **M-3 — ปิดแล้ว (Task 27, mockup ที่เจ้าของอนุมัติ "ช่อง LINE น้องเบสในฟอร์มลูกค้า"):** ฟอร์มแก้ไขลูกค้าแสดงแถวสถานะจาก `financeLine` (ข้อ 9) ·
  ฟอร์มสร้างลูกค้าทั้งสองที่ (`CustomerCreateDialog` · `CustomerCreateModal`) แสดงหมายเหตุ "ไม่ต้องกรอก ลูกค้าผูกเองหลังสร้างเสร็จ…" · skip-tracing ขั้น
  "ลองช่องทางใหม่" ตัดช่อง "LINE ID ใหม่ (ถ้ามี)" (เดิมกรอกพร้อมเบอร์ = ทั้งคำขอ 400 เบอร์ใหม่ไม่ถูกบันทึก) — บันทึกด้วยเบอร์ + เหตุผล + หมายเหตุชวนลูกค้าผูกเอง ·
  payload ของทุกฟอร์มไม่มี `lineIdFinance`/`newLineId` · ยกเลิกผูก = ปุ่ม (ข้อ 6, I4) · deploy: เว็บ 26.10.73 ขึ้นพร้อมหรือหลัง API (เว็บใหม่ + API เก่า = ไม่มี
  `financeLine` ⇒ ฟอร์มแก้ไขไม่แสดงแถวสถานะ (จึงไม่มีปุ่ม) · API ใหม่ + เว็บเก่า = ช่องพิมพ์เดิม ค่าใหม่ 400 ตามเดิม)
- **Task 29 (เจ้าของตัดสิน 31 ต.ค. 2026) — ปิดแล้วฝั่ง API:** รีวิว Task 27 M-2 (bind ล็อกกลับด้าน → deadlock กับปุ่ม/PATCH — ลำดับล็อกเดียว ข้อ 6 ·
  fix round 1: ทางผูกห้องในกล่องข้อความ / ผลวิเคราะห์สเตทเม้นเสร็จ / ทำเครื่องหมายแชทขาย ล็อกลูกค้าก่อนห้องแล้ว + bind ลองซ้ำเป็นตาข่าย · managed `room()` ไล่แล้ว ไม่มีทางที่ล็อก) ·
  M-3 (PATCH ล้างช่องตัดสินด้วยคอลัมน์ ไม่มี audit — แกนเดียวกับปุ่ม ข้อ 6) · คำถามเจ้าของจาก Task 24 fix round 1 (branch scope ของแท็บ "แชท LINE" — ข้อ 9) ·
  ไม่ต้องอัปเดต access manifest (decorator ไม่เปลี่ยน) · ฝั่งเว็บไม่ต้องเปลี่ยนเพื่อให้ทำงาน (ข้อความ 404 ของแท็บแชทเป็นงานเว็บต่อ)
- **Task 33 — ความยินยอมตอนผูก: ช่องว่างที่รู้ (ตรวจในโค้ดแล้ว — ไม่แก้ในงานนี้):** (1) **ลูกค้าถอนความยินยอมเองใน LIFF ไม่ได้** — ไม่มีหน้า/endpoint ที่แตะ
  `pdpa_consents` ฝั่งลูกค้า · ทางที่มีจริง: ติดต่อเจ้าหน้าที่ → OWNER กด "ถอน" ที่เมนู PDPA (`POST /pdpa/consent/:id/revoke` — แถวของข้อ 10 แสดงเวอร์ชัน
  `line-finance-verify-2026-10`) ⇒ หน้า C3 จึงเขียน "ติดต่อเจ้าหน้าที่ทางแชทนี้ หรือโทรหาสาขา …" · `POST line-oa/liff/consent` เป็นคนละธง (`customers.chat_consent`
  — โมดัล "ข้อตกลงการใช้งาน" ของ `/liff/contract` · ไม่มีผู้ตรวจรอบแจ้งเตือนอ่าน · ~~โมดัลอ้าง "หน้าโปรไฟล์"~~ แก้แล้ว fix round 1 · ลูกค้าที่ยินยอมตอนผูกไม่เห็นโมดัลนี้แล้ว — ข้อ 10) ·
  (2) **ผู้ตรวจความยินยอมดูแค่ "มี GRANTED สักแถว"** (`ensurePdpaConsentOrLogSkip` · `hasActiveConsent`) ไม่ดูวัตถุประสงค์ ⇒ ลูกค้าที่มีความยินยอมจากตอนทำสัญญาด้วย
  เพิกถอนแถวเดียวยังได้แจ้งเตือนต่อ · และ**กลุ่มผู้รับแคมเปญ LINE ร้าน** (`line-campaign.service.ts` — `pdpaConsents: { some: GRANTED }`) นับแถวของข้อ 10
  (วัตถุประสงค์ "แจ้งเตือนค่างวด ใบเสร็จ และข้อมูลสัญญา" ไม่ใช่การตลาด) ด้วย — **เจ้าของตัดสิน 1 พ.ย. (ข้อ 29): คงเดิม ไม่แก้** · (3) แถว `SKIPPED` ของรอบแจ้งเตือน (ไม่มีความยินยอม) นับเป็น "แจ้งแล้ววันนี้"
  (`alreadyNotifiedToday`) ⇒ ลูกค้าที่ยินยอมหลังรอบเช้าของวันนั้นได้แจ้งเตือนตั้งแต่รอบวันถัดไป
- เวลาตอบ `requestOtp`: SMS ไม่ถูก await และทุกทางที่สำเร็จรอขั้นต่ำ 1 วิ — ส่วนต่างที่เหลือคือ query เพดานของเบอร์จริง (ระดับมิลลิวินาที อยู่ใต้ขั้นต่ำ) ·
  ถ้า provider ช้าเกิน 1 วิ SMS ยังส่งต่อหลังตอบ (Cloud Run ลด CPU หลังตอบ — อาจช้าลง ไม่หาย)

## Sensitive Data
- **ห้าม commit** `.env` files
- **ห้าม log** tokens, passwords, หรือ PII (ข้อมูลส่วนบุคคล)
- ใช้ environment variables สำหรับ secrets ทั้งหมด

## Credentials ใน Integration Hub (`INTEGRATION_ENCRYPTION_KEY` — 2026-10-31)
- ค่า sensitive เข้ารหัสด้วย `INTEGRATION_ENCRYPTION_KEY` (Secret Manager → `bestchoice-api` + worker) ·
  ค่าที่ถอดไม่ได้ = **"ยังไม่ตั้งค่า"** (`IntegrationConfigService.getValue` คืน `undefined` — ไม่คืน ciphertext,
  ไม่ throw, **ไม่ใช้ env สำรองของช่องนั้น**) ⇒ ผู้เรียกต้องรับมือ `undefined` แบบ fail closed
  (webhook guard ปฏิเสธบน production) · ด่านที่ "ตั้งค่าอยู่" ต้องหมายถึงปลอดภัย (เช่นด่าน PEAK ของ
  `import:legacy-backoffice`) ใช้ `checkEncryptedFields(integration).failed` นับค่าที่ถอดไม่ได้ว่าตั้งค่าอยู่
- key ต้องเป็น hex 64 ตัว (trim) — รูปแบบผิด = ถือว่าไม่มี key (error + Sentry ไม่บอกค่า/ความยาว, บูตไม่ล้ม) ·
  ช่องลับที่ส่งค่าว่างตอนบันทึก = ไม่เปลี่ยน · **ล้างช่องลับ = ปุ่ม "ล้างค่า" (web 26.10.75 —
  `DELETE /integrations/:key/config/:field` OWNER เท่านั้น เท่ากับบันทึก)** เขียน `CLEARED_CREDENTIAL`
  (`integration-config.service.ts`) ทับแถว ⇒ ช่องนั้น "ยังไม่ตั้งค่า" และ **ไม่ใช้ env/ค่าตั้งต้นสำรอง** — มีผลทันทีกับผู้อ่าน
  `getValue` (LINE ×3 · Claude · อีเมล · PEAK · SMS · PaySolutions · MDM · e-Tax) ส่วนผู้อ่าน `getConfig` (cache 5 นาที ต่อ instance:
  ผู้อ่าน Facebook ทุกตัว · Yeastar webhook/token/CDR · การ์ด/ปุ่มทดสอบ) บน instance อื่นยังใช้ค่าเดิมได้ถึง 5 นาที
  (แถวว่าง/ไม่มีแถว = ถอยไป env ซึ่ง prod ตั้ง `LINE_*` ไว้ — ล้างแค่ให้ว่างค่าเดิมยังใช้ต่อ) · ทุกผู้อ่าน
  `integration.*` ต้องเช็ค `isClearedCredential` (getValue → getConfig/masked/isConfigured/ปุ่มทดสอบ ·
  บรรทัดบูตไม่นับทั้ง ok/failed · cron หมุนรหัสข้าม) · บันทึกค่าใหม่ที่ไม่ว่าง = แทนสถานะล้างแล้ว ·
  audit `INTEGRATION_SECRET_CLEARED` (ชื่อช่อง + ที่มาเดิม ไม่มีค่า) · ช่องที่ไม่ใช่ความลับ = 400 (ลบข้อความแล้วบันทึก
  ตามเดิม) · ปุ่ม "ล้างค่า" มีเฉพาะช่องที่**อ่านค่าได้** — ช่องที่ถอดรหัสไม่ได้ (`failed`) แสดงเป็น "ยังไม่ตั้งค่า" ไม่มีปุ่ม
  ⇒ แก้ด้วยการกรอกค่าใหม่แล้วบันทึก (ทับ ciphertext) · ปุ่มทดสอบการเชื่อมต่อใช้ค่าจาก
  `getConfig` เท่านั้น (ห้ามเติม `|| process.env.*` — ผู้อ่านผ่าน Hub ไม่ใช้ env เมื่อแถวถอดไม่ได้) · **ข้อยกเว้นที่รู้ (อ่าน env
  ตรง ไม่ผ่าน Hub):** `ANTHROPIC_API_KEY` — บอทขาย `sales-bot/providers/claude.provider.ts` (`new Anthropic()` ไม่ส่ง apiKey ⇒ SDK
  อ่าน env), `chat-history-extractor/knowledge-extractor.service.ts`, `staff-chat/services/sales-state.service.ts` (ทั้งสามแบบเดียวกัน),
  `ai-usage/ai-text.service.ts` (ผู้ช่วย AI ในอินบ็อกซ์), `chat-engine/services/after-hours.service.ts`, การเช็ค key ของ AI suggest ใน
  `staff-chat.controller.ts` · `SMTP_*` — `notifications/email-provider.service.ts` (ยังไม่มีผู้เรียก ณ 2026-10-31 — อีเมลทุกฉบับวันนี้ส่งผ่าน
  `EmailService` ของ Hub) ⇒ ผลปุ่มทดสอบของการ์ด Claude / อีเมล สะท้อนเฉพาะฟีเจอร์ที่อ่านผ่าน Hub (บอทน้องเบส, อ่านสลิป, OCR,
  วิเคราะห์เครดิต, บอท LINE SHOP แบบเดิม, `EmailService`) และ "ล้างค่า" ของการ์ด Claude ไม่หยุดผู้อ่าน env ตรงเหล่านั้น
  (หยุดได้ด้วยการเอา `ANTHROPIC_API_KEY` ออกจาก env ของ API เท่านั้น)
- แถว `integration.*` ออกได้ทาง `/integrations/*` (masked) เท่านั้น — `GET /settings` (`SettingsWriteService.findAll`)
  กรองออกแล้ว พร้อมคีย์ลับรุ่นเก่านอก prefix นี้ (`isSecretSettingKey` ใน `settings.constants.ts` = `integration.*` หรือ
  `isSensitiveKey` ยกเว้นคีย์ที่แค่ชื่อเหมือน เช่น `customer_access_token_hours`) · endpoint ใหม่ที่คืนแถว `system_config`
  ทั้งตารางต้องใช้ `isSecretSettingKey` แบบเดียวกัน
- ตรวจ key บน prod จากบรรทัดบูต `integration encrypted fields: key=… ok=N [...] failed=M [...]` (ชื่อช่องเท่านั้น) —
  ห้ามอ่าน/พิมพ์ค่า secret หรือค่าใน `system_config` · runbook: `docs/runbooks/2026-10-31-integration-encryption-key.md`
- ⚠ dev/CI ที่ใช้ DB ชุดเดียวกับ prod แต่ไม่มี key: webhook guard ของ LINE/Yeastar เห็น "ยังไม่ตั้งค่า" แล้ว **ข้ามการตรวจ
  ลายเซ็น (DEV ONLY, `NODE_ENV !== 'production'`)** — ห้ามเปิด dev แบบนี้ออกอินเทอร์เน็ต (tunnel) · production ปฏิเสธ 401
