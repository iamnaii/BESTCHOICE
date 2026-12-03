# Database Rules (Prisma + PostgreSQL)

## IDs
- ใช้ UUID เสมอ: `id String @id @default(uuid())`
- ห้ามใช้ autoincrement

## Timestamps
โดย default ทุก model ต้องมี 3 fields นี้:
```prisma
createdAt DateTime @default(now())
updatedAt DateTime @updatedAt
deletedAt DateTime?
```

### Exception patterns (ข้อยกเว้นที่ documented)
- **Immutable audit logs** (AuditLog, DocumentAuditLog, DataAuditLog, WebhookDelivery) — ไม่มี `updatedAt`/`deletedAt` เพราะ immutable by design. Retention handled by dedicated cron
- **One-time tokens** (PasswordResetToken, InviteToken, CustomerAccessToken, ChatbotOtpRequest) — ไม่มี `updatedAt`/`deletedAt` เพราะ use-once + TTL cleanup
- **Idempotency records** (ProcessedWebhookEvent) — มีแค่ `processedAt` เป็น createdAt-equivalent. Immutable, retention via cron
- **Append-only event logs** (ChatMessage, CallLog, BroadcastMessage receipts) — ไม่มี `updatedAt` เพราะ events ไม่แก้หลัง insert
- **ตารางผสม: one-time token + ประวัติ** (ShopAccountSession — `shop_account_sessions` · CRM ก้อน 3) — มีครบ `createdAt`/`updatedAt`/`deletedAt` แต่**แถว `PENDING`** (token ชั่วคราวระหว่างรอรหัส SMS · ใช้ครั้งเดียว) ที่หมดอายุเกิน 1 วันถูก**ลบจริง**ด้วย cron `ShopAccountSessionService.cleanupExpiredPending` (ข้อยกเว้นแบบ one-time token) · **แถว `ACTIVE` ไม่ลบ** — ยกเลิกด้วย `revokedAt`/`revokeReason` (ประวัติการเข้าระบบ) · PENDING ที่ยืนยันแล้วปิดด้วย `deletedAt` ในธุรกรรมเดียวกับการสร้างแถว ACTIVE · `///` ใน schema บอกเหตุผล

**Rule**: ถ้า model ใหม่ควรยกเว้นต้องมี `///` comment อธิบายเหตุผล เช่น `/// Immutable audit log — updatedAt/deletedAt intentionally omitted`

## Soft Delete
- ใช้ `deletedAt DateTime?` — **ห้าม hard delete** เด็ดขาด
- ทุก query ต้องมี `where: { deletedAt: null }` เสมอ
- Soft delete = `update({ data: { deletedAt: new Date() } })`

## Money Fields
- ใช้ `Decimal` เท่านั้น: `@db.Decimal(12, 2)`
- **ห้ามใช้ Float หรือ Int** สำหรับจำนวนเงิน
- ตัวอย่าง: `price Decimal @db.Decimal(12, 2)`

## Relations
- ตั้งชื่อ `@relation("RelationName")` เมื่อ model มีหลาย relation ไปที่ model เดียวกัน
- ใส่ `@relation(onDelete: Cascade)` เฉพาะเมื่อ child ไม่มีความหมายหากไม่มี parent

## Indexes
- เพิ่ม `@@index([fieldName])` สำหรับ fields ที่ถูก query บ่อย
- Composite index สำหรับ queries ที่ filter หลาย fields พร้อมกัน

## Enums
- ประกาศที่ส่วนบนของ `schema.prisma`
- ชื่อ enum type ใช้ PascalCase เช่น `enum PaymentStatus { ... }`
- ค่า enum values ใช้ SCREAMING_SNAKE_CASE เช่น `PENDING`, `COMPLETED`

## Migrations
- ชื่อ descriptive: `add_warranty_model`, `add_phone_field_to_customer`
- Production ใช้ `prisma migrate deploy` เท่านั้น — ห้ามใช้ `migrate dev`
- Field ใหม่ที่ required บน table ที่มีข้อมูลแล้ว → ต้องมี `@default()` หรือใช้ 2-step migration (เพิ่มแบบ optional → backfill → เปลี่ยนเป็น required)
- Rename column → ใช้ `@map("old_name")` แทนการ drop แล้วสร้างใหม่

---

## ภาษีซื้อเครื่องขายผ่อน (ก้อน 5 · 2026-10-05 · migration `20261020000000_installment_input_vat`)

`GoodsReceivingItem.receivedVat` (Decimal(12,2) nullable — VAT ต่อหน่วยที่ปันตอนรับของ · null = รับก่อนก้อน 5) ·
`GoodsReceiving.taxInvoiceNumber/taxInvoiceDate/taxInvoicePhotoKey/taxInvoiceRecordedAt/taxInvoiceRecordedById` (ใบกำกับที่มาทีหลัง — FK `users` ON DELETE SET NULL) ·
`Contract.inputVatStatus` enum `InputVatStatus { NONE NOT_ELIGIBLE PENDING_INVOICE CLAIMED REVERSED }` + `inputVatAmount` + `inputVatJournalEntryId @unique` + `inputVatReason` · index `(input_vat_status)` ·
บัญชี `42-1108` INSERT ใน migration เดียวกัน (ON CONFLICT DO NOTHING — prod ได้พร้อม deploy).
**ผู้อ่าน `receivedVat` / `inputVatAmount` ต้องผ่าน `canSeeInputVat` (Q5 — OWNER/FM/ACCOUNTANT) ก่อนส่งออก API** (`decorateReceivingForRole` · `buildContractInputVatView`).
รายละเอียดบัญชี: `.claude/rules/accounting.md` หัวข้อ "ภาษีซื้อของเครื่องที่ขายผ่อน".

## ลงเวลา (ก้อน 10 D3 · 2026-10-27 · migration `20261105000000_attendance_kiosk` + `20261105000001_attendance_pin_fail_window`)

- **หนึ่งแถวต่อคนต่อวัน** — `attendance_days` unique `(user_id, work_date)` · `work_date @db.Date` = วันตามปฏิทินไทยเก็บเป็นเที่ยงคืน UTC ⇒ เขียน/อ่านผ่าน `dbDate()` / `fromDbDate()` (`attendance-rules.ts`) เท่านั้น — `new Date('…T00:00+07:00')` ลงคอลัมน์ Date จะกลายเป็นวันก่อนหน้า
- **ตารางประวัติ append-only** (มี `///` กำกับใน schema): `attendance_punches` · `attendance_corrections` · `attendance_device_events` · `attendance_device_tokens` · `attendance_device_requests` · `attendance_registration_codes` — ข้อยกเว้นที่ตั้งใจ: `punch.photo_key` ถูกตั้ง null ตอนรูปหมดอายุ (PDPA · cron 03:30 แถวตอกคงอยู่) · `used_at` ของรหัสลงทะเบียน/token · แคชคำขอถูกลบเมื่อเกิน 1 วัน
- **ผู้เขียนแถววันมี 6 ทาง**: ตอกบัตร (`KioskPunchService`) · cron ปิดวัน (หลาย instance: `pg_try_advisory_xact_lock('attendance:close-day')` ใครได้ทำ อีกตัวข้าม · แถวขาดงาน `createMany skipDuplicates` · ติดธงผ่าน `lockedUpdate` ที่ล็อกแถวเรียง `(user_id, work_date)` ก่อน update · Todo "เครื่องใช้ไม่ได้" เฉพาะรอบที่มีแถวเปลี่ยน) · ติดธงชน (`AttendanceDeviceService.lockForConflict`) และล้างธง (`clearConflictFlag`, OWNER) — แตะ `flags` อย่างเดียว · แก้ไขด้วยมือ (`AttendanceService.correctDay` — เขียน `AttendanceCorrection` ค่าเก่า→ใหม่ · ผู้แก้ · เหตุผล ≥ 10 ตัว ใน tx เดียวกัน + audit `ATTENDANCE_CORRECTED` หลัง commit) · ตารางหยุด/ลา (`setDayKinds` — แตะประเภทวันอย่างเดียว ไม่แตะเวลา) · ทางที่เปลี่ยนเวลาเข้า-ออกต้องคำนวณสาย/OT ด้วย `computeDaySummary` ตัวเดียว · ทางใหม่ที่แก้เวลาด้วยมือต้องผ่าน `correctDay` (ห้ามเขียนตรงโดยไม่มีประวัติ)
- **รหัสตอกบัตร** `users.attendance_pin_hash` unique (NULL ซ้ำได้) = `hashPII(pin, PII_HASH_SALT)` · ห้ามเก็บ/ log รหัสดิบ · ชน unique = สุ่มใหม่ (≤ 5 ครั้ง) · API ส่งออกเป็น `hasAttendancePin` เท่านั้น
- รหัสผิด: `attendance_devices.pin_fail_count` เพิ่มด้วย `UPDATE … RETURNING` คำสั่งเดียว รีเซ็ตเมื่อ `pin_last_fail_at` เก่ากว่า 15 นาที · ล็อกด้วย `updateMany where pin_locked_until is null or ≤ now` (คำขอพร้อมกันได้เหตุการณ์ PIN_LOCKOUT เดียว) · รหัสลงทะเบียนอ้างสิทธิ์ด้วย `updateMany where used_at is null` (รหัสเดียวได้เครื่องเดียว)
- token เครื่อง unique `(device_id, generation)` + `token_hash` unique · แคชคำตอบ unique `(device_id, request_id)` · `response_json` = `{status, body, consumedGeneration}` (**ไม่มี token ดิบ** — คำตอบที่หายได้ token ใหม่ด้วยการ re-key รุ่นที่ยังไม่ถูกใช้) — สองตารางนี้คือหลักฐานตอนตัดสินว่า token ถูกคัดลอก ห้ามลบประวัติ token · cron 03:30 ลบแคชคำตอบเก่ากว่า 1 วัน **ยกเว้นคำตอบของการหมุนครั้งล่าสุดของแต่ละเครื่อง** (`consumedGeneration = current_generation − 1`) — ไม่งั้นแท็บเล็ตที่ปิดไปหลายวันพร้อมคำตอบที่หายจะกู้ไม่ได้และถูกล็อก · หมุนรุ่นด้วย `updateMany where currentGeneration = N` (count 0 = แข่งกัน → 409 ไม่ใช่ล็อก)
- **ลำดับล็อกของผู้เขียน `attendance_days` (D4 ส่วนที่ 1 · 2026-10-27)** — ผู้เขียนที่ล็อกต้องเรียงตามนี้ (ห้ามย้อน):
  `payroll-attendance:${userId}:${period}` advisory (เรียง `(period, userId)`; ผ่าน `lockAttendancePairs` ใน `attendance-payroll-lock.ts`) → แถวเครื่อง `attendance_devices FOR UPDATE` → แถววัน `attendance_days FOR UPDATE` เรียง `(user_id, work_date)`.
  ฝั่งเงินเดือนก่อนหน้านั้น: `post:${docId}` → `payroll:${branchId}:${period}:${scope}` → `payroll-attendance:*` (เรียง). **ส่วนที่ 2 (ค่าคอม): ต่อท้ายด้วย `payroll-clawback:${userId}` (เรียง userId ไม่ซ้ำ — `lockPayrollClawback` ใน `payroll-save.ts`) หลัง `payroll-attendance:*` ในบันทึก (`attachSystemRows`) · ส่งขออนุมัติ (ผ่าน `updatePayrollInTx`) · อนุมัติ · ลงบัญชี (`assertPostable`) และ**หลัง `post:`** ในกลับรายการ (`voidDocument` — ก่อนตรวจงวดและก่อนรายการกลับ JE ที่ขอล็อกเลข JE รายเดือน; ลงบัญชีถือ clawback ก่อนล็อกเลข JE จึงลำดับเดียวกัน ไม่ deadlock) · ผู้เขียนหักคืนค่าคอม (`clawBackCommissions` ของยกเลิกใบขาย / คืนเครดิตเทิร์น / cron / ยกเลิกสัญญา) **ไม่ถือล็อกนี้** — `clawBackCommissions` เป็น CAS `(id, status)` เรียงตาม id ลำดับ id เดียวกับ `markCommissionsPaid` (ซึ่งเป็น CAS `(id, APPROVED, deletedAt null, amount)`) และด่านตรวจซ้ำตอนอนุมัติ/ลงบัญชี. ตารางใหม่ `payroll_commission_items` (partial unique `payroll_commission_items_one_active_pay` SQL-only — ห้ามรับ diff ที่ DROP; ไม่มี `deletedAt` โดยตั้งใจ ใช้ `releasedAt`) — กติกาเต็ม `.claude/rules/accounting.md` หัวข้อ "ค่าคอม/หักคืนผ่านใบเงินเดือน".** **กติกาผู้เขียนใหม่: ห้ามขอ advisory `payroll-attendance:*` หลังถือล็อกแถววันแล้ว** — คู่ที่จะ deadlock จริงคือ `correctDay` / `setDayKinds` (ขอ advisory ก่อน แล้วค่อยล็อกแถว) ส่วนด่านลงบัญชีถือแต่ advisory แล้วอ่านแถววันธรรมดา.
  | ผู้เขียน (path) | ล็อกตามลำดับ |
  |---|---|
  | `AttendanceService.correctDay` (`attendance.service.ts`) | advisory `payroll-attendance:*` → `assertNotPaid` → แถววัน FOR UPDATE → อ่านแถวใหม่ + ตรวจขอบเขตสาขากับแถวสด → อ่านกติกาผ่าน `tx` → เขียน + `AttendanceCorrection` |
  | `AttendanceService.setDayKinds` | advisory (เรียง) → `assertNotPaid` → `createMany skipDuplicates` แถว placeholder (dayKind เป้าหมาย) → FOR UPDATE ทุกคีย์เรียง `(user_id, work_date)` → ตรวจ clock-in + สาขาใหม่ → update |
  | `KioskPunchService` (`kiosk-punch.service.ts`) | แถวเครื่อง FOR UPDATE → แถววัน FOR UPDATE → อ่านซ้ำ + วางแผนใหม่ + ตรวจเป้าหมาย OUT ซ้ำ (ไม่ตรง = 409 ให้ลองใหม่) · แถวใหม่ `create()` ใต้ `SAVEPOINT attendance_day_insert` กู้ `P2002` · **ไม่ถือ advisory เงินเดือน ไม่เรียก `assertNotPaid`** (ตอกสดไม่ถูกล็อกตามกติกา D3) |
  | `AttendanceDeviceService.lockForConflict` | แถวเครื่อง → แถววันเรียง `(user_id, work_date)` → ติดธง `DEVICE_CONFLICT` (แตะ `flags` อย่างเดียว · `updateMany` อาจจับแถวนอกชุดที่ล็อก) |
  | `AttendanceService.clearConflictFlag` (OWNER) | แถววัน FOR UPDATE → อ่านใหม่ → เขียน `flags` ที่ตัด `DEVICE_CONFLICT` · **ไม่ล็อกเดือนที่จ่ายแล้ว** |
  | cron ปิดวัน (`crons/attendance-close-day.cron.ts`) | `pg_try_advisory_xact_lock('attendance:close-day')` ใน tx ที่ถือไว้ทั้งรอบ (หลาย instance: ใครได้ทำ อีกตัวข้าม `skipped`) → ติด `MISSING_OUT` / `DEVICE_UNAVAILABLE` ผ่าน `lockedUpdate` (tx สั้น: อ่าน id → `SELECT … ORDER BY user_id, work_date FOR UPDATE` → `updateMany` ด้วยเงื่อนไขเดิม + id) · แถวขาดงาน `createMany skipDuplicates` · Todo "เครื่องใช้ไม่ได้" เฉพาะรอบที่มีแถวเปลี่ยน · **ไม่ถือ advisory เงินเดือน ไม่เรียก `assertNotPaid`** — ไม่ชนเดือนที่จ่ายแล้วเพราะตารางเวลาเท่านั้น: รัน 00:05 (`5 0 * * *`) เป้าหมายคือเมื่อวานซึ่งอยู่ก่อนเวลาปิดงวดวันที่ 1 18:00 (`payrollCutoff` ใน `payroll-pay.ts`) เสมอ — เปลี่ยนเวลารัน/วันเป้าหมายแล้วจะพังข้อนี้ |
  | ผู้อ่านฝั่งเงินเดือน | `compute` (`payroll-system-rows.service.ts`) อ่านแถววันธรรมดาภายใต้ล็อกของผู้เรียก: `attachSystemRows` ขอ `payroll-attendance:*` และผู้เรียก (`createPayroll` / `updatePayrollInTx` / ด่าน `assertPostable`) ถือ `payroll:` ก่อน (`expense-document-create.service.ts` :476/:606, `payroll-post-gate.service.ts` :176) · `inspect` (ผ่าน `findOne.payrollGate`) อ่านโดยไม่ล็อก |
- **เดือนที่จ่ายแล้ว = แก้ลงเวลาไม่ได้**: `correctDay` / `setDayKinds` → 409 `ATTENDANCE_PAID` เมื่อ (คน, เดือน) มีบรรทัดในใบ PAYROLL `POSTED` ไม่ลบ (`findPaidPayroll`; VOIDED ปลดเอง). ผู้เขียนใหม่ที่แก้เวลา/ประเภทวันต้องเรียก `lockAttendancePairs` แล้ว `assertNotPaid` เหมือนกัน.
  **ข้อยกเว้น (ผู้เขียนที่ไม่ผ่าน 409)**: ตอกบัตรสด (kiosk) · ล้างธง `DEVICE_CONFLICT` (ธงไม่เปลี่ยนตัวเงิน) · cron ปิดวัน (ปลอดภัยเพราะตารางเวลา — ดูแถวข้างบน) · `lockForConflict` ยังติดธง `DEVICE_CONFLICT` ในเดือนที่จ่ายแล้ว (แตะ `flags` อย่างเดียว ไม่ 409) และต่อท้าย Todo เจ้าของด้วยเลขที่ใบเงินเดือนที่จ่ายแล้ว + คำแนะนำให้หักคืนในงวดถัดไป (`paidMonthTodoLines` — ค้นหาล้มเหลวแค่ log ไม่ขวางการล็อกเครื่อง).
- **ยังเปิดอยู่** (รู้แล้ว ยังไม่แก้ — รายละเอียดใน `.claude/rules/accounting.md` หัวข้อ "OT จากระบบลงเวลา"):
  kiosk กับการลงบัญชีเงินเดือนจัดลำดับกันได้เพราะ `MAX_OPEN_SHIFT_HOURS` (18) = ชั่วโมงเวลาปิดงวด (18) · `clearConflictFlag` แยก `DEVICE_CONFLICT` ที่ดันเข้ามาหลังตรวจไม่ได้ (ต้องมี version token) · ด่านธงชนตอนลงบัญชีเป็น TOCTOU เทียบ `lockForConflict` · `lockForConflict` `updateMany` อาจจับแถวนอกชุด FOR UPDATE.

## AuditLog — เขียนหลัง commit หรือใน tx (กติกาสำหรับ writer ใหม่)

Phase 5 มี audit สองหลักคนละทิศในสาขาเดียวกันโดยตั้งใจ — **กติกาตัดสินคือ "แถวนี้ยอมหาย
ได้ไหม" กับ "แถวนี้ยอมเป็นเท็จได้ไหม" ไม่ใช่ความชอบส่วนตัวของคนเขียน:**

| ต้องการ | ใช้ | แลกกับ |
|---|---|---|
| **ค่าเริ่มต้น** — แถว audit อยู่ใน Merkle chain (`rowHash`/`sequenceNumber` ครบ) | `await this.audit.log(...)` **หลัง `$transaction` commit** (เก็บ payload ใส่ตัวแปร `pendingAudit` แล้วยิงข้างนอก) | ถ้าโปรเซสตายระหว่าง commit กับ log แถวจะหาย — งานที่ commit แล้วไม่มี audit |
| แถว audit ต้อง **atomic** กับการเปลี่ยนสถานะ (rollback แล้วต้องไม่เหลือแถว เช่น flip สถานะสินค้าเข้าคลัง) | `tx.auditLog.create(...)` ใน tx เดียวกัน | แถวนั้น **ไม่มี `rowHash`/`sequenceNumber`** ⇒ หลุด Merkle chain (`verifyChain` กรองออก) |

**ห้ามทำ:** `await this.audit.log(...)` **ภายใน** `$transaction` — `AuditService.log` เปิด
root `$transaction` ของตัวเอง (hash chain ต้อง atomic) ⇒ nested root-tx ⇒ P2028 /
pool starvation ⇒ และ `log()` **กลืน error ทิ้ง** ⇒ audit หายเงียบโดยงานยังสำเร็จ
(Phase 5 Task 4 พบว่า `EXCHANGE_MEMO_APPLIED` มี 0 แถวทั้งที่ย้ายกรรมสิทธิ์เครื่องจริง).
อีกเหตุผลหนึ่ง: แถว audit ต้องบรรยาย "งานที่ commit แล้ว" — เขียนใน tx ที่อาจ rollback
= phantom audit row.

## ล็อกเบอร์หลักของลูกค้า (คำตัดสินเจ้าของ 2026-09-17)

ลูกค้าที่ยังไม่ถูกลบสองคน**ห้าม**ถือเบอร์หลัก (`customers.phone` / `phone_hash`) เดียวกัน แต่**ไม่มี
unique index** (ข้อมูลเก่ามีคู่ซ้ำ — แก้ทีละคู่ด้วยมือ) ⇒ กันด้วย advisory lock ระดับแอป:
`lockCustomerPhone(tx, pii, phone)` (`apps/api/src/modules/customers/customer-phone-lock.ts`) —
`pg_advisory_xact_lock(hashtext('customer-phone:' + hash(normalizeThaiPhone(phone))))`.

ผู้เขียนเบอร์หลัก**ที่อยู่ในรายการนี้**ทำ **ล็อก → ตรวจซ้ำบน tx ตัวเดียวกัน → เขียน** ในทรานแซกชันเดียว:
`CustomerWriteService.create` / `update` (เฉพาะตอนตั้งเบอร์) / `fillPlaceholderContact`,
`CaptureLeadTool.run` (บอทขาย), `SkipTracingService.updateContact` (ติดตามหนี้ — เบอร์ของคนอื่น =
เก็บเป็นเบอร์สำรองของลูกหนี้ ไม่บล็อก) และ `MigrationService.importCustomers` (ต่อแถว — เบอร์ของคนอื่น =
แถวนั้นล้ม `field: 'phone'`) — ล็อกเดียวกันทั้งฝั่งพนักงานและบอท (ล็อกแค่ฝั่งเดียวกันได้แค่บอทชนบอท).
ทุกทางข้างบน normalize เบอร์ (`normalizeThaiPhone`) และ dual-write `phone_hash` + `phone_encrypted`.
พิสูจน์ด้วยสองคอนเนกชันจริงที่ `customer-phone-lock.race.db.spec.ts` (ลำดับคิวล็อกกำหนดได้ — ตรวจทางแพ้ทั้งสองฝั่ง).
`create()` เรียงเป็น ล็อกเบอร์ → `contact:code` (`findOrCreateByNaturalKey`) → หา stub ของ contact →
ตรวจเบอร์/อีเมลซ้ำ**โดยยกเว้น stub นั้น** → เขียน/upgrade stub — stub ของ contact เดียวกัน (จับคู่ด้วยเลขบัตรเท่านั้น)
คือคนเดียวกัน ถ้านับเป็นเบอร์ซ้ำจะได้ 409 แทนการ upgrade และเติมเลขบัตรให้ stub ไม่ได้อีกเลย.

**ผู้เขียน `customers.phone` ที่ยังไม่ล็อก (รู้ตัว — ห้ามอ่านรายการข้างบนว่า "ทุกทาง"):**
- `ContactResolverService.ensureRole` stub CUSTOMER — **ไม่ล็อกถาวรโดยตั้งใจ** (กติกาข้อ 4 ด้านล่าง) และไม่บล็อก ⇒
  ตอนรับซื้อ (trade-in accept) ยังสร้าง stub ที่เบอร์ซ้ำกับลูกค้าที่มีอยู่ได้ — เจ้าของยอมรับ แก้ทีละคู่ด้วยมือ.
  แต่ stub **เขียนเบอร์ normalize + `phone_hash` + `phone_encrypted` แล้ว** (เบอร์ว่างคง `''`) ⇒ dedup
  ฝั่งพนักงานมองเห็น stub และ `create()` upgrade stub ของ contact เดียวกันแทนการตอบ 409 —
  **เฉพาะเมื่อ contact จับคู่ได้ด้วยเลขบัตร** — และตั้งแต่ Part E (2026-09-17) **การรับเครื่องเทิร์นผูกเลขบัตรให้ในเคสปกติ** (ข้อยกเว้นท้ายย่อหน้า):
  `TradeInLifecycleService.accept` (ทาง EXCHANGE ที่สร้างลูกค้าเครดิต — ผู้เรียก `ensureRole(…, 'CUSTOMER')`
  สำหรับผู้ขายรับซื้อมีจุดเดียว) เรียก `keySellerContactByNationalId` **ก่อน** `ensureRole` เมื่อ contact ผู้ขาย
  ไม่มีเลขบัตร: มี contact อื่นถือ hash เลขบัตรที่ตรวจแล้ว → ย้ายรายการไปผูก contact นั้น
  (`findOrCreateByNaturalKey` เติมบทบาท TRADE_IN_SELLER) และใช้ลูกค้าของมัน ไม่สร้าง stub ใหม่
  — **ยกเว้น** contact นั้นยังไม่มีลูกค้าแต่ contact keyless มี stub อยู่แล้ว (จากการรับครั้งก่อน Part E) → คงรายการไว้ที่
  contact เดิมและใช้ stub เดิม (ไม่งั้นได้ stub ตัวที่สอง เครดิตเทิร์นคนเดียวแตกสองแถว) · ไม่มี → เติม
  `nationalIdHash` ให้ contact เดิมใน tx เดียวกัน (`updateMany … nationalIdHash: null`; P2002/0 แถว = 409 ให้ลองใหม่)
  ⇒ พนักงานสร้างลูกค้าคนเดียวกัน (เลขบัตร X, เบอร์ P) ได้ contact เดิมแล้ว upgrade stub ไม่ใช่ 409 ทางตัน
  (พิสูจน์บน DB จริง `trade-in-lifecycle.accept-contact.db.spec.ts`). contact ไม่มีเลขบัตรเดิมไม่ถูกลบ ·
  **ทางตันที่ยังเหลือ (รู้ตัว):** (1) เคสยกเว้นข้างบน — stub อยู่บน contact ไม่มีเลขบัตร (CLI รายงานเป็นคู่ชน
  `existingCustomerKeyed = false`) (2) มี**ลูกค้าที่ถูกลบ**ถือเลขบัตร X — `create()` เข้าทางชุบลูกค้าที่ถูกลบ
  (`reviveGhostId`) ซึ่ง**ไม่ยกเว้น stub** ในการตรวจเบอร์ ⇒ ยัง 409 เบอร์ของ stub · ทั้งสองไม่มีเมนูแก้
  (ฟอร์มแก้ลูกค้าล้างเบอร์/แก้เลขบัตรไม่ได้) ⇒ ส่งเจ้าของตัดสินรายคู่. การแก้ใน `create()` ต้องตัดสินก่อนว่าจะชุบ
  ลูกค้าที่ถูกลบหรือ upgrade stub (ชุบทั้งคู่ = ลูกค้าสองแถวบน contact เดียว) ·
  ไม่ล็อกเบอร์ · ไม่มี salt = ข้ามเหมือนเดิม · ทาง BUYBACK ไม่สร้าง stub จึงไม่ผูก (ไม่มีทางตัน).
  **แถวเก่า**: CLI `repair:customer-phones` ขั้นผูก contact — contact ไม่มีเลขบัตร + มี stub → เลขบัตรจากรายการ
  รับซื้อ**ที่ตรวจบัตรแล้ว** (หลายเลข = `contactsAmbiguous` ไม่แตะ) → เติม hash เมื่อไม่มี contact อื่นถือเลขนั้น
  ไม่งั้นรายงานคู่ `contactIdConflicts` ให้แก้มือ (runbook ขั้น ⑥ข — ไม่รวมอัตโนมัติ; คู่ที่ contact ถือเลขยังไม่มีลูกค้า
  แก้ด้วยเมนู OWNER "รวมผู้ติดต่อซ้ำ" `POST /contacts/merge` ซึ่งเขียน audit `CONTACTS_MERGED` หลัง commit).
- `update()` ตรวจซ้ำ + ล็อก **เฉพาะเมื่อเบอร์ normalize แล้วต่างจากเบอร์เดิม** — ฟอร์มแก้ไขส่งเบอร์เดิมทุกครั้ง
  ถ้าตรวจซ้ำทุกครั้ง ลูกค้าที่มีคู่ซ้ำอยู่แล้ว (เช่น stub ข้างบน) จะแก้ข้อมูลอะไรไม่ได้เลย.
- นิยาม "เจ้าของเบอร์" ของ skip-tracing และการนำเข้า = `findLivePhoneOwner` (`customer-phone-owner.ts`) ตัวเดียว —
  ข้ามแถวที่ `phone_hash` ตรงแต่ plaintext (normalize แล้ว) เป็นเบอร์อื่น (hash ค้างจากบั๊ก skip-tracing เดิม).
  การตรวจซ้ำฝั่งพนักงานยังหาด้วย `phone_hash` อย่างเดียว (แถว hash ค้างยังบล็อกจนกว่าจะรัน CLI ซ่อม `repair:customer-phones` —
  `apps/api/src/cli/repair-customer-phones.cli.ts`, runbook `docs/runbooks/2026-09-17-customer-phone-repair-runbook.md`;
  CLI ถือ plaintext เป็นความจริง ล็อกเบอร์ทีละแถวตามกติกาข้างล่าง ไม่บล็อก/ไม่รวม/ไม่ลบ — รายงานกลุ่มเบอร์ซ้ำเป็น id ให้แก้มือ).
  skip-tracing ที่ส่งเบอร์เดิมมาจะซ่อม hash/ciphertext/รูปแบบของแถวลูกหนี้เองในทรานแซกชันเดียวกัน.

**กติกาลำดับล็อก (ห้ามฝ่า — ฝ่าแล้วได้ deadlock `40P01` เป็น 500 ดิบ):**
1. ล็อกเบอร์เป็น **คำสั่งแรก** ของทรานแซกชัน
2. **หนึ่งเบอร์ต่อทรานแซกชัน** (ถ้าวันหน้าต้องล็อกหลายเบอร์ ต้องเรียงคีย์ก่อน)
3. **ห้ามล็อกหลัง** `lockCreditCustomer` / ล็อกแถวลูกค้า (`FOR NO KEY UPDATE`, UPDATE แถวลูกค้า)
   หรือหลัง advisory lock `contact:code` (`ContactResolverService.nextContactCode`) — `create()` ล็อกเบอร์
   ก่อนแล้วค่อยถึง `contact:code` ถ้ามีทางไหนกลับลำดับ = คู่ deadlock
4. **ห้ามใส่ใน `ContactResolverService.ensureRole`** — ตอนรับซื้อ (trade-in accept) ถือ `contact:code`
   อยู่แล้วเมื่อถึง ensureRole
5. งานที่เปิดทรานแซกชันของตัวเอง (`absorbPlaceholder`, `ensureForRoom`) ต้องอยู่**นอก**ทรานแซกชันที่ถือล็อกเบอร์

ล็อกช่วยเฉพาะผู้เขียนที่เรียกมัน และการตรวจซ้ำฝั่งพนักงานหาด้วย `phone_hash` อย่างเดียว ⇒ แถวที่มีเบอร์
plaintext แต่ไม่มี hash (หรือรูปแบบเบอร์ไม่ normalize) ยังมองไม่เห็น — ต้องซ่อมข้อมูลเก่าแยกต่างหาก.
อีเมลยังไม่มีล็อก (นอกขอบเขต).

## สถานะสินค้า & IMEI (Phase 5)

> **ทำไมอยู่ในไฟล์นี้ ไม่ใช่ `accounting.md`:** ทั้งหัวข้อเป็นเรื่อง **ความถูกต้องของ
> ข้อมูล** — partial unique index, ความหมายของ soft delete, และด่านที่คุม state
> transition ของ `Product` — ไม่มี JE ใหม่แม้แต่ใบเดียวในเฟสนี้. `accounting.md`
> คือบ้านของผัง/เทมเพลต/รอบจ่าย; เรื่อง "IMEI เดียวกันมีได้กี่แถว" กับ "ลบสินค้าได้
> เมื่อไร" อยู่ใต้กติกา Prisma/PostgreSQL. (เฟสนี้คือ Phase 5 ของ workbook
> `docs/superpowers/specs/2026-08-19-device-swap-netting-cancel-workbook-design.md` §7
> — Phase 1-4 อยู่ใน `accounting.md` ตามเดิม)

### IMEI ซ้ำถูกกันด้วย partial unique index อยู่แล้ว (T5-C12)

```sql
-- migration 20260525200000_product_imei_partial_unique
CREATE UNIQUE INDEX "products_imei_serial_active_unique"
  ON "products" ("imei_serial")
  WHERE "deleted_at" IS NULL;
```

**ตั้งใจให้ IMEI กลับมาใช้ใหม่ได้หลังแถวเดิมถูกลบ** — ไม่ใช่ช่องโหว่ที่ลืมปิด:
เดิมเป็น `UNIQUE` ธรรมดา ⇒ เครื่องที่ตัดจำหน่าย/ถูกลบไปแล้ว **บล็อก IMEI นั้นตลอดกาล**
ซึ่งผิดกับธุรกิจรับซื้อมือสอง (เครื่องเดิมกลับเข้ามาขายซ้ำได้จริง เช่น ตัดหนี้สูญ →
อีกหลายเดือนลูกค้าเอาเครื่องเดิมมาเทิร์น → `trade-in.service.ts accept()` ต้องสร้าง
`Product` แถวใหม่ด้วย IMEI เดิม). Prisma เขียน partial unique ไม่ได้ ⇒ `@unique` บน
`imeiSerial` ใน `schema.prisma` **ยังอยู่** (คงชนิด TS) แต่ระดับ DB ถูกสลับเป็น partial
index ตาม migration ข้างบน. ทุก service ที่เช็คซ้ำเองต้องกรอง `deletedAt: null` ให้ตรงกับ DB.

**ผลที่ตามมา (สำคัญที่สุดของเฟสนี้):** เมื่อ "แถวหลุดจาก index" = "IMEI ว่าง" การกระทำ
สองอย่างจึงเทียบเท่ากันเชิงความเสี่ยง — **ลบสินค้า** (ทั้งแถวหลุด) และ **แก้ IMEI**
(ค่าเดิมหลุด). ทั้งคู่ต้องผ่านด่านเดียวกัน.

### `product-hold.util.ts` — ด่านเดียวของ "เครื่องนี้ยังถูกถือครองอยู่ไหม"

`assertProductNotHeld(client, product, action, subjectFields?)` —
`apps/api/src/modules/products/product-hold.util.ts` ใช้ร่วมกัน **ทั้ง
`ProductsService.remove()` (ลบ) และ `ProductsService.update()` (แก้ IMEI/Serial)**.

**ทำไมการลบเคยเป็นช่องขายซ้ำ:** ก่อน Phase 5 `remove()` ไม่มี guard เลย ⇒ ลบเครื่องที่
สัญญา ACTIVE ถืออยู่ได้ → IMEI ว่างในสายตา index → รับเครื่องเดิมเข้าสต็อกใหม่ → **ขาย/
จัดไฟแนนซ์ซ้ำบนเครื่องที่ยังผ่อนไม่จบ**. การแก้ IMEI แย่กว่าอีกชั้น เพราะนอกจากปลด slot
แล้วยัง **ตัดสาย สัญญา↔เครื่อง เงียบ ๆ** (MDM จะไปล็อกผิดเครื่อง) — และ PATCH มีสิทธิ์
กว้างกว่า DELETE จึงเป็นประตูที่หลวมกว่า.

4 ชั้นที่ด่านตรวจ (เรียงตามลำดับจริงในโค้ด):

| ชั้น | ตรวจอะไร | ทำไมต้องมีชั้นนี้ |
|---|---|---|
| 1 | `product.status` ∈ `RESERVED` / `SOLD_INSTALLMENT` / `REPOSSESSED` | เคสตรงไปตรงมา — แต่ละสถานะมีข้อความบอก **ทางออก** ของตัวเอง (`HELD_STATUS_REMEDY`) |
| 2 | มี `Contract` ที่ `status notIn FINISHED_CONTRACT_STATUSES` อ้างอยู่ | กันสถานะเพี้ยน (เป็น `IN_STOCK` ทั้งที่สัญญายังเดิน — ข้อมูลเก่า/แก้มือ) |
| 3 | มี `ProductReservation` `ACTIVE` ที่ยังไม่หมดอายุ | **flow จองบนเว็บไม่แตะ `product.status` เลย** ⇒ ชั้น 1 มองไม่เห็น |
| 4 | มี `OnlineOrder` ที่ `status notIn RELEASED_ONLINE_ORDER_STATUSES` | จ่ายเงินแล้วแต่ fulfilment ค้าง — ก็ไม่แตะ `product.status` เช่นกัน |

- `FINISHED_CONTRACT_STATUSES` และ `RELEASED_ONLINE_ORDER_STATUSES` เป็น **exclude list
  (`notIn`) ไม่ใช่ include list** โดยตั้งใจ — enum value ใหม่ที่เพิ่มวันหลังจะถูก "กันไว้
  ก่อน" อัตโนมัติ ไม่หลุด guard เงียบ ๆ.
- `TERMINATED` / `DEFAULT` **ไม่อยู่** ใน `FINISHED_CONTRACT_STATUSES`: บอกเลิกสัญญาแล้ว
  แต่ยังไม่ได้ยึดเครื่องคืน = ยังถือครอง. เส้นทางยึด/ตัดหนี้สูญไปลงจอดที่
  `CLOSED_BAD_DEBT` ซึ่งอยู่ในลิสต์.
- `PAYMENT_RECEIVED_UNFULFILLABLE` **อยู่** ในลิสต์ที่ปล่อยได้ (แพ้ race — เครื่องถูกขาย
  ให้คนอื่นไปแล้ว ออเดอร์นี้รอคืนเงิน ไม่ได้ถือเครื่องตัวนี้).
- `changedIdentityFields()` ตัดสินว่า "แก้จริงไหม" — ไม่ส่งมา = ไม่แตะ, ส่งค่าเดิม = ผ่าน,
  **ล้างค่า (null/ว่าง) นับเป็นการแก้** เพราะปลด slot เหมือนกัน.

**ชั้น 0 + การกระทำที่สาม (final review I-1, 2026-08-22):** `RESTORE_TO_CONTRACT` —
"ชุบชีวิตสัญญาเดิมกลับมาบนเครื่องเก่า" ตอน **ยกเลิกเปลี่ยนเครื่อง**
(`contract-exchange-cancel.service.ts` ทั้ง MEMO และ FINALIZED). คำถามเดียวกันเป๊ะ
("เครื่องนี้ถูกผูกไปที่อื่นแล้วหรือยัง") แค่คนละทิศ: DELETE/CHANGE_IDENTITY ปลดเครื่อง
**ออกจาก** รายการที่ยังเดิน ส่วน RESTORE เอาเครื่อง **กลับเข้า** รายการที่หยุดไปแล้ว.

- **ทำไมเพิ่งเป็นปัญหา:** Task 3 ทำให้ `REFURBISHED → IN_STOCK` เป็นปุ่มชั้นหนึ่ง
  ("นำเข้าคลังพร้อมขาย") + คำตัดสินเจ้าของ 2026-07-31 ให้ยกเลิก swap ได้ทุกเมื่อ ⇒
  finalize → เครื่องเก่า `REFURBISHED` → กดปุ่ม → `IN_STOCK` → POS ขายให้ลูกค้า B →
  ยกเลิก swap → เครื่องเก่าถูก flip กลับเป็น `SOLD_INSTALLMENT` + สัญญาเก่า `ACTIVE`
  = **เครื่องเดียวมีทั้งใบขายของ B และสัญญาผ่อนที่ยังเดินของ A**
- **ต่างจากสองการกระทำเดิมแค่ "สถานะไหนแปลว่าถูกผูกไปแล้ว"** ซึ่งเป็นตาราง override
  ต่อ action ในไฟล์เดียวกัน (`RESTORE_ONLY_HELD_REMEDY`) ไม่ใช่ตรรกะคนละชุด:
  `SOLD_CASH`/`SOLD_RESELL` **จงใจ** ไม่อยู่ใน `HELD_STATUS_REMEDY` (ลบ/แก้ IMEI ของ
  เครื่องที่ขายสดจบแล้วทำได้) แต่เป็นเคส **หลัก** ของ RESTORE
- **ชั้น 0 ใหม่ — `product.deletedAt`**: RESTORE อ่านเครื่องเก่าตรง ๆ จาก tx (Prisma ไม่
  กรอง soft-delete ให้) ต่างจาก `remove()`/`update()` ที่โหลดผ่าน `findOne()` ซึ่งปฏิเสธแถว
  ที่ถูกลบอยู่แล้ว ⇒ ชั้นนี้เป็น no-op สำหรับสองการกระทำเดิม
- **ที่ผ่านได้:** `REFURBISHED` / `IN_STOCK` / `DAMAGED` — เครื่องยังอยู่บนชั้น
- **ที่ได้มาฟรีจากการ reuse:** ชั้น 2-4 (สัญญาใบอื่นที่ยังไม่จบ / จองบนเว็บ / ออเดอร์
  ออนไลน์ค้าง) — **สองอย่างหลังไม่แตะ `product.status` เลย** ⇒ ถ้าเขียนด่านใหม่ที่เช็ค
  เฉพาะสถานะ จะมองไม่เห็นทั้งคู่

**ห้ามเขียนด่านชุดที่สอง** — เงื่อนไขใหม่ให้เติมในไฟล์นี้ไฟล์เดียว.

### `product-enter-stock.util.ts` — ประตูเข้า `IN_STOCK` ทั้งหมด

`IN_STOCK` = "ขายที่ POS ได้ทันที" (`sale-writer.service.ts:125` รับเฉพาะสถานะนี้ และ
`deletedAt` ต้องเป็น null) ⇒ **ประตูที่หลวมที่สุดคือกติกาจริง** ทุกประตูที่คนกดจึงผ่าน
helper เดียวกัน (`apps/api/src/modules/products/product-enter-stock.util.ts`):

| ประตู | ด่านราคา | `via` ใน AuditLog |
|---|---|---|
| `ProductsService.returnToStock` — ปุ่ม "นำเข้าคลังพร้อมขาย" | บังคับ **ยืนยันราคา** (ดูล่าง) | `BUTTON` |
| `ProductsService.update` — PATCH เปลี่ยนสถานะด้วยมือ | บังคับ **มีราคา** (`assertSellableOnEnterStock`) · **มือถือมือสองห้าม** (`assertUsedPhoneStockEntry` — ต้องผ่าน "ยืนยันรูปครบ" · 2026-12-03) · มือถือมือสองตั้ง "ซ่อมแล้ว" ด้วยมือไม่ได้ | `PATCH` |
| `ProductPhotosService.completePhotos` — ยืนยันรูป 6 มุม | **soft gate** (ดูล่าง) | `PHOTO_COMPLETE` |

**สามประตูนี้ + stock adjustment `FOUND` (ตอนเจ้าของอนุมัติ — `StockAdjustmentsService.approve`) เรียก `ReceivingAcceptanceJournal.bookIfPending` ใน tx เดียวกับการเปลี่ยนสถานะ**
— เครื่องจากใบสั่งซื้อที่ยังรอถ่ายรูปลงบัญชีรับสินค้าตอนนี้ (คำตอบฝ่ายบัญชี 2026-09-30 ข้อ 8). ที่อื่นที่เขียน `IN_STOCK`
(ยกเลิกสัญญา/ใบขาย/เปลี่ยนเครื่อง · ปลดจอง · ปลดของแถม) เป็นการคืนสภาพเครื่องที่เคยเข้าคลังมาแล้ว จึงไม่ต้องเรียก.
ประตูใหม่ที่พาเครื่องจากสถานะก่อนเข้าคลังมา `IN_STOCK` ต้องเรียกด้วย — กติกาเต็ม + กติกากดพร้อมกันใน
`.claude/rules/accounting.md` หัวข้อ "รับสินค้าเข้าจากใบสั่งซื้อ".

**หน้าเพิ่มสินค้า (`ProductsService.create`) — มือถือมือสอง (คำตัดสินเจ้าของ 2026-12-03):** กติกาเดียวกับ `po-receiving` —
`resolveUsedPhoneCreateStatus`: รูปครบ 6 มุม = `IN_STOCK` (ด่านราคาเดิมของ create) · ไม่ครบ = `PHOTO_PENDING` (แถว `ProductPhoto` เก็บมุมที่ถ่ายแล้ว
`isCompleted = false` → เข้าคิว "รอถ่ายรูป" ที่มา "เพิ่มเอง") · สถานะที่ส่งมาไม่ตรงกติกา = 400 ไม่เปลี่ยนให้เงียบ ๆ · หน้าเว็บไม่ส่งสถานะของมือสอง ·
ไม่มีใบรับของ ⇒ "ยืนยันรูปครบ" ไม่ลงบัญชี (`bookIfPending` คืน `null`) · ต่างจาก `po-receiving` เรื่องเดียว: ไม่มีราคา = 400 (หน้าบังคับกรอกราคาอยู่แล้ว)
ไม่ใช่ส่งเข้าคิว · แท็บเล็ตไม่มีหมวดมือสองแยก จึงใช้เฉพาะ `PHONE_USED`

**ช่องที่รู้และยอมรับ (คำตัดสินเจ้าของ 2026-12-03):** (ก) เปลี่ยนหมวดมือสอง → มือถือใหม่ (สถานะเดิมรอถ่ายรูป) แล้วค่อย PATCH เป็นพร้อมขาย = ข้ามรูปได้ — ยอมรับเป็นทางแก้หมวดที่บันทึกผิด · มี audit `PRODUCT_RETURNED_TO_STOCK` via `PATCH` · ปักด้วยเทส `products.service.spec.ts` · (ข) ปุ่ม "ไม่รับเข้าคลัง" (`PoReceivingService.rejectQC` — เมนู รอถ่ายรูป) ผ่านด่าน `assertProductNotHeld(DELETE)` + `resolveBookedInventory` เหมือนลบสินค้าแล้ว · ผู้จัดการสาขากดได้ (ต่างจาก DELETE ที่เป็น OWNER) · ยังไม่ตรวจสาขาของเครื่อง (มีมาก่อน)

ทุกประตูเขียน AuditLog รูปเดียวกัน (`ENTER_STOCK_AUDIT_ACTION = 'PRODUCT_RETURNED_TO_STOCK'`,
`enterStockAuditData()`) ที่บันทึกราคาเก่า→ใหม่เสมอ ⇒ ตรวจย้อนได้ว่าเครื่องไหนเข้าคลังโดย
ไม่มีการยืนยันราคา (`newValue.via !== 'BUTTON'` และราคาใน `newValue` เท่ากับ `oldValue`).

ประตูที่ **จงใจไม่ผ่าน** helper (ตรวจครบทุกจุดที่เขียน `status: 'IN_STOCK'` เมื่อ 2026-08-22):
`po-receiving` (ของใหม่ ตั้งราคาในใบเดียวกัน — และตั้งแต่ 2026-09-07 **มือสองที่ถ่ายรูป 6 มุมครบ
ตอนรับ + มีราคาในใบเดียวกัน** ก็เข้า `IN_STOCK` ตรงทางนี้ โดยแถว `ProductPhoto` ถูกสร้างใน tx เดียวกัน
`isCompleted = true`; ถ่ายไม่ครบ/ไม่มีราคา → `PHOTO_PENDING` เข้าคิว "รอถ่ายรูป" เก็บมุมที่ถ่ายแล้วไว้) ·
`stock-adjustments` reason `FOUND`
(มี allow-list ของตัวเอง + **เจ้าของอนุมัติทุกใบ** ตั้งแต่ 2026-10-05 ก้อน 3 + แถว `StockAdjustment` เป็นหลักฐาน) · เส้นทาง **ยกเลิก**
สัญญา/เปลี่ยนเครื่อง/**ใบขาย** (`SaleVoidService` — เพิ่ม 2026-08-23, คลาสเดียวกัน: ตอนขาย
`verifyProductInStock`/`markBundleProductsSold` บังคับว่าต้องเป็น `IN_STOCK` มาก่อน และไม่มี flow
ไหนแตะราคาระหว่างขาย ⇒ เครื่องกลับมาพร้อมราคาของตัวเอง + audit `SALE_VOIDED` ของ flow นั้นเอง;
ด่านก่อนคืนคือ `assertProductNotHeld(..., 'RESTORE_TO_STOCK')` ไม่ใช่ด่านราคา) ·
**ปลดจอง** `RESERVED → IN_STOCK` (benign โดยโครงสร้าง: ต้องเป็น `IN_STOCK` มีราคาอยู่ก่อน
จึงถูกจองได้ การปลดจองคือคืนสภาพเดิม) · `tooltify-stock-parser.ts` (migration ข้อมูลเก่า
อ่านราคาจากชีตแถวเดียวกัน).

#### `FOUND_POLICY` — allow-list ของเหตุผล "พบของ"

`stock-adjustments.service.ts` — ประกาศด้วย `satisfies Record<ProductStatus, ...>` ⇒
**สถานะใหม่ใน enum จะ compile ไม่ผ่านจนกว่าจะตัดสินใจ**ว่าอยู่ฝั่งไหน. `toInStock: true`
มีแค่ 3 สถานะที่ "พบของที่หายไป" มีความหมายจริง: `LOST` / `DAMAGED` / `WRITTEN_OFF`.

ทำไมต้องเป็น allow-list ไม่ใช่ deny ทีละสถานะ: รอบก่อนปฏิเสธเฉพาะ `REFURBISHED` แต่
`repossessions.service.ts` ตั้ง `REPOSSESSED` ตอนยึด (`REFURBISHED` มาทีหลังตอน
`markReadyForSale` ที่บังคับตีราคาใหม่) ⇒ **เครื่องยึดที่ยังถือราคาขายเดิมไหลเข้า `IN_STOCK`
ทางนี้ได้ โดยไม่เช็คราคา ไม่มี AuditLog เข้าคลัง** ทั้งที่ปุ่มนำเข้าคลังปฏิเสธมัน. allow-list
ปิดสถานะที่ยังไม่มีใครนึกถึงด้วย (`SOLD_INSTALLMENT → IN_STOCK` แย่กว่าอีก).

สถานะที่ `toInStock: false` **ยังกู้แถวที่ถูก soft-delete คืนได้** (`deletedAt: null`) แต่
กลับไปสถานะเดิมของมัน ไม่ใช่ `IN_STOCK` — **นี่คือทางกู้เครื่องที่ถูกลบทางเดียวที่ระบบมี**
จึงห้ามปิด แต่ต้องไม่กลายเป็นประตูลัดเข้าคลัง. `ADJUSTMENT_PENDING` อยู่ฝั่ง `toInStock: false`
(hint: ให้เจ้าของพิจารณา/ยกเลิกคำขอก่อน). ตั้งแต่ก้อน 3 (2026-10-05) `FOUND` เป็น **คำขอ** —
ผลข้างบนเกิดตอน**เจ้าของอนุมัติ** (`StockAdjustmentsService.approve`) ไม่ใช่ตอนส่งคำขอ; ช่องค้นเครื่องของ
ฟอร์ม (`GET /stock-adjustments/lookup?reason=FOUND`) **รวมแถวที่ถูก soft-delete** แล้ว.

#### ตัดสต๊อกต้องผ่านคำขอ — `ADJUSTMENT_PENDING` + ช่องทาง PATCH/DELETE ปิดแล้ว (ก้อน 3 · 2026-10-05)

เหตุผล **สูญหาย / เสียหาย / ตัดจำหน่าย** ไม่ใช่การแก้สถานะด้วยมืออีกต่อไป (คำตัดสินเจ้าของ: เจ้าของอนุมัติทุกใบ ·
กติกาบัญชีใน `accounting.md` หัวข้อ "ตัดสินค้า"):

```
IN_STOCK / PHOTO_PENDING / QC_PENDING / INSPECTION / REFURBISHED / PO_RECEIVED  (+ DAMAGED เฉพาะ WRITE_OFF)
   ──คำขอ LOST/DAMAGED/WRITE_OFF──▶ ADJUSTMENT_PENDING ──อนุมัติ──▶ LOST (ลบ) · WRITTEN_OFF (ลบ) · DAMAGED (คงในสต๊อก)
                                        └─ไม่อนุมัติ / ผู้ขอยกเลิก──▶ previousStatus (คืนสถานะเดิม ไม่ใช่ IN_STOCK เสมอ)
LOST / DAMAGED / WRITTEN_OFF (รวมแถวที่ถูกลบ) ──คำขอ FOUND + อนุมัติ──▶ IN_STOCK (+ bookIfPending) · แถวที่ถูกลบสถานะอื่น → กู้แถว คงสถานะเดิม
```

- **เครื่องจากใบสั่งซื้อที่ยังไม่เข้าคลัง ขอตัดสินค้าไม่ได้ (2026-10-06 — เจ้าของ "เครื่องไม่ผ่าน คืน supplier เลย")**: มีแถว `GoodsReceivingItem`
  ที่ `journalEntryId` ว่าง + ยังอยู่ในคิวรอถ่ายรูป `PHOTO_PENDING` (ปุ่มตีกลับมีจริงเฉพาะสถานะนี้) ⇒ `StockAdjustmentsService.poUnbookedBlock` ปฏิเสธคำขอ `LOST`/`DAMAGED`/`WRITE_OFF` ที่ `createRequest`
  (400 ชี้เมนู รอถ่ายรูป › ไม่รับเข้าคลัง = `PoReceivingService.rejectQC` ซึ่งรับเฉพาะ `PHOTO_PENDING`) และ `preview.blockedReason` ปิดปุ่มส่งบนฟอร์ม ·
  `CORRECTION`/`OTHER` ยังขอได้ · เครื่องที่ไม่มีใบรับของ (ยอดยกมา / เพิ่มด้วยมือ) ยังตัดได้แบบไม่มี JE + Todo แจ้งฝ่ายบัญชีตามเดิม · เครื่องจาก PO ที่ถูกเปลี่ยนสถานะมือออกจากคิว (INSPECTION/REFURBISHED/DAMAGED ฯลฯ) **ไม่บล็อก** — ไม่มีปุ่มตีกลับและไม่มีหน้าจอตั้ง PHOTO_PENDING กลับ จึงใช้ทางเดิม (ไม่มี JE + Todo แจ้งฝ่ายบัญชี; ผลตรวจทานอิสระ 2026-10-06).
- `ADJUSTMENT_PENDING` เป็นสถานะที่ **service คำขอตั้ง/ปลดเองเท่านั้น** — `assertManualStatusChangeAllowed` ปฏิเสธทั้งปลายทาง
  (`ADJUSTMENT_TARGET_DENY` = `DAMAGED`/`LOST`/`WRITTEN_OFF`/`ADJUSTMENT_PENDING` → ข้อความชี้เมนู คลังสินค้า › ตัดสินค้า) และต้นทาง
  (`ADJUSTMENT_PENDING → *` → ให้เจ้าของพิจารณา/ยกเลิกคำขอก่อน). `DAMAGED → REFURBISHED` (ซ่อมเสร็จ) ยังแก้มือได้ตามเดิม.
- POS / จอง / โอน / ด่านขาย (`sale-product-policy` · `stock-reservation` · `shop-catalog` · `/products?status=IN_STOCK`) กรอง `IN_STOCK`
  อยู่แล้ว ⇒ เครื่องที่รออนุมัติหายจากผลค้นหาโดยโครงสร้าง ไม่ต้องมีด่านชุดที่สอง. `wipe-stock-go-live` STATUS_CLASS จัด
  `ADJUSTMENT_PENDING` เป็น `SHELF`. ทุก `satisfies Record<ProductStatus, …>` ต้องมีคีย์นี้ (compile บังคับ).
- **หนึ่งคำขอ PENDING ต่อเครื่อง** — partial unique `stock_adjustments_one_pending_per_product ON (product_id) WHERE status = 'PENDING_APPROVAL'
  AND deleted_at IS NULL` (SQL-only ใน migration `20261019000000_stock_adjustment_requests`; P2002 → 409 ไทย) · คำขอมี `requestNumber`
  `SA-YYYYMMDD-NNNN` (advisory lock ต่อวันไทย — `StockAdjustmentNumberService`) · แถวก่อน migration = `APPROVED` ไม่มีเลข.
- **`ProductsService.remove()`** เพิ่มชั้นที่ 5 ต่อจาก `assertProductNotHeld`: `resolveBookedInventory(prisma, id).booked` → 400 "ลงบัญชี
  สินค้าคงคลังแล้ว … ใช้เมนู ตัดสินค้า › ตัดจำหน่าย" — ลบตรงได้เฉพาะเครื่องที่ไม่เคยลงบัญชีรับเข้า (ของยกมา / เพิ่มด้วยมือ / PO ที่ยังรอถ่ายรูป).
- `assertProductNotHeld` ได้ action ที่ 5 `STOCK_ADJUST` (verb "ขอตัดสินค้าไม่ได้") — ตารางเดียว ห้ามเขียนด่านชุดที่สอง.
- รูปหลักฐานของคำขอ = key ใน storage (`stock-adjustments/<yyyymmdd>/<uuid>.<ext>`) **ไม่ใช่ data URI** (บทเรียนก้อน 2) — แถวยุคเก่าที่เป็น
  `data:` ถูกข้ามตอนสร้างลิงก์ดู.

#### คำตัดสินเจ้าของ 2026-08-21 + ทำไมต้องบังคับยืนยันราคา

**คำตัดสิน:** มีปุ่ม "นำเข้าคลังพร้อมขาย" ให้หน้าร้านกดเอง (`REFURBISHED → IN_STOCK` +
AuditLog) — **POS ยังขายเฉพาะ `IN_STOCK` เหมือนเดิม** ไม่ขยายให้ขาย `REFURBISHED` ตรง ๆ
(สเปค §7 ข้อ 2 เขียนไว้อีกอย่าง — ดูหัวข้อ "spec §7 ต่างจากความจริงตรงไหน" ล่าง).
`REFURBISHED → IN_STOCK` จึงอยู่ใน `MANUAL_TRANSITION_DENY` (`product-status.util.ts`) —
**เฉพาะคู่นี้** ไม่ยัด `REFURBISHED` เข้า `SYSTEM_MANAGED_STATUSES` ทั้งสถานะ เพราะระบบ
**ตั้ง** REFURBISHED (ยึดเครื่อง / เปลี่ยนเครื่อง A.4) แต่ไม่มี flow ไหน **ปลด** มัน ⇒
เหมารวมจะบล็อก `REFURBISHED → DAMAGED` (ตรวจแล้วเจอเสียเพิ่ม) และ `DAMAGED → REFURBISHED`
(ซ่อมเสร็จ) = เครื่องค้างสถานะถาวร.

**เหตุผลเชิงธุรกิจของด่านราคา:** เครื่องมือสองที่รับคืน (ยึด / เปลี่ยนเครื่อง / รับเทิร์น)
**ถือราคาตอนเป็นเครื่องใหม่ติดตัวมาด้วย** — `cashPrice`/`installmentPrice` และแถว
`ProductPrice` ที่ตั้งไว้ตั้งแต่ขายรอบแรกยังอยู่ครบ และ **ระบบไม่มี flow "ล้างราคา" เลย**
(ฟอร์มแก้ราคาปล่อยช่องว่าง ⇒ `undefined` ⇒ ไม่แตะคอลัมน์; `PriceManagementModal` ปฏิเสธ
ยอด `<= 0`; `removePrice` เป็น soft delete ที่ปฏิเสธเมื่อเหลือแถวเดียว) ⇒ ถ้าปล่อยเข้าคลัง
โดยไม่ยืนยัน **ราคาเครื่องใหม่จะกลายเป็นราคาตั้งต้นที่ POS/บอทหยิบไปขายเครื่องมือสอง**.
ด่านจึงตรวจ **สองที่**: คอลัมน์ (`cashPrice`/`installmentPrice`) และแถว `ProductPrice` ที่
`syncPriceRowsFromColumns` จะ **ไม่** ทับ (`unconfirmedLeftoverPrices` mirror ตรรกะการเลือก
เป้าหมายของ sync ตรง ๆ — label ตรงก่อน แล้วค่อย default row) — เพราะ POS/บอทหยิบ
`isDefault take:1` ไปขาย ไม่ได้อ่านคอลัมน์อย่างเดียว.

#### `completePhotos` = soft gate (ตั้งใจ ไม่ใช่ด่านหลุด)

ยืนยันรูป 6 มุม **สำเร็จเสมอ** — แต่เลื่อนเป็น `IN_STOCK` เฉพาะเมื่อเครื่องมีราคาแล้ว
(ไม่มีราคา = รูปถูกบันทึก สถานะคง `PHOTO_PENDING`). ปฏิเสธทั้งใบไม่ได้เพราะ **สายรับซื้อ/
เทิร์นสร้างเครื่องเป็น `PHOTO_PENDING` โดยยังไม่มีราคา และ `SALES` ตั้งราคาเองไม่ได้** ⇒
พนักงานถ่ายรูปจะตันทั้งงาน ทั้งที่งานของเขาเสร็จแล้วจริง. ราคามาทีหลัง แล้วค่อยเข้าคลัง
ผ่านปุ่ม/PATCH.

### State diagram: workbook เทียบสถานะจริงในระบบ

สเปค §7 ข้อ 3 สั่งให้ "ตรวจ flow ปัจจุบันให้ตรง state diagram ของ workbook" — ทำโดย
**พิสูจน์ด้วย integration test บน DB จริง แทนการสร้าง state machine กลางตัวใหม่**
(state machine กลางจะเป็นกติกาชุดที่สองซ้อนกับด่านที่มีอยู่):

```
รับสินค้า (PO/รับเข้าตรง): ใหม่/อุปกรณ์ ──▶ IN_STOCK · มือสองครบ 6 มุม + ราคา ──▶ IN_STOCK
                           มือสองไม่ครบ ──▶ PHOTO_PENDING ──(ถ่ายครบ + มีราคา — completePhotos)──▶ IN_STOCK
เพิ่มสินค้าเอง (มือสอง):   ครบ 6 มุม + ราคา ──▶ IN_STOCK · ไม่ครบ ──▶ PHOTO_PENDING ──(ยืนยันรูปครบ)──▶ IN_STOCK
                           (PATCH เป็นพร้อมขาย/ซ่อมแล้วไม่ได้ — assertUsedPhoneStockEntry)
รับซื้อมือสอง (trade-in) ──▶ PHOTO_PENDING ──(ถ่ายครบ + ตั้งราคา)──▶ IN_STOCK ──(POS)──▶ SOLD_CASH
                                                                        │
                                                   (เปิดสัญญา) ─────────┴──▶ SOLD_INSTALLMENT
                                                                                  │
   ┌────────────────────────┬─────────────────────────────────────────────────────┤
   │ ยึดเครื่อง (JP5)        │ เปลี่ยนเครื่อง (A.4)                                  │ ยกเลิกสัญญา
   ▼                        ▼                                                     ▼
REPOSSESSED             REFURBISHED                                            IN_STOCK
   │ ปุ่ม "พร้อมขาย"          │ ปุ่ม "นำเข้าคลังพร้อมขาย"                      (คืนพร้อมราคาเดิม)
   │ markReadyForSale        │ (ยืนยันราคา)
   │ (สองราคา: สด+ผ่อน       ▼
   │  ล้างรูป 6 มุมชุดเก่า)   IN_STOCK
   ▼
PHOTO_PENDING ──(ถ่ายครบ 6 มุม — completePhotos, ราคาผ่านแล้ว)──▶ IN_STOCK ──(POS)──▶ SOLD_CASH (ปิดแถวยึด)
```

**2026-09-07 (คำสั่งเจ้าของ "ยึดเครื่องคืนต้องมีเหมือนรับซื้อมือสอง"):** เครื่องยึดเลิกใช้ `REFURBISHED` +
ปุ่มนำเข้าคลัง — `markReadyForSale` รับ `{ resellPrice, installmentPrice }` (ทั้งคู่บังคับ เพราะเครื่องยังถือ
ราคาผ่อนตอนเป็นเครื่องใหม่) เขียนสองราคา + sync แถวราคา, ล้าง `ProductPhoto` ชุดเก่า, ตั้ง `PHOTO_PENDING`
แล้วปล่อยให้ `completePhotos` พาเข้า `IN_STOCK`. `RepossessionsService.update()` **ปฏิเสธ** `status:
'READY_FOR_SALE'` (ประตูเดียวคือปุ่ม). `REFURBISHED` เหลือเฉพาะสายเปลี่ยนเครื่อง (A.4) ซึ่งยังใช้ปุ่ม
นำเข้าคลังตามเดิม — ยังไม่เคาะว่าจะเข้าคิวรอถ่ายรูปด้วยไหม (ต้องมีขั้นตั้งราคาใหม่ก่อน).
`QC_PENDING` เลิกใช้: `POST qc-confirm`/`confirmQC` ถูกถอด, ตั้งมือเป็นปลายทางไม่ได้
(`RETIRED_TARGET_STATUSES`), คิว `qc-pending` = `PHOTO_PENDING` อย่างเดียว + `source`/`photoAngles` ต่อแถว.

ปักไว้ที่ `apps/api/src/modules/contracts/__tests__/product-lifecycle.integration.spec.ts`
(5 เคส บน DB จริง): เครื่องเดียวเปิดสองสัญญาพร้อมกันไม่ได้ · ขายสดซ้ำไม่ได้ · **ห่วงโซ่
ลบเครื่อง → รับ IMEI เดิมเข้าใหม่ → ขายซ้ำ ถูกปิดครบสาย** · MEMO exchange → `REFURBISHED`
→ ปุ่มนำเข้าคลัง → ขาย POS ได้ · ยึดเครื่อง `SOLD_INSTALLMENT → REPOSSESSED → (พร้อมขาย สองราคา)
PHOTO_PENDING → (ถ่ายครบ 6 มุม) IN_STOCK → SOLD_CASH` + `update()` ปฏิเสธ READY_FOR_SALE ผ่าน PATCH.
ส่วนด่าน `deletedAt` ของการเปิดสัญญา/เปลี่ยนเครื่อง (รวม race ภายใน tx)
อยู่ที่ `product-guard.integration.spec.ts`. ทั้งสองไฟล์อยู่ใต้
`src/modules/contracts/__tests__/` ซึ่ง CI glob ครอบแล้ว (เพิ่มไว้ตั้งแต่ Phase 3).

### ของแถม — อุปกรณ์เสริมเท่านั้น + เดินตามเครื่องหลักในสัญญาผ่อน (คำตัดสินเจ้าของ 2026-09-20)

Spec: `docs/superpowers/specs/2026-09-20-installment-contract-freebies-design.md`

- **ของแถมเลือกได้เฉพาะหมวด `ACCESSORY`** ทั้ง POS และสัญญาผ่อน — แหล่งเดียวของกติกา+ข้อความ:
  `sales/services/bundle-policy.ts` `assertBundleIsAccessory` (เดิม POS รับสินค้าพร้อมขายอะไรก็ได้ ⇒ แถมมือถือ
  ทั้งเครื่องราคา 0 บาทได้). หน้าจอกรองด้วย `category=ACCESSORY` (`components/bundle/BundleSearch.tsx`)
- **สัญญาผ่อน**: `Contract.bundleProductIds` — วงจรอยู่ใน `contracts/services/contract-bundle.util.ts` ไฟล์เดียว:
  สร้างสัญญา `IN_STOCK → RESERVED` · แก้ไข (`PATCH /contracts/:id/bundles`, DRAFT เท่านั้น) · ลบร่าง `→ IN_STOCK` ·
  เปิดใช้ `RESERVED → SOLD_CASH` + คัดลอกลง `Sale.bundleProductIds` (ตัวที่ขาต้นทุนของ `ShopInventoryTransferTemplate`
  อ่าน) · ยกเลิกสัญญา `SOLD_CASH → IN_STOCK`. ยึดเครื่อง/เปลี่ยนเครื่องไม่แตะของแถม
- ของแถมที่ `RESERVED` ติดด่านชั้น 1 ของ `product-hold.util` (ลบ/แก้ IMEI ไม่ได้) เหมือนเครื่องหลัก — แต่ **ชั้น 2
  มองไม่เห็นมัน** (สัญญาอ้างเครื่องหลักผ่าน `productId` ส่วนของแถมอยู่ในอาร์เรย์) ⇒ ของแถมที่สถานะเพี้ยนเป็น
  `IN_STOCK` ทั้งที่สัญญายังถืออยู่จะหลุดด่าน. ยอมรับได้วันนี้: `sellContractBundles` ตรวจ `count` ตอนเปิดใช้และ
  ล้มทั้ง tx พร้อมชี้ปุ่ม "แก้ไข" ที่การ์ดของแถม

### spec §7 ต่างจากความจริงตรงไหน (อ่านก่อนเชื่อสเปค)

| สเปคเขียนว่า | ความจริงในโค้ด |
|---|---|
| ต้องเพิ่ม guard กัน IMEI ซ้ำ (ข้อ 1) | **กันอยู่แล้ว** ด้วย partial unique index ตั้งแต่ T5-C12 — รูจริงคือ (ก) `remove()` ไม่มี guard ⇒ ปลด IMEI ให้ว่างแล้วรับเข้าใหม่ (ข) `activate()`/exchange finalize **ไม่เช็ค `deletedAt`** ⇒ เปิดสัญญาบนสินค้าที่ถูกลบได้ |
| ขายได้เฉพาะ `IN_STOCK` **/ `REFURBISHED`** (ข้อ 2) | POS (`sale-writer`) รับ **`IN_STOCK` อย่างเดียว** และคำตัดสินเจ้าของ 2026-08-21 คือคงไว้แบบนั้น — `REFURBISHED` ต้องกดปุ่มนำเข้าคลัง (ยืนยันราคา) ก่อน |
| ทำ state machine กลางให้ตรง diagram (ข้อ 3) | ใช้ integration test พิสูจน์ flow จริงแทน — ด่านที่มีอยู่ (`product-hold` / `product-enter-stock` / `MANUAL_TRANSITION_DENY` / `FOUND_POLICY`) **คือ** กติกา ไม่สร้างชั้นที่สอง |

### carries ที่ยังเปิดอยู่ (ตรวจแล้วว่าจริง ณ 2026-08-22)

**ลำดับต้น — ของที่พังอยู่วันนี้:**

- ~~**`StockAdjustmentsPage.tsx` ไม่ส่ง `approverId`** ⇒ ฟอร์มปรับสต็อกตาย 400 ทุกใบ~~ —
  **ปิดแล้ว (final review, 2026-08-22)**: มีช่องเลือกผู้อนุมัติจาก `GET /users/approvers`
  (กรองตัวเองออก + เหลือ OWNER/FM/BM ให้ตรงกับที่ service รับ) ⇒ `FOUND_POLICY` ใช้งานได้
  จากหน้าจอจริงแล้ว. ~~**ที่ยังเหลือ**: (ก) เหตุผล `DAMAGED` ถูกปิดไว้ในฟอร์ม (ข) เลือกเครื่องที่ถูกลบไม่ได้~~ —
  **ปิดทั้งคู่ 2026-10-05 (ก้อน 3)**: ฟอร์มคำขอใหม่ (`pages/StockAdjustmentsPage/`) มีช่องแนบรูป multipart
  (เสียหายบังคับ ≥ 1) และช่องค้นเครื่องยิง `GET /stock-adjustments/lookup` ซึ่งเหตุผล `FOUND` รวมแถวที่ถูก soft-delete;
  ช่องผู้อนุมัติถูกถอด (เจ้าของอนุมัติทุกใบ).
- **`audit.log` ภายใน `$transaction` เป็นทั้งคลาส ไม่ใช่จุดเดียว** — Phase 5 Task 5 แก้ไป
  5 จุด (contract-exchange) แต่ sweep ยังพบผู้ต้องสงสัย: `contract-lifecycle.service.ts:313`,
  `closing.service.ts:150/320`, `monthly-close.service.ts:250/437`,
  `other-income-lifecycle.service.ts:694/1008`, `refunds.service.ts:336`,
  `repair-ticket-lifecycle.service.ts` (7 จุด). **อาจมี false positive** (บางจุดเรียกหลัง tx
  ปิดแล้ว) ⇒ ต้องตรวจทีละจุด ห้ามไล่แก้เหมา. กลไก: `AuditService.log` เปิด **root
  `$transaction` ซ้อน** ⇒ P2028 / pool starvation ⇒ **audit หายเงียบ** (Task 4 พบว่า
  `EXCHANGE_MEMO_APPLIED` มี 0 แถว ทั้งที่ย้ายกรรมสิทธิ์เครื่องจริง). และ
  **`tx.auditLog.create` ไม่ใช่คำตอบเสมอไป** — มันทิ้ง `rowHash`/`sequenceNumber` เป็น NULL
  ⇒ แถวหลุด Merkle chain (`verifyChain` กรองออก). ทางที่ถูกคือย้ายไปเรียก **หลัง tx commit**.
  ดักไว้แล้วที่ call site ของ `finalizeAfterActivation` (คอมเมนต์เตือนว่าสองใบนั้นปลอดภัย
  เพราะ **ไม่มี `userId`** เท่านั้น — เติม `userId` ตรง ๆ = สร้าง P2028 กลับมา).

**carries จาก Tasks 1-5 (เรียงตามผลกระทบ):**

- **ไม่มีความสามารถ "ล้างราคา"** — ทำให้ข้อความของด่านยืนยันราคาต้องอ้อมไปทางที่ทำได้จริง
  (ยืนยันทับ / แก้ยอดที่หน้าจัดการราคา) แทนที่จะบอกว่า "ล้างราคาเดิมทิ้ง"
- **provenance ปิด two-hop** — ปลายทางปิดแล้ว แต่ยังไม่มีร่องรอยว่าเครื่องมาจากสายไหน ⇒
  แยก "เครื่องใหม่ที่ยังไม่เคยตั้งราคา" กับ "เครื่องมือสองที่ถือราคาเก่า" ได้จากสถานะเท่านั้น.
  **มีสองทางที่อ้อมด่านยืนยันราคาได้ ต้องแก้พร้อมกันเมื่อหยิบไปทำ** (cross-task finding 3,
  2026-08-22):
  1. **PATCH two-hop**: `REFURBISHED → <สถานะกลาง> → IN_STOCK` — ปลายทาง `IN_STOCK` บังคับ
     `assertSellableOnEnterStock` ("มีราคา") แต่ไม่ใช่ "ยืนยันราคา" แบบปุ่ม
  2. **PATCH + stock adjustment**: `REFURBISHED → DAMAGED` (คู่นี้ **เปิดไว้ตั้งใจ** — ตรวจ
     แล้วเจอเสียเพิ่ม ดู `MANUAL_TRANSITION_DENY`) → ปรับสต็อกเหตุผล `DAMAGED` → เหตุผล
     `FOUND` → `IN_STOCK` (`DAMAGED` อยู่ใน `FOUND_TO_IN_STOCK`) ⇒ **ไม่ผ่านด่านราคา และ
     ไม่มี AuditLog `PRODUCT_RETURNED_TO_STOCK`** — เครื่องมือสองกลับเข้าคลังพร้อมราคาเครื่อง
     ใหม่. ยอมรับได้วันนี้เพราะเส้นนี้ **ไม่เงียบ**: ตั้งแต่ก้อน 3 (2026-10-05) `REFURBISHED → DAMAGED`
     ด้วยมือถูกปิด ต้องเป็น**คำขอ** `DAMAGED` แล้ว `FOUND` ซึ่ง**เจ้าของอนุมัติทั้งสองใบ** + เหลือแถว
     `StockAdjustment` สองใบเป็นหลักฐาน. ทางแก้ที่ถูกคือ
     provenance flag (มาจากสายมือสอง = ต้องยืนยันราคาไม่ว่าเข้าทางไหน) ไม่ใช่ไล่ปิดทีละคู่
     สถานะ ซึ่งจะกลายเป็นกติกาชุดที่สอง
- **`po-receiving`** ยังไม่ผ่าน helper (ยอมรับได้วันนี้เพราะตั้งราคาในใบเดียวกัน — ถ้าวันใด
  ใบรับของอนุญาตให้ข้ามราคา ต้องต่อ helper ทันที)
- ~~`liveRows` jsdoc ค้างยุค~~ (แก้แล้ว — เหตุผลที่ยังต้องมีคือผู้เรียกที่ `select` ชุดของ
  ตัวเองอย่าง `ProductPhotosService.completePhotos` ไม่ใช่ `productInclude` ซึ่งกรองแล้ว) ·
  `StockReservationService.PRODUCT_INCLUDE` เป็น clone ที่ **ไม่กรอง `deletedAt`** ·
  `FOUND_POLICY.RESERVED` hint ชี้ "ยกเลิกจอง" ที่ยังไม่มี UI
- ~~**ไม่มีหน้าจอกู้เครื่องที่ถูก soft-delete**~~ — **ปิดแล้ว 2026-10-05 (ก้อน 3)**: คำขอเหตุผล `FOUND` ค้นผ่าน
  `GET /stock-adjustments/lookup?reason=FOUND` ซึ่งรวมแถวที่ถูก soft-delete (กู้แถวเมื่อเจ้าของอนุมัติ).
  ต้องมีโหมดค้นหา "รวมเครื่องที่ถูกลบ" (หรือค้นด้วย IMEI ตรง ๆ) ก่อนจึงจะกู้ผ่าน UI ได้จริง —
  ข้อความบนหน้าจอถูกปรับให้ไม่โฆษณาความสามารถนี้ไปแล้ว (Task 6 Minor 4)
- `consume-order-hold.util.ts:60` ล็อกแถวโดยไม่เช็ค `deletedAt` (ออเดอร์ที่จ่ายช้าเดินต่อบน
  เครื่องที่ถูกลบ) · `products.service.create()` ไม่เช็ค IMEI ก่อน ⇒ ชน P2002 ดิบ = 500
  (ควรเป็นข้อความไทย — เส้นทางพี่น้องคือ FOUND-restore ซึ่ง **แปลเป็น 409 ไทยไปแล้ว**
  2026-08-22 ใช้เป็นแบบได้) · TOCTOU ของด่านนอก tx (ด่านใน tx ปิดเคสหลักแล้ว)
- **P2034 ที่เส้นทางรับชำระ** — ดู `.claude/rules/accounting.md` หัวข้อ "ผลข้างเคียงที่ต้อง
  เฝ้า" (รอ Sentry spike ก่อนลงมือ ไม่เติมล่วงหน้าแบบเหวี่ยงแห)

### "บันทึกขายผิด" — มี flow ยกเลิกใบขายแล้ว (คำตัดสินเจ้าของ 2026-08-22, ทำเสร็จ 2026-08-23)

> **ประวัติคำตัดสิน:** final review Phase 5 I-2 (2026-08-22) พบว่าหลังปิดช่อง `FOUND` แล้ว
> ระบบ**ไม่เหลือทางแก้ "บันทึกขายผิด" เลย** — `FOUND_POLICY` ปิด `SOLD_CASH`/`SOLD_RESELL`
> (ถูกแล้ว: ทางเดิมทิ้งแถว `Sale` ไว้ = ขายซ้ำได้), `SalesService` มีแค่ `findAll/findOne/create`,
> และ `SOLD_*` อยู่ใน `SYSTEM_MANAGED_STATUSES`. เจ้าของตอบครั้งแรกว่า "ยอมรับช่องว่างไว้ก่อน
> (แก้ DB เป็นราย ๆ)" แล้ว**กลับคำในวันเดียวกัน**เป็น "ทำให้ถูกเลยก็ได้" ⇒ ย่อหน้า "(ก) ยอมรับ
> ช่องว่าง" ที่เคยอยู่ตรงนี้ **ถูกแทนที่** — อย่าอ้างมันอีก.

ทำแล้ว: `POST /sales/:id/void` (`OWNER` / `BRANCH_MANAGER` — BM เฉพาะสาขาตัวเอง) →
`SaleVoidService` (`apps/api/src/modules/sales/services/sale-void.service.ts`) + ปุ่ม/สวิตช์บน
หน้าประวัติการขาย. Spec: `docs/superpowers/specs/2026-08-22-void-sale-design.md` · กติกาบัญชี/ด่าน
ฉบับเต็มอยู่ที่ `.claude/rules/accounting.md` หัวข้อ "ยกเลิกใบขาย (void sale)".

สรุปที่เกี่ยวกับไฟล์นี้ (ความถูกต้องของข้อมูล):

- **ขอบเขต:** `saleType` `CASH` + `EXTERNAL_FINANCE` เท่านั้น (D1) — `INSTALLMENT` ใช้เส้นทาง
  ยกเลิกสัญญา (C-1/C-2); ขายเครื่องยึด `SOLD_RESELL` ไม่มีแถว `Sale` จึงไม่เกี่ยว (แก้ที่หน้ายึดเครื่อง)
- **ห้ามยกเลิกเมื่อ "เงินขยับจริง" (D2) — ไม่จำกัดวัน:** ไฟแนนซ์โอนมาแล้ว (G3) · ค่าคอมจ่ายแล้ว
  (G4) · ค่าคอมถูกนับในรอบจ่าย `APPROVED`/`PAID` (G4b — รอบ `DRAFT` ถูก soft-delete ไปพร้อมกัน)
  · เครื่องถูกผูกไปที่อื่นแล้ว (G5 ผ่าน `assertProductNotHeld` action `RESTORE_TO_STOCK` — ด่านเดียวกับ
  ลบ/แก้ IMEI/ยกเลิกเปลี่ยนเครื่อง ไม่มีชุดที่สอง) · ใบซ่อมยังเปิดบนเครื่องของใบนี้ (G7 ตรวจผ่าน
  `productId` — `RepairTicket` ไม่มี `saleId`) · มาจากออเดอร์ออนไลน์ (G6 — ยังไม่มีเส้นทางล้าง
  สองฝั่ง) · งวดบัญชีปิด (G2)
- **ผล:** เครื่องหลัก+ของแถม → `IN_STOCK` (ไม่ผ่านด่านราคา — ดูรายการยกเว้นของ
  `product-enter-stock.util` ด้านบน) · JE `shop-cash-sale` ถูก mirror เป็น `shop-cash-sale-void` ·
  `Sale.deletedAt` + `voidReason` + `voidedById` (migration `20261000000000_sale_void_fields`;
  `voided_by_id TEXT` เพราะ `users.id` เป็น TEXT) · ไม่มีสถานะ `VOIDED` แยก · ไม่มีใบลดหนี้ (SHOP
  ไม่จด VAT) · ไม่มี 4-eyes (D3 — ขั้นเดียว คุมด้วยสิทธิ์)
- **ผู้อ่าน `Sale` ใช้ `deletedAt` เป็นตัวกรอง** — ยกเว้น `generateSaleNumber` (`sequence.util.ts`)
  ที่**ห้ามกรอง** (ใบยกเลิกยังถือเลข) และ `findOne` ที่เปิดดูใบยกเลิกได้โดยตั้งใจ

---

## ใบรับเครื่องคืน (`DeviceReturn` — 2026-09-20)

Spec: `docs/superpowers/specs/2026-09-20-device-return-intake-design.md` §4 · โมเดล `device_returns`
(`apps/api/src/modules/device-returns/`) · กติกาบัญชีอยู่ที่ `.claude/rules/accounting.md` หัวข้อย่อย
"ใบรับเครื่องคืน (DeviceReturn)" ใต้ "ยึดเครื่อง — ราคาเดียว".

### หนึ่งสัญญามีใบรอยืนยันได้ใบเดียว — partial unique (raw SQL ใน migration)

ชื่อจริงใน migration `20261003100000_device_returns`:

```sql
CREATE UNIQUE INDEX "device_returns_one_open_per_contract"
  ON "device_returns" ("contract_id")
  WHERE "status" = 'PENDING_CONFIRM' AND "deleted_at" IS NULL;
```

Prisma เขียน partial unique ไม่ได้ (precedent `products_imei_serial_active_unique`) ⇒ service ตรวจ "ไม่มีใบ
`PENDING_CONFIRM` ของสัญญานี้" ก่อน แล้ว index เป็นตาข่าย (P2002 → 409 ไทย). ใบที่ `CONFIRMED`/`REJECTED`/`CANCELED`
หลุดจาก index ⇒ สัญญาเดิมเปิดใบใหม่ได้หลังส่งกลับ/ยกเลิกเมื่อยังผ่านด่านสถานะ (ยืนยันแล้ว = สัญญา `CLOSED_BAD_DEBT` เปิดใหม่ไม่ได้อยู่แล้วโดย
ด่านสถานะ). `repossessionId @unique` — หนึ่งรายการยึดผูกใบเดียว; `docNumber @unique` (`DR-YYYYMMDD-NNNN`, ตัวนับแบบ
`IntercoBatchNumberService` ไม่ใช่ `DocNumberService` ที่ผูก enum `DocumentType`).

### สถานะระหว่างรอยืนยัน (`PENDING_CONFIRM`)

| สิ่งที่ | ระหว่างรอ | ตอน FINANCE ยืนยัน | ส่งกลับ/ยกเลิก |
|---|---|---|---|
| `Contract.status` | VOLUNTARY: flip `ACTIVE/OVERDUE/DEFAULT → TERMINATED` ทันที (เก็บ `previousContractStatus`) · REPOSSESSION: `TERMINATED` อยู่แล้ว | → `CLOSED_BAD_DEBT` (ใน `createInTx`) | VOLUNTARY: คืน `previousContractStatus` เฉพาะเมื่อมีค่าที่เก็บไว้และสถานะปัจจุบันยังเป็น `TERMINATED`; ถ้าสถานะเปลี่ยนไปแล้ว ปิดใบโดยไม่คืนสถานะ · REPOSSESSION: ไม่แตะ |
| `Product` | **ไม่แตะ** (ยัง `SOLD_INSTALLMENT` ของ FINANCE — เครื่องอยู่ที่สาขาแล้วแต่ยังไม่ผ่านบัญชี) | → `REPOSSESSED` + `ownedByCompanyId` = SHOP + `PHONE_NEW → PHONE_USED` + **`branchId = receivingBranchId`** | ไม่แตะ |
| `Repossession` แถว | ยังไม่มี | สร้าง (JP5 + ขาคู่ SHOP) + `DeviceReturn.repossessionId` | ไม่มี |
| audit | เฉพาะ VOLUNTARY ที่ flip สถานะ: `CONTRACT_STATUS_LEGAL` reason `DEVICE_RETURN_INTAKE` เขียนใน tx ด้วย `tx.auditLog.create` (atomic กับ flip — แถวหลุด Merkle chain โดยตั้งใจ, รูปเดียวกับ `contract-letter.service.ts`) · ทุกใบ: `DEVICE_RETURN_CREATED` หลัง commit | `DEVICE_RETURN_CONFIRMED` (หลัง commit) + `REPOSSESSION` (ใน `createInTx`) | `CONTRACT_STATUS_LEGAL` reason `DEVICE_RETURN_REJECTED`/`DEVICE_RETURN_CANCELED` (ใน tx) เฉพาะเมื่อคืนสถานะจริง · ทุกใบที่ปิดสำเร็จ: `DEVICE_RETURN_REJECTED`/`DEVICE_RETURN_CANCELED` หลัง commit บันทึก `contractStatusRestored` (อาจเป็น `null`) |

ผลของ `TERMINATED` ที่ได้ฟรี: accrual 2A / ค่าปรับ / จดหมายอัตโนมัติ / ล็อคจากไม่รับสาย / มอบหมายทวงถาม / dunning หยุด,
หายจากคิวรับชำระและคิวทวงถาม "วันนี้" (รายการไฟล์ใน spec §5.1) · เพิ่มเติม: แท็บ "นัดชำระ" ของคิวทวงถามกรอง
`noOpenDeviceReturnWhere()` และ `promise-resolution.cron` ไม่สั่ง `mdm.autoLock` เมื่อสัญญามีใบ `OPEN_DEVICE_RETURN_STATUSES`
(นิยามใน `device-return.predicate.ts` = `PENDING_CONFIRM` และ `CONFIRMED`, เฉพาะ `deletedAt: null` — ต่างจาก partial unique ที่ครอบเฉพาะ `PENDING_CONFIRM`)
(เครื่องอยู่ที่สาขาแล้ว — MDM ปลดมือ). ระหว่างรอ **เครื่องยังถูกถือครองโดยสัญญา** ในสายตา `product-hold.util.ts`
(`TERMINATED` ไม่อยู่ใน `FINISHED_CONTRACT_STATUSES`) ⇒ ลบ/แก้ IMEI/เปิดสัญญาใหม่บนเครื่องนี้ไม่ได้ — ถูกต้องแล้ว.
รายการ "รอยึดเครื่อง" = TERMINATED ที่ **ไม่มี** ใบ `PENDING_CONFIRM` และไม่มีแถว `Repossession`
(`GET /device-returns/awaiting-repossession`).

ลูกค้าจ่ายระหว่างรอ (webhook PaySolutions บันทึกได้ — เงินตัดจริง): ยอดค้างเป็น 0 → ยืนยันถูกปฏิเสธ 400
(`ZERO_OUTSTANDING_MSG` เดิม) ต้องส่งกลับใบ. ใบข้ามเดือน: `paymentDate` ตอนยืนยันต้องเดือนปัจจุบัน ⇒ JE และใบลดหนี้ถ้ามีลงเดือนที่
ยืนยัน; cron `device-return-pending.cron` (09:20 BKK) สร้าง Todo MEDIUM ต่อใบที่ผ่านไปอย่างน้อย 3 วันนับจาก `createdAt`
(≥ 3 × 24 ชั่วโมง) และ Todo HIGH สรุปรวมใบค้างหนึ่งรายการในช่วง 2 วันสุดท้ายของเดือน (ไม่ใช่ HIGH ต่อใบ; ไม่สร้างซ้ำเมื่อยังมี Todo เดิมเปิดอยู่).
tag AUTO `RETURNED_DEVICE` ติดเมื่อลูกค้ามี `DeviceReturn` `PENDING_CONFIRM`/`CONFIRMED` หรือแถว `Repossession` ผ่านสัญญา
ของลูกค้า (กฎใน `evaluateAutoTags`; หน้าจอไม่ให้ติด/ถอดมือ — `recomputeForCustomer` ถอดเฉพาะแถว `source: 'AUTO'`).
