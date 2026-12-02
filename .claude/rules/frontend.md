# Frontend Rules (React + Vite + Tailwind)

## Data Fetching
- ใช้ `useQuery` / `useMutation` จาก `@tanstack/react-query` เท่านั้น
- **ห้ามใช้** raw `useEffect` + `fetch` สำหรับ data fetching
- Cache invalidation: เรียก `queryClient.invalidateQueries()` หลัง mutation เสมอ

## State Management
- **Server state**: React Query (useQuery/useMutation)
- **Complex client state**: Zustand stores
- **ห้ามใช้** Redux, MobX, หรือ state library อื่น

## API Calls
- ใช้ `api.get()` / `api.post()` จาก `@/lib/api` เท่านั้น
- **ห้ามใช้** raw `fetch()` หรือ raw `axios`
- API client จัดการ JWT refresh อัตโนมัติผ่าน interceptors

## UI Components
- ใช้ **shadcn/ui** components + **Radix UI** primitives + **Tailwind CSS** + **Phosphor Duotone** icons ผ่าน `@/lib/icons` (เมนูใช้ registry `config/navigation-icons.ts`)
- **ห้ามใช้** Material UI, Ant Design, หรือ component library อื่น
- Components ต้องเป็น functional components + hooks เท่านั้น — **ห้ามใช้** class components

## Design Tokens & Colors
- **ห้ามใช้** hardcoded hex colors (`#1e3a5f`, `#059669`) — ใช้ CSS variable tokens เท่านั้น
- **ห้ามใช้** `text-gray-*`, `bg-gray-*`, `bg-white` (ยกเว้น print/receipt context) — ใช้ semantic tokens:
  - `bg-background`, `bg-card`, `bg-muted` แทน `bg-white`, `bg-gray-50`
  - `text-foreground`, `text-muted-foreground` แทน `text-gray-*`
  - `border-border` แทน `border-gray-*`
  - `hover:bg-accent` แทน `hover:bg-gray-*`
- **Theme**: Minimal Zinc + Emerald Accent (primary = emerald, sidebar = white/light)
- **ตัวอักษรบนพื้น `bg-primary` ต้องใช้ `text-primary-foreground` — ห้าม `text-white`** (คำตัดสินเจ้าของ 2026-09-21,
  mockup CnXmYLkT กระดาน 18–19): จอสว่าง `--primary` = `160 84% 26%` (ตัวอักษรขาว 5.34:1 · ตัวอักษรเขียวบนป้าย
  `bg-primary/10` 4.58:1 — เกณฑ์ตัวอักษรขนาดปกติ 4.5:1) · จอมืดคงเขียวเดิม `160 84% 39%` แต่ `--primary-foreground`
  เป็นสีเข้ม `160 40% 8%` (6.73:1; ตัวอักษรขาวได้แค่ 2.59:1) ⇒ `text-white` ที่เขียนตายตัวจะอ่านไม่ออกในจอมืด.
- **สีเหลืองเตือนมีสองชื่อ — เลือกให้ถูก** (คำตัดสินเจ้าของ 2026-09-21 กระดาน 20–21):
  - `bg-warning` = **พื้นสด** (จุดสถานะ แถบความคืบหน้า ป้ายทึบ) — ตัวอักษรบนพื้นนี้ใช้ `text-warning-foreground`
    (สีเข้ม `38 95% 12%` 6.70:1 · ตัวอักษรขาวได้แค่ 2.13:1)
  - `text-warning-strong` = **ตัวอักษรสีเหลืองบนพื้นอ่อน/พื้นขาว** (`38 92% 30%` จอสว่าง 5.32:1 · บนป้าย
    `bg-warning/10` 4.87:1) — **ห้ามใช้ `text-warning` เป็นสีตัวอักษร** (2.10:1). จอมืด `--warning-strong`
    = ค่าเดียวกับ `--warning` (`38 92% 45%` บนการ์ดมืด 5.97:1)
- **สีแดง `--destructive` จอสว่าง = `0 84.2% 45%` (#D31212)** (เดิม 60.2% ได้ 3.76:1): ขาวบนปุ่ม 5.43 ·
  เป็นตัวอักษร 5.34 · บนป้าย `bg-destructive/10` 4.52 · จอมืด `0 72% 65%` + `--destructive-foreground` สีเข้ม
  `0 60% 10%` (ตัวอักษรแดงบนการ์ดมืด 4.80 · ขาวบนพื้นแดงได้แค่ 2.x)
- หน้า LIFF: การ์ดหัวที่ใช้ `bg-primary` แก้เป็น `text-primary-foreground` แล้ว (7 บรรทัด) — **หมายเหตุ: LIFF
  ไม่ได้เปิดจอสว่างเสมอ** (ธีมเก็บที่ `localStorage` ต่อ origin; เปิดจากเบราว์เซอร์ที่พนักงานเคยสลับจอมืด =
  ได้จอมืด). `text-white` ที่เหลือในหน้า LIFF อยู่บน gradient/`bg-emerald-500`/`bg-amber-900` ที่เขียนสีตายตัว
  ทั้งคู่ — คงไว้โดยตั้งใจ
- **สถานะห้ามบอกด้วยสีอย่างเดียว** — ต้องมีไอคอนหรือข้อความกำกับ (ตัวอย่าง: `DAY_STATE_ICON` ใน `pages/shop-daily-cash/cash-hero.ts`)
- **Font**: Noto Sans Thai (ไม่มีหัว) ใน UI ทั้งระบบ · Sarabun เฉพาะ `reading-block` หน้าร้าน (ใช้กับย่อหน้าหลายประโยค/คำตอบ FAQ/คำอธิบายสินค้าเท่านั้น · ข้อความบรรทัดเดียวและคำอธิบายการ์ดหนึ่งประโยค = Noto) · เอกสาร/พิมพ์/สติกเกอร์/Tiptap คงฟอนต์เอกสารเดิม (คำสั่งเจ้าของ 2026-11-08)
- **Thai text**: ใช้ `leading-snug` เสมอ (ห้าม `leading-none` — ตัด สระบน ไทย)

## Notifications
- ใช้ `toast.success()` / `toast.error()` จาก `sonner`
- **ห้ามใช้** `alert()`, `confirm()`, หรือ custom toast systems

## Routing
- ทุก page ต้อง lazy-load ด้วย `React.lazy()`
- ใช้ `ProtectedRoute` wrapper สำหรับ authenticated pages
- ใช้ `MainLayout` สำหรับ layout หลัก

## Search & Forms
- ใช้ `useDebounce` hook สำหรับ search inputs
- Forms ใช้ controlled components + validate ก่อน submit

## Reference Files
- Page reference: `apps/web/src/pages/CustomersPage/` (โฟลเดอร์: `index.tsx` + `components/` + `hooks/`)
  — ไฟล์เดี่ยว `pages/CustomersPage.tsx` **ถูกลบแล้ว**; หน้ารายการที่ซับซ้อนดูพี่น้องที่
  `apps/web/src/pages/StockPage/` ด้วย
- API client: `apps/web/src/lib/api.ts`
- Auth context: `apps/web/src/contexts/AuthContext.tsx`

## หน้า "สัญญาของฉัน" ในหน้าร้าน (`apps/web-shop` `/contract*` · CRM ก้อน 3)

- prefix ของหน้าและ API อยู่ที่เดียว `apps/web-shop/src/lib/portal-paths.ts` (`isPortalPagePath` · `isPortalApiUrl`) — ห้ามเขียน `'/contract'` / `'/api/shop/account'` ซ้ำในไฟล์อื่น
- เรียก API ผ่าน `portalApi` (`lib/portal-api.ts`) + hooks `hooks/useShopAccount.ts` เท่านั้น · `lib/api.ts` ไม่แนบ `Authorization: Bearer` ของล็อกอิน LINE ให้เส้น `/api/shop/account/*` และ 401 ใต้เส้นนี้**ไม่**ทำให้ล็อกอิน LINE หลุด (พากลับ `/contract/verify` แทน)
- หน้าสัญญาไม่โหลด/ไม่ยิง GA4 · Meta Pixel และไม่ส่ง `/api/shop/track` (`analytics.ts` `onPortalPage` · `portalSeen` · `syncAnalyticsForRoute` · `RouteTracker` ใน `App.tsx`) · **ทางเข้าและทางออกเป็นการโหลดหน้าใหม่ทั้งหน้า**: เข้า = `Link reloadDocument` (ทางเข้าใหม่ต้องเป็นแบบเดียวกัน) · ออก = `syncTrackers` reload เองเมื่อ document เคยแสดงหน้าสัญญา — ห้ามโหลดตัวติดตามเข้า document ที่มี `/contract*` ในประวัติ (GA4/Meta ส่ง page view ของ URL นั้นเองตอนกดย้อนกลับ)
- ไม่มีข้อมูลลูกค้าใน URL ของหน้า — ส่งค่าระหว่างหน้าด้วย router state (`lib/portal-route-state.ts`) · storage เก็บแค่ธงเคยยืนยัน + เลขติดตามการชำระ (`lib/portal-storage.ts`) ไม่มีชื่อ/เบอร์/ยอด
- noindex = header `X-Robots-Tag` ใน `firebase.json` + meta จาก `PortalPage` · **ห้ามใส่ `Disallow: /contract` ใน robots.txt** (Google อ่าน noindex ของหน้าที่ถูกบล็อกไม่ได้) · ไม่อยู่ใน sitemap / llms.txt / prerender — ปักด้วย `src/test/contract-portal-exclusions.test.ts` · สอง rule เดียวกันใน `firebase.json` ส่ง `Referrer-Policy: strict-origin` ด้วย (ส่งแค่โดเมน ไม่ส่ง path ของหน้าสัญญาไปหน้าถัดไป/GA4) และต้องอยู่**หลัง** rule catch-all `**` เพื่อให้ชนะ
- เบอร์ของลูกค้าบนจอซ่อนกลาง `081-XXX-5678` ทุกหน้า (`maskThaiPhone` — คำตัดสินเจ้าของ 30 พ.ย.) · ป้าย "ใหม่" ของเมนูหัวเว็บหมดเองตั้งแต่ 1 ก.พ. 2570 เวลาไทย (`lib/contract-menu-badge.ts`)
- ข้อความทั้งหมดอยู่ `lib/portal-copy.ts` · เบอร์จาก `PORTAL_PHONES` ที่เดียว (รหัส/ค่างวด/ชำระ/ปิดยอด = 063-134-6356 `FINANCE_BRANCH_PHONE` · เครื่อง/ประกัน/ซ่อม = 095-567-8887) · 400 ของ `POST pay` แสดงข้อความ server ตามตัวอักษร
- สูตร/ชนิดที่หน้า LINE การเงินใช้ร่วม (แถบสถานะสัญญา · แถบเวลาประกัน · ข้อความส่วนลดปิดยอด · ยอดปิด · ป้ายใบเสร็จ · เคสหลังการขาย · เบอร์การเงิน) อยู่ `packages/shared` — แก้ที่เดียว สองหน้าได้ผลเดียวกัน
- ฝั่งพนักงาน: แถว "เข้าระบบหน้าร้าน" (`apps/web/src/components/customer/ShopAccessStatusRow.tsx`) อยู่ในฟอร์มแก้ไขลูกค้าสองที่ ต่อจากแถว LINE น้องเบส · สิทธิ์ปุ่มยกเลิก = prop เดียวกับปุ่มยกเลิกผูก LINE (`canUnlinkFinanceLine`)
- ปุ่ม `Button` ของหน้าร้าน prop `loading` ใส่แค่ `pointer-events-none` **ไม่ได้ disable** — Enter/Space/กดซ้ำเร็วยิงซ้ำได้ ⇒ ทุกปุ่มที่ยิง mutation (ขอรหัส · ยืนยันรหัส · ชำระ/ปิดยอด (เพดาน QR 5 ครั้ง/สัญญา/24 ชม.) · ออกจากระบบ) ต้องมี `disabled={m.isPending}` + `useRef` กันซ้ำแบบทันทีใน handler (ดูแบบที่ `pages/contract/pay/PayStartView.tsx`) และมีเทสกดซ้ำใน `act` เดียว = POST ครั้งเดียว
- ตัวเช็คเส้นทางหน้าสัญญา (`isPortalPagePath`) ไม่สนตัวพิมพ์และอ่าน URL ทุกรูป เพราะ react-router จับคู่แบบไม่สนตัวพิมพ์ — ด่านความเป็นส่วนตัวต้องกว้างเท่าตัวเรนเดอร์หน้า
