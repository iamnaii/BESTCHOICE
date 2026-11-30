# หน้าร้าน: ใส่เงินดาวน์แล้วคิดค่างวดทั้งสองเรท — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ลูกค้าพิมพ์เงินดาวน์ X บาทที่หน้า `/products` แล้วการ์ดทุกใบบอกค่างวดของทั้งเรท 1 และเรท 2 ที่ดาวน์ X (ไม่ถึงขั้นต่ำของเรทไหน = เรทนั้นแสดงที่ดาวน์ขั้นต่ำพร้อมป้าย "ดาวน์ขั้นต่ำ") และหน้ารายละเอียดเครื่องที่กดเข้าไปเปิดทั้งสองเรทที่ X ด้วยตัวเลขเดียวกัน

**Architecture:** ตัวคิดเรท 2 ใน `packages/shared` (`calcGfinInstallment`) ได้ช่อง `customerDownAmount` (ดาวน์ที่ลูกค้าวางเป็นบาท) · `computeShopGfinQuote` (API — ที่เดียวของเรท 2 หน้าร้าน) ใช้ช่องนี้ ตัดสินขั้นต่ำ/เพดาน และคืน `atMinimum` + `minDownAmount` · การ์ด (`GET /shop/products` สถานะ ②) และหน้ารายละเอียด (`GET /shop/installment-preview`) เรียกตัวเดียวกัน ⇒ ตัวเลขตรงกันโดยโครงสร้าง (เทสต์ parity บังคับ) · เรท 1 ที่เงินไม่ถึงขั้นต่ำถูกยกขึ้นทั้งการ์ดและ preview BC · หน้าเว็บแสดงป้าย "ดาวน์ขั้นต่ำ" จากธงของ server เท่านั้น

**Tech Stack:** decimal.js + vitest (`packages/shared`) · NestJS + jest (API) · React + TanStack Query + vitest/testing-library + Playwright (web-shop)

**Spec:** `docs/superpowers/specs/2026-11-30-web-shop-rate2-follows-down-design.md` (เจ้าของอนุมัติ 2026-11-30 รวมถ้อยคำบรรทัดขั้นต่ำ) — หัวข้อ 4 นิยาม · 5 การ์ด · 6 หน้ารายละเอียด · 7 ฝั่งระบบ · 8 ทดสอบ · 9 นอกขอบเขต
แทนบางส่วนของ `docs/superpowers/specs/2026-11-25-web-shop-free-down-design.md` (ข1 · หัวข้อ 3 แผนเรท 2 ของการ์ด · หัวข้อ 4 กติกากล่องล่างในสถานะ ② · หัวข้อ 7 คำขอเรท 2)

## Global Constraints

- ทำใน worktree `d:\BESTCHOICE APP\BESTCHOICE\.worktrees\shop-rate2-down` branch `feat/shop-rate2-follows-down` (แตกจาก origin/main `9e9bc4c02`) เท่านั้น — ทุก path นับจาก root ของ worktree · **ห้ามแตะ** working tree หลัก `d:\BESTCHOICE APP\BESTCHOICE` และ worktree อื่น
- **ห้าม `git commit` / `git push` / เปิด PR จนกว่าเจ้าของจะสั่งตรง ๆ** — ทุก task จบที่ "Checkpoint"
- งานนี้แยกจาก PR 1 (`docs/superpowers/plans/2026-11-30-web-shop-catalog-filter-fixes.md`) — สองงานแตะ `shop-catalog.service.ts` คนละเมธอด
- **ตัวคิดเรท 2 ตัวเดียว** — ห้ามเขียนสูตรแปลงบาทเป็น % ชุดที่สอง (ทั้ง API และเว็บ) · การ์ดกับ preview ต้องผ่าน `computeShopGfinQuote`
- ดาวน์เรท 2 = X ปัดขึ้นหลักร้อย (`roundUpToStep`) · เพดาน = 90% ของราคาขายเรท 2 ปัดลงหลักร้อย · ยอดจัดต้อง > 0
- ดาวน์เรท 2 ไม่เกินดาวน์ขั้นต่ำ → ใช้แผนขั้นต่ำตัวเดียวกับค่าตั้งต้น (ดาวน์เท่ากันได้ค่างวดเท่ากันทั้งสถานะ ① และ ②) · `atMinimum` = X **น้อยกว่า** ดาวน์ขั้นต่ำ (ไม่ใช่เทียบหลังปัด)
- **ห้ามส่งราคาส่ง / ส่วนลดดาวน์ / ราคาขายเรท 2 (`financePrice`) ออกหน้าร้าน** · storefront ยังตัด `financedAmount` / `totalWithVat` ของเรท 2 (`toStorefrontPreview`) · ธงที่เพิ่มต้องไม่พาตัวเลขภายในออก
- สถานะ ① (ไม่ใส่อะไร) และ ③ (ติ๊กฟรีดาวน์) **ผลเดิมทุกตัวเลข** · `freeDownCount` / ตัวกรองฟรีดาวน์ / `nextDownFrom` / `overBudgetCount` คิดจากดาวน์ขั้นต่ำของสองเรทเหมือนเดิม
- ห้ามบอกเกณฑ์ว่าใครได้เรทไหน (คำตัดสินเจ้าของ) — ข้อความใหม่มีแค่ "ดาวน์ขั้นต่ำ" และบรรทัดขั้นต่ำที่อนุมัติแล้ว: `ขั้นต่ำ เรท 1 ฿3,700 · เรท 2 ไม่ต้องวางดาวน์` / `… · เรท 2 ฿900` (ต่อท้าย `พิมพ์เป็น % หรือเป็นบาทก็ได้ · ` เดิม) · คิดเรท 2 ไม่ได้ = ข้อความเดิม `ขั้นต่ำ 15% (฿3,000)`
- ธงในคำตอบ API ใส่เฉพาะเมื่อเป็น true (`...(x ? { atMinimum: true } : {})`) — เทสต์ `toEqual` เดิมของสถานะ ① ต้องไม่เปลี่ยน
- เว็บต้องทนกับ API รุ่นเก่า (CI deploy เว็บไม่รอ API): ไม่มี `minDownAmount` → ช่องเงินดาวน์ใช้ขั้นต่ำเรท 1 แบบเดิม · ไม่มีธง → ไม่มีป้าย · ยังส่ง `downPct` คู่กับ `customDownAmount` ให้เรท 2 (API เก่าใช้ %)
- ห้ามแตะ MDM · ห้ามแตะผู้เรียกฝั่งพนักงาน (`apps/web/src/pages/ProductDetailPage/utils/gfinQuote.ts` ฯลฯ — ไม่ส่ง `customerDownAmount` = ผลเดิม)
- ข้อความ UI ภาษาไทย `leading-snug` · สถานะไม่บอกด้วยสีอย่างเดียว (ป้ายเป็นคำ) · ไม่มีสีใหม่
- คำสั่งรันเทสต์ API: จาก `apps/api` ใช้ `NODE_OPTIONS=--max-old-space-size=8192 npm test -- <ไฟล์>` (มี `pretest` build `packages/shared` ให้เอง)
- Prettier ตรวจบนรูป LF: `tr -d '\r' < <ไฟล์> | npx prettier --stdin-filepath <ไฟล์> --check` — ตรวจไฟล์ที่สร้างใหม่

---

### Task 0: เตรียม worktree

**Files:** ไม่มี

- [ ] **Step 1: ติดตั้งแพ็กเกจในตัว worktree**

worktree นี้ยังไม่มี `node_modules` ⇒ ตอนนี้ `@installment/shared` ถูกหาเจอที่ working tree หลัก (โค้ดเก่า 277 commit) — งานนี้แก้ `packages/shared` จึงต้องติดตั้งในตัว worktree

```bash
cd "/d/BESTCHOICE APP/BESTCHOICE/.worktrees/shop-rate2-down"
git status --short   # คาดว่ามีแค่ spec + สองแผนนี้ (ยังไม่ commit)
npm install
npm run build --workspace=@installment/shared
cd apps/api && npx prisma generate && npx prisma generate --schema=prisma-finance/schema.prisma
```

Expected: `ls -la node_modules/@installment/shared` ชี้ไป `.worktrees/shop-rate2-down/packages/shared`

- [ ] **Step 2: Checkpoint**

---

### Task 1: ตัวคิดเรท 2 รับดาวน์เป็นบาท (`packages/shared`)

**Files:**
- Modify: `packages/shared/src/installment-calc.types.ts` (`GfinCalcInput` ราวบรรทัด 84)
- Modify: `packages/shared/src/installment-calc.ts` (`calcGfinInstallment` ราวบรรทัด 105–111)
- Test: `packages/shared/src/installment-calc.gfin.test.ts` (เพิ่ม describe ต่อจาก "canonical worked example")

**Interfaces:**
- Produces: `GfinCalcInput.customerDownAmount?: Decimal` — ส่ง = ดาวน์จริง (`downAmountActual`) = ค่านั้นปัดขึ้นหลักร้อย · `downAmountByFormula` = ดาวน์จริง + `downDiscount` · `financedAmount` = ราคาส่ง − ดาวน์ตามสูตร · `downPct` ในผล = ดาวน์ตามสูตร ÷ ราคาส่ง · ไม่ส่ง = ผลเดิมทุกตัว · **ไม่ตรวจขั้นต่ำ/เพดาน** (ผู้เรียกตรวจ)

- [ ] **Step 1: เขียนเทสต์ (ต้องแดง)**

เพิ่มใน `installment-calc.gfin.test.ts` ต่อจาก describe `'calcGfinInstallment — canonical worked example'`:

```ts
describe('calcGfinInstallment — customerDownAmount (ดาวน์เป็นบาท · สเปค 2026-11-30)', () => {
  // ราคาส่ง 22,500 (21,500 + OVER 1,000) · ราคาผ่อน 19,900 → ส่วนลดดาวน์ 2,600
  const base = {
    product: productIphone14Pro128Used,
    months: 12,
    mapping: mapping14Pro128,
    overpriceRule: overpriceIphone14Hand2,
    rateFactor: factor12,
  };

  it('ดาวน์จริง = เงินที่วาง · ดาวน์ตามสูตร = เงินที่วาง + ส่วนลด · ยอดจัด = ราคาผ่อน − เงินที่วาง', () => {
    const out = calcGfinInstallment({
      ...base,
      installmentPrice: new Decimal('19900'),
      customerDownAmount: new Decimal('10000'),
    });
    expect(out.isValid).toBe(true);
    expect(out.downAmountActual.toFixed(2)).toBe('10000.00');
    expect(out.downAmountByFormula.toFixed(2)).toBe('12600.00');
    expect(out.financedAmount.toFixed(2)).toBe('9900.00');
    // ceil(9,900 × 0.179238) + 100 = 1,775 + 100
    expect(out.monthlyPayment.toFixed(2)).toBe('1875.00');
    expect(out.downPct.toFixed(2)).toBe('0.56');
  });

  it('ไม่ลงหลักร้อย → ปัดขึ้นก่อนคิด (4,250 → 4,300)', () => {
    const out = calcGfinInstallment({
      ...base,
      installmentPrice: new Decimal('19900'),
      customerDownAmount: new Decimal('4250'),
    });
    expect(out.downAmountActual.toFixed(2)).toBe('4300.00');
    expect(out.downAmountByFormula.toFixed(2)).toBe('6900.00');
    expect(out.financedAmount.toFixed(2)).toBe('15600.00');
    expect(out.monthlyPayment.toFixed(2)).toBe('2897.00');
  });

  it('ราคาผ่อนเกินราคาส่ง (ไม่มีส่วนลด) → ดาวน์ตามสูตร = เงินที่วาง', () => {
    const out = calcGfinInstallment({
      ...base,
      installmentPrice: new Decimal('25000'),
      customerDownAmount: new Decimal('10000'),
    });
    expect(out.priceAboveSubmit).toBe(true);
    expect(out.downDiscount.toFixed(2)).toBe('0.00');
    expect(out.downAmountByFormula.toFixed(2)).toBe('10000.00');
    expect(out.downAmountActual.toFixed(2)).toBe('10000.00');
    expect(out.financedAmount.toFixed(2)).toBe('12500.00');
    expect(out.monthlyPayment.toFixed(2)).toBe('2341.00');
  });

  it('ส่งทั้ง downPct และ customerDownAmount → ใช้เงินที่วาง', () => {
    const out = calcGfinInstallment({
      ...base,
      installmentPrice: new Decimal('19900'),
      downPct: new Decimal('0.5'),
      customerDownAmount: new Decimal('10000'),
    });
    expect(out.downAmountActual.toFixed(2)).toBe('10000.00');
  });

  it('ไม่ส่ง customerDownAmount → ผลเดิม (4,200 · 2,923)', () => {
    const out = calcGfinInstallment({ ...base, installmentPrice: new Decimal('19900') });
    expect(out.downAmountActual.toFixed(2)).toBe('4200.00');
    expect(out.monthlyPayment.toFixed(2)).toBe('2923.00');
  });
});
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd packages/shared && npx vitest run src/installment-calc.gfin.test.ts`
Expected: FAIL (TS/`customerDownAmount` ไม่มีผล — ดาวน์ยังเป็น 4,200)

- [ ] **Step 3: เพิ่มช่องใน type**

ใน `GfinCalcInput` (`installment-calc.types.ts`) ต่อจาก `downPct?: Decimal;`:

```ts
  /**
   * เงินดาวน์ที่ลูกค้าวางเป็นบาท (ชนะ downPct) — ปัดขึ้นหลักร้อย แล้วดาวน์ตามสูตรที่แจ้ง GFIN = ค่านี้ + ส่วนลดดาวน์
   * ⇒ ดาวน์จริง = ค่านี้ (ปัดแล้ว) · เว็บหน้าร้าน (สเปค 2026-11-30) · ไม่ส่ง = ผลเดิม · **ไม่ตรวจขั้นต่ำ/เพดาน — ผู้เรียกตรวจเอง**
   */
  customerDownAmount?: Decimal;
```

- [ ] **Step 4: ใช้ช่องในตัวคิด**

ใน `calcGfinInstallment` (`installment-calc.ts`) แทนสองบรรทัด:

```ts
  const resolvedDownPct = downPct ?? new Decimal('0.30');
  const downAmountByFormula = round2(gfinSubmitPrice.mul(resolvedDownPct));
```

ด้วย:

```ts
  // เงินดาวน์ที่ลูกค้าวางเป็นบาท (สเปค 2026-11-30): ปัดขึ้นหลักร้อยก่อน แล้วดาวน์ตามสูตรที่แจ้ง GFIN = เงินนั้น + ส่วนลดดาวน์
  // ⇒ ดาวน์จริงด้านล่าง = เงินที่วาง · ยอดจัด = ราคาส่ง − ดาวน์ตามสูตร
  const customerDown =
    input.customerDownAmount !== undefined
      ? roundUpToStep(Decimal.max(input.customerDownAmount, 0))
      : null;
  const pctDown = downPct ?? new Decimal('0.30');
  const downAmountByFormula = customerDown
    ? round2(customerDown.add(downDiscount))
    : round2(gfinSubmitPrice.mul(pctDown));
  const resolvedDownPct = customerDown
    ? gfinSubmitPrice.gt(0)
      ? downAmountByFormula.div(gfinSubmitPrice)
      : new Decimal(0)
    : pctDown;
```

(คอมเมนต์ "default เดิม 30% คงไว้เพื่อผู้เรียกเก่า …" เหนือบรรทัดเดิมคงไว้เหนือ `pctDown` · บรรทัด `downAmountActual` / `financedAmount` ต่อจากนี้ไม่แก้)

- [ ] **Step 5: รัน — ต้องเขียว + ชุดเต็มของ shared**

Run: `cd packages/shared && npx vitest run src/installment-calc.gfin.test.ts && npx vitest run`
Expected: PASS ทั้งหมด

- [ ] **Step 6: build shared (API ใช้ dist)**

Run: `cd "/d/BESTCHOICE APP/BESTCHOICE/.worktrees/shop-rate2-down" && npm run build --workspace=@installment/shared`
Expected: ไม่มี error

- [ ] **Step 7: Checkpoint**

---

### Task 2: API — `computeShopGfinQuote` ดาวน์เป็นบาท + ธงขั้นต่ำ · `quoteCardRate2` คืนแผนและขั้นต่ำ

**Files:**
- Modify: `apps/api/src/modules/shop-catalog/shop-gfin-quote.util.ts`
- Test: `apps/api/src/modules/shop-catalog/shop-gfin-quote.util.spec.ts`

**Interfaces:**
- Consumes: `GfinCalcInput.customerDownAmount` (Task 1) · `roundUpToStep`, `DOWN_PAYMENT_STEP` จาก `@installment/shared`
- Produces:
  - `computeShopGfinQuote(plan, { product, salePrice, settings, factor, downPct?: Decimal, downAmount?: number })` → ok: `{ ok: true; monthlyPayment; downAmount; financedAmount; months; minDownAmount: number; atMinimum: boolean }`
  - `CardRate2 = { down: number; monthly: number; months: number; atMinimum?: boolean }` (`atMinimum` มีเฉพาะเมื่อ true)
  - `quoteCardRate2(ctx, product, salePrice, templateMonths, downAmount?: number): { card: CardRate2; minDown: number } | null`

- [ ] **Step 1: แก้เทสต์เดิม + เขียนเทสต์ใหม่ (ต้องแดง)**

ใน `shop-gfin-quote.util.spec.ts`:

1.1 เพิ่ม `quoteCardRate2` และ `type ShopGfinContext` ใน import จาก `./shop-gfin-quote.util`

1.2 แทนเทสต์ `'ตัวอย่างหลัก: ราคา 19,900 → ดาวน์ 4,200 ผ่อน 2,923 × 12'`:

```ts
  it('ตัวอย่างหลัก: ราคา 19,900 → ดาวน์ 4,200 ผ่อน 2,923 × 12 · ดาวน์ขั้นต่ำ 4,200', () => {
    // ราคาส่ง 22,500 · ดาวน์ตามสูตร 6,750 − ส่วนต่าง 2,600 = 4,150 → ปัดขึ้นหลักร้อย 4,200
    expect(quote('19900')).toEqual({
      ok: true,
      monthlyPayment: 2923,
      downAmount: 4200,
      financedAmount: 15750,
      months: 12,
      minDownAmount: 4200,
      atMinimum: false,
    });
  });
```

1.3 แทนเทสต์ `'ไม่ส่ง % ดาวน์ = ดาวน์ขั้นต่ำ · ส่งต่ำกว่าขั้นต่ำ = ยกขึ้นเป็นขั้นต่ำ'`:

```ts
  it('ไม่ส่ง % ดาวน์ = ดาวน์ขั้นต่ำ · ส่งต่ำกว่าขั้นต่ำ = ยกขึ้นเป็นขั้นต่ำ + atMinimum', () => {
    expect(quote('19900', { downPct: new Decimal('0.10') })).toEqual({
      ...quote('19900'),
      atMinimum: true,
    });
  });
```

1.4 เพิ่มต่อท้าย describe `computeShopGfinQuote`:

```ts
  describe('ดาวน์เป็นบาท (downAmount — สเปค 2026-11-30)', () => {
    it('มากกว่าขั้นต่ำ → ดาวน์ = เท่าที่ส่ง · ยอดจัด = ราคาขาย − ดาวน์', () => {
      expect(quote('19900', { downAmount: 10000 })).toEqual({
        ok: true,
        monthlyPayment: 1875,
        downAmount: 10000,
        financedAmount: 9900,
        months: 12,
        minDownAmount: 4200,
        atMinimum: false,
      });
    });

    it('ไม่ลงหลักร้อย → ปัดขึ้น (4,250 → 4,300 · 2,897)', () => {
      expect(quote('19900', { downAmount: 4250 })).toMatchObject({
        downAmount: 4300,
        financedAmount: 15600,
        monthlyPayment: 2897,
        atMinimum: false,
      });
    });

    it('ต่ำกว่าขั้นต่ำ → แผนขั้นต่ำ + atMinimum · ปัดแล้วชนขั้นต่ำก็นับว่าต่ำกว่า (4,150 < 4,200)', () => {
      for (const down of [2000, 4150]) {
        expect(quote('19900', { downAmount: down })).toEqual({ ...quote('19900'), atMinimum: true });
      }
    });

    it('เท่าขั้นต่ำพอดี → แผนขั้นต่ำตัวเดียวกับค่าตั้งต้น ไม่มีธง (ดาวน์เท่ากันได้ค่างวดเท่ากัน)', () => {
      expect(quote('19900', { downAmount: 4200 })).toEqual(quote('19900'));
    });

    it('เพดาน 90% ของราคาขาย ปัดลงหลักร้อย (17,910 → 17,900 · ยอดจัด 2,000 · 459)', () => {
      expect(quote('19900', { downAmount: 50000 })).toMatchObject({
        downAmount: 17900,
        financedAmount: 2000,
        monthlyPayment: 459,
        atMinimum: false,
      });
    });

    it('ฟรีดาวน์ (ขั้นต่ำ 0) → ใส่เงินเท่าไรได้ดาวน์เท่านั้น', () => {
      expect(quote('15000', { downAmount: 2000 })).toMatchObject({
        downAmount: 2000,
        financedAmount: 13000,
        monthlyPayment: 2431,
        minDownAmount: 0,
        atMinimum: false,
      });
    });

    it('ส่งทั้ง downPct และ downAmount → ใช้ downAmount', () => {
      expect(quote('19900', { downPct: new Decimal('0.50'), downAmount: 10000 })).toMatchObject({
        downAmount: 10000,
      });
    });
  });
```

1.5 เพิ่ม describe ใหม่ท้ายไฟล์:

```ts
describe('quoteCardRate2', () => {
  const ctx = (): ShopGfinContext => ({
    settings: SETTINGS,
    mappings: MAPPINGS,
    rules: rules(),
    factors: [FACTOR_12],
  });

  it('ไม่ส่งเงินดาวน์ → แผนค่าตั้งต้น · minDown = ดาวน์ของแผนนั้น · ไม่มีธง', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, new Decimal('19900'), null)).toEqual({
      card: { down: 4200, monthly: 2923, months: 12 },
      minDown: 4200,
    });
  });

  it('ส่งเงินดาวน์ → แผนที่เงินนั้น · minDown ยังเป็นของแผนค่าตั้งต้น', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, new Decimal('19900'), null, 10000)).toEqual({
      card: { down: 10000, monthly: 1875, months: 12 },
      minDown: 4200,
    });
  });

  it('เงินดาวน์ต่ำกว่าขั้นต่ำ → แผนขั้นต่ำ + atMinimum', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, new Decimal('19900'), null, 2000)).toEqual({
      card: { down: 4200, monthly: 2923, months: 12, atMinimum: true },
      minDown: 4200,
    });
  });

  it('ไม่มีราคาขาย → null', () => {
    expect(quoteCardRate2(ctx(), PRODUCT, null, null, 2000)).toBeNull();
  });
});
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/shop-gfin-quote.util.spec.ts`
Expected: FAIL (ไม่มี `minDownAmount` / `atMinimum` · `quoteCardRate2` คืนรูปเดิม)

- [ ] **Step 3: แก้ `shop-gfin-quote.util.ts`**

3.1 เพิ่ม import บนสุดของไฟล์ (ต่อจาก `import Decimal from 'decimal.js';`):

```ts
import { DOWN_PAYMENT_STEP, roundUpToStep } from '@installment/shared';
```

3.2 แทน `export type ShopGfinQuoteResult = ...` และฟังก์ชัน `computeShopGfinQuote` ทั้งก้อน (คอมเมนต์เหนือฟังก์ชันด้วย) ด้วย:

```ts
export type ShopGfinQuoteResult =
  | {
      ok: true;
      monthlyPayment: number;
      downAmount: number;
      financedAmount: number;
      months: number;
      /** ดาวน์ขั้นต่ำของเรท 2 เป็นบาท = ดาวน์ที่ลูกค้าวางเมื่อดาวน์ขั้นต่ำ (0 = ฟรีดาวน์) */
      minDownAmount: number;
      /** ดาวน์ที่ขอมาต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ */
      atMinimum: boolean;
    }
  | { ok: false; reason: 'no_rate_factor' | 'invalid'; errors?: string[] };

/** เพดานเงินดาวน์เรท 2 = 90% ของราคาขายเรท 2 ปัดลงหลักร้อย (ดาวน์เรท 2 เป็นหลักร้อยเสมอ · สเปค 2026-11-30 หัวข้อ 4) */
const MAX_RATE2_DOWN_RATIO = new Decimal('0.90');

/**
 * ขั้นที่ 2 — คิดดาวน์/ค่างวดของแผน · `factor` = เรทของ (งวดของแผน, % คอมของแผน) ผู้เรียกหามาให้
 * ดาวน์ (เลือกหนึ่ง — `downAmount` ชนะ):
 * - `downAmount` = เงินที่ลูกค้าวางเป็นบาท (สเปค 2026-11-30): ปัดขึ้นหลักร้อย ไม่เกินเพดาน · ไม่เกินดาวน์ขั้นต่ำ = แผนขั้นต่ำ
 *   ตัวเดียวกับค่าตั้งต้น (ดาวน์เท่ากันได้ค่างวดเท่ากัน) · `atMinimum` = เงินที่ส่ง **น้อยกว่า** ดาวน์ขั้นต่ำ
 * - `downPct` เป็นสัดส่วน (0.30) — ต่ำกว่าขั้นต่ำถูกยกขึ้น + `atMinimum`
 * - ไม่ส่งทั้งคู่ = ดาวน์ขั้นต่ำ
 * ผลลัพธ์ไม่มีราคาส่ง/ส่วนลดดาวน์ (ห้ามออกหน้าร้าน)
 */
export function computeShopGfinQuote(
  plan: ShopGfinPlan,
  input: {
    product: ShopGfinProduct;
    salePrice: Decimal;
    settings: GfinSettings;
    factor: GfinRateFactorRow | null;
    downPct?: Decimal;
    downAmount?: number;
  },
): ShopGfinQuoteResult {
  const factor = input.factor;
  if (!factor) return { ok: false, reason: 'no_rate_factor' };

  const calc = (down: { downPct?: Decimal; customerDownAmount?: Decimal }) =>
    calcGfinInstallment({
      installmentPrice: input.salePrice,
      product: {
        brand: input.product.brand ?? '',
        model: input.product.model,
        storage: input.product.storage ?? '',
        category: shopGfinCategory(input.product.category),
      },
      months: plan.months,
      ...down,
      shopCommissionPct: new Decimal(plan.commissionPct),
      contractFee: new Decimal(input.settings.contractFee),
      mapping: plan.mapping,
      overpriceRule: plan.rule,
      // เรท 2 ให้ส่วนเกินราคาเต็มเฉพาะเครื่องไทย — เครื่องนอก/ยังไม่ระบุได้ครึ่งเดียว
      deviceOrigin: input.product.deviceOrigin,
      rateFactor: factor,
    });

  const atMin = calc({ downPct: plan.minDownPct });
  if (!atMin.isValid) return { ok: false, reason: 'invalid', errors: atMin.errors };

  let result = atMin;
  let atMinimum = false;
  if (input.downAmount !== undefined) {
    const cap = input.salePrice
      .mul(MAX_RATE2_DOWN_RATIO)
      .div(DOWN_PAYMENT_STEP)
      .floor()
      .mul(DOWN_PAYMENT_STEP);
    const target = Decimal.min(roundUpToStep(new Decimal(input.downAmount)), cap);
    if (target.lte(atMin.downAmountActual)) {
      atMinimum = new Decimal(input.downAmount).lt(atMin.downAmountActual);
    } else {
      result = calc({ customerDownAmount: target });
      if (!result.isValid) return { ok: false, reason: 'invalid', errors: result.errors };
      if (result.financedAmount.lte(0)) {
        return { ok: false, reason: 'invalid', errors: ['เงินดาวน์ต้องน้อยกว่าราคาขาย'] };
      }
    }
  } else if (input.downPct !== undefined) {
    if (input.downPct.lt(plan.minDownPct)) {
      atMinimum = true;
    } else if (input.downPct.gt(plan.minDownPct)) {
      result = calc({ downPct: input.downPct });
      if (!result.isValid) return { ok: false, reason: 'invalid', errors: result.errors };
    }
  }

  return {
    ok: true,
    monthlyPayment: result.monthlyPayment.toNumber(),
    downAmount: result.downAmountActual.toNumber(),
    financedAmount: result.financedAmount.toNumber(),
    months: plan.months,
    minDownAmount: atMin.downAmountActual.toNumber(),
    atMinimum,
  };
}
```

3.3 แทน `interface CardRate2` + `quoteCardRate2` ทั้งคู่ (รวมคอมเมนต์) ด้วย:

```ts
/** แผนเรท 2 ที่การ์ดหน้ารวมแสดง — ดาวน์/ค่างวดปัดขึ้นเป็นบาทเต็ม (แบบเดียวกับเรท 1 บนการ์ด) */
export interface CardRate2 {
  down: number;
  monthly: number;
  months: number;
  /** สถานะ ②: เงินที่ลูกค้าใส่ไม่ถึงดาวน์ขั้นต่ำเรท 2 → คิดที่ขั้นต่ำ (มีเฉพาะเมื่อ true) */
  atMinimum?: boolean;
}

/**
 * แผนเรท 2 ของการ์ด (งวดตั้งต้นของเครื่องเสมอ)
 * - ไม่ส่ง `downAmount` = ค่าตั้งต้น (ดาวน์ขั้นต่ำ) = ผลเดียวกับ `/shop/installment-preview?provider=GFIN` ที่ไม่ส่งดาวน์
 * - ส่ง `downAmount` (สถานะ ② — สเปค 2026-11-30) = ที่เงินนั้น = ผลเดียวกับ preview GFIN ที่ส่ง `customDownAmount`
 * `minDown` = ดาวน์ขั้นต่ำของเรท 2 (ดาวน์ของแผนค่าตั้งต้น · 0 = ฟรีดาวน์) — ใช้นับฟรีดาวน์และตัดรายการ
 */
export function quoteCardRate2(
  ctx: ShopGfinContext,
  product: ShopGfinProduct,
  salePrice: Decimal | null,
  templateMonths: number | null,
  downAmount?: number,
): { card: CardRate2; minDown: number } | null {
  if (!salePrice) return null;
  const commissionPct = commissionPctForCategory(ctx.settings, product.category);
  const factors = ctx.factors.filter((f) => f.isActive && f.shopCommissionPct === commissionPct);
  const plan = resolveShopGfinPlan({
    product,
    settings: ctx.settings,
    mappings: ctx.mappings,
    rules: ctx.rules,
    factorMonths: factors.map((f) => f.months),
    templateMonths,
  });
  if (!plan.ok) return null;
  const quote = computeShopGfinQuote(plan, {
    product,
    salePrice,
    settings: ctx.settings,
    factor: factors.find((f) => f.months === plan.months) ?? null,
    downAmount,
  });
  if (!quote.ok) return null;
  return {
    card: {
      down: Math.ceil(quote.downAmount),
      monthly: Math.ceil(quote.monthlyPayment),
      months: quote.months,
      ...(quote.atMinimum ? { atMinimum: true } : {}),
    },
    minDown: Math.ceil(quote.minDownAmount),
  };
}
```

- [ ] **Step 4: รัน — util ต้องเขียว**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/shop-gfin-quote.util.spec.ts`
Expected: PASS

(type check ทั้ง API จะแดงที่ `shop-catalog.service.ts` จนจบ Task 4 — ผู้เรียก `quoteCardRate2` ยังเป็นรูปเดิม · ไม่ต้องรัน tsc ตอนนี้)

- [ ] **Step 5: Checkpoint**

---

### Task 3: API — preview หน้ารายละเอียด: เรท 2 รับบาท · เรท 1 ยกขึ้นเป็นขั้นต่ำ · ธง

**Files:**
- Modify: `apps/api/src/modules/shop-catalog/installment-preview.service.ts`
- Modify: `apps/api/src/modules/shop-catalog/dto/installment-preview.dto.ts` (คอมเมนต์ `customDownAmount`)
- Test: `apps/api/src/modules/shop-catalog/installment-preview.service.spec.ts`

**Interfaces:**
- Consumes: `computeShopGfinQuote(..., { downAmount })` → `minDownAmount`, `atMinimum` (Task 2) · `downFromPct` จาก `@installment/shared`
- Produces: `PreviewResult.atMinimum?: boolean` (BC + GFIN · มีเฉพาะเมื่อ true) · `PreviewResult.minDownAmount?: number` (GFIN ที่คิดได้เท่านั้น)

- [ ] **Step 1: เขียนเทสต์ (ต้องแดง)**

ใน `installment-preview.service.spec.ts`:

1.1 ในเทสต์ `'เว็บ shop ส่ง 15% (ดาวน์เรท 1) → ยกขึ้นเป็นขั้นต่ำของรุ่น 30%'` เพิ่มบรรทัดท้าย:

```ts
      expect(result.atMinimum).toBe(true);
```

1.2 เพิ่มใน describe `'GFIN: ดาวน์ขั้นต่ำตามกติกา OVER (สเปค 3.3 / 4.3)'` ต่อจากเทสต์ 40%:

```ts
    it('ไม่ส่งดาวน์ → ดาวน์ขั้นต่ำ ไม่มีธง · บอกดาวน์ขั้นต่ำเป็นบาท (minDownAmount)', async () => {
      mockIphone14Pro(30);
      const result = await service.preview({ productId: 'p1', provider: 'GFIN', months: 12 });
      expect(result).toMatchObject({ downAmount: 4200, minDownAmount: 4200 });
      expect(result).not.toHaveProperty('atMinimum');
    });

    it('ส่งเงินดาวน์เป็นบาท (customDownAmount ชนะ downPct) → ดาวน์ = เท่าที่ส่ง · ยอดจัด = ราคาขาย − ดาวน์', async () => {
      mockIphone14Pro(30);
      const result = await service.preview({
        productId: 'p1',
        provider: 'GFIN',
        months: 12,
        downPct: 0.5,
        customDownAmount: 10000,
      });
      expect(result).toMatchObject({
        available: true,
        downAmount: 10000,
        financedAmount: 9900,
        monthlyPayment: 1875,
        minDownAmount: 4200,
      });
      expect(result).not.toHaveProperty('atMinimum');
    });

    it('บาทต่ำกว่าขั้นต่ำ → ดาวน์ขั้นต่ำ + atMinimum', async () => {
      mockIphone14Pro(30);
      const result = await service.preview({
        productId: 'p1',
        provider: 'GFIN',
        months: 12,
        customDownAmount: 2000,
      });
      expect(result).toMatchObject({ downAmount: 4200, monthlyPayment: 2923, atMinimum: true });
    });
```

1.3 เพิ่ม describe ใหม่ต่อจากเทสต์ `'BC: ทุกคำตอบแนบงวดที่มีอัตรา ...'`:

```ts
  describe('BC: เงินดาวน์ต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ + atMinimum (สเปค 2026-11-30)', () => {
    // ราคาผ่อน 19,900 · ขั้นต่ำ 15% → 2,985 ปัดขึ้นหลักร้อย 3,000 (ตัวอย่าง canonical 2,409)
    beforeEach(() => {
      prisma.product.findFirst.mockResolvedValue({
        id: 'p1',
        installmentPrice: new Prisma.Decimal('19900'),
        prices: [],
        category: 'PHONE_USED',
        brand: 'Apple',
        model: 'iPhone 14 Pro',
        storage: '128GB',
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
    });

    it('บาทต่ำกว่าขั้นต่ำ → ดาวน์ขั้นต่ำ ค่างวดเท่าตอนไม่ส่ง + atMinimum', async () => {
      const base = await service.preview({ productId: 'p1', provider: 'BC', months: 12 });
      const low = await service.preview({
        productId: 'p1',
        provider: 'BC',
        months: 12,
        downPct: 0.05,
        customDownAmount: 1000,
      });
      expect(base).not.toHaveProperty('atMinimum');
      expect(low).toMatchObject({
        available: true,
        downAmount: 3000,
        monthlyPayment: base.monthlyPayment,
        atMinimum: true,
      });
    });

    it('% ต่ำกว่าขั้นต่ำ (ไม่ส่งบาท) → เหมือนกัน', async () => {
      const low = await service.preview({ productId: 'p1', provider: 'BC', months: 12, downPct: 0.05 });
      expect(low).toMatchObject({ available: true, downAmount: 3000, atMinimum: true });
    });

    it('ไม่ต่ำกว่าขั้นต่ำ → ดาวน์ตามที่ส่ง ไม่มีธง', async () => {
      const ok = await service.preview({
        productId: 'p1',
        provider: 'BC',
        months: 12,
        customDownAmount: 5000,
      });
      expect(ok).toMatchObject({ available: true, downAmount: 5000 });
      expect(ok).not.toHaveProperty('atMinimum');
    });
  });
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/installment-preview.service.spec.ts`
Expected: FAIL (BC ต่ำกว่าขั้นต่ำได้ `invalid` · GFIN ไม่ใช้บาท · ไม่มี `minDownAmount`)

- [ ] **Step 3: แก้ `installment-preview.service.ts`**

3.1 import: เพิ่มบรรทัดต่อจาก `import Decimal from 'decimal.js';`

```ts
import { downFromPct } from '@installment/shared';
```

3.2 ใน `interface PreviewResult` เพิ่มต่อจาก `defaultMonths?: number;`:

```ts
  /** ดาวน์ที่ส่งมาต่ำกว่าขั้นต่ำของเรทนั้น → คิดที่ขั้นต่ำ (มีเฉพาะเมื่อ true · สเปค 2026-11-30) — หน้าเว็บใช้ทำป้าย "ดาวน์ขั้นต่ำ" */
  atMinimum?: boolean;
  /** GFIN only — ดาวน์ขั้นต่ำของเรท 2 เป็นบาท (ช่องเงินดาวน์ของหน้ารายละเอียดใช้ขั้นต่ำที่ต่ำกว่าของสองเรท) */
  minDownAmount?: number;
```

3.3 คอมเมนต์ของ `toStorefrontPreview` — ต่อท้ายย่อหน้า "ยังไม่ปิดทั้งหมด: …" ด้วยบรรทัด:

```ts
 * ดาวน์เรท 2 แบบบาท (สเปค 2026-11-30): ยอดจัด = ราคาขายเรท 2 − ดาวน์ ⇒ ค่างวดสองค่าที่ดาวน์ต่างกันก็คำนวณ
 * ราคาขายเรท 2 กลับได้ในทำนองเดียวกัน (ระดับเดียวกับข้อข้างบน — ตัดสินพร้อมกัน)
```

3.4 ใน `previewBc` แทนบล็อก `const result = calcBcInstallment({ ... });` ด้วย:

```ts
    const config = resolved.config!;
    // สเปค 2026-11-30: ดาวน์ที่ส่งมาต่ำกว่าขั้นต่ำ → คิดที่ขั้นต่ำ + atMinimum (เดิมตอบ invalid) —
    // ช่องเงินดาวน์ของหน้ารายละเอียดรับค่าต่ำกว่าขั้นต่ำเรท 1 ได้แล้ว (ขั้นต่ำของช่อง = ขั้นต่ำที่ต่ำกว่าของสองเรท)
    const requestedAmount =
      dto.customDownAmount !== undefined ? new Decimal(dto.customDownAmount) : undefined;
    const requestedPct = dto.downPct !== undefined ? new Decimal(dto.downPct) : undefined;
    const atMinimum =
      requestedAmount !== undefined
        ? requestedAmount.lt(downFromPct(installmentPrice, config.minDownPct))
        : requestedPct !== undefined && requestedPct.lt(config.minDownPct);
    const result = calcBcInstallment({
      installmentPrice,
      months: dto.months,
      downPct: atMinimum ? undefined : requestedPct,
      customDownAmount: atMinimum ? undefined : requestedAmount,
      config,
    });
```

แล้วในบล็อกเดียวกันแทน `resolved.config!` สองที่ที่เหลือ (`minDownPct` / `allowedMonths`) ด้วย `config` และใน `return { available: true, provider: 'BC', ... }` เพิ่มบรรทัดสุดท้าย:

```ts
      ...(atMinimum ? { atMinimum: true } : {}),
```

3.5 ใน `previewGfin` แทนคอมเมนต์ + การเรียก `computeShopGfinQuote` (บรรทัดราว 201–208) ด้วย:

```ts
    // สเปค 2026-11-30: เว็บ shop ส่งเงินดาวน์เป็นบาท (customDownAmount) — ดาวน์เรท 2 = เท่าที่ส่ง ปัดขึ้นหลักร้อย ·
    // เว็บรุ่นเก่าส่ง % ของเรท 1 — ต่ำกว่าขั้นต่ำเรท 2 ยกขึ้นเป็นขั้นต่ำ · ทั้งสองแบบตัดสินใน computeShopGfinQuote
    const quote = computeShopGfinQuote(plan, {
      product,
      salePrice: installmentPrice,
      settings,
      factor: factor ? toGfinFactorRow(factor) : null,
      downPct: dto.downPct !== undefined ? new Decimal(dto.downPct) : undefined,
      downAmount: dto.customDownAmount,
    });
```

และใน `return { available: true, provider: 'GFIN', ... }` เพิ่มต่อจาก `...termInfo,`:

```ts
      minDownAmount: quote.minDownAmount,
      ...(quote.atMinimum ? { atMinimum: true } : {}),
```

- [ ] **Step 4: คอมเมนต์ DTO**

ใน `installment-preview.dto.ts` เพิ่มเหนือ `customDownAmount?: number;` (ใต้ decorators ชุดเดิม):

```ts
  /** เงินดาวน์เป็นบาท — BC: ใช้แทน downPct · GFIN: ดาวน์ที่ลูกค้าวาง ปัดขึ้นหลักร้อย (สเปค 2026-11-30) · ต่ำกว่าขั้นต่ำ = คิดที่ขั้นต่ำ + atMinimum */
```

- [ ] **Step 5: รัน — ต้องเขียว**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/installment-preview.service.spec.ts src/modules/shop-catalog/installment-preview.storefront.spec.ts`
Expected: PASS

- [ ] **Step 6: Checkpoint**

---

### Task 4: API — การ์ดหน้ารวมสถานะ ②: สองเรทคิดที่เงินดาวน์ X

**Files:**
- Modify: `apps/api/src/modules/shop-catalog/shop-catalog.service.ts` (`ProductGroup` ราวบรรทัด 47–56 · `SortableCard` ราวบรรทัด 150 · `listGroupedByModel` ราวบรรทัด 362–520 · `rate2Quoter` ราวบรรทัด 812 · `rate1For` ราวบรรทัด 865)
- Test: `apps/api/src/modules/shop-catalog/shop-catalog.down-amount.spec.ts`

**Interfaces:**
- Consumes: `quoteCardRate2(..., downAmount?)` → `{ card, minDown } | null` (Task 2) · preview GFIN `customDownAmount` (Task 3 — ใช้ในเทสต์ parity)
- Produces: `ProductGroup.downAtMinimum?: boolean` (มีเฉพาะเมื่อ true) · `ProductGroup.rate2` = สถานะ ② ที่เงิน X (+ `atMinimum`) · สถานะ ①/③ ค่าตั้งต้นเหมือนเดิม

- [ ] **Step 1: แก้เทสต์สถานะ ② ให้คาดพฤติกรรมใหม่ + เพิ่มเทสต์ (ต้องแดง)**

ใน `shop-catalog.down-amount.spec.ts` (ใน describe `'หน้ารวม: เงินดาวน์เป็นบาท (สถานะ ②)'`):

1.1 แทนเทสต์ `'เท่าดาวน์ขั้นต่ำพอดี → ได้เรท 1 เท่ากับตอนไม่ใส่อะไร · ต่ำกว่า 1 บาท → ไม่มีเรท 1 (ช่องเป็น null)'`:

```ts
  it('เท่าดาวน์ขั้นต่ำพอดี → เรท 1 เท่าตอนไม่ใส่อะไร ไม่มีธง · ต่ำกว่า 1 บาท → เรท 1 ที่ขั้นต่ำ + ธง (สเปค 2026-11-30)', async () => {
    prisma.product.findMany.mockResolvedValue([free()]);
    const base = await catalog.listGroupedByModel({});
    const exact = await catalog.listGroupedByModel({ downAmount: 2300 });
    expect(exact.data[0].downAmount).toBe(2300);
    expect(exact.data[0].monthlyPaymentFrom).toBe(base.data[0].monthlyPaymentFrom);
    expect(exact.data[0].downAtMinimum).toBeUndefined();

    const under = await catalog.listGroupedByModel({ downAmount: 2299 });
    expect(under.data).toHaveLength(1);
    expect(under.data[0].downAmount).toBe(2300);
    expect(under.data[0].monthlyPaymentFrom).toBe(base.data[0].monthlyPaymentFrom);
    expect(under.data[0].installmentMonths).toBe(12);
    expect(under.data[0].downAtMinimum).toBe(true);
    // เรท 2 ฟรีดาวน์ (ขั้นต่ำ 0) → ที่เงินที่ใส่ ปัดขึ้นหลักร้อย: ยอดจัด 15,000 − 2,300 = 12,700 → 2,377
    expect(under.data[0].rate2).toEqual({ down: 2300, monthly: 2377, months: 12 });
  });
```

1.2 แทนเทสต์ `'เงินไม่พอเรท 1 แต่ดาวน์ของแผนเรท 2 ≤ เงิน → ยังอยู่ในรายการ'`:

```ts
  it('เงินไม่พอเรท 1 แต่ดาวน์ขั้นต่ำเรท 2 ≤ เงิน → อยู่ในรายการ · เรท 1 ที่ขั้นต่ำ + ธง · เรท 2 ที่เงินที่ใส่', async () => {
    prisma.product.findMany.mockResolvedValue([low2()]);
    const base = await catalog.listGroupedByModel({});
    const res = await catalog.listGroupedByModel({ downAmount: 2000 });
    expect(res.data).toHaveLength(1);
    expect(res.data[0].downAmount).toBe(4500);
    expect(res.data[0].monthlyPaymentFrom).toBe(base.data[0].monthlyPaymentFrom);
    expect(res.data[0].downAtMinimum).toBe(true);
    // ราคาขายเรท 2 16,700 − 2,000 = ยอดจัด 14,700 → 2,735
    expect(res.data[0].rate2).toEqual({ down: 2000, monthly: 2735, months: 12 });
    expect(res.overBudgetCount).toBe(0);
    expect(res.nextDownFrom).toBeNull();
  });
```

1.3 ในเทสต์ `'ไม่พอทั้งสองเรท → ตัดออก + นับ · …'` แทนบรรทัดสุดท้าย `expect(new Map(mid.data.map((d) => [d.id, d])).get('u-free')!.downAmount).toBe(2500);` ด้วย:

```ts
    const byMid = new Map(mid.data.map((d) => [d.id, d]));
    expect(byMid.get('u-free')!.downAmount).toBe(2500);
    // ตัวนับ/การตัดรายการยังใช้ดาวน์ขั้นต่ำของสองเรท แต่ตัวเลขบนการ์ดคิดที่เงินที่ใส่
    expect(byMid.get('u-low2')!.rate2).toEqual({ down: 2500, monthly: 2646, months: 12 });
    expect(byMid.get('u-low2')!.downAtMinimum).toBe(true);
```

1.4 ในเทสต์ `'การ์ดกลุ่ม (มือ 1): …'` แทนสองบรรทัด:

```ts
    expect(under.data[0].downAmount).toBeNull();
    expect(under.data[0].rate2?.down).toBe(0);
```

ด้วย:

```ts
    expect(under.data[0].downAmount).toBe(2300);
    expect(under.data[0].downAtMinimum).toBe(true);
    // เรท 2 จากเครื่องที่การ์ดลิงก์ไป (ราคาผ่อน 15,000) ที่เงิน 2,000: ยอดจัด 13,000 → 2,431
    expect(under.data[0].rate2).toEqual({ down: 2000, monthly: 2431, months: 12 });
```

และต่อท้ายเทสต์เดียวกัน:

```ts
    expect(enough.data[0].downAtMinimum).toBeUndefined();
```

1.5 ในเทสต์ `'ไม่ส่งตัวเลขภายใน …'` แทน `for (const item of res.data) expect(Object.keys(item)).not.toContain('rate1MinDown');` ด้วย:

```ts
    for (const item of res.data) {
      expect(Object.keys(item)).not.toContain('rate1MinDown');
      expect(Object.keys(item)).not.toContain('rate2MinDown');
    }
```

1.6 เพิ่มเทสต์ใหม่ต่อท้าย describe:

```ts
  it('สถานะ ②: เรท 2 คิดที่เงินที่ใส่ · ต่ำกว่าดาวน์ขั้นต่ำเรท 2 → ขั้นต่ำ + ธง', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const above = await catalog.listGroupedByModel({ downAmount: 10000 });
    // 19,900 − 10,000 = ยอดจัด 9,900 → 1,875
    expect(above.data[0].rate2).toEqual({ down: 10000, monthly: 1875, months: 12 });
    const below = await catalog.listGroupedByModel({ downAmount: 3500 });
    expect(below.data[0].downAmount).toBe(3500);
    expect(below.data[0].downAtMinimum).toBeUndefined();
    expect(below.data[0].rate2).toEqual({ down: 4200, monthly: 2923, months: 12, atMinimum: true });
  });

  it('เรท 2 เท่าดาวน์ขั้นต่ำพอดี → ผลเดียวกับค่าตั้งต้น ไม่มีธง', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const res = await catalog.listGroupedByModel({ downAmount: 4200 });
    expect(res.data[0].rate2).toEqual({ down: 4200, monthly: 2923, months: 12 });
  });

  it('เรท 2 เพดาน 90% ของราคาขายเรท 2 ปัดลงหลักร้อย', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    const res = await catalog.listGroupedByModel({ downAmount: 50000 });
    // 19,900 × 90% = 17,910 → 17,900 · ยอดจัด 2,000 → 459
    expect(res.data[0].rate2).toEqual({ down: 17900, monthly: 459, months: 12 });
  });

  it('พิมพ์เงินดาวน์แล้ว freeDownCount ยังนับจากแผนค่าตั้งต้น', async () => {
    prisma.product.findMany.mockResolvedValue(all());
    const base = await catalog.listGroupedByModel({});
    const typed = await catalog.listGroupedByModel({ downAmount: 10000 });
    expect(typed.freeDownCount).toBe(base.freeDownCount);
  });

  it('parity: เรท 2 ที่เงินดาวน์ X = หน้ารายละเอียด GFIN ที่ส่ง customDownAmount X (รวมธงขั้นต่ำ)', async () => {
    prisma.product.findMany.mockResolvedValue([paid()]);
    prisma.product.findFirst.mockResolvedValue({
      id: 'u-paid',
      installmentPrice: new Prisma.Decimal('19900'),
      financePrice: null,
      prices: [],
      category: 'PHONE_USED',
      brand: 'Apple',
      model: 'iPhone 14 Pro',
      storage: '128GB',
      deviceOrigin: 'THAI',
      warrantyExpired: null,
      warrantyExpireDate: null,
      deletedAt: null,
    });
    for (const x of [5000, 3500]) {
      const list = await catalog.listGroupedByModel({ downAmount: x });
      const detail = await preview.preview({
        productId: 'u-paid',
        provider: 'GFIN',
        customDownAmount: x,
      });
      expect(detail.available).toBe(true);
      expect(list.data[0].rate2).toEqual({
        down: Math.ceil(detail.downAmount!),
        monthly: Math.ceil(detail.monthlyPayment!),
        months: detail.months,
        ...(detail.atMinimum ? { atMinimum: true } : {}),
      });
    }
  });
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/shop-catalog.down-amount.spec.ts`
Expected: FAIL (คอมไพล์ไม่ผ่านที่ `rate2Quoter` ใช้ `quoteCardRate2` รูปเดิม — ถูกต้อง เพราะ Task 2 เปลี่ยนรูปคืนค่าแล้ว)

- [ ] **Step 3: แก้ type ของการ์ด**

3.1 ใน `interface ProductGroup` แทนสองช่อง:

```ts
  /** Down payment in baht for the requested downPct on THIS device's price. */
  downAmount: number | null;
```

ด้วย:

```ts
  /** Down payment in baht for the requested downPct on THIS device's price. */
  downAmount: number | null;
  /** สถานะ ②: เงินที่ลูกค้าใส่ไม่ถึงดาวน์ขั้นต่ำเรท 1 → `downAmount` / `monthlyPaymentFrom` เป็นของดาวน์ขั้นต่ำ (มีเฉพาะเมื่อ true · สเปค 2026-11-30) */
  downAtMinimum?: boolean;
```

และแทนคอมเมนต์ของ `rate2`:

```ts
  /** แผนเรท 2 · สถานะ ① / ③ = ค่าตั้งต้นของเครื่อง (ดาวน์ 0 = ฟรีดาวน์) · สถานะ ② = ที่เงินดาวน์ที่ลูกค้าใส่ (`atMinimum` = ยกขึ้นเป็นขั้นต่ำ) · null = คิดไม่ได้ */
  rate2: CardRate2 | null;
```

3.2 ใน `interface SortableCard` ต่อจาก `rate1MinDown: number | null;`:

```ts
  /** ดาวน์ขั้นต่ำเรท 2 (ดาวน์ของแผนค่าตั้งต้น · 0 = ฟรีดาวน์) — นับฟรีดาวน์และตัดรายการ ไม่ส่งออกในคำตอบ */
  rate2MinDown: number | null;
```

- [ ] **Step 4: `rate2Quoter` คิดที่เงินดาวน์ X และคืนขั้นต่ำ**

แทนเมธอด `rate2Quoter` ทั้งเมธอด (รวมคอมเมนต์) ด้วย:

```ts
  /**
   * ตัวคิด "แผนเรท 2" ของการ์ดในคำขอนี้ · `budget` = เงินดาวน์ที่ลูกค้าใส่ (สถานะ ② — สเปค 2026-11-30) · null = ค่าตั้งต้น
   * คืน `card` (แผนที่แสดง) + `minDown` (ดาวน์ขั้นต่ำเรท 2 — นับฟรีดาวน์และตัดรายการ)
   * เรท 2 เป็นส่วนเสริมของการ์ด — ถ้าอ่านตั้งค่าไม่ได้ การ์ดต้องยังขึ้น (ไม่มีกล่องล่าง) หน้ารวมห้ามล้มเพราะเรื่องนี้
   */
  private async rate2Quoter(
    products: Array<{
      id: string;
      brand: string | null;
      model: string;
      storage: string | null;
      category: any;
      deviceOrigin: 'THAI' | 'IMPORTED' | null;
      warrantyExpired: boolean | null;
      warrantyExpireDate: Date | null;
      installmentPrice: unknown;
      financePrice: unknown;
    }>,
    budget: number | null,
  ): Promise<(id: string) => { card: CardRate2 | null; minDown: number | null }> {
    const none = { card: null, minDown: null };
    if (products.length === 0) return () => none;
    try {
      const [ctx, terms] = await Promise.all([
        loadShopGfinContext(this.prisma),
        loadTemplateTerms(
          this.prisma,
          products.map((p) => ({ ...p, brand: p.brand ?? '' })),
        ),
      ]);
      const byId = new Map<string, { card: CardRate2 | null; minDown: number | null }>();
      for (const p of products) {
        // ไม่มีราคาผ่อน = หน้ารายละเอียดไม่แสดงเครื่องคิดเลย → การ์ดห้ามเสนอแผนเรท 2
        const inst = Number(p.installmentPrice);
        if (!(inst > 0)) {
          byId.set(p.id, none);
          continue;
        }
        const t = terms.get(p.id);
        const templateMonths = t?.rate2TermMonths && t.rate2TermMonths > 0 ? t.rate2TermMonths : null;
        const quoted = quoteCardRate2(
          ctx,
          p,
          shopGfinSalePrice(p as { financePrice?: any; installmentPrice?: any }),
          templateMonths,
          budget ?? undefined,
        );
        byId.set(p.id, quoted ?? none);
      }
      return (id) => byId.get(id) ?? none;
    } catch (err) {
      this.logger.warn(
        `แผนเรท 2 ของหน้ารวมคิดไม่ได้ในคำขอนี้: ${err instanceof Error ? err.message : String(err)}`,
      );
      Sentry.captureException(err, { tags: { subsystem: 'shop-catalog-rate2' } });
      return () => none;
    }
  }
```

- [ ] **Step 5: `rate1For` ยกขึ้นเป็นขั้นต่ำแทนการซ่อน**

แทนเมธอด `rate1For` ทั้งเมธอด (รวมคอมเมนต์) ด้วย:

```ts
  /**
   * กล่องเรท 1 ของการ์ด · `budget` = เงินดาวน์เป็นบาทที่ลูกค้าใส่ (สถานะ ②)
   * - ต่ำกว่าดาวน์ขั้นต่ำเรท 1 ของเครื่อง (ตัวเลขเดียวกับที่การ์ดโชว์ตอนไม่ใส่อะไร) → คิดที่ขั้นต่ำ + `atMinimum`
   *   (สเปค 2026-11-30 — เดิมไม่มีกล่องเรท 1)
   * - ไม่งั้นดาวน์ = เงินที่ใส่ ไม่เกินเพดาน 90%
   * `minDown` คืนเฉพาะสถานะ ② — ใช้ตัดรายการและหา nextDownFrom
   */
  private rate1For(
    installmentPrice: number | null,
    config: BcConfig | null,
    opts: { downPct?: number; months?: number; budget: number | null },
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
        }),
        minDown: null,
        atMinimum: false,
      };
    }
    const floor = this.installmentFor(installmentPrice, config, { months: opts.months });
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

- [ ] **Step 6: ต่อเข้ากับการ์ดใน `listGroupedByModel`**

6.1 บรรทัด `const rate2For = await this.rate2Quoter([` — เปลี่ยนวงเล็บปิดของการเรียก (ท้าย array ราวบรรทัด 393 `]);`) เป็น:

```ts
    ], budget);
```

6.2 ในการ์ดกลุ่ม (`groups.map(async (g: any, index: number) => {`) ต่อจาก `const quote = rate1.quote;` เพิ่ม:

```ts
          const r2 = sample ? rate2For(sample.id) : { card: null, minDown: null };
```

แล้วต่อจาก `rate1MinDown: rate1.minDown,` เพิ่ม `rate2MinDown: r2.minDown,` · ใน `item` แทน `rate2: sample ? rate2For(sample.id) : null,` ด้วย:

```ts
              rate2: r2.card,
              ...(rate1.atMinimum ? { downAtMinimum: true } : {}),
```

6.3 ในการ์ดเครื่อง (`unitRows.map((u: any) => {`) ต่อจาก `const quote = rate1.quote;` เพิ่ม:

```ts
      const r2 = rate2For(u.id);
```

แล้วต่อจาก `rate1MinDown: rate1.minDown,` เพิ่ม `rate2MinDown: r2.minDown,` · ใน `item` แทน `rate2: rate2For(u.id),` ด้วย:

```ts
          rate2: r2.card,
          ...(rate1.atMinimum ? { downAtMinimum: true } : {}),
```

6.4 แทน `const isFreeDown = (card: SortableCard) => card.item.rate2?.down === 0;` ด้วย:

```ts
    // ฟรีดาวน์ = แผนเรท 2 ค่าตั้งต้นไม่ต้องวางดาวน์ — สถานะ ② `item.rate2` เป็นแผนที่เงินที่ใส่ จึงดูขั้นต่ำแทน
    const isFreeDown = (card: SortableCard) => card.rate2MinDown === 0;
```

6.5 ในฟังก์ชัน `needs` แทน `const options = [card.rate1MinDown, card.item.rate2?.down ?? null].filter(` ด้วย:

```ts
      const options = [card.rate1MinDown, card.rate2MinDown].filter(
```

- [ ] **Step 7: รัน — ต้องเขียว + ทั้งโฟลเดอร์ + type**

Run: `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/ && npx tsc --noEmit`
Expected: PASS ทั้งโฟลเดอร์ (รวม `shop-catalog.rate2.spec.ts` สถานะ ① เดิมไม่เปลี่ยน · `shop-catalog.installment-parity.spec.ts`) · tsc ไม่มี error

- [ ] **Step 8: Checkpoint**

---

### Task 5: เว็บ — การ์ดสถานะ ② สองกล่องเสมอ + ป้าย "ดาวน์ขั้นต่ำ"

**Files:**
- Modify: `apps/web-shop/src/components/catalog/PlanTiles.tsx`
- Modify: `apps/web-shop/src/components/catalog/ProductCard.tsx` (type `ProductGroup` ราวบรรทัด 42–47 · `rate1Plan` / `twoRates` ราวบรรทัด 151–161 · `<PlanTiles …>` ราวบรรทัด 373)
- Test: `apps/web-shop/src/components/catalog/PlanTiles.test.tsx`

**Interfaces:**
- Consumes: `ProductGroup.downAtMinimum` / `rate2.atMinimum` (Task 4)
- Produces: `PlanQuote.atMinimum?: boolean` · `showsRate2Tile(rate1, rate2, budgetMode = false)` · `PlanTiles` prop `budgetMode?: boolean`

- [ ] **Step 1: เขียนเทสต์ (ต้องแดง)**

ต่อท้าย `PlanTiles.test.tsx`:

```tsx
describe('สถานะ ② — ลูกค้าพิมพ์เงินดาวน์ (สเปค 2026-11-30)', () => {
  it('showsRate2Tile(budgetMode): ขึ้นกล่องเรท 2 เสมอเมื่อคิดได้ แม้ดาวน์เท่าหรือมากกว่ากล่องบน', () => {
    expect(showsRate2Tile(rate1, { down: 4485, monthly: 2500, months: 15 }, true)).toBe(true);
    expect(showsRate2Tile(rate1, { down: 5900, monthly: 2500, months: 15 }, true)).toBe(true);
    expect(showsRate2Tile(rate1, null, true)).toBe(false);
  });

  it('สองกล่องมีชื่อเรท แม้ดาวน์เท่ากัน', () => {
    const { container } = render(
      <PlanTiles
        budgetMode
        rate1={{ down: 10000, monthly: 1600, months: 12 }}
        rate2={{ down: 10000, monthly: 1450, months: 15 }}
      />,
    );
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(2);
    expect(screen.getByText('เรท 1')).toBeInTheDocument();
    expect(screen.getByText('เรท 2')).toBeInTheDocument();
    expect(screen.getAllByText('฿10,000')).toHaveLength(2);
  });

  it('ธงขั้นต่ำ → หัวกล่องเขียน "ดาวน์ขั้นต่ำ" เฉพาะกล่องนั้น (ตามธงจาก API ไม่ใช่การเทียบตัวเลข)', () => {
    const { container } = render(
      <PlanTiles
        budgetMode
        rate1={{ down: 3700, monthly: 2100, months: 12, atMinimum: true }}
        rate2={{ down: 2000, monthly: 1700, months: 15 }}
      />,
    );
    expect(container.querySelector('[data-plan="rate1"]')!.textContent).toContain('ดาวน์ขั้นต่ำ');
    expect(container.querySelector('[data-plan="rate2"]')!.textContent).not.toContain('ขั้นต่ำ');
  });

  it('ไม่มีธง → "ดาวน์" เหมือนเดิม แม้ตัวเลขเท่าขั้นต่ำ', () => {
    const { container } = render(<PlanTiles rate1={rate1} rate2={null} />);
    expect(container.textContent).not.toContain('ขั้นต่ำ');
    expect(container.textContent).toContain('ดาวน์');
  });
});

describe('ProductCard สถานะ ②', () => {
  const card: ProductGroup = {
    id: 'u2',
    kind: 'UNIT',
    brand: 'Apple',
    model: 'iPhone 16 Pro',
    storage: '256GB',
    condition: 'USED',
    minPrice: 25900,
    stockCount: 1,
    monthlyPaymentFrom: 2100,
    downAmount: 3700,
    downAtMinimum: true,
    installmentMonths: 12,
    rate2: { down: 2000, monthly: 1700, months: 15 },
    stock: { display: 'พร้อมขาย', tone: 'normal' },
    images: [],
    tags: [],
  };
  const showCard = (props: Partial<Parameters<typeof ProductCard>[0]> = {}) =>
    render(
      <MemoryRouter>
        <ProductCard product={card} priceMode="installment" down={2000} {...props} />
      </MemoryRouter>,
    );

  it('เรท 1 ยกขึ้นเป็นขั้นต่ำ + เรท 2 ที่เงินที่ใส่ → สองกล่อง ป้ายขั้นต่ำที่กล่องบน', () => {
    const { container } = showCard();
    expect(container.querySelector('[data-plan="rate1"]')!.textContent).toContain('ดาวน์ขั้นต่ำ');
    expect(container.querySelector('[data-plan="rate2"]')!.textContent).toContain('฿2,000');
  });

  it('ดาวน์เรท 2 มากกว่ากล่องบน → ยังสองกล่องในสถานะ ②', () => {
    const { container } = showCard({
      down: 10000,
      product: {
        ...card,
        downAmount: 10000,
        downAtMinimum: undefined,
        rate2: { down: 10000, monthly: 1450, months: 15 },
      },
    });
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(2);
  });

  it('ไม่ได้พิมพ์เงินดาวน์ → กติกาเดิม (ดาวน์เรท 2 ไม่น้อยกว่า = กล่องเดียว)', () => {
    const { container } = showCard({
      down: null,
      product: {
        ...card,
        downAmount: 3700,
        downAtMinimum: undefined,
        rate2: { down: 4200, monthly: 1900, months: 15 },
      },
    });
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(1);
  });
});
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/web-shop && npx vitest run src/components/catalog/PlanTiles.test.tsx`
Expected: FAIL (type ไม่มี `atMinimum` / `downAtMinimum` / `budgetMode` และไม่มีป้าย)

- [ ] **Step 3: แก้ `PlanTiles.tsx`**

3.1 แทน `interface PlanQuote` และ `showsRate2Tile` ด้วย:

```tsx
/** หนึ่งทางผ่อนบนการ์ด: วางดาวน์เท่าไร ผ่อนเดือนละเท่าไร กี่งวด */
export interface PlanQuote {
  down: number;
  monthly: number;
  months: number | null;
  /** เงินที่ลูกค้าใส่ไม่ถึงดาวน์ขั้นต่ำของเรทนี้ — ตัวเลขเป็นของดาวน์ขั้นต่ำ (ธงจาก API · สเปค 2026-11-30) */
  atMinimum?: boolean;
}

/**
 * กล่องล่างขึ้นเมื่อไร:
 * - ไม่ได้พิมพ์เงินดาวน์ (สถานะ ①) — บอก "ทางที่ใช้เงินดาวน์น้อยกว่า" (เจ้าของ 2026-11-25 ข้อ ก1)
 *   ดาวน์เท่ากันหรือมากกว่ากล่องบนจึงไม่ขึ้น (เทียบค่างวดได้ในหน้ารายละเอียด)
 * - พิมพ์เงินดาวน์ (สถานะ ② — `budgetMode`) — ขึ้นเสมอเมื่อคิดได้ ให้เทียบค่างวดสองเรทที่เงินเดียวกัน (สเปค 2026-11-30)
 */
export function showsRate2Tile(
  rate1: PlanQuote | null,
  rate2: PlanQuote | null,
  budgetMode = false,
): boolean {
  if (!rate2) return false;
  return budgetMode || !rate1 || rate2.down < rate1.down;
}
```

3.2 ใน `DownTile` แทน:

```tsx
        <span className="font-head text-xs font-medium text-muted-foreground leading-snug">
          ดาวน์
        </span>
```

ด้วย:

```tsx
        <span className="font-head text-xs font-medium text-muted-foreground leading-snug">
          {plan.atMinimum ? 'ดาวน์ขั้นต่ำ' : 'ดาวน์'}
        </span>
```

3.3 ใน `interface Props` ต่อจาก `freeDownOnly?: boolean;`:

```tsx
  /** ลูกค้าพิมพ์เงินดาวน์ (สถานะ ②): ขึ้นกล่องเรท 2 เสมอเมื่อคิดได้ */
  budgetMode?: boolean;
```

และแทนคอมเมนต์ของ `rate2` ใน Props เป็น `/** แผนเรท 2 (สถานะ ② = ที่เงินที่ลูกค้าใส่) — null = คิดไม่ได้ */`

3.4 แทนสองบรรทัดแรกของ `PlanTiles`:

```tsx
export function PlanTiles({ rate1, rate2, freeDownOnly = false }: Props) {
  const top = freeDownOnly ? null : rate1;
  const bottom = showsRate2Tile(top, rate2) ? rate2 : null;
```

ด้วย:

```tsx
export function PlanTiles({ rate1, rate2, freeDownOnly = false, budgetMode = false }: Props) {
  const top = freeDownOnly ? null : rate1;
  const bottom = showsRate2Tile(top, rate2, budgetMode) ? rate2 : null;
```

- [ ] **Step 4: แก้ `ProductCard.tsx`**

4.1 ใน `interface ProductGroup` ต่อจาก `downAmount?: number | null;`:

```ts
  /** สถานะ ②: เงินที่ลูกค้าใส่ไม่ถึงดาวน์ขั้นต่ำเรท 1 — `downAmount` เป็นของดาวน์ขั้นต่ำ. ไม่มีใน API รุ่นเก่า. */
  downAtMinimum?: boolean;
```

และแทน type ของ `rate2`:

```ts
  /** แผนเรท 2 (ดาวน์ 0 = ฟรีดาวน์ · สถานะ ② = ที่เงินที่ลูกค้าใส่ `atMinimum` = ยกขึ้นเป็นขั้นต่ำ). ไม่มีใน API รุ่นเก่า. */
  rate2?: { down: number; monthly: number; months: number; atMinimum?: boolean } | null;
```

4.2 แทน `rate1Plan` และ `twoRates`:

```tsx
  // สถานะ ② (ลูกค้าพิมพ์เงินดาวน์ และ API รู้จักเงินดาวน์ — CatalogPage ส่ง down เฉพาะตอนนั้น)
  const budgetMode = priceMode === 'installment' && !freeDownOnly && down != null && down > 0;
  const rate1Plan =
    hasQuote && p.downAmount != null
      ? {
          down: p.downAmount,
          monthly: p.monthlyPaymentFrom!,
          months: p.installmentMonths ?? null,
          atMinimum: p.downAtMinimum === true,
        }
      : null;
  // สองราคาบนการ์ด = กล่องเรท 1 กับกล่องเรท 2 ขึ้นพร้อมกัน (กติกาเดียวกับ PlanTiles)
  const twoRates =
    priceMode === 'installment' &&
    p.minPrice != null &&
    !freeDownOnly &&
    rate1Plan != null &&
    showsRate2Tile(rate1Plan, p.rate2 ?? null, budgetMode);
```

4.3 แทน `<PlanTiles rate1={rate1Plan} rate2={p.rate2 ?? null} freeDownOnly={freeDownOnly} />` ด้วย:

```tsx
            <PlanTiles
              rate1={rate1Plan}
              rate2={p.rate2 ?? null}
              freeDownOnly={freeDownOnly}
              budgetMode={budgetMode}
            />
```

- [ ] **Step 5: รัน — ต้องเขียว + เทสต์การ์ดทั้งหมด**

Run: `cd apps/web-shop && npx vitest run src/components/catalog/`
Expected: PASS ทั้งโฟลเดอร์ (`ProductCard.down.test.tsx` / `CatalogResults.*.test.tsx` เดิมผ่าน)

- [ ] **Step 6: Checkpoint**

---

### Task 6: เว็บ — หน้ารายละเอียดเปิดทั้งสองเรทที่ X · ช่องเงินดาวน์ใช้ขั้นต่ำที่ต่ำกว่า · ส่งบาทให้เรท 2

**Files:**
- Modify: `apps/web-shop/src/components/InstallmentCalculatorCard.tsx`
- Test: `apps/web-shop/src/components/InstallmentCalculatorCard.test.tsx`

**Interfaces:**
- Consumes: preview `atMinimum` / `minDownAmount` (Task 3)
- Produces: คำขอเรท 2 ส่ง `customDownAmount` (บาทในช่อง) คู่ `downPct` เมื่อเปิดด้วย `?down=` หรือลูกค้าแก้ช่อง · คำขอเรท 1 เหมือนเดิม

- [ ] **Step 1: แก้เทสต์ที่ปักพฤติกรรม ข1 + เพิ่มเทสต์ (ต้องแดง)**

ใน `InstallmentCalculatorCard.test.tsx`:

1.1 ใน `type Result` เพิ่ม:

```ts
  atMinimum?: boolean;
  minDownAmount?: number;
```

1.2 แทนบรรทัดคอมเมนต์ `// สเปค 2026-11-25 หัวข้อ 7 (คำตัดสิน ข1) — เปิดจากการ์ดหน้ารวม…` และ describe `'เปิดด้วยเงินดาวน์จากหน้ารวม (initialDown)'` ทั้งก้อนด้วย:

```tsx
// สเปค 2026-11-30 หัวข้อ 6 (แทนคำตัดสิน ข1) — เปิดจากการ์ดหน้ารวมที่ลูกค้าพิมพ์เงินดาวน์ไว้ (?down=)
describe('เปิดด้วยเงินดาวน์จากหน้ารวม (initialDown)', () => {
  it('ทั้งสองเรทขอที่เงินดาวน์นั้น (เรท 2 เป็นบาท) · ไม่นับว่าลูกค้าแก้ช่อง', async () => {
    setup('device-1', 20000, 5000);
    const [bc, gfin] = requests;
    expect(provider(bc)).toBe('BC');
    expect(bc.params.get('customDownAmount')).toBe('5000');
    expect(bc.params.get('downPct')).toBe('0.25');
    expect(provider(gfin)).toBe('GFIN');
    expect(gfin.params.get('customDownAmount')).toBe('5000');
    // downPct ยังส่ง — API รุ่นเก่าคิดเรท 2 จาก %
    expect(gfin.params.get('downPct')).toBe('0.25');
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(5000);
    await answer([bc], 1960, { downAmount: 5000 });
    await answer([gfin], 4061, {
      downAmount: 5000,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(await screen.findByText('ดาวน์ ฿5,000 · 15 งวด')).toBeInTheDocument();
    expect(screen.getByText('ดาวน์ ฿5,000 · 12 งวด')).toBeInTheDocument();
    expect(requests).toHaveLength(2);

    const amount = screen.getByLabelText('เงินดาวน์ เป็นบาท');
    fireEvent.change(amount, { target: { value: '6000' } });
    fireEvent.blur(amount);
    const after = requests.slice(-2);
    expect(after.map(provider)).toEqual(['BC', 'GFIN']);
    expect(after.every((r) => r.params.get('customDownAmount') === '6000')).toBe(true);
  });

  it('เกินเพดาน 90% ของราคาผ่อน → ใช้เพดาน ทั้งสองเรท', () => {
    setup('device-1', 20000, 50000);
    const [bc, gfin] = requests;
    expect(bc.params.get('customDownAmount')).toBe('18000');
    expect(bc.params.get('downPct')).toBe('0.9');
    expect(gfin.params.get('customDownAmount')).toBe('18000');
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(18000);
  });

  it('ต่ำกว่าขั้นต่ำเรท 1 แต่ไม่ต่ำกว่าเรท 2 → ช่องคงเงินที่ใส่ · เรท 1 ป้ายขั้นต่ำจาก server · เรท 2 ที่เงินนั้น', async () => {
    setup('device-1', 20000, 1000);
    const [bc, gfin] = requests;
    expect(bc.params.get('customDownAmount')).toBe('1000');
    expect(gfin.params.get('customDownAmount')).toBe('1000');
    await answer([bc], 2100, { downAmount: 3000, atMinimum: true, minDownPct: 15 });
    await answer([gfin], 1800, {
      downAmount: 1000,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(await screen.findByText('ดาวน์ขั้นต่ำ ฿3,000 · 12 งวด')).toBeInTheDocument();
    expect(screen.getByText('ดาวน์ ฿1,000 · 15 งวด')).toBeInTheDocument();
    expect(
      screen.getByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ เรท 1 ฿3,000 · เรท 2 ไม่ต้องวางดาวน์'),
    ).toBeInTheDocument();
    // ไม่ดีดขึ้นเป็นขั้นต่ำเรท 1 หลังค่านิ่ง (~0.9 วินาที)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(1000);
    expect(requests).toHaveLength(2);
  });

  it('API รุ่นเก่า (ไม่มี minDownAmount) → ช่องปรับขึ้นเป็นขั้นต่ำเรท 1 แบบเดิม', async () => {
    setup('device-1', 20000, 1000);
    const [bc, gfin] = requests;
    expect(
      screen.queryByText('ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น 15% (฿3,000)'),
    ).not.toBeInTheDocument(); // ยังไม่รู้ขั้นต่ำเรท 2 — ยังไม่เตือน
    await act(async () => {
      bc.resolve({ data: { available: false, minDownPct: 15, allowedMonths: [6, 8, 10, 12] } });
    });
    await answer([gfin], 4061, {
      downAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(
      screen.getByText('ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น 15% (฿3,000)'),
    ).toBeInTheDocument();
    await waitFor(
      () => {
        const lastBc = requests.filter((r) => provider(r) === 'BC').slice(-1)[0];
        expect(lastBc.params.get('downPct')).toBe('0.15');
        expect(['3000', null]).toContain(lastBc.params.get('customDownAmount'));
      },
      { timeout: 3000 },
    );
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(3000);
  });

  it('ไม่ส่ง / 0 / ไม่ใช่จำนวนเต็ม → พฤติกรรมเดิม (ดาวน์ขั้นต่ำเป็น % · เรท 2 ไม่ส่งดาวน์)', () => {
    for (const bad of [undefined, null, 0, 12.5]) {
      requests.length = 0;
      const view = setup('device-1', 20000, bad);
      const [bc, gfin] = requests;
      expect(bc.params.get('downPct')).toBe('0.15');
      expect(bc.params.has('customDownAmount')).toBe(false);
      expect(gfin.params.has('downPct')).toBe(false);
      expect(gfin.params.has('customDownAmount')).toBe(false);
      view.unmount();
    }
  });
});

describe('ช่องเงินดาวน์ใช้ขั้นต่ำที่ต่ำกว่าของสองเรท (สเปค 2026-11-30)', () => {
  it('พิมพ์ต่ำกว่าขั้นต่ำเรท 1 ได้ถึงขั้นต่ำเรท 2 · ต่ำกว่านั้นปรับขึ้นเป็นขั้นต่ำเรท 2', async () => {
    setup();
    await answer([requests[0]], 2100, { downAmount: 3000, minDownPct: 15 });
    await answer([requests[1]], 1900, {
      downAmount: 900,
      minDownAmount: 900,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(
      await screen.findByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ เรท 1 ฿3,000 · เรท 2 ฿900'),
    ).toBeInTheDocument();
    const amount = screen.getByLabelText('เงินดาวน์ เป็นบาท');
    fireEvent.change(amount, { target: { value: '2000' } });
    fireEvent.blur(amount);
    expect(amount).toHaveValue(2000);
    const after = requests.slice(-2);
    expect(after.map(provider)).toEqual(['BC', 'GFIN']);
    expect(after.every((r) => r.params.get('customDownAmount') === '2000')).toBe(true);

    fireEvent.change(amount, { target: { value: '500' } });
    fireEvent.blur(amount);
    expect(amount).toHaveValue(900);
  });

  it('ลูกค้าพิมพ์ช่อง % → เรท 2 ได้บาทของ % นั้น (ปัดขึ้นหลักร้อย)', async () => {
    setup();
    await answer(requests.slice(), 1290);
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.change(pct, { target: { value: '23' } });
    fireEvent.blur(pct);
    const gfin = requests.slice(-1)[0];
    expect(provider(gfin)).toBe('GFIN');
    expect(gfin.params.get('downPct')).toBe('0.23');
    expect(gfin.params.get('customDownAmount')).toBe('4600');
  });
});
```

- [ ] **Step 2: รัน — ต้องแดง**

Run: `cd apps/web-shop && npx vitest run src/components/InstallmentCalculatorCard.test.tsx`
Expected: FAIL (เรท 2 ยังไม่ส่ง `customDownAmount` ตอนเปิดด้วย `?down=` · ไม่มีป้าย · ช่องดีดเป็น 3,000)

- [ ] **Step 3: `PreviewResponse` + คอมเมนต์ props**

ใน `interface PreviewResponse` ต่อจาก `defaultMonths?: number;`:

```ts
  /** ดาวน์ที่ขอต่ำกว่าขั้นต่ำของเรทนั้น — server คิดที่ขั้นต่ำ (ไม่มีใน API รุ่นเก่า) */
  atMinimum?: boolean;
  /** GFIN only — ดาวน์ขั้นต่ำของเรท 2 เป็นบาท (ไม่มีใน API รุ่นเก่า) */
  minDownAmount?: number;
```

และแทนคอมเมนต์ของ `initialDown` ใน `interface Props`:

```ts
  /** เงินดาวน์ที่ลูกค้าพิมพ์ในหน้ารวม (`?down=`) — ค่าเริ่มต้นของทั้งสองเรทตอนเปิดหน้า (สเปค 2026-11-30 หัวข้อ 6) · ไม่นับว่าลูกค้าแก้ช่อง */
```

- [ ] **Step 4: `DownPaymentInput` ใช้ขั้นต่ำร่วมของสองเรท**

4.1 แทน signature + destructure ของ `DownPaymentInput`:

```tsx
function DownPaymentInput({
  installmentPrice,
  floorPct,
  floorAmount,
  floorReady,
  minimumHint,
  pct,
  amount,
  onCommitPct,
  onCommitAmount,
  onUserEdit,
}: {
  installmentPrice: number;
  /** ขั้นต่ำของช่อง = ขั้นต่ำที่ต่ำกว่าของสองเรท (สเปค 2026-11-30 หัวข้อ 6) — เป็น % และเป็นบาท */
  floorPct: number;
  floorAmount: number;
  /** รู้ขั้นต่ำของเรท 2 แล้ว (คำตอบแรกของเรท 2 มาแล้ว) — ก่อนนั้นไม่ปรับขึ้นเอง ไม่งั้นช่องดีดขึ้นเป็นขั้นต่ำเรท 1 ก่อน */
  floorReady: boolean;
  /** ข้อความต่อจาก "พิมพ์เป็น % หรือเป็นบาทก็ได้ · " */
  minimumHint: string;
  pct: number;
  amount: number;
  onCommitPct: (v: number) => void;
  onCommitAmount: (v: number) => void;
  /** ลูกค้าพิมพ์ในช่องเอง (ไม่รวมการปรับขึ้นเป็นขั้นต่ำอัตโนมัติ) */
  onUserEdit: () => void;
}) {
```

4.2 แทน `const minAmount = minDownAmountFromPct(installmentPrice, minDownPct / 100);` ด้วย `const minAmount = floorAmount;` แล้วแทนทุกจุดที่เหลือในฟังก์ชันนี้ที่ใช้ `minDownPct` เป็น `floorPct` (ใน `belowMin`, `commitPct`, effect ของช่อง %, `min={minDownPct}` ของ input %, และข้อความ)

4.3 `belowMin` ต้องรอขั้นต่ำครบ — แทน `const belowMin =` เป็น:

```tsx
  const belowMin =
    floorReady &&
    ((pctRaw.trim() !== '' && Number.isFinite(pctTyped) && pctTyped < floorPct) ||
      (amtRaw.trim() !== '' && Number.isFinite(amtTyped) && amtTyped < minAmount));
```

4.4 ในทั้งสอง `useEffect` ที่ตั้ง timer ปรับขึ้นเอง ใส่บรรทัดแรกในตัว effect:

```tsx
    if (!floorReady) return;
```

และเพิ่ม `floorReady` ใน dependency array ของทั้งสอง effect

4.5 แทนข้อความใต้ช่อง:

```tsx
        {belowMin
          ? `ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น ${floorPct}% (฿${formatNumber(minAmount)})`
          : `พิมพ์เป็น % หรือเป็นบาทก็ได้ · ${minimumHint}`}
```

- [ ] **Step 5: `InstallmentCalculator` — เปิดสองเรทที่ X · ส่งบาทให้เรท 2 · ขั้นต่ำร่วม · ป้าย**

5.1 แทนคอมเมนต์เหนือ `const seedDown =` (สามบรรทัด "เปิดจากการ์ดหน้ารวมสถานะ ② (คำตัดสิน ข1) …") ด้วย:

```tsx
  // เปิดจากการ์ดหน้ารวมสถานะ ② (สเปค 2026-11-30 หัวข้อ 6 — แทนคำตัดสิน ข1): ทั้งสองเรทเริ่มที่เงินดาวน์นั้น ไม่เกินเพดาน 90%
  // แต่ละเรทต่ำกว่าขั้นต่ำของตัวเอง → server คิดที่ขั้นต่ำ + atMinimum · ไม่นับว่าลูกค้าแก้ช่อง (downTyped / downEdited)
```

5.2 แทนคอมเมนต์เหนือ `const downTyped = useRef(false);` ("เรท 2 เปิดที่ค่าตั้งต้นของมัน …") ด้วย:

```tsx
  // เรท 2 ใช้เงินดาวน์ในช่องเมื่อเปิดด้วย ?down= หรือลูกค้าแก้ช่องแล้ว · ไม่งั้นค่าตั้งต้นของมัน (ตรงกับการ์ดสถานะ ①)
  // downTyped = ลูกค้าพิมพ์แล้ว · downEdited = ค่าที่พิมพ์ถูก commit แล้ว (ไม่ยิงคำขอเรท 2 ตั้งแต่ตัวอักษรแรก)
```

5.3 ก่อน `const quotes = useQueries({` เพิ่ม:

```tsx
  const seeded = seedDown != null;
  // บาทในช่อง — ตัวเดียวกับที่ช่องบาทแสดงและที่ส่งให้เรท 2 (เรท 1 คิด % เป็นบาทด้วยสูตรเดียวกัน)
  const downBaht =
    downMode === 'AMOUNT' && downAmountInput != null
      ? downAmountInput
      : minDownAmountFromPct(installmentPrice, downPct / 100);
```

5.4 แทนเนื้อใน `.map((provider) => { ... })` ของ `useQueries` ทั้งก้อนด้วย:

```tsx
    queries: (['BC', 'GFIN'] as const).map((provider) => {
      const term = provider === 'BC' ? months : gfinMonths;
      // เรท 1 ใช้เงินดาวน์ในช่องเสมอ · เรท 2 ใช้เมื่อเปิดด้วย ?down= หรือลูกค้าแก้ช่องแล้ว
      const sendDown = provider === 'BC' || seeded || downEdited;
      // เรท 2 ส่งเป็นบาทเสมอ (ดาวน์เรท 2 = เท่าที่พิมพ์ ปัดขึ้นหลักร้อย — สเปค 2026-11-30) · เรท 1 ส่งบาทเฉพาะตอนพิมพ์ช่องบาท (เดิม)
      const sendBaht =
        provider === 'GFIN' ? sendDown : downMode === 'AMOUNT' && downAmountInput != null;
      return {
        queryKey: [
          'shop-installment-options',
          productId,
          installmentPrice,
          provider,
          term,
          sendDown ? downPct : null,
          sendBaht ? downBaht : null,
        ],
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          // Endpoint expects a fraction · downPct ยังส่งคู่บาท — API รุ่นเก่าคิดเรท 2 จาก %
          const params = new URLSearchParams({ productId, provider });
          if (sendDown) {
            params.set('downPct', String(downPct / 100));
            if (sendBaht) params.set('customDownAmount', String(downBaht));
          }
          if (term != null) params.set('months', String(term));
          const { data } = await api.get<PreviewResponse>(
            `/api/shop/installment-preview?${params}`,
            {
              signal,
            },
          );
          return data;
        },
        retry: false,
      };
    }),
```

5.5 ต่อจาก `const anyAvailable = …` เพิ่ม:

```tsx
  // ขั้นต่ำของเรท 2 ไม่ขึ้นกับเงินดาวน์ที่ส่ง — จำค่าล่าสุดไว้ ช่องไม่กระพริบระหว่างคำขอใหม่
  const [gfinMin, setGfinMin] = useState<number | null>(null);
  const [gfinSeen, setGfinSeen] = useState(false);
  useEffect(() => {
    if (!gfinResult) return;
    setGfinMin(
      gfinResult.available && gfinResult.minDownAmount != null ? gfinResult.minDownAmount : null,
    );
    setGfinSeen(true);
  }, [gfinResult]);
  const gfinErrored = quotes[1].isError;
  useEffect(() => {
    if (gfinErrored) setGfinSeen(true);
  }, [gfinErrored]);
```

5.6 แทน `const effectiveDownAmount = …` (สามบรรทัด) ด้วย:

```tsx
  // ช่องเงินดาวน์ช่องเดียวใช้ร่วมสองเรท: ขั้นต่ำของช่อง = ขั้นต่ำที่ต่ำกว่าของสองเรท (สเปค 2026-11-30 หัวข้อ 6)
  const bcMinAmount = minDownAmountFromPct(installmentPrice, minDownPct / 100);
  const floorAmount = gfinMin != null ? Math.min(bcMinAmount, gfinMin) : bcMinAmount;
  const floorPct =
    floorAmount >= bcMinAmount ? minDownPct : Math.ceil((floorAmount / installmentPrice) * 100);
  // คิดเรท 2 ไม่ได้ (หรือ API รุ่นเก่า) = ข้อความเดิมของเรท 1 อย่างเดียว
  const minimumHint =
    gfinMin != null
      ? `ขั้นต่ำ เรท 1 ฿${formatNumber(bcMinAmount)} · เรท 2 ${
          gfinMin === 0 ? 'ไม่ต้องวางดาวน์' : `฿${formatNumber(gfinMin)}`
        }`
      : `ขั้นต่ำ ${minDownPct}% (฿${formatNumber(bcMinAmount)})`;
```

5.7 แทน props ของ `<DownPaymentInput …>`:

```tsx
          <DownPaymentInput
            installmentPrice={installmentPrice}
            floorPct={floorPct}
            floorAmount={floorAmount}
            floorReady={gfinSeen}
            minimumHint={minimumHint}
            pct={downPct}
            amount={downBaht}
            onCommitPct={commitPct}
            onCommitAmount={commitAmount}
            onUserEdit={markDownTyped}
          />
```

5.8 ใน `QuoteOption` แทนข้อความบรรทัดดาวน์:

```tsx
              {freeDown
                ? `ไม่ต้องวางดาวน์ · ${result.months} งวด`
                : `${result.atMinimum ? 'ดาวน์ขั้นต่ำ' : 'ดาวน์'} ฿${formatTHB(result.downAmount ?? 0)} · ${result.months} งวด`}
```

- [ ] **Step 6: รัน — ต้องเขียว + ทั้งชุดเว็บ + type**

Run: `cd apps/web-shop && npx vitest run src/components/InstallmentCalculatorCard.test.tsx && npx tsc --noEmit && npx vitest run`
Expected: PASS ทั้งหมด (ข้อยกเว้นเดิม `src/styles/typography-utilities.test.ts` บน Windows — ตรวจแทนด้วย `grep -rnE "font-extrabold|tracking-tight|Looped|Prompt" src --include=*.tsx | grep -v test` ต้องว่าง) · ถ้าเทสต์เดิม `'uses the server minimum and clamps …'` / `'rounds the percentage-derived minimum …'` แดง ให้ตรวจว่า `floorReady` ไม่ได้กันการ clamp ตอน blur (blur ต้อง clamp เสมอ — gate เฉพาะ timer)

- [ ] **Step 7: Checkpoint**

---

### Task 7: Playwright — พิมพ์เงินดาวน์ที่หน้ารวม → การ์ดสองกล่อง → หน้ารายละเอียดตัวเลขตรงกัน

**Files:**
- Create: `apps/web-shop/e2e/rate2-follows-down.spec.ts`

- [ ] **Step 1: เขียนเทสต์**

```ts
import { test, expect } from '@playwright/test';

const ID = '22222222-2222-4222-8222-222222222222';

/** การ์ดตามเงินดาวน์ที่หน้ารวมส่ง — ตัวเลขเดียวกับที่ preview ด้านล่างตอบ (parity จริงปักที่เทสต์ API) */
function cardFor(down: string | null) {
  const base = {
    id: ID, kind: 'UNIT', brand: 'Apple', model: 'iPhone 16 Pro', storage: '256GB',
    deviceOrigin: 'THAI', condition: 'USED', conditionGrade: 'A', images: [], minPrice: 25900,
    stockCount: 1, installmentMonths: 12, stock: { display: 'เครื่องนี้มีตัวเดียว', tone: 'unique' },
  };
  if (down === '10000') {
    return { ...base, downAmount: 10000, monthlyPaymentFrom: 1600,
      rate2: { down: 10000, monthly: 1450, months: 15 } };
  }
  if (down === '2000') {
    return { ...base, downAmount: 4200, downAtMinimum: true, monthlyPaymentFrom: 2100,
      rate2: { down: 2000, monthly: 1800, months: 15 } };
  }
  return { ...base, downAmount: 4200, monthlyPaymentFrom: 2100,
    rate2: { down: 0, monthly: 1950, months: 15 } };
}

let previews: URLSearchParams[];

test.beforeEach(async ({ page }) => {
  previews = [];
  // All API requests are fixtures; these tests never write to a live shop.
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    let data: unknown = {};
    if (url.pathname === '/api/shop/models') data = [];
    if (url.pathname === '/api/shop/products') {
      data = {
        data: [cardFor(url.searchParams.get('downAmount'))], total: 1, page: 1, limit: 24,
        minDownPct: 15, monthsOptions: [12], freeDownCount: 0, overBudgetCount: 0, nextDownFrom: null,
      };
    }
    if (url.pathname.endsWith('/related')) data = [];
    if (url.pathname === `/api/shop/products/${ID}`) {
      data = {
        ...cardFor(null), category: 'PHONE_USED', gallery: [], gallery360: [], cashPrice: 25900,
        installmentPrice: 27900,
        tiers: { A: { minPrice: 25900, maxPrice: 25900, units: [{
          id: ID, deviceOrigin: 'THAI', conditionGrade: 'A', cashPrice: 25900,
          installmentPrice: 27900, gallery: [], gallery360: [],
        }] } },
      };
    }
    if (url.pathname === '/api/shop/installment-preview') {
      previews.push(url.searchParams);
      const baht = url.searchParams.get('customDownAmount');
      if (url.searchParams.get('provider') === 'BC') {
        const down = baht == null ? 4200 : Number(baht);
        data = down < 4200
          ? { available: true, provider: 'BC', monthlyPayment: 2100, downAmount: 4200, months: 12,
              minDownPct: 15, allowedMonths: [12], atMinimum: true }
          : { available: true, provider: 'BC', monthlyPayment: down === 10000 ? 1600 : 2100,
              downAmount: down, months: 12, minDownPct: 15, allowedMonths: [12] };
      } else {
        const down = baht == null ? 0 : Math.ceil(Number(baht) / 100) * 100;
        data = { available: true, provider: 'GFIN',
          monthlyPayment: down === 10000 ? 1450 : down === 2000 ? 1800 : 1950,
          downAmount: down, months: 15, allowedMonths: [15], defaultMonths: 15, minDownAmount: 0 };
      }
    }
    await route.fulfill({ json: data });
  });
});

test('down 10,000 → card shows both rates at 10,000 → detail opens both rates at 10,000', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/products?down=10000');
  const card = page.locator('article').first();
  await expect(card.getByText('เรท 1', { exact: true })).toBeVisible();
  await expect(card.getByText('เรท 2', { exact: true })).toBeVisible();
  await expect(card.getByText('฿10,000')).toHaveCount(2);
  await expect(card).toContainText('฿1,600');
  await expect(card).toContainText('฿1,450');

  await card.locator('a[href*="down=10000"]').first().click();
  await expect(page).toHaveURL(/down=10000/);
  await expect(page.getByText('ดาวน์ ฿10,000 · 12 งวด')).toBeVisible();
  await expect(page.getByText('ดาวน์ ฿10,000 · 15 งวด')).toBeVisible();
  await expect(page.getByText('฿1,450', { exact: false }).first()).toBeVisible();
  const gfin = previews.filter((p) => p.get('provider') === 'GFIN');
  expect(gfin.some((p) => p.get('customDownAmount') === '10000')).toBe(true);
});

test('down 2,000 → rate 1 at its minimum with label · rate 2 at 2,000 · detail keeps 2,000 in the box', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/products?down=2000');
  const card = page.locator('article').first();
  await expect(card.locator('[data-plan="rate1"]')).toContainText('ดาวน์ขั้นต่ำ');
  await expect(card.locator('[data-plan="rate1"]')).toContainText('฿4,200');
  await expect(card.locator('[data-plan="rate2"]')).toContainText('฿2,000');

  await card.locator('a[href*="down=2000"]').first().click();
  await expect(page.getByText('ดาวน์ขั้นต่ำ ฿4,200 · 12 งวด')).toBeVisible();
  await expect(page.getByText('ดาวน์ ฿2,000 · 15 งวด')).toBeVisible();
  await expect(page.getByText('ขั้นต่ำ เรท 1 ฿4,200 · เรท 2 ไม่ต้องวางดาวน์', { exact: false })).toBeVisible();
  await page.waitForTimeout(1500); // เลยเวลาปรับขึ้นเองของช่อง (~0.9 วินาที)
  await expect(page.getByLabel('เงินดาวน์ เป็นบาท')).toHaveValue('2000');
});
```

- [ ] **Step 2: รัน Playwright**

Run: `cd apps/web-shop && npx playwright test e2e/rate2-follows-down.spec.ts e2e/catalog-origin.spec.ts`
Expected: PASS ทั้งสองไฟล์ (ถ้าป้ายหรือ selector ไม่ตรงหน้าจริง ให้แก้ selector ตามหน้าจริง — ห้ามแก้พฤติกรรมเพื่อให้เทสต์ผ่าน)

- [ ] **Step 3: Prettier ไฟล์ใหม่**

Run: `cd apps/web-shop && f=e2e/rate2-follows-down.spec.ts; tr -d '\r' < $f | npx prettier --stdin-filepath $f --check || npx prettier --write $f`

- [ ] **Step 4: Checkpoint**

---

### Task 8: ตรวจรวมก่อนส่งงาน

**Files:** ไม่มี

- [ ] **Step 1: ชุดเทสต์ทั้งหมดที่เกี่ยว**

Run:
```bash
cd "/d/BESTCHOICE APP/BESTCHOICE/.worktrees/shop-rate2-down"
(cd packages/shared && npx vitest run)
(cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 npm test -- src/modules/shop-catalog/ src/modules/gfin-config/ && npx tsc --noEmit)
(cd apps/web-shop && npx tsc --noEmit && npx vitest run && npx vite build)
(cd apps/web && npx tsc --noEmit)   # ผู้เรียก calcGfinInstallment ฝั่งพนักงาน ต้องคอมไพล์ผ่านโดยไม่แก้
```
Expected: ผ่านทั้งหมด (ข้อยกเว้น typography บน Windows ตาม Task 6 Step 6)

- [ ] **Step 2: ส่ง code-reviewer agent**

ให้ `code-reviewer` ตรวจ `git diff origin/main` โดยชี้ประเด็น: ตัวคิดเรท 2 ตัวเดียว (ไม่มีสูตรบาท→% ชุดที่สอง) · ไม่มีราคาส่ง/ส่วนลด/ราคาขายเรท 2 ออกในคำตอบ · สถานะ ①/③ ตัวเลขเดิม · เว็บทน API เก่า — แก้ Critical/Warning ก่อนรายงาน

- [ ] **Step 3: Checkpoint — รายงานเจ้าของ**

รายงาน: ไฟล์ที่แก้ · ผลเทสต์ทุกชุด · ข้อที่ต้องรู้:
- ลำดับ deploy (CI deploy เว็บไม่รอ API): ช่วงสั้น ๆ เว็บใหม่ + API เก่า = เรท 2 หน้ารายละเอียดคิดแบบ % เดิม · การ์ดไม่มีป้าย "ดาวน์ขั้นต่ำ" · ไม่พัง
- ดาวน์เรท 2 แบบบาททำให้ค่างวดสองค่าคำนวณราคาขายเรท 2 กลับได้ (ระดับเดียวกับข้อจำกัดเดิมของ % ที่บันทึกไว้ใน `toStorefrontPreview` — รอเจ้าของตัดสินพร้อมกัน)
- รอคำสั่ง commit / PR
