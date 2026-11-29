# CRM ก้อน 1A — งานติดตามลูกค้าที่เครดิตผ่านแล้วยังไม่ทำสัญญา Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทุกเช้าระบบสร้างงานในเมนูงาน (`/todos`) ให้ลูกค้าที่ได้ผลอนุมัติยอดผ่อนแล้วแต่ยังไม่ทำสัญญาเกิน 3 วัน หนึ่งงานต่อการอนุมัติหนึ่งครั้ง

**Architecture:** cron ใหม่หนึ่งตัวในโมดูล `customers` อ่านสดจาก `credit_approvals` แล้วสร้าง `Todo` ที่กันซ้ำด้วย `Todo.requestKey` ซึ่งเป็น unique อยู่แล้ว แยกเป็นสามไฟล์: กติกาและข้อความ (ฟังก์ชันบริสุทธิ์) · ตัวอ่านฐานข้อมูล · cron ไม่มี migration ไม่มี endpoint ใหม่ ไม่มีหน้าจอใหม่

**Tech Stack:** NestJS · `@nestjs/schedule` · Prisma · Jest (`*.spec.ts` แบบ mock และ `*.db.spec.ts` กับฐานทดสอบจริง) · Sentry

**Spec:** `docs/superpowers/specs/2026-11-28-customer-crm-design.md` ก้อน 1 แถว "งานติดตาม" และคำตัดสินเจ้าของข้อ 8–9

## ขอบเขต (แก้หลังตรวจทาน 28 พ.ย. 2026 — เจ้าของตกลง)

แผนฉบับแรกสร้างงานให้สองกลุ่ม ตรวจกับโค้ดจริงแล้วเหลือกลุ่มเดียว:

| กลุ่ม | ทำที่ไหน | เหตุผล |
|---|---|---|
| ผ่านแล้วยังไม่ทำสัญญาเกิน 3 วัน | **แผนนี้** — งานในเมนูงาน | ไม่มีหน้าจอไหนแสดงกลุ่มนี้ |
| รอผลเครดิตเกิน 2 วัน | **แผน 1C** — ปรับคิวหน้า `/credit-checks` เดิม (ต้องมีแบบหน้าจอให้เจ้าของอนุมัติก่อน) | หน้า `/credit-checks` เป็นคิวของเรื่องนี้อยู่แล้ว (`CreditChecksPage.tsx:101` เปิดมาที่ "รอผู้จัดการตรวจ") แต่เรียงใหม่ก่อน (`credit-check-crud.service.ts` `orderBy createdAt desc`) และไม่บอกว่ารอมากี่วัน |
| AI ให้ผ่านแต่ผู้จัดการยังไม่ยืนยันยอดผ่อน | **แผน 1C** เช่นกัน | AI ตั้ง `CreditCheck.status = APPROVED` เองโดยไม่สร้าง `CreditApproval` (`credit-check-ai-analysis.service.ts:73,127`) แต่ทำสัญญาต้องมี `CreditApproval` (`credit-approval.ts:227`) กลุ่มนี้ยังรอผู้จัดการ จึงเป็นงานของคิว ไม่ใช่งานของพนักงานขาย |

ส่วนที่เหลือของก้อน 1 (วันค้างในตาราง "ลูกค้า" · การ์ดผ่อนหมด · ตัวกรองประกันใกล้หมด · อัตราผ่านช่วง) อยู่แผน 1B ซึ่งต้องมีแบบหน้าจอเช่นกัน

**ยังไม่รู้ว่ามีกี่ราย:** ไม่เคยนับบน prod (เครื่องที่เขียนแผนนี้ต่อฐานจริงไม่ได้) คำสั่งอ่านอย่างเดียวข้างล่างนับทั้งสามกลุ่ม ควรรันก่อน deploy เพื่อรู้ว่ารอบแรกจะสร้างงานกี่ใบ (แผนนี้สร้างเฉพาะแถวสุดท้าย ช่อง `d3_to_14`)

```sql
-- อ่านอย่างเดียว · ใบล่าสุดของลูกค้าแต่ละคน
WITH latest AS (
  SELECT DISTINCT ON (customer_id) id, customer_id, status, check_type, contract_id, created_at
  FROM credit_checks WHERE deleted_at IS NULL
  ORDER BY customer_id, created_at DESC, id DESC
)
SELECT 'รอผล ' || status::text AS grp,
       count(*) FILTER (WHERE created_at >= now() - interval '2 days')                                              AS fresh,
       count(*) FILTER (WHERE created_at <  now() - interval '2 days' AND created_at >= now() - interval '30 days') AS d2_to_30,
       count(*) FILTER (WHERE created_at <  now() - interval '30 days')                                             AS over_30d
FROM latest WHERE status IN ('PENDING', 'MANUAL_REVIEW') AND contract_id IS NULL GROUP BY status
UNION ALL
SELECT 'AI ผ่าน ยังไม่มีผลอนุมัติยอดผ่อน',
       count(*) FILTER (WHERE l.created_at >= now() - interval '2 days'),
       count(*) FILTER (WHERE l.created_at <  now() - interval '2 days' AND l.created_at >= now() - interval '30 days'),
       count(*) FILTER (WHERE l.created_at <  now() - interval '30 days')
FROM latest l
WHERE l.status = 'APPROVED' AND l.check_type = 'FULL' AND l.contract_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM credit_approvals a
                  WHERE a.credit_check_id = l.id AND a.deleted_at IS NULL AND a.superseded_at IS NULL)
UNION ALL
SELECT 'อนุมัติยอดผ่อนแล้ว ยังไม่ทำสัญญา',
       count(*) FILTER (WHERE created_at >= now() - interval '3 days'),
       count(*) FILTER (WHERE created_at <  now() - interval '3 days' AND created_at >= now() - interval '14 days') AS d3_to_14,
       count(*) FILTER (WHERE created_at <  now() - interval '14 days')                                             AS over_14d
FROM credit_approvals
WHERE deleted_at IS NULL AND superseded_at IS NULL AND used_by_contract_id IS NULL;
```

## Global Constraints

- **ห้าม commit / push / เปิด PR** จนกว่าเจ้าของสั่งตรง ๆ (คำสั่ง 2026-09-05) ทุก task จบที่ "Checkpoint" ไม่ใช่ commit
- เกณฑ์วันตั้งต้น: เครดิตผ่านยังไม่ทำสัญญา **3** วัน (คำตัดสินเจ้าของ 2026-11-28 ข้อ 8)
- เพดานอายุ: ไม่สร้างงานให้การอนุมัติที่เก่ากว่า **14** วัน (คำตัดสินเจ้าของ 28 พ.ย. 2026 — กันรอบแรกสร้างงานจากของค้างเก่าทั้งกอง ตั้งใหม่ได้ที่ SystemConfig)
- งานที่สร้างต้องมี `dueDate` = เวลาที่สร้าง — งานที่ไม่มี `dueDate` ไม่ขึ้นในมุมมอง "วันนี้" (`todos.service.ts` case `today` กรองด้วย `dueDate`) และเรียงอยู่ท้ายงานที่มีกำหนด
- ผู้รับงาน: ผู้ดูแลห้องแชทล่าสุดของลูกค้า → ไม่มีให้ใช้ผู้ที่กดอนุมัติยอดผ่อน (`CreditApproval.approvedById`) ถ้ายังใช้งานอยู่ → ไม่มีทั้งคู่ = ไม่ระบุผู้รับ (คำตัดสินเจ้าของ 28 พ.ย. 2026)
- cron ใช้ `PrismaService` ตัวหลัก ไม่อยู่บนเส้นทางเงิน และ **ห้าม throw ออกจาก `tick()`** (แบบเดียวกับ `device-return-pending.cron.ts`)
- ไม่ส่งข้อความหาลูกค้า ไม่แตะ LINE ไม่แตะการล็อคเครื่อง (คำตัดสินข้อ 9: พนักงานติดต่อเอง)
- ข้อความในงานเป็นภาษาไทย ชี้เฉพาะหน้าจอที่มีอยู่จริง: `/customers/:id` · `/contracts/create?customerId=` · ปุ่ม "ติดป้ายหลุด"
- ข้อความในงานมีชื่อลูกค้าได้ (เหมือนงานของใบรับเครื่องคืน) แต่ห้ามมีเบอร์โทร เลขบัตร คะแนนเครดิต หรือยอดอนุมัติ
- ไม่มี migration · ไม่แก้ `schema.prisma`
- Prettier ของโปรเจกต์: `semi: true` · `singleQuote: true` · `printWidth: 100` · `tabWidth: 2`

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| Create `apps/api/src/modules/customers/crm-followup/crm-followup.rules.ts` | ค่าคงที่ คีย์ตั้งค่า ชนิดข้อมูล และฟังก์ชันบริสุทธิ์ที่แปลงผู้สมัครเป็นข้อมูลงาน |
| Create `apps/api/src/modules/customers/crm-followup/crm-followup.rules.spec.ts` | เทสฟังก์ชันบริสุทธิ์ |
| Create `apps/api/src/modules/customers/crm-followup/crm-followup.loader.ts` | คำสั่งอ่านฐานข้อมูล 2 ตัว: การอนุมัติที่ยังไม่ถูกใช้ · ผู้ดูแลจากห้องแชท |
| Create `apps/api/src/modules/customers/crm-followup/crm-followup.loader.db.spec.ts` | เทสตัวอ่านกับฐานทดสอบจริง |
| Create `apps/api/src/modules/customers/crm-followup/crm-followup.cron.ts` | cron 09:25 เวลาไทย ประกอบสองไฟล์ข้างบน สร้างงาน |
| Create `apps/api/src/modules/customers/crm-followup/crm-followup.cron.spec.ts` | เทส cron ด้วย prisma จำลอง |
| Modify `apps/api/src/modules/customers/customers.module.ts` | เพิ่ม `CrmFollowUpCron` ใน `providers` |

ข้อเท็จจริงของระบบที่แผนนี้พึ่ง (ตรวจจากโค้ดแล้ว 2026-11-28):

- `Todo.requestKey` เป็น `@unique` (`schema.prisma` model `Todo`) และงานที่ `roomId` ว่างมองเห็นได้ในเมนูงานโดยไม่ผูกสิทธิ์ห้องแชท (`todos.service.ts` `roomVisibility`)
- เมนูงานเรียง `status asc → dueDate asc → createdAt desc` และมุมมอง "วันนี้" กรอง `dueDate` ในวันนี้ (`todos.service.ts`)
- `CreditApproval` ถูกสร้างเมื่อผู้จัดการอนุมัติใบเต็มพร้อมยอดผ่อน (`CreditCheckOverrideService.overrideById`) — **ไม่ถูกสร้างเมื่อ AI ให้ผ่านเอง** — และถูกปิดด้วย `supersededAt` เมื่อผลเปลี่ยน
- ดัชนี `credit_approvals_one_pending_customer` ทำให้ลูกค้าหนึ่งคนมีการอนุมัติที่ยังไม่ถูกใช้ได้ครั้งละหนึ่งแถว
- การอนุมัติถูกผูกกับสัญญาด้วย `usedByContractId` ตอนสร้างสัญญา (`credit-approval.ts` `claimCreditApproval`) — ร่างสัญญาก็นับว่าใช้แล้ว
- ป้าย "หลุด" อยู่ที่ `customer_journey_states.lost_at` และถูกคำนวณใหม่ทันทีเมื่อพนักงานกด "ติดป้ายหลุด" (`journey-manual-entry.service.ts`)
- ผู้ดูแลลูกค้าอยู่บนห้องแชท (`ChatRoom.assignedToId`) ไม่ได้อยู่บนตารางลูกค้า · พนักงานตอบ Facebook ผ่าน Meta เป็นหลัก ห้องจำนวนมากจึงไม่มีผู้ดูแล → ต้องมีผู้รับสำรอง
- `readBoolFlag(prisma, key, fallback)` และ `readIntFlag(prisma, key, fallback, min, max)` อยู่ที่ `apps/api/src/utils/config.util.ts` (ค่านอกช่วงหรือไม่ใช่จำนวนเต็ม = ใช้ค่าตั้งต้น)

---

### Task 1: กติกาและข้อความของงานติดตาม

**Files:**
- Create: `apps/api/src/modules/customers/crm-followup/crm-followup.rules.ts`
- Test: `apps/api/src/modules/customers/crm-followup/crm-followup.rules.spec.ts`

**Interfaces:**
- Consumes: `bangkokDateString(date: Date): string` จาก `apps/api/src/utils/date.util.ts` (คืน `YYYY-MM-DD` ตามเวลาไทย)
- Produces:
  - ค่าคงที่ `CRM_FOLLOWUP_TAG`, `CRM_FOLLOWUP_ENABLED_KEY`, `CRM_CREDIT_APPROVED_DAYS_KEY`, `CRM_FOLLOWUP_MAX_AGE_DAYS_KEY`, `CRM_CREDIT_APPROVED_DAYS_DEFAULT`, `CRM_FOLLOWUP_MAX_AGE_DAYS_DEFAULT`, `CRM_FOLLOWUP_MIN_DAYS`, `CRM_FOLLOWUP_MAX_DAYS`, `CRM_FOLLOWUP_MAX_AGE_LIMIT`
  - `interface ApprovedFollowUp { approvalId: string; customerId: string; customerName: string; approvedAt: Date; approverId: string | null }`
  - `interface FollowUpTodoData { requestKey: string; title: string; description: string; priority: 'MEDIUM'; tags: string[]; dueDate: Date }`
  - `interface FollowUpWindow { oldest: Date; cutoff: Date }`
  - `followUpWindow(now: Date, thresholdDays: number, maxAgeDays: number): FollowUpWindow`
  - `waitedDays(since: Date, now: Date): number`
  - `followUpRequestKey(approvalId: string): string`
  - `buildFollowUpTodo(candidate: ApprovedFollowUp, now: Date): FollowUpTodoData`

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

สร้าง `apps/api/src/modules/customers/crm-followup/crm-followup.rules.spec.ts`:

```ts
import {
  buildFollowUpTodo,
  CRM_FOLLOWUP_TAG,
  followUpRequestKey,
  followUpWindow,
  waitedDays,
  type ApprovedFollowUp,
} from './crm-followup.rules';

const DAY = 86_400_000;
/** 09:25 น. วันที่ 1 ธ.ค. 2026 เวลาไทย */
const NOW = new Date('2026-12-01T02:25:00.000Z');

const approved: ApprovedFollowUp = {
  approvalId: 'approval-9',
  customerId: 'cust-2',
  customerName: 'สมหญิง รักดี',
  approvedAt: new Date('2026-11-26T09:00:00.000Z'),
  approverId: 'mgr-1',
};

describe('crm-followup rules', () => {
  it('followUpWindow: cutoff ถอยตามเกณฑ์ และ oldest ถอยตามเพดานอายุ เป็นช่วง 24 ชั่วโมงเต็ม', () => {
    const window = followUpWindow(NOW, 3, 14);
    expect(window.cutoff.toISOString()).toBe('2026-11-28T02:25:00.000Z');
    expect(window.oldest.toISOString()).toBe('2026-11-17T02:25:00.000Z');
  });

  it('waitedDays ปัดลง — ครบ 3 วันพอดีนับ 3 ขาด 1 มิลลิวินาทีนับ 2', () => {
    expect(waitedDays(new Date(NOW.getTime() - 3 * DAY), NOW)).toBe(3);
    expect(waitedDays(new Date(NOW.getTime() - 3 * DAY + 1), NOW)).toBe(2);
  });

  it('followUpRequestKey ผูกกับการอนุมัติ ไม่ผูกกับลูกค้า', () => {
    expect(followUpRequestKey('approval-9')).toBe('crm-followup:credit-approved:approval-9');
  });

  it('งานเครดิตผ่านยังไม่ทำสัญญา: หัวเรื่อง ข้อความ แท็ก และวันครบกำหนด = เวลาที่สร้าง', () => {
    expect(buildFollowUpTodo(approved, NOW)).toEqual({
      requestKey: 'crm-followup:credit-approved:approval-9',
      title: 'เครดิตผ่านแล้วยังไม่ทำสัญญา — สมหญิง รักดี ผ่านมา 4 วัน',
      description: [
        'อนุมัติยอดผ่อนเมื่อ 2026-11-26 ลูกค้ายังไม่มีสัญญา',
        'ติดต่อลูกค้าเพื่อนัดทำสัญญา แล้วสร้างสัญญาที่ /contracts/create?customerId=cust-2',
        'หน้าลูกค้า: /customers/cust-2',
        'ถ้าลูกค้าไม่ต่อแล้ว กด "ติดป้ายหลุด" ที่หน้าลูกค้า',
        'ข้อมูล ณ 2026-12-01 (เวลาไทย)',
      ].join('\n'),
      priority: 'MEDIUM',
      tags: [CRM_FOLLOWUP_TAG, 'crm-followup:credit-approved'],
      dueDate: NOW,
    });
  });

  it('ข้อความงานไม่มีเบอร์โทร เลขบัตร คะแนน หรือยอดเงิน', () => {
    const { title, description } = buildFollowUpTodo(approved, NOW);
    const text = `${title}\n${description}`;
    expect(text).not.toMatch(/\d{9,}/);
    expect(text).not.toMatch(/บาท|คะแนน/);
  });
});
```

- [ ] **Step 2: รันเทสให้เห็นว่าไม่ผ่าน**

Run: `cd apps/api && npx jest src/modules/customers/crm-followup/crm-followup.rules.spec.ts`
Expected: FAIL — `Cannot find module './crm-followup.rules'`

- [ ] **Step 3: เขียนโค้ดให้ผ่าน**

สร้าง `apps/api/src/modules/customers/crm-followup/crm-followup.rules.ts`:

```ts
import { bangkokDateString } from '../../../utils/date.util';

/**
 * งานติดตามลูกค้าที่เครดิตผ่านแล้วยังไม่ทำสัญญา (สเปก 2026-11-28-customer-crm-design ก้อน 1)
 * ไฟล์นี้เป็นฟังก์ชันบริสุทธิ์ทั้งหมด — ไม่แตะฐานข้อมูล
 *
 * "เครดิตผ่าน" ที่นี่ = มี CreditApproval (ผู้จัดการยืนยันยอดผ่อนแล้ว) ไม่ใช่ CreditCheck.status = APPROVED
 * ซึ่ง AI ตั้งเองได้โดยยังทำสัญญาไม่ได้ — กลุ่มนั้นเป็นงานของคิวหน้า /credit-checks
 *
 * PDPA: ข้อความงานมีได้แค่ชื่อลูกค้า ห้ามมีเบอร์โทร เลขบัตร คะแนนเครดิต หรือยอดอนุมัติ
 */

export const CRM_FOLLOWUP_TAG = 'crm-followup';
const APPROVED_TAG = `${CRM_FOLLOWUP_TAG}:credit-approved`;

/** SystemConfig — ไม่มีแถว = เปิด */
export const CRM_FOLLOWUP_ENABLED_KEY = 'crm_followup_enabled';
export const CRM_CREDIT_APPROVED_DAYS_KEY = 'crm_credit_approved_followup_days';
export const CRM_FOLLOWUP_MAX_AGE_DAYS_KEY = 'crm_followup_max_age_days';

/** คำตัดสินเจ้าของ 2026-11-28 ข้อ 8 */
export const CRM_CREDIT_APPROVED_DAYS_DEFAULT = 3;
/** การอนุมัติที่เก่ากว่านี้ไม่ได้งาน — กันรอบแรกสร้างงานจากของค้างเก่าทั้งกอง (คำตัดสินเจ้าของ 2026-11-28) */
export const CRM_FOLLOWUP_MAX_AGE_DAYS_DEFAULT = 14;
export const CRM_FOLLOWUP_MIN_DAYS = 1;
export const CRM_FOLLOWUP_MAX_DAYS = 60;
export const CRM_FOLLOWUP_MAX_AGE_LIMIT = 365;

const DAY_MS = 86_400_000;

export interface ApprovedFollowUp {
  approvalId: string;
  customerId: string;
  customerName: string;
  approvedAt: Date;
  /** ผู้ที่กดอนุมัติยอดผ่อน — null เมื่อบัญชีนั้นปิดใช้งานหรือถูกลบแล้ว */
  approverId: string | null;
}

export interface FollowUpTodoData {
  requestKey: string;
  title: string;
  description: string;
  priority: 'MEDIUM';
  tags: string[];
  dueDate: Date;
}

export interface FollowUpWindow {
  /** การอนุมัติที่เก่ากว่านี้ไม่ได้งาน */
  oldest: Date;
  /** การอนุมัติที่ `createdAt <= cutoff` ถือว่าค้างเกินเกณฑ์ */
  cutoff: Date;
}

/** นับเป็นช่วง 24 ชั่วโมงเต็ม ไม่ใช่วันปฏิทิน */
export function followUpWindow(now: Date, thresholdDays: number, maxAgeDays: number): FollowUpWindow {
  return {
    oldest: new Date(now.getTime() - maxAgeDays * DAY_MS),
    cutoff: new Date(now.getTime() - thresholdDays * DAY_MS),
  };
}

export function waitedDays(since: Date, now: Date): number {
  return Math.floor((now.getTime() - since.getTime()) / DAY_MS);
}

/** ผูกกับการอนุมัติ ⇒ หนึ่งงานต่อการอนุมัติหนึ่งครั้ง ปิดงานแล้วไม่ถูกสร้างซ้ำ */
export function followUpRequestKey(approvalId: string): string {
  return `${APPROVED_TAG}:${approvalId}`;
}

export function buildFollowUpTodo(candidate: ApprovedFollowUp, now: Date): FollowUpTodoData {
  const days = waitedDays(candidate.approvedAt, now);
  return {
    requestKey: followUpRequestKey(candidate.approvalId),
    title: `เครดิตผ่านแล้วยังไม่ทำสัญญา — ${candidate.customerName} ผ่านมา ${days} วัน`,
    description: [
      `อนุมัติยอดผ่อนเมื่อ ${bangkokDateString(candidate.approvedAt)} ลูกค้ายังไม่มีสัญญา`,
      `ติดต่อลูกค้าเพื่อนัดทำสัญญา แล้วสร้างสัญญาที่ /contracts/create?customerId=${candidate.customerId}`,
      `หน้าลูกค้า: /customers/${candidate.customerId}`,
      'ถ้าลูกค้าไม่ต่อแล้ว กด "ติดป้ายหลุด" ที่หน้าลูกค้า',
      `ข้อมูล ณ ${bangkokDateString(now)} (เวลาไทย)`,
    ].join('\n'),
    priority: 'MEDIUM',
    tags: [CRM_FOLLOWUP_TAG, APPROVED_TAG],
    // ต้องตั้งเสมอ — งานที่ไม่มี dueDate ไม่ขึ้นในมุมมอง "วันนี้" ของเมนูงาน และเรียงท้ายงานที่มีกำหนด
    dueDate: now,
  };
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

Run: `cd apps/api && npx jest src/modules/customers/crm-followup/crm-followup.rules.spec.ts`
Expected: PASS — 5 tests

- [ ] **Step 5: Checkpoint (ไม่ commit)**

Run: `git status --short apps/api/src/modules/customers/crm-followup`
Expected: สองไฟล์ใหม่ขึ้นเป็น `??` — หยุดตรงนี้ ไม่ `git add` ไม่ commit

---

### Task 2: ตัวอ่านฐานข้อมูล

**Files:**
- Create: `apps/api/src/modules/customers/crm-followup/crm-followup.loader.ts`
- Test: `apps/api/src/modules/customers/crm-followup/crm-followup.loader.db.spec.ts`

**Interfaces:**
- Consumes: `ApprovedFollowUp`, `FollowUpWindow` จาก Task 1
- Produces:
  - `type FollowUpDb = Pick<PrismaClient, 'creditApproval' | 'chatRoom'>`
  - `loadApprovedCreditFollowUps(db: FollowUpDb, window: FollowUpWindow): Promise<ApprovedFollowUp[]>`
  - `loadRoomAssignees(db: FollowUpDb, customerIds: string[]): Promise<Map<string, string>>` (คีย์ = customerId · ค่า = userId ของผู้ดูแล)

กติกาที่ตัวอ่านต้องทำตาม:

| เรื่อง | เงื่อนไข |
|---|---|
| การอนุมัติที่นับ | `CreditApproval` ที่ `usedByContractId` ว่าง · `supersededAt` ว่าง · `deletedAt` ว่าง · `window.oldest <= createdAt <= window.cutoff` |
| ลูกค้า | ไม่ถูกลบ และไม่ติดป้าย "หลุด" (`journeyState` ไม่มีแถว หรือ `lostAt` ว่าง) |
| `approverId` | `approvedById` เมื่อผู้ใช้นั้น `isActive` และ `deletedAt` ว่าง ไม่งั้น `null` |
| ผู้ดูแลห้อง | ห้องแชทที่ยังไม่ถูกลบซึ่งมีผู้ดูแลที่ยังใช้งานอยู่ เลือกห้องที่มีข้อความล่าสุดก่อน |

- [ ] **Step 1: เขียนเทสกับฐานจริงที่ยังไม่ผ่าน**

สร้าง `apps/api/src/modules/customers/crm-followup/crm-followup.loader.db.spec.ts`:

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/crm-followup/crm-followup.loader.db.spec.ts --runInBand
 *
 * เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { CreditCheckStatus, PrismaClient } from '@prisma/client';
import { loadApprovedCreditFollowUps, loadRoomAssignees } from './crm-followup.loader';
import { followUpWindow } from './crm-followup.rules';

const prisma = new PrismaClient();
const tag = `crmfu-${Date.now()}`;
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
/** เกณฑ์ 3 วัน · เพดานอายุ 14 วัน */
const WINDOW = followUpWindow(NOW, 3, 14);

const customerIds: string[] = [];
const userIds: string[] = [];
const checkIds: string[] = [];
const approvalIds: string[] = [];
const roomIds: string[] = [];

async function customer(name: string, extra: { deletedAt?: Date } = {}) {
  const row = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}`, ...extra } });
  customerIds.push(row.id);
  return row;
}

async function check(customerId: string, status: CreditCheckStatus, createdAt: Date) {
  const row = await prisma.creditCheck.create({ data: { customerId, status, createdAt } });
  checkIds.push(row.id);
  return row;
}

async function approval(
  customerId: string,
  creditCheckId: string,
  approvedById: string,
  createdAt: Date,
  extra: { supersededAt?: Date; deletedAt?: Date } = {},
) {
  const row = await prisma.creditApproval.create({
    data: {
      customerId,
      creditCheckId,
      approvedById,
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
      createdAt,
      ...extra,
    },
  });
  approvalIds.push(row.id);
  return row;
}

async function user(name: string, isActive = true) {
  const row = await prisma.user.create({
    data: { email: `${tag}-${name}@test.local`, password: 'x', name: `${name} ${tag}`, role: 'SALES', isActive },
  });
  userIds.push(row.id);
  return row;
}

async function markLost(customerId: string) {
  await prisma.customerJourneyState.create({
    data: {
      customerId,
      stage: 'CREDIT',
      stageEnteredAt: daysAgo(5),
      path: 'UNKNOWN',
      contactedAt: daysAgo(6),
      firstChannel: 'UNKNOWN',
      firstSource: 'WALK_IN',
      computedAt: NOW,
      lostAt: daysAgo(1),
      lostReason: 'NOT_INTERESTED',
    },
  });
}

beforeAll(() => {
  const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset').pathname.slice(1);
  if (!/^test_db$|_test$/.test(dbName)) {
    throw new Error(`สเปคนี้เขียน/ลบแถวจริง — ต้องรันกับฐานทดสอบ แต่ได้ "${dbName}"`);
  }
});

afterAll(async () => {
  await prisma.chatRoom.deleteMany({ where: { id: { in: roomIds } } });
  await prisma.creditApproval.deleteMany({ where: { id: { in: approvalIds } } });
  await prisma.creditCheck.deleteMany({ where: { id: { in: checkIds } } });
  await prisma.customerJourneyState.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

const mine = <T extends { customerId: string }>(rows: T[]) =>
  rows.filter((row) => customerIds.includes(row.customerId));

describe('loadApprovedCreditFollowUps', () => {
  it('คืนเฉพาะการอนุมัติที่ยังไม่ถูกใช้ ไม่ถูกแทน ค้างเกินเกณฑ์ และไม่เก่าเกินเพดาน', async () => {
    const approver = await user('approver');
    const gone = await user('gone', false);

    const waiting = await customer('ผ่านแล้วรอทำสัญญา');
    const waitingCheck = await check(waiting.id, CreditCheckStatus.APPROVED, daysAgo(5));
    const waitingApproval = await approval(waiting.id, waitingCheck.id, approver.id, daysAgo(4));

    const byGone = await customer('ผู้อนุมัติปิดใช้งาน');
    const byGoneCheck = await check(byGone.id, CreditCheckStatus.APPROVED, daysAgo(6));
    const byGoneApproval = await approval(byGone.id, byGoneCheck.id, gone.id, daysAgo(5));

    const recent = await customer('เพิ่งผ่าน');
    const recentCheck = await check(recent.id, CreditCheckStatus.APPROVED, daysAgo(1));
    await approval(recent.id, recentCheck.id, approver.id, daysAgo(1));

    const ancient = await customer('ผ่านมานานเกินเพดาน');
    const ancientCheck = await check(ancient.id, CreditCheckStatus.APPROVED, daysAgo(21));
    await approval(ancient.id, ancientCheck.id, approver.id, daysAgo(20));

    const replaced = await customer('ผลถูกแทน');
    const replacedCheck = await check(replaced.id, CreditCheckStatus.REJECTED, daysAgo(5));
    await approval(replaced.id, replacedCheck.id, approver.id, daysAgo(4), { supersededAt: daysAgo(3) });

    const lost = await customer('ผ่านแล้วหลุด');
    const lostCheck = await check(lost.id, CreditCheckStatus.APPROVED, daysAgo(5));
    await approval(lost.id, lostCheck.id, approver.id, daysAgo(4));
    await markLost(lost.id);

    const removed = await customer('ลูกค้าถูกลบ', { deletedAt: NOW });
    const removedCheck = await check(removed.id, CreditCheckStatus.APPROVED, daysAgo(5));
    await approval(removed.id, removedCheck.id, approver.id, daysAgo(4));

    const out = mine(await loadApprovedCreditFollowUps(prisma, WINDOW));

    // เรียงเก่าก่อน
    expect(out).toEqual([
      {
        approvalId: byGoneApproval.id,
        customerId: byGone.id,
        customerName: byGone.name,
        approvedAt: byGoneApproval.createdAt,
        approverId: null,
      },
      {
        approvalId: waitingApproval.id,
        customerId: waiting.id,
        customerName: waiting.name,
        approvedAt: waitingApproval.createdAt,
        approverId: approver.id,
      },
    ]);
  });
});

describe('loadRoomAssignees', () => {
  it('เลือกผู้ดูแลจากห้องที่มีข้อความล่าสุด และข้ามผู้ดูแลที่ปิดใช้งาน', async () => {
    const active = await user('active');
    const older = await user('older');
    const disabled = await user('disabled', false);

    const twoRooms = await customer('สองห้อง');
    const onlyDisabled = await customer('ผู้ดูแลปิดใช้งาน');
    const noRoom = await customer('ไม่มีห้อง');

    const rooms = await Promise.all([
      prisma.chatRoom.create({
        data: { customerId: twoRooms.id, channel: 'FACEBOOK', assignedToId: older.id, lastMessageAt: daysAgo(5) },
      }),
      prisma.chatRoom.create({
        data: { customerId: twoRooms.id, channel: 'FACEBOOK', assignedToId: active.id, lastMessageAt: daysAgo(1) },
      }),
      prisma.chatRoom.create({
        data: { customerId: onlyDisabled.id, channel: 'FACEBOOK', assignedToId: disabled.id, lastMessageAt: daysAgo(1) },
      }),
    ]);
    roomIds.push(...rooms.map((room) => room.id));

    const out = await loadRoomAssignees(prisma, [twoRooms.id, onlyDisabled.id, noRoom.id]);

    expect(out.get(twoRooms.id)).toBe(active.id);
    expect(out.has(onlyDisabled.id)).toBe(false);
    expect(out.has(noRoom.id)).toBe(false);
  });

  it('รายการว่างไม่ยิงคำสั่งและคืนแผนที่ว่าง', async () => {
    expect((await loadRoomAssignees(prisma, [])).size).toBe(0);
  });
});
```

ช่องที่เทสใส่ตอนสร้างแถวครบแล้ว: `model ChatRoom` ไม่มีช่องบังคับที่ไม่มีค่าเริ่มต้น (ตรวจจาก `schema.prisma` 2026-11-28) · `CreditApproval` ใส่ครบทุกช่องบังคับ · ลูกค้าหนึ่งคนมีการอนุมัติที่ยังเปิดได้แถวเดียว (ดัชนี `credit_approvals_one_pending_customer`) เทสจึงใช้ลูกค้าคนละคนต่อหนึ่งการอนุมัติ

- [ ] **Step 2: รันเทสให้เห็นว่าไม่ผ่าน**

Run: `cd apps/api && DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/crm-followup/crm-followup.loader.db.spec.ts --runInBand`
Expected: FAIL — `Cannot find module './crm-followup.loader'`

- [ ] **Step 3: เขียนโค้ดให้ผ่าน**

สร้าง `apps/api/src/modules/customers/crm-followup/crm-followup.loader.ts`:

```ts
import { Prisma, PrismaClient } from '@prisma/client';
import type { ApprovedFollowUp, FollowUpWindow } from './crm-followup.rules';

/**
 * ตัวอ่านของงานติดตามลูกค้าที่เครดิตผ่านแล้วยังไม่ทำสัญญา — อ่านสดจากตารางต้นทางเสมอ
 * (แคชขั้น customer_journey_states คำนวณคืนละครั้ง ใช้ที่นี่แค่ธง "หลุด" ซึ่งถูกคำนวณทันทีตอนพนักงานกด)
 */
export type FollowUpDb = Pick<PrismaClient, 'creditApproval' | 'chatRoom'>;

/** ลูกค้าที่ยังไม่ถูกลบ และไม่ติดป้าย "หลุด" */
const FOLLOWABLE_CUSTOMER: Prisma.CustomerWhereInput = {
  deletedAt: null,
  OR: [{ journeyState: { is: null } }, { journeyState: { is: { lostAt: null } } }],
};

/** การอนุมัติยอดผ่อนที่ยังไม่ถูกใช้กับสัญญา อายุอยู่ในช่วง `window` เรียงเก่าก่อน */
export async function loadApprovedCreditFollowUps(
  db: FollowUpDb,
  window: FollowUpWindow,
): Promise<ApprovedFollowUp[]> {
  const rows = await db.creditApproval.findMany({
    where: {
      deletedAt: null,
      supersededAt: null,
      usedByContractId: null,
      createdAt: { gte: window.oldest, lte: window.cutoff },
      customer: FOLLOWABLE_CUSTOMER,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      customerId: true,
      createdAt: true,
      customer: { select: { name: true } },
      approvedBy: { select: { id: true, isActive: true, deletedAt: true } },
    },
  });
  return rows.map((row) => ({
    approvalId: row.id,
    customerId: row.customerId,
    customerName: row.customer.name,
    approvedAt: row.createdAt,
    approverId: row.approvedBy.isActive && !row.approvedBy.deletedAt ? row.approvedBy.id : null,
  }));
}

/** ผู้ดูแลของลูกค้า = ผู้ดูแลห้องแชทที่มีข้อความล่าสุด (ผู้ดูแลอยู่บนห้อง ไม่ได้อยู่บนตารางลูกค้า) */
export async function loadRoomAssignees(
  db: FollowUpDb,
  customerIds: string[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!customerIds.length) return result;
  const rooms = await db.chatRoom.findMany({
    where: {
      customerId: { in: customerIds },
      deletedAt: null,
      assignedTo: { isActive: true, deletedAt: null },
    },
    orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
    select: { customerId: true, assignedToId: true },
  });
  for (const room of rooms) {
    if (room.customerId && room.assignedToId && !result.has(room.customerId)) {
      result.set(room.customerId, room.assignedToId);
    }
  }
  return result;
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

Run: `cd apps/api && DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/crm-followup/crm-followup.loader.db.spec.ts --runInBand`
Expected: PASS — 3 tests

- [ ] **Step 5: Checkpoint (ไม่ commit)**

Run: `cd apps/api && npx tsc --noEmit -p tsconfig.json`
Expected: ไม่มี error — หยุดตรงนี้ ไม่ commit

---

### Task 3: cron และการลงทะเบียน

**Files:**
- Create: `apps/api/src/modules/customers/crm-followup/crm-followup.cron.ts`
- Test: `apps/api/src/modules/customers/crm-followup/crm-followup.cron.spec.ts`
- Modify: `apps/api/src/modules/customers/customers.module.ts` (เพิ่ม import และเพิ่มใน `providers`)

**Interfaces:**
- Consumes:
  - จาก Task 1: `CRM_FOLLOWUP_ENABLED_KEY`, `CRM_CREDIT_APPROVED_DAYS_KEY`, `CRM_FOLLOWUP_MAX_AGE_DAYS_KEY`, `CRM_CREDIT_APPROVED_DAYS_DEFAULT`, `CRM_FOLLOWUP_MAX_AGE_DAYS_DEFAULT`, `CRM_FOLLOWUP_MIN_DAYS`, `CRM_FOLLOWUP_MAX_DAYS`, `CRM_FOLLOWUP_MAX_AGE_LIMIT`, `followUpWindow`, `buildFollowUpTodo`
  - จาก Task 2: `loadApprovedCreditFollowUps`, `loadRoomAssignees`
  - `readBoolFlag(prisma, key, fallback)` และ `readIntFlag(prisma, key, fallback, min, max)` จาก `apps/api/src/utils/config.util.ts`
- Produces: `class CrmFollowUpCron { tick(): Promise<CrmFollowUpResult> }` และ `interface CrmFollowUpResult { enabled: boolean; approved: number; todosCreated: number }`

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

สร้าง `apps/api/src/modules/customers/crm-followup/crm-followup.cron.spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { SCHEDULE_CRON_OPTIONS } from '@nestjs/schedule/dist/schedule.constants';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';

jest.mock('@sentry/nestjs', () => ({ captureMessage: jest.fn(), captureException: jest.fn() }));

import { PrismaService } from '../../../prisma/prisma.service';
import { CrmFollowUpCron } from './crm-followup.cron';
import { CRM_FOLLOWUP_TAG } from './crm-followup.rules';

const DAY = 86_400_000;
/** 09:25 น. วันที่ 1 ธ.ค. 2026 เวลาไทย */
const NOW = new Date('2026-12-01T02:25:00.000Z');

const activeApprover = { id: 'mgr-1', isActive: true, deletedAt: null };

/** ลูกค้าที่มีผู้ดูแลห้องแชท */
const withRoom = {
  id: 'approval-1',
  customerId: 'cust-1',
  createdAt: new Date(NOW.getTime() - 5 * DAY),
  customer: { name: 'สมชาย ใจดี' },
  approvedBy: activeApprover,
};
/** ลูกค้าที่ไม่มีผู้ดูแลห้องแชท */
const noRoom = {
  id: 'approval-9',
  customerId: 'cust-2',
  createdAt: new Date(NOW.getTime() - 4 * DAY),
  customer: { name: 'สมหญิง รักดี' },
  approvedBy: activeApprover,
};

describe('CrmFollowUpCron', () => {
  let cron: CrmFollowUpCron;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  let config: Record<string, string>;

  beforeEach(async () => {
    jest.clearAllMocks();
    config = {};
    prisma = {
      systemConfig: {
        findFirst: jest
          .fn()
          .mockImplementation(async ({ where }: { where: { key: string } }) =>
            where.key in config ? { value: config[where.key] } : null,
          ),
      },
      creditApproval: { findMany: jest.fn().mockResolvedValue([withRoom, noRoom]) },
      chatRoom: {
        findMany: jest.fn().mockResolvedValue([{ customerId: 'cust-1', assignedToId: 'staff-7' }]),
      },
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'sys-uid' }) },
      todo: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
            id: 'todo-x',
            ...data,
          })),
      },
    };
    const mod: TestingModule = await Test.createTestingModule({
      providers: [CrmFollowUpCron, { provide: PrismaService, useValue: prisma }],
    }).compile();
    cron = mod.get(CrmFollowUpCron);
    // ตั้งเวลาปลอมหลังประกอบโมดูลเสร็จ (แบบเดียวกับ device-return-pending.cron.spec.ts)
    jest.useFakeTimers().setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('ลงทะเบียนทุกวัน 09:25 เวลาไทย', () => {
    expect(Reflect.getMetadata(SCHEDULE_CRON_OPTIONS, cron.tick)).toMatchObject({
      cronTime: '25 9 * * *',
      timeZone: 'Asia/Bangkok',
    });
  });

  it('สร้างงานหนึ่งงานต่อการอนุมัติ พร้อมคีย์กันซ้ำ วันครบกำหนด แท็ก และผู้ดูแลห้องเป็นผู้รับ', async () => {
    const result = await cron.tick();

    expect(result).toEqual({ enabled: true, approved: 2, todosCreated: 2 });
    expect(prisma.todo.create).toHaveBeenCalledTimes(2);
    expect(prisma.todo.create.mock.calls[0][0].data).toEqual({
      requestKey: 'crm-followup:credit-approved:approval-1',
      title: 'เครดิตผ่านแล้วยังไม่ทำสัญญา — สมชาย ใจดี ผ่านมา 5 วัน',
      description: expect.stringContaining('/contracts/create?customerId=cust-1'),
      priority: 'MEDIUM',
      tags: [CRM_FOLLOWUP_TAG, 'crm-followup:credit-approved'],
      dueDate: NOW,
      assigneeId: 'staff-7',
      createdById: 'sys-uid',
    });
  });

  it('ไม่มีผู้ดูแลห้อง: ผู้ที่กดอนุมัติยอดผ่อนเป็นผู้รับ', async () => {
    await cron.tick();

    expect(prisma.todo.create.mock.calls[1][0].data).toMatchObject({
      requestKey: 'crm-followup:credit-approved:approval-9',
      assigneeId: 'mgr-1',
    });
  });

  it('ไม่มีผู้ดูแลห้อง และผู้อนุมัติปิดใช้งานแล้ว: ไม่ระบุผู้รับ', async () => {
    prisma.creditApproval.findMany.mockResolvedValue([
      { ...noRoom, approvedBy: { id: 'mgr-1', isActive: false, deletedAt: null } },
    ]);

    await cron.tick();

    expect(prisma.todo.create.mock.calls[0][0].data.assigneeId).toBeNull();
  });

  it('ใช้เกณฑ์ตั้งต้น 3 วัน และเพดานอายุ 14 วัน เมื่อไม่มีค่าตั้ง', async () => {
    await cron.tick();

    expect(prisma.creditApproval.findMany.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date(NOW.getTime() - 14 * DAY),
      lte: new Date(NOW.getTime() - 3 * DAY),
    });
  });

  it('ใช้ค่าจากการตั้งค่า และค่านอกช่วงถอยกลับไปค่าตั้งต้น', async () => {
    config.crm_credit_approved_followup_days = '5';
    config.crm_followup_max_age_days = '0';

    await cron.tick();

    expect(prisma.creditApproval.findMany.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date(NOW.getTime() - 14 * DAY),
      lte: new Date(NOW.getTime() - 5 * DAY),
    });
  });

  it('งานที่มีคีย์เดิมอยู่แล้วไม่ถูกสร้างซ้ำ แม้งานนั้นปิดไปแล้ว', async () => {
    prisma.todo.findUnique.mockImplementation(
      async ({ where }: { where: { requestKey: string } }) =>
        where.requestKey === 'crm-followup:credit-approved:approval-1' ? { id: 'old' } : null,
    );

    const result = await cron.tick();

    expect(result.todosCreated).toBe(1);
    expect(prisma.todo.create).toHaveBeenCalledTimes(1);
    expect(prisma.todo.create.mock.calls[0][0].data.requestKey).toBe(
      'crm-followup:credit-approved:approval-9',
    );
  });

  it('ปิดสวิตช์แล้วไม่อ่านและไม่สร้างอะไร', async () => {
    config.crm_followup_enabled = 'false';

    const result = await cron.tick();

    expect(result).toEqual({ enabled: false, approved: 0, todosCreated: 0 });
    expect(prisma.creditApproval.findMany).not.toHaveBeenCalled();
    expect(prisma.todo.create).not.toHaveBeenCalled();
  });

  it('ไม่มีผู้ใช้ SYSTEM: ไม่สร้างงาน และแจ้ง Sentry หนึ่งครั้ง', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    const result = await cron.tick();

    expect(result).toEqual({ enabled: true, approved: 2, todosCreated: 0 });
    expect(prisma.todo.create).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
  });

  it('งานหนึ่งสร้างไม่สำเร็จไม่หยุดงานถัดไป', async () => {
    prisma.todo.create.mockRejectedValueOnce(new Error('db down'));

    const result = await cron.tick();

    expect(result.todosCreated).toBe(1);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('ชนคีย์ซ้ำจากอีกเครื่องที่รันพร้อมกัน ถือว่ามีงานแล้ว ไม่แจ้ง Sentry', async () => {
    prisma.todo.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['request_key'] },
      }),
    );

    const result = await cron.tick();

    expect(result.todosCreated).toBe(1);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('ชน unique ของคอลัมน์อื่น ไม่ใช่งานซ้ำ: แจ้ง Sentry', async () => {
    prisma.todo.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['some_other_column'] },
      }),
    );

    const result = await cron.tick();

    expect(result.todosCreated).toBe(1);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('อ่านฐานข้อมูลล้มทั้งรอบ: ไม่ throw และแจ้ง Sentry', async () => {
    prisma.creditApproval.findMany.mockRejectedValue(new Error('db down'));

    await expect(cron.tick()).resolves.toEqual({ enabled: true, approved: 0, todosCreated: 0 });
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('ไม่มีผู้สมัคร: ไม่หาผู้ใช้ SYSTEM และไม่สร้างงาน', async () => {
    prisma.creditApproval.findMany.mockResolvedValue([]);

    const result = await cron.tick();

    expect(result).toEqual({ enabled: true, approved: 0, todosCreated: 0 });
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: รันเทสให้เห็นว่าไม่ผ่าน**

Run: `cd apps/api && npx jest src/modules/customers/crm-followup/crm-followup.cron.spec.ts`
Expected: FAIL — `Cannot find module './crm-followup.cron'`

- [ ] **Step 3: เขียน cron**

สร้าง `apps/api/src/modules/customers/crm-followup/crm-followup.cron.ts`:

```ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../../prisma/prisma.service';
import { readBoolFlag, readIntFlag } from '../../../utils/config.util';
import { loadApprovedCreditFollowUps, loadRoomAssignees } from './crm-followup.loader';
import {
  buildFollowUpTodo,
  CRM_CREDIT_APPROVED_DAYS_DEFAULT,
  CRM_CREDIT_APPROVED_DAYS_KEY,
  CRM_FOLLOWUP_ENABLED_KEY,
  CRM_FOLLOWUP_MAX_AGE_DAYS_DEFAULT,
  CRM_FOLLOWUP_MAX_AGE_DAYS_KEY,
  CRM_FOLLOWUP_MAX_AGE_LIMIT,
  CRM_FOLLOWUP_MAX_DAYS,
  CRM_FOLLOWUP_MIN_DAYS,
  followUpWindow,
} from './crm-followup.rules';

export interface CrmFollowUpResult {
  enabled: boolean;
  approved: number;
  todosCreated: number;
}

const SENTRY_TAGS = { subsystem: 'crm-followup', cron: 'crm-followup' };

/** ชน unique ของ `Todo.requestKey` เท่านั้น — P2002 ของคอลัมน์อื่นเป็นความผิดปกติที่ต้องแจ้ง */
function isRequestKeyConflict(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') return false;
  const target = err.meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return fields.some((field) => field === 'requestKey' || field.includes('request_key'));
}

/**
 * งานติดตามลูกค้าที่เครดิตผ่านแล้วยังไม่ทำสัญญา
 * (สเปก 2026-11-28-customer-crm-design ก้อน 1 · คำตัดสินเจ้าของข้อ 8–9)
 *
 * - การอนุมัติยอดผ่อนที่ยังไม่ถูกใช้กับสัญญาเกินเกณฑ์ (ตั้งต้น 3 วัน) และไม่เก่าเกินเพดาน (ตั้งต้น 14 วัน)
 *   → งาน MEDIUM หนึ่งงานต่อการอนุมัติ กันซ้ำด้วย `Todo.requestKey`
 *   (งานที่ปิดหรือถูกลบแล้วไม่ถูกสร้างใหม่ เพราะคีย์ยังอยู่)
 * - ผู้รับ: ผู้ดูแลห้องแชทล่าสุด → ผู้ที่กดอนุมัติยอดผ่อน → ไม่ระบุ
 * - ไม่ส่งข้อความหาลูกค้า พนักงานติดต่อเอง
 * - กลุ่ม "รอผลเครดิต" ไม่อยู่ที่นี่ — เป็นงานของคิวหน้า /credit-checks
 *
 * doctrine R-1 (แบบ device-return-pending.cron.ts): PrismaService ตัวหลัก · ไม่อยู่บนเส้นทางเงิน ·
 * ห้าม throw ออกจาก tick · หลายเครื่องรันพร้อมกันได้ (ชนคีย์ซ้ำ = มีงานแล้ว)
 */
@Injectable()
export class CrmFollowUpCron {
  private readonly logger = new Logger(CrmFollowUpCron.name);

  constructor(private readonly prisma: PrismaService) {}

  /** ทุกวัน 09:25 เวลาไทย — ต่อจาก 09:20 (ใบรับเครื่องคืนค้างยืนยัน) */
  @Cron('25 9 * * *', { timeZone: 'Asia/Bangkok' })
  async tick(): Promise<CrmFollowUpResult> {
    const result: CrmFollowUpResult = { enabled: true, approved: 0, todosCreated: 0 };
    try {
      const now = new Date();
      if (!(await readBoolFlag(this.prisma, CRM_FOLLOWUP_ENABLED_KEY, true))) {
        return { ...result, enabled: false };
      }
      const [thresholdDays, maxAgeDays] = await Promise.all([
        readIntFlag(
          this.prisma,
          CRM_CREDIT_APPROVED_DAYS_KEY,
          CRM_CREDIT_APPROVED_DAYS_DEFAULT,
          CRM_FOLLOWUP_MIN_DAYS,
          CRM_FOLLOWUP_MAX_DAYS,
        ),
        readIntFlag(
          this.prisma,
          CRM_FOLLOWUP_MAX_AGE_DAYS_KEY,
          CRM_FOLLOWUP_MAX_AGE_DAYS_DEFAULT,
          CRM_FOLLOWUP_MIN_DAYS,
          CRM_FOLLOWUP_MAX_AGE_LIMIT,
        ),
      ]);

      const candidates = await loadApprovedCreditFollowUps(
        this.prisma,
        followUpWindow(now, thresholdDays, maxAgeDays),
      );
      result.approved = candidates.length;
      if (!candidates.length) return result;

      const systemUser = await this.prisma.user.findFirst({
        where: { isSystemUser: true, deletedAt: null },
        select: { id: true },
      });
      if (!systemUser) {
        Sentry.captureMessage('crm-followup cron: SYSTEM user missing — Todos skipped', {
          level: 'warning',
          tags: SENTRY_TAGS,
          extra: { approved: candidates.length },
        });
        this.logger.error(
          `[crm-followup] ไม่พบผู้ใช้ SYSTEM — ข้ามการสร้างงาน (ผ่านแล้วยังไม่ทำสัญญา ${candidates.length})`,
        );
        return result;
      }

      const roomAssignees = await loadRoomAssignees(this.prisma, [
        ...new Set(candidates.map((candidate) => candidate.customerId)),
      ]);

      for (const candidate of candidates) {
        try {
          const todo = buildFollowUpTodo(candidate, now);
          const existing = await this.prisma.todo.findUnique({
            where: { requestKey: todo.requestKey },
            select: { id: true },
          });
          if (existing) continue;
          await this.prisma.todo.create({
            data: {
              ...todo,
              assigneeId: roomAssignees.get(candidate.customerId) ?? candidate.approverId,
              createdById: systemUser.id,
            },
          });
          result.todosCreated++;
        } catch (err) {
          // อีกเครื่องสร้างงานเดียวกันไปก่อนในเสี้ยววินาทีเดียวกัน = มีงานแล้ว (เฉพาะชน requestKey)
          if (isRequestKeyConflict(err)) continue;
          Sentry.captureException(err, {
            tags: SENTRY_TAGS,
            extra: { approvalId: candidate.approvalId },
          });
          this.logger.error(
            `[crm-followup] สร้างงานของการอนุมัติ ${candidate.approvalId} ล้มเหลว: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      this.logger.log(
        `[crm-followup] approved=${result.approved} todosCreated=${result.todosCreated}`,
      );
      return result;
    } catch (outerErr) {
      Sentry.captureException(outerErr, { tags: { ...SENTRY_TAGS, scope: 'tick' } });
      this.logger.error(
        `[crm-followup] tick ล้มเหลว: ${outerErr instanceof Error ? outerErr.message : String(outerErr)}`,
      );
      return { enabled: true, approved: 0, todosCreated: 0 };
    }
  }
}
```

- [ ] **Step 4: รันเทสให้ผ่าน**

Run: `cd apps/api && npx jest src/modules/customers/crm-followup/crm-followup.cron.spec.ts`
Expected: PASS — 14 tests

- [ ] **Step 5: ลงทะเบียนในโมดูล**

แก้ `apps/api/src/modules/customers/customers.module.ts` สองจุด

เพิ่มบรรทัด import ต่อจากบรรทัด `import { SkipTracingService } from './skip-tracing.service';`:

```ts
import { CrmFollowUpCron } from './crm-followup/crm-followup.cron';
```

ในอาร์เรย์ `providers` เพิ่มหนึ่งรายการต่อจาก `SkipTracingService,`:

```ts
    SkipTracingService,
    CrmFollowUpCron,
```

ไม่เพิ่มใน `exports` (ไม่มีโมดูลอื่นเรียก)

- [ ] **Step 6: ตรวจว่าแอปประกอบโมดูลได้**

Run: `cd apps/api && npx tsc --noEmit -p tsconfig.json`
Expected: ไม่มี error

Run: `cd apps/api && npx jest src/modules/customers/crm-followup src/modules/customers/customers.controller.spec.ts`
Expected: PASS ทุกไฟล์ (ไฟล์ `.db.spec.ts` ต้องมี `DATABASE_URL` ของฐานทดสอบ ถ้าไม่มีให้รันด้วย `--testPathIgnorePatterns db.spec` แล้วรันไฟล์นั้นแยกใน Task 2)

- [ ] **Step 7: Checkpoint (ไม่ commit)**

Run: `git status --short apps/api/src/modules/customers`
Expected: `M customers.module.ts` และไฟล์ใหม่ 6 ไฟล์ใต้ `crm-followup/` — หยุดตรงนี้ ไม่ commit

---

### Task 4: ตรวจรวมและส่งมอบ

**Files:**
- Modify: `docs/superpowers/specs/2026-11-28-customer-crm-design.md` (บรรทัดสถานะบนสุดเท่านั้น)

**Interfaces:**
- Consumes: ผลของ Task 1–3
- Produces: รายงานผลการตรวจให้เจ้าของ

- [ ] **Step 1: ตรวจชนิดข้อมูลทั้ง API**

Run: `./tools/check-types.sh api`
Expected: 0 errors

- [ ] **Step 2: รันเทสทั้งโฟลเดอร์กับฐานทดสอบ**

Run: `cd apps/api && DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/crm-followup --runInBand`
Expected: PASS — 3 ไฟล์ 22 tests (5 + 3 + 14)

- [ ] **Step 3: ให้ `code-reviewer` ตรวจ**

เรียก subagent `code-reviewer` (ตาม Build Workflow ใน `.claude/CLAUDE.md`) ด้วยขอบเขต: ไฟล์ทั้งหมดใต้ `apps/api/src/modules/customers/crm-followup/` และ diff ของ `customers.module.ts` โดยให้ตรวจเฉพาะ 4 เรื่อง: (1) `tick()` ไม่มีทาง throw (2) ข้อความงานไม่มีข้อมูลส่วนตัวนอกจากชื่อ (3) คำสั่งอ่านฐานข้อมูลกรอง `deletedAt` ครบ (4) การกันซ้ำด้วย `requestKey` ถูกต้องเมื่อหลายเครื่องรันพร้อมกัน
Expected: ไม่มีข้อ Critical — ถ้ามี ให้แก้แล้วรัน Step 1–2 ใหม่

- [ ] **Step 4: อัปเดตบรรทัดสถานะของสเปก**

ใน `docs/superpowers/specs/2026-11-28-customer-crm-design.md` แก้บรรทัดที่ขึ้นต้นด้วย `> สถานะ:` ให้ส่วนของก้อน 1A เป็น

```markdown
ก้อน 1A งานติดตามเครดิตผ่านยังไม่ทำสัญญา: โค้ดเสร็จ รอเจ้าของสั่ง commit (แผน `docs/superpowers/plans/2026-11-28-crm-followup-todos.md`)
```

- [ ] **Step 5: รายงานเจ้าของและหยุดรอคำสั่ง**

รายงานสั้น ๆ: ไฟล์ที่เพิ่ม · ผลเทส · สิ่งที่จะเกิดบน prod หลัง deploy (งานชุดแรกจะถูกสร้างเช้าวันถัดไป 09:25 ให้การอนุมัติที่ค้าง 3–14 วัน ณ วันนั้น — จำนวนดูจากคำสั่งนับในหัวแผน) · วิธีปิดชั่วคราว (ตั้ง SystemConfig `crm_followup_enabled` = `false`)
**ไม่ commit ไม่ push ไม่เปิด PR** จนกว่าเจ้าของสั่ง

---

## ทำแล้ว (28 พ.ย. 2026 — ยังไม่ commit)

Task 1–3 เขียนครบ · เทส 22 ผ่าน (`DATABASE_URL` = ฐานทดสอบ `crm_followup_test` บน Docker ในเครื่อง — สร้างใหม่ + `prisma migrate deploy`) ·
`./tools/check-types.sh api` ผ่าน · eslint ผ่าน · `code-reviewer` ตรวจแล้ว ไม่มีข้อ Critical
- ข้อที่แก้ตามผลตรวจ: P2002 ที่ข้ามได้เฉพาะชน `requestKey` (ตรวจกับฐานจริงแล้ว Prisma รายงาน `meta.target = ["request_key"]`) · คอมเมนต์ `dueDate`
- ตอนรัน jest ต้องตั้ง `NODE_OPTIONS=--max-old-space-size=8192` (ค่าเดียวกับ CI) ไม่งั้นหน่วยความจำหมดก่อนถึงเทส
- Task 2 เขียนตัวอ่านก่อนเห็นเทสแดง (ฐานทดสอบยังไม่ขึ้น) — แทนด้วยการลองถอดเพดาน 14 วันชั่วคราวแล้วเทสแดงจริง จึงคืนโค้ด
- **แก้เพิ่มระหว่างทำแผน 1C (เจ้าของตกลง 28 พ.ย. 2026):** นับเฉพาะผลอนุมัติบนใบ FULL ใบล่าสุดของลูกค้า — สร้างสัญญารับเฉพาะใบล่าสุด
  (`credit-approval.ts` `validateCurrentApproval` ⇒ 409 "ประเมินยอดอนุมัติใหม่") ลูกค้าที่มีใบใหม่กว่าหลังอนุมัติ (เช่น AI ให้ผ่านใบใหม่) ไม่ได้งานนัดทำสัญญา
  ใบใหม่ขึ้นคิวหน้า "ตรวจเครดิต" แทน · ตัวหาใบล่าสุดตัวเดียวกับแผน 1C `credit-check/services/latest-full-check.ts` (แยกไฟล์ กัน import วนกับ
  `credit-queue.ts` ที่ใช้ `FOLLOWABLE_CUSTOMER` ของไฟล์นี้) · เทสระดับฐานเพิ่มสองกรณี (ใบ FULL ใหม่กว่า = ตัดออก · ใบเบื้องต้นที่มาทีหลัง = ไม่ตัด)
  แดงก่อนแก้ · เทสยังเป็น 22 ตัว ผ่านทั้งหมด

## สิ่งที่แผนนี้ไม่ทำ

- **ลูกค้าที่ร่างสัญญาถูกลบหลังได้ผลอนุมัติ** — การลบร่างไม่คืนผลอนุมัติ (`contract-lifecycle.service.ts` softDelete: "The old approval remains consumed … can never be claimed a second time") ผลอนุมัติจึงยังนับว่าใช้แล้ว ลูกค้ากลุ่มนี้ไม่ได้งานจากแผนนี้ และกด "สร้างสัญญา" ก็ไม่ผ่าน ขั้นถัดไปจริงคือผู้จัดการอนุมัติยอดผ่อนใหม่ ⇒ ให้อยู่ในคิวหน้า `/credit-checks` ของแผน 1C โดยนิยามกลุ่ม "รอยืนยันยอดผ่อน" ว่า **ไม่มีผลอนุมัติที่ใช้ได้** (`usedByContractId` ว่าง · `supersededAt` ว่าง · `deletedAt` ว่าง) ไม่ใช่ "ไม่มีผลอนุมัติเลย"
- สัญญาที่เปิดใช้แล้วถูกยกเลิก: ใบเช็คยังผูกสัญญาเดิมไว้ ไม่เข้ากลุ่มใดทั้งแผนนี้และ 1C (ไม่บ่อย — รอเคสจริง)

- ไม่สร้างงานให้กลุ่ม "รอผลเครดิต" และกลุ่ม "AI ให้ผ่านแต่ยังไม่ยืนยันยอดผ่อน" — ไปอยู่คิวหน้า `/credit-checks` (แผน 1C)
- ไม่ปิดงานให้อัตโนมัติเมื่อลูกค้าทำสัญญาแล้ว พนักงานปิดงานเอง (งานเดิมไม่ถูกสร้างซ้ำ)
- ไม่ผูกงานกับห้องแชท (`roomId` ว่าง) เพื่อให้ทุกคนที่เข้าเมนูงานได้เห็น ไม่ขึ้นกับสิทธิ์ห้อง
- ไม่มีหน้าตั้งค่า ตั้งที่ SystemConfig โดยตรง: `crm_credit_approved_followup_days` (1–60) · `crm_followup_max_age_days` (1–365) · `crm_followup_enabled`
- ไม่แตะหน้า "ลูกค้า" (แผน 1B)

## Self-Review

- **ครอบสเปก:** แถว "งานติดตาม" ของก้อน 1 ครึ่งหลัง (ผ่านแล้วยังไม่ทำสัญญา) → Task 1–3 · ครึ่งแรก (รอผลเครดิต) ย้ายไปแผน 1C ตามผลตรวจทาน · คำตัดสินข้อ 8 (3 วัน ตั้งใหม่ได้) → ค่าคงที่ใน Task 1 และ `readIntFlag` ใน Task 3 · คำตัดสินข้อ 9 (ไม่ส่งข้อความอัตโนมัติ) → Global Constraints
- **ชื่อและชนิดตรงกัน:** `ApprovedFollowUp` และ `FollowUpWindow` (Task 1) ใช้ใน Task 2 และ 3 · `followUpWindow` / `buildFollowUpTodo` (Task 1) เรียกใน Task 3 · `loadApprovedCreditFollowUps(db, window)` / `loadRoomAssignees(db, customerIds)` (Task 2) เรียกใน Task 3 ด้วยอาร์กิวเมนต์ชุดเดียวกัน · แถวจำลองใน cron spec มีช่องครบตาม `select` ของตัวอ่าน (`id` `customerId` `createdAt` `customer.name` `approvedBy.{id,isActive,deletedAt}`)
- **ไม่มีช่องว่าง:** ทุกขั้นที่แก้โค้ดมีโค้ดเต็ม · ช่องบังคับของแถวที่เทสฐานจริงสร้าง (`ChatRoom` · `CreditApproval` · `CustomerJourneyState` · `User`) ตรวจกับ `schema.prisma` แล้ว
- **ยังไม่ได้รัน:** โค้ดและเทสในแผนนี้เขียนจากการอ่านโค้ด ยังไม่เคยถูกคอมไพล์หรือรัน ผู้ลงมือต้องเห็นเทสแดงก่อนเขียวตามขั้นของแต่ละ task
- **ยังไม่ได้ตรวจ:** จำนวนการอนุมัติที่ค้างบน prod · สัดส่วนห้องแชทที่มีผู้ดูแล (กำหนดว่างานส่วนใหญ่จะไปที่ผู้อนุมัติหรือผู้ดูแลห้อง)
