# ตาราง "อัตราผ่านแต่ละช่วง" หน้า "ลูกค้า" (CRM ก้อน 1B-2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เพิ่มตาราง "อัตราผ่านแต่ละช่วง" บนแท็บผู้สนใจของหน้า `/customers` ตามแบบที่เจ้าของอนุมัติ (artifact `4z19khVVWrQ6j1DLHWpheR` กระดาน `CustomersProspects` จุด 3) ตารางแสดงลูกค้าที่เช็คเครดิตครั้งแรกในช่วงที่เลือก แล้วไล่ต่อว่าได้ยืนยันยอดผ่อนและทำสัญญาแล้วกี่คน คิดเป็นกี่เปอร์เซ็นต์ และใช้เวลาเฉลี่ยกี่วัน แยกตามที่มา

**Architecture:**
- **API:** endpoint ใหม่ `GET /customers/credit-funnel?period=30d|90d|year` หากลุ่มลูกค้า (cohort) จากใบตรวจเครดิต FULL ใบแรกของแต่ละคนด้วย `groupBy` ตัวเดียว แล้วอ่านผลอนุมัติยอดผ่อน สัญญา และที่มาของคนกลุ่มนั้น จากนั้นสรุปในหน่วยความจำ
- **ที่มา:** ใช้ฟังก์ชัน `deriveSource` ตัวเดียวกับคอลัมน์ "ที่มา" ของแถว ซึ่งย้ายไปไฟล์ของตัวเอง
- **ระบบสิทธิ์รายคน:** route นี้ไม่มีตัวกำหนดขอบเขตข้อมูล ⇒ พนักงานในระบบสิทธิ์รายคนที่ไม่ใช่เจ้าของได้ 403 และหน้าเว็บซ่อนทั้งส่วน
- **เว็บ:** คอมโพเนนต์ใหม่หนึ่งตัววางใต้การ์ดของแท็บผู้สนใจ ช่วงเวลาเก็บเป็น state ในคอมโพเนนต์

**Tech Stack:** NestJS + Prisma (`apps/api`) · React 18 + React Query + Vitest (`apps/web`) · `packages/shared` · Jest (API)

**สเปก:** `docs/superpowers/specs/2026-11-28-customer-crm-design.md` ก้อน 1 แถว "อัตราผ่านช่วง" · แผนข้างเคียง 1B-1 `2026-11-28-crm-customers-page.md` (ทำแล้ว ยังไม่ commit)

## Global Constraints

- **ห้าม commit / push / deploy / PR** จนกว่าเจ้าของสั่งตรง ๆ (คำสั่งเจ้าของ 2026-09-05) — ขั้น "Commit" ของ writing-plans ถูกตัดออกจากทุกงานในแผนนี้
- ทำงานบน working tree ร่วม (branch `main`) — **ห้ามแตะไฟล์ที่ session อื่นแก้ค้าง**: `apps/web/src/pages/ProductCreatePage/**`, `docs/reports/2026-11-27-web-shop-seo-audit-handoff.md`, แผน/สเปก price-master และ gfin · ห้ามใช้คำสั่ง git ที่เปลี่ยน working tree/index (add, stash, checkout, reset, restore)
- ห้ามแตะการเชื่อม/ล็อคเครื่อง MDM
- **คำตัดสินเจ้าของ 2026-11-29:**
  - แยกตาม **ที่มาอย่างเดียว** — ตัดปุ่ม "สาขา" ในแบบออก (ใบตรวจเครดิตไม่มีช่องสาขา)
  - **ไม่ทำ**การกดชื่อที่มาเพื่อดูรายชื่อ — ตัดประโยค "· กดชื่อที่มาเพื่อดูรายชื่อ" ออกจากหมายเหตุใต้ตาราง
- "เครดิตผ่าน" = **ผู้จัดการยืนยันยอดผ่อนแล้ว** (มี `CreditApproval`) — ไม่ใช่ `CreditCheck.status = APPROVED` ที่ AI ตั้งเองได้ (คำตัดสินเจ้าของ 2026-11-28 กติกาเดียวกับ 1A/1C/1B-1)
- สิทธิ์ตาม role เท่ากับ `GET /customers`: `OWNER` `BRANCH_MANAGER` `FINANCE_MANAGER` `ACCOUNTANT` `SALES`
- UI ภาษาไทย · ใช้ token สีเท่านั้น (ห้าม hex / `text-gray-*` / `bg-white`) · `leading-snug` กับข้อความไทย · ตัวเลือกแบบ native ใช้ `NativeSelect` เท่านั้น (เทส `native-select.inventory.test.ts` บังคับ)
- ข้อความ error ภาษาไทย ชี้เฉพาะหน้าจอที่มีจริง
- API ต้อง deploy ก่อนหรือพร้อมเว็บ — เว็บใหม่บน API เก่าได้ 404 และหน้าเว็บซ่อนส่วนนี้
- route ใหม่ต้องมีรายการใน `apps/api/src/modules/employee-access/access-policy.manifest.json` — ไม่มี = `AccessPolicyGuard` ปฏิเสธทุกคน (`UNCLASSIFIED`)
- รัน jest ของ API บนเครื่องนี้: `NODE_OPTIONS=--max-old-space-size=8192` · API อ่าน `@installment/shared` จาก `dist` ⇒ ต้อง `npm run build --workspace=@installment/shared` ทุกครั้งที่แก้ shared ก่อนรัน jest
- ฐานทดสอบ DB spec: `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public"` (Docker `installment-postgres` — ถ้า Docker ไม่ได้เปิด ให้เปิด Docker Desktop แล้ว `docker start installment-postgres`)

## นิยามที่ใช้ทั้งแผน

**ช่วงเวลา** (ปฏิทินไทย · `asOf` = ตอนนี้):

| `period` | ป้าย | เริ่ม (`since`) |
|---|---|---|
| `30d` (ค่าเริ่ม) | 30 วันล่าสุด | 00:00 น. ของ 29 วันก่อนวันนี้ |
| `90d` | 90 วันล่าสุด | 00:00 น. ของ 89 วันก่อนวันนี้ |
| `year` | ปีนี้ | 00:00 น. วันที่ 1 มกราคมของปีนี้ |

**ลูกค้าในตาราง:**
- **เงื่อนไขเข้า:** ลูกค้าที่ไม่ถูกลบ และใบตรวจเครดิต FULL **ใบแรก**ของเขา (ไม่ถูกลบ · ทุกสถานะ · ใบ PRE ไม่นับ) สร้างใน [`since`, `asOf`]
- **นับทุกคน** ทั้งลูกค้าที่ซื้อแล้ว (อยู่แท็บลูกค้า) และลูกค้าที่ติดป้ายหลุด ตามคำในแบบ "ทุกช่องทาง"
- **ไม่นับ:** ลูกค้าที่เคยส่งใบ FULL ก่อนช่วง แม้มีใบใหม่ในช่วง

| ช่วง | นับเมื่อ | วันที่ของช่วง |
|---|---|---|
| เช็คเครดิต | อยู่ในกลุ่ม | `checkedAt` = วันที่ของใบ FULL ใบแรก |
| เครดิตผ่าน (ยืนยันยอดผ่อนแล้ว) | มี `CreditApproval` ไม่ถูกลบ ที่สร้าง ≥ `checkedAt` (นับรวมผลอนุมัติที่ภายหลังถูกแทนหรือถูกใช้แล้ว) | `approvedAt` = ผลอนุมัติใบแรกนับจาก `checkedAt` |
| ทำสัญญาแล้ว | ผ่านช่วงก่อนหน้าแล้ว **และ**มีสัญญาไม่ถูกลบ สถานะไม่ใช่ `DRAFT`/`CANCELED` ที่สร้าง ≥ `approvedAt` | `contractedAt` = `createdAt` ของสัญญาใบแรกนับจาก `approvedAt` (ตาราง contracts ไม่มีคอลัมน์วันเปิดใช้) |

**ตัวเลขในตาราง:**
- **เปอร์เซ็นต์ (คำนวณที่เว็บ ปัดเป็นจำนวนเต็ม):**
  - เครดิตผ่าน ÷ เช็คเครดิต
  - ทำสัญญา ÷ เครดิตผ่าน
  - ทำสัญญา ÷ เช็คเครดิต
  - ตัวหารเป็น 0 = "—"
- **วันเฉลี่ย (คำนวณที่ API):** ค่าเฉลี่ยของระยะเวลาจริง (มิลลิวินาที ÷ 86,400,000) ปัดทศนิยม 1 ตำแหน่ง
  - "เช็คถึงผ่าน" เฉลี่ยจากคนที่ผ่าน
  - "ผ่านถึงสัญญา" กับ "เช็คถึงสัญญา" เฉลี่ยจากคนที่ทำสัญญา
  - ไม่มีคนในกลุ่ม = `null` แสดง "—"
- **ที่มา:** คือ `deriveSource(acquisitionSource, ช่องทางของห้องแชทที่คุยล่าสุด, referredById)` ตัวเดียวกับคอลัมน์ "ที่มา" ของแถว
  - ห้องแชทที่คุยล่าสุด = ห้องที่ไม่ถูกลบ เรียง `lastMessageAt desc, id asc` (ลำดับเดียวกับ `CustomerChatRoomsService.forCustomers`)
  - ตารางเรียงแถวตามจำนวน "เช็คเครดิต" มากไปน้อย ถ้าเท่ากันเรียงตามลำดับใน `PROSPECT_SOURCES`
  - แสดงเฉพาะที่มาที่มีคน

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| `packages/shared/src/credit-funnel.ts` (ใหม่) | `CREDIT_FUNNEL_PERIODS` · ชนิดของคำตอบ |
| `packages/shared/src/index.ts` | export ไฟล์ใหม่ |
| `apps/api/src/modules/customers/services/customer-source.ts` (ใหม่) | `deriveSource` — ย้ายมาจาก `customer-query.service.ts` |
| `apps/api/src/modules/customers/services/customer-credit-funnel.ts` (ใหม่) | ช่วงเวลา · อ่านกลุ่มลูกค้า · สรุปตัวเลข |
| `apps/api/src/modules/customers/services/customer-analytics.service.ts` | `getCreditFunnel` (ไม่เพิ่ม dependency ใน constructor) |
| `apps/api/src/modules/customers/customers.service.ts` | ทางผ่าน `getCreditFunnel` |
| `apps/api/src/modules/customers/dto/credit-funnel-query.dto.ts` (ใหม่) | ตรวจ `period` |
| `apps/api/src/modules/customers/customers.controller.ts` | `GET /customers/credit-funnel` (วางก่อน `@Get(':id')`) |
| `apps/api/src/modules/employee-access/access-policy.manifest.json` | รายการของ route ใหม่ |
| `apps/web/src/pages/CustomersPage/components/creditFunnelFormat.ts` (ใหม่) | ป้ายช่วงเวลา · เปอร์เซ็นต์ · วัน |
| `apps/web/src/pages/CustomersPage/components/CreditFunnelPanel.tsx` (ใหม่) | ส่วน "อัตราผ่านแต่ละช่วง" |
| `apps/web/src/pages/CustomersPage/index.tsx` | วางส่วนใหม่ใต้การ์ดของแท็บผู้สนใจ |

---

### Task 1: ตัวคำนวณอัตราผ่าน + endpoint (API)

**Files:**
- Create: `packages/shared/src/credit-funnel.ts`
- Modify: `packages/shared/src/index.ts`
- Create: `apps/api/src/modules/customers/services/customer-source.ts`
- Create: `apps/api/src/modules/customers/services/customer-source.spec.ts`
- Modify: `apps/api/src/modules/customers/services/customer-query.service.ts` (ลบ `deriveSource` เดิม ~บรรทัด 306–317 แล้ว import จาก `./customer-source`)
- Create: `apps/api/src/modules/customers/services/customer-credit-funnel.ts`
- Create: `apps/api/src/modules/customers/services/customer-credit-funnel.spec.ts`
- Create: `apps/api/src/modules/customers/services/customer-credit-funnel.db.spec.ts`
- Modify: `apps/api/src/modules/customers/services/customer-analytics.service.ts`
- Create: `apps/api/src/modules/customers/services/customer-analytics.credit-funnel.spec.ts`
- Modify: `apps/api/src/modules/customers/customers.service.ts`
- Create: `apps/api/src/modules/customers/dto/credit-funnel-query.dto.ts`
- Create: `apps/api/src/modules/customers/dto/credit-funnel-query.dto.spec.ts`
- Modify: `apps/api/src/modules/customers/customers.controller.ts`
- Modify: `apps/api/src/modules/customers/customers.controller.spec.ts`
- Modify: `apps/api/src/modules/employee-access/access-policy.manifest.json`

**Interfaces:**
- Produces (shared — Task 2 ใช้):
  ```ts
  export const CREDIT_FUNNEL_PERIODS = ['30d', '90d', 'year'] as const;
  export type CreditFunnelPeriod = (typeof CREDIT_FUNNEL_PERIODS)[number];
  export const CREDIT_FUNNEL_DEFAULT_PERIOD: CreditFunnelPeriod;
  export interface CreditFunnelCounts { checked; approved; contracted; avgDaysCheckToApproved; avgDaysApprovedToContract; avgDaysCheckToContract }
  export interface CreditFunnelSourceRow extends CreditFunnelCounts { source: ProspectSource }
  export interface CreditFunnelResponse { period; since: string; asOf: string; total: CreditFunnelCounts; bySource: CreditFunnelSourceRow[] }
  ```
- Produces (HTTP): `GET /customers/credit-funnel?period=30d|90d|year` → `CreditFunnelResponse` (ไม่ส่ง `period` = `30d`) · ค่าอื่น = 400 "ช่วงเวลาไม่ถูกต้อง (30d, 90d หรือ year)"

- [ ] **Step 1: ชนิดใน shared**

`packages/shared/src/credit-funnel.ts`:

```ts
import type { ProspectSource } from './customer-sort';

/** ช่วงเวลาของตาราง "อัตราผ่านแต่ละช่วง" (หน้า "ลูกค้า" แท็บผู้สนใจ — CRM ก้อน 1B-2) */
export const CREDIT_FUNNEL_PERIODS = ['30d', '90d', 'year'] as const;
export type CreditFunnelPeriod = (typeof CREDIT_FUNNEL_PERIODS)[number];
export const CREDIT_FUNNEL_DEFAULT_PERIOD: CreditFunnelPeriod = '30d';

/** ตัวเลขของหนึ่งแถว — วันเฉลี่ยปัดทศนิยม 1 ตำแหน่ง · null = ยังไม่มีคนในช่วงนั้น */
export interface CreditFunnelCounts {
  /** ลูกค้าที่ใบตรวจเครดิต FULL ใบแรกอยู่ในช่วงที่เลือก */
  checked: number;
  /** ในกลุ่มนั้น มีผลยืนยันยอดผ่อน (CreditApproval) หลังเช็คครั้งแรก */
  approved: number;
  /** ในกลุ่มที่ผ่าน มีสัญญาที่ไม่ใช่ร่าง/ยกเลิก หลังวันยืนยันยอดผ่อน */
  contracted: number;
  avgDaysCheckToApproved: number | null;
  avgDaysApprovedToContract: number | null;
  avgDaysCheckToContract: number | null;
}

export interface CreditFunnelSourceRow extends CreditFunnelCounts {
  source: ProspectSource;
}

export interface CreditFunnelResponse {
  period: CreditFunnelPeriod;
  /** ISO — 00:00 น. เวลาไทยของวันแรกในช่วง */
  since: string;
  /** ISO — เวลาที่คำนวณ */
  asOf: string;
  total: CreditFunnelCounts;
  /** เรียงตาม checked มากไปน้อย · เฉพาะที่มาที่มีคน */
  bySource: CreditFunnelSourceRow[];
}
```

`packages/shared/src/index.ts` เพิ่มต่อจาก `export * from './customer-sort';`:

```ts
export * from './credit-funnel';
```

Run: `npm run build --workspace=@installment/shared`
Expected: exit 0

- [ ] **Step 2: เทส `deriveSource` (ล้มก่อน)**

`apps/api/src/modules/customers/services/customer-source.spec.ts`:

```ts
import { deriveSource } from './customer-source';

describe('deriveSource — ที่มาของลูกค้า (คอลัมน์ "ที่มา" และตารางอัตราผ่าน)', () => {
  it('บอทขายมาก่อนทุกอย่าง', () => {
    expect(deriveSource('AI_CHAT_FACEBOOK', 'LINE_FINANCE', 'r1')).toBe('BOT');
  });
  it('ช่องทางแชทที่บันทึกตอนได้ลูกค้ามาก่อนห้องที่คุยล่าสุด', () => {
    expect(deriveSource('CHAT_FACEBOOK', 'LINE_SHOP', null)).toBe('FACEBOOK');
  });
  it('ไม่มีที่มาจากแชท ใช้ห้องที่คุยล่าสุด', () => {
    expect(deriveSource(null, 'LINE_SHOP', 'r1')).toBe('LINE');
  });
  it('ไม่มีแชท มีคนแนะนำ = คนแนะนำ', () => {
    expect(deriveSource(null, null, 'r1')).toBe('REFERRAL');
  });
  it('ไม่มีอะไรเลย = หน้าร้าน', () => {
    expect(deriveSource(null, null, null)).toBe('WALK_IN');
  });
});
```

(`CHAT_SOURCE_PREFIX` ใน `packages/shared/src/customer-sort.ts` = `'CHAT_'` — ตรวจแล้ว 29 พ.ย.)

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-source.spec.ts`
Expected: FAIL — `Cannot find module './customer-source'`

- [ ] **Step 3: ย้าย `deriveSource`**

`apps/api/src/modules/customers/services/customer-source.ts`:

```ts
import { chatLogoOf, chatSourceChannel, type ProspectSource } from '@installment/shared';

/**
 * ที่มาของลูกค้า — นิยามที่เดียว ใช้ทั้งคอลัมน์ "ที่มา" ของหน้า "ลูกค้า" และแถวของตาราง
 * "อัตราผ่านแต่ละช่วง" (CRM ก้อน 1B-2) ⇒ ลูกค้าคนเดียวกันอยู่แถวเดียวกันทั้งสองที่
 *
 * @param newestChannel ช่องทางของห้องแชทที่คุยล่าสุด (ไม่ถูกลบ · `lastMessageAt desc, id asc`)
 */
export function deriveSource(
  acquisitionSource: string | null,
  newestChannel: string | null,
  referredById: string | null,
): ProspectSource {
  if (acquisitionSource?.startsWith('AI_CHAT')) return 'BOT';
  const chatChannel = chatSourceChannel(acquisitionSource);
  if (chatChannel) return chatLogoOf(chatChannel);
  if (newestChannel) return chatLogoOf(newestChannel);
  if (referredById) return 'REFERRAL';
  return 'WALK_IN';
}
```

`customer-query.service.ts`:
- ลบฟังก์ชัน `deriveSource` เดิม (บรรทัด ~306–317) ทั้งก้อน
- เพิ่ม `import { deriveSource } from './customer-source';` ในกลุ่ม import ของ `./`
- ถ้า `chatSourceChannel` ไม่ถูกใช้ที่อื่นในไฟล์แล้ว ให้ลบออกจาก import ของ `@installment/shared` ด้วย ทำแบบเดียวกันกับ `chatLogoOf` (ตรวจด้วย grep ก่อนลบ)
- พฤติกรรมของไฟล์ต้องเหมือนเดิมทุกอย่าง

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-source.spec.ts src/modules/customers/services/customer-query-view.spec.ts`
Expected: PASS ทั้งสองไฟล์

- [ ] **Step 4: เทสตัวคำนวณ (ล้มก่อน)**

`apps/api/src/modules/customers/services/customer-credit-funnel.spec.ts`:

```ts
import {
  buildCreditFunnel,
  creditFunnelSince,
  loadCreditFunnelEntries,
  summarizeCreditFunnel,
  type CreditFunnelEntry,
} from './customer-credit-funnel';

const DAY = 86_400_000;
// 29 พ.ย. 2026 10:00 น. เวลาไทย
const AS_OF = new Date('2026-11-29T03:00:00.000Z');
const at = (iso: string) => new Date(iso);

function entry(partial: Partial<CreditFunnelEntry> & { checkedAt: Date }): CreditFunnelEntry {
  return {
    customerId: partial.customerId ?? `c-${Math.random()}`,
    source: partial.source ?? 'WALK_IN',
    checkedAt: partial.checkedAt,
    approvedAt: partial.approvedAt ?? null,
    contractedAt: partial.contractedAt ?? null,
  };
}

describe('creditFunnelSince — วันเริ่มของช่วง (ปฏิทินไทย)', () => {
  it('30 วันล่าสุด = 00:00 น. ของ 29 วันก่อนวันนี้', () => {
    // 31 ต.ค. 2026 00:00 น. เวลาไทย = 30 ต.ค. 17:00 UTC
    expect(creditFunnelSince('30d', AS_OF).toISOString()).toBe('2026-10-30T17:00:00.000Z');
  });
  it('90 วันล่าสุด = 00:00 น. ของ 89 วันก่อนวันนี้', () => {
    // 1 ก.ย. 2026 00:00 น. เวลาไทย
    expect(creditFunnelSince('90d', AS_OF).toISOString()).toBe('2026-08-31T17:00:00.000Z');
  });
  it('ปีนี้ = 1 ม.ค. ของปีตามเวลาไทย', () => {
    expect(creditFunnelSince('year', AS_OF).toISOString()).toBe('2025-12-31T17:00:00.000Z');
    // 1 ม.ค. 2027 00:30 น. เวลาไทย ยังเป็นปี 2026 ตาม UTC แต่ต้องได้ปี 2027
    expect(creditFunnelSince('year', at('2026-12-31T17:30:00.000Z')).toISOString()).toBe(
      '2026-12-31T17:00:00.000Z',
    );
  });
});

describe('summarizeCreditFunnel', () => {
  it('ว่าง = ศูนย์และ null', () => {
    expect(summarizeCreditFunnel([])).toEqual({
      checked: 0,
      approved: 0,
      contracted: 0,
      avgDaysCheckToApproved: null,
      avgDaysApprovedToContract: null,
      avgDaysCheckToContract: null,
    });
  });

  it('นับเป็นชั้น และเฉลี่ยวันจากคนในชั้นนั้นเท่านั้น ปัดทศนิยม 1 ตำแหน่ง', () => {
    const c = at('2026-11-01T03:00:00.000Z');
    const result = summarizeCreditFunnel([
      // ผ่านใน 1 วัน ทำสัญญาอีก 2 วัน
      entry({ checkedAt: c, approvedAt: new Date(c.getTime() + DAY), contractedAt: new Date(c.getTime() + 3 * DAY) }),
      // ผ่านใน 2 วัน ยังไม่ทำสัญญา
      entry({ checkedAt: c, approvedAt: new Date(c.getTime() + 2 * DAY) }),
      // ผ่านใน 1.25 วัน ทำสัญญาอีก 0.5 วัน
      entry({ checkedAt: c, approvedAt: new Date(c.getTime() + 1.25 * DAY), contractedAt: new Date(c.getTime() + 1.75 * DAY) }),
      // ยังไม่ผ่าน
      entry({ checkedAt: c }),
    ]);
    expect(result).toEqual({
      checked: 4,
      approved: 3,
      contracted: 2,
      // (1 + 2 + 1.25) / 3 = 1.4166… → 1.4
      avgDaysCheckToApproved: 1.4,
      // (2 + 0.5) / 2 = 1.25 → 1.3
      avgDaysApprovedToContract: 1.3,
      // (3 + 1.75) / 2 = 2.375 → 2.4
      avgDaysCheckToContract: 2.4,
    });
  });
});

describe('buildCreditFunnel', () => {
  it('แยกตามที่มา เรียงตามจำนวนเช็คมากไปน้อย เท่ากันใช้ลำดับ PROSPECT_SOURCES', () => {
    const c = at('2026-11-20T03:00:00.000Z');
    const since = creditFunnelSince('30d', AS_OF);
    const result = buildCreditFunnel(
      [
        entry({ source: 'LINE', checkedAt: c }),
        entry({ source: 'FACEBOOK', checkedAt: c }),
        entry({ source: 'WALK_IN', checkedAt: c }),
        entry({ source: 'WALK_IN', checkedAt: c }),
      ],
      '30d',
      since,
      AS_OF,
    );
    expect(result.period).toBe('30d');
    expect(result.since).toBe(since.toISOString());
    expect(result.asOf).toBe(AS_OF.toISOString());
    expect(result.total.checked).toBe(4);
    // PROSPECT_SOURCES = BOT, FACEBOOK, LINE, TIKTOK, WEB, REFERRAL, WALK_IN
    expect(result.bySource.map((r) => [r.source, r.checked])).toEqual([
      ['WALK_IN', 2],
      ['FACEBOOK', 1],
      ['LINE', 1],
    ]);
  });
});

describe('loadCreditFunnelEntries', () => {
  const SINCE = creditFunnelSince('30d', AS_OF);

  function mockDb(data: {
    firsts: Array<{ customerId: string; min: Date }>;
    approvals?: Array<{ customerId: string; createdAt: Date }>;
    contracts?: Array<{ customerId: string; createdAt: Date }>;
    customers?: Array<{ id: string; acquisitionSource: string | null; referredById: string | null }>;
    rooms?: Array<{ customerId: string; channel: string }>;
  }) {
    return {
      creditCheck: {
        groupBy: jest.fn().mockResolvedValue(
          data.firsts.map((f) => ({ customerId: f.customerId, _min: { createdAt: f.min } })),
        ),
      },
      creditApproval: { findMany: jest.fn().mockResolvedValue(data.approvals ?? []) },
      contract: { findMany: jest.fn().mockResolvedValue(data.contracts ?? []) },
      customer: { findMany: jest.fn().mockResolvedValue(data.customers ?? []) },
      chatRoom: { findMany: jest.fn().mockResolvedValue(data.rooms ?? []) },
    };
  }

  it('ไม่มีกลุ่ม = ไม่อ่านตารางอื่น', async () => {
    const db = mockDb({ firsts: [] });
    expect(await loadCreditFunnelEntries(db as never, SINCE, AS_OF)).toEqual([]);
    expect(db.creditApproval.findMany).not.toHaveBeenCalled();
    expect(db.customer.findMany).not.toHaveBeenCalled();
  });

  it('กลุ่ม = ใบ FULL ใบแรก (ไม่ถูกลบ) ของลูกค้าที่ไม่ถูกลบ อยู่ในช่วง', async () => {
    const db = mockDb({ firsts: [] });
    await loadCreditFunnelEntries(db as never, SINCE, AS_OF);
    expect(db.creditCheck.groupBy).toHaveBeenCalledWith({
      by: ['customerId'],
      where: { deletedAt: null, checkType: 'FULL', customer: { deletedAt: null } },
      _min: { createdAt: true },
      having: { createdAt: { _min: { gte: SINCE, lte: AS_OF } } },
    });
  });

  it('ผลอนุมัติก่อนเช็คครั้งแรกไม่นับ · สัญญาก่อนผลอนุมัติไม่นับ · ร่าง/ยกเลิกถูกกรองที่ where', async () => {
    const checkedAt = at('2026-11-10T03:00:00.000Z');
    const db = mockDb({
      firsts: [{ customerId: 'a', min: checkedAt }],
      approvals: [
        { customerId: 'a', createdAt: at('2026-11-01T03:00:00.000Z') },
        { customerId: 'a', createdAt: at('2026-11-12T03:00:00.000Z') },
      ],
      contracts: [
        { customerId: 'a', createdAt: at('2026-11-11T03:00:00.000Z') },
        { customerId: 'a', createdAt: at('2026-11-14T03:00:00.000Z') },
      ],
      customers: [{ id: 'a', acquisitionSource: null, referredById: null }],
    });
    const [row] = await loadCreditFunnelEntries(db as never, SINCE, AS_OF);
    expect(row).toEqual({
      customerId: 'a',
      source: 'WALK_IN',
      checkedAt,
      approvedAt: at('2026-11-12T03:00:00.000Z'),
      contractedAt: at('2026-11-14T03:00:00.000Z'),
    });
    expect(db.creditApproval.findMany.mock.calls[0][0].where).toEqual({
      customerId: { in: ['a'] },
      deletedAt: null,
    });
    expect(db.contract.findMany.mock.calls[0][0].where).toEqual({
      customerId: { in: ['a'] },
      deletedAt: null,
      status: { notIn: ['DRAFT', 'CANCELED'] },
    });
  });

  it('ไม่มีผลอนุมัติ = ไม่นับสัญญา (ช่วงต้องผ่านตามลำดับ)', async () => {
    const checkedAt = at('2026-11-10T03:00:00.000Z');
    const db = mockDb({
      firsts: [{ customerId: 'a', min: checkedAt }],
      contracts: [{ customerId: 'a', createdAt: at('2026-11-14T03:00:00.000Z') }],
      customers: [{ id: 'a', acquisitionSource: null, referredById: null }],
    });
    const [row] = await loadCreditFunnelEntries(db as never, SINCE, AS_OF);
    expect(row.approvedAt).toBeNull();
    expect(row.contractedAt).toBeNull();
  });

  it('ที่มาใช้ห้องแชทแรกในลำดับ lastMessageAt desc, id asc (ห้องที่ไม่ถูกลบ)', async () => {
    const db = mockDb({
      firsts: [{ customerId: 'a', min: at('2026-11-10T03:00:00.000Z') }],
      customers: [{ id: 'a', acquisitionSource: null, referredById: 'r1' }],
      rooms: [
        { customerId: 'a', channel: 'LINE_SHOP' },
        { customerId: 'a', channel: 'FACEBOOK' },
      ],
    });
    const [row] = await loadCreditFunnelEntries(db as never, SINCE, AS_OF);
    expect(row.source).toBe('LINE');
    expect(db.chatRoom.findMany).toHaveBeenCalledWith({
      where: { customerId: { in: ['a'] }, deletedAt: null },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
      select: { customerId: true, channel: true },
    });
  });

  it('ลูกค้าที่หาไม่เจอ (ถูกลบระหว่างทาง) ถูกข้าม', async () => {
    const db = mockDb({ firsts: [{ customerId: 'gone', min: at('2026-11-10T03:00:00.000Z') }] });
    expect(await loadCreditFunnelEntries(db as never, SINCE, AS_OF)).toEqual([]);
  });
});
```

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-credit-funnel.spec.ts`
Expected: FAIL — `Cannot find module './customer-credit-funnel'`

- [ ] **Step 5: เขียนตัวคำนวณ**

`apps/api/src/modules/customers/services/customer-credit-funnel.ts`:

```ts
import type { PrismaClient } from '@prisma/client';
import {
  PROSPECT_SOURCES,
  type CreditFunnelCounts,
  type CreditFunnelPeriod,
  type CreditFunnelResponse,
  type CreditFunnelSourceRow,
  type ProspectSource,
} from '@installment/shared';
import {
  addBkkDays,
  bangkokCalendarParts,
  bangkokMidnight,
  bangkokStartOfDay,
} from '../../../utils/date.util';
import { deriveSource } from './customer-source';

/**
 * ตาราง "อัตราผ่านแต่ละช่วง" ของหน้า "ลูกค้า" (CRM ก้อน 1B-2) — นิยามเต็มอยู่หัวแผน
 * `docs/superpowers/plans/2026-11-29-crm-credit-funnel.md`
 *
 * กลุ่ม = ลูกค้าที่ใบตรวจเครดิต FULL ใบแรกอยู่ในช่วง · เครดิตผ่าน = มี CreditApproval หลังเช็ค
 * (ผู้จัดการยืนยันยอดผ่อน — ไม่ใช่สถานะ APPROVED ที่ AI ตั้งเอง) · ทำสัญญา = สัญญาไม่ใช่ร่าง/ยกเลิก
 * หลังวันยืนยันยอดผ่อน
 */

const DAY_MS = 86_400_000;
/** จำนวน id ต่อคำค้นหนึ่งครั้ง */
const CHUNK = 1000;

/** สัญญาที่ไม่นับว่า "ทำสัญญาแล้ว" — ร่างยังไม่เปิดใช้ · ยกเลิกถูกกลับรายการหมด */
export const FUNNEL_EXCLUDED_CONTRACT_STATUSES = ['DRAFT', 'CANCELED'] as const;

export function creditFunnelSince(period: CreditFunnelPeriod, asOf: Date): Date {
  if (period === 'year') return bangkokMidnight(bangkokCalendarParts(asOf).year, 0, 1);
  const days = period === '90d' ? 90 : 30;
  return addBkkDays(bangkokStartOfDay(asOf), -(days - 1));
}

export interface CreditFunnelEntry {
  customerId: string;
  source: ProspectSource;
  checkedAt: Date;
  approvedAt: Date | null;
  contractedAt: Date | null;
}

function avgDays(pairs: Array<[Date, Date]>): number | null {
  if (!pairs.length) return null;
  const total = pairs.reduce((sum, [from, to]) => sum + (to.getTime() - from.getTime()), 0);
  return Math.round((total / pairs.length / DAY_MS) * 10) / 10;
}

export function summarizeCreditFunnel(entries: readonly CreditFunnelEntry[]): CreditFunnelCounts {
  const approved = entries.filter((e): e is CreditFunnelEntry & { approvedAt: Date } =>
    Boolean(e.approvedAt),
  );
  const contracted = approved.filter(
    (e): e is CreditFunnelEntry & { approvedAt: Date; contractedAt: Date } =>
      Boolean(e.contractedAt),
  );
  return {
    checked: entries.length,
    approved: approved.length,
    contracted: contracted.length,
    avgDaysCheckToApproved: avgDays(approved.map((e) => [e.checkedAt, e.approvedAt])),
    avgDaysApprovedToContract: avgDays(contracted.map((e) => [e.approvedAt, e.contractedAt])),
    avgDaysCheckToContract: avgDays(contracted.map((e) => [e.checkedAt, e.contractedAt])),
  };
}

export function buildCreditFunnel(
  entries: readonly CreditFunnelEntry[],
  period: CreditFunnelPeriod,
  since: Date,
  asOf: Date,
): CreditFunnelResponse {
  const groups = new Map<ProspectSource, CreditFunnelEntry[]>();
  for (const e of entries) {
    const list = groups.get(e.source);
    if (list) list.push(e);
    else groups.set(e.source, [e]);
  }
  const bySource: CreditFunnelSourceRow[] = [...groups]
    .map(([source, list]) => ({ source, ...summarizeCreditFunnel(list) }))
    .sort(
      (a, b) =>
        b.checked - a.checked ||
        PROSPECT_SOURCES.indexOf(a.source) - PROSPECT_SOURCES.indexOf(b.source),
    );
  return {
    period,
    since: since.toISOString(),
    asOf: asOf.toISOString(),
    total: summarizeCreditFunnel(entries),
    bySource,
  };
}

export type CreditFunnelDb = Pick<
  PrismaClient,
  'creditCheck' | 'creditApproval' | 'contract' | 'customer' | 'chatRoom'
>;

async function inChunks<T>(ids: string[], read: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) out.push(...(await read(ids.slice(i, i + CHUNK))));
  return out;
}

/** วันที่ต่อลูกค้า เรียงเก่าไปใหม่ */
function datesByCustomer(rows: Array<{ customerId: string; createdAt: Date }>) {
  const map = new Map<string, Date[]>();
  for (const r of rows) {
    const list = map.get(r.customerId);
    if (list) list.push(r.createdAt);
    else map.set(r.customerId, [r.createdAt]);
  }
  for (const list of map.values()) list.sort((a, b) => a.getTime() - b.getTime());
  return map;
}

function firstAtOrAfter(dates: Date[] | undefined, from: Date): Date | null {
  return dates?.find((d) => d.getTime() >= from.getTime()) ?? null;
}

export async function loadCreditFunnelEntries(
  db: CreditFunnelDb,
  since: Date,
  asOf: Date,
): Promise<CreditFunnelEntry[]> {
  const firsts = await db.creditCheck.groupBy({
    by: ['customerId'],
    where: { deletedAt: null, checkType: 'FULL', customer: { deletedAt: null } },
    _min: { createdAt: true },
    having: { createdAt: { _min: { gte: since, lte: asOf } } },
  });
  const cohort = firsts.filter((f) => f._min.createdAt);
  if (!cohort.length) return [];
  const ids = cohort.map((f) => f.customerId);

  const approvals = await inChunks(ids, (chunk) =>
    db.creditApproval.findMany({
      where: { customerId: { in: chunk }, deletedAt: null },
      select: { customerId: true, createdAt: true },
    }),
  );
  const contracts = await inChunks(ids, (chunk) =>
    db.contract.findMany({
      where: {
        customerId: { in: chunk },
        deletedAt: null,
        status: { notIn: [...FUNNEL_EXCLUDED_CONTRACT_STATUSES] },
      },
      select: { customerId: true, createdAt: true },
    }),
  );
  const customers = await inChunks(ids, (chunk) =>
    db.customer.findMany({
      where: { id: { in: chunk } },
      select: { id: true, acquisitionSource: true, referredById: true },
    }),
  );
  // ลำดับเดียวกับ CustomerChatRoomsService.forCustomers ⇒ ที่มาตรงกับคอลัมน์ "ที่มา" ของแถว
  const rooms = await inChunks(ids, (chunk) =>
    db.chatRoom.findMany({
      where: { customerId: { in: chunk }, deletedAt: null },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
      select: { customerId: true, channel: true },
    }),
  );

  const approvalDates = datesByCustomer(approvals);
  const contractDates = datesByCustomer(contracts);
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const newestChannel = new Map<string, string>();
  for (const room of rooms) {
    if (room.customerId && !newestChannel.has(room.customerId)) {
      newestChannel.set(room.customerId, room.channel);
    }
  }

  const entries: CreditFunnelEntry[] = [];
  for (const f of cohort) {
    const customer = customerById.get(f.customerId);
    if (!customer) continue;
    const checkedAt = f._min.createdAt as Date;
    const approvedAt = firstAtOrAfter(approvalDates.get(f.customerId), checkedAt);
    const contractedAt = approvedAt
      ? firstAtOrAfter(contractDates.get(f.customerId), approvedAt)
      : null;
    entries.push({
      customerId: f.customerId,
      source: deriveSource(
        customer.acquisitionSource ?? null,
        newestChannel.get(f.customerId) ?? null,
        customer.referredById ?? null,
      ),
      checkedAt,
      approvedAt,
      contractedAt,
    });
  }
  return entries;
}
```

ถ้า TypeScript ฟ้องชนิดของ `groupBy` (Prisma ต้องการชนิดชัดเจนเมื่อมี `having`) ให้แก้เฉพาะชนิด เช่นประกาศผลลัพธ์เป็น `Array<{ customerId: string; _min: { createdAt: Date | null } }>` · ห้ามเปลี่ยนเงื่อนไขของคำค้น

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-credit-funnel.spec.ts`
Expected: PASS ทุกเคส

- [ ] **Step 6: เทสกับฐานจริง**

`apps/api/src/modules/customers/services/customer-credit-funnel.db.spec.ts` — ดูโครงจาก `customer-credit-stage.db.spec.ts` (ตัวช่วย `customer` / `check` / `approval`) และ `apps/api/src/modules/chat-engine/services/room-manager.customer-scope.db.spec.ts` (สร้าง branch / product / สัญญา) แล้วเขียน:

```ts
/**
 * รัน: DATABASE_URL=<ฐานทดสอบ> npx jest src/modules/customers/services/customer-credit-funnel.db.spec.ts --runInBand
 *
 * เขียนและลบแถวจริง — ต้องรันกับฐานที่ชื่อ test_db หรือลงท้าย _test เท่านั้น
 * ฐานอาจมีแถวของสเปคอื่น ⇒ ตรวจเฉพาะลูกค้าที่สเปคนี้สร้าง
 */
import { CreditCheckStatus, CreditCheckType, Prisma, PrismaClient } from '@prisma/client';
import { creditFunnelSince, loadCreditFunnelEntries } from './customer-credit-funnel';

const prisma = new PrismaClient();
const tag = `cf-${Date.now()}`;
const DAY = 86_400_000;
const NOW = new Date();
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);
const dec = (v: string) => new Prisma.Decimal(v);

const customerIds: string[] = [];
const checkIds: string[] = [];
const approvalIds: string[] = [];
const contractIds: string[] = [];
const productIds: string[] = [];
const roomIds: string[] = [];
let approverId = '';
let branchId = '';
```

```ts
async function customer(name: string, extra: { deletedAt?: Date } = {}) {
  const row = await prisma.customer.create({ data: { name: `ทดสอบ ${name} ${tag}`, ...extra } });
  customerIds.push(row.id);
  return row;
}

async function check(
  customerId: string,
  status: CreditCheckStatus,
  checkType: CreditCheckType,
  createdAt: Date,
) {
  const row = await prisma.creditCheck.create({ data: { customerId, status, checkType, createdAt } });
  checkIds.push(row.id);
  return row;
}

async function approval(customerId: string, creditCheckId: string, extra: { createdAt: Date }) {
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

async function contract(customerId: string, status: 'ACTIVE' | 'DRAFT', createdAt: Date) {
  const label = `${contractIds.length}`;
  const product = await prisma.product.create({
    data: {
      name: `spec ${tag} ${label}`,
      brand: 'Apple',
      model: 'iPhone 15',
      category: 'PHONE_NEW',
      costPrice: dec('20000.00'),
      branchId,
      imeiSerial: `${tag}-${label}`,
    },
  });
  productIds.push(product.id);
  const row = await prisma.contract.create({
    data: {
      contractNumber: `${tag}-${label}`,
      customerId,
      productId: product.id,
      branchId,
      salespersonId: approverId,
      planType: 'STORE_WITH_INTEREST',
      sellingPrice: dec('30000.00'),
      downPayment: dec('5000.00'),
      interestRate: dec('0.0500'),
      totalMonths: 12,
      interestTotal: dec('15000.00'),
      financedAmount: dec('25000.00'),
      monthlyPayment: dec('3333.33'),
      status,
      createdAt,
    },
  });
  contractIds.push(row.id);
  return row;
}

async function room(customerId: string, channel: 'FACEBOOK' | 'LINE_SHOP', lastMessageAt: Date) {
  const row = await prisma.chatRoom.create({ data: { customerId, channel, lastMessageAt } });
  roomIds.push(row.id);
  return row;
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
  branchId = (await prisma.branch.create({ data: { name: `${tag} สาขา` } })).id;
});

afterAll(async () => {
  await prisma.chatRoom.deleteMany({ where: { id: { in: roomIds } } });
  await prisma.contract.deleteMany({ where: { id: { in: contractIds } } });
  await prisma.creditApproval.deleteMany({ where: { id: { in: approvalIds } } });
  await prisma.creditCheck.deleteMany({ where: { id: { in: checkIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
  await prisma.branch.deleteMany({ where: { id: branchId } });
  await prisma.user.deleteMany({ where: { id: approverId } });
  await prisma.$disconnect();
});
```

ถ้า `prisma.contract.create` / `prisma.chatRoom.create` / การลบฟ้องช่องบังคับหรือ FK (สคีมาอาจเปลี่ยนหลังวันเขียนแผน) ให้แก้เฉพาะตัวช่วยให้ตรง `schema.prisma` โดยไม่เปลี่ยนสิ่งที่เทสตรวจ

```ts
it('กลุ่ม = ใบ FULL ใบแรกในช่วง · ช่วงต้องผ่านตามลำดับ · ที่มาจากห้องที่คุยล่าสุด', async () => {
  const since = creditFunnelSince('30d', NOW);

  // ผ่าน + ทำสัญญา (สัญญาเปิดใช้แล้ว)
  const done = await customer('ทำสัญญาแล้ว');
  const doneCheck = await check(done.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(10));
  await approval(done.id, doneCheck.id, { createdAt: daysAgo(9) });
  await contract(done.id, 'ACTIVE', daysAgo(7));
  await room(done.id, 'FACEBOOK', daysAgo(1));
  await room(done.id, 'LINE_SHOP', daysAgo(3));

  // ผ่าน แต่มีแค่ร่างสัญญา ⇒ ยังไม่นับว่าทำสัญญา
  const draft = await customer('มีแต่ร่าง');
  const draftCheck = await check(draft.id, CreditCheckStatus.APPROVED, CreditCheckType.FULL, daysAgo(5));
  await approval(draft.id, draftCheck.id, { createdAt: daysAgo(4) });
  await contract(draft.id, 'DRAFT', daysAgo(3));

  // ใบแรกเก่ากว่าช่วง แม้มีใบใหม่ในช่วง ⇒ ไม่อยู่ในกลุ่ม
  const old = await customer('เช็คครั้งแรกนานแล้ว');
  await check(old.id, CreditCheckStatus.REJECTED, CreditCheckType.FULL, daysAgo(60));
  await check(old.id, CreditCheckStatus.PENDING, CreditCheckType.FULL, daysAgo(2));

  // มีแต่ใบเบื้องต้น ⇒ ไม่อยู่ในกลุ่ม
  const pre = await customer('มีแต่ใบเบื้องต้น');
  await check(pre.id, CreditCheckStatus.APPROVED, CreditCheckType.PRE, daysAgo(2));

  // ผลอนุมัติเก่ากว่าใบแรก (ข้อมูลผิดลำดับ) ⇒ ไม่นับว่าผ่าน
  const early = await customer('อนุมัติก่อนเช็ค');
  const earlyCheck = await check(early.id, CreditCheckStatus.MANUAL_REVIEW, CreditCheckType.FULL, daysAgo(3));
  await approval(early.id, earlyCheck.id, { createdAt: daysAgo(4) });

  // ลูกค้าถูกลบ ⇒ ไม่อยู่ในกลุ่ม
  const gone = await customer('ถูกลบ', { deletedAt: daysAgo(1) });
  await check(gone.id, CreditCheckStatus.PENDING, CreditCheckType.FULL, daysAgo(2));

  const entries = await loadCreditFunnelEntries(prisma, since, NOW);
  const mine = new Map(
    entries.filter((e) => customerIds.includes(e.customerId)).map((e) => [e.customerId, e]),
  );

  expect([...mine.keys()].sort()).toEqual([done.id, draft.id, early.id].sort());
  expect(mine.get(done.id)).toMatchObject({ source: 'FACEBOOK' });
  expect(mine.get(done.id)!.approvedAt).not.toBeNull();
  expect(mine.get(done.id)!.contractedAt).not.toBeNull();
  expect(mine.get(draft.id)!.approvedAt).not.toBeNull();
  expect(mine.get(draft.id)!.contractedAt).toBeNull();
  expect(mine.get(early.id)!.approvedAt).toBeNull();
});
```

Run: `cd apps/api && DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-credit-funnel.db.spec.ts --runInBand`
Expected: PASS (ล้มด้วย "Can't reach database server" = Docker ไม่ได้เปิด ไม่ใช่โค้ด)

- [ ] **Step 7: DTO (ล้มก่อน → เขียน)**

`apps/api/src/modules/customers/dto/credit-funnel-query.dto.spec.ts`:

```ts
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreditFunnelQueryDto } from './credit-funnel-query.dto';

const errorsOf = async (query: Record<string, unknown>) =>
  validate(plainToInstance(CreditFunnelQueryDto, query));

describe('CreditFunnelQueryDto', () => {
  it.each([{}, { period: '30d' }, { period: '90d' }, { period: 'year' }])('รับ %j', async (q) => {
    expect(await errorsOf(q)).toHaveLength(0);
  });
  it('ค่าอื่นได้ข้อความไทย', async () => {
    const [error] = await errorsOf({ period: '7d' });
    expect(Object.values(error.constraints ?? {})).toEqual([
      'ช่วงเวลาไม่ถูกต้อง (30d, 90d หรือ year)',
    ]);
  });
});
```

`apps/api/src/modules/customers/dto/credit-funnel-query.dto.ts`:

```ts
import { IsIn, IsOptional } from 'class-validator';
import { CREDIT_FUNNEL_PERIODS } from '@installment/shared';

export class CreditFunnelQueryDto {
  /** ไม่ส่ง = 30 วันล่าสุด */
  @IsOptional()
  @IsIn([...CREDIT_FUNNEL_PERIODS], { message: 'ช่วงเวลาไม่ถูกต้อง (30d, 90d หรือ year)' })
  period?: string;
}
```

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/dto/credit-funnel-query.dto.spec.ts`
Expected: FAIL ก่อนสร้าง DTO → PASS หลังสร้าง

- [ ] **Step 8: service + controller (ล้มก่อน)**

ใน `customers.controller.spec.ts`:
- เพิ่ม `getCreditFunnel: jest.Mock` ในชนิดของ `service`
- เพิ่ม `getCreditFunnel: jest.fn()` ใน `beforeEach`
- เพิ่มบล็อกนี้:

```ts
  describe('GET /customers/credit-funnel (CRM ก้อน 1B-2)', () => {
    it('ไม่ส่งช่วงเวลา = 30 วันล่าสุด', async () => {
      service.getCreditFunnel.mockResolvedValue({ period: '30d' });
      await controller.getCreditFunnel({});
      expect(service.getCreditFunnel).toHaveBeenCalledWith('30d');
    });
    it('ส่งช่วงเวลาต่อให้ service', async () => {
      service.getCreditFunnel.mockResolvedValue({ period: 'year' });
      await controller.getCreditFunnel({ period: 'year' });
      expect(service.getCreditFunnel).toHaveBeenCalledWith('year');
    });
  });
```

ใน `customer-analytics.service.ts` (ไม่แก้ constructor) — เพิ่ม import แล้วเมธอด:

```ts
import { ForbiddenException } from '@nestjs/common';
import type { CreditFunnelPeriod, CreditFunnelResponse } from '@installment/shared';
import {
  buildCreditFunnel,
  creditFunnelSince,
  loadCreditFunnelEntries,
} from './customer-credit-funnel';
```

(ถ้าไฟล์ import จาก `@nestjs/common` / `@installment/shared` อยู่แล้ว ให้เติมชื่อเข้าบรรทัดเดิม · `currentPartyQuery` import อยู่แล้ว)

```ts
  /**
   * ตาราง "อัตราผ่านแต่ละช่วง" (CRM ก้อน 1B-2) — นับทั้งระบบ ไม่แยกสาขา (คำตัดสินเจ้าของ 2026-11-29)
   * route นี้ไม่มีขอบเขตของระบบสิทธิ์รายคน ⇒ พนักงานที่อยู่ในระบบนั้น (ไม่ใช่เจ้าของ) ได้ 403 จาก guard
   * ถ้าวันหน้ามีคนต่อ boundary ให้ route นี้โดยไม่ทำขอบเขต ด่านนี้ปิดไว้ก่อน
   */
  async getCreditFunnel(
    period: CreditFunnelPeriod,
    asOf: Date = new Date(),
  ): Promise<CreditFunnelResponse> {
    if (currentPartyQuery()) throw new ForbiddenException('ไม่มีสิทธิ์เข้าถึงงานนี้');
    const since = creditFunnelSince(period, asOf);
    const entries = await loadCreditFunnelEntries(this.prisma, since, asOf);
    return buildCreditFunnel(entries, period, since, asOf);
  }
```

ใน `customers.service.ts` ต่อจาก `getReferralStats`:

```ts
  getCreditFunnel(period: CreditFunnelPeriod) {
    return this.analytics.getCreditFunnel(period);
  }
```

(import `type CreditFunnelPeriod` จาก `@installment/shared`)

ใน `customers.controller.ts`:
- import `CreditFunnelQueryDto` จาก `./dto/credit-funnel-query.dto`
- เติม `CREDIT_FUNNEL_DEFAULT_PERIOD` และ `type CreditFunnelPeriod` เข้า import ของ `@installment/shared` (บรรทัดที่มี `BLACKLIST_BATCH_MAX`)
- วางเมธอดต่อจาก `getReferralStats` (**ต้องอยู่ก่อน** `@Get(':id')` ไม่งั้น `:id` กินเส้นทางนี้):

```ts
  @Get('credit-funnel')
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  @ApiOperation({ summary: 'อัตราผ่านแต่ละช่วง: เช็คเครดิต → ยืนยันยอดผ่อน → ทำสัญญา (แยกตามที่มา)' })
  getCreditFunnel(@Query() query: CreditFunnelQueryDto) {
    return this.customersService.getCreditFunnel(
      (query.period as CreditFunnelPeriod | undefined) ?? CREDIT_FUNNEL_DEFAULT_PERIOD,
    );
  }
```

เทสด่านระบบสิทธิ์ — สร้าง `apps/api/src/modules/customers/services/customer-analytics.credit-funnel.spec.ts`:

```ts
import { ForbiddenException } from '@nestjs/common';

const mockCurrentPartyQuery = jest.fn();
jest.mock('../../employee-access/access-party-query-plan', () => ({
  ...jest.requireActual('../../employee-access/access-party-query-plan'),
  currentPartyQuery: () => mockCurrentPartyQuery(),
}));

import { CustomerAnalyticsService } from './customer-analytics.service';

describe('CustomerAnalyticsService.getCreditFunnel', () => {
  const prisma = {
    creditCheck: { groupBy: jest.fn().mockResolvedValue([]) },
    creditApproval: { findMany: jest.fn() },
    contract: { findMany: jest.fn() },
    customer: { findMany: jest.fn() },
    chatRoom: { findMany: jest.fn() },
  };
  const service = new CustomerAnalyticsService(prisma as never, {} as never);

  it('ระบบสิทธิ์รายคน = ปฏิเสธ ไม่อ่านอะไร', async () => {
    mockCurrentPartyQuery.mockReturnValue({});
    await expect(service.getCreditFunnel('30d')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.creditCheck.groupBy).not.toHaveBeenCalled();
  });

  it('ไม่มีระบบสิทธิ์รายคน = คำนวณ', async () => {
    mockCurrentPartyQuery.mockReturnValue(undefined);
    const result = await service.getCreditFunnel('90d', new Date('2026-11-29T03:00:00.000Z'));
    expect(result.period).toBe('90d');
    expect(result.total.checked).toBe(0);
  });
});
```

(`domainAccessClient(base)` คืน `base` เมื่อไม่มี `currentDomainAccess()` — ตรวจแล้ว 29 พ.ย. ⇒ เทสใช้ mock prisma ได้ตรง ๆ)

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/customers.controller.spec.ts src/modules/customers/services/customer-analytics.credit-funnel.spec.ts`
Expected: FAIL ก่อนเพิ่มเมธอด → PASS หลังเพิ่ม

- [ ] **Step 9: รายการใน access manifest**

หา surface ของ route ใหม่ (รันจากรากรีโป):

```bash
node --input-type=module -e "import crypto from 'node:crypto'; import { inventory } from './tools/lib/access-entrypoints.mjs'; const e = inventory().find((x) => x.controller === 'CustomersController' && x.method === 'getCreditFunnel'); const keep = /^(Controller|WebSocketGateway|UseGuards|Roles|Public|Entity|RequireAudience|AccessPolicy|Get|Post|Put|Patch|Delete|Head|Options|All|Sse|SubscribeMessage)\(/; console.log(e.transport, crypto.createHash('sha256').update(JSON.stringify([...e.classDecorators, ...e.decorators].filter((d) => keep.test(d)))).digest('hex').slice(0, 20));"
```

Expected: `Get('credit-funnel') <hash 20 ตัว>`

เพิ่มรายการต่อจาก `"CustomersController.getReferralStats"` ใน `access-policy.manifest.json` (คง format เดิมของไฟล์ — ดูการเว้นวรรคของรายการข้างเคียง):

```json
"CustomersController.getCreditFunnel": {
  "classification": "staff",
  "permission": "customers.read",
  "resource": "domain",
  "company": "resolved-source",
  "file": "apps/api/src/modules/customers/customers.controller.ts",
  "transport": "Get('credit-funnel')",
  "surface": "<hash จากคำสั่งข้างบน>",
  "resolution": "collection"
}
```

**ไม่**เพิ่ม route นี้ใน `PARTY_DERIVED_ROUTES` / `PARTY_QUERY_ROUTES` ของ `access-party-boundaries.ts` (ตั้งใจ — ไม่มีขอบเขตรายคน ⇒ guard ปฏิเสธพนักงานในระบบสิทธิ์รายคนที่ไม่ใช่เจ้าของ)

Run: `node tools/check-access-coverage.mjs`
Expected: ไม่มีบรรทัดที่มี `CustomersController` (บรรทัดของ `YeastarController` / `YeastarWebhookController` มีอยู่ก่อนแผนนี้ ไม่ใช่งานนี้ — ห้ามแก้)

- [ ] **Step 10: ตรวจรวมของงาน**

```bash
npm run build --workspace=@installment/shared
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers --testPathIgnorePatterns "\.db\.spec" "\.integration\.spec"
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p tsconfig.json
```

Expected: PASS ทั้งหมด · tsc exit 0 (ชุดที่หมดเวลาเพราะเครื่องรันหนัก เช่น `customers.finance-line-unlink.http.spec.ts` ให้รันเดี่ยวซ้ำก่อนสรุปว่าล้ม)

---

### Task 2: ส่วน "อัตราผ่านแต่ละช่วง" บนแท็บผู้สนใจ (เว็บ)

**Files:**
- Create: `apps/web/src/pages/CustomersPage/components/creditFunnelFormat.ts`
- Create: `apps/web/src/pages/CustomersPage/__tests__/creditFunnelFormat.test.ts`
- Create: `apps/web/src/pages/CustomersPage/components/CreditFunnelPanel.tsx`
- Create: `apps/web/src/pages/CustomersPage/__tests__/CreditFunnelPanel.test.tsx`
- Modify: `apps/web/src/pages/CustomersPage/index.tsx`
- Modify: `apps/web/src/pages/CustomersPage/__tests__/CustomersPage.test.tsx`

**Interfaces:**
- Consumes: `CREDIT_FUNNEL_PERIODS` · `CREDIT_FUNNEL_DEFAULT_PERIOD` · `type CreditFunnelPeriod` · `type CreditFunnelResponse` จาก `@installment/shared` (Task 1) · `GET /customers/credit-funnel?period=` · `SOURCE_LABELS` จาก `./sourceLabels`
- Produces: `export default function CreditFunnelPanel()` · `formatFunnelPercent(part: number, whole: number): string` · `formatFunnelDays(days: number | null): string` · `CREDIT_FUNNEL_PERIOD_LABELS: Record<CreditFunnelPeriod, string>`

- [ ] **Step 1: เทสตัวจัดรูป (ล้มก่อน)**

`apps/web/src/pages/CustomersPage/__tests__/creditFunnelFormat.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CREDIT_FUNNEL_PERIOD_LABELS,
  formatFunnelDays,
  formatFunnelPercent,
} from '../components/creditFunnelFormat';

describe('creditFunnelFormat', () => {
  it('ป้ายช่วงเวลาตามแบบ', () => {
    expect(CREDIT_FUNNEL_PERIOD_LABELS).toEqual({
      '30d': '30 วันล่าสุด',
      '90d': '90 วันล่าสุด',
      year: 'ปีนี้',
    });
  });
  it('เปอร์เซ็นต์ปัดเป็นจำนวนเต็ม · ตัวหาร 0 = ขีด', () => {
    expect(formatFunnelPercent(66, 120)).toBe('55%');
    expect(formatFunnelPercent(47, 66)).toBe('71%');
    expect(formatFunnelPercent(1, 6)).toBe('17%');
    expect(formatFunnelPercent(0, 5)).toBe('0%');
    expect(formatFunnelPercent(0, 0)).toBe('—');
  });
  it('วันทศนิยม 1 ตำแหน่ง · null = ขีด', () => {
    expect(formatFunnelDays(1.6)).toBe('1.6 วัน');
    expect(formatFunnelDays(6)).toBe('6.0 วัน');
    expect(formatFunnelDays(null)).toBe('—');
  });
});
```

Run: `cd apps/web && npx vitest run src/pages/CustomersPage/__tests__/creditFunnelFormat.test.ts`
Expected: FAIL — หาโมดูลไม่เจอ

- [ ] **Step 2: ตัวจัดรูป**

`apps/web/src/pages/CustomersPage/components/creditFunnelFormat.ts`:

```ts
import type { CreditFunnelPeriod } from '@installment/shared';

/** ป้ายตัวเลือก "ช่วงเวลา" ตามแบบที่เจ้าของอนุมัติ */
export const CREDIT_FUNNEL_PERIOD_LABELS: Record<CreditFunnelPeriod, string> = {
  '30d': '30 วันล่าสุด',
  '90d': '90 วันล่าสุด',
  year: 'ปีนี้',
};

export function formatFunnelPercent(part: number, whole: number): string {
  if (whole <= 0) return '—';
  return `${Math.round((part * 100) / whole)}%`;
}

export function formatFunnelDays(days: number | null): string {
  return days == null ? '—' : `${days.toFixed(1)} วัน`;
}
```

Run: `cd apps/web && npx vitest run src/pages/CustomersPage/__tests__/creditFunnelFormat.test.ts`
Expected: PASS

- [ ] **Step 3: เทสส่วนแสดงผล (ล้มก่อน)**

`apps/web/src/pages/CustomersPage/__tests__/CreditFunnelPanel.test.tsx`:

```tsx
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreditFunnelResponse } from '@installment/shared';
import CreditFunnelPanel from '../components/CreditFunnelPanel';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ default: { get: mocks.get } }));

const counts = (
  checked: number,
  approved: number,
  contracted: number,
  a: number | null,
  b: number | null,
  c: number | null,
) => ({
  checked,
  approved,
  contracted,
  avgDaysCheckToApproved: a,
  avgDaysApprovedToContract: b,
  avgDaysCheckToContract: c,
});

const FUNNEL: CreditFunnelResponse = {
  period: '30d',
  since: '2026-10-30T17:00:00.000Z',
  asOf: '2026-11-29T03:00:00.000Z',
  total: counts(120, 66, 47, 1.6, 2.3, 3.9),
  bySource: [
    { source: 'FACEBOOK', ...counts(52, 28, 21, 1.8, 2.8, 4.6) },
    { source: 'REFERRAL', ...counts(6, 3, 1, 2, 4, 6) },
  ],
};

function show() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CreditFunnelPanel />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.get.mockReset();
});

describe('CreditFunnelPanel', () => {
  it('ช่วง 3 ขั้นและตารางตามแบบ', async () => {
    mocks.get.mockResolvedValue({ data: FUNNEL });
    show();
    const region = await screen.findByRole('region', { name: 'อัตราผ่านแต่ละช่วง' });
    expect(mocks.get).toHaveBeenCalledWith('/customers/credit-funnel', { params: { period: '30d' } });
    expect(within(region).getByText('ลูกค้าที่เช็คเครดิตครั้งแรกในช่วงที่เลือก ไล่ต่อถึงวันนี้ · ทุกช่องทาง')).toBeInTheDocument();
    expect(within(region).getByText('ส่งสเตทเม้นแล้ว อย่างน้อยหนึ่งใบ')).toBeInTheDocument();
    expect(within(region).getByText('เครดิตผ่าน (ยืนยันยอดผ่อนแล้ว)')).toBeInTheDocument();
    expect(within(region).getByText('ทำสัญญาแล้ว')).toBeInTheDocument();
    // 66/120 = 55% · 47/66 = 71% · 47/120 = 39%
    expect(within(region).getByTestId('funnel-stage-approved')).toHaveTextContent('55% ของที่เช็ค · เฉลี่ย 1.6 วัน จากเช็คถึงผ่าน');
    expect(within(region).getByTestId('funnel-stage-contracted')).toHaveTextContent('71% ของที่ผ่าน · 39% ของที่เช็ค · เฉลี่ย 2.3 วัน จากผ่านถึงสัญญา');

    const table = within(region).getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('แชท Facebook');
    expect(rows[1]).toHaveTextContent('28 · 54%');
    expect(rows[1]).toHaveTextContent('4.6 วัน');
    expect(rows[2]).toHaveTextContent('คนแนะนำ');
    expect(rows.at(-1)).toHaveTextContent('รวม');
    expect(rows.at(-1)).toHaveTextContent('3.9 วัน');

    expect(within(region).getByText('เปอร์เซ็นต์ในช่อง "เครดิตผ่าน" เทียบกับที่เช็ค · ในช่อง "ทำสัญญา" เทียบกับที่ผ่าน')).toBeInTheDocument();
    expect(region).not.toHaveTextContent('กดชื่อที่มา');
    expect(within(region).queryByRole('button', { name: 'สาขา' })).not.toBeInTheDocument();
  });

  it('เปลี่ยนช่วงเวลา = โหลดใหม่ด้วย period ใหม่', async () => {
    mocks.get.mockResolvedValue({ data: FUNNEL });
    show();
    const select = await screen.findByLabelText('ช่วงเวลา');
    await userEvent.selectOptions(select, 'year');
    await waitFor(() =>
      expect(mocks.get).toHaveBeenCalledWith('/customers/credit-funnel', { params: { period: 'year' } }),
    );
  });

  it('ยังไม่มีคนในช่วง = ข้อความแทนตาราง', async () => {
    mocks.get.mockResolvedValue({ data: { ...FUNNEL, total: counts(0, 0, 0, null, null, null), bySource: [] } });
    show();
    expect(await screen.findByText('ยังไม่มีลูกค้าเช็คเครดิตครั้งแรกในช่วงนี้')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it.each([403, 404])('API ตอบ %i = ซ่อนทั้งส่วน', async (status) => {
    mocks.get.mockRejectedValue({ response: { status } });
    const { container } = show();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('error อื่น = ข้อความ + ปุ่มลองใหม่', async () => {
    // ส่วนนี้ลองซ้ำเองหนึ่งครั้ง (หน่วง ~1 วินาที) ก่อนขึ้นข้อความ ⇒ รอนานกว่าค่าเริ่ม
    mocks.get.mockRejectedValue({ response: { status: 500 } });
    show();
    const retry = await screen.findByRole('button', { name: 'ลองใหม่' }, { timeout: 4000 });
    expect(screen.getByRole('alert')).toHaveTextContent('โหลดอัตราผ่านไม่สำเร็จ');
    mocks.get.mockResolvedValue({ data: FUNNEL });
    await userEvent.click(retry);
    expect(await screen.findByRole('table', undefined, { timeout: 4000 })).toBeInTheDocument();
  });
});
```

Run: `cd apps/web && npx vitest run src/pages/CustomersPage/__tests__/CreditFunnelPanel.test.tsx`
Expected: FAIL — หาโมดูลไม่เจอ

- [ ] **Step 4: ส่วนแสดงผล**

`apps/web/src/pages/CustomersPage/components/CreditFunnelPanel.tsx`:

```tsx
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import {
  CREDIT_FUNNEL_DEFAULT_PERIOD,
  CREDIT_FUNNEL_PERIODS,
  type CreditFunnelCounts,
  type CreditFunnelPeriod,
  type CreditFunnelResponse,
} from '@installment/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import api from '@/lib/api';
import {
  CREDIT_FUNNEL_PERIOD_LABELS,
  formatFunnelDays,
  formatFunnelPercent,
} from './creditFunnelFormat';
import { SOURCE_LABELS } from './sourceLabels';

/**
 * "อัตราผ่านแต่ละช่วง" แท็บผู้สนใจ (CRM ก้อน 1B-2 · แบบ artifact 4z19khVVWrQ6j1DLHWpheR จุด 3)
 * แยกตามที่มาอย่างเดียว และไม่มีการกดดูรายชื่อ (คำตัดสินเจ้าของ 2026-11-29)
 *
 * ซ่อนทั้งส่วนเมื่อ API ตอบ 403 (พนักงานในระบบสิทธิ์รายคน — route ยังไม่มีขอบเขตรายคน)
 * หรือ 404 (เว็บขึ้นก่อน API)
 */

const HIDDEN_STATUSES = new Set([403, 404]);

function httpStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status;
}

function Stage({
  label,
  count,
  note,
  testId,
}: {
  label: string;
  count: number;
  note: ReactNode;
  testId: string;
}) {
  return (
    <div data-testid={testId} className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-muted/40 p-4">
      <div className="text-sm font-medium leading-snug text-muted-foreground">{label}</div>
      <div className="text-2xl font-semibold leading-snug text-foreground">
        {count.toLocaleString()} <span className="text-sm font-normal text-muted-foreground">ราย</span>
      </div>
      <div className="text-xs leading-snug text-muted-foreground">{note}</div>
    </div>
  );
}

function StageArrow() {
  return (
    <div aria-hidden="true" className="hidden items-center justify-center text-muted-foreground sm:flex">
      <ArrowRight className="size-5" />
    </div>
  );
}

function RowCells({ row }: { row: CreditFunnelCounts }) {
  return (
    <>
      <TableCell className="text-right tabular-nums">{row.checked.toLocaleString()}</TableCell>
      <TableCell className="text-right tabular-nums">
        {row.approved.toLocaleString()}{' '}
        <span className="text-muted-foreground">· {formatFunnelPercent(row.approved, row.checked)}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {row.contracted.toLocaleString()}{' '}
        <span className="text-muted-foreground">· {formatFunnelPercent(row.contracted, row.approved)}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatFunnelPercent(row.contracted, row.checked)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatFunnelDays(row.avgDaysCheckToContract)}
      </TableCell>
    </>
  );
}

function FunnelBody({ data }: { data: CreditFunnelResponse }) {
  const t = data.total;
  if (t.checked === 0) {
    return (
      <p className="text-sm leading-snug text-muted-foreground">
        ยังไม่มีลูกค้าเช็คเครดิตครั้งแรกในช่วงนี้
      </p>
    );
  }
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
        <Stage
          testId="funnel-stage-checked"
          label="เช็คเครดิต"
          count={t.checked}
          note="ส่งสเตทเม้นแล้ว อย่างน้อยหนึ่งใบ"
        />
        <StageArrow />
        <Stage
          testId="funnel-stage-approved"
          label="เครดิตผ่าน (ยืนยันยอดผ่อนแล้ว)"
          count={t.approved}
          note={
            <>
              <b className="text-foreground">{formatFunnelPercent(t.approved, t.checked)}</b> ของที่เช็ค
              · เฉลี่ย <b className="text-foreground">{formatFunnelDays(t.avgDaysCheckToApproved)}</b>{' '}
              จากเช็คถึงผ่าน
            </>
          }
        />
        <StageArrow />
        <Stage
          testId="funnel-stage-contracted"
          label="ทำสัญญาแล้ว"
          count={t.contracted}
          note={
            <>
              <b className="text-foreground">{formatFunnelPercent(t.contracted, t.approved)}</b> ของที่ผ่าน
              · <b className="text-foreground">{formatFunnelPercent(t.contracted, t.checked)}</b> ของที่เช็ค
              · เฉลี่ย <b className="text-foreground">{formatFunnelDays(t.avgDaysApprovedToContract)}</b>{' '}
              จากผ่านถึงสัญญา
            </>
          }
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">ที่มา</TableHead>
            <TableHead scope="col" className="text-right">เช็คเครดิต</TableHead>
            <TableHead scope="col" className="text-right">เครดิตผ่าน</TableHead>
            <TableHead scope="col" className="text-right">ทำสัญญา</TableHead>
            <TableHead scope="col" className="text-right">เช็ค → สัญญา</TableHead>
            <TableHead scope="col" className="text-right">วันเฉลี่ย เช็ค → สัญญา</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.bySource.map((row) => (
            <TableRow key={row.source}>
              <TableCell className="leading-snug">{SOURCE_LABELS[row.source] ?? row.source}</TableCell>
              <RowCells row={row} />
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="font-semibold">รวม</TableCell>
            <RowCells row={t} />
          </TableRow>
        </TableFooter>
      </Table>

      <p className="text-xs leading-snug text-muted-foreground">
        เปอร์เซ็นต์ในช่อง "เครดิตผ่าน" เทียบกับที่เช็ค · ในช่อง "ทำสัญญา" เทียบกับที่ผ่าน
      </p>
    </>
  );
}

export default function CreditFunnelPanel() {
  const [period, setPeriod] = useState<CreditFunnelPeriod>(CREDIT_FUNNEL_DEFAULT_PERIOD);
  const query = useQuery<CreditFunnelResponse>({
    // คีย์แยกจาก ['customers', …] — ตัวแก้แคชรายการลูกค้าแบบ optimistic ต้องไม่แตะก้อนนี้
    queryKey: ['customer-credit-funnel', period],
    queryFn: async () => (await api.get('/customers/credit-funnel', { params: { period } })).data,
    retry: (count, error) => !HIDDEN_STATUSES.has(httpStatus(error) ?? 0) && count < 1,
  });

  if (query.isError && HIDDEN_STATUSES.has(httpStatus(query.error) ?? 0)) return null;

  return (
    <Card role="region" aria-labelledby="credit-funnel-title">
      <CardContent className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id="credit-funnel-title" className="text-base font-semibold leading-snug text-foreground">
              อัตราผ่านแต่ละช่วง
            </h2>
            <p className="text-sm leading-snug text-muted-foreground">
              ลูกค้าที่เช็คเครดิตครั้งแรกในช่วงที่เลือก ไล่ต่อถึงวันนี้ · ทุกช่องทาง
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="credit-funnel-period" className="text-xs leading-snug text-muted-foreground">
              ช่วงเวลา
            </label>
            <NativeSelect
              id="credit-funnel-period"
              wrapperClassName="w-40"
              value={period}
              onChange={(e) => setPeriod(e.target.value as CreditFunnelPeriod)}
            >
              {CREDIT_FUNNEL_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {CREDIT_FUNNEL_PERIOD_LABELS[p]}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        {query.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : query.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm leading-snug">
            <span>โหลดอัตราผ่านไม่สำเร็จ</span>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
              ลองใหม่
            </Button>
          </div>
        ) : (
          <FunnelBody data={query.data} />
        )}
      </CardContent>
    </Card>
  );
}
```

(`Card` ส่งต่อ props ทั้งหมดไปที่ `<div>` — ตรวจแล้ว 29 พ.ย. · ถ้า `size="sm"` ไม่มีใน `button.tsx` ให้ใช้ size ที่มีจริงที่เล็กที่สุด)

Run: `cd apps/web && npx vitest run src/pages/CustomersPage/__tests__/CreditFunnelPanel.test.tsx`
Expected: PASS ทุกเคส

- [ ] **Step 5: วางบนหน้า + เทสของหน้า**

`index.tsx`:
- import `CreditFunnelPanel from './components/CreditFunnelPanel';`
- วางระหว่าง `<CustomerKpiCards … />` กับ `{isBuyers ? ( <CustomerFilterBar` (ลำดับตามแบบ: การ์ด → อัตราผ่าน → ตัวกรอง → ตาราง):

```tsx
      {!isBuyers && <CreditFunnelPanel />}
```

`__tests__/CustomersPage.test.tsx`:
- ใน `show()` เพิ่มก่อน `throw new Error(\`Unexpected read: ${url}\`)`:

```ts
      if (url === '/customers/credit-funnel') {
        return {
          data: {
            period: options?.params?.period ?? '30d',
            since: '2026-10-30T17:00:00.000Z',
            asOf: '2026-11-29T03:00:00.000Z',
            total: {
              checked: 3, approved: 2, contracted: 1,
              avgDaysCheckToApproved: 1, avgDaysApprovedToContract: 2, avgDaysCheckToContract: 3,
            },
            bySource: [],
          },
        };
      }
```

- เพิ่มเทส (วางใกล้เทสของการ์ดแท็บผู้สนใจ — เทสเดิมเปิดแท็บผู้สนใจด้วย `show('/customers?view=prospects')`):

```ts
it('อัตราผ่านแต่ละช่วงอยู่แท็บผู้สนใจเท่านั้น (CRM ก้อน 1B-2)', async () => {
  show('/customers?view=prospects');
  expect(await screen.findByRole('region', { name: 'อัตราผ่านแต่ละช่วง' })).toBeInTheDocument();
});

it('แท็บลูกค้าไม่โหลดอัตราผ่าน', async () => {
  show('/customers?zone=shop');
  await screen.findByRole('group', { name: 'ตัวเลขสรุป' });
  expect(mocks.get.mock.calls.some(([url]) => url === '/customers/credit-funnel')).toBe(false);
});
```

(กลุ่มการ์ดชื่อ `'ตัวเลขสรุป'` — ตัวช่วยในไฟล์เดียวกันหาแบบนี้อยู่แล้ว)

Run: `cd apps/web && npx vitest run src/pages/CustomersPage`
Expected: PASS ทุกไฟล์

- [ ] **Step 6: ตรวจรวมของงาน**

```bash
cd apps/web && npx vitest run src/pages/CustomersPage src/components/ui/native-select.inventory.test.ts
cd apps/web && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit
```

Expected: PASS · tsc exit 0

---

### Task 3: ตรวจทาน · เทสรวม · บันทึก

**Files:**
- Modify: `docs/superpowers/plans/2026-11-29-crm-credit-funnel.md` (หัวข้อ "ทำแล้ว" ท้ายไฟล์)
- Modify: `docs/superpowers/specs/2026-11-28-customer-crm-design.md` (บรรทัดสถานะ)
- Modify: `C:\Users\what_\.claude\projects\d--BESTCHOICE-APP-BESTCHOICE\memory\project_customer_crm.md`

- [ ] **Step 1: เทสรวม**

```bash
npm run build --workspace=@installment/shared
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers src/modules/credit-check --testPathIgnorePatterns "\.db\.spec" "\.integration\.spec"
cd apps/api && DATABASE_URL="postgresql://postgres:postgres@localhost:5432/crm_followup_test?schema=public" NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/customers/services/customer-credit-funnel.db.spec.ts src/modules/customers/services/customer-credit-stage.db.spec.ts --runInBand
cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p tsconfig.json
cd apps/web && npx vitest run src/pages/CustomersPage src/components/ui/native-select.inventory.test.ts
cd apps/web && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit
node tools/check-access-coverage.mjs
```

Expected: PASS ทั้งหมด · ตัวตรวจ access ไม่มีบรรทัดของ `CustomersController`

- [ ] **Step 2: ตรวจโค้ดทั้งแผน** — subagent ตรวจ: นิยามช่วงตรงหัวแผน · ที่มาตรงกับคอลัมน์ของแถว · พนักงานในระบบสิทธิ์รายคนอ่านข้อมูลไม่ได้ (403 + ด่านใน service) · route อยู่ก่อน `:id` · ข้อความไทยตรงแบบ · token สี · แก้ Critical/Important ก่อนไปต่อ

- [ ] **Step 3: ขนาดบน prod (อ่านอย่างเดียว — ส่งให้เจ้าของ/ผู้ดูแลรัน)**

```sql
-- ใบ FULL ทั้งหมดที่คำค้นกลุ่มอ่านทุกครั้งที่เปิดแท็บผู้สนใจ
SELECT count(*) FROM credit_checks WHERE deleted_at IS NULL AND check_type = 'FULL';
-- ขนาดกลุ่มของ "ปีนี้"
SELECT count(*) FROM (
  SELECT customer_id FROM credit_checks
  WHERE deleted_at IS NULL AND check_type = 'FULL'
  GROUP BY customer_id
  HAVING min(created_at) >= date_trunc('year', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok'
) t;
```

- [ ] **Step 4: บันทึก**
- **ไฟล์แผนนี้:** เพิ่มหัวข้อ `## ทำแล้ว (วันที่)` ท้ายไฟล์ เขียนสามเรื่อง: สิ่งที่ต่างจากแผน ผลรีวิว และสิ่งที่ยังไม่แก้ (อย่างน้อยหัวข้อ "ยังเปิดอยู่" ข้างล่าง)
- **สเปก:** ในบรรทัดสถานะ เปลี่ยน "1B-2 อัตราผ่านแต่ละช่วง: ยังไม่เขียนแผน" เป็น "1B-2 อัตราผ่านแต่ละช่วง: โค้ดเสร็จ เทสผ่าน รอเจ้าของสั่ง commit (`docs/superpowers/plans/2026-11-29-crm-credit-funnel.md`)"
- **memory `project_customer_crm.md`:** ในบรรทัด 1B เติมสถานะ 1B-2 และคำตัดสิน 29 พ.ย. (แยกตามที่มาอย่างเดียว · ไม่มีการกดดูรายชื่อ)
- **ไม่ commit**
- **รายงานเจ้าของ:** ลำดับ deploy (API ก่อนหรือพร้อมเว็บ) และเรื่องที่ต้อง commit พร้อม 1A/1C/1B-1

---

## ยังเปิดอยู่ (รู้ตัวก่อนลงมือ — รายงานเจ้าของตอนจบ)

1. **พนักงานในระบบสิทธิ์รายคน (ที่ไม่ใช่เจ้าของ) ไม่เห็นส่วนนี้:** route ไม่มีขอบเขตรายคน guard จึงตอบ 403 และหน้าเว็บซ่อนส่วนนี้ เจ้าของและผู้ใช้ระบบสิทธิ์เดิมยังเห็นตามปกติ ถ้าจะเปิดให้กลุ่มนี้ ต้องทำ boundary ที่นับเฉพาะลูกค้าในขอบเขตและตรวจสิทธิ์อ่านเครดิตครบ (แบบการ์ดเครดิตของ 1B-1)
2. **"เครดิตผ่าน" นับผลอนุมัติทุกใบ:** รวมใบที่ภายหลังถูกแทนด้วยผลอนุมัติใหม่ หรือถูกถอนเพราะผู้จัดการแก้ผลตรวจเครดิตเป็นไม่ผ่าน ตาราง `credit_approvals` ไม่เก็บเหตุผลที่ถูกแทน จึงแยกสองกรณีนี้ไม่ได้
3. **วันที่ทำสัญญาคือวันสร้างร่าง (`createdAt`) ไม่ใช่วันเปิดใช้:** ตาราง contracts ไม่มีคอลัมน์วันเปิดใช้ ถ้าร่างค้างหลายวันก่อนเปิดใช้ วันเฉลี่ย "ผ่านถึงสัญญา" จะสั้นกว่าจริง
4. **ที่มาคือที่มาปัจจุบัน ไม่ใช่ ณ วันที่เช็ค:** ลูกค้าที่ภายหลังคุยผ่านห้องแชทช่องอื่นอาจย้ายแถว (แบบเดียวกับคอลัมน์ "ที่มา")
5. **ไม่แยกสาขา (คำตัดสินเจ้าของ 29 พ.ย.):** ถ้าต้องการภายหลัง ต้องเพิ่มช่องสาขาให้ใบตรวจเครดิตก่อน และข้อมูลเก่าจะเป็น "ไม่ระบุสาขา"
6. **กลุ่มนับทุกคนที่เช็คครั้งแรกในช่วง:** รวมลูกค้าที่ซื้อแล้ว (อยู่แท็บลูกค้า) ลูกค้าที่ติดป้ายหลุด และลูกค้าทดสอบ (ไม่ได้กรอง marker ข้อมูลทดสอบ)
7. **คำค้นกลุ่มอ่านใบ FULL ทั้งตารางทุกครั้งที่โหลด:** ใช้ `groupBy` + `having` และหน้าเว็บเก็บแคช 3 นาที SQL ใน Task 3 ขั้นที่ 3 บอกขนาด ถ้าโตเกินหลักหมื่นค่อยทำแคชหรือสรุปรายวัน
8. **ข้อความว่างและข้อความ error ไม่อยู่ในแบบ:** "ยังไม่มีลูกค้าเช็คเครดิตครั้งแรกในช่วงนี้" และ "โหลดอัตราผ่านไม่สำเร็จ · ลองใหม่" ต้องให้เจ้าของดูตอนรายงาน
9. **Deploy:** CI ไม่บังคับให้ API ขึ้นก่อนเว็บ แต่เว็บใหม่บน API เก่าได้ 404 ซึ่งหน้าเว็บซ่อนส่วนนี้ จึงไม่มีหน้าจอพังในช่วงนั้น
10. **ต้อง commit พร้อม 1A/1C/1B-1:** แผนนี้แก้ `customer-query.service.ts` ซึ่งมีการแก้ของ 1B-1 ค้างอยู่ จึง commit แยกจาก 1B-1 ไม่ได้ ถ้าไม่ได้แยกการแก้รายบรรทัด
11. **"ทำสัญญาแล้ว" ไม่ตรงกับนิยาม "ซื้อแล้ว" ของแท็บลูกค้า:**
    - ตารางนี้ไม่นับสัญญาที่ยกเลิก (`CANCELED`) แต่นับสัญญาที่เปลี่ยนเครื่องแล้ว (`EXCHANGED`/`DEFECT_EXCHANGED`)
    - ชุด `CUSTOMER_BOUGHT_CONTRACT_STATUSES` ที่ใช้ตัดสินว่าใครอยู่แท็บลูกค้ากลับกันทั้งสองข้อ
    - ผลคือลูกค้าที่สัญญาเดียวถูกเปิดใช้แล้วยกเลิก อยู่แท็บลูกค้า แต่ตารางนี้นับว่า "ยังไม่ทำสัญญา"
    - ตั้งใจแบบนี้ (ยกเลิก = ย้อนรายการหมด) แต่ต้องบอกเจ้าของ
12. **ยังไม่มีเทสระดับ HTTP ของระบบสิทธิ์รายคน:** ข้อ "ไม่ใช่เจ้าของได้ 403 / เจ้าของได้ 200" ยืนยันจากเทสของ service (จำลอง `currentPartyQuery`) และจากการอ่าน `access-policy.ts` เท่านั้น ควรเพิ่มสองเคสใน `access-party-queries.integration.spec.ts` (ต้องรันบน Mac)
13. **ต้นทุนต่อการโหลดหนึ่งครั้ง:**
    - เงื่อนไข `customer: { deletedAt: null }` ใน `groupBy` ทำให้ต้อง join ตาราง customers ด้วย ย้ายไปกรองที่ `customer.findMany` ได้ผลเท่ากัน
    - การอ่านสี่ชุด (ผลอนุมัติ/สัญญา/ลูกค้า/ห้องแชท) ยังทำทีละชุด รวบเป็น `Promise.all` ได้
    - ทำเมื่อข้อมูลโต (ดูข้อ 7)
14. **คำ "ส่งสเตทเม้นแล้ว อย่างน้อยหนึ่งใบ" อาจเกินจริงเล็กน้อย:** API สร้างใบ FULL ที่ไม่มีไฟล์สเตทเม้นได้ (`CreateCreditCheckDto.statementFiles` ไม่มี `ArrayMinSize`) ให้บอกเจ้าของพร้อมข้อ 8
15. **เปลี่ยนช่วงเวลาแล้วกล่องรอโหลดกระพริบ และช่วงเวลากลับเป็นค่าเริ่มเมื่อสลับแท็บ:** ช่วงเวลาเก็บเป็น state ในคอมโพเนนต์ ใช้ `keepPreviousData` ได้ถ้าเจ้าของต้องการ

## ทำแล้ว (2026-11-29)

ทำตามแผน Task 1–2 ด้วย subagent ทีละงาน ทุกงานผ่านการตรวจโดยไม่มีข้อต้องแก้ จากนั้นตรวจรอบสุดท้ายทั้งแผน · **ยังไม่ commit**

**ต่างจากแผน**
- **Task 1 — ตัวช่วยสร้างสินค้าในเทสฐานข้อมูล:** ใช้ `select: { id: true }` เพราะ Prisma client ที่ generate ไว้ในเครื่องเก่ากว่าสคีมา (ยังมี `products.finance_price`) · ไม่ได้รัน `prisma generate`
- **Task 1 — ตัวตรวจ access manifest:** `tools/check-access-coverage.mjs` ใช้บน Windows ไม่ได้ (path แบบ backslash + CRLF ทำให้ฟ้องทุก route) จึงตรวจกับสำเนาที่แปลงแล้ว ผลคือไม่มี error · ผู้ควบคุมคำนวณรหัส `surface` ซ้ำเองได้ตรงกัน (`eebe51d7f0ca1dc88f8f`)
- **Task 2 — เทส:**
  - เทสแรกของส่วนอัตราผ่านรอข้อมูลด้วย `findByText` เพราะตอนแรกส่วนนี้แสดงกล่องรอโหลด
  - เทสของหน้าให้ส่วนอัตราผ่านไม่มีข้อมูล เพราะหัวตาราง "ที่มา" / "เครดิต…" ชนกับเทสเดิมที่หาหัวคอลัมน์ชื่อเดียวกัน
- **หลังตรวจรอบสุดท้าย:**
  - ลบ import ที่ไม่ได้ใช้
  - ไม่ลองซ้ำเมื่อได้ 401/429 (ตามกติกาของ QueryClient กลาง)
  - ตารางมีชื่อสำหรับโปรแกรมอ่านหน้าจอ และคอลัมน์แรกเป็นหัวแถว
  - ปุ่ม "ลองใหม่" กดไม่ได้ระหว่างโหลด
  - เทสไม่ต้องรอการลองซ้ำจริง

**ผลรีวิวรอบสุดท้าย** — "รวมได้": ไม่มี Critical/Important · ข้อเล็กที่ไม่ได้แก้บันทึกไว้ในข้อ 11–15

**เทส** (เครื่อง Windows · Docker `installment-postgres` · ฐาน `crm_followup_test`) — รอบก่อนแก้หลังรีวิว:
- **API unit** `src/modules/customers` + `credit-check`: 609/612
  - 3 เทสที่ล้มอยู่ใน `customer-document-file.spec.ts` ซึ่งไม่ใช่ไฟล์ของแผนนี้ หมดเวลาเพราะเครื่องรันหนัก รันเดี่ยวผ่าน 4/4
- **เทสฐานข้อมูล:** 6/6
- **ตรวจ type:** API ผ่าน · เว็บผ่าน
- **เว็บ vitest:** 10 ไฟล์ 125 เทส

หลังแก้: เว็บ vitest `CustomersPage` + native-select 7 ไฟล์ 93 เทส · API `customer-query-view` + `customer-source` 40/40 · ตรวจ type ทั้ง API และเว็บผ่าน · หัวแถวของตารางใช้ `<td scope="row">` ไม่ใช่ `<th>`

**ลำดับ deploy:** ขึ้นก่อนหรือหลังกันก็ได้ — API เก่าตอบ 404 ให้เส้นทางนี้ (ตกไปที่ `:id`) และหน้าเว็บซ่อนส่วนนี้ · commit พร้อม 1A/1C/1B-1 (ข้อ 10)
