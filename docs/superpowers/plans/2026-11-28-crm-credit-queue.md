# CRM ก้อน 1C — คิวหน้า "ตรวจเครดิต" เรียงตามวันรอ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หน้า `/credit-checks` เปิดมาที่คิวงานที่รอผู้จัดการตัดสิน เรียงจากรายที่รอนานที่สุด บอกว่ารอมากี่วัน เน้นรายที่รอเกิน 2 วัน และรวมรายที่สถานะผ่านแต่ยังทำสัญญาไม่ได้เพราะยังไม่มีผลอนุมัติยอดผ่อนที่ใช้ได้

**Architecture:** เพิ่มค่าตัวกรอง `NEEDS_DECISION` ให้ `GET /credit-checks` (ค่าเดิมทุกค่าทำงานเหมือนเดิม) นิยามคิวอยู่ไฟล์เดียว `credit-queue.ts` ฝั่ง API — `loadAwaitingConfirmIds` หาเลขใบของกลุ่มรอยืนยัน (ค้นสองครั้ง: ผู้สมัคร แล้ว `distinct` ใบ FULL ล่าสุดของลูกค้า) แล้วใช้ชุดเลขเดียวกันทั้งตัวกรอง ป้ายต่อแถว (`awaitingConfirm`) และตัวนับบนการ์ด ฝั่งเว็บแก้หน้าเดิมหน้าเดียว ตัวช่วยนับวันอยู่ `lib/credit-queue.ts` ไม่มี migration ไม่มี endpoint ใหม่ ไม่เปลี่ยนเส้นทางอนุมัติ (`POST …/override` รับผล "ผ่าน → ผ่าน พร้อมยอดผ่อน" อยู่แล้ว — `credit-check-override.service.ts` `enforceOverridePolicy`)

**Tech Stack:** NestJS · Prisma · Jest (API) · React 18 + React Query + Vitest + Testing Library (เว็บ) · shadcn/ui `Badge` · lucide-react

**Spec:** `docs/superpowers/specs/2026-11-28-customer-crm-design.md` ก้อน 1 แถว "รอผลเครดิต" · แบบหน้าจอที่เจ้าของอนุมัติ 28 พ.ย. 2026: https://claude.ai/artifact/4z19khVVWrQ6j1DLHWpheR#artboard-CreditQueue

## Global Constraints

- **ห้าม commit / push / เปิด PR** จนกว่าเจ้าของสั่งตรง ๆ ทุก task จบที่ "Checkpoint"
- เกณฑ์ "รอนาน": **2 วัน** (คำตัดสินเจ้าของข้อ 8) อ่านจาก SystemConfig `crm_credit_pending_followup_days` (จำนวนเต็ม 1–60 ไม่มี/ผิดรูป = 2) ฝั่ง API ตัวเดียว แล้วส่ง `overdueDays` ให้เว็บ — เว็บห้ามมีเลข 2 ของตัวเอง
- นับวันเป็นช่วง 24 ชั่วโมงเต็มจาก `CreditCheck.createdAt` เหมือนงานติดตาม 1A (ใบที่มาจากแชทใช้วันที่วิเคราะห์ — `room-credit-history.ts:46-50`)
- กลุ่ม "รอยืนยันยอดผ่อน" = ใบ `FULL` **ใบล่าสุดของลูกค้า** สถานะ `APPROVED` ไม่ผูกสัญญา **ไม่มีผลอนุมัติที่ใช้ได้** (`usedByContractId` ว่าง · `supersededAt` ว่าง · `deletedAt` ว่าง) และลูกค้ายังติดตามได้ (ไม่ถูกลบ · ไม่ติดป้ายหลุด — `FOLLOWABLE_CUSTOMER` ตัวเดียวกับแผน 1A) — ครอบทั้งใบที่ AI ตั้งเป็นผ่านเอง (`credit-check-ai-analysis.service.ts:73,127` ไม่สร้าง `CreditApproval`) และใบที่ผลอนุมัติถูกร่างสัญญาที่ลบแล้วใช้ไป (`contract-lifecycle.service.ts` softDelete ไม่คืนผลอนุมัติ) · **ต้องเป็นใบล่าสุด** เพราะยืนยันยอดผ่อน (`credit-approval.ts` `readContext`) และสร้างสัญญา (`validateCurrentApproval`) รับเฉพาะใบ FULL ใบล่าสุด ใบที่เก่ากว่ากดได้แค่ 409 (แก้ระหว่างลงมือ — หัวข้อ "ทำแล้ว")
- ค่าตัวกรอง/ฟิลด์ใหม่เป็นการเพิ่มอย่างเดียว: `status=MANUAL_REVIEW` / `PENDING` / `APPROVED` / `REJECTED` / ไม่ส่ง ได้ผลเหมือนเดิม · `pendingCount` / `approvedCount` ความหมายเดิม
- **API ต้องขึ้นก่อนหรือพร้อมเว็บ** — เว็บใหม่ส่ง `status=NEEDS_DECISION` ซึ่ง API รุ่นเก่าใช้เป็นสถานะตรง ๆ (`where.status`) แล้ว Prisma ปฏิเสธค่าที่ไม่อยู่ใน enum ⇒ หน้าขึ้น error · CI ไม่บังคับลำดับนี้ (`deploy-web` ไม่รอ `deploy-api` — `.claude/rules/security.md` ข้อ 10) · ฟิลด์ใหม่ที่หาย (`awaitingConfirm` / ตัวนับ) ถือเป็น false / 0 เพื่อกันจอพังเท่านั้น
- ใช้ design tokens เท่านั้น ห้าม hex · ไอคอน lucide · ตัวอักษรเหลืองใช้ `text-warning-strong` · สถานะต้องมีข้อความกำกับ ไม่ใช่สีอย่างเดียว
- ข้อความบนจอภาษาไทย ชี้เฉพาะสิ่งที่มีจริง
- Prettier ของโปรเจกต์: `semi: true` · `singleQuote: true` · `printWidth: 100` · `tabWidth: 2`

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| Create `apps/api/src/modules/credit-check/services/credit-queue.ts` | นิยามคิว: ค่าตัวกรอง · `where` ของคิวและกลุ่มรอยืนยัน · `isAwaitingConfirm` · `overdueCutoff` · คีย์เกณฑ์วัน |
| Create `apps/api/src/modules/credit-check/services/credit-queue.spec.ts` | เทสฟังก์ชันบริสุทธิ์ |
| Create `apps/api/src/modules/credit-check/services/credit-queue.db.spec.ts` | เทส `where` กับฐานทดสอบจริง (ตัวกรองความสัมพันธ์ `none`) |
| Modify `apps/api/src/modules/credit-check/services/credit-check-crud.service.ts` | `findAll`: ตัวกรอง `NEEDS_DECISION` · เรียงเก่าก่อน · `awaitingConfirm` ต่อแถว · ตัวนับใหม่ |
| Modify `apps/api/src/modules/credit-check/credit-check.update-and-list.spec.ts` | แก้เทสรูปผลลัพธ์เดิม + เทสใหม่ของ `findAll` |
| Create `apps/web/src/lib/credit-queue.ts` | นับวันรอ · ป้าย · รอนานไหม · ตัวเลขการ์ด |
| Create `apps/web/src/lib/credit-queue.test.ts` | เทสตัวช่วย |
| Modify `apps/web/src/pages/CreditChecksPage.tsx` | ตัวกรองตั้งต้น · ช่อง "รอมาแล้ว" · ป้ายและปุ่มของกลุ่มรอยืนยัน · การ์ด |
| Modify `apps/web/src/pages/CreditChecksPage.test.tsx` | เทสหน้าจอใหม่ |

---

### Task 1: นิยามคิวฝั่ง API

> **ร่างแรก — ของจริงต่างจากโค้ดในขั้นตอนข้างล่าง** (`AWAITING_CONFIRM_WHERE` / `NEEDS_DECISION_WHERE` / `isAwaitingConfirm` ถูกแทนด้วย `loadAwaitingConfirmIds` / `awaitingConfirmWhere(ids)` / `needsDecisionWhere(ids)`) — ดูหัวข้อ "ทำแล้ว" ท้ายไฟล์ ไฟล์ในโค้ดเป็นของจริง

**Files:**
- Create: `apps/api/src/modules/credit-check/services/credit-queue.ts`
- Test: `apps/api/src/modules/credit-check/services/credit-queue.spec.ts`
- Test: `apps/api/src/modules/credit-check/services/credit-queue.db.spec.ts`

**Interfaces:**
- Produces:
  - `NEEDS_DECISION = 'NEEDS_DECISION'`
  - `CREDIT_QUEUE_OVERDUE_DAYS_KEY = 'crm_credit_pending_followup_days'` · `CREDIT_QUEUE_OVERDUE_DAYS_DEFAULT = 2` · `CREDIT_QUEUE_OVERDUE_DAYS_MIN = 1` · `CREDIT_QUEUE_OVERDUE_DAYS_MAX = 60`
  - `AWAITING_CONFIRM_WHERE: Prisma.CreditCheckWhereInput` · `NEEDS_DECISION_WHERE: Prisma.CreditCheckWhereInput`
  - `isAwaitingConfirm(row: AwaitingConfirmInput): boolean`
  - `interface AwaitingConfirmInput { status?: string; checkType?: string; contractId?: string | null; approvals?: Array<{ usedByContractId: string | null; supersededAt: Date | string | null }> }`
  - `overdueCutoff(now: Date, days: number): Date`

- [ ] **Step 1: เขียนเทสฟังก์ชันบริสุทธิ์ที่ยังไม่ผ่าน**

สร้าง `apps/api/src/modules/credit-check/services/credit-queue.spec.ts`:

```ts
import { isAwaitingConfirm, overdueCutoff } from './credit-queue';

const base = { status: 'APPROVED', checkType: 'FULL', contractId: null };

describe('credit-queue', () => {
  it('ใบผ่านแบบ FULL ไม่ผูกสัญญา และไม่มีผลอนุมัติเลย = รอยืนยันยอดผ่อน', () => {
    expect(isAwaitingConfirm({ ...base, approvals: [] })).toBe(true);
    expect(isAwaitingConfirm({ ...base })).toBe(true);
  });

  it('ผลอนุมัติถูกใช้ไปแล้ว (ร่างสัญญาที่ลบ) หรือถูกแทนที่ = ยังรอยืนยัน', () => {
    expect(
      isAwaitingConfirm({ ...base, approvals: [{ usedByContractId: 'deleted-draft', supersededAt: null }] }),
    ).toBe(true);
    expect(
      isAwaitingConfirm({ ...base, approvals: [{ usedByContractId: null, supersededAt: new Date() }] }),
    ).toBe(true);
  });

  it('มีผลอนุมัติที่ใช้ได้ = ไม่รอ', () => {
    expect(isAwaitingConfirm({ ...base, approvals: [{ usedByContractId: null, supersededAt: null }] })).toBe(
      false,
    );
  });

  it('ใบเบื้องต้น ใบผูกสัญญา และสถานะอื่น = ไม่อยู่ในกลุ่มนี้', () => {
    expect(isAwaitingConfirm({ ...base, checkType: 'PRE' })).toBe(false);
    expect(isAwaitingConfirm({ ...base, contractId: 'contract-1' })).toBe(false);
    expect(isAwaitingConfirm({ ...base, status: 'MANUAL_REVIEW' })).toBe(false);
    expect(isAwaitingConfirm({})).toBe(false);
  });

  it('overdueCutoff ถอยเป็นช่วง 24 ชั่วโมงเต็ม', () => {
    const now = new Date('2026-12-01T02:25:00.000Z');
    expect(overdueCutoff(now, 2).toISOString()).toBe('2026-11-29T02:25:00.000Z');
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/credit-check/services/credit-queue.spec.ts`
Expected: FAIL — `Cannot find module './credit-queue'`

- [ ] **Step 3: เขียนโค้ด**

สร้าง `apps/api/src/modules/credit-check/services/credit-queue.ts`:

```ts
import { CreditCheckStatus, CreditCheckType, Prisma } from '@prisma/client';

/**
 * คิวหน้า "ตรวจเครดิต" (สเปก 2026-11-28-customer-crm-design ก้อน 1C) — นิยามที่เดียว
 * ใช้ทั้งตัวกรอง `GET /credit-checks?status=NEEDS_DECISION` ป้ายต่อแถว และตัวนับบนการ์ด
 *
 * คิว = ใบที่ผู้จัดการต้องตัดสิน:
 * - `MANUAL_REVIEW` (AI ไม่ตัดสิน / ใบจากแชท)
 * - "รอยืนยันยอดผ่อน": ใบ FULL สถานะผ่าน ไม่ผูกสัญญา และไม่มีผลอนุมัติที่ใช้ได้ — ทำสัญญาไม่ได้
 *   (`claimCreditApproval` ต้องการผลอนุมัติที่ยังไม่ใช้) จนกว่าผู้จัดการจะยืนยันยอดผ่อน
 *   เกิดได้สองทาง: AI ตั้งเป็นผ่านเองโดยไม่สร้าง CreditApproval · ผลอนุมัติถูกร่างสัญญาที่ลบแล้วใช้ไป
 */
export const NEEDS_DECISION = 'NEEDS_DECISION';

/** คีย์เดียวกับเกณฑ์ "รอผลเครดิตเกิน 2 วัน" ของสเปก (คำตัดสินเจ้าของข้อ 8) */
export const CREDIT_QUEUE_OVERDUE_DAYS_KEY = 'crm_credit_pending_followup_days';
export const CREDIT_QUEUE_OVERDUE_DAYS_DEFAULT = 2;
export const CREDIT_QUEUE_OVERDUE_DAYS_MIN = 1;
export const CREDIT_QUEUE_OVERDUE_DAYS_MAX = 60;

const DAY_MS = 86_400_000;

/** ผลอนุมัติที่ใช้กับสัญญาใหม่ได้ — ตรงกับเงื่อนไขของ `claimCreditApproval` */
const USABLE_APPROVAL: Prisma.CreditApprovalWhereInput = {
  usedByContractId: null,
  supersededAt: null,
  deletedAt: null,
};

export const AWAITING_CONFIRM_WHERE: Prisma.CreditCheckWhereInput = {
  status: CreditCheckStatus.APPROVED,
  checkType: CreditCheckType.FULL,
  contractId: null,
  approvals: { none: USABLE_APPROVAL },
};

export const NEEDS_DECISION_WHERE: Prisma.CreditCheckWhereInput = {
  OR: [{ status: CreditCheckStatus.MANUAL_REVIEW }, AWAITING_CONFIRM_WHERE],
};

export interface AwaitingConfirmInput {
  status?: string;
  checkType?: string;
  contractId?: string | null;
  approvals?: Array<{ usedByContractId: string | null; supersededAt: Date | string | null }>;
}

/**
 * คู่ของ `AWAITING_CONFIRM_WHERE` สำหรับแถวที่โหลดมาแล้ว
 * `approvals` มาจาก `approvalHistoryInclude` (ผลอนุมัติล่าสุดที่ไม่ถูกลบหนึ่งแถว) — ผลอนุมัติที่ใช้ได้มีได้ครั้งละหนึ่งแถว
 * และการอนุมัติใหม่ปิดแถวก่อนหน้าเสมอ (`approveInTransaction`) แถวล่าสุดจึงพอตัดสิน
 */
export function isAwaitingConfirm(row: AwaitingConfirmInput): boolean {
  if (row.status !== CreditCheckStatus.APPROVED) return false;
  if (row.checkType !== CreditCheckType.FULL) return false;
  if (row.contractId) return false;
  return !(row.approvals ?? []).some(
    (approval) => !approval.usedByContractId && !approval.supersededAt,
  );
}

export function overdueCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/credit-check/services/credit-queue.spec.ts`
Expected: PASS — 5 tests

- [ ] **Step 5: เขียนเทส `where` กับฐานจริง**

ตัวกรองความสัมพันธ์ `approvals: { none: … }` เทสด้วย mock ไม่ได้ สร้าง `apps/api/src/modules/credit-check/services/credit-queue.db.spec.ts`:

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/credit-check/services/credit-queue.db.spec.ts --runInBand
 * เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { CreditCheckStatus, CreditCheckType, PrismaClient } from '@prisma/client';
import { AWAITING_CONFIRM_WHERE, NEEDS_DECISION_WHERE } from './credit-queue';

const prisma = new PrismaClient();
const tag = `cq-${Date.now()}`;
const customerIds: string[] = [];
const checkIds: string[] = [];
const approvalIds: string[] = [];
let approverId = '';

async function check(name: string, status: CreditCheckStatus, checkType: CreditCheckType) {
  const customer = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}` } });
  customerIds.push(customer.id);
  const row = await prisma.creditCheck.create({ data: { customerId: customer.id, status, checkType } });
  checkIds.push(row.id);
  return row;
}

async function approval(customerId: string, creditCheckId: string, extra: { supersededAt?: Date } = {}) {
  const row = await prisma.creditApproval.create({
    data: {
      customerId,
      creditCheckId,
      approvedById: approverId,
      policyVersion: 'test',
      verifiedMonthlyIncome: 20000,
      livingExpenses: 8000,
      externalMonthlyDebt: 0,
      internalMonthlyDebt: 0,
      remainingIncome: 12000,
      maximumMonthlyPayment: 4000,
      approvedMonthlyPayment: 3000,
      salaryPayDay: 25,
      evidenceNotes: 'test',
      sourceFinancialHash: `src-${tag}-${approvalIds.length}`,
      customerFinancialHash: `cus-${tag}-${approvalIds.length}`,
      commitments: [],
      ...extra,
    },
  });
  approvalIds.push(row.id);
}

beforeAll(async () => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
  const user = await prisma.user.create({
    data: { email: `${tag}@test.local`, password: 'x', name: `approver ${tag}`, role: 'OWNER' },
  });
  approverId = user.id;
});

afterAll(async () => {
  await prisma.creditApproval.deleteMany({ where: { id: { in: approvalIds } } });
  await prisma.creditCheck.deleteMany({ where: { id: { in: checkIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.user.deleteMany({ where: { id: approverId } });
  await prisma.$disconnect();
});

const ids = async (where: object) =>
  (await prisma.creditCheck.findMany({ where: { AND: [where, { id: { in: checkIds } }] }, select: { id: true } }))
    .map((row) => row.id)
    .sort();

it('คิวรวม MANUAL_REVIEW กับใบผ่านที่ไม่มีผลอนุมัติที่ใช้ได้ และไม่รวมที่เหลือ', async () => {
  const review = await check('รอตรวจ', CreditCheckStatus.MANUAL_REVIEW, CreditCheckType.FULL);
  const aiPassed = await check('AI ผ่าน', CreditCheckStatus.APPROVED, CreditCheckType.FULL);
  const superseded = await check('ผลถูกแทน', CreditCheckStatus.APPROVED, CreditCheckType.FULL);
  await approval(superseded.customerId, superseded.id, { supersededAt: new Date() });
  const usable = await check('อนุมัติแล้ว', CreditCheckStatus.APPROVED, CreditCheckType.FULL);
  await approval(usable.customerId, usable.id);
  await check('เบื้องต้นผ่าน', CreditCheckStatus.APPROVED, CreditCheckType.PRE);
  await check('รอผลวิเคราะห์', CreditCheckStatus.PENDING, CreditCheckType.FULL);
  await check('ไม่ผ่าน', CreditCheckStatus.REJECTED, CreditCheckType.FULL);

  expect(await ids(AWAITING_CONFIRM_WHERE)).toEqual([aiPassed.id, superseded.id].sort());
  expect(await ids(NEEDS_DECISION_WHERE)).toEqual([review.id, aiPassed.id, superseded.id].sort());
});
```

กรณี "ผลอนุมัติถูกร่างสัญญาที่ลบแล้วใช้ไป" ต้องมีแถว `Contract` จริง (FK) ซึ่งสร้างยาก — เทสระดับฐานครอบด้วยกรณี `supersededAt` ที่ใช้ตัวกรองเดียวกัน (`none` ของผลอนุมัติที่ใช้ได้) ส่วน `usedByContractId` ครอบใน Step 1

- [ ] **Step 6: รันกับฐานทดสอบ**

ฐานทดสอบ: Postgres ใน Docker ของโปรเจกต์ (`docker compose up -d postgres`) แล้วสร้างฐานที่ลงท้าย `_test` + `npx prisma migrate deploy` (ใช้ `crm_followup_test` ของแผน 1A ซ้ำได้)

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public" npx jest src/modules/credit-check/services/credit-queue.db.spec.ts --runInBand`
Expected: PASS — 1 test

- [ ] **Step 7: Checkpoint (ไม่ commit)**

Run: `git status --short apps/api/src/modules/credit-check`
Expected: ไฟล์ใหม่ 3 ไฟล์ — หยุด ไม่ commit

---

### Task 2: `findAll` ใช้คิวใหม่

> **ร่างแรก — ของจริงต่างตาม Task 1:** `findAll` เรียก `loadAwaitingConfirmIds` คู่กับ `readIntFlag` ก่อนสร้าง `where` · ป้ายต่อแถวมาจากชุดเลข ไม่ใช่ `isAwaitingConfirm(row)` · mock ของเทสแยก `findMany` จากรูปคำค้น (skip / select.aiScore / select.customerId / distinct) แทนลำดับการเรียก

**Files:**
- Modify: `apps/api/src/modules/credit-check/services/credit-check-crud.service.ts` (`findAll`)
- Modify: `apps/api/src/modules/credit-check/credit-check.update-and-list.spec.ts` (`describe('CreditCheckService.findAll')`)

**Interfaces:**
- Consumes: ทุกตัวจาก Task 1 · `readIntFlag(prisma, key, fallback, min, max)` จาก `apps/api/src/utils/config.util.ts` (อ่านไม่ได้ = fallback ไม่ throw)
- Produces: คำตอบ `GET /credit-checks` เพิ่ม `data[].awaitingConfirm: boolean` และ `summary.awaitingConfirmCount` · `summary.overdueCount` · `summary.overdueDays`

ลำดับการเรียกใน `Promise.all` (เทสพึ่งลำดับนี้): `findMany(data)` → `count(total)` → `findMany(summary)` → `count(awaitingConfirm)` → `count(overdue)`

- [ ] **Step 1: แก้เทสเดิมและเพิ่มเทสใหม่ (ยังไม่ผ่าน)**

ใน `apps/api/src/modules/credit-check/credit-check.update-and-list.spec.ts` เพิ่ม import ใต้ import ของ `CreditCheckService`:

```ts
import { AWAITING_CONFIRM_WHERE, NEEDS_DECISION_WHERE } from './services/credit-queue';
```

แทน `setup` ของ `describe('CreditCheckService.findAll')` ทั้งก้อน:

```ts
  const setup = (opts: {
    data?: unknown[];
    total: number;
    summary: SummaryRow[];
    awaitingConfirm?: number;
    overdue?: number;
  }): { prisma: MockPrisma; svc: CreditCheckService } => {
    const prisma = makePrisma();
    // Promise.all order: findMany(data) -> count(total) -> findMany(summary)
    //                    -> count(awaitingConfirm) -> count(overdue)
    prisma.creditCheck.findMany
      .mockResolvedValueOnce(opts.data ?? [])
      .mockResolvedValueOnce(opts.summary);
    prisma.creditCheck.count
      .mockResolvedValueOnce(opts.total)
      .mockResolvedValueOnce(opts.awaitingConfirm ?? 0)
      .mockResolvedValueOnce(opts.overdue ?? 0);
    return { prisma, svc: makeService(prisma) };
  };
```

ในเทส `'returns the full response shape with summary subtotals'` แทน `expect(res.data).toBe(dataPage);` ด้วย

```ts
    expect(res.data).toEqual([
      { id: 'cc-1', awaitingConfirm: false },
      { id: 'cc-2', awaitingConfirm: false },
    ]);
```

และแทน `expect(res.summary).toEqual({ … })` ด้วย

```ts
    expect(res.summary).toEqual({
      totalCount: 4,
      pendingCount: 2, // PENDING + MANUAL_REVIEW
      approvedCount: 1,
      rejectedCount: 1,
      avgScore: 57, // mean(80,51,40) = 57 -> round 57
      awaitingConfirmCount: 0,
      overdueCount: 0,
      overdueDays: 2, // ไม่มีค่าตั้ง (mock ไม่มี systemConfig) = ค่าตั้งต้น
    });
```

เทสอื่นในบล็อกที่เทียบ `res.summary` ด้วย `toEqual` ให้เติมสามฟิลด์เดียวกัน (`awaitingConfirmCount: 0, overdueCount: 0, overdueDays: 2`)
ค้นด้วย: `grep -n "toEqual({" apps/api/src/modules/credit-check/credit-check.update-and-list.spec.ts`

เพิ่มเทสใหม่ท้ายบล็อก `describe('CreditCheckService.findAll')`:

```ts
  it('NEEDS_DECISION: กรองด้วยนิยามคิว เรียงเก่าก่อน และการ์ดยังนับทุกสถานะ', async () => {
    const { prisma, svc } = setup({ total: 0, summary: [] });

    await svc.findAll({ status: 'NEEDS_DECISION', search: 'สมชาย' });

    const [listQuery, summaryQuery] = prisma.creditCheck.findMany.mock.calls.map((c) => c[0]);
    expect(listQuery.where.status).toBeUndefined();
    expect(listQuery.where.AND).toEqual([NEEDS_DECISION_WHERE]);
    expect(listQuery.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
    expect(summaryQuery.where.AND).toBeUndefined();
    expect(summaryQuery.where.customer).toEqual(listQuery.where.customer);
    expect(prisma.creditCheck.count.mock.calls[0][0].where.AND).toEqual([NEEDS_DECISION_WHERE]);
  });

  it('ตัวกรองอื่นเรียงใหม่ก่อนเหมือนเดิม', async () => {
    const { prisma, svc } = setup({ total: 0, summary: [] });

    await svc.findAll({ status: 'MANUAL_REVIEW' });

    expect(prisma.creditCheck.findMany.mock.calls[0][0].orderBy).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('ติดป้าย awaitingConfirm ต่อแถวจากผลอนุมัติล่าสุด', async () => {
    const aiPassed = { id: 'a', status: 'APPROVED', checkType: 'FULL', contractId: null, approvals: [] };
    const ready = {
      id: 'b',
      status: 'APPROVED',
      checkType: 'FULL',
      contractId: null,
      approvals: [{ usedByContractId: null, supersededAt: null }],
    };
    const { svc } = setup({ data: [aiPassed, ready], total: 2, summary: [] });

    const res = await svc.findAll({});

    expect(res.data.map((row: { awaitingConfirm: boolean }) => row.awaitingConfirm)).toEqual([true, false]);
  });

  it('นับกลุ่มรอยืนยันและรายที่รอเกินเกณฑ์ ด้วยตัวกรองของการ์ด', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-01T02:25:00.000Z'));
    try {
      const { prisma, svc } = setup({ total: 0, summary: [], awaitingConfirm: 3, overdue: 2 });

      const res = await svc.findAll({ search: 'สมชาย' });

      const [, awaitingCall, overdueCall] = prisma.creditCheck.count.mock.calls.map((c) => c[0]);
      const summaryWhere = prisma.creditCheck.findMany.mock.calls[1][0].where;
      expect(awaitingCall.where).toEqual({ AND: [summaryWhere, AWAITING_CONFIRM_WHERE] });
      expect(overdueCall.where).toEqual({
        AND: [summaryWhere, NEEDS_DECISION_WHERE, { createdAt: { lte: new Date('2026-11-29T02:25:00.000Z') } }],
      });
      expect(res.summary).toMatchObject({ awaitingConfirmCount: 3, overdueCount: 2, overdueDays: 2 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('เกณฑ์วันมาจาก SystemConfig', async () => {
    const { prisma, svc } = setup({ total: 0, summary: [] });
    (prisma as unknown as { systemConfig: { findFirst: jest.Mock } }).systemConfig = {
      findFirst: jest.fn().mockResolvedValue({ value: '5' }),
    };

    const res = await svc.findAll({});

    expect(res.summary.overdueDays).toBe(5);
  });
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/credit-check/credit-check.update-and-list.spec.ts -t findAll`
Expected: FAIL — เทสรูปผลลัพธ์ไม่มีฟิลด์ใหม่ และเทส NEEDS_DECISION ได้ `where.status = 'NEEDS_DECISION'`

- [ ] **Step 3: แก้ `findAll`**

ใน `apps/api/src/modules/credit-check/services/credit-check-crud.service.ts` เพิ่ม import ใต้ `import { lockCreditCustomer } from './room-credit-history';`:

```ts
import { readIntFlag } from '../../../utils/config.util';
import {
  AWAITING_CONFIRM_WHERE,
  CREDIT_QUEUE_OVERDUE_DAYS_DEFAULT,
  CREDIT_QUEUE_OVERDUE_DAYS_KEY,
  CREDIT_QUEUE_OVERDUE_DAYS_MAX,
  CREDIT_QUEUE_OVERDUE_DAYS_MIN,
  isAwaitingConfirm,
  NEEDS_DECISION,
  NEEDS_DECISION_WHERE,
  overdueCutoff,
} from './credit-queue';
```

แทนบรรทัด

```ts
    if (filters.status) where.status = filters.status;
```

ด้วย

```ts
    const isQueue = filters.status === NEEDS_DECISION;
    // ใช้ AND ไม่ใช่ OR ระดับบน — creditHistoryAccess(actor) อาจมี OR ของตัวเองอยู่แล้ว
    if (isQueue) where.AND = [NEEDS_DECISION_WHERE];
    else if (filters.status) where.status = filters.status;
```

แทนก้อน

```ts
    // การ์ดสรุปนับทุกสถานะ — หน้าคิวเปิดมาที่ MANUAL_REVIEW ถ้ากรองสถานะด้วย การ์ดอื่นจะเป็น 0 เสมอ
    const summaryWhere = { ...where };
    delete summaryWhere.status;
```

ด้วย

```ts
    // การ์ดสรุปนับทุกสถานะ — หน้าคิวเปิดมาที่คิวงาน ถ้ากรองสถานะด้วย การ์ดอื่นจะเป็น 0 เสมอ
    const summaryWhere = { ...where };
    delete summaryWhere.status;
    delete summaryWhere.AND;
    const overdueDays = await readIntFlag(
      this.prisma,
      CREDIT_QUEUE_OVERDUE_DAYS_KEY,
      CREDIT_QUEUE_OVERDUE_DAYS_DEFAULT,
      CREDIT_QUEUE_OVERDUE_DAYS_MIN,
      CREDIT_QUEUE_OVERDUE_DAYS_MAX,
    );
```

แทน `const [data, total, summaryData] = await Promise.all([` ด้วย `const [rows, total, summaryData, awaitingConfirmCount, overdueCount] = await Promise.all([`

แทน `orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],` **ใน findMany ตัวแรกของ `findAll` เท่านั้น** ด้วย

```ts
        // คิวงานเรียงรายที่รอนานที่สุดก่อน — ตัวกรองอื่นเรียงใหม่ก่อนเหมือนเดิม
        orderBy: isQueue
          ? [{ createdAt: 'asc' }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'desc' }],
```

แทนก้อนสุดท้ายของ `Promise.all`

```ts
      this.prisma.creditCheck.findMany({
        where: summaryWhere,
        select: { status: true, aiScore: true },
      }),
    ]);
```

ด้วย

```ts
      this.prisma.creditCheck.findMany({
        where: summaryWhere,
        select: { status: true, aiScore: true },
      }),
      this.prisma.creditCheck.count({ where: { AND: [summaryWhere, AWAITING_CONFIRM_WHERE] } }),
      this.prisma.creditCheck.count({
        where: {
          AND: [
            summaryWhere,
            NEEDS_DECISION_WHERE,
            { createdAt: { lte: overdueCutoff(new Date(), overdueDays) } },
          ],
        },
      }),
    ]);
    const data = rows.map((row) => ({ ...row, awaitingConfirm: isAwaitingConfirm(row) }));
```

และใน `summary: { … }` ของ `return` เพิ่มสามบรรทัดต่อจาก `avgScore,`:

```ts
        awaitingConfirmCount,
        overdueCount,
        overdueDays,
```

หมายเหตุ: `where` ประกาศเป็น `Record<string, unknown>` อยู่แล้ว — `summaryWhere` จึงใส่ใน `AND: [...]` ได้ ถ้า TypeScript ไม่ยอมให้แคสต์ `summaryWhere as Prisma.CreditCheckWhereInput` ที่สองจุดนั้น

- [ ] **Step 4: รันให้ผ่าน**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/credit-check`
Expected: PASS ทุกไฟล์ในโฟลเดอร์ (ไฟล์ `.db.spec.ts` ต้องมี `DATABASE_URL` ของฐานทดสอบ)

- [ ] **Step 5: Checkpoint (ไม่ commit)**

Run: `./tools/check-types.sh api`
Expected: 0 errors — หยุด ไม่ commit

---

### Task 3: ตัวช่วยฝั่งเว็บ

**Files:**
- Create: `apps/web/src/lib/credit-queue.ts`
- Test: `apps/web/src/lib/credit-queue.test.ts`

**Interfaces:**
- Produces:
  - `NEEDS_DECISION = 'NEEDS_DECISION'`
  - `waitedDays(createdAt: string, now: Date): number`
  - `waitLabel(days: number): string`
  - `isOverdue(createdAt: string, now: Date, days: number): boolean`
  - `isUndecided(row: { status: string; awaitingConfirm?: boolean }): boolean`
  - `queueCards(summary: QueueSummary): { waiting: number; approved: number }`
  - `interface QueueSummary { pendingCount: number; approvedCount: number; awaitingConfirmCount?: number }`

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

สร้าง `apps/web/src/lib/credit-queue.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { isOverdue, isUndecided, queueCards, waitedDays, waitLabel } from './credit-queue';

const NOW = new Date('2026-12-01T02:25:00.000Z');
const DAY = 86_400_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe('credit-queue', () => {
  it('waitedDays นับช่วง 24 ชั่วโมงเต็ม ปัดลง และไม่ติดลบ', () => {
    expect(waitedDays(ago(3 * DAY), NOW)).toBe(3);
    expect(waitedDays(ago(3 * DAY - 1), NOW)).toBe(2);
    expect(waitedDays(ago(-DAY), NOW)).toBe(0);
  });

  it('waitLabel', () => {
    expect(waitLabel(0)).toBe('วันนี้');
    expect(waitLabel(4)).toBe('4 วัน');
  });

  it('isOverdue ใช้ขอบเดียวกับตัวนับฝั่ง API (createdAt <= now − days)', () => {
    expect(isOverdue(ago(2 * DAY), NOW, 2)).toBe(true);
    expect(isOverdue(ago(2 * DAY - 1), NOW, 2)).toBe(false);
  });

  it('isUndecided = รอผลวิเคราะห์ · รอผู้จัดการตรวจ · รอยืนยันยอดผ่อน', () => {
    expect(isUndecided({ status: 'PENDING' })).toBe(true);
    expect(isUndecided({ status: 'MANUAL_REVIEW' })).toBe(true);
    expect(isUndecided({ status: 'APPROVED', awaitingConfirm: true })).toBe(true);
    expect(isUndecided({ status: 'APPROVED' })).toBe(false);
    expect(isUndecided({ status: 'REJECTED' })).toBe(false);
  });

  it('queueCards ย้ายกลุ่มรอยืนยันจากการ์ด "ผ่าน" ไป "รอตรวจ" และรับ API รุ่นเก่าได้', () => {
    expect(queueCards({ pendingCount: 4, approvedCount: 10, awaitingConfirmCount: 3 })).toEqual({
      waiting: 7,
      approved: 7,
    });
    expect(queueCards({ pendingCount: 4, approvedCount: 10 })).toEqual({ waiting: 4, approved: 10 });
  });
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/web && npx vitest run src/lib/credit-queue.test.ts`
Expected: FAIL — `Failed to resolve import "./credit-queue"`

- [ ] **Step 3: เขียนโค้ด**

สร้าง `apps/web/src/lib/credit-queue.ts`:

```ts
/**
 * คิวหน้า "ตรวจเครดิต" (สเปก 2026-11-28-customer-crm-design ก้อน 1C)
 * นิยามคิวอยู่ฝั่ง API (`credit-queue.ts`) — ไฟล์นี้แค่นับวันและจัดตัวเลขบนการ์ด
 * เกณฑ์วันมาจาก `summary.overdueDays` ของ API เสมอ ห้ามตั้งเลขเอง
 */
export const NEEDS_DECISION = 'NEEDS_DECISION';

const DAY_MS = 86_400_000;

export function waitedDays(createdAt: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / DAY_MS));
}

export function waitLabel(days: number): string {
  return days === 0 ? 'วันนี้' : `${days} วัน`;
}

/** ขอบเดียวกับตัวนับ `overdueCount` ฝั่ง API (`createdAt <= now − days`) */
export function isOverdue(createdAt: string, now: Date, days: number): boolean {
  return now.getTime() - new Date(createdAt).getTime() >= days * DAY_MS;
}

export function isUndecided(row: { status: string; awaitingConfirm?: boolean }): boolean {
  return row.status === 'PENDING' || row.status === 'MANUAL_REVIEW' || !!row.awaitingConfirm;
}

export interface QueueSummary {
  pendingCount: number;
  approvedCount: number;
  /** ไม่มี = API รุ่นก่อนคิวใหม่ */
  awaitingConfirmCount?: number;
}

/** "รอตรวจ" รวมกลุ่มรอยืนยันยอดผ่อน · "ผ่าน" นับเฉพาะใบที่ทำสัญญาได้ */
export function queueCards(summary: QueueSummary): { waiting: number; approved: number } {
  const awaiting = summary.awaitingConfirmCount ?? 0;
  return { waiting: summary.pendingCount + awaiting, approved: summary.approvedCount - awaiting };
}
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `cd apps/web && npx vitest run src/lib/credit-queue.test.ts`
Expected: PASS — 5 tests

- [ ] **Step 5: Checkpoint (ไม่ commit)**

Run: `git status --short apps/web/src/lib/credit-queue.ts apps/web/src/lib/credit-queue.test.ts`
Expected: สองไฟล์ใหม่ — หยุด ไม่ commit

---

### Task 4: หน้า `/credit-checks`

**Files:**
- Modify: `apps/web/src/pages/CreditChecksPage.tsx`
- Test: `apps/web/src/pages/CreditChecksPage.test.tsx`

**Interfaces:**
- Consumes: ทุกตัวจาก Task 3 · คำตอบ API จาก Task 2

- [ ] **Step 1: เขียนเทสหน้าจอที่ยังไม่ผ่าน**

ใน `apps/web/src/pages/CreditChecksPage.test.tsx`:

แทน `let rows: unknown[] = [row];` ด้วย

```ts
let rows: unknown[] = [row];
const baseSummary = { totalCount: 1, pendingCount: 1, approvedCount: 0, rejectedCount: 0, avgScore: 0 };
let summary: Record<string, unknown> = baseSummary;
```

ใน `vi.mock('@/lib/api', …)` แทนก้อน `summary: { totalCount: 1, … avgScore: 0, },` ด้วย `summary,`

แทน `beforeEach(() => { rows = [row]; auth.role = 'OWNER'; vi.mocked(api.post).mockReset(); });` ด้วย

```ts
beforeEach(() => {
  rows = [row];
  summary = baseSummary;
  auth.role = 'OWNER';
  vi.mocked(api.post).mockReset();
  vi.mocked(api.get).mockClear();
});
```

เพิ่มเทสท้ายไฟล์:

```ts
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000 - 60_000).toISOString();

it('เปิดมาที่คิวงาน (NEEDS_DECISION) ไม่ใช่ MANUAL_REVIEW', async () => {
  showQueue();
  await screen.findByText('ลูกค้าทดสอบ');
  expect(api.get).toHaveBeenCalledWith(
    '/credit-checks',
    expect.objectContaining({ params: expect.objectContaining({ status: 'NEEDS_DECISION' }) }),
  );
});

it('บอกว่ารอมากี่วัน และติดป้ายเมื่อเกินเกณฑ์จาก API', async () => {
  rows = [{ ...row, createdAt: daysAgo(3) }];
  summary = { ...baseSummary, overdueCount: 1, overdueDays: 2 };
  showQueue();
  expect(await screen.findByText('3 วัน')).toBeInTheDocument();
  expect(screen.getByText('เกิน 2 วัน')).toBeInTheDocument();
  expect(screen.getByText('รอเกิน 2 วัน 1 ราย')).toBeInTheDocument();
});

it('ไม่ติดป้ายเมื่อยังไม่ถึงเกณฑ์', async () => {
  rows = [{ ...row, createdAt: daysAgo(1) }];
  summary = { ...baseSummary, overdueDays: 2 };
  showQueue();
  expect(await screen.findByText('1 วัน')).toBeInTheDocument();
  expect(screen.queryByText('เกิน 2 วัน')).not.toBeInTheDocument();
});

it('ใบที่ AI ให้ผ่านแต่ยังไม่มีผลอนุมัติ: ป้ายบอกว่าทำสัญญาไม่ได้ และปุ่มยืนยันยอดผ่อนเปิดฟอร์มยอดผ่อน', async () => {
  rows = [{ ...row, status: 'APPROVED', awaitingConfirm: true, approvals: [] }];
  showQueue();
  expect(await screen.findByText('AI ให้ผ่าน · รอยืนยันยอดผ่อน')).toBeInTheDocument();
  expect(screen.getByText('ยังทำสัญญาไม่ได้จนกว่าจะยืนยันยอดผ่อน')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ยืนยันยอดผ่อน' }));
  expect(screen.getByLabelText(/รายได้ประจำที่ยืนยัน/)).toBeInTheDocument();
});

it('ใบที่ผลอนุมัติเดิมใช้ไม่ได้แล้ว: ป้ายรอยืนยันยอดผ่อนใหม่', async () => {
  rows = [{
    ...row,
    status: 'APPROVED',
    awaitingConfirm: true,
    approvals: [{ id: 'old', approvedMonthlyPayment: '1500', salaryPayDay: 31, usedByContractId: 'deleted-draft', supersededAt: null }],
  }];
  showQueue();
  expect(await screen.findByText('รอยืนยันยอดผ่อนใหม่')).toBeInTheDocument();
  expect(screen.getByText('ผลอนุมัติเดิมใช้ไม่ได้แล้ว — ยังทำสัญญาไม่ได้จนกว่าจะยืนยันยอดผ่อนใหม่')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'ยืนยันยอดผ่อน' })).toBeInTheDocument();
});

it('การ์ดย้ายกลุ่มรอยืนยันจาก "ผ่าน" ไป "รอตรวจ"', async () => {
  summary = { ...baseSummary, pendingCount: 4, approvedCount: 10, awaitingConfirmCount: 3 };
  showQueue();
  await screen.findByText('ลูกค้าทดสอบ');
  expect(screen.getByText('รอตรวจ').parentElement).toHaveTextContent('7');
  expect(screen.getByText('ผ่าน', { selector: 'div' }).parentElement).toHaveTextContent('7');
});
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run: `cd apps/web && npx vitest run src/pages/CreditChecksPage.test.tsx`
Expected: FAIL — เทสใหม่ 6 ตัวไม่ผ่าน (เทสเดิมยังผ่าน)

- [ ] **Step 3: แก้หน้า**

ใน `apps/web/src/pages/CreditChecksPage.tsx`:

(ก) import — แทน `import { ShieldCheck, Loader2 } from 'lucide-react';` ด้วย

```ts
import { ShieldCheck, Loader2, Clock } from 'lucide-react';
import {
  isOverdue,
  isUndecided,
  NEEDS_DECISION,
  queueCards,
  waitedDays,
  waitLabel,
} from '@/lib/credit-queue';
```

(ข) ชนิดข้อมูล — ใน `interface CreditCheckRow` เพิ่มบรรทัดต่อจาก `status: string;`:

```ts
  /** API: ใบ FULL สถานะผ่าน แต่ยังไม่มีผลอนุมัติยอดผ่อนที่ใช้ได้ (ไม่มี = API รุ่นเก่า) */
  awaitingConfirm?: boolean;
```

ใน `summary: { … }` ของ `interface CreditCheckResponse` เพิ่มต่อจาก `avgScore: number | null;`:

```ts
    awaitingConfirmCount?: number;
    overdueCount?: number;
    overdueDays?: number;
```

(ค) ตัวกรองตั้งต้น — แทน `const [status, setStatus] = useState('MANUAL_REVIEW');` ด้วย

```ts
  const [status, setStatus] = useState(NEEDS_DECISION);
```

(ง) ช่องสถานะ — ในคอลัมน์ `key: 'status'` แทนบรรทัด

```tsx
            <Badge className="admin-status-badge" variant={meta.variant} appearance="light" size="sm">{meta.label}</Badge>
```

ด้วย

```tsx
            {c.awaitingConfirm ? (
              <div className="space-y-1">
                <Badge className="admin-status-badge" variant="warning" appearance="light" size="sm">
                  {c.approvals?.[0] ? 'รอยืนยันยอดผ่อนใหม่' : 'AI ให้ผ่าน · รอยืนยันยอดผ่อน'}
                </Badge>
                <p className="text-xs text-muted-foreground leading-snug">
                  {c.approvals?.[0]
                    ? 'ผลอนุมัติเดิมใช้ไม่ได้แล้ว — ยังทำสัญญาไม่ได้จนกว่าจะยืนยันยอดผ่อนใหม่'
                    : 'ยังทำสัญญาไม่ได้จนกว่าจะยืนยันยอดผ่อน'}
                </p>
              </div>
            ) : (
              <Badge className="admin-status-badge" variant={meta.variant} appearance="light" size="sm">{meta.label}</Badge>
            )}
```

(จ) ช่อง "รอมาแล้ว" — แทนคอลัมน์ทั้งก้อน

```tsx
    {
      key: 'createdAt',
      label: 'วันที่ตรวจ',
      render: (c: CreditCheckRow) => (
        <span className="text-sm">{formatDateShort(c.createdAt)}</span>
      ),
    },
```

ด้วย

```tsx
    {
      key: 'createdAt',
      label: 'รอมาแล้ว',
      render: (c: CreditCheckRow) => {
        if (!isUndecided(c)) return <span className="text-sm">{formatDateShort(c.createdAt)}</span>;
        const overdue = overdueDays !== undefined && isOverdue(c.createdAt, now, overdueDays);
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold tabular-nums">{waitLabel(waitedDays(c.createdAt, now))}</span>
              {overdue && (
                <Badge variant="destructive" appearance="light" size="sm">
                  <Clock className="size-3" aria-hidden="true" />
                  เกิน {overdueDays} วัน
                </Badge>
              )}
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">ตรวจเมื่อ {formatDateShort(c.createdAt)}</div>
          </div>
        );
      },
    },
```

และเพิ่มสองบรรทัดนี้ก่อน `const columns = [` (ใต้ `const blacklistBatch = …`):

```ts
  const now = new Date();
  const overdueDays = query.data?.summary.overdueDays;
```

(ฉ) ปุ่ม — แทน

```tsx
                    {c.status === 'APPROVED' ? 'ทบทวนยอดอนุมัติ' : 'อนุมัติ'}
```

ด้วย

```tsx
                    {c.awaitingConfirm ? 'ยืนยันยอดผ่อน' : c.status === 'APPROVED' ? 'ทบทวนยอดอนุมัติ' : 'อนุมัติ'}
```

(ปุ่มนี้เปิดกล่องเดิม — ใบ FULL ที่เลือก "ผ่าน" แสดง `CreditAffordabilityForm` อยู่แล้ว และ API รับ "ผ่าน → ผ่าน พร้อมยอดผ่อน")

(ช) การ์ด — แทนก้อน

```tsx
          {[
            { label: 'รอตรวจ', value: summary.pendingCount, tone: 'text-warning-strong' },
            { label: 'ผ่าน', value: summary.approvedCount, tone: 'text-success' },
```

ด้วย

```tsx
          {[
            { label: 'รอตรวจ', value: cards.waiting, tone: 'text-warning-strong',
              note: summary.overdueCount && summary.overdueDays
                ? `รอเกิน ${summary.overdueDays} วัน ${summary.overdueCount} ราย` : undefined },
            { label: 'ผ่าน', value: cards.approved, tone: 'text-success' },
```

ในการ์ดเดียวกัน แทน

```tsx
                <div className={`text-2xl font-bold tabular-nums ${s.tone}`}>{s.value}</div>
```

ด้วย

```tsx
                <div className={`text-2xl font-bold tabular-nums ${s.tone}`}>{s.value}</div>
                {'note' in s && s.note && (
                  <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-warning-strong leading-snug">
                    <Clock className="size-3" aria-hidden="true" />
                    {s.note}
                  </div>
                )}
```

และแทน `const summary = query.data?.summary;` ด้วย

```ts
  const summary = query.data?.summary;
  const cards = summary ? queueCards(summary) : { waiting: 0, approved: 0 };
```

(ซ) ตัวเลือกตัวกรอง — แทน `<SelectItem value="MANUAL_REVIEW">รอผู้จัดการตรวจ</SelectItem>` ด้วย

```tsx
                  <SelectItem value={NEEDS_DECISION}>รอผู้จัดการตรวจ</SelectItem>
```

(ฌ) ข้อความคิวว่าง — แทน `: status === 'MANUAL_REVIEW' ? emptyQueueMessage : 'ไม่พบรายการตรวจเครดิต'}` ด้วย

```tsx
            : status === NEEDS_DECISION ? emptyQueueMessage : 'ไม่พบรายการตรวจเครดิต'}
```

(ญ) หัวหน้า — แทน `subtitle="คิวผลตรวจเครดิตที่รอผู้จัดการตัดสิน"` ด้วย

```tsx
        subtitle={status === NEEDS_DECISION
          ? 'คิวผลตรวจเครดิตที่รอผู้จัดการตัดสิน · เรียงจากรายที่รอนานที่สุด'
          : 'คิวผลตรวจเครดิตที่รอผู้จัดการตัดสิน'}
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `cd apps/web && npx vitest run src/pages/CreditChecksPage.test.tsx src/pages/CreditChecksPage.blacklist.test.tsx src/lib/credit-queue.test.ts`
Expected: PASS ทุกไฟล์ (เทสเดิมทุกตัวยังผ่าน — เทส `'does not claim the queue is cleared …'` ยังได้ข้อความรอผลวิเคราะห์เพราะ `pendingCount` ความหมายเดิม)

- [ ] **Step 5: Checkpoint (ไม่ commit)**

Run: `./tools/check-types.sh web`
Expected: 0 errors — หยุด ไม่ commit

---

### Task 5: ตรวจรวมและส่งมอบ

**Files:**
- Modify: `docs/superpowers/specs/2026-11-28-customer-crm-design.md` (บรรทัดสถานะ)

- [ ] **Step 1:** `./tools/check-types.sh all` → 0 errors
- [ ] **Step 2:** `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/credit-check --runInBand` → PASS
- [ ] **Step 3:** `cd apps/web && npx vitest run src/pages/CreditChecksPage.test.tsx src/pages/CreditChecksPage.blacklist.test.tsx src/lib/credit-queue.test.ts` → PASS
- [ ] **Step 4:** `npx eslint` ไฟล์ที่แก้ทั้งหมด → ไม่มี error
- [ ] **Step 5:** ให้ `code-reviewer` ตรวจ diff ของไฟล์ในแผนนี้ เน้น (1) ค่าตัวกรองเดิมทำงานเหมือนเดิม (2) `AND` ไม่ชนกับ `creditHistoryAccess` (3) `isAwaitingConfirm` ตรงกับ `AWAITING_CONFIRM_WHERE` (4) ไม่มี hex / `text-gray-*` / สถานะที่บอกด้วยสีอย่างเดียว → ไม่มีข้อ Critical
- [ ] **Step 6:** แก้บรรทัดสถานะของสเปกให้ส่วนของ 1C เป็น `1C คิวหน้า "ตรวจเครดิต": โค้ดเสร็จ รอเจ้าของสั่ง commit (แผน docs/superpowers/plans/2026-11-28-crm-credit-queue.md)`
- [ ] **Step 7:** รายงานเจ้าของ + หยุด ไม่ commit · บอกด้วยว่า**ต้องขึ้น API ก่อนหรือพร้อมเว็บ** — ถ้าเว็บขึ้นก่อน API รุ่นเก่าจะได้ `status=NEEDS_DECISION` เป็นสถานะตรง ๆ แล้ว error และหน้าตรวจเครดิตใช้ไม่ได้จนกว่า API ใหม่ขึ้น

---

## ต่างจากแบบหน้าจอ (บอกเจ้าของตอนส่งมอบ)

- ใบที่ผลอนุมัติเดิมใช้ไม่ได้แล้ว (ร่างสัญญาที่ลบ / ผลถูกแทน) ใช้ป้าย "รอยืนยันยอดผ่อนใหม่" ไม่ใช่ "AI ให้ผ่าน" — ใบพวกนี้ผ่านเพราะผู้จัดการเคยอนุมัติ ไม่ใช่ AI
- ช่อง "รอมาแล้ว" แสดงจำนวนวันเฉพาะใบที่ยังไม่มีผล ใบที่ตัดสินแล้ว (ตัวกรอง "ผ่าน" / "ไม่ผ่าน" / "ทั้งหมด") แสดงวันที่ตรวจตามเดิม
- การ์ด "ผ่าน" นับเฉพาะใบที่ทำสัญญาได้ (ลบกลุ่มรอยืนยันออก) — เป็นการตัดสินใจของผู้เขียนแผน ให้เจ้าของยืนยัน

## สิ่งที่แผนนี้ไม่ทำ

- ไม่เปลี่ยนเส้นทางอนุมัติ ไม่เปลี่ยนกติกาสิทธิ์ (`DECIDE_ROLES` / `enforceOverridePolicy`)
- ไม่สร้างงานในเมนูงาน (แผน 1A ทำเฉพาะกลุ่มผ่านแล้วยังไม่ทำสัญญา)
- ไม่แตะหน้า "ลูกค้า" (แผน 1B)
- สัญญาที่เปิดใช้แล้วถูกยกเลิก: ใบเช็คยังผูกสัญญาเดิม ไม่เข้าคิว (เหมือนแผน 1A)

## Self-Review

- **ครอบสเปก + แบบหน้าจอ:** เรียงเก่าก่อน → Task 2 Step 3 · ช่อง "รอมาแล้ว" + ป้ายเกิน 2 วัน → Task 4 (จ) · กลุ่มรอยืนยันเข้าคิว + ปุ่ม "ยืนยันยอดผ่อน" → Task 1–2 + Task 4 (ง)(ฉ) · การ์ดบอกจำนวนที่รอเกิน → Task 2 (`overdueCount`) + Task 4 (ช)
- **ชื่อตรงกัน:** `NEEDS_DECISION` มีทั้งสองฝั่งค่าเดียวกัน · `awaitingConfirm` / `awaitingConfirmCount` / `overdueCount` / `overdueDays` ตรงกันระหว่าง Task 2 กับ Task 3–4
- **ยังไม่ได้รัน:** ทุกโค้ดในแผนนี้เขียนจากการอ่านโค้ด ยังไม่เคยคอมไพล์ · การเลือก element ในเทสการ์ด (`getByText('ผ่าน', { selector: 'div' })`) อาจต้องปรับถ้าคำว่า "ผ่าน" ซ้ำในหน้า — ปรับที่เทส ไม่ใช่ที่หน้า

## ทำแล้ว (28 พ.ย. 2026 — ยังไม่ commit)

**แก้จากร่างแรกระหว่างลงมือ (เปิดโค้ดแล้วเจอ):**
- **กลุ่มรอยืนยันต้องเป็นใบ FULL ใบล่าสุดของลูกค้า** — ยืนยันยอดผ่อน (`readContext`) และสร้างสัญญา (`validateCurrentApproval`) รับเฉพาะใบล่าสุด
  ร่างแรกจะดึงใบเก่าที่ AI ให้ผ่าน (เช่นลูกค้าที่ทำสัญญาไปแล้วจากใบที่ใหม่กว่า) เข้าคิวถาวร กดได้แค่ 409 และค้างบนสุดเพราะคิวเรียงเก่าก่อน
  Prisma เขียน "ใบล่าสุดต่อลูกค้า" ใน `where` ไม่ได้ ⇒ `loadAwaitingConfirmIds` ค้นผู้สมัครก่อน แล้ว `distinct: ['customerId']`
  เรียง `createdAt desc, id desc` (แบบเดียวกับ `readContext`) · ชุดเลขเดียวใช้ทั้งตัวกรอง ป้าย และตัวนับ
- **ตัดลูกค้าที่ถูกลบ / ติดป้ายหลุด** (`FOLLOWABLE_CUSTOMER` export จากแผน 1A) — ใบที่ AI ให้ผ่านไม่หมดอายุเอง ป้ายหลุดคือทางเดียวที่พนักงาน
  เอาลูกค้าที่ไม่มาแล้วออกจากคิวโดยไม่ต้อง "ไม่อนุมัติ" (ผิดความหมาย) · กลุ่ม `MANUAL_REVIEW` ไม่ถูกตัด (พฤติกรรมเดิม)
- ข้อเสีย: `findAll` ค้นเพิ่มสองครั้งทุกครั้งที่เปิดหน้า (ทุกตัวกรอง เพราะการ์ดต้องใช้ตัวนับ) · ชุดเลขไม่จำกัดอายุ

**ผลตรวจ:**
- API: `credit-queue.spec.ts` 6 · `credit-queue.db.spec.ts` 1 (ฐานทดสอบ `crm_followup_test` — ลองปิดการตัดใบเก่าแล้วเทสแดง ได้เลขเกิน 2 ใบ)
  · โฟลเดอร์ `credit-check` ทั้งหมด 22 ไฟล์ 254 เทสผ่าน · แผน 1A 22 เทสยังผ่าน · `check-types.sh api` OK · eslint ไม่มี error
- เว็บ: `credit-queue.test.ts` + `CreditChecksPage.test.tsx` + `.blacklist.test.tsx` รวม 29 ผ่าน (เทสใหม่แดงก่อนแก้ทุกตัว) · `check-types.sh web` OK · eslint ไม่มี error

**ผู้ตรวจโค้ด (code-reviewer):** PASS ไม่มีข้อร้ายแรง · แก้แล้ว:
- ป้าย "เกิน N วัน" ขึ้นเฉพาะใบในคิว (`isInQueue` — MANUAL_REVIEW / รอยืนยัน) เพราะตัวนับบนการ์ดไม่นับใบรอผลวิเคราะห์ (ใบรอผลวิเคราะห์ยังบอกจำนวนวัน)
- `awaitingConfirmWhere` และป้ายต่อแถวเช็ค "ผ่าน + ไม่ผูกสัญญา" ซ้ำ กันใบที่เปลี่ยนระหว่างโหลดชุดเลขกับนับ · การ์ด "ผ่าน" ไม่ติดลบ
- ใบรอยืนยันไม่แสดงยอดอนุมัติเดิมใต้ป้าย "ผลอนุมัติเดิมใช้ไม่ได้แล้ว" · หัวคอลัมน์ "วันที่ตรวจ" ในตัวกรอง ผ่าน / ไม่ผ่าน

ไม่แก้ (บันทึกไว้):
- ใบที่ AI ให้ผ่านแต่ไม่มีเอกสารรายได้ (ยืนยันแล้วได้ 400) — ไม่เกิดจริง: AI วิเคราะห์ต้องมีสเตทเม้น (`credit-check-ai-analysis.service.ts:47,102`)
  อนุมัติของผู้จัดการบังคับเอกสาร และตอนสร้างใบตั้งสถานะเองไม่ได้
- ผลอนุมัติที่ "ใช้ได้" แต่ข้อมูลการเงินเปลี่ยนแล้ว (แก้เงินเดือน / ภาระผ่อนเพิ่ม / เปลี่ยนเวอร์ชันนโยบาย — `validateCurrentApproval` ตอบ 409
  "ประเมินใหม่" ตอนสร้างสัญญา) ไม่อยู่ในคิว — ตรวจต้องเทียบ hash ใน JS ทีละแถว · ผู้จัดการทบทวนได้ที่ตัวกรอง "ผ่าน" ปุ่ม "ทบทวนยอดอนุมัติ"
- ชุดเลขกลุ่มรอยืนยันไม่จำกัดอายุและโหลดทุกครั้งที่เปิดหน้า — ขนาดตามจำนวนลูกค้าที่ AI ให้ผ่านแล้วไม่มาทำสัญญา (ลดได้ด้วยป้ายหลุด)
  ถ้าโตเป็นหลักหมื่นให้เปลี่ยนเป็น SQL ตัวเดียว (`NOT EXISTS` ใบที่ใหม่กว่า — รูปเดียวกับคำสั่งนับด้านล่าง)

**ยังไม่ได้ทำ:** นับจำนวนใบในกลุ่มรอยืนยันบน prod (เครื่องนี้ต่อฐานจริงไม่ได้) — คำสั่งอ่านอย่างเดียวด้านล่าง · ดูหน้าจอจริงในเบราว์เซอร์

```sql
-- ใบ FULL ล่าสุดของลูกค้าที่ผ่าน ไม่ผูกสัญญา ไม่มีผลอนุมัติที่ใช้ได้ ลูกค้าไม่ถูกลบ ไม่ติดป้ายหลุด — นับตามอายุ
SELECT count(*) FILTER (WHERE cc.created_at >= now() - interval '14 days') AS within_14d,
       count(*) FILTER (WHERE cc.created_at <  now() - interval '14 days') AS older
FROM credit_checks cc
JOIN customers c ON c.id = cc.customer_id AND c.deleted_at IS NULL
LEFT JOIN customer_journey_states js ON js.customer_id = c.id
WHERE cc.deleted_at IS NULL AND cc.status = 'APPROVED' AND cc.check_type = 'FULL' AND cc.contract_id IS NULL
  AND js.lost_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM credit_approvals ca WHERE ca.credit_check_id = cc.id
                  AND ca.used_by_contract_id IS NULL AND ca.superseded_at IS NULL AND ca.deleted_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM credit_checks n WHERE n.customer_id = cc.customer_id AND n.check_type = 'FULL'
                  AND n.deleted_at IS NULL
                  AND (n.created_at > cc.created_at OR (n.created_at = cc.created_at AND n.id > cc.id)));
```
