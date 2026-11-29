# หน้า "ลูกค้า" — ขั้นเครดิตสด · ผ่อนหมด · ประกันร้านใกล้หมด (CRM ก้อน 1B-1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทำหน้า `/customers` ตามแบบที่เจ้าของอนุมัติ (artifact `4z19khVVWrQ6j1DLHWpheR` กระดาน `CustomersProspects` จุด 1, 2, 4 และ `CustomersBuyers` จุด 5, 6, 7) — การ์ด "กำลังเช็คเครดิต" กับ "เครดิตผ่าน รอทำสัญญา" นับจากใบตรวจเครดิตจริง · ช่อง "ค้างมากี่วัน" · การ์ด "ผ่อนหมด" · ตัวกรองประกันร้านเหลือไม่เกิน 14 วันพร้อมป้ายวันที่เหลือ

**Architecture:** ฝั่ง API คำนวณ "ขั้นเครดิต" ของลูกค้าแต่ละคนสดจากใบตรวจเครดิต FULL ใบล่าสุด (ตัวหาใบล่าสุดตัวเดียวกับ 1A/1C) เป็นชุดเลขลูกค้า แล้วใช้ชุดเดียวกันทั้งตัวนับบนการ์ด ตัวกรอง ช่องในแถว และการเรียง · ประกันร้านใกล้หมดเป็นเงื่อนไขของ Prisma ตรง ๆ (ช่วงวันที่ของ `shopWarrantyEndDate`) ส่วนวันที่ใกล้สุดต่อคนหาแยกด้วยคำค้นเดียวต่อหน้า · ระบบสิทธิ์รายคน (employee-access) เห็นขั้นเครดิตเฉพาะลูกค้าที่อ่านใบตรวจเครดิตได้ครบ — เกณฑ์เดียวกับ `creditCheckStatus` เดิม · ฝั่งเว็บแก้การ์ด ตัวกรอง และคอลัมน์ของหน้าเดิม ไม่สร้างหน้าใหม่

**Tech Stack:** NestJS + Prisma (`apps/api`) · React 18 + React Query + Vitest (`apps/web`) · `packages/shared` · Jest (API)

**สเปก:** `docs/superpowers/specs/2026-11-28-customer-crm-design.md` ก้อน 1 · แผนข้างเคียง: 1A `2026-11-28-crm-followup-todos.md` · 1C `2026-11-28-crm-credit-queue.md` · แผน 1B-2 (ช่องอัตราผ่านแต่ละช่วง) ยังไม่เขียน

## Global Constraints

- **ห้าม commit / push / deploy / PR** จนกว่าเจ้าของสั่งตรง ๆ (คำสั่งเจ้าของ 2026-09-05) — ขั้น "Commit" ของ writing-plans ถูกตัดออกจากทุกงานในแผนนี้
- ทำงานบน working tree ร่วม (branch `main`) — **ห้ามแตะไฟล์ที่ session อื่นแก้ค้าง**: `apps/web/src/pages/ProductCreatePage/**`, `docs/reports/2026-11-27-web-shop-seo-audit-handoff.md`, แผน/สเปก price-master และ gfin
- ห้ามแตะการเชื่อม/ล็อคเครื่อง MDM
- "เครดิตผ่าน" ในแผนนี้ = มี `CreditApproval` ที่ยังใช้ได้บนใบ FULL ใบล่าสุดของลูกค้า (ผู้จัดการยืนยันยอดผ่อนแล้ว) — **ไม่ใช่** `CreditCheck.status = APPROVED` ซึ่ง AI ตั้งเองได้ (คำตัดสินเจ้าของ 2026-11-28 · กติกาเดียวกับ 1A)
- เกณฑ์ (คำตัดสินเจ้าของ 2026-11-28 ข้อ 8): ผ่านแล้วไม่ทำสัญญา > 3 วัน (SystemConfig `crm_credit_approved_followup_days` ตัวเดียวกับ 1A) · ประกันเหลือ ≤ 14 วัน
- ป้ายวันที่เหลือของประกัน: แดงเมื่อเหลือไม่เกิน 7 วัน · เหลือง 8–14 วัน (เจ้าของรับแบบ 2026-11-28)
- เงิน = `Decimal` · UI ภาษาไทย · ใช้ token สี (`text-warning-strong` สำหรับตัวอักษรเหลือง ห้าม `text-warning`) · สถานะห้ามบอกด้วยสีอย่างเดียว · `leading-snug` กับข้อความไทย
- ข้อความ error ภาษาไทย ชี้เฉพาะหน้าจอที่มีจริง
- API ต้อง deploy ก่อนหรือพร้อมเว็บ (เว็บใหม่อ่านคีย์ `creditApproved` / `closed` / `credit` ที่ API เก่าไม่มี)
- รัน jest ของ API บนเครื่องนี้: `NODE_OPTIONS=--max-old-space-size=8192` · API อ่าน `@installment/shared` จาก `dist` ⇒ ต้อง `npm run build --workspace=@installment/shared` ทุกครั้งที่แก้ shared ก่อนรัน jest ตรง (`npx jest` ข้าม `pretest`)
- ฐานทดสอบ DB spec: `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public"` (Docker `installment-postgres`)

## นิยามที่ใช้ทั้งแผน

**ขั้นเครดิต (`CustomerCreditStage`)** — ต่อลูกค้าหนึ่งคน คำนวณจากใบตรวจเครดิต FULL **ใบล่าสุด**ของลูกค้า (ทุกสถานะ ไม่ถูกลบ เรียง `createdAt desc, id desc` — `loadLatestFullCheckIds`) เฉพาะลูกค้าที่ติดตามได้ (`FOLLOWABLE_CUSTOMER` = ไม่ถูกลบ ไม่ติดป้ายหลุด):

| ใบล่าสุด | ขั้น | `since` |
|---|---|---|
| `PENDING` (รอผลวิเคราะห์) หรือ `MANUAL_REVIEW` (รอผู้จัดการตรวจ) | `CHECKING` | วันที่สร้างใบ |
| `APPROVED` ไม่ผูกสัญญา ไม่มีผลอนุมัติที่ใช้ได้ (รอยืนยันยอดผ่อน — กลุ่มเดียวกับ 1C) | `CHECKING` | วันที่สร้างใบ |
| `APPROVED` ไม่ผูกสัญญา มีผลอนุมัติที่ใช้ได้ (`usedByContractId` / `supersededAt` / `deletedAt` ว่าง) | `APPROVED_WAITING` | วันที่สร้างผลอนุมัติ |
| `REJECTED` · `APPROVED` ที่ผูกสัญญาแล้ว | ไม่มีขั้น | — |

ลูกค้าที่ไม่มีขั้น = ไม่อยู่ในการ์ดทั้งสองใบ · ขั้นไม่เขียนลงตารางใด — คำนวณใหม่ทุกคำขอ

**ประกันร้านใกล้หมด** — ลูกค้าที่มีสัญญา (สถานะที่ลูกค้ายังถือเครื่อง: `ACTIVE` `OVERDUE` `DEFAULT` `COMPLETED` `EARLY_PAYOFF`) หรือใบขาย (`CASH` / `EXTERNAL_FINANCE`) ไม่ถูกลบ ที่ `shopWarrantyEndDate` อยู่ใน [00:00 น. วันนี้ (เวลาไทย), 00:00 น. ของอีก 15 วัน) ⇒ เหลือ 0–14 วันตามปฏิทินไทย · วันที่ที่แสดง = วันหมดที่ใกล้ที่สุดของคนนั้น (ไม่ใช่ประกันของเครื่องล่าสุด — ลูกค้าหลายเครื่องอาจต่างกัน)

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `packages/shared/src/customer-sort.ts` | ค่าคงที่ใหม่: `CUSTOMER_CREDIT_STAGES` · `CUSTOMER_WARRANTY_FILTERS` · `SHOP_WARRANTY_ENDING_DAYS` |
| `packages/shared/src/party-query.ts` | `ManagedCustomerQueryKpis` — คีย์ใหม่ของ summary |
| `apps/api/src/modules/credit-check/services/credit-queue.ts` | export `USABLE_APPROVAL` (ใช้ร่วม) |
| `apps/api/src/modules/customers/services/customer-credit-stage.ts` (ใหม่) | หาขั้นเครดิตทั้งระบบ · คัดตามสิทธิ์รายคน · ดึงชุดเลขลูกค้าต่อขั้น |
| `apps/api/src/modules/customers/services/customer-warranty-ending.ts` (ใหม่) | ช่วงวันที่ · เงื่อนไข Prisma · วันหมดที่ใกล้สุดต่อคน |
| `apps/api/src/modules/customers/services/customer-query.service.ts` | `findAll`: การ์ด ตัวกรอง ช่องในแถว การเรียง |
| `apps/api/src/modules/customers/dto/customers-list-query.dto.ts` | พารามิเตอร์ `credit` · `warranty` |
| `apps/api/src/modules/employee-access/access-party-query-plan.ts` | อนุญาตช่องใหม่ในคำตอบ + ช่อง `shopWarrantyEndDate` ในตัวกรอง |
| `apps/web/src/pages/CustomersPage/**` | การ์ด ตัวกรอง คอลัมน์ ป้าย ป้ายสรุปการเรียง |

---

### Task 1: ตัวหาขั้นเครดิต (API)

**Files:**
- Modify: `packages/shared/src/customer-sort.ts` (ต่อท้ายไฟล์)
- Modify: `apps/api/src/modules/credit-check/services/credit-queue.ts` (บรรทัด `const USABLE_APPROVAL`)
- Create: `apps/api/src/modules/customers/services/customer-credit-stage.ts`
- Test: `apps/api/src/modules/customers/services/customer-credit-stage.spec.ts`
- Test: `apps/api/src/modules/customers/services/customer-credit-stage.db.spec.ts`

**Interfaces:**
- Consumes: `loadLatestFullCheckIds(db, customerIds)` (`credit-check/services/latest-full-check.ts`) · `FOLLOWABLE_CUSTOMER` (`customers/crm-followup/crm-followup.loader.ts`) · `PartyQueryPlan` มีเมธอดสาธารณะ `creditAuthorityComplete()`, `prepareCredit(where)`, `creditInfo(id)` และฟิลด์ `db`, `customer`
- Produces:
  - shared: `CUSTOMER_CREDIT_STAGES = ['CHECKING','APPROVED_WAITING'] as const` · `type CustomerCreditStage` · `CUSTOMER_WARRANTY_FILTERS = ['SHOP_ENDING'] as const` · `type CustomerWarrantyFilter` · `SHOP_WARRANTY_ENDING_DAYS = 14`
  - `credit-queue.ts`: `export const USABLE_APPROVAL: Prisma.CreditApprovalWhereInput`
  - `customer-credit-stage.ts`: `interface CreditStageEntry { stage: CustomerCreditStage; since: Date }` · `classifyCreditStage(check: { status: CreditCheckStatus; createdAt: Date }, approvedAt: Date | null): CreditStageEntry` · `loadCreditStages(db: CreditStageDb): Promise<Map<string, CreditStageEntry>>` (key = customerId) · `visibleCreditStages(plan: PartyQueryPlan, stages: Map<string, CreditStageEntry>): Promise<Map<string, CreditStageEntry>>` · `customerIdsInStage(stages: ReadonlyMap<string, CreditStageEntry>, stage: CustomerCreditStage, sinceAtOrBefore?: Date): string[]`

- [ ] **Step 1: เพิ่มค่าคงที่ใน shared**

ต่อท้าย `packages/shared/src/customer-sort.ts`:

```ts
/**
 * ขั้นเครดิตบนหน้า "ลูกค้า" แท็บผู้สนใจ (สเปก 2026-11-28-customer-crm-design ก้อน 1B)
 * คำนวณสดจากใบตรวจเครดิต FULL ใบล่าสุดของลูกค้า ไม่ใช่ `Customer.creditCheckStatus`
 * (คอลัมน์นั้นไม่ถูกเขียนจากผลวิเคราะห์ของ AI จึงนับขาด)
 * - CHECKING = รอผลวิเคราะห์ · รอผู้จัดการตรวจ · ผ่านแล้วรอยืนยันยอดผ่อน
 * - APPROVED_WAITING = ผู้จัดการยืนยันยอดผ่อนแล้ว ยังไม่ทำสัญญา
 */
export const CUSTOMER_CREDIT_STAGES = ['CHECKING', 'APPROVED_WAITING'] as const;
export type CustomerCreditStage = (typeof CUSTOMER_CREDIT_STAGES)[number];

/** ตัวกรอง "ประกัน" แท็บลูกค้า */
export const CUSTOMER_WARRANTY_FILTERS = ['SHOP_ENDING'] as const;
export type CustomerWarrantyFilter = (typeof CUSTOMER_WARRANTY_FILTERS)[number];

/** "ประกันร้านเหลือไม่เกิน 14 วัน" — คำตัดสินเจ้าของ 2026-11-28 ข้อ 8 */
export const SHOP_WARRANTY_ENDING_DAYS = 14;
```

Run: `npm run build --workspace=@installment/shared`
Expected: ไม่มี error

- [ ] **Step 2: export `USABLE_APPROVAL`**

ใน `apps/api/src/modules/credit-check/services/credit-queue.ts` เปลี่ยน

```ts
/** ผลอนุมัติที่ใช้กับสัญญาใหม่ได้ — ตรงกับเงื่อนไขของ `claimCreditApproval` */
const USABLE_APPROVAL: Prisma.CreditApprovalWhereInput = {
```

เป็น

```ts
/** ผลอนุมัติที่ใช้กับสัญญาใหม่ได้ — ตรงกับเงื่อนไขของ `claimCreditApproval` · ใช้ร่วมกับขั้นเครดิตของหน้า "ลูกค้า" */
export const USABLE_APPROVAL: Prisma.CreditApprovalWhereInput = {
```

- [ ] **Step 3: เขียนเทสหน่วยที่ล้ม**

สร้าง `apps/api/src/modules/customers/services/customer-credit-stage.spec.ts`:

```ts
import { CreditCheckStatus } from '@prisma/client';
import {
  classifyCreditStage,
  customerIdsInStage,
  loadCreditStages,
  visibleCreditStages,
  type CreditStageEntry,
} from './customer-credit-stage';

const DAY = 86_400_000;
const NOW = new Date('2026-11-28T03:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

describe('classifyCreditStage', () => {
  it('ใบผ่าน + ผลอนุมัติที่ใช้ได้ = เครดิตผ่าน รอทำสัญญา นับจากวันอนุมัติ', () => {
    expect(
      classifyCreditStage({ status: CreditCheckStatus.APPROVED, createdAt: daysAgo(9) }, daysAgo(4)),
    ).toEqual({ stage: 'APPROVED_WAITING', since: daysAgo(4) });
  });

  it('ใบผ่านแต่ยังไม่มีผลอนุมัติ = กำลังเช็คเครดิต (รอยืนยันยอดผ่อน) นับจากวันส่งใบ', () => {
    expect(
      classifyCreditStage({ status: CreditCheckStatus.APPROVED, createdAt: daysAgo(2) }, null),
    ).toEqual({ stage: 'CHECKING', since: daysAgo(2) });
  });

  it.each([CreditCheckStatus.PENDING, CreditCheckStatus.MANUAL_REVIEW])(
    '%s = กำลังเช็คเครดิต แม้มีผลอนุมัติค้าง (ยืนยันยอดผ่อนได้เฉพาะใบที่ผ่าน)',
    (status) => {
      expect(classifyCreditStage({ status, createdAt: daysAgo(1) }, daysAgo(1))).toEqual({
        stage: 'CHECKING',
        since: daysAgo(1),
      });
    },
  );
});

describe('customerIdsInStage', () => {
  const stages = new Map<string, CreditStageEntry>([
    ['a', { stage: 'APPROVED_WAITING', since: daysAgo(5) }],
    ['b', { stage: 'APPROVED_WAITING', since: daysAgo(1) }],
    ['c', { stage: 'CHECKING', since: daysAgo(9) }],
  ]);

  it('แยกตามขั้น', () => {
    expect(customerIdsInStage(stages, 'APPROVED_WAITING')).toEqual(['a', 'b']);
    expect(customerIdsInStage(stages, 'CHECKING')).toEqual(['c']);
  });

  it('กรองวันเริ่มขั้นไม่เกินเวลาที่กำหนด (รวมขอบ)', () => {
    expect(customerIdsInStage(stages, 'APPROVED_WAITING', daysAgo(5))).toEqual(['a']);
  });
});

describe('loadCreditStages', () => {
  function db(candidates: unknown[], latestIds: string[]) {
    const findMany = jest.fn(async (args: { distinct?: string[] }) =>
      args.distinct ? latestIds.map((id) => ({ id })) : candidates,
    );
    return { db: { creditCheck: { findMany } }, findMany };
  }

  it('ไม่มีผู้สมัคร = ไม่ยิงคำค้นใบล่าสุด', async () => {
    const { db: client, findMany } = db([], []);
    expect(await loadCreditStages(client as never)).toEqual(new Map());
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('เก็บเฉพาะใบที่เป็นใบล่าสุดของลูกค้า แล้วจัดขั้น', async () => {
    const { db: client, findMany } = db(
      [
        { id: 'chk-a', customerId: 'a', status: 'APPROVED', createdAt: daysAgo(9), approvals: [{ createdAt: daysAgo(4) }] },
        { id: 'chk-b', customerId: 'b', status: 'MANUAL_REVIEW', createdAt: daysAgo(3), approvals: [] },
        { id: 'chk-old', customerId: 'c', status: 'APPROVED', createdAt: daysAgo(20), approvals: [] },
      ],
      ['chk-a', 'chk-b'],
    );
    const stages = await loadCreditStages(client as never);
    expect(stages).toEqual(
      new Map([
        ['a', { stage: 'APPROVED_WAITING', since: daysAgo(4) }],
        ['b', { stage: 'CHECKING', since: daysAgo(3) }],
      ]),
    );
    // ผู้สมัคร = ใบ FULL ที่ยังไม่จบของลูกค้าที่ติดตามได้
    const where = findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ deletedAt: null, checkType: 'FULL' });
    expect(where.customer).toBeDefined();
  });
});

describe('visibleCreditStages (ระบบสิทธิ์รายคน)', () => {
  const stages = new Map<string, CreditStageEntry>([
    ['a', { stage: 'APPROVED_WAITING', since: daysAgo(4) }],
    ['b', { stage: 'CHECKING', since: daysAgo(3) }],
    ['hidden', { stage: 'CHECKING', since: daysAgo(3) }],
  ]);

  function plan(authority: boolean, availability: Record<string, string>) {
    return {
      creditAuthorityComplete: () => authority,
      prepareCredit: jest.fn().mockResolvedValue(undefined),
      creditInfo: jest.fn(async (id: string) => ({ availability: availability[id] })),
      customer: { branchScope: true },
      db: {
        customer: {
          findMany: jest.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }]),
        },
      },
    };
  }

  it('ไม่มีสิทธิ์อ่านสถานะเครดิตครบ = ไม่เห็นขั้นใดเลย', async () => {
    const p = plan(false, {});
    expect(await visibleCreditStages(p as never, stages)).toEqual(new Map());
    expect(p.prepareCredit).not.toHaveBeenCalled();
  });

  it('เห็นเฉพาะลูกค้าในขอบเขตที่อ่านใบตรวจเครดิตได้ครบทุกใบ', async () => {
    const p = plan(true, { a: 'complete', b: 'partial' });
    const visible = await visibleCreditStages(p as never, stages);
    expect([...visible.keys()]).toEqual(['a']);
    // คนนอกขอบเขตไม่ถูกถามทีละคน (creditInfo ของคนที่ไม่เคยเตรียมยิงคำค้นต่อคน)
    expect(p.creditInfo).not.toHaveBeenCalledWith('hidden');
    expect(p.db.customer.findMany).toHaveBeenCalledWith({
      where: { AND: [p.customer, { id: { in: ['a', 'b', 'hidden'] } }] },
      select: { id: true },
    });
  });
});
```

- [ ] **Step 4: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-credit-stage.spec.ts`
Expected: FAIL — `Cannot find module './customer-credit-stage'`

- [ ] **Step 5: เขียนตัวหาขั้นเครดิต**

สร้าง `apps/api/src/modules/customers/services/customer-credit-stage.ts`:

```ts
import { CreditCheckStatus, CreditCheckType, Prisma, PrismaClient } from '@prisma/client';
import type { CustomerCreditStage } from '@installment/shared';
import type { PartyQueryPlan } from '../../employee-access/access-party-query-plan';
import { USABLE_APPROVAL } from '../../credit-check/services/credit-queue';
import { loadLatestFullCheckIds } from '../../credit-check/services/latest-full-check';
import { FOLLOWABLE_CUSTOMER } from '../crm-followup/crm-followup.loader';

/**
 * ขั้นเครดิตของหน้า "ลูกค้า" แท็บผู้สนใจ (สเปก 2026-11-28-customer-crm-design ก้อน 1B) — นิยามที่เดียว
 * ใช้ทั้งการ์ด ตัวกรอง `?credit=` ช่องในแถว และการเรียง (สี่ที่จึงนับตรงกันเสมอ)
 *
 * คำนวณจากใบ FULL **ใบล่าสุด**ของลูกค้า (ตัวหาเดียวกับยืนยันยอดผ่อน/สร้างสัญญา — ใบเก่ากว่ากดได้แค่ 409)
 * เฉพาะลูกค้าที่ติดตามได้ (ไม่ถูกลบ ไม่ติดป้ายหลุด) — ชุดเดียวกับงานติดตาม 1A และคิว 1C
 *
 * ไม่ใช้ `Customer.creditCheckStatus`: คอลัมน์นั้นถูกเขียนเฉพาะตอนผู้จัดการแก้ผลด้วยมือ
 * (`credit-check-override.service.ts`) ผลวิเคราะห์ของ AI ไม่เขียน ⇒ การ์ดเดิมนับขาด
 */
export type CreditStageDb = Pick<PrismaClient, 'creditCheck'>;

export interface CreditStageEntry {
  stage: CustomerCreditStage;
  /** CHECKING = วันที่ส่งใบตรวจ · APPROVED_WAITING = วันที่ผู้จัดการยืนยันยอดผ่อน */
  since: Date;
}

/** ใบ FULL ที่ยังไม่จบ — ผู้สมัครก่อนตัดใบที่ไม่ใช่ใบล่าสุดของลูกค้า */
const OPEN_FULL_CHECK: Prisma.CreditCheckWhereInput = {
  deletedAt: null,
  checkType: CreditCheckType.FULL,
  customer: FOLLOWABLE_CUSTOMER,
  OR: [
    { status: { in: [CreditCheckStatus.PENDING, CreditCheckStatus.MANUAL_REVIEW] } },
    { status: CreditCheckStatus.APPROVED, contractId: null },
  ],
};

/** ผู้เรียกส่งเฉพาะใบที่ยังไม่จบ (`OPEN_FULL_CHECK`) ⇒ ทุกใบมีขั้นเสมอ */
export function classifyCreditStage(
  check: { status: CreditCheckStatus; createdAt: Date },
  approvedAt: Date | null,
): CreditStageEntry {
  if (check.status === CreditCheckStatus.APPROVED && approvedAt) {
    return { stage: 'APPROVED_WAITING', since: approvedAt };
  }
  return { stage: 'CHECKING', since: check.createdAt };
}

/** ขั้นเครดิตทั้งระบบ (ยังไม่กรองสิทธิ์) — key = customerId · ลูกค้าที่ไม่อยู่ในแผนที่ = ไม่มีขั้น */
export async function loadCreditStages(db: CreditStageDb): Promise<Map<string, CreditStageEntry>> {
  const candidates = await db.creditCheck.findMany({
    where: OPEN_FULL_CHECK,
    select: {
      id: true,
      customerId: true,
      status: true,
      createdAt: true,
      approvals: {
        where: USABLE_APPROVAL,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { createdAt: true },
      },
    },
  });
  const stages = new Map<string, CreditStageEntry>();
  if (!candidates.length) return stages;
  const latestIds = await loadLatestFullCheckIds(
    db,
    candidates.map((row) => row.customerId),
  );
  for (const row of candidates) {
    if (!latestIds.has(row.id)) continue;
    stages.set(row.customerId, classifyCreditStage(row, row.approvals[0]?.createdAt ?? null));
  }
  return stages;
}

/**
 * ระบบสิทธิ์รายคน: ขั้นเครดิตเป็นข้อมูลเครดิต — เห็นเฉพาะลูกค้าในขอบเขตที่อ่านใบตรวจเครดิตได้ครบทุกใบ
 * (เกณฑ์เดียวกับ `creditCheckStatus` ใน `PartyQueryPlan.identity`) ไม่ครบ = ไม่มีขั้น ไม่ใช่ขั้นที่เดาจากใบบางส่วน
 */
export async function visibleCreditStages(
  plan: PartyQueryPlan,
  stages: Map<string, CreditStageEntry>,
): Promise<Map<string, CreditStageEntry>> {
  const visible = new Map<string, CreditStageEntry>();
  if (!stages.size || !plan.creditAuthorityComplete()) return visible;
  const ids = [...stages.keys()];
  // คนนอกขอบเขตต้องไม่ถูกถาม creditInfo — คนที่ไม่เคยเตรียมไว้ยิงคำค้นต่อคน
  const inScope = await plan.db.customer.findMany({
    where: { AND: [plan.customer, { id: { in: ids } }] },
    select: { id: true },
  });
  if (!inScope.length) return visible;
  const scopedIds = inScope.map((row) => row.id);
  await plan.prepareCredit({ id: { in: scopedIds } });
  for (const id of scopedIds) {
    if ((await plan.creditInfo(id)).availability === 'complete') visible.set(id, stages.get(id)!);
  }
  return visible;
}

export function customerIdsInStage(
  stages: ReadonlyMap<string, CreditStageEntry>,
  stage: CustomerCreditStage,
  sinceAtOrBefore?: Date,
): string[] {
  const ids: string[] = [];
  for (const [customerId, entry] of stages) {
    if (entry.stage === stage && (!sinceAtOrBefore || entry.since <= sinceAtOrBefore)) {
      ids.push(customerId);
    }
  }
  return ids;
}
```

หมายเหตุ import: ไฟล์นี้ → `credit-queue.ts` → `crm-followup.loader.ts` → `latest-full-check.ts` เป็นทางเดียว ไม่มีไฟล์ไหนในสายนั้น import กลับมาที่ `customers/services/*` ⇒ ไม่วน · ถ้าวันหน้าเห็น `FOLLOWABLE_CUSTOMER` หรือ `USABLE_APPROVAL` เป็น `undefined` ตอนรัน = มีคน import วนเข้ามา

- [ ] **Step 6: รันเทสหน่วยให้ผ่าน**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-credit-stage.spec.ts`
Expected: PASS ทุกเคส

- [ ] **Step 7: เขียนเทสกับฐานข้อมูลจริง**

เทสด้วย mock ไม่ได้: ตัวกรอง relation `approvals` + ตัวเลือก `take` ใน select + `distinct` ใบล่าสุด · สร้าง `apps/api/src/modules/customers/services/customer-credit-stage.db.spec.ts`:

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/services/customer-credit-stage.db.spec.ts --runInBand
 *
 * เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 */
import { CreditCheckStatus, CreditCheckType, PrismaClient } from '@prisma/client';
import { loadCreditStages } from './customer-credit-stage';

const prisma = new PrismaClient();
const tag = `cs-${Date.now()}`;
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

const customerIds: string[] = [];
const checkIds: string[] = [];
const approvalIds: string[] = [];
let approverId = '';

async function customer(name: string, extra: { deletedAt?: Date } = {}) {
  const row = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}`, ...extra } });
  customerIds.push(row.id);
  return row;
}

async function check(
  customerId: string,
  status: CreditCheckStatus,
  checkType: CreditCheckType = CreditCheckType.FULL,
  createdAt: Date = daysAgo(3),
) {
  const row = await prisma.creditCheck.create({ data: { customerId, status, checkType, createdAt } });
  checkIds.push(row.id);
  return row;
}

async function approval(
  customerId: string,
  creditCheckId: string,
  extra: { supersededAt?: Date; createdAt?: Date } = {},
) {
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
  await prisma.customerJourneyState.deleteMany({ where: { customerId: { in: customerIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.user.deleteMany({ where: { id: approverId } });
  await prisma.$disconnect();
});

it('ขั้นเครดิตมาจากใบ FULL ใบล่าสุดของลูกค้าที่ติดตามได้', async () => {
  const reviewing = await customer('รอผู้จัดการตรวจ');
  const reviewCheck = await check(reviewing.id, CreditCheckStatus.MANUAL_REVIEW, CreditCheckType.FULL, daysAgo(4));

  const pending = await customer('รอผลวิเคราะห์');
  const pendingCheck = await check(pending.id, CreditCheckStatus.PENDING);

  const aiPassed = await customer('AI ผ่าน รอยืนยัน');
  const aiPassedCheck = await check(aiPassed.id, CreditCheckStatus.APPROVED);

  const approved = await customer('ยืนยันยอดผ่อนแล้ว');
  const approvedCheck = await check(approved.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(9));
  const approvedRow = await approval(approved.id, approvedCheck.id, { createdAt: daysAgo(5) });

  const superseded = await customer('ผลอนุมัติถูกแทน');
  const supersededCheck = await check(superseded.id, CreditCheckStatus.APPROVED);
  await approval(superseded.id, supersededCheck.id, { supersededAt: new Date() });

  // ใบเก่าผ่าน + อนุมัติ แต่ใบใหม่ไม่ผ่าน ⇒ ไม่มีขั้น
  const rejectedLater = await customer('ใบใหม่ไม่ผ่าน');
  const oldApproved = await check(rejectedLater.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(10));
  await approval(rejectedLater.id, oldApproved.id, { createdAt: daysAgo(9) });
  await check(rejectedLater.id, CreditCheckStatus.REJECTED, CreditCheckType.FULL, daysAgo(2));

  // ใบเก่ารอตรวจ ใบใหม่ผ่าน + อนุมัติ ⇒ เครดิตผ่าน
  const reChecked = await customer('ตรวจซ้ำแล้วผ่าน');
  await check(reChecked.id, CreditCheckStatus.MANUAL_REVIEW, CreditCheckType.FULL, daysAgo(8));
  const reCheckedNew = await check(reChecked.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(3));
  const reCheckedApproval = await approval(reChecked.id, reCheckedNew.id, { createdAt: daysAgo(2) });

  await check((await customer('มีแต่ใบเบื้องต้น')).id, CreditCheckStatus.APPROVED, CreditCheckType.PRE);

  const lost = await customer('ติดป้ายหลุด');
  await markLost(lost.id);
  const lostCheck = await check(lost.id, CreditCheckStatus.APPROVED);
  await approval(lost.id, lostCheck.id);

  await check((await customer('ถูกลบ', { deletedAt: new Date() })).id, CreditCheckStatus.PENDING);

  const stages = await loadCreditStages(prisma);
  const mine = new Map([...stages].filter(([id]) => customerIds.includes(id)));

  expect(mine).toEqual(
    new Map([
      [reviewing.id, { stage: 'CHECKING', since: reviewCheck.createdAt }],
      [pending.id, { stage: 'CHECKING', since: pendingCheck.createdAt }],
      [aiPassed.id, { stage: 'CHECKING', since: aiPassedCheck.createdAt }],
      [approved.id, { stage: 'APPROVED_WAITING', since: approvedRow.createdAt }],
      [superseded.id, { stage: 'CHECKING', since: supersededCheck.createdAt }],
      [reChecked.id, { stage: 'APPROVED_WAITING', since: reCheckedApproval.createdAt }],
    ]),
  );
});
```

- [ ] **Step 8: รันเทสฐานข้อมูล**

Run: `cd apps/api && DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-credit-stage.db.spec.ts --runInBand`
Expected: PASS · ถ้าฐาน `crm_followup_test` ไม่มี: `docker exec installment-postgres createdb -U postgres crm_followup_test` แล้ว `DATABASE_URL=… npx prisma migrate deploy --schema prisma/schema.prisma`

- [ ] **Step 9: เทสของ 1C ยังผ่าน (แตะ `credit-queue.ts`)**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/credit-check src/modules/customers/crm-followup`
Expected: PASS

---

### Task 2: แท็บผู้สนใจ — การ์ด ตัวกรอง ช่องในแถว การเรียง (API)

**Files:**
- Modify: `packages/shared/src/party-query.ts:44-50` (`ManagedCustomerQueryKpis` ฝั่งผู้สนใจ)
- Modify: `apps/api/src/modules/customers/dto/customers-list-query.dto.ts`
- Modify: `apps/api/src/modules/customers/services/customer-query.service.ts` (`CustomersReadFilters` · `findAll`)
- Modify: `apps/api/src/modules/employee-access/access-party-query-plan.ts` (`CUSTOMER_READ_FIELDS` · `identity`)
- Modify: `apps/api/src/modules/customers/services/__tests__/mock-customer-db.ts` (`enrichmentMocks`)
- Modify: `apps/api/src/modules/customers/services/customer-query-view.spec.ts:347`
- Modify: `apps/api/src/modules/employee-access/access-party-queries.integration.spec.ts` (บรรทัด 1133, 1165, 1191, 1303, 1337, 1353)
- Test: `apps/api/src/modules/customers/services/customer-query-credit-stage.spec.ts`

**Interfaces:**
- Consumes: ทุกตัวจาก Task 1 · `readIntFlag(db, key, fallback, min, max)` (`utils/config.util.ts`) · `CRM_CREDIT_APPROVED_DAYS_KEY` `CRM_CREDIT_APPROVED_DAYS_DEFAULT` `CRM_FOLLOWUP_MIN_DAYS` `CRM_FOLLOWUP_MAX_DAYS` (`crm-followup/crm-followup.rules.ts`) · `overdueCutoff(now, days)` (`credit-check/services/credit-queue.ts`)
- Produces (คำตอบ `GET /customers?view=prospects`):
  - `summary`: `{ total, contacted7d, checkingCredit, creditApproved, silent30d, creditApprovedOverdue, creditApprovedOverdueDays }` — `prechecked` ถูกถอด
  - แถว: `creditStage: 'CHECKING' | 'APPROVED_WAITING' | null` · `creditStageSince: string | null` (ISO)
  - พารามิเตอร์ `credit=CHECKING|APPROVED_WAITING` · `credit=APPROVED_WAITING` ไม่ส่ง `sortBy` = เรียงค้างนานก่อน

- [ ] **Step 1: เขียนเทสที่ล้ม**

สร้าง `apps/api/src/modules/customers/services/customer-query-credit-stage.spec.ts`:

```ts
import { BadRequestException } from '@nestjs/common';
import { buildQueryService, enrichmentMocks } from './__tests__/mock-customer-db';

const DAY = 86_400_000;
const AS_OF = new Date('2026-11-28T03:00:00.000Z');
const daysAgo = (n: number) => new Date(AS_OF.getTime() - n * DAY);

/** ผู้สมัครขั้นเครดิต: a ผ่าน 5 วัน · b ผ่าน 1 วัน · c รอตรวจ */
const CANDIDATES = [
  { id: 'chk-a', customerId: 'a', status: 'APPROVED', createdAt: daysAgo(9), approvals: [{ createdAt: daysAgo(5) }] },
  { id: 'chk-b', customerId: 'b', status: 'APPROVED', createdAt: daysAgo(2), approvals: [{ createdAt: daysAgo(1) }] },
  { id: 'chk-c', customerId: 'c', status: 'MANUAL_REVIEW', createdAt: daysAgo(3), approvals: [] },
];

function prospectRow(id: string) {
  return {
    id, name: `ผู้สนใจ ${id}`, nickname: null, nationalId: null, phone: null,
    createdAt: new Date('2026-01-01T00:00:00Z'), creditChecks: [], creditCheckStatus: 'NONE',
    acquisitionSource: null, referredById: null, tags: [],
  };
}

function fixture() {
  const customerFindMany = jest.fn(async (args: { take?: number }) =>
    // คำค้นผู้สมัครของการเรียงในหน่วยความจำไม่มี take · คำค้นหน้ามี take = limit
    args.take === undefined
      ? [{ id: 'b', _count: { contracts: 0 }, creditChecks: [] }, { id: 'a', _count: { contracts: 0 }, creditChecks: [] }]
      : [prospectRow('b'), prospectRow('a')],
  );
  const count = jest.fn().mockResolvedValue(2);
  const creditCheckFindMany = jest.fn(async (args: { distinct?: string[] }) =>
    args.distinct ? CANDIDATES.map(({ id }) => ({ id })) : CANDIDATES,
  );
  const db = {
    ...enrichmentMocks(),
    customer: { findMany: customerFindMany, count },
    creditCheck: { findMany: creditCheckFindMany },
  };
  const tier = { getCustomerTiers: jest.fn(async () => new Map()) };
  return { service: buildQueryService(db, tier), customerFindMany, count };
}

/** where ของ count ทุกครั้งเป็นสตริง — หา predicate ของการ์ดใบไหนได้ง่าย */
const countWheres = (count: jest.Mock) => count.mock.calls.map(([args]) => JSON.stringify(args.where));

describe('ขั้นเครดิตบนแท็บผู้สนใจ', () => {
  it('การ์ดนับจากชุดเลขลูกค้าของแต่ละขั้น · ค้างเกิน = ผ่านมาแล้วไม่น้อยกว่า 3 วัน', async () => {
    const { service, count } = fixture();
    const result = await service.findAll({ view: 'prospects' }, undefined, AS_OF);
    const wheres = countWheres(count);
    expect(wheres.some((w) => w.includes('{"id":{"in":["c"]}}'))).toBe(true);
    expect(wheres.some((w) => w.includes('{"id":{"in":["a","b"]}}'))).toBe(true);
    expect(wheres.some((w) => w.includes('{"id":{"in":["a"]}}'))).toBe(true);
    expect(result.summary).toMatchObject({ creditApprovedOverdueDays: 3 });
    expect(Object.keys(result.summary)).toEqual([
      'total', 'contacted7d', 'checkingCredit', 'creditApproved', 'silent30d',
      'creditApprovedOverdue', 'creditApprovedOverdueDays',
    ]);
  });

  it('credit=APPROVED_WAITING กรองด้วยชุดเลขเดียวกับการ์ด และเรียงค้างนานก่อน', async () => {
    const { service, customerFindMany } = fixture();
    const result = await service.findAll({ view: 'prospects', credit: 'APPROVED_WAITING' }, undefined, AS_OF);
    const where = customerFindMany.mock.calls[0][0].where;
    expect(JSON.stringify(where)).toContain('{"id":{"in":["a","b"]}}');
    // a ผ่านมา 5 วัน มาก่อน b ที่ผ่านมา 1 วัน แม้ฐานข้อมูลคืน b ก่อน
    expect(result.data.map((row: { id: string }) => row.id)).toEqual(['a', 'b']);
    expect(result.data[0]).toMatchObject({
      creditStage: 'APPROVED_WAITING',
      creditStageSince: daysAgo(5).toISOString(),
    });
  });

  it('ส่ง sortBy มาเอง = ไม่เรียงตามวันค้าง', async () => {
    const { service } = fixture();
    const result = await service.findAll(
      { view: 'prospects', credit: 'APPROVED_WAITING', sortBy: 'name', sortOrder: 'asc' },
      undefined,
      AS_OF,
    );
    expect(result.data.map((row: { id: string }) => row.id)).toEqual(['b', 'a']);
  });

  it('แท็บลูกค้ามองข้าม credit และไม่อ่านใบตรวจเครดิต', async () => {
    const { service, customerFindMany } = fixture();
    await service.findAll({ view: 'customers', credit: 'CHECKING' }, undefined, AS_OF);
    expect(JSON.stringify(customerFindMany.mock.calls[0][0].where)).not.toContain('"id":{"in"');
  });

  it('ค่า credit ที่ไม่รู้จัก = 400 ภาษาไทย (findAll ถูกเรียกตรงจาก preview/e2e ด้วย)', async () => {
    const { service } = fixture();
    await expect(service.findAll({ view: 'prospects', credit: 'PASSED' }, undefined, AS_OF)).rejects.toThrow(
      BadRequestException,
    );
  });
});
```

- [ ] **Step 2: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-query-credit-stage.spec.ts`
Expected: FAIL — TS error `credit` ไม่มีใน `CustomersReadFilters` หรือ assertion ของ summary ล้ม

- [ ] **Step 3: shared type ของ summary**

ใน `packages/shared/src/party-query.ts` เปลี่ยนฝั่งผู้สนใจของ `ManagedCustomerQueryKpis`:

```ts
  | {
      total: number;
      contacted7d: number | null;
      checkingCredit: number | null;
      creditApproved: number | null;
      silent30d: number | null;
      creditApprovedOverdue: number | null;
      /** เกณฑ์ "ค้างเกิน N วัน" ของการ์ดเครดิตผ่าน — SystemConfig `crm_credit_approved_followup_days` */
      creditApprovedOverdueDays: number;
    };
```

Run: `npm run build --workspace=@installment/shared`

- [ ] **Step 4: DTO + ชนิดตัวกรอง**

`customers-list-query.dto.ts` — เพิ่ม `CUSTOMER_CREDIT_STAGES` ใน import จาก `@installment/shared` แล้วเพิ่มใต้หัวข้อ "แท็บ ผู้สนใจ" ต่อจาก `precheck`:

```ts
  /**
   * ขั้นเครดิตที่คำนวณสดจากใบตรวจเครดิต (CRM ก้อน 1B — `customer-credit-stage.ts`)
   * หน้าเว็บใช้ตัวนี้แทน creditCheckStatus · creditCheckStatus ยังรับอยู่สำหรับลิงก์เก่า
   */
  @IsOptional() @IsIn([...CUSTOMER_CREDIT_STAGES]) credit?: string;
```

`customer-query.service.ts` — ใน `interface CustomersReadFilters` ต่อจาก `precheck?: string;`:

```ts
  /** ขั้นเครดิต (CHECKING / APPROVED_WAITING) — แท็บผู้สนใจเท่านั้น */
  credit?: string;
```

- [ ] **Step 5: แก้ `findAll`**

ใน `customer-query.service.ts`:

(ก) import เพิ่ม:

```ts
import { CUSTOMER_CREDIT_STAGES, type CustomerCreditStage } from '@installment/shared';
import { readIntFlag } from '../../../utils/config.util';
import { overdueCutoff } from '../../credit-check/services/credit-queue';
import {
  CRM_CREDIT_APPROVED_DAYS_DEFAULT,
  CRM_CREDIT_APPROVED_DAYS_KEY,
  CRM_FOLLOWUP_MAX_DAYS,
  CRM_FOLLOWUP_MIN_DAYS,
} from '../crm-followup/crm-followup.rules';
import {
  customerIdsInStage,
  loadCreditStages,
  visibleCreditStages,
  type CreditStageEntry,
} from './customer-credit-stage';
```

(รวม `CUSTOMER_CREDIT_STAGES` กับ import `@installment/shared` ที่มีอยู่แล้วได้ — ห้าม import ซ้ำสองบรรทัดจาก module เดียวถ้า lint บ่น)

(ข) ค่าคงที่ระดับไฟล์ (ใกล้ `BOUGHT_CONTRACT_STATUSES`):

```ts
/** ลำดับการ์ดเครดิตใน kpiPredicates ของแท็บผู้สนใจ — ระบบสิทธิ์รายคนปิดเป็น 0/null ทั้งชุด */
const PROSPECT_CREDIT_KPI_INDEXES = new Set([1, 2, 4]);
```

(ค) ใน `findAll` ต่อจากบล็อก `const tags = …` (ก่อน `const where`):

```ts
    // ขั้นเครดิต (CRM ก้อน 1B) — ชุดเดียวใช้ทั้งการ์ด ตัวกรอง ช่องในแถว และการเรียง
    const creditStageFilter = isProspects ? filters.credit : undefined;
    if (
      creditStageFilter &&
      !(CUSTOMER_CREDIT_STAGES as readonly string[]).includes(creditStageFilter)
    ) {
      throw new BadRequestException(
        `ขั้นเครดิตไม่ถูกต้อง: "${creditStageFilter}" (ค่าที่รับได้: ${CUSTOMER_CREDIT_STAGES.join(', ')})`,
      );
    }
    let creditStages = isProspects
      ? await loadCreditStages(db)
      : new Map<string, CreditStageEntry>();
    if (plan && creditStages.size) creditStages = await visibleCreditStages(plan, creditStages);
    const creditApprovedDays = isProspects
      ? await readIntFlag(
          db,
          CRM_CREDIT_APPROVED_DAYS_KEY,
          CRM_CREDIT_APPROVED_DAYS_DEFAULT,
          CRM_FOLLOWUP_MIN_DAYS,
          CRM_FOLLOWUP_MAX_DAYS,
        )
      : CRM_CREDIT_APPROVED_DAYS_DEFAULT;
```

(ง) ต่อจากบล็อก `if (owner) { … }` (ก่อน `let filterBaseWhere`):

```ts
    if (creditStageFilter) {
      filterAnd.push({
        id: { in: customerIdsInStage(creditStages, creditStageFilter as CustomerCreditStage) },
      });
    }
```

(จ) การเรียง — แทนเงื่อนไขของบล็อกผู้สมัคร

```ts
    if (tier || sortBy === 'creditScore' || (plan && sortBy === 'contractCount')) {
```

ด้วย

```ts
    // credit=APPROVED_WAITING ไม่ระบุการเรียง = ค้างนานก่อน (ช่อง "ค้างมากี่วัน") — วันเริ่มขั้นอยู่นอก Prisma
    const creditWaitingSort = creditStageFilter === 'APPROVED_WAITING' && !sortBy;
    if (
      tier ||
      sortBy === 'creditScore' ||
      (plan && sortBy === 'contractCount') ||
      creditWaitingSort
    ) {
```

และในบล็อกเดียวกัน ต่อจาก `if (plan && sortBy === 'contractCount') matching.sort(…);` (ก่อน `matchedIds = …`):

```ts
      if (creditWaitingSort)
        matching.sort(
          (a, b) =>
            (creditStages.get(a.id)?.since.getTime() ?? Number.MAX_SAFE_INTEGER) -
              (creditStages.get(b.id)?.since.getTime() ?? Number.MAX_SAFE_INTEGER) ||
            a.id.localeCompare(b.id),
        );
```

(ฉ) `kpiPredicates` ฝั่งผู้สนใจ — แทน

```ts
        ? [
            contactedWithin(asOf, 6),
            { creditCheckStatus: 'UNDER_REVIEW' },
            // PRE_CHECK_PASSED เขียนไม่ได้จริงในโค้ดปัจจุบัน (checkType default FULL) ⇒ นับรวมสองค่า
            { creditCheckStatus: { in: ['PRE_CHECK_PASSED', 'FULL_CHECK_PASSED'] } },
            silentBeyond(asOf, 29),
          ]
```

ด้วย

```ts
        ? [
            contactedWithin(asOf, 6),
            // การ์ดเครดิตนับจากใบตรวจเครดิตจริง (customer-credit-stage.ts) — ลำดับต้องตรง PROSPECT_CREDIT_KPI_INDEXES
            { id: { in: customerIdsInStage(creditStages, 'CHECKING') } },
            { id: { in: customerIdsInStage(creditStages, 'APPROVED_WAITING') } },
            silentBeyond(asOf, 29),
            {
              id: {
                in: customerIdsInStage(
                  creditStages,
                  'APPROVED_WAITING',
                  overdueCutoff(asOf, creditApprovedDays),
                ),
              },
            },
          ]
```

(ช) ด่านสิทธิ์ของการ์ด — แทน

```ts
          plan && isProspects && (index === 1 || index === 2) && !plan.creditAuthorityComplete()
```

ด้วย

```ts
          plan &&
          isProspects &&
          PROSPECT_CREDIT_KPI_INDEXES.has(index) &&
          !plan.creditAuthorityComplete()
```

(ซ) `summary` ฝั่งผู้สนใจ — แทน `checkingCredit … silent30d` ทั้งก้อนด้วย:

```ts
      ? {
          total,
          contacted7d: kpiCounts[0] ?? 0,
          checkingCredit: kpiCounts[1] ?? 0,
          creditApproved: kpiCounts[2] ?? 0,
          silent30d: kpiCounts[3] ?? 0,
          creditApprovedOverdue: kpiCounts[4] ?? 0,
          creditApprovedOverdueDays: creditApprovedDays,
        }
```

และในบล็อก `if (plan)` แทน

```ts
        if ('checkingCredit' in summary) {
          summary.checkingCredit = null;
          summary.prechecked = null;
        }
```

ด้วย

```ts
        if ('checkingCredit' in summary) {
          summary.checkingCredit = null;
          summary.creditApproved = null;
          summary.creditApprovedOverdue = null;
        }
```

(ฌ) แถวผู้สนใจ — ใน `return { … }` ของสาขา `if (isProspects)` ต่อจาก `latestCreditScore: …`:

```ts
          creditStage: creditStages.get(row.id)?.stage ?? null,
          creditStageSince: creditStages.get(row.id)?.since.toISOString() ?? null,
```

- [ ] **Step 6: ระบบสิทธิ์รายคน — ช่องใหม่ในคำตอบ**

`access-party-query-plan.ts`:

ใน `CUSTOMER_READ_FIELDS` ต่อจาก `'latestCreditScore',`:

```ts
  // CRM ก้อน 1B — ขั้นเครดิตสด (identity ตั้งเป็น null เมื่ออ่านใบตรวจเครดิตไม่ครบ)
  'creditStage',
  'creditStageSince',
```

ใน `identity()` ต่อจากลูป `for (const key of ['creditCheckStatus', 'latestCreditStatus', 'latestCreditScore'] as const) …`:

```ts
    if (credit.availability !== 'complete')
      for (const key of ['creditStage', 'creditStageSince'] as const)
        if (key in result) result[key] = null;
```

- [ ] **Step 7: mock ของเทสเดิม + เทสที่ปักคีย์ summary**

`__tests__/mock-customer-db.ts` — ใน `enrichmentMocks()` เพิ่มบรรทัด:

```ts
    // ขั้นเครดิตของแท็บผู้สนใจ (customer-credit-stage.ts) — ไม่มีผู้สมัคร = ไม่ยิงคำค้นต่อ
    creditCheck: { findMany: jest.fn().mockResolvedValue([]) },
```

`customer-query-view.spec.ts:347` — แก้เป็น:

```ts
    expect(Object.keys(result.summary)).toEqual([
      'total', 'contacted7d', 'checkingCredit', 'creditApproved', 'silent30d',
      'creditApprovedOverdue', 'creditApprovedOverdueDays',
    ]);
```

`access-party-queries.integration.spec.ts` — การ์ดเครดิตเลิกอ่าน `creditCheckStatus` ⇒ แก้ความคาดหวัง (ความหมายของเทสยังเดิม: ปิดเป็น null เมื่อสิทธิ์ไม่ครบ · เป็นตัวเลขเมื่อครบ):
- บรรทัด 1133, 1191, 1303, 1353: `{ checkingCredit: null, prechecked: null }` → `{ checkingCredit: null, creditApproved: null, creditApprovedOverdue: null }`
- บรรทัด 1165: `{ checkingCredit: 0, prechecked: 1 }` → `{ checkingCredit: 0, creditApproved: 0, creditApprovedOverdue: 0 }` — ใบตรวจของเทสนี้ `REJECTED` ⇒ ไม่มีขั้น (ค่า 1 เดิมมาจากการตั้ง `creditCheckStatus` ด้วยมือ ซึ่งการ์ดไม่อ่านแล้ว)
- บรรทัด 1337: `{ checkingCredit: 0, prechecked: 0 }` → `{ checkingCredit: 0, creditApproved: 0 }`

- [ ] **Step 8: รันเทส**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers src/modules/credit-check`
Expected: PASS ทั้งหมด (รวมเทสใหม่ของ Step 1)

Run (เทสระบบสิทธิ์รายคน — สคริปต์ `tools/test-employee-access-party-queries.sh` ต้องมี `initdb` ในเครื่อง ใช้ Docker แทน):

```bash
docker exec installment-postgres createdb -U postgres bc_access_1b_test
cd apps/api
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/bc_access_1b_test?schema=public"
export EMPLOYEE_ACCESS_TEST_DATABASE_URL="$DATABASE_URL" DATABASE_URL_FINANCE="$DATABASE_URL"
npx prisma migrate deploy --schema prisma/schema.prisma
NODE_OPTIONS=--max-old-space-size=8192 npx jest --runTestsByPath src/modules/employee-access/access-party-queries.integration.spec.ts --testPathIgnorePatterns '/node_modules/' --runInBand
```

Expected: PASS · ถ้าเทสอื่นในไฟล์ล้มก่อนแก้ (baseline) ให้รันบน `git stash` เทียบก่อน แล้วรายงานแยก — ห้ามแก้เทสที่ไม่เกี่ยว

- [ ] **Step 9: ตรวจชนิด**

Run: `./tools/check-types.sh api`
Expected: 0 errors

---

### Task 3: แท็บลูกค้า — การ์ดผ่อนหมด · ประกันร้านใกล้หมด (API)

**Files:**
- Modify: `packages/shared/src/party-query.ts:36-43` (`ManagedCustomerQueryKpis` ฝั่งลูกค้า)
- Create: `apps/api/src/modules/customers/services/customer-warranty-ending.ts`
- Modify: `apps/api/src/modules/customers/dto/customers-list-query.dto.ts`
- Modify: `apps/api/src/modules/customers/services/customer-query.service.ts`
- Modify: `apps/api/src/modules/employee-access/access-party-query-plan.ts` (`CUSTOMER_READ_FIELDS` · `scopedContributorFilter` ฟิลด์ของ contracts/sales)
- Test: `apps/api/src/modules/customers/services/customer-warranty-ending.spec.ts`
- Test: `apps/api/src/modules/customers/services/customer-query-warranty.spec.ts`

**Interfaces:**
- Consumes: `SHOP_WARRANTY_ENDING_DAYS` `CUSTOMER_WARRANTY_FILTERS` `CUSTOMER_BOUGHT_SALE_TYPES` `CUSTOMER_INSTALLMENT_STATE_STATUSES` (shared) · `bangkokStartOfDay` `addBkkDays` `bangkokDayDiff` (`utils/date.util.ts`) · `PartyQueryPlan.purchaseContract` / `.sale`
- Produces:
  - `customer-warranty-ending.ts`: `SHOP_WARRANTY_CONTRACT_STATUSES: ContractStatus[]` · `interface ShopWarrantyEnding { endDate: Date; daysLeft: number }` · `shopWarrantyEndingRange(asOf: Date): { gte: Date; lt: Date }` · `shopWarrantyEndingWhere(asOf: Date): Prisma.CustomerWhereInput` · `loadShopWarrantyEnding(db, customerIds, asOf, plan?): Promise<Map<string, ShopWarrantyEnding>>`
  - คำตอบ `GET /customers?view=customers`: `summary.closed` (number | null) · พารามิเตอร์ `warranty=SHOP_ENDING` · แถว `shopWarrantyEnding: { endDate: string; daysLeft: number } | null` (มีค่าเฉพาะเมื่อใช้ตัวกรองนี้) · ไม่ส่ง `sortBy` = เรียงประกันหมดใกล้ก่อน

- [ ] **Step 1: เทสที่ล้มของตัวช่วยประกัน**

สร้าง `apps/api/src/modules/customers/services/customer-warranty-ending.spec.ts`:

```ts
import { scopePartyCustomerWhere } from '../../employee-access/access-party-query-plan';
import {
  loadShopWarrantyEnding,
  shopWarrantyEndingRange,
  shopWarrantyEndingWhere,
} from './customer-warranty-ending';

// 28 พ.ย. 2569 10:00 น. เวลาไทย
const AS_OF = new Date('2026-11-28T03:00:00.000Z');

describe('shopWarrantyEndingRange', () => {
  it('00:00 น. วันนี้ (ไทย) ถึงก่อน 00:00 น. ของอีก 15 วัน ⇒ เหลือ 0–14 วัน', () => {
    expect(shopWarrantyEndingRange(AS_OF)).toEqual({
      gte: new Date('2026-11-27T17:00:00.000Z'),
      lt: new Date('2026-12-12T17:00:00.000Z'),
    });
  });
});

describe('loadShopWarrantyEnding', () => {
  function db(contracts: unknown[], sales: unknown[]) {
    return {
      contract: { findMany: jest.fn().mockResolvedValue(contracts) },
      sale: { findMany: jest.fn().mockResolvedValue(sales) },
    };
  }

  it('ไม่มีลูกค้า = ไม่ยิงคำค้น', async () => {
    const client = db([], []);
    expect(await loadShopWarrantyEnding(client as never, [], AS_OF)).toEqual(new Map());
    expect(client.contract.findMany).not.toHaveBeenCalled();
  });

  it('เลือกวันหมดที่ใกล้ที่สุดข้ามสัญญาและใบขาย · นับวันที่เหลือตามปฏิทินไทย', async () => {
    const client = db(
      [
        { customerId: 'a', shopWarrantyEndDate: new Date('2026-12-08T05:00:00.000Z') },
        { customerId: 'b', shopWarrantyEndDate: new Date('2026-12-06T05:00:00.000Z') },
      ],
      [
        { customerId: 'a', shopWarrantyEndDate: new Date('2026-11-30T05:00:00.000Z') },
        { customerId: null, shopWarrantyEndDate: new Date('2026-11-29T05:00:00.000Z') },
      ],
    );
    const result = await loadShopWarrantyEnding(client as never, ['a', 'b'], AS_OF);
    expect(result).toEqual(
      new Map([
        ['a', { endDate: new Date('2026-11-30T05:00:00.000Z'), daysLeft: 2 }],
        ['b', { endDate: new Date('2026-12-06T05:00:00.000Z'), daysLeft: 8 }],
      ]),
    );
    const contractWhere = client.contract.findMany.mock.calls[0][0].where;
    expect(contractWhere).toMatchObject({
      customerId: { in: ['a', 'b'] },
      deletedAt: null,
      shopWarrantyEndDate: shopWarrantyEndingRange(AS_OF),
    });
    expect(contractWhere.status.in).toEqual(['ACTIVE', 'OVERDUE', 'DEFAULT', 'COMPLETED', 'EARLY_PAYOFF']);
  });

  it('ระบบสิทธิ์รายคน: อ่านเฉพาะสัญญา/ใบขายในขอบเขต', async () => {
    const client = db([], []);
    const plan = { purchaseContract: { scope: 'contract' }, sale: { scope: 'sale' } };
    await loadShopWarrantyEnding(client as never, ['a'], AS_OF, plan as never);
    expect(client.contract.findMany.mock.calls[0][0].where.AND).toEqual(plan.purchaseContract);
    expect(client.sale.findMany.mock.calls[0][0].where.AND).toEqual(plan.sale);
  });
});

describe('shopWarrantyEndingWhere', () => {
  it('ผ่านตัวกรองของระบบสิทธิ์รายคนได้ (ฟิลด์ shopWarrantyEndDate อยู่ในรายการที่อนุญาต)', async () => {
    const plan = { purchaseContract: { p: 1 }, sale: { s: 1 } };
    await expect(
      scopePartyCustomerWhere(plan as never, shopWarrantyEndingWhere(AS_OF)),
    ).resolves.toBeDefined();
  });
});
```

- [ ] **Step 2: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-warranty-ending.spec.ts`
Expected: FAIL — `Cannot find module './customer-warranty-ending'`

- [ ] **Step 3: เขียนตัวช่วยประกัน**

สร้าง `apps/api/src/modules/customers/services/customer-warranty-ending.ts`:

```ts
import { ContractStatus, Prisma, PrismaClient } from '@prisma/client';
import { CUSTOMER_BOUGHT_SALE_TYPES, SHOP_WARRANTY_ENDING_DAYS } from '@installment/shared';
import type { PartyQueryPlan } from '../../employee-access/access-party-query-plan';
import { addBkkDays, bangkokDayDiff, bangkokStartOfDay } from '../../../utils/date.util';

/**
 * ตัวกรอง "ประกันร้านเหลือไม่เกิน 14 วัน" แท็บลูกค้า (CRM ก้อน 1B) — นิยามที่เดียว
 * ใช้ทั้งเงื่อนไขของรายการ ป้าย "เหลือ N วัน" และการเรียง
 *
 * วันหมด = `shopWarrantyEndDate` บนสัญญา/ใบขาย (เวลาขาย + จำนวนวันประกัน — `shopWarrantyDatesFor`)
 * นับวันที่เหลือตามปฏิทินไทย · ลูกค้าหลายเครื่องใช้วันหมดที่ใกล้ที่สุด (ไม่ใช่ประกันของเครื่องล่าสุด)
 */

/** สัญญาที่ลูกค้ายังถือเครื่อง — ยึดคืน/ยกเลิก/ตัดหนี้สูญ ไม่มีประกันให้ตาม */
export const SHOP_WARRANTY_CONTRACT_STATUSES: ContractStatus[] = [
  'ACTIVE',
  'OVERDUE',
  'DEFAULT',
  'COMPLETED',
  'EARLY_PAYOFF',
];

const SALE_TYPES = [...CUSTOMER_BOUGHT_SALE_TYPES];

export type WarrantyEndingDb = Pick<PrismaClient, 'contract' | 'sale'>;

export interface ShopWarrantyEnding {
  endDate: Date;
  daysLeft: number;
}

/** [00:00 น. วันนี้, 00:00 น. ของอีก 15 วัน) เวลาไทย ⇒ เหลือ 0–14 วัน */
export function shopWarrantyEndingRange(asOf: Date): { gte: Date; lt: Date } {
  const start = bangkokStartOfDay(asOf);
  return { gte: start, lt: addBkkDays(start, SHOP_WARRANTY_ENDING_DAYS + 1) };
}

export function shopWarrantyEndingWhere(asOf: Date): Prisma.CustomerWhereInput {
  const range = shopWarrantyEndingRange(asOf);
  return {
    OR: [
      {
        contracts: {
          some: {
            deletedAt: null,
            status: { in: SHOP_WARRANTY_CONTRACT_STATUSES },
            shopWarrantyEndDate: range,
          },
        },
      },
      {
        sales: {
          some: { deletedAt: null, saleType: { in: SALE_TYPES }, shopWarrantyEndDate: range },
        },
      },
    ],
  };
}

export async function loadShopWarrantyEnding(
  db: WarrantyEndingDb,
  customerIds: readonly string[],
  asOf: Date,
  plan?: PartyQueryPlan,
): Promise<Map<string, ShopWarrantyEnding>> {
  const result = new Map<string, ShopWarrantyEnding>();
  if (!customerIds.length) return result;
  const ids = [...new Set(customerIds)];
  const range = shopWarrantyEndingRange(asOf);
  const [contracts, sales] = await Promise.all([
    db.contract.findMany({
      where: {
        customerId: { in: ids },
        deletedAt: null,
        status: { in: SHOP_WARRANTY_CONTRACT_STATUSES },
        shopWarrantyEndDate: range,
        ...(plan ? { AND: plan.purchaseContract } : {}),
      },
      select: { customerId: true, shopWarrantyEndDate: true },
    }),
    db.sale.findMany({
      where: {
        customerId: { in: ids },
        deletedAt: null,
        saleType: { in: SALE_TYPES },
        shopWarrantyEndDate: range,
        ...(plan ? { AND: plan.sale } : {}),
      },
      select: { customerId: true, shopWarrantyEndDate: true },
    }),
  ]);
  for (const row of [...contracts, ...sales] as Array<{
    customerId: string | null;
    shopWarrantyEndDate: Date | null;
  }>) {
    if (!row.customerId || !row.shopWarrantyEndDate) continue;
    const current = result.get(row.customerId);
    if (!current || row.shopWarrantyEndDate < current.endDate) {
      result.set(row.customerId, {
        endDate: row.shopWarrantyEndDate,
        daysLeft: bangkokDayDiff(asOf, row.shopWarrantyEndDate),
      });
    }
  }
  return result;
}
```

- [ ] **Step 4: ระบบสิทธิ์รายคน — อนุญาตฟิลด์วันหมดประกัน + ช่องใหม่ในคำตอบ**

`access-party-query-plan.ts` ใน `scopedContributorFilter`:

```ts
    contracts: ['deletedAt', 'status', 'branchId', 'createdAt', 'contractNumber', 'shopWarrantyEndDate'],
    sales: ['deletedAt', 'saleType', 'branchId', 'createdAt', 'saleNumber', 'shopWarrantyEndDate'],
```

ใน `CUSTOMER_READ_FIELDS` ต่อจาก `'warranty',`:

```ts
  // CRM ก้อน 1B — วันหมดประกันร้านที่ใกล้ที่สุด (อ่านจากสัญญา/ใบขายในขอบเขตแล้ว)
  'shopWarrantyEnding',
```

- [ ] **Step 5: รันเทสตัวช่วยให้ผ่าน**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-warranty-ending.spec.ts`
Expected: PASS

- [ ] **Step 6: เทสที่ล้มของ `findAll`**

สร้าง `apps/api/src/modules/customers/services/customer-query-warranty.spec.ts`:

```ts
import { BadRequestException } from '@nestjs/common';
import { buildQueryService, enrichmentMocks } from './__tests__/mock-customer-db';
import { shopWarrantyEndingWhere } from './customer-warranty-ending';

const AS_OF = new Date('2026-11-28T03:00:00.000Z');

function customerRow(id: string) {
  return {
    id, name: `ลูกค้า ${id}`, nickname: null, nationalId: null, phone: null,
    createdAt: new Date('2026-01-01T00:00:00Z'), contracts: [], _count: { contracts: 1 },
    creditChecks: [], creditCheckStatus: 'NONE', acquisitionSource: null, referredById: null, tags: [],
  };
}

function fixture() {
  const customerFindMany = jest.fn(async (args: { take?: number }) =>
    args.take === undefined
      ? [{ id: 'a', _count: { contracts: 1 }, creditChecks: [] }, { id: 'b', _count: { contracts: 1 }, creditChecks: [] }]
      : [customerRow('a'), customerRow('b')],
  );
  const count = jest.fn().mockResolvedValue(2);
  const mocks = enrichmentMocks();
  // คำค้นประกันใกล้หมดมี shopWarrantyEndDate ใน where · คำค้นอื่นของ purchase summary ไม่มี
  mocks.contract.findMany.mockImplementation(async (args: { where: { shopWarrantyEndDate?: unknown } }) =>
    args.where.shopWarrantyEndDate
      ? [
          { customerId: 'a', shopWarrantyEndDate: new Date('2026-12-06T05:00:00.000Z') },
          { customerId: 'b', shopWarrantyEndDate: new Date('2026-11-30T05:00:00.000Z') },
        ]
      : [],
  );
  const db = { ...mocks, customer: { findMany: customerFindMany, count } };
  const tier = { getCustomerTiers: jest.fn(async (ids: string[]) => new Map(ids.map((id) => [id, { tier: 'NEW' }]))) };
  return { service: buildQueryService(db, tier), customerFindMany, count, mocks };
}

describe('แท็บลูกค้า — ผ่อนหมด และประกันร้านใกล้หมด', () => {
  it('การ์ดผ่อนหมดนับลูกค้าที่มีสัญญาผ่อนครบ/ปิดก่อนกำหนด', async () => {
    const { service, count } = fixture();
    const result = await service.findAll({ view: 'customers' }, undefined, AS_OF);
    const wheres = count.mock.calls.map(([args]) => JSON.stringify(args.where));
    expect(
      wheres.some((w) => w.includes('{"contracts":{"some":{"deletedAt":null,"status":{"in":["COMPLETED","EARLY_PAYOFF"]}}}}')),
    ).toBe(true);
    expect(result.summary).toMatchObject({ closed: 2 });
  });

  it('warranty=SHOP_ENDING ใช้เงื่อนไขเดียวกับตัวช่วย · เรียงหมดใกล้ก่อน · แถวมีวันที่เหลือ', async () => {
    const { service, customerFindMany } = fixture();
    const result = await service.findAll({ view: 'customers', warranty: 'SHOP_ENDING' }, undefined, AS_OF);
    expect(customerFindMany.mock.calls[0][0].where.AND).toContainEqual(shopWarrantyEndingWhere(AS_OF));
    expect(result.data.map((row: { id: string }) => row.id)).toEqual(['b', 'a']);
    expect(result.data[0]).toMatchObject({
      shopWarrantyEnding: { endDate: '2026-11-30T05:00:00.000Z', daysLeft: 2 },
    });
  });

  it('ไม่ใช้ตัวกรอง = ไม่มีช่อง shopWarrantyEnding และไม่ยิงคำค้นประกัน', async () => {
    const { service, mocks } = fixture();
    const result = await service.findAll({ view: 'customers' }, undefined, AS_OF);
    expect(result.data[0]).toMatchObject({ shopWarrantyEnding: null });
    expect(
      mocks.contract.findMany.mock.calls.some(([args]: [{ where: { shopWarrantyEndDate?: unknown } }]) =>
        Boolean(args.where.shopWarrantyEndDate),
      ),
    ).toBe(false);
  });

  it('แท็บผู้สนใจมองข้าม warranty · ค่าที่ไม่รู้จัก = 400', async () => {
    const { service, customerFindMany } = fixture();
    await service.findAll({ view: 'prospects', warranty: 'SHOP_ENDING' }, undefined, AS_OF);
    expect(JSON.stringify(customerFindMany.mock.calls[0][0].where)).not.toContain('shopWarrantyEndDate');
    await expect(
      service.findAll({ view: 'customers', warranty: 'CENTER' }, undefined, AS_OF),
    ).rejects.toThrow(BadRequestException);
  });
});
```

- [ ] **Step 7: รันให้ล้ม**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-query-warranty.spec.ts`
Expected: FAIL (TS: `warranty` ไม่มีใน `CustomersReadFilters`)

- [ ] **Step 8: shared type · DTO · ชนิดตัวกรอง**

`party-query.ts` ฝั่งลูกค้าของ `ManagedCustomerQueryKpis` ต่อจาก `fromChat: number | null;`:

```ts
      /** ลูกค้าที่มีสัญญาผ่อนครบหรือปิดก่อนกำหนด (CRM ก้อน 1B) */
      closed: number | null;
```

Run: `npm run build --workspace=@installment/shared`

DTO — เพิ่ม `CUSTOMER_WARRANTY_FILTERS` ใน import แล้วเพิ่มใต้หัวข้อ "แท็บ ลูกค้า" ต่อจาก `branchId`:

```ts
  /** SHOP_ENDING = ประกันร้านเหลือไม่เกิน 14 วัน (CRM ก้อน 1B — customer-warranty-ending.ts) */
  @IsOptional() @IsIn([...CUSTOMER_WARRANTY_FILTERS]) warranty?: string;
```

`CustomersReadFilters` ต่อจาก `credit?: string;`:

```ts
  /** SHOP_ENDING — แท็บลูกค้าเท่านั้น */
  warranty?: string;
```

- [ ] **Step 9: แก้ `findAll`**

(ก) import เพิ่ม:

```ts
import {
  loadShopWarrantyEnding,
  shopWarrantyEndingWhere,
  type ShopWarrantyEnding,
} from './customer-warranty-ending';
```

(ข) ค่าคงที่ระดับไฟล์ (ใกล้ `BOUGHT_CONTRACT_STATUSES`):

```ts
/** การ์ด "ผ่อนหมด" = ถัง CLOSED เดียวกับตัวกรอง "ปิดสัญญาแล้ว" */
const CLOSED_CONTRACT_STATUSES = [
  ...CUSTOMER_INSTALLMENT_STATE_STATUSES.CLOSED,
] as ContractStatus[];
```

(ค) ต่อจาก `const creditStatus = …` (กลุ่มตัวกรองที่ gate ตามแท็บ):

```ts
    const warrantyFilter = isProspects ? undefined : filters.warranty;
```

(ง) ต่อจากบล็อก `if (creditStageFilter) { … }` ของ Task 2:

```ts
    if (warrantyFilter) {
      if (warrantyFilter !== 'SHOP_ENDING') {
        throw new BadRequestException(`ตัวกรองประกันไม่ถูกต้อง: "${warrantyFilter}" (ค่าที่รับได้: SHOP_ENDING)`);
      }
      filterAnd.push(shopWarrantyEndingWhere(asOf));
    }
```

(จ) การเรียง — ในเงื่อนไขของบล็อกผู้สมัครที่แก้ใน Task 2 เพิ่ม `warrantySort`:

```ts
    const creditWaitingSort = creditStageFilter === 'APPROVED_WAITING' && !sortBy;
    // warranty=SHOP_ENDING ไม่ระบุการเรียง = หมดใกล้ก่อน — วันหมดที่ใกล้สุดเป็น aggregate ที่ Prisma orderBy ไม่ได้
    const warrantySort = warrantyFilter === 'SHOP_ENDING' && !sortBy;
    let warrantyEnding: Map<string, ShopWarrantyEnding> | undefined;
    if (
      tier ||
      sortBy === 'creditScore' ||
      (plan && sortBy === 'contractCount') ||
      creditWaitingSort ||
      warrantySort
    ) {
```

และในบล็อก ต่อจากการเรียงของ `creditWaitingSort`:

```ts
      if (warrantySort) {
        warrantyEnding = await loadShopWarrantyEnding(
          db,
          matching.map((customer) => customer.id),
          asOf,
          plan,
        );
        matching.sort(
          (a, b) =>
            (warrantyEnding!.get(a.id)?.endDate.getTime() ?? Number.MAX_SAFE_INTEGER) -
              (warrantyEnding!.get(b.id)?.endDate.getTime() ?? Number.MAX_SAFE_INTEGER) ||
            a.id.localeCompare(b.id),
        );
      }
```

(ฉ) `kpiPredicates` ฝั่งลูกค้า — ต่อท้าย `CHAT_SOURCE_WHERE,`:

```ts
            // index 5 — การ์ด "ผ่อนหมด" (CRM ก้อน 1B)
            { contracts: { some: { deletedAt: null, status: { in: CLOSED_CONTRACT_STATUSES } } } },
```

และในการเรียก `scopePartyCustomerWhere` ของ KPI แทน

```ts
                          !isProspects && (index === 0 || index === 3) ? 'finance' : 'purchase',
```

ด้วย

```ts
                          !isProspects && (index === 0 || index === 3 || index === 5)
                            ? 'finance'
                            : 'purchase',
```

(ช) `summary` ฝั่งลูกค้า ต่อจาก `fromChat: kpiCounts[4] ?? 0,`:

```ts
          closed: kpiCounts[5] ?? 0,
```

และในบล็อก `if (plan)` แทน

```ts
      if (!plan.has('contracts.read', 'FINANCE') && 'installment' in summary) {
        summary.installment = null;
        summary.overdue = null;
      }
```

ด้วย

```ts
      if (!plan.has('contracts.read', 'FINANCE') && 'installment' in summary) {
        summary.installment = null;
        summary.overdue = null;
        summary.closed = null;
      }
```

(ซ) การเพิ่มข้อมูลต่อหน้า — แทน

```ts
    const [pageTiers, purchaseById, chatById] = await Promise.all([
```

ด้วย

```ts
    const [pageTiers, purchaseById, chatById, endingById] = await Promise.all([
```

และเพิ่มสมาชิกตัวที่สี่ท้าย `Promise.all([...])` (ต่อจาก `this.chatRooms.forCustomers(pageIds, db),`):

```ts
      warrantyFilter === 'SHOP_ENDING'
        ? (warrantyEnding ?? loadShopWarrantyEnding(db, pageIds, asOf, plan))
        : Promise.resolve(new Map<string, ShopWarrantyEnding>()),
```

(ฌ) แถวลูกค้า — ใน `return { … }` ของสาขาลูกค้า ต่อจาก `warranty: purchaseSummary?.warranty ?? null,`:

```ts
        shopWarrantyEnding: (() => {
          const ending = endingById.get(row.id);
          return ending
            ? { endDate: ending.endDate.toISOString(), daysLeft: ending.daysLeft }
            : null;
        })(),
```

- [ ] **Step 10: รันเทสทั้งโมดูล + ตรวจชนิด**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers src/modules/credit-check src/modules/employee-access/access-party-query-plan`
Expected: PASS

Run: `./tools/check-types.sh api`
Expected: 0 errors

---

### Task 4: แท็บผู้สนใจ (เว็บ)

**Files:**
- Modify: `apps/web/src/pages/CustomersPage/types.ts`
- Create: `apps/web/src/pages/CustomersPage/components/creditStageLabels.ts`
- Modify: `apps/web/src/pages/CustomersPage/hooks/useCustomersQuery.ts`
- Modify: `apps/web/src/pages/CustomersPage/components/CustomerKpiCards.tsx`
- Modify: `apps/web/src/pages/CustomersPage/components/ProspectFilterBar.tsx`
- Modify: `apps/web/src/pages/CustomersPage/components/CustomerCells.tsx`
- Modify: `apps/web/src/pages/CustomersPage/components/prospectColumns.tsx`
- Modify: `apps/web/src/pages/CustomersPage/index.tsx`
- Test: `apps/web/src/pages/CustomersPage/__tests__/CustomersPage.test.tsx`

**Interfaces:**
- Consumes: คำตอบของ Task 2 · `waitedDays` `waitLabel` `isOverdue` (`@/lib/credit-queue`) · `CUSTOMER_CREDIT_STAGES` `CustomerCreditStage` (shared)
- Produces: พารามิเตอร์ URL `?credit=CHECKING|APPROVED_WAITING` (ส่งต่อ API ชื่อเดียวกัน) · `CREDIT_STAGE_LABELS` · `CreditWaitingCell` · `prospectCreditStatus(row)` · `buildProspectColumns({ …, creditWaiting })`

- [ ] **Step 1: เทสที่ล้ม**

ใน `__tests__/CustomersPage.test.tsx`:

(ก) ใน `show()` แทน summary ของสองแท็บ:

```ts
            summary: isProspects
              ? {
                  total: 30, contacted7d: 4, checkingCredit: 2, creditApproved: 5, silent30d: 11,
                  creditApprovedOverdue: 3, creditApprovedOverdueDays: 3,
                }
              : { total: 10, installment: 6, cash: 3, externalFinance: 1, overdue: 2, fromChat: 4, closed: 7 },
```

และแทนการเลือก `rows` ของผู้สนใจ:

```ts
          : isProspects
            ? params.credit === 'APPROVED_WAITING'
              ? [
                  prospect({
                    creditCheckStatus: 'NONE',
                    creditStage: 'APPROVED_WAITING',
                    creditStageSince: new Date(Date.now() - 9 * 86_400_000).toISOString(),
                  }),
                ]
              : [prospect(), prospectNoChat]
            : [customer(), customerNoChat];
```

(ข) แทนเทส `'แท็บผู้สนใจ: ผ่านการตรวจเบื้องต้น ยิง FULL_CHECK_PASSED …'` ทั้งตัวด้วย:

```ts
  it('แท็บผู้สนใจ: การ์ดเครดิตยิงตัวกรองขั้นเครดิต และบอกจำนวนที่ค้างเกินเกณฑ์', async () => {
    show('/customers?view=prospects');
    await screen.findByText('ผู้สนใจ หนึ่ง');
    const kpis = within(screen.getByRole('group', { name: 'ตัวเลขสรุป' }));
    for (const [label, value] of [
      ['ผู้สนใจทั้งหมด', '30'],
      ['คุยกันใน 7 วัน', '4'],
      ['กำลังเช็คเครดิต', '2'],
      ['เครดิตผ่าน รอทำสัญญา', '5'],
      ['เงียบเกิน 30 วัน', '11'],
    ] as const) {
      const card = kpis.getByRole('button', { name: new RegExp(label) });
      expect(within(card).getByText(value)).toBeInTheDocument();
    }
    expect(kpis.getByText('ค้างเกิน 3 วัน 3 ราย')).toBeInTheDocument();
    expect(kpis.queryByText(/ผ่านการตรวจเบื้องต้น/)).not.toBeInTheDocument();

    fireEvent.click(kpis.getByRole('button', { name: /กำลังเช็คเครดิต/ }));
    await waitFor(() => expect(lastListParams().credit).toBe('CHECKING'));

    fireEvent.click(kpis.getByRole('button', { name: /เครดิตผ่าน รอทำสัญญา/ }));
    await waitFor(() => expect(locationText()).toContain('credit=APPROVED_WAITING'));
    await waitFor(() => expect(lastListParams().credit).toBe('APPROVED_WAITING'));
    expect(lastListParams().creditCheckStatus).toBeUndefined();
  });

  it('แท็บผู้สนใจ: กรองเครดิตผ่าน = ช่อง "ค้างมากี่วัน" + ป้ายเกินเกณฑ์ + เรียงค้างนานก่อน', async () => {
    show('/customers?view=prospects&credit=APPROVED_WAITING');
    expect(await screen.findByText('9 วัน')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /ค้างมากี่วัน/ })).toBeInTheDocument();
    expect(screen.getByText('เกิน 3 วัน')).toBeInTheDocument();
    expect(screen.getByText(/อนุมัติยอดผ่อนเมื่อ/)).toBeInTheDocument();
    // ช่องเครดิตใช้ขั้นสด ไม่ใช่ creditCheckStatus = NONE ("ยังไม่เคยตรวจ")
    expect(screen.getByText('ผ่านเต็ม')).toBeInTheDocument();
    expect(screen.queryByText('ยังไม่เคยตรวจ')).not.toBeInTheDocument();
    expect(screen.getByText(/เรียงตามค้างมากี่วัน มาก → น้อย/)).toBeInTheDocument();
  });

  it('แท็บผู้สนใจ: ไม่กรองเครดิตผ่าน = ไม่มีช่อง "ค้างมากี่วัน"', async () => {
    show('/customers?view=prospects');
    await screen.findByText('ผู้สนใจ หนึ่ง');
    expect(screen.queryByRole('columnheader', { name: /ค้างมากี่วัน/ })).not.toBeInTheDocument();
  });

  it('ลิงก์เก่า ?precheck= ไม่ถูกส่งต่อ (การ์ดเลิกอ่าน creditCheckStatus)', async () => {
    show('/customers?view=prospects&precheck=FULL_CHECK_PASSED');
    await screen.findByText('ผู้สนใจ หนึ่ง');
    expect(lastListParams().creditCheckStatus).toBeUndefined();
    expect(lastListParams().credit).toBeUndefined();
  });
```

(ค) แทน**หัว** `describe('ดรอปดาวน์ ผล pre-check', () => {` และ**เทสแรก**ข้างในด้วยโค้ดข้างล่าง — เทสที่สอง (`ยังเก็บ PRE_CHECK_PASSED ใน badge map`) และ `});` ปิดท้ายของ describe คงไว้:

```ts
describe('ดรอปดาวน์ ผลตรวจเครดิต', () => {
  it('ตัวเลือกตรงกับขั้นเครดิต และค่าของการ์ดเครดิตอยู่ในรายการ', async () => {
    const { PROSPECT_CREDIT_OPTIONS } = await import('../components/ProspectFilterBar');
    const { prospectKpiCards } = await import('../components/CustomerKpiCards');
    const values = PROSPECT_CREDIT_OPTIONS.map((option) => option.value);
    expect(values).toEqual(['CHECKING', 'APPROVED_WAITING']);
    for (const key of ['checkingCredit', 'creditApproved']) {
      const card = prospectKpiCards().find((spec) => spec.key === key);
      expect(values).toContain(card!.params.credit);
    }
  });
```

(ง) ฟังก์ชัน `prospect()` — เพิ่มค่าเริ่มต้น `creditStage: null, creditStageSince: null,` ต่อจาก `latestCreditScore: null,`

- [ ] **Step 2: รันให้ล้ม**

Run: `cd apps/web && npx vitest run src/pages/CustomersPage/__tests__/CustomersPage.test.tsx`
Expected: FAIL (ไม่พบ "เครดิตผ่าน รอทำสัญญา" ฯลฯ)

- [ ] **Step 3: ชนิด**

`types.ts` — เพิ่ม `CustomerCreditStage` ใน import และ re-export จาก `@installment/shared`; ใน `ProspectRow` ต่อจาก `latestCreditScore`:

```ts
  /** ขั้นเครดิตที่ API คำนวณสด (CRM ก้อน 1B) — null = ไม่มีขั้น หรือระบบสิทธิ์รายคนอ่านใบตรวจไม่ครบ */
  creditStage?: CustomerCreditStage | null;
  /** CHECKING = วันส่งใบตรวจ · APPROVED_WAITING = วันยืนยันยอดผ่อน */
  creditStageSince?: string | null;
```

แทน `ProspectTabSummary`:

```ts
export interface ProspectTabSummary {
  total: number;
  contacted7d: number;
  checkingCredit: number;
  creditApproved: number;
  silent30d: number;
  creditApprovedOverdue: number;
  /** เกณฑ์ "ค้างเกิน N วัน" จาก API — ห้ามตั้งเลขเอง */
  creditApprovedOverdueDays: number;
}
```

- [ ] **Step 4: ป้ายขั้นเครดิต**

สร้าง `components/creditStageLabels.ts`:

```ts
import type { CustomerCreditStage } from '@installment/shared';

/** คำบนการ์ด ดรอปดาวน์ และช่องเครดิต — คำเดียวกันทุกที่ */
export const CREDIT_STAGE_LABELS: Record<CustomerCreditStage, string> = {
  CHECKING: 'กำลังเช็คเครดิต',
  APPROVED_WAITING: 'เครดิตผ่าน รอทำสัญญา',
};
```

- [ ] **Step 5: hook**

`useCustomersQuery.ts`:
- import `CUSTOMER_CREDIT_STAGES` จาก `@installment/shared` · ลบ import `customerCreditStatusMap` (ไม่มีผู้ใช้แล้ว)
- `PROSPECT_FILTER_KEYS` → `['source', 'credit', 'tag', 'contacted', 'owner'] as const`
- `LEGACY_KEYS` → `['contractStatus', 'hasOverdue', 'precheck'] as const` พร้อมคอมเมนต์ต่อท้ายบรรทัดเดิม: `/** precheck = ตัวกรองผล pre-check เดิม (ก่อนก้อน 1B) — ไม่อ่านแล้ว ลบทิ้งเมื่อผู้ใช้แตะตัวกรอง */`
- แทน `const precheck = …` ด้วย:

```ts
  const credit = !isBuyers ? pick(searchParams.get('credit'), CUSTOMER_CREDIT_STAGES) : '';
```

- ใน `UseCustomersQueryResult` แทน `precheck: string;` ด้วย `credit: string;`
- `buildParams`: แทน `if (precheck) params.creditCheckStatus = precheck;` ด้วย `if (credit) params.credit = credit;` และใน dependency array แทน `precheck` ด้วย `credit`
- `hasActiveFilters`: แทน `precheck` ด้วย `credit`
- return: แทน `precheck,` ด้วย `credit,`

- [ ] **Step 6: การ์ด**

`CustomerKpiCards.tsx`:
- คอมเมนต์หัวไฟล์ ย่อหน้า `"ผ่าน pre-check" ยิง precheck=FULL_CHECK_PASSED …` แทนด้วย:

```ts
 * การ์ดเครดิตของแท็บผู้สนใจยิง `credit=` (ขั้นเครดิตที่ API คำนวณสดจากใบตรวจเครดิต — CRM ก้อน 1B)
 * ไม่ใช่ `precheck=` เดิม: `Customer.creditCheckStatus` ไม่ถูกเขียนจากผลวิเคราะห์ของ AI จึงนับขาด
```

- `KpiCardSpec` เพิ่ม:

```ts
  /** บรรทัดเล็กใต้ตัวเลข — ไม่มี = ไม่แสดง */
  note?: string;
```

- เพิ่มก่อน `export function customerKpiCards`:

```ts
function creditApprovedNote(summary?: ProspectTabSummary): string | undefined {
  const count = summary?.creditApprovedOverdue ?? 0;
  if (!summary || count <= 0) return undefined;
  return `ค้างเกิน ${summary.creditApprovedOverdueDays} วัน ${count.toLocaleString()} ราย`;
}
```

- ใน `prospectKpiCards` แทนการ์ด `all` `checkingCredit` `prechecked`:

```ts
    {
      key: 'all',
      label: 'ผู้สนใจทั้งหมด',
      tone: 'primary',
      value: summary?.total ?? 0,
      params: { contacted: '', credit: '', source: '' },
    },
```

```ts
    {
      key: 'checkingCredit',
      label: CREDIT_STAGE_LABELS.CHECKING,
      tone: 'warning',
      value: summary?.checkingCredit ?? 0,
      params: { credit: 'CHECKING' },
    },
    {
      key: 'creditApproved',
      label: CREDIT_STAGE_LABELS.APPROVED_WAITING,
      tone: 'info',
      value: summary?.creditApproved ?? 0,
      params: { credit: 'APPROVED_WAITING' },
      note: creditApprovedNote(summary),
    },
```

(import `CREDIT_STAGE_LABELS` จาก `./creditStageLabels`)

- ใน render ของการ์ด ต่อจาก `<span …>{card.value.toLocaleString()}</span>`:

```tsx
                  {card.note && (
                    <span className="mt-1 block text-2xs leading-snug text-warning-strong">
                      {card.note}
                    </span>
                  )}
```

- [ ] **Step 7: ดรอปดาวน์ผลตรวจเครดิต**

`ProspectFilterBar.tsx`:
- ลบ `UNREACHABLE_PRECHECK` · `PROSPECT_PRECHECK_OPTIONS` · import `customerCreditStatusMap`
- เพิ่ม:

```ts
import { CUSTOMER_CREDIT_STAGES } from '@installment/shared';
import { CREDIT_STAGE_LABELS } from './creditStageLabels';

/** ค่าเดียวกับการ์ดเครดิต — ดรอปดาวน์กับการ์ดต้องให้ผลเดียวกัน */
export const PROSPECT_CREDIT_OPTIONS: FilterOption[] = CUSTOMER_CREDIT_STAGES.map((value) => ({
  value,
  label: CREDIT_STAGE_LABELS[value],
}));
```

- props: `precheck` → `credit` (ทั้งชนิดและ destructure)
- แทน FilterSelect "ผล pre-check":

```tsx
        <FilterSelect
          ariaLabel="ผลตรวจเครดิต"
          placeholder="ทุกผลตรวจเครดิต"
          width={168}
          value={credit}
          onChange={(value) => setFilters({ credit: value })}
          groups={[{ options: PROSPECT_CREDIT_OPTIONS }]}
        />
```

- คอมเมนต์หัวไฟล์: `ผล pre-check 148` → `ผลตรวจเครดิต 168`

- [ ] **Step 8: ช่อง "ค้างมากี่วัน" + ช่องเครดิต**

`CustomerCells.tsx` — import `isOverdue, waitedDays, waitLabel` จาก `@/lib/credit-queue` แล้วเพิ่มต่อจาก `CreditCell`:

```tsx
// ─── ค้างมากี่วัน (เครดิตผ่าน รอทำสัญญา) ─────────────────────────────────────

/**
 * นับจากวันที่ผู้จัดการยืนยันยอดผ่อน · ป้ายเกินเกณฑ์ใช้ขอบเดียวกับตัวนับ "ค้างเกิน N วัน" ของ API
 * (ผ่านมาแล้วไม่น้อยกว่า N วัน) — เกณฑ์มาจาก `summary.creditApprovedOverdueDays` เสมอ
 */
export function CreditWaitingCell({
  since,
  overdueDays,
  now = new Date(),
}: {
  since: string | null;
  overdueDays: number;
  now?: Date;
}) {
  if (!since) return <Dash />;
  return (
    <span className="inline-flex min-w-0 flex-col items-start gap-0.5">
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className="tabular-nums">{waitLabel(waitedDays(since, now))}</span>
        {isOverdue(since, now, overdueDays) && (
          <Badge variant="warning" appearance="light" size="sm">
            เกิน {overdueDays} วัน
          </Badge>
        )}
      </span>
      <span className="text-2xs leading-snug text-muted-foreground">
        อนุมัติยอดผ่อนเมื่อ {formatDateShort(since)}
      </span>
    </span>
  );
}
```

`prospectColumns.tsx`:
- import `CreditWaitingCell` จาก `./CustomerCells` · `CREDIT_STAGE_LABELS` จาก `./creditStageLabels` · `type StatusConfig` จาก `@/lib/status-badges`
- เพิ่มก่อน `export interface ProspectColumnsParams`:

```ts
/** ช่องเครดิตใช้ขั้นสดก่อน — `creditCheckStatus` บนตัวลูกค้าไม่ถูกเขียนจากผลวิเคราะห์ของ AI */
const PROSPECT_CREDIT_MAP: Record<string, StatusConfig> = {
  ...customerCreditStatusMap,
  CHECKING: { variant: 'warning', appearance: 'light', label: CREDIT_STAGE_LABELS.CHECKING },
};

export function prospectCreditStatus(row: Pick<ProspectRow, 'creditStage' | 'creditCheckStatus'>): string {
  if (row.creditStage === 'APPROVED_WAITING') return 'FULL_CHECK_PASSED';
  if (row.creditStage === 'CHECKING') return 'CHECKING';
  return row.creditCheckStatus;
}
```

- `ProspectColumnsParams` เพิ่ม:

```ts
  /** ตัวกรอง credit=APPROVED_WAITING → แสดงช่อง "ค้างมากี่วัน" · null = ไม่แสดง */
  creditWaiting: { overdueDays: number } | null;
```

- destructure `creditWaiting` · คอลัมน์ `credit` แทน render:

```tsx
      render: (p) => (
        <CreditCell
          status={prospectCreditStatus(p)}
          score={p.latestCreditScore}
          map={PROSPECT_CREDIT_MAP}
        />
      ),
```

- ต่อจากคอลัมน์ `credit` (ก่อน `lastContact`):

```tsx
    ...(creditWaiting
      ? [
          {
            key: 'creditWaiting',
            label: 'ค้างมากี่วัน',
            width: '132px',
            sortable: false as const,
            render: (p: ProspectRow) => (
              <CreditWaitingCell
                since={p.creditStageSince ?? null}
                overdueDays={creditWaiting.overdueDays}
              />
            ),
          },
        ]
      : []),
```

- คอมเมนต์หัวไฟล์: เติมบรรทัด ` * กรอง credit=APPROVED_WAITING แล้วมีช่อง "ค้างมากี่วัน" เพิ่ม (API เรียงค้างนานก่อนให้เมื่อไม่ได้เลือกการเรียง)`

- [ ] **Step 9: หน้า**

`index.tsx`:
- import `type ProspectTabSummary` จาก `./types`
- ก่อน `const prospectColumns = useMemo(`:

```ts
  // เกณฑ์ "เกิน N วัน" มาจาก API เท่านั้น — ยังไม่มี summary = ยังไม่แสดงช่อง
  const creditOverdueDays = !isBuyers
    ? (summary as ProspectTabSummary | undefined)?.creditApprovedOverdueDays
    : undefined;
  const creditWaiting = useMemo(
    () =>
      q.credit === 'APPROVED_WAITING' && creditOverdueDays != null
        ? { overdueDays: creditOverdueDays }
        : null,
    [q.credit, creditOverdueDays],
  );
```

- `buildProspectColumns({ … })` เพิ่ม `creditWaiting,` และเพิ่ม `creditWaiting` ใน dependency array
- `activeKpiKey`: แทน `{ contacted: q.contacted, precheck: q.precheck, source: q.source }` ด้วย `{ contacted: q.contacted, credit: q.credit, source: q.source }` และใน dependency array แทน `q.precheck` ด้วย `q.credit`
- `sortLabel`: แทน `if (!sort) return null;` ด้วย

```ts
    // การเรียงเริ่มต้นที่ API ทำให้เมื่อไม่ได้เลือกเอง (customer-query.service.ts findAll)
    if (!sort) {
      if (!isBuyers && q.credit === 'APPROVED_WAITING') return 'เรียงตามค้างมากี่วัน มาก → น้อย';
      return null;
    }
```

และเพิ่ม `q.credit` ใน dependency array
- `<ProspectFilterBar … precheck={q.precheck} …>` → `credit={q.credit}`

- [ ] **Step 10: รันเทส**

Run: `cd apps/web && npx vitest run src/pages/CustomersPage`
Expected: PASS ทั้งโฟลเดอร์ · ถ้าเทสอื่นอ้าง `precheck`/`prechecked` (เช่น `useCustomersQuery.rapidWrites.test.tsx`) ให้แก้เป็น `credit`/`creditApproved` ตามความหมายเดิม

---

### Task 5: แท็บลูกค้า (เว็บ)

**Files:**
- Modify: `apps/web/src/pages/CustomersPage/types.ts`
- Modify: `apps/web/src/pages/CustomersPage/hooks/useCustomersQuery.ts`
- Modify: `apps/web/src/pages/CustomersPage/components/CustomerKpiCards.tsx`
- Modify: `apps/web/src/pages/CustomersPage/components/CustomerFilterBar.tsx`
- Modify: `apps/web/src/pages/CustomersPage/components/CustomerCells.tsx` (`WarrantyCell`)
- Modify: `apps/web/src/pages/CustomersPage/components/customerColumns.tsx` (คอลัมน์ `warranty`)
- Modify: `apps/web/src/pages/CustomersPage/index.tsx`
- Test: `apps/web/src/pages/CustomersPage/__tests__/CustomersPage.test.tsx`

**Interfaces:**
- Consumes: คำตอบของ Task 3 · `CUSTOMER_WARRANTY_FILTERS` `SHOP_WARRANTY_ENDING_DAYS` (shared)
- Produces: พารามิเตอร์ URL `?warranty=SHOP_ENDING` (ส่งต่อ API ชื่อเดียวกัน) · การ์ด `closed` · `WarrantyCell({ warranty, ending })`

- [ ] **Step 1: เทสที่ล้ม**

ใน `__tests__/CustomersPage.test.tsx`:

(ก) ใน `show()` แท็บลูกค้า เมื่อ `params.warranty === 'SHOP_ENDING'` ให้คืนแถวที่มีวันหมด — แทน `: [customer(), customerNoChat];` ด้วย:

```ts
            : params.warranty === 'SHOP_ENDING'
              ? [
                  customer({
                    shopWarrantyEnding: { endDate: '2026-11-30T05:00:00.000Z', daysLeft: 2 },
                  }),
                  customer({
                    id: 'c-late',
                    name: 'ลูกค้า ประกันอีกนาน',
                    shopWarrantyEnding: { endDate: '2026-12-09T05:00:00.000Z', daysLeft: 11 },
                  }),
                ]
              : [customer(), customerNoChat];
```

(ข) แทนเทส `'แท็บลูกค้า (6 ใบ): 3 คอลัมน์บนแท็บเล็ต แล้ว 6 คอลัมน์บนจอใหญ่'`:

```ts
  it('แท็บลูกค้า (7 ใบ): 4 คอลัมน์บนแท็บเล็ต แล้ว 7 คอลัมน์บนจอใหญ่', async () => {
    show();
    await screen.findByText('สมชาย ผ่อนดี');
    const group = screen.getByRole('group', { name: 'ตัวเลขสรุป' });
    expect(group).toHaveClass('grid-cols-2', 'md:grid-cols-4', 'lg:grid-cols-7');
    expect(group).not.toHaveClass('md:grid-cols-5');
  });
```

(ค) เพิ่ม:

```ts
  it('แท็บลูกค้า: การ์ดผ่อนหมดยิงตัวกรอง ปิดสัญญาแล้ว ที่มีอยู่', async () => {
    show();
    await screen.findByText('สมชาย ผ่อนดี');
    const kpis = within(screen.getByRole('group', { name: 'ตัวเลขสรุป' }));
    const card = kpis.getByRole('button', { name: /ผ่อนหมด/ });
    expect(within(card).getByText('7')).toBeInTheDocument();
    fireEvent.click(card);
    await waitFor(() =>
      expect(lastListParams()).toMatchObject({ purchase: 'INSTALLMENT', state: 'CLOSED' }),
    );
    expect(pressedKpiLabels()).toEqual(['ผ่อนหมด']);
  });

  it('แท็บลูกค้า: ตัวกรองประกันร้านใกล้หมด = ป้ายวันที่เหลือ (แดง ≤ 7 · เหลือง 8–14) + เรียงหมดใกล้ก่อน', async () => {
    show('/customers?zone=shop&warranty=SHOP_ENDING');
    expect(await screen.findByText('เหลือ 2 วัน')).toBeInTheDocument();
    expect(lastListParams().warranty).toBe('SHOP_ENDING');
    // Badge ไม่มี data-variant — สีของ variant="…" appearance="light" ออกเป็นคลาส (components/ui/badge.tsx compoundVariants)
    expect(screen.getByText('เหลือ 2 วัน')).toHaveClass('text-destructive');
    expect(screen.getByText('เหลือ 11 วัน')).toHaveClass('text-warning-strong');
    expect(screen.getByText(/เรียงตามประกันถึง ใกล้ → ไกล/)).toBeInTheDocument();
  });
```

- [ ] **Step 2: รันให้ล้ม**

Run: `cd apps/web && npx vitest run src/pages/CustomersPage/__tests__/CustomersPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: ชนิด**

`types.ts` — เพิ่ม:

```ts
/** วันหมดประกันร้านที่ใกล้สุดของคนนี้ — มีค่าเฉพาะเมื่อกรอง warranty=SHOP_ENDING (CRM ก้อน 1B) */
export interface CustomerShopWarrantyEnding {
  endDate: string;
  daysLeft: number;
}
```

`CustomerRow` ต่อจาก `warranty?:` — `shopWarrantyEnding?: CustomerShopWarrantyEnding | null;`
`CustomerTabSummary` ต่อจาก `fromChat: number;` — `closed: number;`

- [ ] **Step 4: hook**

`useCustomersQuery.ts`:
- import `CUSTOMER_WARRANTY_FILTERS` จาก `@installment/shared`
- `CUSTOMER_FILTER_KEYS` เพิ่ม `'warranty'`
- ต่อจาก `const tier = …`: `const warranty = isBuyers ? pick(searchParams.get('warranty'), CUSTOMER_WARRANTY_FILTERS) : '';`
- `UseCustomersQueryResult` ต่อจาก `tier: string;` — `warranty: string;`
- `buildParams` ใน `if (isBuyers)` ต่อจาก `if (tier) …` — `if (warranty) params.warranty = warranty;` · เพิ่ม `warranty` ใน dependency array
- `hasActiveFilters` ฝั่งลูกค้า เพิ่ม `|| warranty`
- return เพิ่ม `warranty,`

- [ ] **Step 5: การ์ดผ่อนหมด**

`CustomerKpiCards.tsx` ใน `customerKpiCards` ต่อจากการ์ด `overdue`:

```ts
    {
      key: 'closed',
      label: 'ผ่อนหมด',
      tone: 'success',
      value: summary?.closed ?? 0,
      // ถัง CLOSED เดียวกับตัวกรอง "ปิดสัญญาแล้ว" ของดรอปดาวน์การซื้อ
      params: { purchase: 'INSTALLMENT', state: 'CLOSED', fromChat: '' },
    },
```

และ grid:

```tsx
        // 7 ใบ = 4+3 บนแท็บเล็ต · 5 ใบ = แถวเดียวตั้งแต่แท็บเล็ต (md:grid-cols-3 จะตัดเป็น 3+2)
        cards.length === 7 ? 'md:grid-cols-4 lg:grid-cols-7' : 'md:grid-cols-5',
```

คอมเมนต์หัวไฟล์: `(ลูกค้า 6 ใบ · ผู้สนใจ 5 ใบ)` → `(ลูกค้า 7 ใบ · ผู้สนใจ 5 ใบ)`

- [ ] **Step 6: ตัวกรองประกัน**

`CustomerFilterBar.tsx`:
- import `SHOP_WARRANTY_ENDING_DAYS` จาก `@installment/shared`
- props เพิ่ม `warranty: string;` (ทั้งชนิดและ destructure)
- ต่อจาก FilterSelect "ซื้อล่าสุด":

```tsx
        <FilterSelect
          ariaLabel="ประกัน"
          placeholder="ทุกประกัน"
          width={168}
          value={warranty}
          onChange={(value) => setFilters({ warranty: value })}
          groups={[
            {
              options: [
                {
                  value: 'SHOP_ENDING',
                  label: `ประกันร้านเหลือไม่เกิน ${SHOP_WARRANTY_ENDING_DAYS} วัน`,
                },
              ],
            },
          ]}
        />
```

- grid `lg:grid-cols-5` → `lg:grid-cols-6` · คอมเมนต์หัวไฟล์เติม `· ประกัน 168`
- `index.tsx`: `<CustomerFilterBar … warranty={q.warranty} …>`

- [ ] **Step 7: ป้ายวันที่เหลือ**

`CustomerCells.tsx` แทน `WarrantyCell` ทั้งฟังก์ชัน:

```tsx
/**
 * กรองประกันร้านใกล้หมด (`ending` มีค่า) = วันหมดที่ใกล้สุด + ป้ายวันที่เหลือ
 * แดงเมื่อเหลือไม่เกิน 7 วัน · เหลือง 8–14 วัน (เจ้าของรับแบบ 2026-11-28) — ป้ายมีตัวเลขเสมอ ไม่บอกด้วยสีอย่างเดียว
 */
export function WarrantyCell({
  warranty,
  ending,
}: {
  warranty?: CustomerWarranty | null;
  ending?: CustomerShopWarrantyEnding | null;
}) {
  if (ending) {
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-[11px] text-muted-foreground">ร้าน</span>
          <span className="tabular-nums">{formatDateShort(ending.endDate)}</span>
        </span>
        <Badge variant={ending.daysLeft <= 7 ? 'destructive' : 'warning'} appearance="light" size="sm">
          {ending.daysLeft === 0 ? 'หมดวันนี้' : `เหลือ ${ending.daysLeft} วัน`}
        </Badge>
      </span>
    );
  }
  if (!warranty?.endDate) return <Dash />;
  const prefix = warranty.source === 'CENTER' ? 'ศูนย์' : warranty.source === 'SHOP' ? 'ร้าน' : '';
  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
      {prefix && <span className="text-[11px] text-muted-foreground">{prefix}</span>}
      <span className="tabular-nums">{formatDateShort(warranty.endDate)}</span>
    </span>
  );
}
```

(import `type CustomerShopWarrantyEnding` จาก `../types`)

`customerColumns.tsx` คอลัมน์ `warranty`: `render: (c) => <WarrantyCell warranty={c.warranty} ending={c.shopWarrantyEnding} />,`

- [ ] **Step 8: ป้ายสรุปการเรียง**

`index.tsx` ใน `sortLabel` (บล็อก `if (!sort)` จาก Task 4) เพิ่มก่อน `return null;`:

```ts
      if (isBuyers && q.warranty === 'SHOP_ENDING') return 'เรียงตามประกันถึง ใกล้ → ไกล';
```

และเพิ่ม `q.warranty` ใน dependency array

- [ ] **Step 9: รันเทส + ตรวจชนิด**

Run: `cd apps/web && npx vitest run src/pages/CustomersPage`
Expected: PASS

Run: `./tools/check-types.sh all`
Expected: 0 errors

---

### Task 6: ตรวจทาน · เทสรวม · บันทึก

**Files:**
- Modify: `docs/superpowers/plans/2026-11-28-crm-customers-page.md` (หัวข้อ "ทำแล้ว" ท้ายไฟล์)
- Modify: `docs/superpowers/specs/2026-11-28-customer-crm-design.md` (บรรทัดสถานะ)
- Modify: `C:\Users\what_\.claude\projects\d--BESTCHOICE-APP-BESTCHOICE\memory\project_customer_crm.md`

- [ ] **Step 1: เทสรวม**

```bash
npm run build --workspace=@installment/shared
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers src/modules/credit-check src/modules/employee-access
cd ../web && npx vitest run src/pages/CustomersPage src/pages/CreditChecksPage.test.tsx src/lib/credit-queue.test.ts
cd ../.. && ./tools/check-types.sh all
```

Expected: PASS ทั้งหมด · บันทึกจำนวนเทสที่ผ่าน

- [ ] **Step 2: ตรวจโค้ดด้วย subagent `code-reviewer`**

ส่งรายการไฟล์ที่แก้ทั้งหมดของแผนนี้ ให้ตรวจเฉพาะ: นิยามขั้นเครดิตตรงกับ 1A/1C · ระบบสิทธิ์รายคนไม่รั่ว (ขั้นเครดิต/วันหมดประกันของคนที่อ่านไม่ได้) · การ์ดกับตัวกรองใช้ชุดเดียวกัน · ข้อความไทยชี้หน้าจอที่มีจริง · token สี · แก้ Critical/Warning ก่อนไปต่อ

- [ ] **Step 3: จำนวนบน prod ก่อน deploy (อ่านอย่างเดียว — ส่งให้เจ้าของ/ผู้ดูแลรัน)**

```sql
-- ใบ FULL ที่ยังไม่จบ = แถวที่ GET /customers?view=prospects อ่านทุกครั้ง (ควรเป็นหลักร้อย)
SELECT count(*) FROM credit_checks
WHERE deleted_at IS NULL AND check_type = 'FULL'
  AND (status IN ('PENDING', 'MANUAL_REVIEW') OR (status = 'APPROVED' AND contract_id IS NULL));

-- ผลอนุมัติยอดผ่อนที่ยังใช้ได้ (การ์ด "เครดิตผ่าน รอทำสัญญา" ไม่เกินจำนวนนี้)
SELECT count(*) FROM credit_approvals
WHERE deleted_at IS NULL AND superseded_at IS NULL AND used_by_contract_id IS NULL;
```

- [ ] **Step 4: บันทึก**

- ท้ายไฟล์แผนนี้เพิ่มหัวข้อ `## ทำแล้ว (วันที่)` — สิ่งที่ต่างจากแผน · ผลรีวิว · สิ่งที่ยังไม่แก้ (อย่างน้อย: หัวข้อ "ยังเปิดอยู่" ข้างล่าง)
- สเปก: บรรทัดสถานะ เติม `1B-1 เสร็จ รอ commit`
- memory `project_customer_crm.md`: บรรทัด 1B → `1B-1 โค้ดเสร็จ (การ์ดเครดิตสด · ค้างมากี่วัน · ผ่อนหมด · ประกันร้านใกล้หมด) ยังไม่ commit · 1B-2 อัตราผ่านแต่ละช่วงยังไม่เขียนแผน`
- **ไม่ commit** — รายงานเจ้าของพร้อมลำดับ deploy (API ก่อนหรือพร้อมเว็บ)

---

## ยังเปิดอยู่ (รู้ตัวก่อนลงมือ — รายงานเจ้าของตอนจบ)

1. **ลูกค้าเก่าที่ขอผ่อนใหม่ไม่อยู่ในการ์ดของแท็บผู้สนใจ** — การ์ดนับในขอบเขตของแท็บ (ผู้สนใจ = ยังไม่เคยซื้อ) แต่ลูกค้าที่ผ่อนครบแล้วกลับมาเช็คเครดิตใหม่อยู่แท็บลูกค้า ⇒ ไม่ถูกนับ ทั้งที่งานติดตาม 1A สร้างงานให้คนกลุ่มนี้ (การ์ดกับงานจึงไม่เท่ากันได้) — ถามเจ้าของว่าจะเพิ่มการ์ดสองใบนี้ในแท็บลูกค้าด้วยหรือไม่ (ไม่อยู่ในแบบที่อนุมัติ)
2. **การ์ด "กำลังเช็คเครดิต" ไม่เท่ากับการ์ด "รอตรวจ" ของหน้า `/credit-checks`** — หน้านั้นนับ **ใบ** (ใบ `MANUAL_REVIEW` ทุกใบ รวมใบเก่า/ใบเบื้องต้น/ลูกค้าติดป้ายหลุด + กลุ่มรอยืนยัน) ส่วนหน้านี้นับ **คน** ตามใบล่าสุด — ตั้งใจ บอกเจ้าของ
3. **ช่องเครดิตของแถวที่กำลังเช็ค** แสดง "กำลังเช็คเครดิต" รวมทั้งรอผลวิเคราะห์ / รอผู้จัดการตรวจ / รอยืนยันยอดผ่อน — ไม่แยกสามแบบ (หน้า `/credit-checks` แยกให้แล้ว)
4. **ตัวกรองผล pre-check เดิม (`?precheck=`) หายจากหน้าเว็บ** — API ยังรับ `creditCheckStatus` สำหรับลิงก์/ผู้เรียกเก่า · ตัวเลือก "ไม่ผ่าน" / "ยังไม่เคยตรวจ" เดิมไม่มีในดรอปดาวน์ใหม่ (ไม่อยู่ในแบบ) — ถามเจ้าของถ้าต้องการกลับมา
5. **คำนวณขั้นเครดิตทุกคำขอของแท็บผู้สนใจ** — ~~อ่านใบ FULL ที่ยังไม่จบทั้งระบบ~~ (แก้ระหว่างทำ: อ่านเฉพาะลูกค้าในขอบเขตของคำขอ `scopedWhere` ⇒ SQL ขั้นที่ 3 ของ Task 6 เป็นเพดานบน) · โตเกินหลักพันแล้วค่อยทำแคช
6. **ระบบสิทธิ์รายคน**: ใบตรวจเครดิตที่ไม่ผูกสัญญาหรือห้องแชท (ส่งจากหน้า `/credit-checks` ตรง) อ่านไม่ได้ในระบบนี้ ⇒ ลูกค้ากลุ่มนั้นไม่มีขั้นเครดิตเมื่อเปิดด้วยสิทธิ์รายคน (พฤติกรรมเดียวกับ `creditCheckStatus` เดิม)
7. **"เกิน 3 วัน" นับเมื่อผ่านมาครบ 3 วัน** (ขอบเดียวกับงานติดตาม 1A และคิว 1C `รอเกิน N วัน`) — แถวที่ผ่านมา 3 วันพอดีมีป้าย "เกิน 3 วัน"
8. **แถวที่ไม่มีขั้นเครดิตสดยังใช้คอลัมน์เดิม `creditCheckStatus`** (ตามแผน) — ใบล่าสุดที่ AI ปฏิเสธหลังเคยตั้งผ่านด้วยมือยังขึ้น "ผ่านเต็ม"/"รอผู้จัดการตรวจ" · ลูกค้าที่ติดป้ายหลุดขึ้นตามคอลัมน์ · ไม่ถดถอยจากเดิม · ทำต่อได้โดยให้ API ส่งสถานะใบ FULL ล่าสุดของแถวที่ไม่มีขั้น
9. **`?credit=` ทำให้ตัวเลข "ซื้อกับเราแล้ว N ราย" บนหัวหน้าเป็น 0** — ขั้นเครดิตโหลดเฉพาะแท็บผู้สนใจ (ตัวกรอง pre-check เดิมนับลูกค้าที่ซื้อแล้วด้วย) · เกี่ยวกับข้อ 1
10. **ตัวกรองประกันใกล้หมดไม่ผูกกับตัวกรองสาขา** — `branchId=A&warranty=SHOP_ENDING` ได้ลูกค้าที่เครื่องใกล้หมดประกันขายจากสาขา B ได้ และป้ายแสดงวันของเครื่องนั้น (ต่างจากตัวกรอง "การซื้อ" ที่ผูกสัญญา/ใบขายเดียวกัน)
11. **1B-1 ใช้โค้ด 1A/1C ที่ยังไม่ commit** (`crm-followup/*` · `credit-queue.ts` · `latest-full-check.ts`) ⇒ commit สามก้อนพร้อมกัน หรือ 1A/1C ก่อน
12. **CI ไม่บังคับ API ก่อนเว็บ** (`deploy-web` รอแค่ `lint-and-test` + `build-web`) — เว็บใหม่ + API เก่า: `credit`/`warranty` ถูก whitelist ตัดทิ้ง ⇒ ตัวกรองสองตัวแสดงรายการไม่กรองช่วงสั้น ๆ · การ์ด "ผ่อนหมด"/ค้างเกิน N วันเป็น 0 · ให้ deploy API ก่อน (workflow_dispatch) หรือยอมรับช่วงนั้น
13. **เทสระบบสิทธิ์รายคน `access-party-queries.integration.spec.ts` ยังไม่เคยรัน** — ต้องใช้ฐานผ่าน unix socket (`tools/test-employee-access-party-queries.sh`) เครื่อง Windows รันไม่ได้ และ CI ไม่รัน · ผู้ตรวจประเมินจำนวนการอ่านเครดิต :1337 ราว 4/6 · กรณี partial ราว 5/6 (อยู่ในเพดานแต่เฉียด) · แท็บลูกค้าอ่าน SystemConfig เพิ่มหนึ่งครั้ง (`crm_shop_warranty_ending_days`) · **ต้องรันบน Mac ก่อน merge**
14. **ป้ายสีของประกันเมื่อเจ้าของตั้งเกณฑ์เกิน 14 วัน** — แดง ≤ 7 วันคงตายตัว เหลืองครอบ 8 ถึงเกณฑ์ · ยังไม่มีแถว SystemConfig (ใช้ 14 จนกว่าเจ้าของตั้ง) และไม่มีหน้าตั้งค่า (แก้ที่ฐานข้อมูลเหมือน `crm_credit_approved_followup_days`)

## ทำแล้ว (2026-11-29)

ทำตามแผน Task 1–5 ด้วย subagent ทีละงาน + ตรวจทานทุกงาน (ผ่านทุกงาน) + ตรวจรอบสุดท้ายทั้งแผน · **ยังไม่ commit**

**ต่างจากแผน**
- Task 2: โหลดขั้นเครดิต**หลัง**บล็อกระบบสิทธิ์รายคน · เฉพาะเมื่อไม่มีระบบสิทธิ์หรือ `plan.creditAuthorityComplete()` · จำกัดด้วย `loadCreditStages(db, scopedWhere)` · ตัวกรอง `credit` ต่อท้าย `filterBaseWhere`/`scopedWhere` หลังบล็อกนั้น — แผน Step 5 ให้อ่านทั้งระบบก่อนบล็อก ซึ่งขัดกับ Step 8 ที่ปักจำนวนการอ่านของเทสระบบสิทธิ์ (ผู้ตรวจรอบสุดท้าย: ดีกว่าแผน ไม่พบทางรั่ว)
- Task 3: ตัวกรองประกันอยู่ใน `filterAnd` หลัง `if (owner)`
- หลังตรวจรอบสุดท้าย:
  - เกณฑ์ "ประกันร้านเหลือไม่เกิน N วัน" เป็น SystemConfig `crm_shop_warranty_ending_days` (1–90 · ไม่มี/ผิดรูป/นอกช่วง = 14) ตามสเปก "เกณฑ์วันเก็บเป็นค่าตั้งของระบบ" · อ่านครั้งเดียวต่อคำขอเฉพาะแท็บลูกค้า · ส่งกลับเป็น `summary.shopWarrantyEndingDays` (ระบบสิทธิ์รายคนไม่ตั้งเป็น null) · ป้ายดรอปดาวน์อ่านจาก summary
  - ไฟล์ Excel: ช่องเครดิตของผู้สนใจใช้ขั้นสดชุดเดียวกับตาราง (`prospectCreditStatus` + `PROSPECT_CREDIT_MAP` ย้ายไป `creditStageLabels.ts`) · ช่องประกันใช้วันที่ใกล้หมดที่สุดเมื่อมี (`shopWarrantyEnding`) — เดิมขัดกับจอ
  - คอมเมนต์อ้างอิงข้ามไฟล์ระหว่าง `classifyCreditStage` กับกลุ่มรอยืนยันของ `credit-queue.ts` (สองนิยามต้องเท่ากัน)

**ผลรีวิวรอบสุดท้าย** — "แก้แล้วรวมได้": ไม่มี Critical · Important 3 ข้อ: Excel ขัดกับจอ (แก้แล้ว) · เกณฑ์ประกันตายตัว (แก้แล้ว) · เทสระบบสิทธิ์รายคนยังไม่เคยรัน (ข้อ 13 — ต้องรันบน Mac) · Minor ที่เหลือบันทึกไว้ในข้อ 8–12

**เทส** (เครื่อง Windows · Docker `installment-postgres` · ฐาน `crm_followup_test`) — รอบสุดท้ายหลังแก้: API unit `src/modules/customers` + `credit-check` + `employee-access` 642/647 (60/62 ชุด) — สองชุดที่ล้มไม่ใช่ไฟล์ของแผนนี้ และหมดเวลาเพราะเครื่องรันหนัก (`customers.finance-line-unlink.http.spec.ts` 1,025 วินาที · `customer-document-file.spec.ts`) รันเดี่ยวผ่าน 10/10 · เทส DB 5/5 · API tsc ผ่าน · เว็บ vitest 7 ไฟล์ 113 เทส · เว็บ tsc ผ่าน · `access-party-queries.integration.spec.ts` ยังไม่ได้รัน (ข้อ 13)

**ลำดับ deploy:** API ก่อนหรือพร้อมเว็บ (ข้อ 12) · commit พร้อม 1A/1C (ข้อ 11)
