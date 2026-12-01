# หน้าร้าน: ดาวน์ขั้นต่ำเรท 1 รายรุ่น — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เรท 1 บนหน้าร้านใช้ดาวน์ขั้นต่ำรายรุ่นจากราคากลาง (`PricingTemplate.rate1DownPayment`) เป็นพื้น เมื่อราคาผ่อนของเครื่องเท่าราคาผ่อน BESTCHOICE ของราคากลาง

**Architecture:** ตัวช่วยเดียว `templateRate1Down(terms, installmentPrice)` ตัดสินว่าดาวน์รายรุ่นใช้ได้ไหม · การ์ด (`ShopCatalogService`) และหน้ารายละเอียด (`InstallmentPreviewService.previewBc`) ใช้ขั้นต่ำ = max(ดาวน์รายรุ่น, ขั้นต่ำ % ปัดขึ้นหลักร้อย) ผ่าน `calcBcInstallment` ตัวเดิม (parity การ์ด = หน้ารายละเอียด) · หน้ารายละเอียดคืน `minDownAmount` ของเรท 1 ให้เครื่องคิดบนเว็บ

**Tech Stack:** NestJS + Prisma (jest) · React 18 + Vite + TanStack Query (vitest) · `decimal.js`

**Spec:** `docs/superpowers/specs/2026-11-30-web-shop-rate1-model-down-design.md`

## Global Constraints

- เรท 2 (GFIN) ห้ามเปลี่ยนผลใด ๆ — `previewGfin`, `quoteCardRate2`, `rate2Quoter` ให้ผลเท่าเดิมทุกตัวเลข
- ดาวน์รายรุ่นใช้ได้เฉพาะเมื่อ `positiveDecimal(terms.bcPrice)` **เท่ากับ** ราคาผ่อนของเครื่องที่ใช้คิด (กติกาเดียวกับ `products-stock-sort.ts`) — ราคาต่าง / ไม่มีแถว / ดาวน์ว่างหรือ ≤ 0 = ไม่ใช้
- ขั้นต่ำเรท 1 = ค่าที่มากกว่าระหว่าง ดาวน์รายรุ่น กับ `downFromPct(ราคาผ่อน, config.minDownPct)` — รุ่นที่ไม่มีดาวน์รายรุ่นต้องได้ตัวเลขเดิมทุกตัว
- ต่ำกว่าขั้นต่ำ = คิดที่ขั้นต่ำ + `atMinimum` (การ์ด: `downAtMinimum`) · ไม่ส่งดาวน์ = คิดที่ขั้นต่ำ ไม่มีธง
- เพดานดาวน์การ์ด `MAX_CARD_DOWN_RATIO` 0.90 คงเดิม
- อ่านราคากลางไม่ได้ = เรท 1 ใช้ขั้นต่ำ % (การ์ด/หน้ารายละเอียดต้องยังขึ้น) + `logger.warn` + `Sentry.captureException(err, { tags: { subsystem: 'shop-template-terms' } })` · การ์ดไม่มีกล่องเรท 2 (เหมือนเดิมเมื่ออ่านไม่ได้)
- ไม่แตะ: การสร้างสัญญา · บอทขาย · หน้าจอพนักงาน · `products-stock-sort.ts` เปลี่ยนเฉพาะให้เรียกตัวช่วย (ผลเท่าเดิม)
- ข้อความบนหน้าเว็บเป็นภาษาไทย · ห้าม `git commit` / push (เจ้าของยังไม่สั่ง) — ส่งงานเป็นไฟล์ที่แก้ใน working tree
- รันเทส API: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest <files>` · web-shop: `cd apps/web-shop && npx vitest run --pool=threads <files>`

---

### Task 1: ตัวช่วยดาวน์รายรุ่น + การ์ดหน้าร้าน

**Files:**
- Modify: `apps/api/src/utils/pricing-template-terms.util.ts` (เพิ่ม `templateRate1Down`)
- Modify: `apps/api/src/modules/products/products-stock-sort.ts:115-121` (ใช้ตัวช่วย)
- Create: `apps/api/src/modules/shop-catalog/shop-template-terms.util.ts` (โหลดราคากลางแบบไม่ล้ม)
- Modify: `apps/api/src/modules/shop-catalog/shop-catalog.service.ts` (`listGroupedByModel`, `listRelated`, `rate2Quoter`, `rate1For`, `installmentFor`)
- Test: `apps/api/src/utils/pricing-template-terms.util.spec.ts` (สร้างถ้ายังไม่มี / เพิ่ม describe ถ้ามี)
- Test: `apps/api/src/modules/shop-catalog/shop-catalog.rate1-model-down.spec.ts` (ใหม่)

**Interfaces:**
- Produces:
  - `templateRate1Down(terms: TemplateTerms | null | undefined, installmentPrice: { toString(): string } | number | null | undefined): number | null`
  - `loadShopTemplateTerms(prisma: PrismaService, products: Array<ProductTemplateFields & { id: string }>, logger: Logger): Promise<Map<string, TemplateTerms | null> | null>` — `null` = อ่านไม่ได้ (log + Sentry แล้ว)
  - Task 2 ใช้ทั้งสองตัว

- [ ] **Step 1: เทสตัวช่วย (แดง)**

```ts
// apps/api/src/utils/pricing-template-terms.util.spec.ts
import { Prisma } from '@prisma/client';
import { templateRate1Down, type TemplateTerms } from './pricing-template-terms.util';

const terms = (over: Partial<TemplateTerms> = {}): TemplateTerms => ({
  bcPrice: '19900',
  rate1TermMonths: 12,
  rate1DownPayment: '5000',
  rate2TermMonths: null,
  ...over,
});

describe('templateRate1Down — ดาวน์เรท 1 ของราคากลาง ใช้เมื่อราคาผ่อนตรง', () => {
  it('ราคาผ่อนเท่าราคากลาง → ดาวน์ของราคากลาง (รับได้ทั้ง number / Decimal)', () => {
    expect(templateRate1Down(terms(), 19900)).toBe(5000);
    expect(templateRate1Down(terms(), new Prisma.Decimal('19900.00'))).toBe(5000);
  });
  it('ราคาผ่อนต่างจากราคากลาง → null', () => {
    expect(templateRate1Down(terms(), 18900)).toBeNull();
  });
  it('ไม่มีราคากลาง / ไม่มีราคาผ่อน / ราคากลางไม่มีราคาผ่อนหรือดาวน์ → null', () => {
    expect(templateRate1Down(null, 19900)).toBeNull();
    expect(templateRate1Down(undefined, 19900)).toBeNull();
    expect(templateRate1Down(terms(), null)).toBeNull();
    expect(templateRate1Down(terms({ bcPrice: null }), 19900)).toBeNull();
    expect(templateRate1Down(terms({ rate1DownPayment: null }), 19900)).toBeNull();
    expect(templateRate1Down(terms({ rate1DownPayment: '0' }), 19900)).toBeNull();
  });
});
```

- [ ] **Step 2: รัน — ต้องแดง** (`templateRate1Down` is not exported)

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/utils/pricing-template-terms.util.spec.ts`

- [ ] **Step 3: เขียนตัวช่วย** — ต่อท้าย `pricing-template-terms.util.ts`

```ts
/**
 * ดาวน์เรท 1 ของราคากลาง — ใช้เฉพาะเมื่อราคาผ่อนของเครื่องเท่าราคาผ่อน BESTCHOICE ของราคากลาง
 * (กติกาเดียวของหน้าสต๊อก หน้าร้าน และหน้ารายละเอียด) · ราคาต่าง / ไม่มีแถว / ไม่มีดาวน์ = null
 */
export function templateRate1Down(
  terms: TemplateTerms | null | undefined,
  installmentPrice: { toString(): string } | number | null | undefined,
): number | null {
  if (!terms || installmentPrice == null) return null;
  const price = positiveDecimal(installmentPrice.toString());
  const bcPrice = positiveDecimal(terms.bcPrice);
  if (!price || !bcPrice || !bcPrice.equals(price)) return null;
  return positiveDecimal(terms.rate1DownPayment)?.toNumber() ?? null;
}
```

- [ ] **Step 4: ให้หน้าสต๊อกเรียกตัวช่วย** — `products-stock-sort.ts` แทนส่วน `downAmount:` (บรรทัด ~115-121)

```ts
      const quote = computeDefaultBcInstallment(
        row.value == null ? null : new Decimal(row.value).toNumber(),
        configs.get(row.category),
        {
          months: template?.rate1TermMonths,
          downAmount: templateRate1Down(template, price),
        },
      );
```
เพิ่ม `templateRate1Down` ใน import จาก `../../utils/pricing-template-terms.util` · ถ้า `positiveDecimal` ในไฟล์นี้ไม่มีผู้ใช้อื่นแล้วให้ลบ import ทิ้ง

- [ ] **Step 5: รันเทสตัวช่วย + เทสหน้าสต๊อก — ต้องเขียว**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/utils/pricing-template-terms.util.spec.ts src/modules/products`

- [ ] **Step 6: ตัวโหลดราคากลางแบบไม่ล้ม** — สร้าง `apps/api/src/modules/shop-catalog/shop-template-terms.util.ts`

```ts
import type { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { PrismaService } from '../../prisma/prisma.service';
import { loadTemplateTerms, type TemplateTerms } from '../../utils/pricing-template-terms.util';
import type { ProductTemplateFields } from '../../utils/product-finance-price.util';

/**
 * ราคากลางของเครื่องในคำขอหน้าร้าน — อ่านครั้งเดียว อ่านไม่ได้ต้องไม่ทำให้หน้าล้ม
 * null = อ่านไม่ได้ (log + Sentry แล้ว) · ผู้เรียกใช้ขั้นต่ำ % ของเรท 1 และไม่มีกล่องเรท 2
 */
export async function loadShopTemplateTerms(
  prisma: PrismaService,
  products: Array<ProductTemplateFields & { id: string }>,
  logger: Logger,
): Promise<Map<string, TemplateTerms | null> | null> {
  try {
    return await loadTemplateTerms(prisma, products);
  } catch (err) {
    logger.warn(
      `อ่านราคากลางของหน้าร้านไม่ได้ในคำขอนี้: ${err instanceof Error ? err.message : String(err)}`,
    );
    Sentry.captureException(err, { tags: { subsystem: 'shop-template-terms' } });
    return null;
  }
}
```

- [ ] **Step 7: เทสการ์ด (แดง)** — สร้าง `apps/api/src/modules/shop-catalog/shop-catalog.rate1-model-down.spec.ts`

ใช้ฟิกซ์เจอร์ชุดเดียวกับ `shop-catalog.installment-parity.spec.ts` (ราคาผ่อน 19,900 · มือ 2 · ขั้นต่ำ 15% → 3,000 · 12 งวด) แต่ prisma mock มี `pricingTemplate.findMany`
ไม่ใส่ mock ของ GFIN (`gfinModelMapping` ฯลฯ ไม่มี — เรท 2 ล้มในตัวมันเองแล้วการ์ดไม่มีกล่องเรท 2 ซึ่งไม่ใช่สิ่งที่เทสนี้ดู)

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ShopCatalogService } from './shop-catalog.service';
import { InstallmentPreviewService } from './installment-preview.service';
import { PrismaService } from '../../prisma/prisma.service';

const INTEREST_CONFIG = {
  id: 'c1',
  minDownPaymentPct: new Prisma.Decimal('0.15'),
  storeCommissionPct: new Prisma.Decimal('0.10'),
  vatPct: new Prisma.Decimal('0.07'),
  minInstallmentMonths: 5,
  maxInstallmentMonths: 12,
  interestRate: new Prisma.Decimal('0.0417'),
  rates: [{ months: 12, ratePct: new Prisma.Decimal('0.50'), deletedAt: null }],
};

function usedUnit(over: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    brand: 'Apple',
    model: 'iPhone 14 Pro',
    storage: '128GB',
    color: 'ดำ',
    category: 'PHONE_USED',
    deviceOrigin: null,
    cashPrice: 17900,
    installmentPrice: 19900,
    financePrice: null,
    conditionGrade: 'A',
    batteryHealth: null,
    hasBox: null,
    warrantyExpireDate: null,
    warrantyExpired: null,
    stockInDate: null,
    imeiSerial: null,
    gallery: [],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  };
}

/** แถวราคากลางของ iPhone 14 Pro 128GB มือ 2 — ราคาผ่อน 19,900 ดาวน์เรท 1 = rate1Down */
function template(over: Record<string, unknown> = {}) {
  return {
    id: 't1',
    brand: 'Apple',
    model: 'iPhone 14 Pro',
    storage: '128GB',
    category: 'PHONE_USED',
    hasWarranty: false,
    deviceOrigin: 'UNSPECIFIED',
    installmentBestchoicePrice: new Prisma.Decimal('19900'),
    rate1TermMonths: 12,
    rate1DownPayment: new Prisma.Decimal('5000'),
    rate2TermMonths: null,
    ...over,
  };
}

describe('การ์ดหน้าร้าน: ดาวน์ขั้นต่ำเรท 1 รายรุ่น (สเปค 2026-11-30)', () => {
  let catalog: ShopCatalogService;
  let preview: InstallmentPreviewService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      product: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      interestConfig: { findFirst: jest.fn().mockResolvedValue(INTEREST_CONFIG) },
      companyInfo: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ vatRegistered: true, vatRate: new Prisma.Decimal('0.07') }),
      },
      pricingTemplate: { findMany: jest.fn().mockResolvedValue([template()]) },
      systemConfig: { findFirst: jest.fn() },
    };
    const mod: TestingModule = await Test.createTestingModule({
      providers: [
        ShopCatalogService,
        InstallmentPreviewService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    catalog = mod.get(ShopCatalogService);
    preview = mod.get(InstallmentPreviewService);
  });

  it('ค่าตั้งต้น: ราคาผ่อนเท่าราคากลาง → ดาวน์รายรุ่น 5,000 (ไม่ใช่ 15% = 3,000) ไม่มีธง', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ downAmount: 5000 });
    expect(list.data[0]).not.toHaveProperty('downAtMinimum');
  });

  it('ราคาผ่อนต่างจากราคากลาง → ขั้นต่ำ 15% เดิม (3,000 · ค่างวด 2,409)', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit({ installmentPrice: 19900 })]);
    prisma.pricingTemplate.findMany.mockResolvedValue([
      template({ installmentBestchoicePrice: new Prisma.Decimal('20900') }),
    ]);
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ downAmount: 3000, monthlyPaymentFrom: 2409 });
  });

  it('ดาวน์รายรุ่นต่ำกว่า 15% → ใช้ 15% (ค่าที่มากกว่า)', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    prisma.pricingTemplate.findMany.mockResolvedValue([
      template({ rate1DownPayment: new Prisma.Decimal('2000') }),
    ]);
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ downAmount: 3000, monthlyPaymentFrom: 2409 });
  });

  it('อ่านราคากลางไม่ได้ → การ์ดยังขึ้นด้วยขั้นต่ำ 15%', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    prisma.pricingTemplate.findMany.mockRejectedValue(new Error('db down'));
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ downAmount: 3000, monthlyPaymentFrom: 2409 });
  });

  it('ใส่เงินดาวน์ต่ำกว่าดาวน์รายรุ่น → การ์ดคิดที่ 5,000 + ธง · ตัดรายการ/nextDownFrom ใช้ 5,000', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    const atFloor = await catalog.listGroupedByModel({ downAmount: 4000 });
    // ไม่มีเรท 2 ในเทสนี้ ⇒ เงิน 4,000 ไม่พอเรท 1 (ต้อง 5,000) → ถูกตัด
    expect(atFloor.data).toHaveLength(0);
    expect(atFloor.overBudgetCount).toBe(1);
    expect(atFloor.nextDownFrom).toBe(5000);

    const enough = await catalog.listGroupedByModel({ downAmount: 5000 });
    expect(enough.data[0]).toMatchObject({ downAmount: 5000 });
    expect(enough.data[0]).not.toHaveProperty('downAtMinimum');
  });

  it('ส่ง downPct (เว็บรุ่นเก่า) ที่ได้ดาวน์ต่ำกว่าดาวน์รายรุ่น → ยกขึ้นเป็น 5,000', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    const list = await catalog.listGroupedByModel({ downPct: 20 });
    expect(list.data[0]).toMatchObject({ downAmount: 5000 });
  });

  it('การ์ดกลุ่ม (มือ 1): ราคาผ่อนต่ำสุดของกลุ่มเทียบราคากลางของเครื่องตัวอย่าง', async () => {
    prisma.product.groupBy.mockResolvedValue([
      {
        brand: 'Apple',
        model: 'iPhone 14 Pro',
        storage: '128GB',
        category: 'PHONE_NEW',
        deviceOrigin: null,
        _min: { cashPrice: 17900, installmentPrice: 19900 },
        _max: { createdAt: new Date('2026-01-01T00:00:00Z') },
        _count: { id: 2 },
      },
    ]);
    prisma.product.findFirst.mockResolvedValue({
      id: 'n1',
      gallery: [],
      conditionGrade: null,
      installmentPrice: 19900,
      financePrice: null,
      warrantyExpired: null,
      warrantyExpireDate: null,
    });
    prisma.pricingTemplate.findMany.mockResolvedValue([
      template({ category: 'PHONE_NEW' }),
    ]);
    const list = await catalog.listGroupedByModel({});
    expect(list.data[0]).toMatchObject({ kind: 'GROUP', downAmount: 5000 });
  });

  it('parity: การ์ดค่าตั้งต้น = หน้ารายละเอียดที่ customDownAmount 5,000', async () => {
    prisma.product.findMany.mockResolvedValue([usedUnit()]);
    prisma.product.findFirst.mockResolvedValue({
      ...usedUnit(),
      installmentPrice: new Prisma.Decimal('19900'),
      prices: [],
      deletedAt: null,
    });
    const list = await catalog.listGroupedByModel({});
    const p = await preview.preview({
      productId: 'u1',
      provider: 'BC',
      months: 12,
      customDownAmount: 5000,
    });
    expect(p.available).toBe(true);
    expect(list.data[0].monthlyPaymentFrom).toBe(Math.ceil(p.monthlyPayment!));
    expect(list.data[0].downAmount).toBe(p.downAmount);
  });

  it('listRelated: การ์ดรุ่นอื่นใช้ดาวน์รายรุ่นเหมือนกัน', async () => {
    prisma.product.findFirst
      .mockResolvedValueOnce({ id: 'head', model: 'iPhone 13' })
      .mockResolvedValue({
        ...usedUnit(),
        installmentPrice: 19900,
      });
    prisma.product.groupBy.mockResolvedValue([
      {
        brand: 'Apple',
        model: 'iPhone 14 Pro',
        storage: '128GB',
        category: 'PHONE_USED',
        deviceOrigin: null,
        _min: { cashPrice: 17900, installmentPrice: 19900 },
        _count: { id: 1 },
      },
    ]);
    const related = await catalog.listRelated('head');
    expect(related[0]).toMatchObject({ downAmount: 5000 });
  });
});
```

- [ ] **Step 8: รัน — ต้องแดง** (ค่าตั้งต้นได้ 3,000 แทน 5,000)

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-catalog/shop-catalog.rate1-model-down.spec.ts`

- [ ] **Step 9: แก้ `shop-catalog.service.ts`**

9.1 imports: เพิ่ม `templateRate1Down, type TemplateTerms` จาก `../../utils/pricing-template-terms.util` และ `loadShopTemplateTerms` จาก `./shop-template-terms.util` · `loadTemplateTerms` จะไม่ถูกใช้ในไฟล์นี้แล้ว — ลบ import

9.2 `installmentFor` — เพิ่ม `modelDown` ในตัวเลือก และยกดาวน์ขึ้นเมื่อดาวน์จาก % ต่ำกว่า (ไม่แตะทางที่ส่ง `downAmount` มา):

```ts
  private installmentFor(
    installmentPrice: number | null,
    config: BcConfig | null,
    opts?: { downPct?: number; months?: number; downAmount?: number; modelDown?: number | null },
  ): { monthly: number; downAmount: number; months: number } | null {
    if (installmentPrice == null || installmentPrice <= 0) return null;
    if (!config || config.allowedMonths.length === 0) return null;

    const requested = opts?.months;
    const months =
      requested != null && config.allowedMonths.includes(requested)
        ? requested
        : config.allowedMonths[config.allowedMonths.length - 1];

    const price = new Decimal(installmentPrice);
    const cap = price.mul(MAX_CARD_DOWN_RATIO).floor();
    const down =
      opts?.downAmount != null
        ? // เงินดาวน์เป็นบาท: เกินเพดานใช้เพดาน — ส่งเป็น customDownAmount แบบเดียวกับหน้ารายละเอียด
          { customDownAmount: Decimal.min(opts.downAmount, cap) }
        : {
            downPct: Decimal.max(
              opts?.downPct != null ? new Decimal(opts.downPct).div(100) : config.minDownPct,
              config.minDownPct,
            ),
          };

    let result = calcBcInstallment({ installmentPrice: price, months, config, ...down });
    // ดาวน์ขั้นต่ำรายรุ่น (ราคากลาง) — ดาวน์จาก % ต่ำกว่าก็ยกขึ้น (สเปค 2026-11-30 ดาวน์รายรุ่น)
    if (
      opts?.downAmount == null &&
      opts?.modelDown != null &&
      result.isValid &&
      result.downAmount.lt(opts.modelDown)
    ) {
      result = calcBcInstallment({
        installmentPrice: price,
        months,
        config,
        customDownAmount: Decimal.min(opts.modelDown, cap),
      });
    }
    if (!result.isValid) return null;
    return {
      monthly: Math.ceil(result.monthlyPayment.toNumber()),
      downAmount: Math.ceil(result.downAmount.toNumber()),
      months,
    };
  }
```

9.3 `rate1For` — รับ `modelDown` แล้วส่งต่อให้ทั้งทางค่าตั้งต้นและขั้นต่ำ (ทาง `downAmount: budget` ไม่ต้องส่ง):

```ts
  private rate1For(
    installmentPrice: number | null,
    config: BcConfig | null,
    opts: { downPct?: number; months?: number; budget: number | null; modelDown?: number | null },
  ): {
    quote: { monthly: number; downAmount: number; months: number } | null;
    minDown: number | null;
    atMinimum: boolean;
  } {
    if (opts.budget == null) {
      return {
        quote: this.installmentFor(installmentPrice, config, {
          downPct: opts.downPct,
          months: opts.months,
          modelDown: opts.modelDown,
        }),
        minDown: null,
        atMinimum: false,
      };
    }
    const floor = this.installmentFor(installmentPrice, config, {
      months: opts.months,
      modelDown: opts.modelDown,
    });
    if (!floor) return { quote: null, minDown: null, atMinimum: false };
    if (opts.budget < floor.downAmount) {
      return { quote: floor, minDown: floor.downAmount, atMinimum: true };
    }
    return {
      quote: this.installmentFor(installmentPrice, config, {
        months: opts.months,
        downAmount: opts.budget,
      }),
      minDown: floor.downAmount,
      atMinimum: false,
    };
  }
```
อัปเดต docblock ของ `rate1For`: บรรทัดแรกของรายการเพิ่ม "ดาวน์ขั้นต่ำเรท 1 = ค่าที่มากกว่าระหว่างดาวน์รายรุ่น (ราคากลาง) กับขั้นต่ำ %"

9.4 `rate2Quoter` — รับราคากลางที่โหลดแล้วแทนการโหลดเอง (ผลเรท 2 เท่าเดิม):

```ts
  private async rate2Quoter(
    products: Array<{ /* ชนิดเดิมทุกช่อง */ }>,
    budget: number | null,
    terms: Map<string, TemplateTerms | null> | null,
  ): Promise<(id: string) => { card: CardRate2 | null; minDown: number | null }> {
    const none = { card: null, minDown: null };
    // อ่านราคากลางไม่ได้ = ไม่มีกล่องเรท 2 (เหมือนเดิม — log/Sentry อยู่ที่ loadShopTemplateTerms แล้ว)
    if (products.length === 0 || terms === null) return () => none;
    try {
      const ctx = await loadShopGfinContext(this.prisma);
      // …ส่วนที่เหลือเดิมทุกบรรทัด (ใช้ `terms.get(p.id)`)
```
คงชนิดของ `products` เดิมทุกช่อง · บล็อก `catch` เดิมคงไว้ทั้งหมด

9.5 `listGroupedByModel` — ย้ายอาร์เรย์ที่เคยส่งเข้า `rate2Quoter` ไปเป็นตัวแปร `cardProducts` แล้วโหลดราคากลางครั้งเดียว:

```ts
    const cardProducts = [ /* อาร์เรย์เดิมที่ส่งเข้า rate2Quoter ทุกบรรทัด */ ];
    const terms = await loadShopTemplateTerms(
      this.prisma,
      cardProducts.map((p) => ({ ...p, brand: p.brand ?? '' })),
      this.logger,
    );
    const rate2For = await this.rate2Quoter(cardProducts, budget, terms);
```
การ์ดกลุ่ม: `const rate1 = this.rate1For(minInstallment, configs.get(g.category) ?? null, { ...rate1Opts, modelDown: templateRate1Down(sample ? terms?.get(sample.id) : null, minInstallment) });`
การ์ดเครื่อง: `const unitInstallment = u.installmentPrice != null ? Number(u.installmentPrice) : null;` แล้ว `this.rate1For(unitInstallment, usedConfig, { ...rate1Opts, modelDown: templateRate1Down(terms?.get(u.id), unitInstallment) })`

9.6 `listRelated` — โหลดราคากลางของเครื่องตัวอย่างแล้วส่ง `modelDown`:

```ts
    const relatedTerms = await loadShopTemplateTerms(
      this.prisma,
      groups.flatMap((g, index) => {
        const sample = samples.get(rawSamples[index]?.id ?? '');
        if (!sample) return [];
        return [
          {
            id: sample.id,
            brand: g.brand ?? '',
            model: g.model,
            storage: g.storage ?? null,
            category: g.category,
            deviceOrigin: g.deviceOrigin ?? null,
            warrantyExpired: sample.warrantyExpired ?? null,
            warrantyExpireDate: sample.warrantyExpireDate ?? null,
          },
        ];
      }),
      this.logger,
    );
```
(วางก่อน `return Promise.all(…)`) แล้วในแต่ละกลุ่ม:
`const quote = this.installmentFor(installment, configs.get(g.category) ?? null, { modelDown: templateRate1Down(sample ? relatedTerms?.get(sample.id) : null, installment) });`

- [ ] **Step 10: รันเทสใหม่ + เทสหน้าร้านทั้งโฟลเดอร์ — ต้องเขียวทั้งหมด** (เทสเดิมที่ไม่มี `pricingTemplate` ใน mock ต้องยังผ่านเพราะตัวโหลดไม่ล้ม)

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-catalog src/utils/pricing-template-terms.util.spec.ts src/modules/products`

- [ ] **Step 11: type check** — `NODE_OPTIONS=--max-old-space-size=6144 ./tools/check-types.sh api` → 0 errors

---

### Task 2: หน้ารายละเอียด — `previewBc` ใช้ขั้นต่ำรายรุ่น + คืน `minDownAmount`

**Files:**
- Modify: `apps/api/src/modules/shop-catalog/installment-preview.service.ts` (`previewBc`, `PreviewResult` docblock)
- Test: `apps/api/src/modules/shop-catalog/installment-preview.service.spec.ts` (เพิ่ม describe)

**Interfaces:**
- Consumes: `templateRate1Down`, `loadShopTemplateTerms` จาก Task 1
- Produces: คำตอบ BC มี `minDownAmount: number` เสมอ (ทั้ง `available: true` และ `reason: 'invalid'`) = ขั้นต่ำเรท 1 เป็นบาท — Task 3 อ่านช่องนี้

- [ ] **Step 1: เทส (แดง)** — เพิ่ม describe ใหม่ใน `installment-preview.service.spec.ts` ใต้ describe `'BC: เงินดาวน์ต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ + atMinimum (สเปค 2026-11-30)'` (ใช้ฟิกซ์เจอร์เดียวกัน: ราคาผ่อน 19,900 มือ 2 ขั้นต่ำ 15% = 3,000)

```ts
  describe('BC: ดาวน์ขั้นต่ำรายรุ่นของราคากลาง (สเปค 2026-11-30 ดาวน์รายรุ่น)', () => {
    const TEMPLATE = {
      id: 't1', brand: 'Apple', model: 'iPhone 14 Pro', storage: '128GB', category: 'PHONE_USED',
      hasWarranty: false, deviceOrigin: 'UNSPECIFIED',
      installmentBestchoicePrice: new Prisma.Decimal('19900'),
      rate1TermMonths: 12, rate1DownPayment: new Prisma.Decimal('5000'), rate2TermMonths: null,
    };
    beforeEach(() => {
      prisma.product.findFirst.mockResolvedValue({
        id: 'p1',
        installmentPrice: new Prisma.Decimal('19900'),
        prices: [],
        category: 'PHONE_USED',
        brand: 'Apple',
        model: 'iPhone 14 Pro',
        storage: '128GB',
        deviceOrigin: null,
        warrantyExpired: null,
        warrantyExpireDate: null,
        deletedAt: null,
      });
      prisma.interestConfig.findFirst.mockResolvedValue({
        id: 'c1',
        minDownPaymentPct: new Prisma.Decimal('0.15'),
        storeCommissionPct: new Prisma.Decimal('0.10'),
        vatPct: new Prisma.Decimal('0.07'),
        minInstallmentMonths: 5,
        maxInstallmentMonths: 12,
        interestRate: new Prisma.Decimal('0.0417'),
        rates: [{ months: 12, ratePct: new Prisma.Decimal('0.50'), deletedAt: null }],
      });
      prisma.pricingTemplate.findMany.mockResolvedValue([TEMPLATE]);
    });

    it('ไม่ส่งดาวน์ → คิดที่ 5,000 ไม่มีธง · minDownAmount 5,000', async () => {
      const r = await service.preview({ productId: 'p1', provider: 'BC', months: 12 });
      expect(r).toMatchObject({ available: true, downAmount: 5000, minDownAmount: 5000 });
      expect(r).not.toHaveProperty('atMinimum');
    });

    it('บาทต่ำกว่า 5,000 (แต่ไม่ต่ำกว่า 15%) → คิดที่ 5,000 + ธง', async () => {
      const base = await service.preview({ productId: 'p1', provider: 'BC', months: 12 });
      const low = await service.preview({ productId: 'p1', provider: 'BC', months: 12, customDownAmount: 4000 });
      expect(low).toMatchObject({ available: true, downAmount: 5000, monthlyPayment: base.monthlyPayment, atMinimum: true });
    });

    it('% ที่ได้บาทต่ำกว่า 5,000 → คิดที่ 5,000 + ธง', async () => {
      const low = await service.preview({ productId: 'p1', provider: 'BC', months: 12, downPct: 0.2 });
      expect(low).toMatchObject({ available: true, downAmount: 5000, atMinimum: true });
    });

    it('ส่ง 5,000 พอดี / สูงกว่า → ตามที่ส่ง ไม่มีธง', async () => {
      const exact = await service.preview({ productId: 'p1', provider: 'BC', months: 12, customDownAmount: 5000 });
      const more = await service.preview({ productId: 'p1', provider: 'BC', months: 12, customDownAmount: 6000 });
      expect(exact).toMatchObject({ downAmount: 5000 });
      expect(exact).not.toHaveProperty('atMinimum');
      expect(more).toMatchObject({ downAmount: 6000 });
      expect(more).not.toHaveProperty('atMinimum');
    });

    it('ราคาผ่อนต่างจากราคากลาง → ขั้นต่ำ 15% เดิม · minDownAmount 3,000', async () => {
      prisma.pricingTemplate.findMany.mockResolvedValue([
        { ...TEMPLATE, installmentBestchoicePrice: new Prisma.Decimal('20900') },
      ]);
      const r = await service.preview({ productId: 'p1', provider: 'BC', months: 12 });
      expect(r).toMatchObject({ available: true, downAmount: 3000, minDownAmount: 3000 });
    });

    it('อ่านราคากลางไม่ได้ → ขั้นต่ำ 15% (ไม่ล้ม)', async () => {
      prisma.pricingTemplate.findMany.mockRejectedValue(new Error('db down'));
      const r = await service.preview({ productId: 'p1', provider: 'BC', months: 12, customDownAmount: 4000 });
      expect(r).toMatchObject({ available: true, downAmount: 4000, minDownAmount: 3000 });
      expect(r).not.toHaveProperty('atMinimum');
    });

    it('คำตอบที่คิดไม่ได้ยังแนบ minDownAmount', async () => {
      const r = await service.preview({ productId: 'p1', provider: 'BC', months: 3 });
      expect(r).toMatchObject({ available: false, reason: 'invalid', minDownAmount: 5000 });
    });
  });
```
(เคสสุดท้าย: 3 งวดต่ำกว่า minInstallmentMonths 5 ⇒ `calcBcInstallment` ตอบ invalid — ถ้าในโค้ดจริงคืนเหตุผลอื่น ให้ใช้งวดที่ทำให้ได้ `reason: 'invalid'` แล้วบันทึกไว้ในรายงาน)

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-catalog/installment-preview.service.spec.ts`

- [ ] **Step 3: แก้ `previewBc`**

3.1 imports: `import { Logger } from '@nestjs/common';` (รวมกับ `Injectable` เดิม) · `templateRate1Down` จาก `../../utils/pricing-template-terms.util` · `loadShopTemplateTerms` จาก `./shop-template-terms.util` · ใน class: `private readonly logger = new Logger(InstallmentPreviewService.name);`

3.2 เปลี่ยนชนิดพารามิเตอร์ `product` ของ `previewBc` เป็นชนิดเดียวกับ `previewGfin` (`id`, `brand`, `model`, `storage`, `category: ProductCategory`, `deviceOrigin`, `warrantyExpired`, `warrantyExpireDate`) — ผู้เรียกส่ง `product` ตัวเดิมได้เลย

3.3 ตัวคำนวณ (แทนบล็อกตั้งแต่ `const requestedAmount` ถึงการเรียก `calcBcInstallment`):

```ts
    // ขั้นต่ำเรท 1 = ค่าที่มากกว่าระหว่างดาวน์รายรุ่นของราคากลาง กับขั้นต่ำ % ปัดขึ้นหลักร้อย (สเปค 2026-11-30 ดาวน์รายรุ่น)
    const pctFloor = downFromPct(installmentPrice, config.minDownPct);
    const terms = await loadShopTemplateTerms(
      this.prisma,
      [{ ...product, brand: product.brand ?? '' }],
      this.logger,
    );
    const modelDown = templateRate1Down(terms?.get(product.id), installmentPrice);
    const modelFloor =
      modelDown != null && new Decimal(modelDown).gt(pctFloor) ? new Decimal(modelDown) : null;
    const floorAmount = modelFloor ?? pctFloor;

    // สเปค 2026-11-30: ดาวน์ที่ส่งมาต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ + atMinimum (เดิมตอบ invalid)
    const requestedAmount =
      dto.customDownAmount !== undefined ? new Decimal(dto.customDownAmount) : undefined;
    const requestedPct = dto.downPct !== undefined ? new Decimal(dto.downPct) : undefined;
    const belowPct =
      requestedAmount !== undefined
        ? requestedAmount.lt(pctFloor)
        : requestedPct !== undefined && requestedPct.lt(config.minDownPct);
    const requestedBaht =
      requestedAmount ??
      (requestedPct !== undefined ? downFromPct(installmentPrice, requestedPct) : undefined);
    const belowModel =
      modelFloor !== null && requestedBaht !== undefined && requestedBaht.lt(modelFloor);
    const atMinimum = belowPct || belowModel;
    // ไม่ส่งดาวน์ หรือต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ (ขั้นต่ำรายรุ่นส่งเป็นบาท · ขั้นต่ำ % ให้เครื่องคิดใช้ % ของ config)
    const useFloor = atMinimum || requestedBaht === undefined;
    const result = calcBcInstallment({
      installmentPrice,
      months: dto.months,
      downPct: useFloor ? undefined : requestedPct,
      customDownAmount: useFloor ? (modelFloor ?? undefined) : requestedAmount,
      config,
    });
```

3.4 คำตอบ: เพิ่ม `const minDownAmount = floorAmount.toNumber();` คู่กับ `minDownPct` แล้วใส่ `minDownAmount` ในคำตอบ `invalid` และคำตอบ `available: true`
3.5 docblock ของ `PreviewResult.minDownAmount`: "ดาวน์ขั้นต่ำเป็นบาท — BC: ค่าที่มากกว่าระหว่างดาวน์รายรุ่นของราคากลางกับขั้นต่ำ % (ทุกคำตอบ BC) · GFIN: ดาวน์ขั้นต่ำของเรท 2"

- [ ] **Step 4: รันเทส preview + parity + เทสหน้าร้านทั้งโฟลเดอร์ — ต้องเขียว** (เทสเดิมของ BC ต้องผ่านโดยไม่แก้ ยกเว้นเทสที่เทียบคำตอบ BC ทั้งก้อนด้วย `toEqual` ซึ่งได้ช่อง `minDownAmount` เพิ่ม — แก้เฉพาะเพิ่มช่องนั้นแล้วบันทึกในรายงาน)

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npx jest src/modules/shop-catalog`

- [ ] **Step 5: type check** — `NODE_OPTIONS=--max-old-space-size=6144 ./tools/check-types.sh api` → 0 errors

---

### Task 3: เครื่องคิดหน้ารายละเอียด (web-shop) ใช้ขั้นต่ำเรท 1 จาก server

**Files:**
- Modify: `apps/web-shop/src/components/InstallmentCalculatorCard.tsx`
- Test: `apps/web-shop/src/components/InstallmentCalculatorCard.test.tsx`

**Interfaces:**
- Consumes: คำตอบ BC มี `minDownAmount` (Task 2) · API รุ่นเก่าไม่มี → พฤติกรรมเดิม

- [ ] **Step 1: เทส (แดง)** — เพิ่ม describe ท้ายไฟล์ (ใช้ helper `setup` / `answer` / `provider` / `requests` เดิมในไฟล์)

```tsx
describe('ดาวน์ขั้นต่ำเรท 1 รายรุ่นจาก server (minDownAmount ของเรท 1)', () => {
  // ราคาผ่อน 19,900 · 15% = 3,000 · ดาวน์รายรุ่น 5,000
  it('ยังไม่แตะช่อง → ช่องขึ้นเป็น 5,000 บาท · เรท 1 ขอใหม่ด้วย customDownAmount=5000 · เรท 2 ยังไม่ส่งดาวน์', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 5000, minDownPct: 15, minDownAmount: 5000 });
    await answer([requests[1]], 1800, {
      downAmount: 0,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    await waitFor(() => expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(5000));
    expect(screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์')).toHaveValue(25);
    const lastBc = requests.filter((r) => provider(r) === 'BC').at(-1)!;
    expect(lastBc.params.get('customDownAmount')).toBe('5000');
    expect(
      requests.filter((r) => provider(r) === 'GFIN').every((r) => !r.params.has('customDownAmount')),
    ).toBe(true);
  });

  it('ข้อความขั้นต่ำเป็นบาทของเรท 1 (ไม่ใช่ 15%) เมื่อเรท 2 คิดไม่ได้', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 5000, minDownPct: 15, minDownAmount: 5000 });
    await act(async () => requests[1].resolve({ data: { available: false } }));
    expect(
      await screen.findByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ ฿5,000'),
    ).toBeInTheDocument();
  });

  it('เรท 2 ไม่ต้องวางดาวน์ → ข้อความ "ขั้นต่ำ เรท 1 ฿5,000 · เรท 2 ไม่ต้องวางดาวน์"', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 5000, minDownPct: 15, minDownAmount: 5000 });
    await answer([requests[1]], 1800, { downAmount: 0, minDownAmount: 0 });
    expect(
      await screen.findByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ เรท 1 ฿5,000 · เรท 2 ไม่ต้องวางดาวน์'),
    ).toBeInTheDocument();
  });

  it('เรท 2 ขั้นต่ำสูงกว่า → พิมพ์ 20% (3,980→4,000) เตือนแล้วปรับเป็น 25% (฿5,000)', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 5000, minDownPct: 15, minDownAmount: 5000 });
    await answer([requests[1]], 1800, { downAmount: 6000, minDownAmount: 6000 });
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.change(pct, { target: { value: '20' } });
    expect(await screen.findByText('ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น 25% (฿5,000)')).toBeInTheDocument();
    fireEvent.blur(pct);
    expect(pct).toHaveValue(25);
  });

  it('server ส่ง minDownAmount ไม่สูงกว่าขั้นต่ำ % → พฤติกรรมเดิม (ช่องเป็น %)', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 3000, minDownPct: 15, minDownAmount: 3000 });
    await answer([requests[1]], 1800, { downAmount: 0, minDownAmount: 0 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์')).toHaveValue(15);
    expect(requests.filter((r) => provider(r) === 'BC')).toHaveLength(1);
  });
});
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/web-shop && npx vitest run --pool=threads src/components/InstallmentCalculatorCard.test.tsx`

- [ ] **Step 3: แก้ `InstallmentCalculatorCard.tsx`**

3.1 `PreviewResponse.minDownAmount` docblock: "ดาวน์ขั้นต่ำเป็นบาท — เรท 1: รวมดาวน์รายรุ่นของราคากลาง · เรท 2: ขั้นต่ำของเรท 2 (ไม่มีใน API รุ่นเก่า)"

3.2 effect ที่ยกช่องขึ้นเป็นขั้นต่ำเรท 1 (เดิมดู `bcResult?.minDownPct`):

```tsx
  useEffect(() => {
    const bcMinPct = bcResult?.minDownPct;
    if (bcMinPct == null) return;
    setMinDownPct(bcMinPct);
    // ไม่ได้เปิดด้วย ?down= และลูกค้ายังไม่พิมพ์ → ขึ้นเป็นขั้นต่ำเรท 1 (เรท 2 ไม่กระทบ — ยังไม่ส่งดาวน์จนกว่าจะแก้ช่อง)
    if (seeded || downTyped.current) return;
    const modelFloor = bcResult?.minDownAmount;
    if (modelFloor != null && modelFloor > minDownAmountFromPct(installmentPrice, bcMinPct / 100)) {
      // ดาวน์ขั้นต่ำรายรุ่น (ราคากลาง) สูงกว่า % — ช่องเป็นบาทนั้น เรท 1 ขอใหม่ที่บาทนั้น (ไม่มีป้าย)
      setDownMode('AMOUNT');
      setDownAmountInput(modelFloor);
      setDownPct(Math.round((modelFloor / installmentPrice) * 100));
      return;
    }
    if (downMode === 'PCT') setDownPct((p) => Math.max(p, bcMinPct));
  }, [bcResult?.minDownPct, bcResult?.minDownAmount, seeded, downMode, installmentPrice]);
```

3.3 ขั้นต่ำของช่อง + ข้อความ (แทนบล็อกตั้งแต่ `const bcMinAmount` ถึง `const minimumHint`):

```tsx
  // ขั้นต่ำเรท 1 เป็นบาท: % ของตั้งค่าดอกเบี้ย หรือดาวน์รายรุ่นที่ server ส่งมา (ค่าที่มากกว่า · API รุ่นเก่าไม่มี = %)
  const pctMinAmount = minDownAmountFromPct(installmentPrice, minDownPct / 100);
  const bcMinAmount = Math.max(pctMinAmount, bcResult?.minDownAmount ?? 0);
  // ช่องเงินดาวน์ช่องเดียวใช้ร่วมสองเรท: ขั้นต่ำของช่อง = ขั้นต่ำที่ต่ำกว่าของสองเรท (สเปค 2026-11-30 หัวข้อ 6)
  const floorAmount = gfinMin != null ? Math.min(bcMinAmount, gfinMin) : bcMinAmount;
  // ขั้นต่ำเป็น % = % ของเรท 1 เมื่อขั้นต่ำเท่าขั้นต่ำ % · ไม่งั้น % จำนวนเต็มที่เล็กที่สุดที่ปัดแล้วถึงขั้นต่ำบาท
  let floorPct = minDownPct;
  if (floorAmount !== pctMinAmount) {
    floorPct = floorAmount < pctMinAmount ? 0 : minDownPct;
    while (
      floorPct < MAX_DOWN_PCT &&
      minDownAmountFromPct(installmentPrice, floorPct / 100) < floorAmount
    ) {
      floorPct += 1;
    }
  }
  // คิดเรท 2 ไม่ได้ (หรือ API รุ่นเก่า) = ข้อความของเรท 1 อย่างเดียว · ขั้นต่ำรายรุ่นบอกเป็นบาท
  const minimumHint =
    gfinMin != null
      ? `ขั้นต่ำ เรท 1 ฿${formatNumber(bcMinAmount)} · เรท 2 ${
          gfinMin === 0 ? 'ไม่ต้องวางดาวน์' : `฿${formatNumber(gfinMin)}`
        }`
      : bcMinAmount > pctMinAmount
        ? `ขั้นต่ำ ฿${formatNumber(bcMinAmount)}`
        : `ขั้นต่ำ ${minDownPct}% (฿${formatNumber(bcMinAmount)})`;
```

- [ ] **Step 4: รันเทสเครื่องคิดทั้งไฟล์ — ต้องเขียว** (เทสเดิมต้องผ่านโดยไม่แก้)

Run: `cd apps/web-shop && npx vitest run --pool=threads src/components/InstallmentCalculatorCard.test.tsx`

- [ ] **Step 5: type check + lint ของ web-shop**

Run: `cd apps/web-shop && npx tsc --noEmit -p . && npx eslint src/components/InstallmentCalculatorCard.tsx src/components/InstallmentCalculatorCard.test.tsx`
